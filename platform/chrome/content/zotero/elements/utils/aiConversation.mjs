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
 * Rendering shared by every surface that shows a conversation.
 *
 * The notebook tab and the reader's single-source chat draw the same thing from
 * the same Ahafrog.AI.Chat.Session, and the part worth not duplicating is the
 * citation handling: an ID the session can't resolve must render as plain text,
 * and that rule has to hold identically everywhere. Two copies of it would be
 * two places for it to quietly stop holding.
 */

import { renderMathInElement } from 'chrome://zotero/content/elements/utils/aiMath.mjs';
import { renderProvenanceToggle } from 'chrome://zotero/content/elements/utils/aiProvenance.mjs';

// item:ABCD1234, note:ABCD1234, item:ABCD1234#p12, item:ABCD1234#f0, or a
// database record, record:2
const CITATION_PATTERN = /\[((?:item|note):[A-Z0-9]{8}(?:#(?:p\d+|f\d+))?|record:\d{1,2})\]/g;

/**
 * Render one turn into a bubble element.
 *
 * @param {Document} doc
 * @param {Object} message - { role, content }
 * @param {Integer} messageIndex - position in the session, for citation lookup
 * @param {Object} session - Ahafrog.AI.Chat.Session
 * @param {Function} onOpenCitation - called with a resolved citation on click
 * @return {Element}
 */
export function renderMessage(doc, message, messageIndex, session, onOpenCitation) {
	let bubble = doc.createElement('div');
	bubble.className = `ai-message ${message.role}`;
	if (message.role === 'user') {
		// The question is the user's own text and is never markup
		bubble.textContent = message.content;
	}
	else {
		bubble.innerHTML = Ahafrog.AI.Markdown.toHTML(message.content);
		// Math before citations: both walk text nodes; formulas must not sit
		// inside a citation label, and citation keys must not be eaten as $tex$
		renderMathInElement(bubble);
		linkifyCitations(doc, bubble, messageIndex, session, onOpenCitation);
		if (message.lookups && message.lookups.length) {
			bubble.prepend(renderLookups(doc, message.lookups));
		}
		if (message.toolProposal && messageIndex >= 0) {
			bubble.append(renderToolProposal(doc, message.toolProposal, messageIndex, session));
		}
		if (messageIndex >= 0 && session?.note) {
			bubble.append(renderProvenanceToggle(doc, {
				libraryID: session.libraryID,
				load: async () => {
					let event = await Ahafrog.AI.Ledger.answerEvent(`note:${session.note.key}`, messageIndex);
					return event ? Ahafrog.AI.Ledger.trace(event) : [];
				}
			}));
		}
	}
	return bubble;
}

/**
 * What the answer went and looked up before writing itself.
 *
 * Above the answer, not below it: the queries are how a reader judges whether
 * the answer searched for the right thing, and that judgement belongs before
 * reading it rather than after. Collapsed, because most of the time the answer
 * is the point.
 *
 * @param {Document} doc
 * @param {Object[]} lookups - { tool, label, why }
 * @return {Element}
 */
export function renderLookups(doc, lookups) {
	let box = doc.createElement('details');
	box.className = 'ai-lookups';

	let summary = doc.createElement('summary');
	summary.className = 'ai-lookups-summary';
	doc.l10n.setAttributes(summary, 'ai-lookups-summary', { count: lookups.length });
	box.append(summary);

	let list = doc.createElement('ul');
	list.className = 'ai-lookups-list';
	for (let lookup of lookups) {
		let row = doc.createElement('li');
		row.className = 'ai-lookup';
		let what = doc.createElement('span');
		what.className = 'ai-lookup-label';
		// The model's own query, as text: it is model output, never markup
		what.textContent = lookup.label || lookup.tool || '';
		row.append(what);
		if (lookup.why) {
			let why = doc.createElement('span');
			why.className = 'ai-lookup-why';
			why.textContent = lookup.why;
			row.append(why);
		}
		list.append(row);
	}
	box.append(list);
	return box;
}

/**
 * A paper-agent call the model proposed, waiting on the researcher.
 *
 * The model can only propose; this card is the only thing that runs it. When
 * it finishes, the card fires "ai-conversation-changed" (bubbling) so the
 * surface redraws the turn with the answer the result completed.
 */
export function renderToolProposal(doc, proposal, messageIndex, session) {
	let card = doc.createElement('div');
	card.className = 'ai-tool-proposal';
	card.dataset.status = proposal.status;

	let head = doc.createElement('div');
	head.className = 'ai-tool-proposal-head';
	let title = doc.createElement('span');
	title.className = 'ai-tool-proposal-title';
	doc.l10n.setAttributes(title, 'ai-tool-proposal-title', { tool: proposal.tool.replace(/^[A-Z0-9]{8}__/, '') });
	head.append(title);

	let why = doc.createElement('div');
	why.className = 'ai-tool-proposal-why';
	why.textContent = proposal.why || '';
	why.hidden = !proposal.why;

	let args = doc.createElement('pre');
	args.className = 'ai-tool-proposal-args';
	args.textContent = JSON.stringify(proposal.args, null, 1);

	let footer = doc.createElement('div');
	footer.className = 'ai-tool-proposal-actions';
	let changed = () => card.dispatchEvent(new (doc.defaultView.CustomEvent)('ai-conversation-changed', { bubbles: true }));
	if (proposal.status == 'proposed') {
		let run = doc.createElement('button');
		run.type = 'button';
		run.className = 'ai-tool-proposal-run';
		doc.l10n.setAttributes(run, 'ai-tool-proposal-run');
		let decline = doc.createElement('button');
		decline.type = 'button';
		decline.className = 'ai-tool-proposal-decline';
		doc.l10n.setAttributes(decline, 'ai-tool-proposal-decline');
		run.addEventListener('click', async () => {
			run.disabled = decline.disabled = true;
			card.dataset.status = 'running';
			doc.l10n.setAttributes(run, 'ai-tool-proposal-running');
			try {
				await session.runToolProposal(messageIndex);
			}
			catch (e) {
				Zotero.logError(e);
			}
			changed();
		});
		decline.addEventListener('click', async () => {
			await session.dismissToolProposal(messageIndex);
			changed();
		});
		footer.append(run, decline);
	}
	else {
		let state = doc.createElement('span');
		state.className = 'ai-tool-proposal-state';
		let id = {
			done: 'ai-tool-proposal-done',
			failed: 'ai-tool-proposal-failed',
			declined: 'ai-tool-proposal-declined',
			running: 'ai-tool-proposal-running'
		}[proposal.status] || 'ai-tool-proposal-declined';
		doc.l10n.setAttributes(state, id, {
			run: (proposal.runId || '').slice(0, 8),
			error: proposal.error || ''
		});
		footer.append(state);
	}
	card.append(head, why, args, footer);
	return card;
}

/**
 * Turn [item:KEY] into a link (or figure thumb), in place.
 *
 * Walks text nodes rather than rewriting the HTML string. The answer is model
 * output, so a string replace could land inside an attribute it happened to
 * match; a text node can only ever hold text.
 *
 * An ID the session can't resolve is left exactly as it was written. That is the
 * whole defence against a fabricated citation -- a key the model invented was
 * never in that turn's context index, so it cannot become a link that goes
 * somewhere plausible but wrong.
 */
export function linkifyCitations(doc, root, messageIndex, session, onOpenCitation) {
	let walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	let textNodes = [];
	while (walker.nextNode()) {
		textNodes.push(walker.currentNode);
	}

	for (let node of textNodes) {
		CITATION_PATTERN.lastIndex = 0;
		if (!CITATION_PATTERN.test(node.nodeValue)) {
			continue;
		}
		CITATION_PATTERN.lastIndex = 0;

		let fragment = doc.createDocumentFragment();
		let last = 0;
		let match;
		while ((match = CITATION_PATTERN.exec(node.nodeValue))) {
			fragment.append(node.nodeValue.slice(last, match.index));

			let resolved = session.resolveCitation(match[1], messageIndex);
			if (resolved?.figureDataURL || resolved?.figurePath) {
				let thumb = doc.createElement('button');
				thumb.type = 'button';
				thumb.className = 'ai-citation-figure';
				thumb.title = citationLabel(resolved, match[1]);
				let img = doc.createElement('img');
				img.className = 'ai-citation-figure-img';
				img.alt = citationLabel(resolved, match[1]);
				img.src = resolved.figureDataURL || Zotero.File.pathToFileURI(resolved.figurePath);
				thumb.append(img);
				thumb.addEventListener('click', (event) => {
					event.preventDefault();
					onOpenCitation(resolved);
				});
				fragment.append(thumb);
			}
			else if (resolved?.record) {
				// A database page, not a paper: it opens in the browser, and
				// there is no page or claim to look for
				let link = doc.createElement('a');
				link.className = 'ai-citation ai-citation-record';
				link.textContent = citationLabel(resolved, match[1]);
				link.title = resolved.record.title;
				link.href = '#';
				link.addEventListener('click', (event) => {
					event.preventDefault();
					if (resolved.uri) {
						Zotero.launchURL(resolved.uri);
					}
				});
				fragment.append(link);
			}
			else if (resolved) {
				let link = doc.createElement('a');
				link.className = 'ai-citation';
				link.textContent = citationLabel(resolved, match[1]);
				link.href = '#';
				link.addEventListener('click', (event) => {
					event.preventDefault();
					// The sentence the citation closes: what to look for in the paper
					onOpenCitation(Object.assign({}, resolved, { claim: claimBefore(doc, link) }));
				});
				fragment.append(link);
			}
			else {
				fragment.append(match[0]);
			}
			last = match.index + match[0].length;
		}
		fragment.append(node.nodeValue.slice(last));
		node.replaceWith(fragment);
	}
}

/**
 * The sentence of an answer that a citation link closes: the text of its
 * block up to the link, other citations taken out, last sentence kept.
 */
export function claimBefore(doc, link) {
	let block = link.closest('p, li, td, blockquote, div') || link.parentNode;
	let range = doc.createRange();
	range.setStart(block, 0);
	range.setEndBefore(link);
	// Other citations in the same sentence are links too; only words count
	let fragment = range.cloneContents();
	for (let other of fragment.querySelectorAll('.ai-citation, .ai-citation-figure')) {
		other.remove();
	}
	let text = fragment.textContent.replace(/[[(（【]\s*[\])）】]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	let sentences = text.match(/[^.!?\u3002\uff01\uff1f]+[.!?\u3002\uff01\uff1f]*/g) || [];
	let claim = sentences.pop() || '';
	if (claim.trim().length < 15 && sentences.length) {
		claim = sentences.pop() + claim;
	}
	return claim.trim();
}

/**
 * What a citation reads as. The key means nothing to a person, so it's replaced
 * by the thing it points at.
 */
export function citationLabel(resolved, id) {
	if (resolved.record) {
		return `${resolved.record.source} ${resolved.record.id}`;
	}
	let item = resolved.item;
	if (!item) {
		return id;
	}
	let label;
	if (item.isNote()) {
		label = item.getNoteTitle();
	}
	else {
		let creator = item.getField('firstCreator');
		let year = item.getField('date', true, true).substr(0, 4);
		label = [creator, year].filter(Boolean).join(' ');
	}
	label = label || item.getDisplayTitle();
	if (resolved.figureId || resolved.figureNumber) {
		let n = resolved.figureNumber
			|| Ahafrog.AI.MainFigures.figureNumber(resolved.figureId);
		return `${label}, Fig. ${n}${resolved.page ? ` (p. ${resolved.page})` : ''}`;
	}
	return resolved.page ? `${label}, p. ${resolved.page}` : label;
}

/**
 * Follow a citation: figure lightbox, or into the document at the cited page
 * with the sentence the answer rests on lit up (Ahafrog.AI.Evidence), otherwise
 * to the item in the library.
 */
export async function openCitation(resolved) {
	let item = resolved.item;
	if (!item) {
		return;
	}
	if (resolved.figureDataURL || resolved.figurePath) {
		await _openFigureLightbox(resolved);
		return;
	}
	// The passages the answer was written from find the paragraph, the
	// claim the sentence in it; a page alone, only the page
	if ((resolved.page || resolved.passages?.length) && item.isRegularItem()) {
		let reader = await Ahafrog.AI.Evidence.open(item, {
			pageIndex: resolved.page ? resolved.page - 1 : null,
			passages: resolved.passages || null,
			claim: resolved.claim || '',
		});
		if (reader) {
			return;
		}
	}
	ZoteroPane.selectItem(item.id);
}

async function _openFigureLightbox(resolved) {
	let win = Zotero.getMainWindow();
	let doc = win.document;
	let existing = doc.querySelector('.ai-figure-lightbox');
	existing?.remove();

	let overlay = doc.createElement('div');
	overlay.className = 'ai-figure-lightbox';
	let panel = doc.createElement('div');
	panel.className = 'ai-figure-lightbox-panel';
	let img = doc.createElement('img');
	img.className = 'ai-figure-lightbox-img';
	img.alt = citationLabel(resolved, resolved.figureId || 'figure');
	img.src = resolved.figureDataURL || Zotero.File.pathToFileURI(resolved.figurePath);

	let actions = doc.createElement('div');
	actions.className = 'ai-figure-lightbox-actions';
	let openPdf = doc.createElement('button');
	openPdf.type = 'button';
	openPdf.className = 'ai-figure-lightbox-open-pdf';
	openPdf.textContent = 'Open in PDF';
	openPdf.hidden = !resolved.page || !resolved.item?.isRegularItem?.();
	openPdf.addEventListener('click', async () => {
		overlay.remove();
		if (resolved.page && resolved.item?.isRegularItem?.()) {
			let attachment = await resolved.item.getBestAttachment();
			if (attachment) {
				await Zotero.Reader.open(attachment.id, { pageIndex: resolved.page - 1 });
			}
		}
	});
	let close = doc.createElement('button');
	close.type = 'button';
	close.className = 'ai-figure-lightbox-close';
	close.textContent = 'Close';
	close.addEventListener('click', () => overlay.remove());
	overlay.addEventListener('click', (event) => {
		if (event.target === overlay) {
			overlay.remove();
		}
	});

	actions.append(openPdf, close);
	panel.append(img, actions);
	overlay.append(panel);
	doc.documentElement.append(overlay);
}
