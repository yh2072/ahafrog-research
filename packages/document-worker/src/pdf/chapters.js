// What a book's chapters can be read from, and the cut that makes one chapter
// its own PDF. The decisions -- which outline level is a chapter, which page
// opens one -- are made by the caller (Zotero.ChapterSplit); this only reports
// what the file says.

import { PDFAssembler } from './pdfassembler.js';
import { resolveDestination } from './structure/util.js';

// Lines kept from the top of each page for heading detection. A chapter
// opener says what it is in its first few lines; the rest is body text.
const HEAD_LINES = 4;

async function catalogPageLabels(pdfDocument) {
	try {
		let labels = await pdfDocument.pdfManager.ensureCatalog('pageLabels');
		return Array.isArray(labels) ? labels : null;
	}
	catch {
		return null;
	}
}

/**
 * The PDF's own bookmarks with each entry's page index, and the page count.
 *
 * Unlike structure/outline/outline.js getNativeOutline(), a single root that
 * wraps everything (the book's title as the one top bookmark) is kept: whether
 * that root is a chapter or a wrapper is the caller's call.
 *
 * @return {Promise<Object>} { pageCount, pageLabels, outline: [{ title, pageIndex, items }] }
 */
export async function getOutline(pdfDocument) {
	let items = null;
	try {
		items = await pdfDocument.pdfManager.ensureCatalog('documentOutline');
	}
	catch {
		items = null;
	}

	async function transform(list) {
		let out = [];
		for (let item of list || []) {
			let pageIndex = null;
			if (item.dest) {
				let position = await resolveDestination(pdfDocument, item.dest);
				if (position && Number.isInteger(position.pageIndex)) {
					pageIndex = position.pageIndex;
				}
			}
			out.push({
				title: String(item.title || '').trim(),
				pageIndex,
				items: await transform(item.items),
			});
		}
		return out;
	}

	return {
		pageCount: pdfDocument.numPages,
		pageLabels: await catalogPageLabels(pdfDocument),
		outline: await transform(items),
	};
}

/**
 * The first lines of every page, top first, with their font size, and the
 * page's typical (median) body font size -- what a heading page is told apart by.
 *
 * @param {Function} getChars - pageIndex => Promise<char[]>
 * @return {Promise<Object>} { pageCount, pageLabels, pages: [{ lines: [{ text, fontSize }], bodyFontSize }] }
 */
export async function getPageHeads(pdfDocument, getChars) {
	let pages = [];
	for (let pageIndex = 0; pageIndex < pdfDocument.numPages; pageIndex++) {
		let chars = [];
		try {
			chars = await getChars(pageIndex);
		}
		catch {
			chars = [];
		}
		let lines = [];
		let line = null;
		let sizes = [];
		for (let char of chars) {
			if (char.ignorable) {
				continue;
			}
			if (!line) {
				line = { text: '', fontSize: 0, top: -Infinity };
			}
			line.text += char.c;
			if (char.spaceAfter) {
				line.text += ' ';
			}
			line.fontSize = Math.max(line.fontSize, char.fontSize || 0);
			line.top = Math.max(line.top, char.rect ? char.rect[3] : -Infinity);
			sizes.push(char.fontSize || 0);
			if (char.lineBreakAfter) {
				lines.push(line);
				line = null;
			}
		}
		if (line) {
			lines.push(line);
		}
		lines = lines
			.map(l => ({ text: l.text.replace(/\s+/g, ' ').trim(), fontSize: Math.round(l.fontSize * 10) / 10, top: l.top }))
			.filter(l => l.text)
			// PDF space: y grows upwards, so the top of the page is the largest y
			.sort((a, b) => b.top - a.top)
			.slice(0, HEAD_LINES)
			.map(({ text, fontSize }) => ({ text, fontSize }));
		sizes.sort((a, b) => a - b);
		let bodyFontSize = sizes.length ? Math.round(sizes[Math.floor(sizes.length / 2)] * 10) / 10 : 0;
		pages.push({ lines, bodyFontSize });
	}
	return {
		pageCount: pdfDocument.numPages,
		pageLabels: await catalogPageLabels(pdfDocument),
		pages,
	};
}

/**
 * A new PDF holding only the given pages, in their original order.
 *
 * The book's bookmarks are dropped: they point at pages the chapter no longer
 * has, and a chapter that opens with the whole book's table of contents in its
 * sidebar is worse than one with none.
 *
 * @param {ArrayBuffer} buf
 * @param {Integer[]} pageIndexes - pages to keep
 * @return {Promise<ArrayBuffer>}
 */
export async function extractPages(buf, pageIndexes, password, regeneratePageLabels) {
	let pdf = new PDFAssembler();
	await pdf.init(buf, password);
	let structure = await pdf.getPDFStructure();
	let kids = structure['/Root']['/Pages']['/Kids'];
	let keep = new Set(pageIndexes.filter(i => Number.isInteger(i) && i >= 0 && i < kids.length));
	if (!keep.size) {
		throw new Error('At least one page must remain');
	}
	// Highest first, so each splice leaves the indexes still to go untouched
	let remove = [];
	for (let i = kids.length - 1; i >= 0; i--) {
		if (!keep.has(i)) {
			remove.push(i);
		}
	}
	if (structure['/Root']['/PageLabels']) {
		regeneratePageLabels(structure, remove);
	}
	let removed = [];
	for (let i of remove) {
		removed.push(kids[i]);
		kids.splice(i, 1);
	}
	delete structure['/Root']['/Outlines'];
	if (structure['/Root']['/PageMode'] === '/UseOutlines') {
		delete structure['/Root']['/PageMode'];
	}
	if (removed.length) {
		replaceRefs(structure, new Set(removed), kids[0]);
	}
	return pdf.assemblePdf('ArrayBuffer');
}

// index.js replaceReferences() with a Set: a chapter of a long book removes
// hundreds of pages, and a list lookup at every node of the file adds up
function replaceRefs(node, refs, ref, visited = new Set()) {
	if (!node || typeof node !== 'object' || visited.has(node)) {
		return;
	}
	visited.add(node);
	for (let key of Array.isArray(node) ? node.keys() : Object.keys(node)) {
		let child = node[key];
		if (refs.has(child)) {
			node[key] = ref;
		}
		else if (child && typeof child === 'object') {
			replaceRefs(child, refs, ref, visited);
		}
	}
}
