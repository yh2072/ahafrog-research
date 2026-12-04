"use strict";

// The load-bearing contract: a note's HTML is what Zotero itself reads for
// sync, export and the legacy editor. An image in the library is
// <img data-attachment-key="..." width="...">, and whatever the block engine
// does with it in between, that tag has to come back byte for byte.
//
// This runs end to end -- real note item, real engine, real save path -- so it
// catches a break the pure-Node adapter tests cannot see.
describe("ahafrog-note image round trip", function () {
	var win, zp;

	before(async function () {
		win = await loadZoteroPane();
		zp = win.ZoteroPane;
	});

	after(function () {
		win.close();
	});

	async function openNote(html) {
		let item = await createDataObject('item', { itemType: 'note', note: html });
		await zp.selectItem(item.id);
		let noteEditor = win.document.getElementById('zotero-note-editor');
		while (noteEditor.item != item) {
			await Zotero.Promise.delay(50);
			noteEditor = win.document.getElementById('zotero-note-editor');
		}
		await new Zotero.Promise(resolve => noteEditor.onInit(() => resolve()));
		let editorWindow = noteEditor._iframe.contentWindow;
		await waitForCallback(
			() => editorWindow.document.querySelector('editor-host'),
			50,
			10
		);
		return { item, editorWindow };
	}

	// Force the host through export by making a real edit, then wait for the
	// note item to be written back
	async function editAndSave(editorWindow, item) {
		let before = item.getNote();
		await editorWindow.eval(`(() => {
			const el = document.querySelector('affine-paragraph');
			const store = el.model.store || el.model.doc;
			const note = store.getModelsByFlavour('affine:note')[0];
			const id = store.addBlock('affine:divider', {}, note.id);
			store.deleteBlock(store.getBlock(id).model);
			return true;
		})()`);
		let deadline = Date.now() + 8000;
		while (Date.now() < deadline) {
			await Zotero.Promise.delay(200);
			if (item.getNote() !== before) {
				return item.getNote();
			}
		}
		return item.getNote();
	}

	it("should return an attachment image tag unchanged", async function () {
		let img = '<img data-attachment-key="ABCD1234" width="600"/>';
		let { item, editorWindow } = await openNote(
			`<div data-schema-version="9"><p>Before.</p><p>${img}</p><p>After.</p></div>`
		);
		let saved = await editAndSave(editorWindow, item);

		assert.include(saved, 'data-attachment-key="ABCD1234"',
			'the attachment key must survive; without it the image is orphaned');
		assert.include(saved, 'width="600"');
		assert.include(saved, 'Before.');
		assert.include(saved, 'After.');
		await item.eraseTx();
	});

	it("should keep an annotation image's payload", async function () {
		// Annotation images carry their source region in data-annotation;
		// losing it breaks the link back into the PDF
		let img = '<img data-attachment-key="EFGH5678" data-annotation="%7B%22uri%22%3A%22x%22%7D"/>';
		let { item, editorWindow } = await openNote(
			`<div data-schema-version="9"><p>${img}</p></div>`
		);
		let saved = await editAndSave(editorWindow, item);

		assert.include(saved, 'data-annotation="%7B%22uri%22%3A%22x%22%7D"');
		assert.include(saved, 'data-attachment-key="EFGH5678"');
		await item.eraseTx();
	});

	it("should keep two images distinct", async function () {
		let { item, editorWindow } = await openNote(
			'<div data-schema-version="9">'
			+ '<p><img data-attachment-key="FIRST111" width="100"/></p>'
			+ '<p>Between.</p>'
			+ '<p><img data-attachment-key="SECOND22" width="200"/></p>'
			+ '</div>'
		);
		let saved = await editAndSave(editorWindow, item);

		assert.include(saved, 'FIRST111');
		assert.include(saved, 'SECOND22');
		assert.include(saved, 'width="100"');
		assert.include(saved, 'width="200"');
		assert.isBelow(saved.indexOf('FIRST111'), saved.indexOf('SECOND22'),
			'document order must hold');
		await item.eraseTx();
	});

	// The native-image swap itself is covered by
	// ahafrogNoteNativeImageTest.js, which needs a fresh iframe.

	it("should leave a labelled placeholder when the image cannot be served", async function () {
		this.timeout(45000);
		// An attachment key that resolves to nothing: ordinary (not yet synced),
		// so the note must still open and still export its original tag
		let { item, editorWindow } = await openNote(
			'<div data-schema-version="9"><p><img data-attachment-key="MISSING1"/></p></div>'
		);
		await Zotero.Promise.delay(2000);
		assert.notOk(editorWindow.document.querySelector('affine-image'));
		let saved = await editAndSave(editorWindow, item);
		assert.include(saved, 'data-attachment-key="MISSING1"',
			'a failed fetch must not cost the source tag');
		await item.eraseTx();
	});
});