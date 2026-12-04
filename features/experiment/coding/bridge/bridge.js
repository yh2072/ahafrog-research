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
 * Open a Collection as an Ahafrog Coding workspace (bind folder, write
 * project.json, open in-app Coding tab — or Electron when external).
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};
Ahafrog.AI.Coding = Ahafrog.AI.Coding || {};

Ahafrog.AI.Coding.Bridge = new function () {
	/**
	 * @param {String} collectionKey
	 * @return {Promise<void>}
	 */
	this.resetBinding = async function (collectionKey) {
		await Ahafrog.AI.Coding.Bindings.remove(collectionKey);
	};

	/**
	 * Show in a running Coding workspace the folder the project files pane
	 * just moved to: the project, or one paper's folder.
	 *
	 * Written to <workspace>/.ahafrog/follow.json, which the workbench's
	 * ahafrog-follow extension watches and reveals in its explorer -- the
	 * workbench is a separate server with no channel back to the app, and
	 * the folder is the one thing both already share. Nothing is written
	 * when no workspace for the project is open, or when the folder is not
	 * inside it (a workspace the user bound to a folder of their own).
	 *
	 * @param {Zotero.Collection} collection - the project
	 * @param {String} folder
	 * @return {Promise<Boolean>} whether it was handed over
	 */
	this.follow = async function (collection, folder) {
		let workspacePath = collection && await Ahafrog.AI.Coding.Bindings.get(collection.key);
		if (!workspacePath || !folder
				|| Ahafrog.AI.Coding.Server.getStatus(workspacePath).state != 'running') {
			return false;
		}
		if (folder != workspacePath && !folder.startsWith(workspacePath + (Zotero.isWin ? '\\' : '/'))) {
			return false;
		}
		let dir = PathUtils.join(workspacePath, '.ahafrog');
		await IOUtils.makeDirectory(dir, { ignoreExisting: true });
		await IOUtils.writeJSON(PathUtils.join(dir, 'follow.json'), { path: folder, at: Date.now() });
		return true;
	};

	/**
	 * @param {Zotero.Collection} collection
	 * @param {Object} [opts]
	 * @param {Window} [opts.window]
	 * @param {String} [opts.workspacePath] -- tests: skip FilePicker
	 * @param {Boolean} [opts.external] -- launch Electron instead of in-app tab
	 * @param {Boolean} [opts.pick] -- ask for a folder instead of using the
	 *   project's code/ (the "use a different folder" action)
	 * @return {Promise<void>}
	 */
	this.openCollection = async function (collection, {
		window: win,
		workspacePath: forcedPath,
		external = false,
		pick = false,
	} = {}) {
		let key = collection.key;
		let existed = await Ahafrog.AI.Coding.Bindings.get(key);
		// Bound to the project's code/ folder by an earlier version: the
		// workspace is the project itself now, and what was written into
		// code/ moves up with the binding (Projects.migrate)
		let projectFolder = Ahafrog.Projects?.folderFor(collection);
		if (existed && projectFolder && existed == PathUtils.join(projectFolder, 'code')) {
			await Ahafrog.Projects.migrate(collection);
			existed = await Ahafrog.AI.Coding.Bindings.get(key);
		}
		let workspacePath = forcedPath || existed;
		// A project already answered "where does this work live", so asking
		// again is not a choice -- it is the app forgetting. The project's
		// folder is the workspace -- the same folder the project files pane
		// shows, with the papers, notes and data an agent started there needs
		// beside the code in code/ -- and binding it here means the picker
		// never appears for a collection that is a project.
		//
		// And a collection that is not a project yet becomes one -- or a
		// subproject, when it sits under one. Opening Coding is the user saying
		// "this is something I am working on"; asking them to find a folder for
		// it was the app making them do its bookkeeping.
		if (!workspacePath && !pick && Ahafrog.Projects) {
			workspacePath = await Ahafrog.Projects.ensure(collection);
		}
		let createdBinding = false;
		if (!workspacePath) {
			if (!win) {
				throw new Error('window required to choose Coding workspace folder');
			}
			let { FilePicker } = ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');
			let fp = new FilePicker();
			let title = 'Choose Coding workspace folder';
			try {
				title = await win.document.l10n.formatValue('coding-bridge-choose-folder');
			}
			catch (e) {}
			fp.init(win, title, fp.modeGetFolder);
			if ((await fp.show()) !== fp.returnOK) {
				return;
			}
			workspacePath = fp.file;
			await Ahafrog.AI.Coding.Bindings.set(key, workspacePath);
			createdBinding = true;
		}
		else if (!existed) {
			await Ahafrog.AI.Coding.Bindings.set(key, workspacePath);
			createdBinding = true;
		}
		let project = await Ahafrog.AI.Coding.Project.buildFromCollection(collection);
		try {
			// Grounding first, so project.json is written once with the paths in
			// it -- a shell that reads the file before the second write would
			// otherwise see a folder with no papers in it
			let grounding = null;
			try {
				grounding = await Ahafrog.AI.Coding.Project.writeGrounding(workspacePath, project);
			}
			catch (groundErr) {
				// Working on the code without the papers is worse than working
				// with them, but far better than not opening at all
				Zotero.logError(groundErr);
			}
			await Ahafrog.AI.Coding.Project.write(workspacePath, project);
			// Whatever was not ready gets prepared in the background rather than
			// staying missing until someone opens each PDF by hand
			for (let id of grounding?.pendingAttachmentIDs || []) {
				Ahafrog.AI.Prepare?.enqueue?.(id);
			}
			try {
				if (Ahafrog.AI.Artifacts?.Adapters?.Coding?.ensureAllForCollection) {
					await Ahafrog.AI.Artifacts.Adapters.Coding.ensureAllForCollection(collection);
				}
			}
			catch (mirrorErr) {
				Zotero.logError(mirrorErr);
			}
			// Point whatever agent runs here at the papers. The chat runs the
			// picked agent now, so nothing is started in a terminal on open
			// (an earlier version's folder-open task is emptied)
			try {
				let Agents = Ahafrog.AI.Coding.Agents;
				await Agents.writeAgentFiles(workspacePath, collection.name);
				if (await Agents.writeMcpConfig(workspacePath, collection.key)) {
					await Agents.writeClaudeSettings(workspacePath);
				}
				await Agents.writeAutoStart(workspacePath, null);
			}
			catch (agentErr) {
				Zotero.logError(agentErr);
			}
			if (external) {
				await Ahafrog.AI.Coding.Launch.openFolder(workspacePath);
			}
			else {
				await Ahafrog.Coding.open({ collection, workspacePath, window: win });
			}
		}
		catch (e) {
			if (createdBinding) {
				await Ahafrog.AI.Coding.Bindings.remove(key);
			}
			Zotero.logError(e);
			throw e;
		}
	};

	/**
	 * Open a file from a Coding workspace in AhaFrog's own editor: a Word,
	 * Excel or PowerPoint file in Office, rather than as the "binary" the
	 * workbench's text editor shows it as.
	 *
	 * The workbench asks through /ahafrog/coding/openFile (its ahafrog-follow
	 * extension's custom editor). Only a file inside a bound workspace: the
	 * endpoint takes a path, and a path anywhere on disk is not this one's
	 * to open.
	 *
	 * @param {String} path
	 * @param {Object} [options]
	 * @param {Window} [options.window]
	 * @return {Promise<Boolean>} false when the file is not one it opens
	 */
	this.openFileInApp = async function (path, { window: win } = {}) {
		let pdf = /\.pdf$/i.test(path || '');
		if (!path || !pdf && !Ahafrog.Office?.kindOf(path)) {
			return false;
		}
		let sep = Zotero.isWin ? '\\' : '/';
		let key = Object.entries(await Ahafrog.AI.Coding.Bindings.all())
			.find(([, dir]) => dir && path.startsWith(dir + sep))?.[0];
		if (!key || !(await IOUtils.exists(path))) {
			return false;
		}
		let collection = Zotero.Collections.getByLibraryAndKey(Zotero.Libraries.userLibraryID, key);
		win = win || Zotero.getMainWindow();
		if (pdf) {
			// A paper's PDF opens in the reader, with its annotations; any
			// other PDF in the app the system picks for it
			let attachment = await this.pdfAttachmentFor(path, collection);
			if (attachment && win?.ZoteroPane) {
				await win.ZoteroPane.viewAttachment(attachment.id);
			}
			else {
				Zotero.launchFile(path);
			}
			return true;
		}
		// A file in the project's own folders belongs to that project, which
		// is where Office files its edits
		await Ahafrog.Office.open({ file: path, collection, window: win });
		return true;
	};

	/**
	 * A path inside one of this profile's bound Coding workspaces, as the
	 * workbench names it, or null: the reveal and trash endpoints take a path,
	 * and a path anywhere else on disk is not theirs to touch.
	 *
	 * @param {String} path
	 * @param {Object} [options]
	 * @param {Boolean} [options.allowRoot] - the workspace folder itself
	 * @return {Promise<String|null>}
	 */
	this.workspaceFile = async function (path, { allowRoot = false } = {}) {
		if (typeof path != 'string' || !path || !PathUtils.isAbsolute(path)) {
			return null;
		}
		// Both sides normalized alike: no "..", and links resolved (normalize
		// does both), so a path cannot step or link its way out of the project
		// does both); a path that does not exist cannot be normalized, and is
		// not one to reveal or delete either
		let normalize = (p) => {
			try {
				return PathUtils.normalize(p);
			}
			catch (e) {
				return null;
			}
		};
		let normalized = normalize(path);
		if (!normalized) {
			return null;
		}
		let sep = Zotero.isWin ? '\\' : '/';
		let dirs = Object.values(await Ahafrog.AI.Coding.Bindings.all()).filter(Boolean)
			.map(normalize)
			.filter(Boolean);
		let inside = dirs.some(dir => normalized.startsWith(dir + sep) || allowRoot && normalized == dir);
		if (!inside || !(await IOUtils.exists(normalized))) {
			return null;
		}
		return normalized;
	};

	/**
	 * The explorer's Reveal in Finder (vs/ahafrog/fileActions.js).
	 *
	 * @param {String} path
	 * @return {Promise<Boolean>}
	 */
	this.revealFromWorkbench = async function (path) {
		let file = await this.workspaceFile(path, { allowRoot: true });
		if (!file) {
			return false;
		}
		await Zotero.File.reveal(file);
		return true;
	};

	/**
	 * The explorer's delete: to the Trash, as the project files pane does,
	 * never for good (vs/ahafrog/fileActions.js).
	 *
	 * @param {String} path
	 * @return {Promise<String|null>} where it went in the Trash
	 */
	this.trashFromWorkbench = async function (path) {
		let file = await this.workspaceFile(path);
		if (!file || !Ahafrog.Projects?.canTrash()) {
			return null;
		}
		return Ahafrog.Projects.moveToTrash(file);
	};

	/**
	 * The library attachment a project's PDF is: the file itself, or the
	 * copy of it in the paper's own folder (papers/<Author-Year-Title>/).
	 *
	 * @param {String} path
	 * @param {Zotero.Collection} collection
	 * @return {Promise<Zotero.Item|null>}
	 */
	this.pdfAttachmentFor = async function (path, collection) {
		if (!collection) {
			return null;
		}
		let name = PathUtils.filename(path);
		let byName = null;
		for (let item of collection.getChildItems(false)) {
			let attachments = item.isAttachment() ? [item] : Zotero.Items.get(item.getAttachments());
			for (let attachment of attachments) {
				if (!attachment?.isPDFAttachment?.()) {
					continue;
				}
				let file = await attachment.getFilePathAsync();
				if (file == path) {
					return attachment;
				}
				if (!byName && file && PathUtils.filename(file) == name
						&& PathUtils.parent(path) == await Ahafrog.Projects?.itemFolderFor?.(item.parentItem || item, collection)) {
					byName = attachment;
				}
			}
		}
		return byName;
	};

	// What last landed on each workspace's <browser>, by workspace path:
	// { at, itemIDs, paths }. See noteDrop()
	let lastDrops = new Map();
	// The chat asks within a second or two; anything older is another drop
	const DROP_TTL = 30 * 1000;

	/**
	 * Keep what was dropped on a Coding workbench, for its chat to ask about.
	 *
	 * The workbench is a web page in another process: a file dragged in from
	 * Finder reaches it as bytes with no path, and an item from the library as
	 * an ID it cannot look up. The drop passes through this window first, where
	 * the drag still has both, so codingInstance.js hands it here; the chat
	 * then asks for it through /ahafrog/coding/chatDrop (chatDropPaths()).
	 *
	 * @param {String} workspacePath
	 * @param {DataTransfer} dataTransfer
	 */
	this.noteDrop = function (workspacePath, dataTransfer) {
		if (!workspacePath || !dataTransfer) {
			return;
		}
		let itemIDs = [];
		try {
			itemIDs = String(dataTransfer.getData('zotero/item') || '')
				.split(',')
				.map(Number)
				.filter(Boolean);
		}
		catch {}
		let paths = [];
		for (let i = 0; i < dataTransfer.mozItemCount; i++) {
			let file = null;
			try {
				file = dataTransfer.mozGetDataAt('application/x-moz-file', i);
			}
			catch {}
			if (file instanceof Ci.nsIFile) {
				paths.push(file.path);
			}
		}
		if (itemIDs.length || paths.length) {
			lastDrops.set(workspacePath, { at: Date.now(), itemIDs, paths });
		}
	};

	/**
	 * The files that stand for a library item in a project's chat: the
	 * paper's folder in the project, papers/<Author-Year-Title>/, and its PDF
	 * when the PDF is not in that folder (it lives in the paper's first
	 * project, or in the library's storage).
	 *
	 * @param {Zotero.Item} item - a paper, or one of its attachments, notes or annotations
	 * @param {Zotero.Collection} collection - the project
	 * @return {Promise<String[]>} absolute paths, none when it has neither
	 */
	this.itemContextPaths = async function (item, collection) {
		if (item && (item.isNote() || item.isAnnotation()) && item.parentItem) {
			item = item.parentItem;
		}
		if (!item || item.isNote() || item.isAnnotation()) {
			return [];
		}
		let top = item.isAttachment() ? (item.parentItem || item) : item;
		let folder = collection && Ahafrog.Projects
			? await Ahafrog.Projects.itemFolderFor(top, collection)
			: null;
		let attachment = item.isAttachment() ? item : await top.getBestAttachment();
		let file = attachment && attachment.isFileAttachment()
			? await attachment.getFilePathAsync()
			: null;
		let paths = [];
		if (folder) {
			paths.push(folder);
		}
		if (file && !(folder && file.startsWith(PathUtils.join(folder, '')))) {
			paths.push(file);
		}
		return paths;
	};

	/**
	 * The paths behind a drop on a workspace's chat (see noteDrop()).
	 *
	 * @param {String} workspacePath - a bound workspace
	 * @param {Object} request - what the page itself could read
	 * @param {Number[]} [request.itemIDs] - from the drag's zotero/item
	 * @param {Object[]} [request.files] - { name, size } of the File objects it got
	 * @return {Promise<Object|null>} { paths, missing } -- missing counts the
	 *     items that have no folder or file; null for a workspace not bound here
	 */
	this.chatDropPaths = async function (workspacePath, { itemIDs = [], files = [] } = {}) {
		let key = Object.entries(await Ahafrog.AI.Coding.Bindings.all())
			.find(([, dir]) => dir && dir == workspacePath)?.[0];
		if (!key) {
			return null;
		}
		let collection = Zotero.Collections.getByLibraryAndKey(Zotero.Libraries.userLibraryID, key);
		let drop = lastDrops.get(workspacePath);
		lastDrops.delete(workspacePath);
		if (drop && Date.now() - drop.at > DROP_TTL) {
			drop = null;
		}
		// The page may not be shown a drag's custom types; this window was
		if (!itemIDs.length && drop) {
			itemIDs = drop.itemIDs;
		}
		let paths = [];
		let missing = 0;
		if (itemIDs.length) {
			for (let id of itemIDs) {
				let found = await this.itemContextPaths(Zotero.Items.get(id), collection);
				if (found.length) {
					paths.push(...found);
				}
				else {
					missing++;
				}
			}
		}
		else if (files.length && drop) {
			// Finder's files: the ones the page got, by name, where this
			// window saw them
			let names = new Set(files.map(file => file.name));
			paths = drop.paths.filter(path => names.has(PathUtils.filename(path)));
		}
		return { paths: [...new Set(paths)], missing };
	};

	/**
	 * A file of the project as the ledger names it: a paper's own folder is
	 * the paper (item:KEY); anything else is an artifact of the project,
	 * named by its path in the folder and its content's hash, so a later
	 * version of the same file is a different thing in the lineage.
	 *
	 * @param {String} workspacePath
	 * @param {String} file - absolute path
	 * @param {Object[]} papers - .ahafrog/project.json items ({ key, folder })
	 * @return {Promise<String|null>}
	 */
	this.agentFileRef = async function (workspacePath, file, papers) {
		let sep = Zotero.isWin ? '\\' : '/';
		let paper = papers.find(p => p.folder && (file == p.folder || file.startsWith(p.folder + sep)));
		if (paper) {
			return Ahafrog.AI.Ledger.ref('item:' + paper.key);
		}
		if (!file.startsWith(workspacePath + sep)) {
			return null;
		}
		let hash = 'gone';
		try {
			let bytes = await IOUtils.read(file);
			let hasher = Cc['@mozilla.org/security/hash;1'].createInstance(Ci.nsICryptoHash);
			hasher.init(hasher.SHA256);
			hasher.update(bytes, bytes.length);
			hash = [...hasher.finish(false)].slice(0, 8)
				.map(c => c.charCodeAt(0).toString(16).padStart(2, '0'))
				.join('');
		}
		catch (e) {
			// Deleted since: still named, as no longer there
		}
		let rel = file.slice(workspacePath.length + 1).split(sep)
			.map(encodeURIComponent)
			.join('/');
		return Ahafrog.AI.Ledger.ref(`artifact:coding/${rel}@${hash}`);
	};

	/**
	 * One finished turn of the agent the Coding chat runs (ahafrog-agent):
	 * what it read and wrote, as an AI event, and each approval the person
	 * gave or refused in the chat, as their decision.
	 *
	 * @param {String} workspacePath
	 * @param {Object} turn - { agent, model, sessionId, prompt, reads, writes, approvals, ok }
	 * @return {Promise<Boolean>} false for a workspace not bound here
	 */
	this.recordAgentTurn = async function (workspacePath, turn) {
		let key = Object.entries(await Ahafrog.AI.Coding.Bindings.all())
			.find(([, dir]) => dir && dir == workspacePath)?.[0];
		if (!key || !Ahafrog.AI.Ledger) {
			return false;
		}
		let collection = Zotero.Collections.getByLibraryAndKey(Zotero.Libraries.userLibraryID, key);
		let libraryID = collection ? collection.libraryID : Zotero.Libraries.userLibraryID;
		let papers = [];
		try {
			papers = (await IOUtils.readJSON(PathUtils.join(workspacePath, '.ahafrog', 'project.json'))).items || [];
		}
		catch (e) {
			// Not written yet: every file is an artifact
		}
		let refs = async files => [...new Set((await Promise.all((Array.isArray(files) ? files : [])
			.map(f => this.agentFileRef(workspacePath, String(f), papers)))).filter(Boolean))];
		let Ledger = Ahafrog.AI.Ledger;
		let project = collection ? Ledger.ref('collection:' + collection.key) : null;
		let inputs = await refs(turn.reads);
		let outputs = await refs(turn.writes);
		let agent = String(turn.agent || 'agent');
		await Ledger.record({
			actor: Ledger.actors.ai(agent, turn.model || null),
			action: 'run',
			inputs: project ? [project, ...inputs] : inputs,
			outputs,
			data: {
				surface: 'coding',
				sessionId: turn.sessionId || null,
				prompt: String(turn.prompt || '').slice(0, 500),
				ok: !!turn.ok,
			},
			libraryID,
		});
		for (let approval of Array.isArray(turn.approvals) ? turn.approvals : []) {
			let input = approval.input || {};
			let file = input.file_path || input.notebook_path;
			await Ledger.record({
				actor: Ledger.actors.human(),
				action: 'decide',
				decision: approval.allow ? 'accept' : 'reject',
				inputs: file ? await refs([file]) : (project ? [project] : []),
				data: {
					surface: 'coding',
					agent,
					tool: String(approval.tool || ''),
					command: input.command ? String(input.command).slice(0, 300) : undefined,
				},
				libraryID,
				at: approval.at,
			});
		}
		return true;
	};

	if (Zotero.Server) {
		// Same rules as the library's MCP endpoint (libraryMcp.js): no web
		// page may call these, and the caller shows this profile's token,
		// which the workbench reads from the .mcp.json AhaFrog wrote beside it
		let endpoint = function (handle) {
			let Endpoint = function () {};
			Endpoint.prototype = {
				supportedMethods: ['POST'],
				supportedDataTypes: ['application/json'],
				allowRequestsFromUnsafeWebContent: true,
				permitBookmarklet: false,
				init: async function ({ headers, data }) {
					let json = { 'Content-Type': 'application/json' };
					if (headers.origin) {
						return [403, json, JSON.stringify({ error: 'Requests from web pages are not allowed' })];
					}
					let given = String(headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
					if (!given || !Ahafrog.LibraryMCP || given !== Ahafrog.LibraryMCP.getToken()) {
						return [401, json, JSON.stringify({ error: 'Missing or wrong token' })];
					}
					try {
						let [status, body] = await handle(data);
						return [status, json, JSON.stringify(body)];
					}
					catch (e) {
						Zotero.logError(e);
						return [500, json, JSON.stringify({ error: String(e.message || e) })];
					}
				}
			};
			return Endpoint;
		};
		Zotero.Server.Endpoints['/ahafrog/coding/openFile'] = endpoint(async (data) => {
			let opened = await Ahafrog.AI.Coding.Bridge.openFileInApp(data?.path);
			return [opened ? 200 : 404, { opened }];
		});
		Zotero.Server.Endpoints['/ahafrog/coding/chatDrop'] = endpoint(async (data) => {
			let found = await Ahafrog.AI.Coding.Bridge.chatDropPaths(String(data?.workspace || ''), {
				itemIDs: (Array.isArray(data?.itemIDs) ? data.itemIDs : []).map(Number).filter(Boolean),
				files: Array.isArray(data?.files) ? data.files : [],
			});
			return found ? [200, found] : [404, { error: 'Not a Coding workspace of this library' }];
		});
		// The explorer's Reveal in Finder and delete (ahafrog-follow)
		Zotero.Server.Endpoints['/ahafrog/coding/reveal'] = endpoint(async (data) => {
			let revealed = await Ahafrog.AI.Coding.Bridge.revealFromWorkbench(data?.path);
			return [revealed ? 200 : 404, { revealed }];
		});
		Zotero.Server.Endpoints['/ahafrog/coding/trash'] = endpoint(async (data) => {
			let to = await Ahafrog.AI.Coding.Bridge.trashFromWorkbench(data?.path);
			return [to ? 200 : 404, { trashed: !!to }];
		});
		// The chat's picker (shell/extensions/ahafrog-agent)
		Zotero.Server.Endpoints['/ahafrog/coding/agentPick'] = endpoint(async (data) => {
			let agent = String(data?.agent || 'none');
			Ahafrog.AI.Coding.Agents.setChatPick(agent);
			return [200, { agent: Ahafrog.AI.Coding.Agents.chatPick() }];
		});
		Zotero.Server.Endpoints['/ahafrog/coding/agentTurn'] = endpoint(async (data) => {
			let recorded = await Ahafrog.AI.Coding.Bridge.recordAgentTurn(String(data?.workspace || ''), data || {});
			return recorded ? [200, { recorded }] : [404, { error: 'Not a Coding workspace of this library' }];
		});
	}
};
