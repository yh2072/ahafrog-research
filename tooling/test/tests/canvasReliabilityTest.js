"use strict";

// The canvas audit: what could lose a board, file a note in the wrong place,
// or leave a dropped paper with no way back to its source.
describe("Canvas reliability", function () {
	this.timeout(120000);
	var win;

	before(async function () {
		win = await loadZoteroPane();
		await Ahafrog.Projects.setRoot(await getTempDirectory());
	});

	after(function () {
		win.close();
	});

	async function mounted(instance) {
		let host;
		for (let i = 0; i < 250 && !host?.mounted; i++) {
			await Zotero.Promise.delay(100);
			host = instance._iframe?.contentWindow?.wrappedJSObject?.__ahafrogCanvasHost;
		}
		assert.ok(host?.mounted, 'the canvas mounted');
		return host;
	}

	async function fileCanvas(name) {
		let collection = await createDataObject('collection', { name });
		let file = await Ahafrog.Canvas.Files.create(collection, name);
		let instance = await Ahafrog.Canvas.open({ file, collection, window: win });
		let host = await mounted(instance);
		return { collection, file, instance, host };
	}

	it("reads an item canvas's library without recursing", async function () {
		let item = await createDataObject('item', { itemType: 'journalArticle' });
		let instance = await Ahafrog.Canvas.open({ item, window: win });
		try {
			assert.equal(instance.libraryID, item.libraryID);
		}
		finally {
			await instance.close();
		}
	});

	it("refuses a save that is not based on the document it loaded", async function () {
		let { file, instance } = await fileCanvas('Guarded');
		try {
			let before = await IOUtils.read(file);
			// What the host's blank fallback doc would post: no load token
			instance._messageHandler({ data: {
				type: 'canvas:save',
				instanceID: instance.instanceID,
				ydocBytes: new Uint8Array([1, 2, 3]),
			} });
			await instance._saveChain;
			assert.deepEqual(Array.from(await IOUtils.read(file)), Array.from(before),
				'the file was not overwritten');

			// The same save carrying the current token is written
			instance._messageHandler({ data: {
				type: 'canvas:save',
				instanceID: instance.instanceID,
				loadToken: instance._loadToken,
				ydocBytes: new Uint8Array([1, 2, 3]),
			} });
			await instance._saveChain;
			assert.deepEqual(Array.from(await IOUtils.read(file)), [1, 2, 3]);
		}
		finally {
			// Close without the host saving its board over the bytes above
			win.Zotero_Tabs.close(instance.tabID);
		}
	});

	it("keeps a copy of a canvas it cannot read before anything overwrites it", async function () {
		let collection = await createDataObject('collection', { name: 'Broken' });
		let file = await Ahafrog.Canvas.Files.create(collection, 'Broken');
		let garbage = new Uint8Array([0, 255, 13, 7, 99, 1, 2, 3, 4, 5]);
		await IOUtils.write(file, garbage);
		let instance = await Ahafrog.Canvas.open({ file, collection, window: win });
		try {
			let host = await mounted(instance);
			let dir = PathUtils.parent(file);
			// The host's notice is a postMessage, so the copy starts a turn later
			let backups = [];
			for (let i = 0; i < 50 && !backups.length; i++) {
				await Zotero.Promise.delay(100);
				await instance._saveChain;
				backups = (await IOUtils.getChildren(dir))
					.filter(p => p.startsWith(file + '.unreadable-'));
			}
			assert.lengthOf(backups, 1, 'one backup beside the canvas');
			assert.deepEqual(Array.from(await IOUtils.read(backups[0])), Array.from(garbage),
				'the backup holds the original bytes');
			// And the backup is not listed as a canvas of its own
			let listed = await Ahafrog.Canvas.Files.list(collection);
			assert.lengthOf(listed, 1);

			// Saving the blank board afterwards leaves the backup alone
			await host.forceSave();
			await instance._saveChain;
			assert.deepEqual(Array.from(await IOUtils.read(backups[0])), Array.from(garbage));
		}
		finally {
			await instance.close();
		}
	});

	describe("the old canvas anchor", function () {
		it("is recognised by its tag, and nothing else is", async function () {
			let collection = await createDataObject('collection');
			let anchor = await Ahafrog.AI.Notebook.canvasAnchor(collection.id);
			assert.isTrue(Ahafrog.Canvas.Files.isLegacyAnchor(anchor));
			let paper = await createDataObject('item', { itemType: 'journalArticle' });
			assert.isFalse(Ahafrog.Canvas.Files.isLegacyAnchor(paper));
			assert.isFalse(Ahafrog.Canvas.Files.isLegacyAnchor(null));
		});

		it("gets no child notes: a note made for it lands in its collection", async function () {
			let collection = await createDataObject('collection');
			let anchor = await Ahafrog.AI.Notebook.canvasAnchor(collection.id);
			await win.ZoteroPane.collectionsView.selectCollection(collection.id);
			let id = await win.ZoteroPane.newNote(false, anchor.key);
			let note = Zotero.Items.get(id);
			assert.isFalse(note.parentID, 'not filed under the anchor');
			assert.include(note.getCollections(), collection.id);
			assert.lengthOf(anchor.getNotes(), 0);
		});

		it("is not a drop target for notes in the items list", async function () {
			let collection = await createDataObject('collection');
			let anchor = await Ahafrog.AI.Notebook.canvasAnchor(collection.id);
			let note = await createDataObject('item', { itemType: 'note', collections: [collection.id] });
			await win.ZoteroPane.collectionsView.selectCollection(collection.id);
			await waitForItemsLoad(win);
			let view = win.ZoteroPane.itemsView;
			let row = view.getRowIndexByID(anchor.id);
			assert.isAtLeast(row, 0, 'setup: the anchor is listed');
			let dt = new DataTransfer();
			dt.setData('zotero/item', String(note.id));
			assert.isFalse(view.canDropCheck(row, 0, dt));
		});

		it("is migrated, not replaced, when the collection's canvas is opened", async function () {
			let collection = await createDataObject('collection', { name: 'Legacy' });
			let anchor = await Ahafrog.AI.Notebook.canvasAnchor(collection.id);
			let att = await Ahafrog.Canvas.Store.ensure(anchor);
			// A real board, so migration has something to copy
			let source = await fileCanvas('Source');
			await source.host.forceSave();
			// The save is a postMessage away: wait for the file, not the call
			let bytes = new Uint8Array(0);
			for (let i = 0; i < 50 && !bytes.length; i++) {
				await Zotero.Promise.delay(100);
				await source.instance._saveChain;
				bytes = await IOUtils.read(source.file);
			}
			assert.isAbove(bytes.length, 0, 'setup: the source board was saved');
			await source.instance.close();
			await Ahafrog.Canvas.Store.writeBytes(att, bytes);

			let instance = await Ahafrog.Canvas.Files.openLatest(collection, win);
			try {
				let meta = await Ahafrog.Canvas.Files.readMeta(instance.file);
				assert.equal(meta.legacyItemKey, anchor.key, 'opened the migrated board');
				assert.lengthOf(await Ahafrog.Canvas.Files.list(collection), 1, 'no blank second canvas');
			}
			finally {
				await instance.close();
			}
		});
	});

	describe("library objects dropped on the board", function () {
		it("become cards that link back to the paper and the annotation", async function () {
			let { instance, host } = await fileCanvas('Drops');
			try {
				let paper = await createDataObject('item', { itemType: 'journalArticle', title: 'Linked Paper' });
				let pdf = await importPDFAttachment(paper);
				let before = host.store.getModelsByFlavour('affine:note').length;
				let n = await instance.insertLibraryObjects({
					itemIDs: [paper.id],
					annotations: [{
						id: 'ABCD2345', type: 'highlight', text: 'a quoted finding',
						comment: 'why it matters', pageLabel: '7', attachmentItemID: pdf.id,
					}],
				});
				assert.equal(n, 2);
				let { html } = await instance.exportNoteHTML();
				assert.include(html, 'Linked Paper');
				assert.include(html, `zotero://select/library/items/${paper.key}`);
				assert.include(html, 'a quoted finding');
				assert.include(html, `zotero://open-pdf/library/items/${pdf.key}?page=7&amp;annotation=ABCD2345`);
				assert.equal(host.store.getModelsByFlavour('affine:note').length, before + 2,
					'one card per object');
			}
			finally {
				await instance.close();
			}
		});

		it("opens only the zotero links its own cards make", async function () {
			let { instance } = await fileCanvas('Links');
			let loaded = [];
			let stub = sinon.stub(win.ZoteroPane, 'loadURI').callsFake(uri => loaded.push(uri));
			try {
				instance._onOpenLink({ href: 'zotero://select/library/items/ABCD2345' });
				instance._onOpenLink({ href: 'https://example.com/' });
				instance._onOpenLink({ href: 'zotero://debug/' });
				assert.deepEqual(loaded, ['zotero://select/library/items/ABCD2345']);
			}
			finally {
				stub.restore();
				await instance.close();
			}
		});
	});
});
