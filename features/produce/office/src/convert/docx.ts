// docx <-> Univer document snapshot.
//
// Import reads the package's XML directly (docx-import.ts) and export writes
// it with the `docx` library (docx-export.ts); between them they carry what
// this editor can show. A file the direct reader cannot make sense of falls
// back to mammoth, which maps Word styles to semantic HTML and keeps the
// text -- which is why an imported .docx is kept, never replaced. HTML (a
// note turned into a document) also comes in through the HTML path here.

import mammoth from 'mammoth/mammoth.browser';
import { docxToSnapshot } from './docx-import';

export { documentToDocx } from './docx-export';

const NAMED = { NORMAL: 1, TITLE: 2, SUBTITLE: 3, H1: 4, H2: 5, H3: 6, H4: 7, H5: 8 };
const TAG_TO_NAMED: Record<string, number> = {
	H1: NAMED.H1, H2: NAMED.H2, H3: NAMED.H3, H4: NAMED.H4, H5: NAMED.H5, H6: NAMED.H5,
};
// Univer horizontal align: 1 left, 2 center, 3 right, 4 justified
const ALIGN_TO_UNIVER: Record<string, number> = { left: 1, center: 2, right: 3, justify: 4 };

interface Para {
	text: string;
	runs: Array<{ st: number; ed: number; ts: Record<string, any> }>;
	named?: number;
	align?: number;
	bullet?: { listType: string; nestingLevel: number };
}

export function emptyDocument(id: string, title: string) {
	return buildDocument(id, title, [{ text: '', runs: [] }]);
}

function buildDocument(id: string, title: string, paras: Para[]) {
	let dataStream = '';
	let paragraphs: any[] = [];
	let textRuns: any[] = [];
	let listIDs: Record<string, string> = {};
	for (let p of paras) {
		let base = dataStream.length;
		dataStream += p.text.replace(/[\r\n]/g, ' ');
		for (let run of p.runs) {
			if (run.ed > run.st) {
				textRuns.push({ st: base + run.st, ed: base + run.ed, ts: run.ts });
			}
		}
		let paragraph: any = { startIndex: dataStream.length, paragraphStyle: {} };
		if (p.named) paragraph.paragraphStyle.namedStyleType = p.named;
		if (p.align) paragraph.paragraphStyle.horizontalAlign = p.align;
		if (p.bullet) {
			let listId = listIDs[p.bullet.listType] ||= p.bullet.listType.toLowerCase() + '-1';
			paragraph.bullet = { listType: p.bullet.listType, listId, nestingLevel: p.bullet.nestingLevel };
		}
		paragraphs.push(paragraph);
		dataStream += '\r';
	}
	dataStream += '\n';
	return {
		id,
		title,
		body: {
			dataStream,
			textRuns,
			paragraphs,
			sectionBreaks: [{ startIndex: dataStream.length - 1 }],
			customBlocks: [],
		},
		documentStyle: {
			// Pages, like Word: TRADITIONAL lays the text on A4 sheets.
			// Unset, Univer uses its web-page flavour -- one white sheet with
			// no edges, which did not read as a document at all.
			documentFlavor: 1, // DocumentFlavor.TRADITIONAL
			pageSize: { width: 793.7, height: 1122.5 },
			marginTop: 72, marginBottom: 72, marginLeft: 90, marginRight: 90,
		},
	};
}

/** Inline formatting of one element, merged onto what it inherits. */
function inlineStyle(el: Element, inherited: Record<string, any>) {
	let ts = { ...inherited };
	let tag = el.tagName;
	if (tag == 'STRONG' || tag == 'B') ts.bl = 1;
	if (tag == 'EM' || tag == 'I') ts.it = 1;
	if (tag == 'U') ts.ul = { s: 1 };
	if (tag == 'S' || tag == 'DEL' || tag == 'STRIKE') ts.st = { s: 1 };
	if (tag == 'SUP') ts.va = 3;
	if (tag == 'SUB') ts.va = 2;
	if (tag == 'CODE') ts.ff = 'Menlo';
	if (tag == 'A') ts.cl = { rgb: '#2b6a9b' };
	return ts;
}

function collectRuns(node: Node, ts: Record<string, any>, para: Para) {
	if (node.nodeType == Node.TEXT_NODE) {
		let text = (node.textContent || '').replace(/\s+/g, ' ');
		if (!text) return;
		let st = para.text.length;
		para.text += text;
		if (Object.keys(ts).length) {
			para.runs.push({ st, ed: para.text.length, ts });
		}
		return;
	}
	if (node.nodeType != Node.ELEMENT_NODE) return;
	let el = node as Element;
	if (el.tagName == 'BR') {
		para.text += ' ';
		return;
	}
	let next = inlineStyle(el, ts);
	for (let child of Array.from(el.childNodes)) {
		collectRuns(child, next, para);
	}
}

function htmlToParas(html: string): Para[] {
	let doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
	let out: Para[] = [];
	let walk = (el: Element, depth: number) => {
		for (let child of Array.from(el.children)) {
			let tag = child.tagName;
			if (tag == 'UL' || tag == 'OL') {
				for (let li of Array.from(child.children)) {
					if (li.tagName != 'LI') continue;
					let para: Para = {
						text: '', runs: [],
						bullet: { listType: tag == 'OL' ? 'ORDER_LIST' : 'BULLET_LIST', nestingLevel: depth },
					};
					// Text of the item itself; nested lists become their own paragraphs
					for (let n of Array.from(li.childNodes)) {
						if (n.nodeType == Node.ELEMENT_NODE && ['UL', 'OL'].includes((n as Element).tagName)) continue;
						collectRuns(n, {}, para);
					}
					para.text = para.text.trim() ? para.text : para.text;
					out.push(para);
					walk(li, depth + 1);
				}
				continue;
			}
			if (tag == 'TABLE') {
				for (let tr of Array.from(child.querySelectorAll('tr'))) {
					let para: Para = { text: '', runs: [] };
					Array.from(tr.children).forEach((cell, i) => {
						if (i) para.text += '\t';
						collectRuns(cell, {}, para);
					});
					out.push(para);
				}
				continue;
			}
			if (['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'LI'].includes(tag)) {
				let para: Para = { text: '', runs: [], named: TAG_TO_NAMED[tag] };
				let align = (child as HTMLElement).style?.textAlign;
				if (align && ALIGN_TO_UNIVER[align]) para.align = ALIGN_TO_UNIVER[align];
				collectRuns(child, tag == 'PRE' ? { ff: 'Menlo' } : {}, para);
				out.push(para);
				continue;
			}
			walk(child, depth);
		}
	};
	walk(doc.body, 0);
	return out.length ? out : [{ text: '', runs: [] }];
}

export async function docxToDocument(bytes: Uint8Array, id: string, title: string) {
	try {
		return { snapshot: await docxToSnapshot(bytes, id, title), warnings: 0 };
	}
	catch (e) {
		// Not something the direct reader understands: its text, at least
	}
	let arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
	let result = await mammoth.convertToHtml({ arrayBuffer }, {
		// Images are not carried yet; leave a visible marker rather than a gap
		convertImage: mammoth.images.imgElement(async () => ({ src: '', alt: '[image]' })),
	});
	return { snapshot: buildDocument(id, title, htmlToParas(result.value)), warnings: result.messages.length };
}

/** Also used to turn a note's HTML into a document. */
export function htmlToDocument(html: string, id: string, title: string) {
	return buildDocument(id, title, htmlToParas(html));
}
