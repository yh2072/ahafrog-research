"use strict";

// Visual snapshot of a canvas, for layout review. Skipped unless
// AF_SNAPSHOT_DIR is set.
describe("Canvas snapshots", function () {
	this.timeout(120000);
	var win, outDir;

	before(async function () {
		outDir = Services.env.get('AF_SNAPSHOT_DIR');
		if (!outDir) {
			this.skip();
		}
		await IOUtils.makeDirectory(outDir, { createAncestors: true, ignoreExisting: true });
		win = await loadZoteroPane();
	});

	after(function () {
		Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
		win?.close();
	});

	async function shoot(name) {
		await Zotero.Promise.delay(1500);
		let canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
		canvas.width = win.innerWidth;
		canvas.height = win.innerHeight;
		canvas.getContext('2d').drawWindow(win, 0, 0, canvas.width, canvas.height, 'rgb(255,255,255)', 0x04 | 0x02);
		let bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0));
		await IOUtils.write(PathUtils.join(outDir, name + '.png'), bytes);
	}

	it("renders a canvas in light and dark", async function () {
		win.resizeTo(1440, 900);
		await Ahafrog.Projects.setRoot(await getTempDirectory());
		let c = await createDataObject('collection', { name: 'Snapshot' });
		let file = await Ahafrog.Canvas.Files.create(c, 'Board');
		// Light before the board opens, as a user's app already is
		Zotero.Prefs.set('browser.theme.toolbar-theme', 1, true);
		await Zotero.Promise.delay(500);
		await Ahafrog.Canvas.open({ file, collection: c, window: win });
		await Zotero.Promise.delay(4000);
		await shoot('canvas-light');
		Zotero.Prefs.set('browser.theme.toolbar-theme', 0, true);
		await shoot('canvas-dark');
	});
});
