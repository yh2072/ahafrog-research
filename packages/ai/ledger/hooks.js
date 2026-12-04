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
 * What the existing features write to the ledger.
 *
 * Kept here, not spread through each feature, so the vocabulary stays one
 * vocabulary: a feature calls the helper for what just happened and this
 * file decides the actor, the action and the references.
 *
 * Every helper is fire-and-forget from the caller's side -- Ledger.record()
 * never throws -- and none of them changes what the feature does.
 */
Ahafrog.AI.Ledger.Hooks = new function () {
	// Bumped when the prompt behind an answer changes in a way a reader of
	// the ledger should be able to tell apart
	const PROMPT_VERSIONS = {
		chat: 'chat-1',
		web: 'web-1',
		connectors: 'plan-1'
	};
	const CITED_ITEM = /\[(item:[A-Z0-9]{8}(?:#[pf]\d+)?)\]/g;

	let _notifierID = null;
	// Typing saves a note every second or so; a burst of saves with less than
	// this between them is one edit
	this.EDIT_SETTLE_MS = 2 * 60 * 1000;
	let _pendingEdits = new Map();

	this.init = function () {
		if (_notifierID) {
			return;
		}
		_notifierID = Zotero.Notifier.registerObserver(this, ['item'], 'aiLedger');
	};

	this.shutdown = async function () {
		if (_notifierID) {
			Zotero.Notifier.unregisterObserver(_notifierID);
			_notifierID = null;
		}
		await this.flushEdits();
	};

	/**
	 * A new paper in the library is a person's import.
	 *
	 * Items a sync brings down were imported somewhere else, by whoever
	 * imported them there; recording them here would credit this person with
	 * every paper a collaborator added.
	 */
	this.notify = async function (action, type, ids, extraData) {
		if (type !== 'item') {
			return;
		}
		if (action === 'modify') {
			_noteEdits(ids, extraData);
			return;
		}
		if (action !== 'add') {
			return;
		}
		if (Zotero.Sync.Runner.syncInProgress
				&& ids.every(id => extraData?.[id]?.skipSelect)) {
			return;
		}
		let items = await Zotero.Items.getAsync(ids);
		for (let item of items) {
			if (!item || !item.isRegularItem() || item.library.libraryType == 'feed') {
				continue;
			}
			await Ahafrog.AI.Ledger.record({
				actor: Ahafrog.AI.Ledger.actors.human(),
				action: 'import',
				outputs: [`item:${item.key}`],
				// The title outlives the item, so a lineage still reads after
				// the paper is deleted
				data: { title: item.getDisplayTitle(), itemType: item.itemType },
				libraryID: item.libraryID
			});
		}
	};

	/**
	 * Saves that came from a note editor are a person's edits.
	 *
	 * Both editors (Zotero's and ahafrog-note) save through
	 * Zotero.EditorInstance, which tags the save with its noteEditorID. Code
	 * that writes a note -- an answer, a translation, a practice set -- calls
	 * setNote() and saves without it. So the tag is what tells a person's
	 * keystrokes from a model's output, without marking every writer.
	 */
	function _noteEdits(ids, extraData) {
		for (let id of ids) {
			if (!extraData?.[id]?.noteEditorID) {
				continue;
			}
			let pending = _pendingEdits.get(id);
			if (pending) {
				clearTimeout(pending.timer);
				pending.saves++;
			}
			else {
				pending = { saves: 1, since: Date.now() };
				_pendingEdits.set(id, pending);
			}
			pending.timer = setTimeout(() => {
				_flushEdit(id).catch(e => Zotero.logError(e));
			}, Ahafrog.AI.Ledger.Hooks.EDIT_SETTLE_MS);
		}
	}

	async function _flushEdit(id) {
		let pending = _pendingEdits.get(id);
		if (!pending) {
			return;
		}
		_pendingEdits.delete(id);
		clearTimeout(pending.timer);
		let note = await Zotero.Items.getAsync(id);
		if (!note || !note.isNote()) {
			return;
		}
		await Ahafrog.AI.Ledger.record({
			actor: Ahafrog.AI.Ledger.actors.human(),
			action: 'edit',
			inputs: [`note:${note.key}`],
			outputs: [`note:${note.key}`],
			data: { saves: pending.saves, since: pending.since },
			libraryID: note.libraryID
		});
	}

	/**
	 * Write any edits still settling (shutdown, tests).
	 */
	this.flushEdits = async function () {
		for (let id of [..._pendingEdits.keys()]) {
			await _flushEdit(id);
		}
	};

	/**
	 * A question and its answer in a conversation.
	 *
	 * The conversation note is the thing both events point at; the turn
	 * number says which exchange. The answer's inputs are what it cites and
	 * was given to cite: papers by key and page, database records by
	 * database and ID.
	 *
	 * @param {Object} options
	 * @param {Zotero.Item} options.note - the conversation note, once saved
	 * @param {String} options.question
	 * @param {Object} options.turn - the assistant turn ({ content, records })
	 * @param {Integer} options.turnIndex - the assistant turn's index
	 * @param {String} [options.surface] - Routing surface, for the model name
	 * @param {String} [options.kind] - 'chat' or 'web'
	 * @param {Function} [options.resolve] - (citationID) => truthy when the
	 *     citation is real; one the model invented is not a source
	 */
	this.recordExchange = _safe(async function ({ note, question, turn, turnIndex, surface, kind = 'chat', resolve }) {
		if (!note) {
			return;
		}
		let noteRef = `note:${note.key}`;
		// The answer exists because the person asked: the question is its
		// first input, which is what puts the person in its lineage
		let askID = await Ahafrog.AI.Ledger.record({
			actor: Ahafrog.AI.Ledger.actors.human(),
			action: 'ask',
			outputs: [noteRef],
			data: { turn: turnIndex - 1, question: String(question).slice(0, 2000) },
			libraryID: note.libraryID
		});
		await Ahafrog.AI.Ledger.record({
			actor: Ahafrog.AI.Ledger.actors.ai(_model(surface), PROMPT_VERSIONS[kind]),
			action: 'answer',
			inputs: [
				...(askID ? [`event:${askID}`] : []),
				...this.citedItems(turn.content).filter(id => !resolve || resolve(id)),
				...(turn.records || [])
			],
			outputs: [noteRef],
			data: { turn: turnIndex },
			libraryID: note.libraryID
		});
	});

	/**
	 * Database lookups behind an answer, one event per database.
	 *
	 * @param {Object[]} records - Ahafrog.AI.Connectors records
	 * @param {Object} [options]
	 * @param {Integer} [options.libraryID]
	 */
	this.recordLookups = _safe(async function (records, { libraryID } = {}) {
		let bySource = new Map();
		for (let record of records || []) {
			if (!bySource.has(record.source)) {
				bySource.set(record.source, []);
			}
			bySource.get(record.source).push(record);
		}
		for (let [source, found] of bySource) {
			await Ahafrog.AI.Ledger.record({
				actor: Ahafrog.AI.Ledger.actors.source(source),
				action: 'lookup',
				outputs: found,
				data: { titles: found.map(record => record.title) },
				libraryID
			});
		}
	});

	/**
	 * A PDF the person saved from the built-in browser (webBrowser/save.js).
	 *
	 * The generic import above says a paper arrived; this says from where --
	 * the address of the file, the page it was reached from, and whether it
	 * came through the person's institution (LibKey), which is what makes a
	 * paywalled PDF in the library traceable to the access that fetched it.
	 *
	 * @param {Object} saved
	 * @param {Zotero.Item} saved.item - the paper (or the bare attachment)
	 * @param {Zotero.Item} [saved.attachment]
	 * @param {String} saved.url
	 * @param {String} [saved.pageURL]
	 * @param {String} [saved.doi]
	 * @param {Boolean} [saved.viaInstitution]
	 * @param {Object} [saved.institution] - { libkeyLibraryID }
	 */
	this.recordBrowserImport = _safe(async function ({ item, attachment, url, pageURL, doi, viaInstitution, institution }) {
		await Ahafrog.AI.Ledger.record({
			actor: Ahafrog.AI.Ledger.actors.human(),
			action: 'import',
			inputs: doi ? [`record:DOI/${doi}`] : [],
			outputs: [item, attachment].filter(Boolean).map(i => `item:${i.key}`),
			data: {
				via: 'browser',
				url,
				pageURL: pageURL || null,
				viaInstitution: !!viaInstitution,
				institution: viaInstitution ? (institution || null) : null,
				title: item.getDisplayTitle()
			},
			libraryID: item.libraryID
		});
	});

	/**
	 * Papers a person picked from 找论文 (features/library/paperSearch.js)
	 * and brought into a project.
	 *
	 * Three steps, so an item's lineage reads back to the database: each
	 * database that returned the picked papers looked them up (one event per
	 * database, its records as outputs); the model ranked them, when it did;
	 * and the person decided to take each one -- that decision is the event
	 * that produces the item. The generic import above still fires for new
	 * items; this says where they were found and that a person chose them.
	 *
	 * @param {Object} options
	 * @param {Object[]} options.chosen - [{ paper, item, linked }]
	 * @param {Zotero.Collection} [options.collection]
	 * @param {String} [options.need] - what the person said they were after
	 * @param {String[]} [options.queries]
	 * @param {Object} [options.filters]
	 *
	 * A paper found from another (Cited by, Related, Versions) carries
	 * `via` (the kind) and `viaWork` (the OpenAlex ID it started from).
	 */
	this.recordPaperChoices = _safe(async function ({ chosen, collection, need, queries, filters }) {
		let Ledger = Ahafrog.AI.Ledger;
		let libraryID = collection?.libraryID ?? chosen[0]?.item.libraryID;
		let refsOf = paper => this.paperRecords(paper);
		let bySource = new Map();
		for (let { paper } of chosen) {
			for (let source of paper.sources || []) {
				if (!bySource.has(source)) {
					bySource.set(source, []);
				}
				bySource.get(source).push(paper);
			}
		}
		let lookupIDs = new Map();
		for (let [source, papers] of bySource) {
			let id = await Ledger.record({
				actor: Ledger.actors.source(source),
				action: 'lookup',
				outputs: papers.flatMap(refsOf),
				data: {
					query: need ? String(need).slice(0, 2000) : null,
					queries: queries || [],
					via: [...new Set(papers.map(p => p.via || 'search'))],
					titles: papers.map(p => p.title)
				},
				libraryID
			});
			if (id) {
				lookupIDs.set(source, id);
			}
		}
		let ranked = chosen.filter(({ paper }) => paper.why || typeof paper.score == 'number');
		let rankID = null;
		if (ranked.length) {
			rankID = await Ledger.record({
				actor: Ledger.actors.ai(_model(), 'paper-rank-1'),
				action: 'rank',
				inputs: [...lookupIDs.values()].map(id => `event:${id}`),
				outputs: ranked.flatMap(({ paper }) => refsOf(paper)),
				data: {
					need: need ? String(need).slice(0, 2000) : null,
					scores: ranked.map(({ paper }) => ({
						title: paper.title,
						score: paper.score ?? null,
						why: paper.why || '',
						method: paper.method || null
					}))
				},
				libraryID
			});
		}
		for (let { paper, item, linked } of chosen) {
			await Ledger.record({
				actor: Ledger.actors.human(),
				action: 'decide',
				decision: 'accept',
				inputs: [
					...refsOf(paper),
					...(paper.sources || []).filter(s => lookupIDs.has(s)).map(s => `event:${lookupIDs.get(s)}`),
					...(rankID && ranked.some(r => r.paper === paper) ? [`event:${rankID}`] : [])
				],
				outputs: [`item:${item.key}`, ...(collection ? [`collection:${collection.key}`] : [])],
				data: {
					via: paper.via || 'search',
					viaWork: paper.viaWork || null,
					title: item.getDisplayTitle(),
					// Already in the library: the decision was to file it
					// here, not to import it
					linked: !!linked,
					filters: filters || null
				},
				libraryID: item.libraryID
			});
		}
	});

	/**
	 * A 找论文 search record's ledger references: one per database ID it
	 * carries.
	 *
	 * @param {Object} paper
	 * @return {String[]}
	 */
	this.paperRecords = function (paper) {
		let refs = [];
		if (paper.openalex) {
			refs.push(`record:openalex/${paper.openalex}`);
		}
		if (paper.s2) {
			refs.push(`record:semanticscholar/${paper.s2}`);
		}
		if (paper.doi) {
			refs.push(`record:DOI/${paper.doi}`);
		}
		return refs;
	};

	/**
	 * The paper citations in an answer, as ledger references.
	 *
	 * @param {String} text
	 * @return {String[]}
	 */
	this.citedItems = function (text) {
		let refs = new Set();
		for (let match of String(text || '').matchAll(CITED_ITEM)) {
			refs.add(match[1]);
		}
		return [...refs];
	};

	// A hook that throws must not fail the answer it is recording
	function _safe(fn) {
		return async function (...args) {
			try {
				return await fn.apply(this, args);
			}
			catch (e) {
				Zotero.debug(`AI.Ledger: hook failed (${e})`, 1);
				return undefined;
			}
		};
	}

	function _model(surface) {
		let model = '';
		try {
			model = (surface && Ahafrog.AI.Routing?.modelFor(surface)) || '';
		}
		catch (e) {
			Zotero.debug(`AI.Ledger: no model for ${surface} (${e})`, 2);
		}
		return model || Zotero.Prefs.get('ai.model') || 'unknown-model';
	}
};
