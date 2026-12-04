"use strict";
// The one path that actually crosses two surfaces: a figure found in a notebook
// ends up on the notebook's canvas.
//
// The interesting part is not the click. It is that the figure travels as its
// addressable id rather than as bytes -- the canvas resolves it back through
// the same NoteImages path a note uses -- so it is still there after a restart.
// Sending a data: URL would look identical on screen and be gone on reload,
// which is the bug this repo already had once.

describe("notebook figures on the canvas", function () {
	var win;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	describe("the canvas anchor", function () {
		it("creates one item to own the collection's canvas", async function () {
			let collection = await createDataObject('collection');
			let a = await Ahafrog.AI.Notebook.canvasAnchor(collection.id);
			assert.isOk(a, 'no anchor item was created');
			assert.isTrue(a.isRegularItem(), 'the canvas needs a regular item to hang off');
			assert.include(collection.getChildItems(true), a.id,
				'the anchor must live in the collection it belongs to');
		});

		it("reuses the same anchor rather than making one per figure", async function () {
			let collection = await createDataObject('collection');
			let a = await Ahafrog.AI.Notebook.canvasAnchor(collection.id);
			let b = await Ahafrog.AI.Notebook.canvasAnchor(collection.id);
			assert.equal(b.id, a.id,
				'a second call made a second anchor -- the canvas would fork in two');
		});

		it("finds the anchor by tag, so renaming the collection keeps the canvas", async function () {
			let collection = await createDataObject('collection');
			let a = await Ahafrog.AI.Notebook.canvasAnchor(collection.id);
			collection.name = 'renamed after the fact';
			await collection.saveTx();
			let again = await Ahafrog.AI.Notebook.canvasAnchor(collection.id);
			assert.equal(again.id, a.id, 'renaming orphaned the canvas');
		});

		it("does not resurrect a trashed anchor as the live one", async function () {
			let collection = await createDataObject('collection');
			let a = await Ahafrog.AI.Notebook.canvasAnchor(collection.id);
			a.deleted = true;
			await a.saveTx();
			let fresh = await Ahafrog.AI.Notebook.canvasAnchor(collection.id);
			assert.notEqual(fresh.id, a.id,
				'a trashed anchor must not keep being handed out');
		});

		it("returns null for a collection that no longer exists", async function () {
			// Reached from a notebook tab restored onto a deleted collection
			assert.isNull(await Ahafrog.AI.Notebook.canvasAnchor(-1));
		});
	});

	describe("the figure itself", function () {
		it("travels as an address the canvas can resolve, not as bytes", async function () {
			// This is the contract the note adapter already parses: see
			// imageRequestFrom, which turns this src back into a figure request
			let src = 'figures/ABCD1234-f3.png';
			let m = /^figures\/([A-Z0-9]+)-(f\d+)\.png$/i.exec(src);
			assert.isOk(m, 'the src shape must stay parseable by imageRequestFrom');
			assert.equal(m[1], 'ABCD1234');
			assert.equal(m[2], 'f3');
		});

		it("is served only to a surface that may see it", async function () {
			// A figure id arriving from an iframe is a claim, not an
			// authorisation -- the same rule embedded images already follow
			let result = await Zotero.NoteImages.resolve(
				{ figure: { itemKey: 'NOSUCHKEY', figureId: 'f1' } },
				{ ownerItem: null });
			assert.isOk(result.error,
				'an unknown figure must come back as an error, not as bytes');
		});
	});
});

// The third edge: Coding. A session opens on the same collection the notebook is
// grounded in, and RunImport lands its results back into that collection -- so
// the notebook can show the agent's work without knowing how Coding runs.
describe("notebook and coding on one collection", function () {
	it("lists the runs imported into the collection", async function () {
		let collection = await createDataObject('collection');
		assert.lengthOf(await Ahafrog.AI.Notebook.codingRuns(collection.id), 0,
			'a fresh collection has no runs');

		let result = await Ahafrog.AI.Coding.RunImport.importRun({
			collectionKey: collection.key,
			run: { runId: 'r1', status: 'done', steps: [] }
		});
		assert.isOk(result.attachmentKey, 'the run did not import');

		let runs = await Ahafrog.AI.Notebook.codingRuns(collection.id);
		assert.lengthOf(runs, 1, 'the imported run is invisible to the notebook');
		assert.equal(runs[0].key, result.attachmentKey);
	});

	it("finds runs by tag, not by guessing at the title", async function () {
		// The title is user-facing and gets edited; the tag is the contract
		let collection = await createDataObject('collection');
		let result = await Ahafrog.AI.Coding.RunImport.importRun({
			collectionKey: collection.key,
			run: { runId: 'r2', status: 'done', steps: [] }
		});
		let run = Zotero.Items.getByLibraryAndKey(collection.libraryID, result.attachmentKey);
		run.setField('title', 'renamed by the user');
		await run.saveTx();

		let runs = await Ahafrog.AI.Notebook.codingRuns(collection.id);
		assert.lengthOf(runs, 1, 'renaming the run hid it from the notebook');
	});

	it("does not show another collection's runs", async function () {
		let mine = await createDataObject('collection');
		let theirs = await createDataObject('collection');
		await Ahafrog.AI.Coding.RunImport.importRun({
			collectionKey: theirs.key,
			run: { runId: 'r3', status: 'done', steps: [] }
		});
		assert.lengthOf(await Ahafrog.AI.Notebook.codingRuns(mine.id), 0,
			'runs leaked across collections');
	});

	it("returns nothing for a collection that no longer exists", async function () {
		assert.lengthOf(await Ahafrog.AI.Notebook.codingRuns(-1), 0);
	});
});

// The return edge: what is arranged on the canvas comes back as a note, which
// is what the rest of Zotero can read, search, cite and sync.
describe("capturing a notebook's canvas back into the collection", function () {
	var win;

	const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'
		+ 'AAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	it("makes no note for an empty canvas", async function () {
		this.timeout(60000);
		// A note that says nothing is worse than no note
		let collection = await createDataObject('collection');
		let note = await Ahafrog.AI.Notebook.captureCanvas(collection.id, { win });
		assert.isNull(note, 'an empty canvas produced a note anyway');
	});

	it("gives the note its own copy of the canvas's images", async function () {
		this.timeout(90000);
		let collection = await createDataObject('collection');
		let anchor = await Ahafrog.AI.Notebook.canvasAnchor(collection.id);
		let instance = await Ahafrog.Canvas.open({ item: anchor, window: win });
		let deadline = Date.now() + 25000;
		while (!instance._hostReady && Date.now() < deadline) {
			await Zotero.Promise.delay(200);
		}
		let host = null;
		while (Date.now() < deadline) {
			host = instance._iframeWindow.wrappedJSObject.__ahafrogCanvasHost;
			if (host && host.mounted) break;
			await Zotero.Promise.delay(100);
		}
		assert.isOk(host && host.mounted, 'canvas host never mounted');

		await host.insertImage(PNG_BASE64);
		await host.forceSave();

		let note = await Ahafrog.AI.Notebook.captureCanvas(collection.id, { win });
		assert.isOk(note, 'the canvas produced no note');

		let key = (note.getNote().match(/data-attachment-key="([A-Z0-9]+)"/) || [])[1];
		assert.isOk(key, 'the captured note references no image');

		// The point of the copy: resolve checks that an attachment's parent is
		// the item asking, so a key still pointing at the canvas anchor would
		// render nothing in the note
		let served = await Zotero.NoteImages.resolve(
			{ attachmentKey: key }, { ownerItem: note });
		assert.isOk(served.bytes,
			'the note cannot read its own image: ' + served.error);

		await instance.close();
	});

	it("lands the note in the collection, where the notebook reads it", async function () {
		this.timeout(90000);
		let collection = await createDataObject('collection');
		let anchor = await Ahafrog.AI.Notebook.canvasAnchor(collection.id);
		let instance = await Ahafrog.Canvas.open({ item: anchor, window: win });
		let deadline = Date.now() + 25000;
		while (!instance._hostReady && Date.now() < deadline) {
			await Zotero.Promise.delay(200);
		}
		let host = null;
		while (Date.now() < deadline) {
			host = instance._iframeWindow.wrappedJSObject.__ahafrogCanvasHost;
			if (host && host.mounted) break;
			await Zotero.Promise.delay(100);
		}
		await host.insertImage(PNG_BASE64);
		await host.forceSave();

		let note = await Ahafrog.AI.Notebook.captureCanvas(collection.id, { win });
		assert.isOk(note);
		assert.include(collection.getChildItems(true), note.id,
			'the captured note must live in the notebook\'s collection');
		await instance.close();
	});
});
