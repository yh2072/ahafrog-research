"use strict";
// Does an inserted image survive a restart?
//
// Every other image test in this repo runs inside a single process, where the
// engine's blob store still holds the bytes it was handed. That makes a note or
// a canvas look like it round-trips while nothing has actually reached the
// disk -- which is exactly the shape of the bug this file exists to catch:
// reopening in the same session works, restarting the app loses the image.
//
// So these assertions read only what a cold process would find: the note HTML
// in the database, the canvas ydoc's own file, and the image attachment's file.
// Nothing here touches the live store.

describe("ahafrog image persistence across a restart", function () {
	var win, zp;

	// A genuinely decodable 1x1 PNG -- the engine reads the image's real size
	// when it builds the block, so a truncated header fails the insert
	const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'
		+ 'AAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

	before(async function () {
		win = await loadZoteroPane();
		zp = win.ZoteroPane;
	});

	after(function () {
		win.close();
	});

	// The image attachment a surface just imported, with its bytes on disk.
	// "On disk" is the whole point: an attachment row whose file is missing is
	// indistinguishable from a lost image after a restart.
	var assertBytesOnDisk = async function (ownerItem, what) {
		let images = Zotero.Items.get(ownerItem.getAttachments())
			.filter(a => a.attachmentContentType === 'image/png');
		assert.lengthOf(images, 1, what + ': the image must become an attachment');
		let path = await images[0].getFilePathAsync();
		assert.isOk(path, what + ': the attachment has no file path');
		assert.isTrue(await IOUtils.exists(path),
			what + ': the attachment file was never written to disk');
		return images[0];
	};

	describe("note", function () {
		before(function () {
			Zotero.Prefs.set('note.engine', 'ahafrog-note');
		});

		after(function () {
			Zotero.Prefs.clear('note.engine');  // restore the default, don't pin the old one
		});

		it("writes the image into the saved note HTML, not just the live store", async function () {
			this.timeout(60000);
			let item = await createDataObject('item', { itemType: 'note', note: '<p>x</p>' });
			await zp.selectItem(item.id);
			let noteEditor = win.document.getElementById('zotero-note-editor');
			while (noteEditor.item != item) {
				await Zotero.Promise.delay(50);
				noteEditor = win.document.getElementById('zotero-note-editor');
			}
			// Never cache contentWindow -- the iframe is reused between notes and
			// a reload swaps the window out from under a stored reference
			let host = null;
			for (let i = 0; i < 150; i++) {
				let h = noteEditor._iframe.contentWindow.wrappedJSObject.__ahafrogNoteHost;
				if (h && h.mounted && String(h.loadedItemID) === String(item.id)) {
					host = h;
					break;
				}
				await Zotero.Promise.delay(100);
			}
			assert.isOk(host, 'note host never mounted note ' + item.id);

			await host.insertImage(PNG_BASE64);
			await host.forceSave();

			// The save travels iframe -> chrome -> saveTx, so the item is behind
			// the host by a tick or two
			for (let i = 0; i < 100; i++) {
				if (/data-attachment-key/.test(item.getNote())) {
					break;
				}
				await Zotero.Promise.delay(100);
			}

			let attachment = await assertBytesOnDisk(item, 'note');
			// The database copy is what a cold start reads. Without the key here
			// the next open has no way back to the bytes, however well the image
			// renders right now.
			assert.include(item.getNote(), 'data-attachment-key="' + attachment.key + '"',
				'the saved note HTML must reference the image attachment');
		});
	});

	describe("closing before the save debounce has run", function () {
		// The window this covers: paste an image, close immediately. The host's
		// pagehide handler can only reach the synchronous half of the save, so
		// without a flush on close the import never happens and the bytes -- which
		// live only in the engine's in-memory blob store -- are gone for good.
		it("captures a canvas image that was never saved", async function () {
			this.timeout(60000);
			let item = await createDataObject('item', { itemType: 'journalArticle' });
			let instance = await Ahafrog.Canvas.open({ item, window: win });
			let deadline = Date.now() + 25000;
			while (!instance._hostReady && Date.now() < deadline) {
				await Zotero.Promise.delay(200);
			}
			let host = null;
			while (Date.now() < deadline) {
				host = instance._iframeWindow.wrappedJSObject.__ahafrogCanvasHost;
				if (host && host.mounted) {
					break;
				}
				await Zotero.Promise.delay(100);
			}
			assert.isOk(host && host.mounted, 'canvas host never mounted a doc');

			// Deliberately no forceSave: this is the "typed and closed" case
			await host.insertImage(PNG_BASE64);
			await instance.close();

			await assertBytesOnDisk(item, 'canvas closed early');
		});
	});

	describe("canvas", function () {
		it("writes the attachment key into the saved ydoc, not just the live store", async function () {
			this.timeout(60000);
			let item = await createDataObject('item', { itemType: 'journalArticle' });
			let instance = await Ahafrog.Canvas.open({ item, window: win });
			let deadline = Date.now() + 25000;
			let host = null;
			try {
				while (!instance._hostReady && Date.now() < deadline) {
					await Zotero.Promise.delay(200);
				}
				assert.isTrue(instance._hostReady, 'canvas host never sent canvas:ready');
				while (Date.now() < deadline) {
					host = instance._iframeWindow.wrappedJSObject.__ahafrogCanvasHost;
					if (host && host.mounted) {
						break;
					}
					await Zotero.Promise.delay(100);
				}
				assert.isOk(host && host.mounted, 'canvas host never mounted a doc');

				await host.insertImage(PNG_BASE64);
				await host.forceSave();

				let attachment = await assertBytesOnDisk(item, 'canvas');

				// A canvas persists its ydoc rather than HTML, so the attachment
				// key has to survive inside the ydoc's own file. The records are
				// serialised as JSON into a ydoc map, so the key appears verbatim
				// in the encoded update -- searching the bytes avoids needing Yjs
				// on the chrome side.
				let ydoc = await Ahafrog.Canvas.Store.find(item);
				assert.isOk(ydoc, 'the canvas ydoc attachment is missing');
				let path = await ydoc.getFilePathAsync();
				assert.isTrue(await IOUtils.exists(path), 'the ydoc file was never written');
				let text = new TextDecoder('iso-8859-1').decode(await IOUtils.read(path));
				assert.include(text, attachment.key,
					'the saved ydoc must reference the image attachment');
			}
			finally {
				instance.close();
			}
		});
	});
});
