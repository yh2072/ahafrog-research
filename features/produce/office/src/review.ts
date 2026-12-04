// Review layer, host side: what chrome needs from the document to keep a
// list of revisions -- and nothing that decides about them.
//
// Chrome owns the revisions (xpcom/office/review.js). The host only
//   - reports paragraphs and the selection,
//   - finds where a revision's text is now (paragraphs move as the user
//     types, so a revision is anchored by paragraph id plus its own text,
//     never by a raw offset),
//   - applies one when the user accepts it, or reverts one of the user's
//     own tracked edits,
//   - underlines pending revisions (a decoration interceptor: nothing is
//     written into the document for it),
//   - and, while tracking is on, tells chrome which paragraphs the user
//     changed, coalesced per paragraph.
//
// Text the host inserts goes through Univer commands, so it lands on the
// undo stack like typing does.

import {
	CustomDecorationType, CustomRangeType, ICommandService, IUniverInstanceService,
	UniverInstanceType, CommandType, createParagraphId,
} from '@univerjs/core';
import {
	DocInterceptorService, DocSelectionManagerService, DocSkeletonManagerService,
	DOC_INTERCEPTOR_POINT, InsertTextCommand,
} from '@univerjs/docs';
import { IRenderManagerService } from '@univerjs/engine-render';
import { noteBody } from './docs/tools';

export interface Anchor {
	paragraphId: string;
	// Last paragraph, for a range that spans several
	endParagraphId?: string;
	// Offset of the range inside the first paragraph's text
	start?: number;
	// Text the range holds now ('' for an insertion); paragraphs joined by \n
	before: string;
	// For an insertion: the text just before the insertion point
	context?: string;
	// A citation: where its custom range is
	rangeId?: string;
}

interface Mark {
	id: string;
	start: number;
	end: number;
	active?: boolean;
}

// Paragraphs holding tables, images and other blocks carry control
// characters; their text is not something to rewrite as prose
const BLOCK_CHARS = /[\x00-\x08\x0A-\x1F]/;

export function createReview(univer: any, univerAPI: any, unitID: string, post: (type: string, payload?: any) => void) {
	let injector = univer.__getInjector();
	let commands = injector.get(ICommandService);
	let marks: Mark[] = [];
	let markSpecs: { id: string; anchor: Anchor; after: string; author: string; mode: string }[] = [];
	let activeID: string | null = null;
	let tracking = false;
	let baseline: { id: string; text: string }[] = [];
	let trackTimer: number | null = null;
	// Set while we apply a revision, so it is not mistaken for typing
	let applying = 0;

	function fdoc() {
		return univerAPI.getDocument?.(unitID) || univerAPI.getActiveDocument?.();
	}

	function model() {
		return injector.get(IUniverInstanceService).getUnit(unitID, UniverInstanceType.UNIVER_DOC);
	}

	function body() {
		return model()?.getBody() || { dataStream: '', paragraphs: [] };
	}

	/**
	 * [{ id, index, start, end, text }] for the main body; start/end are
	 * offsets in the data stream, end is the paragraph mark.
	 */
	function paragraphs() {
		let b = body();
		let out: { id: string; index: number; start: number; end: number; text: string; block: boolean }[] = [];
		let start = 0;
		(b.paragraphs || []).forEach((p: any, index: number) => {
			let end = p.startIndex;
			let raw = b.dataStream.slice(start, end);
			// A section break sits before the paragraph that follows it
			let lead = 0;
			while (raw[lead] == '\n') {
				lead++;
			}
			let text = raw.slice(lead);
			out.push({ id: p.paragraphId, index, start: start + lead, end, text, block: BLOCK_CHARS.test(text) });
			start = end + 1;
		});
		return out;
	}

	function paragraphByID(id: string) {
		return paragraphs().find(p => p.id == id) || null;
	}

	/**
	 * Every paragraph needs an id for anchoring. Univer gives new paragraphs
	 * one; snapshots converted from Word may have none.
	 */
	function ensureIDs(snapshot: any) {
		let seen = new Set<string>();
		for (let p of snapshot?.body?.paragraphs || []) {
			if (!p.paragraphId || seen.has(p.paragraphId)) {
				p.paragraphId = createParagraphId(seen);
			}
			seen.add(p.paragraphId);
		}
	}

	// A selection set by select(): Univer only draws one once its viewport
	// is ready, which an unfocused window may never be. It stands until the
	// user selects something else.
	let pinned: { start: number; end: number; over: string } | null = null;

	function rawSelection() {
		let service = injector.get(DocSelectionManagerService);
		let ranges = service.getTextRanges({ unitId: unitID, subUnitId: unitID }) || [];
		let range = ranges.find((r: any) => r.isActive) || ranges[0];
		return range ? { start: range.startOffset, end: range.endOffset } : null;
	}

	/**
	 * The selection as the user last made it: Univer's, or the one select()
	 * pinned while Univer could not draw it.
	 */
	function effectiveRange() {
		let range = rawSelection();
		if (pinned) {
			if (JSON.stringify(range) == pinned.over || !range) {
				range = { start: pinned.start, end: pinned.end };
			}
			else {
				pinned = null;
			}
		}
		return range;
	}

	function selection() {
		let range = effectiveRange();
		if (!range) {
			return null;
		}
		let s = Math.min(range.start, range.end);
		let e = Math.max(range.start, range.end);
		let ps = paragraphs().filter(p => p.end >= s && p.start <= e);
		if (!ps.length) {
			return null;
		}
		let first = ps[0];
		let last = ps[ps.length - 1];
		let startIn = Math.max(0, s - first.start);
		let text = body().dataStream.slice(Math.max(s, first.start), Math.min(e, last.end)).replace(/\r/g, '\n');
		return {
			paragraphId: first.id,
			endParagraphId: last.id != first.id ? last.id : undefined,
			start: startIn,
			end: e - last.start,
			text,
			collapsed: s == e,
			paragraphIds: ps.map(p => p.id),
		};
	}

	/**
	 * Where an anchor's text is in the document now.
	 *
	 * @return { start, end } offsets in the data stream, or null when the
	 *     text is no longer there (edited or deleted since)
	 */
	function locate(anchor: Anchor): { start: number; end: number } | null {
		if (anchor.rangeId) {
			let range = (body().customRanges || []).find((r: any) => r.rangeId == anchor.rangeId);
			return range ? { start: range.startIndex, end: range.endIndex + 1 } : null;
		}
		let all = paragraphs();
		let first = all.find(p => p.id == anchor.paragraphId);
		let before = anchor.before || '';
		if (anchor.endParagraphId && anchor.endParagraphId != anchor.paragraphId) {
			let last = all.find(p => p.id == anchor.endParagraphId);
			if (!first || !last) {
				return null;
			}
			let start = first.start + (anchor.start || 0);
			let stream = body().dataStream;
			let end = start + before.length;
			if (stream.slice(start, end).replace(/\r/g, '\n') === before) {
				return { start, end };
			}
			// The joined text moved inside the run of paragraphs
			let joined = stream.slice(first.start, last.end).replace(/\r/g, '\n');
			let at = nearest(joined, before, anchor.start || 0);
			return at < 0 ? null : { start: first.start + at, end: first.start + at + before.length };
		}
		let candidates = first ? [first] : [];
		if (before) {
			// The paragraph's id changed (a split or merge kept the other
			// half's, or a paragraph was inserted after it): its text decides
			candidates.push(...all.filter(p => p !== first && p.text.includes(before)));
		}
		for (let p of candidates) {
			if (!before) {
				let pos = Math.min(anchor.start || 0, p.text.length);
				if (anchor.context) {
					let at = nearest(p.text, anchor.context, pos - anchor.context.length);
					if (at < 0) {
						continue;
					}
					pos = at + anchor.context.length;
				}
				return { start: p.start + pos, end: p.start + pos };
			}
			let at = nearest(p.text, before, anchor.start || 0);
			if (at >= 0) {
				return { start: p.start + at, end: p.start + at + before.length };
			}
		}
		return null;
	}

	function nearest(haystack: string, needle: string, hint: number) {
		let best = -1;
		let from = 0;
		while (needle) {
			let at = haystack.indexOf(needle, from);
			if (at < 0) {
				break;
			}
			if (best < 0 || Math.abs(at - hint) < Math.abs(best - hint)) {
				best = at;
			}
			from = at + 1;
		}
		return best;
	}

	/**
	 * Replace [start, end) with text, touching only what differs, so the
	 * styles of the characters around a small change survive.
	 */
	function replaceRange(start: number, end: number, text: string) {
		let current = body().dataStream.slice(start, end).replace(/\r/g, '\n');
		let p = 0;
		while (p < current.length && p < text.length && current[p] == text[p]) {
			p++;
		}
		let s = 0;
		while (s < current.length - p && s < text.length - p
				&& current[current.length - 1 - s] == text[text.length - 1 - s]) {
			s++;
		}
		let from = start + p;
		let to = end - s;
		let insert = text.slice(p, text.length - s);
		let doc = fdoc();
		if (to > from) {
			if (insert) {
				return doc.getTextRange(from, to).setText(insert);
			}
			return doc.deleteRange({ startOffset: from, endOffset: to });
		}
		if (insert) {
			return doc.insertText(from, insert.replace(/\n/g, '\r'));
		}
		return true;
	}

	/**
	 * What a citation's range carries: which papers, where they are cited.
	 */
	function citeProperties(c: any) {
		return {
			afCitation: true,
			itemKeys: c.itemKeys,
			libraryID: c.libraryID,
			// Pages per item ('' for none), so a restyle keeps "p. 1"
			...(c.locators?.some((l: string) => l) ? { locators: c.locators } : {}),
			// Per item, where in the paper the claim is backed (null for
			// none): the quoted passage, and when it came from the
			// reader, its attachment and position -- what clicking the
			// citation opens
			...(c.evidence?.some(Boolean) ? { evidence: c.evidence } : {}),
		};
	}

	function notes() {
		return model()?.getSnapshot()?.notes || {};
	}

	/**
	 * The body of a note as one string, \n between its paragraphs.
	 */
	function noteText(note: any) {
		return String(note?.body?.dataStream || '')
			.replace(/\n$/, '')
			.replace(/\r$/, '')
			.replace(/\r/g, '\n');
	}

	/**
	 * A note body holding a citation: the text, and the citation's own range
	 * over it. Not on the mark in the run of text, because that is where
	 * Word keeps it -- a .docx gets an ordinary footnote reference in the
	 * sentence and the ADDIN field inside the footnote, which is what Word
	 * and Zotero write and what docx-import reads back.
	 */
	function citationNote(text: string, c: any) {
		let body = noteBody(text);
		let length = String(body.dataStream).replace(/[\r\n]+$/, '').length;
		if (length) {
			body.customRanges = [{
				startIndex: 0,
				endIndex: length - 1,
				rangeId: 'afcite_' + Math.random().toString(36).slice(2, 12),
				rangeType: CustomRangeType.CUSTOM,
				wholeEntity: true,
				properties: citeProperties(c),
			}];
		}
		return body;
	}

	/**
	 * Citations that live at the foot of the page: a footnote mark in the run
	 * of text whose note holds a citation.
	 *
	 * @return [{ mark, note, cite }] -- cite is the range inside the note
	 */
	function noteCitations() {
		let all = notes();
		let out: { mark: any; note: any; cite: any }[] = [];
		for (let mark of body().customRanges || []) {
			if (mark.rangeType != CustomRangeType.FOOTNOTE && mark.rangeType != CustomRangeType.ENDNOTE) {
				continue;
			}
			let note = all[mark.properties?.noteId];
			let cite = (note?.body?.customRanges || []).find((r: any) => r.properties?.afCitation);
			if (cite) {
				out.push({ mark, note, cite });
			}
		}
		return out;
	}

	function dropNote(noteId: string) {
		let all = notes();
		if (all[noteId]) {
			delete all[noteId];
		}
	}

	/**
	 * Insert text with citations inside it. \n starts a new paragraph.
	 *
	 * A citation marked `footnote` -- what a note style (Chicago notes,
	 * Turabian) renders -- does not go into the sentence: a footnote mark
	 * goes there and the citation itself into the note at the foot of the
	 * page. Everything chrome inserts comes through here, so an insert, a
	 * paste and a drafted section all land the same way.
	 *
	 * @param cites - [{ start, end, itemKeys, libraryID, rangeId?, footnote? }]
	 *     offsets in text
	 * @return the citations' range ids, or null
	 */
	function insertBody(at: number, text: string, cites: any[]) {
		let src = text.replace(/\r\n|\n/g, '\r');
		let placed = cites.filter(c => c.end > c.start).slice().sort((a, b) => a.start - b.start);
		let dataStream = '';
		let customRanges: any[] = [];
		let rangeIds: string[] = [];
		let fresh: Record<string, any> = {};
		let last = 0;
		for (let c of placed) {
			dataStream += src.slice(last, c.start);
			last = c.end;
			let cited = src.slice(c.start, c.end);
			if (c.footnote) {
				// A superscript mark sits tight against the word before it
				dataStream = dataStream.replace(/ $/, '');
				let noteId = c.rangeId || ('afnote_' + Math.random().toString(36).slice(2, 12));
				rangeIds.push(noteId);
				fresh[noteId] = { noteId, type: 'footnote', body: citationNote(cited.trim(), c) };
				customRanges.push({
					startIndex: dataStream.length,
					endIndex: dataStream.length,
					rangeId: noteId,
					rangeType: CustomRangeType.FOOTNOTE,
					wholeEntity: true,
					properties: { noteId },
				});
				dataStream += '\ufffc';
				continue;
			}
			let rangeId = c.rangeId || ('afcite_' + Math.random().toString(36).slice(2, 12));
			rangeIds.push(rangeId);
			customRanges.push({
				startIndex: dataStream.length,
				endIndex: dataStream.length + cited.length - 1,
				rangeId,
				rangeType: CustomRangeType.CUSTOM,
				wholeEntity: true,
				properties: citeProperties(c),
			});
			dataStream += cited;
		}
		dataStream += src.slice(last);
		let existing = new Set<string>((body().paragraphs || []).map((p: any) => p.paragraphId));
		let paragraphs: any[] = [];
		for (let i = 0; i < dataStream.length; i++) {
			if (dataStream[i] == '\r') {
				paragraphs.push({ startIndex: i, paragraphId: createParagraphId(existing) });
			}
		}
		let snap = model()?.getSnapshot();
		let noteIds = Object.keys(fresh);
		if (noteIds.length) {
			if (!snap) {
				return null;
			}
			snap.notes ||= {};
			Object.assign(snap.notes, fresh);
		}
		let result = commands.syncExecuteCommand(InsertTextCommand.id, {
			unitId: unitID,
			body: {
				dataStream,
				textRuns: [],
				customDecorations: [],
				customRanges,
				...(paragraphs.length ? { paragraphs } : {}),
			},
			range: { startOffset: at, endOffset: at, collapsed: true, segmentId: '' },
			segmentId: '',
			debounce: false,
			textRanges: [],
			noNeedSetTextRange: true,
			isEditing: false,
		});
		if (!result) {
			noteIds.forEach(dropNote);
			return null;
		}
		if (noteIds.length) {
			relayoutSoon();
		}
		return rangeIds;
	}

	function insertCitation(at: number, text: string, citation: any) {
		// A leading space stays outside the citation
		let start = text.length - text.trimStart().length;
		let ids = insertBody(at, text, [{ ...citation, start, end: text.length }]);
		return ids ? ids[0] : null;
	}

	/**
	 * Every citation in the document, in the order it is cited: the ones in
	 * the run of text, and the ones at the foot of the page. A footnote
	 * citation reports the mark's place in the text (which is where it is
	 * cited) and the note's text (which is the citation), so a restyle and
	 * the bibliography read it like any other.
	 */
	function citations() {
		let stream = body().dataStream;
		let of = (r: any) => ({
			itemKeys: r.properties.itemKeys || [],
			libraryID: r.properties.libraryID,
			locators: r.properties.locators || [],
			evidence: r.properties.evidence || [],
		});
		let inText = (body().customRanges || [])
			.filter((r: any) => r.properties?.afCitation)
			.map((r: any) => ({
				rangeId: r.rangeId,
				...of(r),
				footnote: false,
				start: r.startIndex,
				end: r.endIndex + 1,
				text: stream.slice(r.startIndex, r.endIndex + 1),
			}));
		let atFoot = noteCitations().map(({ mark, note, cite }) => ({
			rangeId: mark.rangeId,
			...of(cite),
			footnote: true,
			noteId: mark.properties.noteId,
			start: mark.startIndex,
			end: mark.endIndex + 1,
			text: noteText(note),
		}));
		return [...inText, ...atFoot].sort((a: any, b: any) => a.start - b.start);
	}

	/**
	 * What a paste from the reader or a note carries: its text, and where in
	 * that text Zotero put a citation (span.citation[data-citation], the
	 * clipboard format the reader and the note editor write).
	 *
	 * @return null when the HTML has no citation -- an ordinary paste,
	 *     left to the editor
	 */
	function parsePaste(html: string) {
		if (!html || !/data-citation=/.test(html)) {
			return null;
		}
		let doc = new DOMParser().parseFromString(html, 'text/html');
		let text = '';
		let cites: any[] = [];
		// The reader writes the quoted passage as span.highlight[data-annotation]
		// (attachment, page, position) just before its citation: kept, so the
		// citation can open the paper at that passage
		let quoted: any = null;
		let BLOCK = /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|TR)$/;
		let walk = (node: Node) => {
			if (node.nodeType == Node.TEXT_NODE) {
				text += (node.nodeValue || '').replace(/\s+/g, ' ');
				return;
			}
			if (node.nodeType != Node.ELEMENT_NODE) {
				return;
			}
			let el = node as Element;
			if (el.tagName == 'BR') {
				text += '\n';
				return;
			}
			let annotation = el.getAttribute('data-annotation');
			if (annotation) {
				try {
					let a = JSON.parse(decodeURIComponent(annotation));
					quoted = {
						quote: (a.text || el.textContent || '').replace(/\s+/g, ' ').replace(/^["\u201c]|["\u201d]$/g, '').trim(),
						attachmentURI: a.attachmentURI || null,
						annotationKey: a.annotationKey || null,
						pageLabel: a.pageLabel || null,
						position: a.position || null,
					};
				}
				catch (e) {
					quoted = null;
				}
			}
			let data = el.classList.contains('citation') && el.getAttribute('data-citation');
			if (data) {
				try {
					let citation = JSON.parse(decodeURIComponent(data));
					let items = (citation.citationItems || []).filter((i: any) => i.uris?.length);
					if (items.length) {
						let start = text.length;
						text += (el.textContent || '').replace(/\s+/g, ' ');
						cites.push({
							start,
							end: text.length,
							uris: items.map((i: any) => i.uris[0]),
							locators: items.map((i: any) => i.locator || ''),
							// The passage belongs to the citation's (first) paper
							evidence: items.map((_: any, i: number) => (i == 0 ? quoted : null)),
						});
						quoted = null;
						return;
					}
				}
				catch (e) {
					// Unreadable: falls through to plain text
				}
			}
			let block = BLOCK.test(el.tagName);
			if (block && text && !text.endsWith('\n')) {
				text += '\n';
			}
			for (let child of Array.from(el.childNodes)) {
				walk(child);
			}
			if (block && !text.endsWith('\n')) {
				text += '\n';
			}
		};
		walk(doc.body);
		// Trailing break: the paste ends in the paragraph the cursor is in
		let trimmed = text.replace(/\n+$/, '');
		cites = cites.filter(c => c.end <= trimmed.length);
		return cites.length ? { text: trimmed, cites } : null;
	}

	/**
	 * Take over a paste that carries Zotero citations: chrome formats them in
	 * the document's style and calls insertPasted. The text comes in plain, in
	 * the paragraph's own font -- not the reader's -- and each citation is a
	 * live one that restyles with the rest.
	 */
	function installPasteHandler() {
		window.addEventListener('paste', (event: ClipboardEvent) => {
			let parsed = parsePaste(event.clipboardData?.getData('text/html') || '');
			if (!parsed) {
				return;
			}
			// The editor's cursor, else the place the review panel pinned
			let range = rawSelection() || (pinned ? { start: pinned.start, end: pinned.end } : null);
			if (!range) {
				return;
			}
			event.preventDefault();
			event.stopImmediatePropagation();
			post('office:paste', {
				at: Math.min(range.start, range.end),
				end: Math.max(range.start, range.end),
				text: parsed.text,
				cites: parsed.cites,
			});
		}, true);
	}

	/**
	 * Clicking a citation offers its source: a small chip under the pointer
	 * that opens the paper at the passage backing the claim (chrome does the
	 * opening, see Ahafrog.Office.Cite.openSource). A chip rather than opening
	 * on click: a click in the text is also how the caret gets there to edit.
	 *
	 * Citations are whole entities: a click on one selects all of it, which is
	 * what tells a click on a citation from a click beside one.
	 */
	/**
	 * The sentence a citation closes: what it is the source for. Chrome
	 * matches it against the paper when the citation carries no quote of
	 * its own.
	 */
	function claimBefore(at: number) {
		let stream = body().dataStream || '';
		// Other citations are not part of the claim
		let strip = (text: string) => text.replace(/\([^()]*\d{4}[^()]*\)|\[[\d,\s\u2013-]+\]/g, ' ').trim();
		// Its own paragraph -- or, for a citation on a line of its own (a paste
		// from the reader puts it there), the paragraph above it
		let paragraphs = stream.slice(Math.max(0, at - 2400), at).split(/[\r\n]/);
		let before = '';
		while (paragraphs.length && !before) {
			before = strip(paragraphs.pop() || '');
		}
		let sentences = before.match(/[^.!?\u3002\uff01\uff1f]+[.!?\u3002\uff01\uff1f]*/g) || [];
		let claim = sentences.pop() || '';
		// A citation right after the full stop belongs to that sentence
		if (claim.trim().length < 15 && sentences.length) {
			claim = sentences.pop() + claim;
		}
		return claim.replace(/^[\s"\u201c]+|[\s"\u201d]+$/g, '');
	}

	function installCitationChip(labels: { open?: string; page?: string }) {
		let chip: HTMLElement | null = null;
		let hide = () => {
			chip?.remove();
			chip = null;
		};
		let show = (cite: any, x: number, y: number) => {
			hide();
			chip = document.createElement('div');
			chip.className = 'af-cite-chip';
			let quote = (cite.evidence || []).find((e: any) => e?.quote)?.quote;
			if (quote) {
				let q = document.createElement('div');
				q.className = 'af-cite-chip-quote';
				q.textContent = '\u201c' + quote + '\u201d';
				chip.append(q);
			}
			let button = document.createElement('button');
			button.className = 'af-cite-chip-open';
			button.textContent = labels.open || 'Open source';
			button.addEventListener('pointerdown', e => e.stopPropagation());
			button.addEventListener('click', () => {
				post('office:cite-open', {
					itemKeys: cite.itemKeys,
					libraryID: cite.libraryID,
					locators: cite.locators,
					evidence: cite.evidence,
					claim: claimBefore(cite.start),
				});
				hide();
			});
			chip.append(button);
			chip.style.left = Math.min(x, window.innerWidth - 300) + 'px';
			chip.style.top = (y + 14) + 'px';
			document.body.append(chip);
		};
		let app = document.getElementById('app');
		app?.addEventListener('pointerdown', (e) => {
			if (!chip?.contains(e.target as Node)) {
				hide();
			}
		}, true);
		app?.addEventListener('pointerup', (e) => {
			let { clientX, clientY } = e;
			// After Univer has moved the caret
			setTimeout(() => {
				let range = rawSelection();
				if (!range || range.start == range.end) {
					return;
				}
				let cite = citations().find((c: any) => range!.start >= c.start && range!.end <= c.end);
				if (cite) {
					show(cite, clientX, clientY);
				}
			}, 30);
		}, true);
		window.addEventListener('keydown', hide, true);
		window.addEventListener('wheel', hide, { capture: true, passive: true });
	}

	/**
	 * The paste, back from chrome with its citations formatted. Not through
	 * withApplying: it is the user's own edit, and tracking should see it so.
	 */
	function insertPasted({ at, end, text, cites }: any) {
		if (end > at) {
			fdoc().deleteRange({ startOffset: at, endOffset: end });
		}
		// Not text.length: a note-style citation leaves a one-character mark
		// here and its text at the foot of the page
		let was = body().dataStream.length;
		let ids = insertBody(at, text, cites);
		return { rangeIds: ids || [], end: at + (body().dataStream.length - was) };
	}

	function withApplying<T>(fn: () => T): T {
		applying++;
		try {
			return fn();
		}
		finally {
			applying--;
			resetBaseline();
			refreshMarks();
		}
	}

	/**
	 * Apply a revision: replace its anchor with `after`, or insert a citation.
	 */
	function apply({ anchor, after, citation, cites }: { anchor: Anchor; after: string; citation?: any; cites?: any[] }) {
		let at = locate(anchor);
		if (!at) {
			return { ok: false, reason: 'moved' };
		}
		return withApplying(() => {
			if (citation || cites?.length) {
				// A citation already at the foot of the page, restyled: its
				// note is rewritten and the mark stays where the author put
				// it. A style that moves a citation out of the footnote (or
				// into one) falls through and is inserted afresh
				let footnote = anchor.rangeId
					? noteCitations().find(n => n.mark.rangeId == anchor.rangeId)
					: null;
				if (footnote && citation?.footnote) {
					footnote.note.body = citationNote(after.trim(), citation);
					relayoutSoon();
					return { ok: true, rangeId: anchor.rangeId };
				}
				if (at!.end > at!.start) {
					// Out of the sentence and down to the foot of the page: the
					// space that held the citation apart from the claim goes
					// with it, since a mark sits against the word before it
					if (citation?.footnote && body().dataStream[at!.start - 1] == ' ') {
						at!.start--;
					}
					fdoc().deleteRange({ startOffset: at!.start, endOffset: at!.end });
				}
				if (footnote) {
					dropNote(footnote.mark.properties.noteId);
				}
				if (citation) {
					let rangeId = insertCitation(at!.start, after, citation);
					return rangeId ? { ok: true, rangeId } : { ok: false, reason: 'failed' };
				}
				let rangeIds = insertBody(at!.start, after, cites!);
				return rangeIds ? { ok: true, rangeIds } : { ok: false, reason: 'failed' };
			}
			return replaceRange(at!.start, at!.end, after) ? { ok: true } : { ok: false, reason: 'failed' };
		});
	}

	/**
	 * Undo one of the user's own tracked edits to a paragraph.
	 *
	 * @param {Object} edit - { paragraphId, before, after, added, deleted, prevId }
	 */
	function revert(edit: any) {
		return withApplying(() => {
			let doc = fdoc();
			if (edit.rangeId) {
				// A citation the user inserted
				let at = locate({ paragraphId: '', before: '', rangeId: edit.rangeId });
				if (!at) {
					return { ok: false, reason: 'moved' };
				}
				// One at the foot of the page: the mark and its note go together
				let footnote = noteCitations().find(n => n.mark.rangeId == edit.rangeId);
				if (footnote) {
					if (!doc.deleteRange({ startOffset: at.start, endOffset: at.end })) {
						return { ok: false, reason: 'failed' };
					}
					dropNote(footnote.mark.properties.noteId);
					relayoutSoon();
					return { ok: true };
				}
				// The space put before the citation goes with it
				if (String(edit.after || '').startsWith(' ') && body().dataStream[at.start - 1] == ' ') {
					at.start--;
				}
				return { ok: !!doc.deleteRange({ startOffset: at.start, endOffset: at.end }) };
			}
			let all = paragraphs();
			if (edit.deleted) {
				let prev = edit.prevId ? all.find(p => p.id == edit.prevId) : null;
				let index = prev ? prev.index + 1 : 0;
				doc.insertParagraph(index, edit.before);
				return { ok: true };
			}
			let p = all.find(q => q.id == edit.paragraphId);
			if (!p || p.text !== edit.after) {
				return { ok: false, reason: 'moved' };
			}
			if (edit.added) {
				if (all.length <= 1) {
					return { ok: !!replaceRange(p.start, p.end, '') };
				}
				return { ok: !!doc.getParagraph(p.id)?.remove() };
			}
			return { ok: !!replaceRange(p.start, p.end, edit.before) };
		});
	}

	// -- Tracking the user's own edits --

	function snapshotTexts() {
		return paragraphs().filter(p => !p.block).map(p => ({ id: p.id, text: p.text }));
	}

	function resetBaseline() {
		baseline = snapshotTexts();
	}

	function setTracking(on: boolean) {
		tracking = !!on;
		resetBaseline();
	}

	function diffEdits() {
		trackTimer = null;
		let now = snapshotTexts();
		let old = new Map(baseline.map(p => [p.id, p.text]));
		let fresh = new Map(now.map(p => [p.id, p.text]));
		let changes: any[] = [];
		now.forEach((p, i) => {
			let was = old.get(p.id);
			if (was === undefined) {
				if (p.text) {
					changes.push({ paragraphId: p.id, before: '', after: p.text, added: true, prevId: now[i - 1]?.id || null });
				}
			}
			else if (was !== p.text) {
				changes.push({ paragraphId: p.id, before: was, after: p.text });
			}
		});
		baseline.forEach((p, i) => {
			if (!fresh.has(p.id) && p.text) {
				// The nearest earlier paragraph that is still there
				let prevId = null;
				for (let j = i - 1; j >= 0; j--) {
					if (fresh.has(baseline[j].id)) {
						prevId = baseline[j].id;
						break;
					}
				}
				changes.push({ paragraphId: p.id, before: p.text, after: '', deleted: true, prevId });
			}
		});
		baseline = now;
		if (changes.length) {
			post('office:edits', { changes });
		}
	}

	// -- Underlining pending revisions --

	function setMarks(specs: any[], active?: string | null) {
		installInterceptor();
		markSpecs = specs || [];
		activeID = active ?? null;
		refreshMarks(true);
	}

	function computeMarks() {
		let out: Mark[] = [];
		for (let spec of markSpecs) {
			let at: { start: number; end: number } | null = null;
			if (spec.mode == 'applied') {
				// The user's own edit is already in the text: mark what it changed
				let p = paragraphByID(spec.anchor.paragraphId);
				if (p && p.text === spec.after) {
					let before = spec.anchor.before || '';
					let a = 0;
					while (a < before.length && a < p.text.length && before[a] == p.text[a]) {
						a++;
					}
					let b = 0;
					while (b < before.length - a && b < p.text.length - a
							&& before[before.length - 1 - b] == p.text[p.text.length - 1 - b]) {
						b++;
					}
					at = { start: p.start + a, end: p.start + p.text.length - b };
				}
			}
			else if (spec.anchor.rangeId) {
				at = locate(spec.anchor);
			}
			else {
				at = locate(spec.anchor);
			}
			if (!at) {
				continue;
			}
			if (at.end <= at.start) {
				// An insertion or a deletion: mark the character before it
				at = { start: Math.max(0, at.start - 1), end: Math.max(1, at.start) };
			}
			out.push({ id: spec.id, start: at.start, end: at.end, active: spec.id == activeID });
		}
		return out.sort((a, b) => a.start - b.start);
	}

	function refreshMarks(relayout = false) {
		let next = computeMarks();
		let changed = relayout || JSON.stringify(next) != JSON.stringify(marks);
		marks = next;
		if (changed) {
			relayoutSoon();
		}
	}

	let relayoutTimer: number | null = null;
	function relayoutSoon() {
		if (relayoutTimer) {
			return;
		}
		relayoutTimer = window.setTimeout(() => {
			relayoutTimer = null;
			try {
				let render = injector.get(IRenderManagerService).getRenderUnitById?.(unitID)
					|| injector.get(IRenderManagerService).getRenderById?.(unitID);
				render?.with(DocSkeletonManagerService)?.recalculate?.();
				render?.mainComponent?.makeDirty?.(true);
			}
			catch (e) {
				// No render unit yet: the first layout will read the marks
			}
		}, 0);
	}

	let intercepted = false;
	function installInterceptor() {
		if (intercepted) {
			return;
		}
		try {
			let render = injector.get(IRenderManagerService).getRenderUnitById?.(unitID)
				|| injector.get(IRenderManagerService).getRenderById?.(unitID);
			let service = render?.with(DocInterceptorService);
			if (!service) {
				return;
			}
			service.intercept(DOC_INTERCEPTOR_POINT.CUSTOM_DECORATION, {
				priority: 10,
				handler: (data: any, pos: any, next: any) => {
					let index = pos?.index;
					if (data || index == null || !marks.length) {
						return next(data);
					}
					for (let m of marks) {
						if (m.start > index) {
							break;
						}
						if (index < m.end) {
							return next({
								id: 'af-review-' + m.id,
								startIndex: m.start,
								endIndex: m.end - 1,
								type: CustomDecorationType.COMMENT,
								active: !!m.active,
							});
						}
					}
					return next(data);
				},
			});
			intercepted = true;
		}
		catch (e: any) {
			post('office:error', { message: 'review marks unavailable: ' + (e?.message || e) });
		}
	}

	installPasteHandler();

	commands.onCommandExecuted((command: any) => {
		if (command.type != CommandType.MUTATION) {
			return;
		}
		installInterceptor();
		if (markSpecs.length) {
			// Offsets move as the user types; anchors are re-found each time
			marks = computeMarks();
		}
		if (tracking && !applying) {
			if (trackTimer) {
				clearTimeout(trackTimer);
			}
			trackTimer = window.setTimeout(diffEdits, 700);
		}
	});

	function select({ paragraphId, start = 0, end }: any) {
		let p = paragraphByID(paragraphId);
		if (!p) {
			return false;
		}
		let s = p.start + start;
		let e = p.start + (end ?? p.text.length);
		fdoc().setSelection(s, e);
		let now = rawSelection();
		pinned = now && now.start == s && now.end == e ? null : { start: s, end: e, over: JSON.stringify(now) };
		return true;
	}

	function appendParagraphs(texts: string[], afterID?: string | null) {
		return withApplying(() => {
			let doc = fdoc();
			let all = paragraphs();
			let index = all.length;
			if (afterID) {
				let p = all.find(q => q.id == afterID);
				if (p) {
					index = p.index + 1;
				}
			}
			let ids: string[] = [];
			for (let text of texts) {
				ids.push(doc.insertParagraph(index++, text).getId());
			}
			return ids;
		});
	}

	function removeParagraphs(ids: string[]) {
		return withApplying(() => {
			let doc = fdoc();
			for (let id of ids) {
				if (paragraphs().length > 1) {
					doc.getParagraph(id)?.remove();
				}
			}
			return true;
		});
	}

	function flushTracking() {
		if (trackTimer) {
			clearTimeout(trackTimer);
			diffEdits();
		}
	}

	/**
	 * The pending revisions chrome keeps, placed in the text, for the .docx
	 * to carry them as Word revisions (Word shows them as tracked changes).
	 * Only those inside one paragraph: Word's revision marks cannot add or
	 * remove a paragraph from inside a run.
	 */
	function exportSuggestions(revisions: any[], names: { ai: string; me: string }) {
		let out = new Map<string, any[]>();
		let all = paragraphs();
		let add = (paragraphId: string, s: any) => {
			if (!out.has(paragraphId)) out.set(paragraphId, []);
			out.get(paragraphId)!.push(s);
		};
		for (let rev of revisions || []) {
			if (rev?.status != 'pending' || !rev.anchor) {
				continue;
			}
			let author = rev.author == 'ai' ? names.ai : names.me;
			let date = rev.createdAt || undefined;
			if (rev.mode == 'applied') {
				// The user's own edit: the paragraph already says `after`
				if (rev.edit?.deleted) {
					continue;
				}
				let p = all.find(x => x.id == rev.anchor.paragraphId);
				if (!p || p.block || p.text !== rev.after) {
					continue;
				}
				let before = rev.edit?.added ? '' : String(rev.anchor.before || '');
				let after = p.text;
				let prefix = 0;
				while (prefix < before.length && prefix < after.length && before[prefix] == after[prefix]) prefix++;
				let suffix = 0;
				while (suffix < before.length - prefix && suffix < after.length - prefix
					&& before[before.length - 1 - suffix] == after[after.length - 1 - suffix]) suffix++;
				add(p.id, {
					start: p.start + prefix,
					end: p.start + after.length - suffix,
					existingInserted: true,
					deletedText: before.slice(prefix, before.length - suffix) || undefined,
					author,
					date,
				});
				continue;
			}
			if (rev.mode != 'proposed' || typeof rev.after != 'string') {
				continue;
			}
			let at = locate(rev.anchor);
			let p = at && all.find(x => at!.start >= x.start && at!.end <= x.end);
			if (!at || !p || p.block) {
				continue;
			}
			// A new paragraph after this one is shown as text added at its end
			let insert = rev.after.replace(/^\n+/, ' ').replace(/\n/g, ' ');
			add(p.id, {
				start: at.start,
				end: at.end,
				deleteExisting: at.end > at.start,
				insert: insert || undefined,
				author,
				date,
			});
		}
		return out;
	}

	return {
		ensureIDs,
		exportSuggestions,
		effectiveRange,
		installInterceptor,
		installCitationChip,
		methods: {
			paragraphs: () => paragraphs(),
			selection: () => selection(),
			locate: (anchor: Anchor) => locate(anchor),
			apply,
			revert,
			setMarks: ({ specs, active }: any) => setMarks(specs, active),
			getMarks: () => marks,
			setTracking: ({ on }: any) => setTracking(on),
			flushTracking: () => flushTracking(),
			citations: () => citations(),
			insertPasted: (args: any) => insertPasted(args),
			parsePaste: ({ html }: any) => parsePaste(html),
			insertCitation: ({ at, text, citation }: any) => withApplying(() => insertCitation(at, text, citation)),
			appendParagraphs: ({ texts, afterID }: any) => appendParagraphs(texts, afterID),
			removeParagraphs: ({ ids }: any) => removeParagraphs(ids),
			select,
			// Typing, for tests and scripted edits: goes through the same
			// commands as the keyboard
			type: ({ paragraphId, at, text }: any) => {
				let p = paragraphByID(paragraphId);
				return p ? fdoc().insertText(p.start + Math.min(at ?? p.text.length, p.text.length), text) : false;
			},
			setText: ({ paragraphId, text }: any) => {
				let p = paragraphByID(paragraphId);
				return p ? replaceRange(p.start, p.end, text) : false;
			},
		} as Record<string, (args: any) => any>,
	};
}
