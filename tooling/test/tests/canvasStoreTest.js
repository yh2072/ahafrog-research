"use strict";

describe("Ahafrog.Canvas.Store", function () {
	it("should create and round-trip ydoc bytes under a parent item", async function () {
		let parent = await createDataObject('item', { itemType: 'journalArticle' });
		let att = await Ahafrog.Canvas.Store.ensure(parent);
		assert.isTrue(att.isAttachment());
		assert.equal(att.attachmentContentType, Ahafrog.Canvas.Store.MIME);
		assert.equal(att.attachmentFilename, Ahafrog.Canvas.Store.FILENAME);
		let payload = new Uint8Array([1, 2, 3, 4, 5]);
		await Ahafrog.Canvas.Store.writeBytes(att, payload);
		let found = await Ahafrog.Canvas.Store.find(parent);
		assert.equal(found.id, att.id);
		let loaded = await Ahafrog.Canvas.Store.readBytes(found);
		assert.deepEqual([...loaded], [1, 2, 3, 4, 5]);
	});

	it("should reuse the same attachment on ensure", async function () {
		let parent = await createDataObject('item', { itemType: 'journalArticle' });
		let a = await Ahafrog.Canvas.Store.ensure(parent);
		let b = await Ahafrog.Canvas.Store.ensure(parent);
		assert.equal(a.id, b.id);
	});

	it("should not leave a .tmp file after writeBytes", async function () {
		let parent = await createDataObject('item', { itemType: 'journalArticle' });
		let att = await Ahafrog.Canvas.Store.ensure(parent);
		await Ahafrog.Canvas.Store.writeBytes(att, new Uint8Array([9, 9, 9]));
		let path = await att.getFilePathAsync();
		assert.isFalse(await IOUtils.exists(path + '.tmp'));
	});

	it("should return null from find for items without canvas attachment", async function () {
		let parent = await createDataObject('item', { itemType: 'journalArticle' });
		assert.isNull(await Ahafrog.Canvas.Store.find(parent));
	});
});
