"use strict";

describe("Ahafrog.Projects", function () {
	var root;

	beforeEach(async function () {
		root = await getTempDirectory();
		await Ahafrog.Projects.setRoot(root);
	});

	afterEach(async function () {
		await Zotero.SyncedSettings.set(
			Zotero.Libraries.userLibraryID, 'ahafrogProjects', {}
		);
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
	});

	describe("the workspace root", function () {
		it("should teach Zotero to store linked attachments relative to it", async function () {
			// Without this a linked file records an absolute path, and the
			// library breaks on the user's second machine -- the whole reason
			// the root is local and the mapping is synced
			assert.equal(Zotero.Prefs.get('baseAttachmentPath'), root);
			assert.isTrue(Zotero.Prefs.get('saveRelativeAttachmentPath'));
		});

		it("should report no project when no root has been chosen", async function () {
			Zotero.Prefs.clear('ahafrog.workspaceRoot');
			let collection = await createDataObject('collection');
			assert.isNull(Ahafrog.Projects.folderFor(collection));
			assert.isFalse(Ahafrog.Projects.isProject(collection));
			// "No workspace yet" is a state the home screen renders, not an error
			assert.deepEqual(Ahafrog.Projects.list(), []);
		});
	});

	describe("#ensure()", function () {
		it("should build the whole folder tree under a name a person can read", async function () {
			let collection = await createDataObject('collection', { name: 'Protein Folding' });
			let folder = await Ahafrog.Projects.ensure(collection);

			assert.equal(PathUtils.filename(folder), 'Protein Folding');
			for (let sub of Ahafrog.Projects.FOLDERS) {
				assert.isTrue(await IOUtils.exists(PathUtils.join(folder, sub)),
					sub + ' should exist');
			}
		});

		it("should be idempotent and restore a subfolder the user deleted", async function () {
			let collection = await createDataObject('collection', { name: 'Idempotent' });
			let first = await Ahafrog.Projects.ensure(collection);
			await IOUtils.remove(PathUtils.join(first, 'canvas'), { recursive: true });

			let second = await Ahafrog.Projects.ensure(collection);
			assert.equal(second, first, 'the folder should not move');
			assert.isTrue(await IOUtils.exists(PathUtils.join(first, 'canvas')));
		});

		it("should not let two collections claim one folder", async function () {
			let a = await createDataObject('collection', { name: 'Same Name' });
			let b = await createDataObject('collection', { name: 'Same Name' });
			let fa = await Ahafrog.Projects.ensure(a);
			let fb = await Ahafrog.Projects.ensure(b);

			assert.notEqual(fa, fb);
			assert.equal(PathUtils.filename(fb), 'Same Name-2');
		});

		it("should step around a folder that is already sitting there", async function () {
			// Not only a name another *project* took -- an unrelated directory
			// with the same name would otherwise be adopted, and its contents
			// would silently become the project's
			await IOUtils.makeDirectory(PathUtils.join(root, 'Occupied'));
			let collection = await createDataObject('collection', { name: 'Occupied' });
			let folder = await Ahafrog.Projects.ensure(collection);
			assert.equal(PathUtils.filename(folder), 'Occupied-2');
		});

		it("should strip characters a filesystem would refuse", async function () {
			let collection = await createDataObject('collection', { name: 'a/b:c*d?"<>|' });
			let folder = await Ahafrog.Projects.ensure(collection);
			let name = PathUtils.filename(folder);
			assert.notMatch(name, /[\/\\:*?"<>|]/);
			assert.isTrue(await IOUtils.exists(folder));
		});

		it("should refuse a name that would hide the folder or break on Windows", async function () {
			let collection = await createDataObject('collection', { name: '...hidden.' });
			let name = PathUtils.filename(await Ahafrog.Projects.ensure(collection));
			assert.notMatch(name, /^\./, 'a leading dot would hide it');
			assert.notMatch(name, /[\s.]$/, 'Windows strips these silently');
		});
	});

	describe("#adoptAttachment()", function () {
		it("should move the file into the paper's folder and relink the item to it", async function () {
			let collection = await createDataObject('collection', { name: 'Adopting' });
			let item = await createDataObject('item', { itemType: 'journalArticle' });
			let attachment = await importFileAttachment('test.pdf', { parentItemID: item.id });
			let before = await attachment.getFilePathAsync();

			let moved = await Ahafrog.Projects.adoptAttachment(attachment, collection);

			assert.isNotNull(moved);
			assert.equal(PathUtils.parent(moved), await Ahafrog.Projects.itemFolderFor(item, collection));
			assert.equal(PathUtils.filename(PathUtils.parent(PathUtils.parent(moved))), 'papers');
			assert.isTrue(await IOUtils.exists(moved));
			// The point of moving rather than copying: one file, not two, and
			// the library points at the one the user can see
			assert.isFalse(await IOUtils.exists(before));
			assert.equal(await attachment.getFilePathAsync(), moved);
			assert.equal(attachment.attachmentLinkMode,
				Zotero.Attachments.LINK_MODE_LINKED_FILE);
		});

		it("should keep both papers when two files share a name", async function () {
			let collection = await createDataObject('collection', { name: 'Clash' });
			let one = await createDataObject('item', { itemType: 'journalArticle' });
			let two = await createDataObject('item', { itemType: 'journalArticle' });
			let a = await importFileAttachment('test.pdf', { parentItemID: one.id });
			let b = await importFileAttachment('test.pdf', { parentItemID: two.id });

			let pathA = await Ahafrog.Projects.adoptAttachment(a, collection);
			let pathB = await Ahafrog.Projects.adoptAttachment(b, collection);

			assert.notEqual(pathA, pathB);
			assert.isTrue(await IOUtils.exists(pathA));
			assert.isTrue(await IOUtils.exists(pathB));
		});

		it("should leave an already-linked attachment alone", async function () {
			let collection = await createDataObject('collection', { name: 'Twice' });
			let item = await createDataObject('item', { itemType: 'journalArticle' });
			let attachment = await importFileAttachment('test.pdf', { parentItemID: item.id });

			await Ahafrog.Projects.adoptAttachment(attachment, collection);
			let again = await Ahafrog.Projects.adoptAttachment(attachment, collection);

			assert.isNull(again, 'a second adopt should be a no-op, not a move');
		});
	});

	describe("#adoptAll()", function () {
		it("should move every paper in the collection and report what happened", async function () {
			let collection = await createDataObject('collection', { name: 'Bulk' });
			let a = await createDataObject('item', { itemType: 'journalArticle',
				collections: [collection.id] });
			let b = await createDataObject('item', { itemType: 'journalArticle',
				collections: [collection.id] });
			await importFileAttachment('test.pdf', { parentItemID: a.id });
			await importFileAttachment('test.pdf', { parentItemID: b.id });

			let result = await Ahafrog.Projects.adoptAll(collection);

			assert.equal(result.moved, 2);
			assert.lengthOf(result.failed, 0);
			let papers = PathUtils.join(
				Ahafrog.Projects.folderFor(collection), 'papers');
			let entries = await IOUtils.getChildren(papers);
			assert.lengthOf(entries, 2, 'one folder per paper in papers/');
		});

		it("should be safe to run twice", async function () {
			// The second run must report skips, not failures -- otherwise a
			// user who clicks again sees an error and assumes it broke
			let collection = await createDataObject('collection', { name: 'Twice Bulk' });
			let item = await createDataObject('item', { itemType: 'journalArticle',
				collections: [collection.id] });
			await importFileAttachment('test.pdf', { parentItemID: item.id });

			await Ahafrog.Projects.adoptAll(collection);
			let second = await Ahafrog.Projects.adoptAll(collection);

			assert.equal(second.moved, 0);
			assert.equal(second.skipped, 1);
			assert.lengthOf(second.failed, 0);
		});

		it("should report progress so a long run is not a hang", async function () {
			let collection = await createDataObject('collection', { name: 'Progress' });
			let item = await createDataObject('item', { itemType: 'journalArticle',
				collections: [collection.id] });
			await importFileAttachment('test.pdf', { parentItemID: item.id });

			let seen = [];
			await Ahafrog.Projects.adoptAll(collection, {
				onProgress: r => seen.push(r)
			});
			assert.isAtLeast(seen.length, 1);
			assert.equal(seen[0].total, 1);
		});
	});

	describe("one folder per paper", function () {
		async function paper(collection, fields = {}) {
			let item = createUnsavedDataObject('item', { itemType: 'journalArticle',
				collections: [collection.id] });
			item.setField('title', fields.title || 'Attention is all you need');
			item.setField('date', fields.date || '2017-06-12');
			item.setCreators([{ creatorType: 'author', firstName: 'Ashish', lastName: fields.lastName || 'Vaswani' }]);
			await item.saveTx();
			return item;
		}

		it("should name the folder Author-Year-Title, under papers/", async function () {
			let collection = await createDataObject('collection', { name: 'Named' });
			let item = await paper(collection);
			let dir = await Ahafrog.Projects.ensureItemFolder(item, collection);
			assert.equal(PathUtils.filename(dir), 'Vaswani-2017-Attention is all you need');
			assert.equal(PathUtils.parent(dir),
				PathUtils.join(Ahafrog.Projects.folderFor(collection), 'papers'));
		});

		it("should cut a long title at a word and strip what a filesystem refuses", async function () {
			let collection = await createDataObject('collection', { name: 'Long' });
			let item = await paper(collection, {
				title: 'Sleep: a/very "long" title about consolidation of memory in rodents and humans'
			});
			let name = Ahafrog.Projects.itemFolderName(item);
			assert.notMatch(name, /[/\\:*?"<>|]/);
			assert.isAtMost(name.length, 'Vaswani-2017-'.length + 40);
			assert.match(name, /^Vaswani-2017-Sleep/);
		});

		it("should find the same folder again, by key, even after a rename in Finder", async function () {
			let collection = await createDataObject('collection', { name: 'Stable' });
			let item = await paper(collection);
			let first = await Ahafrog.Projects.ensureItemFolder(item, collection);
			assert.equal(await Ahafrog.Projects.ensureItemFolder(item, collection), first);

			let renamed = PathUtils.join(PathUtils.parent(first), 'my favourite paper');
			await IOUtils.move(first, renamed);
			assert.equal(await Ahafrog.Projects.itemFolderFor(item, collection), renamed);
			assert.equal(await Ahafrog.Projects.ensureItemFolder(item, collection), renamed,
				'a renamed folder is still the item\'s, not a reason to make another');
		});

		it("should give two papers with one name two folders", async function () {
			let collection = await createDataObject('collection', { name: 'Twins' });
			let a = await paper(collection);
			let b = await paper(collection);
			let dirA = await Ahafrog.Projects.ensureItemFolder(a, collection);
			let dirB = await Ahafrog.Projects.ensureItemFolder(b, collection);
			assert.notEqual(dirA, dirB);
			assert.equal((await Ahafrog.Projects.itemFolders(collection)).size, 2);
		});

		it("should make one folder when asked twice at once", async function () {
			let collection = await createDataObject('collection', { name: 'Race' });
			let item = await paper(collection);
			let [a, b] = await Promise.all([
				Ahafrog.Projects.ensureItemFolder(item, collection),
				Ahafrog.Projects.ensureItemFolder(item, collection),
			]);
			assert.equal(a, b);
			let papers = PathUtils.join(Ahafrog.Projects.folderFor(collection), 'papers');
			assert.lengthOf(await IOUtils.getChildren(papers), 1);
		});

		describe("#folderForSelection()", function () {
			it("should show the project for no selection or several, the paper's folder for one", async function () {
				let collection = await createDataObject('collection', { name: 'Navigate' });
				let a = await paper(collection);
				let b = await paper(collection, { lastName: 'Hinton' });
				let note = await createDataObject('item', { itemType: 'note', parentID: a.id });
				let project = await Ahafrog.Projects.ensure(collection);

				assert.equal((await Ahafrog.Projects.folderForSelection(collection, [])).folder, project);
				assert.equal((await Ahafrog.Projects.folderForSelection(collection, [a, b])).folder, project);

				let one = await Ahafrog.Projects.folderForSelection(collection, [a]);
				assert.equal(one.folder, await Ahafrog.Projects.itemFolderFor(a, collection));
				assert.equal(one.item, a);
				// A child note goes to its paper's folder, and a paper with its
				// own note selected is still one paper
				assert.equal((await Ahafrog.Projects.folderForSelection(collection, [note])).folder, one.folder);
				assert.equal((await Ahafrog.Projects.folderForSelection(collection, [a, note])).folder, one.folder);
			});
		});

		it("should keep a paper's PDF in its first project and say where it is from the second", async function () {
			let first = await createDataObject('collection', { name: 'First' });
			let second = await createDataObject('collection', { name: 'Second' });
			let item = await paper(first);
			item.addToCollection(second.id);
			await item.saveTx();
			let attachment = await importFileAttachment('test.pdf', { parentItemID: item.id });

			let path = await Ahafrog.Projects.adoptAttachment(attachment, first);
			assert.isNull(await Ahafrog.Projects.adoptAttachment(attachment, second),
				'already linked: not moved again, not copied');

			let there = await Ahafrog.Projects.ensureItemFolder(item, second);
			assert.notEqual(there, PathUtils.parent(path));
			let elsewhere = await Ahafrog.Projects.filesElsewhere(item, there);
			assert.deepEqual(elsewhere.map(f => f.path), [path]);
			assert.lengthOf(await Ahafrog.Projects.filesElsewhere(item, PathUtils.parent(path)), 0);
		});
	});

	describe("#migrate()", function () {
		// The layout before papers had folders: every PDF straight in papers/,
		// linked from its item
		async function flatPaper(collection, title) {
			let folder = await Ahafrog.Projects.ensure(collection);
			let item = createUnsavedDataObject('item', { itemType: 'journalArticle',
				collections: [collection.id] });
			item.setField('title', title);
			await item.saveTx();
			let source = PathUtils.join(getTestDataDirectory().path, 'test.pdf');
			let target = PathUtils.join(folder, 'papers', title + '.pdf');
			await IOUtils.copy(source, target);
			let attachment = await Zotero.Attachments.linkFromFile({
				file: target, parentItemID: item.id
			});
			return { item, attachment, path: target };
		}

		it("should move each flat PDF into its paper's folder and keep the item pointing at it", async function () {
			let collection = await createDataObject('collection', { name: 'Old Layout' });
			let { item, attachment, path } = await flatPaper(collection, 'Flat paper');

			let result = await Ahafrog.Projects.migrate(collection);

			assert.lengthOf(result.failed, 0);
			assert.lengthOf(result.moved, 1);
			let dir = await Ahafrog.Projects.itemFolderFor(item, collection);
			let now = await attachment.getFilePathAsync();
			assert.equal(PathUtils.parent(now), dir);
			assert.isTrue(await IOUtils.exists(now), 'the file is where the item says');
			assert.isFalse(await IOUtils.exists(path), 'one copy, not two');
			assert.equal(attachment.attachmentLinkMode, Zotero.Attachments.LINK_MODE_LINKED_FILE);
		});

		it("should write down every move, and do nothing the second time", async function () {
			let collection = await createDataObject('collection', { name: 'Logged' });
			let { path } = await flatPaper(collection, 'Logged paper');

			await Ahafrog.Projects.migrate(collection);
			let again = await Ahafrog.Projects.migrate(collection);
			assert.lengthOf(again.moved, 0);
			assert.lengthOf(again.failed, 0);

			let log = await IOUtils.readJSON(PathUtils.join(
				Ahafrog.Projects.folderFor(collection), '.ahafrog', 'migrations.json'));
			assert.lengthOf(log, 1, 'a run that moved nothing adds no entry');
			assert.equal(log[0].moved[0].from, path);
		});

		it("should move an old paper agent into the paper's folder", async function () {
			let collection = await createDataObject('collection', { name: 'Agents' });
			let { item } = await flatPaper(collection, 'Agent paper');
			let folder = Ahafrog.Projects.folderFor(collection);
			let old = PathUtils.join(folder, 'code', '.ahafrog', 'agents', item.key);
			await IOUtils.makeDirectory(old, { createAncestors: true });
			await IOUtils.writeUTF8(PathUtils.join(old, 'manifest.json'), '{}');
			// The project's own analyses are not one paper's
			let analyses = PathUtils.join(folder, 'code', '.ahafrog', 'agents', '_analyses');
			await IOUtils.makeDirectory(analyses);

			await Ahafrog.Projects.migrate(collection);

			let moved = PathUtils.join(await Ahafrog.Projects.itemFolderFor(item, collection), 'agents');
			assert.isTrue(await IOUtils.exists(PathUtils.join(moved, 'manifest.json')));
			assert.isFalse(await IOUtils.exists(old));
			assert.isTrue(await IOUtils.exists(analyses));
		});

		it("should leave a file alone that it cannot place, and keep going", async function () {
			let collection = await createDataObject('collection', { name: 'Partial' });
			let bad = await flatPaper(collection, 'Bad paper');
			let good = await flatPaper(collection, 'Good paper');
			let ensure = Ahafrog.Projects.ensureItemFolder;
			let stub = sinon.stub(Ahafrog.Projects, 'ensureItemFolder').callsFake(function (item, c) {
				if (Ahafrog.Projects.itemForFolder(item).id == bad.item.id) {
					return Promise.reject(new Error('disk full'));
				}
				return ensure.call(Ahafrog.Projects, item, c);
			});
			try {
				let result = await Ahafrog.Projects.migrate(collection);
				assert.lengthOf(result.failed, 1);
				assert.equal(result.failed[0].path, bad.path);
				assert.lengthOf(result.moved, 1);
			}
			finally {
				stub.restore();
			}
			assert.isTrue(await IOUtils.exists(bad.path), 'not lost');
			assert.equal(await bad.attachment.getFilePathAsync(), bad.path, 'not broken');
			assert.notEqual(await good.attachment.getFilePathAsync(), good.path);
		});
	});

	describe("one copy of each paper's text and figures", function () {
		it("grounds Coding and Studio in the paper's own folder, once", async function () {
			let collection = await createDataObject('collection', { name: 'Grounded Once' });
			let folder = await Ahafrog.Projects.ensure(collection);
			let item = await createDataObject('item', { title: 'Grounded paper', collections: [collection.id] });
			let attachment = await importFileAttachment('test.txt', { parentItemID: item.id });
			let expected = (await attachment.attachmentText).trim();
			let figures = sinon.stub(Ahafrog.AI.MainFigures, 'getTop').resolves([]);
			try {
				let project = await Ahafrog.AI.Coding.Project.buildFromCollection(collection);
				// Coding at the project root, Studio in studio/
				await Ahafrog.AI.Coding.Project.writeGrounding(folder, project);
				await Ahafrog.AI.Coding.Project.writeGrounding(PathUtils.join(folder, 'studio'), project);
				let cache = await Ahafrog.Projects.paperCache(item, collection);
				assert.equal((await IOUtils.readUTF8(cache.text)).trim(), expected);
				assert.equal(project.items[0].text, cache.text);
				assert.isFalse(await IOUtils.exists(PathUtils.join(folder, '.ahafrog', 'papers')));
				assert.isFalse(await IOUtils.exists(PathUtils.join(folder, 'studio', '.ahafrog', 'papers')));
				assert.equal(await Ahafrog.Projects.paperTextPath(folder, item.key), cache.text);
			}
			finally {
				figures.restore();
			}
		});

		it("folds the two old copies into the paper's folder, keeping one", async function () {
			let collection = await createDataObject('collection', { name: 'Two Copies' });
			let folder = await Ahafrog.Projects.ensure(collection);
			let item = await createDataObject('item', { title: 'Copied twice', collections: [collection.id] });
			for (let base of ['', 'studio']) {
				let papers = PathUtils.join(folder, base, '.ahafrog', 'papers');
				await IOUtils.makeDirectory(PathUtils.join(papers, item.key), { createAncestors: true });
				await IOUtils.writeUTF8(PathUtils.join(papers, item.key + '.txt'), 'same text');
				await IOUtils.writeUTF8(PathUtils.join(papers, item.key, 'fig-1.png'), base ? 'other figure' : 'figure');
			}

			let result = await Ahafrog.Projects.migrate(collection);

			let cache = await Ahafrog.Projects.paperCache(item, collection);
			assert.equal(await IOUtils.readUTF8(cache.text), 'same text');
			assert.equal(await IOUtils.readUTF8(PathUtils.join(cache.figures, 'fig-1.png')), 'figure');
			assert.isFalse(await IOUtils.exists(PathUtils.join(folder, '.ahafrog', 'papers')),
				'the moved copy leaves nothing behind');
			assert.isFalse(await IOUtils.exists(PathUtils.join(folder, 'studio', '.ahafrog', 'papers', item.key + '.txt')),
				'an identical second copy is dropped');
			// A copy that differs is not ours to pick between: kept, and said so
			let differing = PathUtils.join(folder, 'studio', '.ahafrog', 'papers', item.key, 'fig-1.png');
			assert.isTrue(await IOUtils.exists(differing));
			assert.isTrue(result.kept.some(k => k.path == differing));
		});
	});

	describe("the whole project, for the model", function () {
		it("lists every folder but the asker's own and our bookkeeping", async function () {
			let collection = await createDataObject('collection', { name: 'Whole Project' });
			let folder = await Ahafrog.Projects.ensure(collection);
			let dirs = (await Ahafrog.Projects.projectDirs(collection, { except: ['studio'] }))
				.map(d => PathUtils.filename(d));
			assert.deepEqual(dirs.slice(0, 4), ['papers', 'notes', 'canvas', 'data']);
			assert.includeMembers(dirs, ['code', 'reports', 'office', 'latex', 'draw']);
			assert.notInclude(dirs, 'studio');
			assert.notInclude(dirs, '.ahafrog');
			assert.isTrue(dirs.every(d => PathUtils.parent(PathUtils.join(folder, d)) == folder));
		});

		it("reads the notes, data and drafts beside the papers", async function () {
			let collection = await createDataObject('collection', { name: 'Context' });
			let folder = await Ahafrog.Projects.ensure(collection);
			await createDataObject('item', { title: 'A listed paper', collections: [collection.id] });
			let note = new Zotero.Item('note');
			note.setNote('<p>My hypothesis is about hubs</p>');
			note.addToCollection(collection.id);
			await note.saveTx();
			await IOUtils.writeUTF8(PathUtils.join(folder, 'data', 'results.csv'), 'cond,score\nA,1.2\n');
			await IOUtils.writeUTF8(PathUtils.join(folder, 'reports', 'draft.md'), '# Draft review');

			let context = await Ahafrog.Projects.projectContext(collection);
			assert.include(context, 'A listed paper');
			assert.include(context, 'My hypothesis is about hubs');
			assert.include(context, 'cond,score');
			assert.include(context, '# Draft review');
			assert.include(context, 'code/', 'every folder is named, empty or not');

			let small = await Ahafrog.Projects.projectContext(collection, { budget: 200 });
			assert.isAtMost(small.length, 400, 'the budget holds');
		});
	});

	describe("#writeArtifact()", function () {
		it("should mirror a produced document into the right subfolder", async function () {
			let collection = await createDataObject('collection', { name: 'Mirrors' });
			let path = await Ahafrog.Projects.writeArtifact(
				collection, 'reports', 'Synthesis.html', '<p>body</p>');

			assert.equal(PathUtils.filename(PathUtils.parent(path)), 'reports');
			assert.equal(await IOUtils.readUTF8(path), '<p>body</p>');
		});

		it("should not overwrite an earlier run's output", async function () {
			// Two syntheses of one project are two documents; losing the first
			// is losing work the user paid for
			let collection = await createDataObject('collection', { name: 'Twice Written' });
			let a = await Ahafrog.Projects.writeArtifact(
				collection, 'reports', 'Report.html', 'first');
            let b = await Ahafrog.Projects.writeArtifact(
				collection, 'reports', 'Report.html', 'second');

			assert.notEqual(a, b);
			assert.equal(await IOUtils.readUTF8(a), 'first');
			assert.equal(await IOUtils.readUTF8(b), 'second');
		});

		it("should refuse a filename that would escape the folder", async function () {
			let collection = await createDataObject('collection', { name: 'Escapes' });
			let path = await Ahafrog.Projects.writeArtifact(
				collection, 'reports', '../../escaped.html', 'x');
			// The separators are stripped rather than honoured, so the write
			// lands inside reports/ whatever the caller passed
			assert.equal(PathUtils.filename(PathUtils.parent(path)), 'reports');
		});
	});

	describe("#list()", function () {
		it("should skip a mapping whose collection is gone", async function () {
			let keep = await createDataObject('collection', { name: 'Kept' });
			let gone = await createDataObject('collection', { name: 'Erased' });
			await Ahafrog.Projects.ensure(keep);
			await Ahafrog.Projects.ensure(gone);
			await gone.eraseTx();

			let names = Ahafrog.Projects.list().map(p => p.collection.name);
			assert.deepEqual(names, ['Kept']);
		});
	});

	describe("#contextFor()", function () {
		it("should prefer the current project over the library selection", async function () {
			let win = await loadZoteroPane();
			try {
				let project = await createDataObject('collection', { name: 'Current One' });
				let sidebar = await createDataObject('collection', { name: 'Sidebar One' });
				await Ahafrog.Projects.ensure(project);
				Ahafrog.Projects.setCurrent(project);
				await win.ZoteroPane.collectionsView.selectCollection(sidebar.id);

				assert.equal(Ahafrog.Projects.contextFor(win).id, project.id);
				Ahafrog.Projects.setCurrent(null);
				// Falls back rather than refusing, so the app still works before
				// anyone has made a project
				assert.equal(Ahafrog.Projects.contextFor(win).id, sidebar.id);

				await project.eraseTx();
				await sidebar.eraseTx();
			}
			finally {
				Ahafrog.Projects.setCurrent(null);
				win.close();
			}
		});
	});

	describe("#itemCounts()", function () {
		it("should count a collection's items without loading any of them", async function () {
			let collection = await createDataObject('collection', { name: 'Counted' });
			let kept = await createDataObject('item', { collections: [collection.id] });
			let trashed = await createDataObject('item', { collections: [collection.id] });
			trashed.deleted = true;
			await trashed.saveTx();

			// The state the home screen actually runs in at launch: ids known,
			// objects not loaded, so anything that reaches for the item itself
			// throws instead of returning nothing
			delete Zotero.Items._objectCache[kept.id];
			try {
				let counts = await Ahafrog.Projects.itemCounts();
				// The trashed one is excluded so the card agrees with the row
				// count the library shows after you click it
				assert.equal(counts.get(collection.id), 1);
			}
			finally {
				Zotero.Items.registerObject(kept);
				await kept.eraseTx();
				await trashed.eraseTx();
				await collection.eraseTx();
			}
		});

		it("should count papers only, not the project's notes and work files", async function () {
			let collection = await createDataObject('collection', { name: 'Papers only' });
			let paper = await createDataObject('item', { collections: [collection.id] });
			let note = new Zotero.Item('note');
			note.setNote('<p>Reading notes</p>');
			note.setCollections([collection.id]);
			await note.saveTx();
			// What ProjectWorks adds for a document in office/
			let file = PathUtils.join(Zotero.getTempDirectory().path, 'Manuscript.docx');
			await IOUtils.writeUTF8(file, 'x');
			let work = await Zotero.Attachments.linkFromFile({ file, collections: [collection.id] });
			try {
				let counts = await Ahafrog.Projects.itemCounts();
				assert.equal(counts.get(collection.id), 1);
			}
			finally {
				await work.eraseTx();
				await note.eraseTx();
				await paper.eraseTx();
				await collection.eraseTx();
			}
		});
	});

	describe("#folderForKind()", function () {
		it("should refuse a folder the layout does not define", async function () {
			let collection = await createDataObject('collection', { name: 'Kinds' });
			let notes = await Ahafrog.Projects.folderForKind(collection, 'notes');
			assert.equal(PathUtils.filename(notes), 'notes');

			let err = null;
			try {
				await Ahafrog.Projects.folderForKind(collection, 'nonsense');
			}
			catch (e) {
				err = e;
			}
			assert.isNotNull(err, 'an unknown kind should throw rather than mkdir it');
		});
	});
});

describe("The project files pane", function () {
	var win, pane, root;

	before(async function () {
		win = await loadZoteroPane();
		pane = win.document.getElementById('zotero-project-files');
	});

	beforeEach(async function () {
		root = await getTempDirectory();
		await Ahafrog.Projects.setRoot(root);
	});

	after(async function () {
		await Zotero.SyncedSettings.set(
			Zotero.Libraries.userLibraryID, 'ahafrogProjects', {}
		);
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
		win.close();
	});

	// What the pane is showing once it has caught up with the selection
	async function shown() {
		await pane.update();
		return pane._where().folder;
	}

	it("is always there, under the item list", function () {
		assert.ok(pane);
		assert.isFalse(win.document.getElementById('zotero-project-files-container').hidden);
	});

	it("shows the project with nothing or several selected, a paper's folder with one", async function () {
		let collection = await createDataObject('collection', { name: 'Pane Project' });
		let project = await Ahafrog.Projects.ensure(collection);
		let a = await createDataObject('item', { title: 'First paper', collections: [collection.id] });
		let b = await createDataObject('item', { title: 'Second paper', collections: [collection.id] });
		let attachment = await importFileAttachment('test.pdf', { parentItemID: a.id });
		await Ahafrog.Projects.adoptAttachment(attachment, collection);

		await win.ZoteroPane.collectionsView.selectCollection(collection.id);
		await waitForItemsLoad(win);
		win.ZoteroPane.itemsView.selection.clearSelection();
		assert.equal(await shown(), project, 'nothing selected: the project');

		await win.ZoteroPane.selectItems([a.id, b.id]);
		assert.equal(await shown(), project, 'several selected: the project');

		await win.ZoteroPane.selectItem(a.id);
		let folderA = await Ahafrog.Projects.itemFolderFor(a, collection);
		assert.equal(await shown(), folderA, 'one paper: its folder');
		let names = [...pane.querySelectorAll('.af-files-name')].map(n => n.textContent);
		assert.include(names, 'test.pdf', 'its PDF is listed');

		await win.ZoteroPane.selectItem(attachment.id);
		assert.equal(await shown(), folderA, "the paper's PDF: the paper's folder");
	});

	it("hides the paper list when the project page takes its place", async function () {
		// The list's container sets display: flex, which beat the hidden
		// attribute and left both on screen, one drawn over the other
		let collection = await createDataObject('collection', { name: 'Page Over List' });
		await win.ZoteroPane.collectionsView.selectCollection(collection.id);
		await waitForItemsLoad(win);
		let items = win.document.getElementById('zotero-items-pane');
		try {
			win.ZoteroPane.toggleProjectPage(true);
			assert.isTrue(items.hidden);
			assert.equal(win.getComputedStyle(items).display, 'none');
		}
		finally {
			win.ZoteroPane.toggleProjectPage(false);
		}
		assert.notEqual(win.getComputedStyle(items).display, 'none');
	});

	it("renames, copies and moves files from its menu without breaking the library's links", async function () {
		let collection = await createDataObject('collection', { name: 'Menu Ops' });
		let item = await createDataObject('item', { title: 'Menu paper', collections: [collection.id] });
		let attachment = await importFileAttachment('test.pdf', { parentItemID: item.id });
		let pdf = await Ahafrog.Projects.adoptAttachment(attachment, collection);
		await win.ZoteroPane.collectionsView.selectCollection(collection.id);
		await waitForItemsLoad(win);
		await win.ZoteroPane.selectItem(item.id);
		await pane.update();
		let folder = PathUtils.parent(pdf);

		// Rename: the attachment follows the file
		let renamed = PathUtils.join(folder, 'Renamed.pdf');
		await pane._moveKeepingLinks(pdf, renamed);
		assert.equal(await attachment.getFilePathAsync(), renamed);

		// Copy and paste into the same folder: a copy beside it, not over it
		pane._setClipboard(renamed, false);
		await pane._paste(folder);
		assert.isTrue(await IOUtils.exists(PathUtils.join(folder, 'Renamed 2.pdf')));
		assert.isTrue(await IOUtils.exists(renamed));

		// Cut and paste elsewhere: moved, and still linked
		let sub = PathUtils.join(folder, 'sub');
		await IOUtils.makeDirectory(sub);
		pane._setClipboard(renamed, true);
		await pane._paste(sub);
		assert.isFalse(await IOUtils.exists(renamed));
		assert.equal(await attachment.getFilePathAsync(), PathUtils.join(sub, 'Renamed.pdf'));

		// Never a name that leaves the folder
		assert.isNull(pane._safeName('../escape'));
		assert.isNull(pane._safeName('a/b'));
		assert.equal(pane._safeName('notes.md'), 'notes.md');
	});

	it("offers to make a plain collection a project", async function () {
		let collection = await createDataObject('collection', { name: 'Not Yet' });
		await win.ZoteroPane.collectionsView.selectCollection(collection.id);
		await waitForItemsLoad(win);
		await pane.update();
		assert.isFalse(pane.querySelector('.af-files-message').hidden);
		assert.isFalse(pane.querySelector('.af-files-make').hidden);

		pane.querySelector('.af-files-make').click();
		await Zotero.Promise.delay(300);
		assert.isTrue(Ahafrog.Projects.isProject(collection));
		assert.equal(await shown(), Ahafrog.Projects.folderFor(collection));
	});
});
