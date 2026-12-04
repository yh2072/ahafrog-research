"use strict";

// A figure sent from the notebook to a canvas that is already open used to
// stay a "figure" placeholder: images were only hydrated when the canvas
// mounted. It has to become a real image right away.
describe("Canvas figure card", function () {
	this.timeout(120000);

	// 1×1 PNG: inline bytes, so the test needs no figure on disk
	const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

	it("turns a figure sent to an open canvas into an image", async function () {
		let win = await loadZoteroPane();
		await Ahafrog.Projects.setRoot(await getTempDirectory());
		let c = await createDataObject('collection', { name: 'Figures' });
		let file = await Ahafrog.Canvas.Files.create(c, 'Figures');
		let inst = await Ahafrog.Canvas.open({ file, collection: c, window: win });
		let host;
		for (let i = 0; i < 100 && !host?.mounted; i++) {
			await Zotero.Promise.delay(100);
			host = inst._iframe?.contentWindow?.wrappedJSObject?.__ahafrogCanvasHost;
		}
		assert.ok(host?.mounted, 'the canvas mounted');

		await inst.insertFromArtifact({
			mode: 'edgeless',
			artifactId: 'figure-TEST-f0',
			title: 'Paper — Fig. 1',
			kind: 'figure',
			html: Ahafrog.AI.Notebook.figureCardHTML(PNG, 'Paper — Fig. 1')
		});
		let images = [];
		for (let i = 0; i < 100 && !images.length; i++) {
			await Zotero.Promise.delay(100);
			images = host.store.getModelsByFlavour('affine:image');
		}
		assert.lengthOf(images, 1, 'the placeholder became a native image');
		// Read back through the canvas's own export: block text does not read
		// reliably across the content boundary
		let { html } = await inst.exportNoteHTML();
		assert.include(html, 'Paper — Fig. 1', 'the caption is kept');
		assert.notInclude(html, '⧉', 'no placeholder left behind');
		win.Zotero_Tabs.close(inst.tabID);
	});
});
