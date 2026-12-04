/*
	***** BEGIN LICENSE BLOCK *****

	Copyright © 2026 Ahafrog

	This file is part of Zotero.

	Zotero is free software: you can redistribute it and/or modify
	it under the terms of the GNU Affero General Public License as published by
	the Free Software Foundation, either version 3 of the License, or
	(at your option) any later version.

	Zotero is distributed in the hope that it will be useful,
	but WITHOUT ANY WARRANTY; without even the implied warranty of
	MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
	GNU Affero General Public License for more details.

	You should have received a copy of the GNU Affero General Public License
	along with Zotero.  If not, see <http://www.gnu.org/licenses/>.

	***** END LICENSE BLOCK *****
*/

/**
 * Localhost coding web-server lifecycle for in-app Coding tabs (Web only).
 *
 * Pref `ahafrog.codingServer` may point at
 * `features/experiment/coding/shell/scripts/code-server.sh|bat` or an
 * equivalent launcher. Dev profiles under `.ahafrog-dev-profile` auto-detect
 * that monorepo script. Desktop Electron launch is out of scope.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};
Ahafrog.AI.Coding = Ahafrog.AI.Coding || {};

Ahafrog.AI.Coding.Server = new function () {
	const PREF = 'ahafrog.codingServer';
	// { workspacePath: port } -- see preferredPort()
	const PORTS_PREF = 'ahafrog.coding.ports';
	const START_TIMEOUT_MS = 30 * 1000;
	const WEB_UI_RE = /Web UI available at (.*)/;
	const SERVER_BOUND_RE = /Server bound to ([^\s]+)/;
	// From our code-server.js: the process group server-main leads, which
	// its extension hosts, pty host and file watcher are in
	const SERVER_GROUP_RE = /AhaFrog server group: (\d+)/;
	const SIGKILL = 9;
	const SIGTERM = 15;
	const STOP_TIMEOUT_MS = 3000;

	/** @type {Map<string, Object>} */
	let sessions = new Map();
	let sweptOrphans = false;
	// (workspacePath) => void, when a server stops without being asked to
	let exitListeners = new Set();

	/**
	 * Injectable hook for unit tests (skip real Subprocess).
	 * @type {null|function(): Promise<{process: Object, url: string, port: number}>}
	 */
	this._spawnForTest = null;

	/**
	 * @return {String|null}
	 */
	this.getServerScriptPath = function () {
		// 1. Explicit pref (set via Preferences → AI, or the config editor)
		let configured = null;
		try {
			if (Zotero.Prefs.prefHasUserValue(PREF)) {
				configured = Zotero.Prefs.get(PREF);
			}
		}
		catch (e) {}
		if (configured) {
			return configured;
		}
		// 2. Environment override -- lets tests and packaged launchers point at a
		// shell tree that is not repo-relative (the dev auto-detect below only
		// resolves when the profile lives inside the repo).
		try {
			let fromEnv = Services.env.get('AHAFROG_CODING_SERVER');
			if (fromEnv && Zotero.File.pathToFile(fromEnv).exists()) {
				return fromEnv;
			}
		}
		catch (e) {}
		// 3. Auto-detect: the shell checkout this build came from. The walk
		// that finds it -- beside the profile, then up from the app directory
		// -- is Launch.shellScript, which Launch needs for code.sh for the
		// same reason this needs it for code-server.sh. It used to be written
		// out twice, which is how launch.js came to be missing half of it
		return Ahafrog.AI.Coding.Launch.shellScript(
			Zotero.isWin ? 'code-server.bat' : 'code-server.sh');
	};

	/**
	 * The shell launcher inside a folder the user pointed at: the checkout,
	 * the Coding shell, or its scripts folder -- whichever they picked.
	 *
	 * @param {String} folder
	 * @return {Promise<String|null>}
	 */
	this.scriptIn = async function (folder) {
		if (!folder) {
			return null;
		}
		let name = Zotero.isWin ? 'code-server.bat' : 'code-server.sh';
		for (let rel of [
			[name],
			['scripts', name],
			['shell', 'scripts', name],
			['coding', 'shell', 'scripts', name],
			['features', 'experiment', 'coding', 'shell', 'scripts', name],
		]) {
			let candidate = PathUtils.join(folder, ...rel);
			if (await IOUtils.exists(candidate)) {
				return candidate;
			}
		}
		return null;
	};

	/**
	 * Remember where the shell is (the same pref Settings > AI sets).
	 *
	 * @param {String} script - from scriptIn()
	 */
	this.setServerScript = function (script) {
		Zotero.Prefs.set(PREF, script);
	};

	/**
	 * @param {String} baseUrl
	 * @param {String} workspacePath
	 * @return {String}
	 */
	this.buildWorkbenchURL = function (baseUrl, workspacePath) {
		let u = new URL(baseUrl);
		// Server prints http://localhost:… but workbench remoteAuthority is
		// 127.0.0.1 — keep them identical to avoid CSP / websocket mismatches.
		if (u.hostname === 'localhost') {
			u.hostname = '127.0.0.1';
		}
		if (!u.searchParams.has('folder') && workspacePath) {
			u.searchParams.set('folder', workspacePath);
		}
		return u.toString();
	};

	/**
	 * @param {String} workspacePath
	 * @return {{ state: string, url?: string, port?: number, error?: string }}
	 */
	/**
	 * For tests: the Subprocess process serving a folder.
	 * @param {String} workspacePath
	 * @return {Object|null}
	 */
	this._processFor = function (workspacePath) {
		return sessions.get(workspacePath)?.process || null;
	};

	this.getStatus = function (workspacePath) {
		let s = sessions.get(workspacePath);
		if (!s) {
			return { state: 'stopped' };
		}
		let out = { state: s.state };
		if (s.url) out.url = s.url;
		if (s.port != null) out.port = s.port;
		if (s.error) out.error = s.error;
		return out;
	};

	/**
	 * @param {Object} opts
	 * @param {String} opts.workspacePath
	 * @return {Promise<{ url: string, port: number, workspacePath: string }>}
	 */
	this.start = async function ({ workspacePath }) {
		if (!workspacePath) {
			throw new Error('workspacePath required');
		}
		let existing = sessions.get(workspacePath);
		let counted = false;
		// A second tab (or a quick second click) while the first start is
		// still under way waits for that one: starting another server here
		// would replace the first in the map and leave it running, unowned
		if (existing && existing.state === 'starting' && existing.ready) {
			existing.refCount++;
			counted = true;
			await existing.ready;
		}
		if (existing && existing.state === 'running') {
			if (!counted) {
				existing.refCount++;
			}
			// Also on the reuse path: the sheet is registered for one origin at
			// a time, so a second workspace's server having claimed it would
			// leave this one unskinned. apply() no-ops when the origin is
			// already the current one.
			Ahafrog.AI.Coding.Skin?.apply(existing.url);
			return {
				url: existing.url,
				port: existing.port,
				workspacePath,
			};
		}

		let session = {
			refCount: 1,
			process: null,
			url: null,
			port: null,
			state: 'starting',
			error: null,
			ready: null,
		};
		sessions.set(workspacePath, session);

		session.ready = (async () => {
			let spawned;
			let port = this.preferredPort(workspacePath);
			let spawn = p => (typeof this._spawnForTest === 'function'
				? this._spawnForTest({ workspacePath, port: p })
				: this._spawnReal({ workspacePath, port: p }));
			try {
				spawned = await spawn(port);
			}
			catch (e) {
				// Taken since (another program, or the last server still
				// letting go): any free port, and the workbench starts afresh
				if (!port) {
					throw e;
				}
				Zotero.debug('Ahafrog Coding.Server: port ' + port + ' unavailable, using any: ' + e, 2);
				spawned = await spawn(0);
			}
			this.rememberPort(workspacePath, spawned.port);
			let workbenchURL = this.buildWorkbenchURL(spawned.url, workspacePath);
			// Before the tab loads it: the sheet has to be registered when the
			// document is styled, and the port is new on every spawn.
			Ahafrog.AI.Coding.Skin?.apply(spawned.url);
			session.process = spawned.process;
			session.url = workbenchURL;
			session.port = spawned.port;
			session.state = 'running';
			this._watchExit(workspacePath, session);
		})();
		try {
			await session.ready;
			return {
				url: session.url,
				port: session.port,
				workspacePath,
			};
		}
		catch (e) {
			session.state = 'error';
			session.error = e.message || String(e);
			if (sessions.get(workspacePath) === session) {
				sessions.delete(workspacePath);
			}
			throw e;
		}
	};

	/**
	 * The port this workspace's server had last time, or 0 for any.
	 *
	 * The workbench keeps everything in its page's storage -- the folder's
	 * trust, open files, the notebook's kernel, the chat's threads, unsaved
	 * work -- and a page's storage belongs to its origin, port included. On a
	 * new port every start, all of that was new every start: the trust
	 * question each time, the notebook asking for its kernel again. The same
	 * port (and the same container, codingInstance.js) keeps the same page.
	 *
	 * @param {String} workspacePath
	 * @return {Number}
	 */
	this.preferredPort = function (workspacePath) {
		try {
			let port = Number(JSON.parse(Zotero.Prefs.get(PORTS_PREF) || '{}')[workspacePath]);
			return port >= 1024 && port < 65536 ? port : 0;
		}
		catch (e) {
			return 0;
		}
	};

	this.rememberPort = function (workspacePath, port) {
		if (!port) {
			return;
		}
		let ports = {};
		try {
			ports = JSON.parse(Zotero.Prefs.get(PORTS_PREF) || '{}') || {};
		}
		catch (e) {
			// Unreadable: start the record again
		}
		if (ports[workspacePath] == port) {
			return;
		}
		ports[workspacePath] = port;
		Zotero.Prefs.set(PORTS_PREF, JSON.stringify(ports));
	};

	/**
	 * Whether a workspace is one of the app's own project folders: under the
	 * projects root (Ahafrog.Projects), which only the app creates folders in.
	 *
	 * @param {String} workspacePath
	 * @return {Boolean}
	 */
	this.isAppProject = function (workspacePath) {
		let root = Ahafrog.Projects?.getRoot();
		if (!root || !workspacePath) {
			return false;
		}
		let sep = Zotero.isWin ? '\\' : '/';
		return workspacePath == root || workspacePath.startsWith(root + sep);
	};

	/**
	 * Be told when a workspace's server stops on its own -- it crashed, or
	 * something outside the app killed it -- so its tab can start another
	 * rather than sit on a workbench whose server is gone.
	 *
	 * @param {Function} listener - (workspacePath) => void
	 * @return {Function} remove
	 */
	this.onUnexpectedExit = function (listener) {
		exitListeners.add(listener);
		return () => exitListeners.delete(listener);
	};

	this._watchExit = function (workspacePath, session) {
		let wait = session.process?.wait;
		if (typeof wait !== 'function') {
			return;
		}
		wait.call(session.process).then(({ exitCode } = {}) => {
			// Stopped by us (release, restart, quit): nothing to report
			if (session.killed || sessions.get(workspacePath) !== session) {
				return;
			}
			Zotero.debug('Ahafrog Coding.Server: server for ' + workspacePath
				+ ' exited on its own (' + exitCode + ')', 1);
			sessions.delete(workspacePath);
			for (let listener of [...exitListeners]) {
				try {
					listener(workspacePath);
				}
				catch (e) {
					Zotero.logError(e);
				}
			}
		}, e => Zotero.debug('Ahafrog Coding.Server: wait failed: ' + e));
	};

	/**
	 * @param {String} workspacePath
	 * @return {Promise<void>}
	 */
	this.release = async function (workspacePath) {
		let s = sessions.get(workspacePath);
		if (!s) {
			return;
		}
		s.refCount = Math.max(0, (s.refCount || 1) - 1);
		if (s.refCount > 0) {
			return;
		}
		await this._killSession(workspacePath, s);
	};

	/**
	 * @param {String} workspacePath
	 * @return {Promise<{ url: string, port: number, workspacePath: string }>}
	 */
	this.restart = async function (workspacePath) {
		let s = sessions.get(workspacePath);
		if (s) {
			s.refCount = 0;
			await this._killSession(workspacePath, s);
		}
		return this.start({ workspacePath });
	};

	/**
	 * Signal every server to stop, synchronously.
	 *
	 * For quit-application: the async stopAll() awaits each kill in turn, and
	 * the app is gone before the second one runs.
	 */
	this.killAllNow = function () {
		for (let s of sessions.values()) {
			// Ours: its exit is not one to start another server for (_watchExit)
			s.killed = true;
			try {
				// Straight to the kernel: a kill() through Subprocess is a
				// message to its worker, which the quit can outrun. What is
				// still there two seconds on, code-server.js kills
				if (!this._signalServer(s.process, SIGTERM)) {
					s.process?.kill?.();
				}
			}
			catch (e) {
				Zotero.logError(e);
			}
		}
	};

	/**
	 * @return {Promise<void>}
	 */
	this.stopAll = async function () {
		let paths = [...sessions.keys()];
		for (let path of paths) {
			let s = sessions.get(path);
			if (s) {
				s.refCount = 0;
				await this._killSession(path, s);
			}
		}
	};

	/**
	 * @param {String} workspacePath
	 * @param {Object} s
	 * @return {Promise<void>}
	 */
	this._killSession = async function (workspacePath, s) {
		s.killed = true;
		sessions.delete(workspacePath);
		try {
			let proc = s.process;
			if (!proc) {
				return;
			}
			if (!this._signalServer(proc, SIGTERM) && typeof proc.kill === 'function') {
				proc.kill();
			}
			// Gone before a restart asks for its port again; not for ever,
			// a server that will not die must not hold the tab up
			let deadline = Date.now() + STOP_TIMEOUT_MS;
			let exited = typeof proc.wait !== 'function';
			if (!exited) {
				await Promise.race([
					proc.wait().then(() => {
						exited = true;
					}),
					Zotero.Promise.delay(STOP_TIMEOUT_MS),
				]);
			}
			while (Date.now() < deadline && this._groupAlive(proc)) {
				await Zotero.Promise.delay(100);
			}
			if (!exited || this._groupAlive(proc)) {
				Zotero.debug('Ahafrog Coding.Server: ' + workspacePath
					+ ' still running ' + STOP_TIMEOUT_MS + 'ms on -- killing it', 2);
				this._signalServer(proc, SIGKILL);
				if (!exited && typeof proc.kill === 'function') {
					proc.kill(0);
				}
			}
		}
		catch (e) {
			Zotero.logError(e);
		}
	};

	/**
	 * Stop what earlier runs left behind: servers and extension hosts of
	 * this shell whose parent is gone (launchd's now). A running server's
	 * processes always have it, or its wrapper, as their parent, so these
	 * belong to nobody -- before servers had a process group of their own,
	 * every restart of the app added a few.
	 *
	 * @param {String} codingRoot - features/experiment/coding/shell
	 * @return {Promise<Number[]>} the pids signalled
	 */
	this.sweepOrphans = async function (codingRoot) {
		if (Zotero.isWin) {
			return [];
		}
		let ours = [
			PathUtils.join(codingRoot, 'out', 'bootstrap-fork'),
			PathUtils.join(codingRoot, 'out', 'server-main.js'),
			PathUtils.join(codingRoot, 'scripts', 'code-server.js'),
		];
		let list = await Zotero.Utilities.Internal.subprocess('/bin/ps', ['-axo', 'pid=,ppid=,command=']);
		let swept = [];
		for (let line of (list || '').split('\n')) {
			let m = line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/);
			if (!m || m[2] !== '1' || !ours.some(path => m[3].includes(path))) {
				continue;
			}
			let pid = parseInt(m[1]);
			if (this._kill(pid, SIGTERM)) {
				swept.push(pid);
			}
		}
		if (swept.length) {
			Zotero.debug('Ahafrog Coding.Server: stopped ' + swept.length
				+ ' server processes left by an earlier run: ' + swept.join(' '));
		}
		return swept;
	};

	/**
	 * kill(2), synchronously. Not on Windows, which has no process groups:
	 * there it is Subprocess's kill() alone.
	 *
	 * @param {Number} pid - negative for a process group
	 * @param {Number} signal - 0 only asks whether it is there
	 * @return {Boolean} delivered
	 */
	this._kill = function (pid, signal) {
		if (Zotero.isWin || !pid) {
			return false;
		}
		if (!this._libcKill) {
			let { ctypes } = ChromeUtils.importESModule('resource://gre/modules/ctypes.sys.mjs');
			let libc = ctypes.open(Zotero.isMac ? '/usr/lib/libSystem.B.dylib' : 'libc.so.6');
			this._libcKill = libc.declare('kill', ctypes.default_abi, ctypes.int, ctypes.int, ctypes.int);
		}
		return this._libcKill(pid, signal) === 0;
	};

	/**
	 * Signal a server -- its whole process group, and our code-server.js
	 * wrapper, which is outside it.
	 *
	 * @param {Object} proc - the Subprocess process
	 * @param {Number} signal
	 * @return {Boolean} whether there was anything to signal this way
	 */
	this._signalServer = function (proc, signal) {
		if (!proc || Zotero.isWin) {
			return false;
		}
		let sent = false;
		try {
			if (proc.afGroup) {
				sent = this._kill(-proc.afGroup, signal) || sent;
			}
			if (proc.pid && (proc.exitCode === null || proc.exitCode === undefined)) {
				sent = this._kill(proc.pid, signal) || sent;
			}
		}
		catch (e) {
			Zotero.logError(e);
			return false;
		}
		return sent;
	};

	/**
	 * @param {Object} proc
	 * @return {Boolean} anyone in the server's process group is still there
	 */
	this._groupAlive = function (proc) {
		if (!proc?.afGroup) {
			return false;
		}
		try {
			return this._kill(-proc.afGroup, 0);
		}
		catch (e) {
			return false;
		}
	};

	/**
	 * Env for the spawned coding server. AHAFROG_EMBED marks embed mode.
	 *
	 * The AI credentials ride process env because that is the only channel
	 * into a vendored VS Code server that does not mean patching its startup.
	 * The cost is that everything the server spawns would inherit them -- the
	 * pty host behind the integrated terminal, tasks, extensions, and the
	 * agent CLIs the researcher runs there -- so `env | grep AHAFROG` in a
	 * terminal would print their API key.
	 *
	 * So the shell takes the key out of its own environment while it starts
	 * up, before a terminal can exist: see the `ahafrogAI` block at the top of
	 * shell/out/vs/workbench/contrib/void/node/sendLLMMessageChannel.js. What
	 * is sent here is still the key; what children inherit is not.
	 *
	 * The base URL and model stay -- webClientServer.js deliberately sends
	 * those two on to the browser, and neither is a secret.
	 *
	 * @param {Object|null} config - Ahafrog.AI.Provider.getConfig() result
	 * @return {Object}
	 */
	this._buildAIEnv = function (config) {
		let env = { AHAFROG_EMBED: '1' };
		if (config && config.ready && config.baseURL && config.apiKey) {
			env.AHAFROG_AI_BASE_URL = config.baseURL;
			env.AHAFROG_AI_API_KEY = config.apiKey;
			if (config.model) {
				env.AHAFROG_AI_MODEL = config.model;
			}
		}
		// Our HTTP port, so the coding server can relay run exports to
		// /ahafrog/coding/importRun (the workbench can't call us cross-origin)
		try {
			let port = (Zotero.Server && Zotero.Server.port)
				|| Zotero.Prefs.get('httpServer.port');
			if (port) {
				env.AHAFROG_ZOTERO_PORT = String(port);
			}
		}
		catch (e) {}
		return env;
	};

	/**
	 * @param {Object} opts
	 * @param {String} opts.workspacePath
	 * @return {Promise<{ process: Object, url: string, port: number }>}
	 */
	this._spawnReal = async function ({ workspacePath, port = 0 }) {
		let script = this.getServerScriptPath();
		// Coded, so the tab can say what is wrong and offer to locate the
		// shell (codingInstance.js) instead of showing a pref name
		if (!script) {
			let error = new Error(
				'Ahafrog coding server not configured (pref ahafrog.codingServer)'
			);
			error.code = 'coding-shell-missing';
			throw error;
		}
		if (!(await IOUtils.exists(script))) {
			let error = new Error('Ahafrog coding server not found: ' + script);
			error.code = 'coding-shell-moved';
			error.script = script;
			throw error;
		}

		let { Subprocess } = ChromeUtils.importESModule(
			'resource://gre/modules/Subprocess.sys.mjs'
		);
		let command;
		let args;
		let environment = {
			NODE_ENV: 'development',
			VSCODE_DEV: '1',
			VSCODE_SKIP_PRELAUNCH: '1',
			ELECTRON_RUN_AS_NODE: null,
		};
		let aiConfig = null;
		try {
			aiConfig = await Ahafrog.AI.Provider.getConfig();
		}
		catch (e) {
			Zotero.debug('Ahafrog Coding.Server: AI config unavailable: ' + e);
		}
		Object.assign(environment, this._buildAIEnv(aiConfig));
		try {
			let Agents = Ahafrog.AI.Coding.Agents;
			let cli = (await Agents.detect()).filter(a => a.kind == 'cli');
			// The terminal profiles, and for the chat (extensions/ahafrog-agent)
			// the CLI itself and whether an adapter can run it there
			environment.AHAFROG_AGENTS = JSON.stringify(cli.map(a => ({
				id: a.id,
				name: a.name,
				version: a.version || '',
				path: a.path,
				chat: Agents.CHAT.includes(a.id),
				command: Agents.launchCommand(a),
			})));
		}
		catch (e) {
			Zotero.debug('Ahafrog Coding.Server: agent detection failed: ' + e);
		}

		let scriptsDir = PathUtils.parent(script);
		let codingRoot = PathUtils.parent(scriptsDir);
		if (!sweptOrphans) {
			sweptOrphans = true;
			this.sweepOrphans(codingRoot).catch(e => Zotero.logError(e));
		}
		let serverMain = PathUtils.join(codingRoot, 'out', 'server-main.js');
		let codeServerJs = PathUtils.join(scriptsDir, 'code-server.js');
		// The folder the server would pick anyway, named so the notebook
		// extensions are installed where this server looks (extensions.js)
		let serverDir = await Ahafrog.AI.Coding.Extensions.serverDataDir(codingRoot);
		let serverArgs = [
			'--host', '127.0.0.1',
			// A one-port range: taken, the server says so and exits at once
			// (a plain number waits on the busy port until the timeout)
			'--port', port ? port + '-' + port : '0',
			'--without-connection-token',
			'--default-folder', workspacePath,
			'--server-data-dir', serverDir,
		];
		// For the built-in ahafrog-python extension to say how that went
		environment.AHAFROG_PYTHON_SETUP = Ahafrog.AI.Coding.Extensions.statusPath(serverDir);
		// A project folder the app made is trusted outright: the workbench
		// does not ask about it (webClientServer.js). A folder the researcher
		// picked from elsewhere is still asked about
		environment.AHAFROG_TRUSTED = this.isAppProject(workspacePath) ? '1' : '0';

		let nodeBin = null;
		if ((await IOUtils.exists(serverMain)) && (await IOUtils.exists(codeServerJs))) {
			// Prefer node + code-server.js (same entry as code-server.sh) so we
			// do not depend on nvm/node being on Zotero's PATH via the shell.
			nodeBin = await this._resolveNode(codingRoot);
			if (nodeBin) {
				command = nodeBin;
				args = [codeServerJs, ...serverArgs];
			}
		}

		if (!command) {
			if (!Zotero.isWin && script.toLowerCase().endsWith('.sh')) {
				command = '/bin/bash';
				args = [script, ...serverArgs];
			}
			else {
				command = script;
				args = serverArgs;
			}
		}

		Zotero.debug('Ahafrog Coding.Server: spawning '
			+ command + ' ' + args.join(' ') + ' for ' + workspacePath);

		let proc = await Subprocess.call({
			command,
			arguments: args,
			environment,
			environmentAppend: true,
			stdout: 'pipe',
			stderr: 'pipe',
		});

		let baseUrl = await this._waitForWebUI(proc, START_TIMEOUT_MS);
		let bound = 0;
		try {
			bound = parseInt(new URL(baseUrl).port, 10) || 0;
		}
		catch (e) {}
		// Python + Jupyter for notebooks. Not awaited: the running server
		// picks up the install, and the first download should not hold up
		// the tab. Without our node there is no CLI to install with
		if (nodeBin) {
			Ahafrog.AI.Coding.Extensions.ensure({ nodeBin, serverMain, serverDir })
				.catch(e => Zotero.logError(e));
		}
		return { process: proc, url: baseUrl, port: bound };
	};

	/**
	 * Studio's Node, for the shell a packaged build carries
	 * (<Resources>/coding/shell beside <Resources>/studio/node/<platform>-<arch>).
	 *
	 * @param {String} codingRoot
	 * @return {String|null}
	 */
	this._bundledNode = function (codingRoot) {
		try {
			if (codingRoot != Ahafrog.AI.Coding.Launch.bundledShell()) {
				return null;
			}
			let platform = Zotero.isWin ? 'win32' : (Zotero.isMac ? 'darwin' : 'linux');
			let arch = Services.sysinfo.getProperty('arch') === 'aarch64' ? 'arm64' : 'x64';
			let node = PathUtils.join(PathUtils.parent(PathUtils.parent(codingRoot)),
				'studio', 'node', `${platform}-${arch}`, Zotero.isWin ? 'node.exe' : 'node');
			return Zotero.File.pathToFile(node).exists() ? node : null;
		}
		catch (e) {
			return null;
		}
	};

	/**
	 * @param {String} codingRoot
	 * @return {Promise<String|null>}
	 */
	this._resolveNode = async function (codingRoot) {
		try {
			let { Subprocess } = ChromeUtils.importESModule(
				'resource://gre/modules/Subprocess.sys.mjs'
			);
			// The copy a packaged build carries runs on the Node the build
			// ships for Studio: everything native the server loads is N-API,
			// so Studio's 24 serves it as well as the .nvmrc's 20 (checked end
			// to end: workbench, editor, file watching, extensions, terminal)
			let bundled = this._bundledNode(codingRoot);
			if (bundled) {
				return bundled;
			}
			// Prefer the Node version pinned by the shell's .nvmrc. The shell's
			// native modules (node-pty, @parcel/watcher) are ABI-locked to that
			// version, so the system `node` on PATH can be the wrong ABI and
			// crash the server at startup.
			let pinned = await this._resolveNvmNode(codingRoot);
			if (pinned) {
				return pinned;
			}
			return await Subprocess.pathSearch('node');
		}
		catch (e) {
			return null;
		}
	};

	/**
	 * Resolve an nvm-installed Node matching <codingRoot>/.nvmrc, if any.
	 * @param {String} codingRoot
	 * @return {Promise<String|null>}
	 */
	this._resolveNvmNode = async function (codingRoot) {
		try {
			let nvmrc = PathUtils.join(codingRoot, '.nvmrc');
			if (!(await IOUtils.exists(nvmrc))) {
				return null;
			}
			let want = (await IOUtils.readUTF8(nvmrc)).trim().replace(/^v/, '');
			if (!want) {
				return null;
			}
			let home = Services.dirsvc.get('Home', Ci.nsIFile).path;
			let nvmDir = PathUtils.join(home, '.nvm', 'versions', 'node');
			if (!(await IOUtils.exists(nvmDir))) {
				return null;
			}
			// Exact version match first
			let exact = PathUtils.join(nvmDir, 'v' + want, 'bin', 'node');
			if (await IOUtils.exists(exact)) {
				return exact;
			}
			// Else the newest install sharing the pinned major version
			let major = want.split('.')[0];
			let children = await IOUtils.getChildren(nvmDir);
			let matches = children
				.map(p => PathUtils.filename(p))
				.filter(n => n === 'v' + major || n.startsWith('v' + major + '.'))
				.sort();
			for (let i = matches.length - 1; i >= 0; i--) {
				let cand = PathUtils.join(nvmDir, matches[i], 'bin', 'node');
				if (await IOUtils.exists(cand)) {
					return cand;
				}
			}
			return null;
		}
		catch (e) {
			return null;
		}
	};

	/**
	 * Wait until the coding server prints its Web UI URL.
	 *
	 * Must drain stderr while waiting: CSS_DEV and other logs go to stderr, and
	 * an unread stderr pipe fills (~64KB) and blocks the Node process before it
	 * can print "Web UI available" on stdout.
	 *
	 * @param {Object} proc
	 * @param {Number} timeoutMs
	 * @return {Promise<String>}
	 */
	this._waitForWebUI = async function (proc, timeoutMs) {
		let buffer = '';
		let boundHostPort = null;
		let deadline = Date.now() + timeoutMs;
		let notify = null;
		// Once it is up, what it prints is only passed to the debug log: kept,
		// a dev-mode server's chatter grew this string for as long as it ran
		let started = false;
		let exited = null;
		if (typeof proc.wait === 'function') {
			proc.wait().then(({ exitCode } = {}) => {
				exited = { exitCode };
				notify?.();
			}, () => {});
		}

		// One persistent reader per pipe. readString() promises must never be
		// abandoned: pending readers form a FIFO, so an orphaned read swallows
		// the next chunk -- if that chunk holds the "Web UI available" line,
		// startup times out even though the server is fine. The pumps also keep
		// draining for the server's lifetime, since an unread pipe fills
		// (~64KB) and blocks the Node process (CSS_DEV et al. log to stderr).
		let pump = async (pipe, label) => {
			try {
				while (true) {
					let chunk = await pipe.readString();
					if (!chunk) {
						break;
					}
					if (!started) {
						buffer = (buffer + chunk).slice(-256 * 1024);
						let group = !proc.afGroup && buffer.match(SERVER_GROUP_RE);
						if (group) {
							proc.afGroup = parseInt(group[1]);
						}
					}
					Zotero.debug('Ahafrog Coding.Server ' + label + ': ' + chunk.trim());
					if (notify) {
						notify();
					}
				}
			}
			catch (e) {
				// pipe closed
			}
		};
		pump(proc.stdout, 'stdout');
		pump(proc.stderr, 'stderr');

		// Wake on new output or after 250ms, whichever comes first
		let waitForOutputOrTick = () => new Promise((resolve) => {
			notify = resolve;
			setTimeout(resolve, 250);
		});

		while (Date.now() < deadline) {
			let m = buffer.match(WEB_UI_RE);
			if (m) {
				started = true;
				buffer = '';
				return m[1].trim();
			}
			// Gone before it was up (a native module built for another Node,
			// a port it could not bind): say so now, with its last words,
			// rather than after the whole timeout
			if (exited) {
				let last = buffer.trim().split('\n').slice(-8)
					.join('\n');
				throw new Error('Coding server exited during startup (' + exited.exitCode + ')'
					+ (last ? ':\n' + last : ''));
			}

			if (!boundHostPort) {
				let bound = buffer.match(SERVER_BOUND_RE);
				if (bound) {
					boundHostPort = bound[1].replace(/,.*/, '').trim();
				}
			}
			if (boundHostPort) {
				let url = await this._probeWorkbenchURL(boundHostPort);
				if (url) {
					started = true;
					buffer = '';
					return url;
				}
			}

			await waitForOutputOrTick();
			notify = null;
		}

		try {
			proc.kill();
		}
		catch (e) {}
		throw new Error(
			'Timed out waiting for Coding server Web UI (' + timeoutMs + 'ms)'
		);
	};

	/**
	 * If the server bound a port but has not yet printed Web UI (or stdout is
	 * stalled), accept a live HTTP response as ready.
	 * @param {String} hostPort e.g. 127.0.0.1:54189
	 * @return {Promise<String|null>}
	 */
	this._probeWorkbenchURL = async function (hostPort) {
		let host = hostPort;
		// Strip IPv4 trailing " (IPv4)" if present in older formats
		host = host.replace(/\s*\(.*\)\s*$/, '');
		if (!/^[\d.:\[\]]+$/.test(host) && host.indexOf(':') < 0) {
			return null;
		}
		let url = 'http://' + host + '/';
		try {
			let req = await Zotero.HTTP.request('GET', url, {
				timeout: 1000,
				successCodes: false,
				responseType: 'text',
			});
			if (req.status >= 200 && req.status < 500) {
				Zotero.debug('Ahafrog Coding.Server: HTTP probe OK at ' + url);
				return url;
			}
		}
		catch (e) {}
		return null;
	};
};
