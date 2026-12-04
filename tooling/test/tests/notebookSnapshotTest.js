"use strict";

// Visual snapshot of the AI notebook, for layout review (the source rail in
// particular). Not an assertion suite; skipped unless AF_SNAPSHOT_DIR is set:
//
//   AF_SNAPSHOT_DIR=/tmp/shots CI=1 ZOTERO_TEST=1 tooling/test/runtests.sh -b notebookSnapshot
describe("AI notebook snapshots", function () {
	this.timeout(120000);
	var win, outDir, collection, items = [];

	before(async function () {
		outDir = Services.env.get('AF_SNAPSHOT_DIR');
		if (!outDir) {
			this.skip();
		}
		await IOUtils.makeDirectory(outDir, { createAncestors: true, ignoreExisting: true });
		win = await loadZoteroPane();
		collection = await createDataObject('collection', { name: 'Sleep and creativity' });
		for (let title of [
			'REM sleep enhances creative problem solving',
			'Incubation benefits depend on the type of task',
			'Memory consolidation during slow-wave sleep',
			'A very long title about dreaming, insight and remote associates that wraps'
		]) {
			items.push(await createDataObject('item', { title, collections: [collection.id] }));
		}
	});

	after(async function () {
		if (!win) {
			return;
		}
		for (let item of items) {
			await item.eraseTx();
		}
		await collection.eraseTx();
		win.close();
	});

	async function shoot(name) {
		await Zotero.Promise.delay(1200);
		let canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
		canvas.width = win.innerWidth;
		canvas.height = win.innerHeight;
		canvas.getContext('2d').drawWindow(win, 0, 0, canvas.width, canvas.height, 'rgb(255,255,255)', 0x04 | 0x02);
		let bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0));
		await IOUtils.write(PathUtils.join(outDir, name + '.png'), bytes);
	}

	it("renders the notebook", async function () {
		win.resizeTo(1280, 820);
		await Ahafrog.AI.Notebook.open(collection.id, { win });
		await shoot('notebook');
	});
});
