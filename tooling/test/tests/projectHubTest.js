"use strict";

describe("Projects as the unit of work", function () {
	var win, root;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	beforeEach(async function () {
		root = await getTempDirectory();
		Zotero.Prefs.clear('baseAttachmentPath');
		await Ahafrog.Projects.setRoot(root);
	});

	afterEach(async function () {
		await Zotero.SyncedSettings.set(
			Zotero.Libraries.userLibraryID, 'ahafrogProjects', {}
		);
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
		Zotero.Prefs.clear('baseAttachmentPath');
		Ahafrog.Projects.setCurrent(null);
	});

	describe("workspace root", function () {
		it("should not move a base attachment directory the user already has", async function () {
			// Every linked file stored as attachments:<relative> resolves against
			// this pref; moving it would orphan all of them
			let theirs = await getTempDirectory();
			Zotero.Prefs.set('baseAttachmentPath', theirs);
			await Ahafrog.Projects.setRoot(await getTempDirectory());
			assert.equal(Zotero.Prefs.get('baseAttachmentPath'), theirs);
		});

		it("should choose a default root instead of asking", async function () {
			Zotero.Prefs.clear('ahafrog.workspaceRoot');
			let stub = sinon.stub(Ahafrog.Projects, 'defaultRoot').returns(root);
			try {
				let collection = await createDataObject('collection');
				let folder = await Ahafrog.Projects.ensure(collection);
				assert.isTrue(folder.startsWith(root));
				await collection.eraseTx();
			}
			finally {
				stub.restore();
			}
		});
	});

	describe("subprojects", function () {
		it("should nest a subcollection's folder inside its project", async function () {
			let parent = await createDataObject('collection', { name: 'Thesis' });
			await Ahafrog.Projects.ensure(parent);
			let child = await createDataObject('collection', { name: 'Chapter 2', parentID: parent.id });

			assert.isTrue(Ahafrog.Projects.isSubproject(child));
			assert.equal(Ahafrog.Projects.projectFor(child).id, parent.id,
				'before it has a folder, it belongs to its parent');

			let folder = await Ahafrog.Projects.ensure(child);
			assert.equal(folder, PathUtils.join(root, 'Thesis', 'Chapter 2'));
			assert.isTrue(await IOUtils.exists(PathUtils.join(folder, 'canvas')));

			let tree = Ahafrog.Projects.tree();
			assert.lengthOf(tree, 1, 'the subproject is not listed at the top level');
			assert.equal(tree[0].children[0].collection.id, child.id);

			await child.eraseTx();
			await parent.eraseTx();
		});

		it("should not let a subproject take a fixed subfolder's name", async function () {
			let parent = await createDataObject('collection', { name: 'P' });
			await Ahafrog.Projects.ensure(parent);
			let child = await createDataObject('collection', { name: 'canvas', parentID: parent.id });
			let folder = await Ahafrog.Projects.ensure(child);
			assert.notEqual(folder, PathUtils.join(root, 'P', 'canvas'));
			await child.eraseTx();
			await parent.eraseTx();
		});
	});

	describe("file canvases", function () {
		it("should keep any number of canvases as files in canvas/", async function () {
			let collection = await createDataObject('collection', { name: 'Boards' });
			let a = await Ahafrog.Canvas.Files.create(collection, 'Ideas');
			let b = await Ahafrog.Canvas.Files.create(collection, 'Ideas');
			assert.notEqual(a, b, 'a second canvas with the same title is a second file');
			assert.isTrue(a.endsWith('.afcanvas'));

			await Ahafrog.Canvas.Files.write(a, new Uint8Array([1, 2, 3]));
			assert.deepEqual([...await Ahafrog.Canvas.Files.read(a)], [1, 2, 3]);
			assert.lengthOf(await Ahafrog.Canvas.Files.list(collection), 2);
			await collection.eraseTx();
		});

		it("should store and serve pasted images beside the canvas", async function () {
			let collection = await createDataObject('collection');
			let file = await Ahafrog.Canvas.Files.create(collection, 'Pics');
			// 1x1 transparent PNG
			let dataURL = 'data:image/png;base64,'
				+ 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
			let { attachmentKey } = await Ahafrog.Canvas.Files.importImage(file, dataURL);
			assert.match(attachmentKey, /^file:/);
			let result = await Ahafrog.Canvas.Files.resolveImage(file, { attachmentKey },
				collection.libraryID);
			assert.equal(result.mimeType, 'image/png');
			assert.isAbove(result.bytes.length, 0);

			let escape = await Ahafrog.Canvas.Files.resolveImage(file,
				{ attachmentKey: 'file:../../secret.png' }, collection.libraryID);
			assert.equal(escape.error, 'not-permitted', 'a key is a name, never a path');
			await collection.eraseTx();
		});
	});

	describe("playtest fixes", function () {
		it("should list every tab in the tab menu, including ones with no item", async function () {
			Ahafrog.Home.open({ win });
			let collection = await createDataObject('collection');
			let office = await Ahafrog.Office.create(collection, 'sheet', 'Menu', win);
			let panel = win.Zotero_Tabs.tabsMenuPanel;
			// refreshList() only draws while the panel is open
			Object.defineProperty(panel, 'visible', { value: true, configurable: true });
			try {
				panel.refreshList();
				let rows = panel.querySelectorAll('#zotero-tabs-menu-list .row').length;
				assert.equal(rows, win.Zotero_Tabs._tabs.length,
					'a tab with no item used to end the list after the library');
			}
			finally {
				delete panel.visible;
				win.Zotero_Tabs.close(office.tabID);
				await collection.eraseTx();
			}
		});

		it("should list a project's note items on Home, not their .html mirrors", async function () {
			let collection = await createDataObject('collection', { name: 'Notes Shelf' });
			await Ahafrog.Projects.ensure(collection);
			Ahafrog.Projects.setCurrent(collection);
			let note = new Zotero.Item('note');
			note.setNote('<h1>Shelf note</h1><p>body</p>');
			note.addToCollection(collection.id);
			await note.saveTx();
			Ahafrog.Home.open({ win });
			let home = win.document.querySelector('ahafrog-home:not([embedded="true"])');
			let notes = await home._projectNotes(collection);
			assert.lengthOf(notes, 1);
			assert.equal(notes[0].itemID, note.id);
			assert.equal(notes[0].title, 'Shelf note');
			await collection.eraseTx();
		});
	});

	describe("Home entry", function () {
		it("should open Home from the button every tab shows, under its own name", async function () {
			for (let tab of [...win.Zotero_Tabs._tabs]) {
				if (tab.type == 'home') {
					win.Zotero_Tabs.close(tab.id);
				}
			}
			win.document.getElementById('zotero-tb-home').doCommand();
			let tab = win.Zotero_Tabs._tabs.find(t => t.type == 'home');
			assert.ok(tab, 'the toolbar button opened Home');
			assert.equal(win.Zotero_Tabs.selectedID, tab.id);
			assert.equal(tab.data.icon, 'surface-home');
			let expected = await win.document.l10n.formatValue('home-tab-title');
			for (let i = 0; i < 20 && tab.title != expected; i++) {
				await Zotero.Promise.delay(50);
			}
			assert.equal(tab.title, expected, 'the tab is named in the UI language, not "Home"');
			assert.equal(win.document.getElementById('key_ahafrogHome').getAttribute('command'), 'cmd_ahafrog_home');
		});
	});

	describe("planner", function () {
		it("should keep tasks and milestones in the project's planner.json", async function () {
			let collection = await createDataObject('collection', { name: 'Planned' });
			let a = await Ahafrog.Planner.addTask(collection, { title: '写引言' });
			await Ahafrog.Planner.addTask(collection, { title: '跑实验', status: 'doing' });
			await Ahafrog.Planner.updateTask(collection, a.id, { status: 'done' });
			await Ahafrog.Planner.addMilestone(collection, { title: '投稿', date: '2026-12-01' });
			await Ahafrog.Planner.addMilestone(collection, { title: '组会', date: '2026-11-03' });

			let plan = await Ahafrog.Planner.load(collection);
			assert.deepEqual(plan.tasks.map(t => [t.title, t.status]), [['写引言', 'done'], ['跑实验', 'doing']]);
			assert.deepEqual(plan.milestones.map(m => m.title), ['组会', '投稿'], 'milestones sorted by date');
			let file = PathUtils.join(Ahafrog.Projects.folderFor(collection), 'planner.json');
			assert.isTrue(await IOUtils.exists(file));
			await collection.eraseTx();
		});

		it("should not lose a write when two land together", async function () {
			let collection = await createDataObject('collection');
			await Promise.all([1, 2, 3, 4, 5].map(i => Ahafrog.Planner.addTask(collection, { title: 'T' + i })));
			assert.lengthOf((await Ahafrog.Planner.load(collection)).tasks, 5);
			await collection.eraseTx();
		});
	});

	describe("project-centred library", function () {
		it("should offer library collections that are not projects yet on Home", async function () {
			let plain = await createDataObject('collection', { name: 'Plain Collection' });
			Ahafrog.Home.open({ win });
			let home = win.document.querySelector('ahafrog-home:not([embedded="true"])');
			home.render();
			let rows = [...home.querySelectorAll('.af-hub-candidate')];
			let row = rows.find(r => r.textContent.includes('Plain Collection'));
			assert.ok(row, 'the collection is listed as a candidate');
			row.click();
			for (let i = 0; i < 40 && !Ahafrog.Projects.isProject(plain); i++) {
				await Zotero.Promise.delay(50);
			}
			assert.isTrue(Ahafrog.Projects.isProject(plain), 'clicking it makes it a project');
			assert.equal(Ahafrog.Projects.getCurrent()?.id, plain.id);
			await plain.eraseTx();
		});

		it("should show project actions in the item pane when no item is selected", async function () {
			let collection = await createDataObject('collection', { name: 'Pane Project' });
			await createDataObject('item', { collections: [collection.id] });
			win.Zotero_Tabs.select('zotero-pane');
			await win.ZoteroPane.collectionsView.selectCollection(collection.id);
			win.ZoteroPane.itemsView.selection.clearSelection();
			await Zotero.Promise.delay(300);
			let panel = win.document.querySelector('#zotero-item-message .af-project-panel');
			assert.ok(panel, 'the pane offers project actions rather than a dead end');
			assert.include(panel.textContent, 'Pane Project');
			// The panel offers exactly the ways in that the registry lists --
			// the same list the Workbench row reads, so the two cannot drift
			let expected = Ahafrog.Works.entries().map(e => e.entry || e.id);
			let shown = [...panel.querySelectorAll('.af-project-action')]
				.map(el => el.dataset.create);
			assert.deepEqual(shown, expected);
			await collection.eraseTx();
		});
	});

	describe("side-nav without an item", function () {
		it("should keep the project-level buttons usable when no paper is selected", async function () {
			let collection = await createDataObject('collection', { name: 'Nav Project' });
			await createDataObject('item', { collections: [collection.id] });
			await Ahafrog.Canvas.Files.create(collection, 'Existing board');
			win.Zotero_Tabs.select('zotero-pane');
			await win.ZoteroPane.collectionsView.selectCollection(collection.id);
			win.ZoteroPane.itemsView.selection.clearSelection();
			await Zotero.Promise.delay(300);
			let nav = win.document.getElementById('zotero-view-item-sidenav');
			let btn = pane => nav.querySelector(`.btn[data-pane="${pane}"]`);
			for (let pane of ['ai-chat', 'notes', 'canvas', 'ai-studio', 'ai-coding']) {
				assert.isFalse(btn(pane).hasAttribute('disabled'), pane + ' acts on the project');
				assert.isFalse(btn(pane).parentElement.hidden, pane + ' is shown');
			}
			for (let pane of ['info', 'abstract', 'attachments']) {
				assert.isTrue(btn(pane).hasAttribute('disabled'), pane + ' needs a paper');
			}
			// Opens the project's existing canvas rather than making another
			let opened = sinon.stub(Ahafrog.Canvas, 'open').resolves();
			try {
				btn('canvas').click();
				for (let i = 0; i < 40 && !opened.called; i++) {
					await Zotero.Promise.delay(50);
				}
				assert.isTrue(opened.calledOnce, 'the click reached the side-nav and ran the project action');
				assert.include(opened.firstCall.args[0].file, 'Existing board');
				assert.lengthOf(await Ahafrog.Canvas.Files.list(collection), 1);
			}
			finally {
				opened.restore();
			}
			// The side-nav came up with its handlers, so the item-level
			// buttons work too once a paper is selected
			assert.isTrue(nav._initialized, 'init ran to the end');
			await collection.eraseTx();
		});
	});

	describe("in-app dialogs", function () {
		it("should ask in the app's own dialog and return what was typed", async function () {
			let pending = Ahafrog.AF.Dialog.prompt(win, { title: 'New subproject', message: 'Name it', value: 'Draft' });
			let dialog;
			for (let i = 0; i < 40 && !dialog; i++) {
				await Zotero.Promise.delay(25);
				dialog = win.document.querySelector('dialog.af-dialog');
			}
			assert.ok(dialog?.open, 'a modal in the window, not a system alert');
			let shot = Services.env.get('AF_SNAPSHOT_DIR');
			if (shot) {
				for (let [name, v] of [['light', 1], ['dark', 0]]) {
					Zotero.Prefs.set('browser.theme.toolbar-theme', v, true);
					await Zotero.Promise.delay(600);
					let c = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
					c.width = win.innerWidth;
					c.height = win.innerHeight;
					c.getContext('2d').drawWindow(win, 0, 0, c.width, c.height, 'rgb(255,255,255)', 0x04 | 0x02);
					let bytes = Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), ch => ch.charCodeAt(0));
					await IOUtils.write(PathUtils.join(shot, `dialog-${name}.png`), bytes);
				}
				Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
			}
			let input = dialog.querySelector('input');
			assert.equal(input.value, 'Draft');
			input.value = '  第三章  ';
			dialog.querySelector('.af-dialog-accept').click();
			assert.equal(await pending, '第三章', 'trimmed');
			assert.isNull(win.document.querySelector('dialog.af-dialog'), 'gone after answering');

			let cancelled = Ahafrog.AF.Dialog.confirm(win, { title: 'Sure?' });
			let cancelBtn;
			for (let i = 0; i < 40 && !cancelBtn; i++) {
				await Zotero.Promise.delay(25);
				cancelBtn = win.document.querySelector('dialog.af-dialog .af-dialog-cancel');
			}
			cancelBtn.click();
			assert.isFalse(await cancelled);
		});

		it("should dress the system prompt window like the app", async function () {
			let shot = Services.env.get('AF_SNAPSHOT_DIR');
			let inspect = (kind, pressCancel) => new Promise((resolve) => {
				waitForWindow('chrome://global/content/commonDialog.xhtml', (dw) => {
					dw.setTimeout(async () => {
						let doc = dw.document;
						let dialog = doc.getElementById('commonDialog');
						let info = {
							dressed: doc.documentElement.classList.contains('af-common-dialog'),
							icon: dw.getComputedStyle(doc.getElementById('iconContainer')).display,
							accept: dialog.getButton('accept').label,
							cancel: dialog.getButton('cancel').label,
							acceptBg: dw.getComputedStyle(dialog.getButton('accept')).backgroundColor,
						};
						if (shot) {
							let c = doc.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
							c.width = dw.innerWidth;
							c.height = dw.innerHeight;
							c.getContext('2d').drawWindow(dw, 0, 0, c.width, c.height, 'rgb(255,255,255)');
							let bytes = Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), ch => ch.charCodeAt(0));
							await IOUtils.write(PathUtils.join(shot, `native-${kind}.png`), bytes);
						}
						dialog.getButton(pressCancel ? 'cancel' : 'accept').click();
						resolve(info);
					}, 400);
				});
			});
			// Light, the theme most people see it in
			Zotero.Prefs.set('browser.theme.toolbar-theme', 1, true);
			let seen = inspect('confirm', true);
			win.setTimeout(() => Services.prompt.confirm(win, '删除分类“第二章”？',
				'分类里的条目不会被删除，仍然留在“我的文库”里。'), 0);
			let info = await seen;
			assert.isTrue(info.dressed);
			assert.equal(info.icon, 'none', 'no platform question mark');
			assert.equal(info.accept, Zotero.ftl.formatValueSync('af-dialog-ok'));
			assert.equal(info.cancel, Zotero.ftl.formatValueSync('af-dialog-cancel'));
			assert.notEqual(info.acceptBg, 'rgba(0, 0, 0, 0)', 'the accept button wears the accent');

			let seenPrompt = inspect('prompt', true);
			win.setTimeout(() => Services.prompt.prompt(win, '新建分类', '分类名称：', { value: '未命名' }, null, {}), 0);
			await seenPrompt;
			Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
		});

		// Any window of Zotero's built on a XUL <dialog> gets the same dressing,
		// not just Gecko's commonDialog. Create Parent stands in for them here;
		// a new collection no longer opens a window, it is named in the tree
		it("should dress Zotero's own dialogs the same way (create parent)", async function () {
			Zotero.Prefs.set('browser.theme.toolbar-theme', 1, true);
			let shot = Services.env.get('AF_SNAPSHOT_DIR');
			let seen = new Promise((resolve) => {
				waitForWindow('chrome://zotero/content/createParentDialog.xhtml', (dw) => {
					dw.setTimeout(async () => {
						let doc = dw.document;
						let dialog = doc.querySelector('dialog');
						let info = {
							dressed: doc.documentElement.classList.contains('af-dialog-window'),
							cancel: dialog.getButton('cancel').label,
							acceptBg: dw.getComputedStyle(dialog.getButton('accept')).backgroundColor,
							inputRadius: dw.getComputedStyle(doc.querySelector('#parent-item-identifier')).borderTopLeftRadius,
						};
						if (shot) {
							let c = doc.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
							c.width = dw.innerWidth;
							c.height = dw.innerHeight;
							c.getContext('2d').drawWindow(dw, 0, 0, c.width, c.height, 'rgb(255,255,255)');
							let bytes = Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), ch => ch.charCodeAt(0));
							await IOUtils.write(PathUtils.join(shot, 'dialog-create-parent.png'), bytes);
						}
						dialog.getButton('cancel').click();
						resolve(info);
					}, 500);
				});
			});
			win.openDialog(
				'chrome://zotero/content/createParentDialog.xhtml',
				'',
				'chrome,centerscreen',
				{ dataIn: { item: { attachmentFilename: 'paper.pdf' } } }
			);
			let info = await seen;
			Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
			assert.isTrue(info.dressed);
			assert.equal(info.cancel, Zotero.ftl.formatValueSync('af-dialog-cancel'));
			assert.notEqual(info.acceptBg, 'rgba(0, 0, 0, 0)');
			assert.equal(info.inputRadius, '10px');
		});

		it("should take a milestone's name and date in one dialog", async function () {
			let collection = await createDataObject('collection', { name: 'Dialog Plan' });
			await Ahafrog.Projects.ensure(collection);
			Ahafrog.Projects.setCurrent(collection);
			Ahafrog.Home.open({ win });
			let home = win.document.querySelector('ahafrog-home:not([embedded="true"])');
			home.render();
			home._setView('plan');
			let add;
			for (let i = 0; i < 100 && !add; i++) {
				await Zotero.Promise.delay(50);
				add = home.querySelector('button[data-l10n-id="planner-add-milestone"]');
			}
			add.click();
			let dialog;
			for (let i = 0; i < 40 && !dialog; i++) {
				await Zotero.Promise.delay(50);
				dialog = win.document.querySelector('dialog.af-dialog');
			}
			let [title, date] = dialog.querySelectorAll('input');
			assert.equal(date.type, 'date');
			title.value = '开题';
			date.value = '2026-12-15';
			dialog.querySelector('.af-dialog-accept').click();
			let plan;
			for (let i = 0; i < 40; i++) {
				await Zotero.Promise.delay(50);
				plan = await Ahafrog.Planner.load(collection);
				if (plan.milestones.length) break;
			}
			assert.deepEqual(plan.milestones.map(m => [m.title, m.date]), [['开题', '2026-12-15']]);
			await collection.eraseTx();
		});
	});

	describe("像素小灵蛙", function () {
		async function shot(name) {
			let dir = Services.env.get('AF_SNAPSHOT_DIR');
			if (!dir) {
				return;
			}
			await Zotero.Promise.delay(700);
			let c = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
			c.width = win.innerWidth;
			c.height = win.innerHeight;
			c.getContext('2d').drawWindow(win, 0, 0, c.width, c.height, 'rgb(255,255,255)', 0x04 | 0x02);
			let bytes = Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), ch => ch.charCodeAt(0));
			await IOUtils.write(PathUtils.join(dir, name + '.png'), bytes);
		}

		it("should have every mood's sprite strip in the app", async function () {
			for (let [mood, { frames }] of Object.entries(Ahafrog.AF.Mascot.MOODS)) {
				let img = new win.Image();
				img.src = `chrome://zotero/skin/mascot/${mood}.png`;
				await img.decode();
				assert.equal(img.naturalWidth, frames * 64, mood + ': one 64px frame per animation frame');
				assert.equal(img.naturalHeight, 80);
			}
			let frog = Ahafrog.AF.Mascot.create(win.document, 'happy', { scale: 2 });
			assert.equal(frog.style.getPropertyValue('--af-frog-frames'), '40');
			assert.equal(frog.style.getPropertyValue('--af-frog-w'), '128px');
		});

		it("should cheer when a task is done, and more when the board is", async function () {
			let collection = await createDataObject('collection', { name: 'Frog Plan' });
			await Ahafrog.Projects.ensure(collection);
			let a = await Ahafrog.Planner.addTask(collection, { title: '读文献' });
			let b = await Ahafrog.Planner.addTask(collection, { title: '写引言', status: 'doing' });
			Ahafrog.Projects.setCurrent(collection);
			Ahafrog.Home.open({ win });
			let home = win.document.querySelector('ahafrog-home:not([embedded="true"])');
			home.render();
			home._setView('plan');
			let toast = sinon.spy(Ahafrog.AF.Mascot, 'toast');
			try {
				let drop = async (id) => {
					let col;
					for (let i = 0; i < 100 && !col; i++) {
						await Zotero.Promise.delay(50);
						col = [...home.querySelectorAll('.af-plan-col')].find(c => c.dataset.status == 'done');
					}
					let dt = new win.DataTransfer();
					dt.setData('text/x-af-task', id);
					col.dispatchEvent(new win.DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
					for (let i = 0; i < 60 && toast.callCount < 1; i++) {
						await Zotero.Promise.delay(50);
					}
				};
				await drop(a.id);
				assert.equal(toast.lastCall.args[1].mood, 'happy');
				await shot('frog-toast');
				toast.resetHistory();
				await drop(b.id);
				assert.equal(toast.lastCall.args[1].mood, 'excited', 'the last task done is a bigger moment');
				assert.ok(win.document.querySelector('.af-frog-toast .af-frog'));
			}
			finally {
				toast.restore();
			}
			await collection.eraseTx();
		});

		it("should walk while a canvas loads, and leave once it is drawn", async function () {
			this.timeout(60000);
			let collection = await createDataObject('collection', { name: 'Frog Canvas' });
			let file = await Ahafrog.Canvas.Files.create(collection, 'Board');
			let opening = Ahafrog.Canvas.open({ file, collection, window: win });
			let overlay;
			for (let i = 0; i < 100 && !overlay; i++) {
				await Zotero.Promise.delay(20);
				overlay = win.document.querySelector('.af-frog-loading');
			}
			assert.ok(overlay, 'the frog walks while the board loads');
			assert.equal(overlay.querySelector('.af-frog').dataset.mood, 'walk_right');
			let instance = await opening;
			for (let i = 0; i < 300 && overlay.isConnected; i++) {
				await Zotero.Promise.delay(50);
			}
			assert.isFalse(overlay.isConnected, 'gone once the canvas reported in');
			win.Zotero_Tabs.close(instance.tabID);
			await collection.eraseTx();
		});

		it("should think with the AI, and say sorry when a file will not open", async function () {
			let { createPendingBubble } = ChromeUtils.importESModule(
				'chrome://zotero/content/elements/utils/aiPending.mjs');
			let bubble = createPendingBubble(win.document, { stageLabel: '…' });
			let frog = bubble.querySelector('.af-frog');
			assert.ok(frog, 'the frog thinks while the model does');
			assert.equal(frog.dataset.mood, 'aha');

			let collection = await createDataObject('collection');
			let doc = await Ahafrog.Office.create(collection, 'doc', 'Sorry', win);
			let toast = sinon.spy(Ahafrog.AF.Mascot, 'toast');
			try {
				doc._onMessage({ data: {
					type: 'office:error', instanceID: doc.instanceID,
					message: 'could not read the file: bad zip',
				} });
				assert.equal(toast.lastCall.args[1].mood, 'sad');
				assert.equal(toast.lastCall.args[1].message,
					Zotero.ftl.formatValueSync('af-frog-office-open-failed'));
			}
			finally {
				toast.restore();
				win.Zotero_Tabs.close(doc.tabID);
				await collection.eraseTx();
			}
		});

		it("should stand on the project panel in the item pane", async function () {
			let collection = await createDataObject('collection', { name: 'Frog Panel' });
			await createDataObject('item', { collections: [collection.id] });
			win.Zotero_Tabs.select('zotero-pane');
			await win.ZoteroPane.collectionsView.selectCollection(collection.id);
			win.ZoteroPane.itemsView.selection.clearSelection();
			await Zotero.Promise.delay(300);
			let frog = win.document.querySelector('#zotero-item-message .af-project-panel-frog');
			assert.ok(frog);
			assert.equal(frog.dataset.mood, 'idle');
			await shot('frog-panel');
			await collection.eraseTx();
		});
	});

	describe("a project's work in its items", function () {
		it("should list documents, drawings and canvases, and open them in AhaFrog", async function () {
			this.timeout(60000);
			let collection = await createDataObject('collection', { name: 'Works' });
			await Ahafrog.Projects.ensure(collection);
			let doc = await Ahafrog.Office.create(collection, 'doc', '稿件', win);
			await Zotero.Promise.delay(2500);
			win.Zotero_Tabs.close(doc.tabID);
			let svg = await Ahafrog.Draw.create(collection, '图 1', win);
			await Zotero.Promise.delay(1500);
			win.Zotero_Tabs.close(svg.tabID);
			await Ahafrog.Canvas.Files.create(collection, '框架');

			let added = await Ahafrog.ProjectWorks.sync(collection);
			assert.sameMembers(added.map(i => i.getField('title')), ['稿件', '图 1', '框架']);
			assert.lengthOf(await Ahafrog.ProjectWorks.sync(collection), 0, 'no second link for the same file');
			assert.lengthOf(collection.getChildItems(false), 3);

			let docItem = added.find(i => i.getField('title') == '稿件');
			let opened = sinon.spy(Ahafrog.Office, 'open');
			try {
				await win.ZoteroPane.viewAttachment(docItem.id);
				assert.isTrue(opened.calledOnce, 'opens in the document editor, not in Word');
				assert.equal(opened.firstCall.args[0].file, docItem.getFilePath());
			}
			finally {
				opened.restore();
			}
			let tab = win.Zotero_Tabs._tabs.find(t => t.type == 'office');
			await Zotero.Promise.delay(2000);
			let renamed = sinon.stub(Ahafrog.AF.Dialog, 'prompt').resolves('终稿');
			try {
				await win.Zotero_Tabs.renameDocument(tab.id);
			}
			finally {
				renamed.restore();
			}
			assert.isTrue(docItem.getFilePath().endsWith('/终稿.docx'), 'the item follows the renamed file');
			assert.equal(docItem.getField('title'), '终稿');
			win.Zotero_Tabs.close(tab.id);
			await collection.eraseTx();
		});
	});

	describe("organizing tabs", function () {
		it("should pin a tab to the front and keep it through 'close others'", async function () {
			this.timeout(60000);
			let collection = await createDataObject('collection', { name: 'Tabs' });
			let a = await Ahafrog.Office.create(collection, 'doc', 'A', win);
			let b = await Ahafrog.Office.create(collection, 'doc', 'B', win);
			let c = await Ahafrog.Office.create(collection, 'doc', 'C', win);
			await Zotero.Promise.delay(1500);
			win.Zotero_Tabs.pin(c.tabID, true);
			let order = win.Zotero_Tabs._tabs.map(t => t.id);
			assert.equal(order[1], c.tabID, 'pinned goes right after the library');
			assert.isTrue(win.Zotero_Tabs.getState().find(t => t.data?.file == c.file).data.pinned,
				'pinning is kept with the session');
			let closeOthers = win.Zotero_Tabs._tabs.filter(t => t.id != 'zotero-pane' && !t.data?.pinned && t.id != a.tabID).map(t => t.id);
			win.Zotero_Tabs.close(closeOthers);
			let left = win.Zotero_Tabs._tabs.map(t => t.id);
			assert.include(left, c.tabID);
			assert.include(left, a.tabID);
			assert.notInclude(left, b.tabID);
			win.Zotero_Tabs.pin(c.tabID, false);
			win.Zotero_Tabs.close([a.tabID, c.tabID]);
			await collection.eraseTx();
		});
	});

	describe("renaming from the tab", function () {
		it("should rename a document's file and a canvas's title", async function () {
			this.timeout(60000);
			let collection = await createDataObject('collection', { name: 'Rename Me' });
			let doc = await Ahafrog.Office.create(collection, 'doc', 'Draft', win);
			await Zotero.Promise.delay(3000);
			let tab = win.Zotero_Tabs._getTab(doc.tabID).tab;
			let title = await Ahafrog.Office.renameTab(tab, '第一章 引言');
			assert.equal(title, '第一章 引言');
			assert.isTrue(doc.file.endsWith('/第一章 引言.docx'));
			assert.isTrue(await IOUtils.exists(doc.file));
			assert.equal(tab.data.file, doc.file, 'a restored session reopens the renamed file');

			let other = await Ahafrog.Office.create(collection, 'doc', 'Taken', win);
			await Zotero.Promise.delay(2000);
			let failed = null;
			try {
				await Ahafrog.Office.renameTab(win.Zotero_Tabs._getTab(other.tabID).tab, '第一章 引言');
			}
			catch (e) {
				failed = e;
			}
			assert.ok(failed, 'never replaces a file that is already there');
			win.Zotero_Tabs.close(doc.tabID);
			win.Zotero_Tabs.close(other.tabID);

			let file = await Ahafrog.Canvas.Files.create(collection, 'Board');
			let canvas = await Ahafrog.Canvas.open({ file, collection, window: win });
			let ctab = win.Zotero_Tabs._getTab(canvas.tabID).tab;
			await Ahafrog.Canvas.renameTab(ctab, '研究框架 v2');
			assert.equal((await Ahafrog.Canvas.Files.readMeta(file)).title, '研究框架 v2');
			win.Zotero_Tabs.close(canvas.tabID);
			await collection.eraseTx();
		});
	});

	describe("appearance", function () {
		afterEach(function () {
			Zotero.Prefs.clear('ahafrog.theme.accent');
			Zotero.Prefs.clear('ahafrog.theme.style');
		});

		it("should mark open windows with the chosen accent and style", async function () {
			Ahafrog.AF.Appearance.setAccent('matcha');
			Ahafrog.AF.Appearance.setStyle('poster');
			let rootEl = win.document.documentElement;
			assert.equal(rootEl.getAttribute('data-af-accent'), 'matcha');
			assert.equal(rootEl.getAttribute('data-af-style'), 'poster');
		});

		it("should give a typed colour readable text shades", function () {
			let parts = Ahafrog.AF.Appearance.customParts('#f4d77a');
			// Butter is far too light to be text on paper; the derived shade is not
			assert.notEqual(parts.textLight, '#f4d77a');
			assert.equal(parts.on, '#13202e', 'dark ink sits on a light fill');
			assert.equal(Ahafrog.AF.Appearance.customParts('#2255aa').on, '#ffffff');
		});

		it("should fall back to the defaults for nonsense", function () {
			Zotero.Prefs.set('ahafrog.theme.accent', 'chartreuse');
			Zotero.Prefs.set('ahafrog.theme.style', 'brutal');
			let { accent, style } = Ahafrog.AF.Appearance.get();
			assert.equal(accent, 'sky');
			assert.equal(style, 'pastel');
		});
	});

	describe("Home layout", function () {
		let home;

		beforeEach(function () {
			Zotero.Prefs.clear('ahafrog.home.treeState');
			Ahafrog.Home.open({ win });
			home = win.document.querySelector('ahafrog-home:not([embedded="true"])');
			home._treeState = {};
			home._treeFilter = '';
			home._kindFilter = 'all';
		});

		afterEach(function () {
			Zotero.Prefs.clear('ahafrog.home.treeState');
		});

		async function worksPainted() {
			for (let i = 0; i < 60; i++) {
				if (home.querySelector('.af-hub-works, .af-hub-start')) {
					return;
				}
				await Zotero.Promise.delay(50);
			}
			throw new Error('works never painted');
		}

		it("should fold subprojects under a twisty and remember it", async function () {
			let parent = await createDataObject('collection', { name: 'Folding Parent' });
			await Ahafrog.Projects.ensure(parent);
			let child = await createDataObject('collection', { name: 'Folding Child', parentID: parent.id });
			await Ahafrog.Projects.ensure(child);
			Ahafrog.Projects.setCurrent(null);
			home.render();

			let row = home.querySelector(`.af-home-project[data-key="${parent.key}"]`);
			assert.equal(row.getAttribute('aria-expanded'), 'false', 'starts folded');
			assert.isNull(home.querySelector(`[data-key="${child.key}"]`));

			row.querySelector('.af-hub-twisty').click();
			assert.ok(home.querySelector(`.af-home-project[data-key="${child.key}"]`), 'unfolded');
			assert.isNull(Ahafrog.Projects.getCurrent(), 'folding does not select');
			assert.isTrue(JSON.parse(Zotero.Prefs.get('ahafrog.home.treeState'))[parent.key],
				'remembered across launches');

			// The selected subproject is always visible, folded or not
			home._setExpanded(parent.key, false);
			Ahafrog.Projects.setCurrent(child);
			home.render();
			assert.ok(home.querySelector(`.af-home-project-current[data-key="${child.key}"]`));
			await child.eraseTx();
			await parent.eraseTx();
		});

		it("should filter the tree by name", async function () {
			let a = await createDataObject('collection', { name: 'Zebra Finch Song' });
			let b = await createDataObject('collection', { name: 'Unrelated Project' });
			await Ahafrog.Projects.ensure(a);
			await Ahafrog.Projects.ensure(b);
			let input = home.querySelector('.af-hub-filter');
			input.value = 'zebra';
			input.dispatchEvent(new win.Event('input'));
			let names = [...home.querySelectorAll('.af-home-project .af-hub-row-name')].map(n => n.textContent);
			assert.deepEqual(names, ['Zebra Finch Song']);
			input.value = '';
			input.dispatchEvent(new win.Event('input'));
			await a.eraseTx();
			await b.eraseTx();
		});

		it("should show the works in one grid, newest first, with no rows for empty kinds", async function () {
			let collection = await createDataObject('collection', { name: 'Works Grid' });
			let folder = await Ahafrog.Projects.ensure(collection);
			let older = await Ahafrog.Canvas.Files.create(collection, 'Older board');
			await IOUtils.setModificationTime(older, Date.now() - 86400000);
			let drawing = PathUtils.join(folder, 'draw', 'Newer figure.svg');
			await IOUtils.writeUTF8(drawing, '<svg xmlns="http://www.w3.org/2000/svg"/>');
			Ahafrog.Projects.setCurrent(collection);
			home.render();
			await worksPainted();

			let tiles = [...home.querySelectorAll('.af-hub-work')];
			assert.deepEqual(tiles.map(t => t.dataset.shelf), ['draw', 'canvas'], 'newest first');
			assert.isNull(home.querySelector('.af-hub-shelf-empty'),
				'a kind with nothing in it gets no row of its own');
			assert.isNull(home.querySelector('.af-hub-start'));

			// A chip per kind present; choosing one narrows the grid
			let chips = [...home.querySelectorAll('.af-hub-chip')].map(c => c.dataset.kind);
			assert.sameMembers(chips, ['all', 'draw', 'canvas']);
			home.querySelector('.af-hub-chip[data-kind="canvas"]').click();
			assert.deepEqual([...home.querySelectorAll('.af-hub-work')].map(t => t.dataset.shelf), ['canvas']);

			// And the header counts them
			await Zotero.Promise.delay(100);
			assert.include(home.querySelector('.af-hub-meta-works').getAttribute('data-l10n-args'), '2');
			await collection.eraseTx();
		});

		it("should greet a project with nothing in it once, not once per kind", async function () {
			let collection = await createDataObject('collection', { name: 'Nothing Yet' });
			await Ahafrog.Projects.ensure(collection);
			Ahafrog.Projects.setCurrent(collection);
			home.render();
			await worksPainted();
			assert.lengthOf(home.querySelectorAll('.af-hub-start'), 1);
			assert.lengthOf(home.querySelectorAll('.af-hub-work'), 0);
			assert.isFalse(home.querySelector('.af-home-caps').classList.contains('af-home-caps-idle'),
				'the create row is armed');
			await collection.eraseTx();
		});

		it("should keep the project's housekeeping in a menu that opens and closes", async function () {
			let collection = await createDataObject('collection', { name: 'Menu Project' });
			await Ahafrog.Projects.ensure(collection);
			Ahafrog.Projects.setCurrent(collection);
			home.render();
			let menu = home.querySelector('.af-hub-project-menu');
			assert.isTrue(menu.hidden);
			home.querySelector('.af-hub-more-btn').click();
			assert.isFalse(menu.hidden);
			assert.ok(menu.querySelector('.af-hub-new-sub'));
			assert.ok(menu.querySelector('.af-hub-reveal'));
			home.querySelector('.af-hub-name').click();
			assert.isTrue(menu.hidden, 'a click elsewhere closes it');
			await collection.eraseTx();
		});
	});
});
