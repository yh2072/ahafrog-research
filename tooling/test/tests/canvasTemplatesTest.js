"use strict";

// The board's Template tool with the academic set (canvas/src/academic-templates.ts).
describe("Canvas academic templates", function () {
	this.timeout(180000);
	var win, inst, cw, host;

	let deep = (root, sel, out = []) => {
		for (let el of root.querySelectorAll('*')) {
			if (el.matches(sel)) out.push(el);
			if (el.shadowRoot) deep(el.shadowRoot, sel, out);
		}
		return out;
	};

	// Every spec in canvas/src/academic-templates.ts, in the order the panel
	// lists them: survey, frame, build, run, write, submit, and the weekly board
	let EXPECTED = [
		'Literature matrix',
		'Literature taxonomy',
		'Related work map',
		'Conceptual framework',
		'Research question tree',
		'System architecture',
		'Data pipeline',
		'Experiment design',
		'Ablation grid',
		'Paper outline (IMRaD)',
		'Reproducibility checklist',
		'Submission timeline',
		'Rebuttal board',
		'Group meeting board',
	];

	before(async function () {
		win = await loadZoteroPane();
		win.resizeTo(1440, 900);
		Zotero.Prefs.set('browser.theme.toolbar-theme', 1, true);
		await Ahafrog.Projects.setRoot(await getTempDirectory());
		let c = await createDataObject('collection', { name: 'Templates' });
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
		Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
		win.Zotero_Tabs.close(inst.tabID);
		win.close();
	});

	it("offers the academic templates from the toolbar, each with a preview", async function () {
		let button = deep(cw.document, 'edgeless-template-button')[0];
		assert.ok(button, 'the Template tool is back on the toolbar');
		let target = button.shadowRoot?.querySelector('edgeless-toolbar-button') || button;
		target.click();
		let panel;
		let cards = [];
		for (let i = 0; i < 50 && cards.length < EXPECTED.length; i++) {
			await Zotero.Promise.delay(200);
			panel = deep(cw.document, 'edgeless-templates-panel')[0];
			cards = panel ? deep(panel.shadowRoot || panel, '.template-item') : [];
		}
		assert.lengthOf(cards, EXPECTED.length, 'every academic template');
		assert.ok(cards.every(card => card.querySelector('img')?.getAttribute('src')?.startsWith('data:image/svg+xml')),
			'each card has its preview');
		// The test profile runs the English surface, so these are the English
		// halves of the name pairs
		let names = [...panel.wrappedJSObject._templates].map(t => t.name);
		for (let name of EXPECTED) {
			assert.include(names, name, name + ' is on the panel');
		}
		assert.lengthOf(new Set(names), names.length, 'no two templates share a name');
	});

	async function shoot(name) {
		let dir = Services.env.get('AF_SNAPSHOT_DIR');
		if (!dir) {
			return;
		}
		await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
		await Zotero.Promise.delay(1200);
		let canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
		canvas.width = win.innerWidth;
		canvas.height = win.innerHeight;
		canvas.getContext('2d').drawWindow(win, 0, 0, canvas.width, canvas.height, 'rgb(255,255,255)', 0x04 | 0x02);
		let bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0));
		await IOUtils.write(PathUtils.join(dir, name + '.png'), bytes);
	}

	it("puts a template's boxes, notes and arrows on the board", async function () {
		await shoot('templates-panel');
		let panel = deep(cw.document, 'edgeless-templates-panel')[0].wrappedJSObject;
		let template = panel._templates.find(t => /框架|framework/i.test(t.name));
		assert.ok(template, 'the conceptual framework is listed');
		let store = host.store;
		let count = flavour => store.getModelsByFlavour(flavour).length;
		let surface = store.getModelsByFlavour('affine:surface')[0];
		let elements = () => [...surface.elementModels].map(e => e.type);
		let notesBefore = count('affine:note');
		let shapesBefore = elements().filter(t => t == 'shape').length;
		// What dropping the card does (the drag itself is the engine's)
		let Bound = { x: 0, y: 0, w: 560, h: 400 };
		await panel._insertTemplate(template, Cu.cloneInto(Bound, cw));
		await Zotero.Promise.delay(500);
		let types = elements();
		assert.equal(types.filter(t => t == 'shape').length - shapesBefore, 4, 'X, M, Y and W');
		assert.isAtLeast(types.filter(t => t == 'connector').length, 4, 'the paths between them');
		assert.equal(count('affine:note') - notesBefore, 1, 'the controls note');
		let html = (await inst.exportNoteHTML()).html || '';
		assert.match(html, /控制变量|Controls/);
	});

	it("lays out every template cleanly (snapshot review)", async function () {
		if (!Services.env.get('AF_SNAPSHOT_DIR')) {
			this.skip();
		}
		let panel = deep(cw.document, 'edgeless-templates-panel')[0]?.wrappedJSObject;
		let templates = panel ? [...panel._templates] : [];
		for (let el of deep(cw.document, 'edgeless-templates-panel')) {
			el.style.display = 'none';
		}
		for (let i = 0; i < templates.length; i++) {
			let p = deep(cw.document, 'edgeless-templates-panel')[0]?.wrappedJSObject || panel;
			await p._insertTemplate(templates[i], Cu.cloneInto({ x: 0, y: 0, w: 560, h: 400 }, cw));
			await Zotero.Promise.delay(400);
			// One template per shot, framed: 0 fits the board, and the board
			// holds nothing else because the last one was cleared away
			cw.document.dispatchEvent(new cw.KeyboardEvent('keydown',
				{ key: '0', code: 'Digit0', keyCode: 48, bubbles: true, composed: true, cancelable: true }));
			await Zotero.Promise.delay(900);
			await shoot(String(i).padStart(2, '0') + '-' + templates[i].name.replace(/[^\w]+/g, '-'));
			// Clear the board so the next one lands on its own
			let store = host.store;
			for (let note of store.getModelsByFlavour('affine:note')) {
				store.deleteBlock(note);
			}
			let surface = store.getModelsByFlavour('affine:surface')[0];
			for (let el of [...surface.elementModels]) {
				surface.deleteElement(el.id);
			}
			await Zotero.Promise.delay(400);
		}
	});
});

// The same host under the Chinese surface: the template names and the
// shortcut sheet are the canvas host's own strings, not the engine's, so
// nothing but this says they were written in both languages.
describe("Canvas in Chinese", function () {
	this.timeout(180000);
	var win, inst, cw, host, stub;

	let deep = (root, sel, out = []) => {
		for (let el of root.querySelectorAll('*')) {
			if (el.matches(sel)) out.push(el);
			if (el.shadowRoot) deep(el.shadowRoot, sel, out);
		}
		return out;
	};

	before(async function () {
		stub = sinon.stub(Ahafrog.AF.I18n, 'surfaceLocale').returns('zh-CN');
		win = await loadZoteroPane();
		win.resizeTo(1440, 900);
		await Ahafrog.Projects.setRoot(await getTempDirectory());
		let c = await createDataObject('collection', { name: '中文' });
		let file = await Ahafrog.Canvas.Files.create(c, '画布');
		inst = await Ahafrog.Canvas.open({ file, collection: c, window: win });
		for (let i = 0; i < 100 && !host?.mounted; i++) {
			await Zotero.Promise.delay(100);
			host = inst._iframe?.contentWindow?.wrappedJSObject?.__ahafrogCanvasHost;
		}
		cw = inst._iframe.contentWindow;
		await Zotero.Promise.delay(1500);
	});

	after(function () {
		stub.restore();
		win.Zotero_Tabs.close(inst.tabID);
		win.close();
	});

	it("lists every template under its Chinese name", async function () {
		let button = deep(cw.document, 'edgeless-template-button')[0];
		(button.shadowRoot?.querySelector('edgeless-toolbar-button') || button).click();
		let panel;
		let names = [];
		for (let i = 0; i < 50 && names.length < 14; i++) {
			await Zotero.Promise.delay(200);
			panel = deep(cw.document, 'edgeless-templates-panel')[0]?.wrappedJSObject;
			names = panel ? [...panel._templates].map(t => t.name) : [];
		}
		assert.lengthOf(names, 14, 'every academic template');
		assert.ok(names.every(n => /[\u4e00-\u9fa5]/.test(n) || /Rebuttal|IMRaD|Related Work/.test(n)),
			'named in Chinese: ' + names.join(', '));
		cw.document.dispatchEvent(new cw.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await Zotero.Promise.delay(300);
	});

	it("writes the shortcut sheet in Chinese", async function () {
		cw.document.querySelector('.canvas-keys-button').click();
		await Zotero.Promise.delay(400);
		let sheet = cw.document.getElementById('shortcuts');
		assert.isFalse(sheet.hidden, 'the sheet opened');
		let labels = [...sheet.querySelectorAll('.shortcuts-row span')].map(el => el.textContent);
		assert.isAtLeast(labels.length, 20, 'every key is listed');
		assert.ok(labels.every(text => /[\u4e00-\u9fa5]/.test(text)),
			'each line is in Chinese: ' + labels.join(' / '));
		assert.include([...sheet.querySelectorAll('.shortcuts-group h3')].map(el => el.textContent),
			'工具', 'and so are the group headings');
	});
});
