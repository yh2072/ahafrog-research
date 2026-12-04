"use strict";

// The board's keyboard shortcuts. Most of the keys are the engine's own
// (EdgelessPageKeyboardManager); the canvas host adds the cold-start flag that
// makes them reachable, the bare 0/1 zoom keys and the ? sheet -- see the
// shortcut notes in features/capture/canvas/src/boot.ts.
describe("Canvas tool shortcuts", function () {
	this.timeout(180000);
	var win, inst, cw, host;

	let deep = (root, sel, out = []) => {
		for (let el of root.querySelectorAll('*')) {
			if (el.matches(sel)) out.push(el);
			if (el.shadowRoot) deep(el.shadowRoot, sel, out);
		}
		return out;
	};

	// The engine's keymap falls back to base[keyCode] to recover a key's
	// lowercase name, so a synthetic event without one misses Shift+P
	let KEYCODE = { ' ': 32, '0': 48, '1': 49, '?': 191, '=': 187, '-': 189 };
	// event.code too: the engine's hold-to-pan reads that one, not key
	let PHYSICAL = { ' ': 'Space', '0': 'Digit0', '1': 'Digit1' };
	function init(key, opts) {
		let keyCode = KEYCODE[key] || key.toUpperCase().charCodeAt(0);
		let code = PHYSICAL[key] || (/^[a-z]$/i.test(key) ? 'Key' + key.toUpperCase() : undefined);
		return Object.assign({ key, code, keyCode, which: keyCode, bubbles: true, composed: true, cancelable: true }, opts);
	}

	function press(key, opts = {}) {
		cw.document.dispatchEvent(new cw.KeyboardEvent('keydown', init(key, opts)));
	}

	function release(key, opts = {}) {
		cw.document.dispatchEvent(new cw.KeyboardEvent('keyup', init(key, opts)));
	}

	let zoom = () => Math.round(host.zoom * 100) / 100;

	before(async function () {
		win = await loadZoteroPane();
		win.resizeTo(1440, 900);
		await Ahafrog.Projects.setRoot(await getTempDirectory());
		let c = await createDataObject('collection', { name: 'Keys' });
		let file = await Ahafrog.Canvas.Files.create(c, 'Board');
		inst = await Ahafrog.Canvas.open({ file, collection: c, window: win });
		for (let i = 0; i < 100 && !host?.mounted; i++) {
			await Zotero.Promise.delay(100);
			host = inst._iframe?.contentWindow?.wrappedJSObject?.__ahafrogCanvasHost;
		}
		cw = inst._iframe.contentWindow;
		await Zotero.Promise.delay(1500);
	});

	after(function () {
		win.Zotero_Tabs.close(inst.tabID);
		win.close();
	});

	// First, before anything has clicked or hovered the board: the engine's
	// dispatcher used to stay inactive until a pointer crossed into it, which
	// is why opening the canvas and pressing P appeared to do nothing
	it("answers a tool key before the board has been touched", async function () {
		press('p');
		await Zotero.Promise.delay(300);
		assert.equal(host.toolName, 'brush', 'P switched to the pen with nothing clicked');
	});

	it("binds the tools everyone has the muscle memory for", async function () {
		let expected = [
			['v', 'default'],
			['p', 'brush'],
			['e', 'eraser'],
			['t', 'text'],
			['s', 'shape'],
			['c', 'connector'],
			['f', 'frame'],
			['n', 'affine:note'],
			['h', 'pan'],
		];
		for (let [key, tool] of expected) {
			press(key);
			await Zotero.Promise.delay(250);
			assert.equal(host.toolName, tool, key + ' selects ' + tool);
		}
		// The pen's second key
		press('p');
		await Zotero.Promise.delay(200);
		press('P', { shiftKey: true });
		await Zotero.Promise.delay(250);
		assert.equal(host.toolName, 'highlighter', 'Shift+P reaches the highlighter');
	});

	it("pans while Space is held and goes back on release", async function () {
		press('v');
		await Zotero.Promise.delay(200);
		press(' ');
		await Zotero.Promise.delay(250);
		assert.equal(host.toolName, 'pan', 'held Space pans');
		release(' ');
		await Zotero.Promise.delay(250);
		assert.equal(host.toolName, 'default', 'releasing it gives the tool back');
	});

	it("zooms to fit with 0 and back to 100% with 1", async function () {
		press('v');
		await Zotero.Promise.delay(150);
		// Something big enough that fitting it has to zoom out: fitToScreen is
		// capped at 100%, so a small board would stay at 1 and prove nothing
		let store = host.store;
		let before = store.getModelsByFlavour('affine:note').length;
		// cloneInto: props handed across the chrome boundary have to be a
		// content-side object, or the engine reads nothing off them
		store.addBlock('affine:note',
			Cu.cloneInto({ xywh: '[0,0,4000,3000]', displayMode: 'edgeless' }, cw),
			store.root.id);
		await Zotero.Promise.delay(400);
		assert.equal(store.getModelsByFlavour('affine:note').length, before + 1,
			'the big note is on the board');

		press('=', { metaKey: true });
		await Zotero.Promise.delay(600);
		assert.isAbove(zoom(), 1, 'the engine still owns Cmd+=');

		press('0');
		await Zotero.Promise.delay(900);
		assert.isBelow(zoom(), 1, '0 fits the board in the window');

		press('1');
		await Zotero.Promise.delay(900);
		assert.equal(zoom(), 1, '1 goes back to 100%');
	});

	// The user types Chinese: swallowing a keystroke mid-composition would
	// eat the candidate they were picking
	it("keeps its hands off a keystroke the input method is composing", async function () {
		press('v');
		await Zotero.Promise.delay(200);
		let before = zoom();
		press('0', { isComposing: true });
		press('1', { keyCode: 229, which: 229 });
		await Zotero.Promise.delay(500);
		assert.equal(zoom(), before, 'neither composing keystroke moved the viewport');

		press('p', { isComposing: true });
		await Zotero.Promise.delay(300);
		assert.equal(host.toolName, 'default', 'nor did one change the tool');
	});

	it("writes the keys down, opened with ? and closed with Escape", async function () {
		let sheet = cw.document.getElementById('shortcuts');
		assert.ok(sheet, 'the sheet is in the page');
		assert.isTrue(sheet.hidden, 'closed to begin with');

		press('?', { shiftKey: true });
		await Zotero.Promise.delay(300);
		assert.isFalse(sheet.hidden, '? opens it');

		let rows = [...sheet.querySelectorAll('.shortcuts-row')];
		assert.isAtLeast(rows.length, 20, 'every key is listed');
		let keys = rows.map(r => r.querySelector('kbd').textContent);
		for (let key of ['V', 'P', 'E', 'T', 'S', 'C', 'F', 'Space', '0', '1']) {
			assert.include(keys, key, key + ' is written down');
		}
		assert.ok(rows.every(r => r.querySelector('span').textContent.trim()),
			'each key says what it does');

		press('Escape');
		await Zotero.Promise.delay(300);
		assert.isTrue(sheet.hidden, 'Escape closes it');

		// And the toolbar button, for anyone who never finds ?
		let button = cw.document.querySelector('.canvas-keys-button');
		assert.ok(button, 'the toolbar offers the list too');
		button.click();
		await Zotero.Promise.delay(300);
		assert.isFalse(sheet.hidden, 'the button opens it');
		cw.document.getElementById('shortcuts-close').click();
		await Zotero.Promise.delay(300);
		assert.isTrue(sheet.hidden, 'and its × closes it');
	});

	it("shows the sheet (snapshot review)", async function () {
		let dir = Services.env.get('AF_SNAPSHOT_DIR');
		if (!dir) {
			this.skip();
		}
		press('?', { shiftKey: true });
		await Zotero.Promise.delay(600);
		await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
		let canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
		canvas.width = win.innerWidth;
		canvas.height = win.innerHeight;
		canvas.getContext('2d').drawWindow(win, 0, 0, canvas.width, canvas.height, 'rgb(255,255,255)', 0x04 | 0x02);
		let bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0));
		await IOUtils.write(PathUtils.join(dir, 'shortcuts-sheet.png'), bytes);
		press('Escape');
		await Zotero.Promise.delay(300);
	});

	it("hands the keys back to the board after the sheet closes", async function () {
		press('v');
		await Zotero.Promise.delay(200);
		press('?', { shiftKey: true });
		await Zotero.Promise.delay(300);
		press('Escape');
		await Zotero.Promise.delay(300);
		press('e');
		await Zotero.Promise.delay(300);
		assert.equal(host.toolName, 'eraser', 'E still works once the sheet is gone');
	});
});
