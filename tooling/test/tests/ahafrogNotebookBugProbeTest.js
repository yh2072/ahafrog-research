"use strict";

// Probe, not a feature test. Two user-reported bugs -- "text will not copy out
// to another app" and "images will not delete" -- each have several plausible
// causes, and the fix is different for each. This measures which one is true in
// the real app rather than reasoning about it from the engine's source.
//
// Nothing here asserts a desired behaviour yet; it asserts only that the
// measurement happened, and logs the reading. Delete this file once the bugs
// are fixed and real regression tests exist.
describe("ahafrog notebook bug probe", function () {
	var win, zp;

	before(async function () {
		win = await loadZoteroPane();
		zp = win.ZoteroPane;
	});

	after(function () {
		win.close();
	});

	// A genuinely decodable 1x1 PNG -- the engine reads the image's real size
	// when it builds the block, so a truncated header fails the swap
	const PNG_BYTES = new Uint8Array([
		137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1,
		0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84,
		120, 218, 99, 252, 207, 192, 80, 15, 0, 4, 133, 1, 128, 132, 169, 140, 33,
		0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130
	]);

	/**
	 * Open a note in the block-engine host and wait until it has really mounted.
	 *
	 * Returns a getter for the content window rather than the window: the iframe
	 * is reused between notes, and a cached reference ends up watching a document
	 * that will never change again.
	 */
	async function openBlockEngineNote(note) {
		await zp.selectItem(note.id);
		let ne = win.document.getElementById('zotero-note-editor');
		while (ne.item != note) {
			await Zotero.Promise.delay(50);
			ne = win.document.getElementById('zotero-note-editor');
		}
		await new Zotero.Promise(r => ne.onInit(() => r()));
		let currentWindow = () => ne._iframe.contentWindow;
		await waitForCallback(
			() => currentWindow().document.querySelector('editor-host'),
			50,
			15
		);
		return currentWindow;
	}

	function clearClipboard() {
		Services.clipboard.emptyClipboard(Services.clipboard.kGlobalClipboard);
	}

	function readClipboard() {
		return {
			plain: Zotero.Utilities.Internal.getClipboard('text/plain'),
			html: Zotero.Utilities.Internal.getClipboard('text/html')
		};
	}

	it("should report why an image block does or does not delete", async function () {
		this.timeout(60000);
		let note = await createDataObject('item', { itemType: 'note', note: '<p>x</p>' });
		let att = await Zotero.Attachments.importEmbeddedImage({
			blob: new Blob([PNG_BYTES], { type: 'image/png' }),
			parentItemID: note.id
		});
		note.setNote(
			`<div data-schema-version="9"><p>before</p>`
			+ `<p><img data-attachment-key="${att.key}" width="120"/></p>`
			+ `<p>after</p></div>`
		);
		await note.saveTx();

		let currentWindow = await openBlockEngineNote(note);
		// Hydration is a round trip to chrome per image; give it room
		await waitForCallback(
			() => currentWindow().document.querySelector('affine-image'),
			200,
			40
		);

		// Run inside the iframe's own realm: reaching in from chrome crosses an
		// Xray boundary, and a failure there says nothing about what the page
		// itself does when the user clicks.
		let report = JSON.parse(await currentWindow().eval(`(async () => {
			const sleep = ms => new Promise(r => setTimeout(r, ms));
			const out = {};
			const host = document.querySelector('editor-host');
			const imageEl = document.querySelector('affine-image');
			out.foundHost = !!host;
			out.foundImage = !!imageEl;
			if (!host || !imageEl) {
				return JSON.stringify(out);
			}
			const std = host.std;
			const blockId = imageEl.blockId || imageEl.model?.id;
			out.blockId = blockId;
			out.readonly = !!std.store.readonly;
			out.imageBlocksBefore = document.querySelectorAll('affine-image').length;

			// 1. Does a plain user click select the image? This is what the
			//    delete keymap is gated on -- Delete/Backspace no-op unless an
			//    ImageSelection points at this block.
			const target = imageEl.querySelector('img') || imageEl;
			const rect = target.getBoundingClientRect();
			out.imageRect = { w: Math.round(rect.width), h: Math.round(rect.height) };
			const at = {
				clientX: Math.round(rect.left + rect.width / 2),
				clientY: Math.round(rect.top + rect.height / 2),
				bubbles: true, composed: true, cancelable: true,
				pointerId: 1, isPrimary: true, button: 0, buttons: 1
			};
			target.dispatchEvent(new PointerEvent('pointerdown', at));
			target.dispatchEvent(new PointerEvent('pointerup', { ...at, buttons: 0 }));
			target.dispatchEvent(new MouseEvent('click', { ...at, buttons: 0 }));
			await sleep(300);
			out.selectionAfterClick = std.selection.value.map(s => s.type);
			out.resizeableAfterClick = !!imageEl.resizeable$?.peek?.();

			// 2. Force the selection the engine wants, in case the click path is
			//    the broken half -- this separates "cannot select" from
			//    "cannot delete".
			try {
				const { ImageSelection } = await import('@blocksuite/affine-shared/selection');
				std.selection.setGroup('note', [
					std.selection.create(ImageSelection, { blockId })
				]);
				out.forcedSelection = true;
			}
			catch (e) {
				// The bundle may not expose the module by that specifier; fall
				// back to asking the block component to select itself
				out.forcedSelectionError = String(e && e.message || e);
				try {
					const existing = std.selection.value.find(s => s.type === 'image');
					out.forcedSelection = !!existing;
				}
				catch (e2) {
					out.forcedSelection = false;
				}
			}
			await sleep(100);
			out.selectionBeforeKey = std.selection.value.map(s => s.type);
			out.resizeableBeforeKey = !!imageEl.resizeable$?.peek?.();

			// 3. Does Backspace reach the block's hotkey and delete it? Track
			//    defaultPrevented too: if nothing consumes the key it falls
			//    through to the chrome window, where Zotero binds Delete to
			//    "move item to trash".
			const key = new KeyboardEvent('keydown', {
				key: 'Backspace', code: 'Backspace',
				bubbles: true, composed: true, cancelable: true
			});
			(document.activeElement || host).dispatchEvent(key);
			await sleep(400);
			out.backspaceDefaultPrevented = key.defaultPrevented;
			out.imageBlocksAfterBackspace = document.querySelectorAll('affine-image').length;

			// 4. And what does the document say now -- the DOM could be stale
			const store = host.store || imageEl.model?.store;
			out.imageModelsAfter = (store?.getModelsByFlavour?.('affine:image') || []).length;
			return JSON.stringify(out);
		})()`));

		Zotero.debug('NOTEBOOK-PROBE image-delete ' + JSON.stringify(report));

		// The saved HTML is the other half: a block can vanish from the editor
		// and still come back on reopen if the save path does not notice.
		await Zotero.Promise.delay(2000);
		let saved = note.getNote();
		Zotero.debug('NOTEBOOK-PROBE saved-html ' + JSON.stringify({
			stillHasImg: /<img/.test(saved),
			html: saved.slice(0, 400)
		}));

		assert.isTrue(report.foundImage, 'probe needs a hydrated image block to measure');
		await note.eraseTx();
	});

	it("should report what a copy actually puts on the system clipboard", async function () {
		this.timeout(60000);
		let note = await createDataObject('item', {
			itemType: 'note',
			note: '<div data-schema-version="9"><p>COPYPROBE alpha beta</p></div>'
		});
		let currentWindow = await openBlockEngineNote(note);
		await Zotero.Promise.delay(1500);

		clearClipboard();

		// A real Cmd+C carries transient user activation; a dispatched event
		// does not, and navigator.clipboard.write() refuses without it. Grant it
		// from chrome so the measurement is about the engine's copy path rather
		// than about the test being a test.
		let notified = false;
		try {
			currentWindow().document.notifyUserGestureActivation();
			notified = true;
		}
		catch (e) {
			Zotero.debug('NOTEBOOK-PROBE could not grant activation: ' + e);
		}

		let report = JSON.parse(await currentWindow().eval(`(async () => {
			const sleep = ms => new Promise(r => setTimeout(r, ms));
			const out = {};
			const host = document.querySelector('editor-host');
			out.foundHost = !!host;
			if (!host) return JSON.stringify(out);
			const std = host.std;

			// What the async clipboard path needs, measured in this realm
			out.hasClipboardWrite = typeof navigator.clipboard?.write === 'function';
			out.hasClipboardItem = typeof ClipboardItem === 'function';
			out.isSecureContext = self.isSecureContext;
			out.userActivationActive = !!navigator.userActivation?.isActive;

			// Select the paragraph's text the way a user drag would
			const para = document.querySelector('affine-paragraph');
			const rich = para?.querySelector('rich-text');
			const inline = rich?.inlineEditor;
			out.foundParagraph = !!para;
			out.foundInlineEditor = !!inline;

			// The event dispatcher drops every event unless it considers itself
			// active, and it only becomes active once the host has seen a
			// pointerdown/click/focusin. Reproduce that first -- otherwise the
			// measurement says "no copy handler" when the truth is "no click".
			out.activeBeforeClick = !!std.event.active;
			const rect = (rich || para).getBoundingClientRect();
			const at = {
				clientX: Math.round(rect.left + 5),
				clientY: Math.round(rect.top + rect.height / 2),
				bubbles: true, composed: true, cancelable: true,
				pointerId: 1, isPrimary: true, button: 0, buttons: 1
			};
			const clickTarget = rich || para;
			clickTarget.dispatchEvent(new PointerEvent('pointerdown', at));
			clickTarget.dispatchEvent(new PointerEvent('pointerup', { ...at, buttons: 0 }));
			clickTarget.dispatchEvent(new MouseEvent('click', { ...at, buttons: 0 }));
			await sleep(200);
			out.activeAfterClick = !!std.event.active;

			if (inline) {
				inline.focusEnd();
				inline.setInlineRange({ index: 0, length: 9 });
				await sleep(200);
			}
			out.activeBeforeCopy = !!std.event.active;
			out.selectionBeforeCopy = std.selection.value.map(s => s.type);
			// What the DOM itself thinks is selected -- if the engine's copy
			// path is bypassed entirely, this is what a native copy would take
			out.domSelectionText = String(document.getSelection() || '').slice(0, 40);

			// Dispatch on the host itself: the engine's event dispatcher only
			// sees events inside the editor, and the previous run's dispatch
			// from document.activeElement never reached it
			const dt = new DataTransfer();
			const ev = new ClipboardEvent('copy', {
				clipboardData: dt, bubbles: true, composed: true, cancelable: true
			});
			host.dispatchEvent(ev);
			out.copyDefaultPrevented = ev.defaultPrevented;
			// Whatever the engine put on the synchronous DataTransfer -- this is
			// the path that would survive without the async clipboard API
			out.dataTransferTypes = Array.from(dt.types || []);
			out.dataTransferPlain = dt.getData('text/plain');
			// The write is async and several awaits deep; wait past it
			await sleep(1500);
			out.userActivationAfter = !!navigator.userActivation?.isActive;
			return JSON.stringify(out);
		})()`));

		// Read before any further write, or the probe overwrites the very thing
		// it is measuring -- which is exactly what the first run of this did
		let clipAfterEngineCopy = readClipboard();

		// Now, separately, whether the raw API works at all from this realm.
		// Only meaningful once the engine's own result has been read.
		let raw = JSON.parse(await currentWindow().eval(`(async () => {
			const out = {};
			try {
				await navigator.clipboard.write([new ClipboardItem({
					'text/plain': new Blob(['RAWPROBE'], { type: 'text/plain' })
				})]);
				out.rawWriteWorked = true;
			}
			catch (e) {
				out.rawWriteWorked = false;
				out.rawWriteError = String(e && (e.name + ': ' + e.message) || e);
			}
			return JSON.stringify(out);
		})()`));

		Zotero.debug('NOTEBOOK-PROBE copy ' + JSON.stringify({
			notified, report, clipAfterEngineCopy, raw
		}));

		assert.isTrue(report.foundHost, 'probe needs a mounted editor to measure');
		await note.eraseTx();
	});

	// The question the previous test cannot answer: a dispatched event carries
	// no user activation, and the probe had to grant it by hand. A real Cmd+C
	// may or may not grant it -- Gecko does not treat every keystroke as an
	// activation, and the engine's copy silently writes nothing without one.
	// sendKeyEvent produces a trusted event, which is the only honest way to ask.
	it("should report whether a real Cmd+C carries user activation", async function () {
		this.timeout(60000);
		let note = await createDataObject('item', {
			itemType: 'note',
			note: '<div data-schema-version="9"><p>TRUSTEDPROBE gamma</p></div>'
		});
		let currentWindow = await openBlockEngineNote(note);
		await Zotero.Promise.delay(1500);

		clearClipboard();

		// Click into the editor and select, without granting activation
		await currentWindow().eval(`(async () => {
			const sleep = ms => new Promise(r => setTimeout(r, ms));
			const host = document.querySelector('editor-host');
			const para = document.querySelector('affine-paragraph');
			const rich = para?.querySelector('rich-text');
			const rect = (rich || para).getBoundingClientRect();
			const at = {
				clientX: Math.round(rect.left + 5),
				clientY: Math.round(rect.top + rect.height / 2),
				bubbles: true, composed: true, cancelable: true,
				pointerId: 1, isPrimary: true, button: 0, buttons: 1
			};
			const t = rich || para;
			t.dispatchEvent(new PointerEvent('pointerdown', at));
			t.dispatchEvent(new PointerEvent('pointerup', { ...at, buttons: 0 }));
			t.dispatchEvent(new MouseEvent('click', { ...at, buttons: 0 }));
			await sleep(200);
			rich?.inlineEditor?.focusEnd();
			rich?.inlineEditor?.setInlineRange({ index: 0, length: 13 });
			await sleep(200);

			// Record what the real key and copy events see, from inside the page
			window.__probe = { keys: [], copies: [], rejections: [], errors: [] };
			document.addEventListener('keydown', (e) => {
				window.__probe.keys.push({
					trusted: e.isTrusted, key: e.key, meta: e.metaKey, ctrl: e.ctrlKey,
					activation: !!navigator.userActivation?.isActive
				});
			}, true);
			document.addEventListener('copy', (e) => {
				window.__probe.copies.push({
					trusted: e.isTrusted,
					activation: !!navigator.userActivation?.isActive,
					// The engine's copy is fire-and-forget, so its state at the
					// moment of the event is the only place to catch a bail-out
					dispatcherActive: !!host.std.event.active,
					selection: host.std.selection.value.map(s => s.type),
					domSelection: String(document.getSelection() || '').slice(0, 40)
				});
				// Read defaultPrevented after the engine's own handler has run
				setTimeout(() => {
					const last = window.__probe.copies[window.__probe.copies.length - 1];
					if (last) last.defaultPrevented = e.defaultPrevented;
				}, 0);
			}, true);
			// The async write's failure has nowhere to surface but here
			window.addEventListener('unhandledrejection', (e) => {
				window.__probe.rejections.push(String(
					e.reason && (e.reason.name + ': ' + e.reason.message) || e.reason
				));
			});
			window.addEventListener('error', (e) => {
				window.__probe.errors.push(String(e.message || e));
			});
			return 'ok';
		})()`);

		// A trusted Cmd+C (Ctrl+C off macOS). nsIDOMWindowUtils.sendKeyEvent is
		// gone in this Gecko; TextInputProcessor is what still produces a key
		// event the platform treats as real.
		function sendTrustedCopyKey() {
			let tip = Components.classes["@mozilla.org/text-input-processor;1"]
				.createInstance(Components.interfaces.nsITextInputProcessor);
			tip.beginInputTransactionForTests(currentWindow());
			let KeyboardEvent = currentWindow().KeyboardEvent;
			// The modifier has to be pressed as its own key first -- passing
			// metaKey in the init of the 'c' event is ignored, which an earlier
			// run showed as meta:false on a key that was supposed to hold Cmd
			let modInit = Zotero.isMac
				? { key: 'Meta', code: 'MetaLeft', keyCode: 224 }
				: { key: 'Control', code: 'ControlLeft', keyCode: 17 };
			let modEv = new KeyboardEvent('', modInit);
			tip.keydown(modEv);
			let cEv = new KeyboardEvent('', { key: 'c', code: 'KeyC', keyCode: 67 });
			tip.keydown(cEv);
			tip.keyup(cEv);
			tip.keyup(modEv);
		}

		// One copy is not a measurement: an earlier run of this probe put the
		// note's text on the clipboard and the run before it left the clipboard
		// empty, on the same code path. Repeat it and report the hit rate --
		// intermittent is a different bug, and a different fix, from broken.
		currentWindow().focus();
		let attempts = [];
		let sent = true;
		for (let i = 0; i < 6; i++) {
			clearClipboard();
			try {
				sendTrustedCopyKey();
			}
			catch (e) {
				sent = String(e);
				break;
			}
			await Zotero.Promise.delay(1200);
			let clip = readClipboard();
			attempts.push({
				i,
				plain: clip.plain,
				gotHtml: !!clip.html
			});
		}

		let seen = JSON.parse(await currentWindow().eval(
			'JSON.stringify(window.__probe || null)'
		));
		let hits = attempts.filter(a => a.plain).length;
		Zotero.debug('NOTEBOOK-PROBE trusted-copy ' + JSON.stringify({
			sent, hits, of: attempts.length, attempts, seen
		}));

		assert.isNotNull(seen, 'probe listeners should have been installed');
		await note.eraseTx();
	});

	// The AI notebook's conversation is plain HTML inside the XUL window -- no
	// block engine, no async clipboard. If Cmd+C fails there too then the cause
	// is the window, not the engine, and the fix is a different one entirely.
	it("should report whether Cmd+C copies from plain HTML in the XUL window", async function () {
		this.timeout(30000);
		let doc = win.document;

		// Stand in for a rendered answer bubble: an html div in the XUL
		// document, styled selectable the way _aiConversation.scss does
		let host = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div');
		host.id = 'xul-copy-probe';
		host.textContent = 'XULCOPYPROBE delta';
		host.style.userSelect = 'text';
		host.style.MozUserSelect = 'text';
		doc.documentElement.append(host);

		let sel = win.getSelection();
		sel.removeAllRanges();
		let range = doc.createRange();
		range.selectNodeContents(host);
		sel.addRange(range);

		let report = {
			selectionText: String(sel).slice(0, 40),
			// Whether the window even has a controller willing to do a copy --
			// a XUL document with no editable focus may simply have none
			copyCommandEnabled: null,
			copyEventSeen: false,
			copyEventTrusted: null
		};
		try {
			let controller = win.document.commandDispatcher
				.getControllerForCommand('cmd_copy');
			report.copyCommandEnabled = !!controller
				&& controller.isCommandEnabled('cmd_copy');
		}
		catch (e) {
			report.copyCommandEnabled = 'error: ' + e;
		}

		let onCopy = (e) => {
			report.copyEventSeen = true;
			report.copyEventTrusted = e.isTrusted;
		};
		doc.addEventListener('copy', onCopy, true);

		clearClipboard();
		try {
			let tip = Components.classes["@mozilla.org/text-input-processor;1"]
				.createInstance(Components.interfaces.nsITextInputProcessor);
			tip.beginInputTransactionForTests(win);
			let modInit = Zotero.isMac
				? { key: 'Meta', code: 'MetaLeft', keyCode: 224 }
				: { key: 'Control', code: 'ControlLeft', keyCode: 17 };
			let modEv = new win.KeyboardEvent('', modInit);
			tip.keydown(modEv);
			let cEv = new win.KeyboardEvent('', { key: 'c', code: 'KeyC', keyCode: 67 });
			tip.keydown(cEv);
			tip.keyup(cEv);
			tip.keyup(modEv);
			report.sent = true;
		}
		catch (e) {
			report.sent = String(e);
		}
		await Zotero.Promise.delay(1200);
		let viaKey = readClipboard();

		// And whether asking the window to do it directly fares any better --
		// this is what a context-menu "Copy" would go through
		clearClipboard();
		try {
			win.goDoCommand('cmd_copy');
			report.goDoCommandThrew = false;
		}
		catch (e) {
			report.goDoCommandThrew = String(e);
		}
		await Zotero.Promise.delay(500);
		let viaCommand = readClipboard();

		doc.removeEventListener('copy', onCopy, true);
		host.remove();

		Zotero.debug('NOTEBOOK-PROBE xul-copy ' + JSON.stringify({
			report, viaKey, viaCommand
		}));

		assert.equal(report.selectionText, 'XULCOPYPROBE delta',
			'probe needs a live selection to measure');
	});
});
