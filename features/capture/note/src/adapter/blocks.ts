// Pure HTML-node <-> block-descriptor mapping. No engine imports, so this is
// Node-testable via linkedom. Inline content is carried as a delta array in
// props.delta (via the inline pipeline); raw passthrough keeps props.html.

import { htmlToDelta, deltaToHtml } from './inline.ts';

export interface Descriptor {
	flavour: string;
	props: Record<string, any>;
	children: Descriptor[];
}

const HEADING: Record<string, string> = {
	H1: 'h1', H2: 'h2', H3: 'h3', H4: 'h4', H5: 'h5', H6: 'h6',
};

// Inline content: what a paragraph is made of, never a block on its own
const INLINE = new Set(['A', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'INS', 'SPAN',
	'CODE', 'SUB', 'SUP', 'BR', 'FONT', 'MARK', 'SMALL', 'BIG', 'ABBR', 'CITE', 'Q', 'KBD', 'VAR', 'TT']);

export function htmlToDescriptors(root: Element): Descriptor[] {
	let out: Descriptor[] = [];
	// Text and inline elements straight under the note, with no <p> around
	// them -- what Zotero's translators write ("<h2>Other</h2>\n51 pages, 17
	// figures"), and what older notes are full of. Walking only the element
	// children dropped them, so such a note opened all but empty. A run of
	// them becomes one paragraph, as Zotero's own editor makes it
	let run: Node[] = [];
	let flush = () => {
		if (!run.length) {
			return;
		}
		let p = root.ownerDocument.createElement('p');
		for (let node of run) {
			let copy = node.cloneNode(true);
			// Source formatting, not content: HTML collapses these newlines
			if (copy.nodeType === 3) {
				copy.nodeValue = (copy.nodeValue || '').replace(/\s+/g, ' ');
			}
			p.appendChild(copy);
		}
		run = [];
		if (p.firstChild?.nodeType === 3) {
			p.firstChild.nodeValue = (p.firstChild.nodeValue || '').trimStart();
		}
		if (p.lastChild?.nodeType === 3) {
			p.lastChild.nodeValue = (p.lastChild.nodeValue || '').trimEnd();
		}
		// A line break at either end is the gap between blocks, not content
		while (p.firstChild?.nodeName === 'BR') {
			p.firstChild.remove();
		}
		while (p.lastChild?.nodeName === 'BR') {
			p.lastChild.remove();
		}
		if ((p.textContent || '').trim()) {
			out.push({ flavour: 'affine:paragraph', props: { type: 'text', delta: htmlToDelta(p) }, children: [] });
		}
	};
	for (let node of Array.from(root.childNodes)) {
		if (node.nodeType === 3 || (node.nodeType === 1 && INLINE.has((node as Element).tagName.toUpperCase()))) {
			run.push(node);
			continue;
		}
		flush();
		if (node.nodeType !== 1) {
			continue;
		}
		let d = elementToDescriptor(node as Element);
		if (d) {
			out.push(...(Array.isArray(d) ? d : [d]));
		}
	}
	flush();
	return out;
}

function elementToDescriptor(el: Element): Descriptor | Descriptor[] | null {
	let tag = el.tagName.toUpperCase();
	if (tag === 'P') {
		let img = soleImageChild(el);
		if (img) {
			return imageDescriptor(img, 'p');
		}
		return { flavour: 'affine:paragraph', props: { type: 'text', delta: htmlToDelta(el) }, children: [] };
	}
	if (tag in HEADING) {
		return { flavour: 'affine:paragraph', props: { type: HEADING[tag], delta: htmlToDelta(el) }, children: [] };
	}
	if (tag === 'BLOCKQUOTE') {
		// A quote of several paragraphs is several quote paragraphs: read as
		// one run, "<p>one</p><p>two</p>" became "onetwo"
		if (hasBlockChild(el)) {
			return htmlToDescriptors(el).map(d => (d.flavour === 'affine:paragraph' && !d.props.raw && d.props.type === 'text'
				? { ...d, props: { ...d.props, type: 'quote' } }
				: d));
		}
		return { flavour: 'affine:paragraph', props: { type: 'quote', delta: htmlToDelta(el) }, children: [] };
	}
	if (tag === 'IMG') {
		return imageDescriptor(el, null);
	}
	if (tag === 'FIGURE') {
		let figure = captionedImage(el);
		if (figure) {
			return imageDescriptor(figure.img, null, figure.caption);
		}
	}
	if (tag === 'HR') {
		return { flavour: 'affine:divider', props: {}, children: [] };
	}
	if (tag === 'PRE') {
		// Block math: <pre class="math">$$..$$</pre>. Keep the $$-delimited text.
		if (el.classList.contains('math')) {
			return { flavour: 'affine:latex', props: { text: el.textContent || '' }, children: [] };
		}
		let code = el.querySelector('code');
		return { flavour: 'affine:code', props: { text: (code || el).textContent || '' }, children: [] };
	}
	if (tag === 'UL' || tag === 'OL') {
		let listType = tag === 'UL' ? 'bulleted' : 'numbered';
		return Array.from(el.children)
			.filter(li => li.tagName.toUpperCase() === 'LI')
			.map(li => listItemDescriptor(li, listType));
	}
	// Unknown -- preserve raw so nothing is silently dropped (B7 formalizes)
	return { flavour: 'affine:paragraph', props: { type: 'text', html: el.outerHTML, raw: true }, children: [] };
}

// An <img> that is the only meaningful child of a <p> (Zotero wraps embedded
// images this way). Returns the img element or null.
function soleImageChild(p: Element): Element | null {
	if (p.children.length !== 1) {
		return null;
	}
	let only = p.children[0];
	if (only.tagName.toUpperCase() !== 'IMG') {
		return null;
	}
	return (p.textContent || '').trim() === '' ? only : null;
}

// <figure><img/><figcaption>...</figcaption></figure>: one image and at most
// its caption. Anything else in the figure stays raw HTML, kept whole.
function captionedImage(figure: Element): { img: Element; caption: string } | null {
	let imgs: Element[] = [];
	let caption = '';
	for (let child of Array.from(figure.children)) {
		let tag = child.tagName.toUpperCase();
		if (tag === 'IMG') {
			imgs.push(child);
		}
		else if (tag === 'FIGCAPTION' && !caption) {
			caption = (child.textContent || '').replace(/\s+/g, ' ').trim();
		}
		else {
			return null;
		}
	}
	let loose = Array.from(figure.childNodes).some(n => n.nodeType === 3 && (n.nodeValue || '').trim());
	return imgs.length === 1 && !loose ? { img: imgs[0], caption } : null;
}

// Capture every img attribute in source order so data-attachment-key,
// data-annotation, width/height all survive byte-for-byte. wrap='p' re-wraps
// on export; a caption makes it a <figure>.
function imageDescriptor(img: Element, wrap: 'p' | null, caption = ''): Descriptor {
	let attrs = img.getAttributeNames().map(name => [name, img.getAttribute(name) || '']);
	return { flavour: 'affine:image', props: { attrs, wrap, caption }, children: [] };
}

// What a list item or a quote may hold besides inline content
const BLOCK_CHILD = new Set(['P', 'DIV', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
	'TABLE', 'HR', 'IMG', 'FIGURE']);

function hasBlockChild(el: Element): boolean {
	return Array.from(el.children).some(c => BLOCK_CHILD.has(c.tagName.toUpperCase()));
}

// The item's own checkbox, not one in a list nested under it: a todo sub-list
// made its parent a todo too
function ownCheckbox(li: Element): Element | null {
	return Array.from(li.children).find(c => c.tagName.toUpperCase() === 'INPUT'
		&& (c.getAttribute('type') || '').toLowerCase() === 'checkbox') || null;
}

/**
 * A list item, with what is nested in it as children: its own text first,
 * then the sub-list or further paragraphs. Read as one run of text, a nested
 * list's items were glued onto their parent's ("A<ul><li>B</li></ul>" -> "AB")
 * and the outline was gone.
 */
function listItemDescriptor(li: Element, listType: string): Descriptor {
	let box = ownCheckbox(li);
	let clone = li.cloneNode(true) as Element;
	let cloneBox = ownCheckbox(clone);
	if (cloneBox) {
		cloneBox.remove();
	}
	let delta: any[];
	let children: Descriptor[] = [];
	if (hasBlockChild(clone)) {
		let parts = htmlToDescriptors(clone);
		let first = parts[0];
		if (first && first.flavour === 'affine:paragraph' && !first.props.raw && first.props.type === 'text') {
			delta = first.props.delta || [];
			children = parts.slice(1);
		}
		else {
			delta = [];
			children = parts;
		}
	}
	else {
		delta = htmlToDelta(clone);
	}
	return {
		flavour: 'affine:list',
		props: {
			type: box ? 'todo' : listType,
			checked: !!(box && box.hasAttribute('checked')),
			delta,
		},
		children,
	};
}

// --- Image records ---------------------------------------------------------
//
// A native affine:image block's model carries sourceId, width and height --
// not data-attachment-key, not data-annotation, not the original width="600".
// Zotero's note HTML is the contract with the rest of the app (sync, export,
// the legacy editor all read it), so export has to reproduce the source tag
// exactly. The tag's attributes are therefore recorded against the block id
// when the image is imported, and read back when it is exported.

export interface ImageRecord {
	attrs: [string, string][];
	wrap: 'p' | null;
	// The text under the image ("Fig. 3: ..."), written as its <figcaption>
	caption?: string;
}

/** Everything about the source tag worth keeping, from an image descriptor. */
export function imageRecordFrom(d: Descriptor): ImageRecord {
	// Array.from, not .map: the DOM hands back a live array-like whose type
	// survives .map() and does not serialize as a JSON array
	return {
		attrs: Array.from(d.props.attrs || [],
			([n, v]: [string, string]) => [n, v] as [string, string]),
		wrap: d.props.wrap ?? null,
		caption: d.props.caption || '',
	};
}

/** The inverse: a record becomes a descriptor the HTML serializer understands. */
export function descriptorFromImageRecord(record: ImageRecord): Descriptor {
	return {
		flavour: 'affine:image',
		props: { attrs: record.attrs || [], wrap: record.wrap ?? null, caption: record.caption || '' },
		children: [],
	};
}

/**
 * Records live in the ydoc meta map, whose values must be plain data, so they
 * travel as JSON keyed by block id.
 */
export function serializeImageRecords(records: Record<string, ImageRecord>): string {
	return JSON.stringify(records || {});
}

/**
 * Never throws: a note whose records are unreadable should lose its image
 * attributes, not fail to open. The raw side-channel still holds the original
 * HTML in that case.
 */
export function parseImageRecords(value: unknown): Record<string, ImageRecord> {
	if (typeof value !== 'string' || !value) {
		return {};
	}
	try {
		let parsed = JSON.parse(value);
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
			return {};
		}
		return parsed as Record<string, ImageRecord>;
	}
	catch (e) {
		return {};
	}
}

/**
 * What the host must fetch to turn this record into a real image, or null when
 * there is nothing to fetch.
 *
 * Zotero embeds an image as `data-attachment-key`; an AI main figure arrives as
 * a relative `figures/KEY-fN.png` src. A `data:` URL already carries its bytes.
 * An external URL is deliberately *not* fetched -- the host has no business
 * reaching the network on the note's behalf.
 */
export function imageRequestFrom(record: ImageRecord | null): any {
	if (!record) {
		return null;
	}
	let attrs = new Map<string, string>(record.attrs || []);
	let key = attrs.get('data-attachment-key');
	if (key) {
		return { attachmentKey: key };
	}
	let src = attrs.get('src') || '';
	let figure = /^figures\/([A-Z0-9]+)-(f\d+)\.png$/i.exec(src);
	if (figure) {
		return { figure: { itemKey: figure[1], figureId: figure[2] } };
	}
	return null;
}

/**
 * Bytes carried by the record itself (a `data:` URL), or null.
 */
export function inlineDataFrom(record: ImageRecord | null): { mimeType: string; base64: string } | null {
	if (!record) {
		return null;
	}
	let attrs = new Map<string, string>(record.attrs || []);
	let match = /^data:([^;,]+);base64,(.*)$/.exec(attrs.get('src') || '');
	return match ? { mimeType: match[1], base64: match[2] } : null;
}

// A human-readable stand-in for a block the engine can't render natively.
// The raw HTML round-trips regardless (see index.ts's raw side-channel), but
// an empty placeholder made a note with a figure or a table look like blank
// space -- the content was intact and invisible, which reads as data loss.
export function placeholderLabel(d: Descriptor): string {
	if (d.flavour === 'affine:image') {
		let attrs = new Map<string, string>(d.props.attrs || []);
		let alt = String(d.props.caption || '').trim() || (attrs.get('alt') || '').trim();
		return alt ? `🖼 Image — ${alt}` : '🖼 Image';
	}
	let html = String(d.props.html || '');
	let tag = /^<\s*([a-z0-9-]+)/i.exec(html)?.[1]?.toLowerCase();
	if (tag === 'table') {
		let rows = (html.match(/<tr\b/gi) || []).length;
		let firstRow = /<tr\b[^>]*>([\s\S]*?)<\/tr>/i.exec(html)?.[1] || '';
		let cols = (firstRow.match(/<t[hd]\b/gi) || []).length;
		return rows && cols ? `▦ Table — ${rows} × ${cols}` : '▦ Table';
	}
	return tag ? `⧉ ${tag}` : '⧉ Embedded content';
}

export function isList(d: Descriptor): boolean {
	return d.flavour === 'affine:list';
}

// Wrapper element for a list descriptor -- numbered -> ol, else ul (todo and
// bulleted both live in a <ul>). Used to run-merge adjacent items.
export function listWrapperTag(d: Descriptor): 'ol' | 'ul' {
	return d.props.type === 'numbered' ? 'ol' : 'ul';
}

// childrenHtml: what is nested under the item, already serialized
export function listItemHtml(d: Descriptor, childrenHtml = ''): string {
	let inner = deltaToHtml(d.props.delta || []) + childrenHtml;
	return d.props.type === 'todo'
		? `<li><input type="checkbox"${d.props.checked ? ' checked' : ''}/>${inner}</li>`
		: `<li>${inner}</li>`;
}

/**
 * A table made in the editor, as note HTML. The engine keeps rows, columns
 * and cells as maps keyed by id, ordered by each one's `order` key; cells are
 * given here as deltas, keyed `rowId:columnId`. Without this a table inserted
 * from the slash menu was on screen and in no saved copy of the note.
 */
export function tableHtml(table: {
	rows: Record<string, { rowId: string; order: string }>;
	columns: Record<string, { columnId: string; order: string }>;
	cells: Record<string, any[]>;
}): string {
	// Fractional-index keys: compared as plain strings, not by locale
	let byOrder = (a: { order: string }, b: { order: string }) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0);
	let rows = Object.values(table.rows || {}).sort(byOrder);
	let columns = Object.values(table.columns || {}).sort(byOrder);
	let body = rows.map(row => '<tr>' + columns
		.map(col => `<td>${deltaToHtml(table.cells?.[`${row.rowId}:${col.columnId}`] || [])}</td>`)
		.join('') + '</tr>').join('');
	return `<table><tbody>${body}</tbody></table>`;
}

export function descriptorToHtml(d: Descriptor): string {
	switch (d.flavour) {
		case 'affine:divider':
			return '<hr>';
		case 'affine:image': {
			let attrs = (d.props.attrs || [])
				.map(([n, v]: [string, string]) => `${n}="${escapeAttr(v)}"`)
				.join(' ');
			let img = `<img ${attrs}/>`;
			let caption = String(d.props.caption || '').trim();
			if (caption) {
				return `<figure>${img}<figcaption>${escapeHtml(caption)}</figcaption></figure>`;
			}
			return d.props.wrap === 'p' ? `<p>${img}</p>` : img;
		}
		case 'affine:code':
			return `<pre><code>${escapeHtml(d.props.text || '')}</code></pre>`;
		case 'affine:latex':
			return `<pre class="math">${escapeHtml(d.props.text || '')}</pre>`;
		case 'affine:list': {
			let inner = deltaToHtml(d.props.delta || []);
			let li = d.props.type === 'todo'
				? `<li><input type="checkbox"${d.props.checked ? ' checked' : ''}/>${inner}</li>`
				: `<li>${inner}</li>`;
			return d.props.type === 'numbered' ? `<ol>${li}</ol>` : `<ul>${li}</ul>`;
		}
		case 'affine:paragraph':
		default: {
			if (d.props.raw) {
				return d.props.html || '';
			}
			let inner = deltaToHtml(d.props.delta || []);
			let t = d.props.type;
			if (t && t[0] === 'h' && t.length === 2) {
				return `<${t}>${inner}</${t}>`;
			}
			if (t === 'quote') {
				return `<blockquote>${inner}</blockquote>`;
			}
			return `<p>${inner}</p>`;
		}
	}
}

function escapeHtml(s: string): string {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(s: string): string {
	return escapeHtml(s).replace(/"/g, '&quot;');
}
