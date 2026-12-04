"use strict";

// Files dragged from Finder into the Coding workbench. The drag reaches the
// app's window first and the workbench's content process after it, so this
// goes the whole way: a real workbench, a drag session holding real files,
// the events dispatched at the <browser> as the window would.
describe("Coding drag and drop", function () {
	this.timeout(180000);
	var win, collection, folder, source;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	describe("from Finder", function () {
		var inst;

		before(async function () {
			let repo = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
			Zotero.Prefs.set('ahafrog.codingServer', PathUtils.join(repo, 'features', 'experiment', 'coding', 'shell', 'scripts', 'code-server.sh'));
			// A model set up, as the researcher has one: without it the
			// workbench opens on its first-run screen, over the explorer
			sinon.stub(Ahafrog.AI.Provider, 'getConfig').resolves({ ready: true, baseURL: 'http://127.0.0.1:9/v1', apiKey: 'x', model: 'qwen3.7-plus' });
			await Ahafrog.Projects.setRoot(await getTempDirectory());
			collection = await createDataObject('collection', { name: 'Drop Project' });
			folder = await Ahafrog.Projects.ensure(collection);
			await win.ZoteroPane.collectionsView.selectByID('C' + collection.id);
			await Ahafrog.AI.Coding.Bridge.openCollection(collection, { window: win });
			inst = Ahafrog.Coding.getByCollectionKey(collection.key);
			for (let i = 0; i < 600 && !inst._loadedOK; i++) {
				await Zotero.Promise.delay(100);
			}
			assert.isTrue(inst._loadedOK, 'the workbench is up');
			// The explorer lists the folder a moment after the workbench mounts
			await Zotero.Promise.delay(5000);

			source = await getTempDirectory();
			await IOUtils.writeUTF8(PathUtils.join(source, 'notes.md'), 'from Finder\n');
			await IOUtils.makeDirectory(PathUtils.join(source, 'results', 'run1'), { createAncestors: true });
			await IOUtils.writeUTF8(PathUtils.join(source, 'results', 'run1', 'out.csv'), 'a,b\n');
		});

		after(async function () {
			sinon.restore();
			// Gone for good before the next file starts its own workbench: the
			// tab asks the page before it closes, so wait for the instance itself
			if (inst?.tabID) {
				win.Zotero_Tabs.close(inst.tabID);
			}
			for (let i = 0; i < 100 && Ahafrog.Coding.getByCollectionKey(collection.key); i++) {
				await Zotero.Promise.delay(100);
			}
			await Ahafrog.AI.Coding.Server.stopAll();
			Ahafrog.AI.Coding.Skin.remove();
			Zotero.Prefs.clear('ahafrog.codingServer');
			Zotero.Prefs.clear('ahafrog.coding.ports');
			Zotero.Prefs.clear('ahafrog.workspaceRoot');
			await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
		});

		// The empty part of the explorer under the project's files: a drop
		// there goes into the project folder
		async function dropOnProject(paths) {
			let ds = Cc['@mozilla.org/widget/dragservice;1'].getService(Ci.nsIDragService);
			ds.startDragSessionForTests(win, Ci.nsIDragService.DRAGDROP_ACTION_COPY);
			let dt = new win.DataTransfer();
			paths.forEach((p, i) => dt.mozSetDataAt('application/x-moz-file', Zotero.File.pathToFile(p), i));
			ds.getCurrentSession(win).dataTransfer = dt;
			let r = inst._browser.getBoundingClientRect();
			let fire = (type) => {
				let event = new win.DragEvent(type, {
					bubbles: true, cancelable: true, dataTransfer: dt,
					clientX: r.x + 100, clientY: r.y + 540, screenX: r.x + 100, screenY: r.y + 540,
				});
				win.windowUtils.dispatchDOMEventViaPresShellForTesting(inst._browser, event);
			};
			fire('dragenter');
			for (let i = 0; i < 3; i++) {
				fire('dragover');
				await Zotero.Promise.delay(150);
			}
			fire('drop');
			await Zotero.Promise.delay(300);
			ds.getCurrentSession(win)?.endDragSession(true);
		}

		async function arrives(path) {
			for (let i = 0; i < 100; i++) {
				if (await IOUtils.exists(path)) {
					return true;
				}
				await Zotero.Promise.delay(100);
			}
			return false;
		}

		it("copies a file into the project", async function () {
			await dropOnProject([PathUtils.join(source, 'notes.md')]);
			assert.isTrue(await arrives(PathUtils.join(folder, 'notes.md')));
			assert.equal(await IOUtils.readUTF8(PathUtils.join(folder, 'notes.md')), 'from Finder\n');
			assert.isTrue(await IOUtils.exists(PathUtils.join(source, 'notes.md')), 'copied, not moved');
		});

		it("copies a folder with everything in it", async function () {
			await dropOnProject([PathUtils.join(source, 'results')]);
			assert.isTrue(await arrives(PathUtils.join(folder, 'results', 'run1', 'out.csv')));
		});
	});

	describe("a PDF dragged over the Coding tab", function () {
		it("stays with the Coding tab, where the workbench takes it", function () {
			let tabs = win.Zotero_Tabs;
			let pdf = () => {
				let dt = new win.DataTransfer();
				dt.items.add(new win.File(['%PDF-1.4'], 'paper.pdf', { type: 'application/pdf' }));
				return new win.DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt });
			};
			let { id } = tabs.add({ type: 'coding', title: 'workbench', data: {}, select: true });
			win.dispatchEvent(pdf());
			assert.equal(tabs.selectedID, id, 'not switched to the library');
			tabs.close(id);

			// Elsewhere Zotero's own rule stands: a PDF goes to the library
			let { id: other } = tabs.add({ type: 'test-other', title: 'other', data: {}, select: true });
			win.dispatchEvent(pdf());
			assert.equal(tabs.selectedID, 'zotero-pane');
			tabs.close(other);
		});
	});
});
