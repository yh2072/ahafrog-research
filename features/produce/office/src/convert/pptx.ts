// pptx <-> Univer slides snapshot.
//
// Import reads a .pptx into the plain deck of deck.ts -- every text run with
// its own size, weight, colour and font, paragraphs with their alignment and
// spacing, placeholders and colours resolved through the layout, master and
// theme, groups unrolled, rotation kept, tables as cells -- and deck.ts
// builds the Univer snapshot. Export writes each element back with
// pptxgenjs, rich text as runs. Animations, SmartArt and charts are not
// carried (a chart says it is there), so an imported .pptx is kept beside the
// working copy rather than replaced.

import { hex6 } from './color';
import { ommlToText } from './docx-import';
import { deckToSlides, paragraphsOf, PLAIN_INSET, richFromParagraphs, type Paragraph, type Run } from './deck';
import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';

const MATH = 'http://schemas.openxmlformats.org/officeDocument/2006/math';

/**
 * A paragraph's text in reading order: runs, line breaks, and equations in
 * their linear form (x^2, (a+b)/c). An equation lives in an
 * AlternateContent whose fallback is a picture of it, so reading only the
 * a:t elements dropped it without a trace.
 */
function paraText(node: Element): string {
	// Handed the AlternateContent itself: one of its two, never both (the
	// equation and then "[picture of the equation]")
	if (node.localName == 'AlternateContent') {
		let pick = alternative(node);
		return pick ? paraText(pick) : '';
	}
	let out = '';
	for (let el of Array.from(node.childNodes) as Element[]) {
		if (el.nodeType != 1) continue;
		if (el.namespaceURI == MATH && (el.localName == 'oMath' || el.localName == 'oMathPara')) {
			out += (el.localName == 'oMathPara'
				? Array.from(el.childNodes).filter((c: any) => c.localName == 'oMath') as Element[]
				: [el]).map(ommlToText).join(' ');
		}
		else if (el.localName == 'AlternateContent') {
			let pick = alternative(el);
			if (pick) out += paraText(pick);
		}
		else if (el.tagName == 'a:t') out += el.textContent || '';
		else if (el.tagName == 'a:br') out += '\n';
		else out += paraText(el);
	}
	return out;
}

/** An AlternateContent's equation if it has one, else its fallback */
function alternative(el: Element) {
	let choice = Array.from(el.childNodes).find((c: any) => c.localName == 'Choice') as Element | undefined;
	let fallback = Array.from(el.childNodes).find((c: any) => c.localName == 'Fallback') as Element | undefined;
	return choice && choice.getElementsByTagNameNS(MATH, 'oMath').length ? choice : fallback;
}

const textOf = (el: Element) => Array.from(el.getElementsByTagName('a:p')).map(paraText).join('\n').trim();
// The editor's language (boot.ts sets it before anything is read)
const zh = () => /^zh/i.test(globalThis.document?.documentElement?.lang || '');

// 16:9 at 96 dpi: 10in x 5.625in
export const PAGE = { width: 960, height: 540 };
const PX_PER_IN = 96;
const EMU_PER_PX = 9525;

const ELEMENT = { SHAPE: 0, IMAGE: 1, TEXT: 2 };

let counter = 0;
const newID = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

function page(id: string, elements: Record<string, any>, background = '#ffffff') {
	return {
		id,
		pageType: 0,
		zIndex: 1,
		title: id,
		description: '',
		pageBackgroundFill: { rgb: background },
		pageElements: elements,
	};
}

function textElement(text: string, box: any, style: Record<string, any> = {}) {
	let id = newID('text');
	return {
		id,
		zIndex: 2,
		left: box.left, top: box.top, width: box.width, height: box.height,
		title: 'text', description: '',
		type: ELEMENT.TEXT,
		// Rich, so it is drawn where its box is (deck.ts richify)
		richText: {
			fs: style.fs || 20, cl: { rgb: style.color || '#1e2430' }, bl: style.bold ? 1 : 0,
			rich: richFromParagraphs([{ runs: [{ text, fs: style.fs || 20, color: style.color || '#1e2430', bold: !!style.bold }] }], box),
		},
	};
}

/** A first slide that is not blank: a title and a subtitle box. */
export function emptySlides(id: string, title: string) {
	let first = 'page-1';
	let t = textElement(title || 'Title', { left: 80, top: 170, width: 800, height: 80 }, { fs: 40, bold: true });
	let s = textElement('', { left: 80, top: 270, width: 800, height: 50 }, { fs: 22, color: '#4a5363' });
	return {
		id,
		title,
		pageSize: PAGE,
		body: { pages: { [first]: page(first, { [t.id]: t, [s.id]: s }) }, pageOrder: [first] },
	};
}

const attr = (el: Element | null | undefined, name: string) => el?.getAttribute(name) ?? null;
const first = (el: Element | Document, tag: string) => el.getElementsByTagName(tag)[0] as Element | undefined;

function xfrmBox(el: Element, scale: number) {
	let off = first(el, 'a:off');
	let ext = first(el, 'a:ext');
	if (!off || !ext) return null;
	return {
		left: Number(attr(off, 'x')) / EMU_PER_PX * scale,
		top: Number(attr(off, 'y')) / EMU_PER_PX * scale,
		width: Number(attr(ext, 'cx')) / EMU_PER_PX * scale,
		height: Number(attr(ext, 'cy')) / EMU_PER_PX * scale,
	};
}

function relTargets(xml: string, base: string) {
	let doc = new DOMParser().parseFromString(xml, 'application/xml');
	let out: Record<string, string> = {};
	for (let rel of Array.from(doc.getElementsByTagName('Relationship'))) {
		let target = attr(rel, 'Target') || '';
		// Targets are relative to the part's folder
		let parts = (base + '/' + target).split('/');
		let stack: string[] = [];
		for (let p of parts) {
			if (p == '..') stack.pop();
			else if (p && p != '.') stack.push(p);
		}
		out[attr(rel, 'Id') || ''] = stack.join('/');
	}
	return out;
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp' };

// -- Import --
//
// A slide's look is spread over three parts: the slide, its layout and the
// layout's master. A placeholder with no box of its own takes the layout's
// (else the master's); a run with no size takes its shape's list style, then
// the master's title or body style; a colour may name a theme slot. All of
// that is resolved here, so the deck opens as PowerPoint shows it.

const NS_A = 'a:';

interface Ctx {
	zip: JSZip;
	scale: number;
	theme: Record<string, string>;
	// The layout's and master's placeholders, by type and by idx
	placeholders: Element[];
	masterStyles: Element | undefined;
	images: Record<string, string>;
	rels: Record<string, string>;
}

const children = (el: Element | undefined, tag: string) =>
	el ? Array.from(el.childNodes).filter((c: any) => c.nodeType == 1 && c.tagName == tag) as Element[] : [];
const child = (el: Element | undefined, tag: string) => children(el, tag)[0];

async function xml(zip: JSZip, path: string) {
	let text = await zip.file(path)?.async('string');
	return text ? new DOMParser().parseFromString(text, 'application/xml') : null;
}

async function partRels(zip: JSZip, path: string) {
	let dir = path.slice(0, path.lastIndexOf('/'));
	return relTargets(await zip.file(`${dir}/_rels/${path.split('/').pop()}.rels`)?.async('string') || '', dir);
}

async function themeColors(zip: JSZip, masterPath: string) {
	let out: Record<string, string> = {};
	let rels = await partRels(zip, masterPath);
	let path = Object.values(rels).find(t => /theme\/[^/]+\.xml$/.test(t));
	let doc = path ? await xml(zip, path) : null;
	let scheme = doc && first(doc, 'a:clrScheme');
	for (let slot of Array.from(scheme?.childNodes || []) as Element[]) {
		if (slot.nodeType != 1) continue;
		let name = slot.tagName.replace(NS_A, '');
		let value = attr(first(slot, 'a:srgbClr'), 'val') || attr(first(slot, 'a:sysClr'), 'lastClr');
		if (value) out[name] = '#' + value;
	}
	// The names slides use for the four text and background slots
	Object.assign(out, { tx1: out.dk1, bg1: out.lt1, tx2: out.dk2, bg2: out.lt2 });
	return out;
}

/** lumMod / lumOff / shade / tint on a colour, as PowerPoint applies them. */
function modify(hex: string, el: Element) {
	let rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
	let max = Math.max(...rgb);
	let min = Math.min(...rgb);
	let l = (max + min) / 2;
	let d = max - min;
	let s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
	let h = !d ? 0 : max == rgb[0] ? ((rgb[1] - rgb[2]) / d) % 6 : max == rgb[1] ? (rgb[2] - rgb[0]) / d + 2 : (rgb[0] - rgb[1]) / d + 4;
	let touched = false;
	for (let m of Array.from(el.childNodes) as Element[]) {
		if (m.nodeType != 1) continue;
		let v = Number(attr(m, 'val')) / 100000;
		if (m.tagName == 'a:lumMod') { l *= v; touched = true; }
		else if (m.tagName == 'a:lumOff') { l += v; touched = true; }
		else if (m.tagName == 'a:shade') { l *= v; touched = true; }
		else if (m.tagName == 'a:tint') { l = l * v + (1 - v); touched = true; }
	}
	if (!touched) return hex;
	l = Math.min(1, Math.max(0, l));
	let c = (1 - Math.abs(2 * l - 1)) * s;
	let x = c * (1 - Math.abs(((h % 6) + 6) % 6 % 2 - 1));
	let m0 = l - c / 2;
	let hh = ((h % 6) + 6) % 6;
	let [r, g, b] = hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x];
	return '#' + [r, g, b].map(v => Math.round((v + m0) * 255).toString(16).padStart(2, '0')).join('');
}

/** The colour of a fill-like element (a:solidFill, a:fontRef, ...). */
function colorOf(el: Element | undefined, ctx: Ctx): string | undefined {
	if (!el) return undefined;
	let srgb = child(el, 'a:srgbClr');
	if (srgb) return modify('#' + attr(srgb, 'val'), srgb);
	let scheme = child(el, 'a:schemeClr');
	if (scheme) {
		let base = ctx.theme[attr(scheme, 'val') || ''];
		return base ? modify(base, scheme) : undefined;
	}
	let sys = child(el, 'a:sysClr');
	if (sys) return '#' + (attr(sys, 'lastClr') || '000000');
	let preset = child(el, 'a:prstClr');
	if (preset) return hex6(attr(preset, 'val')) ? '#' + hex6(attr(preset, 'val')) : undefined;
	return undefined;
}

// A child coordinate space, as a group shape sets it up
interface Space { dx: number; dy: number; sx: number; sy: number }
const PAGE_SPACE: Space = { dx: 0, dy: 0, sx: 1, sy: 1 };

function boxIn(xfrm: Element | undefined, space: Space, scale: number) {
	let off = child(xfrm, 'a:off');
	let ext = child(xfrm, 'a:ext');
	if (!xfrm || !off || !ext) return null;
	let px = (emu: number) => emu / EMU_PER_PX * scale;
	return {
		left: px(space.dx + Number(attr(off, 'x')) * space.sx),
		top: px(space.dy + Number(attr(off, 'y')) * space.sy),
		width: px(Number(attr(ext, 'cx')) * space.sx),
		height: px(Number(attr(ext, 'cy')) * space.sy),
		angle: Number(attr(xfrm, 'rot') || 0) / 60000 || undefined,
		flipX: attr(xfrm, 'flipH') == '1' || undefined,
		flipY: attr(xfrm, 'flipV') == '1' || undefined,
	};
}

function placeholderFor(ph: Element | undefined, ctx: Ctx) {
	if (!ph) return undefined;
	let type = attr(ph, 'type') || 'body';
	let idx = attr(ph, 'idx');
	let same = (el: Element) => {
		let other = first(el, 'p:ph');
		return other && (attr(other, 'type') || 'body') == type;
	};
	return (idx != null && ctx.placeholders.find(el => attr(first(el, 'p:ph'), 'idx') == idx && same(el)))
		|| ctx.placeholders.find(el => attr(first(el, 'p:ph'), 'idx') == idx)
		|| ctx.placeholders.find(same)
		|| (type == 'ctrTitle' ? ctx.placeholders.find(el => attr(first(el, 'p:ph'), 'type') == 'title') : undefined)
		|| (type == 'subTitle' ? ctx.placeholders.find(el => (attr(first(el, 'p:ph'), 'type') || 'body') == 'body') : undefined);
}

/** A paragraph level's defaults from a list style (a:lstStyle / p:titleStyle ...). */
function levelStyle(list: Element | undefined, level: number) {
	return child(list, `a:lvl${level + 1}pPr`);
}

interface Defaults { size?: number; color?: string; bold?: boolean; font?: string; align?: string; bullet?: string | null }

function defaultsFrom(pPr: Element | undefined, ctx: Ctx, into: Defaults) {
	if (!pPr) return into;
	let rPr = child(pPr, 'a:defRPr');
	if (into.size == null && attr(rPr, 'sz')) into.size = Number(attr(rPr, 'sz')) / 100;
	if (into.color == null) into.color = colorOf(child(rPr, 'a:solidFill'), ctx);
	if (into.bold == null && attr(rPr, 'b') != null) into.bold = attr(rPr, 'b') == '1';
	if (into.font == null) into.font = typeface(rPr, ctx);
	if (into.align == null && attr(pPr, 'algn')) into.align = ALIGN_OF[attr(pPr, 'algn')!];
	if (into.bullet === undefined) {
		if (child(pPr, 'a:buNone')) into.bullet = null;
		else if (child(pPr, 'a:buChar')) into.bullet = attr(child(pPr, 'a:buChar'), 'char') || '•';
		else if (child(pPr, 'a:buAutoNum')) into.bullet = '#';
	}
	return into;
}

const ALIGN_OF: Record<string, string> = { l: 'left', ctr: 'center', r: 'right', just: 'justify', dist: 'justify' };

function typeface(rPr: Element | undefined, ctx: Ctx) {
	let face = attr(child(rPr, 'a:ea'), 'typeface') || attr(child(rPr, 'a:latin'), 'typeface');
	// +mj-lt, +mn-ea: the theme's fonts; left to the reader's own
	return face && !face.startsWith('+') ? face : undefined;
}

/**
 * The paragraphs of a text body, every run with the look it has on screen.
 */
function paragraphsOfBody(txBody: Element | undefined, ctx: Ctx, kind: 'title' | 'body' | 'other', ph: Element | undefined, inherited: Element | undefined): Paragraph[] {
	if (!txBody) return [];
	let bodyPr = child(txBody, 'a:bodyPr');
	let autofit = child(bodyPr, 'a:normAutofit');
	let fontScale = Number(attr(autofit, 'fontScale') || 100000) / 100000;
	let spacingCut = Number(attr(autofit, 'lnSpcReduction') || 0) / 100000;
	let master = ctx.masterStyles && child(ctx.masterStyles, kind == 'title' ? 'p:titleStyle' : kind == 'body' ? 'p:bodyStyle' : 'p:otherStyle');
	let out: Paragraph[] = [];
	let numbers: number[] = [];
	for (let p of children(txBody, 'a:p')) {
		let pPr = child(p, 'a:pPr');
		let level = Number(attr(pPr, 'lvl') || 0);
		// Nearest first: the paragraph, the shape's list style, the layout
		// placeholder's, the master's
		let d: Defaults = {};
		defaultsFrom(pPr, ctx, d);
		defaultsFrom(levelStyle(child(txBody, 'a:lstStyle'), level), ctx, d);
		defaultsFrom(levelStyle(child(child(inherited, 'p:txBody'), 'a:lstStyle'), level), ctx, d);
		defaultsFrom(levelStyle(master, level), ctx, d);
		let size = (d.size || (kind == 'title' ? 44 : 18)) * fontScale;
		let lnPct = first(child(pPr, 'a:lnSpc') || levelStyle(master, level) || p, 'a:spcPct');
		let lineSpacing = lnPct ? Number(attr(lnPct, 'val')) / 100000 - spacingCut : undefined;
		let runs: Run[] = [];
		let style = (rPr: Element | undefined): Omit<Run, 'text'> => {
			let sz = attr(rPr, 'sz') ? Number(attr(rPr, 'sz')) / 100 * fontScale : size;
			return {
				fs: Math.round(sz * ctx.scale * 2) / 2 || 18,
				bold: attr(rPr, 'b') != null ? attr(rPr, 'b') == '1' : !!d.bold,
				italic: attr(rPr, 'i') == '1',
				underline: !!attr(rPr, 'u') && attr(rPr, 'u') != 'none',
				strike: !!attr(rPr, 'strike') && attr(rPr, 'strike') != 'noStrike',
				color: colorOf(child(rPr, 'a:solidFill'), ctx) || d.color || '#1e2430',
				font: typeface(rPr, ctx) || d.font,
			};
		};
		let flush = () => {
			out.push({ align: d.align, lineSpacing, runs });
			runs = [];
		};
		let hasText = false;
		for (let node of Array.from(p.childNodes) as Element[]) {
			if (node.nodeType != 1) continue;
			if (node.tagName == 'a:r' || node.tagName == 'a:fld') {
				let text = child(node, 'a:t')?.textContent || '';
				if (text) {
					runs.push({ text, ...style(child(node, 'a:rPr')) });
					hasText = true;
				}
			}
			else if (node.tagName == 'a:br') {
				flush();
			}
			else if (node.tagName != 'a:pPr' && node.tagName != 'a:endParaRPr') {
				// Equations (m:oMath, or in an AlternateContent): linear text
				let text = paraText(node);
				if (text) {
					runs.push({ text, ...style(undefined) });
					hasText = true;
				}
			}
		}
		// Bullets: the paragraph's, else the placeholder's (body text in a
		// content placeholder is bulleted by its master)
		let bullet = d.bullet === undefined ? (kind == 'body' && ph ? '•' : null) : d.bullet;
		let target = out.length;
		flush();
		if (bullet && hasText) {
			let mark = bullet == '#' ? `${(numbers[level] = (numbers[level] || 0) + 1)}.` : bullet;
			let firstRun = out[target].runs[0];
			out[target].runs.unshift({ ...firstRun, text: '    '.repeat(level) + mark + ' ', bold: false, underline: false });
		}
		else if (!hasText) {
			numbers = [];
		}
	}
	// Trailing empty paragraphs only push the box's text down
	while (out.length > 1 && !out[out.length - 1].runs.length) out.pop();
	return out;
}

/** The text box inside a shape's insets (we export with none). */
function inset(box: any, bodyPr: Element | undefined, scale: number) {
	let px = (name: string, d: number) => Number(attr(bodyPr, name) ?? d) / EMU_PER_PX * scale;
	let l = px('lIns', 91440);
	let t = px('tIns', 45720);
	let r = px('rIns', 91440);
	let b = px('bIns', 45720);
	return { ...box, left: box.left + l, top: box.top + t, width: Math.max(4, box.width - l - r), height: Math.max(4, box.height - t - b) };
}

const GEOMETRY: Record<string, string> = { rect: 'rect', roundRect: 'roundRect', ellipse: 'ellipse' };

async function imageOf(pic: Element, ctx: Ctx) {
	let embed = attr(first(pic, 'a:blip'), 'r:embed');
	let target = embed && ctx.rels[embed];
	if (!target) return null;
	if (!ctx.images[target]) {
		let file = ctx.zip.file(target);
		if (!file) return null;
		let ext = (target.split('.').pop() || 'png').toLowerCase();
		ctx.images[target] = `data:${MIME[ext] || 'image/png'};base64,${await file.async('base64')}`;
	}
	return ctx.images[target];
}

/** Every drawable on a slide's tree, in z-order, as deck elements. */
async function readTree(tree: Element, space: Space, ctx: Ctx, out: any[]) {
	for (let el of Array.from(tree.childNodes) as Element[]) {
		if (el.nodeType != 1) continue;
		if (el.tagName == 'p:grpSp') {
			let xfrm = child(child(el, 'p:grpSpPr'), 'a:xfrm');
			let off = child(xfrm, 'a:off');
			let ext = child(xfrm, 'a:ext');
			let chOff = child(xfrm, 'a:chOff');
			let chExt = child(xfrm, 'a:chExt');
			let inner = space;
			if (off && ext && chOff && chExt) {
				let sx = Number(attr(ext, 'cx')) / (Number(attr(chExt, 'cx')) || 1);
				let sy = Number(attr(ext, 'cy')) / (Number(attr(chExt, 'cy')) || 1);
				inner = {
					sx: space.sx * sx,
					sy: space.sy * sy,
					dx: space.dx + space.sx * (Number(attr(off, 'x')) - Number(attr(chOff, 'x')) * sx),
					dy: space.dy + space.sy * (Number(attr(off, 'y')) - Number(attr(chOff, 'y')) * sy),
				};
			}
			await readTree(el, inner, ctx, out);
		}
		else if (el.tagName == 'p:sp' || el.tagName == 'p:cxnSp') {
			readShape(el, space, ctx, out);
		}
		else if (el.tagName == 'p:pic') {
			let ph = first(el, 'p:ph');
			let box = boxIn(child(child(el, 'p:spPr'), 'a:xfrm'), space, ctx.scale)
				|| boxIn(first(placeholderFor(ph, ctx) || el, 'a:xfrm'), PAGE_SPACE, ctx.scale);
			let data = box && await imageOf(el, ctx);
			if (box && data) out.push({ kind: 'image', box, data });
		}
		else if (el.tagName == 'p:graphicFrame') {
			readFrame(el, space, ctx, out);
		}
		else if (el.tagName == 'mc:AlternateContent') {
			// A newer object with a fallback for older readers: take the fallback
			let fallback = child(el, 'mc:Fallback');
			if (fallback) await readTree(fallback, space, ctx, out);
		}
	}
}

function readShape(sp: Element, space: Space, ctx: Ctx, out: any[]) {
	let ph = first(sp, 'p:ph');
	let inherited = placeholderFor(ph, ctx);
	let spPr = child(sp, 'p:spPr');
	let box = boxIn(child(spPr, 'a:xfrm'), space, ctx.scale)
		|| boxIn(first(child(inherited, 'p:spPr') || sp, 'a:xfrm'), PAGE_SPACE, ctx.scale)
		|| (/itle/.test(attr(ph, 'type') || '')
			? { left: 60, top: 40, width: 840, height: 90 }
			: { left: 60, top: 150, width: 840, height: 340 });
	let style = child(sp, 'p:style');
	let fill = child(spPr, 'a:noFill') ? undefined
		: colorOf(child(spPr, 'a:solidFill'), ctx)
			|| (child(spPr, 'a:gradFill') ? colorOf(first(child(spPr, 'a:gradFill')!, 'a:gs'), ctx) : undefined)
			|| (!ph && sp.tagName == 'p:sp' && !child(spPr, 'a:noFill') && attr(child(style, 'a:fillRef'), 'idx') != '0'
				? colorOf(child(style, 'a:fillRef'), ctx) : undefined);
	let ln = child(spPr, 'a:ln');
	let lineColor = child(ln, 'a:noFill') ? undefined
		: colorOf(child(ln, 'a:solidFill'), ctx) || (style && attr(child(style, 'a:lnRef'), 'idx') != '0' ? colorOf(child(style, 'a:lnRef'), ctx) : undefined);
	let lineWeight = Math.max(0.5, Number(attr(ln, 'w') || 12700) / 12700 * ctx.scale);
	let geometry = attr(child(spPr, 'a:prstGeom'), 'prst') || 'rect';
	if (sp.tagName == 'p:cxnSp' || geometry == 'line' || geometry.startsWith('straightConnector')) {
		// A line: a thin bar of its colour along its box
		if (lineColor) {
			let horizontal = box.width >= box.height;
			out.push({
				kind: 'shape',
				box: horizontal
					? { ...box, top: box.top + box.height / 2 - lineWeight / 2, height: lineWeight }
					: { ...box, left: box.left + box.width / 2 - lineWeight / 2, width: lineWeight },
				fill: lineColor,
			});
		}
		return;
	}
	if (fill || lineColor) {
		out.push({
			kind: 'shape',
			box,
			shape: GEOMETRY[geometry] || 'rect',
			fill: fill || 'transparent',
			radius: geometry == 'roundRect' ? Math.min(box.width, box.height) * 0.1667 : undefined,
			outline: lineColor ? { color: lineColor, weight: lineWeight } : undefined,
		});
	}
	let type = attr(ph, 'type') || (ph ? 'body' : '');
	let kind: 'title' | 'body' | 'other' = /itle/.test(type) && type != 'subTitle' ? 'title' : ph ? 'body' : 'other';
	let txBody = child(sp, 'p:txBody');
	let paragraphs = paragraphsOfBody(txBody, ctx, kind, ph && type != 'subTitle' && type != 'title' && type != 'ctrTitle' ? ph : undefined, inherited);
	if (paragraphs.some(p => p.runs.some(r => r.text.trim()))) {
		out.push({ kind: 'text', box: inset(box, child(txBody, 'a:bodyPr'), ctx.scale), paragraphs, role: kind == 'title' ? 'title' : 'text' });
	}
}

/** Tables, cell by cell (each cell its own box, so each stays editable); charts say they are there. */
function readFrame(frame: Element, space: Space, ctx: Ctx, out: any[]) {
	let box = boxIn(child(frame, 'p:xfrm'), space, ctx.scale) || { left: 60, top: 150, width: 840, height: 340 };
	let tbl = first(frame, 'a:tbl');
	let uri = attr(first(frame, 'a:graphicData'), 'uri') || '';
	if (tbl) {
		let px = (emu: number) => emu / EMU_PER_PX * ctx.scale * space.sx;
		let cols = children(child(tbl, 'a:tblGrid'), 'a:gridCol').map(c => px(Number(attr(c, 'w'))));
		let firstRow = attr(child(tbl, 'a:tblPr'), 'firstRow') == '1';
		let y = box.top;
		for (let [r, tr] of children(tbl, 'a:tr').entries()) {
			let h = px(Number(attr(tr, 'h')));
			let x = box.left;
			let c = 0;
			let rowHeight = h;
			for (let tc of children(tr, 'a:tc')) {
				let span = Number(attr(tc, 'gridSpan') || 1);
				let rows = Number(attr(tc, 'rowSpan') || 1);
				let w = cols.slice(c, c + span).reduce((a, b) => a + b, 0);
				if (attr(tc, 'hMerge') != '1' && attr(tc, 'vMerge') != '1') {
					let cellBox = { left: x, top: y, width: w, height: h * rows };
					let tcPr = child(tc, 'a:tcPr');
					let fill = colorOf(child(tcPr, 'a:solidFill'), ctx);
					out.push({ kind: 'shape', box: cellBox, fill: fill || 'transparent', outline: { color: '#bfc5cf', weight: 0.75 } });
					let paragraphs = paragraphsOfBody(child(tc, 'a:txBody'), ctx, 'other', undefined, undefined);
					if (firstRow && r == 0) {
						for (let p of paragraphs) for (let run of p.runs) run.bold = true;
					}
					if (paragraphs.some(p => p.runs.some(run => run.text.trim()))) {
						let pad = 6 * ctx.scale * 96 / 72;
						out.push({ kind: 'text', box: { left: x + pad, top: y + pad / 2, width: Math.max(4, w - 2 * pad), height: Math.max(4, h * rows - pad) }, paragraphs });
					}
				}
				x += w;
				c += span;
			}
			y += rowHeight;
		}
	}
	else if (/chart|diagram/i.test(uri)) {
		out.push({
			kind: 'text',
			box,
			paragraphs: [{ align: 'center', runs: [{ text: zh() ? '[图表：此处无法显示，原文件中仍在]' : '[Chart: not shown here; it is in the original file]', fs: Math.round(14 * ctx.scale * 2) / 2 || 14, color: '#8a93a3' }] }],
		});
	}
}

function backgroundOf(doc: Document | null, ctx: Ctx) {
	let bg = doc && first(doc, 'p:bg');
	if (!bg) return undefined;
	let bgPr = child(bg, 'p:bgPr');
	return colorOf(child(bgPr, 'a:solidFill'), ctx)
		|| (child(bgPr, 'a:gradFill') ? colorOf(first(child(bgPr, 'a:gradFill')!, 'a:gs'), ctx) : undefined)
		|| colorOf(child(bg, 'p:bgRef'), ctx);
}

export async function pptxToDeck(bytes: Uint8Array) {
	let zip = await JSZip.loadAsync(bytes);
	let pres = await xml(zip, 'ppt/presentation.xml');
	if (!pres) throw new Error('not a presentation');
	let sz = first(pres, 'p:sldSz');
	let widthPx = Number(attr(sz, 'cx') || 12192000) / EMU_PER_PX;
	let heightPx = Number(attr(sz, 'cy') || 6858000) / EMU_PER_PX;
	// Everything is scaled onto the 960px page so 4:3 and 16:9 decks both fit
	let scale = PAGE.width / widthPx;
	let pageSize = { width: PAGE.width, height: Math.round(heightPx * scale) };
	let presRels = relTargets(await zip.file('ppt/_rels/presentation.xml.rels')?.async('string') || '', 'ppt');
	let slidePaths = Array.from(pres.getElementsByTagName('p:sldId'))
		.map(s => presRels[attr(s, 'r:id') || ''])
		.filter(Boolean);
	let themes: Record<string, Record<string, string>> = {};
	let images: Record<string, string> = {};
	let pages: any[] = [];
	for (let path of slidePaths) {
		let doc = await xml(zip, path);
		if (!doc) continue;
		let rels = await partRels(zip, path);
		let layoutPath = Object.values(rels).find(t => /slideLayouts\/[^/]+\.xml$/.test(t));
		let layout = layoutPath ? await xml(zip, layoutPath) : null;
		let masterPath = layoutPath ? Object.values(await partRels(zip, layoutPath)).find(t => /slideMasters\/[^/]+\.xml$/.test(t)) : undefined;
		let master = masterPath ? await xml(zip, masterPath) : null;
		if (masterPath && !themes[masterPath]) themes[masterPath] = await themeColors(zip, masterPath);
		let ctx: Ctx = {
			zip,
			scale,
			theme: (masterPath && themes[masterPath]) || {},
			placeholders: [layout, master].flatMap(d => (d ? Array.from(d.getElementsByTagName('p:sp')).filter(sp => first(sp, 'p:ph')) : [])),
			masterStyles: master ? first(master, 'p:txStyles') : undefined,
			images,
			rels,
		};
		let elements: any[] = [];
		let tree = first(doc, 'p:spTree');
		if (tree) await readTree(tree, PAGE_SPACE, ctx, elements);
		// Speaker notes: the notes slide's body placeholder
		let notesPath = Object.values(rels).find(target => /notesSlides\/[^/]+\.xml$/.test(target));
		let notesDoc = notesPath ? await xml(zip, notesPath) : null;
		let notes = notesDoc
			? Array.from(notesDoc.getElementsByTagName('p:sp'))
				.filter(sp => attr(first(sp, 'p:ph'), 'type') == 'body')
				.map(textOf).join('\n').trim()
			: '';
		pages.push({
			background: backgroundOf(doc, ctx) || backgroundOf(layout, ctx) || backgroundOf(master, ctx) || '#ffffff',
			notes,
			elements,
		});
	}
	return { pageSize, pages };
}

export async function pptxToSlides(bytes: Uint8Array, id: string, title: string) {
	return deckToSlides(await pptxToDeck(bytes), id, title, () => emptySlides(id, title));
}

/**
 * The language a run is marked with. pptxgenjs writes en-US for every run,
 * and PowerPoint picks a run's East Asian font and proofing by it: Chinese
 * marked as English gets the Latin fallback and a red underline throughout.
 */
export function langOf(text: string) {
	if (/[぀-ヿ]/.test(text)) return 'ja-JP';
	if (/[가-힯]/.test(text)) return 'ko-KR';
	if (/[㐀-鿿]/.test(text)) return 'zh-CN';
	return 'en-US';
}

async function imageData(url: string): Promise<string | null> {
	if (url.startsWith('data:')) return url;
	try {
		let blob = await (await fetch(url)).blob();
		return await new Promise<string>((resolve, reject) => {
			let reader = new FileReader();
			reader.onload = () => resolve(String(reader.result));
			reader.onerror = () => reject(reader.error);
			reader.readAsDataURL(blob);
		});
	}
	catch (e) {
		return null;
	}
}

export async function slidesToPptx(snapshot: any): Promise<Uint8Array> {
	let pptx = new PptxGenJS();
	let size = snapshot.pageSize || PAGE;
	pptx.defineLayout({ name: 'AF', width: size.width / PX_PER_IN, height: size.height / PX_PER_IN });
	pptx.layout = 'AF';
	pptx.title = snapshot.title || '';
	pptx.author = 'AhaFrog-Research';
	let inch = (px?: number) => (px || 0) / PX_PER_IN;
	for (let pageID of snapshot.body?.pageOrder || []) {
		let pg = snapshot.body.pages[pageID];
		if (!pg) continue;
		let slide = pptx.addSlide();
		let bg = pg.pageBackgroundFill?.rgb;
		if (hex6(bg)) slide.background = { color: hex6(bg) };
		// Speaker notes ride on the page as afNotes (no notes in Univer's model)
		if (pg.afNotes) slide.addNotes(String(pg.afNotes));
		let elements = Object.values<any>(pg.pageElements || {}).sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
		for (let el of elements) {
			let box: Record<string, any> = { x: inch(el.left), y: inch(el.top), w: inch(el.width) || 1, h: inch(el.height) || 0.5 };
			if (el.angle) box.rotate = el.angle;
			if (el.flipX) box.flipH = true;
			if (el.flipY) box.flipV = true;
			if (el.type == ELEMENT.TEXT && el.richText) {
				let rich = el.richText.text == null && el.richText.rich;
				let paragraphs = paragraphsOf(el);
				let runs: any[] = [];
				for (let [i, p] of paragraphs.entries()) {
					let last = i == paragraphs.length - 1;
					let parts = p.runs.length ? p.runs : [{ text: '' } as Run];
					for (let [j, run] of parts.entries()) {
						runs.push({
							text: run.text,
							options: {
								fontSize: run.fs || el.richText.fs || 18,
								color: hex6(run.color) || hex6(el.richText.cl?.rgb) || '1E2430',
								bold: !!run.bold,
								italic: !!run.italic,
								underline: run.underline ? { style: 'sng' } : undefined,
								strike: run.strike ? 'sngStrike' : undefined,
								fontFace: run.font || undefined,
								lang: langOf(run.text),
								align: p.align || undefined,
								lineSpacingMultiple: p.lineSpacing || undefined,
								breakLine: j == parts.length - 1 && !last,
							},
						});
					}
				}
				slide.addText(runs, {
					...box,
					valign: 'top',
					// Where the editor draws it: a rich box at its edges, a
					// plain one (typed into Univer) 50pt in
					margin: rich ? 0 : PLAIN_INSET * 0.75,
				});
			}
			else if (el.type == ELEMENT.SHAPE && el.shape) {
				let props = el.shape.shapeProperties || {};
				let fill = hex6(props.shapeBackgroundFill?.rgb);
				let shapeName = el.shape.shapeType == 'ellipse' ? pptx.ShapeType.ellipse
					: el.shape.shapeType == 'roundRect' ? pptx.ShapeType.roundRect
						: pptx.ShapeType.rect;
				let look: Record<string, any> = {
					fill: fill ? { color: fill } : { type: 'none' },
				};
				let outline = props.outline;
				if (outline && hex6(outline.outlineFill?.rgb) && outline.weight > 0) {
					// Weight in page px; PowerPoint wants points
					look.line = { color: hex6(outline.outlineFill.rgb), width: outline.weight * 0.75 };
				}
				if (shapeName == pptx.ShapeType.roundRect && props.radius) {
					look.rectRadius = inch(props.radius);
				}
				if (el.shape.text) {
					slide.addText(el.shape.text, { ...box, ...look, shape: shapeName, lang: langOf(el.shape.text) });
				}
				else {
					slide.addShape(shapeName, { ...box, ...look });
				}
			}
			else if (el.type == ELEMENT.IMAGE && el.image?.imageProperties?.contentUrl) {
				// Read here, not by pptxgenjs: its own fetch failing rejects
				// the whole write, and a save would fail over one picture
				let data = await imageData(el.image.imageProperties.contentUrl);
				if (data) slide.addImage({ ...box, data });
			}
		}
	}
	let out = await pptx.write({ outputType: 'uint8array' });
	return out as Uint8Array;
}
