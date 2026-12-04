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
 * Tracked changes for a document: every change the AI proposes, and -- when
 * the user turns tracking on -- every change the user makes, as a list the
 * user goes through paragraph by paragraph, keeping or dropping each one.
 *
 * Two kinds of revision:
 *   - proposed: not in the text. AI rewrites, paraphrases, grammar fixes and
 *     suggested citations. Accepting applies it; rejecting forgets it.
 *   - applied: already in the text. The user's own tracked edits and the
 *     citations they insert. Accepting keeps it; rejecting reverts it.
 * The AI never edits the document: everything it does is a proposed revision.
 *
 * A revision is anchored by its paragraph's id plus the text it covers, so it
 * still finds its place after the user types elsewhere (the host's
 * review.ts). When its text has changed since, it is not applied blindly: it
 * is marked as conflicting and the user decides.
 *
 * The list is stored inside the .docx as ahafrog/review.json (package.ts),
 * so it survives closing the file. Word ignores the part.
 *
 * @namespace
 */
Ahafrog.Office.Review = new function () {
	const HTML = 'http://www.w3.org/1999/xhtml';
	const PART = 'ahafrog/review.json';
	const VERSION = 1;

	/**
	 * The revisions part of a package on disk, or null.
	 */
	this.readFromFile = async function (path) {
		try {
			if (!await IOUtils.exists(path)) {
				return null;
			}
			let reader = Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
			reader.open(Zotero.File.pathToFile(path));
			try {
				if (!reader.hasEntry(PART)) {
					return null;
				}
				return Zotero.File.getContents(reader.getInputStream(PART), 'utf-8');
			}
			finally {
				reader.close();
			}
		}
		catch (e) {
			// Not a zip yet (a new, empty file) or unreadable: no revisions
			return null;
		}
	};

	function t(id, args) {
		return Zotero.ftl.formatValueSync(id, args) || id;
	}
	this.t = t;

	let nextLocal = 0;
	function newID() {
		return Date.now().toString(36) + '-' + (nextLocal++).toString(36)
			+ Math.random().toString(36).slice(2, 6);
	}

	/**
	 * @param {OfficeInstance} instance
	 * @param {String|null} json - the stored part
	 */
	this.Model = function (instance, json) {
		this.instance = instance;
		this.revisions = [];
		this.tracking = false;
		this.bibliography = null;
		// The document's citation style (AI 排版 sets it), and its AI chat
		this.citationStyle = null;
		this.chat = [];
		this._listeners = new Set();
		this._saveTimer = null;
		if (json) {
			try {
				let data = JSON.parse(json);
				this.revisions = Array.isArray(data.revisions) ? data.revisions : [];
				this.tracking = !!data.tracking;
				this.bibliography = data.bibliography || null;
				this.citationStyle = data.citationStyle || null;
				this.chat = Array.isArray(data.chat) ? data.chat : [];
			}
			catch (e) {
				Zotero.logError(new Error('Office.Review: unreadable revisions part: ' + e));
			}
		}
	};

	let Model = this.Model;

	Model.prototype.serialize = function () {
		return JSON.stringify({
			version: VERSION,
			tracking: this.tracking,
			bibliography: this.bibliography,
			citationStyle: this.citationStyle,
			chat: this.chat.slice(-60),
			revisions: this.revisions,
		});
	};

	Model.prototype.pending = function () {
		return this.revisions.filter(r => r.status == 'pending');
	};

	Model.prototype.resolved = function () {
		return this.revisions.filter(r => r.status != 'pending');
	};

	Model.prototype.get = function (id) {
		return this.revisions.find(r => r.id == id) || null;
	};

	Model.prototype.onChange = function (fn) {
		this._listeners.add(fn);
		return () => this._listeners.delete(fn);
	};

	/**
	 * Tell the host what to underline and the panel what to list, and write
	 * the list into the file.
	 */
	/**
	 * After the user decides: the frog is pleased when nothing is left.
	 */
	Model.prototype._celebrateIfDone = function () {
		if (this.pending().length || !this.instance._window) {
			return;
		}
		Ahafrog.AF.Mascot?.toast(this.instance._window, { mood: 'happy', message: t('review-all-done') });
	};

	Model.prototype.changed = async function ({ save = true } = {}) {
		for (let fn of this._listeners) {
			try {
				fn();
			}
			catch (e) {
				Zotero.logError(e);
			}
		}
		await this.syncMarks();
		if (save) {
			await this.save();
		}
	};

	Model.prototype.syncMarks = async function (active) {
		if (active !== undefined) {
			this._active = active;
		}
		let specs = this.pending().map(r => ({
			id: r.id,
			anchor: r.anchor,
			after: r.after,
			author: r.author,
			mode: r.mode,
		}));
		try {
			await this.instance.call('setMarks', { specs, active: this._active || null });
		}
		catch (e) {
			// The host is gone or not loaded yet; marks follow on the next change
		}
	};

	Model.prototype.save = async function () {
		try {
			await this.instance.call('setReview', { json: this.serialize() });
		}
		catch (e) {
			Zotero.logError(e);
		}
	};

	/**
	 * Add a revision.
	 *
	 * @param {Object} rev - { author, kind, mode, anchor, after, reason, citation?, edit? }
	 * @return {Object} the stored revision
	 */
	Model.prototype.add = async function (rev, { quiet = false } = {}) {
		let stored = Object.assign({
			id: newID(),
			author: 'ai',
			mode: 'proposed',
			reason: '',
			createdAt: new Date().toISOString(),
			status: 'pending',
		}, rev);
		this.revisions.push(stored);
		if (!quiet) {
			await this.changed();
		}
		return stored;
	};

	Model.prototype.addMany = async function (revs) {
		let out = [];
		for (let rev of revs) {
			out.push(await this.add(rev, { quiet: true }));
		}
		if (out.length) {
			await this.changed();
		}
		return out;
	};

	Model.prototype._resolve = function (rev, status) {
		rev.status = status;
		rev.resolvedAt = new Date().toISOString();
		delete rev.conflict;
		// The old styles are only needed while the change can be undone
		delete rev.formatBefore;
	};

	/**
	 * Keep a revision: apply a proposed one, keep an applied one as it is.
	 *
	 * @return {Promise<Boolean>} false when it could not be applied
	 */
	Model.prototype.accept = async function (id, { quiet = false } = {}) {
		let rev = this.get(id);
		if (!rev || rev.status != 'pending') {
			return false;
		}
		if (rev.mode == 'applied') {
			this._resolve(rev, 'accepted');
		}
		else {
			let result = await this.instance.call('apply', {
				anchor: rev.anchor,
				after: rev.after,
				citation: rev.citation || null,
				cites: rev.cites || null,
			});
			if (!result?.ok) {
				rev.conflict = true;
				if (!quiet) {
					await this.changed({ save: false });
				}
				return false;
			}
			if (result.rangeId) {
				rev.citation = Object.assign({}, rev.citation, { rangeId: result.rangeId });
			}
			this._resolve(rev, 'accepted');
			await this._refreshAppliedAfter(rev.anchor.paragraphId);
			if (rev.citation || rev.cites?.length) {
				// Numbered when it was proposed: what the document cites now
				// decides (another accepted first, one put in before it)
				await Ahafrog.Office.Cite.renumber(this.instance);
				await Ahafrog.Office.Cite.refreshBibliography(this.instance, { onlyIfPresent: true });
			}
		}
		if (!quiet) {
			await this.changed();
			this._celebrateIfDone();
		}
		return true;
	};

	/**
	 * Drop a revision: forget a proposed one, revert an applied one.
	 */
	Model.prototype.reject = async function (id, { quiet = false } = {}) {
		let rev = this.get(id);
		if (!rev || rev.status != 'pending') {
			return false;
		}
		if (rev.kind == 'format') {
			let result = await this.instance.call('formatRestore', { before: rev.formatBefore });
			if (!result?.ok) {
				rev.conflict = true;
				if (!quiet) {
					await this.changed({ save: false });
				}
				return false;
			}
			this.citationStyle = rev.citationStyleBefore || null;
		}
		else if (rev.mode == 'applied') {
			let result = await this.instance.call('revert', Object.assign({
				paragraphId: rev.anchor.paragraphId,
				before: rev.anchor.before,
				after: rev.after,
				rangeId: rev.anchor.rangeId || null,
			}, rev.edit || {}));
			if (!result?.ok) {
				rev.conflict = true;
				if (!quiet) {
					await this.changed({ save: false });
				}
				return false;
			}
			if (rev.citation || rev.cites?.length) {
				await Ahafrog.Office.Cite.renumber(this.instance);
				await Ahafrog.Office.Cite.refreshBibliography(this.instance, { onlyIfPresent: true });
			}
		}
		this._resolve(rev, 'rejected');
		if (!quiet) {
			await this.changed();
			this._celebrateIfDone();
		}
		return true;
	};

	Model.prototype.acceptAll = async function (ids) {
		return this._all('accept', ids);
	};

	Model.prototype.rejectAll = async function (ids) {
		return this._all('reject', ids);
	};

	Model.prototype._all = async function (method, ids) {
		let targets = ids
			? ids.map(id => this.get(id)).filter(Boolean)
			: this.pending();
		let done = 0;
		// Last first: applying one never moves the text of those before it
		for (let rev of targets.slice().reverse()) {
			if (await this[method](rev.id, { quiet: true })) {
				done++;
			}
		}
		await this.changed();
		if (done) {
			this._celebrateIfDone();
		}
		return done;
	};

	/**
	 * The user's own edits that are still in the text follow it: after a
	 * proposed revision lands in a paragraph the user had also changed, the
	 * "after" of that edit is the paragraph's text now.
	 */
	Model.prototype._refreshAppliedAfter = async function (paragraphId) {
		let mine = this.pending().filter(r => r.mode == 'applied' && r.kind == 'edit'
			&& r.anchor.paragraphId == paragraphId && !r.edit?.deleted);
		if (!mine.length) {
			return;
		}
		let paragraphs = await this.instance.call('paragraphs');
		let p = paragraphs.find(q => q.id == paragraphId);
		for (let rev of mine) {
			if (p) {
				rev.after = p.text;
			}
		}
	};

	Model.prototype.setTracking = async function (on) {
		this.tracking = !!on;
		await this.instance.call('setTracking', { on: this.tracking });
		await this.changed();
	};

	/**
	 * The host saw the user change paragraphs (tracking on). One pending
	 * revision per paragraph: a later change to the same paragraph updates it,
	 * and typing a paragraph back to what it was removes it.
	 */
	Model.prototype.onEdits = async function (changes) {
		for (let change of changes) {
			let existing = this.pending().find(r => r.mode == 'applied' && r.kind == 'edit'
				&& r.anchor.paragraphId == change.paragraphId);
			if (existing) {
				if (change.deleted) {
					if (existing.edit?.added) {
						this._drop(existing);
						continue;
					}
					existing.after = '';
					existing.edit = { deleted: true, prevId: change.prevId };
				}
				else {
					existing.after = change.after;
				}
				let unchanged = existing.edit?.added
					? !existing.after
					: existing.anchor.before === existing.after;
				if (unchanged) {
					this._drop(existing);
				}
				continue;
			}
			let edit = {};
			if (change.added) {
				edit = { added: true, prevId: change.prevId };
			}
			else if (change.deleted) {
				edit = { deleted: true, prevId: change.prevId };
			}
			await this.add({
				author: 'me',
				kind: 'edit',
				mode: 'applied',
				anchor: { paragraphId: change.paragraphId, before: change.before },
				after: change.after,
				edit,
			}, { quiet: true });
		}
		await this.changed();
	};

	Model.prototype._drop = function (rev) {
		this.revisions = this.revisions.filter(r => r !== rev);
	};

	// -- The panel --

	/**
	 * The side panel beside the editor: pending revisions by paragraph, with
	 * keep/drop for each, and a work area above them where AI results wait
	 * for the user's choice.
	 */
	this.Panel = function (instance, parent) {
		let doc = parent.ownerDocument;
		this.instance = instance;
		this.doc = doc;
		this.root = make(doc, 'div', 'office-review');
		this.root.hidden = true;
		this.root.setAttribute('role', 'complementary');

		let header = make(doc, 'div', 'office-review-header');
		let title = make(doc, 'span', 'office-review-title', t('review-panel-title'));
		this.count = make(doc, 'span', 'office-review-count');
		let close = make(doc, 'button', 'office-review-close', '×');
		close.title = t('review-close');
		close.addEventListener('click', () => this.toggle(false));
		header.append(title, this.count, close);

		let actions = make(doc, 'div', 'office-review-actions');
		this.acceptAll = make(doc, 'button', 'af-btn office-review-accept-all', t('review-accept-all'));
		this.rejectAll = make(doc, 'button', 'af-btn af-btn-bare office-review-reject-all', t('review-reject-all'));
		this.acceptAll.addEventListener('click', () => this._guard(() => instance.review.acceptAll()));
		this.rejectAll.addEventListener('click', () => this._guard(() => instance.review.rejectAll()));
		actions.append(this.acceptAll, this.rejectAll);

		this.work = make(doc, 'div', 'office-review-work');
		this.list = make(doc, 'div', 'office-review-list');
		this.history = make(doc, 'details', 'office-review-history');
		this.root.append(header, actions, this.work, this.list, this.history);
		parent.append(this.root);
		this._order = new Map();
	};

	function make(doc, tag, className, text) {
		let node = doc.createElementNS(HTML, tag);
		if (className) {
			node.className = className;
		}
		if (text !== undefined && text !== null) {
			node.textContent = text;
		}
		return node;
	}
	this.make = make;

	let Panel = this.Panel;

	Panel.prototype.toggle = function (show) {
		this.root.hidden = show === undefined ? !this.root.hidden : !show;
		this.instance._reviewToggled?.(!this.root.hidden);
	};

	Panel.prototype.isOpen = function () {
		return !this.root.hidden;
	};

	Panel.prototype._guard = async function (fn) {
		try {
			await fn();
		}
		catch (e) {
			Zotero.logError(e);
			Ahafrog.AF.Mascot?.toast(this.instance._window, { mood: 'sad', message: String(e.message || e) });
		}
	};

	/**
	 * Paragraph order, for grouping: asked of the host each render, since
	 * paragraphs move.
	 */
	Panel.prototype._loadOrder = async function () {
		try {
			let paragraphs = await this.instance.call('paragraphs');
			this._order = new Map(paragraphs.map((p, i) => [p.id, i]));
		}
		catch (e) {
			// Keep the last order
		}
	};

	Panel.prototype.render = async function () {
		let model = this.instance.review;
		if (!model) {
			return;
		}
		await this._loadOrder();
		let doc = this.doc;
		let pending = model.pending();
		this.count.textContent = pending.length ? String(pending.length) : '';
		this.acceptAll.disabled = this.rejectAll.disabled = !pending.length;
		this.list.replaceChildren();
		if (!pending.length) {
			let empty = make(doc, 'div', 'office-review-empty');
			let frog = Ahafrog.AF.Mascot?.create(doc, 'idle');
			if (frog) {
				empty.append(frog);
			}
			empty.append(make(doc, 'div', '', t('review-empty')));
			this.list.append(empty);
		}
		let indexOf = (rev) => {
			if (!rev.anchor.paragraphId && !rev.edit?.deleted) {
				// The whole document (a format change)
				return -1;
			}
			let id = rev.edit?.deleted ? rev.edit.prevId : rev.anchor.paragraphId;
			return this._order.has(id) ? this._order.get(id) + (rev.edit?.deleted ? 0.5 : 0) : 1e9;
		};
		let groups = new Map();
		for (let rev of pending) {
			let key = indexOf(rev);
			if (!groups.has(key)) {
				groups.set(key, []);
			}
			groups.get(key).push(rev);
		}
		for (let key of [...groups.keys()].sort((a, b) => a - b)) {
			let revs = groups.get(key);
			let group = make(doc, 'section', 'office-review-group');
			let head = make(doc, 'div', 'office-review-group-head');
			let label = key < 0
				? t('review-whole-document')
				: (key < 1e9 ? t('review-paragraph', { n: Math.floor(key) + 1 }) : t('review-paragraph-unknown'));
			head.append(make(doc, 'span', 'office-review-group-label', label));
			if (revs.length > 1) {
				let keep = make(doc, 'button', 'af-btn af-btn-bare office-review-group-accept', t('review-accept'));
				keep.addEventListener('click', () => this._guard(() => model.acceptAll(revs.map(r => r.id))));
				let drop = make(doc, 'button', 'af-btn af-btn-bare office-review-group-reject', t('review-reject'));
				drop.addEventListener('click', () => this._guard(() => model.rejectAll(revs.map(r => r.id))));
				head.append(keep, drop);
			}
			group.append(head);
			for (let rev of revs) {
				group.append(this._card(rev));
			}
			this.list.append(group);
		}
		this._renderHistory(model.resolved());
	};

	Panel.prototype._card = function (rev) {
		let doc = this.doc;
		let model = this.instance.review;
		let card = make(doc, 'div', 'office-review-item');
		card.dataset.id = rev.id;
		card.dataset.author = rev.author;
		card.dataset.kind = rev.kind;
		if (rev.conflict) {
			card.classList.add('office-review-conflict');
		}
		let meta = make(doc, 'div', 'office-review-meta');
		meta.append(
			make(doc, 'span', 'office-review-author', t(rev.author == 'ai' ? 'review-author-ai' : (rev.author == 'compare' ? 'review-author-compare' : 'review-author-me'))),
			make(doc, 'span', 'office-review-kind', t('review-kind-' + rev.kind)),
		);
		if (rev.reason) {
			meta.append(make(doc, 'span', 'office-review-reason', rev.reason));
		}
		card.append(meta);
		card.append(diffView(doc, rev));
		if (rev.conflict) {
			card.append(make(doc, 'div', 'office-review-conflict-note', t('review-conflict')));
		}
		let buttons = make(doc, 'div', 'office-review-buttons');
		let keep = make(doc, 'button', 'af-btn office-review-accept', t('review-accept'));
		keep.addEventListener('click', (e) => {
			e.stopPropagation();
			this._guard(() => model.accept(rev.id));
		});
		let drop = make(doc, 'button', 'af-btn af-btn-bare office-review-reject', t('review-reject'));
		drop.addEventListener('click', (e) => {
			e.stopPropagation();
			this._guard(() => model.reject(rev.id));
		});
		buttons.append(keep, drop);
		card.append(buttons);
		// Clicking a card picks out its text in the document
		card.addEventListener('click', () => {
			this.root.querySelectorAll('.office-review-item.active').forEach(n => n.classList.remove('active'));
			card.classList.add('active');
			model.syncMarks(rev.id);
		});
		return card;
	};

	/**
	 * Before and after, with only the changed middle struck out and inserted
	 * -- a whole paragraph twice hides a one-word fix.
	 */
	function diffView(doc, rev) {
		let box = make(doc, 'div', 'office-review-diff');
		let before = rev.anchor.before || '';
		let after = rev.after || '';
		if (rev.edit?.deleted && !after) {
			box.append(make(doc, 'del', '', before));
			return box;
		}
		let p = 0;
		while (p < before.length && p < after.length && before[p] == after[p]) {
			p++;
		}
		let s = 0;
		while (s < before.length - p && s < after.length - p
				&& before[before.length - 1 - s] == after[after.length - 1 - s]) {
			s++;
		}
		let clip = (text, fromEnd) => {
			if (text.length <= 40) {
				return text;
			}
			return fromEnd ? '…' + text.slice(-40) : text.slice(0, 40) + '…';
		};
		let lead = before.slice(0, p);
		let tail = before.slice(before.length - s);
		if (!before && rev.anchor.context) {
			lead = rev.anchor.context;
		}
		if (lead) {
			box.append(doc.createTextNode(clip(lead, true)));
		}
		let removed = before.slice(p, before.length - s);
		let added = after.slice(p, after.length - s);
		if (removed) {
			box.append(make(doc, 'del', '', removed));
		}
		if (added) {
			box.append(make(doc, 'ins', '', added));
		}
		if (tail) {
			box.append(doc.createTextNode(clip(tail, false)));
		}
		return box;
	}

	Panel.prototype._renderHistory = function (resolved) {
		let doc = this.doc;
		this.history.replaceChildren();
		this.history.hidden = !resolved.length;
		if (!resolved.length) {
			return;
		}
		this.history.append(make(doc, 'summary', '', t('review-history', { count: resolved.length })));
		for (let rev of resolved.slice(-30).reverse()) {
			let row = make(doc, 'div', 'office-review-history-row');
			row.dataset.status = rev.status;
			row.append(
				make(doc, 'span', 'office-review-history-status', t('review-status-' + rev.status)),
				make(doc, 'span', 'office-review-kind', t('review-kind-' + rev.kind)),
				make(doc, 'span', 'office-review-history-text', (rev.after || rev.anchor.before || '').slice(0, 60)),
			);
			this.history.append(row);
		}
	};

	/**
	 * Put something in the work area (AI choices, a picker, a busy frog),
	 * replacing what was there. null clears it.
	 */
	Panel.prototype.showWork = function (node) {
		this.work.replaceChildren();
		if (node) {
			this.work.append(node);
			this.toggle(true);
		}
	};

	Panel.prototype.busy = function (message) {
		let doc = this.doc;
		let box = make(doc, 'div', 'office-review-busy');
		box.setAttribute('role', 'status');
		let frog = Ahafrog.AF.Mascot?.create(doc, 'aha');
		if (frog) {
			box.append(frog);
		}
		box.append(make(doc, 'div', 'office-review-busy-text', message || t('office-ai-thinking')));
		this.showWork(box);
		return box;
	};
};
