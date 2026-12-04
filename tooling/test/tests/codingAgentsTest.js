"use strict";

describe("Ahafrog.AI.Coding.Agents", function () {
	var Agents, dir, bin;

	before(function () {
		Agents = Ahafrog.AI.Coding.Agents;
	});

	beforeEach(async function () {
		dir = await getTempDirectory();
		bin = PathUtils.join(dir, 'bin');
		await IOUtils.makeDirectory(bin);
	});

	afterEach(function () {
		sinon.restore();
		Zotero.Prefs.clear('ahafrog.coding.agent');
	});

	async function fakeCLI(name, output) {
		let path = PathUtils.join(bin, name);
		await IOUtils.writeUTF8(path, `#!/bin/sh\necho "${output}"\n`);
		await IOUtils.setPermissions(path, 0o755);
		return path;
	}

	it("should find an agent CLI outside PATH and read its version", async function () {
		let path = await fakeCLI('codex', 'codex-cli 0.162.0-alpha.2');
		// A Dock-launched app does not get the user's PATH; the toolchain dirs
		// are where npm-global CLIs actually live
		sinon.stub(Agents, 'searchDirs').resolves([bin]);
		let found = await Agents.detect({ refresh: true });
		let codex = found.find(a => a.id == 'codex');
		assert.ok(codex);
		assert.equal(codex.path, path);
		assert.equal(codex.kind, 'cli');
		assert.equal(codex.version, '0.162.0-alpha.2');
	});

	it("should not take a file that is not executable", async function () {
		await IOUtils.writeUTF8(PathUtils.join(bin, 'claude'), 'not a program');
		sinon.stub(Agents, 'searchDirs').resolves([bin]);
		let found = await Agents.detect({ refresh: true });
		assert.notOk(found.find(a => a.id == 'claude'));
	});

	it("should prefer the user's pick, and allow none", async function () {
		await fakeCLI('claude', '2.1.0 (Claude Code)');
		await fakeCLI('qwen', '0.5.1');
		sinon.stub(Agents, 'searchDirs').resolves([bin]);
		await Agents.detect({ refresh: true });
		assert.equal((await Agents.preferred()).id, 'claude', 'first in the list by default');
		Agents.setPreferred('qwen');
		assert.equal((await Agents.preferred()).id, 'qwen');
		Agents.setPreferred(null);
		assert.isNull(await Agents.preferred());
	});

	it("should start an agent through a login shell, quoting its path", function () {
		let cmd = Agents.launchCommand({ path: "/Users/x/it's here/claude" });
		assert.equal(cmd.path, '/bin/zsh');
		assert.deepEqual(cmd.args, ['-lic', "exec '/Users/x/it'\\''s here/claude'"]);
	});

	it("should never replace a researcher's own AGENTS.md or tasks.json", async function () {
		await IOUtils.writeUTF8(PathUtils.join(dir, 'AGENTS.md'), '# My rules');
		await Agents.writeAgentFiles(dir, 'Thesis');
		assert.equal(await IOUtils.readUTF8(PathUtils.join(dir, 'AGENTS.md')), '# My rules');
		assert.include(await IOUtils.readUTF8(PathUtils.join(dir, 'CLAUDE.md')), '.ahafrog/project.json',
			'an absent file is written');

		await IOUtils.makeDirectory(PathUtils.join(dir, '.vscode'));
		let tasks = PathUtils.join(dir, '.vscode', 'tasks.json');
		await IOUtils.writeUTF8(tasks, '{"version":"2.0.0","tasks":[]}');
		assert.isFalse(await Agents.writeAutoStart(dir, { name: 'Codex', path: '/bin/echo' }));
		assert.equal(await IOUtils.readUTF8(tasks), '{"version":"2.0.0","tasks":[]}');
	});

	it("should write, update and clear its own folder-open task", async function () {
		let agent = { name: 'Claude Code', path: '/bin/echo' };
		assert.isTrue(await Agents.writeAutoStart(dir, agent));
		let tasks = PathUtils.join(dir, '.vscode', 'tasks.json');
		let json = await IOUtils.readJSON(tasks);
		assert.lengthOf(json.tasks, 1);
		assert.equal(json.tasks[0].runOptions.runOn, 'folderOpen');
		assert.equal(json.tasks[0].command, '/bin/zsh');

		assert.isTrue(await Agents.writeAutoStart(dir, null), 'ours, so ours to rewrite');
		assert.lengthOf((await IOUtils.readJSON(tasks)).tasks, 0);
	});

	it("should list the project's paper agents beside the library in .mcp.json", async function () {
		sinon.stub(Ahafrog.LibraryMCP, 'clientConfig').returns({ type: 'http', url: 'http://127.0.0.1:1/mcp' });
		sinon.stub(Ahafrog.PaperAgents, 'mcpClientConfig').callsFake(key => ({ type: 'http', url: 'http://127.0.0.1:1/mcp/paper-agents?project=' + key }));
		assert.isTrue(await Agents.writeMcpConfig(dir, 'ABCD2345'));
		let json = await IOUtils.readJSON(PathUtils.join(dir, '.mcp.json'));
		assert.ok(json.mcpServers[Ahafrog.LibraryMCP.SERVER_NAME]);
		assert.equal(json.mcpServers[Ahafrog.PaperAgents.SERVER_NAME].url,
			'http://127.0.0.1:1/mcp/paper-agents?project=ABCD2345');
	});
});
