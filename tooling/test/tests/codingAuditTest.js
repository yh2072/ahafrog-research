"use strict";

// What an audit of the Coding tab found and fixed: a server that died was
// never noticed, a second open started a second server, a crash at startup
// waited out the whole timeout, every start was a new origin (trust asked,
// kernels and open files forgotten, unsaved work's backup lost), Cmd+W
// closed the whole workbench, a PDF opened as "binary", and notebooks had no
// Jupyter because the page claimed to be VS Code 1.95.
describe("Coding audit fixes", function () {
	var Server;

	before(function () {
		Server = Ahafrog.AI.Coding.Server;
	});

	afterEach(async function () {
		sinon.restore();
		Server._spawnForTest = null;
		await Server.stopAll();
		Zotero.Prefs.clear('ahafrog.coding.ports');
	});

	// A process that exits when told to, or by itself via die()
	function fakeProcess() {
		let exit;
		let exited = new Promise(resolve => exit = resolve);
		return {
			kills: 0,
			kill() {
				this.kills++;
				exit({ exitCode: -9 });
			},
			die(code = 1) {
				exit({ exitCode: code });
			},
			wait: () => exited,
		};
	}

	describe("the server", function () {
		it("starts once for two opens at the same time", async function () {
			let spawns = 0;
			let proc = fakeProcess();
			Server._spawnForTest = async () => {
				spawns++;
				await Zotero.Promise.delay(50);
				return { process: proc, url: 'http://127.0.0.1:9890/', port: 9890 };
			};
			let [a, b] = await Promise.all([
				Server.start({ workspacePath: '/tmp/ws-twice' }),
				Server.start({ workspacePath: '/tmp/ws-twice' }),
			]);
			assert.equal(spawns, 1);
			assert.equal(a.url, b.url);
			await Server.release('/tmp/ws-twice');
			assert.equal(proc.kills, 0, 'the other tab still has it');
			await Server.release('/tmp/ws-twice');
			assert.equal(proc.kills, 1);
		});

		it("tells the tab when its server dies, and not when it was stopped", async function () {
			let procs = [];
			Server._spawnForTest = async () => {
				let proc = fakeProcess();
				procs.push(proc);
				return { process: proc, url: 'http://127.0.0.1:9891/', port: 9891 };
			};
			let told = [];
			let stop = Server.onUnexpectedExit(path => told.push(path));
			try {
				await Server.start({ workspacePath: '/tmp/ws-dies' });
				procs[0].die(139);
				await Zotero.Promise.delay(10);
				assert.deepEqual(told, ['/tmp/ws-dies']);
				assert.equal(Server.getStatus('/tmp/ws-dies').state, 'stopped');

				await Server.start({ workspacePath: '/tmp/ws-dies' });
				await Server.release('/tmp/ws-dies');
				await Zotero.Promise.delay(10);
				assert.lengthOf(told, 1);
			}
			finally {
				stop();
			}
		});

		it("asks for the workspace's last port, and takes any when it is taken", async function () {
			let asked = [];
			Server._spawnForTest = async ({ port }) => {
				asked.push(port);
				if (port == 9892) {
					throw new Error('Coding server exited during startup (1)');
				}
				return { process: fakeProcess(), url: 'http://127.0.0.1:' + (port || 9893) + '/', port: port || 9893 };
			};
			await Server.start({ workspacePath: '/tmp/ws-port' });
			assert.deepEqual(asked, [0]);
			assert.equal(Server.preferredPort('/tmp/ws-port'), 9893);
			await Server.stopAll();

			asked = [];
			await Server.start({ workspacePath: '/tmp/ws-port' });
			assert.deepEqual(asked, [9893], 'the same origin as last time');
			await Server.stopAll();

			Server.rememberPort('/tmp/ws-port', 9892);
			asked = [];
			await Server.start({ workspacePath: '/tmp/ws-port' });
			assert.deepEqual(asked, [9892, 0]);
			assert.equal(Server.preferredPort('/tmp/ws-port'), 9893);
		});

		it("says at once when the server dies while starting", async function () {
			let chunks = ['Error: The module was compiled against a different Node.js version\n'];
			let pipe = {
				readString: async () => {
					await Zotero.Promise.delay(5);
					return chunks.shift() || '';
				},
			};
			let proc = { stdout: pipe, stderr: { readString: async () => '' }, kill() {}, wait: async () => {
				await Zotero.Promise.delay(30);
				return { exitCode: 1 };
			} };
			let started = Date.now();
			let error = null;
			try {
				await Server._waitForWebUI(proc, 20000);
			}
			catch (e) {
				error = e;
			}
			assert.isBelow(Date.now() - started, 5000, 'not the whole timeout');
			assert.match(String(error), /exited during startup \(1\)/);
			assert.include(String(error), 'different Node.js version');
		});
	});

	describe("the workbench page", function () {
		var read = async function (relPath) {
			let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
			return Zotero.File.getContentsAsync(PathUtils.join(root, ...relPath.split('/')));
		};
		const SHELL = 'features/experiment/coding/shell';

		it("is given the server's VS Code version, which Jupyter checks", async function () {
			let js = await read(SHELL + '/out/vs/server/node/webClientServer.js');
			assert.include(js, 'productConfiguration.version = this._productService.version');
			let pkg = JSON.parse(await read(SHELL + '/package.json'));
			assert.match(pkg.version, /^1\.(99|1\d\d)\./, 'what ms-toolsai.jupyter 2025.3 needs');
		});

		it("does not keep unsaved files where nothing finds them again", async function () {
			let js = await read(SHELL + '/out/vs/server/node/webClientServer.js');
			assert.include(js, "'files.hotExit': 'off'");
		});

		it("hands PDFs to the app and keeps Cmd+W to its own editors", async function () {
			let pkg = JSON.parse(await read(SHELL + '/extensions/ahafrog-follow/package.json'));
			let patterns = pkg.contributes.customEditors[0].selector.map(s => s.filenamePattern);
			assert.include(patterns, '*.pdf');
			assert.deepInclude(pkg.contributes.keybindings, { command: 'workbench.action.closeActiveEditor', key: 'cmd+w', when: 'isMac' });
		});

		it("trusts the app's own project folders, and asks about any other", async function () {
			let root = await getTempDirectory();
			await Ahafrog.Projects.setRoot(root);
			try {
				assert.isTrue(Server.isAppProject(PathUtils.join(root, 'Creativity')));
				assert.isTrue(Server.isAppProject(PathUtils.join(root, 'Creativity', 'Sub')));
				assert.isFalse(Server.isAppProject(root + '-elsewhere'));
				assert.isFalse(Server.isAppProject('/Users/r/code/some-repo'));
			}
			finally {
				Zotero.Prefs.clear('ahafrog.workspaceRoot');
			}
			let js = await read(SHELL + '/out/vs/server/node/webClientServer.js');
			assert.match(js, /AHAFROG_TRUSTED === '1'\) \{\s*workbenchWebConfiguration\.enableWorkspaceTrust = false;/);
		});

		it("does not load VS Code's own test extensions", async function () {
			let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
			for (let name of ['vscode-api-tests', 'vscode-colorize-tests', 'vscode-colorize-perf-tests', 'vscode-test-resolver']) {
				assert.isFalse(await IOUtils.exists(PathUtils.join(root, ...SHELL.split('/'), 'extensions', name)), name);
			}
		});

		it("opens in the same container every time", function () {
			let a = Ahafrog.Coding.userContextFor('/Users/r/Projects/A');
			assert.equal(a, Ahafrog.Coding.userContextFor('/Users/r/Projects/A'));
			assert.notEqual(a, Ahafrog.Coding.userContextFor('/Users/r/Projects/B'));
			assert.isAtLeast(a, 1000);
			assert.isBelow(a, 61000);
		});
	});

	describe("a PDF opened in the workbench", function () {
		var collection, folder, item, attachment, win;

		before(async function () {
			win = await loadZoteroPane();
		});

		after(function () {
			win.close();
		});

		beforeEach(async function () {
			await Ahafrog.Projects.setRoot(await getTempDirectory());
			collection = await createDataObject('collection', { name: 'PDF Project' });
			folder = await Ahafrog.Projects.ensure(collection);
			await Ahafrog.AI.Coding.Bindings.set(collection.key, folder);
			item = await createDataObject('item', { collections: [collection.id], title: 'A Paper' });
			attachment = await importFileAttachment('test.pdf', { parentItemID: item.id });
		});

		afterEach(async function () {
			await Ahafrog.AI.Coding.Bindings.remove(collection.key);
			await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
			Zotero.Prefs.clear('ahafrog.workspaceRoot');
		});

		it("opens a paper's copy in the reader, and any other in the system viewer", async function () {
			let paperFolder = await Ahafrog.Projects.ensureItemFolder(item, collection);
			let copy = PathUtils.join(paperFolder, 'test.pdf');
			await IOUtils.copy(await attachment.getFilePathAsync(), copy);
			let other = PathUtils.join(folder, 'data', 'other.pdf');
			await IOUtils.makeDirectory(PathUtils.parent(other), { createAncestors: true, ignoreExisting: true });
			await IOUtils.copy(copy, other);
			let view = sinon.stub(win.ZoteroPane, 'viewAttachment').resolves();
			let launch = sinon.stub(Zotero, 'launchFile');

			assert.isTrue(await Ahafrog.AI.Coding.Bridge.openFileInApp(copy, { window: win }));
			assert.isTrue(view.calledOnceWith(attachment.id));
			assert.isTrue(await Ahafrog.AI.Coding.Bridge.openFileInApp(other, { window: win }));
			assert.isTrue(launch.calledOnceWith(other));
			// Not in a project: not ours to open
			assert.isFalse(await Ahafrog.AI.Coding.Bridge.openFileInApp('/tmp/elsewhere.pdf', { window: win }));
		});
	});

	describe("a paper's Markdown in its folder", function () {
		var collection, item, attachment, paperFolder, figure;

		beforeEach(async function () {
			await Ahafrog.Projects.setRoot(await getTempDirectory());
			collection = await createDataObject('collection', { name: 'Markdown Project' });
			await Ahafrog.Projects.ensure(collection);
			item = await createDataObject('item', { collections: [collection.id], title: 'A Paper' });
			attachment = await importFileAttachment('test.pdf', { parentItemID: item.id });
			paperFolder = await Ahafrog.Projects.ensureItemFolder(item, collection);
			figure = PathUtils.join(await getTempDirectory(), 'crop.png');
			await IOUtils.write(figure, new Uint8Array([137, 80, 78, 71]));
			sinon.stub(Ahafrog.AI.Reflow, 'get').resolves({
				blocks: [{ id: 0, kind: 'heading', markdown: '# A Paper' }, { id: 1, kind: 'para', markdown: 'As Figure 1 shows.' }],
				figures: [{ id: 'f1', number: 1, file: figure, afterBlockId: 1, captionBlockId: null, caption: 'Results' }],
			});
		});

		afterEach(async function () {
			Zotero.Prefs.clear('ahafrog.workspaceRoot');
			await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
		});

		var ground = async () => {
			let project = await Ahafrog.AI.Coding.Project.buildFromCollection(collection);
			await Ahafrog.AI.Coding.Project.writeGrounding(Ahafrog.Projects.folderFor(collection), project);
			return project.items.find(e => e.key == item.key);
		};
		var mdPath = () => PathUtils.join(paperFolder, 'test.md');

		it("is the reading view's conversion, named after the PDF, with its figures beside it", async function () {
			sinon.stub(Ahafrog.SDT, 'isCached').resolves(true);
			let entry = await ground();
			assert.equal(entry.markdown, mdPath());
			let md = await IOUtils.readUTF8(mdPath());
			assert.match(md, /^<!-- ahafrog-managed: converted from test\.pdf/);
			assert.include(md, '# A Paper');
			assert.include(md, '![Figure 1](.ahafrog/figures/fig-1.png)');
			assert.isTrue(await IOUtils.exists(PathUtils.join(paperFolder, '.ahafrog', 'figures', 'fig-1.png')));
		});

		it("waits for a paper that is not prepared yet", async function () {
			sinon.stub(Ahafrog.SDT, 'isCached').resolves(false);
			let entry = await ground();
			assert.notOk(entry.markdown);
			assert.isFalse(await IOUtils.exists(mdPath()));
			assert.isFalse(Ahafrog.AI.Reflow.get.called, 'nothing extracted on open');
		});

		it("leaves a file of the same name the researcher wrote", async function () {
			sinon.stub(Ahafrog.SDT, 'isCached').resolves(true);
			await IOUtils.writeUTF8(mdPath(), '# My own notes on this paper\n');
			await ground();
			assert.equal(await IOUtils.readUTF8(mdPath()), '# My own notes on this paper\n');
		});
	});

	// The explorer's context menu: Reveal in Finder and delete to the Trash,
	// both through the app, and the whole menu in the app's language and type
	describe("the explorer's file menu", function () {
		var collection, folder, file, trash;
		var read = async function (relPath) {
			let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
			return Zotero.File.getContentsAsync(PathUtils.join(root, ...relPath.split('/')));
		};
		const OUT = 'features/experiment/coding/shell/out/vs';

		beforeEach(async function () {
			await Ahafrog.Projects.setRoot(await getTempDirectory());
			collection = await createDataObject('collection', { name: 'Menu Project' });
			folder = await Ahafrog.Projects.ensure(collection);
			await Ahafrog.AI.Coding.Bindings.set(collection.key, folder);
			file = PathUtils.join(folder, 'code', 'fit.py');
			await IOUtils.makeDirectory(PathUtils.parent(file), { createAncestors: true, ignoreExisting: true });
			await IOUtils.writeUTF8(file, 'print(1)\n');
			trash = await getTempDirectory();
			Ahafrog.Projects._trashDirOverride = trash;
		});

		afterEach(async function () {
			delete Ahafrog.Projects._trashDirOverride;
			await Ahafrog.AI.Coding.Bindings.remove(collection.key);
			await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
			Zotero.Prefs.clear('ahafrog.workspaceRoot');
		});

		it("touches only paths inside the project", async function () {
			let Bridge = Ahafrog.AI.Coding.Bridge;
			// Normalized as the app sees the disk: links resolved, as /var is on macOS
			assert.equal(await Bridge.workspaceFile(file), PathUtils.normalize(file));
			assert.isNull(await Bridge.workspaceFile(folder + '/code/../../elsewhere'));
			assert.isNull(await Bridge.workspaceFile('/etc/hosts'));
			assert.isNull(await Bridge.workspaceFile('code/fit.py'), 'relative');
			assert.isNull(await Bridge.workspaceFile(folder), 'not the project itself');
			assert.equal(await Bridge.workspaceFile(folder, { allowRoot: true }), PathUtils.normalize(folder));
		});

		it("reveals in Finder through the app", async function () {
			let reveal = sinon.stub(Zotero.File, 'reveal').resolves();
			assert.isTrue(await Ahafrog.AI.Coding.Bridge.revealFromWorkbench(file));
			assert.isTrue(reveal.calledOnceWith(PathUtils.normalize(file)));
			assert.isFalse(await Ahafrog.AI.Coding.Bridge.revealFromWorkbench('/etc/hosts'));
			assert.isTrue(reveal.calledOnce);
		});

		it("deletes to the Trash, never for good", async function () {
			let to = await Ahafrog.AI.Coding.Bridge.trashFromWorkbench(file);
			assert.isFalse(await IOUtils.exists(file));
			assert.equal(PathUtils.normalize(PathUtils.parent(to)), PathUtils.normalize(trash));
			assert.equal(await IOUtils.readUTF8(to), 'print(1)\n');
			assert.isNull(await Ahafrog.AI.Coding.Bridge.trashFromWorkbench(folder), 'the project itself stays');
		});

		it("is asked over the local server with the token", async function () {
			Zotero.Server.init();
			sinon.stub(Zotero.File, 'reveal').resolves();
			let post = (route, headers) => Zotero.HTTP.request('POST', 'http://127.0.0.1:' + Zotero.Server.port + route, {
				headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
				body: JSON.stringify({ path: file }),
				errorDelayMax: 0,
				successCodes: false,
			});
			let token = { Authorization: 'Bearer ' + Ahafrog.LibraryMCP.getToken() };
			assert.equal((await post('/ahafrog/coding/reveal', {})).status, 401);
			assert.equal((await post('/ahafrog/coding/trash', {})).status, 401);
			assert.isTrue(await IOUtils.exists(file));
			assert.equal((await post('/ahafrog/coding/reveal', token)).status, 200);
			let trashed = await post('/ahafrog/coding/trash', token);
			assert.equal(trashed.status, 200);
			assert.isTrue(JSON.parse(trashed.responseText).trashed);
			assert.isFalse(await IOUtils.exists(file));
		});

		it("offers Reveal in Finder and Move to Trash, and no permanent delete", async function () {
			let actions = await read(OUT + '/ahafrog/fileActions.js');
			assert.include(actions, "localize('ahafrogRevealInFinder', \"Reveal in Finder\")");
			assert.match(actions, /group: 'navigation',\s*order: 32/, 'beside Open in Integrated Terminal');
			assert.include(actions, 'provider.extraCapabilities.trash = true');
			assert.include(await read(OUT + '/workbench/contrib/void/browser/void.contribution.js'), "import '../../../../ahafrog/fileActions.js'");
			assert.include(await read(OUT + '/workbench/contrib/files/browser/fileActions.js'), "\"Move to Trash\")");
			let contribution = await read(OUT + '/workbench/contrib/files/browser/fileActions.contribution.js');
			assert.notMatch(contribution, /alt: \{\s*id: DELETE_FILE_ID/, 'not on Option either');
		});

		it("speaks Chinese throughout, in the app's type", async function () {
			let table = await read(OUT + '/ahafrog/nls/zh-cn.js');
			for (let [en, zh] of [
				['Reveal in Finder', '在访达中显示'],
				['Move to Trash', '移到废纸篓'],
				['Open to the Side', '在侧边打开'],
				['Open in Integrated Terminal', '在集成终端中打开'],
				['Select for Compare', '选择以进行比较'],
				['Open Timeline', '打开时间线'],
				['Download...', '下载...'],
				['AhaFrog Research: Copy Prompt', 'AhaFrog Research：复制提示词'],
			]) {
				assert.include(table, JSON.stringify(en) + ':' + JSON.stringify(zh), en);
			}
			// Built-in extensions' own titles too ("Open Preview" on a Markdown
			// file), read in the app's language although the server runs from source
			let markdown = JSON.parse(await read('features/experiment/coding/shell/extensions/markdown-language-features/package.nls.zh-cn.json'));
			assert.equal(markdown['markdown.preview.title'], '打开预览');
			let scanner = await read(OUT + '/platform/extensionManagement/common/extensionsScannerService.js');
			assert.include(scanner, 'if (nlsConfiguration.pseudo || !nlsConfiguration.language) {');
			let skin = await read('features/experiment/coding/bridge/skin.js');
			assert.match(skin, /\.monaco-workbench \{\s*font-family: \$\{zh\}-apple-system/);
		});
	});

	describe("closing the tab", function () {
		var win;

		before(async function () {
			win = await loadZoteroPane();
		});

		after(function () {
			win.close();
		});

		it("asks a tab that has something to lose, and closes it on yes", async function () {
			let tabs = win.Zotero_Tabs;
			let answer = false;
			let asked = 0;
			let { id } = tabs.add({
				type: 'test-confirm',
				title: 'unsaved',
				data: {},
				select: true,
				confirmClose: async () => {
					asked++;
					return answer;
				},
			});
			tabs.close(id);
			await Zotero.Promise.delay(50);
			assert.equal(asked, 1);
			assert.ok(tabs._getTab(id).tab, 'no: still open');
			answer = true;
			tabs.close(id);
			await Zotero.Promise.delay(50);
			assert.notOk(tabs._getTab(id).tab);
			await Zotero.Promise.delay(50);
			assert.isNull(win.document.getElementById(id), 'its container goes too');
		});

		it("starts again in a new <browser>, not the old page reloaded", async function () {
			// At the same origin as before, a page reloaded in place mixed the
			// last page's modules with its own: a white workbench
			let instance = Object.create(Ahafrog.Coding._Instance.prototype);
			let removed = 0;
			let old = { remove: () => removed++, removeProgressListener() {} };
			instance._browser = old;
			instance._loadProbeAttached = true;
			instance._fallback = null;
			instance._pane = {};
			sinon.stub(Ahafrog.AI.Coding.Server, 'restart').resolves({ url: 'http://127.0.0.1:9894/' });
			let created = sinon.stub(instance, '_createWorkbenchBrowser').callsFake(function () {
				assert.isNull(this._browser, 'the old one is gone first');
				this._browser = { fresh: true };
			});
			sinon.stub(instance, '_loadWorkbench');
			sinon.stub(instance, '_armWorkbenchWatchdog');
			await instance.reloadWorkbench();
			assert.equal(removed, 1);
			assert.isTrue(created.calledOnce);
			assert.isTrue(instance._browser.fresh);
			assert.isFalse(instance._loadProbeAttached);
		});

		it("asks before losing the workbench's unsaved files", async function () {
			let instance = Object.create(Ahafrog.Coding._Instance.prototype);
			let ask = sinon.stub(instance, '_askToClose').returns(false);
			instance._browser = { asyncPermitUnload: async () => ({ permitUnload: false }) };
			assert.isFalse(await instance._confirmClose());
			assert.isTrue(ask.calledOnce);
			instance._browser.asyncPermitUnload = async () => ({ permitUnload: true });
			assert.isTrue(await instance._confirmClose());
			assert.isTrue(ask.calledOnce, 'nothing unsaved: not asked');
		});

		it("leaves Cmd+W in the workbench to the workbench", function () {
			let { id } = win.Zotero_Tabs.add({ type: 'coding', title: 'workbench', data: {}, select: true });
			let closed = sinon.stub(win.Zotero_Tabs, 'close');
			let key = target => ({
				key: 'w', metaKey: Zotero.isMac, ctrlKey: !Zotero.isMac, shiftKey: false, altKey: false,
				target, preventDefault() {}, stopPropagation() {},
			});
			win.ZoteroPane.captureKeyDown(key({ classList: { contains: c => c == 'coding-workbench' } }));
			assert.isFalse(closed.called, 'focus in the workbench');
			win.ZoteroPane.captureKeyDown(key({ classList: { contains: () => false } }));
			assert.isTrue(closed.calledOnce, 'focus elsewhere in the tab');
			closed.restore();
			win.Zotero_Tabs.close(id);
		});
	});
});
