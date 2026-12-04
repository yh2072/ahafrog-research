// A deck as plain data, between whatever made it and Univer's slides.
//
// Two readers write it: the .pptx importer (pptx.ts) and Studio's editable
// export, which reads a rendered design page box by box (studio/export.js).
// One builder turns it into a Univer slides snapshot, so both get the same
// rich text: runs with their own size, weight, colour and font, paragraphs
// with their own alignment and line spacing. Univer's open-source slides
// draw all of that (their RichText adaptor renders an IDocumentData); before
// this a text box kept only its first run's look.
//
//   deck   { title, pageSize: { width, height }, pages: [page] }
//   page   { background?, notes?, elements: [element] }
//   element
//     { kind: 'text', box, paragraphs: [{ align?, lineSpacing?, runs: [run] }], role? }
//     { kind: 'shape', box, shape?: 'rect'|'roundRect'|'ellipse', fill?, radius?, outline?: { color, weight } }
//     { kind: 'image', box, data }                       data: a data: URL
//   box    { left, top, width, height, angle?, flipX?, flipY? }   page px
//   run    { text, fs?, bold?, italic?, underline?, strike?, color?, font? }   fs in pt

export const ELEMENT = { SHAPE: 0, IMAGE: 1, TEXT: 2 };
// Univer's HorizontalAlign
export const ALIGN: Record<string, number> = { left: 1, center: 2, right: 3, justify: 4 };
const ALIGN_NAME: Record<number, string> = { 1: 'left', 2: 'center', 3: 'right', 4: 'justify', 5: 'justify', 6: 'justify' };

let counter = 0;
export const newID = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export interface Run {
	text: string;
	fs?: number;
	bold?: boolean;
	italic?: boolean;
	underline?: boolean;
	strike?: boolean;
	color?: string;
	font?: string;
}

export interface Paragraph {
	align?: string;
	lineSpacing?: number;
	runs: Run[];
}

function runStyle(run: Run) {
	let ts: Record<string, any> = {};
	if (run.fs) ts.fs = run.fs;
	if (run.bold) ts.bl = 1;
	if (run.italic) ts.it = 1;
	if (run.underline) ts.ul = { s: 1 };
	if (run.strike) ts.st = { s: 1 };
	if (run.color) ts.cl = { rgb: run.color };
	if (run.font) ts.ff = run.font;
	return ts;
}

/**
 * Paragraphs as a Univer document: one \r per paragraph, \r\n at the end,
 * a text run per run.
 */
export function richFromParagraphs(paragraphs: Paragraph[], box: { width: number; height: number }) {
	let dataStream = '';
	let textRuns: any[] = [];
	let paras: any[] = [];
	for (let p of paragraphs) {
		for (let run of p.runs) {
			// Line breaks inside a run would be read as paragraph ends
			let text = String(run.text || '').replace(/[\r\n]+/g, ' ');
			if (!text) continue;
			let st = dataStream.length;
			dataStream += text;
			textRuns.push({ st, ed: dataStream.length, ts: runStyle(run) });
		}
		let paragraphStyle: Record<string, any> = {};
		if (p.align && ALIGN[p.align]) paragraphStyle.horizontalAlign = ALIGN[p.align];
		if (p.lineSpacing && p.lineSpacing > 0) {
			paragraphStyle.lineSpacing = p.lineSpacing;
			// AUTO: a multiple of the line
			paragraphStyle.spacingRule = 0;
		}
		paras.push({ startIndex: dataStream.length, paragraphStyle });
		dataStream += '\r';
	}
	dataStream += '\n';
	return {
		id: newID('rich'),
		body: { dataStream, textRuns, paragraphs: paras },
		documentStyle: {
			// Text in a shape, as PowerPoint lays it out. Left unsaid, Univer
			// takes a document for a "modern" page and gives it 50pt margins:
			// the text sat 67px in from its box and wrapped 134px early
			documentFlavor: 3,
			pageSize: { width: box.width, height: box.height },
			marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
		},
	};
}

/** The plain text of paragraphs, as a text box keeps it alongside. */
export function plainText(paragraphs: Paragraph[]) {
	return paragraphs.map(p => p.runs.map(r => String(r.text || '').replace(/[\r\n]+/g, ' ')).join('')).join('\n');
}

/**
 * A text element's paragraphs, whichever way it holds its text: a rich
 * document (an import, or a box Univer's editor rewrote), or plain text with
 * one style for the box.
 */
export function paragraphsOf(el: any): Paragraph[] {
	let rt = el.richText || {};
	let rich = rt.rich;
	if (rt.text == null && rich?.body?.dataStream != null) {
		let body = rich.body;
		let stream: string = body.dataStream;
		let runs: any[] = (body.textRuns || []).slice().sort((a: any, b: any) => a.st - b.st);
		let ends: any[] = (body.paragraphs || []).slice().sort((a: any, b: any) => a.startIndex - b.startIndex);
		let out: Paragraph[] = [];
		let start = 0;
		let styleAt = (i: number) => runs.find(r => r.st <= i && i < r.ed)?.ts || {};
		let fromStyle = (text: string, ts: any): Run => ({
			text,
			fs: ts.fs ?? rt.fs,
			bold: !!(ts.bl ?? rt.bl),
			italic: !!(ts.it ?? rt.it),
			underline: !!(ts.ul?.s ?? rt.ul?.s),
			strike: !!(ts.st?.s ?? rt.st?.s),
			color: ts.cl?.rgb ?? rt.cl?.rgb,
			font: ts.ff ?? rt.ff,
		});
		let paraEnds = ends.length ? ends : [{ startIndex: stream.replace(/\r?\n$/, '').length }];
		for (let end of paraEnds) {
			let stop = end.startIndex;
			let pruns: Run[] = [];
			let i = start;
			while (i < stop) {
				let ts = styleAt(i);
				let j = i + 1;
				while (j < stop && styleAt(j) === ts) j++;
				let text = stream.slice(i, j).replace(/[\r\n]/g, '');
				if (text) pruns.push(fromStyle(text, ts));
				i = j;
			}
			let ps = end.paragraphStyle || {};
			out.push({
				align: ALIGN_NAME[ps.horizontalAlign] || undefined,
				lineSpacing: ps.spacingRule === 0 || ps.spacingRule == null ? ps.lineSpacing : undefined,
				runs: pruns,
			});
			start = stop + 1;
		}
		return out;
	}
	let text = String(rt.text ?? '');
	return text.split('\n').map(line => ({
		runs: [{
			text: line,
			fs: rt.fs,
			bold: !!rt.bl,
			italic: !!rt.it,
			underline: !!rt.ul?.s,
			strike: !!rt.st?.s,
			color: rt.cl?.rgb,
			font: rt.ff,
		}],
	}));
}

function place(box: any) {
	let out: Record<string, any> = {
		left: box.left, top: box.top, width: box.width, height: box.height,
	};
	if (box.angle) out.angle = box.angle;
	if (box.flipX) out.flipX = true;
	if (box.flipY) out.flipY = true;
	return out;
}

/**
 * One deck element as a Univer page element, or null for one with nothing
 * to draw.
 */
export function elementFromSpec(spec: any, zIndex: number) {
	let box = spec.box;
	if (!box || !(box.width > 0) || !(box.height > 0)) return null;
	if (spec.kind == 'text') {
		let paragraphs: Paragraph[] = (spec.paragraphs || []).filter((p: Paragraph) => p && Array.isArray(p.runs));
		if (!plainText(paragraphs).trim()) return null;
		let first = paragraphs.flatMap(p => p.runs).find(r => r.text) || {} as Run;
		let id = newID('text');
		return {
			id, zIndex, ...place(box),
			title: spec.role || 'text', description: '',
			type: ELEMENT.TEXT,
			richText: {
				// The box's own style is its first run's: what a reader that
				// ignores the rich body (and slides.ts's describe) falls back on
				fs: first.fs || 18,
				cl: { rgb: first.color || '#1e2430' },
				bl: first.bold ? 1 : 0,
				rich: richFromParagraphs(paragraphs, box),
			},
		};
	}
	if (spec.kind == 'shape') {
		let id = newID('shape');
		let shapeProperties: Record<string, any> = {
			shapeBackgroundFill: { rgb: spec.fill || 'transparent' },
		};
		if (spec.radius) shapeProperties.radius = spec.radius;
		if (spec.outline?.color && spec.outline.weight > 0) {
			shapeProperties.outline = { outlineFill: { rgb: spec.outline.color }, weight: spec.outline.weight };
		}
		return {
			id, zIndex, ...place(box), title: spec.role || 'shape', description: '',
			type: ELEMENT.SHAPE,
			shape: { shapeType: spec.shape || (spec.radius ? 'roundRect' : 'rect'), text: '', shapeProperties },
		};
	}
	if (spec.kind == 'image' && /^data:image\//.test(spec.data || '')) {
		let id = newID('image');
		return {
			id, zIndex, ...place(box), title: spec.role || 'image', description: '',
			type: ELEMENT.IMAGE,
			image: { imageProperties: { contentUrl: spec.data } },
		};
	}
	return null;
}

export function deckToSlides(deck: any, id: string, title: string, fallback: () => any) {
	let pageSize = deck?.pageSize?.width > 0 ? { width: deck.pageSize.width, height: deck.pageSize.height } : { width: 960, height: 540 };
	let pages: Record<string, any> = {};
	let pageOrder: string[] = [];
	for (let [index, spec] of (deck?.pages || []).entries()) {
		let elements: Record<string, any> = {};
		let z = 1;
		for (let e of spec.elements || []) {
			let el = elementFromSpec(e, z);
			if (el) {
				elements[el.id] = el;
				z++;
			}
		}
		let pid = `page-${index + 1}`;
		pages[pid] = {
			id: pid,
			pageType: 0,
			zIndex: 1,
			title: spec.title || pid,
			description: '',
			pageBackgroundFill: { rgb: spec.background || '#ffffff' },
			pageElements: elements,
			afNotes: spec.notes || '',
		};
		pageOrder.push(pid);
	}
	if (!pageOrder.length) {
		return fallback();
	}
	return { id, title: deck.title || title, pageSize, body: { pages, pageOrder } };
}

// The inner margin Univer gives a plain text box (a "modern" document's
// 50pt), in page px
export const PLAIN_INSET = 50 / 0.75;

/**
 * A plain text box as a rich one, in place, where it shows the same: its box
 * moved in by the margin Univer drew it with. Rich boxes have no margin, so
 * they export where they are drawn; a plain box drew 67px in from where the
 * .pptx put it.
 */
export function richify(el: any) {
	if (el?.type != ELEMENT.TEXT || !el.richText || el.richText.text == null) {
		return el;
	}
	let paragraphs = paragraphsOf(el);
	let w = el.width || 0;
	let h = el.height || 0;
	let inset = Math.min(PLAIN_INSET, Math.max(0, (w - 8) / 2));
	el.left = (el.left || 0) + inset;
	el.top = (el.top || 0) + Math.min(PLAIN_INSET, Math.max(0, (h - 8) / 2));
	el.width = Math.max(8, w - 2 * inset);
	el.height = Math.max(8, h - 2 * Math.min(PLAIN_INSET, Math.max(0, (h - 8) / 2)));
	delete el.richText.text;
	el.richText.rich = richFromParagraphs(paragraphs, { width: el.width, height: el.height });
	return el;
}

/** Every plain text box of a slides snapshot, rich (see richify). */
export function richifyDeck(snapshot: any) {
	for (let page of Object.values<any>(snapshot?.body?.pages || {})) {
		for (let el of Object.values<any>(page.pageElements || {})) {
			richify(el);
		}
	}
	return snapshot;
}

/**
 * New text for a box, in the look of its first run and paragraph.
 */
export function setRichText(el: any, text: string) {
	let first = paragraphsOf(el)[0] || { runs: [] } as Paragraph;
	let style = { ...(first.runs[0] || {}) };
	delete (style as any).text;
	let paragraphs = String(text).split('\n').map(line => ({
		align: first.align,
		lineSpacing: first.lineSpacing,
		runs: [{ ...style, text: line }],
	}));
	el.richText = { ...el.richText, rich: richFromParagraphs(paragraphs, { width: el.width || 100, height: el.height || 40 }) };
	delete el.richText.text;
}

/** Recolour every run of a rich box. */
export function recolor(el: any, color: string) {
	el.richText.cl = { rgb: color };
	for (let run of el.richText?.rich?.body?.textRuns || []) {
		run.ts = { ...(run.ts || {}), cl: { rgb: color } };
	}
}
