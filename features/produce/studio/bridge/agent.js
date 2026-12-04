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
 * A local agent working in a project folder: the engine behind the AI panels
 * of Draw, Documents and Slides.
 *
 * It is the Studio daemon's run API, aimed at a folder of the user's choosing
 * instead of Studio's own workspace. The daemon already detects the agents
 * (Claude Code, Codex, OpenCode ...), runs them headless with the folder as
 * their working directory and streams what they do; this module prepares the
 * folder and turns the stream into something a panel can show:
 *
 *   - grounding: the same AGENTS.md / project files the Coding workspace
 *     writes, so the agent knows which papers the project holds;
 *   - main figures: the ONNX detector's crops and each paper's text, staged
 *     with a papers.json index and linked into the run;
 *   - results: the files the agent wrote, from its own tool calls and a
 *     before/after look at the folder for agents that report less.
 *
 * @namespace
 */
Ahafrog.Studio = Ahafrog.Studio || {};

Ahafrog.Studio.Agent = new function () {
	const PREF = 'ahafrog.agent.default';
	// Papers whose figures and text are staged for one project. The detector
	// runs per page on a cold cache, so a large collection is capped rather
	// than making the first run wait on every PDF in it.
	const MAX_PAPERS = 12;
	const TEXT_EXTS = ['svg', 'docx', 'pptx', 'xlsx', 'md', 'html', 'pdf', 'png'];

	function base() {
		let session = Ahafrog.Studio.Daemon.currentSession();
		if (!session) {
			throw new Error('Agent: the design daemon is not running');
		}
		return session.url.replace(/\/?$/, '/');
	}

	async function request(method, path, body, timeout = 20000) {
		let xhr = await Zotero.HTTP.request(method, base() + path, {
			body: body ? JSON.stringify(body) : undefined,
			headers: body ? { 'Content-Type': 'application/json' } : undefined,
			responseType: 'json',
			timeout,
		});
		return xhr.response;
	}

	/**
	 * Start (or adopt) the daemon. Pair with release() when the panel closes.
	 */
	this.acquire = async function () {
		if (!Ahafrog.Studio.Daemon.isAvailable()) {
			throw new Error('Agent: the design workspace is not installed');
		}
		return Ahafrog.Studio.Daemon.acquire();
	};

	this.release = function () {
		Ahafrog.Studio.Daemon.release();
	};

	/**
	 * The agents this machine can run, available ones first.
	 *
	 * @return {Promise<Object[]>} [{ id, name, available }]
	 */
	this.agents = async function () {
		let response = await request('GET', 'api/agents');
		let list = (response?.agents || response || [])
			.filter(a => a && a.id && !String(a.id).startsWith('byok'))
			.map(a => ({ id: a.id, name: a.name || a.id, available: !!a.available }));
		return list.sort((a, b) => b.available - a.available);
	};

	/**
	 * The agent to use when the user has not picked one here: this panel's
	 * last pick, then the Coding workspace's, then the first available.
	 */
	this.preferredAgent = async function (agents) {
		let ids = agents.filter(a => a.available).map(a => a.id);
		let picks = [Zotero.Prefs.get(PREF)];
		try {
			picks.push((await Ahafrog.AI.Coding.Agents.preferred())?.id);
		}
		catch (e) {}
		return picks.find(id => id && ids.includes(id)) || ids[0] || null;
	};

	this.setPreferredAgent = function (id) {
		Zotero.Prefs.set(PREF, id || '');
	};

	/**
	 * Where a surface's agent works: the folder of the file open in it, else
	 * the project's folder for that kind of work.
	 *
	 * @param {Object} options - { file, collection, kind }
	 * @return {Promise<String|null>}
	 */
	this.folderFor = async function ({ file, collection, kind }) {
		if (file) {
			return PathUtils.parent(file);
		}
		if (collection && Ahafrog.Projects) {
			return Ahafrog.Projects.folderForKind(collection, kind);
		}
		return null;
	};

	/**
	 * Make a folder ready for an agent run.
	 *
	 * The daemon project is remembered in <dir>/.ahafrog/agent-project.json,
	 * so every panel opened on the same folder continues the same project.
	 * Grounding and figures are refreshed every time: papers added since the
	 * last run should be visible to the next one.
	 *
	 * @param {Object} options
	 * @param {String} options.dir
	 * @param {Zotero.Collection} [options.collection]
	 * @param {Function} [options.onProgress] - (text) while figures are staged
	 * @return {Promise<Object>} { projectID, dir, staged: { dir, figures, papers } }
	 */
	this.prepare = async function ({ dir, collection, onProgress }) {
		await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
		let metaDir = PathUtils.join(dir, '.ahafrog');
		let marker = PathUtils.join(metaDir, 'agent-project.json');
		await IOUtils.makeDirectory(metaDir, { ignoreExisting: true });

		let projectID = null;
		let existing = null;
		try {
			projectID = (await IOUtils.readJSON(marker))?.id || null;
		}
		catch (e) {
			// No marker yet: the first run in this folder
		}
		if (projectID) {
			try {
				existing = (await request('GET', 'api/projects/' + encodeURIComponent(projectID)))?.project;
			}
			catch (e) {
				// The daemon lost it (its data was reset); import the folder again
				projectID = null;
			}
		}
		if (!projectID) {
			let response = await request('POST', 'api/import/folder', {
				baseDir: dir,
				name: collection?.name || PathUtils.filename(dir),
			});
			existing = response?.project;
			projectID = existing?.id;
			if (!projectID) {
				throw new Error('Agent: the daemon did not accept the folder');
			}
			await IOUtils.writeJSON(marker, { id: projectID, collectionKey: collection?.key || null });
		}

		// The Coding workspace's grounding, so the agent reads the same project
		// description whichever surface it was started from
		if (collection) {
			try {
				let project = await Ahafrog.AI.Coding.Project.buildFromCollection(collection);
				let grounding = await Ahafrog.AI.Coding.Project.writeGrounding(dir, project);
				await Ahafrog.AI.Coding.Project.write(dir, project);
				for (let attachmentID of grounding?.pendingAttachmentIDs || []) {
					Ahafrog.AI.Prepare?.enqueue?.(attachmentID);
				}
			}
			catch (e) {
				Zotero.logError(e);
			}
		}

		let staged = { dir: null, figures: [], papers: [] };
		if (collection) {
			try {
				let attachments = (await Ahafrog.Studio.Grounding.attachmentsFor({ collection }))
					.slice(0, MAX_PAPERS);
				onProgress?.(attachments.length);
				staged = await Ahafrog.Studio.Grounding.stageFigures(attachments, projectID);
			}
			catch (e) {
				Zotero.logError(e);
			}
		}

		let linkedDirs = [];
		if (staged.dir) {
			linkedDirs.push(staged.dir);
		}
		if (collection && Ahafrog.Projects) {
			try {
				// The whole project, read-only, but the folder the agent works in
				let projectDir = PathUtils.parent(await Ahafrog.Projects.folderForKind(collection, 'notes'));
				for (let linked of await Ahafrog.Projects.projectDirsIn(projectDir, { except: ['studio'] })) {
					if (linked != dir && !dir.startsWith(linked + '/') && !dir.startsWith(linked + '\\')) {
						linkedDirs.push(linked);
					}
				}
			}
			catch (e) {
				Zotero.debug('Agent: no project folders to link -- ' + e);
			}
		}
		try {
			await request('PATCH', 'api/projects/' + encodeURIComponent(projectID), {
				// Merged: PATCH replaces metadata wholesale
				metadata: Object.assign({}, existing?.metadata || {}, {
					linkedDirs,
					nameSource: 'zotero',
					zoteroCollectionKey: collection?.key || null,
				}),
			});
		}
		catch (e) {
			Zotero.debug('Agent: could not link folders -- ' + e);
		}
		return { projectID, dir, staged };
	};

	/**
	 * What the agent is told before the user's own words.
	 *
	 * The user writes the prompt; this only says where things are and what
	 * the surface needs back, so the same request works whichever agent runs.
	 *
	 * @param {'draw'|'doc'|'slides'} kind
	 * @param {Object} context - from prepare(), plus { file, zh }
	 * @return {String}
	 */
	this.brief = function (kind, { dir, staged, file, fileEmpty, zh }) {
		let lang = zh ? 'Simplified Chinese' : 'English';
		let lines = [
			`You are working in the user's research project folder: ${dir}`,
			'If AGENTS.md exists here, read it first: it describes the project and its papers.',
		];
		if (staged?.dir) {
			lines.push(
				`The project's papers are prepared in ${staged.dir}: papers.json lists each paper with its `
					+ 'metadata, its full-text file (<key>-text.txt) and its main figures (<key>-figN.png, '
					+ 'cropped from the PDF by a local figure-detection model). Use these files; do not try '
					+ 'to open PDFs.',
			);
		}
		if (file && fileEmpty) {
			lines.push(`The file open in the editor, ${file}, is new and empty: write the result into `
				+ 'that exact file (replace it), not into a new one.');
		}
		else if (file) {
			lines.push(`The file open in the editor is ${file}.`);
		}
		lines.push(
			'Write results as new files in the project folder with descriptive names. Never delete or '
				+ 'overwrite existing files unless the user asks for it.',
			`Write all visible text in ${lang} unless the user asks otherwise.`,
		);
		if (kind == 'draw') {
			lines.push(
				'Output: a standalone SVG figure (one .svg file) for a paper or a talk. Vector shapes only: '
					+ 'rect, circle, ellipse, line, polyline, polygon, path, text, g, defs, marker, '
					+ 'linearGradient -- no <image>, no scripts, no external references. Text at least 14px, '
					+ 'labels beside or inside their shapes, arrows with markers. Palette: sky #7FB9E6, '
					+ 'butter #F4D77A, pink #F98BA9, lavender #D6BEEA, matcha #B7C96A, tangerine #FF8F45, '
					+ 'ink #1E2430 for outlines and text, white background. font-family="Helvetica, Arial, '
					+ 'PingFang SC, Hiragino Sans GB, Microsoft YaHei, Noto Sans CJK SC, sans-serif" on text.',
				// A figure in a paper is a claim: the app checks every number on
				// it against what it cites (xpcom/draw/drawAI.js)
				'Use only facts, labels, numbers, units and relationships from the papers or the user\'s request. '
					+ 'Never invent data values, sample sizes, statistics, p-values, effect sizes, doses, time '
					+ 'points or citations; where the figure needs a value you do not have, write a visible '
					+ 'placeholder such as "[n = ?]" instead of a guess. Do not draw data plots (bars, scatter, '
					+ 'curves on axes) unless the values come from a paper or a file the user gave.',
				'Make the first child of the <svg> a <desc> listing where the figure\'s content came from, one '
					+ 'source per line: item:KEY for a paper (KEY as in papers.json), item:KEY#pN for its page N, '
					+ 'and the word user for what the user\'s request said.',
			);
		}
		else if (kind == 'doc') {
			lines.push(
				'Output: a Word document (.docx). Use the docx skill. Clear heading hierarchy, real '
					+ 'paragraphs, in-text citations as (Author, Year) with a reference list; insert main '
					+ 'figures where the text discusses them, with captions naming the source paper.',
			);
		}
		else if (kind == 'slides') {
			lines.push(
				'Output: a PowerPoint deck (.pptx). Use the pptx skill. One idea per slide, generous '
					+ 'whitespace, a calm system typeface (SF Pro / PingFang), large type. Put the main '
					+ 'figures on the slides that discuss them, each with a one-line takeaway and the source '
					+ 'paper; no slide of bullet points where a figure says it better.',
				'Every slide that states a finding names its paper (Author, Year) in a small source line at '
					+ 'its foot, and the last slide lists the references. Numbers, statistics and results come '
					+ 'from the papers\' text files exactly as written; never estimate, round differently or '
					+ 'invent one. Use the figure images as cropped -- do not redraw a chart or make up its data.',
			);
		}
		return lines.join('\n');
	};

	/** The daemon skill that knows how to write each kind of file. */
	this.skillFor = function (kind) {
		return { doc: 'docx', slides: 'pptx' }[kind] || null;
	};

	/**
	 * Start a run. The first run of a panel sends the brief ahead of the
	 * prompt; follow-ups continue the same conversation.
	 *
	 * @return {Promise<Object>} { runId, conversationId }
	 */
	this.start = async function ({ projectID, message, agentId, skillId, conversationId }) {
		let response = await request('POST', 'api/runs', {
			projectId: projectID,
			message,
			// The daemon reads `message` as the whole transcript and
			// `currentPrompt` as this turn. When it resumes the agent's own
			// session (Claude Code's --resume) it sends only `currentPrompt`, so
			// without it every follow-up reached the agent as "(No extra typed
			// instruction.)" and the user's words were lost
			currentPrompt: message,
			// The daemon pins the reply to this id and marks it succeeded when the
			// run ends; that row is the cursor it checks before resuming. A
			// follow-up without one leaves the cursor empty, so from the third
			// turn on the agent started over with none of the conversation
			assistantMessageId: Services.uuid.generateUUID().toString().slice(1, -1),
			...(agentId ? { agentId } : {}),
			...(skillId ? { skillId } : {}),
			...(conversationId ? { conversationId } : {}),
		});
		if (!response?.runId) {
			throw new Error('Agent: the run did not start -- ' + JSON.stringify(response).slice(0, 200));
		}
		return { runId: response.runId, conversationId: response.conversationId || conversationId || null };
	};

	this.cancel = async function (runId) {
		try {
			await request('POST', 'api/runs/' + encodeURIComponent(runId) + '/cancel', {});
		}
		catch (e) {
			Zotero.debug('Agent: cancel failed -- ' + e);
		}
	};

	/**
	 * Follow a run's event stream to its end.
	 *
	 * Events are handed on as { kind, ... }: 'text' (a chunk of the agent's
	 * reply), 'tool' (a tool call, with the file it touched when it has one),
	 * 'status' and 'end'. The raw daemon event comes along as `raw`.
	 *
	 * @param {String} runId
	 * @param {Function} onEvent
	 * @return {Promise<Object>} { status, files: [path] }
	 */
	this.follow = function (runId, onEvent) {
		let url = base() + 'api/runs/' + encodeURIComponent(runId) + '/events';
		let files = new Set();
		return new Promise((resolve, reject) => {
			let xhr = new XMLHttpRequest();
			let seen = 0;
			let buffer = '';
			let finished = false;
			let finish = (result) => {
				if (finished) {
					return;
				}
				finished = true;
				try {
					xhr.abort();
				}
				catch (e) {}
				resolve(Object.assign({ files: [...files] }, result));
			};
			let dispatch = (event, data) => {
				if (event == 'end') {
					onEvent({ kind: 'end', status: data?.status || 'failed', raw: data });
					finish({ status: data?.status || 'failed' });
					return;
				}
				if (event != 'agent' || !data || typeof data != 'object') {
					return;
				}
				if (data.type == 'text_delta') {
					onEvent({ kind: 'text', text: data.delta || '', raw: data });
				}
				else if (data.type == 'tool_use') {
					let path = data.input?.file_path || data.input?.path || data.input?.filePath || null;
					if (path && /^(Write|Edit|MultiEdit|NotebookEdit|write|edit|create_file|apply_patch)/.test(data.name || '')) {
						files.add(path);
					}
					// What the call was about, in a few words: the command a
					// shell ran, the pattern a search looked for
					let input = data.input || {};
					let detail = String(input.command || input.description || input.pattern
						|| input.query || input.url || '').split('\n')[0].slice(0, 80);
					onEvent({ kind: 'tool', name: data.name || '', path, detail, raw: data });
				}
				else if (data.type == 'status') {
					onEvent({ kind: 'status', label: data.label || '', raw: data });
				}
				else if (data.type == 'error') {
					onEvent({ kind: 'error', message: data.message || data.error || '', raw: data });
				}
			};
			let parse = () => {
				let text = xhr.responseText || '';
				buffer += text.slice(seen);
				seen = text.length;
				let blocks = buffer.split('\n\n');
				buffer = blocks.pop() || '';
				for (let block of blocks) {
					let lines = block.split('\n');
					let event = (lines.find(l => l.startsWith('event: ')) || 'event: message').slice(7);
					let raw = lines.filter(l => l.startsWith('data: ')).map(l => l.slice(6)).join('\n');
					let data = raw;
					try {
						data = JSON.parse(raw);
					}
					catch (e) {}
					dispatch(event, data);
				}
			};
			xhr.open('GET', url);
			xhr.setRequestHeader('Accept', 'text/event-stream');
			xhr.onprogress = parse;
			xhr.onload = () => {
				parse();
				finish({ status: 'unknown' });
			};
			xhr.onerror = () => {
				if (!finished) {
					finished = true;
					reject(new Error('Agent: lost the run stream'));
				}
			};
			xhr.send();
		});
	};

	/**
	 * The files in a folder with their modification times, one level deep --
	 * for agents whose tool calls do not name the files they wrote.
	 */
	this.snapshot = async function (dir) {
		let out = new Map();
		try {
			for (let path of await IOUtils.getChildren(dir)) {
				let name = PathUtils.filename(path);
				if (name.startsWith('.')) {
					continue;
				}
				let info = await IOUtils.stat(path);
				if (info.type == 'regular') {
					out.set(path, info.lastModified);
				}
			}
		}
		catch (e) {}
		return out;
	};

	/**
	 * What a run produced: the files it reported, plus anything new or changed
	 * in the folder, kept to the kinds a panel can open.
	 *
	 * @param {String[]} reported
	 * @param {Map} before - from snapshot()
	 * @param {String} dir
	 * @param {String[]} [exts] - wanted extensions; default: document-like files
	 * @return {Promise<String[]>}
	 */
	this.results = async function (reported, before, dir, exts = TEXT_EXTS) {
		let after = await this.snapshot(dir);
		let paths = new Set(reported);
		for (let [path, mtime] of after) {
			if (!before.has(path) || before.get(path) != mtime) {
				paths.add(path);
			}
		}
		let out = [];
		for (let path of paths) {
			let ext = (path.split('.').pop() || '').toLowerCase();
			if (exts.includes(ext) && await IOUtils.exists(path)) {
				out.push(path);
			}
		}
		return out;
	};
};
