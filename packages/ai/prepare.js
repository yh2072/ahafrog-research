/*
    ***** BEGIN LICENSE BLOCK *****

    Copyright © 2026 Ahafrog

    This file is part of Zotero.

    Zotero is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    Zotero is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.

    You should have received a copy of the GNU Affero General Public License
    along with Zotero.  If not, see <http://www.gnu.org/licenses/>.

    ***** END LICENSE BLOCK *****
*/

/**
 * Getting papers ready for the surfaces that read them.
 *
 * Studio and Coding work from what a paper *says* and what it *shows*: its
 * structured text, and its main figure. Both already exist as capabilities --
 * Ahafrog.SDT builds the text pack, Ahafrog.AI.MainFigures runs the detector --
 * but until now both were lazy, so the first thing a user did with a folder
 * paid for every paper in it at once, one vision-model page at a time.
 *
 * This moves that cost to where it is invisible:
 *
 *   - a paper imported now is prepared now, while the user is still reading the
 *     row they just added;
 *   - everything imported before this existed is filled in behind them, one
 *     paper at a time, only while nothing else is asking for the machine.
 *
 * Deliberately serial and deliberately slow. The detector is a vision model per
 * page; run over a real library in parallel it starves the app of the very
 * responsiveness the user notices. One paper at a time, with a pause between,
 * finishes a library overnight and is never felt.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.Prepare = new function () {
	// Between papers in the backfill. Long enough that the queue never competes
	// with typing, short enough that a few hundred papers finish in a session.
	const BACKFILL_PAUSE_MS = 4000;
	// Before starting the backfill at all: startup has enough to do.
	const BACKFILL_START_DELAY_MS = 60000;
	const PREF_ENABLED = 'ahafrog.prepareOnImport';

	var _queue = [];
	var _running = false;
	var _notifierID = null;
	var _backfillTimer = null;
	var _stats = { prepared: 0, failed: 0, skipped: 0 };

	/**
	 * @return {Object} { queued, prepared, failed, skipped, running }
	 */
	this.status = function () {
		return Object.assign({ queued: _queue.length, running: _running }, _stats);
	};

	this.init = function () {
		if (_notifierID) {
			return;
		}
		// 'add' only: a modified item has not gained a new file, and re-preparing
		// on every metadata edit would run the detector over the library every
		// time someone fixes a title.
		_notifierID = Zotero.Notifier.registerObserver(this, ['item'], 'aiPrepare');
		_backfillTimer = setTimeout(() => {
			_backfillTimer = null;
			this.backfill().catch(e => Zotero.logError(e));
		}, BACKFILL_START_DELAY_MS);
	};

	this.shutdown = function () {
		if (_notifierID) {
			Zotero.Notifier.unregisterObserver(_notifierID);
			_notifierID = null;
		}
		if (_backfillTimer) {
			clearTimeout(_backfillTimer);
			_backfillTimer = null;
		}
		_queue = [];
	};

	this.notify = async function (action, type, ids) {
		if (action !== 'add' || type !== 'item' || !_enabled()) {
			return;
		}
		// getAsync, not get: an item that has just been created may not be in
		// the cache yet, and get() throws for a registered-but-unloaded id --
		// the trap that left the home screen blank at launch.
		let items = await Zotero.Items.getAsync(ids);
		for (let item of items) {
			if (_isPreparable(item)) {
				this.enqueue(item.id);
			}
		}
	};

	/**
	 * @param {Integer} attachmentID
	 */
	this.enqueue = function (attachmentID) {
		if (_queue.includes(attachmentID)) {
			return;
		}
		_queue.push(attachmentID);
		_drain().catch(e => Zotero.logError(e));
	};

	/**
	 * Prepare one attachment: its text pack and its main figure.
	 *
	 * Both halves are attempted independently. A paper whose figure detection
	 * fails still has usable text, and a scan with no extractable text may still
	 * have a figure worth showing -- treating them as one unit would throw away
	 * the half that worked.
	 *
	 * @param {Zotero.Item} attachment
	 * @return {Promise<Object>} { text: Boolean, figure: Boolean }
	 */
	this.prepareOne = async function (attachment) {
		let out = { text: false, figure: false };
		try {
			// ensure(), not getPack(): the module documents ensure() as the
			// warm-the-cache call for exactly this moment, and unlike getPack()
			// it resolves only once the cache is actually current rather than
			// handing back a stale pack and regenerating behind you.
			out.text = await Ahafrog.SDT.ensure(attachment.id, { isPriority: false });
		}
		catch (e) {
			Zotero.debug('AI.Prepare: text failed for ' + attachment.key + ': ' + e, 2);
		}
		try {
			await Ahafrog.AI.MainFigures.ensure(attachment);
			out.figure = true;
		}
		catch (e) {
			Zotero.debug('AI.Prepare: figure failed for ' + attachment.key + ': ' + e, 2);
		}
		return out;
	};

	/**
	 * Walk the library and prepare whatever was imported before this existed.
	 *
	 * Ordered newest first: the papers someone added most recently are the ones
	 * they are most likely to open a workspace on.
	 *
	 * @param {Object} [options]
	 * @param {AbortSignal} [options.signal]
	 * @return {Promise<Object>} the final status
	 */
	this.backfill = async function ({ signal } = {}) {
		if (!_enabled()) {
			return this.status();
		}
		let ids = await Zotero.DB.columnQueryAsync(
			"SELECT IA.itemID FROM itemAttachments IA "
			+ "JOIN items I USING (itemID) "
			+ "WHERE IA.contentType IN ('application/pdf', 'application/epub+zip') "
			+ "AND IA.itemID NOT IN (SELECT itemID FROM deletedItems) "
			+ "ORDER BY I.itemID DESC"
		);
		for (let id of ids || []) {
			if (signal?.aborted) {
				break;
			}
			_queue.push(id);
		}
		await _drain({ signal, pause: BACKFILL_PAUSE_MS });
		return this.status();
	};

	/**
	 * What a workspace can work from, for one folder.
	 *
	 * This is the shape Studio's selector and Coding's context both need: one
	 * row per paper, saying whether its text and its figure are ready. Papers
	 * that are not ready are still listed -- hiding them would make a folder
	 * look half-empty while the backfill is still running, and the user should
	 * be able to pick one and have it prepared on demand.
	 *
	 * Read through SQL and getAsync rather than collection.getChildItems(),
	 * which throws when items are not loaded.
	 *
	 * @param {Zotero.Collection} collection
	 * @return {Promise<Object[]>} [{ itemID, attachmentID, title, hasText, hasFigure }]
	 */
	this.listForCollection = async function (collection) {
		if (!collection) {
			return [];
		}
		let itemIDs = await Zotero.DB.columnQueryAsync(
			"SELECT itemID FROM collectionItems WHERE collectionID=? "
			+ "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
			[collection.id]
		);
		let items = (await Zotero.Items.getAsync(itemIDs || [])).filter(Boolean);
		// getBestAttachment() reads the child list and the item's own fields,
		// neither of which is loaded for a folder nobody has opened yet
		await Zotero.Items.loadDataTypes(items);
		let out = [];
		for (let item of items) {
			if (!item.isRegularItem?.()) {
				continue;
			}
			let attachment = await item.getBestAttachment();
			if (!attachment?.isPDFAttachment?.() && !attachment?.isEPUBAttachment?.()) {
				continue;
			}
			out.push({
				itemID: item.id,
				attachmentID: attachment.id,
				title: item.getDisplayTitle(),
				hasText: await _hasText(attachment),
				hasFigure: await _hasFigure(attachment)
			});
		}
		return out;
	};

	/**
	 * Prepare a chosen subset now, ahead of the background queue.
	 *
	 * What the Studio selector calls when the user picks papers and asks for
	 * them: their work is in front of them, so it jumps the queue rather than
	 * waiting behind a backfill that may be hours long.
	 *
	 * @param {Integer[]} attachmentIDs
	 * @param {Object} [options]
	 * @param {Function} [options.onProgress] - (done, total)
	 * @return {Promise<Object>} { prepared, failed }
	 */
	this.prepareNow = async function (attachmentIDs, { onProgress } = {}) {
		let result = { prepared: 0, failed: 0 };
		let attachments = await Zotero.Items.getAsync(attachmentIDs || []);
		let done = 0;
		for (let attachment of attachments) {
			if (!_isPreparable(attachment)) {
				done++;
				continue;
			}
			let one = await this.prepareOne(attachment);
			if (one.text || one.figure) {
				result.prepared++;
			}
			else {
				result.failed++;
			}
			onProgress?.(++done, attachments.length);
		}
		return result;
	};

	async function _hasText(attachment) {
		try {
			return await Ahafrog.SDT.isCached(attachment.id);
		}
		catch {
			return false;
		}
	}

	async function _hasFigure(attachment) {
		try {
			let manifest = await Ahafrog.AI.MainFigures.readManifest(attachment);
			return !!manifest?.figures?.length;
		}
		catch {
			return false;
		}
	}

	function _enabled() {
		try {
			return Zotero.Prefs.get(PREF_ENABLED) !== false;
		}
		catch {
			// An unreadable pref must not silently disable preparation -- the
			// feature is meant to be on unless someone turned it off
			return true;
		}
	}

	function _isPreparable(item) {
		return item?.isAttachment?.()
			&& (item.isPDFAttachment?.() || item.isEPUBAttachment?.())
			&& !item.deleted;
	}

	async function _drain({ signal, pause = 0 } = {}) {
		if (_running) {
			return;
		}
		_running = true;
		try {
			while (_queue.length) {
				if (signal?.aborted) {
					break;
				}
				let id = _queue.shift();
				let attachment = await Zotero.Items.getAsync(id);
				if (!_isPreparable(attachment)) {
					_stats.skipped++;
					continue;
				}
				let result = await Ahafrog.AI.Prepare.prepareOne(attachment);
				if (result.text || result.figure) {
					_stats.prepared++;
				}
				else {
					_stats.failed++;
				}
				if (pause && _queue.length) {
					await Zotero.Promise.delay(pause);
				}
			}
		}
		finally {
			_running = false;
		}
	}
};
