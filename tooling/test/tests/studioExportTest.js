"use strict";

describe("Ahafrog.AI.Studio.Export", function () {
	var E, S, B, win, stub;

	before(async function () {
		E = Ahafrog.AI.Studio.Export;
		S = Ahafrog.AI.Studio.Store;
		B = Ahafrog.Studio.Bridge;
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	afterEach(function () {
		if (stub) {
			stub.restore();
			stub = null;
		}
	});

	describe("#stripForDistribution()", function () {
		it("should remove host-only bridges and keep deck/tweaks", function () {
			let html = '<html><head></head><body>'
				+ '<script data-od-selection-bridge></script>'
				+ '<style data-od-selection-bridge-style></style>'
				+ '<script data-od-snapshot-bridge></script>'
				+ '<script data-od-export-capture-bridge></script>'
				+ '<script data-od-deck-bridge></script>'
				+ '<style data-od-deck-fix></style>'
				+ '<script data-od-tweaks-bridge></script>'
				+ '<style data-od-tweaks-bridge-style></style>'
				+ '<aside class="tw-panel"></aside>'
				+ '</body></html>';
			let out = E.stripForDistribution(html);
			assert.notInclude(out, 'data-od-selection-bridge');
			assert.notInclude(out, 'data-od-snapshot-bridge');
			assert.notInclude(out, 'data-od-export-capture-bridge');
			assert.include(out, 'data-od-deck-bridge');
			assert.include(out, 'data-od-tweaks-bridge');
			assert.include(out, 'tw-panel');
		});

		it("should keep CSP meta", function () {
			let html = '<html><head>'
				+ '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'"/>'
				+ '</head><body>'
				+ '<script data-od-snapshot-bridge></script>'
				+ '</body></html>';
			let out = E.stripForDistribution(html);
			assert.include(out, 'Content-Security-Policy');
			assert.notInclude(out, 'data-od-snapshot-bridge');
		});
	});

	describe("#figureCopyList()", function () {
		let catalog = [
			{ citationId: 'item:ABCD1234#f0', src: 'figures/ABCD1234-f0.png', path: '/cache/a.png' },
			{ citationId: 'item:ABCD1234#f1', src: 'figures/ABCD1234-f1.png', path: '/cache/b.png' }
		];

		it("should list only figures actually used in the html", function () {
			let html = '<img data-figure="item:ABCD1234#f0" src="figures/ABCD1234-f0.png">';
			let list = E.figureCopyList(html, catalog);
			assert.deepEqual(list, [{ path: '/cache/a.png', dest: 'figures/ABCD1234-f0.png' }]);
		});

		it("should return empty when no figures embedded", function () {
			let list = E.figureCopyList('<p>x</p>', catalog);
			assert.deepEqual(list, []);
		});
	});

	describe("#exportHTML()", function () {
		it("should save a stripped child without mutating the source", async function () {
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
				.resolves('<html><head></head><body>'
				+ '<div id="deck-stage" class="deck-stage">'
				+ '<section class="slide active"><h1 data-od-id="t">x</h1></section>'
				+ '</div></body></html>');
			let item = await createDataObject('item', {
				itemType: 'journalArticle', title: '导出源'
			});
			let session = await Ahafrog.AI.Studio.Session.start({
				items: [item],
				title: '导出演示',
				parentItemID: item.id,
				window: win
			});
			try {
				let before = await S.load(session.item);
				assert.include(before.html, 'data-od-selection-bridge');
				assert.include(before.html, 'data-od-snapshot-bridge');

				let { item: child } = await E.exportHTML({
					session,
					window: win,
					skipSaveAs: true
				});
				assert.ok(child);
				// Exports nest under the regular parent item (not the HTML attachment)
				assert.equal(child.parentItemID, item.id);

				let childHTML = await Zotero.File.getContentsAsync(
					await child.getFilePathAsync()
				);
				assert.notInclude(childHTML, 'data-od-selection-bridge');
				assert.notInclude(childHTML, 'data-od-snapshot-bridge');
				assert.include(childHTML, 'data-od-deck-bridge');

				let after = await S.load(session.item);
				assert.include(after.html, 'data-od-selection-bridge',
					'源 artifact 不得被 strip');
				assert.equal(after.html, before.html);
			}
			finally {
				session.close();
			}
		});
	});

	describe("#exportPPTX()", function () {
		it("should assemble a ZIP/PPTX from stubbed slides", async function () {
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
				.resolves('<html><head></head><body>'
				+ '<div id="deck-stage" class="deck-stage">'
				+ '<section class="slide active"><h1 data-od-id="t">x</h1></section>'
				+ '</div></body></html>');
			let item = await createDataObject('item', {
				itemType: 'journalArticle', title: 'PPT源'
			});
			let session = await Ahafrog.AI.Studio.Session.start({
				items: [item],
				title: 'PPT演示',
				parentItemID: item.id,
				window: win
			});
			try {
				let tiny = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
				let { item: child, path } = await E.exportPPTX({
					session,
					window: win,
					skipSaveAs: true,
					captureSlides: async () => ([
						{ index: 0, total: 2, dataUrl: tiny, w: 1, h: 1, notes: '' },
						{ index: 1, total: 2, dataUrl: tiny, w: 1, h: 1, notes: 'note' }
					])
				});
				assert.ok(child);
				assert.equal(child.parentItemID, item.id);
				let bytes = await IOUtils.read(path);
				assert.isAbove(bytes.length, 100);
				// ZIP local file header
				assert.equal(String.fromCharCode(bytes[0], bytes[1]), 'PK');
			}
			finally {
				session.close();
			}
		});
	});
});
