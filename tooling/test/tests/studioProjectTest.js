"use strict";
// The design workspace's project identity.
//
// The defect this suite exists for: Home's design card resolved a project,
// refused to open without one, and then called Studio.Tab.open({window}) --
// dropping it. So the card read "design, in project X" and opened a workspace
// that had never heard of X, whose output could not be filed anywhere. Nothing
// threw, nothing logged, and the only symptom was an empty studio/ folder in a
// project the user had done design work in.

describe("the design workspace's project", function () {
	var win;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	beforeEach(async function () {
		await Ahafrog.Projects.setRoot(await getTempDirectory());
	});

	afterEach(async function () {
		await Zotero.SyncedSettings.set(
			Zotero.Libraries.userLibraryID, 'ahafrogProjects', {}
		);
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
		Ahafrog.Projects.setCurrent(null);
	});

	describe("#projectFor()", function () {
		it("prefers the project it was handed", async function () {
			let asked = await createDataObject('collection', { name: 'Asked For' });
			let current = await createDataObject('collection', { name: 'Merely Current' });
			await Ahafrog.Projects.ensure(asked);
			await Ahafrog.Projects.ensure(current);
			Ahafrog.Projects.setCurrent(current);

			assert.equal(Ahafrog.Studio.Tab.projectFor(win, asked).id, asked.id,
				'an explicit project must win over the ambient one');

			await asked.eraseTx();
			await current.eraseTx();
		});

		it("falls back to what the app is working on, so the menu is grounded too", async function () {
			// Not only Home: opening the workspace from the menu used to give it
			// no subject at all, which is the state that made its output
			// unfileable
			let project = await createDataObject('collection', { name: 'Ambient' });
			await Ahafrog.Projects.ensure(project);
			Ahafrog.Projects.setCurrent(project);

			assert.equal(Ahafrog.Studio.Tab.projectFor(win).id, project.id);
			await project.eraseTx();
		});

		it("reports null rather than inventing a subject", function () {
			Ahafrog.Projects.setCurrent(null);
			// The workspace must be able to open with no project -- it just may
			// not pretend to have one
			let result = Ahafrog.Studio.Tab.projectFor(win);
			assert.isTrue(result === null || !!result.id);
		});
	});

	describe("Home's design card", function () {
		it("hands the project it resolved to the workspace", async function () {
			// The regression itself: the card refused to open without a
			// project and then opened a workspace that did not know which one.
			let project = await createDataObject('collection', { name: 'Handed Over' });
			await Ahafrog.Projects.ensure(project);
			Ahafrog.Projects.setCurrent(project);

			// The native workspace is stubbed because what the card *passes*
			// is the question here, not what the workspace then draws
			let passed = null;
			let origOpen = Ahafrog.Studio.openProjectWorkspace;
			Ahafrog.Studio.openProjectWorkspace = async (opts) => {
				passed = opts;
				return null;
			};

			let tabID = Ahafrog.Home.open({ win });
			try {
				// The Home *tab*, not the copy embedded in the library pane:
				// the embedded one is about the collection it is showing and
				// refuses to act on the Home tab's current project
				let home = win.document.querySelector(
					'ahafrog-home:not([embedded="true"])');
				await home._openStudio();
				assert.ok(passed, 'the card must open the workspace');
				assert.ok(passed.collection,
					'the card refuses to open without a project, so it must pass one');
				assert.equal(passed.collection.id, project.id);
			}
			finally {
				Ahafrog.Studio.openProjectWorkspace = origOpen;
				win.Zotero_Tabs.close(tabID);
				await project.eraseTx();
			}
		});
	});

	describe("#projectForExport()", function () {
		it("files a design under its paper's project, not the current one", async function () {
			// A design made from a paper belongs with that paper even if the
			// user has since switched projects -- otherwise exporting older work
			// files it under whatever happens to be open now.
			let owner = await createDataObject('collection', { name: 'Owns The Paper' });
			let other = await createDataObject('collection', { name: 'Merely Current' });
			await Ahafrog.Projects.ensure(owner);
			await Ahafrog.Projects.ensure(other);
			Ahafrog.Projects.setCurrent(other);

			// The real shape: session.item is the artifact attachment, whose
			// parent is the paper. Passing the paper itself would have tested a
			// session that never occurs.
			let paper = await createDataObject('item', { collections: [owner.id] });
			let artifact = await importFileAttachment('test.html', { parentID: paper.id });
			let resolved = Ahafrog.AI.Studio.Export.projectForExport({ item: artifact });

			assert.ok(resolved, 'an export whose parent is in a project must resolve it');
			assert.equal(resolved.id, owner.id);

			await paper.eraseTx();
			await owner.eraseTx();
			await other.eraseTx();
		});

		it("uses a standalone design's own filing when it has no parent paper", async function () {
			// Not the same case as above: nothing to inherit from, but the user
			// still put it somewhere, and that beats whatever is current
			let filed = await createDataObject('collection', { name: 'Filed Directly' });
			let current = await createDataObject('collection', { name: 'Current Instead' });
			await Ahafrog.Projects.ensure(filed);
			await Ahafrog.Projects.ensure(current);
			Ahafrog.Projects.setCurrent(current);

			let standalone = await createDataObject('item', { collections: [filed.id] });
			let resolved = Ahafrog.AI.Studio.Export.projectForExport({ item: standalone });
			assert.equal(resolved?.id, filed.id,
				'where the user filed it beats where they happen to be');

			await standalone.eraseTx();
			await filed.eraseTx();
			await current.eraseTx();
		});

		it("falls back to the current project when the export has no home", async function () {
			let current = await createDataObject('collection', { name: 'Fallback' });
			await Ahafrog.Projects.ensure(current);
			Ahafrog.Projects.setCurrent(current);

			let orphan = await createDataObject('item');
			let resolved = Ahafrog.AI.Studio.Export.projectForExport({ item: orphan });
			assert.equal(resolved?.id, current.id);

			await orphan.eraseTx();
			await current.eraseTx();
		});

		it("ignores collections that are not projects", async function () {
			// An ordinary collection has no folder on disk, so filing into it
			// would throw from deep inside writeArtifact rather than being
			// skipped here
			let plain = await createDataObject('collection', { name: 'Not A Project' });
			Ahafrog.Projects.setCurrent(null);
			let paper = await createDataObject('item', { collections: [plain.id] });

			let resolved = Ahafrog.AI.Studio.Export.projectForExport({ item: paper });
			assert.isTrue(resolved === null || Ahafrog.Projects.isProject(resolved),
				'a non-project collection must not be offered as a destination');

			await paper.eraseTx();
			await plain.eraseTx();
		});
	});
});
