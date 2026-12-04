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
 * The coding agents already installed on this machine.
 *
 * Coding used to offer one model through its own chat panel. Researchers
 * often already have Claude Code, Codex, CodeBuddy (WorkBuddy) or another
 * agent CLI set up with their own account; this finds them so the workbench
 * can run them in the project's code folder, the way Open Design does.
 *
 * Finding them takes more than PATH: the app is started from the Dock with a
 * minimal PATH, and some agents ship inside another app (Codex inside
 * ChatGPT.app). So the search covers PATH, the usual user toolchain dirs
 * (Homebrew, npm/bun/cargo/volta, every nvm node), and known app bundles.
 * Desktop-only agents (WorkBuddy, Cursor) are found as apps and opened on the
 * folder instead of run in a terminal.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};
Ahafrog.AI.Coding = Ahafrog.AI.Coding || {};

Ahafrog.AI.Coding.Agents = new function () {
	const PREF = 'ahafrog.coding.agent';
	// Written into files we manage, so we never overwrite the user's own
	const MARKER = 'ahafrog-managed';

	// Order is preference when the user has not picked one
	this.CLI = [
		{ id: 'claude', name: 'Claude Code', bins: ['claude'] },
		{ id: 'codex', name: 'Codex', bins: ['codex'], bundled: [
			'/Applications/Codex.app/Contents/Resources/codex',
			'/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex',
			'~/Applications/Codex.app/Contents/Resources/codex',
		] },
		{ id: 'codebuddy', name: 'CodeBuddy Code', bins: ['codebuddy', 'cbc'] },
		{ id: 'gemini', name: 'Gemini CLI', bins: ['gemini'] },
		{ id: 'qwen', name: 'Qwen Code', bins: ['qwen'] },
		{ id: 'cursor-agent', name: 'Cursor Agent', bins: ['cursor-agent'] },
		{ id: 'opencode', name: 'OpenCode', bins: ['opencode', 'opencode-cli'] },
		{ id: 'kimi', name: 'Kimi CLI', bins: ['kimi'] },
		{ id: 'copilot', name: 'GitHub Copilot CLI', bins: ['copilot'] },
		{ id: 'qoder', name: 'Qoder CLI', bins: ['qodercli'] },
		{ id: 'trae', name: 'Trae CLI', bins: ['traecli'] },
		{ id: 'deepseek', name: 'DeepSeek TUI', bins: ['deepseek'] },
		{ id: 'aider', name: 'Aider', bins: ['aider'] },
		{ id: 'amp', name: 'Amp', bins: ['amp'] },
	];

	this.APPS = [
		{ id: 'workbuddy', name: 'WorkBuddy', apps: ['WorkBuddy.app'] },
		{ id: 'codebuddy-ide', name: 'CodeBuddy IDE', apps: ['CodeBuddy.app'] },
		{ id: 'cursor', name: 'Cursor', apps: ['Cursor.app'] },
		{ id: 'trae-ide', name: 'Trae', apps: ['Trae.app', 'Trae CN.app'] },
		{ id: 'vscode', name: 'Visual Studio Code', apps: ['Visual Studio Code.app'] },
	];

	// The ones the Coding chat can run itself, as its agent: an adapter for
	// each is in shell/extensions/ahafrog-agent/adapters. The others are
	// offered in the chat's picker as "open in a terminal"
	this.CHAT = ['claude'];

	let _detected = null;

	function home() {
		return Services.dirsvc.get('Home', Ci.nsIFile).path;
	}

	function expand(p) {
		return p.startsWith('~/') ? PathUtils.join(home(), ...p.slice(2).split('/')) : p;
	}

	/**
	 * PATH plus the user-level toolchain dirs a Dock-launched app does not
	 * inherit. Also the PATH handed to version probes, so a node-script CLI
	 * finds `node`.
	 */
	this.searchDirs = async function () {
		let h = home();
		let dirs = [
			...(Services.env.get('PATH') || '').split(':'),
			'/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin',
			`${h}/.local/bin`, `${h}/.npm-global/bin`, `${h}/.bun/bin`,
			`${h}/.cargo/bin`, `${h}/.volta/bin`, `${h}/Library/pnpm`,
			`${h}/.yarn/bin`, `${h}/.deno/bin`,
		];
		// Every installed nvm node, newest first: global npm CLIs live there
		try {
			let nvm = `${h}/.nvm/versions/node`;
			let versions = (await IOUtils.getChildren(nvm)).sort().reverse();
			dirs.push(...versions.map(v => PathUtils.join(v, 'bin')));
		}
		catch (e) {
			// No nvm
		}
		return [...new Set(dirs.filter(Boolean))];
	};

	async function isExecutable(path) {
		try {
			let info = await IOUtils.stat(path);
			return info.type == 'regular' && (info.permissions & 0o111) != 0;
		}
		catch (e) {
			return false;
		}
	}

	async function version(path, pathEnv) {
		try {
			let { Subprocess } = ChromeUtils.importESModule('resource://gre/modules/Subprocess.sys.mjs');
			let proc = await Subprocess.call({
				command: path,
				arguments: ['--version'],
				environment: { PATH: pathEnv },
				environmentAppend: true,
				stdout: 'pipe',
				stderr: 'stdout',
			});
			let out = '';
			let read = (async () => {
				let chunk;
				while ((chunk = await proc.stdout.readString())) {
					out += chunk;
				}
			})();
			// A CLI that wants to log in or update can hang; a version is not
			// worth waiting for
			let timer = new Promise(resolve => setTimeout(resolve, 6000, 'timeout'));
			if (await Promise.race([read.then(() => 'done'), timer]) == 'timeout') {
				proc.kill();
			}
			let line = out.split('\n').map(l => l.trim()).find(Boolean) || '';
			let m = line.match(/\d+\.\d+(\.\d+)?([-.][\w.]+)?/);
			return m ? m[0] : line.slice(0, 40);
		}
		catch (e) {
			return '';
		}
	}

	/**
	 * @param {Object} [options]
	 * @param {Boolean} [options.refresh] - search again instead of reusing the last result
	 * @return {Promise<Object[]>} [{ id, name, kind: 'cli'|'app', path, version }]
	 */
	this.detect = function ({ refresh = false } = {}) {
		if (_detected && !refresh) {
			return _detected;
		}
		_detected = (async () => {
			let dirs = await this.searchDirs();
			let pathEnv = dirs.join(':');
			let found = [];
			for (let agent of this.CLI) {
				let candidates = [];
				for (let dir of dirs) {
					for (let bin of agent.bins) {
						candidates.push(PathUtils.join(dir, bin));
					}
				}
				candidates.push(...(agent.bundled || []).map(expand));
				let path = null;
				for (let c of candidates) {
					if (await isExecutable(c)) {
						path = c;
						break;
					}
				}
				if (path) {
					found.push({ id: agent.id, name: agent.name, kind: 'cli', path });
				}
			}
			await Promise.all(found.map(async (a) => {
				a.version = await version(a.path, pathEnv);
			}));
			for (let app of this.APPS) {
				for (let base of ['/Applications', PathUtils.join(home(), 'Applications')]) {
					let hit = null;
					for (let name of app.apps) {
						let p = PathUtils.join(base, name);
						if (await IOUtils.exists(p)) {
							hit = p;
							break;
						}
					}
					if (hit) {
						found.push({ id: app.id, name: app.name, kind: 'app', path: hit, version: '' });
						break;
					}
				}
			}
			Zotero.debug('Coding.Agents: found ' + found.map(a => `${a.name} ${a.version}`).join(', '));
			return found;
		})();
		return _detected;
	};

	/**
	 * The terminal agent Coding starts with: the user's pick if it is still
	 * installed, else the first one found, else null.
	 */
	this.preferred = async function () {
		let cli = (await this.detect()).filter(a => a.kind == 'cli');
		let pick = Zotero.Prefs.get(PREF);
		if (pick == 'none') {
			return null;
		}
		return cli.find(a => a.id == pick) || cli[0] || null;
	};

	this.setPreferred = function (id) {
		Zotero.Prefs.set(PREF, id || 'none');
	};

	/**
	 * What the Coding chat starts on: an agent id from CHAT, or 'none' for
	 * the app's own model (AhaFrog AI).
	 *
	 * Synchronous, for the workbench URL: an unset pick means "the first one
	 * found", which for the chat is the first of CHAT -- the workbench falls
	 * back to AhaFrog AI if that one is not installed.
	 *
	 * @return {String}
	 */
	this.chatPick = function () {
		let Routing = Ahafrog.AI.Routing;
		if (Routing && Routing.modeFor('coding') != 'agent') {
			return 'none';
		}
		let pick = Zotero.Prefs.get(PREF) || '';
		if (!pick) {
			return this.CHAT[0];
		}
		return this.CHAT.includes(pick) ? pick : 'none';
	};

	/**
	 * The chat's picker changed: an agent id, or 'none' for AhaFrog AI.
	 *
	 * Picking AhaFrog AI is choosing the app's model for Coding, the same
	 * switch as Settings -> AI; picking an agent is choosing agent mode.
	 */
	this.setChatPick = function (id) {
		let Routing = Ahafrog.AI.Routing;
		if (!id || id == 'none') {
			Routing?.setMode('coding', 'api');
			return;
		}
		Routing?.setMode('coding', 'agent');
		this.setPreferred(id);
	};

	/**
	 * Let Claude Code use the project's own MCP servers without asking.
	 *
	 * It asks once before using a server from a folder's .mcp.json ("new MCP
	 * servers found") -- a prompt the chat has no way to answer. Ours are
	 * named in .claude/settings.local.json, the per-machine settings file it
	 * reads from the folder. Written only when absent or when it holds nothing
	 * but what we write: Claude Code drops a settings file that fails its own
	 * validation, so ours carries no marker key, and "ours" is told by content.
	 *
	 * @param {String} workspacePath
	 * @return {Promise<Boolean>} false when the folder has its own file
	 */
	this.writeClaudeSettings = async function (workspacePath) {
		let servers = [Ahafrog.LibraryMCP?.SERVER_NAME, Ahafrog.PaperAgents?.SERVER_NAME].filter(Boolean);
		let dir = PathUtils.join(workspacePath, '.claude');
		let path = PathUtils.join(dir, 'settings.local.json');
		try {
			let existing = JSON.parse(await IOUtils.readUTF8(path));
			let keys = Object.keys(existing || {});
			let enabled = existing?.enabledMcpjsonServers;
			let ours = keys.every(k => k == '$schema' || k == 'enabledMcpjsonServers')
				&& Array.isArray(enabled)
				&& enabled.every(name => servers.includes(name) || /^ahafrog-/.test(name));
			if (!ours) {
				return false;
			}
		}
		catch (e) {
			// Absent is ours to write; unreadable or not JSON is someone else's
			if (e.name != 'NotFoundError') {
				return false;
			}
		}
		await IOUtils.makeDirectory(dir, { ignoreExisting: true });
		await IOUtils.writeJSON(path, {
			$schema: 'https://json.schemastore.org/claude-code-settings.json',
			enabledMcpjsonServers: servers,
		});
		return true;
	};

	/**
	 * How to start a CLI agent in a terminal: through a login shell, so it
	 * gets the user's real PATH (a node-script CLI needs `node`) and their
	 * shell setup, then replaced by the agent so closing it closes the tab.
	 */
	this.launchCommand = function (agent) {
		let quoted = "'" + agent.path.replace(/'/g, "'\\''") + "'";
		return { path: '/bin/zsh', args: ['-lic', `exec ${quoted}`] };
	};

	/**
	 * Open a desktop agent (WorkBuddy, Cursor, ...) on a folder.
	 */
	this.openApp = async function (agent, folder) {
		let { Subprocess } = ChromeUtils.importESModule('resource://gre/modules/Subprocess.sys.mjs');
		await Subprocess.call({ command: '/usr/bin/open', arguments: ['-a', agent.path, folder] });
	};

	/**
	 * Tell agents where the research is.
	 *
	 * AGENTS.md is read by Codex, CodeBuddy, OpenCode, Qwen and others;
	 * CLAUDE.md by Claude Code. Written only when absent or written by us
	 * before -- a researcher's own instructions are never replaced.
	 */
	this.writeAgentFiles = async function (workspacePath, projectName) {
		let body = `<!-- ${MARKER}: written by AhaFrog-Research; delete this line to keep your own edits -->
# ${projectName}

This folder is the research project "${projectName}" in AhaFrog-Research: its papers, notes, data and code, as the researcher sees them in the app.

- \`papers/<Author-Year-Title>/\` is one folder per paper: its PDF and what was made from it. Put output about a single paper in its folder.
- \`code/\` is where the project's code goes. Write new code there, not at the top level.
- \`notes/\`, \`canvas/\`, \`data/\`, \`reports/\`, \`studio/\`, \`office/\`, \`latex/\` and \`draw/\` hold the project's notes, canvases, data and documents.
- \`.ahafrog/project.json\` lists the project's papers (title, authors, year, and \`folder\`: the paper's own folder).
- Each paper's full text and main figures are in its folder, \`papers/<Author-Year-Title>/.ahafrog/text.txt\` and \`.ahafrog/figures/fig-N.png\`; \`.ahafrog/project.json\` gives each paper's exact paths.
- Once a paper has been prepared, its folder also has the paper as Markdown, named after its PDF (\`<PDF name>.md\`): reading order, headings, tables, equations, figures in place. Prefer it to text.txt for reading a paper.
- The whole library is also an MCP server, \`ahafrog-library\` (see \`.mcp.json\`; the app must be running). Read-only tools: \`list_projects\`, \`search_library\`, \`get_item\`, \`get_fulltext\`, \`list_figures\`, \`get_figure\`, \`get_annotations\`, \`get_notes\`. Use it for papers outside this project, annotations and notes.
- **You can lay out the project's boards.** A canvas is \`canvas/<name>.afcanvas\`, which is the editor's own binary format -- but what you author is a plain JSON spec beside it, \`canvas/<name>.afboard.json\`, written with your ordinary file tools:

  \`\`\`json
  { "title": "Efficient attention: taxonomy",
    "nodes": [{ "id": "root", "kind": "shape", "text": "Efficient attention", "hue": "Blue" },
              { "id": "sparse", "kind": "note", "text": "Sparse\\n- Longformer (Beltagy 2020)", "item": "ABCD1234" }],
    "edges": [{ "from": "root", "to": "sparse", "label": "one branch" }] }
  \`\`\`

  \`kind\` is \`note\` (default), \`shape\` or \`text\`; \`hue\` is Red/Orange/Yellow/Green/Blue/Purple/Magenta/Grey; \`item\` is a library item key and links the node back to that paper. **Leave \`x\`/\`y\` out** -- the board lays nodes out from the edges, roots on the left. Then compile it with the \`ahafrog-canvas\` MCP server: \`list_canvases\`, \`create_canvas\`, \`apply_board\`, \`describe_board\`, \`list_templates\`. Node ids are yours and must stay stable: applying again updates the same nodes. Positions belong to the researcher -- a node they moved keeps where they put it, so call \`describe_board\` to see what they changed before writing over it.

When asked about "the papers" or "the project", read these files first. Cite papers by title and year.
`;
		for (let name of ['AGENTS.md', 'CLAUDE.md']) {
			let path = PathUtils.join(workspacePath, name);
			try {
				let existing = await IOUtils.readUTF8(path);
				if (!existing.includes(MARKER)) {
					continue;
				}
			}
			catch (e) {
				// Absent: ours to write
			}
			await IOUtils.writeUTF8(path, body);
		}
	};

	/**
	 * Point Claude Code at the library's MCP server.
	 *
	 * A project-level .mcp.json is what Claude Code reads from the folder it
	 * starts in (it asks the user once before using a server from one). Only
	 * written when absent or ours, like the files above: a researcher's own
	 * servers are never replaced. The token in it is this profile's; it
	 * changes only if Ahafrog.LibraryMCP.resetToken() is called.
	 *
	 * @param {String} workspacePath
	 * @return {Promise<Boolean>} false when the folder has its own .mcp.json
	 *     or the local server is not running
	 */
	this.writeMcpConfig = async function (workspacePath, projectKey = null) {
		let path = PathUtils.join(workspacePath, '.mcp.json');
		try {
			let existing = await IOUtils.readUTF8(path);
			if (!existing.includes(MARKER)) {
				return false;
			}
		}
		catch (e) {
			// Absent: ours to write
		}
		let server;
		try {
			server = Ahafrog.LibraryMCP.clientConfig();
		}
		catch (e) {
			// The local HTTP server is off (pref httpServer.enabled), so there
			// is nothing to point at
			Zotero.debug('Coding.Agents: no MCP endpoint: ' + e, 2);
			return false;
		}
		let mcpServers = { [Ahafrog.LibraryMCP.SERVER_NAME]: server };
		// The project's runnable paper agents (Paper2Agent), on the same token.
		// Each call still lands in the paper's run log, so the researcher can
		// see what the coding agent ran on their behalf
		if (Ahafrog.PaperAgents?.mcpClientConfig) {
			try {
				mcpServers[Ahafrog.PaperAgents.SERVER_NAME] = Ahafrog.PaperAgents.mcpClientConfig(projectKey);
			}
			catch (e) {
				Zotero.debug('Coding.Agents: no paper-agents endpoint: ' + e, 2);
			}
		}
		// Laying out a board from a spec file (canvas/boards.js, canvas/mcp.js).
		// The only one of the three that writes, and it writes boards, never
		// the library
		if (Ahafrog.Canvas?.MCP?.clientConfig) {
			try {
				mcpServers[Ahafrog.Canvas.MCP.SERVER_NAME] = Ahafrog.Canvas.MCP.clientConfig();
			}
			catch (e) {
				Zotero.debug('Coding.Agents: no canvas endpoint: ' + e, 2);
			}
		}
		await IOUtils.writeJSON(path, {
			[MARKER]: 'written by AhaFrog-Research; delete this key to keep your own edits',
			mcpServers
		});
		return true;
	};

	/**
	 * Start the agent when the workbench opens the folder.
	 *
	 * A folder-open task is the workbench's own way to run something in a
	 * terminal at start-up, so no extension is needed. .vscode/tasks.json is
	 * only written when absent or ours; with no agent, ours is emptied.
	 */
	this.writeAutoStart = async function (workspacePath, agent) {
		let dir = PathUtils.join(workspacePath, '.vscode');
		let path = PathUtils.join(dir, 'tasks.json');
		try {
			let existing = await IOUtils.readUTF8(path);
			if (!existing.includes(MARKER)) {
				return false;
			}
		}
		catch (e) {
			// Absent
		}
		await IOUtils.makeDirectory(dir, { ignoreExisting: true });
		let tasks = [];
		if (agent) {
			let cmd = this.launchCommand(agent);
			tasks.push({
				label: agent.name,
				type: 'process',
				command: cmd.path,
				args: cmd.args,
				// The workbench's own variable, not a JS template
				// eslint-disable-next-line no-template-curly-in-string
				options: { cwd: '${workspaceFolder}' },
				isBackground: true,
				problemMatcher: [],
				presentation: { reveal: 'always', panel: 'dedicated', focus: true, showReuseMessage: false, clear: true },
				runOptions: { runOn: 'folderOpen' },
			});
		}
		await IOUtils.writeJSON(path, { [MARKER]: true, version: '2.0.0', tasks });
		return true;
	};
};
