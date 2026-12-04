"use strict";

describe("Ahafrog.AI.Sessions.saveAnswer", function () {
	var libraryID;

	before(function () {
		libraryID = Zotero.Libraries.userLibraryID;
	});

	it("files the answer under the scope's first item", async function () {
		let item = await createDataObject('item', { title: 'Host Paper' });
		let session = await Ahafrog.AI.Sessions.create({
			libraryID, kind: 'items', itemIDs: [item.id], name: 'Host Paper'
		});
		session.messages = [
			{ role: 'user', content: 'why?' },
			{ role: 'assistant', content: 'Because **of** things.' }
		];

		let note = await Ahafrog.AI.Sessions.saveAnswer(session, 1);
		assert.equal(note.parentItemID, item.id);
		assert.include(note.getNote(), '<strong>of</strong>');
	});

	// Distinct from the conversation, which is already a note -- and it must
	// not come back as a thread the switcher offers to resume.
	it("is a different note from the conversation, and not a conversation", async function () {
		let item = await createDataObject('item', { title: 'Two Notes' });
		let session = await Ahafrog.AI.Sessions.create({
			libraryID, kind: 'items', itemIDs: [item.id], name: 'Two Notes'
		});
		session.messages = [{ role: 'assistant', content: 'An answer.' }];
		await session.persist();

		let note = await Ahafrog.AI.Sessions.saveAnswer(session, 0);
		assert.notEqual(note.id, session.note.id);
		assert.isFalse(note.hasTag(Ahafrog.AI.Chat.CONVERSATION_TAG));
		assert.isTrue(note.hasTag(Ahafrog.AI.Sessions.ANSWER_TAG));

		let listed = await Ahafrog.AI.Sessions.list({ libraryID, itemID: item.id });
		assert.notInclude(listed.map(entry => entry.noteID), note.id);
	});

	it("refuses to save a question", async function () {
		let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
		session.messages = [{ role: 'user', content: 'why?' }];
		let error = null;
		try {
			await Ahafrog.AI.Sessions.saveAnswer(session, 0);
		}
		catch (e) {
			error = e;
		}
		assert.isNotNull(error, "saving a user turn should throw");
	});

	it("files a collection-scoped answer in that collection", async function () {
		let collection = await createDataObject('collection', { name: 'Kept' });
		let session = await Ahafrog.AI.Sessions.create({
			libraryID, kind: 'collection', itemIDs: [], collectionID: collection.id
		});
		session.messages = [{ role: 'assistant', content: 'An answer.' }];

		let note = await Ahafrog.AI.Sessions.saveAnswer(session, 0);
		assert.include(note.getCollections(), collection.id);
	});
});
