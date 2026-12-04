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
 * "Where did this come from": a ledger lineage drawn as a timeline.
 *
 * Every surface that shows provenance -- an answer, a note, an item -- uses
 * this, so a person, a model and a database look the same everywhere, and a
 * reference always opens the same way it does from a citation.
 *
 * Loading is lazy: the ledger is read when the reader asks, not when the
 * answer is drawn, because most answers are never traced.
 */

import { citationLabel, openCitation } from 'chrome://zotero/content/elements/utils/aiConversation.mjs';

const ACTOR_KINDS = ['human', 'ai', 'source'];

/**
 * A "来源" toggle that loads and draws a lineage beneath itself.
 *
 * @param {Document} doc
 * @param {Object} options
 * @param {Function} options.load - () => Promise<Object[]> ledger events, oldest first
 * @param {Integer} [options.libraryID]
 * @return {Element}
 */
export function renderProvenanceToggle(doc, { load, libraryID }) {
	let box = doc.createElement('div');
	box.className = 'ai-provenance';

	let toggle = doc.createElement('button');
	toggle.type = 'button';
	toggle.className = 'ai-provenance-toggle';
	toggle.setAttribute('aria-expanded', 'false');
	doc.l10n.setAttributes(toggle, 'ai-provenance-show');

	let body = doc.createElement('div');
	body.className = 'ai-provenance-body';
	body.hidden = true;

	let loaded = false;
	toggle.addEventListener('click', async () => {
		let open = body.hidden;
		body.hidden = !open;
		toggle.setAttribute('aria-expanded', String(open));
		if (!open || loaded) {
			return;
		}
		loaded = true;
		doc.l10n.setAttributes(body, 'ai-provenance-loading');
		try {
			let events = await load();
			body.removeAttribute('data-l10n-id');
			body.replaceChildren(renderLineage(doc, events, { libraryID }));
		}
		catch (e) {
			Zotero.logError(e);
			loaded = false;
			doc.l10n.setAttributes(body, 'ai-provenance-failed');
		}
	});

	box.append(toggle, body);
	return box;
}

/**
 * Draw ledger events as a timeline, with a count of who contributed what.
 *
 * @param {Document} doc
 * @param {Object[]} events - oldest first
 * @param {Object} [options] - { libraryID }
 * @return {Element}
 */
export function renderLineage(doc, events, { libraryID } = {}) {
	let root = doc.createElement('div');
	root.className = 'ai-provenance-lineage';
	if (!events.length) {
		let empty = doc.createElement('p');
		empty.className = 'ai-provenance-empty';
		doc.l10n.setAttributes(empty, 'ai-provenance-none');
		root.append(empty);
		return root;
	}

	root.append(renderWatermark(doc, events));

	let list = doc.createElement('ol');
	list.className = 'ai-provenance-events';
	// A step that fed another is named by its place in this list, not by its hash
	let steps = new Map(events.map((event, i) => [event.id, i + 1]));
	for (let event of events) {
		list.append(_renderEvent(doc, event, libraryID ?? event.libraryID, steps));
	}
	root.append(list);
	return root;
}

/**
 * How many steps a person, a model and a data source each took: the human
 * watermark of whatever these events produced.
 */
export function renderWatermark(doc, events) {
	let counts = { human: 0, ai: 0, source: 0 };
	for (let event of events) {
		counts[event.actorKind]++;
	}
	let line = doc.createElement('div');
	line.className = 'ai-provenance-watermark';
	for (let kind of ACTOR_KINDS) {
		if (!counts[kind]) {
			continue;
		}
		let chip = doc.createElement('span');
		chip.className = `ai-provenance-chip ${kind}`;
		doc.l10n.setAttributes(chip, `ai-provenance-count-${kind}`, { count: counts[kind] });
		line.append(chip);
	}
	return line;
}

function _renderEvent(doc, event, libraryID, steps = new Map()) {
	let row = doc.createElement('li');
	row.className = `ai-provenance-event ${event.actorKind}`;
	if (steps.has(event.id)) {
		row.dataset.step = steps.get(event.id);
	}

	let head = doc.createElement('div');
	head.className = 'ai-provenance-head';

	let actor = doc.createElement('span');
	actor.className = `ai-provenance-actor ${event.actorKind}`;
	doc.l10n.setAttributes(actor, `ai-provenance-actor-${event.actorKind}`, {
		name: _actorName(event)
	});

	let action = doc.createElement('span');
	action.className = 'ai-provenance-action';
	// An action this build has no words for still says what it was
	action.textContent = event.action;
	doc.l10n.setAttributes(action, `ai-provenance-action-${event.action}`);

	let time = doc.createElement('time');
	time.className = 'ai-provenance-time';
	time.dateTime = new Date(event.at).toISOString();
	time.textContent = new Date(event.at).toLocaleString();

	head.append(actor, action, time);
	row.append(head);

	let detail = _detail(event);
	if (detail) {
		let p = doc.createElement('div');
		p.className = 'ai-provenance-detail';
		// The question or title as recorded; never markup
		p.textContent = detail;
		row.append(p);
	}

	let refs = [...event.inputs, ...event.outputs.filter(ref => !event.inputs.includes(ref))];
	let shown = refs.filter(ref => (!ref.startsWith('note:') || event.action != 'answer')
		// A step outside this list has nothing to point at
		&& (!ref.startsWith('event:') || steps.has(ref.slice(6))));
	if (shown.length) {
		let list = doc.createElement('div');
		list.className = 'ai-provenance-refs';
		let links = shown.map(ref => _renderRef(doc, ref, event, libraryID, steps));
		list.append(...links.slice(0, REFS_SHOWN));
		if (links.length > REFS_SHOWN) {
			let more = doc.createElement('button');
			more.type = 'button';
			more.className = 'ai-provenance-refs-more';
			doc.l10n.setAttributes(more, 'ai-provenance-refs-more', { count: links.length - REFS_SHOWN });
			more.addEventListener('click', () => more.replaceWith(...links.slice(REFS_SHOWN)));
			list.append(more);
		}
		row.append(list);
	}
	return row;
}

const REFS_SHOWN = 4;

// Where a database record lives on the web, by source
const RECORD_URLS = {
	doi: id => `https://doi.org/${id}`,
	openalex: id => `https://openalex.org/${id}`,
	semanticscholar: id => `https://www.semanticscholar.org/paper/${id}`,
	pubmed: id => `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
	arxiv: id => `https://arxiv.org/abs/${id}`
};

function _actorName(event) {
	if (event.actorKind == 'ai') {
		// "model@prompt-version": the model is what a reader recognises
		return event.actor.split('@')[0];
	}
	return event.actor;
}

function _detail(event) {
	let data = event.data || {};
	if (event.note) {
		return event.note;
	}
	if (data.question) {
		return data.question;
	}
	if (event.action == 'import' && data.title) {
		return data.title;
	}
	return '';
}

function _renderRef(doc, ref, event, libraryID, steps = new Map()) {
	let link = doc.createElement('a');
	link.className = 'ai-provenance-ref';
	link.href = '#';

	let item = /^item:([A-Z0-9]{8})(?:#([pf])(\d+))?$/.exec(ref);
	let record = /^record:([^/]+)\/(.+)$/.exec(ref);
	let note = /^note:([A-Z0-9]{8})$/.exec(ref);
	let collection = /^collection:([A-Z0-9]{8})$/.exec(ref);
	let key = item?.[1] || note?.[1];

	if (ref.startsWith('event:')) {
		let n = steps.get(ref.slice(6));
		link.classList.add('step');
		doc.l10n.setAttributes(link, 'ai-provenance-ref-step', { n });
		link.addEventListener('click', (e) => {
			e.preventDefault();
			let row = link.closest('.ai-provenance-events')?.querySelector(`[data-step="${n}"]`);
			row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
			row?.classList.add('flash');
			setTimeout(() => row?.classList.remove('flash'), 1200);
		});
		return link;
	}
	if (collection) {
		let target = libraryID ? Zotero.Collections.getByLibraryAndKey(libraryID, collection[1]) : null;
		link.textContent = target ? target.name : ref;
		link.removeAttribute('href');
		return link;
	}

	if (key) {
		let target = libraryID ? Zotero.Items.getByLibraryAndKey(libraryID, key) : null;
		if (!target) {
			// The ledger outlives the library: say what it was and that it is gone
			let gone = doc.createElement('span');
			gone.className = 'ai-provenance-ref gone';
			doc.l10n.setAttributes(gone, 'ai-provenance-ref-gone', {
				name: (event.action == 'import' && event.data?.title) || ref
			});
			return gone;
		}
		// Labelled and opened as the same citation in the answer would be:
		// a page says which page, a figure which figure
		let resolved = { item: target, page: item?.[2] == 'p' ? Number(item[3]) : null };
		if (item?.[2] == 'f') {
			resolved = Object.assign(
				resolved,
				Ahafrog.AI.MainFigures?.lookupCitation?.(ref) || {},
				{ item: target, figureId: `f${item[3]}` }
			);
		}
		link.textContent = citationLabel(resolved, ref);
		link.title = target.getDisplayTitle();
		link.addEventListener('click', (e) => {
			e.preventDefault();
			openCitation(resolved);
		});
		return link;
	}
	if (record) {
		let [, source, id] = record;
		link.textContent = `${source == 'doi' ? 'DOI' : source} ${id}`;
		link.classList.add('record');
		let url = RECORD_URLS[source.toLowerCase()]?.(id);
		if (url) {
			link.href = url;
			link.addEventListener('click', (e) => {
				e.preventDefault();
				Zotero.launchURL(url);
			});
		}
		else {
			link.removeAttribute('href');
		}
		return link;
	}
	link.textContent = ref;
	link.removeAttribute('href');
	return link;
}
