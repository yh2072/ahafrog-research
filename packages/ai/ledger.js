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
 * The provenance ledger: who did what, from what, to what.
 *
 * Every feature that imports, answers, edits, reviews or decides writes one
 * event here, and every "where did this come from" view reads it back. An
 * event names its actor -- a person, a model, or a data source -- and points
 * at its inputs and outputs with the reference forms the rest of the app
 * already cites (item:KEY#p12, record:UniProt/P00533, ...). Following outputs
 * back to inputs is the lineage of anything; counting events by actor is the
 * human watermark.
 *
 * The ledger only grows. A person changing what a model wrote is a new
 * "edit" event, never a rewrite of the old one, so a contribution can always
 * be traced to whoever made it.
 *
 * Writing to the ledger never breaks the feature that writes: record()
 * swallows its own failures and returns null.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.Ledger = new function () {
	const ACTOR_KINDS = ['human', 'ai', 'source'];
	const DECISIONS = ['accept', 'reject', 'modify'];
	// What each reference form looks like once normalized. A key is the
	// eight-character Zotero key; a record is "<database>/<its own ID>"
	const REF_PATTERNS = [
		/^item:[A-Z0-9]{8}(?:#[pf]\d+)?$/,
		/^note:[A-Z0-9]{8}$/,
		/^collection:[A-Z0-9]{8}$/,
		/^record:[^/\s]+\/\S+$/,
		/^artifact:[^@\s]+@\S+$/,
		/^event:[0-9a-f]{64}$/,
		/^skill:\S+$/
	];
	const DEFAULT_DEPTH = 6;
	const MAX_LINEAGE_EVENTS = 200;

	/**
	 * The person at the keyboard, as the ledger names them.
	 *
	 * An aha-research account will supply this once sign-in exists; until
	 * then everyone is the local user. This is the one place that changes.
	 *
	 * @type {Function|null} () => String|null
	 */
	this.identityProvider = null;

	this.actors = {
		human: () => {
			let id = null;
			try {
				id = Ahafrog.AI.Ledger.identityProvider?.();
			}
			catch (e) {
				Zotero.debug(`AI.Ledger: identity lookup failed (${e})`, 2);
			}
			return { kind: 'human', id: id || 'local' };
		},
		ai: (model, promptVersion) => ({
			kind: 'ai',
			id: `${model || 'unknown-model'}@${promptVersion || 'unversioned'}`
		}),
		source: name => ({ kind: 'source', id: String(name || 'unknown-source') })
	};

	/**
	 * A reference in its one stored form, or null for anything else.
	 *
	 * The chat's per-turn "record:2" is not stable across turns, so records
	 * are written by database and ID; pass the record object for those.
	 *
	 * @param {String|Object} ref - a reference string, or a connector record
	 * @return {String|null}
	 */
	this.ref = function (ref) {
		if (ref && typeof ref == 'object' && ref.source && ref.id) {
			ref = `record:${String(ref.source).replace(/[\s/]+/g, '')}/${ref.id}`;
		}
		if (typeof ref != 'string') {
			return null;
		}
		let trimmed = ref.trim();
		return REF_PATTERNS.some(re => re.test(trimmed)) ? trimmed : null;
	};

	/**
	 * Write one event.
	 *
	 * @param {Object} event
	 * @param {Object} event.actor - from Ahafrog.AI.Ledger.actors
	 * @param {String} event.action - a verb: import, ask, answer, edit, lookup,
	 *     cites, review, decide, run, export ...
	 * @param {Array} [event.inputs] - references (see ref())
	 * @param {Array} [event.outputs]
	 * @param {String} [event.decision] - accept | reject | modify, for "decide"
	 * @param {String} [event.note] - a person's reason, in their words
	 * @param {Object} [event.data] - small JSON detail the views may show
	 * @param {Integer} [event.libraryID]
	 * @param {Integer} [event.at] - ms since epoch; now by default
	 * @return {Promise<String|null>} the event ID, or null if it was not written
	 */
	this.record = async function (event) {
		try {
			let normalized = this._normalize(event);
			await Ahafrog.AI.Ledger.Store.append(normalized);
			return normalized.id;
		}
		catch (e) {
			Zotero.debug(`AI.Ledger: not recorded (${e})`, 1);
			return null;
		}
	};

	this._normalize = function ({ actor, action, inputs, outputs, decision, note, data, libraryID, at }) {
		if (!actor || !ACTOR_KINDS.includes(actor.kind) || !actor.id) {
			throw new Error(`invalid actor ${JSON.stringify(actor)}`);
		}
		if (!/^[a-z][a-z-]*$/.test(action || '')) {
			throw new Error(`invalid action ${JSON.stringify(action)}`);
		}
		if (decision !== undefined && decision !== null && !DECISIONS.includes(decision)) {
			throw new Error(`invalid decision ${JSON.stringify(decision)}`);
		}
		let refs = (list) => {
			let seen = new Set();
			for (let raw of list || []) {
				let ref = this.ref(raw);
				if (ref) {
					seen.add(ref);
				}
				else {
					Zotero.debug(`AI.Ledger: dropped reference ${JSON.stringify(raw)}`, 2);
				}
			}
			return [...seen].sort();
		};
		let event = {
			at: Number.isInteger(at) ? at : Date.now(),
			actorKind: actor.kind,
			actor: actor.id,
			action,
			inputs: refs(inputs),
			outputs: refs(outputs),
			decision: decision || null,
			note: note ? String(note) : null,
			data: data === undefined ? null : data,
			libraryID: Number.isInteger(libraryID) ? libraryID : null
		};
		event.id = _sha256(JSON.stringify([
			event.at,
			event.actorKind,
			event.actor,
			event.action,
			event.inputs,
			event.outputs,
			event.decision,
			event.note,
			event.data,
			event.libraryID
		]));
		return event;
	};

	/**
	 * Where something came from: the events that produced it, then the
	 * events that produced their inputs, and so on back.
	 *
	 * @param {String|Object} ref
	 * @param {Object} [options]
	 * @param {Integer} [options.depth] - how many steps back to follow
	 * @return {Promise<Object[]>} events, oldest first, each with inputs and outputs
	 */
	this.lineage = async function (ref, { depth = DEFAULT_DEPTH } = {}) {
		let start = this.ref(ref);
		if (!start) {
			return [];
		}
		return _walk(await Ahafrog.AI.Ledger.Store.producing([start]), depth, new Set([start]));
	};

	/**
	 * The lineage of one event: the event, then whatever produced its inputs.
	 *
	 * A conversation note is the output of every answer in it, so the
	 * lineage of the note mixes all its turns. One answer's sources start
	 * from that answer's own event.
	 *
	 * @param {Object} event - as read from the store
	 * @param {Object} [options] - { depth }
	 * @return {Promise<Object[]>} oldest first
	 */
	this.trace = async function (event, { depth = DEFAULT_DEPTH } = {}) {
		return _walk([event], depth, new Set(event.outputs));
	};

	/**
	 * The ledger's event for one answer in a conversation.
	 *
	 * @param {String} noteRef - "note:KEY" of the conversation
	 * @param {Integer} turn - the answer's index in the conversation
	 * @return {Promise<Object|null>}
	 */
	this.answerEvent = async function (noteRef, turn) {
		let normalized = this.ref(noteRef);
		if (!normalized) {
			return null;
		}
		let events = await Ahafrog.AI.Ledger.Store.producing([normalized]);
		return events
			.filter(event => event.action == 'answer' && event.data?.turn === turn)
			.sort((a, b) => b.at - a.at)[0] || null;
	};

	async function _walk(firstEvents, depth, visited) {
		let found = new Map();
		let events = firstEvents;
		for (let step = 0; step < depth && events.length; step++) {
			let next = [];
			for (let event of events) {
				if (found.has(event.id)) {
					continue;
				}
				found.set(event.id, event);
				for (let input of event.inputs) {
					// A page or figure of a paper came from wherever the
					// paper did
					for (let ref of [input, input.replace(/#[pf]\d+$/, '')]) {
						if (!visited.has(ref)) {
							visited.add(ref);
							next.push(ref);
						}
					}
				}
			}
			if (found.size >= MAX_LINEAGE_EVENTS || !next.length) {
				break;
			}
			// An event named as an input is that event itself, not whatever
			// produced a thing
			let named = next.filter(ref => ref.startsWith('event:'));
			let things = next.filter(ref => !ref.startsWith('event:'));
			events = [
				...(named.length
					? await Ahafrog.AI.Ledger.Store.get(named.map(ref => ref.slice('event:'.length)))
					: []),
				...(things.length ? await Ahafrog.AI.Ledger.Store.producing(things) : [])
			];
		}
		return [...found.values()].sort((a, b) => a.at - b.at);
	}

	/**
	 * Who did how much to a set of things: events touching them, counted by
	 * kind of actor and by action.
	 *
	 * @param {Array} refs
	 * @return {Promise<Object>} { human: { edit: 3, decide: 12 }, ai: {...}, source: {...} }
	 */
	this.contributions = async function (refs) {
		let normalized = (refs || []).map(ref => this.ref(ref)).filter(Boolean);
		let counts = { human: {}, ai: {}, source: {} };
		if (!normalized.length) {
			return counts;
		}
		for (let event of await Ahafrog.AI.Ledger.Store.touching(normalized)) {
			let byAction = counts[event.actorKind];
			byAction[event.action] = (byAction[event.action] || 0) + 1;
		}
		return counts;
	};

	/**
	 * What a thing was used for: events that took it, or a page or figure
	 * of it, as an input. Newest first.
	 *
	 * @param {String|Object} ref
	 * @return {Promise<Object[]>}
	 */
	this.usesOf = async function (ref) {
		let normalized = this.ref(ref);
		if (!normalized) {
			return [];
		}
		let events = await Ahafrog.AI.Ledger.Store.using([normalized.replace(/#[pf]\d+$/, '')]);
		return events.sort((a, b) => b.at - a.at);
	};

	/**
	 * The judgments people have made about a thing, newest first.
	 *
	 * @param {String|Object} ref
	 * @return {Promise<Object[]>}
	 */
	this.decisionsFor = async function (ref) {
		let normalized = this.ref(ref);
		if (!normalized) {
			return [];
		}
		let events = await Ahafrog.AI.Ledger.Store.touching([normalized]);
		return events
			.filter(event => event.action == 'decide')
			.sort((a, b) => b.at - a.at);
	};

	function _sha256(text) {
		let hasher = Cc['@mozilla.org/security/hash;1'].createInstance(Ci.nsICryptoHash);
		hasher.init(hasher.SHA256);
		let bytes = new TextEncoder().encode(text);
		hasher.update(bytes, bytes.length);
		let raw = hasher.finish(false);
		let hex = '';
		for (let i = 0; i < raw.length; i++) {
			hex += raw.charCodeAt(i).toString(16).padStart(2, '0');
		}
		return hex;
	}
};
