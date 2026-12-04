"use strict";

describe("Zotero.Notes.AhafrogStore", function () {
	it("should create and round-trip ydoc bytes under a note item", async function () {
		let note = await createDataObject('item', { itemType: 'note', note: '<p>hi</p>' });
		let att = await Zotero.Notes.AhafrogStore.ensure(note);
		assert.isTrue(att.isAttachment());
		assert.equal(att.attachmentContentType, Zotero.Notes.AhafrogStore.MIME);
		assert.equal(att.attachmentFilename, Zotero.Notes.AhafrogStore.FILENAME);
		let payload = new Uint8Array([1, 2, 3, 4, 5]);
		await Zotero.Notes.AhafrogStore.writeBytes(att, payload);
		let found = await Zotero.Notes.AhafrogStore.find(note);
		assert.equal(found.id, att.id);
		let loaded = await Zotero.Notes.AhafrogStore.readBytes(found);
		assert.deepEqual([...loaded], [1, 2, 3, 4, 5]);
	});

	it("should reuse the same attachment on ensure", async function () {
		let note = await createDataObject('item', { itemType: 'note', note: '<p>x</p>' });
		let a = await Zotero.Notes.AhafrogStore.ensure(note);
		let b = await Zotero.Notes.AhafrogStore.ensure(note);
		assert.equal(a.id, b.id);
	});

	it("should return null from find for a note without a ydoc attachment", async function () {
		let note = await createDataObject('item', { itemType: 'note', note: '<p>y</p>' });
		assert.isNull(await Zotero.Notes.AhafrogStore.find(note));
	});

	it("should not leave a .tmp file after writeBytes", async function () {
		let note = await createDataObject('item', { itemType: 'note', note: '<p>z</p>' });
		let att = await Zotero.Notes.AhafrogStore.ensure(note);
		await Zotero.Notes.AhafrogStore.writeBytes(att, new Uint8Array([9, 9, 9]));
		let path = await att.getFilePathAsync();
		assert.isFalse(await IOUtils.exists(path + '.tmp'));
	});
});
