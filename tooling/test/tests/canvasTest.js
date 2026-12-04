"use strict";

describe("Ahafrog.Canvas", function () {
	var win;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	// Open a canvas and wait for the host to be mounted with its debug handle.
	var openCanvas = async function () {
		let item = await createDataObject('item', { itemType: 'journalArticle' });
		let instance = await Ahafrog.Canvas.open({ item, window: win });
		let deadline = Date.now() + 25000;
		while (!instance._hostReady && Date.now() < deadline) {
			await Zotero.Promise.delay(200);
		}
		assert.isTrue(instance._hostReady, 'canvas host never sent canvas:ready');
		let host = null;
		while (Date.now() < deadline) {
			host = instance._iframeWindow.wrappedJSObject.__ahafrogCanvasHost;
			if (host && host.mounted) {
				break;
			}
			await Zotero.Promise.delay(100);
		}
		assert.isOk(host && host.mounted, 'canvas host never mounted a doc');
		return { item, instance, host };
	};

	it("should open a canvas tab and complete the ready/load handshake", async function () {
		this.timeout(30000);
		let item = await createDataObject('item', { itemType: 'journalArticle' });
		let instance = await Ahafrog.Canvas.open({ item, window: win });
		// _hostReady flips when chrome receives canvas:ready from the iframe and
		// answers with canvas:load -- proves the ahafrog-note host booted in the
		// XUL content iframe and postMessage works in both directions
		let deadline = Date.now() + 25000;
		while (!instance._hostReady && Date.now() < deadline) {
			await Zotero.Promise.delay(200);
		}
		assert.isTrue(instance._hostReady, 'canvas host never sent canvas:ready');
		let att = await Ahafrog.Canvas.Store.find(item);
		assert.isOk(att, 'canvas.ydoc attachment was not created on ready');
		instance.close();
	});

	it("imports an inserted image as an attachment of the canvas's item", async function () {
		this.timeout(40000);
		// The engine's blob store is in memory and nothing persists it, so the
		// ydoc alone keeps a sourceId that points at nothing after a reopen
		let { item, instance, host } = await openCanvas();
		try {
			await host.insertImage('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'
				+ 'AAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');
			await host.forceSave();

			let images = Zotero.Items.get(item.getAttachments())
				.filter(a => a.attachmentContentType === 'image/png');
			assert.lengthOf(images, 1, 'the pasted image must become an attachment');
			// The canvas ydoc attachment must still be found alongside it
			assert.isOk(await Ahafrog.Canvas.Store.find(item),
				'the ydoc attachment must not be shadowed by image attachments');
		}
		finally {
			instance.close();
		}
	});

	it("serves an image back only to the item that owns it", async function () {
		this.timeout(40000);
		// The key travels through the iframe, so it is a claim rather than an
		// authorisation: a canvas must not be able to read another item's files
		let { item, instance, host } = await openCanvas();
		let other = await createDataObject('item', { itemType: 'journalArticle' });
		try {
			await host.insertImage('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'
				+ 'AAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');
			await host.forceSave();
			let image = Zotero.Items.get(item.getAttachments())
				.find(a => a.attachmentContentType === 'image/png');
			assert.isOk(image, 'setup: image attachment exists');

			let mine = await Zotero.NoteImages.resolve(
				{ attachmentKey: image.key }, { ownerItem: item });
			assert.isOk(mine.bytes, 'the owning item must get its image: ' + mine.error);
			assert.equal(mine.mimeType, 'image/png');

			let theirs = await Zotero.NoteImages.resolve(
				{ attachmentKey: image.key }, { ownerItem: other });
			assert.equal(theirs.error, 'not-permitted',
				'another item must not be able to read it');
		}
		finally {
			instance.close();
		}
	});
});
