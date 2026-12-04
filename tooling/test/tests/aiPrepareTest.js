"use strict";
// Getting papers ready before a workspace asks for them.
//
// The failure this exists to prevent is not an error -- it is a wait. Studio and
// Coding read a paper's structured text and its main figure; both were built
// lazily, so opening a folder of forty papers ran a vision model over all of
// them at once while the user watched. Moving that to import time and to a
// background queue is only worth anything if the queue actually runs, actually
// stays out of the way, and actually reports what is ready.

describe("Ahafrog.AI.Prepare", function () {
	afterEach(function () {
		Zotero.Prefs.clear('ahafrog.prepareOnImport');
	});

	it("only takes an interest in documents it can read", async function () {
		// A note or a link attachment has no text pack and no figure; queueing
		// them would spend the queue on items that can never be prepared
		let note = await createDataObject('item', { itemType: 'note', note: '<p>x</p>' });
		let before = Ahafrog.AI.Prepare.status().queued;
		await Ahafrog.AI.Prepare.notify('add', 'item', [note.id]);
		assert.equal(Ahafrog.AI.Prepare.status().queued, before,
			'a note must not enter the preparation queue');
		await note.eraseTx();
	});

	it("stays out of the way when turned off", async function () {
		Zotero.Prefs.set('ahafrog.prepareOnImport', false);
		let attachment = await importFileAttachment('test.pdf');
		let before = Ahafrog.AI.Prepare.status().queued;
		await Ahafrog.AI.Prepare.notify('add', 'item', [attachment.id]);
		assert.equal(Ahafrog.AI.Prepare.status().queued, before,
			'the pref must actually stop the work, not just hide it');
		await attachment.eraseTx();
	});

	it("reads a folder's readiness without preparing anything", async function () {
		// The selector asks "what is ready?" about a whole folder. If that
		// question builds packs, opening the picker starts extracting the entire
		// collection -- the exact cost this feature exists to avoid.
		let collection = await createDataObject('collection', { name: 'Readiness' });
		let item = await createDataObject('item', { collections: [collection.id] });
		let attachment = await importFileAttachment('test.pdf', { parentID: item.id });

		let rows = await Ahafrog.AI.Prepare.listForCollection(collection);

		assert.lengthOf(rows, 1);
		assert.equal(rows[0].itemID, item.id);
		assert.equal(rows[0].attachmentID, attachment.id);
		assert.isBoolean(rows[0].hasText);
		assert.isBoolean(rows[0].hasFigure);

        // Nothing was built: isCached()/readManifest() only look
		assert.isFalse(await Ahafrog.SDT.isCached(attachment.id),
			'listing a folder must not build a text pack');

		await item.eraseTx();
		await collection.eraseTx();
	});

	it("lists papers that are not ready yet rather than hiding them", async function () {
		// A folder mid-backfill would otherwise look half-empty, and the user
		// could not pick an unprepared paper and ask for it
		let collection = await createDataObject('collection', { name: 'Mid Backfill' });
		let item = await createDataObject('item', { collections: [collection.id] });
		await importFileAttachment('test.pdf', { parentID: item.id });

		let rows = await Ahafrog.AI.Prepare.listForCollection(collection);
		assert.lengthOf(rows, 1, 'an unprepared paper still belongs in the list');
		assert.isFalse(rows[0].hasText);

		await item.eraseTx();
		await collection.eraseTx();
	});

	it("reports an empty folder as empty, not as an error", async function () {
		let collection = await createDataObject('collection', { name: 'Empty' });
		assert.deepEqual(await Ahafrog.AI.Prepare.listForCollection(collection), []);
		assert.deepEqual(await Ahafrog.AI.Prepare.listForCollection(null), []);
		await collection.eraseTx();
	});

	describe("the text side", function () {
		it("asks the pack to warm itself rather than fetching one", async function () {
			// getPack() returns a stale pack and regenerates behind you; ensure()
			// resolves only when the cache is current. For import-time warming,
			// the difference is whether the next reader gets a hit or a miss.
			let source = await Zotero.File.getContentsAsync(PathUtils.join(
				Services.dirsvc.get('CurWorkD', Ci.nsIFile).path,
				'packages', 'ai', 'prepare.js'));
			assert.include(source, 'Ahafrog.SDT.ensure(');
			assert.notInclude(source, 'Ahafrog.SDT.getPack(',
				'preparation must not go through the generating call');
		});

		it("can ask whether a pack exists without making one", async function () {
			let attachment = await importFileAttachment('test.pdf');
			assert.isFalse(await Ahafrog.SDT.isCached(attachment.id));
			await attachment.eraseTx();
		});
	});
});
