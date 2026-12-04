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
 * A queue of AI proposals for a person to judge.
 *
 * Screening, answer review, citation checks and code approval all put a
 * person in front of what a model proposed. They share this one queue so the
 * person learns one way of working, and so its rules hold everywhere:
 *
 * - What needs a person comes first: flagged or low-confidence proposals are
 *   open, the rest fold into one "handled" line that can still be opened.
 * - The evidence is beside the proposal, never a window away.
 * - One key or click per judgment: A accept, R reject, E modify (with a
 *   reason). Folded proposals can be accepted together.
 * - The model's proposal and the person's judgment are separate ledger
 *   events. Overruling a model leaves its proposal on record.
 */

import { openCitation } from 'chrome://zotero/content/elements/utils/aiConversation.mjs';

// Below this a proposal is the person's to look at, whatever its flag says
export const CONFIDENT = 0.8;

/**
 * @param {Document} doc
 * @param {Object} options
 * @param {Object[]} options.proposals - { id, ref, title, proposal, evidence: [{ text, ref }],
 *     confidence (0..1), flagged, proposalEventID }
 * @param {Integer} [options.libraryID]
 * @param {Function} [options.onDecide] - (proposal, { decision, note, eventID }) after it is recorded
 * @return {Element}
 */
export function renderDecisionQueue(doc, { proposals, libraryID, onDecide }) {
	let root = doc.createElement('div');
	root.className = 'ai-decisions';

	let needsPerson = proposals.filter(needsAPerson);
	let handled = proposals.filter(p => !needsAPerson(p));

	let open = doc.createElement('div');
	open.className = 'ai-decisions-open';
	for (let proposal of needsPerson) {
		open.append(_renderRow(doc, proposal, { libraryID, onDecide }));
	}
	root.append(open);

	if (handled.length) {
		let folded = doc.createElement('details');
		folded.className = 'ai-decisions-handled';
		let summary = doc.createElement('summary');
		doc.l10n.setAttributes(summary, 'ai-decisions-handled', { count: handled.length });
		folded.append(summary);

		let acceptAll = doc.createElement('button');
		acceptAll.type = 'button';
		acceptAll.className = 'ai-decisions-accept-all';
		doc.l10n.setAttributes(acceptAll, 'ai-decisions-accept-all', { count: handled.length });
		let rows = handled.map(p => _renderRow(doc, p, { libraryID, onDecide }));
		acceptAll.addEventListener('click', async () => {
			acceptAll.disabled = true;
			for (let row of rows) {
				if (!row.dataset.decision) {
					await row._decide('accept');
				}
			}
		});
		folded.append(acceptAll, ...rows);
		root.append(folded);
	}
	return root;
}

/**
 * Whether a proposal waits on a person rather than folding away.
 */
export function needsAPerson(proposal) {
	return Boolean(proposal.flagged)
		|| !(typeof proposal.confidence == 'number' && proposal.confidence >= CONFIDENT);
}

function _renderRow(doc, proposal, { libraryID, onDecide }) {
	let row = doc.createElement('div');
	row.className = 'ai-decision';
	row.tabIndex = 0;
	if (proposal.flagged) {
		row.classList.add('flagged');
	}

	let title = doc.createElement('div');
	title.className = 'ai-decision-title';
	title.textContent = proposal.title || '';

	let says = doc.createElement('div');
	says.className = 'ai-decision-proposal';
	says.textContent = proposal.proposal || '';

	row.append(title, says);

	if (proposal.evidence?.length) {
		let evidence = doc.createElement('ul');
		evidence.className = 'ai-decision-evidence';
		for (let piece of proposal.evidence) {
			let li = doc.createElement('li');
			let quote = doc.createElement('q');
			quote.textContent = piece.text;
			li.append(quote);
			let link = _evidenceLink(doc, piece.ref, libraryID);
			if (link) {
				li.append(' ', link);
			}
			evidence.append(li);
		}
		row.append(evidence);
	}

	let actions = doc.createElement('div');
	actions.className = 'ai-decision-actions';
	let buttons = {};
	for (let decision of ['accept', 'reject', 'modify']) {
		let button = doc.createElement('button');
		button.type = 'button';
		button.className = `ai-decision-${decision}`;
		doc.l10n.setAttributes(button, `ai-decision-${decision}`);
		button.addEventListener('click', () => row._decide(decision));
		buttons[decision] = button;
		actions.append(button);
	}
	let reason = doc.createElement('input');
	reason.type = 'text';
	reason.className = 'ai-decision-reason';
	reason.hidden = true;
	doc.l10n.setAttributes(reason, 'ai-decision-reason');
	let state = doc.createElement('span');
	state.className = 'ai-decision-state';
	actions.append(reason, state);
	row.append(actions);

	row._decide = async (decision) => {
		if (row.dataset.decision) {
			return;
		}
		// Modifying needs the person's words: the first press asks for them,
		// Enter in the field records them
		if (decision == 'modify' && reason.hidden) {
			reason.hidden = false;
			reason.focus();
			return;
		}
		let note = reason.value.trim() || undefined;
		if (decision == 'modify' && !note) {
			reason.focus();
			return;
		}
		Object.values(buttons).forEach(b => b.disabled = true);
		let eventID = await Ahafrog.AI.Ledger.record({
			actor: Ahafrog.AI.Ledger.actors.human(),
			action: 'decide',
			decision,
			note,
			inputs: [
				proposal.ref,
				...(proposal.proposalEventID ? [`event:${proposal.proposalEventID}`] : [])
			],
			data: proposal.kind ? { kind: proposal.kind } : undefined,
			libraryID
		});
		row.dataset.decision = decision;
		doc.l10n.setAttributes(state, `ai-decision-done-${decision}`);
		reason.hidden = true;
		onDecide?.(proposal, { decision, note, eventID });
	};

	reason.addEventListener('keydown', (event) => {
		if (event.key == 'Enter') {
			event.preventDefault();
			row._decide('modify');
		}
	});
	row.addEventListener('keydown', (event) => {
		if (event.target != row || event.ctrlKey || event.metaKey || event.altKey) {
			return;
		}
		let decision = { a: 'accept', r: 'reject', e: 'modify' }[event.key.toLowerCase()];
		if (decision) {
			event.preventDefault();
			row._decide(decision);
		}
	});
	return row;
}

function _evidenceLink(doc, ref, libraryID) {
	let match = /^item:([A-Z0-9]{8})(?:#p(\d+))?$/.exec(ref || '');
	if (!match || !libraryID) {
		return null;
	}
	let item = Zotero.Items.getByLibraryAndKey(libraryID, match[1]);
	if (!item) {
		return null;
	}
	let page = match[2] ? Number(match[2]) : null;
	let link = doc.createElement('a');
	link.className = 'ai-decision-source';
	link.href = '#';
	let label = item.getField('firstCreator') || item.getDisplayTitle();
	link.textContent = page ? `${label}, p. ${page}` : label;
	link.addEventListener('click', (event) => {
		event.preventDefault();
		openCitation({ item, page });
	});
	return link;
}
