"use strict";

// The project page itself: its numbers, its works, its toolbar, the planner
// and the project report (homeView.js, planner.js, AI.Transformations)
describe("The project page", function () {
	var win, root, libraryID;

	before(async function () {
		win = await loadZoteroPane();
		libraryID = Zotero.Libraries.userLibraryID;
	});

	after(function () {
		win.close();
	});

	beforeEach(async function () {
		root = await getTempDirectory();
		await Ahafrog.Projects.setRoot(root);
	});

	afterEach(async function () {
		sinon.restore();
		// Pages first, settings after: a page still drawing a project when
		// the root is cleared would make its folder under the default root,
		// in the user's Documents
		for (let tab of [...win.Zotero_Tabs._tabs]) {
			if (tab.type === 'home') {
				win.Zotero_Tabs.close(tab.id);
			}
		}
		Ahafrog.Projects.setCurrent(null);
		win.document.getElementById('zotero-project-page')?.setCollection(null);
		await Zotero.Promise.delay(100);
		await Zotero.SyncedSettings.set(libraryID, 'ahafrogProjects', {});
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
	});

	// The Home tab's own page -- not the one embedded in the library, which
	// querySelector('ahafrog-home') finds first
	function openHome() {
		let tabID = Ahafrog.Home.open({ win });
		return win.document.getElementById(tabID).querySelector('ahafrog-home');
	}

	async function until(fn, what) {
		for (let i = 0; i < 100; i++) {
			let value = await fn();
			if (value) {
				return value;
			}
			await Zotero.Promise.delay(50);
		}
		throw new Error(`never: ${what}`);
	}

	describe("numbers", function () {
		it("should count papers, and follow a paper leaving the project while the page was away", async function () {
			let collection = await createDataObject('collection', { name: 'Counted Project' });
			await Ahafrog.Projects.ensure(collection);
			let one = await createDataObject('item', { collections: [collection.id] });
			let two = await createDataObject('item', { collections: [collection.id] });
			let note = new Zotero.Item('note');
			note.setNote('<p>Reading notes</p>');
			note.setCollections([collection.id]);
			await note.saveTx();

			let page = win.document.getElementById('zotero-project-page');
			let wasOpen = Zotero.Prefs.get('ahafrog.projectPage');
			try {
				await win.ZoteroPane.collectionsView.selectCollection(collection.id);
				win.ZoteroPane.toggleProjectPage(true);
				let count = page.querySelector('.af-hub-count');
				await until(() => count.getAttribute('data-l10n-args')?.includes('"count":2'),
					'two papers, the note not among them');

				// To the paper list, take one out, and back
				win.ZoteroPane.toggleProjectPage(false);
				one.deleted = true;
				await one.saveTx();
				win.ZoteroPane.toggleProjectPage(true);
				await until(() => count.getAttribute('data-l10n-args')?.includes('"count":1'),
					'the trashed paper no longer counted');
			}
			finally {
				win.ZoteroPane.toggleProjectPage(!!wasOpen);
				await note.eraseTx();
				await one.eraseTx();
				await two.eraseTx();
				await collection.eraseTx();
			}
		});
	});

	describe("works", function () {
		it("should rename a drawing's file and keep its item pointing at it", async function () {
			let collection = await createDataObject('collection', { name: 'Rename Works' });
			let folder = await Ahafrog.Projects.ensure(collection);
			let svg = PathUtils.join(folder, 'draw', 'Figure.svg');
			await IOUtils.makeDirectory(PathUtils.parent(svg), { ignoreExisting: true });
			await IOUtils.writeUTF8(svg, '<svg xmlns="http://www.w3.org/2000/svg"/>');
			await Ahafrog.ProjectWorks.sync(collection);

			let home = openHome();
			sinon.stub(Ahafrog.AF.Dialog, 'prompt').resolves('Figure 1 framework');
			await home._renameWork({ path: svg, title: 'Figure' }, { id: 'draw' });

			let renamed = PathUtils.join(folder, 'draw', 'Figure 1 framework.svg');
			assert.isTrue(await IOUtils.exists(renamed));
			assert.isFalse(await IOUtils.exists(svg));
			let linked = collection.getChildItems(false).find(i => i.isAttachment());
			assert.equal(linked.getFilePath(), renamed, 'the item in the project list follows the file');
			await collection.eraseTx();
		});

		it("should move a deleted work to the Trash, and its item to the library's trash", async function () {
			let collection = await createDataObject('collection', { name: 'Delete Works' });
			let folder = await Ahafrog.Projects.ensure(collection);
			let doc = PathUtils.join(folder, 'draw', 'Old.svg');
			await IOUtils.makeDirectory(PathUtils.parent(doc), { ignoreExisting: true });
			await IOUtils.writeUTF8(doc, '<svg xmlns="http://www.w3.org/2000/svg"/>');
			await Ahafrog.ProjectWorks.sync(collection);
			let trash = await getTempDirectory();
			Ahafrog.Projects._trashDirOverride = trash;
			try {
				let home = openHome();
				Ahafrog.Projects.setCurrent(collection);
				sinon.stub(Ahafrog.AF.Dialog, 'confirm').resolves(true);
				await home._deleteWork({ path: doc, title: 'Old.svg' }, { id: 'draw' });

				assert.isFalse(await IOUtils.exists(doc));
				assert.isTrue(await IOUtils.exists(PathUtils.join(trash, 'Old.svg')),
					'in the Trash, where it can be put back from');
				let linked = collection.getChildItems(false, true).find(i => i.isAttachment());
				assert.isTrue(linked.deleted, 'not left behind as a missing file');
			}
			finally {
				Ahafrog.Projects._trashDirOverride = null;
				await collection.eraseTx();
			}
		});

		it("should move a deleted note to the library's trash, after asking", async function () {
			let collection = await createDataObject('collection', { name: 'Delete Note' });
			let note = new Zotero.Item('note');
			note.setNote('<p>Draft idea</p>');
			note.setCollections([collection.id]);
			await note.saveTx();
			let home = openHome();
			let confirm = sinon.stub(Ahafrog.AF.Dialog, 'confirm').resolves(false);
			await home._deleteWork({ itemID: note.id, title: 'Draft idea' }, { id: 'notes' });
			assert.isFalse(note.deleted, 'no is no');
			confirm.resolves(true);
			await home._deleteWork({ itemID: note.id, title: 'Draft idea' }, { id: 'notes' });
			assert.isTrue(note.deleted);
			await note.eraseTx();
			await collection.eraseTx();
		});

		it("should open a menu for a work from the keyboard", async function () {
			let home = openHome();
			let tile = home._workTile({ title: 'A note', itemID: 1, modified: Date.now() },
				{ id: 'notes', open() {} });
			home.append(tile);
			let popup = home._workMenu(null, { title: 'A note', itemID: 1 }, { id: 'notes', open() {} }, tile);
			let ids = [...popup.querySelectorAll('menuitem')].map(m => m.getAttribute('data-l10n-id'));
			assert.include(ids, 'project-files-menu-open');
			assert.include(ids, 'home-work-trash-note');
			assert.notInclude(ids, 'project-files-menu-rename', 'a note is named by its first line');
			popup.hidePopup();
			tile.remove();
		});
	});

	describe("toolbar", function () {
		it("should group the toolbar and keep Studio with the things you make", async function () {
			let home = openHome();
			await until(() => home.querySelector('.af-home-caps [data-create="more"]'), 'toolbar');
			let row = [...home.querySelector('.af-home-caps').children];
			let order = row.map(el => el.dataset?.create || (el.classList.contains('af-hub-create-sep') ? '|' : '…'));
			let studio = order.indexOf('studio');
			let sep = order.indexOf('|');
			assert.isAbove(sep, 0, 'there is a divider between groups');
			assert.isBelow(studio, sep, 'Studio is in the first group');
			assert.isBelow(order.indexOf('note'), sep);
			assert.isAbove(order.indexOf('find-papers'), sep);
		});

		it("should ask which report to write when there is more than one kind", async function () {
			let collection = await createDataObject('collection', { name: 'Report Kinds' });
			await Ahafrog.Projects.ensure(collection);
			let home = openHome();
			await until(() => home.querySelector('.af-home-caps [data-create="more"]'), 'toolbar');
			let run = sinon.stub(Ahafrog.AI.Transformations, 'runOverCollection');
			await home._openReports(collection);
			assert.isFalse(run.called, 'nothing is written before the user picks');
			let popup = home.querySelector('menupopup');
			let names = [...popup.querySelectorAll('menuitem')].map(m => m.dataset.template);
			assert.include(names, 'literature-review');
			assert.include(names, 'research-gaps');
			popup.hidePopup();
			await collection.eraseTx();
		});

		it("should not start a report on a project with no papers", async function () {
			let collection = await createDataObject('collection', { name: 'Empty Report' });
			await Ahafrog.Projects.ensure(collection);
			let home = openHome();
			let run = sinon.stub(Ahafrog.AI.Transformations, 'runOverCollection');
			await home._openReports(collection, 'literature-review');
			assert.isFalse(run.called);
			let status = home.querySelector('.af-home-status');
			assert.isFalse(status.hidden);
			assert.equal(status.textContent,
				await win.document.l10n.formatValue('home-report-empty'));
			await collection.eraseTx();
		});
	});

	describe("planner", function () {
		it("should set aside a plan that does not parse instead of writing over it", async function () {
			let collection = await createDataObject('collection', { name: 'Broken Plan' });
			let folder = await Ahafrog.Projects.ensure(collection);
			let path = PathUtils.join(folder, 'planner.json');
			await IOUtils.writeUTF8(path, '{"tasks": [{"id": "a", "title": "Submit"');
			await Ahafrog.Planner.addTask(collection, { title: 'New task' });

			let kept = (await IOUtils.getChildren(folder))
				.filter(p => PathUtils.filename(p).startsWith('planner.unreadable-'));
			assert.lengthOf(kept, 1, 'the unreadable plan is kept beside the new one');
			assert.include(await IOUtils.readUTF8(kept[0]), 'Submit');
			let plan = await Ahafrog.Planner.load(collection);
			assert.deepEqual(plan.tasks.map(t => t.title), ['New task']);
			await collection.eraseTx();
		});

		it("should move a task between columns with the arrow keys", async function () {
			let collection = await createDataObject('collection', { name: 'Keyboard Plan' });
			await Ahafrog.Projects.ensure(collection);
			let task = await Ahafrog.Planner.addTask(collection, { title: 'Write intro' });
			let home = openHome();
			Ahafrog.Projects.setCurrent(collection);
			home._setView('plan');
			let card = await until(() => home.querySelector(`.af-plan-card[data-task="${task.id}"]`), 'card');
			assert.equal(card.tabIndex, 0, 'reachable with Tab');
			card.focus();
			card.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
			await until(async () => (await Ahafrog.Planner.load(collection)).tasks[0].status == 'doing',
				'moved to doing');
			home._setView('work');
			await collection.eraseTx();
		});

		it("should not call a milestone late on the day it is due, in local time", async function () {
			let collection = await createDataObject('collection', { name: 'Today Plan' });
			await Ahafrog.Projects.ensure(collection);
			let today = Zotero.Date.dateToSQL(new Date()).slice(0, 10);
			await Ahafrog.Planner.addMilestone(collection, { title: 'Due today', date: today });
			await Ahafrog.Planner.addMilestone(collection, { title: 'No date', date: '' });
			let home = openHome();
			Ahafrog.Projects.setCurrent(collection);
			home._setView('plan');
			let chips = await until(() => {
				let all = home.querySelectorAll('.af-plan-milestone');
				return all.length == 2 && all;
			}, 'milestones');
			for (let chip of chips) {
				assert.isFalse(chip.classList.contains('is-late'), chip.textContent);
			}
			home._setView('work');
			await collection.eraseTx();
		});
	});

	describe("subprojects", function () {
		it("should count a paper in two subprojects once, and leave them out when asked", async function () {
			let parent = await createDataObject('collection', { name: 'Book' });
			let ch1 = await createDataObject('collection', { name: 'Ch 1', parentID: parent.id });
			let ch2 = await createDataObject('collection', { name: 'Ch 2', parentID: parent.id });
			let own = await createDataObject('item', { collections: [parent.id] });
			let shared = await createDataObject('item', { collections: [ch1.id, ch2.id] });
			try {
				let direct = await Ahafrog.Projects.itemCounts();
				assert.equal(direct.get(parent.id), 1);
				let all = await Ahafrog.Projects.itemCounts(undefined, { includeSubcollections: true });
				assert.equal(all.get(parent.id), 2, 'its own paper and the shared one, once');
				assert.equal(all.get(ch1.id), 1);
			}
			finally {
				await own.eraseTx();
				await shared.eraseTx();
				await parent.eraseTx();
			}
		});

		it("should have the report read the papers the page counts", async function () {
			let parent = await createDataObject('collection', { name: 'Scoped Report' });
			let child = await createDataObject('collection', { name: 'Scoped Child', parentID: parent.id });
			let own = await createDataObject('item', { title: 'Own paper', collections: [parent.id] });
			let sub = await createDataObject('item', { title: 'Subproject paper', collections: [child.id] });
			let chat = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('Review.');
			let prompt = () => chat.lastCall.args[0].messages.map(m => m.content).join('\n');
			let notes = [];
			try {
				notes.push(await Ahafrog.AI.Transformations.runOverCollection(parent.id, 'literature-review',
					{ includeSubcollections: false }));
				assert.include(prompt(), 'Own paper');
				assert.notInclude(prompt(), 'Subproject paper');
				notes.push(await Ahafrog.AI.Transformations.runOverCollection(parent.id, 'literature-review'));
				assert.include(prompt(), 'Subproject paper');

				Ahafrog.Projects.setIncludeSubprojects(false);
				let run = sinon.spy(Ahafrog.AI.Transformations, 'runOverCollection');
				let home = openHome();
				sinon.stub(Zotero.Notes, 'open').resolves();
				await home._openReports(parent, 'literature-review');
				assert.isFalse(run.firstCall.args[2].includeSubcollections, 'the page passes its setting on');
				notes.push(await run.firstCall.returnValue);
			}
			finally {
				Zotero.Prefs.clear('ahafrog.project.includeSubprojects');
				for (let note of notes) {
					await note.eraseTx();
				}
				await own.eraseTx();
				await sub.eraseTx();
				await parent.eraseTx();
			}
		});
	});

	describe("folders", function () {
		it("should not make a folder for a collection only looked at", async function () {
			let collection = await createDataObject('collection', { name: 'Just Browsing' });
			let page = win.document.getElementById('zotero-project-page');
			let wasOpen = Zotero.Prefs.get('ahafrog.projectPage');
			try {
				await win.ZoteroPane.collectionsView.selectCollection(collection.id);
				win.ZoteroPane.toggleProjectPage(true);
				await until(() => page.querySelector('.af-hub-works, .af-hub-start'), 'page drawn');
				page._setView('plan');
				await Zotero.Promise.delay(300);
				page._setView('work');
				assert.isFalse(Ahafrog.Projects.isProject(collection));
				assert.isFalse(await IOUtils.exists(PathUtils.join(root, 'Just Browsing')));
			}
			finally {
				win.ZoteroPane.toggleProjectPage(!!wasOpen);
				await collection.eraseTx();
			}
		});
	});

	describe("deleting any work", function () {
		it("should offer the Trash for a design file too", async function () {
			let home = openHome();
			let popup = home._workMenu(null, { title: 'poster.html', path: '/tmp/x/studio/poster.html' },
				{ id: 'studio', open() {} }, home);
			let ids = [...popup.querySelectorAll('menuitem')].map(m => m.getAttribute('data-l10n-id'));
			assert.include(ids, 'project-files-menu-trash');
			assert.notInclude(ids, 'project-files-menu-rename');
			popup.hidePopup();
		});
	});

	describe("report length", function () {
		it("should ask for room, step down when refused, and say when it was cut off", async function () {
			let collection = await createDataObject('collection', { name: 'Long Report' });
			let item = await createDataObject('item', { title: 'Only paper', collections: [collection.id] });
			let chat = sinon.stub(Ahafrog.AI.Provider, 'chat');
			chat.onFirstCall().rejects(new Ahafrog.AI.Provider.Error('max_tokens is too large', { status: 400 }));
			chat.onSecondCall().callsFake(async () => {
				Ahafrog.AI.Provider.lastStats = { finishReason: 'length' };
				return 'A review that ran';
			});
			let note = await Ahafrog.AI.Transformations.runOverCollection(collection.id, 'literature-review');
			assert.isAbove(chat.firstCall.args[0].maxTokens, 4096);
			assert.isBelow(chat.secondCall.args[0].maxTokens, chat.firstCall.args[0].maxTokens);
			assert.include(note.getNote(), Zotero.Utilities.htmlSpecialChars(
				Zotero.ftl.formatValueSync('ai-synthesis-cut-off')));
			Ahafrog.AI.Provider.lastStats = null;
			await note.eraseTx();
			await item.eraseTx();
			await collection.eraseTx();
		});
	});

	describe("report", function () {
		it("should say what it is based on, list its references and flag citations it cannot match", async function () {
			let collection = await createDataObject('collection', { name: 'Report Sources' });
			let a = await createDataObject('item', { title: 'Semantic distance and creativity', collections: [collection.id] });
			a.setCreators([{ firstName: 'Yoed', lastName: 'Kenett', creatorType: 'author' }]);
			a.setField('date', '2019');
			await a.saveTx();
			let b = await createDataObject('item', { title: 'Uncited paper', collections: [collection.id] });
			sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(
				`Creativity tracks semantic distance [item:${a.key}]. A claim with no source [item:ZZZZZZZZ].`
			);
			let note = await Ahafrog.AI.Transformations.runOverCollection(collection.id, 'literature-review');
			let html = note.getNote();

			assert.include(html, Zotero.ftl.formatValueSync('ai-synthesis-title-literature-review'));
			assert.include(html, Zotero.ftl.formatValueSync('ai-synthesis-references'));
			assert.match(html, new RegExp(`<li><a href="zotero://select/library/items/${a.key}">[^<]*Kenett`),
				'the cited paper is in the references, linked to its item');
			assert.notInclude(html, `items/${b.key}`, 'only what the report cites');
			assert.include(html, 'ZZZZZZZZ', 'an invented citation is shown, not hidden');
			assert.include(html, Zotero.ftl.formatValueSync('ai-synthesis-unresolved',
				{ count: 1, ids: 'item:ZZZZZZZZ' }));
			// Neither paper has a file, so neither was read in full, and the
			// line must not say it was
			assert.include(html, Zotero.Utilities.htmlSpecialChars(
				Zotero.ftl.formatValueSync('ai-synthesis-coverage-mixed', {
					used: 2,
					total: 2,
					depth: Zotero.ftl.formatValueSync('ai-synthesis-depth-abstract', { count: 2 }),
					date: new Date().toLocaleDateString(Zotero.locale || undefined),
				})
			), 'the coverage line says how many of the papers it read, and how deeply');
			await note.eraseTx();
			await a.eraseTx();
			await b.eraseTx();
			await collection.eraseTx();
		});

		it("should save a copy that opens anywhere, encoding declared", async function () {
			let home = openHome();
			let doc = home._reportDocument('文献综述 — 项目', '<p>正文</p>');
			assert.match(doc, /^<!DOCTYPE html>/);
			assert.include(doc, '<meta charset="utf-8">');
			assert.include(doc, '<title>文献综述 — 项目</title>');
		});
	});
});
