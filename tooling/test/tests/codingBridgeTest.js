"use strict";

describe("Ahafrog.AI.Coding", function () {
	describe("Bindings", function () {
		it("should round-trip collectionKey → workspacePath", async function () {
			await Ahafrog.AI.Coding.Bindings.set("COLLTEST1", "/tmp/ahafrog-ws-test");
			assert.equal(await Ahafrog.AI.Coding.Bindings.get("COLLTEST1"), "/tmp/ahafrog-ws-test");
			await Ahafrog.AI.Coding.Bindings.remove("COLLTEST1");
			assert.isNull(await Ahafrog.AI.Coding.Bindings.get("COLLTEST1"));
		});
	});

	describe("Project", function () {
		it("should build project.json shape from a collection with items", async function () {
			let collection = await createDataObject('collection');
			let item = await createDataObject('item', {
				collections: [collection.id],
				title: 'Test Paper',
				date: '2024'
			});
			assert.ok(item.id);
			let proj = await Ahafrog.AI.Coding.Project.buildFromCollection(collection);
			assert.equal(proj.version, 1);
			assert.equal(proj.collectionKey, collection.key);
			assert.isArray(proj.items);
			assert.isAtLeast(proj.items.length, 1);
			assert.property(proj.items[0], 'key');
			assert.property(proj.items[0], 'title');
			assert.equal(proj.items[0].title, 'Test Paper');
		});

		it("should write project.json under the workspace .ahafrog folder", async function () {
			let collection = await createDataObject('collection', { name: 'Coding Proj' });
			let tmp = await getTempDirectory();
			let proj = await Ahafrog.AI.Coding.Project.buildFromCollection(collection);
			await Ahafrog.AI.Coding.Project.write(tmp, proj);
			let raw = await IOUtils.readUTF8(PathUtils.join(tmp, '.ahafrog', 'project.json'));
			let loaded = JSON.parse(raw);
			assert.equal(loaded.collectionKey, collection.key);
			assert.equal(loaded.workspacePath, tmp);
			assert.equal(loaded.title, 'Coding Proj');
		});
	});

	describe("grounding a workspace in its papers", function () {
		// A coding session is about the papers in the folder. An agent that can
		// only see their titles has to ask the user to paste things in, so the
		// text and the ranked main figures go on disk next to the code.

		it("puts each paper's text in the workspace", async function () {
			let tmp = await getTempDirectory();
			let collection = await createDataObject('collection', { name: 'Grounded' });
			let paper = await createDataObject('item', { collections: [collection.id] });
			let attachment = await importFileAttachment('test.pdf', { parentID: paper.id });
			await Zotero.FullText.indexItems([attachment.id]); // as an import does

			let project = await Ahafrog.AI.Coding.Project.buildFromCollection(collection);
			let out = await Ahafrog.AI.Coding.Project.writeGrounding(tmp, project);

			let entry = project.items.find(i => i.key === paper.key);
			assert.ok(entry.text, 'project.json must say where the text is');
			assert.notInclude(entry.text, '\\',
				'paths in project.json travel with the workspace, so forward slashes');
			assert.ok(await IOUtils.exists(PathUtils.join(tmp, '.ahafrog', ...entry.text.split('/'))),
				'and the file it names must be there');
			assert.equal(out.grounded, 1);

			await paper.eraseTx();
			await collection.eraseTx();
		});

		it("names the papers it could not read rather than answering as if the folder were whole", async function () {
			let tmp = await getTempDirectory();
			let collection = await createDataObject('collection', { name: 'Half Ready' });
			let unreadable = await createDataObject('item', { collections: [collection.id] });

			let project = await Ahafrog.AI.Coding.Project.buildFromCollection(collection);
			let out = await Ahafrog.AI.Coding.Project.writeGrounding(tmp, project);

			assert.include(out.pending, unreadable.key);
			assert.deepEqual(project.grounding.pending, [unreadable.key]);

			await unreadable.eraseTx();
			await collection.eraseTx();
		});

		/**
		 * Wait for the background preparer to go idle.
		 *
		 * Ahafrog.AI.Prepare calls the same two functions the test below
		 * stubs. Turning it off stops it taking new work; this waits out the
		 * work it already had, so a call recorded inside the window can only
		 * have come from the thing being tested.
		 */
		async function prepareQueueIdle(ms = 10000) {
			let until = Date.now() + ms;
			while (Date.now() < until) {
				let { queued, running } = Ahafrog.AI.Prepare.status();
				if (!queued && !running) {
					return true;
				}
				await Zotero.Promise.delay(50);
			}
			return false;
		}

		it("does not extract a folder's worth of PDFs between the click and the window", async function () {
			// Preparing text and figures takes minutes per paper; doing it here
			// would read as a hang. writeGrounding only reads what is cached.
			//
			// The background preparer has to be off *before* the import rather
			// than told apart afterwards. Importing a PDF is what enqueues it,
			// and the queue then calls the very functions stubbed below, on
			// this very attachment. Recording ids instead of setting a flag was
			// meant to tell that work apart and cannot: the id the queue
			// reports is the id being asserted on. That is what made this fail
			// intermittently, and it failed honestly -- something really had
			// asked to prepare this attachment, just not writeGrounding.
			Zotero.Prefs.set('ahafrog.prepareOnImport', false);
			let collection, paper, attachment, stub, ensure;
			try {
				collection = await createDataObject('collection', { name: 'No Generation' });
				paper = await createDataObject('item', { collections: [collection.id] });
				attachment = await importFileAttachment('test.pdf', { parentID: paper.id });
				assert.ok(await prepareQueueIdle(), 'the preparer did not settle');

				let asked = [];
				stub = sinon.stub(Ahafrog.SDT, 'getPack').callsFake(async (id) => {
					asked.push(id);
					return { ok: false, reason: 'unavailable' };
				});
				ensure = sinon.stub(Ahafrog.AI.MainFigures, 'ensure').callsFake(async (att) => {
					asked.push(att?.id);
					return null;
				});

				let tmp = await getTempDirectory();
				let project = await Ahafrog.AI.Coding.Project.buildFromCollection(collection);
				await Ahafrog.AI.Coding.Project.writeGrounding(tmp, project);
				assert.notInclude(asked, attachment.id,
					'grounding must not generate, only read');
			}
			finally {
				if (stub) stub.restore();
				if (ensure) ensure.restore();
				Zotero.Prefs.clear('ahafrog.prepareOnImport');
				if (paper) await paper.eraseTx();
				if (collection) await collection.eraseTx();
			}
		});

		it("reads a collection whose items nobody has loaded", async function () {
			// Opening Coding from the home screen happens before the library
			// tree has ever rendered, and getChildItems() throws in that state
			let collection = await createDataObject('collection', { name: 'Unloaded Coding' });
			let paper = await createDataObject('item', { collections: [collection.id] });
			delete Zotero.Items._objectCache[paper.id];
			try {
				let project = await Ahafrog.AI.Coding.Project.buildFromCollection(collection);
				assert.lengthOf(project.items, 1);
			}
			finally {
				Zotero.Items.registerObject(paper);
				await paper.eraseTx();
				await collection.eraseTx();
			}
		});
	});

	describe("Bridge", function () {
		it("should open Coding tab by default when Coding.open is stubbed", async function () {
			let collection = await createDataObject('collection', { name: 'Bridge Coll' });
			let tmp = await getTempDirectory();
			let opened = [];
			let origOpen = Ahafrog.Coding.open;
			let origLaunch = Ahafrog.AI.Coding.Launch.openFolder;
			Ahafrog.Coding.open = async (opts) => {
				opened.push(opts.workspacePath);
				return { tabID: 'x' };
			};
			Ahafrog.AI.Coding.Launch.openFolder = async () => {
				throw new Error('should not launch');
			};
			try {
				await Ahafrog.AI.Coding.Bridge.openCollection(collection, { workspacePath: tmp });
				let raw = await IOUtils.readUTF8(PathUtils.join(tmp, '.ahafrog', 'project.json'));
				let proj = JSON.parse(raw);
				assert.equal(proj.collectionKey, collection.key);
				assert.deepEqual(opened, [tmp]);
				assert.equal(await Ahafrog.AI.Coding.Bindings.get(collection.key), tmp);
			}
			finally {
				Ahafrog.Coding.open = origOpen;
				Ahafrog.AI.Coding.Launch.openFolder = origLaunch;
				await Ahafrog.AI.Coding.Bindings.remove(collection.key);
			}
		});

		it("should launch Electron when external:true", async function () {
			let collection = await createDataObject('collection');
			let tmp = await getTempDirectory();
			let launched = [];
			let origLaunch = Ahafrog.AI.Coding.Launch.openFolder;
			let origOpen = Ahafrog.Coding.open;
			Ahafrog.AI.Coding.Launch.openFolder = async (p) => { launched.push(p); };
			Ahafrog.Coding.open = async () => { throw new Error('should not open tab'); };
			try {
				await Ahafrog.AI.Coding.Bridge.openCollection(collection, {
					workspacePath: tmp,
					external: true,
				});
				assert.deepEqual(launched, [tmp]);
			}
			finally {
				Ahafrog.AI.Coding.Launch.openFolder = origLaunch;
				Ahafrog.Coding.open = origOpen;
				await Ahafrog.AI.Coding.Bindings.remove(collection.key);
			}
		});

		it("should remove a newly created binding when open fails", async function () {
			let collection = await createDataObject('collection');
			let tmp = await getTempDirectory();
			let origOpen = Ahafrog.Coding.open;
			Ahafrog.Coding.open = async () => {
				throw new Error('launch boom');
			};
			try {
				let threw = false;
				try {
					await Ahafrog.AI.Coding.Bridge.openCollection(collection, { workspacePath: tmp });
				}
				catch (e) {
					threw = true;
					assert.include(e.message, 'launch boom');
				}
				assert.isTrue(threw);
				assert.isNull(await Ahafrog.AI.Coding.Bindings.get(collection.key));
			}
			finally {
				Ahafrog.Coding.open = origOpen;
			}
		});
	});

	describe("a project's workspace", function () {
		var collection, folder, origOpen;

		beforeEach(async function () {
			await Ahafrog.Projects.setRoot(await getTempDirectory());
			collection = await createDataObject('collection', { name: 'Root Workspace' });
			folder = await Ahafrog.Projects.ensure(collection);
			origOpen = Ahafrog.Coding.open;
			Ahafrog.Coding.open = async () => ({ tabID: 'x' });
		});

		afterEach(async function () {
			Ahafrog.Coding.open = origOpen;
			await Ahafrog.AI.Coding.Bindings.remove(collection.key);
			await Zotero.SyncedSettings.set(
				Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
			Zotero.Prefs.clear('ahafrog.workspaceRoot');
			await collection.eraseTx();
		});

		it("is the project folder, the one the project files pane shows", async function () {
			await Ahafrog.AI.Coding.Bridge.openCollection(collection);
			assert.equal(await Ahafrog.AI.Coding.Bindings.get(collection.key), folder);
			assert.isTrue(await IOUtils.exists(PathUtils.join(folder, '.ahafrog', 'project.json')));
			assert.isTrue(await IOUtils.exists(PathUtils.join(folder, 'CLAUDE.md')));
			assert.include(await IOUtils.readUTF8(PathUtils.join(folder, 'CLAUDE.md')), '`code/`',
				'the agent is told where code goes');
		});

		it("moves an old code/ workspace up to the project, and keeps what the researcher wrote", async function () {
			let code = PathUtils.join(folder, 'code');
			await Ahafrog.AI.Coding.Bindings.set(collection.key, code);
			let write = async (rel, text) => {
				let path = PathUtils.join(code, ...rel.split('/'));
				await IOUtils.makeDirectory(PathUtils.parent(path), { createAncestors: true, ignoreExisting: true });
				await IOUtils.writeUTF8(path, text);
			};
			await write('.ahafrog/papers/ABCD1234.txt', 'paper text');
			await write('.ahafrog/runs/r1.json', '{"runId":"r1"}');
			await write('.ahafrog/agents/_analyses/a.json', '{}');
			await write('artifacts/art1/content.md', '# mirrored note');
			await write('CLAUDE.md', '<!-- ahafrog-managed: written by AhaFrog-Research -->');
			await write('AGENTS.md', 'my own instructions for this repo');
			await write('.vscode/tasks.json', '{"ahafrog-managed":true}');
			await write('.vscode/settings.json', '{"editor.tabSize":4}');
			await write('train.py', 'print(1)');

			let result = await Ahafrog.Projects.migrate(collection);

			assert.lengthOf(result.failed, 0);
			assert.equal(await Ahafrog.AI.Coding.Bindings.get(collection.key), folder);
			let at = rel => IOUtils.exists(PathUtils.join(folder, ...rel.split('/')));
			assert.isTrue(await at('.ahafrog/papers/ABCD1234.txt'));
			assert.isTrue(await at('.ahafrog/runs/r1.json'));
			assert.isTrue(await at('artifacts/art1/content.md'),
				'artifact paths are relative to the workspace, so they move with it');
			assert.isTrue(await at('CLAUDE.md'));
			assert.isTrue(await at('.vscode/tasks.json'));
			// Not ours: stays where the researcher put it
			assert.isTrue(await at('code/AGENTS.md'));
			assert.isFalse(await at('AGENTS.md'));
			assert.isTrue(await at('code/.vscode/settings.json'));
			assert.isTrue(await at('code/train.py'), 'code stays in code/');
			// The paper agents' store keeps its own paths
			assert.isTrue(await at('code/.ahafrog/agents/_analyses/a.json'));

			assert.equal(await Ahafrog.Projects.paperTextPath(folder, 'ABCD1234'),
				PathUtils.join(folder, '.ahafrog', 'papers', 'ABCD1234.txt'));
			let log = await IOUtils.readJSON(PathUtils.join(folder, '.ahafrog', 'migrations.json'));
			assert.isTrue(log.at(-1).moved.some(m => m.binding == collection.key));
		});

		it("leaves a folder the user picked alone", async function () {
			let own = await getTempDirectory();
			await Ahafrog.AI.Coding.Bindings.set(collection.key, own);
			let code = PathUtils.join(folder, 'code');
			await IOUtils.makeDirectory(PathUtils.join(code, 'artifacts', 'a'), { createAncestors: true });
			await Ahafrog.Projects.migrate(collection);
			assert.equal(await Ahafrog.AI.Coding.Bindings.get(collection.key), own);
			assert.isTrue(await IOUtils.exists(PathUtils.join(code, 'artifacts', 'a')));
		});

		it("migrates when opened with the old binding", async function () {
			await Ahafrog.AI.Coding.Bindings.set(collection.key, PathUtils.join(folder, 'code'));
			let opened = [];
			Ahafrog.Coding.open = async (opts) => {
				opened.push(opts.workspacePath);
				return { tabID: 'x' };
			};
			await Ahafrog.AI.Coding.Bridge.openCollection(collection);
			assert.deepEqual(opened, [folder]);
		});

		it("opens a workspace's Word, Excel and PowerPoint files in the app's own editor", async function () {
			await Ahafrog.AI.Coding.Bindings.set(collection.key, folder);
			let docx = PathUtils.join(folder, 'office', 'Report.docx');
			await IOUtils.writeUTF8(docx, 'not really a docx');
			let outside = PathUtils.join(await getTempDirectory(), 'Elsewhere.docx');
			await IOUtils.writeUTF8(outside, 'x');
			let open = sinon.stub(Ahafrog.Office, 'open').resolves({});
			try {
				assert.isTrue(await Ahafrog.AI.Coding.Bridge.openFileInApp(docx));
				assert.equal(open.firstCall.args[0].file, docx);
				assert.equal(open.firstCall.args[0].collection.id, collection.id);

				assert.isFalse(await Ahafrog.AI.Coding.Bridge.openFileInApp(outside),
					'a file outside every workspace is not its to open');
				assert.isFalse(await Ahafrog.AI.Coding.Bridge.openFileInApp(
					PathUtils.join(folder, 'notes', 'a.txt')), 'not an Office file');
				assert.equal(open.callCount, 1);

				// Over the local server, as the workbench asks: the token, and
				// never from a web page
				Zotero.Server.init();
				let url = 'http://127.0.0.1:' + Zotero.Server.port + '/ahafrog/coding/openFile';
				let post = headers => Zotero.HTTP.request('POST', url, {
					headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
					body: JSON.stringify({ path: docx }),
					errorDelayMax: 0,
					successCodes: false,
				});
				assert.equal((await post({})).status, 401);
				assert.equal((await post({ Authorization: 'Bearer wrong' })).status, 401);
				let ok = await post({ Authorization: 'Bearer ' + Ahafrog.LibraryMCP.getToken() });
				assert.equal(ok.status, 200);
				assert.isTrue(JSON.parse(ok.responseText).opened);
				assert.equal(open.callCount, 2);
			}
			finally {
				open.restore();
			}
		});

		it("hands the selected folder to a running workspace, and only then", async function () {
			await Ahafrog.AI.Coding.Bindings.set(collection.key, folder);
			let paper = PathUtils.join(folder, 'papers', 'Someone-2020-Paper');
			let follow = PathUtils.join(folder, '.ahafrog', 'follow.json');
			let status = sinon.stub(Ahafrog.AI.Coding.Server, 'getStatus').returns({ state: 'stopped' });
			try {
				assert.isFalse(await Ahafrog.AI.Coding.Bridge.follow(collection, paper));
				assert.isFalse(await IOUtils.exists(follow));

				status.returns({ state: 'running' });
				assert.isTrue(await Ahafrog.AI.Coding.Bridge.follow(collection, paper));
				assert.equal((await IOUtils.readJSON(follow)).path, paper);
				assert.isFalse(await Ahafrog.AI.Coding.Bridge.follow(collection, await getTempDirectory()),
					'a folder outside the workspace is not its to show');
			}
			finally {
				status.restore();
			}
		});
	});

	describe("Server", function () {
		it("resolves server script from AHAFROG_CODING_SERVER env when pref unset", async function () {
			let tmp = await getTempDirectory();
			let script = PathUtils.join(tmp, 'code-server.sh');
			await IOUtils.writeUTF8(script, '#!/bin/bash\n');
			let hadPref = Zotero.Prefs.prefHasUserValue('ahafrog.codingServer');
			let origPref = hadPref ? Zotero.Prefs.get('ahafrog.codingServer') : null;
			let origEnv = Services.env.get('AHAFROG_CODING_SERVER');
			Zotero.Prefs.clear('ahafrog.codingServer');
			Services.env.set('AHAFROG_CODING_SERVER', script);
			try {
				assert.equal(Ahafrog.AI.Coding.Server.getServerScriptPath(), script);
			}
			finally {
				Services.env.set('AHAFROG_CODING_SERVER', origEnv || '');
				if (hadPref) {
					Zotero.Prefs.set('ahafrog.codingServer', origPref);
				}
			}
		});

		// The app people run is a copy in /Applications, with no repo above
		// it: Coding stopped with "coding server not configured (pref
		// ahafrog.codingServer)" until the pref was set by hand. A build made
		// from a checkout now records it (dist/app/build.sh)
		it("finds the shell through the checkout a build recorded", async function () {
			let checkout = await getTempDirectory();
			let scripts = PathUtils.join(checkout, 'features', 'experiment', 'coding', 'shell', 'scripts');
			await IOUtils.makeDirectory(scripts, { createAncestors: true });
			let name = Zotero.isWin ? 'code-server.bat' : 'code-server.sh';
			let script = PathUtils.join(scripts, name);
			await IOUtils.writeUTF8(script, '#!/bin/bash\n');
			let hadPref = Zotero.Prefs.prefHasUserValue('ahafrog.codingServer');
			let origPref = hadPref ? Zotero.Prefs.get('ahafrog.codingServer') : null;
			let origEnv = Services.env.get('AHAFROG_CODING_SERVER');
			Zotero.Prefs.clear('ahafrog.codingServer');
			Services.env.set('AHAFROG_CODING_SERVER', '');
			Zotero.Prefs.set('ahafrog.coding.checkout', checkout);
			try {
				assert.equal(Ahafrog.AI.Coding.Server.getServerScriptPath(), script);
			}
			finally {
				Zotero.Prefs.clear('ahafrog.coding.checkout');
				Services.env.set('AHAFROG_CODING_SERVER', origEnv || '');
				if (hadPref) {
					Zotero.Prefs.set('ahafrog.codingServer', origPref);
				}
			}
		});

		// A packaged build carries the workbench in Contents/Resources/coding
		// (dist/app/scripts/stage_coding) and runs it on Studio's Node
		async function packagedLayout() {
			let resources = await getTempDirectory();
			let shell = PathUtils.join(resources, 'coding', 'shell');
			await IOUtils.makeDirectory(PathUtils.join(shell, 'scripts'), { createAncestors: true });
			let platform = Zotero.isWin ? 'win32' : (Zotero.isMac ? 'darwin' : 'linux');
			let arch = Services.sysinfo.getProperty('arch') === 'aarch64' ? 'arm64' : 'x64';
			let node = PathUtils.join(resources, 'studio', 'node', `${platform}-${arch}`, Zotero.isWin ? 'node.exe' : 'node');
			await IOUtils.makeDirectory(PathUtils.parent(node), { createAncestors: true });
			await IOUtils.writeUTF8(node, '');
			return { resources, shell, node };
		}

		it("prefers a checkout to the copy a packaged build carries, and falls back to that copy", async function () {
			let Launch = Ahafrog.AI.Coding.Launch;
			let { shell } = await packagedLayout();
			let name = Zotero.isWin ? 'code-server.bat' : 'code-server.sh';
			await IOUtils.writeUTF8(PathUtils.join(shell, 'scripts', name), '#!/bin/bash\n');
			await IOUtils.writeUTF8(PathUtils.join(shell, 'scripts', 'only-in-the-app.sh'), '#!/bin/bash\n');
			let stub = sinon.stub(Launch, 'bundledShell').returns(shell);
			try {
				// The tests run from a checkout: it wins
				let found = Launch.shellScript(name);
				assert.ok(found);
				assert.notEqual(found, PathUtils.join(shell, 'scripts', name), 'a checkout is what the developer is changing');
				// Something the checkout does not have comes from the app's copy
				assert.equal(Launch.shellScript('only-in-the-app.sh'), PathUtils.join(shell, 'scripts', 'only-in-the-app.sh'));
			}
			finally {
				stub.restore();
			}
		});

		it("runs the packaged copy on Studio's Node, and only that copy", async function () {
			let Server = Ahafrog.AI.Coding.Server;
			let { shell, node } = await packagedLayout();
			let stub = sinon.stub(Ahafrog.AI.Coding.Launch, 'bundledShell').returns(shell);
			try {
				assert.equal(Server._bundledNode(shell), node);
				assert.equal(await Server._resolveNode(shell), node, 'chosen before nvm or PATH');
				assert.isNull(Server._bundledNode(await getTempDirectory()), 'a checkout keeps its own Node');
			}
			finally {
				stub.restore();
			}
		});

		it("finds the shell in whichever folder the user points at", async function () {
			let Server = Ahafrog.AI.Coding.Server;
			let checkout = await getTempDirectory();
			let shell = PathUtils.join(checkout, 'features', 'experiment', 'coding', 'shell');
			let scripts = PathUtils.join(shell, 'scripts');
			await IOUtils.makeDirectory(scripts, { createAncestors: true });
			let script = PathUtils.join(scripts, Zotero.isWin ? 'code-server.bat' : 'code-server.sh');
			await IOUtils.writeUTF8(script, '#!/bin/bash\n');
			assert.equal(await Server.scriptIn(checkout), script, 'the checkout');
			assert.equal(await Server.scriptIn(shell), script, 'the coding shell');
			assert.equal(await Server.scriptIn(scripts), script, 'its scripts folder');
			assert.isNull(await Server.scriptIn(await getTempDirectory()), 'somewhere else');
		});

		it("says by code, not by pref name, that the shell is missing or moved", async function () {
			let Server = Ahafrog.AI.Coding.Server;
			let stub = sinon.stub(Server, 'getServerScriptPath').returns(null);
			try {
				let error = await Server._spawnReal({ workspacePath: await getTempDirectory() })
					.then(() => null, e => e);
				assert.equal(error?.code, 'coding-shell-missing');

				stub.returns('/no/such/place/code-server.sh');
				error = await Server._spawnReal({ workspacePath: await getTempDirectory() })
					.then(() => null, e => e);
				assert.equal(error?.code, 'coding-shell-moved');
				assert.equal(error.script, '/no/such/place/code-server.sh');
			}
			finally {
				stub.restore();
			}
		});
	});

	describe("the error page", function () {
		var win;

		before(async function () {
			win = await loadZoteroPane();
		});

		after(function () {
			win.close();
		});

		// The page as a tab draws it, without a server
		function page() {
			let doc = win.document;
			let wrap = doc.createElement('div');
			let fallback = doc.createElement('div');
			wrap.appendChild(fallback);
			doc.documentElement.appendChild(wrap);
			let instance = Object.create(Ahafrog.Coding._Instance.prototype);
			Object.assign(instance, {
				_window: win,
				_fallback: fallback,
				_workbenchWrap: wrap,
				workspacePath: '/tmp/project',
				reloadWorkbench: sinon.stub().resolves(),
				locateShell: sinon.stub().resolves(true),
			});
			return { instance, fallback, wrap };
		}

		async function text(node) {
			await win.document.l10n.translateFragment(node);
			return node.textContent;
		}

		it("says in words what is wrong when the shell is missing, and offers to locate it", async function () {
			let { instance, fallback, wrap } = page();
			let error = new Error('Ahafrog coding server not configured (pref ahafrog.codingServer)');
			error.code = 'coding-shell-missing';
			instance._showFallback(error.message, error);
			let shown = await text(fallback);
			assert.notInclude(shown, 'ahafrog.codingServer', 'no pref name');
			assert.notInclude(shown, 'not configured');
			assert.include(shown, Zotero.ftl.formatValueSync('coding-fallback-retry-hint'), 'what Start again does');

			let locate = fallback.querySelector('.coding-fallback-locate');
			assert.ok(locate, 'a way to point at the shell');
			locate.click();
			await Zotero.Promise.delay(50);
			assert.isTrue(instance.locateShell.calledOnce);
			assert.isTrue(instance.reloadWorkbench.calledOnce, 'and then it starts the server');
			wrap.remove();
		});

		it("starts the server again from 重新启动", async function () {
			let { instance, fallback, wrap } = page();
			instance._showFallback('The workbench did not render');
			assert.isNull(fallback.querySelector('.coding-fallback-locate'), 'nothing to locate here');
			let retry = [...fallback.querySelectorAll('button')]
				.find(b => b.getAttribute('data-l10n-id') == 'coding-fallback-retry');
			retry.click();
			await Zotero.Promise.delay(50);
			assert.isTrue(instance.reloadWorkbench.calledOnce);
			wrap.remove();
		});
	});

	describe("RunImport", function () {
		it("should attach run JSON under the collection", async function () {
			let collection = await createDataObject('collection');
			let run = {
				version: 1,
				runId: 'run-test-1',
				threadId: 'thread-1',
				projectCollectionKey: collection.key,
				goal: 'Reproduce figure 1',
				status: 'done',
				startedAt: new Date().toISOString(),
				endedAt: new Date().toISOString(),
				events: [{
					id: 'e1',
					at: new Date().toISOString(),
					type: 'user',
					summary: 'Reproduce figure 1'
				}]
			};
			let { attachmentKey } = await Ahafrog.AI.Coding.RunImport.importRun({
				collectionKey: collection.key,
				run
			});
			let att = Zotero.Items.getByLibraryAndKey(collection.libraryID, attachmentKey);
			assert.ok(att);
			assert.ok(att.isAttachment());
			assert.include(att.getCollections(), collection.id);
		});
	});

	describe("LearnBridge", function () {
		describe("#formatPagesWithMarkers()", function () {
			it("should insert [[page N]] markers per page", function () {
				let out = Ahafrog.AI.Coding.LearnBridge.formatPagesWithMarkers(
					[{ number: 1, text: "alpha" }, { number: 2, text: "beta" }],
					10000
				);
				assert.include(out, "[[page 1]]\nalpha");
				assert.include(out, "[[page 2]]\nbeta");
			});

			it("should skip empty pages and respect the char cap", function () {
				let long = "x".repeat(50);
				let out = Ahafrog.AI.Coding.LearnBridge.formatPagesWithMarkers(
					[{ number: 1, text: "" }, { number: 2, text: long }, { number: 3, text: long }],
					80
				);
				assert.include(out, "[[page 2]]");
				assert.isAtMost(out.length, 80);
				assert.notInclude(out, "[[page 1]]");
			});
		});

		describe("#getCollectionFulltext()", function () {
			it("should reject an unknown collection", async function () {
				let e = await getPromiseError(
					Ahafrog.AI.Coding.LearnBridge.getCollectionFulltext({ collectionKey: 'ZZZZ9999' })
				);
				assert.ok(e);
			});

			it("should return empty items for a collection without PDFs", async function () {
				let collection = await createDataObject('collection');
				await createDataObject('item', { collections: [collection.id] });
				let result = await Ahafrog.AI.Coding.LearnBridge.getCollectionFulltext({
					collectionKey: collection.key
				});
				assert.lengthOf(result.items, 0);
			});
		});

		describe("#importNote()", function () {
			it("should create a standalone note filed in the collection", async function () {
				let collection = await createDataObject('collection');
				let { noteKey } = await Ahafrog.AI.Coding.LearnBridge.importNote({
					collectionKey: collection.key,
					title: 'Learn: data pipeline',
					html: '<p>step one</p>'
				});
				let note = Zotero.Items.getByLibraryAndKey(collection.libraryID, noteKey);
				assert.ok(note);
				assert.isTrue(note.isNote());
				assert.include(note.getCollections(), collection.id);
				assert.include(note.getNote(), 'Learn: data pipeline');
				assert.include(note.getNote(), 'step one');
			});

			it("should create a child note when parentItemKey is a regular item", async function () {
				let collection = await createDataObject('collection');
				let parent = await createDataObject('item', { collections: [collection.id] });
				let { noteKey } = await Ahafrog.AI.Coding.LearnBridge.importNote({
					collectionKey: collection.key,
					parentItemKey: parent.key,
					title: 'Learn: loss',
					html: '<p>eq 5</p>'
				});
				let note = Zotero.Items.getByLibraryAndKey(collection.libraryID, noteKey);
				assert.equal(note.parentItemID, parent.id);
			});

			it("should reject missing fields", async function () {
				let e = await getPromiseError(
					Ahafrog.AI.Coding.LearnBridge.importNote({ collectionKey: 'X' })
				);
				assert.ok(e);
			});
		});

		describe("#navigateReader()", function () {
			it("should reject a missing itemKey", async function () {
				let e = await getPromiseError(Ahafrog.AI.Coding.LearnBridge.navigateReader({}));
				assert.ok(e);
			});

			it("should reject an item without PDF attachment", async function () {
				let item = await createDataObject('item');
				let e = await getPromiseError(
					Ahafrog.AI.Coding.LearnBridge.navigateReader({ itemKey: item.key })
				);
				assert.ok(e);
			});
		});

		describe("HTTP endpoints", function () {
			let serverPath;

			before(function () {
				// Start it if nothing else has: Zotero.Server.port throws
				// "Server not initialized" otherwise, and this suite passed only
				// when some earlier suite happened to bring the server up. init()
				// is a no-op when it is already listening.
				Zotero.Server.init();
				serverPath = 'http://127.0.0.1:' + Zotero.Server.port;
			});

			async function post(endpoint, body) {
				return Zotero.HTTP.request('POST', serverPath + endpoint, {
					headers: {
						'Content-Type': 'application/json',
						'Zotero-Allowed-Request': '1'
					},
					body: JSON.stringify(body),
					errorDelayMax: 0,
					successCodes: false
				});
			}

			it("/ahafrog/coding/fulltext should 400 without collectionKey", async function () {
				let xhr = await post('/ahafrog/coding/fulltext', {});
				assert.equal(xhr.status, 400);
			});

			it("/ahafrog/coding/importNote should create a note over HTTP", async function () {
				let collection = await createDataObject('collection');
				let xhr = await post('/ahafrog/coding/importNote', {
					collectionKey: collection.key,
					title: 'Learn: http',
					html: '<p>via http</p>'
				});
				assert.equal(xhr.status, 200);
				let { noteKey } = JSON.parse(xhr.responseText);
				assert.ok(Zotero.Items.getByLibraryAndKey(collection.libraryID, noteKey));
			});

			it("/ahafrog/coding/navigateReader should 400 without itemKey", async function () {
				let xhr = await post('/ahafrog/coding/navigateReader', {});
				assert.equal(xhr.status, 400);
			});
		});
	});

	describe("ResolveContext", function () {
		it("should prefer a selected tree collection", async function () {
			let a = await createDataObject('collection', { name: 'Tree A' });
			let b = await createDataObject('collection', { name: 'Tree B' });
			let item = await createDataObject('item', { collections: [b.id] });
			let ctx = Ahafrog.AI.Coding.ResolveContext.resolve({
				selectedCollections: [a],
				item,
				pickedCollectionKey: b.key
			});
			assert.equal(ctx.collection.key, a.key);
			assert.equal(ctx.source, 'tree');
			assert.isFalse(ctx.needsPick);
		});

		it("should resolve a single item collection when tree is empty", async function () {
			let c = await createDataObject('collection', { name: 'Only' });
			let item = await createDataObject('item', { collections: [c.id] });
			let ctx = Ahafrog.AI.Coding.ResolveContext.resolve({
				selectedCollections: [],
				item
			});
			assert.equal(ctx.collection.key, c.key);
			assert.equal(ctx.source, 'item');
			assert.isFalse(ctx.needsPick);
		});

		it("should require a pick when an item is in multiple collections", async function () {
			let a = await createDataObject('collection', { name: 'A' });
			let b = await createDataObject('collection', { name: 'B' });
			let item = await createDataObject('item', { collections: [a.id, b.id] });
			let ctx = Ahafrog.AI.Coding.ResolveContext.resolve({
				selectedCollections: [],
				item
			});
			assert.isNull(ctx.collection);
			assert.isTrue(ctx.needsPick);
			assert.lengthOf(ctx.candidates, 2);
		});

		it("should honor pickedCollectionKey for multi-collection items", async function () {
			let a = await createDataObject('collection', { name: 'A' });
			let b = await createDataObject('collection', { name: 'B' });
			let item = await createDataObject('item', { collections: [a.id, b.id] });
			let ctx = Ahafrog.AI.Coding.ResolveContext.resolve({
				selectedCollections: [],
				item,
				pickedCollectionKey: b.key
			});
			assert.equal(ctx.collection.key, b.key);
			assert.equal(ctx.source, 'pick');
			assert.isFalse(ctx.needsPick);
		});
	});

	describe("Launch.resolveDevElectron", function () {
		// A shell checkout as code.sh leaves one. The three names differ on
		// purpose: each platform's launcher reads a different field of
		// product.json, and reading the wrong one has to fail here
		const PRODUCT = {
			nameLong: 'Long Name',
			nameShort: 'ShortName',
			applicationName: 'application-name'
		};

		/** What code.sh (or code.bat) would put Electron at, for PRODUCT */
		function expectedElectron(root) {
			let dir = PathUtils.join(root, '.build', 'electron');
			if (Zotero.isWin) {
				return PathUtils.join(dir, PRODUCT.nameShort + '.exe');
			}
			if (Zotero.isMac) {
				return PathUtils.join(dir, PRODUCT.nameLong + '.app',
					'Contents', 'MacOS', 'Electron');
			}
			return PathUtils.join(dir, PRODUCT.applicationName);
		}

		async function fakeShell({ product = PRODUCT, withElectron = true } = {}) {
			let root = PathUtils.join(await getTempDirectory(), 'shell');
			await IOUtils.makeDirectory(PathUtils.join(root, 'scripts'),
				{ createAncestors: true, ignoreExisting: true });
			await IOUtils.writeUTF8(PathUtils.join(root, 'scripts', 'code.sh'), '');
			if (product) {
				await IOUtils.writeJSON(PathUtils.join(root, 'product.json'), product);
			}
			if (withElectron) {
				let electron = expectedElectron(root);
				await IOUtils.makeDirectory(PathUtils.parent(electron),
					{ createAncestors: true, ignoreExisting: true });
				await IOUtils.writeUTF8(electron, '');
			}
			return root;
		}

		// This used to build a path under the profile's parent and skip when
		// it was not there, so it skipped everywhere and never ran. The bug
		// it was meant to catch -- the Electron name guessed as "Ahafrog"
		// rather than read from product.json -- lived behind that skip
		it("should name Electron the way product.json does", async function () {
			let root = await fakeShell();
			let resolved = Ahafrog.AI.Coding.Launch.resolveDevElectron(
				PathUtils.join(root, 'scripts', 'code.sh'));
			assert.ok(resolved, 'expected Electron beside code.sh');
			assert.equal(resolved.codingRoot, root);
			assert.equal(resolved.electron, expectedElectron(root));
		});

		it("should not guess a name when there is no product.json", async function () {
			let root = await fakeShell({ product: null });
			assert.isNull(Ahafrog.AI.Coding.Launch.resolveDevElectron(
				PathUtils.join(root, 'scripts', 'code.sh')));
		});

		it("should return null when Electron has not been fetched yet", async function () {
			let root = await fakeShell({ withElectron: false });
			assert.isNull(Ahafrog.AI.Coding.Launch.resolveDevElectron(
				PathUtils.join(root, 'scripts', 'code.sh')));
		});

		it("should return null for a non-script binary path", function () {
			assert.isNull(Ahafrog.AI.Coding.Launch.resolveDevElectron('/usr/bin/true'));
		});
	});

	describe("Launch.shellScript", function () {
		// The shell is not inside the packaged app, so a build has to find
		// the checkout it came from. This used to look only beside the
		// profile, which is the repo only for the dev profile; the app people
		// actually run keeps its profile under Application Support, so Coding
		// would not start there until someone set the pref by hand
		it("should find the shell this build came from", function () {
			let name = Zotero.isWin ? 'code.bat' : 'code.sh';
			let script = Ahafrog.AI.Coding.Launch.shellScript(name);
			assert.ok(script, 'expected to find a shell checkout');
			assert.ok(script.endsWith(name), script);
			assert.ok(Zotero.File.pathToFile(script).exists(), script);

			// What the walk is for, stated as the property it guarantees:
			// the checkout it found is one the application is running from.
			// scripts -> shell -> coding -> experiment -> features -> checkout
			let checkout = script;
			for (let i = 0; i < 6; i++) {
				checkout = PathUtils.parent(checkout);
			}
			let app = Services.dirsvc.get('GreD', Ci.nsIFile).path;
			assert.ok(app.startsWith(checkout + '/') || app === checkout,
				app + ' is not inside ' + checkout);
		});

		it("should answer for the server script too, from the same walk", function () {
			// server.js used to carry its own copy of this walk, and launch.js
			// had half of it. One function now, asked twice
			let script = Ahafrog.AI.Coding.Launch.shellScript(
				Zotero.isWin ? 'code-server.bat' : 'code-server.sh');
			assert.ok(script, 'expected a server script path');
			assert.ok(Zotero.File.pathToFile(script).exists(), script);
		});

		it("should return null for a script the shell does not have", function () {
			assert.isNull(Ahafrog.AI.Coding.Launch.shellScript('no-such-script.sh'));
		});
	});

	describe("Runs", function () {
		it("should list runs from .ahafrog/runs", async function () {
			let tmp = await getTempDirectory();
			let dir = PathUtils.join(tmp, '.ahafrog', 'runs');
			await IOUtils.makeDirectory(dir, { createAncestors: true });
			await IOUtils.writeUTF8(PathUtils.join(dir, 'r1.json'), JSON.stringify({
				version: 1,
				runId: 'r1',
				status: 'done',
				goal: 'test goal',
				startedAt: '2026-07-21T00:00:00.000Z',
				endedAt: '2026-07-21T00:01:00.000Z',
				events: [{ id: 'e1', at: '2026-07-21T00:00:01.000Z', type: 'user', summary: 'hi' }]
			}));
			let list = await Ahafrog.AI.Coding.Runs.list(tmp);
			assert.equal(list.length, 1);
			assert.equal(list[0].runId, 'r1');
			assert.equal(list[0].goal, 'test goal');
			let full = await Ahafrog.AI.Coding.Runs.read(tmp, 'r1');
			assert.equal(full.events.length, 1);
		});

		it("mirrors an agent run into the project's data folder", async function () {
			// data/ was the one folder of the seven every project is given that
			// nothing ever wrote to -- an empty directory promising a feature. An
			// agent run is the data this app produces, so it belongs on disk with
			// the papers and the notes, not only inside the database.
			let root = await getTempDirectory();
			await Ahafrog.Projects.setRoot(root);
			let collection = await createDataObject('collection', { name: 'Has Runs' });
			let folder = await Ahafrog.Projects.ensure(collection);
			try {
				await Ahafrog.AI.Coding.RunImport.importRun({
					collectionKey: collection.key,
					run: { version: 1, runId: 'mirrored', status: 'done', goal: 'g', events: [] }
				});

				let files = await IOUtils.getChildren(PathUtils.join(folder, 'data'));
				assert.lengthOf(files, 1, 'the run should reach the project folder');
				assert.include(PathUtils.filename(files[0]), 'mirrored');
				let written = JSON.parse(await Zotero.File.getContentsAsync(files[0]));
				assert.equal(written.runId, 'mirrored',
					'the file must be the run itself, not a stub');
			}
			finally {
				await Zotero.SyncedSettings.set(
					Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
				Zotero.Prefs.clear('ahafrog.workspaceRoot');
				await collection.eraseTx();
			}
		});

		it("should import selected done run via RunImport", async function () {
			let collection = await createDataObject('collection');
			let tmp = await getTempDirectory();
			let dir = PathUtils.join(tmp, '.ahafrog', 'runs');
			await IOUtils.makeDirectory(dir, { createAncestors: true });
			await IOUtils.writeUTF8(PathUtils.join(dir, 'r1.json'), JSON.stringify({
				version: 1,
				runId: 'r1',
				status: 'done',
				goal: 'g',
				startedAt: '2026-07-21T00:00:00.000Z',
				events: [],
			}));
			let run = await Ahafrog.AI.Coding.Runs.read(tmp, 'r1');
			let { attachmentKey } = await Ahafrog.AI.Coding.RunImport.importRun({
				collectionKey: collection.key,
				run,
			});
			assert.ok(attachmentKey);
		});
	});

	describe("Server", function () {
		afterEach(async function () {
			if (Ahafrog.AI.Coding.Server.stopAll) {
				await Ahafrog.AI.Coding.Server.stopAll();
			}
		});

		it("should buildWorkbenchURL append folder query", function () {
			let url = Ahafrog.AI.Coding.Server.buildWorkbenchURL(
				'http://127.0.0.1:9888/',
				'/tmp/ws'
			);
			assert.include(url, '127.0.0.1');
			assert.include(url, 'folder=');
			assert.include(decodeURIComponent(url), '/tmp/ws');
		});

		it("should buildWorkbenchURL rewrite localhost to 127.0.0.1", function () {
			let url = Ahafrog.AI.Coding.Server.buildWorkbenchURL(
				'http://localhost:57670/',
				'/tmp/ws'
			);
			assert.include(url, '127.0.0.1');
			assert.notInclude(url, 'localhost');
			assert.include(url, 'folder=');
		});

		it("should refcount start/release with injectable spawner", async function () {
			let kills = 0;
			let fakeProc = {
				kill: () => { kills++; },
				stdout: { addListener() {} },
				stderr: { addListener() {} },
			};
			let origSpawn = Ahafrog.AI.Coding.Server._spawnForTest;
			Ahafrog.AI.Coding.Server._spawnForTest = async () => {
				return {
					process: fakeProc,
					url: 'http://127.0.0.1:9888/',
					port: 9888,
				};
			};
			try {
				let a = await Ahafrog.AI.Coding.Server.start({ workspacePath: '/tmp/ws-a' });
				let b = await Ahafrog.AI.Coding.Server.start({ workspacePath: '/tmp/ws-a' });
				assert.equal(a.url, b.url);
				await Ahafrog.AI.Coding.Server.release('/tmp/ws-a');
				assert.equal(kills, 0);
				await Ahafrog.AI.Coding.Server.release('/tmp/ws-a');
				assert.equal(kills, 1);
				assert.equal(
					Ahafrog.AI.Coding.Server.getStatus('/tmp/ws-a').state,
					'stopped'
				);
			}
			finally {
				Ahafrog.AI.Coding.Server._spawnForTest = origSpawn;
			}
		});

		it("should build AI env from provider config", function () {
			let env = Ahafrog.AI.Coding.Server._buildAIEnv({
				ready: true,
				channel: 'custom',
				baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
				model: 'qwen3.7-plus',
				apiKey: 'sk-test',
			});
			assert.equal(env.AHAFROG_AI_BASE_URL, 'https://dashscope.aliyuncs.com/compatible-mode/v1');
			assert.equal(env.AHAFROG_AI_API_KEY, 'sk-test');
			assert.equal(env.AHAFROG_AI_MODEL, 'qwen3.7-plus');
			assert.equal(env.AHAFROG_EMBED, '1');
		});

		it("should omit AI env when provider not ready", function () {
			let env = Ahafrog.AI.Coding.Server._buildAIEnv({ ready: false, reason: 'no-key' });
			assert.notProperty(env, 'AHAFROG_AI_BASE_URL');
			assert.notProperty(env, 'AHAFROG_AI_API_KEY');
			assert.equal(env.AHAFROG_EMBED, '1');
			let envNull = Ahafrog.AI.Coding.Server._buildAIEnv(null);
			assert.equal(envNull.AHAFROG_EMBED, '1');
		});

		it("should not lose a Web UI line that arrives after quiet poll intervals", async function () {
			// Subprocess pipe semantics: each readString() call joins a FIFO of
			// pending readers and the oldest one receives the next chunk. An
			// implementation that races readString() against a timer and then
			// abandons the loser leaves orphaned readers that swallow the chunk.
			function makePipe() {
				let readers = [];
				return {
					readString() {
						return new Promise((resolve) => {
							readers.push(resolve);
						});
					},
					deliver(chunk) {
						let r = readers.shift();
						if (r) {
							r(chunk);
						}
					},
				};
			}
			let stdout = makePipe();
			let stderr = makePipe();
			let killed = false;
			let proc = { stdout, stderr, kill: () => { killed = true; } };

			let promise = Ahafrog.AI.Coding.Server._waitForWebUI(proc, 3000);
			// Stay quiet across several poll intervals so a racy reader
			// accumulates abandoned readString() promises
			await Zotero.Promise.delay(700);
			stdout.deliver('Web UI available at http://127.0.0.1:9877\n');
			let url = await promise;
			assert.equal(url, 'http://127.0.0.1:9877');
			assert.isFalse(killed);
		});
	});
});
