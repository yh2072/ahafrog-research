"use strict";

describe("Drawings in a project", function () {
	var win, collection;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	beforeEach(async function () {
		await Ahafrog.Projects.setRoot(await getTempDirectory());
		collection = await createDataObject('collection', { name: 'Draw Project' });
	});

	afterEach(async function () {
		for (let tab of [...win.Zotero_Tabs._tabs]) {
			if (tab.type === 'draw') {
				win.Zotero_Tabs.close(tab.id);
			}
		}
		await collection.eraseTx();
		await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
	});

	async function waitForSVG(path) {
		for (let i = 0; i < 120; i++) {
			let text = await IOUtils.readUTF8(path).catch(() => '');
			if (text.includes('<svg')) {
				return text;
			}
			await Zotero.Promise.delay(250);
		}
		throw new Error('no SVG written to ' + path);
	}

	it("should create a plain .svg in draw/ and export PNG and SVG", async function () {
		this.timeout(60000);
		let instance = await Ahafrog.Draw.create(collection, 'Figure 1', win);
		assert.include(instance.file, '/Draw Project/draw/Figure 1.svg');
		let svg = await waitForSVG(instance.file);
		assert.match(svg, /<svg[^>]+xmlns="http:\/\/www.w3.org\/2000\/svg"/);

		let png = await instance.exportToFile('png', { reveal: false });
		let bytes = await IOUtils.read(png);
		assert.equal(String.fromCharCode(bytes[1], bytes[2], bytes[3]), 'PNG');
		let copy = await instance.exportToFile('svg', { reveal: false });
		assert.notEqual(copy, instance.file, 'export never overwrites the drawing itself');

		let listed = await Ahafrog.Draw.list(collection);
		assert.deepEqual(listed.map(d => d.title).sort(), ['Figure 1', 'Figure 1 (export)']);
	});

	it("should lay the bar across the top, above the editor", async function () {
		this.timeout(60000);
		let instance = await Ahafrog.Draw.create(collection, 'Layout', win);
		await instance.ready;
		// The iframe sits in .office-body beside the AI panel; the bar is the column's
		let bar = instance._iframe.closest('.office-column').querySelector('.office-bar').getBoundingClientRect();
		let frame = instance._iframe.getBoundingClientRect();
		assert.isAtMost(bar.bottom, frame.top + 1);
		assert.isAbove(bar.width, frame.width * 0.9);
	});

	it("should reopen an existing drawing with its content", async function () {
		this.timeout(60000);
		let dir = await Ahafrog.Projects.folderForKind(collection, 'draw');
		let path = PathUtils.join(dir, 'Existing.svg');
		await IOUtils.writeUTF8(path, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">'
			+ '<g><title>Layer 1</title><rect id="keep" x="10" y="10" width="50" height="50" fill="#7fb9e6"/></g></svg>');
		let instance = await Ahafrog.Draw.open({ file: path, collection, window: win });
		await instance.ready;
		await Zotero.Promise.delay(1500);
		await instance.flush();
		let svg = await IOUtils.readUTF8(path);
		assert.include(svg, '#7fb9e6', 'the existing shape survives a load and save');
	});

	it("should leave a drawing it only opened byte for byte as it was", async function () {
		this.timeout(60000);
		let dir = await Ahafrog.Projects.folderForKind(collection, 'draw');
		let path = PathUtils.join(dir, 'From Inkscape.svg');
		// What another program writes: its own prolog, comments, spacing
		let original = '<?xml version="1.0" encoding="UTF-8"?>\n<!-- Created with Inkscape -->\n'
			+ '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">\n'
			+ '  <g><title>Layer 1</title><rect id="r1" x="10" y="10" width="50" height="50" fill="#7fb9e6"/></g>\n'
			+ '</svg>\n';
		await IOUtils.writeUTF8(path, original);
		let instance = await Ahafrog.Draw.open({ file: path, collection, window: win });
		await instance.ready;
		await Zotero.Promise.delay(1500);
		await instance.flush();
		assert.equal(await IOUtils.readUTF8(path), original, 'opening is not an edit');
		// Nor is it something Ctrl+Z takes back, emptying the page
		let canvas = instance._iframe.contentWindow.wrappedJSObject.svgEditor.svgCanvas;
		assert.equal(canvas.undoMgr.getUndoStackSize(), 0);
	});

	it("should write the last edit when the tab closes straight after it", async function () {
		this.timeout(60000);
		let instance = await Ahafrog.Draw.create(collection, 'Quick close', win);
		await waitForSVG(instance.file);
		await instance.call('addCaption', { text: 'written before the debounce' });
		// Well inside the 700 ms autosave delay
		win.Zotero_Tabs.close(instance.tabID);
		await instance._saveChain;
		assert.include(await IOUtils.readUTF8(instance.file), 'written before the debounce');
	});

	it("should export a 300 dpi PNG that says so, and a vector PDF the drawing's size", async function () {
		this.timeout(90000);
		let instance = await Ahafrog.Draw.create(collection, 'Print', win);
		await waitForSVG(instance.file);
		await instance.call('addCaption', { text: 'Figure label 中文' });

		let png = await IOUtils.read(await instance.exportToFile('png', { reveal: false }));
		let view = new DataView(png.buffer, png.byteOffset);
		// 1200 x 800 px at 300/96
		assert.equal(view.getUint32(16), 3750);
		assert.equal(view.getUint32(20), 2500);
		let type = String.fromCharCode(...png.subarray(37, 41));
		assert.equal(type, 'pHYs', 'pixel density right after IHDR');
		assert.equal(view.getUint32(41), Math.round(300 / 0.0254));
		assert.equal(png[49], 1, 'in pixels per metre');

		let pdfPath = await instance.exportToFile('pdf', { reveal: false });
		assert.match(pdfPath, /Print\.pdf$/);
		let pdf = await IOUtils.read(pdfPath);
		let text = new TextDecoder('latin1').decode(pdf);
		assert.equal(text.slice(0, 5), '%PDF-');
		// 1200 x 800 CSS px = 900 x 600 pt, one page. The page object's own
		// MediaBox, which overrides the default its /Pages parent carries
		let page = text.split('endobj').find(obj => /\/Type\s*\/Page(?!s)/.test(obj)) || '';
		let box = page.match(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/);
		assert.ok(box, 'a MediaBox on the page');
		assert.approximately(Number(box[3]) - Number(box[1]), 900, 2);
		assert.approximately(Number(box[4]) - Number(box[2]), 600, 2);
		assert.notInclude(text, '/Subtype /Image', 'vectors, not a screenshot');
		assert.lengthOf(text.match(/\/Type\s*\/Page(?!s)/g) || [], 1, 'one page');
		assert.isNull(instance._iframe.contentDocument.getElementById('af-print-frame'), 'print frame removed');
	});

	it("should keep the attribution a drawing owes when it is reopened", async function () {
		this.timeout(60000);
		let dir = await Ahafrog.Projects.folderForKind(collection, 'draw');
		let path = PathUtils.join(dir, 'Credited.svg');
		await IOUtils.writeUTF8(path, '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="400" height="300">'
			+ '<defs><symbol id="s1" viewBox="0 0 10 10"><title>“mouse gray” by Servier, CC BY 3.0, via Bioicons</title>'
			+ '<circle cx="5" cy="5" r="4"/></symbol></defs>'
			+ '<g><title>Layer 1</title><use id="u1" xlink:href="#s1" width="40" height="40"/></g></svg>');
		let instance = await Ahafrog.Draw.open({ file: path, collection, window: win });
		await instance.ready;
		await Zotero.Promise.delay(1000);
		let doc = instance._iframe.contentDocument;
		let items = [...doc.querySelectorAll('#attribution-list li')].map(li => li.textContent);
		assert.deepEqual(items, ['“mouse gray” by Servier, CC BY 3.0, via Bioicons']);
		assert.isFalse(doc.getElementById('attribution').hidden);
	});

	describe("AI", function () {
		var stubs = [];

		beforeEach(async function () {
			await Ahafrog.AI.Ledger.Store.useFile(PathUtils.join(await getTempDirectory(), 'draw-ledger.sqlite'));
		});

		afterEach(async function () {
			stubs.forEach(s => s.restore());
			stubs = [];
			await Ahafrog.AI.Ledger.Store.useFile(null);
		});

		it("should flag the numbers no source holds", function () {
			let check = Ahafrog.Draw.AI.unsupportedNumbers.bind(Ahafrog.Draw.AI);
			assert.deepEqual(check(['n = 42 mice', 'p < .05', 'Step 1', 'Day 14'], ['We tested 42 mice for 14 days']), ['.05']);
			assert.deepEqual(check(['0.50 mg'], ['a dose of 0.5 mg']), [], 'the same number written two ways');
			assert.deepEqual(check(['1,200 participants'], ['１２００ participants']), [], 'separators and full-width digits');
		});

		it("should check an agent figure against the papers it cites", async function () {
			let item = await createDataObject('item', { title: 'Sleep and memory' });
			item.setField('abstractNote', 'Twenty-four adults (n = 24) slept for 8 h.');
			await item.saveTx();
			let svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
				+ `<desc>item:${item.key}\nitem:ZZZZZZZZ</desc>`
				+ '<text x="0" y="20">n = 24</text><text x="0" y="40">n = 99</text><text x="0" y="60">8 h</text></svg>';
			let check = await Ahafrog.Draw.AI.checkAgainstSources(svg, { libraryID: item.libraryID });
			assert.deepEqual(check.sources, [`item:${item.key}`]);
			assert.deepEqual(check.unknownSources, ['ZZZZZZZZ'], 'a citation the library does not have');
			assert.deepEqual(check.unsupported, ['99']);
			assert.deepEqual(check.sourceLabels, ['Sleep and memory']);
			assert.isFalse(check.noSources);

			let bare = await Ahafrog.Draw.AI.checkAgainstSources(
				'<svg xmlns="http://www.w3.org/2000/svg"><text>n = 30</text></svg>', { libraryID: item.libraryID });
			assert.isTrue(bare.noSources);
			await item.eraseTx();
		});

		it("should mark an invented number on a caption and record the accepted one in the ledger", async function () {
			this.timeout(60000);
			let dir = await Ahafrog.Projects.folderForKind(collection, 'draw');
			let path = PathUtils.join(dir, 'Design.svg');
			await IOUtils.writeUTF8(path, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">'
				+ '<g><title>Layer 1</title><text id="t1" x="10" y="20">Sleep</text><text id="t2" x="10" y="60">Wake</text></g></svg>');
			let instance = await Ahafrog.Draw.open({ file: path, collection, window: win });
			await instance.ready;
			stubs.push(sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true));
			stubs.push(sinon.stub(Ahafrog.Office.AI, '_complete')
				.resolves('Figure 1. Sleep versus wake in 42 mice.'));
			let [p] = await Ahafrog.Draw.AI.caption(instance);
			assert.deepEqual(p.data.unsupported, ['42']);
			let card = Ahafrog.Draw.AI.preview(win.document, p);
			assert.include(card.querySelector('.af-draw-check-warn').textContent, '42');

			assert.isTrue(await instance.ai.accept(p.id));
			await instance._ledgerWrite;
			let Ledger = Ahafrog.AI.Ledger;
			let events = await Ledger.Store.touching([`collection:${collection.key}`]);
			let made = events.find(e => e.action == 'create');
			assert.equal(made.actorKind, 'ai');
			assert.equal(made.data.surface, 'draw');
			assert.deepEqual(made.data.unsupported, ['42']);
			assert.match(made.outputs[0], /^artifact:draw\/[A-Z0-9]{8}\/Design\.svg@[0-9a-f]{16}$/);
			let decided = await Ledger.Store.touching([`event:${made.id}`]);
			let decision = decided.find(e => e.action == 'decide');
			assert.equal(decision.decision, 'accept');
			assert.equal(decision.actorKind, 'human');
			assert.include(await IOUtils.readUTF8(path), '42 mice');
		});
	});

	describe("Path operations", function () {
		// The geometry has no need of a window: these modules read attributes
		// and do arithmetic, nothing else, so they load straight out of the
		// built host and every answer below is checked against a formula
		var geom, bool;

		before(function () {
			geom = ChromeUtils.importESModule('resource://zotero/draw/geom/path.js');
			bool = ChromeUtils.importESModule('resource://zotero/draw/geom/boolean.js');
		});

		function shape(tag, attrs) {
			return { subpaths: geom.shapeSubpaths(tag, name => (name in attrs ? String(attrs[name]) : null)) };
		}

		function rect(x, y, w, h, extra = {}) {
			return shape('rect', Object.assign({ x, y, width: w, height: h }, extra));
		}

		function circle(cx, cy, r) {
			return shape('circle', { cx, cy, r });
		}

		function area(result) {
			return Math.abs(result.rings.reduce((sum, ring) => sum + geom.ringArea(ring), 0));
		}

		it("should give the area a formula says, for straight shapes", function () {
			let a = rect(0, 0, 100, 100);
			let b = rect(50, 50, 100, 100);
			assert.closeTo(area(bool.pathBoolean('union', [a, b])), 17500, 1e-6);
			assert.closeTo(area(bool.pathBoolean('intersect', [a, b])), 2500, 1e-6);
			assert.closeTo(area(bool.pathBoolean('difference', [a, b])), 7500, 1e-6, 'the bottom shape less the top');
			assert.closeTo(area(bool.pathBoolean('exclude', [a, b])), 15000, 1e-6);
			assert.equal(bool.pathBoolean('union', [a, b]).rings.length, 1);
			assert.equal(bool.pathBoolean('exclude', [a, b]).rings.length, 2);
		});

		it("should make a hole, wound the other way so it reads as one", function () {
			let outer = bool.pathBoolean('difference', [rect(0, 0, 100, 100), rect(25, 25, 50, 50)]);
			assert.closeTo(area(outer), 7500, 1e-6);
			assert.equal(outer.rings.length, 2);
			assert.deepEqual(outer.rings.map(r => Math.sign(geom.ringArea(r))).sort(), [-1, 1]);
			assert.lengthOf(geom.toPathData(outer.rings).match(/M/g), 2, 'one path, two subpaths');
		});

		it("should handle shapes that share an edge or only touch", function () {
			let left = rect(0, 0, 100, 100);
			let right = rect(100, 0, 100, 100);
			let joined = bool.pathBoolean('union', [left, right]);
			assert.closeTo(area(joined), 20000, 1e-6);
			assert.equal(joined.rings.length, 1);
			assert.lengthOf(joined.rings[0], 4, 'a rectangle, not a rectangle with six corners');
			assert.isTrue(bool.pathBoolean('intersect', [left, right]).empty, 'a shared edge encloses nothing');

			let corner = bool.pathBoolean('union', [left, rect(100, 100, 100, 100)]);
			assert.closeTo(area(corner), 20000, 1e-6);
			assert.equal(corner.rings.length, 2, 'touching at a point leaves two shapes');
		});

		it("should keep circles as curves, to the accuracy a cubic circle has", function () {
			// Four cubics make a circle 0.028% larger than pi r squared, so
			// every figure below is relative to that, not to the ideal circle
			let r = 100;
			let apart = 120;
			let lens = 2 * r * r * Math.acos(apart / (2 * r)) - (apart / 2) * Math.sqrt(4 * r * r - apart * apart);
			let a = circle(0, 0, r);
			let b = circle(apart, 0, r);

			let meet = bool.pathBoolean('intersect', [a, b]);
			assert.closeTo(area(meet), lens, lens * 1e-3);
			assert.equal(meet.rings.length, 1);
			assert.isTrue(meet.rings.every(ring => ring.every(seg => !!seg.c1)), 'arcs, not a polyline');
			assert.isAtMost(meet.rings[0].length, 6, 'a lens is a handful of arcs');

			let both = bool.pathBoolean('union', [a, b]);
			assert.closeTo(area(both), 2 * Math.PI * r * r - lens, 2 * Math.PI * r * r * 1e-3);
			assert.isAtMost(both.rings[0].length, 10);

			assert.closeTo(area(bool.pathBoolean('difference', [a, b])), Math.PI * r * r - lens,
				Math.PI * r * r * 1e-3, 'a crescent');

			// Tangent, so they meet at exactly one point
			let tangent = bool.pathBoolean('union', [a, circle(2 * r, 0, r)]);
			assert.closeTo(area(tangent), 2 * Math.PI * r * r, 2 * Math.PI * r * r * 1e-3);
			assert.equal(tangent.rings.length, 2);
		});

		it("should mix lines and curves in one answer", function () {
			let rounded = rect(0, 0, 100, 100, { rx: 20 });
			let notched = bool.pathBoolean('difference', [rounded, rect(-10, 40, 120, 20)]);
			let whole = 100 * 100 - (4 - Math.PI) * 20 * 20;
			assert.closeTo(area(notched), whole - 100 * 20, whole * 1e-3);
			assert.equal(notched.rings.length, 2, 'cut clean through');
			let kinds = notched.rings.reduce((all, ring) => all.concat(ring.map(s => (s.c1 ? 'c' : 'l'))), []);
			assert.include(kinds, 'c', 'the rounded corners survive');
			assert.include(kinds, 'l', 'and the straight sides stay straight');
		});

		it("should read a shape's own fill rule, so a hole stays a hole", function () {
			let donut = {
				subpaths: geom.parsePath('M0,0 H100 V100 H0 Z M25,25 H75 V75 H25 Z'),
				evenOdd: true,
			};
			assert.closeTo(area(bool.pathBoolean('union', [donut, rect(0, 0, 1, 1)])), 7500, 1e-6);
			assert.isTrue(bool.pathBoolean('intersect', [donut, rect(40, 40, 20, 20)]).empty);
		});

		it("should read path data another program wrote", function () {
			// A semicircle, then the same arc with its flag digits run
			// together the way a minifier leaves them
			let half = geom.parsePath('M0,0 A50 50 0 0 1 100 0 Z');
			assert.closeTo(Math.abs(geom.ringArea(half[0].segs)), Math.PI * 1250, Math.PI * 1.25);
			let major = geom.parsePath('M0,0 A50 50 0 1150 0 Z');
			let theta = Math.PI / 3;
			assert.closeTo(Math.abs(geom.ringArea(major[0].segs)),
				Math.PI * 2500 - 2500 / 2 * (theta - Math.sin(theta)), 10);
			// Relative commands, H and V
			assert.closeTo(Math.abs(geom.ringArea(geom.parsePath('m 0,0 h 100 v 100 h -100 z')[0].segs)), 10000, 1e-6);
			// S reflects the control point of the C before it: reading it as
			// the current point instead would give 3000 here, not 1200
			assert.closeTo(Math.abs(geom.ringArea(geom.parsePath('M0,0 C0,-60 100,-60 100,0 S200,20 200,0 Z')[0].segs)),
				1200, 1e-6);
		});

		it("should refuse to answer when there is nothing to answer", function () {
			assert.isTrue(bool.pathBoolean('intersect', [rect(0, 0, 10, 10), rect(50, 50, 10, 10)]).empty);
			assert.throws(() => bool.pathBoolean('union', [rect(0, 0, 10, 10)]), /two shapes/);
			assert.throws(() => bool.pathBoolean('invert', [rect(0, 0, 10, 10), rect(1, 1, 2, 2)]), /unknown/);
		});

		// -- and the same four operations through the editor ---------------

		// `raw` writes the body straight into the <svg>, for the one case
		// that needs to say where the layers are itself
		async function drawing(name, body, raw = false) {
			let dir = await Ahafrog.Projects.folderForKind(collection, 'draw');
			let file = PathUtils.join(dir, name + '.svg');
			await IOUtils.writeUTF8(file, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">'
				+ (raw ? body : '<g><title>Layer 1</title>' + body + '</g>') + '</svg>');
			let instance = await Ahafrog.Draw.open({ file, collection, window: win });
			await instance.ready;
			return { instance, file };
		}

		it("should merge the selected shapes into one path, and undo it", async function () {
			this.timeout(60000);
			let { instance, file } = await drawing('Merge',
				'<rect id="a" x="0" y="0" width="100" height="100" fill="#7fb9e6" stroke="#1e2430" stroke-width="3"/>'
				+ '<rect id="b" x="100" y="0" width="100" height="100" fill="#f98ba9"/>');
			assert.deepEqual(await instance.call('shapes'), ['a', 'b'], 'two shapes to start with');
			assert.isTrue(await instance.call('select', { ids: ['a', 'b'] }));
			assert.isTrue(await instance.call('canPathOp'));

			let result = await instance.call('pathOp', { op: 'union' });
			assert.isTrue(result.ok);
			assert.equal(result.rings, 1);
			assert.equal(result.replaced, 2);
			assert.lengthOf(await instance.call('shapes'), 1, 'two shapes became one');

			let svg = await instance.call('svg');
			assert.notInclude(svg, 'id="a"');
			assert.include(svg, '#7fb9e6', "the answer wears the bottom shape's paint");
			assert.include(svg, 'stroke-width="3"');
			// On the way out the editor rewrites every d to relative short
			// form, so the shape is read off the live element instead -- and
			// the canvas is inside a shadow root, so it is read through the
			// page rather than with a selector from here
			let made = await instance.call('shape', {});
			assert.equal(made.tag, 'path');
			assert.deepEqual([made.box.x, made.box.y, made.box.width, made.box.height],
				[0, 0, 200, 100], 'one rectangle spanning both');
			assert.notMatch(made.d, /[csqta]/i, 'two rectangles make a rectangle, with no curve in it');
			assert.lengthOf(made.d.match(/[mlhv]/gi), 4, 'four corners, not six');

			// The whole operation is one step on the stack
			let canvas = instance._iframe.contentWindow.wrappedJSObject.svgEditor.svgCanvas;
			canvas.undoMgr.undo();
			assert.deepEqual(await instance.call('shapes'), ['a', 'b'], 'one undo brings both shapes back');

			await Zotero.Promise.delay(1200);
			await instance.flush();
			assert.include(await IOUtils.readUTF8(file), 'id="a"');
		});

		it("should intersect two circles into arcs, and write them to the file", async function () {
			this.timeout(60000);
			let { instance, file } = await drawing('Lens',
				'<circle id="c1" cx="150" cy="150" r="80" fill="#b7c96a"/>'
				+ '<circle id="c2" cx="230" cy="150" r="80" fill="#d6beea"/>');
			assert.isTrue(await instance.call('select', { ids: ['c1', 'c2'] }));
			assert.isTrue((await instance.call('pathOp', { op: 'intersect' })).ok);

			await Zotero.Promise.delay(1200);
			await instance.flush();
			let svg = await IOUtils.readUTF8(file);
			assert.notInclude(svg, '<circle');
			let d = svg.match(/<path[^>]*\bd="([^"]+)"/)[1];
			assert.isAtMost(d.match(/c/gi).length, 6, 'a lens is arcs, not three hundred line segments');
			assert.include(svg, '#b7c96a');
		});

		it("should take each shape's own transform into account", async function () {
			this.timeout(60000);
			let { instance } = await drawing('Moved',
				'<rect id="a" x="0" y="0" width="100" height="100"/>'
				// The same square, put where it overlaps the first by a quarter
				+ '<rect id="b" x="0" y="0" width="100" height="100" transform="translate(50,50)"/>');
			await instance.call('select', { ids: ['a', 'b'] });
			assert.isTrue((await instance.call('pathOp', { op: 'intersect' })).ok);
			let box = (await instance.call('shape', {})).box;
			assert.deepEqual([box.x, box.y, box.width, box.height], [50, 50, 50, 50],
				'the overlap is the quarter the transform put there');
		});

		it("should say why, rather than leave an empty path behind", async function () {
			this.timeout(60000);
			let { instance } = await drawing('Apart',
				'<rect id="a" x="0" y="0" width="50" height="50"/>'
				+ '<rect id="b" x="200" y="200" width="50" height="50"/>'
				+ '<text id="t" x="10" y="150">a label</text>');
			await instance.call('select', { ids: ['a', 'b'] });
			let apart = await instance.call('pathOp', { op: 'intersect' });
			assert.isFalse(apart.ok);
			assert.equal(apart.reason, 'empty');
			assert.deepEqual(await instance.call('shapes'), ['a', 'b', 't'], 'nothing was taken away');

			await instance.call('select', { ids: ['a', 't'] });
			let withText = await instance.call('pathOp', { op: 'union' });
			assert.isFalse(withText.ok);
			assert.equal(withText.reason, 'unsupported');
			assert.deepEqual(withText.skipped, ['text']);

			assert.isTrue(await instance.call('select', { id: 'a' }));
			assert.isFalse(await instance.call('canPathOp'), 'one shape is not an operation');
			assert.equal((await instance.call('pathOp', { op: 'union' })).reason, 'needs-two');
		});

		// Placed icons. Two kinds get into a drawing and both set up a
		// viewport: the sidebar inserts <use> of a <symbol> carrying the
		// icon file's own width, height and viewBox; the AI panel inserts a
		// nested <svg> with the same four. Reading either one wrong puts the
		// answer near the icon rather than on it, so both are checked
		// against what the browser actually drew.
		it("should let an icon from the sidebar take part, holes and all", async function () {
			this.timeout(60000);
			// The shape a placed icon has: the icon file's own root
			// attributes copied onto a <symbol>, and a <use> of it with no
			// size and no transform of its own. Written into the file rather
			// than inserted here, because this is also what every reopening
			// of a drawing with an icon in it has to read
			let { instance } = await drawing('Icon',
				'<defs><symbol id="sym" width="240" height="120" viewBox="0 0 24 12">'
				+ '<path d="M2,1 H22 V11 H2 Z M8,4 H16 V8 H8 Z" fill-rule="evenodd"/>'
				+ '</symbol></defs>'
				+ '<g class="layer"><title>Layer 1</title>'
				+ '<rect id="cover" x="0" y="0" width="400" height="300" fill="#f4d77a"/>'
				+ '<rect id="probe" x="100" y="50" width="20" height="20"/>'
				+ '<use id="ico" href="#sym"/></g>', true);

			let icon = await instance.call('shape', { id: 'ico' });
			assert.ok(icon, 'the icon survives a load: ' + await instance.call('svg'));
			// A 24x12 viewBox into a 240x120 box is ten times with no slack
			// to centre, so the path's 2,1 20x10 lands at 20,10 200x100
			assert.deepEqual([icon.box.x, icon.box.y, icon.box.width, icon.box.height],
				[20, 10, 200, 100], 'the browser draws the symbol at its own width and height');

			// The hole in the middle is a real hole, which only holds if the
			// even-odd rule on that one path inside the symbol is honoured
			await instance.call('select', { ids: ['probe', 'ico'] });
			assert.equal((await instance.call('pathOp', { op: 'intersect' })).reason, 'empty',
				'the hole in the icon is a hole');

			// And the icon's outline is exactly where the browser drew it --
			// the icon is in the layer while the rects are in the file's own
			// group, so this crosses nesting too
			await instance.call('select', { ids: ['cover', 'ico'] });
			let cut = await instance.call('pathOp', { op: 'intersect' });
			assert.isTrue(cut.ok, 'reason: ' + cut.reason);
			assert.equal(cut.rings, 2, 'the outline and the hole');
			let made = await instance.call('shape', { id: cut.id });
			for (let side of ['x', 'y', 'width', 'height']) {
				assert.closeTo(made.box[side], icon.box[side], 0.05,
					'the answer sits on the icon, not near it (' + side + ')');
			}
			assert.include(await instance.call('svg'), '#f4d77a', "wearing the bottom shape's paint");
		});

		it("should let an icon the AI placed, a nested svg, take part", async function () {
			this.timeout(60000);
			let { instance } = await drawing('Nested',
				'<rect id="cover" x="0" y="0" width="400" height="300"/>'
				// What resolveIcons builds: a nested svg with its own viewport
				+ '<svg id="ico" x="30" y="40" width="100" height="50" viewBox="0 0 20 10">'
				+ '<circle cx="10" cy="5" r="4"/></svg>');
			// The editor renames a nested svg on load and wraps it in a group
			// of its own -- an ordinary shape keeps its id, this one does not
			// -- so it is found by what it is rather than by what it was called
			let found = await instance.call('shapes', { selector: 'svg[viewBox]' });
			assert.lengthOf(found, 1, 'a nested svg survives a load: ' + await instance.call('svg'));
			let icoId = found[0];
			let there = await instance.call('shape', { id: icoId });
			assert.ok(there);
			// 20x10 into 100x50 is five times: the circle becomes r=20 at 80,65
			assert.deepEqual([there.box.x, there.box.y, there.box.width, there.box.height],
				[60, 45, 40, 40]);

			await instance.call('select', { ids: ['cover', icoId] });
			let cut = await instance.call('pathOp', { op: 'intersect' });
			assert.isTrue(cut.ok, 'reason: ' + cut.reason);
			let made = await instance.call('shape', { id: cut.id });
			for (let side of ['x', 'y', 'width', 'height']) {
				assert.closeTo(made.box[side], there.box[side], 0.05, 'on the icon (' + side + ')');
			}
			assert.match(made.d, /[cs]/i, 'the circle comes back as curves');
		});

		it("should read the viewport a viewBox sets up the way the spec says", function () {
			let ops = ChromeUtils.importESModule('resource://zotero/draw/pathops.js');
			let el = o => ({ getAttribute: n => (n in o ? String(o[n]) : null) });

			// The sidebar's case: no size on the use, the symbol carries it
			let plain = ops.viewportMatrix(el({}), el({ width: 240, height: 120, viewBox: '0 0 24 12' }));
			assert.deepEqual([plain.a, plain.d, plain.e, plain.f], [10, 10, 0, 0]);

			// An icon that is not the shape of its box: meet takes the
			// smaller scale and xMidYMid centres what is left over
			let meet = ops.viewportMatrix(el({}), el({ width: 200, height: 100, viewBox: '0 0 10 10' }));
			assert.deepEqual([meet.a, meet.d, meet.e, meet.f], [10, 10, 50, 0]);

			let none = ops.viewportMatrix(el({}),
				el({ width: 200, height: 100, viewBox: '0 0 10 10', preserveAspectRatio: 'none' }));
			assert.deepEqual([none.a, none.d], [20, 10], 'none stretches instead');

			let slice = ops.viewportMatrix(el({}),
				el({ width: 200, height: 100, viewBox: '0 0 10 10', preserveAspectRatio: 'xMinYMax slice' }));
			assert.deepEqual([slice.a, slice.e, slice.f], [20, 0, -100], 'slice overflows, YMax upwards');

			// A use that gives its own size overrides the symbol's, and x
			// and y move the whole thing
			let sized = ops.viewportMatrix(el({ x: 30, y: 40, width: 20, height: 20 }),
				el({ width: 999, height: 999, viewBox: '0 0 10 10' }));
			assert.deepEqual([sized.a, sized.e, sized.f], [2, 30, 40]);

			// Nothing says how big: drawn at its own size, only moved
			let bare = ops.viewportMatrix(el({ x: 5, y: 6 }), el({ viewBox: '0 0 10 10' }));
			assert.deepEqual([bare.a, bare.d, bare.e, bare.f], [1, 1, 5, 6]);
		});

		// Aligning and distributing are SVG-Edit's own, which is why this
		// repo has no code for them -- but "upstream has it" is a claim, so
		// it gets checked like anything else. 'selected' is the value the
		// editor's own toolbar passes when no other frame of reference is set
		it("should align and distribute what the editor already knows how to", async function () {
			this.timeout(60000);
			let boxes = (instance, ids) => Promise.all(ids.map(
				async id => (await instance.call('shape', { id })).box));

			// Three different widths, so aligning right is not the same move as
			// aligning left
			let aligned = await drawing('Align',
				'<rect id="a" x="0" y="0" width="100" height="40"/>'
				+ '<rect id="b" x="40" y="60" width="20" height="40"/>'
				+ '<rect id="c" x="200" y="120" width="60" height="40"/>');
			let canvas = aligned.instance._iframe.contentWindow.wrappedJSObject.svgEditor.svgCanvas;
			await aligned.instance.call('select', { ids: ['a', 'b', 'c'] });
			canvas.alignSelectedElements('r', 'selected');
			for (let box of await boxes(aligned.instance, ['a', 'b', 'c'])) {
				// c's right edge was the rightmost, so that is where they meet
				assert.closeTo(box.x + box.width, 260, 0.5, 'right edges meet');
			}

			// Equal widths, so even spacing means the same thing whether the
			// editor measures gaps or centres
			let spread = await drawing('Distribute',
				'<rect id="a" x="0" y="0" width="40" height="40"/>'
				+ '<rect id="b" x="90" y="60" width="40" height="40"/>'
				+ '<rect id="c" x="300" y="120" width="40" height="40"/>');
			let spreadCanvas = spread.instance._iframe.contentWindow.wrappedJSObject.svgEditor.svgCanvas;
			await spread.instance.call('select', { ids: ['a', 'b', 'c'] });
			spreadCanvas.alignSelectedElements('distrib_horiz', 'selected');
			let xs = (await boxes(spread.instance, ['a', 'b', 'c'])).map(b => b.x);
			assert.notEqual(Math.round(xs[1]), 90, 'the middle one moved');
			assert.closeTo(xs[1] - xs[0], xs[2] - xs[1], 1, 'evenly spaced');
		});

		// Two shapes in one layer may sit at different depths -- a file made
		// elsewhere keeps its own group, and an icon is appended to the layer
		// beside it. Two shapes in two layers have no shared space to answer
		// in, so that is the one case that is refused.
		it("should work across nesting inside a layer, but not across layers", async function () {
			this.timeout(60000);
			let { instance } = await drawing('Layers',
				'<g class="layer"><title>Layer 1</title>'
				+ '<rect id="a" x="0" y="0" width="100" height="100"/></g>'
				+ '<g class="layer"><title>Layer 2</title>'
				+ '<rect id="b" x="50" y="50" width="100" height="100"/></g>', true);
			await instance.call('select', { ids: ['a', 'b'] });
			assert.equal((await instance.call('pathOp', { op: 'union' })).reason, 'one-layer');
		});

		it("should put the four buttons over the canvas, only while they do something", async function () {
			this.timeout(60000);
			let { instance } = await drawing('Bar',
				'<rect id="a" x="0" y="0" width="100" height="100"/>'
				+ '<rect id="b" x="50" y="50" width="100" height="100"/>');
			let doc = instance._iframe.contentDocument;
			let bar = doc.getElementById('af-pathops');
			assert.ok(bar, 'the bar is on the page');
			assert.deepEqual([...bar.querySelectorAll('button')].map(b => b.dataset.op),
				['union', 'intersect', 'difference', 'exclude']);
			// The surface takes the app's own language, which in a test build
			// is English -- so the labels are checked against the language
			// the page says it is in, not against one of the two by name
			let zh = doc.documentElement.lang.startsWith('zh');
			assert.deepEqual([...bar.querySelectorAll('button')].map(b => b.textContent),
				zh ? ['合并', '相交', '相减', '排除'] : ['Union', 'Intersect', 'Difference', 'Exclude'],
				"labelled in the app's language");
			assert.isNotEmpty(bar.querySelector('button').title, 'and each says what it does');
			assert.isTrue(bar.hidden, 'nothing selected, nothing to do');

			await instance.call('select', { ids: ['a', 'b'] });
			await Zotero.Promise.delay(300);
			assert.isFalse(bar.hidden);

			// Inside the canvas, not over the drawer
			assert.isAbove(bar.getBoundingClientRect().left,
				doc.getElementById('drawer').getBoundingClientRect().right);

			bar.querySelector('[data-op="difference"]').click();
			await Zotero.Promise.delay(300);
			assert.lengthOf(await instance.call('shapes'), 1, 'the button does the work');
			assert.isTrue(bar.hidden, 'one shape left, so the bar steps back');
		});
	});

	it("should draw its chrome in brand colours for the current theme", async function () {
		this.timeout(60000);
		let collection = await createDataObject('collection', { name: 'Brand' });
		let instance = await Ahafrog.Draw.create(collection, 'Brand', win);
		await Zotero.Promise.delay(4000);
		let doc = instance._iframe.contentDocument;
		let dark = instance._iframe.contentWindow.matchMedia('(prefers-color-scheme: dark)').matches;
		let menu = doc.getElementById('main_button');
		assert.equal(menu.getAttribute('label'), '文件', 'no upstream name on our surface');
		let imgs = [];
		let walk = (root) => {
			for (let el of root.querySelectorAll('*')) {
				if (el.localName == 'img') imgs.push(el.getAttribute('src'));
				if (el.shadowRoot) walk(el.shadowRoot);
			}
		};
		walk(doc);
		let iconImgs = imgs.filter(src => /images(-light|-dark)?\//.test(src || ''));
		assert.isAbove(iconImgs.length, 10);
		let set = dark ? 'images-dark/' : 'images-light/';
		assert.deepEqual(iconImgs.filter(src => !src.includes(set)), [], 'every icon comes from this theme\'s set');
		let palette = doc.querySelector('se-palette')?.shadowRoot?.innerHTML || '';
		assert.include(palette.toLowerCase(), '#7fb9e6', 'Sky is a swatch');
		assert.notInclude(palette.toLowerCase(), '#00ff7f', 'the upstream rainbow is gone');
		await collection.eraseTx();
	});
});
