// AI 排版, host side: apply a house style (fonts, sizes, spacing, indents,
// heading looks, margins) to the whole document as one change that can be
// taken back.
//
// The change replaces the body's text runs, its paragraph styles and the
// document style, and returns what they were. Chrome keeps that as a pending
// revision: rejecting it puts the old styles back -- as long as the text
// itself has not changed since, because the old runs are offsets into it.

import { ICommandService, IUniverInstanceService, JSONX, NamedStyleType, UniverInstanceType } from '@univerjs/core';
import { RichTextEditingMutation } from '@univerjs/docs';

export interface TextLook {
	ff?: string;
	fs?: number;
	bl?: number;
	it?: number;
	align?: number;
	spaceAbove?: number;
	spaceBelow?: number;
}

export interface FormatSpec {
	id?: string;
	body: TextLook & { lineSpacing?: number; indentFirstLine?: number };
	headings?: Record<string, TextLook>;
	margins?: { top?: number; bottom?: number; left?: number; right?: number };
	// Paragraphs to treat as headings although they are not styled as such
	// (the AI reads them off the text): paragraph id -> 'title' | '1' | '2' | '3'
	headingMap?: Record<string, string>;
}

const NAMED_FOR: Record<string, number> = {
	title: NamedStyleType.TITLE,
	1: NamedStyleType.HEADING_1,
	2: NamedStyleType.HEADING_2,
	3: NamedStyleType.HEADING_3,
};

const HEADING_LEVEL: Record<number, string> = {
	[NamedStyleType.TITLE]: 'title',
	[NamedStyleType.HEADING_1]: '1',
	[NamedStyleType.HEADING_2]: '2',
	[NamedStyleType.HEADING_3]: '3',
	[NamedStyleType.HEADING_4]: '4',
	[NamedStyleType.HEADING_5]: '4',
};

function clone<T>(value: T): T {
	return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

/**
 * The content range of each paragraph and its heading level ('' for body).
 */
function ranges(body: any, headingMap: Record<string, string> = {}) {
	let out: { start: number; end: number; level: string; index: number }[] = [];
	let start = 0;
	(body.paragraphs || []).forEach((p: any, index: number) => {
		let end = p.startIndex;
		let s = start;
		while (body.dataStream[s] == '\n' && s < end) {
			s++;
		}
		let level = headingMap[p.paragraphId] ?? (HEADING_LEVEL[p.paragraphStyle?.namedStyleType] || '');
		out.push({ start: s, end, level, index });
		start = end + 1;
	});
	return out;
}

function lookFor(spec: FormatSpec, level: string): TextLook {
	if (!level) {
		return spec.body;
	}
	let h = spec.headings || {};
	return { ...spec.body, ...(h[level] || h['1'] || {}) };
}

function runStyle(look: TextLook) {
	let ts: any = {};
	if (look.ff) ts.ff = look.ff;
	if (look.fs) ts.fs = look.fs;
	if (look.bl !== undefined) ts.bl = look.bl;
	if (look.it !== undefined) ts.it = look.it;
	return ts;
}

export function createFormatter(univer: any, unitID: string) {
	let injector = univer.__getInjector();

	function model() {
		return injector.get(IUniverInstanceService).getUnit(unitID, UniverInstanceType.UNIVER_DOC);
	}

	function mutate(path: (string | number)[], from: any, to: any) {
		let actions = JSONX.getInstance().replaceOp(path, from, to);
		return injector.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
			unitId: unitID,
			actions,
			textRanges: undefined,
			segmentId: '',
			noHistory: true,
		});
	}

	/**
	 * What the document looks like now, for the before/after preview and for
	 * matching a sample: its most used body font, size and spacing, its first
	 * heading's look, its margins, and a little of its text.
	 */
	function describe(snapshot = model()?.getSnapshot()) {
		let body = snapshot?.body || { dataStream: '', paragraphs: [] };
		let weights = new Map<string, number>();
		let headingLook: TextLook | null = null;
		let headingText = '';
		let bodyText = '';
		let spacing = new Map<number, number>();
		let indent = 0;
		let runs = body.textRuns || [];
		for (let r of ranges(body)) {
			let text = body.dataStream.slice(r.start, r.end);
			let ps = (body.paragraphs || [])[r.index]?.paragraphStyle || {};
			let inRuns = runs.filter((run: any) => run.st < r.end && run.ed > r.start);
			if (r.level) {
				if (!headingLook && text.trim()) {
					let ts = inRuns[0]?.ts || {};
					headingLook = { ff: ts.ff, fs: ts.fs, bl: ts.bl, align: ps.horizontalAlign };
					headingText = text;
				}
				continue;
			}
			if (!text.trim()) {
				continue;
			}
			if (!bodyText) {
				bodyText = text;
				indent = ps.indentFirstLine?.v || 0;
			}
			spacing.set(ps.lineSpacing || 1, (spacing.get(ps.lineSpacing || 1) || 0) + text.length);
			for (let run of inRuns) {
				let key = JSON.stringify([run.ts?.ff || '', run.ts?.fs || 0]);
				let len = Math.min(run.ed, r.end) - Math.max(run.st, r.start);
				weights.set(key, (weights.get(key) || 0) + len);
			}
		}
		let top = [...weights.entries()].sort((a, b) => b[1] - a[1])[0];
		let [ff, fs] = top ? JSON.parse(top[0]) : ['', 0];
		let lineSpacing = [...spacing.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 1;
		let ds = snapshot?.documentStyle || {};
		return {
			body: { ff: ff || undefined, fs: fs || undefined, lineSpacing, indentFirstLine: indent },
			heading: headingLook,
			headingText,
			bodyText,
			margins: { top: ds.marginTop, bottom: ds.marginBottom, left: ds.marginLeft, right: ds.marginRight },
		};
	}

	/**
	 * A spec that makes a document look like a sample one.
	 */
	function specFromSnapshot(snapshot: any): FormatSpec {
		let d = describe(snapshot);
		let spec: FormatSpec = {
			id: 'sample',
			body: { ...d.body },
			margins: d.margins,
		};
		if (d.heading) {
			spec.headings = { title: d.heading, 1: d.heading, 2: d.heading, 3: d.heading };
		}
		return spec;
	}

	/**
	 * Apply a spec. Returns what is needed to take it back.
	 */
	function apply(spec: FormatSpec) {
		let snapshot = model().getSnapshot();
		let body = snapshot.body;
		let before = {
			textRuns: clone(body.textRuns),
			paragraphs: clone(body.paragraphs),
			documentStyle: clone(snapshot.documentStyle),
			dataStream: body.dataStream,
		};
		let oldRuns = body.textRuns || [];
		let runs: any[] = [];
		let paragraphs = clone(body.paragraphs || []);
		let map = spec.headingMap || {};
		for (let r of ranges(body, map)) {
			let look = lookFor(spec, r.level);
			let ps = paragraphs[r.index].paragraphStyle = { ...(paragraphs[r.index].paragraphStyle || {}) };
			if (map[paragraphs[r.index].paragraphId] !== undefined) {
				let level = map[paragraphs[r.index].paragraphId];
				ps.namedStyleType = level ? NAMED_FOR[level] : NamedStyleType.NORMAL_TEXT;
			}
			if (spec.body.lineSpacing) {
				ps.lineSpacing = r.level ? Math.min(spec.body.lineSpacing, 1.5) : spec.body.lineSpacing;
				ps.spacingRule = 0;
			}
			if (look.spaceAbove !== undefined) ps.spaceAbove = { v: look.spaceAbove };
			if (look.spaceBelow !== undefined) ps.spaceBelow = { v: look.spaceBelow };
			if (!r.level && spec.body.indentFirstLine !== undefined) {
				ps.indentFirstLine = { v: spec.body.indentFirstLine };
			}
			if (r.level) {
				ps.indentFirstLine = { v: 0 };
			}
			if (look.align) ps.horizontalAlign = look.align;
			if (r.end <= r.start) {
				continue;
			}
			// Keep every run's other styling (colour, underline...) and set
			// font, size and weight over the whole paragraph
			let base = runStyle(look);
			let cuts = new Set<number>([r.start, r.end]);
			for (let run of oldRuns) {
				if (run.st > r.start && run.st < r.end) cuts.add(run.st);
				if (run.ed > r.start && run.ed < r.end) cuts.add(run.ed);
			}
			let points = [...cuts].sort((a, b) => a - b);
			for (let i = 0; i + 1 < points.length; i++) {
				let st = points[i];
				let ed = points[i + 1];
				let old = oldRuns.find((run: any) => run.st <= st && run.ed >= ed);
				runs.push({ st, ed, ts: { ...(old?.ts || {}), ...base } });
			}
		}
		let ds = { ...(snapshot.documentStyle || {}) };
		let m = spec.margins || {};
		if (m.top !== undefined) ds.marginTop = m.top;
		if (m.bottom !== undefined) ds.marginBottom = m.bottom;
		if (m.left !== undefined) ds.marginLeft = m.left;
		if (m.right !== undefined) ds.marginRight = m.right;

		mutate(['body', 'textRuns'], before.textRuns, runs);
		mutate(['body', 'paragraphs'], before.paragraphs, paragraphs);
		mutate(['documentStyle'], before.documentStyle, ds);
		return before;
	}

	/**
	 * Put the styles from before apply() back.
	 */
	function restore(before: any) {
		let snapshot = model().getSnapshot();
		let body = snapshot.body;
		if (body.dataStream !== before.dataStream) {
			return { ok: false, reason: 'moved' };
		}
		mutate(['body', 'textRuns'], clone(body.textRuns), before.textRuns);
		mutate(['body', 'paragraphs'], clone(body.paragraphs), before.paragraphs);
		mutate(['documentStyle'], clone(snapshot.documentStyle), before.documentStyle);
		return { ok: true };
	}

	return { describe, specFromSnapshot, apply, restore };
}

/**
 * The look of a .docx read from its XML: the converter that imports Word
 * files keeps text and structure but not fonts, spacing or margins, which
 * is exactly what a sample is for.
 *
 * Body look = the most used run font and size outside headings (weighted
 * by text length); heading look = the first heading paragraph's run;
 * spacing, first-line indent and margins from paragraph and section
 * properties. Word units: sizes in half-points, lengths in twentieths of a
 * point, line spacing in 240ths of a line.
 */
export async function specFromDocx(bytes: Uint8Array): Promise<FormatSpec> {
	let JSZip = (await import('jszip')).default;
	let zip = await JSZip.loadAsync(bytes);
	let parse = async (name: string) => {
		let file = zip.file(name);
		return file ? new DOMParser().parseFromString(await file.async('string'), 'application/xml') : null;
	};
	let doc = await parse('word/document.xml');
	let styles = await parse('word/styles.xml');
	const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
	let attr = (el: Element | null | undefined, name: string) => el?.getAttributeNS(W, name) ?? el?.getAttribute('w:' + name) ?? null;
	let child = (el: Element | null | undefined, name: string) => el ? el.getElementsByTagNameNS(W, name)[0] || null : null;

	let defaults: any = {};
	let rDefault = styles ? child(child(styles.documentElement, 'rPrDefault'), 'rPr') : null;
	if (rDefault) {
		defaults.ff = attr(child(rDefault, 'rFonts'), 'ascii') || attr(child(rDefault, 'rFonts'), 'eastAsia') || undefined;
		let sz = attr(child(rDefault, 'sz'), 'val');
		defaults.fs = sz ? Number(sz) / 2 : undefined;
	}

	let weights = new Map<string, number>();
	let spacing = new Map<number, number>();
	let heading: TextLook | null = null;
	let indent: number | undefined;
	for (let p of Array.from(doc?.getElementsByTagNameNS(W, 'p') || [])) {
		let pPr = child(p, 'pPr');
		let style = attr(child(pPr, 'pStyle'), 'val') || '';
		let isHeading = /heading|title|标题/i.test(style);
		let runs = Array.from(p.getElementsByTagNameNS(W, 'r'));
		let text = runs.map(r => Array.from(r.getElementsByTagNameNS(W, 't')).map(t => t.textContent).join('')).join('');
		if (!text.trim()) {
			continue;
		}
		let look = (r: Element) => {
			let rPr = child(r, 'rPr');
			let fonts = child(rPr, 'rFonts');
			let sz = attr(child(rPr, 'sz'), 'val');
			return {
				ff: attr(fonts, 'ascii') || attr(fonts, 'eastAsia') || defaults.ff,
				fs: sz ? Number(sz) / 2 : defaults.fs,
				bl: child(rPr, 'b') ? 1 : 0,
				it: child(rPr, 'i') ? 1 : 0,
			};
		};
		let jc = attr(child(pPr, 'jc'), 'val');
		let align = jc == 'center' ? 2 : (jc == 'both' ? 4 : (jc == 'right' ? 3 : 1));
		if (isHeading) {
			if (!heading && runs[0]) {
				heading = { ...look(runs[0]), align };
			}
			continue;
		}
		for (let r of runs) {
			let l = look(r);
			let len = Array.from(r.getElementsByTagNameNS(W, 't')).map(t => t.textContent).join('').length;
			let key = JSON.stringify([l.ff || '', l.fs || 0]);
			weights.set(key, (weights.get(key) || 0) + len);
		}
		let line = attr(child(pPr, 'spacing'), 'line');
		let ls = line ? Math.round(Number(line) / 240 * 10) / 10 : 1;
		spacing.set(ls, (spacing.get(ls) || 0) + text.length);
		if (indent === undefined) {
			let first = attr(child(pPr, 'ind'), 'firstLine');
			indent = first ? Number(first) / 20 : 0;
		}
	}
	let top = [...weights.entries()].sort((a, b) => b[1] - a[1])[0];
	let [ff, fs] = top ? JSON.parse(top[0]) : ['', 0];
	let lineSpacing = [...spacing.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 1;
	let pgMar = child(doc?.documentElement, 'pgMar');
	let twips = (name: string) => {
		let v = attr(pgMar, name);
		return v ? Number(v) / 20 : undefined;
	};
	let spec: FormatSpec = {
		id: 'sample',
		body: { ff: ff || undefined, fs: fs || undefined, lineSpacing, indentFirstLine: indent || 0 },
		margins: { top: twips('top'), bottom: twips('bottom'), left: twips('left'), right: twips('right') },
	};
	if (heading) {
		spec.headings = { title: heading, 1: heading, 2: heading, 3: heading };
	}
	return spec;
}
