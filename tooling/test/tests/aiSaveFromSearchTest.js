"use strict";

describe("Ahafrog.AI.SaveFromSearch", function () {
	var libraryID, stub;

	before(function () {
		libraryID = Zotero.Libraries.userLibraryID;
	});

	afterEach(function () {
		if (stub) {
			stub.restore();
			stub = null;
		}
	});

	it("saves a paper without a DOI as a minimal item", async function () {
		let item = await Ahafrog.AI.SaveFromSearch.save({
			title: 'No DOI Here',
			authors: ['A Author', 'B Author'],
			year: 2023,
			venue: 'A Journal',
			url: 'https://example.org/paper',
			doi: ''
		}, { libraryID });

		assert.equal(item.getField('title'), 'No DOI Here');
		assert.equal(item.getField('date'), '2023');
		assert.equal(item.getField('publicationTitle'), 'A Journal');
		assert.lengthOf(item.getCreators(), 2);
		assert.equal(item.getCreators()[0].lastName, 'Author');
		assert.equal(item.getCreators()[0].firstName, 'A');
	});

	it("returns the existing item rather than duplicating a known DOI", async function () {
		let existing = await createDataObject('item', { itemType: 'journalArticle' });
		existing.setField('DOI', '10.1/dup');
		await existing.saveTx();

		let saved = await Ahafrog.AI.SaveFromSearch.save(
			{ title: 'Dup', doi: '10.1/dup' }, { libraryID }
		);
		assert.equal(saved.id, existing.id);
	});

	// Real metadata beats our four fields whenever it is reachable, but an
	// unreachable translator must not lose the paper the user asked to keep.
	it("falls back to a minimal item when translation fails", async function () {
		stub = sinon.stub(Ahafrog.AI.SaveFromSearch, 'translateDOI')
			.rejects(new Error('no translator'));

		let item = await Ahafrog.AI.SaveFromSearch.save({
			title: 'Unresolvable', doi: '10.1/nope', year: 2020
		}, { libraryID });

		assert.equal(item.getField('title'), 'Unresolvable');
		assert.equal(item.getField('DOI'), '10.1/nope');
	});

	it("uses the translated item when translation succeeds", async function () {
		let translated = await createDataObject('item', { itemType: 'journalArticle' });
		translated.setField('title', 'From The Translator');
		await translated.saveTx();

		stub = sinon.stub(Ahafrog.AI.SaveFromSearch, 'translateDOI')
			.resolves(translated);

		let item = await Ahafrog.AI.SaveFromSearch.save({
			title: 'Our Poorer Title', doi: '10.1/good'
		}, { libraryID });
		assert.equal(item.getField('title'), 'From The Translator');
	});

	it("files the item into a collection when given one", async function () {
		let collection = await createDataObject('collection', { name: 'Saved' });
		let item = await Ahafrog.AI.SaveFromSearch.save(
			{ title: 'Filed', doi: '' },
			{ libraryID, collectionID: collection.id }
		);
		assert.include(item.getCollections(), collection.id);
	});

	it("handles a one-word author name", async function () {
		let item = await Ahafrog.AI.SaveFromSearch.save({
			title: 'Mononym', authors: ['Plato'], doi: ''
		}, { libraryID });
		let creator = item.getCreators()[0];
		assert.equal(creator.lastName, 'Plato');
		assert.equal(creator.firstName, '');
	});
});
