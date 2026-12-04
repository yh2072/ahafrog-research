"use strict";
// Studio's surface is the vendored design workspace: a local daemon plus a
// remote <browser>. The failure worth catching is not "throws" -- it is the tab
// that opens, reports itself fine, and shows a white rectangle. The Coding tab
// hit exactly that twice.

describe("Ahafrog.Studio.Tab", function () {
	var win;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
		Ahafrog.Studio.Daemon._spawnForTest = null;
	});

	afterEach(function () {
		Ahafrog.Studio.Daemon._spawnForTest = null;
		for (let i = 1; i < 50; i++) {
			Ahafrog.Studio.Tab.get(i)?.close();
		}
		// A test that failed mid-way leaves the daemon holding its data
		// directory, and the next run cannot start
		Ahafrog.Studio.Daemon.forceRelease();
	});

	describe("finding the workspace", function () {
		it("reports unavailable rather than throwing when open-design is absent", function () {
			// open-design/ is gitignored, so a checkout without it is the normal
			// case. Studio must degrade, not break the tab bar.
			assert.isFunction(Ahafrog.Studio.Daemon.isAvailable);
			assert.doesNotThrow(() => Ahafrog.Studio.Daemon.isAvailable());
		});

		it("opens nothing when the workspace is not installed", async function () {
			if (Ahafrog.Studio.Daemon.isAvailable()) {
				this.skip();
				return;
			}
			assert.isNull(await Ahafrog.Studio.Tab.open({ window: win }));
		});
	});

	describe("the tab", function () {
		// A stand-in daemon: the point here is the tab, not the subprocess
		var fakeDaemon = function (url) {
			Ahafrog.Studio.Daemon._spawnForTest = async () => ({
				process: { kill() {} },
				url,
				port: Number(new URL(url).port)
			});
		};

		it("loads the daemon's URL into a remote browser", async function () {
			this.timeout(30000);
			fakeDaemon('http://127.0.0.1:7399/');
			let instance = await Ahafrog.Studio.Tab.open({ window: win });
			assert.isOk(instance, 'no instance was created');
			assert.isOk(instance.tabID, 'no tab was added');
			assert.equal(instance.url, 'http://127.0.0.1:7399/');

			let browser = instance._browser;
			assert.isOk(browser, 'the tab has no browser at all -- it would be blank');
			assert.equal(browser.getAttribute('remote'), 'true',
				'the workspace must run out of process');
			// Reusing a content process that already booted this origin is what
			// gave the Coding tab a white screen
			assert.isOk(browser.getAttribute('usercontextid'),
				'no user context: the process could be reused');
			// Gecko consumes and clears remoteType once the browser is bound, so
			// read what it settled on rather than the attribute we set
			let actual = browser.remoteType || browser.getAttribute('remoteType');
			assert.isOk(actual, 'the browser has no remote type at all');
			assert.include(String(actual), 'webIsolated=',
				'a shared remote type defeats the point of the fresh context');
			instance.close();
		});

		it("keeps the workspace painting while its tab is selected", async function () {
			this.timeout(30000);
			// An inactive remote browser throttles rAF and can stay blank after
			// the DOM is up; this is the flag that stops that
			fakeDaemon('http://127.0.0.1:7399/');
			let instance = await Ahafrog.Studio.Tab.open({ window: win });
			assert.isTrue(instance._browser.docShellIsActive,
				'the selected tab must have an active docShell or it may never paint');
			instance.close();
		});

		it("focuses the open tab instead of starting a second workspace", async function () {
			this.timeout(30000);
			fakeDaemon('http://127.0.0.1:7399/');
			let first = await Ahafrog.Studio.Tab.open({ window: win });
			let second = await Ahafrog.Studio.Tab.open({ window: win });
			assert.equal(second.instanceID, first.instanceID,
				'a second daemon would fight the first over its data directory');
			first.close();
		});

		it("says why it failed rather than leaving the tab blank", async function () {
			this.timeout(30000);
			Ahafrog.Studio.Daemon._spawnForTest = async () => {
				throw new Error('daemon refused to start');
			};
			let instance = await Ahafrog.Studio.Tab.open({ window: win });
			assert.isOk(instance, 'the tab should still exist');
			assert.isNull(instance._browser, 'no browser should have been created');
			assert.include(instance.lastError, 'daemon refused to start');
			assert.include(instance._status.textContent, 'daemon refused to start',
				'the reason has to be on screen, not only in the log');
			instance.close();
		});
	});

	describe("the daemon's lifetime", function () {
		it("stops when the last tab lets go", async function () {
			this.timeout(30000);
			let killed = 0;
			Ahafrog.Studio.Daemon._spawnForTest = async () => ({
				process: { kill() { killed++; } },
				url: 'http://127.0.0.1:7399/',
				port: 7399
			});
			let instance = await Ahafrog.Studio.Tab.open({ window: win });
			instance.close();
			assert.equal(killed, 1, 'the daemon outlived its last tab');
		});
	});

	describe("reading the daemon's output", function () {
		it("resolves on the line the daemon prints when listening", async function () {
			// Reading for the URL rather than polling the port: a port that
			// answers before the routes are mounted gives a 404 that looks like
			// a white screen
			let chunks = ['[od] starting\n', '[od] listening on http://127.0.0.1:7391\n'];
			let proc = {
				stdout: { readString: async () => chunks.shift() || '' },
				kill() {}
			};
			let url = await Ahafrog.Studio.Daemon._readURLForTest(proc);
			assert.equal(url, 'http://127.0.0.1:7391');
		});

		it("rejects when the daemon exits before saying anything", async function () {
			let proc = { stdout: { readString: async () => '' }, kill() {} };
			let err = null;
			await Ahafrog.Studio.Daemon._readURLForTest(proc).catch(e => (err = e));
			assert.isOk(err, 'a daemon that dies silently must not hang the tab');
			assert.include(String(err.message), 'exited before it was ready');
		});

		it("rewrites localhost to 127.0.0.1", async function () {
			// The remote type is derived from the host, and localhost vs
			// 127.0.0.1 are different origins to Fission
			let chunks = ['listening on http://localhost:7391\n'];
			let proc = {
				stdout: { readString: async () => chunks.shift() || '' },
				kill() {}
			};
			assert.equal(await Ahafrog.Studio.Daemon._readURLForTest(proc),
				'http://127.0.0.1:7391');
		});
	});
});

// The only check that proves the embed works: a real daemon, a real tab, and a
// document that is not blank. Everything above this uses a stand-in, which can
// only show that the wiring is shaped correctly.
describe("Studio against the real daemon", function () {
	var win;

	before(async function () {
		if (!Ahafrog.Studio.Daemon.findCLI()) {
			this.skip();
			return;
		}
		win = await loadZoteroPane();
	});

	after(function () {
		win?.close();
	});

	it("opens a tab showing the workspace, not a white rectangle", async function () {
		this.timeout(180000);
		let instance = await Ahafrog.Studio.Tab.open({ window: win });
		assert.isOk(instance, 'Studio did not open');
		assert.isNull(instance.lastError, 'the daemon failed: ' + instance.lastError);
		assert.isOk(instance._browser, 'no browser -- the tab would be blank');
		assert.match(instance.url, /^http:\/\/127\.0\.0\.1:\d+/,
			'the daemon reported no usable URL');

		// The browser is out of process, so contentDocument is null from here --
		// reading it and finding nothing says nothing about the page. The window
		// global is what the parent can actually ask.
		let deadline = Date.now() + 120000;
		let title = '';
		let loaded = false;
		while (Date.now() < deadline) {
			try {
				let wg = instance._browser.browsingContext?.currentWindowGlobal;
				if (wg) {
					title = wg.documentTitle || '';
					// documentURI moves off about:blank once the real load commits
					let uri = wg.documentURI?.spec || '';
					if (title && !uri.startsWith('about:')) {
						loaded = true;
						break;
					}
				}
			}
			catch (e) {}
			await Zotero.Promise.delay(500);
		}

		let diag = {
			url: instance.url,
			currentURI: instance._browser.currentURI?.spec,
			docShellActive: instance._browser.docShellIsActive,
			title
		};
		assert.isTrue(loaded,
			'the workspace never committed a load -- ' + JSON.stringify(diag));
		// The daemon serves the rebranded UI; an empty or stock title would mean
		// we are looking at something other than the workspace
		assert.equal(title, 'AhaFrog Research',
			'the tab is showing something else -- ' + JSON.stringify(diag));

		instance.close();
	});
});

// The fourth surface joining the network. Same shape as the Coding edge: a
// read-only view that cannot start anything, so a sidebar can never spawn a
// workspace process just by being rendered.
describe("Studio as a source the notebook can read", function () {
	afterEach(function () {
		Ahafrog.Studio.Daemon._spawnForTest = null;
	});

	it("says 'not looked' rather than 'none' when the workspace is off", async function () {
		// null, not [] -- an empty list would read as "you have no designs",
		// which is a different statement from "Studio is not running"
		assert.isNull(Ahafrog.Studio.Daemon.currentSession(),
			'a session is somehow already open');
		assert.isNull(await Ahafrog.Studio.Projects.list());
		assert.isNull(await Ahafrog.AI.Notebook.designProjects());
	});

	it("never starts the workspace just to answer", async function () {
		let spawned = 0;
		Ahafrog.Studio.Daemon._spawnForTest = async () => {
			spawned++;
			return { process: { kill() {} }, url: 'http://127.0.0.1:7399/', port: 7399 };
		};
		await Ahafrog.AI.Notebook.designProjects();
		assert.equal(spawned, 0,
			'rendering a pane must not spawn a workspace process');
	});

	it("reads the projects from a running workspace", async function () {
		this.timeout(180000);
		if (!Ahafrog.Studio.Daemon.findCLI()) {
			this.skip();
			return;
		}
		// A real daemon, because the shape of /api/projects is the contract here
		// and a stub would only be asserting my own guess about it
		await Ahafrog.Studio.Daemon.acquire();
		try {
			let projects = await Ahafrog.AI.Notebook.designProjects();
			assert.isArray(projects, 'a running workspace must answer with a list -- '
				+ 'url=' + Ahafrog.Studio.Daemon.currentSession()?.url
				+ ' lastError=' + Ahafrog.Studio.Projects.lastError);
			if (projects.length) {
				assert.isOk(projects[0].id, 'a project with no id is not addressable');
				assert.property(projects[0], 'name');
			}
		}
		finally {
			Ahafrog.Studio.Daemon.forceRelease();
		}
	});
});

// What ships is built from features/produce/studio/workspace, not copied as
// the source tree. These pin the layout the packer has to produce, because
// the daemon derives every resource path from its own location: get the shape
// wrong and Studio starts, then serves 404, which is worse than being absent.
describe("the packed Studio layout", function () {
	var read = async function (rel) {
		let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
		return Zotero.File.getContentsAsync(PathUtils.join(root, ...rel.split('/')));
	};

	it("prefers a packed Studio over a working tree beside it", async function () {
		let src = await read('features/produce/studio/bridge/daemon.js');
		let studioAt = src.indexOf("'studio'");
		let treeAt = src.indexOf("'features/produce/studio/workspace'");
		assert.isAbove(studioAt, -1, 'the packed layout is not searched at all');
		assert.isBelow(studioAt, treeAt,
			'a stale working tree would win over the Studio the app shipped with');
	});

	it("packs the paths the daemon actually resolves", async function () {
		// server.ts builds STATIC_DIR and the resource dirs off PROJECT_ROOT,
		// which comes from the daemon's own __dirname -- so the packer cannot
		// choose its own layout
		let packer = await read('tooling/scripts/pack-studio.mjs');
		for (let needed of ['apps/daemon', 'apps', 'web', 'skills', 'design-systems']) {
			assert.include(packer, needed,
				`the packer never places ${needed}, which the daemon reads by name`);
		}
	});

	it("carries the licence with the code", async function () {
		// Apache-2.0 §4: this copy is the one that reaches users, and the tree it
		// was built from does not travel with it
		let packer = await read('tooling/scripts/pack-studio.mjs');
		assert.include(packer, 'LICENSE');
	});

	it("refuses to pack an unbuilt tree", async function () {
		let packer = await read('tooling/scripts/pack-studio.mjs');
		assert.include(packer, 'must(', 'nothing checks that the build exists');
		assert.include(packer, 'serves 404',
			'the failure this guards against should be stated where it is guarded');
	});
});

// Studio ships its own node. Not a convenience: the daemon loads nine native
// modules compiled against one ABI, and a user's own node is whatever they
// happen to have. A mismatch starts and then crashes, so "it launched" is not
// evidence of anything.
describe("the node Studio runs on", function () {
	var read = async function (rel) {
		let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
		return Zotero.File.getContentsAsync(PathUtils.join(root, ...rel.split('/')));
	};

	it("prefers the shipped runtime over whatever is on PATH", async function () {
		let src = await read('features/produce/studio/bridge/daemon.js');
		let ours = src.indexOf('this.findNode()');
		let path = src.indexOf('pathSearch');
		assert.isAbove(ours, -1, 'nothing looks for a shipped runtime');
		assert.isBelow(ours, path,
			'PATH would win, which is the ABI mismatch this exists to avoid');
	});

	it("looks where the packer puts it", async function () {
		let src = await read('features/produce/studio/bridge/daemon.js');
		let packer = await read('tooling/scripts/pack-studio.mjs');
		// Both sides have to agree on <studio>/node/<platform>-<arch>/node, and
		// a disagreement is silent: Studio just falls back to PATH
		assert.include(src, "'node', dir, name",
			'the runtime lookup no longer joins node/<dir>/<name>');
		assert.include(packer, "join(OUT, 'node',",
			'the packer no longer writes node/<platform>-<arch>/');
	});

	it("copies the node it built the native modules with", async function () {
		// Downloading a fresh binary would reintroduce the mismatch
		let packer = await read('tooling/scripts/pack-studio.mjs');
		assert.include(packer, 'process.execPath',
			'the packed runtime must be the one that just compiled the addons');
		assert.notInclude(packer, 'nodejs.org',
			'a downloaded runtime is not the one the addons were built against');
	});

	it("says a pack is platform-specific rather than implying otherwise", async function () {
		let packer = await read('tooling/scripts/pack-studio.mjs');
		assert.include(packer, 'only serves that platform');
	});
});

// The return edge. Everything Studio makes stays inside its own data directory
// until something brings it out; this is what makes a design searchable,
// citable and syncable like anything else in the library.
describe("keeping a Studio design in the library", function () {
	afterEach(function () {
		Ahafrog.Studio.Daemon._spawnForTest = null;
	});

	it("says nothing rather than lying when the workspace is off", async function () {
		assert.isNull(await Ahafrog.Studio.Import.files('any-project'));
		let collection = await createDataObject('collection');
		assert.isNull(await Ahafrog.AI.Notebook.keepDesign(collection.id, 'any-project'));
	});

	it("finds kept designs by tag, not by filename", async function () {
		// Filenames are index.html for nearly every project; the tag is what
		// actually identifies one
		let collection = await createDataObject('collection');
		assert.lengthOf(await Ahafrog.AI.Notebook.designs(collection.id), 0);

		let attachment = await importFileAttachment('test.html');
		attachment.addTag(Ahafrog.Studio.Import.TAG, 1);
		attachment.setField('title', 'anything at all');
		await attachment.saveTx();
		await Zotero.DB.executeTransaction(async () => {
			await collection.addItems([attachment.id]);
		});

		let designs = await Ahafrog.AI.Notebook.designs(collection.id);
		assert.lengthOf(designs, 1, 'a tagged design was not found');
		assert.equal(designs[0].id, attachment.id);
	});

	it("does not show another collection's designs", async function () {
		let mine = await createDataObject('collection');
		let theirs = await createDataObject('collection');
		let attachment = await importFileAttachment('test.html');
		attachment.addTag(Ahafrog.Studio.Import.TAG, 1);
		await attachment.saveTx();
		await Zotero.DB.executeTransaction(async () => {
			await theirs.addItems([attachment.id]);
		});
		assert.lengthOf(await Ahafrog.AI.Notebook.designs(mine.id), 0);
	});

	it("imports a real project's entry file", async function () {
		this.timeout(180000);
		if (!Ahafrog.Studio.Daemon.findCLI()) {
			this.skip();
			return;
		}
		// A real daemon: /api/projects/:id/files is the contract, and a stub
		// would only assert my own reading of it
		await Ahafrog.Studio.Daemon.acquire();
		try {
			let projects = await Ahafrog.Studio.Projects.list();
			let done = (projects || []).find(p => p.status?.value === 'succeeded');
			if (!done) {
				this.skip();
				return;
			}
			let files = await Ahafrog.Studio.Import.files(done.id);
			assert.isArray(files, 'the workspace listed no files at all');
			if (!files.length) {
				this.skip();
				return;
			}
			assert.isOk(files[0].localPath,
				'a file with no local path cannot be imported without a download');

			let collection = await createDataObject('collection');
			let item = await Ahafrog.AI.Notebook.keepDesign(collection.id, done.id);
			assert.isOk(item, 'the design did not import');
			assert.isTrue(item.isAttachment());
			assert.isTrue(item.hasTag(Ahafrog.Studio.Import.TAG));
			assert.include(collection.getChildItems(true), item.id,
				'the design must land in the collection asked for');
			// The point of importing rather than linking: the bytes are ours now
			let path = await item.getFilePathAsync();
			assert.isOk(path, 'the attachment has no file');
			assert.isTrue(await IOUtils.exists(path),
				'the imported design has no bytes on disk');

			assert.lengthOf(await Ahafrog.AI.Notebook.designs(collection.id), 1);
		}
		finally {
			Ahafrog.Studio.Daemon.forceRelease();
		}
	});
});

// Item grounding: what the old item-scoped Studio did, carried onto this
// surface. Without it, replacing that surface would have deleted the only
// reason a design tool belongs inside a reference manager.
describe("opening Studio on a library item", function () {
	var win;

	before(async function () {
		if (!Ahafrog.Studio.Daemon.findCLI()) {
			this.skip();
			return;
		}
		win = await loadZoteroPane();
	});

	after(function () {
		win?.close();
	});

	it("keys the project off the item, so reopening returns to the work", async function () {
		let a = await createDataObject('item', { itemType: 'journalArticle' });
		let b = await createDataObject('item', { itemType: 'journalArticle' });
		let idA = Ahafrog.Studio.Grounding.projectIDFor(a);
		assert.equal(Ahafrog.Studio.Grounding.projectIDFor(a), idA,
			'the same item must map to the same project every time');
		assert.notEqual(Ahafrog.Studio.Grounding.projectIDFor(b), idA,
			'two items must not share one project');
		assert.match(idA, /^zotero-\d+-[a-z0-9]+$/,
			'the id must be safe for the daemon and recognisable in the workspace');
	});

	it("sends what the paper is, not its full text", function () {
		let item = new Zotero.Item('journalArticle');
		item.setField('title', 'A Study of Things');
		item.setField('abstractNote', 'We studied things.');
		item.setField('DOI', '10.1234/x');
		let brief = Ahafrog.Studio.Grounding.briefFor(item);
		assert.include(brief, 'A Study of Things');
		assert.include(brief, 'We studied things.');
		assert.include(brief, '10.1234/x');
		// The full text would ride along in every prompt for the whole session
		assert.isBelow(brief.length, 4000,
			'the brief is meant to be metadata and abstract, nothing heavier');
	});

	it("creates the project on a running workspace and reuses it", async function () {
		this.timeout(180000);
		let item = await createDataObject('item', { itemType: 'journalArticle' });
		item.setField('title', 'Grounding test paper');
		item.setField('abstractNote', 'An abstract for the design brief.');
		await item.saveTx();

		await Ahafrog.Studio.Daemon.acquire();
		try {
			let first = await Ahafrog.Studio.Grounding.ensureProject(item);
			assert.isOk(first, 'no project was created: '
				+ Ahafrog.Studio.Grounding.lastError);

			let projects = await Ahafrog.Studio.Projects.list();
			assert.isOk((projects || []).find(p => p.id === first),
				'the workspace does not list the project it just created');

			// The second call must find it, not make a duplicate
			let again = await Ahafrog.Studio.Grounding.ensureProject(item);
			assert.equal(again, first, 'reopening the paper forked its project');
			let after = await Ahafrog.Studio.Projects.list();
			assert.lengthOf((after || []).filter(p => p.id === first), 1,
				'the project was created twice');
		}
		finally {
			Ahafrog.Studio.Daemon.forceRelease();
		}
	});

	it("leaves the workspace open when grounding fails", async function () {
		this.timeout(180000);
		// A grounding failure is a degraded open, not a dead tab
		let instance = await Ahafrog.Studio.Tab.openForItem(null, { window: win });
		assert.isOk(instance, 'the workspace should still have opened');
		assert.isNull(instance.groundedProjectID);
		instance.close();
	});
});

// The cutover. Studio had two surfaces for a while: the item-scoped artifacts
// pane and the vendored design workspace, reachable through different menu
// items. Clicking the thing you have always clicked has to give you the new
// one, or the replacement did not happen.
describe("Studio's entry points", function () {
	var win;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win?.close();
	});

	it("opens a paper's design in this window, keeping the paper", async function () {
		this.timeout(60000);
		// Every entry point funnels through openWorkspace, so this covers the
		// Tools menu, the item pane section and the context menus at once
		let item = await createDataObject('item', { itemType: 'journalArticle' });
		item.setField('title', 'Cutover test paper');
		await item.saveTx();

		let spawned = sinon.spy(Ahafrog.Studio.Daemon, 'acquire');
		try {
			let tabID = await Ahafrog.Studio.openWorkspace({ item, window: win });
			assert.isOk(tabID, 'no tab was opened');

			let workspace = win.document.querySelector(
				`#${CSS.escape(tabID)} studio-workspace`);
			assert.isOk(workspace,
				'design is an element in this window, not a page served to it');
			assert.equal(workspace.parentItem?.id, item.id,
				'the workspace opened but lost the paper it was opened on');
			assert.isFalse(spawned.called, 'something spawned a design daemon');
			win.Zotero_Tabs.close(tabID);
		}
		finally {
			spawned.restore();
		}
	});

	it("needs nothing installed for the design menu to work", async function () {
		// This used to depend on a vendored workspace being on disk and fell
		// back to the native surface when it was not. The native surface is the
		// only one now, so there is nothing left to be missing -- and no gate
		// that can turn the menu item into a no-op.
		let src = await Zotero.File.getContentsAsync(PathUtils.join(
			Services.dirsvc.get('CurWorkD', Ci.nsIFile).path,
			'platform', 'chrome', 'content', 'zotero', 'xpcom', 'studioInstance.js'));
		assert.notInclude(src, 'Daemon?.isAvailable()',
			'a daemon check is back in the design entry point');
		assert.notInclude(src, 'Daemon.isAvailable()',
			'a daemon check is back in the design entry point');
		assert.include(src, "createXULElement('studio-workspace')",
			'the entry point must build the workspace itself');
	});
});

// Studio here is for academic presentation: slides built from a paper and the
// figures inside it. A deck that cannot show the paper's figures is a deck
// about its abstract, so the figures are the thing worth checking.
describe("Studio slide decks", function () {
	afterEach(function () {
		Ahafrog.Studio.Daemon._spawnForTest = null;
	});

	it("covers one paper or a whole collection, and nothing else", async function () {
		let collection = await createDataObject('collection');
		let item = await createDataObject('item', { itemType: 'journalArticle' });
		// addItem requires a transaction; the collections API is not autocommit
		await Zotero.DB.executeTransaction(async () => {
			await collection.addItems([item.id]);
		});

		// No PDF yet: the scope resolves but yields nothing to read
		assert.lengthOf(await Ahafrog.Studio.Grounding.attachmentsFor({ item }), 0);
		assert.lengthOf(await Ahafrog.Studio.Grounding.attachmentsFor({ collection }), 0);
		assert.lengthOf(await Ahafrog.Studio.Grounding.attachmentsFor({}), 0);
	});

	it("finds the PDF behind an item, not the item itself", async function () {
		let item = await createDataObject('item', { itemType: 'journalArticle' });
		await importFileAttachment('test.pdf', { parentID: item.id });
		let found = await Ahafrog.Studio.Grounding.attachmentsFor({ item });
		assert.lengthOf(found, 1, 'the PDF attachment was not found');
		assert.isTrue(found[0].isPDFAttachment());
	});

	it("gathers every paper's PDF for a collection", async function () {
		let collection = await createDataObject('collection');
		for (let i = 0; i < 2; i++) {
			let item = await createDataObject('item', { itemType: 'journalArticle' });
			await importFileAttachment('test.pdf', { parentID: item.id });
			await Zotero.DB.executeTransaction(async () => {
				await collection.addItems([item.id]);
			});
		}
		let found = await Ahafrog.Studio.Grounding.attachmentsFor({ collection });
		assert.lengthOf(found, 2, 'a collection deck must cover every paper in it');
	});

	it("stages the text alongside the figures, because the agent cannot read a PDF", async function () {
		this.timeout(180000);
		if (!Ahafrog.Studio.Daemon.findCLI()) {
			this.skip();
			return;
		}
		// The whole coupling rests on this: a design agent has no PDF reader,
		// so anything it needs from the paper has to be a file it can open
		let item = await createDataObject('item', { itemType: 'journalArticle' });
		item.setField('title', 'Staged package test');
		await item.saveTx();
		let attachment = await importFileAttachment('test.pdf', { parentID: item.id });
		await Zotero.Fulltext.indexItems([attachment.id]);

		let staged = await Ahafrog.Studio.Grounding.stageFigures([attachment], 'stage-test');
		assert.isOk(staged.dir);
		assert.isArray(staged.papers, 'no per-paper index was built');
		assert.lengthOf(staged.papers, 1);

		let paper = staged.papers[0];
		assert.equal(paper.key, attachment.key);
		assert.isOk(paper.textFile, 'the paper text was not staged');
		let textPath = PathUtils.join(staged.dir, paper.textFile);
		assert.isTrue(await IOUtils.exists(textPath),
			'the brief names a text file that is not there');
		let text = await Zotero.File.getContentsAsync(textPath);
		assert.isAbove(text.length, 0, 'the staged text is empty');

		// papers.json is what makes the directory legible: which figure belongs
		// to which paper, and which page it came off
		let indexPath = PathUtils.join(staged.dir, 'papers.json');
		assert.isTrue(await IOUtils.exists(indexPath), 'no papers.json was written');
		let index = JSON.parse(await Zotero.File.getContentsAsync(indexPath));
		assert.isArray(index.papers);
		assert.equal(index.papers[0].key, attachment.key);
	});

	it("tells the agent not to go looking for the PDF", function () {
		let item = new Zotero.Item('journalArticle');
		item.setField('title', 'X');
		let brief = Ahafrog.Studio.Grounding.deckBrief({ item }, [], {
			dir: '/tmp/x',
			figures: [],
			papers: [{ title: 'X', textFile: 'K-text.txt', figures: [
				{ file: 'K-fig1.png', number: 1, page: 3 }
			] }]
		});
		assert.include(brief, 'Do not try to open the PDFs');
		assert.include(brief, 'papers.json');
		assert.include(brief, 'K-text.txt');
		assert.include(brief, 'page 3');
		// The failure this guards: a deck built from the abstract alone
		assert.include(brief, 'Read the text before designing');
	});

	it("says a paper has no text rather than letting the agent assume it does", function () {
		let item = new Zotero.Item('journalArticle');
		item.setField('title', 'Unindexed');
		let brief = Ahafrog.Studio.Grounding.deckBrief({ item }, [], {
			dir: '/tmp/x',
			figures: [],
			papers: [{ title: 'Unindexed', textFile: null, figures: [] }]
		});
		assert.include(brief, 'has not been indexed');
	});

	it("names each figure by number and source paper in the brief", function () {
		// The agent gets a directory of ABC123-fig2.png files, which say nothing
		// about which paper or which claim -- the brief is where that lives
		let item = new Zotero.Item('journalArticle');
		item.setField('title', 'On Widgets');
		let staged = {
			dir: '/tmp/x',
			figures: [
				{ file: 'ABC-fig1.png', number: 1, itemTitle: 'On Widgets' },
				{ file: 'ABC-fig3.png', number: 3, itemTitle: 'On Widgets' }
			]
		};
		staged.papers = [{ title: 'On Widgets', textFile: null, figures: staged.figures }];
		let brief = Ahafrog.Studio.Grounding.deckBrief({ item }, [], staged);
		assert.include(brief, 'academic presentation');
		assert.include(brief, 'ABC-fig1.png');
		assert.include(brief, 'figure 3');
		assert.include(brief, 'On Widgets');
	});

	it("says so plainly when a paper yielded no figures", function () {
		let item = new Zotero.Item('journalArticle');
		item.setField('title', 'No Pictures Here');
		let brief = Ahafrog.Studio.Grounding.deckBrief({ item }, [],
			{ dir: '/tmp/x', figures: [], papers: [
				{ title: 'No Pictures Here', textFile: null, figures: [] }] });
		// Silence here would have the agent inventing figures that do not exist
		assert.include(brief, 'figures: none could be extracted');
	});

	it("hands the figures over as a linked directory, not as inline data", async function () {
		let src = await Zotero.File.getContentsAsync(PathUtils.join(
			Services.dirsvc.get('CurWorkD', Ci.nsIFile).path,
			'features', 'produce', 'studio', 'bridge', 'daemon.js'));
		assert.include(src, 'let linkedDirs = [staged.dir, ...projectDirs]',
			'the figures must reach the agent as a directory it can read, '
			+ 'with the project the papers belong to beside it');
		// Inlining would carry every figure into every turn of the conversation
		assert.notInclude(src, 'figureDataURL');
	});

	it("refuses rather than opening an empty deck when there is no PDF", async function () {
		Ahafrog.Studio.Daemon._spawnForTest = async () => ({
			process: { kill() {} }, url: 'http://127.0.0.1:7399/', port: 7399
		});
		await Ahafrog.Studio.Daemon.acquire();
		try {
			let item = await createDataObject('item', { itemType: 'journalArticle' });
			let result = await Ahafrog.Studio.Grounding.ensureDeckProject({ item });
			assert.isNull(result, 'a deck was built from nothing');
			assert.include(Ahafrog.Studio.Grounding.lastError, 'no PDF');
		}
		finally {
			Ahafrog.Studio.Daemon.forceRelease();
		}
	});

	describe("a new deck", function () {
		var Grounding, studioDir, calls;

		beforeEach(async function () {
			Grounding = Ahafrog.Studio.Grounding;
			studioDir = PathUtils.join(Zotero.getTempDirectory().path, 'studio-deck-' + Zotero.Utilities.randomString());
			Ahafrog.Studio.Daemon._spawnForTest = async () => ({
				process: { kill() {} }, url: 'http://127.0.0.1:7399/', port: 7399
			});
			await Ahafrog.Studio.Daemon.acquire();
			sinon.stub(Grounding, 'attachmentsFor').resolves([{ key: 'ATTACH01' }]);
			sinon.stub(Grounding, 'stageFigures').resolves({ dir: '/tmp/staged', figures: [], papers: [] });
			sinon.stub(Ahafrog.AI.MainFigures, 'ensure').resolves();
			sinon.stub(Ahafrog.Projects, 'folderForKind').resolves(studioDir);
			sinon.stub(Ahafrog.Projects, 'projectDirsIn').resolves([]);
			calls = [];
			let imported = 0;
			sinon.stub(Zotero.HTTP, 'request').callsFake(async (method, url, options) => {
				calls.push({ method, path: url.replace(/^.*?\/api\//, ''), body: JSON.parse(options.body || 'null') });
				if (method == 'POST' && url.endsWith('api/import/folder')) {
					return { response: { project: { id: 'folder-' + (++imported), metadata: { baseDir: 'x' } } } };
				}
				return { response: {} };
			});
		});

		afterEach(async function () {
			sinon.restore();
			Ahafrog.Studio.Daemon.forceRelease();
			await IOUtils.remove(studioDir, { recursive: true, ignoreAbsent: true });
		});

		it("goes in a folder of its own in the project, beside the last one", async function () {
			let collection = await createDataObject('collection');
			let item = await createDataObject('item', { itemType: 'journalArticle', title: 'On Widgets' });
			let first = await Grounding.ensureDeckProject({ items: [item], collection });
			let second = await Grounding.ensureDeckProject({ items: [item], collection });

			assert.notEqual(first.projectID, second.projectID, 'the second deck reused the first one');
			assert.notEqual(first.dir, second.dir, 'both decks were written to one folder');
			for (let deck of [first, second]) {
				assert.equal(PathUtils.parent(deck.dir), studioDir, 'the deck is not in the project folder');
				assert.isTrue(await IOUtils.exists(deck.dir));
			}
			let imports = calls.filter(c => c.path == 'import/folder');
			assert.deepEqual(imports.map(c => c.body.baseDir), [first.dir, second.dir]);
			assert.notInclude(calls.map(c => c.method + ' ' + c.path), 'POST projects',
				'a deck in a project went to the daemon data directory instead');

			let patch = calls.find(c => c.method == 'PATCH');
			assert.equal(patch.body.metadata.kind, 'deck');
			assert.equal(patch.body.metadata.baseDir, 'x', "the daemon's own metadata was dropped");
			assert.include(patch.body.customInstructions, 'Never overwrite');
			assert.include(patch.body.pendingPrompt, 'academic presentation');
		});

		it("finds the project of papers picked without one", async function () {
			let collection = await createDataObject('collection');
			let item = await createDataObject('item', { itemType: 'journalArticle', collections: [collection.id] });
			let deck = await Grounding.ensureDeckProject({ items: [item], collection: null });
			assert.equal(PathUtils.parent(deck.dir), studioDir);
		});

		it("is still a new one for papers in no project", async function () {
			let item = await createDataObject('item', { itemType: 'journalArticle' });
			let first = await Grounding.ensureDeckProject({ item });
			await Zotero.Promise.delay(5);
			let second = await Grounding.ensureDeckProject({ item });
			assert.isNull(first.dir);
			assert.notEqual(first.projectID, second.projectID);
			let created = calls.filter(c => c.method == 'POST' && c.path == 'projects');
			assert.lengthOf(created, 2);
			assert.include(created[0].body.customInstructions, 'Never overwrite');
		});
	});
});

// The two ways the old surface kept coming back, and the reason the new one
// looked uncoupled.
describe("Studio cutover completeness", function () {
	var read = async function (...parts) {
		return Zotero.File.getContentsAsync(PathUtils.join(
			Services.dirsvc.get('CurWorkD', Ci.nsIFile).path, ...parts));
	};

	it("restores a saved studio tab into the native workspace", async function () {
		// A restored tab is how a surface comes back after every restart, so
		// it is also how a retired one keeps reappearing. Nothing in this
		// hook may reach for the daemon.
		let tabs = await read('platform', 'chrome', 'content', 'zotero', 'tabs.js');
		let hook = tabs.slice(tabs.indexOf('studio: async (tab'),
			tabs.indexOf('coding: async (tab'));
		assert.include(hook, 'Ahafrog.Studio.openWorkspace',
			'a restored studio tab does not reach the design workspace');
		assert.notInclude(hook, 'Studio.Tab.openForItem',
			'a restored studio tab still opens the daemon-backed surface');
		assert.notInclude(hook, 'Daemon',
			'a restored studio tab still asks whether a daemon is there');
	});

	it("navigates to the project instead of sitting on the home screen", async function () {
		// Creating the project and leaving the tab on the workspace's home
		// screen is indistinguishable, on screen, from not coupling at all
		let src = await read('platform', 'chrome', 'content', 'zotero',
			'xpcom', 'studioTab.js');
		assert.include(src, 'showProject', 'nothing navigates to the project');
		assert.include(src, "'projects/' + encodeURIComponent(projectID)",
			'the deep link no longer matches the workspace router');
		// Both entry points have to do it, not just one
		assert.equal((src.match(/instance\.showProject\(/g) || []).length, 2,
			'one of the two grounded entry points does not navigate');
	});

	it("leaves old artifacts openable", async function () {
		// Those paths view a file the retired Studio produced. Redirecting them
		// would make previously generated work unopenable, which is worse than
		// an old viewer.
		let pane = await read('platform', 'chrome', 'content', 'zotero', 'zoteroPane.js');
		assert.include(pane, 'Ahafrog.AI.Studio.Session.resume',
			'viewing an existing artifact must still work');
	});
});

describe("Studio from the project toolbar", function () {
	var win;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	afterEach(function () {
		sinon.restore();
		Ahafrog.Studio.Daemon._spawnForTest = null;
		for (let i = 1; i < 200; i++) {
			Ahafrog.Studio.Tab.get(i)?.close();
		}
		Ahafrog.Studio.Daemon.forceRelease();
	});

	it("starts one daemon when the tab and an agent panel ask at once", async function () {
		let spawned = 0;
		Ahafrog.Studio.Daemon._spawnForTest = async () => {
			spawned++;
			await Zotero.Promise.delay(50);
			return { process: { kill() {} }, url: 'http://127.0.0.1:7399/', port: 7399 };
		};
		let [a, b] = await Promise.all([
			Ahafrog.Studio.Daemon.acquire(),
			Ahafrog.Studio.Daemon.acquire()
		]);
		assert.equal(spawned, 1, 'the second start would die on EADDRINUSE');
		assert.strictEqual(a, b);
		// Both holders count: the first release must not kill it under the other
		let killed = 0;
		a.process.kill = () => killed++;
		Ahafrog.Studio.Daemon.release();
		assert.equal(killed, 0);
		Ahafrog.Studio.Daemon.release();
		assert.equal(killed, 1);
	});

	it("retries on the next click after a failed start", async function () {
		this.timeout(30000);
		Ahafrog.Studio.Daemon._spawnForTest = async () => {
			throw new Error('daemon refused to start');
		};
		let failed = await Ahafrog.Studio.Tab.open({ window: win });
		assert.isNull(failed._browser);

		Ahafrog.Studio.Daemon._spawnForTest = async () => ({
			process: { kill() {} }, url: 'http://127.0.0.1:7399/', port: 7399
		});
		let retried = await Ahafrog.Studio.Tab.open({ window: win });
		assert.notEqual(retried.instanceID, failed.instanceID,
			'the click returned to the error message instead of trying again');
		assert.isOk(retried._browser);
		assert.isNull(failed.tabID, 'the failed tab was left open beside the new one');
	});

	describe("the project's design workspace", function () {
		var collection, studioDir, calls;

		beforeEach(async function () {
			collection = await createDataObject('collection');
			studioDir = PathUtils.join(Zotero.getTempDirectory().path, 'studio-ws-' + Zotero.Utilities.randomString());
			await IOUtils.makeDirectory(PathUtils.join(studioDir, '.ahafrog'), { createAncestors: true });
			Ahafrog.Studio.Daemon._spawnForTest = async () => ({
				process: { kill() {} }, url: 'http://127.0.0.1:7399/', port: 7399
			});
			await Ahafrog.Studio.Daemon.acquire();
			sinon.stub(Ahafrog.Projects, 'folderForKind').resolves(studioDir);
			sinon.stub(Ahafrog.Projects, 'projectDirsIn').resolves([]);
			calls = [];
			sinon.stub(Ahafrog.AI.Coding.Project, 'buildFromCollection').callsFake(async () => {
				calls.push('grounding');
				return { items: [] };
			});
			sinon.stub(Ahafrog.AI.Coding.Project, 'writeGrounding').resolves({});
			sinon.stub(Ahafrog.AI.Coding.Project, 'write').resolves();
		});

		var stubDaemon = function (onGet) {
			return sinon.stub(Zotero.HTTP, 'request').callsFake(async (method, url) => {
				calls.push(method + ' ' + url.replace(/^.*?\/api\//, ''));
				if (method == 'GET') {
					return onGet();
				}
				if (method == 'POST') {
					return { response: { project: { id: 'fresh', metadata: {} } } };
				}
				return { response: {} };
			});
		};

		var remember = async function (id) {
			await IOUtils.writeJSON(PathUtils.join(studioDir, '.ahafrog', 'studio-project.json'), { id });
		};

		it("keeps the project it has when the daemon is only slow", async function () {
			await remember('kept');
			stubDaemon(() => {
				let e = new Zotero.HTTP.TimeoutException(15000);
				throw e;
			});
			let id = await Ahafrog.Studio.Grounding.ensureWorkspaceProject(collection);
			assert.isNull(id);
			assert.notInclude(calls, 'POST import/folder',
				'a timeout made a second design project for the same folder');
			let marker = await IOUtils.readJSON(PathUtils.join(studioDir, '.ahafrog', 'studio-project.json'));
			assert.equal(marker.id, 'kept');
		});

		it("imports again when the daemon really lost the project", async function () {
			await remember('lost');
			stubDaemon(() => {
				throw new Zotero.HTTP.UnexpectedStatusException({ status: 404 }, 'u', 'not found');
			});
			let id = await Ahafrog.Studio.Grounding.ensureWorkspaceProject(collection);
			assert.equal(id, 'fresh');
			assert.include(calls, 'POST import/folder');
		});

		it("shows a project opened before without waiting for its grounding", async function () {
			await remember('kept');
			stubDaemon(() => ({ response: { project: { id: 'kept', metadata: {} } } }));
			let readyAt = null;
			let id = await Ahafrog.Studio.Grounding.ensureWorkspaceProject(collection, {
				onReady: (ready) => {
					assert.equal(ready, 'kept');
					readyAt = calls.length;
				}
			});
			assert.equal(id, 'kept');
			assert.isNotNull(readyAt, 'onReady was never called');
			assert.isBelow(readyAt, calls.indexOf('grounding') + 1,
				'the tab waited for every paper to be copied');
		});

		it("waits for the grounding on a new project, whose prompt points at it", async function () {
			stubDaemon(() => ({ response: {} }));
			let ready = sinon.spy();
			let id = await Ahafrog.Studio.Grounding.ensureWorkspaceProject(collection, { onReady: ready });
			assert.equal(id, 'fresh');
			assert.isFalse(ready.called);
			assert.include(calls, 'grounding');
		});
	});

	it("tells the daemon which folders no design agent may write", function () {
		let dirs = Ahafrog.Studio.Daemon.protectedDirs();
		assert.include(dirs, Zotero.DataDirectory.dir, 'the library itself was writable');
		assert.include(dirs, Zotero.Profile.dir);
		if (Ahafrog.Projects.getRoot()) {
			assert.include(dirs, Ahafrog.Projects.getRoot());
		}
	});

	it("runs the workspace in the repository, never the reference copy", async function () {
		let src = await Zotero.File.getContentsAsync(PathUtils.join(
			Services.dirsvc.get('CurWorkD', Ci.nsIFile).path,
			'features', 'produce', 'studio', 'bridge', 'daemon.js'));
		let searched = /WORKSPACE_DIRS = \[[^\]]*\]/.exec(src)?.[0] || '';
		assert.include(searched, "'features/produce/studio/workspace'",
			'the workspace in the repository is never searched');
		assert.notInclude(searched, 'open-design',
			'docs/references/open-design is reference material and must not run');
		let cli = Ahafrog.Studio.Daemon.findCLI();
		if (cli) {
			assert.notInclude(cli, 'open-design');
		}
	});

	describe("the daemon's data", function () {
		var tmp;

		beforeEach(async function () {
			tmp = PathUtils.join(Zotero.getTempDirectory().path, 'studio-data-' + Zotero.Utilities.randomString());
			await IOUtils.makeDirectory(PathUtils.join(tmp, 'zotero'), { createAncestors: true });
			sinon.stub(Zotero.DataDirectory, 'dir').get(() => PathUtils.join(tmp, 'zotero'));
		});

		afterEach(async function () {
			await IOUtils.remove(tmp, { recursive: true, ignoreAbsent: true });
		});

		var cliIn = tree => PathUtils.join(tree, 'apps', 'daemon', 'dist', 'cli.js');

		it("carries the designs over from the copy that made them", async function () {
			// The user's projects were in open-design/.od, now moved into
			// docs/references; the workspace in the repository would otherwise
			// start empty, and every design would look lost
			let old = PathUtils.join(tmp, 'repo', 'docs', 'references', 'open-design', '.od');
			await IOUtils.makeDirectory(PathUtils.join(old, 'projects', 'p1'), { createAncestors: true });
			await IOUtils.writeUTF8(PathUtils.join(old, 'app.sqlite'), 'db');
			let tree = PathUtils.join(tmp, 'repo', 'features', 'produce', 'studio', 'workspace');

			let dir = await Ahafrog.Studio.Daemon.dataDir(cliIn(tree));
			assert.equal(dir, PathUtils.join(tmp, 'zotero', 'studio'));
			assert.equal(await IOUtils.readUTF8(PathUtils.join(dir, 'app.sqlite')), 'db');
			assert.isTrue(await IOUtils.exists(PathUtils.join(dir, 'projects', 'p1')));
			assert.isTrue(await IOUtils.exists(PathUtils.join(old, 'app.sqlite')),
				'the old copy should still run on what it had');
		});

		it("never copies over data it already has", async function () {
			let dir = PathUtils.join(tmp, 'zotero', 'studio');
			await IOUtils.makeDirectory(dir);
			await IOUtils.writeUTF8(PathUtils.join(dir, 'app.sqlite'), 'current');
			let old = PathUtils.join(tmp, 'tree', '.od');
			await IOUtils.makeDirectory(old, { createAncestors: true });
			await IOUtils.writeUTF8(PathUtils.join(old, 'app.sqlite'), 'stale');

			await Ahafrog.Studio.Daemon.dataDir(cliIn(PathUtils.join(tmp, 'tree')));
			assert.equal(await IOUtils.readUTF8(PathUtils.join(dir, 'app.sqlite')), 'current');
		});

		it("starts empty when there is nothing to carry over", async function () {
			let dir = await Ahafrog.Studio.Daemon.dataDir(cliIn(PathUtils.join(tmp, 'nowhere')));
			assert.isTrue(await IOUtils.exists(dir));
			assert.isFalse(await IOUtils.exists(dir + '.partial'));
		});
	});

	it("says what it is extracting in the app's language", async function () {
		let src = await Zotero.File.getContentsAsync(PathUtils.join(
			Services.dirsvc.get('CurWorkD', Ci.nsIFile).path,
			'platform', 'chrome', 'content', 'zotero', 'xpcom', 'studioTab.js'));
		assert.notInclude(src, '正在提取主图', 'a Chinese literal shows as-is in an English UI');
		assert.ok(Zotero.ftl.formatValueSync('studio-extracting-figures', { done: 1, total: 3 }));
	});
});
