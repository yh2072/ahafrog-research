/**
 * ahafrog-note host boot.
 *
 * HTML is the wire contract with chrome (editorInstance stays the note's
 * setNote() authority). The YDoc is an internal richer-structure channel:
 * on init we decide via fingerprint whether to trust an incoming ydoc or
 * re-import from HTML; on change we export HTML + encode ydoc + stamp the
 * fingerprint of that HTML into the ydoc meta.
 *
 * Boots deferred (loader.js) so the ~20MB bundle never sync-loads.
 */
import '@blocksuite/affine/effects';

import {
	StoreExtensionManager,
	ViewExtensionManager,
} from '@blocksuite/affine-ext-loader';
import { getInternalStoreExtensions } from '@blocksuite/affine/extensions/store';
import { getInternalViewExtensions } from '@blocksuite/affine/extensions/view';
import {
	EditorSettingExtension,
	GeneralSettingSchema,
} from '@blocksuite/affine/shared/services';
import { TestWorkspace } from '@blocksuite/store/test';
import { signal } from '@preact/signals-core';
import * as Y from 'yjs';

import { TextSelection } from '@blocksuite/affine/std';

import { buildCitationSlashExtension } from './citation-slash';
import { buildAskSlashExtension } from '../../shared/editor/ask-slash';
import { ParagraphViewExtension } from '@blocksuite/affine-block-paragraph/view';
import { placeholderFor, isOnlyLine } from './placeholder';
import { mountOutline, type OutlineController } from './outline';
import { buildOutlineSlashExtension } from './outline-slash';
import { captureNewImages, hydrateImages } from './images';
import { createDefaultDoc } from './vendor/create-default-doc';
import { PageEditor } from './vendor/page-editor';
import {
	importHtml, exportHtml, fingerprintHtml, stampFingerprint, readFingerprint,
	decideSource, fragmentToDeltas, appendHtmlBlocks,
} from './adapter';

// Chinese for the engine's own labels. Installed before anything mounts: the
// table is read when a menu builds its items, so a late call would leave
// whatever opened first in English.
import { setLocaleTable, t, getLocaleTable } from '@blocksuite/affine-shared/i18n';
import { zhCN } from '@blocksuite/affine-shared/i18n/zh-CN';

const IS_ZH = /^zh/i.test(new URLSearchParams(location.search).get('lang') || '');
import { SlashMenuExtension } from '@blocksuite/affine-widget-slash-menu';
import { buildSlashMenuItems } from '@blocksuite/affine-widget-slash-menu';

if (!customElements.get('page-editor')) {
	customElements.define('page-editor', PageEditor);
}

const params = new URLSearchParams(location.search);
const itemID = params.get('itemID');
const instanceID = params.get('instanceID');

const els = {
	skeleton: document.getElementById('skeleton'),
	pageRoot: document.getElementById('page-root')!,
	banner: document.getElementById('banner') as HTMLElement,
	bannerText: document.getElementById('banner-text')!,
	bannerDismiss: document.getElementById('banner-dismiss')!,
};

let collection: any = null;
let store: any = null;
let editor: any = null;
let viewManager: any = null;
let readyForSave = false;
let saveTimer: any = null;
let unsub: any = null;
let capturing = false;
// The save currently running, so a second caller can await it instead of
// silently skipping (see flushSave)
let inFlight: Promise<void> | null = null;
let lastHtml: string | null = null;
let loadedItemID: string | null = null;
let lastError: string | null = null;
// Keydowns the undo handler saw -- proves the event reaches this document
let undoKeysSeen = 0;
// When the user last typed, pasted, dropped or undid something here
let lastUserInputAt = 0;
// A change written elsewhere (an agent's file, sync, an AI answer) that lands
// this soon after the user's own input loses to it: replacing the document
// then dropped the keystrokes still inside the save debounce, and wrote an
// older text over the ones that had just been saved
const USER_WINS_MS = 3000;
// Fingerprints of what this page saved lately. Its own save can come back as
// an "external" change -- late, after more typing, or through a second editor
// on the same note -- and that is no one else's version to keep
let recentSaves: string[] = [];

function post(type: string, payload?: any) {
	try {
		parent.postMessage(Object.assign({ type, instanceID, itemID }, payload || {}), '*');
	}
	catch (e) {}
}

function showBanner(text: string | null, isError?: boolean) {
	els.banner.hidden = !text;
	els.bannerText.textContent = text || '';
	els.banner.classList.toggle('is-error', !!isError);
}

function createCollection() {
	let storeManager = new StoreExtensionManager(getInternalStoreExtensions());
	viewManager = new ViewExtensionManager(getInternalViewExtensions());
	// An empty note points at 问问文库, in the app's language (placeholder.ts)
	viewManager.configure(ParagraphViewExtension, {
		getPlaceholder: (model: any) => placeholderFor(model.props.type, isOnlyLine(model), IS_ZH),
	});
	let ws = new TestWorkspace({ id: `ahafrog-note-${itemID || 'none'}` });
	ws.storeExtensions = storeManager.get('store');
	ws.meta.initialize();
	return ws;
}

function disposeCollection() {
	if (unsub) {
		try {
			unsub.unsubscribe();
		}
		catch (e) {}
		unsub = null;
	}
	if (collection) {
		try {
			collection.dispose();
		}
		catch (e) {}
		collection = null;
	}
	store = null;
	editor = null;
}

function newDocFromHtml(html: string) {
	disposeCollection();
	collection = createCollection();
	store = createDefaultDoc(collection, { title: '' });
	// createDefaultDoc only calls Doc.load(), so the store-level
	// lifecycle never runs here either -- same missing undo as the
	// restored-document path above
	store.load();
	importHtml(store, html || '');
	stampFingerprint(store, fingerprintHtml(html || ''));
	// The import is the note as it was opened, not an edit: left in the
	// history, the first Cmd-Z took the whole note away, and the empty page
	// was saved over it (keeping only the wrapper's attributes, which live
	// outside the history). createDefaultDoc resets for the same reason, but
	// before this import
	store.resetHistory();
}

function docFromYdoc(bytes: Uint8Array) {
	disposeCollection();
	collection = createCollection();
	let doc = collection.createDoc('ahafrog-note');
	doc.load();
	Y.applyUpdate(doc.spaceDoc, bytes);
	store = doc.getStore();
	// Store.load(), not just Doc.load(): the store-level lifecycle is what runs
	// each extension's loaded(), and HistoryExtension attaches its observers
	// there. Without it the undo manager records normally but canUndo stays
	// false forever, so every undo path guarded on canUndo silently does
	// nothing -- which is exactly how the editor ended up with no undo.
	store.load();
	if (!store.root) {
		return false;
	}
	return true;
}

function editorSettingDefaults() {
	let defaults;
	try {
		defaults = GeneralSettingSchema.parse({});
	}
	catch (e) {
		defaults = {};
	}
	return signal(defaults);
}

function mount() {
	if (els.skeleton) {
		els.skeleton.hidden = true;
	}
	els.pageRoot.replaceChildren();
	editor = document.createElement('page-editor');
	(editor as any).doc = store;
	(editor as any).specs = [
		...viewManager.get('page'),
		buildCitationSlashExtension(() => post('ahafrognote:request-citation')),
		buildAskSlashExtension(() => post('ahafrognote:request-ask')),
		buildOutlineSlashExtension(() => outline?.toggle()),
		// Drag-handle preview hard-requires this service (std.get); without it
		// dragging any block toasts "Service not found"
		EditorSettingExtension({ setting$: editorSettingDefaults() }),
	];
	els.pageRoot.appendChild(editor);
	if (unsub) {
		try {
			unsub.unsubscribe();
		}
		catch (e) {}
	}
	unsub = store.slots.blockUpdated.subscribe(() => {
		scheduleSave();
		outline?.refresh();
	});
	// Another note in this iframe: an open outline lists its headings
	outline?.refresh();

	// Images fill in after the note is on screen. Failures are ordinary (an
	// attachment that hasn't synced yet), so a placeholder simply says so.
	//
	// After updateComplete, not immediately: `std` is created during the
	// editor's first update, and reading it straight after appendChild finds
	// nothing -- which skipped hydration silently.
	let el: any = editor;
	Promise.resolve(el?.updateComplete)
		.then(() => {
			let std = el?.std;
			post('ahafrognote:image-hydration', { hasStd: !!std });
			if (!std) {
				return undefined;
			}
			return hydrateImages(std, store, requestImage, markImageUnavailable);
		})
		.catch(e => post('ahafrognote:error', { message: 'image hydration: ' + (e?.message || e) }));
}

// token -> resolve, for image replies coming back from chrome
const pendingImages = new Map<string, (v: any) => void>();
let imageToken = 0;

function requestImage(payload: any): Promise<any> {
	return new Promise((resolve) => {
		let token = `img${++imageToken}`;
		pendingImages.set(token, resolve);
		post('ahafrognote:request-image', Object.assign({ token }, payload));
		// A reply that never comes must not hold the note open forever
		setTimeout(() => {
			if (pendingImages.delete(token)) {
				resolve({ error: 'timeout' });
			}
		}, 15000);
	});
}

// token -> resolve, for attachment keys coming back from chrome
const pendingImports = new Map<string, (v: any) => void>();
let importToken = 0;

function requestImageImport(payload: { dataURL: string }): Promise<any> {
	return new Promise((resolve) => {
		let token = `imp${++importToken}`;
		pendingImports.set(token, resolve);
		post('ahafrognote:import-image', Object.assign({ token }, payload));
		// Longer than the read timeout: this writes a file and saves an item,
		// and giving up early would drop the image rather than merely delay it
		setTimeout(() => {
			if (pendingImports.delete(token)) {
				resolve({ error: 'timeout' });
			}
		}, 30000);
	});
}

// An image whose bytes could not be persisted. Unlike a read failure this is
// data loss -- the block is on screen but will not survive the reload -- so it
// is reported loudly rather than left as a placeholder note.
function reportCaptureFailed(blockId: string, reason: string) {
	post('ahafrognote:image-capture-failed', { blockId, reason });
}

function markImageUnavailable(blockId: string, reason: string) {
	// The placeholder stays put; only its label changes, so the note still
	// exports the original tag
	try {
		let block = store?.getBlock?.(blockId);
		let model = block?.model || block;
		if (model?.text?.replace) {
			model.text.replace(0, model.text.length, IS_ZH ? '🖼 图片(未同步)' : '🖼 Image (not synced)');
		}
	}
	catch (e) {}
	post('ahafrognote:image-unavailable', { blockId, reason });
}

function scheduleSave() {
	if (!readyForSave || !store) {
		return;
	}
	clearTimeout(saveTimer);
	saveTimer = setTimeout(flushSave, 500);
}

/**
 * Persist the note.
 *
 * Images the user just inserted are turned into attachments first: until an
 * image has a record, exportHtml drops it, which makes the HTML identical to
 * the previous save and sends writeSave down its unchanged-early-return --
 * losing the ydoc write too. So the capture is not an extra, it is what makes
 * the save happen at all.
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
			post('ahafrognote:error', { message: 'image capture: ' + (e?.message || e) });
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

// The synchronous half of a save, split out so pagehide can still reach it --
// an await there would never resume.
function writeSave(final = false) {
	// Never before the note itself has been loaded: a page closed that early
	// holds an empty document, and saving it would blank the note. (The final
	// save goes straight to chrome now, so this is no longer moot.)
	if (!store || !readyForSave) {
		return;
	}
	try {
		let html = exportHtml(store);
		if (html === lastHtml) {
			return;
		}
		lastHtml = html;
		let fp = fingerprintHtml(html);
		recentSaves.push(fp);
		if (recentSaves.length > 50) {
			recentSaves.shift();
		}
		stampFingerprint(store, fp);
		let bytes = Y.encodeStateAsUpdate(store.spaceDoc);
		let payload = { html, ydocBytes: bytes, fingerprint: fp };
		// As the page goes away a message would never be delivered (chrome
		// listens on this window); chrome left a function to call instead
		let chromeSave = (window as any).__ahafrogChromeSave;
		if (final && typeof chromeSave == 'function') {
			chromeSave(payload);
			return;
		}
		post('ahafrognote:update', payload);
	}
	catch (e: any) {
		showBanner(String(e.message || e), true);
		post('ahafrognote:error', { message: String(e.message || e) });
	}
}

/**
 * The app's note font (note.fontSize / note.fontFamily, or note.tabFontSize
 * in a tab), which chrome sends with init and again on every change. The
 * engine drew every note at its own 15px whatever the user had set: the
 * setting reached only the legacy editor, which listens for a message this
 * host never spoke.
 */
function applyFont(font: any) {
	let style = document.documentElement.style;
	let size = Number(font?.fontSize);
	if (size >= 6 && size <= 72) {
		style.setProperty('--affine-font-base', size + 'px');
	}
	else {
		style.removeProperty('--affine-font-base');
	}
	let family = String(font?.fontFamily || '').trim();
	if (family) {
		// The body stack after it, so CJK and symbols still find a face
		style.setProperty('--affine-font-family', `${family}, var(--af-font-body)`);
	}
	else {
		style.removeProperty('--affine-font-family');
	}
}

/** Whether replacing the document now would cost the user an edit */
function userIsEditing(): boolean {
	if (!store || !readyForSave) {
		return false;
	}
	if (Date.now() - lastUserInputAt < USER_WINS_MS) {
		return true;
	}
	try {
		return exportHtml(store) !== lastHtml;
	}
	catch (e) {
		return false;
	}
}

function isShowing(fp: string): boolean {
	try {
		return !!store && readyForSave && fingerprintHtml(exportHtml(store)) === fp;
	}
	catch (e) {
		return false;
	}
}

/**
 * A change from elsewhere while the user is editing: the user's version is
 * what stays, saved now so the note holds it again, and the other version goes
 * back to chrome, which files it beside the note -- kept, not overwritten.
 */
function keepUserVersion(externalHtml: string) {
	post('ahafrognote:external-rejected', { html: externalHtml });
	clearTimeout(saveTimer);
	lastHtml = null;
	flushSave();
}

function applyInit(html: string, ydocBytes: Uint8Array | null, itemID: string | null) {
	readyForSave = false;
	let hasYdoc = false;
	let storedFp: string | null = null;
	if (ydocBytes && ydocBytes.length && docFromYdoc(new Uint8Array(ydocBytes))) {
		hasYdoc = true;
		storedFp = readFingerprint(store);
	}
	if (decideSource(html || '', storedFp, hasYdoc) === 'html') {
		newDocFromHtml(html || '');
	}
	mount();
	lastHtml = exportHtml(store);
	if (itemID !== loadedItemID) {
		recentSaves = [];
	}
	loadedItemID = itemID;
	readyForSave = true;
	showBanner(null);
}

let readyRetry: any = null;
let initReceived = false;
// True once boot() reached the ready handshake (message listener attached)
let booted = false;

// Insert an inline HTML fragment (citation span, annotation span, ...) at the
// current cursor. Falls back to appending a paragraph if there is no text
// selection (e.g. nothing focused yet).
const BLOCK_TAGS = /<(p|h[1-6]|ul|ol|li|pre|blockquote|table|hr|div|img)\b/i;

function insertFragmentAtCursor(html: string) {
	if (!store || !store.root) {
		return;
	}
	// Block-level fragments (serialized annotations, etc.) append as blocks;
	// bare inline fragments (citations) insert at the cursor.
	if (BLOCK_TAGS.test(html || '')) {
		appendHtmlBlocks(store, html);
		scheduleSave();
		return;
	}
	let deltas = fragmentToDeltas(html);
	if (!deltas.length) {
		return;
	}
	let sel = editor && editor.std ? editor.std.selection.find(TextSelection) : null;
	if (sel && sel.from && sel.from.blockId) {
		let block = store.getBlock(sel.from.blockId);
		let text = block && block.model && block.model.props ? block.model.props.text : null;
		if (text && typeof text.insert === 'function') {
			let index = sel.from.index + (sel.from.length || 0);
			for (let d of deltas) {
				text.insert(d.insert, index, d.attributes || {});
				index += d.insert.length;
			}
			scheduleSave();
			return;
		}
	}
	// Fallback: append a paragraph carrying the fragment.
	let notes = store.getModelsByFlavour('affine:note');
	let noteId = notes.length ? notes[notes.length - 1].id : store.addBlock('affine:note', {}, store.root.id);
	let pid = store.addBlock('affine:paragraph', {}, noteId);
	let model = store.getBlock(pid).model;
	let index = 0;
	for (let d of deltas) {
		model.props.text.insert(d.insert, index, d.attributes || {});
		index += d.insert.length;
	}
	scheduleSave();
}

function onChromeMessage(e: MessageEvent) {
	let d = e.data;
	if (!d || String(d.instanceID) !== String(instanceID)) {
		return;
	}
	if (d.type === 'ahafrognote:insert-html') {
		try {
			insertFragmentAtCursor(d.html || '');
		}
		catch (err: any) {
			lastError = String(err && err.stack || err.message || err);
			post('ahafrognote:error', { message: String(err.message || err) });
		}
		return;
	}
	if (d.type === 'ahafrognote:image-data') {
		let resolve = pendingImages.get(d.token);
		if (resolve) {
			pendingImages.delete(d.token);
			resolve({ bytes: d.bytes, mimeType: d.mimeType, error: d.error });
		}
		return;
	}
	if (d.type === 'ahafrognote:image-imported') {
		let resolve = pendingImports.get(d.token);
		if (resolve) {
			pendingImports.delete(d.token);
			resolve({ attachmentKey: d.attachmentKey, error: d.error });
		}
		return;
	}
	// Chrome is closing the note and is willing to wait. This is the only
	// moment a pending image can still be captured: pagehide reaches writeSave
	// alone, and a round trip to chrome cannot complete during unload.
	if (d.type === 'ahafrognote:flush') {
		clearTimeout(saveTimer);
		// Always answer, even on failure -- chrome waits on this ack, and a
		// silent throw here would stall every close until the timeout
		flushSave()
			.catch(e => post('ahafrognote:error', {
				message: 'flush on close: ' + (e?.message || e)
			}))
			.finally(() => post('ahafrognote:flushed', { token: d.token }));
		return;
	}
	if (d.type === 'ahafrognote:font') {
		applyFont(d.font);
		return;
	}
	if (d.type === 'ahafrognote:init') {
		initReceived = true;
		if (d.font) {
			applyFont(d.font);
		}
		if (d.external && loadedItemID != null && String(d.itemID) === loadedItemID) {
			let incoming = fingerprintHtml(d.html || '');
			// Already on screen: nothing to load
			if (isShowing(incoming)) {
				return;
			}
			// A save of this page arriving late, over newer text: that text is
			// written back, and nothing is filed as someone else's version
			if (recentSaves.includes(incoming)) {
				clearTimeout(saveTimer);
				lastHtml = null;
				flushSave();
				return;
			}
			if (userIsEditing()) {
				keepUserVersion(d.html || '');
				return;
			}
		}
		if (readyRetry) {
			clearInterval(readyRetry);
			readyRetry = null;
		}
		try {
			applyInit(d.html || '', d.ydocBytes || null, d.itemID != null ? String(d.itemID) : null);
		}
		catch (err: any) {
			lastError = String(err && err.stack || err.message || err);
			showBanner(String(err.message || err), true);
			post('ahafrognote:error', { message: String(err.message || err) });
		}
	}
}

// 大纲 / Outline (outline.ts): off until the user opens it
let outline: OutlineController | null = null;

function boot() {
	outline = mountOutline({
		viewport: document.getElementById('viewport')!,
		getRoot: () => store?.root,
		getScroller: () => els.pageRoot,
		zh: IS_ZH,
	});
	// No "Loading note…" banner here: the skeleton already says exactly that,
	// and showing both stacked two copies of one message on screen
	window.addEventListener('message', onChromeMessage);
	window.addEventListener('error', ev => showBanner(String((ev as ErrorEvent).message || 'script error'), true));
	els.bannerDismiss.addEventListener('click', () => showBanner(null));
	// A clicked citation bubbles ahafrog-citation-activate up to the persistent
	// page root; ask chrome to locate the cited item(s) in the library.
	els.pageRoot.addEventListener('ahafrog-citation-activate', (ev) => {
		let raw = (ev as CustomEvent).detail?.citation;
		if (!raw) {
			return;
		}
		let citation;
		try {
			citation = JSON.parse(decodeURIComponent(raw));
		}
		catch (e) {
			return;
		}
		post('ahafrognote:show-citation-item', { citation });
	});
	// Cmd/Ctrl-click on a quoted annotation: chrome opens its PDF at the
	// passage, the way the legacy editor's "Show on Page" did
	els.pageRoot.addEventListener('ahafrog-annotation-activate', (ev) => {
		let raw = (ev as CustomEvent).detail?.annotation;
		if (!raw) {
			return;
		}
		let annotation;
		try {
			annotation = JSON.parse(decodeURIComponent(raw));
		}
		catch (e) {
			return;
		}
		post('ahafrognote:open-annotation', { annotation });
	});
	// writeSave, not flushSave: nothing awaited here would resume, so this takes
	// the synchronous path. An image inserted inside the last save debounce is
	// therefore still lost on an immediate close -- accepted, since a round trip
	// to chrome could not complete during unload either.
	// What counts as the user editing. Capture phase on the document: the
	// editor consumes these on the way up
	for (let type of ['beforeinput', 'compositionstart', 'compositionupdate', 'paste', 'drop', 'cut']) {
		document.addEventListener(type, () => {
			lastUserInputAt = Date.now();
		}, true);
	}
	window.addEventListener('pagehide', () => {
		clearTimeout(saveTimer);
		writeSave(true);
	});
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
		let key = (ev.key || '').toLowerCase();
		if (key === 'z' || key === 'y') {
			undoKeysSeen++;
			lastUserInputAt = Date.now();
		}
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
			post('ahafrognote:error', { message: 'undo/redo: ' + (e?.message || e) });
		}
	}, true);

	// Insert a Zotero citation: Cmd/Ctrl+Shift+K asks chrome to open the
	// quickFormat dialog; the result comes back as ahafrognote:insert-html.
	// Listen in the capture phase on document so we intercept the shortcut
	// before the block editor's keymap consumes it (a bubble-phase window
	// listener never fires -- the editor stops propagation first).
	document.addEventListener('keydown', (ev) => {
		if ((ev.metaKey || ev.ctrlKey) && ev.shiftKey && (ev.key === 'k' || ev.key === 'K')) {
			ev.preventDefault();
			ev.stopPropagation();
			post('ahafrognote:request-citation');
		}
	}, true);
	// Chrome may attach its message listener after we boot, so resend ready
	// until init arrives. Chrome waits up to 30s before falling back to the
	// legacy editor; giving up after ~5s here meant a slow chrome init (debug
	// output, a big library) missed every ready and sat on "Loading note…".
	// Chrome also reads `booted` directly once its listener is up.
	booted = true;
	post('ahafrognote:ready');
	let tries = 0;
	readyRetry = setInterval(() => {
		if (initReceived || ++tries > 300) {
			clearInterval(readyRetry);
			readyRetry = null;
			return;
		}
		post('ahafrognote:ready');
	}, 200);
}

// Debug/test handle -- lets chrome-side tests read the live store and force a
// save without simulating engine input. Harmless in production.
(window as any).__ahafrogNoteHost = {
	get outline() {
		return outline;
	},
	get store() {
		return store;
	},
	get mounted() {
		return !!editor;
	},
	get booted() {
		return booted;
	},
	get loadedItemID() {
		return loadedItemID;
	},
	get lastError() {
		return lastError;
	},
	// The font the note is drawn in, as the engine reads it
	fontState() {
		let style = getComputedStyle(document.documentElement);
		return {
			base: style.getPropertyValue('--affine-font-base').trim(),
			family: style.getPropertyValue('--affine-font-family').trim(),
		};
	},
	requestCitation() {
		post('ahafrognote:request-citation');
	},
	insertFragment(html: string) {
		insertFragmentAtCursor(html);
	},
	// Insert an image the way a paste does: bytes into the workspace blob store,
	// a native affine:image block pointing at them. Lives here rather than in the
	// test because a chrome-side Blob handed to this compartment trips the Xray
	// checks -- and because doing it here exercises the same code path the engine
	// itself takes.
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
	exportHtml() {
		return store ? exportHtml(store) : null;
	},
	// Put a real text selection on the first paragraph, which is what makes the
	// format toolbar build itself. Lives here because constructing a
	// TextSelection needs the engine's own class -- reaching for it from chrome
	// across the Xray boundary does not give a usable constructor.
	selectFirstParagraph(length = 2) {
		let std = (editor as any)?.std;
		let model = store?.getModelsByFlavour('affine:paragraph')[0];
		if (!std || !model) {
			return false;
		}
		std.selection.setGroup('note', [
			new TextSelection({
				from: { blockId: model.id, index: 0, length },
				to: null,
			}),
		]);
		return true;
	},
	// The installed table, so a test can assert on runtime values instead of on
	// the bundle's bytes -- esbuild escapes non-ASCII, so grepping the bundle
	// for '\u6b63\u6587' silently finds nothing while the app is fine.
	localeEntry(source: string) {
		return t(source);
	},
	// How much of the installed table is actually reachable. Not a coverage
	// metric for its own sake: the table is only useful where a render point
	// calls t(), so a number that stops growing while the dictionary grows is
	// the signal that a new surface was added without wiring.
	localeSize() {
		return Object.keys(getLocaleTable()).length;
	},
	// Append text to the first paragraph, the way typing does -- so a test can
	// make a real, undoable edit without synthesising keystrokes
	insertText(text: string) {
		let model = store?.getModelsByFlavour('affine:paragraph')[0];
		if (!model?.text) {
			return false;
		}
		model.text.insert(text, model.text.length);
		return true;
	},
	// Undo state as the store reports it, so a test can tell "the key never
	// arrived" apart from "there was nothing to undo".
	undoState() {
		if (!store) {
			return null;
		}
		// Both the signal and the manager underneath it: the signal is only
		// refreshed by observers the extension attaches in loaded(), so a host
		// that never triggers that lifecycle sees false while the manager has
		// a full stack
		let mgr = null;
		try {
			mgr = store.history?.undoManager || null;
		}
		catch (e) {}
		return {
			canUndo: !!store.canUndo,
			canRedo: !!store.canRedo,
			hasUndoFn: typeof store.undo === 'function',
			managerCanUndo: mgr ? mgr.canUndo() : null,
			stackSize: mgr ? mgr.undoStack.length : null,
			blocks: (store.getModelsByFlavour?.('affine:paragraph') || []).length,
		};
	},
	// Undo through the manager, ignoring the signal
	forceUndo() {
		try {
			let mgr = store?.history?.undoManager;
			if (mgr && mgr.canUndo()) {
				mgr.undo();
				return true;
			}
		}
		catch (e) {}
		return false;
	},
	// Drive undo the way the key handler does, skipping the keyboard entirely
	undo() {
		if (store?.canUndo) {
			store.undo();
			return true;
		}
		return false;
	},
	// Count keydowns the handler actually saw, so a test can prove the event
	// reaches this document at all
	get undoKeysSeen() {
		return undoKeysSeen;
	},
	// The slash menu as the widget would build it: same SlashMenuExtension
	// config, same buildSlashMenuItems. Stops short of the keystroke that opens
	// the popover, so it proves the copy, not the trigger.
	slashMenuItems() {
		let std = (editor as any)?.std;
		if (!std || !store?.root) {
			return null;
		}
		let ext = std.get(SlashMenuExtension);
		let model = store.getModelsByFlavour('affine:paragraph')[0] || store.root;
		let ctx = { std, model };
		let items = typeof ext.config.items === 'function'
			? ext.config.items(ctx)
			: ext.config.items;
		return buildSlashMenuItems(items, ctx).map((i: any) => ({
			name: i.name,
			nameSource: i.nameSource,
			description: i.description,
			group: i.group,
		}));
	},
	flushSave,
	// Force a save even when the exported HTML is unchanged (tests can't easily
	// drive real engine edits). Returns flushSave's promise so a test can await
	// the image capture rather than poll for an attachment that is still being
	// written.
	forceSave() {
		lastHtml = null;
		return flushSave();
	},
};

// The app's interface language (Ahafrog.AF.I18n.surfaceLocale(), passed by
// elements/noteEditor.js as ?lang=). The engine's copy is English at the
// source, so English needs nothing and Chinese installs the table -- the
// host never picks a language of its own.
if (IS_ZH) {
	setLocaleTable(zhCN);
	setLocaleTable({
		'Insert Citation': '插入引用',
		'Search your library and insert a citation.': '搜索文献库并插入引用。',
		'Outline': '大纲',
		"Show the note's headings beside it; click one to jump there.": '在笔记旁显示标题大纲，点击跳转。',
		'Cmd/Ctrl-click to show it in the PDF': '⌘/Ctrl+点击：在 PDF 中定位这段标注',
	});
}
document.documentElement.lang = IS_ZH ? 'zh-CN' : 'en';
boot();
