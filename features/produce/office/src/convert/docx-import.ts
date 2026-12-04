// .docx -> Univer document snapshot, read straight from the package's XML.
//
// The reverse of docx-export.ts, and it reads what that writes plus what
// Word, WPS and LibreOffice commonly save: paragraph and run formatting,
// named styles, lists, tables, images, links, bookmarks, comments,
// footnotes, headers and footers with page numbers, page size, orientation,
// margins, columns and line numbers. Anything else (charts, text boxes,
// equations, fields other than page numbers) comes in as its text, or not
// at all -- which is why an imported .docx is kept, never replaced.

import JSZip from 'jszip';
import { fontValue } from '../fonts/catalog';
import { readTheme, themeColor, themeFont } from './theme';
import { BIBLIOGRAPHY_BOOKMARK, CITATION_FIELD, TWIPS, NAMED, NAMED_TO_STYLE } from './docx-export';
import { spaceRelations } from './linear-math';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const REL_HYPERLINK = /\/hyperlink$/;

const STYLE_TO_NAMED: Record<string, number> = Object.fromEntries(
	Object.entries(NAMED_TO_STYLE).map(([named, id]) => [id.toLowerCase(), Number(named)]),
);
const JC_TO_ALIGN: Record<string, number> = {
	left: 1, start: 1, center: 2, right: 3, end: 3, both: 4, justify: 4, distribute: 6,
};
const HIGHLIGHT_TO_HEX: Record<string, string> = {
	yellow: '#FFFF00', green: '#00FF00', cyan: '#00FFFF', magenta: '#FF00FF', blue: '#0000FF',
	red: '#FF0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000',
	darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080',
	lightGray: '#C0C0C0', black: '#000000',
};
const BORDER_TO_DASH: Record<string, number> = { single: 1, dotted: 2, dashed: 3, dotDash: 3 };
// Word's number formats -> Univer's preset list types
const ORDER_FORMATS = /decimal|letter|roman|chinese|ideograph|japanese|korean|ordinal|cardinal/i;

const kids = (el: Element | null | undefined, name: string) => (el ? Array.from(el.children).filter(c => c.localName == name && c.namespaceURI == W) : []);
const kid = (el: Element | null | undefined, name: string) => kids(el, name)[0] || null;
const val = (el: Element | null | undefined, name = 'val') => el?.getAttributeNS(W, name) ?? el?.getAttribute('w:' + name) ?? null;
const num = (v: string | null) => (v == null || v === '' ? null : Number(v));
const pxOf = (twips: string | null) => (twips == null ? null : Number(twips) / TWIPS);
const on = (el: Element | null) => !!el && !['0', 'false', 'off', 'none'].includes(val(el) || '');

interface Story {
	stream: string;
	textRuns: any[];
	paragraphs: any[];
	sectionBreaks: any[];
	customBlocks: any[];
	customRanges: any[];
	customDecorations: any[];
	tables: any[];
}

function newStory(): Story {
	return { stream: '', textRuns: [], paragraphs: [], sectionBreaks: [], customBlocks: [], customRanges: [], customDecorations: [], tables: [] };
}

function bodyOf(story: Story) {
	return {
		dataStream: story.stream,
		textRuns: story.textRuns,
		paragraphs: story.paragraphs,
		sectionBreaks: story.sectionBreaks,
		customBlocks: story.customBlocks,
		customRanges: story.customRanges,
		customDecorations: story.customDecorations,
		tables: story.tables,
	};
}

/**
 * A citation field's papers, as the editor's citation ranges hold them
 * (review.ts insertBody), or null for any other field.
 */
export function citationOf(instruction: string) {
	try {
		if (instruction.startsWith(CITATION_FIELD)) {
			let data = JSON.parse(instruction.slice(CITATION_FIELD.length).trim());
			if (Array.isArray(data.itemKeys) && data.itemKeys.length) {
				return {
					afCitation: true,
					itemKeys: data.itemKeys.map(String),
					libraryID: data.libraryID ?? undefined,
					...(Array.isArray(data.locators) && data.locators.some(Boolean) ? { locators: data.locators.map(String) } : {}),
				};
			}
		}
		let zotero = /^ADDIN\s+ZOTERO_ITEM\s+CSL_CITATION\s+(\{[\s\S]*\})/.exec(instruction);
		if (zotero) {
			// The Zotero Word plugin's: items by URI, .../items/KEY
			let items = JSON.parse(zotero[1]).citationItems || [];
			let keys = items.map((i: any) => /\/items\/([A-Z0-9]{8})$/.exec(String(i.uris?.[0] || i.uri?.[0] || ''))?.[1]);
			if (keys.length && keys.every(Boolean)) {
				let locators = items.map((i: any) => (i.locator ? String(i.locator) : ''));
				return { afCitation: true, itemKeys: keys, ...(locators.some(Boolean) ? { locators } : {}) };
			}
		}
	}
	catch (e) {
		// Not readable: the shown text stays, as plain text
	}
	return null;
}

let counter = 0;
const newID = (prefix: string) => prefix + Date.now().toString(36) + (counter++).toString(36);

const VML = 'urn:schemas-microsoft-com:vml';
// Formats a browser cannot draw: kept in the original, said here
const UNDRAWABLE = new Set(['emf', 'wmf', 'tif', 'tiff', 'wdp']);
// The editor's language (boot.ts sets it before anything is read)
const zh = () => /^zh/i.test(globalThis.document?.documentElement?.lang || '');
const SAY = {
	chart: () => (zh() ? '[图表：此处无法显示，原文件中仍在]' : '[Chart: not shown here; it is in the original file]'),
	equation: () => (zh() ? '[公式对象：此处无法显示，原文件中仍在]' : '[Equation object: not shown here; it is in the original file]'),
	object: () => (zh() ? '[嵌入对象：此处无法显示，原文件中仍在]' : '[Embedded object: not shown here; it is in the original file]'),
	image: (ext: string) => (zh() ? `[图片（${ext.toUpperCase()} 格式）：此处无法显示，原文件中仍在]` : `[Image (${ext.toUpperCase()}): not shown here; it is in the original file]`),
};

// The Symbol font puts Greek and maths on Latin code points: an "a" in
// Symbol is α. Read as Latin, μm became "mm" and ±σ became "±s".
const SYMBOL_UPPER = 'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ';
const SYMBOL_LOWER = 'αβχδεφγηιϕκλμνοπθρστυϖωξψζ';
const SYMBOL_OTHER: Record<number, string> = {
	0x22: '∀', 0x24: '∃', 0x27: '∋', 0x2a: '∗', 0x2d: '−', 0x40: '≅', 0x5c: '∴', 0x5e: '⊥', 0x7e: '∼',
	0xa1: 'ϒ', 0xa2: '′', 0xa3: '≤', 0xa4: '⁄', 0xa5: '∞', 0xa6: 'ƒ', 0xa7: '♣', 0xa8: '♦', 0xa9: '♥',
	0xaa: '♠', 0xab: '↔', 0xac: '←', 0xad: '↑', 0xae: '→', 0xaf: '↓', 0xb0: '°', 0xb1: '±', 0xb2: '″',
	0xb3: '≥', 0xb4: '×', 0xb5: '∝', 0xb6: '∂', 0xb7: '•', 0xb8: '÷', 0xb9: '≠', 0xba: '≡', 0xbb: '≈',
	0xbc: '…', 0xc0: 'ℵ', 0xc1: 'ℑ', 0xc2: 'ℜ', 0xc3: '℘', 0xc4: '⊗', 0xc5: '⊕', 0xc6: '∅', 0xc7: '∩',
	0xc8: '∪', 0xc9: '⊃', 0xca: '⊇', 0xcb: '⊄', 0xcc: '⊂', 0xcd: '⊆', 0xce: '∈', 0xcf: '∉', 0xd0: '∠',
	0xd1: '∇', 0xd2: '®', 0xd3: '©', 0xd4: '™', 0xd5: '∏', 0xd6: '√', 0xd7: '⋅', 0xd8: '¬', 0xd9: '∧',
	0xda: '∨', 0xdb: '⇔', 0xdc: '⇐', 0xdd: '⇑', 0xde: '⇒', 0xdf: '⇓', 0xe0: '◊', 0xe1: '〈', 0xe5: '∑',
	0xf1: '〉', 0xf2: '∫',
};

/** Text set in the Symbol font, as the characters it shows. */
export function fromSymbolFont(text: string) {
	return Array.from(text, (ch) => {
		let code = ch.charCodeAt(0);
		// Word's private-use copies of the same table (U+F020-U+F0FF)
		if (code >= 0xf020 && code <= 0xf0ff) code -= 0xf000;
		if (code >= 0x41 && code <= 0x5a) return SYMBOL_UPPER[code - 0x41];
		if (code >= 0x61 && code <= 0x7a) return SYMBOL_LOWER[code - 0x61];
		return SYMBOL_OTHER[code] || String.fromCharCode(code);
	}).join('');
}

const mkids = (el: Element | null | undefined, name?: string) => (el ? Array.from(el.children).filter(c => c.namespaceURI == M && (!name || c.localName == name)) : []);
const mval = (el: Element | null | undefined) => el?.getAttributeNS(M, 'val') ?? el?.getAttribute('m:val') ?? null;

const matrixRows = (m: Element) => mkids(m, 'mr').map(row => mkids(row, 'e').map(ommlToText).join(', ')).join('; ');

/**
 * An Office equation as linear text (close to Word's own linear format):
 * x^2, (a+b)/c, x_(i,j), √(x), ∑_(i=1)^n. Taking only the letters, as before,
 * read x² as "x2" and a/b as "ab" -- a different, wrong formula.
 */
export function ommlToText(el: Element): string {
	let arg = (parent: Element, name: string) => {
		let e = mkids(parent, name)[0];
		return e ? ommlToText(e) : '';
	};
	// x^2 and x_i need no brackets; x^(n+1) does
	let group = (s: string) => (/^[\p{L}\p{N}.′″∞]+$/u.test(s) ? s : '(' + s + ')');
	// The body of ∑ or sin runs to the next + or =: ∑ (a+b), not ∑ a+b
	let body = (s: string) => {
		let depth = 0;
		for (let i = 0; i < s.length; i++) {
			if ('([{⟨'.includes(s[i])) depth++;
			else if (')]}⟩'.includes(s[i])) depth--;
			else if (!depth && i && /[+\-−±∓=≠<>≤≥≈≡→,;:]/.test(s[i])) return '(' + s + ')';
		}
		return s;
	};
	let pr = (name: string, prop: string) => mval(mkids(mkids(el, name)[0], prop)[0]);
	switch (el.localName) {
		case 't':
			return el.textContent || '';
		case 'f': {
			let n = arg(el, 'num');
			let d = arg(el, 'den');
			return group(n) + '/' + group(d);
		}
		case 'sSup':
			return group(arg(el, 'e')) + '^' + group(arg(el, 'sup'));
		case 'sSub':
			return group(arg(el, 'e')) + '_' + group(arg(el, 'sub'));
		case 'sSubSup':
			return group(arg(el, 'e')) + '_' + group(arg(el, 'sub')) + '^' + group(arg(el, 'sup'));
		case 'sPre':
			// A space ends the scripts: _6^14 C, not a superscript "14C"
			return '_' + group(arg(el, 'sub')) + '^' + group(arg(el, 'sup')) + ' ' + group(arg(el, 'e'));
		case 'rad': {
			let deg = arg(el, 'deg');
			let e = arg(el, 'e');
			if (!deg || pr('radPr', 'degHide') == '1') return '√' + group(e);
			if (deg == '3') return '∛' + group(e);
			if (deg == '4') return '∜' + group(e);
			return '√(' + deg + '&' + e + ')';
		}
		case 'nary': {
			let chr = pr('naryPr', 'chr') || '∫';
			let sub = arg(el, 'sub');
			let sup = arg(el, 'sup');
			let e = arg(el, 'e');
			return chr + (sub ? '_' + group(sub) : '') + (sup ? '^' + group(sup) : '') + ' ' + body(e);
		}
		case 'd': {
			let props = mkids(el, 'dPr')[0];
			let beg = mkids(props, 'begChr')[0];
			let end = mkids(props, 'endChr')[0];
			let sep = mkids(props, 'sepChr')[0];
			let es = mkids(el, 'e');
			// A matrix in brackets, (1, 0; 0, 1): the brackets are its own
			let parts = es.length == 1 ? Array.from(es[0].children).filter(c => c.namespaceURI == M && !/Pr$/.test(c.localName)) : [];
			let inner = parts.length == 1 && parts[0].localName == 'm'
				? matrixRows(parts[0])
				: es.map(ommlToText).join(sep ? mval(sep) ?? '' : '|');
			return (beg ? mval(beg) ?? '' : '(') + inner + (end ? mval(end) ?? '' : ')');
		}
		case 'func': {
			let name = arg(el, 'fName');
			let e = arg(el, 'e');
			let b = body(e);
			return name + (b == e && /^[(\[{|]/.test(e) ? e : ' ' + b);
		}
		case 'acc':
			// The accent as a combining mark: x̂, ẋ (a circumflex by default)
			return group(arg(el, 'e')) + (pr('accPr', 'chr') || '̂');
		case 'bar':
			return group(arg(el, 'e')) + (pr('barPr', 'pos') == 'bot' ? '̲' : '̅');
		case 'limLow':
			return arg(el, 'e') + '_' + group(arg(el, 'lim'));
		case 'limUpp':
			return arg(el, 'e') + '^' + group(arg(el, 'lim'));
		case 'eqArr':
			return mkids(el, 'e').map(ommlToText).join('; ');
		case 'm':
			// A matrix, row by row: [a, b; c, d]
			return '[' + matrixRows(el) + ']';
		default:
			// e, num, den, r, oMath, box, phant, groupChr... : their content
			return Array.from(el.children)
				.filter(c => c.namespaceURI == M && !/Pr$/.test(c.localName))
				.map(ommlToText)
				.join('');
	}
}

export async function docxToSnapshot(bytes: Uint8Array, id: string, title: string) {
	let zip = await JSZip.loadAsync(bytes);
	let parse = async (name: string) => {
		let text = await zip.file(name)?.async('string');
		return text ? new DOMParser().parseFromString(text, 'application/xml') : null;
	};
	let mainName = 'word/document.xml';
	let contentTypes = await zip.file('[Content_Types].xml')?.async('string') || '';
	let main = /PartName="\/([^"]+)"\s+ContentType="application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document\.main\+xml"/.exec(contentTypes);
	if (main) {
		mainName = main[1];
	}
	let dir = mainName.replace(/[^/]+$/, '');
	let documentXML = await parse(mainName);
	if (!documentXML) {
		throw new Error('not a Word document');
	}
	let relsOf = async (part: string) => {
		let xml = await parse(part.replace(/([^/]+)$/, '_rels/$1.rels'));
		let map = new Map<string, { type: string; target: string; external: boolean }>();
		for (let rel of Array.from(xml?.getElementsByTagName('Relationship') || [])) {
			map.set(rel.getAttribute('Id')!, {
				type: rel.getAttribute('Type') || '',
				target: rel.getAttribute('Target') || '',
				external: rel.getAttribute('TargetMode') == 'External',
			});
		}
		return map;
	};
	let resolve = (target: string) => (target.startsWith('/') ? target.slice(1) : dir + target).replace(/[^/]+\/\.\.\//g, '');

	// Styles: which paragraph styles are headings, and their basedOn chain
	let stylesXML = await parse(dir + 'styles.xml');
	let styleInfo = new Map<string, { name: string; basedOn: string | null; outline: number | null; pPr: Element | null; rPr: Element | null }>();
	for (let s of Array.from(stylesXML?.getElementsByTagNameNS(W, 'style') || [])) {
		let styleId = val(s, 'styleId') || '';
		styleInfo.set(styleId, {
			name: (val(kid(s, 'name')) || styleId).toLowerCase().replace(/\s+/g, ''),
			basedOn: val(kid(s, 'basedOn')),
			outline: num(val(kid(kid(s, 'pPr'), 'outlineLvl'))),
			pPr: kid(s, 'pPr'),
			rPr: kid(s, 'rPr'),
		});
	}
	// The theme: the fonts and colours that w:asciiTheme, w:eastAsiaTheme and
	// w:themeColor point at. Word's own templates name no font any other way,
	// so without it a document from Word arrived in the editor's default face.
	let theme = readTheme(await zip.file(dir + 'theme/theme1.xml')?.async('string') || '');
	let namedOf = (styleId: string | null): number | undefined => {
		for (let depth = 0; styleId && depth < 8; depth++) {
			let info = styleInfo.get(styleId);
			let key = (info?.name || styleId).toLowerCase().replace(/\s+/g, '');
			if (STYLE_TO_NAMED[key]) return STYLE_TO_NAMED[key];
			let m = /^heading(\d)$/.exec(key) || /^标题(\d)$/.exec(key);
			if (m) return Math.min(NAMED.H5, NAMED.H1 + Number(m[1]) - 1);
			if (key == 'title' || key == '标题') return NAMED.TITLE;
			if (key == 'subtitle' || key == '副标题') return NAMED.SUBTITLE;
			if (info?.outline != null && info.outline < 5) return NAMED.H1 + info.outline;
			styleId = info?.basedOn || null;
		}
		return undefined;
	};
	// Run and paragraph formatting a style gives, for styles that are not
	// headings (Univer draws headings itself): a "Quote" style's italics,
	// say, would otherwise be lost
	let styleRun = (styleId: string | null) => {
		let ts: any = {};
		let chain: Element[] = [];
		for (let depth = 0; styleId && depth < 8; depth++) {
			let info = styleInfo.get(styleId);
			if (info?.rPr) chain.unshift(info.rPr);
			styleId = info?.basedOn || null;
		}
		for (let rPr of chain) Object.assign(ts, runStyle(rPr));
		return ts;
	};

	// Numbering: numId -> per-level format, so a list is ordered or bulleted
	let numberingXML = await parse(dir + 'numbering.xml');
	let abstracts = new Map<string, Element>();
	for (let a of Array.from(numberingXML?.getElementsByTagNameNS(W, 'abstractNum') || [])) {
		abstracts.set(val(a, 'abstractNumId') || '', a);
	}
	let listKind = new Map<string, (level: number) => string>();
	for (let n of Array.from(numberingXML?.getElementsByTagNameNS(W, 'num') || [])) {
		let abstract = abstracts.get(val(kid(n, 'abstractNumId')) || '');
		let levels = kids(abstract, 'lvl');
		listKind.set(val(n, 'numId') || '', (level: number) => {
			let lvl = levels.find(l => val(l, 'ilvl') == String(level)) || levels[0];
			let format = val(kid(lvl, 'numFmt')) || 'bullet';
			let text = val(kid(lvl, 'lvlText')) || '';
			if (format == 'bullet' && /[☐☒]/.test(text)) return 'CHECK_LIST';
			if (format == 'bullet' && /☑/.test(text)) return 'CHECK_LIST_CHECKED';
			return ORDER_FORMATS.test(format) ? 'ORDER_LIST' : 'BULLET_LIST';
		});
	}

	let drawings: Record<string, any> = {};
	let drawingsOrder: string[] = [];
	let tableSource: Record<string, any> = {};
	let notes: Record<string, any> = {};
	let comments: any[] = [];
	let commentRanges = new Map<string, number>();
	// Word's comment id -> the thread comment it becomes (read below)
	let commentByWordID = new Map<string, any>();
	// Footnote and endnote bodies by 'f' / 'e' + Word's id (read below)
	let noteStories = new Map<string, any>();
	let bookmarkStarts = new Map<string, { at: number; name: string }>();
	// Where the bibliography was (docx-export.ts marks it), to find it again
	let bibliographySpan: { start: number; end: number } | null = null;

	/**
	 * One run's formatting.
	 */
	function runStyle(rPr: Element | null) {
		let ts: any = {};
		if (!rPr) return ts;
		let b = kid(rPr, 'b');
		if (b) ts.bl = on(b) ? 1 : 0;
		let i = kid(rPr, 'i');
		if (i) ts.it = on(i) ? 1 : 0;
		let u = kid(rPr, 'u');
		if (u && val(u) != 'none') ts.ul = { s: 1 };
		if (on(kid(rPr, 'strike')) || on(kid(rPr, 'dstrike'))) ts.st = { s: 1 };
		let sz = num(val(kid(rPr, 'sz')));
		if (sz) ts.fs = sz / 2;
		let colorEl = kid(rPr, 'color');
		let color = val(colorEl);
		if (color && /^[0-9a-f]{6}$/i.test(color)) {
			ts.cl = { rgb: '#' + color.toUpperCase() };
		}
		else if (val(colorEl, 'themeColor')) {
			// Word caches the colour in w:val; other writers leave only the reference
			let themed = themeColor(theme, val(colorEl, 'themeColor')!, val(colorEl, 'themeTint'), val(colorEl, 'themeShade'));
			if (themed) ts.cl = { rgb: '#' + themed };
		}
		let fonts = kid(rPr, 'rFonts');
		let ascii = val(fonts, 'ascii') || val(fonts, 'hAnsi')
			|| themeFont(theme, val(fonts, 'asciiTheme') || val(fonts, 'hAnsiTheme'));
		let eastAsia = val(fonts, 'eastAsia') || themeFont(theme, val(fonts, 'eastAsiaTheme'));
		// Both of Word's fonts in one value, Latin first: the editor draws each
		// script in its own, and docx-export.ts splits them again
		let ff = fontValue(ascii, eastAsia);
		if (ff) ts.ff = ff;
		let va = val(kid(rPr, 'vertAlign'));
		if (va == 'superscript') ts.va = 3;
		else if (va == 'subscript') ts.va = 2;
		let highlight = val(kid(rPr, 'highlight'));
		let shade = val(kid(rPr, 'shd'), 'fill');
		if (highlight && HIGHLIGHT_TO_HEX[highlight]) ts.bg = { rgb: HIGHLIGHT_TO_HEX[highlight] };
		else if (shade && /^[0-9a-f]{6}$/i.test(shade)) ts.bg = { rgb: '#' + shade.toUpperCase() };
		if (on(kid(rPr, 'caps'))) ts.caps = true;
		if (on(kid(rPr, 'smallCaps'))) ts.smallCaps = true;
		if (on(kid(rPr, 'vanish'))) ts.hidden = true;
		return ts;
	}

	function borderOf(el: Element | null) {
		if (!el || ['nil', 'none'].includes(val(el) || '')) return undefined;
		let color = val(el, 'color');
		return {
			dashStyle: BORDER_TO_DASH[val(el) || ''] || 1,
			width: Math.max(1, Math.round((num(val(el, 'sz')) || 4) / 6)),
			color: { rgb: color && /^[0-9a-f]{6}$/i.test(color) ? '#' + color : '#000000' },
			padding: Math.round((num(val(el, 'space')) || 0) / 0.75),
		};
	}

	function paragraphStyle(pPr: Element | null) {
		let style: any = {};
		if (!pPr) return style;
		let jc = val(kid(pPr, 'jc'));
		if (jc && JC_TO_ALIGN[jc]) style.horizontalAlign = JC_TO_ALIGN[jc];
		let spacing = kid(pPr, 'spacing');
		if (spacing) {
			let before = pxOf(val(spacing, 'before'));
			let after = pxOf(val(spacing, 'after'));
			if (before != null) style.spaceAbove = { v: before };
			if (after != null) style.spaceBelow = { v: after };
			let line = num(val(spacing, 'line'));
			let rule = val(spacing, 'lineRule') || 'auto';
			if (line) {
				if (rule == 'auto') {
					style.lineSpacing = Math.round(line / 24) / 10;
				}
				else {
					style.lineSpacing = line / TWIPS;
					style.spacingRule = rule == 'exact' ? 2 : 1;
				}
			}
		}
		if (on(kid(pPr, 'contextualSpacing'))) style.contextualSpacing = 1;
		let ind = kid(pPr, 'ind');
		if (ind) {
			let left = pxOf(val(ind, 'left') ?? val(ind, 'start'));
			let right = pxOf(val(ind, 'right') ?? val(ind, 'end'));
			let first = pxOf(val(ind, 'firstLine'));
			let hanging = pxOf(val(ind, 'hanging'));
			if (left) style.indentStart = { v: left };
			if (right) style.indentEnd = { v: right };
			if (first) style.indentFirstLine = { v: first };
			if (hanging) style.hanging = { v: hanging };
		}
		let bdr = kid(pPr, 'pBdr');
		for (let [from, to] of [['top', 'borderTop'], ['bottom', 'borderBottom'], ['left', 'borderLeft'], ['right', 'borderRight'], ['between', 'borderBetween']]) {
			let b = borderOf(kid(bdr, from));
			if (b) style[to] = b;
		}
		let shade = val(kid(pPr, 'shd'), 'fill');
		if (shade && /^[0-9a-f]{6}$/i.test(shade)) style.shading = { backgroundColor: { rgb: '#' + shade } };
		if (on(kid(pPr, 'keepNext'))) style.keepNext = 1;
		if (on(kid(pPr, 'keepLines'))) style.keepLines = 1;
		if (on(kid(pPr, 'pageBreakBefore'))) style.pageBreakBefore = 1;
		if (on(kid(pPr, 'bidi'))) style.direction = 1;
		return style;
	}

	async function imageOf(drawing: Element, rels: Map<string, any>, story: Story) {
		let blip = drawing.getElementsByTagNameNS(A, 'blip')[0];
		let embed = blip?.getAttributeNS(R, 'embed') || blip?.getAttribute('r:embed');
		let rel = embed ? rels.get(embed) : null;
		if (!blip) {
			// Not a picture: a text box keeps its words, a chart says it is there
			let box = drawing.getElementsByTagNameNS(W, 'txbxContent')[0];
			if (box) {
				addText(story, ' ' + boxText(box) + ' ', {});
			}
			else if (/chart|diagram/i.test(drawing.getElementsByTagNameNS(A, 'graphicData')[0]?.getAttribute('uri') || '')) {
				addText(story, SAY.chart(), {});
			}
			return;
		}
		if (!rel || rel.external) return;
		let file = zip.file(resolve(rel.target));
		if (!file) return;
		let ext = (rel.target.split('.').pop() || 'png').toLowerCase();
		if (UNDRAWABLE.has(ext)) {
			addText(story, SAY.image(ext), {});
			return;
		}
		let mime = ext == 'jpg' || ext == 'jpeg' ? 'image/jpeg' : (ext == 'svg' ? 'image/svg+xml' : 'image/' + ext);
		let source = `data:${mime};base64,` + await file.async('base64');
		let extent = drawing.getElementsByTagNameNS(WP, 'extent')[0];
		let width = (num(extent?.getAttribute('cx') ?? null) || 952500) / 9525;
		let height = (num(extent?.getAttribute('cy') ?? null) || 952500) / 9525;
		let docPr = drawing.getElementsByTagNameNS(WP, 'docPr')[0];
		let drawingId = newID('img');
		drawings[drawingId] = {
			unitId: id,
			subUnitId: id,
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
			title: docPr?.getAttribute('title') || '',
			description: docPr?.getAttribute('descr') || '',
			// Floating images come in inline: their anchors are Word's page
			// geometry, which this editor lays out differently
			layoutType: 0,
			wrapText: 0,
			distB: 0, distL: 0, distR: 0, distT: 0,
		};
		drawingsOrder.push(drawingId);
		story.customBlocks.push({ startIndex: story.stream.length, blockId: drawingId });
		story.stream += '\b';
	}

	/** A text box's paragraphs, run together: it sits inside a line here. */
	function boxText(box: Element) {
		return Array.from(box.getElementsByTagNameNS(W, 'p'))
			.map(p => Array.from(p.getElementsByTagNameNS(W, 't')).map(t => t.textContent || '').join(''))
			.filter(Boolean)
			.join(' ');
	}

	/**
	 * Old-style pictures and embedded objects (w:pict, w:object): a picture
	 * the editor can draw comes in as one; an equation object (MathType,
	 * Equation 3.0) or anything else is said, rather than silently dropped.
	 */
	async function legacyObject(el: Element, rels: Map<string, any>, story: Story) {
		let box = el.getElementsByTagNameNS(W, 'txbxContent')[0];
		if (box) {
			addText(story, ' ' + boxText(box) + ' ', {});
			return;
		}
		let progID = Array.from(el.getElementsByTagName('*')).find(e => e.localName == 'OLEObject')?.getAttribute('ProgID') || '';
		let imagedata = el.getElementsByTagNameNS(VML, 'imagedata')[0];
		let rid = imagedata?.getAttributeNS(R, 'id') || imagedata?.getAttribute('r:id') || '';
		let rel = rels.get(rid);
		let ext = (rel?.target.split('.').pop() || '').toLowerCase();
		if (!progID && rel && !rel.external && ['png', 'jpg', 'jpeg', 'gif', 'bmp'].includes(ext)) {
			// The picture as if it were a modern one
			let style = el.getElementsByTagNameNS(VML, 'shape')[0]?.getAttribute('style') || '';
			let pt = (name: string) => {
				let m = new RegExp('(?:^|;)\\s*' + name + ':\\s*([\\d.]+)(pt|px|in)?').exec(style);
				if (!m) return 952500;
				let n = Number(m[1]) * (m[2] == 'px' ? 0.75 : (m[2] == 'in' ? 72 : 1));
				return Math.round(n * 12700);
			};
			let doc = el.ownerDocument;
			let drawing = doc.createElementNS(W, 'w:drawing');
			let extent = doc.createElementNS(WP, 'wp:extent');
			extent.setAttribute('cx', String(pt('width')));
			extent.setAttribute('cy', String(pt('height')));
			let blip = doc.createElementNS(A, 'a:blip');
			blip.setAttributeNS(R, 'r:embed', rid);
			drawing.append(extent, blip);
			await imageOf(drawing, rels, story);
			return;
		}
		if (/equation/i.test(progID)) addText(story, SAY.equation(), {});
		else if (progID || el.localName == 'object') addText(story, SAY.object(), {});
		else if (rel) addText(story, SAY.image(ext || '?'), {});
	}

	function addText(story: Story, text: string, ts: any) {
		if (!text) return;
		let st = story.stream.length;
		story.stream += text;
		if (Object.keys(ts).length) {
			story.textRuns.push({ st, ed: story.stream.length, ts: { ...ts } });
		}
	}

	/**
	 * The runs of a paragraph (or of a hyperlink inside it).
	 */
	async function inline(story: Story, parent: Element, rels: Map<string, any>, baseTs: any, kind: string) {
		for (let el of Array.from(parent.children)) {
			if (el.namespaceURI != W) {
				// Markup-compatibility wrappers: take the fallback's content
				if (el.localName == 'AlternateContent') {
					let fallback = Array.from(el.children).find(c => c.localName == 'Fallback') || el.children[0];
					if (fallback) await inline(story, fallback, rels, baseTs, kind);
				}
				else if (el.namespaceURI == M && (el.localName == 'oMath' || el.localName == 'oMathPara')) {
					// An equation: its linear form, marked so it goes back out as one
					// spaceRelations: the linear format drops the spaces around
					// = and the like, because Word draws them itself. We keep
					// the equation as text, so they have to come back here
					let text = spaceRelations((el.localName == 'oMathPara' ? mkids(el, 'oMath') : [el]).map(ommlToText).join(' '));
					if (text) {
						let at = story.stream.length;
						addText(story, text, { ...baseTs, ff: 'Cambria Math', it: 1 });
						story.customRanges.push({ startIndex: at, endIndex: story.stream.length - 1, rangeId: newID('eq'), rangeType: 5, properties: { afEquation: true } });
					}
				}
				continue;
			}
			switch (el.localName) {
				case 'r': {
					let ts = { ...baseTs, ...runStyle(kid(el, 'rPr')) };
					let rStyle = val(kid(kid(el, 'rPr'), 'rStyle'));
					if (rStyle) Object.assign(ts, styleRun(rStyle), runStyle(kid(el, 'rPr')));
					// Greek and maths typed in the Symbol font become the
					// characters they show, in an ordinary font
					let symbolFont = /^symbol$/i.test(ts.ff || '');
					if (symbolFont) delete ts.ff;
					for (let c of Array.from(el.children)) {
						if (c.namespaceURI != W) {
							if (c.localName == 'AlternateContent') {
								let drawing = c.getElementsByTagNameNS(W, 'drawing')[0];
								let legacy = c.getElementsByTagNameNS(W, 'pict')[0] || c.getElementsByTagNameNS(W, 'object')[0];
								if (drawing) await imageOf(drawing, rels, story);
								else if (legacy) await legacyObject(legacy, rels, story);
							}
							continue;
						}
						switch (c.localName) {
							case 't':
							case 'delText': {
								let text = (c.textContent || '').replace(/[\r\n]/g, ' ');
								addText(story, symbolFont ? fromSymbolFont(text) : text, ts);
								break;
							}
							case 'pict':
							case 'object':
								await legacyObject(c, rels, story);
								break;
							case 'ruby':
								// Phonetic guides: the base text is the text
								await inline(story, kid(c, 'rubyBase') || c, rels, ts, kind);
								break;
							case 'tab':
								addText(story, '\t', ts);
								break;
							case 'br':
								if (val(c, 'type') == 'page') addText(story, '\f', {});
								else if (val(c, 'type') == 'column') addText(story, '\v', {});
								else addText(story, ' ', ts);
								break;
							case 'cr':
								addText(story, ' ', ts);
								break;
							case 'noBreakHyphen':
								addText(story, '‑', ts);
								break;
							case 'sym': {
								let code = parseInt(val(c, 'char') || '', 16);
								let ch = code ? String.fromCharCode(code >= 0xf000 ? code - 0xf000 : code) : '';
								if (ch && /^symbol$/i.test(val(c, 'font') || '')) ch = fromSymbolFont(ch);
								if (ch) addText(story, ch, ts);
								break;
							}
							case 'drawing':
								await imageOf(c, rels, story);
								break;
							case 'footnoteReference':
							case 'endnoteReference': {
								let note = noteStories.get((c.localName == 'footnoteReference' ? 'f' : 'e') + val(c, 'id'));
								if (note) {
									let noteId = newID('fn');
									notes[noteId] = { noteId, type: c.localName == 'footnoteReference' ? 'footnote' : 'endnote', body: note };
									let at = story.stream.length;
									story.stream += '￼';
									story.customRanges.push({ startIndex: at, endIndex: at, rangeId: noteId, rangeType: 8, properties: { noteId }, wholeEntity: true });
								}
								break;
							}
							case 'fldChar': {
								// Complex fields, which can span runs and paragraphs:
								// begin, the instruction, separate, the shown text, end
								let type = val(c, 'fldCharType');
								if (type == 'begin') {
									fields.push({ instruction: '', start: null });
								}
								else if (type == 'separate' && fields.length) {
									fields[fields.length - 1].start = story.stream.length;
								}
								else if (type == 'end' && fields.length) {
									finishField(story, fields.pop()!);
								}
								break;
							}
							case 'instrText':
								if (fields.length) {
									fields[fields.length - 1].instruction += c.textContent || '';
								}
								break;
							default:
								break;
						}
					}
					break;
				}
				case 'fldSimple': {
					let at = story.stream.length;
					await inline(story, el, rels, baseTs, kind);
					finishField(story, { instruction: val(el, 'instr') || '', start: at });
					break;
				}
				case 'hyperlink': {
					let at = story.stream.length;
					await inline(story, el, rels, baseTs, kind);
					let rel = rels.get(el.getAttributeNS(R, 'id') || el.getAttribute('r:id') || '');
					let anchor = val(el, 'anchor');
					let url = rel && REL_HYPERLINK.test(rel.type) ? rel.target : (anchor ? '#' + anchor : '');
					if (url && story.stream.length > at) {
						story.customRanges.push({ startIndex: at, endIndex: story.stream.length - 1, rangeId: newID('link'), rangeType: 0, properties: { url } });
					}
					break;
				}
				case 'bookmarkStart': {
					let name = val(el, 'name') || '';
					if (name && name != '_GoBack') bookmarkStarts.set(val(el, 'id') || '', { at: story.stream.length, name });
					break;
				}
				case 'bookmarkEnd': {
					let start = bookmarkStarts.get(val(el, 'id') || '');
					if (start) {
						bookmarkStarts.delete(val(el, 'id') || '');
						if (start.name == BIBLIOGRAPHY_BOOKMARK) {
							if (kind == 'body') {
								bibliographySpan = { start: start.at, end: story.stream.length };
							}
							break;
						}
						// A bookmark needs at least one character to hang on, and
						// stays inside its first paragraph: a range over a
						// paragraph mark is not something the editor can hold
						let end = Math.max(start.at, story.stream.length - 1);
						let mark = story.stream.indexOf('\r', start.at);
						if (mark >= 0 && mark <= end) {
							end = mark - 1;
						}
						if (end >= start.at && story.stream.length > start.at) {
							story.customRanges.push({ startIndex: start.at, endIndex: end, rangeId: newID('bm'), rangeType: 3, properties: { name: start.name } });
						}
					}
					break;
				}
				case 'commentRangeStart':
					commentRanges.set(val(el, 'id') || '', story.stream.length);
					break;
				case 'commentRangeEnd': {
					let wordID = val(el, 'id') || '';
					let start = commentRanges.get(wordID);
					let comment = commentByWordID.get(wordID);
					if (start != null && comment && story.stream.length > start && kind == 'body') {
						story.customDecorations.push({ startIndex: start, endIndex: story.stream.length - 1, id: comment.id, type: 0 });
						comment.ref = story.stream.slice(start).replace(/[\x00-\x1f]/g, '');
						comments.push(comment);
					}
					break;
				}
				case 'ins':
				// A tracked move: the text at its new place (moveFrom, the
				// old place, is skipped like a deletion)
				case 'moveTo':
				case 'smartTag':
				case 'customXml':
				case 'sdtContent':
				case 'dir':
				case 'bdo':
					await inline(story, el, rels, baseTs, kind);
					break;
				case 'sdt':
					await inline(story, kid(el, 'sdtContent') || el, rels, baseTs, kind);
					break;
				case 'del':
					// A tracked deletion is not part of the text
					break;
				default:
					break;
			}
		}
	}
	// Complex fields open at this point of the text (they nest)
	let fields: { instruction: string; start: number | null }[] = [];

	/**
	 * A field whose shown text has just ended. Page numbers stay live fields;
	 * citations -- ours, or the Zotero Word plugin's -- stay live citations.
	 * Any other field keeps its shown text only.
	 */
	function finishField(story: Story, field: { instruction: string; start: number | null }) {
		let instruction = field.instruction.trim();
		let start = field.start ?? story.stream.length;
		let keyword = instruction.split(/\s+/)[0].toUpperCase();
		if (keyword == 'PAGE' || keyword == 'NUMPAGES') {
			if (story.stream.length == start) addText(story, '1', {});
			story.customRanges.push({ startIndex: start, endIndex: story.stream.length - 1, rangeId: newID('field'), rangeType: 1, properties: { fieldType: keyword, instruction: keyword } });
			return;
		}
		if (story.stream.length <= start) {
			return;
		}
		let properties = citationOf(instruction);
		if (properties) {
			story.customRanges.push({ startIndex: start, endIndex: story.stream.length - 1, rangeId: newID('afcite_'), rangeType: 5, wholeEntity: true, properties });
		}
	}

	/**
	 * Paragraphs and tables of a block container (body, cell, header...).
	 */
	async function blocks(story: Story, parent: Element, rels: Map<string, any>, kind: string) {
		for (let el of Array.from(parent.children)) {
			if (el.namespaceURI != W) continue;
			if (el.localName == 'p') {
				await paragraph(story, el, rels, kind);
			}
			else if (el.localName == 'tbl') {
				await table(story, el, rels, kind);
			}
			else if (el.localName == 'sdt') {
				await blocks(story, kid(el, 'sdtContent') || el, rels, kind);
			}
			else if (['customXml', 'ins', 'moveTo'].includes(el.localName)) {
				await blocks(story, el, rels, kind);
			}
		}
	}

	async function paragraph(story: Story, p: Element, rels: Map<string, any>, kind: string) {
		let pPr = kid(p, 'pPr');
		let styleId = val(kid(pPr, 'pStyle'));
		let named = namedOf(styleId);
		let style: any = {};
		// A non-heading style's own spacing and alignment, under the paragraph's
		if (!named && styleId) {
			let chain: Element[] = [];
			let s: string | null = styleId;
			for (let depth = 0; s && depth < 8; depth++) {
				let info = styleInfo.get(s);
				if (info?.pPr) chain.unshift(info.pPr);
				s = info?.basedOn || null;
			}
			for (let el of chain) Object.assign(style, paragraphStyle(el));
		}
		Object.assign(style, paragraphStyle(pPr));
		if (named) style.namedStyleType = named;
		let baseTs = !named && styleId ? styleRun(styleId) : {};
		await inline(story, p, rels, baseTs, kind);
		let paragraphEntry: any = { startIndex: story.stream.length, paragraphStyle: style };
		let numPr = kid(pPr, 'numPr');
		let numId = val(kid(numPr, 'numId'));
		if (numId && numId != '0' && listKind.has(numId)) {
			let level = num(val(kid(numPr, 'ilvl'))) || 0;
			let listType = listKind.get(numId)!(level);
			paragraphEntry.bullet = { listType, listId: 'w' + numId, nestingLevel: level };
			// The list draws its own indent
			delete style.indentStart;
			delete style.hanging;
			delete style.indentFirstLine;
		}
		story.paragraphs.push(paragraphEntry);
		story.stream += '\r';
	}

	async function table(story: Story, tbl: Element, rels: Map<string, any>, kind: string) {
		let tableId = newID('tbl');
		let start = story.stream.length;
		story.stream += '\x1a';
		let grid = kids(kid(tbl, 'tblGrid'), 'gridCol').map(c => (num(val(c, 'w')) || 2000) / TWIPS);
		let rows: any[] = [];
		for (let tr of kids(tbl, 'tr')) {
			story.stream += '\x1b';
			let cells: any[] = [];
			for (let tc of kids(tr, 'tc')) {
				let tcPr = kid(tc, 'tcPr');
				// The continuation of a vertical merge: Univer keeps the cell, empty
				story.stream += '\x1c';
				let before = story.stream.length;
				await blocks(story, tc, rels, kind);
				if (story.stream.length == before || !story.stream.endsWith('\r')) {
					story.paragraphs.push({ startIndex: story.stream.length, paragraphStyle: {} });
					story.stream += '\r';
				}
				story.sectionBreaks.push({ startIndex: story.stream.length, sectionId: newID('sec') });
				story.stream += '\n\x1d';
				let cell: any = {
					margin: { start: { v: 10 }, end: { v: 10 }, top: { v: 5 }, bottom: { v: 5 } },
				};
				let span = num(val(kid(tcPr, 'gridSpan')));
				if (span && span > 1) cell.columnSpan = span;
				let fill = val(kid(tcPr, 'shd'), 'fill');
				if (fill && /^[0-9a-f]{6}$/i.test(fill)) cell.backgroundColor = { rgb: '#' + fill };
				let vAlign = val(kid(tcPr, 'vAlign'));
				if (vAlign == 'center') cell.vAlign = 3;
				else if (vAlign == 'bottom') cell.vAlign = 4;
				cells.push(cell);
			}
			story.stream += '\x0e';
			let trPr = kid(tr, 'trPr');
			let h = kid(trPr, 'trHeight');
			rows.push({
				tableCells: cells,
				trHeight: h
					? { val: { v: (num(val(h)) || 0) / TWIPS }, hRule: val(h, 'hRule') == 'exact' ? 2 : 1 }
					: { val: { v: 30 }, hRule: 0 },
				repeatHeaderRow: on(kid(trPr, 'tblHeader')) ? 1 : undefined,
				cantSplit: on(kid(trPr, 'cantSplit')) ? 1 : undefined,
			});
		}
		story.stream += '\x0f';
		story.tables.push({ startIndex: start, endIndex: story.stream.length, tableId });
		let width = grid.reduce((a, b) => a + b, 0);
		let columns = grid.length ? grid : (rows[0]?.tableCells || [{}]).map(() => 150);
		tableSource[tableId] = {
			tableRows: rows,
			tableColumns: columns.map((w: number) => ({ size: { type: 1, width: { v: w } } })),
			tableId,
			align: val(kid(kid(tbl, 'tblPr'), 'jc')) == 'center' ? 1 : (val(kid(kid(tbl, 'tblPr'), 'jc')) == 'right' ? 2 : 0),
			indent: { v: 0 },
			textWrap: 0,
			position: { positionH: { relativeFrom: 0, posOffset: 0 }, positionV: { relativeFrom: 0, posOffset: 0 } },
			dist: { distB: 0, distL: 0, distR: 0, distT: 0 },
			cellMargin: { start: { v: 10 }, end: { v: 10 }, top: { v: 5 }, bottom: { v: 5 } },
			size: { type: 0, width: { v: width || columns.reduce((a: number, b: number) => a + b, 0) } },
		};
		// Univer needs a paragraph after a table to put the caret in
		let next = tbl.nextElementSibling;
		if (!next || next.localName != 'p') {
			story.paragraphs.push({ startIndex: story.stream.length, paragraphStyle: {} });
			story.stream += '\r';
		}
	}

	// Notes and comments first: the body refers to them
	let mainRels = await relsOf(mainName);
	for (let [kind, part, tag] of [['f', 'footnotes', 'footnote'], ['e', 'endnotes', 'endnote']] as const) {
		let relEntry = [...mainRels.values()].find(r => r.type.endsWith('/' + part));
		let partName = relEntry ? resolve(relEntry.target) : dir + part + '.xml';
		let xml = await parse(partName);
		if (!xml) continue;
		let rels = await relsOf(partName);
		for (let note of Array.from(xml.getElementsByTagNameNS(W, tag))) {
			let type = val(note, 'type');
			if (type && type != 'normal') continue;
			let story = newStory();
			await blocks(story, note, rels, 'note');
			// Word starts a note with its own number mark; that is ours to draw
			story.stream = story.stream.replace(/^\s+/, (m: string) => m.replace(/[^\r]/g, ''));
			story.sectionBreaks.push({ startIndex: story.stream.length, sectionId: newID('sec') });
			story.stream += '\n';
			noteStories.set(kind + val(note, 'id'), bodyOf(story));
		}
	}
	{
		let relEntry = [...mainRels.values()].find(r => r.type.endsWith('/comments'));
		let xml = relEntry ? await parse(resolve(relEntry.target)) : null;
		for (let c of Array.from(xml?.getElementsByTagNameNS(W, 'comment') || [])) {
			let text = Array.from(c.getElementsByTagNameNS(W, 'p'))
				.map(p => Array.from(p.getElementsByTagNameNS(W, 't')).map(t => t.textContent).join(''))
				.join('\r');
			let date = val(c, 'date') ? new Date(val(c, 'date')!) : new Date();
			let pad = (n: number) => String(n).padStart(2, '0');
			let commentID = newID('cmt');
			commentByWordID.set(val(c, 'id') || '', {
				id: commentID,
				threadId: commentID,
				ref: '',
				dT: `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`,
				personId: val(c, 'author') || 'Word',
				authorName: val(c, 'author') || 'Word',
				text: { dataStream: (text || ' ') + '\r\n' },
				unitId: id,
				subUnitId: 'default_doc',
			});
		}
	}

	let bodyEl = documentXML.getElementsByTagNameNS(W, 'body')[0];
	let story = newStory();
	await blocks(story, bodyEl, mainRels, 'body');
	if (!story.paragraphs.length) {
		story.paragraphs.push({ startIndex: 0, paragraphStyle: {} });
		story.stream += '\r';
	}
	story.sectionBreaks.push({ startIndex: story.stream.length, sectionId: newID('sec') });
	story.stream += '\n';

	// The (last) section: page, margins, columns, headers and footers
	let sectPr = kids(bodyEl, 'sectPr').pop() || null;
	let documentStyle: any = {
		documentFlavor: 1,
		pageSize: { width: 793.7, height: 1122.5 },
		marginTop: 72, marginBottom: 72, marginLeft: 90, marginRight: 90,
		marginHeader: 30, marginFooter: 30,
	};
	// What text is set in when a run says nothing: the document defaults,
	// then the default paragraph style (Normal). A Chinese template puts 宋体
	// 五号 here and nowhere else.
	let normal = Array.from(stylesXML?.getElementsByTagNameNS(W, 'style') || [])
		.find(s => val(s, 'type') == 'paragraph' && ['1', 'true'].includes(val(s, 'default') || ''));
	let base = {
		...runStyle(kid(kid(kid(stylesXML?.documentElement, 'docDefaults'), 'rPrDefault'), 'rPr')),
		...runStyle(kid(normal, 'rPr')),
	};
	if (base.ff || base.fs) {
		documentStyle.textStyle = { ...(base.ff ? { ff: base.ff } : {}), ...(base.fs ? { fs: base.fs } : {}) };
	}
	let headers: Record<string, any> = {};
	let footers: Record<string, any> = {};
	let lastSection = story.sectionBreaks[story.sectionBreaks.length - 1];
	if (sectPr) {
		let pgSz = kid(sectPr, 'pgSz');
		let w = pxOf(val(pgSz, 'w'));
		let h = pxOf(val(pgSz, 'h'));
		if (w && h) documentStyle.pageSize = { width: w, height: h };
		if (val(pgSz, 'orient') == 'landscape') documentStyle.pageOrient = 1;
		let mar = kid(sectPr, 'pgMar');
		for (let [from, to] of [['top', 'marginTop'], ['bottom', 'marginBottom'], ['left', 'marginLeft'], ['right', 'marginRight'], ['header', 'marginHeader'], ['footer', 'marginFooter']]) {
			let v = pxOf(val(mar, from));
			if (v != null) documentStyle[to] = Math.abs(v);
		}
		let cols = kid(sectPr, 'cols');
		let count = num(val(cols, 'num'));
		if (count && count > 1) {
			let space = pxOf(val(cols, 'space')) ?? 24;
			let width = (documentStyle.pageSize.width - documentStyle.marginLeft - documentStyle.marginRight - space * (count - 1)) / count;
			lastSection.columnProperties = Array.from({ length: count }, (_, i) => ({ width, paddingEnd: i < count - 1 ? space : 0 }));
			if (on(kid(sectPr, 'cols')) && val(cols, 'sep') && val(cols, 'sep') != '0' && val(cols, 'sep') != 'false') {
				lastSection.columnSeparatorType = 2;
			}
		}
		let lnNum = kid(sectPr, 'lnNumType');
		if (lnNum) {
			documentStyle.ahafrog = {
				lineNumbers: {
					countBy: num(val(lnNum, 'countBy')) || 1,
					restart: val(lnNum, 'restart') == 'newPage' ? 'newPage' : (val(lnNum, 'restart') == 'newSection' ? 'newSection' : 'continuous'),
				},
			};
		}
		if (bibliographySpan) {
			// Read once on load (boot.ts) and dropped
			documentStyle.ahafrog = { ...(documentStyle.ahafrog || {}), bibliography: bibliographySpan };
		}
		let start = num(val(kid(sectPr, 'pgNumType'), 'start'));
		if (start) documentStyle.pageNumberStart = start;
		if (on(kid(sectPr, 'titlePg'))) documentStyle.useFirstPageHeaderFooter = 1;
		for (let [tag, target, prefix] of [['headerReference', headers, 'Header'], ['footerReference', footers, 'Footer']] as const) {
			for (let ref of kids(sectPr, tag)) {
				let rel = mainRels.get(ref.getAttributeNS(R, 'id') || ref.getAttribute('r:id') || '');
				if (!rel) continue;
				let partName = resolve(rel.target);
				let xml = await parse(partName);
				if (!xml) continue;
				let partStory = newStory();
				let savedDrawings = drawingsOrder.length;
				await blocks(partStory, xml.documentElement, await relsOf(partName), 'part');
				if (!partStory.paragraphs.length) {
					partStory.paragraphs.push({ startIndex: 0, paragraphStyle: {} });
					partStory.stream += '\r';
				}
				partStory.sectionBreaks.push({ startIndex: partStory.stream.length, sectionId: newID('sec') });
				partStory.stream += '\n';
				let type = val(ref, 'type') || 'default';
				let partID = newID(prefix.toLowerCase());
				// The part's images belong to the part
				let partDrawings: Record<string, any> = {};
				for (let d of drawingsOrder.splice(savedDrawings)) {
					partDrawings[d] = { ...drawings[d], isMultiTransform: 1, transforms: [drawings[d].transform] };
					delete drawings[d];
				}
				(target as any)[partID] = prefix == 'Header'
					? { headerId: partID, body: bodyOf(partStory), drawings: partDrawings }
					: { footerId: partID, body: bodyOf(partStory), drawings: partDrawings };
				let key = (type == 'first' ? 'firstPage' : (type == 'even' ? 'evenPage' : 'default')) + prefix + 'Id';
				documentStyle[key] = partID;
			}
		}
	}
	let settingsXML = await parse(dir + 'settings.xml');
	if (on(settingsXML?.getElementsByTagNameNS(W, 'evenAndOddHeaders')[0] || null)) {
		documentStyle.evenAndOddHeaders = 1;
	}

	let resources: any[] = [];
	if (comments.length) {
		resources.push({ name: 'DOC_UNIVER_THREAD_COMMENT_PLUGIN', data: JSON.stringify({ default_doc: comments }) });
	}
	if (drawingsOrder.length) {
		resources.push({ name: 'DOC_DRAWING_PLUGIN', data: JSON.stringify({ data: drawings, order: drawingsOrder }) });
	}
	return {
		id,
		title,
		body: bodyOf(story),
		documentStyle,
		tableSource,
		drawings,
		drawingsOrder,
		headers,
		footers,
		notes,
		resources,
	};
}
