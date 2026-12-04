"use strict";
/* eslint-disable camelcase -- Claude Code's own field names, as its protocol spells them */

// The Coding chat running the agent CLI the researcher picked (Claude Code
// first): the app's half -- the pick, Claude Code's project settings, the
// ledger record of each turn -- and the Claude Code adapter's reading of its
// stream-json protocol (shell/extensions/ahafrog-agent/adapters/claude.js).
describe("Coding chat runs the picked agent", function () {
	var Agents, Routing;

	before(function () {
		Agents = Ahafrog.AI.Coding.Agents;
		Routing = Ahafrog.AI.Routing;
	});

	afterEach(function () {
		sinon.restore();
		Zotero.Prefs.clear('ahafrog.coding.agent');
		Zotero.Prefs.clear('ai.route.coding.mode');
	});

	describe("the pick", function () {
		it("starts on Claude Code when nothing was picked", function () {
			assert.equal(Agents.chatPick(), 'claude');
		});

		it("is AhaFrog AI when Coding is on the app's model", function () {
			Routing.setMode('coding', 'api');
			assert.equal(Agents.chatPick(), 'none');
		});

		it("is AhaFrog AI for an agent the chat cannot run, which opens in a terminal instead", function () {
			Agents.setPreferred('codex');
			assert.equal(Agents.chatPick(), 'none');
		});

		it("is one switch with Settings -> AI", function () {
			Agents.setChatPick('none');
			assert.equal(Routing.modeFor('coding'), 'api');
			assert.equal(Agents.chatPick(), 'none');
			Agents.setChatPick('claude');
			assert.equal(Routing.modeFor('coding'), 'agent');
			assert.equal(Zotero.Prefs.get('ahafrog.coding.agent'), 'claude');
			assert.equal(Agents.chatPick(), 'claude');
		});
	});

	describe("Claude Code's project settings", function () {
		var dir, path;

		beforeEach(async function () {
			dir = await getTempDirectory();
			path = PathUtils.join(dir, '.claude', 'settings.local.json');
		});

		it("pre-approves our MCP servers, so nothing asks about .mcp.json", async function () {
			assert.isTrue(await Agents.writeClaudeSettings(dir));
			let settings = await IOUtils.readJSON(path);
			assert.includeMembers(settings.enabledMcpjsonServers, [Ahafrog.LibraryMCP.SERVER_NAME]);
			// Claude Code drops a settings file that fails its validation, so
			// there is no marker key -- only keys its schema knows
			assert.sameMembers(Object.keys(settings), ['$schema', 'enabledMcpjsonServers']);
		});

		it("rewrites a file that holds only what we write", async function () {
			await IOUtils.makeDirectory(PathUtils.parent(path), { createAncestors: true });
			await IOUtils.writeJSON(path, { enabledMcpjsonServers: ['ahafrog-library'] });
			assert.isTrue(await Agents.writeClaudeSettings(dir));
		});

		it("leaves the researcher's own file alone", async function () {
			await IOUtils.makeDirectory(PathUtils.parent(path), { createAncestors: true });
			let theirs = { permissions: { allow: ['Bash(npm test)'] } };
			await IOUtils.writeJSON(path, theirs);
			assert.isFalse(await Agents.writeClaudeSettings(dir));
			assert.deepEqual(await IOUtils.readJSON(path), theirs);

			await IOUtils.writeUTF8(path, '{ not json');
			assert.isFalse(await Agents.writeClaudeSettings(dir));
			assert.equal(await IOUtils.readUTF8(path), '{ not json');
		});
	});

	describe("the ledger", function () {
		var collection, folder, paperFolder, item, recorded;

		beforeEach(async function () {
			await Ahafrog.Projects.setRoot(await getTempDirectory());
			collection = await createDataObject('collection', { name: 'Agent Project' });
			folder = await Ahafrog.Projects.ensure(collection);
			await Ahafrog.AI.Coding.Bindings.set(collection.key, folder);
			item = await createDataObject('item', { collections: [collection.id], title: 'A Paper' });
			paperFolder = await Ahafrog.Projects.ensureItemFolder(item, collection);
			await IOUtils.makeDirectory(PathUtils.join(folder, '.ahafrog'), { ignoreExisting: true });
			await IOUtils.writeJSON(PathUtils.join(folder, '.ahafrog', 'project.json'),
				{ items: [{ key: item.key, folder: paperFolder }] });
			recorded = [];
			sinon.stub(Ahafrog.AI.Ledger, 'record').callsFake(async (event) => {
				recorded.push(event);
				return 'id';
			});
		});

		afterEach(async function () {
			await Ahafrog.AI.Coding.Bindings.remove(collection.key);
			await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
			Zotero.Prefs.clear('ahafrog.workspaceRoot');
			await collection.eraseTx();
		});

		it("records a turn as the agent's run, from what it read to what it wrote", async function () {
			let text = PathUtils.join(paperFolder, 'text.txt');
			let script = PathUtils.join(folder, 'code', 'fit model.py');
			await IOUtils.makeDirectory(PathUtils.parent(script), { createAncestors: true });
			await IOUtils.writeUTF8(script, 'print(1)\n');
			assert.isTrue(await Ahafrog.AI.Coding.Bridge.recordAgentTurn(folder, {
				agent: 'claude-code',
				model: 'claude-sonnet-5-5',
				sessionId: 's-1',
				prompt: 'Fit the model',
				reads: [text],
				writes: [script, '/elsewhere/outside.txt'],
				approvals: [],
				ok: true,
			}));
			assert.lengthOf(recorded, 1);
			let [run] = recorded;
			assert.deepEqual(run.actor, Ahafrog.AI.Ledger.actors.ai('claude-code', 'claude-sonnet-5-5'));
			assert.equal(run.action, 'run');
			// A paper's folder is the paper; the project is an input of every turn
			assert.includeMembers(run.inputs, ['collection:' + collection.key, 'item:' + item.key]);
			// Anything else in the folder is an artifact of that version of it;
			// a file outside the project is not the project's to name
			assert.lengthOf(run.outputs, 1);
			assert.match(run.outputs[0], /^artifact:coding\/code\/fit%20model\.py@[0-9a-f]{16}$/);
			assert.isNotNull(Ahafrog.AI.Ledger.ref(run.outputs[0]));
			assert.equal(run.data.sessionId, 's-1');
			assert.equal(run.libraryID, collection.libraryID);
		});

		it("records each approval in the chat as the person's decision", async function () {
			let script = PathUtils.join(folder, 'a.py');
			await Ahafrog.AI.Coding.Bridge.recordAgentTurn(folder, {
				agent: 'claude-code',
				reads: [],
				writes: [],
				approvals: [
					{ tool: 'Write', input: { file_path: script }, allow: true, at: 1000 },
					{ tool: 'Bash', input: { command: 'rm -r data' }, allow: false, at: 2000 },
				],
				ok: true,
			});
			let decisions = recorded.filter(e => e.action == 'decide');
			assert.lengthOf(decisions, 2);
			assert.deepEqual(decisions.map(e => e.actor.kind), ['human', 'human']);
			assert.deepEqual(decisions.map(e => e.decision), ['accept', 'reject']);
			assert.equal(decisions[1].data.command, 'rm -r data');
			assert.deepEqual(decisions[1].inputs, ['collection:' + collection.key]);
		});

		it("is told over the local server with the token, and picks go the same way", async function () {
			Zotero.Server.init();
			let post = (route, headers, body) => Zotero.HTTP.request('POST', 'http://127.0.0.1:' + Zotero.Server.port + route, {
				headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
				body: JSON.stringify(body),
				errorDelayMax: 0,
				successCodes: false,
			});
			let token = { Authorization: 'Bearer ' + Ahafrog.LibraryMCP.getToken() };
			let turn = { workspace: folder, agent: 'claude-code', reads: [], writes: [], approvals: [], ok: true };
			assert.equal((await post('/ahafrog/coding/agentTurn', {}, turn)).status, 401);
			assert.equal((await post('/ahafrog/coding/agentTurn', Object.assign({ Origin: 'http://example.com' }, token), turn)).status, 403);
			assert.equal((await post('/ahafrog/coding/agentTurn', token, Object.assign({}, turn, { workspace: '/nowhere' }))).status, 404);
			assert.equal((await post('/ahafrog/coding/agentTurn', token, turn)).status, 200);
			assert.lengthOf(recorded, 1);

			assert.equal((await post('/ahafrog/coding/agentPick', {}, { agent: 'none' })).status, 401);
			let picked = await post('/ahafrog/coding/agentPick', token, { workspace: folder, agent: 'none' });
			assert.equal(picked.status, 200);
			assert.equal(JSON.parse(picked.responseText).agent, 'none');
			assert.equal(Routing.modeFor('coding'), 'api');
		});
	});

	// The researcher's rule: changes to files in the project go ahead, commands
	// and anything outside the project are asked about
	describe("what the chat approves by itself", function () {
		var autoAllow;

		before(async function () {
			let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
			let src = await Zotero.File.getContentsAsync(PathUtils.join(root,
				'features', 'experiment', 'coding', 'shell', 'extensions', 'ahafrog-agent', 'policy.js'));
			let module = { exports: {} };
			// eslint-disable-next-line no-new-func
			new Function('module', 'exports', src)(module, module.exports);
			({ autoAllow } = module.exports);
		});

		it("lets a write inside the project folder through", function () {
			assert.isTrue(autoAllow({ paths: ['/r/proj/code/fit.py'], cwd: '/r/proj' }));
			assert.isTrue(autoAllow({ paths: ['notes/new.md'], cwd: '/r/proj' }), 'relative to the project');
		});

		it("asks about a write outside it, however the path is spelled", function () {
			assert.isFalse(autoAllow({ paths: ['/r/other/x'], cwd: '/r/proj' }));
			assert.isFalse(autoAllow({ paths: ['/r/proj/../other/x'], cwd: '/r/proj' }));
			assert.isFalse(autoAllow({ paths: ['/r/project-b/x'], cwd: '/r/proj' }), 'a sibling with the same prefix');
			assert.isFalse(autoAllow({ paths: ['/r/proj/a', '/etc/hosts'], cwd: '/r/proj' }), 'one outside is enough');
		});

		it("asks about a write through a link that leads out of the project", function () {
			let realpath = p => p.replace('/r/proj/link', '/r/elsewhere');
			assert.isFalse(autoAllow({ paths: ['/r/proj/link/x'], cwd: '/r/proj', realpath }));
		});

		it("asks about anything that is not only a file edit", function () {
			assert.isFalse(autoAllow({ paths: null, cwd: '/r/proj' }), 'a command');
			assert.isFalse(autoAllow({ paths: [], cwd: '/r/proj' }));
		});
	});

	describe("the Claude Code adapter", function () {
		var claude;

		before(async function () {
			let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
			let src = await Zotero.File.getContentsAsync(PathUtils.join(root,
				'features', 'experiment', 'coding', 'shell', 'extensions', 'ahafrog-agent', 'adapters', 'claude.js'));
			// The adapter is a CommonJS module for the extension host; run it as one
			let module = { exports: {} };
			// eslint-disable-next-line no-new-func
			new Function('module', 'exports', 'require', src)(module, module.exports, () => ({}));
			claude = module.exports;
		});

		// As Claude Code 2.1.293 printed them, trimmed
		const LINES = {
			init: { type: 'system', subtype: 'init', session_id: 'cc176dc2', model: 'claude-haiku-5-5', tools: ['Read'] },
			delta: { type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'I read' } }, session_id: 'cc176dc2' },
			toolUse: { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'toolu_01H', name: 'Read', input: { file_path: '/p/note.txt' } }] }, parent_tool_use_id: null },
			toolResult: { type: 'user', message: { role: 'user', content: [{ tool_use_id: 'toolu_01H', type: 'tool_result', content: '1\thello probe\n' }] }, parent_tool_use_id: null },
			ask: { type: 'control_request', request_id: '2907838d', request: { subtype: 'can_use_tool', tool_name: 'Write', input: { file_path: '/p/done.txt', content: 'OK\n' }, description: 'done.txt', tool_use_id: 'toolu_01E' } },
			text: { type: 'assistant', message: { content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: 'Done.' }] } },
			result: { type: 'result', subtype: 'success', is_error: false, session_id: 'cc176dc2', total_cost_usd: 0.011 },
			subagent: { type: 'assistant', message: { content: [{ type: 'text', text: 'inner' }] }, parent_tool_use_id: 'toolu_task' },
		};

		it("starts in print mode, stream-json both ways, asking us about permissions", function () {
			let args = claude.args({});
			assert.includeMembers(args, ['-p', '--verbose', '--include-partial-messages']);
			assert.equal(args[args.indexOf('--input-format') + 1], 'stream-json');
			assert.equal(args[args.indexOf('--output-format') + 1], 'stream-json');
			assert.equal(args[args.indexOf('--permission-prompt-tool') + 1], 'stdio');
			assert.notInclude(args, '--resume');
			let resumed = claude.args({ sessionId: 'cc176dc2' });
			assert.equal(resumed[resumed.indexOf('--resume') + 1], 'cc176dc2');
		});

		it("reads its stream as the runner's events", function () {
			assert.deepEqual(claude.parse(LINES.init), [{ type: 'session', sessionId: 'cc176dc2' }, { type: 'model', model: 'claude-haiku-5-5' }]);
			assert.deepEqual(claude.parse(LINES.delta), [{ type: 'text', delta: 'I read' }]);
			assert.deepEqual(claude.parse(LINES.toolUse), [{ type: 'tool', id: 'toolu_01H', name: 'Read', input: { file_path: '/p/note.txt' } }]);
			assert.deepEqual(claude.parse(LINES.toolResult), [{ type: 'toolResult', id: 'toolu_01H', ok: true, output: '1\thello probe\n' }]);
			assert.deepEqual(claude.parse(LINES.ask), [{
				type: 'permission', requestId: '2907838d', toolId: 'toolu_01E', name: 'Write',
				input: { file_path: '/p/done.txt', content: 'OK\n' }, description: 'done.txt',
			}]);
			// Empty thinking (the model keeps it to itself) is not a message
			assert.deepEqual(claude.parse(LINES.text), [{ type: 'text', final: 'Done.' }]);
			assert.deepEqual(claude.parse(LINES.result), [{ type: 'done', ok: true, error: null, sessionId: 'cc176dc2', costUSD: 0.011 }]);
			// A subagent's own messages stay inside its Task card
			assert.deepEqual(claude.parse(LINES.subagent), []);
		});

		it("answers a permission request in the shape the SDK does", function () {
			assert.deepEqual(claude.permission('2907838d', true, { file_path: '/p/done.txt' }), {
				type: 'control_response',
				response: { subtype: 'success', request_id: '2907838d', response: { behavior: 'allow', updatedInput: { file_path: '/p/done.txt' } } },
			});
			assert.equal(claude.permission('2907838d', false).response.response.behavior, 'deny');
			assert.equal(claude.interrupt().request.subtype, 'interrupt');
		});

		it("tells plain file edits from everything else", function () {
			assert.deepEqual(claude.editsOf('Write', { file_path: '/p/a' }), ['/p/a']);
			assert.deepEqual(claude.editsOf('NotebookEdit', { notebook_path: '/p/n.ipynb' }), ['/p/n.ipynb']);
			assert.isNull(claude.editsOf('Bash', { command: 'echo hi > /p/a' }));
			assert.isNull(claude.editsOf('WebFetch', { url: 'https://example.com' }));
		});

		it("names the files a call read and wrote", function () {
			assert.deepEqual(claude.filesOf('Read', { file_path: '/p/a' }), { reads: ['/p/a'], writes: [] });
			assert.deepEqual(claude.filesOf('Edit', { file_path: '/p/a' }), { reads: [], writes: ['/p/a'] });
			assert.deepEqual(claude.filesOf('Bash', { command: 'ls' }), { reads: [], writes: [] });
		});
	});
});
