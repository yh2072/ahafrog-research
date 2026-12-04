"use strict";

// Serving image bytes to the note/canvas hosts. The host is an iframe, so the
// interesting cases are the refusals: it must not be able to read an arbitrary
// attachment just by naming a key.
describe("Zotero.NoteImages", function () {
	var NI = () => Zotero.NoteImages;
	var libraryID;

	before(function () {
		libraryID = Zotero.Libraries.userLibraryID;
	});

	// A note's images are embedded-image attachments; importFileAttachment
	// refuses a note parent outright ("must be a regular item"), which is
	// exactly the shape this code has to serve
	async function embedImage(noteItem, type = 'image/png') {
		let bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
		let blob = new Blob([bytes], { type });
		return Zotero.Attachments.importEmbeddedImage({ blob, parentItemID: noteItem.id });
	}

	describe("attachment images", function () {
		it("should serve bytes for an image attached to the note", async function () {
			let note = await createDataObject('item', { itemType: 'note', note: '<p>n</p>' });
			let attachment = await embedImage(note);

			let result = await NI().resolve({ attachmentKey: attachment.key }, { ownerItem: note });
			assert.isUndefined(result.error);
			assert.equal(result.bytes.constructor.name, 'Uint8Array');
			assert.isAbove(result.bytes.length, 0);
			assert.match(result.mimeType, /^image\//);
			await note.eraseTx();
		});

		it("should refuse an attachment that belongs to another item", async function () {
			// The host names a key; nothing stops it naming someone else's.
			// Ownership is checked here, not trusted from the iframe
			let note = await createDataObject('item', { itemType: 'note', note: '<p>n</p>' });
			let otherNote = await createDataObject('item', { itemType: 'note', note: '<p>o</p>' });
			let foreign = await embedImage(otherNote);

			let result = await NI().resolve({ attachmentKey: foreign.key }, { ownerItem: note });
			assert.equal(result.error, 'not-permitted');
			assert.isUndefined(result.bytes);
			await note.eraseTx();
			await otherNote.eraseTx();
		});

		it("should report a missing attachment rather than throwing", async function () {
			let note = await createDataObject('item', { itemType: 'note', note: '<p>n</p>' });
			let result = await NI().resolve({ attachmentKey: 'NOSUCHKY' }, { ownerItem: note });
			assert.equal(result.error, 'not-found');
			await note.eraseTx();
		});

		it("should refuse a non-image attachment", async function () {
			// An image request must not become a way to read a PDF out of the library
			let note = await createDataObject('item', { itemType: 'note', note: '<p>n</p>' });
			let notAnImage = await embedImage(note, 'image/png');
			// Rewrite the stored type: a note child that is not an image is the
			// case the type guard exists for
			notAnImage.attachmentContentType = 'application/pdf';
			await notAnImage.saveTx();
			let result = await NI().resolve({ attachmentKey: notAnImage.key }, { ownerItem: note });
			assert.equal(result.error, 'not-an-image');
			await note.eraseTx();
		});
	});

	describe("main figures", function () {
		it("should serve a cached figure crop", async function () {
			let item = await createDataObject('item', { title: 'Figure paper' });
			let attachment = await importFileAttachment('test.pdf', { parentID: item.id });
			let png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
			await Ahafrog.AI.MainFigures.ensure(attachment, {
				detect: async () => [{ page: 1, box: [1, 2, 3, 4], conf: 0.95, bytes: png }],
				assignNumbers: async cands => new Map([[cands[0].candId, 1]])
			});

			let result = await NI().resolve(
				{ figure: { itemKey: item.key, figureId: 'f0' } },
				{ ownerItem: null }
			);
			assert.isUndefined(result.error);
			assert.equal(result.bytes.constructor.name, 'Uint8Array');
			assert.equal(result.mimeType, 'image/png');
			await item.eraseTx();
		});

		it("should report an uncached figure rather than throwing", async function () {
			let item = await createDataObject('item', { title: 'No figures' });
			await importFileAttachment('test.pdf', { parentID: item.id });
			let result = await NI().resolve(
				{ figure: { itemKey: item.key, figureId: 'f7' } },
				{ ownerItem: null }
			);
			assert.equal(result.error, 'not-found');
			await item.eraseTx();
		});
	});

	it("should reject a request it does not understand", async function () {
		let result = await NI().resolve({}, { ownerItem: null });
		assert.equal(result.error, 'bad-request');
	});

	describe("canvas requests", function () {
		it("should refuse an attachment when there is no note to scope it", async function () {
			// A canvas belongs to a regular item, not a note, so it has no
			// scope to authorise an attachment read. Figures are what it may
			// ask for; an attachment key must not become a library-wide reader
			let note = await createDataObject('item', { itemType: 'note', note: '<p>n</p>' });
			let bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
			let att = await Zotero.Attachments.importEmbeddedImage({
				blob: new Blob([bytes], { type: 'image/png' }),
				parentItemID: note.id
			});
			let result = await NI().resolve({ attachmentKey: att.key }, { ownerItem: null });
			assert.equal(result.error, 'not-permitted');
			await note.eraseTx();
		});
	});
});
