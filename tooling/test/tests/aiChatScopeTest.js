"use strict";

describe("Ahafrog.AI.Chat scope persistence", function () {
	var libraryID;

	before(function () {
		libraryID = Zotero.Libraries.userLibraryID;
	});

	it("round-trips an item scope through the note", async function () {
		let item = await createDataObject('item', { title: 'A Paper' });
		let session = new Ahafrog.AI.Chat.Session({
			libraryID,
			itemIDs: [item.id],
			scopeKind: 'items',
			scopeName: 'A Paper'
		});
		session.messages = [{ role: 'user', content: 'hi' }];
		let note = await session.persist();

		let restored = Ahafrog.AI.Chat.fromNote(note);
		assert.equal(restored.scopeKind, 'items');
		assert.deepEqual(restored.itemIDs, [item.id]);
		assert.equal(restored.scopeName, 'A Paper');
	});

	it("round-trips a collection scope", async function () {
		let collection = await createDataObject('collection', { name: 'Reading' });
		let session = new Ahafrog.AI.Chat.Session({
			libraryID,
			itemIDs: [],
			collectionID: collection.id,
			scopeName: 'Reading'
		});
		session.messages = [{ role: 'user', content: 'hi' }];
		let note = await session.persist();

		let restored = Ahafrog.AI.Chat.fromNote(note);
		assert.equal(restored.scopeKind, 'collection');
		assert.equal(restored.collectionID, collection.id);
	});

	it("a library scope excludes full text", function () {
		let session = new Ahafrog.AI.Chat.Session({
			libraryID, itemIDs: [], scopeKind: 'library'
		});
		assert.isFalse(session.includeFullText);

		let items = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
		assert.isTrue(items.includeFullText);
	});

	it("falls back to the caller's scope for a note written before this change", async function () {
		let item = await createDataObject('item', { title: 'Legacy' });
		let note = new Zotero.Item('note');
		note.libraryID = libraryID;
		note.setNote('<div data-schema-version="9" data-ai-conversation="'
			+ encodeURIComponent(JSON.stringify([{ role: 'user', content: 'hi' }]))
			+ '"><h1>AI Conversation</h1></div>');
		await note.saveTx();

		let restored = Ahafrog.AI.Chat.fromNote(note, {
			libraryID, itemIDs: [item.id], scopeName: 'Legacy'
		});
		assert.deepEqual(restored.itemIDs, [item.id]);
		assert.equal(restored.messages.length, 1);
	});

	it("a corrupted scope attribute does not throw", async function () {
		let note = new Zotero.Item('note');
		note.libraryID = libraryID;
		note.setNote('<div data-schema-version="9" data-ai-scope="%7Bnot json">'
			+ '<h1>AI Conversation</h1></div>');
		await note.saveTx();

		assert.isNull(Ahafrog.AI.Chat.scopeFromNote(note));
		let restored = Ahafrog.AI.Chat.fromNote(note, { libraryID, itemIDs: [] });
		assert.deepEqual(restored.itemIDs, []);
	});

	it("drops item keys that no longer resolve", async function () {
		let item = await createDataObject('item', { title: 'Kept' });
		let session = new Ahafrog.AI.Chat.Session({
			libraryID, itemIDs: [item.id], scopeKind: 'items'
		});
		session.messages = [{ role: 'user', content: 'hi' }];
		let note = await session.persist();

		// Splice a key that was never in this library into the stored scope
		let html = note.getNote().replace(
			/data-ai-scope="([^"]*)"/,
			(_, raw) => {
				let scope = JSON.parse(decodeURIComponent(raw));
				scope.itemKeys.push('ZZZZZZZZ');
				return `data-ai-scope="${encodeURIComponent(JSON.stringify(scope))}"`;
			}
		);
		note.setNote(html);
		await note.saveTx();

		let restored = Ahafrog.AI.Chat.fromNote(note);
		assert.deepEqual(restored.itemIDs, [item.id]);
	});
});
