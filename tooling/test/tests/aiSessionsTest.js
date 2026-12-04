"use strict";

describe("Ahafrog.AI.Sessions", function () {
	var libraryID;

	before(function () {
		libraryID = Zotero.Libraries.userLibraryID;
	});

	it("keeps two conversations on one item apart", async function () {
		let item = await createDataObject('item', { title: 'Two Threads' });
		let a = await Ahafrog.AI.Sessions.create({
			libraryID, kind: 'items', itemIDs: [item.id], name: 'First'
		});
		let b = await Ahafrog.AI.Sessions.create({
			libraryID, kind: 'items', itemIDs: [item.id], name: 'Second'
		});
		assert.notEqual(a.note.id, b.note.id);

		let listed = await Ahafrog.AI.Sessions.list({ libraryID, itemID: item.id });
		assert.lengthOf(listed, 2);
		assert.sameMembers(listed.map(s => s.title), ['First', 'Second']);
	});

	it("filters to one item", async function () {
		let mine = await createDataObject('item', { title: 'Mine' });
		let other = await createDataObject('item', { title: 'Other' });
		await Ahafrog.AI.Sessions.create({
			libraryID, kind: 'items', itemIDs: [mine.id], name: 'About mine'
		});
		await Ahafrog.AI.Sessions.create({
			libraryID, kind: 'items', itemIDs: [other.id], name: 'About other'
		});

		let listed = await Ahafrog.AI.Sessions.list({ libraryID, itemID: mine.id });
		assert.deepEqual(listed.map(s => s.title), ['About mine']);
	});

	it("reopens a session with its turns and its scope", async function () {
		let item = await createDataObject('item', { title: 'Resumed' });
		let session = await Ahafrog.AI.Sessions.create({
			libraryID, kind: 'items', itemIDs: [item.id], name: 'Resumed'
		});
		session.messages = [
			{ role: 'user', content: 'what is this about?' },
			{ role: 'assistant', content: 'things' }
		];
		await session.persist();

		let reopened = Ahafrog.AI.Sessions.open(session.note.id);
		assert.lengthOf(reopened.messages, 2);
		assert.deepEqual(reopened.itemIDs, [item.id]);
		assert.equal(reopened.scopeKind, 'items');
	});

	it("removing a session takes it out of the list", async function () {
		let item = await createDataObject('item', { title: 'Doomed' });
		let session = await Ahafrog.AI.Sessions.create({
			libraryID, kind: 'items', itemIDs: [item.id], name: 'Doomed'
		});
		await Ahafrog.AI.Sessions.remove(session.note.id);

		let listed = await Ahafrog.AI.Sessions.list({ libraryID, itemID: item.id });
		assert.lengthOf(listed, 0);
	});

	it("names a session after what it is pinned to", async function () {
		let item = await createDataObject('item', { title: 'A Very Long Paper Title' });
		assert.equal(
			Ahafrog.AI.Sessions.defaultName({ kind: 'items', itemIDs: [item.id] }),
			'A Very Long Paper Title'
		);

		let collection = await createDataObject('collection', { name: 'Reading' });
		assert.equal(
			Ahafrog.AI.Sessions.defaultName({ kind: 'collection', collectionID: collection.id }),
			'Reading'
		);
	});

	// Names come from data (an item title, a collection name), never from a
	// string bundle: this module is XPCOM and has no element to bind Fluent to,
	// and a stored English label would not re-localize if the user switched
	// language. A scope with no data-derived name returns '', and the pane
	// renders a localized placeholder in its place.
	it("returns an empty name where there is no data to name it after", function () {
		assert.equal(Ahafrog.AI.Sessions.defaultName({ kind: 'library' }), '');
		assert.equal(Ahafrog.AI.Sessions.defaultName({ kind: 'items', itemIDs: [] }), '');
	});

	it("clips a very long title", async function () {
		let long = 'x'.repeat(120);
		let item = await createDataObject('item', { title: long });
		let name = Ahafrog.AI.Sessions.defaultName({ kind: 'items', itemIDs: [item.id] });
		assert.isBelow(name.length, 70);
		assert.match(name, /…$/);
	});
});
