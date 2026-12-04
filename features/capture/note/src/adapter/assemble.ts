// Pure note <-> descriptor assembly. No engine imports, so it is Node-testable.
// parseNoteHtml unwraps the Zotero container and parses blocks; assembleNoteHtml
// serializes descriptors (run-merging adjacent list items) and re-wraps.

import {
	htmlToDescriptors, descriptorToHtml, isList, listWrapperTag, listItemHtml,
	type Descriptor,
} from './blocks.ts';
import { unwrapDocument, wrapDocument, type DocMeta } from './document.ts';

export function parseNoteHtml(html: string, doc?: Document): { descriptors: Descriptor[]; meta: DocMeta } {
	let d = doc || (typeof document !== 'undefined' ? document : null);
	if (!d) {
		throw new Error('parseNoteHtml needs a document');
	}
	let { inner, meta } = unwrapDocument(html, d);
	let root = d.createElement('div');
	root.innerHTML = inner;
	return { descriptors: htmlToDescriptors(root), meta };
}

export function assembleNoteHtml(descriptors: Descriptor[], meta: DocMeta): string {
	return wrapDocument(assembleBlocks(descriptors), meta);
}

// Children go inside their list item, or straight after any other block: an
// indented paragraph has no HTML of its own, but its text must not vanish
function assembleBlocks(descriptors: Descriptor[]): string {
	let html = '';
	let i = 0;
	while (i < descriptors.length) {
		let d = descriptors[i];
		if (isList(d)) {
			let tag = listWrapperTag(d);
			let items = '';
			// Coalesce a run of same-wrapper list items into one <ul>/<ol>.
			while (i < descriptors.length && isList(descriptors[i]) && listWrapperTag(descriptors[i]) === tag) {
				items += listItemHtml(descriptors[i], assembleBlocks(descriptors[i].children || []));
				i++;
			}
			html += `<${tag}>${items}</${tag}>`;
			continue;
		}
		html += descriptorToHtml(d) + assembleBlocks(d.children || []);
		i++;
	}
	return html;
}
