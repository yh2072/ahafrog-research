"use strict";

describe("The home screen", function () {
	var win, root;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	beforeEach(async function () {
		root = await getTempDirectory();
		await Ahafrog.Projects.setRoot(root);
	});

	afterEach(async function () {
		await Zotero.SyncedSettings.set(
			Zotero.Libraries.userLibraryID, 'ahafrogProjects', {}
		);
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
		Ahafrog.Projects.setCurrent(null);
		// Leave no home tab behind: the next test opens its own, and the module
		// deliberately reuses one that is still there
		for (let tab of [...win.Zotero_Tabs._tabs]) {
			if (tab.type === 'home') {
				win.Zotero_Tabs.close(tab.id);
			}
		}
	});

	it("should mount and offer what can be made in a project", async function () {
		let tabID = Ahafrog.Home.open({ win });
		let home = win.document.querySelector('ahafrog-home:not([embedded="true"])');

		assert.isNotNull(home, 'the element should be in the tab');
		await waitForCallback(
			() => home.querySelector('.af-home-caps')?.children.length,
			50, 20
		);
		// The "新建" row: one button per kind of work, and the rest behind "more"
		let ids = [...home.querySelectorAll('.af-home-caps [data-create]')]
			.map(b => b.dataset.create);
		for (let id of ['note', 'doc', 'canvas', 'draw', 'find-papers', 'studio', 'code',
			'more', 'sheet', 'slides', 'import', 'report']) {
			assert.include(ids, id, `the create row offers ${id}`);
		}
		// Every button says what it is in words, not only with an icon
		for (let label of home.querySelectorAll('.af-home-caps .af-hub-create-label')) {
			assert.isTrue(label.hasAttribute('data-l10n-id'));
		}
		win.Zotero_Tabs.close(tabID);
	});

	it("should be one place, not a new tab each time", async function () {
		let first = Ahafrog.Home.open({ win });
		let second = Ahafrog.Home.open({ win });
		assert.equal(second, first, 'a second Home should select the first');
		assert.lengthOf(
			win.Zotero_Tabs._tabs.filter(t => t.type === 'home'), 1
		);
		win.Zotero_Tabs.close(first);
	});

	it("should ask for a workspace folder until one is chosen", async function () {
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
		let tabID = Ahafrog.Home.open({ win });
		let home = win.document.querySelector('ahafrog-home:not([embedded="true"])');
		home.render();

		assert.isFalse(home.querySelector('.af-home-setup').hidden,
			'nothing else on this screen works without a folder');
		win.Zotero_Tabs.close(tabID);
	});

	it("should sit right after the library rather than at the end", async function () {
		// Home is a fixed place in the app, not another document you opened, so
		// it must not drift to the end of a row of reader tabs
		let note = await createDataObject('item', { itemType: 'note', note: '<p>x</p>' });
		await Zotero.Notes.open(note.id, null, { openInBackground: true });
		let tabID = Ahafrog.Home.open({ win });

		let index = win.Zotero_Tabs._tabs.findIndex(t => t.id === tabID);
		assert.equal(index, 1, 'Home belongs directly after the library tab');
		win.Zotero_Tabs.close(tabID);
		await note.eraseTx();
	});

	it("should open behind a restored document when asked not to select", async function () {
		// What startup does when the last session left a reader open: Home is
		// there to go back to, but it does not interrupt what you were reading
		let before = win.Zotero_Tabs.selectedID;
		let tabID = Ahafrog.Home.open({ win, select: false });
		assert.equal(win.Zotero_Tabs.selectedID, before,
			'opening Home in the background must not steal the selection');
		win.Zotero_Tabs.close(tabID);
	});

	it("should have a restore hook for every tab type it can create", async function () {
		// The hook table is the only thing standing between "a tab type nobody
		// wrote a hook for" and "session restore throws and every tab after it is
		// lost". canvas and translation were both missing, so quitting with a
		// canvas open cost the rest of the restore on the next launch.
		let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
		let created = new Set();
		for (let rel of [
			'platform/chrome/content/zotero/xpcom/canvasInstance.js',
			'platform/chrome/content/zotero/xpcom/codingInstance.js',
			'platform/chrome/content/zotero/xpcom/studioTab.js',
			'features/understand/translationView.js',
			'features/library/home.js'
		]) {
			let source = await Zotero.File.getContentsAsync(
				PathUtils.join(root, ...rel.split('/')));
			for (let m of source.matchAll(/type: '([a-z-]+)'/g)) {
				// The hook table is keyed by the part before the first dash
				created.add(m[1].split('-')[0]);
			}
		}
		for (let type of created) {
			assert.isTrue(win.Zotero_Tabs._hasHook(type, 'restoreState'),
				`tab type '${type}' can be created but has no restoreState hook`);
		}
	});

	it("should survive a tab type with no hook at all", async function () {
		// Belt as well as braces: the table above can go stale, and a missing
		// hook must cost one tab rather than the session. _getHook falls back to
		// a function returning undefined, which used to be destructured directly.
		let source = await Zotero.File.getContentsAsync(PathUtils.join(
			Services.dirsvc.get('CurWorkD', Ci.nsIFile).path,
			'platform', 'chrome', 'content', 'zotero', 'tabs.js'));
		assert.include(source, '(await restoreStateHook(tab, i)) || {}',
			'a hook returning nothing must not throw out of the restore loop');
	});

	it("should have a restore hook, or session restore loses every tab", async function () {
		// _getHook falls back to a function returning undefined and
		// restoreState destructures the result, so a missing hook throws and
		// takes the restore of every other tab with it
		assert.isTrue(win.Zotero_Tabs._hasHook('home', 'restoreState'));
		let result = await win.Zotero_Tabs._getHook('home', 'restoreState')(
			{ selected: false }, 1
		);
		assert.isObject(result, 'the hook must return a destructurable result');
		let existing = win.Zotero_Tabs._tabs.find(t => t.type === 'home');
		if (existing) {
			win.Zotero_Tabs.close(existing.id);
		}
	});

	describe("the six capabilities", function () {
		// The failure this suite exists for: every action used to read
		// ZoteroPane.getSelectedCollection(), so with nothing selected in the
		// old library sidebar a click produced no window, no error and no clue.
		it("should say what is missing instead of doing nothing", async function () {
			Ahafrog.Projects.setCurrent(null);
			let tabID = Ahafrog.Home.open({ win });
			let home = win.document.querySelector('ahafrog-home:not([embedded="true"])');
			home.render();

			await home._openCanvas();

			let status = home.querySelector('.af-home-status');
			assert.isFalse(status.hidden, 'a blocked action must say why');
			assert.isNotEmpty(status.textContent);
			win.Zotero_Tabs.close(tabID);
		});

		it("should act on the current project, not on the library selection", async function () {
			let project = await createDataObject('collection', { name: 'Acted On' });
			let other = await createDataObject('collection', { name: 'Merely Selected' });
			await Ahafrog.Projects.ensure(project);
			Ahafrog.Projects.setCurrent(project);
			// The old sidebar points somewhere else on purpose
			await win.ZoteroPane.collectionsView.selectCollection(other.id);

			let tabID = Ahafrog.Home.open({ win });
			let home = win.document.querySelector('ahafrog-home:not([embedded="true"])');
			await home._openNotes();

			let notes = project.getChildItems(false).filter(i => i.isNote());
			assert.lengthOf(notes, 1, 'the note belongs to the current project');
			assert.lengthOf(other.getChildItems(false), 0,
				'and not to whatever the library sidebar was showing');

			win.Zotero_Tabs.close(tabID);
			await project.eraseTx();
			await other.eraseTx();
		});

		it("should name the project the actions will act on", async function () {
			let project = await createDataObject('collection', { name: 'Named Subject' });
			await Ahafrog.Projects.ensure(project);
			Ahafrog.Projects.setCurrent(project);

			let tabID = Ahafrog.Home.open({ win });
			let home = win.document.querySelector('ahafrog-home:not([embedded="true"])');
			home.render();

			let title = home.querySelector('.af-home-caps-title');
			assert.equal(title.getAttribute('data-l10n-id'), 'home-capabilities-in');
			assert.isFalse(home.querySelector('.af-home-caps')
				.classList.contains('af-home-caps-idle'));

			win.Zotero_Tabs.close(tabID);
			await project.eraseTx();
		});

		it("should land the library on the project, not on what was showing before", async function () {
			// The bug: selectCollection is async and the tab switch did not
			// await it, so you arrived at the library still looking at another
			// project's references
			let other = await createDataObject('collection', { name: 'Previously Showing' });
			let project = await createDataObject('collection', { name: 'Should Land Here' });
			await Ahafrog.Projects.ensure(project);
			await win.ZoteroPane.collectionsView.selectCollection(other.id);
			Ahafrog.Projects.setCurrent(project);

			let tabID = Ahafrog.Home.open({ win });
			let home = win.document.querySelector('ahafrog-home:not([embedded="true"])');
			await home._openLibrary();

			assert.equal(win.ZoteroPane.getSelectedCollection()?.id, project.id);
			win.Zotero_Tabs.close(tabID);
			await project.eraseTx();
			await other.eraseTx();
		});

		it("should give Coding the project's folder instead of asking again", async function () {
			let project = await createDataObject('collection', { name: 'Has A Folder' });
			let folder = await Ahafrog.Projects.ensure(project);
			// No binding yet -- this is exactly when the file picker used to
			// appear, even though the project had already said where it lives
			assert.isNull(await Ahafrog.AI.Coding.Bindings.get(project.key));

			await Ahafrog.AI.Coding.Bridge.openCollection(project, { win });

			// The whole project is the workspace, so the agent sees the
			// papers, notes and data beside the code (code/ is one folder in it)
			assert.equal(
				await Ahafrog.AI.Coding.Bindings.get(project.key),
				folder
			);
			await project.eraseTx();
		});

		it("should mirror a new note into the project's notes folder", async function () {
			let project = await createDataObject('collection', { name: 'Mirrored Notes' });
			let folder = await Ahafrog.Projects.ensure(project);
			Ahafrog.Projects.setCurrent(project);

			let tabID = Ahafrog.Home.open({ win });
			let home = win.document.querySelector('ahafrog-home:not([embedded="true"])');
			await home._openNotes();

			let files = await IOUtils.getChildren(PathUtils.join(folder, 'notes'));
			assert.lengthOf(files, 1, 'notes/ should stop being an empty promise');

			win.Zotero_Tabs.close(tabID);
			await project.eraseTx();
		});

		it("should stop being current when its collection is deleted", async function () {
			let project = await createDataObject('collection', { name: 'Doomed' });
			await Ahafrog.Projects.ensure(project);
			Ahafrog.Projects.setCurrent(project);
			await project.eraseTx();
			// Otherwise every action would try to work on a collection that is
			// gone, and fail somewhere deep instead of asking for a project
			assert.isNull(Ahafrog.Projects.getCurrent());
		});
	});

	it("should list projects at launch, before the library's items are loaded", async function () {
		// The launch-blank bug, reproduced. Home is the startup tab, so the item
		// tree never renders and nothing loads the items -- but every item id is
		// registered by _loadIDsAndKeys(), so Zotero.Items.get() throws
		// UnloadedDataException instead of returning false. collection
		// .getChildItems() calls it even in its asIDs form, so the card loop
		// threw, no card was written, and every line of render() after it was
		// skipped: the capability title and the adopt button kept their markup
		// defaults, which is why the screen looked self-contradictory.
		let collection = await createDataObject('collection', { name: 'Loaded Late' });
		await Ahafrog.Projects.ensure(collection);
		let item = await createDataObject('item', { collections: [collection.id] });

		let tabID = Ahafrog.Home.open({ win });
		let home = win.document.querySelector('ahafrog-home:not([embedded="true"])');
		delete Zotero.Items._objectCache[item.id];
		try {
			home.render();

			assert.lengthOf(home.querySelectorAll('.af-home-project'), 1,
				'a project with items must still list at launch');
			// Proof that render() ran to the end rather than dying in the middle
			assert.isTrue(
				home.querySelector('.af-home-caps').classList.contains('af-home-caps-idle'),
				'the lines after the project list must still run'
			);
		}
		finally {
			Zotero.Items.registerObject(item);
			win.Zotero_Tabs.close(tabID);
			await item.eraseTx();
			await collection.eraseTx();
		}
	});

	it("should list a project as a card showing its folder", async function () {
		let collection = await createDataObject('collection', { name: 'Home Listed' });
		await Ahafrog.Projects.ensure(collection);

		let tabID = Ahafrog.Home.open({ win });
		let home = win.document.querySelector('ahafrog-home:not([embedded="true"])');
		home.render();

		let cards = home.querySelectorAll('.af-home-project');
		assert.lengthOf(cards, 1);
		assert.include(cards[0].textContent, 'Home Listed');
		// The folder is the feature, so it has to be on the card rather than
		// hidden behind a menu
		assert.include(
			cards[0].querySelector('.af-home-project-path').textContent,
			'Home Listed'
		);
		assert.isTrue(home.querySelector('.af-home-setup').hidden);
		win.Zotero_Tabs.close(tabID);
		await collection.eraseTx();
	});
});
