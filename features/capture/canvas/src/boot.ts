/**
 * Canvas host boot — ahafrog-note Page / Edgeless + YDoc save via chrome postMessage.
 * Editors live under src/vendor/ (page + edgeless shells over packages/block-engine).
 *
 * Boots an empty doc immediately so a missed postMessage never leaves a blank tab.
 * chrome `canvas:load` replaces the doc when attachment bytes arrive.
 */
import { buildAskSlashExtension } from '../../shared/editor/ask-slash';
import { createCanvasAI } from './ai';
import { academicTemplates } from './academic-templates';
import { EdgelessTemplatePanel } from '@blocksuite/affine/gfx/template';
import '@blocksuite/affine/effects';

import {
	StoreExtensionManager,
	ViewExtensionManager,
} from '@blocksuite/affine-ext-loader';
import { getInternalStoreExtensions } from '@blocksuite/affine/extensions/store';
import { getInternalViewExtensions } from '@blocksuite/affine/extensions/view';
import { NoteDisplayMode } from '@blocksuite/affine-model';
import { PresentTool } from '@blocksuite/affine/blocks/frame';
import { GfxControllerIdentifier } from '@blocksuite/std/gfx';
import { IS_MAC } from '@blocksuite/affine/global/env';
import {
	EditorSettingExtension,
	GeneralSettingSchema,
} from '@blocksuite/affine/shared/services';
import { Text } from '@blocksuite/store';
import { TestWorkspace } from '@blocksuite/store/test';
import { signal } from '@preact/signals-core';
import * as Y from 'yjs';

// Shared with the note host (same capture feature): turns note HTML into real
// engine blocks instead of one flattened string
import { captureNewImages, hydrateImages } from '../../note/src/images';
import { exportHtml } from '../../note/src/adapter';
import { parseNoteHtml } from '../../note/src/adapter/assemble';
import { descriptorToHtml, placeholderLabel, imageRecordFrom, parseImageRecords, serializeImageRecords } from '../../note/src/adapter/blocks';
import { createDefaultDoc } from './vendor/create-default-doc';
import { EdgelessEditor } from './vendor/edgeless-editor';
import { PageEditor } from './vendor/page-editor';

// Chinese for the engine's own labels. Installed before anything mounts:
// the tables are read when a menu builds its items, so a late call would
// leave whatever opened first in English.
import { setLocaleTable, t as engineT } from '@blocksuite/affine-shared/i18n';
import { zhCN } from '@blocksuite/affine-shared/i18n/zh-CN';

if (!customElements.get('page-editor')) {
	customElements.define('page-editor', PageEditor);
}
if (!customElements.get('edgeless-editor')) {
	customElements.define('edgeless-editor', EdgelessEditor);
}

const params = new URLSearchParams(location.search);
const itemID = params.get('itemID');
const instanceID = params.get('instanceID');
const HOST_BUILD = 'ahafrog-note-1';
// The app's interface language (Ahafrog.AF.I18n.surfaceLocale(), passed by
// xpcom/canvasInstance.js as ?lang=). Chinese or English, never a mix: the
// engine's copy is English at the source, so only Chinese installs a table,
// and every string this host writes itself goes through L().
const IS_ZH = /^zh/i.test(params.get('lang') || '');
const HOST_STRINGS = {
	brand: ['画布', 'Canvas'],
	ai: ['AI 助手', 'AI'],
	aiTitle: ['AI 提案：总结、分组、连线、思维导图、研究问题', 'AI proposals: summarize, group, link, mind map, research questions'],
	toolbar: ['画布', 'Canvas'],
	surface: ['画布', 'Canvas'],
	dismiss: ['关闭', 'Dismiss'],
	keys: ['快捷键', 'Shortcuts'],
	keysHint: ['显示快捷键（按 ? 也可以）', 'Show the keyboard shortcuts (or press ?)'],
	keysTitle: ['快捷键', 'Keyboard shortcuts'],
	booting: ['正在打开…', 'Opening…'],
	saved: ['已保存 {0}', 'Saved {0}'],
	restoreFailed: [
		'无法读取这张画布。原文件已另存为备份（同一文件夹，名字以 .unreadable- 加时间结尾）；现在编辑的是一张新的空白画布。',
		'This canvas could not be read. The original was kept as a backup beside it (ending in .unreadable- and a timestamp); you are editing a new, blank canvas.',
	],
	loading: ['正在加载画布（{0}）…', 'Loading the canvas ({0})…'],
	noDocument: [
		'画布没有收到文档，正在编辑一个空白画布。如果反复出现，请重启 AhaFrog-Research。',
		'The canvas did not receive its document -- editing an empty one. Restart AhaFrog-Research if this persists.',
	],
};
function L(id, ...args) {
	return HOST_STRINGS[id][IS_ZH ? 0 : 1].replace(/\{(\d)\}/g, (m, i) => args[i] ?? m);
}
document.documentElement.lang = IS_ZH ? 'zh-CN' : 'en';
for (let el of document.querySelectorAll('[data-l]')) {
	el.textContent = L(el.getAttribute('data-l'));
}
for (let el of document.querySelectorAll('[data-l-aria-label]')) {
	el.setAttribute('aria-label', L(el.getAttribute('data-l-aria-label')));
}

const els = {
	meta: document.getElementById('canvas-meta'),
	title: document.getElementById('canvas-title'),
	viewport: document.getElementById('viewport'),
	pageRoot: document.getElementById('page-root'),
	edgelessRoot: document.getElementById('edgeless-root'),
	banner: document.getElementById('banner'),
	bannerText: document.getElementById('banner-text'),
	bannerDismiss: document.getElementById('banner-dismiss'),
};

let collection = null;
let store = null;
let pageEditor = null;
let edgelessEditor = null;
// The canvas IS the edgeless surface -- there is no mode to switch
const mode = 'edgeless';
let saveTimer = null;
let viewManager = null;
let readyForSave = false;
let mounted = false;
let unsubBlock = null;
// Inserts that arrived before the doc was mounted
let pendingInserts = [];
// artifactId -> insert block, waiting on chrome's canvas:artifact-html reply
const awaitingArtifactHTML = new Map();
let bootFallbackTimer = null;
// The canvas:load this document came from, echoed on every save. Null for the
// blank fallback doc, whose saves chrome must refuse: the real file has not
// arrived yet, and saving a blank board over it is how a canvas gets erased.
let loadToken = null;

function post(type, payload) {
	payload = payload || {};
	try {
		parent.postMessage(Object.assign({ type }, payload), '*');
	}
	catch (e) {}
}

function showBanner(text, isError) {
	els.banner.hidden = !text;
	els.bannerText.textContent = text || '';
	els.banner.classList.toggle('is-error', !!isError);
}

// What the user reads in the corner is the save state, in words; the build
// and document ids that used to sit there are kept on hover for debugging
const META_TEXT = {
	booting: L('booting'),
	editing: '',
};

function setMeta(state) {
	let debug = [`ahafrog-note · ${HOST_BUILD}`];
	if (itemID) {
		debug.push(`item ${itemID}`);
	}
	if (state) {
		debug.push(state);
	}
	els.meta.title = debug.join(' · ');
	if (state == 'saved') {
		let now = new Date();
		let hh = String(now.getHours()).padStart(2, '0');
		let mm = String(now.getMinutes()).padStart(2, '0');
		els.meta.textContent = L('saved', `${hh}:${mm}`);
	}
	else {
		els.meta.textContent = META_TEXT[state] ?? '';
	}
}

let lastSavedUpdate = null;
let capturing = false;
// The save currently running, so a second caller can await it instead of
// silently skipping (see flushSave)
let inFlight: Promise<void> | null = null;

function sameBytes(a, b) {
	if (!a || !b || a.length !== b.length) {
		return false;
	}
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i]) {
			return false;
		}
	}
	return true;
}

function scheduleSave() {
	if (!readyForSave || !store) {
		return;
	}
	clearTimeout(saveTimer);
	saveTimer = setTimeout(() => {
		flushSave();
	}, 500);
}

/**
 * Persist the canvas.
 *
 * Images the user just inserted become attachments first. Unlike the note host
 * the save itself still fires without this -- the guard below compares ydoc
 * bytes, which do change -- so the image *block* survives; it is the bytes that
 * do not, because the engine's blob store is in memory and nothing persists it.
 */
function flushSave(): Promise<void> {
	if (!store) {
		return Promise.resolve();
	}
	// Coalesce onto the save already running rather than dropping this one. A
	// debounced caller could afford to skip, but the close flush cannot: it
	// awaits this promise, and resolving early would let chrome tear the
	// iframe down while an image import is still in flight.
	if (capturing) {
		return inFlight || Promise.resolve();
	}
	capturing = true;
	inFlight = (async () => {
		try {
			await captureNewImages(store, requestImageImport, reportCaptureFailed);
		}
		catch (e: any) {
			post('canvas:error', { instanceID, message: 'image capture: ' + (e?.message || e) });
		}
		finally {
			capturing = false;
		}
		writeSave();
	})().finally(() => {
		inFlight = null;
	});
	return inFlight;
}

// The synchronous half, so pagehide can still reach it -- an await there would
// never resume.
function writeSave() {
	if (!store) {
		return;
	}
	try {
		let update = Y.encodeStateAsUpdate(store.spaceDoc);
		if (sameBytes(update, lastSavedUpdate)) {
			return;
		}
		lastSavedUpdate = update;
		post('canvas:save', { instanceID, itemID, loadToken, ydocBytes: update });
		// Piggy-backed on the save rather than a separate subscription: frames
		// only change as part of an edit, and an extra listener on blockUpdated
		// would fire far more often than the count actually changes
		post('canvas:frame-count', {
			instanceID,
			itemID,
			frames: (store.getModelsByFlavour?.('affine:frame') || []).length,
		});
		setMeta('saved');
	}
	catch (e) {
		showBanner(String(e.message || e), true);
		post('canvas:error', { instanceID, message: String(e.message || e) });
	}
}

function createCollection() {
	let storeManager = new StoreExtensionManager(getInternalStoreExtensions());
	// Full ahafrog-note view set for first working mount; trim later once stable
	viewManager = new ViewExtensionManager(getInternalViewExtensions());
	let ws = new TestWorkspace({ id: `canvas-${itemID || 'none'}` });
	ws.storeExtensions = storeManager.get('store');
	ws.meta.initialize();
	return ws;
}

function disposeCollection() {
	if (unsubBlock) {
		try {
			unsubBlock.unsubscribe();
		}
		catch (e) {}
		unsubBlock = null;
	}
	if (collection) {
		try {
			collection.dispose();
		}
		catch (e) {}
		collection = null;
	}
	store = null;
	pageEditor = null;
	edgelessEditor = null;
	mounted = false;
}

function bootEmptyDoc(title) {
	disposeCollection();
	collection = createCollection();
	// Default the new doc's title to the parent item's title (chrome passes it);
	// empty falls back to the doc-title "Untitled" placeholder
	store = createDefaultDoc(collection, { title: title || '' });
	// createDefaultDoc only calls Doc.load(), so the store-level
	// lifecycle never runs here either -- same missing undo as the
	// restored-document path above
	store.load();
}

function bootFromUpdate(bytes) {
	disposeCollection();
	collection = createCollection();
	let doc = collection.createDoc('canvas');
	doc.load();
	let readable = true;
	try {
		Y.applyUpdate(doc.spaceDoc, bytes);
		store = doc.getStore();
		// Store.load(), not just Doc.load() -- see the note host: the store-level
		// lifecycle is what lets HistoryExtension attach its observers, and without
		// it canUndo never becomes true
		store.load();
		readable = !!store.root;
	}
	catch (e) {
		readable = false;
	}
	if (!readable) {
		// The next save replaces the file with this blank board, so chrome
		// copies the unreadable bytes aside first -- they may well open in a
		// later build, and are the user's work either way. Posted before any
		// save can be, and chrome queues its saves behind the copy.
		post('canvas:restore-failed', { instanceID, itemID });
		bootEmptyDoc();
		showBanner(L('restoreFailed'), true);
	}
}

function mountEditors() {
	if (!store || !viewManager) {
		throw new Error('mountEditors: store/viewManager missing');
	}
	let skeleton = document.getElementById('skeleton');
	if (skeleton) {
		skeleton.hidden = true;
	}
	els.edgelessRoot.replaceChildren();
	edgelessEditor = null;
	mountEditorFor(mode);

	if (unsubBlock) {
		try {
			unsubBlock.unsubscribe();
		}
		catch (e) {}
	}
	unsubBlock = store.slots.blockUpdated.subscribe(() => scheduleSave());
	mounted = true;
	setMeta('editing');
}

// The engine's drag-handle preview and quick-search commands hard-require
// EditorSettingProvider (std.get, not getOptional); without it every drag
// onto the canvas toasts "Service not found" and embeds lay out unsized.
function editorSettingSpec() {
	let defaults;
	try {
		defaults = GeneralSettingSchema.parse({});
	}
	catch (e) {
		defaults = {};
	}
	return EditorSettingExtension({ setting$: signal(defaults) });
}

function mountEditorFor(which) {
	if (!store || !viewManager || which !== 'edgeless' || edgelessEditor) {
		return;
	}
	edgelessEditor = document.createElement('edgeless-editor');
	edgelessEditor.doc = store;
	edgelessEditor.specs = [
		...viewManager.get('edgeless'),
		// Same command, same wording as the note editor's -- one thing the app
		// does, reachable from both surfaces that can hold the answer
		buildAskSlashExtension(() => post('canvas:request-ask', {
			instanceID,
			itemID
		})),
		editorSettingSpec()
	];
	els.edgelessRoot.appendChild(edgelessEditor);
	hydrateAfterMount(edgelessEditor);
}

// Presenting is Slides' behaviour, not the canvas's -- the canvas only knows
// how to run it, and is asked to by `canvas:present`. Keeping the frames here
// and the feature outside is the whole point of the split: a canvas with no
// frames is still a canvas, it just has nothing to present.
function gfxFor() {
	let std = edgelessEditor?.std;
	return std ? std.get(GfxControllerIdentifier) : null;
}

function presentSlides() {
	let gfx = gfxFor();
	if (!gfx) {
		post('canvas:present-result', { instanceID, itemID, error: 'not-ready' });
		return;
	}
	let frames = store?.getModelsByFlavour?.('affine:frame') || [];
	if (!frames.length) {
		// Chrome owns the message: it knows the entry point the user took, so
		// it can say "draw a frame first" in terms of what they just clicked
		post('canvas:present-result', { instanceID, itemID, error: 'no-frames' });
		return;
	}
	// Clear any earlier complaint -- a stale banner sitting on screen while the
	// presentation runs reads as a failure
	showBanner(null);
	gfx.tool.setTool(PresentTool);
	post('canvas:present-result', { instanceID, itemID, frames: frames.length });
}

// Edgeless-side engine behavior can flip the default doc note to EdgelessOnly,
// which leaves Page mode with no visible note -- a blank white page. Guarantee
// a doc-visible note on load: restore an orphaned empty note if one exists
// (avoids piling up empties across reopens), otherwise create a fresh one.
function ensurePageNote() {
	if (!store || !store.root) {
		return;
	}
	let notes = store.getModelsByFlavour('affine:note');
	let isEmpty = (n) => {
		let kids = n.children || [];
		return kids.length <= 1 && kids.every(
			c => c.flavour === 'affine:paragraph' && !(c.text && c.text.length)
		);
	};
	let docNote = notes.find(n => n.props.displayMode !== NoteDisplayMode.EdgelessOnly);
	if (docNote) {
		// An empty doc note shown on the board is the blank white card every
		// new canvas used to open with. Keep it for page inserts, off the board
		// until something goes into it (docNoteId() brings it back).
		if (isEmpty(docNote) && docNote.props.displayMode === NoteDisplayMode.DocAndEdgeless) {
			store.updateBlock(docNote, { displayMode: NoteDisplayMode.DocOnly });
		}
		return;
	}
	let empty = notes.find(isEmpty);
	if (empty) {
		store.updateBlock(empty, { displayMode: NoteDisplayMode.DocOnly });
		return;
	}
	let noteId = store.addBlock(
		'affine:note',
		{ displayMode: NoteDisplayMode.DocOnly },
		store.root.id
	);
	store.addBlock('affine:paragraph', {}, noteId);
}

// Kept as a no-op: inserts still ask for a "mode", and the canvas has only one
function setMode() {}

function applyDocFromChrome(ydocBytes, title) {
	readyForSave = false;
	if (ydocBytes && ydocBytes.length) {
		// Re-wrap -- structured clone across the chrome boundary can hand us
		// a foreign-realm view
		bootFromUpdate(new Uint8Array(ydocBytes));
	}
	else {
		bootEmptyDoc(title);
	}
	ensurePageNote();
	mountEditors();
	setMode(mode);
	readyForSave = true;
	showBanner(null);
	for (let queued of pendingInserts.splice(0)) {
		handleInsert(queued);
	}
}

// Doc note that page-mode inserts append to; creates one for a doc that
// somehow has only edgeless-only notes (or none)
function docNoteId() {
	let notes = store.getModelsByFlavour('affine:note')
		.filter(m => m.props.displayMode !== NoteDisplayMode.EdgelessOnly);
	if (notes.length) {
		let note = notes[notes.length - 1];
		// Something is about to go into it, so it belongs on the board again
		if (note.props.displayMode === NoteDisplayMode.DocOnly) {
			store.updateBlock(note, { displayMode: NoteDisplayMode.DocAndEdgeless });
		}
		return note.id;
	}
	return store.addBlock('affine:note', {}, store.root.id);
}

function insertArtifactBlock(block, insertMode) {
	if (!store || !store.root) {
		return false;
	}
	let noteId = docNoteId();
	let label = block.title || block.artifactId || 'Artifact';
	let kind = block.kind ? `[${block.kind}] ` : '';

	// A heading for the source, then its real blocks -- the whole note used to
	// arrive as one run-on paragraph
	let descriptors = [];
	if (block.html) {
		try {
			descriptors = parseNoteHtml(block.html, document).descriptors;
		}
		catch (e) {
			descriptors = [];
		}
	}

	if (descriptors.length) {
		store.addBlock(
			'affine:paragraph',
			{ type: 'h3', text: new Text(`${kind}${label}`) },
			noteId
		);
		for (let d of descriptors) {
			addDescriptorToNote(d, noteId);
		}
	}
	else {
		let excerpt = block.excerpt ? ` -- ${block.excerpt}` : '';
		store.addBlock(
			'affine:paragraph',
			{ text: new Text(`${kind}${label}${excerpt}`) },
			noteId
		);
	}
	setMode(insertMode === 'edgeless' ? 'edgeless' : 'page');
	scheduleSave();
	return true;
}

// The answer to an "Ask your library" run, back from chrome. Reuses the artifact
// insertion path: an answer is the same shape as any other thing brought in from
// the library -- a heading naming it, then its real blocks.
function insertAskAnswer(data: any) {
	insertArtifactBlock(
		{ html: data.html, title: data.title || 'Answer', kind: 'Ask' },
		'page'
	);
}

// token -> resolve, for image replies coming back from chrome
const pendingImages = new Map();
let imageToken = 0;

function requestImage(payload) {
	return new Promise((resolve) => {
		let token = `img${++imageToken}`;
		pendingImages.set(token, resolve);
		// instanceID is mandatory: unlike the note host's, this post() does not
		// add it, and chrome's handler drops any message without a matching one.
		// Omitting it made every request time out silently
		post('canvas:request-image', Object.assign({ instanceID, itemID, token }, payload));
		setTimeout(() => {
			if (pendingImages.delete(token)) {
				resolve({ error: 'timeout' });
			}
		}, 15000);
	});
}

// token -> resolve, for attachment keys coming back from chrome
const pendingImports = new Map();
let importToken = 0;

function requestImageImport(payload) {
	return new Promise((resolve) => {
		let token = `imp${++importToken}`;
		pendingImports.set(token, resolve);
		post('canvas:import-image', Object.assign({ instanceID, itemID, token }, payload));
		// Longer than the read timeout: this writes a file and saves an item,
		// and giving up early drops the image rather than merely delaying it
		setTimeout(() => {
			if (pendingImports.delete(token)) {
				resolve({ error: 'timeout' });
			}
		}, 30000);
	});
}

function reportCaptureFailed(blockId, reason) {
	post('canvas:image-capture-failed', { instanceID, itemID, blockId, reason });
}

// Images fill in after the surface is on screen; a failure just leaves the
// labelled placeholder, and the card still exports its original tag
function hydrateAfterMount(editorEl) {
	Promise.resolve(editorEl?.updateComplete)
		.then(() => {
			let std = editorEl?.std;
			if (!std || !store) {
				return undefined;
			}
			return hydrateImages(std, store, requestImage, (blockId, reason) => {
				post('canvas:image-unavailable', { instanceID, itemID, blockId, reason });
			});
		})
		.catch(e => post('canvas:error', {
			instanceID, itemID, message: 'image hydration: ' + (e?.message || e)
		}));
}

// Chat/Insight cards land on the edgeless surface as sticky-style notes
function insertEdgelessCard(block) {
	if (!store || !store.root) {
		return false;
	}
	// Real blocks from the note's HTML where we have it. Flattening a note into
	// one paragraph lost every heading and list and fused blocks together
	// ("...decision makingQ你好"), which is what a card used to look like.
	let descriptors = [];
	if (block.html) {
		try {
			descriptors = parseNoteHtml(block.html, document).descriptors;
		}
		catch (e) {
			descriptors = [];
		}
	}

	let width = 400;
	let height = descriptors.length
		? cardHeightForDescriptors(descriptors)
		: cardHeightForText(block.excerpt || block.title || '');
	let slot = nextCardSlot(width);
	let noteId = store.addBlock(
		'affine:note',
		{
			xywh: `[${slot.x},${slot.y},${width},${height}]`,
			displayMode: NoteDisplayMode.EdgelessOnly,
		},
		store.root.id
	);

	let imageIds: string[] = [];
	if (descriptors.length) {
		for (let d of descriptors) {
			let id = addDescriptorToNote(d, noteId);
			if (id && d.flavour === 'affine:image') {
				imageIds.push(id);
			}
		}
	}
	else {
		let text = block.excerpt || block.title || block.artifactId || '';
		store.addBlock('affine:paragraph', { text: new Text(text) }, noteId);
	}
	setMode('edgeless');
	scheduleSave();
	// Images in a card (a figure sent from the notebook) arrive as labelled
	// placeholders; hydration ran once at mount, so these need their own pass
	// or the card says "figure" until the canvas is reopened
	if (imageIds.length) {
		hydrateCardImages(imageIds);
	}
	return true;
}

// The note adapter's side-channel map (raw HTML, image records)
function metaMap() {
	return store?.spaceDoc?.getMap?.('ahafrog-note-meta') || null;
}

function hydrateCardImages(ids: string[]) {
	Promise.resolve(edgelessEditor?.updateComplete)
		.then(() => {
			let std = edgelessEditor?.std;
			if (!std || !store) {
				return undefined;
			}
			return hydrateImages(std, store, requestImage, (blockId, reason) => {
				post('canvas:image-unavailable', { instanceID, itemID, blockId, reason });
			}, ids);
		})
		.then(() => scheduleSave())
		.catch(e => post('canvas:error', {
			instanceID, itemID, message: 'card image hydration: ' + (e?.message || e)
		}));
}

// One descriptor as a native block; anything the engine can't render natively
// becomes a labelled placeholder rather than blank space
function addDescriptorToNote(d, noteId) {
	if (d.flavour === 'affine:paragraph' && !d.props.raw) {
		store.addBlock(
			'affine:paragraph',
			{ type: d.props.type || 'text', text: new Text(d.props.delta || []) },
			noteId
		);
	}
	else if (d.flavour === 'affine:list') {
		store.addBlock('affine:list', {
			type: d.props.type || 'bulleted',
			checked: !!d.props.checked,
			text: new Text(d.props.delta || []),
		}, noteId);
	}
	else if (d.flavour === 'affine:code') {
		store.addBlock('affine:code', { text: new Text(d.props.text || '') }, noteId);
	}
	else if (d.flavour === 'affine:divider') {
		store.addBlock('affine:divider', {}, noteId);
	}
	else {
		let id = store.addBlock(
			'affine:paragraph',
			{ type: 'text', text: new Text(placeholderLabel(d)) },
			noteId
		);
		// Same side-channels the note adapter keeps: the raw HTML for export,
		// and for an image the record hydration fetches it by
		let ymeta = metaMap();
		if (ymeta) {
			let raw = (ymeta.get('raw') as Record<string, string>) || {};
			raw[id] = descriptorToHtml(d);
			ymeta.set('raw', raw);
			if (d.flavour === 'affine:image') {
				let records = parseImageRecords(ymeta.get('imageRecords'));
				records[id] = imageRecordFrom(d);
				ymeta.set('imageRecords', serializeImageRecords(records));
			}
		}
		return id;
	}
	return null;
}

// ~45 chars/line at 400px, 24px/line, clamped so a one-liner isn't a slab and
// an essay doesn't swallow the surface
function cardHeightForText(text) {
	let lines = Math.max(1, Math.ceil(String(text || '').length / 45));
	return Math.min(560, Math.max(140, 56 + lines * 24));
}

function cardHeightForDescriptors(descriptors) {
	let lines = 0;
	for (let d of descriptors) {
		let chars = (d.props.delta || []).reduce(
			(sum, op) => sum + String(op.insert || '').length, 0
		) || String(d.props.text || '').length;
		// Headings and every block get at least their own line, plus the
		// breathing room the engine puts between blocks
		lines += Math.max(1, Math.ceil(chars / 45)) + 0.5;
	}
	return Math.min(720, Math.max(140, 56 + lines * 24));
}

// Place a new card in reading order: rightward along the current row, then
// wrap to a fresh row below everything. Overlap is impossible by
// construction -- the old 40px cascade wrapped every 5 cards and stacked new
// cards straight onto the document note and onto each other.
function nextCardSlot(width) {
	const GAP = 48;
	// Wide enough for three 400px cards before wrapping, which keeps a
	// session's cards on one screen at a normal zoom
	const ROW_LIMIT = 1400;
	let boxes = [];
	for (let m of store.getModelsByFlavour('affine:note')) {
		try {
			let [x, y, w, h] = JSON.parse(m.props.xywh);
			boxes.push({ x, y, right: x + w, bottom: y + h });
		}
		catch (e) {}
	}
	if (!boxes.length) {
		return { x: 80, y: 60 };
	}

	// The row being filled is the lowest one, not the topmost -- keying off the
	// top row meant it was always already full, so every card started its own
	// row and the surface grew into a single column
	let left = Math.min(...boxes.map(b => b.x));
	let rowY = Math.max(...boxes.map(b => b.y));
	let row = boxes.filter(b => b.y === rowY);
	let rowRight = Math.max(...row.map(b => b.right));
	if (rowRight - left + GAP + width <= ROW_LIMIT) {
		return { x: rowRight + GAP, y: rowY };
	}
	return { x: left, y: Math.max(...row.map(b => b.bottom)) + GAP };
}

// Studio artifacts render for real: affine:embed-html shows the attachment's
// HTML in a sandboxed (allow-scripts, opaque-origin) srcdoc iframe
function insertStudioEmbed(block, html) {
	if (!store || !store.root) {
		return false;
	}
	store.addBlock(
		'affine:embed-html',
		{
			html,
			caption: block.title || block.artifactId || null,
		},
		docNoteId()
	);
	setMode('page');
	scheduleSave();
	return true;
}

function handleInsert(data) {
	if (!store || !mounted) {
		pendingInserts.push(data);
		return;
	}
	let block = data.block || {};
	let ok;
	if (data.mode === 'edgeless' || block.type === 'ahafrog-note-card') {
		ok = insertEdgelessCard(block);
	}
	else if (block.kind === 'studio-html' && block.artifactId) {
		// Content arrives async via canvas:artifact-html; report the request
		awaitingArtifactHTML.set(block.artifactId, block);
		post('canvas:get-artifact-html', { instanceID, itemID, artifactId: block.artifactId });
		setMode('page');
		ok = true;
	}
	else {
		ok = insertArtifactBlock(block, data.mode);
	}
	post('canvas:insert-result', { instanceID, itemID, ok: !!ok });
}

function handleArtifactHTML(data) {
	let block = awaitingArtifactHTML.get(data.artifactId);
	if (!block) {
		return;
	}
	awaitingArtifactHTML.delete(data.artifactId);
	if (data.html) {
		insertStudioEmbed(block, data.html);
	}
	else {
		insertArtifactBlock(
			Object.assign({}, block, {
				excerpt: 'content unavailable -- open the Studio attachment instead',
			}),
			'page'
		);
	}
}

// Every card on the board in reading order -- top to bottom, then left to
// right -- skipping the empty doc note ensurePageNote keeps off the board.
// The note exporter alone takes only the last note, which on a board is one
// card out of many.
function boardNotes() {
	let pos = (n) => {
		try {
			let [x, y] = JSON.parse(n.props.xywh);
			return { x, y };
		}
		catch (e) {
			return { x: 0, y: 0 };
		}
	};
	return (store?.getModelsByFlavour('affine:note') || [])
		.filter(n => n.children?.some(c => c.flavour !== 'affine:paragraph' || c.text?.length))
		.sort((a, b) => pos(a).y - pos(b).y || pos(a).x - pos(b).x);
}

function onChromeMessage(e) {
	// No e.source check -- chrome posts into this contentWindow, so e.source is
	// the (unreachable) chrome window; instanceID below is the auth token
	if (!e.data) {
		return;
	}
	if (String(e.data.instanceID) !== String(instanceID)) {
		return;
	}
	if (e.data.type === 'canvas:image-data') {
		let resolve = pendingImages.get(e.data.token);
		if (resolve) {
			pendingImages.delete(e.data.token);
			resolve({ bytes: e.data.bytes, mimeType: e.data.mimeType, error: e.data.error });
		}
		return;
	}
	if (e.data.type === 'canvas:image-imported') {
		let resolve = pendingImports.get(e.data.token);
		if (resolve) {
			pendingImports.delete(e.data.token);
			resolve({ attachmentKey: e.data.attachmentKey, error: e.data.error });
		}
		return;
	}
	// Chrome is closing the canvas and is willing to wait. The only moment a
	// pending image can still be captured: pagehide reaches writeSave alone,
	// and a round trip to chrome cannot complete during unload.
	// Take what is on this canvas back out as note HTML. The same exporter the
	// note host uses, on the same kind of store -- so images come out as
	// <img data-attachment-key=...> and survive the trip, rather than as
	// sourceIds pointing into a blob store that dies with this frame.
	// How many frames are on this canvas. Slides lives outside the canvas, so
	// without this it cannot tell "nothing to present" from "not looked yet" --
	// and a Present button that is always enabled teaches people it does nothing.
	if (e.data.type === 'canvas:count-frames') {
		post('canvas:frame-count', {
			instanceID,
			itemID,
			token: e.data.token,
			frames: (store?.getModelsByFlavour?.('affine:frame') || []).length,
		});
		return;
	}
	if (e.data.type === 'canvas:export-note') {
		let token = e.data.token;
		try {
			post('canvas:note-html', { instanceID, itemID, token, html: exportHtml(store, boardNotes()) });
		}
		catch (err: any) {
			post('canvas:note-html', {
				instanceID, itemID, token, error: String(err?.message || err)
			});
		}
		return;
	}
	if (e.data.type === 'canvas:present') {
		presentSlides();
		return;
	}
	if (e.data.type === 'canvas:flush') {
		let token = e.data.token;
		clearTimeout(saveTimer);
		// Always answer, even on failure -- chrome waits on this ack, and a
		// silent throw here would stall every close until the timeout
		flushSave()
			.catch(err => post('canvas:error', {
				instanceID, message: 'flush on close: ' + (err?.message || err)
			}))
			.finally(() => post('canvas:flushed', { instanceID, token }));
		return;
	}
	if (e.data.type === 'canvas:load') {
		if (bootFallbackTimer) {
			clearTimeout(bootFallbackTimer);
			bootFallbackTimer = null;
		}
		// Which canvas this is: the tab says it too, but the tab is far away
		// and often truncated
		if (els.title) {
			els.title.textContent = e.data.title || '';
		}
		loadToken = e.data.loadToken ?? null;
		try {
			applyDocFromChrome(e.data.ydocBytes || null, e.data.title);
			// The board is drawn on the next turn; tell chrome so its loading
			// frog steps aside (setTimeout, never rAF: see the loader note)
			setTimeout(() => post('canvas:loaded', { instanceID }), 0);
		}
		catch (err) {
			console.error('[canvas] load failed', err);
			showBanner(String(err.message || err), true);
			post('canvas:error', { instanceID, message: String(err.message || err) });
		}
		return;
	}
	if (e.data.type === 'canvas:title') {
		// Renamed from its tab
		if (els.title) {
			els.title.textContent = e.data.title || '';
		}
		return;
	}
	if (e.data.type === 'canvas:insert') {
		handleInsert(e.data);
		return;
	}
	if (e.data.type === 'canvas:call') {
		// The AI panel's calls (ai.ts): describe the board, add one accepted thing
		let { token, method, args } = e.data;
		Promise.resolve()
			.then(() => {
				let fn = canvasAI.methods[method];
				if (!fn) {
					throw new Error('no such method: ' + method);
				}
				if (!store || !mounted) {
					throw new Error('not-ready');
				}
				return fn(args || {});
			})
			.then(value => post('canvas:result', { instanceID, token, value }))
			.catch(err => post('canvas:result', { instanceID, token, error: String(err?.message || err) }));
		return;
	}
	if (e.data.type === 'canvas:artifact-html') {
		handleArtifactHTML(e.data);
		return;
	}
	if (e.data.type === 'canvas:ask-html') {
		insertAskAnswer(e.data);
	}
}

// AI proposals land through here once accepted (ai.ts); the button asks
// chrome to open its panel
const canvasAI = createCanvasAI({
	store: () => store,
	std: () => edgelessEditor?.std,
	scheduleSave: () => scheduleSave(),
});

// --- Keyboard shortcuts --------------------------------------------------
//
// The engine binds the tools itself. EdgelessPageKeyboardManager registers
// V / P / E / T / S / C / F / N / H, Shift+P, Shift+S, hold-Space and the
// Mod+= / Mod+- / Alt+0 / Alt+1 / Alt+2 zoom keys with `{ global: true }`,
// which in its event dispatcher means "in scope even with nothing selected".
// Re-binding any of those here would double-fire -- C cycles the connector
// style on every press, F frames the selection when there is one -- so this
// host adds only the three things that were genuinely missing:
//
//  - markBoardReady(). The dispatcher runs no handler at all while it is
//    inactive, and it drives that flag off pointer and focus events over the
//    editor: the tool keys were dead until the mouse had crossed into the
//    board, and dead again after any blur. Arming it on each plain keystroke
//    is what makes "open the canvas, press P" work -- a one-shot flag at
//    mount looked right and then lost a race with the next blur.
//  - the bare 0 and 1 every other board app uses for fit and 100%. Upstream
//    only has them behind Alt.
//  - ?, for the sheet below: none of these keys were written down anywhere,
//    which is the whole reason the board felt like it had no shortcuts.

type KeyRow = [keys: string, zh: string, en: string];

// Written out once, read by the sheet; the handler below owns only 0, 1 and ?
const MOD = IS_MAC ? '⌘' : 'Ctrl';
const SHORTCUT_GROUPS: [zh: string, en: string, rows: KeyRow[]][] = [
	['工具', 'Tools', [
		['V', '选择', 'Select'],
		['P', '画笔（Shift+P 荧光笔）', 'Pen (Shift+P for the highlighter)'],
		['E', '橡皮', 'Eraser'],
		['T', '文字', 'Text'],
		['S', '形状（Shift+S 换形状）', 'Shape (Shift+S cycles the shape)'],
		['C', '连线（再按 C 换线型）', 'Connector (C again changes the line)'],
		['F', '画框（有选中时框住所选）', 'Frame (frames the selection, if any)'],
		['N', '便签', 'Note'],
		['H', '抓手', 'Hand'],
		['Space', '按住平移', 'Hold to pan'],
	]],
	['视图', 'View', [
		['0', '缩放到适应', 'Zoom to fit'],
		['1', '回到 100%', 'Back to 100%'],
		['Alt+2', '缩放到所选', 'Zoom to the selection'],
		[MOD + '+= / ' + MOD + '+-', '放大 / 缩小', 'Zoom in / out'],
	]],
	['编辑', 'Edit', [
		[MOD + '+Z', '撤销', 'Undo'],
		['Shift+' + MOD + '+Z', '重做', 'Redo'],
		[MOD + '+A', '全选', 'Select all'],
		[MOD + '+G', '编组', 'Group'],
		['Shift+' + MOD + '+G', '取消编组', 'Ungroup'],
		['Delete', '删除所选', 'Delete the selection'],
		['Esc', '回到选择工具', 'Back to the select tool'],
		['?', '这张表', 'This list'],
	]],
];

// Make the board the current keyboard target, so the engine's own keymap gets
// a look at this keystroke. Safe to call on every key: it only says "the
// board is what the keyboard is aimed at", and the engine still decides for
// itself whether a key is text or a shortcut.
function markBoardReady() {
	let std = edgelessEditor?.std;
	if (!std) {
		return;
	}
	try {
		std.event.active = true;
	}
	catch (e) {
		// An engine without the flag just keeps the old pointer-first
		// behaviour: the keys start working once the mouse is over the board
	}
}

function shortcutSheet() {
	return document.getElementById('shortcuts');
}

// Built from SHORTCUT_GROUPS on first open, then kept
function buildShortcutSheet() {
	let body = document.getElementById('shortcuts-body');
	if (!body || body.childElementCount) {
		return;
	}
	for (let [zh, en, rows] of SHORTCUT_GROUPS) {
		let group = document.createElement('section');
		group.className = 'shortcuts-group';
		let heading = document.createElement('h3');
		heading.textContent = IS_ZH ? zh : en;
		group.append(heading);
		for (let [keys, rowZh, rowEn] of rows) {
			let row = document.createElement('div');
			row.className = 'shortcuts-row';
			let kbd = document.createElement('kbd');
			kbd.textContent = keys;
			let label = document.createElement('span');
			label.textContent = IS_ZH ? rowZh : rowEn;
			row.append(kbd, label);
			group.append(row);
		}
		body.append(group);
	}
}

function toggleShortcutSheet(show?: boolean) {
	let sheet = shortcutSheet();
	if (!sheet) {
		return;
	}
	buildShortcutSheet();
	let next = show === undefined ? (sheet as any).hidden : show;
	(sheet as any).hidden = !next;
	if (!next) {
		// Hand the keys straight back to the board
		markBoardReady();
	}
}

// A keystroke inside a text field, a shape label or a note is text, not a
// shortcut. composedPath()[0] is the innermost node, so this sees through the
// engine's shadow roots, and isContentEditable is inherited from the editable
// ancestor the engine puts the caret in.
function isTypingTarget(ev) {
	let target: any = ev.composedPath?.()[0] || ev.target;
	if (!target || !target.tagName) {
		return false;
	}
	return target.tagName === 'INPUT'
		|| target.tagName === 'TEXTAREA'
		|| !!target.isContentEditable;
}

function bindHostShortcuts() {
	// Capture phase on document, for the same reason undo/redo is registered
	// that way: the engine's own keymap listens on document and would see the
	// event first otherwise. Stopping it here keeps one owner per key.
	document.addEventListener('keydown', (ev) => {
		// Anything with a modifier is the engine's or the app's
		if (ev.metaKey || ev.ctrlKey || ev.altKey) {
			return;
		}
		// Mid-composition the keystroke belongs to the input method: picking
		// the tenth pinyin candidate with "0" must not zoom the board
		if (ev.isComposing || ev.keyCode === 229) {
			return;
		}
		let sheet = shortcutSheet();
		if (ev.key === 'Escape' && sheet && !(sheet as any).hidden) {
			toggleShortcutSheet(false);
			ev.preventDefault();
			ev.stopPropagation();
			return;
		}
		if (isTypingTarget(ev)) {
			return;
		}
		markBoardReady();
		if (ev.key === '?') {
			toggleShortcutSheet();
			ev.preventDefault();
			ev.stopPropagation();
			return;
		}
		if (ev.key !== '0' && ev.key !== '1') {
			return;
		}
		let gfx = gfxFor();
		// selection.editing is the engine's own "the caret is in an element"
		if (!gfx || gfx.selection.editing) {
			return;
		}
		if (ev.key === '0') {
			// Never past 100%: fitToScreen's own cap is ZOOM_INITIAL, so an
			// almost-empty board does not blow one note up to fill the screen
			gfx.fitToScreen({ smooth: true, padding: [40, 40, 40, 40] });
		}
		else {
			gfx.viewport.smoothZoom(1);
		}
		ev.preventDefault();
		ev.stopPropagation();
	}, true);

	let sheet = shortcutSheet();
	if (sheet) {
		// The backdrop, not the sheet itself
		sheet.addEventListener('click', (ev) => {
			if (ev.target === sheet) {
				toggleShortcutSheet(false);
			}
		});
	}
	let close = document.getElementById('shortcuts-close');
	if (close) {
		close.addEventListener('click', () => toggleShortcutSheet(false));
	}
}

function addShortcutsButton() {
	let bar = document.querySelector('.canvas-toolbar');
	if (!bar || bar.querySelector('.canvas-keys-button')) {
		return;
	}
	let button = document.createElement('button');
	button.type = 'button';
	button.className = 'canvas-keys-button';
	button.textContent = L('keys');
	button.title = L('keysHint');
	button.addEventListener('click', () => toggleShortcutSheet(true));
	bar.append(button);
}

function addAIButton() {
	let bar = document.querySelector('.canvas-toolbar');
	if (!bar || bar.querySelector('.canvas-ai-button')) {
		return;
	}
	let button = document.createElement('button');
	button.type = 'button';
	button.className = 'canvas-ai-button';
	button.textContent = L('ai');
	button.title = L('aiTitle');
	button.addEventListener('click', () => post('canvas:ai-open', { instanceID }));
	bar.append(button);
}

function boot() {
	addShortcutsButton();
	addAIButton();
	bindHostShortcuts();
	showBanner(L('loading', HOST_BUILD));
	setMeta('booting');
	try {
		window.addEventListener('message', onChromeMessage);
		window.addEventListener('error', (ev) => {
			showBanner(String(ev.message || ev.error || 'script error'), true);
		});
		window.addEventListener('unhandledrejection', (ev) => {
			showBanner(String(ev.reason && ev.reason.message || ev.reason || 'rejection'), true);
		});
		els.bannerDismiss.addEventListener('click', () => showBanner(null));
		// Undo/redo. The engine has the history -- store.undo()/redo() and a
		// canUndo flag -- but nothing calls them: upstream binds these keys in its
		// application shell, and mounting the editor directly means there is no
		// shell. Without this the surface silently has no undo at all.
		//
		// Capture phase, because the editor's own keymap consumes the event on the
		// way up and a bubble-phase listener never runs. Same reason the citation
		// shortcut is registered this way.
		document.addEventListener('keydown', (ev) => {
			if (!(ev.metaKey || ev.ctrlKey) || ev.altKey) {
				return;
			}
			// Mid-composition (pinyin and the like) the keystroke belongs to the
			// input method; undoing the document under it garbles the text
			if (ev.isComposing || ev.keyCode === 229) {
				return;
			}
			let key = (ev.key || '').toLowerCase();
			let isUndo = key === 'z' && !ev.shiftKey;
			// Both spellings: Cmd+Shift+Z on macOS, Ctrl+Y on Windows/Linux
			let isRedo = (key === 'z' && ev.shiftKey) || key === 'y';
			if (!isUndo && !isRedo) {
				return;
			}
			if (!store) {
				return;
			}
			// Let the platform handle it inside a text input -- a title field is
			// not the document, and hijacking undo there loses the user's typing
			let target = ev.composedPath?.()[0] || ev.target;
			let tag = target && target.tagName;
			if (tag === 'INPUT' || tag === 'TEXTAREA') {
				return;
			}
			try {
				if (isUndo && store.canUndo) {
					store.undo();
				}
				else if (isRedo && store.canRedo) {
					store.redo();
				}
				else {
					// Nothing to undo: swallow it anyway, or the keystroke falls
					// through to the host window and undoes something elsewhere
					ev.preventDefault();
					ev.stopPropagation();
					return;
				}
				ev.preventDefault();
				ev.stopPropagation();
				scheduleSave();
			}
			catch (e) {
				post('canvas:error', { instanceID, message: 'undo/redo: ' + (e?.message || e) });
			}
		}, true);


		// The way back to the source: cards for dropped papers and annotations
		// carry zotero:// links (canvasInstance.js insertLibraryObjects), which
		// a content frame cannot open itself -- the engine's target=_blank
		// click went nowhere. Chrome opens them; capture phase so the engine's
		// own link handler never sees the click.
		document.addEventListener('click', (ev) => {
			let anchor = (ev.composedPath?.() || [])
				.find((el: any) => el?.tagName === 'A' && /^zotero:\/\//.test(el.getAttribute?.('href') || ''));
			if (!anchor) {
				return;
			}
			ev.preventDefault();
			ev.stopPropagation();
			post('canvas:open-link', { instanceID, href: (anchor as any).getAttribute('href') });
		}, true);

		// pagehide is the reliable teardown signal for iframes; chrome keeps its
		// message listener alive briefly after tab close to catch this flush.
		// writeSave, not flushSave: an await during unload would never resume.
		window.addEventListener('pagehide', () => {
			clearTimeout(saveTimer);
			writeSave();
		});

		post('canvas:ready', { instanceID, itemID, mode, hostBuild: HOST_BUILD });

		// Normal path mounts once on canvas:load; if chrome never answers,
		// fall back to a local empty doc so the tab is never blank
		bootFallbackTimer = setTimeout(() => {
			if (!mounted) {
				applyDocFromChrome(null);
				showBanner(L('noDocument'), true);
			}
		}, 1500);
	}
	catch (e) {
		console.error('[canvas] boot failed', e);
		showBanner(String(e.message || e), true);
		post('canvas:error', { instanceID, message: String(e.message || e) });
	}
}

// Debug/test handle, mirroring the note host's -- lets chrome-side tests read
// the live store and force a save without simulating engine input.
(window as any).__ahafrogCanvasHost = {
	// The engine's copy as installed, for tests (runtime value, not bundle bytes)
	localeEntry(source: string) {
		return engineT(source);
	},
	get store() {
		return store;
	},
	get mounted() {
		return !!mounted;
	},
	// Which gfx tool the board is on. Only a reader -- tests assert on it,
	// and the shortcut help sheet shows nothing from it.
	get toolName() {
		try {
			return gfxFor()?.tool.currentToolName$.peek() ?? null;
		}
		catch (e) {
			return null;
		}
	},
	get zoom() {
		try {
			return gfxFor()?.viewport.zoom ?? null;
		}
		catch (e) {
			return null;
		}
	},
	// Insert an image the way a paste does: bytes into the workspace blob store,
	// a native affine:image block pointing at them. Lives here because a
	// chrome-side Blob handed to this compartment trips the Xray checks.
	async insertImage(base64: string, mimeType = 'image/png') {
		let bin = atob(base64);
		let bytes = new Uint8Array(bin.length);
		for (let i = 0; i < bin.length; i++) {
			bytes[i] = bin.charCodeAt(i);
		}
		let sourceId = await store.blobSync.set(new Blob([bytes], { type: mimeType }));
		let notes = store.getModelsByFlavour('affine:note');
		let noteId = notes.length
			? notes[notes.length - 1].id
			: store.addBlock('affine:note', {}, store.root.id);
		return store.addBlock('affine:image', { sourceId, width: 1, height: 1 }, noteId);
	},
	flushSave,
	forceSave() {
		lastSavedUpdate = null;
		return flushSave();
	},
};

// AFFiNE's own theme (theme/affine-theme.css) switches on data-theme; follow
// the app's light / dark, which reaches this page as prefers-color-scheme
{
	let scheme = window.matchMedia('(prefers-color-scheme: dark)');
	let apply = () => document.documentElement.setAttribute('data-theme', scheme.matches ? 'dark' : 'light');
	apply();
	scheme.addEventListener('change', apply);
}

if (IS_ZH) {
	setLocaleTable(zhCN);
}

// The Template tool's panel: our academic set (the open-source engine ships
// none, and AFFiNE's own are online-only)
EdgelessTemplatePanel.templates.extend(academicTemplates(() => collection, IS_ZH));
boot();
