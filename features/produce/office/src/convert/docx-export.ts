// Univer document snapshot -> .docx, for Word.
//
// Walks the data stream the way Univer lays it out -- paragraphs end at \r,
// tables are \x1a..\x0f with rows and cells inside, \b is an image or another
// custom block, \f a page break -- and writes each piece with the `docx`
// library. What Word sees is all it gets from us: the snapshot packed beside
// it (package.ts) is only for this editor, so anything the user can set here
// that Word has a place for is written out here.
//
// Units: Univer lays pages out in CSS pixels (A4 is 793.7 x 1122.5) and sizes
// fonts in points. Word wants twips (1/20 pt) for lengths and half-points for
// font sizes; one pixel is 15 twips.

import {
	AlignmentType, BorderStyle, Bookmark, ColumnBreak, CommentRangeEnd, CommentRangeStart,
	CommentReference, DeletedTextRun, Document, ExternalHyperlink, Footer, FootnoteReferenceRun, Header, HeadingLevel,
	HeightRule, ImageRun, ImportedXmlComponent, InsertedTextRun, InternalHyperlink, LevelFormat, LineNumberRestartFormat, LineRuleType,
	Packer, PageBreak, PageNumber, PageOrientation, Paragraph, ShadingType, Tab, Table, TableCell,
	TableRow, TextRun, VerticalAlignTable, WidthType,
} from 'docx';
import { NAMED_STYLE_MAP, NAMED_STYLE_SPACE_MAP, PRESET_LIST_TYPE } from '@univerjs/core';
import { hex6 } from './color';
import { fontNames, fontSlots, isEastAsianFontName } from '../fonts/catalog';
import { linearToOmml } from './linear-math';

export const TWIPS = 15;
// Univer's custom range types (CustomRangeType)
const RANGE = { HYPERLINK: 0, FIELD: 1, BOOKMARK: 3, COMMENT: 4, CUSTOM: 5, FOOTNOTE: 8, ENDNOTE: 9 };
// NamedStyleType
export const NAMED = { NORMAL: 1, TITLE: 2, SUBTITLE: 3, H1: 4, H2: 5, H3: 6, H4: 7, H5: 8 };
// Word's built-in paragraph style for each named style
export const NAMED_TO_STYLE: Record<number, string> = {
	[NAMED.TITLE]: 'Title', [NAMED.SUBTITLE]: 'Subtitle',
	[NAMED.H1]: 'Heading1', [NAMED.H2]: 'Heading2', [NAMED.H3]: 'Heading3',
	[NAMED.H4]: 'Heading4', [NAMED.H5]: 'Heading5',
};
const NAMED_TO_HEADING: Record<number, any> = {
	[NAMED.TITLE]: HeadingLevel.TITLE,
	[NAMED.H1]: HeadingLevel.HEADING_1,
	[NAMED.H2]: HeadingLevel.HEADING_2,
	[NAMED.H3]: HeadingLevel.HEADING_3,
	[NAMED.H4]: HeadingLevel.HEADING_4,
	[NAMED.H5]: HeadingLevel.HEADING_5,
};
// HorizontalAlign: 1 left, 2 center, 3 right, 4/5 justified, 6 distributed
const ALIGN_TO_DOCX: Record<number, any> = {
	1: AlignmentType.LEFT, 2: AlignmentType.CENTER, 3: AlignmentType.RIGHT,
	4: AlignmentType.JUSTIFIED, 5: AlignmentType.JUSTIFIED, 6: AlignmentType.DISTRIBUTE,
};
// ListGlyphType -> Word's number format
const GLYPH_TO_FORMAT: Record<number, any> = {
	0: LevelFormat.BULLET, 1: LevelFormat.NONE, 2: LevelFormat.DECIMAL, 3: LevelFormat.DECIMAL_ZERO,
	4: LevelFormat.UPPER_LETTER, 5: LevelFormat.LOWER_LETTER, 6: LevelFormat.UPPER_ROMAN,
	7: LevelFormat.LOWER_ROMAN, 8: LevelFormat.ORDINAL, 9: LevelFormat.CARDINAL_TEXT,
	10: LevelFormat.ORDINAL_TEXT, 13: LevelFormat.IDEOGRAPH_DIGITAL,
	17: LevelFormat.DECIMAL_FULL_WIDTH, 21: LevelFormat.DECIMAL_ENCLOSED_CIRCLE,
	// Chinese counting, which the Chinese presets use
	33: LevelFormat.CHINESE_COUNTING, 34: LevelFormat.CHINESE_COUNTING_THOUSAND,
};
// DashStyleType
const DASH_TO_BORDER: Record<number, any> = { 1: BorderStyle.SINGLE, 2: BorderStyle.DOTTED, 3: BorderStyle.DASHED };
// Word's highlight palette: a background in one of these is a highlight,
// which Word users find under the highlighter; anything else is shading
const HIGHLIGHTS: Record<string, string> = {
	FFFF00: 'yellow', '00FF00': 'green', '00FFFF': 'cyan', FF00FF: 'magenta', '0000FF': 'blue',
	FF0000: 'red', '000080': 'darkBlue', '008080': 'darkCyan', '008000': 'darkGreen',
	'800080': 'darkMagenta', '800000': 'darkRed', '808000': 'darkYellow', '808080': 'darkGray',
	C0C0C0: 'lightGray', '000000': 'black',
};

const px = (v: any) => (typeof v == 'number' ? v : (v?.v ?? 0));
const twips = (v: any) => Math.round(px(v) * TWIPS);

/** Settings this editor keeps for Word that Univer has no field for. */
export interface DocExtras {
	lineNumbers?: { countBy?: number; restart?: 'continuous' | 'newPage' | 'newSection' };
}

export function extrasOf(snapshot: any): DocExtras {
	return snapshot?.documentStyle?.ahafrog || {};
}

interface Ctx {
	snapshot: any;
	images: Map<string, { data: Uint8Array; type: 'png' | 'jpg' | 'gif' | 'bmp' }>;
	numbering: Map<string, { reference: string; instance: number }>;
	numberingConfigs: any[];
	comments: any[];
	commentIDs: Map<string, number>;
	footnotes: Record<number, { children: Paragraph[] }>;
	footnoteIDs: Map<string, number>;
	bookmarks: Set<string>;
	// Pending suggestions written as Word revisions, by paragraph id
	suggestions: Map<string, Suggestion[]>;
	revisionID: number;
	// First and last paragraph of the bibliography
	bibliography: { first: string; last: string } | null;
}

/**
 * A pending suggestion, as a Word revision. Offsets are in the main body's
 * data stream and lie inside one paragraph.
 *
 *   - a proposal not yet applied: [start, end) is struck (deleteExisting) and
 *     `insert` follows it
 *   - an edit already made while suggesting: [start, end) is the new text
 *     (existingInserted) and `deletedText` is what it replaced
 */
export interface Suggestion {
	start: number;
	end: number;
	insert?: string;
	deleteExisting?: boolean;
	existingInserted?: boolean;
	deletedText?: string;
	author?: string;
	date?: string;
}

/**
 * Text of a Univer body as plain text (comments and footnotes, where only
 * the words matter).
 */
function plainParagraphs(body: any) {
	let stream: string = body?.dataStream || '';
	return stream.split('\r')
		.map(t => t.replace(/[\n\x00-\x08\x0b-\x1f￼]/g, ''))
		.filter((t, i, all) => t || i < all.length - 1);
}

/** Bytes of an image source: a data URL, or a URL we can still fetch. */
async function imageBytes(source: string) {
	let blob: Blob;
	if (source.startsWith('data:')) {
		blob = await (await fetch(source)).blob();
	}
	else {
		let res = await fetch(source);
		if (!res.ok) {
			throw new Error('image ' + res.status);
		}
		blob = await res.blob();
	}
	let type = blob.type;
	let map: Record<string, 'png' | 'jpg' | 'gif' | 'bmp'> = {
		'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/bmp': 'bmp',
	};
	if (map[type]) {
		return { data: new Uint8Array(await blob.arrayBuffer()), type: map[type] };
	}
	// SVG, WebP and the rest: Word's legacy formats only, so draw it as a PNG
	let bitmap = await createImageBitmap(blob);
	let canvas = document.createElement('canvas');
	canvas.width = bitmap.width;
	canvas.height = bitmap.height;
	canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
	let png: Blob = await new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('no png'))), 'image/png'));
	return { data: new Uint8Array(await png.arrayBuffer()), type: 'png' as const };
}

const imageCache = new Map<string, { data: Uint8Array; type: 'png' | 'jpg' | 'gif' | 'bmp' }>();

async function collectImages(snapshot: any) {
	let images = new Map();
	let all = { ...(snapshot.drawings || {}) };
	for (let part of [...Object.values(snapshot.headers || {}), ...Object.values(snapshot.footers || {})] as any[]) {
		Object.assign(all, part.drawings || {});
	}
	for (let [id, drawing] of Object.entries(all) as [string, any][]) {
		let source = drawing?.source;
		if (!source || drawing.imageSourceType == 'UUID') {
			continue;
		}
		try {
			let bytes = imageCache.get(source);
			if (!bytes) {
				bytes = await imageBytes(source);
				// Every save converts every image; most never change
				if (imageCache.size >= 64) {
					imageCache.delete(imageCache.keys().next().value!);
				}
				imageCache.set(source, bytes);
			}
			images.set(id, bytes);
		}
		catch (e) {
			// An image we cannot read is left out; the rest of the save goes on
		}
	}
	return images;
}

/** A run's formatting, as the `docx` library takes it. */
export function runOptions(ts: any = {}) {
	let opts: any = {};
	if (ts.bl) opts.bold = true;
	if (ts.it) opts.italics = true;
	if (ts.ul?.s) opts.underline = {};
	if (ts.st?.s) opts.strike = true;
	if (ts.fs) opts.size = Math.round(ts.fs * 2);
	let color = hex6(ts.cl?.rgb);
	if (color) opts.color = color;
	// Word's two fonts for a run: a Chinese face picked in the editor has to
	// reach w:eastAsia, or Word goes on drawing the Chinese in the old one
	let slots = fontSlots(ts.ff, ts.eastAsiaFontFamily);
	if (slots) {
		opts.font = { ascii: slots.ascii, hAnsi: slots.ascii, eastAsia: slots.eastAsia };
	}
	if (ts.va == 3) opts.superScript = true;
	if (ts.va == 2) opts.subScript = true;
	let bg = hex6(ts.bg?.rgb);
	if (bg) {
		if (HIGHLIGHTS[bg]) {
			opts.highlight = HIGHLIGHTS[bg];
		}
		else {
			opts.shading = { type: ShadingType.CLEAR, fill: bg, color: 'auto' };
		}
	}
	if (ts.caps) opts.allCaps = true;
	if (ts.smallCaps) opts.smallCaps = true;
	if (ts.hidden) opts.vanish = true;
	return opts;
}

function border(b: any) {
	if (!b) {
		return undefined;
	}
	return {
		style: DASH_TO_BORDER[b.dashStyle] || BorderStyle.SINGLE,
		size: Math.max(2, Math.round((b.width || 1) * 6)),
		color: hex6(b.color?.rgb) || 'auto',
		space: Math.round(px(b.padding) * 0.75),
	};
}

/** Paragraph properties from a Univer paragraph style. */
function paragraphOptions(style: any = {}) {
	let opts: any = {};
	if (NAMED_TO_HEADING[style.namedStyleType]) {
		opts.heading = NAMED_TO_HEADING[style.namedStyleType];
	}
	else if (NAMED_TO_STYLE[style.namedStyleType]) {
		opts.style = NAMED_TO_STYLE[style.namedStyleType];
	}
	if (ALIGN_TO_DOCX[style.horizontalAlign]) {
		opts.alignment = ALIGN_TO_DOCX[style.horizontalAlign];
	}
	let spacing: any = {};
	if (style.spaceAbove) spacing.before = twips(style.spaceAbove);
	if (style.spaceBelow) spacing.after = twips(style.spaceBelow);
	if (style.lineSpacing) {
		if (!style.spacingRule) {
			spacing.line = Math.round(style.lineSpacing * 240);
			spacing.lineRule = LineRuleType.AUTO;
		}
		else {
			spacing.line = twips(style.lineSpacing);
			spacing.lineRule = style.spacingRule == 2 ? LineRuleType.EXACT : LineRuleType.AT_LEAST;
		}
	}
	if (style.contextualSpacing) spacing.contextualSpacing = true;
	if (Object.keys(spacing).length) {
		opts.spacing = spacing;
	}
	let indent: any = {};
	if (style.indentStart) indent.left = twips(style.indentStart);
	if (style.indentEnd) indent.right = twips(style.indentEnd);
	if (style.hanging && px(style.hanging)) indent.hanging = twips(style.hanging);
	else if (style.indentFirstLine && px(style.indentFirstLine)) indent.firstLine = twips(style.indentFirstLine);
	if (Object.keys(indent).length) {
		opts.indent = indent;
	}
	let borders: any = {};
	for (let [from, to] of [['borderTop', 'top'], ['borderBottom', 'bottom'], ['borderLeft', 'left'], ['borderRight', 'right'], ['borderBetween', 'between']]) {
		let b = border(style[from]);
		if (b) borders[to] = b;
	}
	if (Object.keys(borders).length) {
		opts.border = borders;
	}
	let shade = hex6(style.shading?.backgroundColor?.rgb);
	if (shade) {
		opts.shading = { type: ShadingType.CLEAR, fill: shade, color: 'auto' };
	}
	if (style.keepNext) opts.keepNext = true;
	if (style.keepLines) opts.keepLines = true;
	if (style.pageBreakBefore) opts.pageBreakBefore = true;
	if (style.direction == 1) opts.bidirectional = true;
	return opts;
}

/**
 * Word numbering for a Univer list type, one level per Univer level. Each
 * Univer list (listId) becomes its own instance, so a second numbered list
 * starts again at 1, as it does on screen.
 */
function numberingFor(ctx: Ctx, bullet: any) {
	let key = bullet.listType + '\0' + bullet.listId;
	let known = ctx.numbering.get(key);
	if (known) {
		return known;
	}
	let reference = 'af-' + bullet.listType;
	if (!ctx.numberingConfigs.some(c => c.reference == reference)) {
		let list = ctx.snapshot.lists?.[bullet.listType] || PRESET_LIST_TYPE[bullet.listType]
			|| PRESET_LIST_TYPE[String(bullet.listType).startsWith('ORDER') ? 'ORDER_LIST' : 'BULLET_LIST'];
		let checklist = String(bullet.listType).startsWith('CHECK_LIST');
		let checked = bullet.listType == 'CHECK_LIST_CHECKED';
		ctx.numberingConfigs.push({
			reference,
			levels: (list?.nestingLevel || []).slice(0, 9).map((level: any, i: number) => {
				let format = checklist ? LevelFormat.BULLET : (GLYPH_TO_FORMAT[level.glyphType ?? 0] ?? LevelFormat.BULLET);
				let text = checklist
					? (checked ? '☑' : '☐')
					: (format == LevelFormat.BULLET
						? (level.glyphSymbol || '•')
						// %N is level N's number, in Univer as in Word
						: String(level.glyphFormat || `%${i + 1}.`).trim());
				let indentStart = px(level.paragraphProperties?.indentStart) || 21 * (i + 1);
				let hanging = px(level.paragraphProperties?.hanging) || 21;
				return {
					level: i,
					format,
					text,
					// Univer counts from 0
					start: (level.startNumber ?? 0) + 1,
					alignment: AlignmentType.START,
					style: { paragraph: { indent: { left: Math.round(indentStart * TWIPS), hanging: Math.round(hanging * TWIPS) } } },
				};
			}),
		});
	}
	let instance = [...ctx.numbering.values()].filter(n => n.reference == reference).length + 1;
	let value = { reference, instance };
	ctx.numbering.set(key, value);
	return value;
}

/** Characters that are layout, not text */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x08\x0a\x0e-\x1f\r]/g;

/**
 * The runs of one paragraph: [from, to) of the stream, cut wherever the
 * style, a link, a comment or a special character changes.
 */
function paragraphChildren(ctx: Ctx, body: any, from: number, to: number, paragraphId?: string) {
	let stream: string = body.dataStream;
	let runs: any[] = body.textRuns || [];
	// Comments anchor on decorations, the rest on custom ranges
	let ranges: any[] = [
		...(body.customRanges || []),
		...(body.customDecorations || []).filter((d: any) => d.type == 0)
			.map((d: any) => ({ startIndex: d.startIndex, endIndex: d.endIndex, rangeId: d.id, rangeType: RANGE.COMMENT })),
	].filter((r: any) => r.endIndex >= from && r.startIndex < to);
	let blocks = new Map<number, any>((body.customBlocks || []).map((b: any) => [b.startIndex, b]));
	let cuts = new Set<number>([from, to]);
	for (let r of runs) {
		if (r.ed > from && r.st < to) {
			cuts.add(Math.max(from, r.st));
			cuts.add(Math.min(to, r.ed));
		}
	}
	for (let r of ranges) {
		cuts.add(Math.max(from, r.startIndex));
		cuts.add(Math.min(to, r.endIndex + 1));
	}
	for (let i = from; i < to; i++) {
		if ('\t\f\v\b￼'.includes(stream[i])) {
			cuts.add(i);
			cuts.add(i + 1);
		}
	}
	let suggestions = (paragraphId && ctx.suggestions.get(paragraphId)) || [];
	for (let s of suggestions) {
		cuts.add(Math.max(from, Math.min(to, s.start)));
		cuts.add(Math.max(from, Math.min(to, s.end)));
	}
	let sorted = [...cuts].sort((a, b) => a - b);

	let out: any[] = [];
	// A link or bookmark collects its runs until its range ends
	let open: { range: any; children: any[] } | null = null;
	let push = (child: any) => (open ? open.children.push(child) : out.push(child));
	let close = () => {
		if (!open) {
			return;
		}
		let { range, children } = open;
		open = null;
		if (range.rangeType == RANGE.HYPERLINK) {
			let url = range.properties?.url || '';
			if (url.startsWith('#')) {
				out.push(new InternalHyperlink({ anchor: url.slice(1), children }));
			}
			else if (url) {
				out.push(new ExternalHyperlink({ link: url, children }));
			}
			else {
				out.push(...children);
			}
		}
		else {
			out.push(new Bookmark({ id: bookmarkName(range), children }));
		}
	};
	// Struck text a revision adds before its range, and text a proposal
	// inserts after it -- each once, where the stream reaches it
	let emitted = new Set<Suggestion>();
	let emittedInsert = new Set<Suggestion>();
	let emitRevisionsAt = (at: number) => {
		for (let s of suggestions) {
			if (s.end == at && s.insert && !emittedInsert.has(s) && (s.end > s.start || s.start == at)) {
				emittedInsert.add(s);
				push(inserted(ctx, s, s.insert, {}));
			}
			if (s.start == at && s.deletedText && !emitted.has(s)) {
				emitted.add(s);
				push(deleted(ctx, s, s.deletedText, {}));
			}
		}
	};

	for (let k = 0; k < sorted.length - 1; k++) {
		let a = sorted[k];
		let b = sorted[k + 1];
		if (b <= a) {
			continue;
		}
		// Ranges starting here
		for (let r of ranges) {
			if (r.startIndex != a) {
				continue;
			}
			if (r.rangeType == RANGE.COMMENT && ctx.commentIDs.has(r.rangeId)) {
				push(new CommentRangeStart(ctx.commentIDs.get(r.rangeId)!));
			}
			else if (r.properties?.afCitation) {
				// A live citation: a Word field holding which papers it cites,
				// so it comes back as one from a file Word has saved
				for (let xml of citationFieldStart(r)) {
					push(rawXml(xml));
				}
			}
			else if (r.rangeType == RANGE.HYPERLINK || (r.rangeType == RANGE.BOOKMARK && !ctx.bookmarks.has(bookmarkName(r)))) {
				close();
				if (r.rangeType == RANGE.BOOKMARK) {
					ctx.bookmarks.add(bookmarkName(r));
				}
				open = { range: r, children: [] };
			}
		}
		emitRevisionsAt(a);
		let suggestion = suggestions.find(s => s.start <= a && s.end >= b && s.end > s.start) || null;

		let text = stream.slice(a, b);
		let ts = runs.find(r => r.st <= a && r.ed >= b)?.ts || {};
		let opts = runOptions(ts);
		// Links look like links in Word too: Univer draws them so itself
		if (open?.range.rangeType == RANGE.HYPERLINK) {
			opts = { style: 'Hyperlink', ...opts };
		}
		let field = ranges.find(r => r.rangeType == RANGE.FIELD && r.startIndex <= a && r.endIndex >= b - 1);
		let note = ranges.find(r => (r.rangeType == RANGE.FOOTNOTE || r.rangeType == RANGE.ENDNOTE) && r.startIndex == a);
		let equation = ranges.find(r => r.rangeType == RANGE.CUSTOM && r.properties?.afEquation && r.startIndex <= a && r.endIndex >= b - 1);
		if (equation) {
			// An equation (Insert > Equation): one Word equation for the range,
			// built up from its linear text -- x^2 a superscript, a/b a fraction
			if (equation.startIndex == a || a == from) {
				let source = stream.slice(Math.max(from, equation.startIndex), Math.min(to, equation.endIndex + 1)).replace(CONTROL, '');
				push(rawXml(linearToOmml(source)));
			}
		}
		else if (note && ctx.footnoteIDs.has(note.properties?.noteId)) {
			push(new FootnoteReferenceRun(ctx.footnoteIDs.get(note.properties.noteId)!));
		}
		else if (field) {
			// A page number: written once, as the field, for the whole range
			if (field.startIndex == a || a == from) {
				let instruction = String(field.properties?.fieldType || field.properties?.instruction || '').toUpperCase();
				let child = /NUMPAGES/.test(instruction) ? PageNumber.TOTAL_PAGES
					: (/PAGE/.test(instruction) ? PageNumber.CURRENT : null);
				push(child
					? new TextRun({ ...opts, children: [child] })
					: new TextRun({ ...opts, text: text.replace(CONTROL, '').replace(/￼/g, '') }));
			}
		}
		else if (text == '\t') {
			push(new TextRun({ ...opts, children: [new Tab()] }));
		}
		else if (text == '\f') {
			push(new TextRun({ children: [new PageBreak()] }));
		}
		else if (text == '\v') {
			push(new TextRun({ children: [new ColumnBreak()] }));
		}
		else if (text == '\b') {
			let block = blocks.get(a);
			let drawings = ctx.snapshot.drawings || {};
			let drawing = drawings[block?.blockId];
			let image = drawing && ctx.images.get(block.blockId);
			if (image) {
				let size = drawing.docTransform?.size || {};
				let width = Math.max(1, Math.round(size.width || 100));
				let height = Math.max(1, Math.round(size.height || 100));
				let floating = drawing.layoutType && drawing.layoutType != 0 ? {
					horizontalPosition: { offset: Math.round(px(drawing.docTransform?.positionH?.posOffset) * 9525) },
					verticalPosition: { offset: Math.round(px(drawing.docTransform?.positionV?.posOffset) * 9525) },
					wrap: { type: 1, side: 'bothSides' },
					behindDocument: !!drawing.behindDoc,
				} : undefined;
				push(new ImageRun({
					type: image.type,
					data: image.data,
					transformation: { width, height, rotation: drawing.docTransform?.angle || undefined },
					floating: floating as any,
					altText: drawing.description || drawing.title
						? { name: drawing.title || 'image', description: drawing.description || '', title: drawing.title || '' }
						: undefined,
				} as any));
			}
		}
		else if (text == '￼') {
			// A note reference without its note: nothing to point at
		}
		else {
			let clean = text.replace(CONTROL, '').replace(/[\v\f]/g, '');
			if (clean) {
				if (suggestion?.deleteExisting) {
					push(deleted(ctx, suggestion, clean, opts));
				}
				else if (suggestion?.existingInserted) {
					push(inserted(ctx, suggestion, clean, opts));
				}
				else {
					push(new TextRun({ ...opts, text: clean }));
				}
			}
		}

		// Ranges ending here
		for (let r of ranges) {
			if (r.endIndex + 1 != b) {
				continue;
			}
			if (r.rangeType == RANGE.COMMENT && ctx.commentIDs.has(r.rangeId)) {
				let id = ctx.commentIDs.get(r.rangeId)!;
				push(new CommentRangeEnd(id));
				push(new TextRun({ children: [new CommentReference(id)] }));
			}
			else if (r.properties?.afCitation) {
				push(rawXml(FIELD_END));
			}
			else if (open && open.range === r) {
				close();
			}
		}
	}
	close();
	// Revisions at the very end of the paragraph
	emitRevisionsAt(to);
	return out;
}

// The instruction of a citation field; docx-import.ts reads it back
export const CITATION_FIELD = 'ADDIN AHAFROG_CITATION';
// Around the bibliography's paragraphs, so a file Word saved still says
// which paragraphs are the bibliography
export const BIBLIOGRAPHY_BOOKMARK = 'AhaFrog_Bibliography';
const FIELD_END = '<w:r><w:fldChar w:fldCharType="end"/></w:r>';

/**
 * One element of raw WordprocessingML. fromXmlString hands back the parse's
 * root, a wrapper with no name that would be written as <undefined>, which
 * Word calls a corrupt file: the element is its child.
 */
function rawXml(xml: string) {
	return (ImportedXmlComponent.fromXmlString(xml) as any).root[0];
}

const xmlText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The runs opening a citation field, up to where its shown text starts */
function citationFieldStart(range: any) {
	let { itemKeys, libraryID, locators } = range.properties;
	let data = JSON.stringify({ itemKeys, libraryID, locators });
	return [
		'<w:r><w:fldChar w:fldCharType="begin"/></w:r>',
		`<w:r><w:instrText xml:space="preserve"> ${xmlText(CITATION_FIELD + ' ' + data)} </w:instrText></w:r>`,
		'<w:r><w:fldChar w:fldCharType="separate"/></w:r>',
	];
}

function bookmarkName(range: any) {
	let name = String(range.properties?.name || range.rangeId || 'bookmark');
	// Word: a letter first, then letters, digits and underscores, at most 40.
	// Not an underscore first: Word hides those bookmarks from the user
	let clean = name.replace(/[^\p{L}\p{N}_]/gu, '_');
	return (/^\p{L}/u.test(clean) ? clean : 'bm_' + clean).slice(0, 40);
}

function revisionDate(s: Suggestion) {
	let date = s.date ? new Date(s.date) : new Date();
	return (isNaN(date.getTime()) ? new Date() : date).toISOString();
}

function inserted(ctx: Ctx, s: Suggestion, text: string, opts: any) {
	return new InsertedTextRun({ ...opts, text, id: ctx.revisionID++, author: s.author || 'AhaFrog', date: revisionDate(s) });
}

function deleted(ctx: Ctx, s: Suggestion, text: string, opts: any) {
	return new DeletedTextRun({ ...opts, text, id: ctx.revisionID++, author: s.author || 'AhaFrog', date: revisionDate(s) });
}

/**
 * Word paragraphs and tables for [from, to) of a body.
 */
function blocksOf(ctx: Ctx, body: any, from = 0, to?: number): any[] {
	let stream: string = body.dataStream || '';
	to ??= stream.length;
	let paragraphs = new Map<number, any>((body.paragraphs || []).map((p: any) => [p.startIndex, p]));
	let out: any[] = [];
	let start = from;
	let i = from;
	while (i < to) {
		let c = stream[i];
		if (c == '\x1a') {
			let end = matchingEnd(stream, i, '\x1a', '\x0f');
			let table = (body.tables || []).find((t: any) => t.startIndex == i);
			let source = table && ctx.snapshot.tableSource?.[table.tableId];
			out.push(tableOf(ctx, body, i, end, source));
			i = end + 1;
			start = i;
			continue;
		}
		if (c == '\r') {
			let p = paragraphs.get(i) || {};
			let opts: any = { ...paragraphOptions(p.paragraphStyle), children: paragraphChildren(ctx, body, start, i, p.paragraphId) };
			if (ctx.bibliography && body === ctx.snapshot.body) {
				if (p.paragraphId == ctx.bibliography.first) {
					opts.children.unshift(rawXml(`<w:bookmarkStart w:id="90001" w:name="${BIBLIOGRAPHY_BOOKMARK}"/>`));
				}
				if (p.paragraphId == ctx.bibliography.last) {
					opts.children.push(rawXml('<w:bookmarkEnd w:id="90001"/>'));
				}
			}
			if (p.bullet) {
				let { reference, instance } = numberingFor(ctx, p.bullet);
				opts.numbering = { reference, instance, level: Math.min(8, p.bullet.nestingLevel || 0) };
				// The list's own indent, not the paragraph's
				delete opts.indent;
			}
			out.push(new Paragraph(opts));
			start = i + 1;
		}
		else if (c == '\n') {
			// A section break: the main body has one at the very end, a cell
			// one after its last paragraph. Text never sits before one
			start = i + 1;
		}
		i++;
	}
	return out;
}

/** Index of the token closing the one opened at `at`, nested ones skipped. */
function matchingEnd(stream: string, at: number, open: string, close: string) {
	let depth = 0;
	for (let i = at; i < stream.length; i++) {
		if (stream[i] == open) depth++;
		else if (stream[i] == close && --depth == 0) return i;
	}
	return stream.length - 1;
}

function tableOf(ctx: Ctx, body: any, from: number, to: number, source: any) {
	let stream: string = body.dataStream;
	let rows: any[] = [];
	let rowIndex = -1;
	let i = from + 1;
	let columnWidths = (source?.tableColumns || []).map((c: any) => Math.round(px(c.size?.width) * TWIPS));
	while (i < to) {
		let c = stream[i];
		if (c == '\x1b') {
			rowIndex++;
			rows.push([]);
			i++;
			continue;
		}
		if (c == '\x1c') {
			let end = matchingEnd(stream, i, '\x1c', '\x1d');
			let cellIndex = rows[rows.length - 1]?.length || 0;
			let cell = source?.tableRows?.[rowIndex]?.tableCells?.[cellIndex] || {};
			let children = blocksOf(ctx, body, i + 1, end);
			let opts: any = { children: children.length ? children : [new Paragraph({})] };
			if (cell.columnSpan > 1) opts.columnSpan = cell.columnSpan;
			if (cell.rowSpan > 1) opts.rowSpan = cell.rowSpan;
			let bg = hex6(cell.backgroundColor?.rgb);
			if (bg) opts.shading = { type: ShadingType.CLEAR, fill: bg, color: 'auto' };
			if (cell.vAlign == 3) opts.verticalAlign = VerticalAlignTable.CENTER;
			else if (cell.vAlign == 4) opts.verticalAlign = VerticalAlignTable.BOTTOM;
			let borders: any = {};
			for (let [from, to] of [['borderTop', 'top'], ['borderBottom', 'bottom'], ['borderLeft', 'left'], ['borderRight', 'right']]) {
				let b = cell[from];
				if (b) {
					borders[to] = {
						style: DASH_TO_BORDER[b.dashStyle] || BorderStyle.SINGLE,
						size: Math.max(2, Math.round(px(b.width) * 6)) || 4,
						color: hex6(b.color?.rgb) || 'auto',
					};
				}
			}
			if (Object.keys(borders).length) opts.borders = borders;
			if (columnWidths[cellIndex]) opts.width = { size: columnWidths[cellIndex], type: WidthType.DXA };
			rows[rows.length - 1]?.push(new TableCell(opts));
			i = end + 1;
			continue;
		}
		i++;
	}
	let tableRows = rows.map((cells, r) => {
		let row = source?.tableRows?.[r] || {};
		let opts: any = { children: cells.length ? cells : [new TableCell({ children: [new Paragraph({})] })] };
		if (row.trHeight?.hRule && px(row.trHeight.val)) {
			opts.height = { value: twips(row.trHeight.val), rule: row.trHeight.hRule == 2 ? HeightRule.EXACT : HeightRule.ATLEAST };
		}
		if (row.repeatHeaderRow) opts.tableHeader = true;
		if (row.cantSplit) opts.cantSplit = true;
		return new TableRow(opts);
	});
	let alignment = source?.align == 1 ? AlignmentType.CENTER : (source?.align == 2 ? AlignmentType.RIGHT : undefined);
	return new Table({
		rows: tableRows.length ? tableRows : [new TableRow({ children: [new TableCell({ children: [new Paragraph({})] })] })],
		columnWidths: columnWidths.length ? columnWidths : undefined,
		width: source?.size?.width ? { size: twips(source.size.width), type: WidthType.DXA } : undefined,
		alignment,
		indent: source?.indent && px(source.indent) ? { size: twips(source.indent), type: WidthType.DXA } : undefined,
	});
}

/** The bibliography's first and last paragraph, in document order */
function bibliographyBounds(body: any, bibliography?: { headingId?: string; entryIds?: string[] } | null) {
	if (!bibliography?.headingId) {
		return null;
	}
	let ids = new Set([bibliography.headingId, ...(bibliography.entryIds || [])]);
	let found = (body?.paragraphs || []).filter((p: any) => ids.has(p.paragraphId));
	return found.length ? { first: found[0].paragraphId, last: found[found.length - 1].paragraphId } : null;
}

/** A thread comment's time ('YYYY/MM/DD HH:mm'); now, if it cannot be read */
function dateOf(dT?: string) {
	let date = new Date(String(dT || '').replace(/\//g, '-').replace(' ', 'T'));
	return isNaN(date.getTime()) ? new Date() : date;
}

/** Thread comments of the document, from its resources. */
function commentsOf(snapshot: any) {
	let resource = (snapshot.resources || []).find((r: any) => r.name == 'DOC_UNIVER_THREAD_COMMENT_PLUGIN');
	if (!resource?.data) {
		return [];
	}
	try {
		let data = JSON.parse(resource.data);
		return (Object.values(data).flat() as any[]).filter(c => c && !c.parentId);
	}
	catch (e) {
		return [];
	}
}

function headerFooter(ctx: Ctx, part: any, Kind: any) {
	if (!part?.body) {
		return undefined;
	}
	let saved = ctx.snapshot.drawings;
	// The part's images live with the part
	ctx.snapshot.drawings = { ...(saved || {}), ...(part.drawings || {}) };
	try {
		let children = blocksOf(ctx, part.body);
		return new Kind({ children: children.length ? children : [new Paragraph({})] });
	}
	finally {
		ctx.snapshot.drawings = saved;
	}
}

/** Word's named styles, sized and spaced the way Univer draws them. */
function paragraphStyles(defaults: any) {
	let out: any[] = [];
	for (let [named, id] of Object.entries(NAMED_TO_STYLE)) {
		let ts = (NAMED_STYLE_MAP as any)[named] || {};
		let space = (NAMED_STYLE_SPACE_MAP as any)[named] || {};
		let name = id.replace(/(\D)(\d)/, '$1 $2');
		out.push({
			id,
			name,
			basedOn: 'Normal',
			next: 'Normal',
			quickFormat: true,
			run: { ...runOptions({ ...ts }), font: defaults.font },
			paragraph: {
				spacing: { before: twips(space.spaceAbove), after: twips(space.spaceBelow) },
				keepNext: /Heading/.test(id) || undefined,
				outlineLevel: /Heading(\d)/.test(id) ? Number(id.slice(-1)) - 1 : undefined,
			},
		});
	}
	return out;
}

/**
 * Build the .docx.
 *
 * @param suggestions - pending suggested edits by paragraph id, written as
 *     Word revisions (tracked insertions and deletions)
 */
export async function documentToDocx(snapshot: any, { suggestions, bibliography }: {
	suggestions?: Map<string, Suggestion[]>;
	bibliography?: { headingId?: string; entryIds?: string[] } | null;
} = {}): Promise<Uint8Array> {
	let body = snapshot.body || { dataStream: '\r\n' };
	let style = snapshot.documentStyle || {};
	let ctx: Ctx = {
		snapshot,
		images: await collectImages(snapshot),
		numbering: new Map(),
		numberingConfigs: [],
		comments: [],
		commentIDs: new Map(),
		footnotes: {},
		footnoteIDs: new Map(),
		bookmarks: new Set(),
		suggestions: suggestions || new Map(),
		revisionID: 1,
		bibliography: bibliographyBounds(snapshot.body, bibliography),
	};

	// Comments: one Word comment per thread, replies folded into it
	let comments = commentsOf(snapshot);
	comments.forEach((comment: any, i: number) => {
		ctx.commentIDs.set(comment.id, i);
		let lines = plainParagraphs(comment.text);
		for (let reply of comment.children || []) {
			lines.push(...plainParagraphs(reply.text).map(t => '↳ ' + t));
		}
		ctx.comments.push({
			id: i,
			author: comment.authorName || comment.personId || 'AhaFrog',
			date: dateOf(comment.dT),
			children: lines.map(t => new Paragraph({ children: [new TextRun(t)] })),
		});
	});
	// Footnotes: Word numbers them itself, in reference order
	let noteNumber = 1;
	for (let range of body.customRanges || []) {
		let noteId = range.properties?.noteId;
		let note = snapshot.notes?.[noteId];
		if ((range.rangeType == RANGE.FOOTNOTE || range.rangeType == RANGE.ENDNOTE) && note && !ctx.footnoteIDs.has(noteId)) {
			ctx.footnoteIDs.set(noteId, noteNumber);
			let children = blocksOf(ctx, note.body || { dataStream: '\r\n' });
			ctx.footnotes[noteNumber] = { children: children.length ? children : [new Paragraph({})] };
			noteNumber++;
		}
	}

	let children = blocksOf(ctx, body);
	if (!children.length) {
		children.push(new Paragraph({}));
	}

	let section = (body.sectionBreaks || [])[(body.sectionBreaks || []).length - 1] || {};
	let pageSize = style.pageSize || {};
	let landscape = style.pageOrient == 1;
	// Sizes too small to be a page are what an unlaid-out snapshot holds
	let width = pageSize.width > 300 ? pageSize.width : 793.7;
	let height = pageSize.height > 300 ? pageSize.height : 1122.5;
	let columns = section.columnProperties || style.columnProperties;
	let extras = extrasOf(snapshot);
	let headers: any = {};
	let footers: any = {};
	// Univer links headers and footers on the section, or on the document
	for (let key of ['defaultHeaderId', 'defaultFooterId', 'firstPageHeaderId', 'firstPageFooterId', 'evenPageHeaderId', 'evenPageFooterId', 'useFirstPageHeaderFooter', 'evenAndOddHeaders']) {
		if (section[key] && !style[key]) {
			style = { ...style, [key]: section[key] };
		}
	}
	let partOf = (map: any, id: string) => (id ? map?.[id] : null);
	let header = headerFooter(ctx, partOf(snapshot.headers, style.defaultHeaderId), Header);
	if (header) headers.default = header;
	let first = style.useFirstPageHeaderFooter ? headerFooter(ctx, partOf(snapshot.headers, style.firstPageHeaderId), Header) : null;
	if (first) headers.first = first;
	let even = style.evenAndOddHeaders ? headerFooter(ctx, partOf(snapshot.headers, style.evenPageHeaderId), Header) : null;
	if (even) headers.even = even;
	let footer = headerFooter(ctx, partOf(snapshot.footers, style.defaultFooterId), Footer);
	if (footer) footers.default = footer;
	let firstFooter = style.useFirstPageHeaderFooter ? headerFooter(ctx, partOf(snapshot.footers, style.firstPageFooterId), Footer) : null;
	if (firstFooter) footers.first = firstFooter;
	let evenFooter = style.evenAndOddHeaders ? headerFooter(ctx, partOf(snapshot.footers, style.evenPageFooterId), Footer) : null;
	if (evenFooter) footers.even = evenFooter;

	let defaultsTs = style.textStyle || {};
	let defaultSlots = fontSlots(defaultsTs.ff, defaultsTs.eastAsiaFontFamily);
	let defaultFont = defaultSlots?.ascii || 'Arial';
	let defaults = {
		// No East Asian default unless the document names one: Word then picks by script
		font: { ascii: defaultFont, hAnsi: defaultFont, eastAsia: fontNames(defaultsTs.ff).find(isEastAsianFontName) || defaultsTs.eastAsiaFontFamily || undefined },
		size: Math.round((defaultsTs.fs || 11) * 2),
	};
	let doc = new Document({
		creator: 'AhaFrog-Research',
		title: snapshot.title || '',
		evenAndOddHeaderAndFooters: !!style.evenAndOddHeaders,
		features: suggestions?.size ? { trackRevisions: true } : undefined,
		styles: {
			default: {
				document: {
					run: defaults,
					// What Univer draws for a paragraph that sets nothing: single
					// spacing, no space around it
					paragraph: { spacing: { before: 0, after: 0, line: 240, lineRule: LineRuleType.AUTO } },
				},
			},
			paragraphStyles: paragraphStyles(defaults),
			characterStyles: [{
				id: 'Hyperlink',
				name: 'Hyperlink',
				basedOn: 'DefaultParagraphFont',
				run: { color: '0563C1', underline: {} },
			}],
		},
		numbering: { config: ctx.numberingConfigs },
		comments: ctx.comments.length ? { children: ctx.comments } : undefined,
		footnotes: ctx.footnotes,
		sections: [{
			properties: {
				titlePage: !!style.useFirstPageHeaderFooter,
				page: {
					size: {
						width: Math.round(Math.min(width, height) * TWIPS),
						height: Math.round(Math.max(width, height) * TWIPS),
						orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
					},
					margin: {
						top: twips(style.marginTop ?? 72),
						bottom: twips(style.marginBottom ?? 72),
						left: twips(style.marginLeft ?? 90),
						right: twips(style.marginRight ?? 90),
						header: twips(style.marginHeader ?? 30),
						footer: twips(style.marginFooter ?? 30),
					},
					pageNumbers: style.pageNumberStart ? { start: style.pageNumberStart } : undefined,
				},
				column: columns?.length > 1 ? {
					count: columns.length,
					space: twips(columns[0].paddingEnd ?? 24),
					separate: section.columnSeparatorType == 2,
					equalWidth: true,
				} : undefined,
				lineNumbers: extras.lineNumbers ? {
					countBy: extras.lineNumbers.countBy || 1,
					restart: extras.lineNumbers.restart == 'newPage' ? LineNumberRestartFormat.NEW_PAGE
						: (extras.lineNumbers.restart == 'newSection' ? LineNumberRestartFormat.NEW_SECTION : LineNumberRestartFormat.CONTINUOUS),
				} : undefined,
			},
			headers,
			footers,
			children,
		}],
	});
	let blob = await Packer.toBlob(doc);
	return new Uint8Array(await blob.arrayBuffer());
}
