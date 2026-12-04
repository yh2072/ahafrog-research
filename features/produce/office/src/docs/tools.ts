// What the document editor's menu bar does (menubar.ts draws it).
//
// Most items run a Univer command, so they land on the undo stack like the
// toolbar's own buttons. The rest -- find and replace, word count, the
// outline, footnotes, bookmarks, modes -- are built here on the same
// commands and mutations. Anything that needs the app (the clipboard, the
// library, AI, files) goes to chrome as office:docs or office:menu.

import {
	CommandType, CustomRangeType, DocumentFlavor, generateRandomId, ICommandService,
	IUniverInstanceService, NamedStyleType, UniverInstanceType,
} from '@univerjs/core';
import { addCustomRangeBySelectionFactory, DocSelectionManagerService, DocSkeletonManagerService } from '@univerjs/docs';
import { convertBodyToHtml, IDocClipboardService } from '@univerjs/docs-ui';
import { IRenderManagerService } from '@univerjs/engine-render';
import { t } from './strings';
import { stepFontSize as nextFontSize } from '../fonts/catalog';
import { rowsFromSelection } from '../sheets/tabular';

export type Mode = 'editing' | 'suggesting' | 'viewing';

export interface ToolsEnv {
	univer: any;
	univerAPI: any;
	unitID: string;
	post: (type: string, payload?: any) => void;
	review: any;
	saveSoon: () => void;
	isZh: () => boolean;
}

// Custom range type for an equation (CustomRangeType.CUSTOM with this flag)
export const EQUATION = 'afEquation';

// A caption ("图 1", "Table 2") and a reference to one. Same trick as the
// equation: CustomRangeType.CUSTOM carrying our own flag.
export const CAPTION = 'afCaption';
export const XREF = 'afXref';
// A generated block (a list of figures or tables) that can be rebuilt
export const GENERATED = 'afGenerated';

// What a caption of each kind is called. The label is fixed when the caption
// is inserted; only the number moves.
const CAPTION_LABELS: Record<string, { zh: string; en: string }> = {
	figure: { zh: '图', en: 'Figure' },
	table: { zh: '表', en: 'Table' },
	equation: { zh: '式', en: 'Equation' },
};

// One indent step, as Word and Google Docs take it: half an inch
const INDENT = 48;
// "Add space" before or after a paragraph
const SPACE = 12;

const SYMBOLS = [
	'§', '¶', '†', '‡', '•', '…', '—', '–', '“', '”', '‘', '’', '«', '»', '©', '®', '™', '°',
	'±', '×', '÷', '≈', '≠', '≤', '≥', '∞', '∑', '∏', '√', '∫', '∂', '∆', '∇', '∈', '∉', '⊂',
	'∪', '∩', '∀', '∃', '¬', '∧', '∨', '⇒', '⇔', '→', '←', '↑', '↓', '↔', 'α', 'β', 'γ', 'δ',
	'ε', 'ζ', 'η', 'θ', 'λ', 'μ', 'π', 'ρ', 'σ', 'τ', 'φ', 'χ', 'ψ', 'ω', 'Γ', 'Δ', 'Θ', 'Λ',
	'Σ', 'Φ', 'Ψ', 'Ω', '€', '£', '¥', '¢', '‰', '′', '″', '℃', '№', '※', '〇', '①', '②', '③',
];

/**
 * Counts as Word gives them (and Univer's status bar): Latin words, plus
 * each CJK character and each full-width punctuation mark as one -- Word's
 * "Chinese characters and Korean words" -- so the dialog and the status bar
 * never disagree.
 */
export function countText(text: string) {
	// Layout characters are not text; paragraph marks (\r) still divide it
	let clean = text.replace(/[\x00-\x08\x0a-\x0c\x0e-\x1f￼]/g, '');
	let eastAsian = /[぀-ヿ㐀-鿿豈-﫿가-힯、-〿！-｠￠-￦]/g;
	let cjk = (clean.match(eastAsian) || []).length;
	let latin = (clean.replace(eastAsian, ' ')
		.match(/[\p{L}\p{N}][\p{L}\p{N}'’\-_.]*/gu) || []).length;
	let noBreaks = clean.replace(/\r/g, '');
	return {
		words: latin + cjk,
		cjk,
		chars: noBreaks.length,
		charsNoSpaces: noBreaks.replace(/\s/g, '').length,
		paragraphs: clean.split('\r').filter(p => p.trim()).length,
	};
}

/**
 * The body of a note (a footnote or an endnote) holding `text`: its own
 * little document, one paragraph per line.
 *
 * Module scope because the review layer builds one too -- a citation in a
 * note style goes in as a real footnote, and the citation's own range lives
 * inside this body (see review.ts insertBody).
 */
export function noteBody(text: string) {
	let clean = text.replace(/\r\n?|\n/g, '\r').replace(/\r+$/, '');
	let paragraphs: any[] = [];
	let stream = '';
	for (let line of clean.split('\r')) {
		stream += line;
		paragraphs.push({ startIndex: stream.length, paragraphId: generateRandomId(6), paragraphStyle: {} });
		stream += '\r';
	}
	return {
		dataStream: stream + '\n',
		paragraphs,
		textRuns: [],
		sectionBreaks: [{ startIndex: stream.length, sectionId: generateRandomId(6) }],
		customRanges: [] as any[],
		customBlocks: [],
	};
}

export function createTools(env: ToolsEnv) {
	let { univer, univerAPI, unitID, post, review } = env;
	let injector = univer.__getInjector();
	let commands = injector.get(ICommandService);
	let mode: Mode = 'editing';
	let listeners = new Set<() => void>();
	let prefs = loadPrefs();

	function exec(id: string, params?: any) {
		return commands.executeCommand(id, params);
	}

	function model() {
		return injector.get(IUniverInstanceService).getUnit(unitID, UniverInstanceType.UNIVER_DOC);
	}

	function snapshot() {
		return model()?.getSnapshot();
	}

	function body() {
		return model()?.getBody() || { dataStream: '', paragraphs: [] };
	}

	function range() {
		let active = injector.get(DocSelectionManagerService).getActiveTextRange() || null;
		if (active?.segmentId) {
			// In a header, footer or note: Univer's own
			return active;
		}
		let r = review.effectiveRange();
		if (r && (!active || active.startOffset != r.start || active.endOffset != r.end)) {
			return { startOffset: r.start, endOffset: r.end, collapsed: r.start == r.end, segmentId: '' };
		}
		return active;
	}

	function changed() {
		listeners.forEach(fn => fn());
	}

	function fdoc() {
		return univerAPI.getDocument?.(unitID) || univerAPI.getActiveDocument?.();
	}

	function relayout() {
		try {
			let render = injector.get(IRenderManagerService).getRenderUnitById?.(unitID)
				|| injector.get(IRenderManagerService).getRenderById?.(unitID);
			render?.with(DocSkeletonManagerService)?.recalculate?.();
			render?.mainComponent?.makeDirty?.(true);
		}
		catch (e) {
			// Not laid out yet
		}
	}

	/** Pages the document lays out to, from its skeleton */
	function pageCount() {
		try {
			let render = injector.get(IRenderManagerService).getRenderUnitById?.(unitID)
				|| injector.get(IRenderManagerService).getRenderById?.(unitID);
			return render?.with(DocSkeletonManagerService)?.getSkeleton()?.getSkeletonData()?.pages?.length || 1;
		}
		catch (e) {
			return 1;
		}
	}

	/** The paragraph the caret is in (main body) */
	function currentParagraph() {
		let r = range();
		let at = r ? Math.min(r.startOffset, r.endOffset) : 0;
		let all = review.methods.paragraphs({});
		return all.find((p: any) => at >= p.start && at <= p.end) || all[all.length - 1] || null;
	}

	function paragraphStyleAt() {
		let p = currentParagraph();
		let raw = (body().paragraphs || []).find((x: any) => x.paragraphId == p?.id);
		return raw?.paragraphStyle || {};
	}

	/** Merge into the style of every selected paragraph; on the undo stack. */
	function setParagraph(patch: Record<string, any>) {
		return exec('doc-paragraph-setting.command', { paragraph: patch });
	}

	/** Text style of the run at the selection's start */
	function textStyleAt() {
		let r = range();
		let at = r ? Math.min(r.startOffset, r.endOffset) : 0;
		let run = (body().textRuns || []).find((x: any) => x.st <= at && x.ed > at)
			|| (body().textRuns || []).find((x: any) => x.st < at && x.ed >= at);
		return run?.ts || {};
	}

	/** Insert a body (text with its ranges) at the selection, replacing it. */
	function insertBody(insert: any) {
		let r = range();
		return exec('doc.command.replace-selection', {
			unitId: unitID,
			body: insert,
			...(r ? { selection: { startOffset: r.startOffset, endOffset: r.endOffset, collapsed: r.startOffset == r.endOffset } } : {}),
		});
	}

	function insertText(text: string) {
		return exec('doc.command.insert-special-character', { value: text });
	}

	// -- Modes --

	/**
	 * Viewing blocks every edit at its mutation, so the toolbar, typing and
	 * paste all stop; suggesting turns on chrome's tracking (review.js),
	 * which makes the user's edits into revisions to accept or reject.
	 */
	function setMode(next: Mode, { fromChrome = false } = {}) {
		if (next == mode) {
			return;
		}
		mode = next;
		document.documentElement.classList.toggle('af-viewing', mode == 'viewing');
		if (!fromChrome) {
			post('office:docs', { action: 'mode', mode });
		}
		changed();
	}

	// Edits to the text, for views that follow it (the outline)
	let editListeners = new Set<() => void>();
	commands.onCommandExecuted((command: any) => {
		if (command.type == CommandType.MUTATION && command.id == 'doc.mutation.rich-text-editing') {
			editListeners.forEach(fn => fn());
		}
	});

	commands.beforeCommandExecuted((command: any) => {
		if (mode == 'viewing' && command.type == CommandType.MUTATION && command.id == 'doc.mutation.rich-text-editing'
				&& !command.params?.isCompositionEnd) {
			throw new Error('viewing: read-only');
		}
	});

	// -- Find and replace --

	function matches(query: string, { matchCase = false, wholeWord = false } = {}) {
		if (!query) {
			return [];
		}
		let stream: string = body().dataStream || '';
		let hay = matchCase ? stream : stream.toLowerCase();
		let needle = matchCase ? query : query.toLowerCase();
		let out: { start: number; end: number; entity: boolean }[] = [];
		let word = /[\p{L}\p{N}_]/u;
		let entities = (body().customRanges || []).filter((r: any) => r.wholeEntity);
		for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + Math.max(1, needle.length))) {
			let end = i + needle.length;
			if (/[\r\n\x00-\x08\x0b-\x1f]/.test(stream.slice(i, end))) {
				continue;
			}
			if (wholeWord && (word.test(stream[i - 1] || '') || word.test(stream[end] || ''))) {
				continue;
			}
			// Inside a citation, a footnote mark or another whole entity:
			// found, but not replaced -- changing one would break it
			let entity = entities.some((r: any) => r.startIndex < end && r.endIndex >= i);
			out.push({ start: i, end, entity });
		}
		return out;
	}

	function selectRange(start: number, end: number) {
		let p = review.methods.paragraphs({}).find((x: any) => start >= x.start && start <= x.end);
		if (p) {
			// Through the review layer, which keeps it while Univer cannot draw it
			review.methods.select({ paragraphId: p.id, start: start - p.start, end: end - p.start });
		}
		else {
			fdoc()?.setSelection(start, end);
		}
	}

	function replaceAt(start: number, end: number, text: string) {
		return exec('doc.command.replace-selection', {
			unitId: unitID,
			// start == end is an insertion point, not an empty selection:
			// the caret has to say so (as insertFootnote's does) or the
			// command has no idea where the text goes
			selection: { startOffset: start, endOffset: end, collapsed: start == end },
			body: { dataStream: text, textRuns: textRunFor(start, text.length) },
		});
	}

	/** The style of the text being replaced, for its replacement */
	function textRunFor(at: number, length: number) {
		let run = (body().textRuns || []).find((x: any) => x.st <= at && x.ed > at);
		return run && length ? [{ st: 0, ed: length, ts: { ...run.ts } }] : [];
	}

	function replaceAll(query: string, replacement: string, options: any) {
		let found = matches(query, options).filter(m => !m.entity);
		for (let m of found.slice().reverse()) {
			replaceAt(m.start, m.end, replacement);
		}
		return found.length;
	}

	// -- Footnotes --

	function insertFootnote(text: string) {
		let snap = snapshot();
		if (!snap) {
			return false;
		}
		let noteId = generateRandomId(6);
		snap.notes ||= {};
		snap.notes[noteId] = { noteId, type: 'footnote', body: noteBody(text) };
		let r = range();
		let at = r ? Math.max(r.startOffset, r.endOffset) : 0;
		let ok = exec('doc.command.replace-selection', {
			unitId: unitID,
			selection: { startOffset: at, endOffset: at, collapsed: true },
			body: {
				dataStream: '￼',
				customRanges: [{ startIndex: 0, endIndex: 0, rangeId: noteId, rangeType: CustomRangeType.FOOTNOTE, properties: { noteId }, wholeEntity: true }],
			},
		});
		return Promise.resolve(ok).then((done: boolean) => {
			relayout();
			return done ? noteId : false;
		});
	}

	/** Footnotes in reference order: [{ noteId, number, text }] */
	function footnotes() {
		let snap = snapshot();
		let n = 1;
		return (body().customRanges || [])
			.filter((r: any) => r.rangeType == CustomRangeType.FOOTNOTE && snap?.notes?.[r.properties?.noteId])
			.sort((a: any, b: any) => a.startIndex - b.startIndex)
			.map((r: any) => ({
				noteId: r.properties.noteId,
				number: n++,
				text: String(snap.notes[r.properties.noteId].body?.dataStream || '').replace(/\n$/, '').replace(/\r$/, '').replace(/\r/g, '\n'),
			}));
	}

	function setFootnoteText(noteId: string, text: string) {
		let snap = snapshot();
		if (!snap?.notes?.[noteId]) {
			return false;
		}
		snap.notes[noteId].body = noteBody(text);
		relayout();
		env.saveSoon();
		return true;
	}

	// -- Bookmarks and other ranges over existing text --

	function addRange(rangeType: number, properties: any, selections?: any[]) {
		let rangeId = generateRandomId(6);
		let mutation = injector.invoke((accessor: any) => addCustomRangeBySelectionFactory(accessor, {
			rangeId,
			rangeType,
			properties,
			unitId: unitID,
			selections,
		}));
		if (!mutation) {
			return null;
		}
		commands.syncExecuteCommand(mutation.id, mutation.params);
		return rangeId;
	}

	function bookmarks() {
		let stream: string = body().dataStream || '';
		return (body().customRanges || [])
			.filter((r: any) => r.rangeType == CustomRangeType.BOOKMARK)
			.map((r: any) => ({
				rangeId: r.rangeId,
				name: r.properties?.name || r.rangeId,
				start: r.startIndex,
				end: r.endIndex + 1,
				text: stream.slice(r.startIndex, r.endIndex + 1).replace(/[\x00-\x1f]/g, ''),
			}));
	}

	/**
	 * The selected text as rows, for charting it.
	 *
	 * A results table in the paper is the usual source, and a block pasted
	 * out of a spreadsheet is the other one; tabular.ts tells them apart.
	 */
	function selectedRows(): string[][] {
		let r = range();
		if (!r) {
			return [];
		}
		let start = Math.min(r.startOffset, r.endOffset);
		let end = Math.max(r.startOffset, r.endOffset);
		if (end <= start) {
			return [];
		}
		return rowsFromSelection(String(body().dataStream || '').slice(start, end));
	}

	function addBookmark(name: string) {
		let r = range();
		if (!r) {
			return null;
		}
		let start = Math.min(r.startOffset, r.endOffset);
		let end = Math.max(r.startOffset, r.endOffset);
		if (start == end) {
			// A caret: the bookmark holds the word or character after it
			let p = currentParagraph();
			end = Math.min(p ? p.end : start + 1, start + Math.max(1, (body().dataStream.slice(start).match(/^[\p{L}\p{N}]+/u) || [''])[0].length));
			if (end <= start) {
				return null;
			}
		}
		return addRange(CustomRangeType.BOOKMARK, { name }, [{ startOffset: start, endOffset: end, collapsed: false, segmentId: '' }]);
	}

	function removeRange(rangeId: string) {
		let r = (body().customRanges || []).find((x: any) => x.rangeId == rangeId);
		if (!r) {
			return false;
		}
		return exec('docs.command.delete-hyper-link', { unitId: unitID, linkId: rangeId });
	}

	// -- Equations --

	function insertEquation(text: string) {
		let clean = text.trim();
		if (!clean) {
			return false;
		}
		return insertBody({
			dataStream: clean,
			textRuns: [{ st: 0, ed: clean.length, ts: { ff: 'Cambria Math', it: 1 } }],
			customRanges: [{ startIndex: 0, endIndex: clean.length - 1, rangeId: generateRandomId(6), rangeType: CustomRangeType.CUSTOM, properties: { [EQUATION]: true } }],
		});
	}

	// -- Captions and cross-references --
	//
	// The number is never stored. "图 3" is wrong the moment someone inserts a
	// figure above it, and a document where the numbers are sometimes right is
	// worse than one with none -- so a caption's number is derived from its
	// position among the captions of its kind, every time, and the text in the
	// document is brought into line by renumber().
	//
	// The custom range marks the **label only** ("图", "Figure"); the number
	// sits just after it as ordinary text. That split is the whole trick.
	// Text written into a custom range does not join it -- renumbering a
	// number that lived inside the range left the range holding "Figure "
	// with its digits orphaned beside it. A range over text that never
	// changes, and a number that is plain text we rewrite by offset, has
	// nothing fragile in it.

	function captionLabel(kind: string) {
		let labels = CAPTION_LABELS[kind] || CAPTION_LABELS.figure;
		return env.isZh() ? labels.zh : labels.en;
	}

	/** The number written after a marker, and where it sits. */
	function numberAfter(stream: string, end: number) {
		let m = stream.slice(end).match(/^(\s*)(\d+)/);
		if (!m) {
			return null;
		}
		let at = end + m[1].length;
		return { start: at, end: at + m[2].length, value: Number(m[2]) };
	}

	/** Every caption, in document order, with the number it should carry. */
	function captions() {
		let stream: string = body().dataStream || '';
		let counts: Record<string, number> = {};
		return (body().customRanges || [])
			.filter((r: any) => r.properties?.[CAPTION])
			.sort((a: any, b: any) => a.startIndex - b.startIndex)
			.map((r: any) => {
				let kind = r.properties[CAPTION].kind || 'figure';
				counts[kind] = (counts[kind] || 0) + 1;
				let label = stream.slice(r.startIndex, r.endIndex + 1).replace(/[\x00-\x1f]/g, '');
				let num = numberAfter(stream, r.endIndex + 1);
				return {
					rangeId: r.rangeId,
					kind,
					number: counts[kind],
					start: r.startIndex,
					end: r.endIndex + 1,
					numberStart: num?.start ?? null,
					numberEnd: num?.end ?? null,
					text: num ? `${label} ${num.value}` : label,
				};
			});
	}

	/** Every cross-reference, with the caption it points at. */
	function crossReferences() {
		let stream: string = body().dataStream || '';
		return (body().customRanges || [])
			.filter((r: any) => r.properties?.[XREF])
			.sort((a: any, b: any) => a.startIndex - b.startIndex)
			.map((r: any) => {
				let label = stream.slice(r.startIndex, r.endIndex + 1).replace(/[\x00-\x1f]/g, '');
				let num = numberAfter(stream, r.endIndex + 1);
				return {
					rangeId: r.rangeId,
					to: r.properties[XREF].to,
					start: r.startIndex,
					end: r.endIndex + 1,
					numberStart: num?.start ?? null,
					numberEnd: num?.end ?? null,
					text: num ? `${label} ${num.value}` : label,
				};
			});
	}

	/**
	 * Bring every caption and reference in line with document order.
	 *
	 * Edits run back to front so that an earlier edit cannot move a later
	 * one's offsets out from under it -- the same reason replaceAll() walks
	 * its matches in reverse.
	 */
	async function renumberCaptions() {
		let caps = captions();
		let byId = new Map(caps.map(c => [c.rangeId, c]));
		let edits: { start: number; end: number; text: string }[] = [];
		let want = (entry: any, number: number) => {
			if (entry.numberStart === null) {
				return;
			}
			if (Number(entry.text.split(/\s+/).pop()) == number) {
				return;
			}
			edits.push({ start: entry.numberStart, end: entry.numberEnd, text: String(number) });
		};
		for (let cap of caps) {
			want(cap, cap.number);
		}
		for (let ref of crossReferences()) {
			let cap = byId.get(ref.to);
			if (!cap) {
				// The caption it pointed at is gone. Left as it stands rather
				// than guessed at: a reference to a deleted figure is the
				// author's to resolve, and silently renumbering it to someone
				// else's figure is worse than leaving it visibly stale.
				continue;
			}
			want(ref, cap.number);
		}
		for (let edit of edits.sort((a, b) => b.start - a.start)) {
			await replaceAt(edit.start, edit.end, edit.text);
		}
		return edits.length;
	}

	/**
	 * A caption paragraph of its own, under the figure or over the table.
	 *
	 * @param kind figure | table | equation
	 * @param text the caption itself, without its number
	 */
	async function insertCaption(kind: string, text: string) {
		let label = captionLabel(kind);
		// A number to start from; renumber() settles it against the document
		let n = captions().filter(c => c.kind == kind).length + 1;
		let line = env.isZh()
			? `${label} ${n}：${text || ''}`
			: `${label} ${n}. ${text || ''}`;
		let ok = await insertBody({
			dataStream: line + '\r',
			paragraphs: [{ startIndex: line.length, paragraphId: generateRandomId(6), paragraphStyle: {} }],
			customRanges: [{
				startIndex: 0,
				endIndex: label.length - 1,
				rangeId: generateRandomId(6),
				rangeType: CustomRangeType.CUSTOM,
				properties: { [CAPTION]: { kind } },
			}],
		});
		if (ok) {
			await renumberCaptions();
			env.saveSoon();
		}
		return !!ok;
	}

	/**
	 * "as shown in 图 1", pointing at a caption by id. The text is a copy of
	 * the caption's label and number, and renumber() keeps it true.
	 */
	async function insertCrossReference(captionId: string) {
		let cap = captions().find(c => c.rangeId == captionId);
		if (!cap) {
			return false;
		}
		let label = captionLabel(cap.kind);
		let ok = await insertBody({
			dataStream: `${label} ${cap.number}`,
			customRanges: [{
				startIndex: 0,
				endIndex: label.length - 1,
				rangeId: generateRandomId(6),
				rangeType: CustomRangeType.CUSTOM,
				properties: { [XREF]: { to: captionId } },
			}],
		});
		if (ok) {
			env.saveSoon();
		}
		return !!ok;
	}

	/**
	 * A list of the figures (or tables) in the document, with their numbers.
	 *
	 * The marker range sits on the heading -- "图目录" never changes -- and
	 * its properties remember how many lines the list ran to, so rebuilding
	 * is "delete that many paragraphs after the heading, write new ones".
	 * Same rule as the captions: nothing mutable lives inside a range.
	 */
	async function insertCaptionList(kind: string) {
		let heading = env.isZh()
			? `${captionLabel(kind)}目录`
			: `List of ${captionLabel(kind)}s`;
		let lines = captions().filter(c => c.kind == kind);
		let stream = heading + '\r';
		let paragraphs: any[] = [
			{ startIndex: heading.length, paragraphId: generateRandomId(6), paragraphStyle: { namedStyleType: NamedStyleType.HEADING_2 } },
		];
		for (let cap of lines) {
			stream += cap.text;
			paragraphs.push({ startIndex: stream.length, paragraphId: generateRandomId(6), paragraphStyle: {} });
			stream += '\r';
		}
		let ok = await insertBody({
			dataStream: stream,
			paragraphs,
			customRanges: [{
				startIndex: 0,
				endIndex: heading.length - 1,
				rangeId: generateRandomId(6),
				rangeType: CustomRangeType.CUSTOM,
				properties: { [GENERATED]: { kind, lines: lines.length } },
			}],
		});
		if (ok) {
			env.saveSoon();
		}
		return !!ok;
	}

	/** The generated lists in the document, newest state of each. */
	function captionLists() {
		let stream: string = body().dataStream || '';
		return (body().customRanges || [])
			.filter((r: any) => r.properties?.[GENERATED])
			.sort((a: any, b: any) => a.startIndex - b.startIndex)
			.map((r: any) => ({
				rangeId: r.rangeId,
				kind: r.properties[GENERATED].kind,
				lines: r.properties[GENERATED].lines || 0,
				start: r.startIndex,
				end: r.endIndex + 1,
				heading: stream.slice(r.startIndex, r.endIndex + 1).replace(/[\x00-\x1f]/g, ''),
			}));
	}

	// -- Building blocks --

	function insertParagraphs(lines: { text: string; named?: number; list?: string }[]) {
		let stream = '';
		let paragraphs: any[] = [];
		let listId = generateRandomId(6);
		for (let line of lines) {
			stream += line.text;
			let p: any = { startIndex: stream.length, paragraphId: generateRandomId(6), paragraphStyle: line.named ? { namedStyleType: line.named } : {} };
			if (line.list) {
				p.bullet = { listType: line.list, listId: listId + line.list, nestingLevel: 0 };
			}
			paragraphs.push(p);
			stream += '\r';
		}
		return insertBody({ dataStream: stream, paragraphs });
	}

	function today() {
		return new Date().toLocaleDateString(env.isZh() ? 'zh-CN' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' });
	}

	function buildingBlock(kind: string) {
		let zh = env.isZh();
		if (kind == 'meeting-notes') {
			return insertParagraphs(zh
				? [{ text: '会议记录', named: NamedStyleType.HEADING_2 }, { text: today() }, { text: '参会人：' }, { text: '记录', named: NamedStyleType.HEADING_3 }, { text: '', list: 'BULLET_LIST' }, { text: '待办事项', named: NamedStyleType.HEADING_3 }, { text: '', list: 'CHECK_LIST' }]
				: [{ text: 'Meeting notes', named: NamedStyleType.HEADING_2 }, { text: today() }, { text: 'Attendees: ' }, { text: 'Notes', named: NamedStyleType.HEADING_3 }, { text: '', list: 'BULLET_LIST' }, { text: 'Action items', named: NamedStyleType.HEADING_3 }, { text: '', list: 'CHECK_LIST' }]);
		}
		if (kind == 'email-draft') {
			return insertParagraphs(zh
				? [{ text: '收件人：' }, { text: '抄送：' }, { text: '主题：' }, { text: '' }]
				: [{ text: 'To: ' }, { text: 'Cc: ' }, { text: 'Subject: ' }, { text: '' }]);
		}
		let sections = zh
			? ['摘要', '引言', '文献综述', '研究方法', '结果', '讨论', '结论', '参考文献']
			: ['Abstract', 'Introduction', 'Literature review', 'Methods', 'Results', 'Discussion', 'Conclusion', 'References'];
		return insertParagraphs(sections.flatMap(s => [{ text: s, named: NamedStyleType.HEADING_1 }, { text: '' }]));
	}

	// -- Page and section --

	function setColumns(count: number) {
		let snap = snapshot();
		let style = snap?.documentStyle || {};
		let sections = (body().sectionBreaks || []).filter((s: any) => s.sectionId);
		let gap = 24;
		let content = (style.pageSize?.width || 793.7) - (style.marginLeft ?? 90) - (style.marginRight ?? 90);
		let width = (content - gap * (count - 1)) / count;
		let columnProperties = count > 1
			? Array.from({ length: count }, (_, i) => ({ width, paddingEnd: i < count - 1 ? gap : 0 }))
			: [];
		// Only the top-level sections (a table cell's section break has none)
		let top = sections.slice(-1);
		return exec('doc.command.update-section', {
			unitId: unitID,
			updates: top.map((s: any) => ({ sectionId: s.sectionId, config: { columnProperties } })),
		});
	}

	function columnCount() {
		let sections = body().sectionBreaks || [];
		return sections[sections.length - 1]?.columnProperties?.length || 1;
	}

	function setOrientation(landscape: boolean) {
		let style = snapshot()?.documentStyle || {};
		let size = style.pageSize || { width: 793.7, height: 1122.5 };
		let long = Math.max(size.width, size.height);
		let short = Math.min(size.width, size.height);
		return exec('docs.command.page-setup', {
			pageOrient: landscape ? 1 : 0,
			pageSize: landscape ? { width: long, height: short } : { width: short, height: long },
			marginTop: style.marginTop ?? 72,
			marginBottom: style.marginBottom ?? 72,
			marginLeft: style.marginLeft ?? 90,
			marginRight: style.marginRight ?? 90,
		});
	}

	function isPaged() {
		return (snapshot()?.documentStyle?.documentFlavor ?? DocumentFlavor.TRADITIONAL) == DocumentFlavor.TRADITIONAL;
	}

	/** A page number (or the page count) in the footer, editing it if needed */
	async function insertPageField(fieldType: 'PAGE' | 'NUMPAGES', where: 'HEADER' | 'FOOTER' = 'FOOTER') {
		let r = range();
		if (!r?.segmentId) {
			await exec('doc.command.open-header-footer-panel', { editArea: where });
			await new Promise(resolve => setTimeout(resolve, 60));
		}
		return exec('doc.command.insert-header-footer-field', { unitId: unitID, fieldType });
	}

	function lineNumbers() {
		return !!snapshot()?.documentStyle?.ahafrog?.lineNumbers;
	}

	function setLineNumbers(on: boolean) {
		let snap = snapshot();
		if (!snap) {
			return;
		}
		snap.documentStyle.ahafrog = { ...(snap.documentStyle.ahafrog || {}) };
		if (on) {
			snap.documentStyle.ahafrog.lineNumbers = { countBy: 1, restart: 'continuous' };
		}
		else {
			delete snap.documentStyle.ahafrog.lineNumbers;
		}
		env.saveSoon();
		changed();
	}

	// -- Text --

	function stepFontSize(direction: 1 | -1) {
		let size = textStyleAt().fs || 11;
		return setFontSize(nextFontSize(size, direction, env.isZh()));
	}

	function setFontSize(pt: number) {
		return exec('doc.command.set-inline-format-fontsize', { value: pt });
	}

	function changeCase(kind: 'lower' | 'upper' | 'title') {
		let r = range();
		if (!r || r.startOffset == r.endOffset) {
			return false;
		}
		let start = Math.min(r.startOffset, r.endOffset);
		let end = Math.max(r.startOffset, r.endOffset);
		let stream: string = body().dataStream;
		// Paragraph by paragraph, so the paragraph marks stay where they are
		let pieces: [number, number][] = [];
		let from = start;
		for (let i = start; i <= end; i++) {
			if (i == end || /[\r\n\x00-\x08\x0b-\x1f￼]/.test(stream[i])) {
				if (i > from) pieces.push([from, i]);
				from = i + 1;
			}
		}
		for (let [a, b] of pieces.reverse()) {
			let text = stream.slice(a, b);
			let next = kind == 'lower' ? text.toLowerCase()
				: (kind == 'upper' ? text.toUpperCase()
					: text.toLowerCase().replace(/(^|[\s(\[{"'“‘-])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase()));
			if (next != text) {
				replaceAt(a, b, next);
			}
		}
		selectRange(start, end);
		return true;
	}

	function indent(direction: 1 | -1) {
		let raw = (body().paragraphs || []).find((x: any) => x.paragraphId == currentParagraph()?.id);
		if (raw?.bullet) {
			return exec('doc.command.change-list-nesting-level', { type: direction });
		}
		let current = raw?.paragraphStyle?.indentStart?.v || 0;
		let next = Math.max(0, Math.round((current + direction * INDENT) / INDENT) * INDENT);
		return setParagraph({ indentStart: { v: next } });
	}

	function spacing(which: 'spaceAbove' | 'spaceBelow', add: boolean) {
		return setParagraph({ [which]: { v: add ? SPACE : 0 } });
	}

	function border(kind: 'bottom' | 'box' | 'none') {
		let line = { color: { rgb: '#808080' }, width: 1, dashStyle: 1, padding: 4 };
		if (kind == 'none') {
			return setParagraph({ borderTop: undefined, borderBottom: undefined, borderLeft: undefined, borderRight: undefined });
		}
		if (kind == 'bottom') {
			return setParagraph({ borderBottom: line });
		}
		return setParagraph({ borderTop: line, borderBottom: line, borderLeft: line, borderRight: line });
	}

	function shading(color: string | null) {
		return setParagraph({ shading: color ? { backgroundColor: { rgb: color } } : undefined });
	}

	// -- Clipboard (chrome reads it: a content page may not) --

	async function paste({ html, text, plain }: { html?: string; text?: string; plain?: boolean }) {
		if (mode == 'viewing') {
			return false;
		}
		if (!plain && html) {
			// Citations from the reader or a note: the same path as a pasted
			// one (review.ts), so they stay live citations
			let parsed = review.methods.parsePaste({ html });
			let r = range();
			if (parsed && r) {
				post('office:paste', {
					at: Math.min(r.startOffset, r.endOffset),
					end: Math.max(r.startOffset, r.endOffset),
					text: parsed.text,
					cites: parsed.cites,
				});
				return true;
			}
		}
		let clipboard = injector.get(IDocClipboardService);
		if (plain || !html) {
			if (!text) {
				return false;
			}
			// Each line its own paragraph, in the paragraph's own style
			let lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
			let stream = '';
			let paragraphs: any[] = [];
			lines.forEach((line, i) => {
				stream += line.replace(/[\x00-\x08\x0b-\x1f]/g, ' ');
				if (i < lines.length - 1) {
					paragraphs.push({ startIndex: stream.length, paragraphId: generateRandomId(6), paragraphStyle: { ...paragraphStyleAt() } });
					stream += '\r';
				}
			});
			return insertBody({ dataStream: stream, paragraphs });
		}
		return clipboard.legacyPaste({ html, text, files: [] });
	}

	// -- Print --

	/**
	 * Print the document as HTML on pages of its own size. The editor draws
	 * on a canvas, which a print does not lay out by page.
	 */
	function print() {
		let snap = snapshot();
		if (!snap) {
			return false;
		}
		let style = snap.documentStyle || {};
		let size = style.pageSize || { width: 793.7, height: 1122.5 };
		let html = '';
		try {
			html = convertBodyToHtml(snap);
		}
		catch (e) {
			html = '<pre>' + String(body().dataStream || '').replace(/[<&]/g, (c: string) => (c == '<' ? '&lt;' : '&amp;')) + '</pre>';
		}
		let notes = footnotes();
		if (notes.length) {
			html += '<hr/><ol class="af-notes">' + notes.map(n => '<li>' + n.text.replace(/[<&]/g, (c: string) => (c == '<' ? '&lt;' : '&amp;')) + '</li>').join('') + '</ol>';
		}
		let frame = document.createElement('iframe');
		frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
		document.body.append(frame);
		let doc = frame.contentDocument!;
		doc.open();
		doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${(snap.title || '').replace(/</g, '&lt;')}</title><style>
			@page { size: ${size.width}px ${size.height}px; margin: ${style.marginTop ?? 72}px ${style.marginRight ?? 90}px ${style.marginBottom ?? 72}px ${style.marginLeft ?? 90}px; }
			body { font-family: Arial, sans-serif; font-size: 11pt; margin: 0; }
			p { margin: 0; } img { max-width: 100%; } table { border-collapse: collapse; } td, th { border: 1px solid #999; padding: 4px 8px; }
			.af-notes { font-size: 9pt; }
		</style></head><body>${html}</body></html>`);
		doc.close();
		setTimeout(() => {
			try {
				frame.contentWindow!.focus();
				frame.contentWindow!.print();
			}
			finally {
				setTimeout(() => frame.remove(), 1000);
			}
		}, 100);
		return true;
	}

	// -- Preferences (this user's, in this editor) --

	function loadPrefs() {
		try {
			return { smartQuotes: false, autoLinks: true, ...JSON.parse(localStorage.getItem('af-docs-prefs') || '{}') };
		}
		catch (e) {
			return { smartQuotes: false, autoLinks: true };
		}
	}

	function setPrefs(next: any) {
		prefs = { ...prefs, ...next };
		try {
			localStorage.setItem('af-docs-prefs', JSON.stringify(prefs));
		}
		catch (e) {
			// Kept for this session only
		}
	}

	function setDefaultText(ts: { ff?: string; fs?: number }) {
		let snap = snapshot();
		if (!snap) {
			return;
		}
		snap.documentStyle.textStyle = { ...(snap.documentStyle.textStyle || {}), ...ts };
		relayout();
		env.saveSoon();
	}

	/**
	 * After typing: curly quotes and links, as Docs and Word do them. Each is
	 * its own small edit, so one undo takes it back and leaves what was typed.
	 */
	let substituting = false;
	commands.onCommandExecuted((command: any) => {
		if (substituting || mode == 'viewing' || command.id != 'doc.command.insert-text') {
			return;
		}
		let typed: string = command.params?.body?.dataStream || '';
		if (typed.length != 1) {
			return;
		}
		let r = range();
		if (!r || r.segmentId || r.startOffset != r.endOffset) {
			return;
		}
		let at = r.startOffset;
		let stream: string = body().dataStream;
		substituting = true;
		setTimeout(() => {
			try {
				if (prefs.smartQuotes && (typed == '"' || typed == '\'') && stream[at - 1] == typed) {
					let before = stream[at - 2] || ' ';
					let opening = /[\s(\[{—–\r]/.test(before);
					let curly = typed == '"' ? (opening ? '“' : '”') : (opening ? '‘' : '’');
					replaceAt(at - 1, at, curly);
				}
				else if (prefs.autoLinks && /\s/.test(typed)) {
					let word = /(?:https?:\/\/|www\.)[^\s\x00-\x1f]+$/.exec(stream.slice(Math.max(0, at - 300), at - 1));
					if (word) {
						let end = at - 1;
						let start = end - word[0].length;
						let linked = (body().customRanges || []).some((x: any) => x.rangeType == CustomRangeType.HYPERLINK && x.startIndex <= start && x.endIndex >= start);
						if (!linked) {
							let url = word[0].replace(/[.,;:!?)\]]+$/, '');
							let selections = [{ startOffset: start, endOffset: start + url.length, collapsed: false, segmentId: '' }];
							exec('docs.command.add-hyper-link', { unitId: unitID, payload: /^www\./.test(url) ? 'https://' + url : url, selections })
								.then(() => selectRange(at, at));
						}
					}
				}
			}
			finally {
				substituting = false;
			}
		}, 0);
	});

	// -- Images --

	function pickImage() {
		let input = document.createElement('input');
		input.type = 'file';
		input.accept = 'image/*';
		input.addEventListener('change', async () => {
			let file = input.files?.[0];
			if (file) {
				await insertImageFile(file);
			}
		});
		input.click();
	}

	async function insertImageFile(file: Blob) {
		let source: string = await new Promise((resolve, reject) => {
			let reader = new FileReader();
			reader.onload = () => resolve(String(reader.result));
			reader.onerror = () => reject(reader.error);
			reader.readAsDataURL(file);
		});
		return insertImage(source);
	}

	async function insertImage(source: string) {
		let img = new Image();
		await new Promise((resolve, reject) => {
			img.onload = resolve;
			img.onerror = reject;
			img.src = source;
		});
		let style = snapshot()?.documentStyle || {};
		let max = (style.pageSize?.width || 793.7) - (style.marginLeft ?? 90) - (style.marginRight ?? 90);
		let scale = Math.min(1, max / (img.naturalWidth || 1));
		let width = Math.round((img.naturalWidth || 100) * scale);
		let height = Math.round((img.naturalHeight || 100) * scale);
		let drawingId = generateRandomId(6);
		return exec('doc.command.insert-doc-image', {
			unitId: unitID,
			drawings: [{
				unitId: unitID,
				subUnitId: unitID,
				drawingId,
				drawingType: 0,
				imageSourceType: 'BASE64',
				source,
				transform: { left: 0, top: 0, width, height },
				docTransform: {
					size: { width, height },
					positionH: { relativeFrom: 0, posOffset: 0 },
					positionV: { relativeFrom: 0, posOffset: 0 },
					angle: 0,
				},
				behindDoc: 0,
				title: '',
				description: '',
				layoutType: 0,
				wrapText: 0,
				distB: 0, distL: 0, distR: 0, distT: 0,
			}],
		});
	}

	return {
		exec,
		body,
		snapshot,
		range,
		mode: () => mode,
		setMode,
		onChange: (fn: () => void) => listeners.add(fn),
		onEdit: (fn: () => void) => editListeners.add(fn),
		changed,
		pageCount,
		currentParagraph,
		paragraphs: () => review.methods.paragraphs({}),
		paragraphStyleAt,
		textStyleAt,
		setParagraph,
		insertText,
		insertBody,
		matches,
		selectRange,
		replaceAt,
		replaceAll,
		insertFootnote,
		footnotes,
		setFootnoteText,
		bookmarks,
		addBookmark,
		removeRange,
		addRange,
		insertEquation,
		captions,
		crossReferences,
		insertCaption,
		insertCrossReference,
		renumberCaptions,
		insertCaptionList,
		captionLists,
		buildingBlock,
		today,
		setColumns,
		columnCount,
		setOrientation,
		isPaged,
		insertPageField,
		lineNumbers,
		setLineNumbers,
		stepFontSize,
		setFontSize,
		changeCase,
		indent,
		spacing,
		border,
		shading,
		paste,
		print,
		prefs: () => prefs,
		setPrefs,
		setDefaultText,
		pickImage,
		insertImage,
		selectedRows,
		symbols: SYMBOLS,
		countText,
	};
}

export type Tools = ReturnType<typeof createTools>;
