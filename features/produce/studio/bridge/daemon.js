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
 * Running the Studio daemon.
 *
 * Studio's surface is the design workspace in features/produce/studio/workspace -- a
 * local HTTP daemon that serves a static web UI. That is the same shape as the
 * Coding shell, so this is deliberately the same design: spawn the process,
 * read the URL it prints, hand the URL to a remote <browser>.
 *
 * Refcounted rather than one-per-tab: the daemon is a single workspace service,
 * and a second copy would fight the first over its data directory.
 *
 * @namespace
 */
Ahafrog.Studio = Ahafrog.Studio || {};

Ahafrog.Studio.Daemon = new function () {
	// The one running daemon, or null
	var _session = null;
	// How many tabs are currently holding it open
	var _holders = 0;
	// The start in progress, so a second caller waits for it rather than
	// spawning a second daemon onto the same port and data directory
	var _starting = null;
	// Set by tests to skip the real Subprocess
	this._spawnForTest = null;

	// The daemon announces itself on stdout as
	//   [od] listening on http://127.0.0.1:7391
	const URL_LINE = /listening on\s+(https?:\/\/\S+)/i;
	// Long enough for a cold start on a slow disk, short enough that a daemon
	// that will never come up does not hang the tab forever
	const READY_TIMEOUT_MS = 60000;
	// Where a daemon started by anything other than this app will be listening.
	// Matches runDaemonStart's own default (OD_PORT ?? 7456).
	const DEFAULT_PORT = 7456;
	// Answers {"ok":true,...}. Distinguishing enough that we do not adopt some
	// unrelated server that happens to hold the port.
	const HEALTH_PATH = '/api/health';
	// Where the workspace lives: packed beside the app, or as source in the
	// repository
	const WORKSPACE_DIRS = ['studio', 'features/produce/studio/workspace'];

	/**
	 * Where the built workspace lives.
	 *
	 * Searched rather than configured, for the same reasons the Coding bridge
	 * searches: the dev profile sits inside the repo, and a packaged build has
	 * it beside the app. Returns null when it simply is not there -- a checkout
	 * whose workspace has not been built yet is a normal case, not an error.
	 *
	 * @return {String|null} path to apps/daemon/dist/cli.js
	 */
	this.findCLI = function () {
		let bases = [];
		try {
			// <repo>/.ahafrog-dev-profile -> <repo>
			bases.push(PathUtils.parent(Zotero.Profile.dir));
		}
		catch (e) {}
		try {
			// Started from the repository -- the dev and test case
			bases.push(Services.dirsvc.get('CurWorkD', Ci.nsIFile).path);
		}
		catch (e) {}
		try {
			// The app's own folders, then every folder above it. A dev build
			// lives at <repo>/dist/app/staging/AhaFrog-Research.app, so the
			// repository is found from the app itself -- not only when the app
			// happens to be started from inside the repository (Finder, `open`
			// and the Dock all start it from /)
			let dir = Services.dirsvc.get('GreD', Ci.nsIFile).path;
			for (let depth = 0; dir && depth < 8; depth++) {
				bases.push(dir);
				let parent = PathUtils.parent(dir);
				dir = parent && parent != dir ? parent : null;
			}
		}
		catch {}
		// Two layouts, in this order. The packed one wins: if the app shipped a
		// Studio, that is the one it was tested with -- a stale working tree
		// beside it must not silently take over.
		//   <base>/studio/apps/daemon/dist/cli.js   packed with the app
		//   <repo>/features/produce/studio/workspace/...   the source in the repository
		// The old untracked copy is reference material now
		// (docs/references/open-design) and is never run.
		for (let prefix of WORKSPACE_DIRS) {
			for (let base of bases) {
				try {
					let candidate = PathUtils.join(
						base, ...prefix.split('/'), 'apps', 'daemon', 'dist', 'cli.js');
					if (Zotero.File.pathToFile(candidate).exists()) {
						return candidate;
					}
				}
				catch (e) {}
			}
		}
		return null;
	};

	/**
	 * The node runtime shipped beside the daemon, if there is one.
	 *
	 * Preferred over PATH, and not as a nicety: the daemon loads nine native
	 * modules (better-sqlite3 among them) that are compiled against one ABI. A
	 * user's own node is whatever they happen to have, and a mismatch does not
	 * fail at install -- it starts and then crashes. Shipping the runtime is
	 * what makes those modules a known quantity.
	 *
	 * Layout mirrors the Coding shell's convention:
	 *   <studio>/node/<platform>-<arch>/node
	 *
	 * @return {String|null}
	 */
	this.findNode = function () {
		let cli = this.findCLI();
		if (!cli) {
			return null;
		}
		// <studio>/apps/daemon/dist/cli.js -> <studio>
		let studioRoot = PathUtils.parent(PathUtils.parent(PathUtils.parent(
			PathUtils.parent(cli))));
		let platform = Zotero.isWin ? 'win32' : (Zotero.isMac ? 'darwin' : 'linux');
		let arch = Services.sysinfo.getProperty('arch') === 'aarch64' ? 'arm64' : 'x64';
		let name = Zotero.isWin ? 'node.exe' : 'node';
		for (let dir of [`${platform}-${arch}`, platform]) {
			try {
				let candidate = PathUtils.join(studioRoot, 'node', dir, name);
				if (Zotero.File.pathToFile(candidate).exists()) {
					return candidate;
				}
			}
			catch (e) {}
		}
		return null;
	};

	/**
	 * Whether Studio can run at all here.
	 *
	 * @return {Boolean}
	 */
	this.isAvailable = function () {
		// An injected spawner is a daemon by definition -- without this the
		// availability gate rejects every test before the stub is ever reached
		return typeof this._spawnForTest === 'function' || !!this.findCLI();
	};

	/**
	 * Start the daemon, or take a reference on the one already running.
	 *
	 * @return {Promise<Object>} { url, port }
	 */
	this.acquire = async function () {
		if (_session) {
			_holders++;
			return _session;
		}
		// The Studio tab and a Draw or Office agent panel can both ask while
		// the daemon is still coming up. Each used to spawn its own; the second
		// died on EADDRINUSE and its panel reported the daemon as broken.
		if (_starting) {
			let session = await _starting;
			_holders++;
			return session;
		}
		_starting = this._start();
		try {
			_session = await _starting;
		}
		finally {
			_starting = null;
		}
		_holders = 1;
		return _session;
	};

	this._start = async function () {
		if (typeof this._spawnForTest === 'function') {
			return this._spawnForTest();
		}
		// A daemon outliving the app that started it is the normal case, not an
		// error: it is a workspace service, the app is one of its clients, and
		// the previous run may simply have been closed. Spawning a second one
		// then guarantees an EADDRINUSE death whose only symptom was "Studio
		// daemon exited before it was ready" -- the bind error never surfaced.
		// Adopt the running one instead.
		let session = await this._probeExisting() || await this._spawnReal();
		// Before the tab loads: the web UI reads the agent from the daemon's
		// app-config when it starts, so writing it afterwards would only show
		// on the next visit
		await this.applyAgentRoute(session.url);
		return session;
	};

	/**
	 * Tell Open Design which local agent to run, from Settings -> AI.
	 *
	 * Only when Studio is in agent mode AND the user picked a specific agent:
	 * "first one found" is what Open Design already does on its own, and
	 * writing it here would overwrite a pick the user made inside Studio on
	 * every launch. Agents Open Design has no runtime for are skipped.
	 *
	 * Never throws -- a Studio that opens on its own default agent is better
	 * than a Studio that does not open.
	 *
	 * @param {String} url - the daemon's origin
	 * @return {Promise<String|null>} the runtime id written, or null
	 */
	this.applyAgentRoute = async function (url) {
		try {
			let Routing = Ahafrog.AI.Routing;
			if (!url || !Routing || Routing.modeFor('studio') !== 'agent') {
				return null;
			}
			let pick = Routing.agentPref('studio');
			if (!pick || pick === 'none') {
				return null;
			}
			let agent = await Routing.agentFor('studio');
			let runtime = agent && agent.id === pick ? Routing.studioRuntimeID(agent.id) : null;
			if (!runtime) {
				Zotero.debug(`Studio: no Open Design runtime for agent '${pick}'; leaving Studio's own pick`);
				return null;
			}
			await Zotero.HTTP.request('PUT', url.replace(/\/+$/, '') + '/api/app-config', {
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ agentId: runtime }),
				timeout: 5000,
				errorDelayMax: 0,
				successCodes: [200]
			});
			Zotero.debug(`Studio: agent set to ${runtime}`);
			return runtime;
		}
		catch (e) {
			Zotero.logError(e);
			return null;
		}
	};

	/**
	 * The daemon someone else already started, or null.
	 *
	 * @return {Promise<Object|null>} { process: null, url, port } when adopted
	 */
	this._probeExisting = async function () {
		let port = Number(Services.env?.get('OD_PORT')) || DEFAULT_PORT;
		let url = `http://127.0.0.1:${port}`;
		try {
			let res = await Zotero.HTTP.request('GET', url + HEALTH_PATH, {
				timeout: 2000,
				errorDelayMax: 0,
				successCodes: [200]
			});
			if (!JSON.parse(res.responseText)?.ok) {
				return null;
			}
		}
		catch (e) {
			// Nothing there, or something there that is not a Studio daemon.
			// Either way we start our own.
			return null;
		}
		Zotero.debug('Studio: adopting the daemon already listening on ' + url);
		// process stays null on purpose: release() must not kill a daemon this
		// app did not start -- another window may still be using it
		return { process: null, url, port, adopted: true };
	};

	/**
	 * The running daemon, or null.
	 *
	 * Lets a reader ask what Studio has without being able to start it.
	 *
	 * @return {Object|null} { url, port }
	 */
	this.currentSession = function () {
		return _session;
	};

	/**
	 * Drop a reference; the daemon stops when the last tab lets go.
	 */
	/**
	 * Drop every reference and stop the daemon regardless of the count.
	 *
	 * A test that fails between acquire and release leaks the process, and the
	 * next run finds its data directory held and exits before it is ready --
	 * which reads as "the daemon is broken" rather than "the last run leaked".
	 */
	this.forceRelease = function () {
		_holders = 0;
		this.release();
	};

	this.release = function () {
		if (!_session) {
			return;
		}
		_holders = Math.max(0, _holders - 1);
		if (_holders > 0) {
			return;
		}
		try {
			_session.process?.kill();
		}
		catch (e) {
			Zotero.logError(e);
		}
		_session = null;
	};

	/**
	 * What the design agent must never write: the Zotero data directory, the
	 * profile, and the projects root (its own studio/ excepted, by the daemon).
	 *
	 * @return {String[]}
	 */
	this.protectedDirs = function () {
		let dirs = [];
		for (let get of [
			() => Zotero.DataDirectory.dir,
			() => Zotero.Profile.dir,
			() => Ahafrog.Projects?.getRoot(),
		]) {
			try {
				let dir = get();
				if (dir && !dirs.includes(dir)) {
					dirs.push(dir);
				}
			}
			catch (e) {}
		}
		return dirs;
	};

	/**
	 * Where the daemon keeps its projects, conversations and settings.
	 *
	 * Left to itself it uses <its own tree>/.od, so the data moved whenever
	 * the code did: a packed app, the repository's workspace and the old
	 * open-design/ copy each had their own, and switching between them looked
	 * like every design had been lost. Pinned under the Zotero data directory
	 * instead, beside the library it designs from.
	 *
	 * The first time, an existing <tree>/.od is copied in -- copied, not moved,
	 * so the old tree still runs on what it had.
	 *
	 * @param {String} cli - the daemon about to be spawned
	 * @return {Promise<String>}
	 */
	this.dataDir = async function (cli) {
		let dir = PathUtils.join(Zotero.DataDirectory.dir, 'studio');
		if (await IOUtils.exists(dir)) {
			return dir;
		}
		// <tree>/apps/daemon/dist/cli.js -> <tree>; then the old open-design/
		// copy, which is where the user's work has been -- beside the
		// repository, or moved into docs/references/
		let tree = PathUtils.parent(PathUtils.parent(PathUtils.parent(PathUtils.parent(cli))));
		let sources = [PathUtils.join(tree, '.od')];
		let up = tree;
		for (let i = 0; up && i < 6; i++) {
			sources.push(PathUtils.join(up, 'docs', 'references', 'open-design', '.od'));
			sources.push(PathUtils.join(up, 'open-design', '.od'));
			up = PathUtils.parent(up);
		}
		for (let source of sources) {
			try {
				if (await IOUtils.exists(PathUtils.join(source, 'app.sqlite'))) {
					// Through a side name: a copy cut short must not leave a
					// half-filled dir that every later start then trusts
					let partial = dir + '.partial';
					await IOUtils.remove(partial, { recursive: true, ignoreAbsent: true });
					await IOUtils.copy(source, partial, { recursive: true });
					await IOUtils.move(partial, dir);
					Zotero.debug(`Studio: carried the design data over from ${source}`);
					return dir;
				}
			}
			catch (e) {
				Zotero.logError(e);
			}
		}
		await IOUtils.makeDirectory(dir, { createAncestors: true });
		return dir;
	};

	this._spawnReal = async function () {
		let cli = this.findCLI();
		if (!cli) {
			// Two genuinely different situations, and one message cannot
			// describe both. In a checkout the workspace is there but may not
			// be built; in a packaged app it is staged into the bundle at
			// build time (dist/app/scripts/stage_studio) and its absence means
			// the build left it out -- telling that user to run `npm run build`
			// in a directory they do not have is not a diagnosis. The
			// user-facing side of this is the localised `studio-unavailable`;
			// this message is what lands in the log.
			throw new Error(Zotero.isSourceBuild
				? 'Studio daemon not found -- run `npm run build` in '
					+ 'features/produce/studio/workspace'
				: 'Studio was not included in this build: there is no workspace '
					+ 'at <app>/Contents/Resources/studio. Builds stage one '
					+ 'there unless STUDIO=0 in dist/app/config.sh, or staging '
					+ 'failed -- the build log says which.');
		}
		let { Subprocess } = ChromeUtils.importESModule(
			'resource://gre/modules/Subprocess.sys.mjs');
		let node = this.findNode();
		if (!node) {
			node = await Subprocess.pathSearch('node').catch(() => null);
		}
		if (!node) {
			throw new Error('Studio needs a Node runtime and found none: no '
				+ 'node under ' + (Zotero.isSourceBuild ? 'the workspace' : 'the app bundle')
				+ ' and none on PATH. Install Node, or put a runtime at '
				+ '<studio>/node/<platform>-<arch>/node.');
		}

		let proc = await Subprocess.call({
			command: node,
			// --no-open: the UI belongs in our tab, not in the user's browser
			arguments: [cli, '--host', '127.0.0.1', '--no-open'],
			workdir: PathUtils.parent(PathUtils.parent(PathUtils.parent(cli))),
			stderr: 'stdout',
			stdout: 'pipe',
			// Folders no design agent may write, whatever its project: the
			// library, the profile and every research project. The daemon
			// keeps the agent's own studio/ writable (write-sandbox.ts)
			environment: {
				OD_AGENT_PROTECTED_DIRS: this.protectedDirs().join(':'),
				OD_DATA_DIR: await this.dataDir(cli),
			},
			environmentAppend: true,
		});

		let url = await this._readURL(proc);
		// The skin is applied by the Studio tab (studioTab.js), not here: the
		// daemon also serves the agent panels of Draw and Office, which show no
		// workspace page and have no reason to register its global user sheet
		return { process: proc, url, port: Number(new URL(url).port) };
	};

	/**
	 * Wait for the line the daemon prints when it is listening.
	 *
	 * Reads to a resolution rather than polling a port: a port that answers
	 * before the daemon has mounted its routes gives a tab that loads a 404 and
	 * looks like a white screen.
	 */
	this._readURL = function (proc) {
		return new Promise((resolve, reject) => {
			let done = false;
			let buffer = '';
			let timer = setTimeout(() => {
				if (!done) {
					done = true;
					try {
						proc.kill();
					}
					catch (e) {}
					reject(new Error('Studio daemon printed no URL within '
						+ (READY_TIMEOUT_MS / 1000) + 's'));
				}
			}, READY_TIMEOUT_MS);

			let pump = async () => {
				while (!done) {
					let chunk = await proc.stdout.readString();
					if (!chunk) {
						break;
					}
					buffer += chunk;
					Zotero.debug('Studio daemon: ' + chunk.trim(), 4);
					let m = URL_LINE.exec(buffer);
					if (m) {
						done = true;
						clearTimeout(timer);
						resolve(m[1].replace('localhost', '127.0.0.1'));
						return;
					}
				}
				if (!done) {
					done = true;
					clearTimeout(timer);
					// The daemon's own output is the diagnosis and it used to go
					// only to Zotero.debug level 4, so the user saw a sentence
					// that named no cause. An EADDRINUSE hid behind this for a
					// whole session. Carry the tail of what it actually said.
					let said = buffer.trim().split('\n').slice(-6).join('\n');
					reject(new Error('Studio daemon exited before it was ready'
						+ (said ? ':\n' + said : ' and printed nothing')));
				}
			};
			pump().catch(reject);
		});
	};

	// Visible to tests so a failure can be told apart from a timeout
	this._readURLForTest = this._readURL;
};

/**
 * Reading what Studio has produced.
 *
 * The read side of the Studio edge, shaped like the Coding one: other surfaces
 * can see the work without knowing how Studio runs. One-directional on purpose
 * -- Studio does not know this exists.
 *
 * @namespace
 */
Ahafrog.Studio.Projects = new function () {

	/**
	 * The design projects in the running workspace.
	 *
	 * Returns null -- not an empty list -- when the daemon is not running.
	 * Nothing here starts it: spawning a workspace process to populate a pane
	 * nobody asked for is not a reasonable thing for a sidebar to do, and "no
	 * projects" would be a lie when the truth is "not looked".
	 *
	 * @return {Promise<Array|null>}
	 */
	this.list = async function () {
		let session = Ahafrog.Studio.Daemon.currentSession();
		if (!session) {
			return null;
		}
		try {
			let xhr = await Zotero.HTTP.request('GET', session.url.replace(/\/?$/, '/') + 'api/projects', {
				responseType: 'json',
				timeout: 5000
			});
			let projects = xhr.response?.projects;
			return Array.isArray(projects) ? projects : [];
		}
		catch (e) {
			// Kept on the namespace so a test can say which layer failed rather
			// than only that the answer was null
			this.lastError = String(e && (e.message || e));
			Zotero.debug('Studio: could not list projects -- ' + this.lastError);
			return null;
		}
	};
};

/**
 * Bringing a design back into the library.
 *
 * The return edge, and the mirror of Ahafrog.AI.Coding.RunImport: a design lands
 * as an ordinary attachment in a collection, because that is what the rest of
 * Zotero can search, cite, sync and export. Studio keeps its own copy; this is
 * not a move.
 *
 * @namespace
 */
Ahafrog.Studio.Import = new function () {
	// What marks an attachment as having come from Studio, so it is findable as
	// a design rather than by guessing at its filename
	const DESIGN_TAG = 'AI/Design';

	this.TAG = DESIGN_TAG;

	/**
	 * The files a design project produced.
	 *
	 * @param {String} projectID
	 * @return {Promise<Array|null>} null when the workspace is not running
	 */
	this.files = async function (projectID) {
		let session = Ahafrog.Studio.Daemon.currentSession();
		if (!session || !projectID) {
			return null;
		}
		try {
			let url = session.url.replace(/\/?$/, '/')
				+ 'api/projects/' + encodeURIComponent(projectID) + '/files';
			let xhr = await Zotero.HTTP.request('GET', url, {
				responseType: 'json',
				timeout: 10000
			});
			let files = xhr.response?.files;
			return Array.isArray(files) ? files : [];
		}
		catch (e) {
			this.lastError = String(e && (e.message || e));
			Zotero.debug('Studio: could not list project files -- ' + this.lastError);
			return null;
		}
	};

	/**
	 * Import a design project's entry file into a collection.
	 *
	 * Imports from the local path the daemon reports rather than re-downloading
	 * it over HTTP: the file is already on this disk, and a second copy fetched
	 * through the loopback would only be a chance for the two to differ.
	 *
	 * @param {Object} options
	 * @param {Integer} options.collectionID
	 * @param {String} options.projectID
	 * @param {String} [options.title]
	 * @return {Promise<Zotero.Item|null>}
	 */
	this.importProject = async function ({ collectionID, projectID, title } = {}) {
		let collection = Zotero.Collections.get(collectionID);
		if (!collection || !projectID) {
			return null;
		}
		let files = await this.files(projectID);
		if (!files?.length) {
			return null;
		}
		// The manifest names the entry; without one the first file is the only
		// defensible choice, and picking by extension would be a guess
		let entry = files.find(f => f.artifactManifest?.entry
			&& f.name === f.artifactManifest.entry) || files[0];
		if (!entry?.localPath) {
			return null;
		}
		if (!await IOUtils.exists(entry.localPath)) {
			Zotero.debug('Studio: design file is gone -- ' + entry.localPath);
			return null;
		}

		let attachment = await Zotero.Attachments.importFromFile({
			file: entry.localPath,
			title: title || entry.artifactManifest?.title || entry.name,
			contentType: (entry.mime || '').split(';')[0] || undefined,
			libraryID: collection.libraryID
		});
		attachment.addTag(DESIGN_TAG, 1);
		await attachment.saveTx();
		await Zotero.DB.executeTransaction(async () => {
			await collection.addItems([attachment.id]);
		});
		return attachment;
	};
};

/**
 * Grounding a design project in a library item.
 *
 * The design workspace has no idea Zotero exists, which is fine for a scratch
 * project and wrong for the thing that made the old item-scoped Studio worth
 * having: you opened it *on a paper* and it designed from that paper. Replacing
 * that surface without carrying this over would have removed the only reason a
 * design tool belongs inside a reference manager.
 *
 * @namespace
 */
Ahafrog.Studio.Grounding = new function () {
	// A project id has to be stable per item, or every open makes a new one.
	// Prefixed so an item-grounded project is recognisable in the workspace.
	this.projectIDFor = function (item) {
		return 'zotero-' + item.libraryID + '-' + item.key.toLowerCase();
	};

	/**
	 * What the design agent should know about this item.
	 *
	 * Metadata and abstract only. The full text is not sent: it can be a whole
	 * PDF, the daemon would carry it into every prompt, and the design task
	 * needs what the paper *is*, not every word of it.
	 */
	this.briefFor = function (item) {
		let parts = [];
		let title = item.getDisplayTitle();
		if (title) {
			parts.push(`Title: ${title}`);
		}
		let creators = item.getCreators().map(c => c.lastName || c.name).filter(Boolean);
		if (creators.length) {
			parts.push(`Authors: ${creators.slice(0, 8).join(', ')}`);
		}
		for (let field of ['date', 'publicationTitle', 'DOI']) {
			let v = item.getField(field);
			if (v) {
				parts.push(`${field}: ${v}`);
			}
		}
		let abstract = item.getField('abstractNote');
		if (abstract) {
			parts.push('\nAbstract:\n' + abstract);
		}
		return parts.join('\n');
	};

	/**
	 * Find or create the design project for an item.
	 *
	 * @param {Zotero.Item} item
	 * @return {Promise<String|null>} the project id
	 */
	/**
	 * Stage an item's main figures where the design agent can use them.
	 *
	 * The figures are the point. Studio here is for academic presentation --
	 * slides built from a paper -- and a deck about a paper that cannot show
	 * its figures is a deck about its abstract.
	 *
	 * They are copied out as files and handed over as a linked directory rather
	 * than inlined as base64: the agent needs a path it can put in an <img src>,
	 * and inlining would carry every figure into every turn of the conversation.
	 *
	 * @param {Zotero.Item[]} attachments - PDF attachments to draw figures from
	 * @param {String} projectID
	 * @return {Promise<Object>} { dir, figures: [{ file, number, itemTitle }] }
	 */
	this.stageFigures = async function (attachments, projectID) {
		let dir = PathUtils.join(Zotero.getTempDirectory().path,
			'studio-figures', projectID);
		await IOUtils.makeDirectory(dir, { createAncestors: true });
		let figures = [];
		let papers = [];

		for (let attachment of attachments) {
			let parent = attachment.parentItem;
			let title = parent ? parent.getDisplayTitle() : attachment.getDisplayTitle();
			let top;
			try {
				// Runs the ONNX detector when there is no cache yet; returns the
				// cached crops when there is
				top = await Ahafrog.AI.MainFigures.getTop(attachment, 4);
			}
			catch (e) {
				Zotero.debug('Studio: no figures for ' + attachment.key + ' -- ' + e);
				continue;
			}
			let mine = [];
			for (let fig of top || []) {
				if (!fig?.path) {
					continue;
				}
				// One flat directory, names carrying the provenance -- the agent
				// reads these names when it decides what a slide is about
				let name = `${attachment.key}-fig${fig.number || fig.id}.png`;
				try {
					await IOUtils.copy(fig.path, PathUtils.join(dir, name));
					let entry = {
						file: name,
						number: fig.number || fig.id,
						page: fig.page ?? null,
						itemTitle: title
					};
					figures.push(entry);
					mine.push(entry);
				}
				catch (e) {
					Zotero.debug('Studio: could not stage ' + fig.path + ' -- ' + e);
				}
			}

			// The text, because the agent cannot open a PDF. Zotero already
			// keeps a plain-text cache of every indexed attachment, so this is
			// a copy rather than an extraction.
			let textFile = null;
			try {
				let cache = Zotero.Fulltext.getItemCacheFile(attachment).path;
				if (await IOUtils.exists(cache)) {
					textFile = `${attachment.key}-text.txt`;
					await IOUtils.copy(cache, PathUtils.join(dir, textFile));
				}
			}
			catch (e) {
				Zotero.debug('Studio: no full text for ' + attachment.key + ' -- ' + e);
			}

			papers.push({
				key: attachment.key,
				title,
				metadata: parent ? this.briefFor(parent) : '',
				textFile,
				figures: mine
			});
		}

		// The index that ties it together. Without it the directory is a pile of
		// PNGs and a text dump, and which figure belongs to which paper -- or
		// which page it came off -- is not recoverable from the filenames alone.
		try {
			await IOUtils.writeUTF8(PathUtils.join(dir, 'papers.json'),
				JSON.stringify({ papers }, null, '\t'));
		}
		catch (e) {
			Zotero.debug('Studio: could not write papers.json -- ' + e);
		}
		return { dir, figures, papers };
	};

	/**
	 * The PDF attachments a scope covers.
	 *
	 * Either one item or a whole collection, because those are the two things a
	 * talk is ever about: this paper, or this body of work.
	 *
	 * @param {Object} scope - { item } or { collection }
	 * @return {Promise<Zotero.Item[]>}
	 */
	this.attachmentsFor = async function ({ item, items: chosen, collection } = {}) {
		let items = [];
		if (chosen?.length) {
			// A subset the user picked. Without this branch a multi-paper scope
			// fell through to an empty list and the deck came back "no PDF to
			// work from" -- with nothing to say that the choice had been dropped.
			items = chosen.filter(i => i && !i.deleted && i.isRegularItem?.());
		}
		else if (item) {
			items = [item];
		}
		else if (collection) {
			// SQL and getAsync rather than collection.getChildItems(), which
			// reaches for every item object and throws when they are not loaded
			// -- the trap that left the home screen blank at launch, and the
			// same one that would fire here on a workspace opened before the
			// library tree ever rendered.
			let ids = await Zotero.DB.columnQueryAsync(
				"SELECT itemID FROM collectionItems WHERE collectionID=? "
				+ "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
				[collection.id]
			);
			items = (await Zotero.Items.getAsync(ids || []))
				.filter(i => i && !i.deleted && i.isRegularItem());
		}
		// getBestAttachment() reads the child list and the item's own fields,
		// each of which throws UnloadedDataException if nobody has loaded it
		// yet. Getting the item objects is not the same as having their data --
		// load it here rather than relying on the library tree to have rendered
		// first. Loading every type costs one query per type for the scope, and
		// spares us discovering the next missing one in the field.
		await Zotero.Items.loadDataTypes(items);
		let out = [];
		for (let regular of items) {
			let best = await regular.getBestAttachment();
			if (best?.isPDFAttachment?.()) {
				out.push(best);
			}
		}
		return out;
	};

	/**
	 * The one reading of what a deck is about.
	 *
	 * Three shapes arrive here -- one paper, a subset the user picked, a whole
	 * folder -- and every place that had to tell them apart wrote its own
	 * `scope.item ? … : scope.collection.…`. A chosen subset has neither, so
	 * those places threw one after another: first the project id, then the
	 * project name, then the brief. Each was fixed where it broke, which is why
	 * the next one broke. This answers the question once.
	 *
	 * projectID is a getter: naming a scope is cheap, but identifying one reads
	 * item keys, and a caller that only wants to say "2 papers" should not have
	 * to have saved items to do it.
	 *
	 * @param {Object} scope - { item } | { items } | { collection }
	 * @return {Object|null} { kind, items, collection, projectID, name }
	 */
	this.describeScope = function (scope) {
		if (scope?.items?.length) {
			let items = scope.items;
			let keys = items.map(i => i.key).sort().join('-');
			return {
				kind: 'items',
				items,
				collection: scope.collection || null,
				// Derived from the papers themselves, so reopening the same
				// selection returns to the same deck rather than making another,
				// and two different selections cannot land on one
				get projectID() {
					return 'zotero-selection-' + items[0].libraryID + '-'
						+ Zotero.Utilities.Internal.md5(keys).slice(0, 12);
				},
				name: items.length === 1
					? items[0].getDisplayTitle()
					: items.length + ' papers'
			};
		}
		if (scope?.item) {
			let item = scope.item;
			return {
				kind: 'item',
				items: [item],
				collection: null,
				get projectID() {
					// Named rather than aliased through `this`: inside a getter
					// `this` is the object being returned, not Grounding
					return Ahafrog.Studio.Grounding.projectIDFor(item);
				},
				name: item.getDisplayTitle()
			};
		}
		if (scope?.collection) {
			let collection = scope.collection;
			return {
				kind: 'collection',
				items: null,
				collection: scope.collection,
				get projectID() {
					return 'zotero-collection-' + collection.libraryID + '-'
						+ collection.key.toLowerCase();
				},
				name: collection.name
			};
		}
		return null;
	};

	/**
	 * A slide deck project grounded in a paper, or in a collection of them.
	 *
	 * This is what Studio is for here: academic presentation. So the brief is
	 * not "here is a paper, design something" -- it names the figures, says
	 * where each came from, and says to build slides around them.
	 *
	 * @param {Object} scope - { item } or { collection }
	 * @param {Object} [options]
	 * @param {Function} [options.onProgress] - (done, total) while figures extract
	 * @return {Promise<Object|null>} { projectID, figures, attachments }
	 */
	this.ensureDeckProject = async function (scope, { onProgress } = {}) {
		let session = Ahafrog.Studio.Daemon.currentSession();
		if (!session) {
			return null;
		}
		let described = this.describeScope(scope);
		if (!described) {
			this.lastError = 'nothing to design';
			return null;
		}
		let attachments = await this.attachmentsFor(scope);
		if (!attachments.length) {
			this.lastError = 'no PDF to work from';
			return null;
		}

		// Detection is the slow part -- a vision model per page -- so it runs
		// before the project exists and reports as it goes. Doing it after would
		// leave a project on screen that cannot show anything yet.
		let done = 0;
		for (let attachment of attachments) {
			try {
				await Ahafrog.AI.MainFigures.ensure(attachment);
			}
			catch (e) {
				Zotero.debug('Studio: figure extraction failed for '
					+ attachment.key + ' -- ' + e);
			}
			onProgress?.(++done, attachments.length);
		}

		// Every deck is a new one. One design project per scope was reused for
		// each deck asked of the same papers or folder, and the deck skeleton
		// always starts as index.html -- so the second deck wrote over the first
		let now = new Date();
		let deckKey = described.projectID + '-' + now.getTime().toString(36);
		let staged = await this.stageFigures(attachments, deckKey);
		// Papers picked from an item menu come without their folder; the
		// project they are filed in is still the one the deck belongs to
		let collection = described.collection;
		for (let item of collection ? [] : described.items || []) {
			let id = item.getCollections?.()[0];
			collection = id && Zotero.Collections.get(id);
			if (collection) {
				break;
			}
		}
		collection = collection || null;
		// Chosen papers that belong to a project are designed in that project:
		// its own notes, canvases, data and the rest of its papers are linked
		// beside the staged ones. Without them the deck knows the papers and
		// nothing of what the user has made of them
		let projectDirs = await this.projectDirsFor(collection);
		let linkedDirs = [staged.dir, ...projectDirs];
		let name = `${described.name || deckKey} · ${deckStamp(now)}`;
		let pendingPrompt = this.deckBrief(scope, attachments, staged, projectDirs);
		let metadata = {
			kind: 'deck',
			nameSource: 'zotero',
			linkedDirs,
			zoteroScope: described.kind
		};

		let base = session.url.replace(/\/?$/, '/');
		let request = (method, path, body) => Zotero.HTTP.request(method, base + path, {
			body: JSON.stringify(body),
			headers: { 'Content-Type': 'application/json' },
			responseType: 'json',
			timeout: 20000
		});
		let deckDir = await this.deckFolderFor(collection, described.name || deckKey, now);
		try {
			if (deckDir) {
				// In the project's own studio/ folder, as a folder of its own:
				// the deck is the project's file, not a row in the daemon's
				// data directory the user never sees
				let imported = (await request('POST', 'api/import/folder', {
					baseDir: deckDir,
					name
				})).response?.project;
				if (!imported?.id) {
					throw new Error('the workspace did not take the folder ' + deckDir);
				}
				await request('PATCH', 'api/projects/' + encodeURIComponent(imported.id), {
					// PATCH replaces metadata wholesale: keep the daemon's keys
					metadata: { ...(imported.metadata || {}), ...metadata },
					pendingPrompt,
					customInstructions: this.DESIGN_RULES
				});
				return { projectID: imported.id, dir: deckDir, figures: staged.figures, attachments };
			}
			// Papers in no project: there is no folder to file the deck in
			await request('POST', 'api/projects', {
				id: deckKey,
				name,
				pendingPrompt,
				metadata,
				customInstructions: this.DESIGN_RULES
			});
			return { projectID: deckKey, dir: null, figures: staged.figures, attachments };
		}
		catch (e) {
			this.lastError = String(e && (e.message || e));
			Zotero.debug('Studio: could not create the deck project -- ' + this.lastError);
			if (deckDir) {
				// Left behind, the empty folder would read as a deck that is there
				await IOUtils.remove(deckDir, { recursive: true, ignoreAbsent: true }).catch(() => {});
			}
			return null;
		}
	};

	/**
	 * What every design agent is told on every turn, as the design project's
	 * custom instructions. The first prompt alone is not enough: a later
	 * request in the same project ("now make a poster") starts from the same
	 * index.html.
	 */
	this.DESIGN_RULES = 'This folder belongs to the user\'s research project and is saved as '
		+ 'their files. A new, separate design they ask for goes in a new subfolder '
		+ 'of its own, named after it (for example "lab-meeting-2026-11-02/index.html"). '
		+ 'Never overwrite, move or delete the files of another design; change an '
		+ 'existing design only when the user asks to change that design.';

	// 2026-11-02 2004: sorts by date, and two decks a minute apart differ
	function deckStamp(date) {
		let pad = n => String(n).padStart(2, '0');
		return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
			+ `${pad(date.getHours())}${pad(date.getMinutes())}`;
	}

	/**
	 * A new folder for one deck in the project's studio/ folder.
	 *
	 * @param {Zotero.Collection} [collection]
	 * @param {String} name - what the deck is about
	 * @param {Date} date
	 * @return {Promise<String|null>} null when the papers are in no project
	 */
	this.deckFolderFor = async function (collection, name, date) {
		if (!collection || !Ahafrog.Projects?.folderForKind) {
			return null;
		}
		try {
			let studioDir = await Ahafrog.Projects.folderForKind(collection, 'studio');
			// A paper title can run to two hundred characters
			let short = name.length > 60 ? name.slice(0, 60).trim() + '…' : name;
			let stem = Zotero.File.getValidFileName(`${short} ${deckStamp(date)}`);
			let dir = PathUtils.join(studioDir, stem);
			for (let n = 2; await IOUtils.exists(dir); n++) {
				dir = PathUtils.join(studioDir, `${stem} (${n})`);
			}
			await IOUtils.makeDirectory(dir, { createAncestors: true });
			return dir;
		}
		catch (e) {
			Zotero.debug('Studio: no studio folder for ' + collection.key + ' -- ' + e);
			return null;
		}
	};

	/**
	 * The folders of a collection's project the design agent should read:
	 * all of it -- papers, notes, canvases, data, documents, reports, code,
	 * subprojects -- but studio/ itself, which is the workspace.
	 *
	 * @param {Zotero.Collection} [collection]
	 * @return {Promise<String[]>}
	 */
	this.projectDirsFor = async function (collection) {
		if (!collection || !Ahafrog.Projects?.folderForKind) {
			return [];
		}
		try {
			let projectDir = PathUtils.parent(await Ahafrog.Projects.folderForKind(collection, 'studio'));
			return await Ahafrog.Projects.projectDirsIn(projectDir, { except: ['studio'] });
		}
		catch (e) {
			Zotero.debug('Studio: no project folder for ' + collection.key + ' -- ' + e);
			return [];
		}
	};

	/**
	 * The brief a slide deck is built from.
	 *
	 * Names every figure by file, number and source paper, because the agent
	 * has the directory but not the meaning of what is in it -- a folder of
	 * `ABC123-fig2.png` says nothing about which paper or which claim.
	 */
	this.deckBrief = function (scope, attachments, staged, projectDirs = []) {
		let parts = [
			'Build an academic presentation from the papers below.',
			'',
			'Everything you need is in the linked directory. Do not try to open '
				+ 'the PDFs -- they are not there, and you would not be able to '
				+ 'read them. The text has already been extracted for you.',
			'',
			'  papers.json          one entry per paper: title, metadata, the',
			'                       name of its text file, and its figures with',
			'                       figure number and source page',
			'  <key>-text.txt       the full text of that paper, plain text',
			'  <key>-figN.png       a main figure, already cropped out of the PDF'
		];

		let described = this.describeScope(scope);
		if (described?.kind === 'item') {
			parts.push('', 'Paper:', this.briefFor(described.items[0]));
		}
		else if (described?.kind === 'items') {
			parts.push('', `${described.items.length} papers, chosen from the library`
				+ (described.collection ? ` in the project “${described.collection.name}”.` : '.'));
		}
		else if (described) {
			parts.push('', `Collection: “${described.collection.name}”, `
				+ `${(staged.papers || []).length} papers.`);
		}

		for (let paper of staged.papers || []) {
			parts.push('', `— ${paper.title}`);
			if (paper.textFile) {
				parts.push(`  text: ${paper.textFile}`);
			}
			else {
				// Saying nothing here would have the agent assume there is text
				parts.push('  text: none — this PDF has not been indexed, so work '
					+ 'from its metadata and figures only');
			}
			for (let fig of paper.figures || []) {
				parts.push(`  figure ${fig.number}`
					+ (fig.page != null ? ` (page ${fig.page})` : '')
					+ `: ${fig.file}`);
			}
			if (!paper.figures?.length) {
				parts.push('  figures: none could be extracted');
			}
		}

		if (projectDirs.length) {
			parts.push('',
				'The project these papers belong to is linked too. It is the '
					+ "user's own work on them -- read it before designing, and "
					+ 'build the talk around what it says, not around the papers alone:');
			for (let dir of projectDirs) {
				let kind = PathUtils.filename(dir);
				parts.push(`  ${dir}  -- ${{
					papers: 'every paper in the project, one folder each (Author-Year-Title) '
						+ 'with its PDF, its text and figures in .ahafrog/, and what was made from it',
					notes: "the user's notes and conversations about the papers",
					canvas: "the user's canvases: how they connect the ideas",
					data: "the user's data and analysis results",
					reports: 'reports and reviews already written for this project',
					office: "the user's documents, spreadsheets and slides",
					latex: "the user's papers in LaTeX",
					draw: "the user's drawings and diagrams",
					code: "the project's code, notebooks and their outputs",
				}[kind] || 'part of the project (a subproject or the user\'s own folder)'}`);
			}
		}

		parts.push('',
			'Read the text before designing. A deck built from the abstract '
				+ 'alone is a deck about the abstract; the talk needs the '
				+ 'methods and the results.',
			'Show the figures. A slide about a result should carry the figure '
				+ 'that result came from, referenced by its file name.');
		return parts.join('\n');
	};

	/**
	 * The design project for a research project: lives in its studio/ folder
	 * and can see the rest of it.
	 *
	 * Opening Studio from a project used to rename the tab and do nothing else
	 * -- the workspace had no idea which papers, notes or canvases it was
	 * meant to design from, and whatever it made landed in the daemon's own data
	 * directory, nowhere near the project. So:
	 *
	 *   - the design project is a *folder import* rooted at <project>/studio,
	 *     so its files are the project's files and survive the daemon;
	 *   - each open refreshes <project>/studio/.ahafrog/ with the papers' text
	 *     and main figures, the same grounding Coding writes, because an agent
	 *     works by reading files;
	 *   - papers/, notes/, canvas/ and data/ are passed as linked directories,
	 *     which the daemon exposes read-only -- Studio can quote a note or reuse
	 *     a chart, and cannot rewrite them.
	 *
	 * The design project id is remembered in studio/.ahafrog/studio-project.json
	 * rather than derived: folder imports get a daemon-chosen id.
	 *
	 * @param {Zotero.Collection} collection
	 * @param {Object} [options]
	 * @param {Function} [options.onReady] - (id) once a project that already
	 *     existed is linked, before its grounding is refreshed. Reopening a
	 *     large project used to leave the tab on the workspace's home screen
	 *     for as long as every paper's text and figures took to copy.
	 * @return {Promise<String|null>} the design project id
	 */
	this.ensureWorkspaceProject = async function (collection, { onReady } = {}) {
		let session = Ahafrog.Studio.Daemon.currentSession();
		if (!session || !collection || !Ahafrog.Projects) {
			return null;
		}
		let base = session.url.replace(/\/?$/, '/');
		let request = (method, path, body) => Zotero.HTTP.request(method, base + path, {
			body: body ? JSON.stringify(body) : undefined,
			headers: body ? { 'Content-Type': 'application/json' } : undefined,
			responseType: 'json',
			timeout: 15000,
		});

		let studioDir = await Ahafrog.Projects.folderForKind(collection, 'studio');
		let projectDir = PathUtils.parent(studioDir);
		let metaDir = PathUtils.join(studioDir, '.ahafrog');
		let marker = PathUtils.join(metaDir, 'studio-project.json');
		await IOUtils.makeDirectory(metaDir, { createAncestors: true, ignoreExisting: true });

		let id = null;
		let created = false;
		try {
			id = (await IOUtils.readJSON(marker))?.id || null;
		}
		catch (e) {
			// No marker yet: the ordinary first open
		}
		let existing = null;
		if (id) {
			try {
				existing = (await request('GET', 'api/projects/' + encodeURIComponent(id))).response?.project;
			}
			catch (e) {
				// Only a 404 means the daemon lost it (its data dir was reset);
				// import again -- the files are in the folder, so nothing is
				// lost. A timeout or a busy daemon is not that: re-importing
				// then made a second design project for the same folder, and
				// the conversation in the first one vanished from view.
				if (e?.status != 404) {
					this.lastError = String(e && (e.message || e));
					Zotero.debug('Studio: could not reach the design project -- ' + this.lastError);
					return null;
				}
				id = null;
			}
		}
		if (!id) {
			try {
				let xhr = await request('POST', 'api/import/folder', {
					baseDir: studioDir,
					name: collection.name,
				});
				existing = xhr.response?.project;
				id = existing?.id || null;
			}
			catch (e) {
				this.lastError = String(e && (e.message || e));
				Zotero.debug('Studio: could not import the project folder -- ' + this.lastError);
				return null;
			}
			if (!id) {
				return null;
			}
			created = true;
			await IOUtils.writeJSON(marker, { id, collectionKey: collection.key });
		}

		// The whole project, read-only, but the workspace itself
		let linkedDirs = await Ahafrog.Projects.projectDirsIn(projectDir, { except: ['studio'] });
		try {
			await request('PATCH', 'api/projects/' + encodeURIComponent(id), {
				// Merged onto what the daemon has: PATCH replaces metadata
				// wholesale, and dropping its own keys would reset the project
				metadata: {
					...(existing?.metadata || {}),
					linkedDirs,
					nameSource: 'zotero',
					zoteroCollectionKey: collection.key,
					zoteroLibraryID: collection.libraryID,
				},
				// Every open: projects made before the rules existed get them too
				customInstructions: this.DESIGN_RULES,
				// Only on the first open: afterwards the conversation is the
				// user's, and re-seeding it would put words in their mouth
				...(created ? { pendingPrompt: this.workspaceBrief(collection) } : {}),
			});
		}
		catch (e) {
			Zotero.debug('Studio: could not link the project folders -- ' + e);
		}
		// A project opened before already has its grounding on disk, so it can
		// be shown now. A new one waits: its seeded prompt sends the agent to
		// .ahafrog/BRIEF.md, which must exist by the time the user sends it.
		if (!created) {
			try {
				onReady?.(id);
			}
			catch (e) {
				Zotero.logError(e);
			}
		}

		// Grounding is refreshed on every open: papers added to the project since
		// last time should be visible the next time the user designs from it.
		let pending = [];
		try {
			let project = await Ahafrog.AI.Coding.Project.buildFromCollection(collection);
			let grounding = await Ahafrog.AI.Coding.Project.writeGrounding(studioDir, project);
			await Ahafrog.AI.Coding.Project.write(studioDir, project);
			pending = grounding?.pendingAttachmentIDs || [];
			await IOUtils.writeUTF8(PathUtils.join(metaDir, 'BRIEF.md'),
				this.workspaceBrief(collection, project));
		}
		catch (e) {
			// Designing without the papers is worse than with them, but far
			// better than not opening at all
			Zotero.logError(e);
		}
		for (let attachmentID of pending) {
			Ahafrog.AI.Prepare?.enqueue?.(attachmentID);
		}
		return id;
	};

	/**
	 * What a design agent opening this project should know first.
	 *
	 * @param {Zotero.Collection} collection
	 * @param {Object} [project] - from Coding.Project.buildFromCollection()
	 * @return {String}
	 */
	this.workspaceBrief = function (collection, project) {
		let parts = [
			`This design workspace belongs to the research project “${collection.name}”.`,
			'',
			'Read .ahafrog/BRIEF.md and .ahafrog/project.json before designing.',
			'Each paper has its own folder in the project, papers/<Author-Year-Title>/,',
			'with its PDF, and in .ahafrog/ inside it:',
			'  text.txt              its full text',
			'  figures/fig-N.png     its main figures',
			'project.json gives each paper\'s exact paths.',
			'',
			'The rest of the project -- papers, notes, canvases, data, documents,',
			'reports, code -- is linked read-only. Read what bears on the request.',
			'Save what you make in this folder; it is the project’s studio/ folder.',
			'Each separate design goes in a subfolder of its own; never write over another design.',
		];
		if (project?.items?.length) {
			parts.push('', `Papers (${project.items.length}):`);
			for (let entry of project.items.slice(0, 40)) {
				parts.push(`- ${entry.title}`
					+ (entry.creators ? ` — ${entry.creators}` : '')
					+ (entry.year ? ` (${entry.year})` : '')
					+ (entry.text
						? `  [text: ${entry.text.startsWith('/') || /^[A-Za-z]:\\/.test(entry.text) ? entry.text : '.ahafrog/' + entry.text}]`
						: '  [text not ready yet]'));
			}
		}
		return parts.join('\n');
	};

	this.ensureProject = async function (item) {
		let session = Ahafrog.Studio.Daemon.currentSession();
		if (!session || !item?.isRegularItem?.()) {
			return null;
		}
		let id = this.projectIDFor(item);
		let base = session.url.replace(/\/?$/, '/');

		// Already there: reopening a paper must land on the work already done
		try {
			let existing = await Zotero.HTTP.request(
				'GET', base + 'api/projects/' + encodeURIComponent(id),
				{ responseType: 'json', timeout: 5000 });
			if (existing.status === 200) {
				return id;
			}
		}
		catch (e) {
			// A 404 is the ordinary case, not a failure
		}

		try {
			await Zotero.HTTP.request('POST', base + 'api/projects', {
				body: JSON.stringify({
					id,
					name: item.getDisplayTitle() || item.key,
					pendingPrompt: this.briefFor(item),
					metadata: {
						kind: 'other',
						nameSource: 'zotero',
						zoteroItemKey: item.key,
						zoteroLibraryID: item.libraryID
					}
				}),
				headers: { 'Content-Type': 'application/json' },
				responseType: 'json',
				timeout: 15000
			});
			return id;
		}
		catch (e) {
			this.lastError = String(e && (e.message || e));
			Zotero.debug('Studio: could not ground a project on the item -- '
				+ this.lastError);
			return null;
		}
	};
};
