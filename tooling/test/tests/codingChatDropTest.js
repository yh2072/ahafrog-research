"use strict";

// Files dropped on Coding's chat: the app side of it. The workbench page
// (vs/ahafrog/chatDrop.js) gets item IDs and nameless Finder files; the app
// turns them into paths (Bridge.noteDrop / chatDropPaths, /ahafrog/coding/chatDrop).
describe("Coding chat drops", function () {
	var collection, folder;

	beforeEach(async function () {
		await Ahafrog.Projects.setRoot(await getTempDirectory());
		collection = await createDataObject('collection', { name: 'Drop Project' });
		folder = await Ahafrog.Projects.ensure(collection);
		await Ahafrog.AI.Coding.Bindings.set(collection.key, folder);
	});

	afterEach(async function () {
		await Ahafrog.AI.Coding.Bindings.remove(collection.key);
		await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
		await collection.eraseTx();
	});

	// What the window sees of a drop: a DataTransfer's chrome-side calls
	function dropOf({ itemIDs = [], paths = [] }) {
		return {
			getData: type => (type == 'zotero/item' ? itemIDs.join(',') : ''),
			mozItemCount: paths.length,
			mozGetDataAt: (type, i) => (type == 'application/x-moz-file'
				? Zotero.File.pathToFile(paths[i])
				: null),
		};
	}

	it("stands a paper in by its folder in the project, and its PDF when that lives elsewhere", async function () {
		let item = await createDataObject('item', { collections: [collection.id] });
		let attachment = await importFileAttachment('test.pdf', { parentItemID: item.id });
		let itemFolder = await Ahafrog.Projects.ensureItemFolder(item, collection);
		let pdf = await attachment.getFilePathAsync();

		assert.sameOrderedMembers(
			await Ahafrog.AI.Coding.Bridge.itemContextPaths(item, collection),
			[itemFolder, pdf]);
		// The attachment itself, dragged: the same paper
		assert.sameOrderedMembers(
			await Ahafrog.AI.Coding.Bridge.itemContextPaths(attachment, collection),
			[itemFolder, pdf]);
	});

	it("gives a paper with no folder its PDF, and counts one with neither", async function () {
		let withPDF = await createDataObject('item');
		let attachment = await importFileAttachment('test.pdf', { parentItemID: withPDF.id });
		let bare = await createDataObject('item');

		let found = await Ahafrog.AI.Coding.Bridge.chatDropPaths(folder, {
			itemIDs: [withPDF.id, bare.id],
		});
		assert.deepEqual(found.paths, [await attachment.getFilePathAsync()]);
		assert.equal(found.missing, 1);
	});

	it("takes the items from the drop the window saw when the page was not shown them", async function () {
		let item = await createDataObject('item', { collections: [collection.id] });
		let itemFolder = await Ahafrog.Projects.ensureItemFolder(item, collection);
		Ahafrog.AI.Coding.Bridge.noteDrop(folder, dropOf({ itemIDs: [item.id] }));

		let found = await Ahafrog.AI.Coding.Bridge.chatDropPaths(folder, {});
		assert.deepEqual(found.paths, [itemFolder]);
	});

	it("tells the page where the Finder files it got are, once", async function () {
		let elsewhere = await getTempDirectory();
		let csv = PathUtils.join(elsewhere, 'results.csv');
		let other = PathUtils.join(elsewhere, 'other.txt');
		await IOUtils.writeUTF8(csv, 'a,b');
		await IOUtils.writeUTF8(other, 'x');
		Ahafrog.AI.Coding.Bridge.noteDrop(folder, dropOf({ paths: [csv, other] }));

		let found = await Ahafrog.AI.Coding.Bridge.chatDropPaths(folder, {
			files: [{ name: 'results.csv', size: 3 }],
		});
		assert.deepEqual(found.paths, [csv], 'only the files the page says it got');

		let again = await Ahafrog.AI.Coding.Bridge.chatDropPaths(folder, {
			files: [{ name: 'results.csv', size: 3 }],
		});
		assert.deepEqual(again.paths, [], 'a drop answers one request, not the next one');
	});

	it("answers only for a workspace bound in this library", async function () {
		assert.isNull(await Ahafrog.AI.Coding.Bridge.chatDropPaths(await getTempDirectory(), {}));
	});

	it("is asked over the local server with the token, never by a web page", async function () {
		let item = await createDataObject('item', { collections: [collection.id] });
		let itemFolder = await Ahafrog.Projects.ensureItemFolder(item, collection);
		Zotero.Server.init();
		let url = 'http://127.0.0.1:' + Zotero.Server.port + '/ahafrog/coding/chatDrop';
		let post = (headers, body) => Zotero.HTTP.request('POST', url, {
			headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
			body: JSON.stringify(body),
			errorDelayMax: 0,
			successCodes: false,
		});
		let token = { Authorization: 'Bearer ' + Ahafrog.LibraryMCP.getToken() };

		assert.equal((await post({}, { workspace: folder, itemIDs: [item.id] })).status, 401);
		assert.equal((await post(Object.assign({ Origin: 'http://example.com' }, token),
			{ workspace: folder, itemIDs: [item.id] })).status, 403);
		assert.equal((await post(token, { workspace: '/nowhere', itemIDs: [item.id] })).status, 404);

		let ok = await post(token, { workspace: folder, itemIDs: [item.id] });
		assert.equal(ok.status, 200);
		assert.deepEqual(JSON.parse(ok.responseText), { paths: [itemFolder], missing: 0 });
	});

	describe("the project files pane", function () {
		var win;

		before(async function () {
			win = await loadZoteroPane();
		});

		after(function () {
			win.close();
		});

		it("lets a file be dragged out with its path", function () {
			let pane = win.document.createXULElement('ahafrog-project-files');
			let row = pane._row({ path: '/tmp/project/notes/a.md', name: 'a.md', dir: false });
			assert.isTrue(row.draggable);
			let dataTransfer = new win.DataTransfer();
			row.dispatchEvent(new win.DragEvent('dragstart', { dataTransfer }));
			assert.deepEqual(JSON.parse(dataTransfer.getData('ahafrog/paths')), ['/tmp/project/notes/a.md']);
			assert.equal(dataTransfer.getData('text/plain'), '/tmp/project/notes/a.md');
		});
	});

	// Not a drop, but the same mismatch: the agent's directory and file tools
	// were given /Users/... paths, which Void turns into file:// URIs -- the
	// browser's own empty file system, since the workbench is a web page and
	// the project is on its server (vscode-remote://). Every such tool call
	// failed with "No file system handle registered"
	describe("the agent's file tools", function () {
		const VOID = 'features/experiment/coding/shell/out/vs';

		var read = async function (relPath) {
			let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
			return Zotero.File.getContentsAsync(PathUtils.join(root, ...relPath.split('/')));
		};

		it("open paths under the workspace's own scheme", async function () {
			let tools = await read(VOID + '/workbench/contrib/void/browser/toolsService.js');
			assert.include(tools, "from '../../../../ahafrog/toolURI.js'");
			assert.include(tools, 'afSetToolWorkspace(workspaceContextService)');
			// Both ways a path comes in -- with a scheme and without -- go through it
			assert.equal(tools.split('return afToolURI(uriStr, uri)').length - 1, 2);
			let toolURI = await read(VOID + '/ahafrog/toolURI.js');
			assert.include(toolURI, 'folder.with({ path })');
		});
	});
});
