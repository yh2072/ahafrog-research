// Adapter public surface: HTML <-> live engine store binding, plus fingerprint.
//
// Native blocks (paragraph/heading/quote, list, code, divider, latex) map to
// real engine blocks so they are natively editable. Non-native segments
// (images, tables, unknown raw HTML) are preserved via a raw-HTML side-channel
// in the ydoc meta, keyed by placeholder block id, so they round-trip losslessly
// and keep their document position. Native image editing is a later step.
//
// This module touches the engine; it is exercised by the in-Zotero smoke tests,
// not the pure Node golden suite (which imports blocks/inline/document/assemble).
import { Text } from '@blocksuite/store';

import { parseNoteHtml, assembleNoteHtml } from './assemble.ts';
import {
	descriptorToHtml, placeholderLabel, imageRecordFrom, descriptorFromImageRecord,
	serializeImageRecords, parseImageRecords, tableHtml,
	type Descriptor, type ImageRecord,
} from './blocks.ts';
import { htmlToDelta, type Delta } from './inline.ts';
import { fingerprintHtml, decideSource } from './fingerprint.ts';
import type { DocMeta } from './document.ts';

export { fingerprintHtml, decideSource };

// Parse an inline HTML fragment (e.g. a citation span) into engine deltas so
// the host can insert it at the cursor.
export function fragmentToDeltas(html: string): Delta[] {
	let root = document.createElement('div');
	root.innerHTML = html || '';
	return htmlToDelta(root);
}

const NATIVE = new Set(['affine:paragraph', 'affine:list', 'affine:code', 'affine:divider', 'affine:latex']);

function meta(store: any) {
	return store.spaceDoc.getMap('ahafrog-note-meta');
}

function noteBlock(store: any): any {
	let notes = store.getModelsByFlavour('affine:note');
	if (notes.length) {
		return notes[notes.length - 1];
	}
	return store.getBlock(store.addBlock('affine:note', {}, store.root.id));
}

export function importHtml(store: any, html: string): void {
	let { descriptors, meta: docMeta } = parseNoteHtml(html, document);
	let m = meta(store);
	m.set('citationItems', docMeta.citationItems);
	m.set('schemaVersion', docMeta.schemaVersion);
	// JSON, not the array itself: ydoc map values must be plain data
	m.set('containerAttrs', docMeta.attrs ? JSON.stringify(docMeta.attrs) : null);
	let raw: Record<string, string> = {};
	let images: Record<string, ImageRecord> = {};

	let note = noteBlock(store);
	// Clear the default empty paragraph createDefaultDoc seeds.
	for (let child of [...(note.children || [])]) {
		store.deleteBlock(child);
	}

	for (let d of descriptors) {
		addDescriptorBlock(store, note.id, d, raw, images);
	}
	m.set('raw', raw);
	m.set('imageRecords', serializeImageRecords(images));
}

// Add one descriptor as a real engine block under parentId -- and what is
// nested in it (a sub-list) under that block; non-native blocks become a
// placeholder paragraph whose raw HTML is stashed in `raw`. noteId is where a
// child goes when the engine will not nest it.
function addDescriptorBlock(store: any, parentId: string, d: Descriptor, raw: Record<string, string>, images?: Record<string, ImageRecord>, noteId = parentId): void {
	let add = (flavour: string, props: any) => {
		try {
			return store.addBlock(flavour, props, parentId);
		}
		catch (e) {
			if (parentId === noteId) {
				throw e;
			}
			// Not allowed at this depth: kept, one level out, rather than lost
			return store.addBlock(flavour, props, noteId);
		}
	};
	let id: string;
	if (d.flavour === 'affine:paragraph' && !d.props.raw) {
		id = add('affine:paragraph', { type: d.props.type || 'text', text: new Text(d.props.delta || []) });
	}
	else if (d.flavour === 'affine:list') {
		id = add('affine:list', {
			type: d.props.type || 'bulleted',
			checked: !!d.props.checked,
			text: new Text(d.props.delta || []),
		});
	}
	else if (d.flavour === 'affine:code') {
		id = add('affine:code', { text: new Text(d.props.text || '') });
	}
	else if (d.flavour === 'affine:divider') {
		id = add('affine:divider', {});
	}
	else if (d.flavour === 'affine:latex') {
		id = add('affine:latex', { latex: stripDollars(d.props.text || '') });
	}
	else {
		// Non-native (image / table / raw): labelled placeholder block + raw HTML
		// in meta. The label is what the reader sees; export takes the raw HTML
		// from the side-channel regardless, so editing it changes nothing
		id = add('affine:paragraph', { type: 'text', text: new Text(placeholderLabel(d)) });
		raw[id] = descriptorToHtml(d);
		// Images additionally record their source tag against the block id.
		// Once this placeholder is replaced by a native affine:image block the
		// raw HTML no longer describes it -- the model has sourceId and size,
		// not data-attachment-key -- and this record is what export reads.
		if (d.flavour === 'affine:image' && images) {
			images[id] = imageRecordFrom(d);
		}
	}
	for (let child of d.children || []) {
		addDescriptorBlock(store, id, child, raw, images, noteId);
	}
}

// Append block-level HTML (e.g. a serialized annotation) to the note as new
// blocks, preserving the raw side-channel. Returns nothing.
export function appendHtmlBlocks(store: any, html: string): void {
	let { descriptors } = parseNoteHtml(html, document);
	let m = meta(store);
	let raw = (m.get('raw') as Record<string, string>) || {};
	let images = parseImageRecords(m.get('imageRecords'));
	let notes = store.getModelsByFlavour('affine:note');
	let noteId = notes.length ? notes[notes.length - 1].id : store.addBlock('affine:note', {}, store.root.id);
	for (let d of descriptors) {
		addDescriptorBlock(store, noteId, d, raw, images);
	}
	m.set('raw', raw);
	m.set('imageRecords', serializeImageRecords(images));
}

// notes: which note blocks to export, in order. A note has one; a canvas
// board has a card per note, and exporting only the last one dropped the rest.
export function exportHtml(store: any, notes?: any[]): string {
	let m = meta(store);
	let raw = (m.get('raw') as Record<string, string>) || {};
	let docMeta: DocMeta = {
		citationItems: (m.get('citationItems') as string) ?? null,
		schemaVersion: (m.get('schemaVersion') as string) ?? null,
		attrs: parseAttrs(m.get('containerAttrs')),
	};
	let images = parseImageRecords(m.get('imageRecords'));
	let sources = notes?.length ? notes : [noteBlock(store)];
	let toDescriptors = (models: any[]): Descriptor[] => {
		let out: Descriptor[] = [];
		for (let model of models || []) {
			// The image record first: it is the only thing that still describes a
			// block once the placeholder has become a native affine:image
			if (images[model.id]) {
				let d = descriptorFromImageRecord(images[model.id]);
				// Once native, the caption under the image is the user's to edit:
				// the block's own, not the one it was opened with
				if (model.flavour === 'affine:image') {
					d.props.caption = model.props?.caption || '';
				}
				out.push(d);
				continue;
			}
			if (raw[model.id] != null) {
				out.push({ flavour: 'affine:paragraph', props: { raw: true, html: raw[model.id] }, children: [] });
				continue;
			}
			// Blocks indented under this one (Tab on a list item): they were
			// on screen and in no saved copy of the note
			let children = toDescriptors(model.children);
			let d = modelToDescriptor(model);
			if (d) {
				d.children = children;
				out.push(d);
			}
			else {
				out.push(...children);
			}
		}
		return out;
	};
	let descriptors: Descriptor[] = [];
	for (let note of sources) {
		let part = toDescriptors(note.children);
		if (!part.length) {
			continue;
		}
		// A rule between cards, so two cards do not read as one run of text
		if (descriptors.length) {
			descriptors.push({ flavour: 'affine:divider', props: {}, children: [] });
		}
		descriptors.push(...part);
	}
	return assembleNoteHtml(descriptors, docMeta);
}

function modelToDescriptor(model: any): Descriptor | null {
	let f = model.flavour;
	if (!NATIVE.has(f)) {
		return foreignToDescriptor(model);
	}
	if (f === 'affine:paragraph') {
		return { flavour: f, props: { type: model.props.type || 'text', delta: toDelta(model.props.text) }, children: [] };
	}
	if (f === 'affine:list') {
		return { flavour: f, props: { type: model.props.type || 'bulleted', checked: !!model.props.checked, delta: toDelta(model.props.text) }, children: [] };
	}
	if (f === 'affine:code') {
		return { flavour: f, props: { text: model.props.text ? model.props.text.toString() : '' }, children: [] };
	}
	if (f === 'affine:divider') {
		return { flavour: f, props: {}, children: [] };
	}
	if (f === 'affine:latex') {
		return { flavour: f, props: { text: `$$${model.props.latex || ''}$$` }, children: [] };
	}
	return null;
}

/**
 * A block the slash menu offers that note HTML has no element for -- a table,
 * a callout, a bookmark. Each was silently left out of the save, so what the
 * user saw in the editor was missing from search, export, sync and the
 * project's Markdown copy. Kept as the nearest HTML: a table as a table, a
 * link as a link, anything else with text as its text.
 */
function foreignToDescriptor(model: any): Descriptor | null {
	let props = model.props || {};
	if (model.flavour === 'affine:table') {
		let cells: Record<string, any[]> = {};
		for (let [key, cell] of Object.entries(props.cells || {}) as [string, any][]) {
			cells[key] = toDelta(cell?.text);
		}
		let html = tableHtml({ rows: props.rows || {}, columns: props.columns || {}, cells });
		return { flavour: 'affine:paragraph', props: { raw: true, html }, children: [] };
	}
	if (typeof props.url === 'string' && /^https?:/i.test(props.url)) {
		let label = String(props.title || props.url);
		return { flavour: 'affine:paragraph', props: { type: 'text', delta: [{ insert: label, attributes: { link: props.url } }] }, children: [] };
	}
	if (props.text && typeof props.text.toDelta === 'function') {
		let delta = toDelta(props.text);
		if (delta.length) {
			return { flavour: 'affine:paragraph', props: { type: 'text', delta }, children: [] };
		}
	}
	if (typeof props.name === 'string' && props.name) {
		return { flavour: 'affine:paragraph', props: { type: 'text', delta: [{ insert: props.name }] }, children: [] };
	}
	return null;
}

function parseAttrs(value: any): [string, string][] | null {
	if (typeof value !== 'string' || !value) {
		return null;
	}
	try {
		let parsed = JSON.parse(value);
		return Array.isArray(parsed) ? parsed : null;
	}
	catch (e) {
		return null;
	}
}

function toDelta(text: any): any[] {
	if (!text) {
		return [];
	}
	try {
		return text.toDelta();
	}
	catch (e) {
		return [{ insert: String(text) }];
	}
}

function stripDollars(s: string): string {
	let t = s.trim();
	if (t.slice(0, 2) === '$$' && t.slice(-2) === '$$') {
		return t.slice(2, -2);
	}
	if (t.slice(0, 1) === '$' && t.slice(-1) === '$') {
		return t.slice(1, -1);
	}
	return t;
}

export function stampFingerprint(store: any, fp: string): void {
	meta(store).set('htmlFingerprint', fp);
}

export function readFingerprint(store: any): string | null {
	let v = meta(store).get('htmlFingerprint');
	return typeof v === 'string' ? v : null;
}
