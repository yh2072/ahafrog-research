"use strict";
// Which papers a folder-level Studio works from.
//
// The failure mode here is silence. attachmentsFor() understood {item} and
// {collection}; a scope naming a chosen subset fell through both branches to an
// empty list, and the deck came back "no PDF to work from" -- which reads as
// "your papers have no PDFs", not as "your choice was dropped on the floor".

describe("the design workspace's scope", function () {
	var Grounding = () => Ahafrog.Studio.Grounding;

	it("works from the papers the user chose", async function () {
		let chosen = await createDataObject('item');
		let attachment = await importFileAttachment('test.pdf', { parentID: chosen.id });
		let ignored = await createDataObject('item');
		await importFileAttachment('test.pdf', { parentID: ignored.id });

		let out = await Grounding().attachmentsFor({ items: [chosen] });

		assert.lengthOf(out, 1, 'a chosen subset must not fall through to empty');
		assert.equal(out[0].id, attachment.id);

		await chosen.eraseTx();
		await ignored.eraseTx();
	});

	it("still understands a single paper and a whole folder", async function () {
		let collection = await createDataObject('collection', { name: 'Whole Folder' });
		let paper = await createDataObject('item', { collections: [collection.id] });
		await importFileAttachment('test.pdf', { parentID: paper.id });

		assert.lengthOf(await Grounding().attachmentsFor({ item: paper }), 1);
		assert.lengthOf(await Grounding().attachmentsFor({ collection }), 1);

		await paper.eraseTx();
		await collection.eraseTx();
	});

	it("reads a folder without reaching through unloaded items", async function () {
		// collection.getChildItems() throws when items are not loaded, which is
		// the state a workspace opened before the library tree ever rendered is
		// in -- the same trap that left the home screen blank at launch.
		let collection = await createDataObject('collection', { name: 'Unloaded Scope' });
		let paper = await createDataObject('item', { collections: [collection.id] });
		await importFileAttachment('test.pdf', { parentID: paper.id });
		delete Zotero.Items._objectCache[paper.id];
		try {
			let out = await Grounding().attachmentsFor({ collection });
			assert.lengthOf(out, 1);
		}
		finally {
			Zotero.Items.registerObject(paper);
			await paper.eraseTx();
			await collection.eraseTx();
		}
	});

	it("skips papers with nothing to read", async function () {
		let empty = await createDataObject('item');
		assert.deepEqual(await Grounding().attachmentsFor({ items: [empty] }), []);
		await empty.eraseTx();
	});

	it("gives the same selection the same deck twice", async function () {
		// The id is derived from the papers, so reopening a selection returns to
		// the work rather than starting a second copy of it -- and two different
		// selections must not land on the same deck
		let source = await Zotero.File.getContentsAsync(PathUtils.join(
			Services.dirsvc.get('CurWorkD', Ci.nsIFile).path,
			'features', 'produce', 'studio', 'bridge', 'daemon.js'));
		assert.include(source, 'zotero-selection-',
			'a chosen subset needs a project id of its own');
		assert.include(source, '.sort().join',
			'the id must not depend on the order the papers were picked in');
	});

	describe("reading the scope", function () {
		// One paper, a subset the user picked, a whole folder. Each place that
		// told these apart on its own threw for the subset in turn -- the id,
		// then the project name, then the brief -- so they are read once, here.

		it("answers for all three shapes", async function () {
			let collection = await createDataObject('collection', { name: 'Three Shapes' });
			let paper = await createDataObject('item', { collections: [collection.id] });
			paper.setField('title', 'A Paper');
			await paper.saveTx();
			let other = await createDataObject('item', { collections: [collection.id] });

			let one = Grounding().describeScope({ item: paper });
			assert.equal(one.kind, 'item');
			assert.equal(one.name, paper.getDisplayTitle());

			let few = Grounding().describeScope({ items: [paper, other] });
			assert.equal(few.kind, 'items');
			assert.equal(few.name, '2 papers');

			let all = Grounding().describeScope({ collection });
			assert.equal(all.kind, 'collection');
			assert.equal(all.name, 'Three Shapes');

			for (let described of [one, few, all]) {
				assert.ok(described.projectID, 'every scope needs a project id');
				assert.ok(described.name, 'and a name to show');
			}

			await paper.eraseTx();
			await other.eraseTx();
			await collection.eraseTx();
		});

		it("does not throw for a scope it cannot read", function () {
			// Better a deck that says it has nothing to work from than a stack
			// trace in an alert box
			assert.isNull(Grounding().describeScope({}));
			assert.isNull(Grounding().describeScope(undefined));
			assert.isNull(Grounding().describeScope({ items: [] }));
		});

		it("does not depend on the order papers were picked in", async function () {
			let a = await createDataObject('item');
			let b = await createDataObject('item');
			assert.equal(
				Grounding().describeScope({ items: [a, b] }).projectID,
				Grounding().describeScope({ items: [b, a] }).projectID
			);
			await a.eraseTx();
			await b.eraseTx();
		});

		it("briefs the agent on a chosen subset without reaching for a folder", async function () {
			// deckBrief() read scope.collection.name directly, which is what put
			// «can't access property "name", scope.collection is undefined» in
			// front of the user when they designed a multi-paper selection
			let a = await createDataObject('item');
			let b = await createDataObject('item');
			let brief = Grounding().deckBrief({ items: [a, b] }, [], { papers: [] });
			assert.include(brief, '2 papers');
			await a.eraseTx();
			await b.eraseTx();
		});
	});

	describe("the project the papers belong to", function () {
		it("finds the project folders that exist, and no others", async function () {
			let projectDir = await getTempDirectory();
			for (let kind of ['studio', 'notes', 'data']) {
				await IOUtils.makeDirectory(PathUtils.join(projectDir, kind));
			}
			let collection = await createDataObject('collection');
			let folderForKind = sinon.stub(Ahafrog.Projects, 'folderForKind')
				.resolves(PathUtils.join(projectDir, 'studio'));
			try {
				assert.deepEqual(await Grounding().projectDirsFor(collection), [
					PathUtils.join(projectDir, 'notes'),
					PathUtils.join(projectDir, 'data')
				]);
				assert.deepEqual(await Grounding().projectDirsFor(null), [], 'no project, nothing linked');
			}
			finally {
				folderForKind.restore();
				await collection.eraseTx();
			}
		});

		it("tells the agent to design from the project, not the papers alone", async function () {
			let a = await createDataObject('item');
			let collection = await createDataObject('collection', { name: 'Creativity' });
			let brief = Grounding().deckBrief(
				{ items: [a], collection }, [], { papers: [] },
				['/p/notes', '/p/data']
			);
			assert.include(brief, 'in the project “Creativity”');
			assert.include(brief, "/p/notes  -- the user's notes");
			assert.include(brief, "/p/data  -- the user's data");
			assert.notInclude(Grounding().deckBrief({ items: [a] }, [], { papers: [] }), 'project these papers belong to');
			await a.eraseTx();
			await collection.eraseTx();
		});
	});

	describe("choosing them", function () {
		it("takes the library selection as the answer when there is one", async function () {
			let source = await Zotero.File.getContentsAsync(PathUtils.join(
				Services.dirsvc.get('CurWorkD', Ci.nsIFile).path,
				'platform', 'chrome', 'content', 'zotero', 'zoteroPane.js'));
			// Someone who highlighted four papers and clicked Studio has already
			// said which ones; asking again would be a dialog with a known answer
			assert.include(source, 'chooseSurfacePapers');
			assert.include(source, 'selectItemsDialog.xhtml',
				'reuse the app\'s own picker rather than growing a second one');
		});

		it("prepares the chosen papers ahead of the background queue", async function () {
			let source = await Zotero.File.getContentsAsync(PathUtils.join(
				Services.dirsvc.get('CurWorkD', Ci.nsIFile).path,
				'platform', 'chrome', 'content', 'zotero', 'zoteroPane.js'));
			assert.include(source, 'Ahafrog.AI.Prepare?.prepareNow?.(',
				'work in front of the user must not queue behind an hours-long backfill');
		});
	});
});
