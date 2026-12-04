"use strict";

// The Coding server is a tree of processes: our code-server.js wrapper,
// server-main, and what server-main starts -- extension hosts, the pty host,
// the file watcher. Stopping it has to stop all of them, at quit as well,
// and without making the quit wait.
describe("Coding server shutdown", function () {
	this.timeout(180000);
	var Server, repo;

	before(function () {
		Server = Ahafrog.AI.Coding.Server;
		repo = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
	});

	// pid => { ppid, pgid, command }
	async function processes() {
		let list = await Zotero.Utilities.Internal.subprocess('/bin/ps', ['-axo', 'pid=,ppid=,pgid=,command=']);
		let map = new Map();
		for (let line of list.split('\n')) {
			let m = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/);
			if (m) {
				map.set(parseInt(m[1]), { ppid: parseInt(m[2]), pgid: parseInt(m[3]), command: m[4] });
			}
		}
		return map;
	}

	async function inGroup(pgid) {
		return [...(await processes())].filter(([, p]) => p.pgid == pgid);
	}

	async function until(test, ms = 10000) {
		let deadline = Date.now() + ms;
		while (Date.now() < deadline) {
			if (await test()) {
				return true;
			}
			await Zotero.Promise.delay(100);
		}
		return false;
	}

	describe("with a workbench open", function () {
		var win, collection, inst, proc;

		before(async function () {
			win = await loadZoteroPane();
			Zotero.Prefs.set('ahafrog.codingServer', PathUtils.join(repo, 'features', 'experiment', 'coding', 'shell', 'scripts', 'code-server.sh'));
			// Past the first-run screen, so the workbench starts its extension host
			sinon.stub(Ahafrog.AI.Provider, 'getConfig').resolves({ ready: true, baseURL: 'http://127.0.0.1:9/v1', apiKey: 'x', model: 'qwen3.7-plus' });
			await Ahafrog.Projects.setRoot(await getTempDirectory());
		});

		after(async function () {
			sinon.restore();
			await Server.stopAll();
			Ahafrog.AI.Coding.Skin.remove();
			Zotero.Prefs.clear('ahafrog.codingServer');
			Zotero.Prefs.clear('ahafrog.coding.ports');
			Zotero.Prefs.clear('ahafrog.workspaceRoot');
			await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
			win.close();
		});

		// A workbench up, and its extension host with it
		async function open(name) {
			collection = await createDataObject('collection', { name });
			await Ahafrog.Projects.ensure(collection);
			await Ahafrog.AI.Coding.Bridge.openCollection(collection, { window: win });
			inst = Ahafrog.Coding.getByCollectionKey(collection.key);
			assert.isTrue(await until(() => inst._loadedOK, 60000), 'the workbench is up');
			proc = Server._processFor(inst.workspacePath);
			assert.ok(proc, 'its server');
			assert.isAbove(proc.afGroup, 0, 'the wrapper said which group the server leads');
			assert.isTrue(await until(async () => (await inGroup(proc.afGroup)).some(([, p]) => /--type=extensionHost/.test(p.command)), 60000), 'an extension host in the group');
		}

		async function closeTab() {
			win.Zotero_Tabs.close(inst.tabID);
			await until(() => !Ahafrog.Coding.getByCollectionKey(collection.key));
		}

		it("puts the server and everything it starts in a process group of its own", async function () {
			await open('Shutdown Group');
			let all = await processes();
			let wrapper = all.get(proc.pid);
			let leader = all.get(proc.afGroup);
			assert.match(wrapper.command, /scripts\/code-server\.js/);
			assert.match(leader.command, /out\/server-main\.js/);
			assert.equal(leader.ppid, proc.pid, 'server-main is the wrapper\'s child');
			assert.notEqual(wrapper.pgid, proc.afGroup, 'the wrapper stays in the app\'s group');
			assert.notEqual(proc.afGroup, all.get(wrapper.ppid).pgid, 'not the app\'s group: signalling it cannot reach the app');
			for (let [, p] of await inGroup(proc.afGroup)) {
				assert.match(p.command, /coding\/shell\/out\//, 'only the server\'s own processes in it');
			}
		});

		it("stops the whole tree when the tab closes, extension host and all", async function () {
			let group = proc.afGroup;
			let wrapper = proc.pid;
			let members = (await inGroup(group)).map(([pid]) => pid);
			assert.isAtLeast(members.length, 2);
			let started = Date.now();
			await closeTab();
			// release() waits at most its timeout, then kills
			assert.isTrue(await until(async () => !(await inGroup(group)).length, 6000), 'nobody left in the group');
			assert.isBelow(Date.now() - started, 8000);
			let left = await processes();
			assert.isFalse(left.has(wrapper), 'the wrapper is gone');
			for (let pid of members) {
				assert.isFalse(left.has(pid), pid + ' is gone');
			}
		});

		it("at quit, signals every server at once and leaves nothing behind", async function () {
			await open('Shutdown Quit');
			let group = proc.afGroup;
			let wrapper = proc.pid;
			let restarted = sinon.spy(Server, 'start');
			let started = Date.now();
			// What the quit-application observer does; the app may be gone
			// the moment it returns, so it must not wait for anything
			Server.killAllNow();
			assert.isBelow(Date.now() - started, 200, 'returns at once');
			// No stopAll(), no Subprocess worker: the kernel has the signals already
			assert.isTrue(await until(async () => !(await inGroup(group)).length, 5000), 'the tree is gone');
			assert.isTrue(await until(async () => !(await processes()).has(wrapper), 5000), 'the wrapper is gone');
			// Stopped by us, so the tab does not start another one in its place
			await Zotero.Promise.delay(1000);
			assert.isFalse(restarted.called, 'no server started after the quit stopped it');
			await closeTab();
		});
	});

	describe("code-server.js", function () {
		it("takes its server down with it when the app is gone", async function () {
			// The app crashing, as the wrapper sees it: its parent dies and it
			// is re-parented to launchd. A shell stands in for the app
			let { Subprocess } = ChromeUtils.importESModule('resource://gre/modules/Subprocess.sys.mjs');
			let node = await Server._resolveNode(PathUtils.join(repo, 'features', 'experiment', 'coding', 'shell'));
			let wrapperJs = PathUtils.join(repo, 'features', 'experiment', 'coding', 'shell', 'scripts', 'code-server.js');
			let dir = await getTempDirectory();
			let log = PathUtils.join(dir, 'server.log');
			let app = await Subprocess.call({
				command: '/bin/sh',
				arguments: ['-c', `"$0" "$1" --host 127.0.0.1 --port 0 --without-connection-token --server-data-dir "$2" > "$3" 2>&1 & wait`, node, wrapperJs, PathUtils.join(dir, 'data'), log],
				environment: { VSCODE_DEV: '1', NODE_ENV: 'development' },
				environmentAppend: true,
			});
			let group = 0;
			assert.isTrue(await until(async () => {
				let text = (await IOUtils.exists(log)) ? await IOUtils.readUTF8(log) : '';
				group = parseInt(text.match(/AhaFrog server group: (\d+)/)?.[1]) || 0;
				return group && /Web UI available at/.test(text);
			}, 60000), 'the server is up');
			let wrapper = [...(await processes())].find(([, p]) => p.ppid == app.pid)?.[0];
			assert.ok(wrapper);

			await app.kill(0);
			assert.isTrue(await until(async () => !(await inGroup(group)).length, 8000), 'server-main is gone');
			assert.isTrue(await until(async () => !(await processes()).has(wrapper), 8000), 'and the wrapper');
		});
	});

	describe("#sweepOrphans()", function () {
		var root, orphan, child;

		// A process whose command line names a file of `root`'s, as a
		// stranded extension host's does
		function fake(path) {
			return `exec -a "${path} --type=extensionHost" /bin/sleep 120`;
		}

		before(async function () {
			// Not the real shell: nothing here can match a real server
			root = PathUtils.join(await getTempDirectory(), 'shell');
			let { Subprocess } = ChromeUtils.importESModule('resource://gre/modules/Subprocess.sys.mjs');
			// Left behind: started in the background by a shell that then exits
			await (await Subprocess.call({
				command: '/bin/bash',
				arguments: ['-c', `(${fake(PathUtils.join(root, 'out', 'bootstrap-fork'))}) > /dev/null 2>&1 & exit 0`],
			})).wait();
			// Still someone's: a child of ours
			child = await Subprocess.call({
				command: '/bin/bash',
				arguments: ['-c', fake(PathUtils.join(root, 'out', 'bootstrap-fork'))],
			});
			assert.isTrue(await until(async () => {
				orphan = [...(await processes())].find(([, p]) => p.ppid == 1 && p.command.includes(root))?.[0];
				return !!orphan;
			}), 'the orphan is there');
		});

		after(async function () {
			await child?.kill(0);
		});

		it("stops this shell's processes that launchd has inherited, and no others", async function () {
			let swept = await Server.sweepOrphans(root);
			assert.sameMembers(swept, [orphan]);
			assert.isTrue(await until(async () => !(await processes()).has(orphan)), 'the orphan is gone');
			assert.isTrue((await processes()).has(child.pid), 'a process that still has its parent is left alone');
		});
	});
});
