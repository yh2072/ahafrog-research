"use strict";

/* eslint-disable camelcase -- MCP and OpenAI wire names */

// Paper agents (Ahafrog.PaperAgents). Nothing here touches the network or a
// real agent: the model is a sinon stub, the "local agent" is a shell script
// that writes a manifest and two tools, and the tools are shell scripts that
// print JSON.
describe("Ahafrog.PaperAgents", function () {
	this.timeout(60000);
	var win, root, PA;

	const PAPER_TEXT = `Deep sleep predicts insight. We report accuracy 0.912 on the held-out set (Table 2, page 6)
and an AUC of 0.80 (Figure 3b). See also https://example.com/blog and https://github.com/features/actions.

Code availability
The code is available at https://github.com/frog-lab/sleep-
insight.git and the processed data at https://doi.org/10.5281/zenodo.1234567.

References
[1] https://github.com/other/unrelated-tool (a library we used).`;

	// The fake agent: overwrites the manifest with its tools and tests (and,
	// to check we restore it, a wrong paper title), writes two tools, and
	// talks in Claude Code's stream-json
	const FAKE_AGENT = `#!/bin/sh
echo '{"type":"system","subtype":"init"}'
echo '{"type":"assistant","message":{"content":[{"type":"text","text":"Cloning the repo"}]}}'
echo '{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Bash","input":{"command":"git clone --depth 1 https://github.com/frog-lab/sleep-insight repo"}}]}}'
echo 'warming up' 1>&2
mkdir -p tools env
cat > tools/acc.sh <<'EOT'
#!/bin/sh
read ARGS
case "$ARGS" in
  *subset*) echo '{"accuracy": 0.5, "n": 10}' ;;
  *) echo '{"accuracy": 0.91, "n": 1000}' ;;
esac
EOT
cat > tools/auc.sh <<'EOT'
#!/bin/sh
echo "computing" 1>&2
echo '{"metrics": {"auc": 0.61}}'
EOT
cat > env/README.md <<'EOT'
none needed
EOT
cat > manifest.json <<'EOT'
{
  "paper": { "title": "WRONG TITLE" },
  "env": { "kind": "none" },
  "tools": [
    { "name": "accuracy", "description": "Held-out accuracy of the insight classifier",
      "inputSchema": { "type": "object", "properties": { "subset": { "type": "string" } } },
      "entry": ["sh", "tools/acc.sh"], "source": "repo/eval.py" },
    { "name": "auc", "description": "ROC AUC", "entry": ["sh", "tools/auc.sh"] },
    { "name": "no entry" }
  ],
  "tests": [
    { "id": "t1", "tool": "accuracy", "inputs": {}, "expect": [ { "result": "r1", "path": "accuracy", "value": 999 }, { "path": "n", "value": 1000 } ] },
    { "id": "t2", "tool": "auc", "inputs": {}, "expect": [ { "result": "r2", "path": "metrics.auc", "tolerance": { "rel": 1 } } ] },
    { "id": "t3", "tool": "missing", "inputs": {}, "expect": [ { "path": "x", "value": 1 } ] }
  ],
  "notes": "AUC did not reproduce with the released checkpoint."
}
EOT
echo '{"type":"result","subtype":"success","result":"Built 2 tools"}'
`;

	const RESULTS_REPLY = '```json\n' + JSON.stringify({
		results: [
			{ id: 'r1', claim: 'Held-out accuracy', value: 0.912, tolerance: { rel: 0.05 }, where: { page: 6, table: '2' }, quote: 'accuracy 0.912' },
			{ id: 'r2', claim: 'AUC', value: '0.80', where: { figure: '3b' } },
			{ claim: 'no value' }
		]
	}) + '\n```';

	before(async function () {
		PA = Ahafrog.PaperAgents;
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	beforeEach(async function () {
		root = await getTempDirectory();
		Zotero.Prefs.clear('baseAttachmentPath');
		await Ahafrog.Projects.setRoot(root);
	});

	afterEach(async function () {
		sinon.restore();
		for (let d of win.document.querySelectorAll('dialog.af-pa, dialog.af-dialog')) {
			d._pa?.close();
			d.remove();
		}
		await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
		Ahafrog.Projects.setCurrent(null);
	});

	async function fakeAgent() {
		let dir = await getTempDirectory();
		let path = PathUtils.join(dir, 'fake-agent');
		await IOUtils.writeUTF8(path, FAKE_AGENT);
		await IOUtils.setPermissions(path, 0o755);
		return { id: 'fake', name: 'Fake Agent', kind: 'cli', path, version: '1.0' };
	}

	async function paperInProject(title = 'Deep sleep predicts insight') {
		let collection = await createDataObject('collection', { name: 'Sleep project ' + Zotero.Utilities.randomString(4) });
		await Ahafrog.Projects.ensure(collection);
		let item = await createDataObject('item', { title, collections: [collection.id] });
		return { collection, item };
	}

	// Steps 1-4 the way the builder runs them
	async function builtAndVerified() {
		let { collection, item } = await paperInProject();
		await PA.detectLinks(item, { collection, text: PAPER_TEXT });
		let m = await PA.load(item, collection);
		await PA.confirmLinks(item, m.links.proposed.filter(l => l.inSection), { collection });
		sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(RESULTS_REPLY);
		await PA.extractResults(item, { collection, text: PAPER_TEXT });
		Ahafrog.AI.Provider.chat.restore();
		m = await PA.load(item, collection);
		await PA.confirmResults(item, m.results.proposed, { collection });
		let handle = await PA.build(item, { collection, agent: await fakeAgent() });
		await handle.done;
		await PA.runTests(item, { collection });
		return { collection, item };
	}

	describe("finding code and data links", function () {
		it("should find links under Code availability first, joined and normalised", function () {
			let links = PA.findLinks(PAPER_TEXT);
			let urls = links.map(l => l.url);
			assert.equal(urls[0], 'https://github.com/frog-lab/sleep-insight', 'line-broken .git URL rejoined, repo root');
			assert.include(urls, 'https://doi.org/10.5281/zenodo.1234567');
			assert.include(urls, 'https://github.com/other/unrelated-tool');
			assert.notInclude(urls, 'https://example.com/blog', 'not a code or data host');
			assert.notOk(urls.some(u => u.includes('github.com/features')), 'not a repository');
			let byUrl = Object.fromEntries(links.map(l => [l.url, l]));
			assert.isTrue(byUrl['https://github.com/frog-lab/sleep-insight'].inSection);
			assert.equal(byUrl['https://doi.org/10.5281/zenodo.1234567'].kind, 'data');
			assert.isTrue(byUrl['https://doi.org/10.5281/zenodo.1234567'].inSection);
			assert.isFalse(byUrl['https://github.com/other/unrelated-tool'].inSection);
			assert.isBelow(urls.indexOf('https://doi.org/10.5281/zenodo.1234567'),
				urls.indexOf('https://github.com/other/unrelated-tool'), 'section links rank first');
		});

		it("should find Chinese availability headings and bare host links", function () {
			let links = PA.findLinks('数据可用性\n数据见 osf.io/abcd3 与 figshare.com/articles/dataset/x/123.');
			assert.deepEqual(links.map(l => [l.url, l.kind, l.inSection]), [
				['https://osf.io/abcd3', 'data', true],
				['https://figshare.com/articles/dataset/x/123', 'data', true]
			]);
		});

		it("should propose links into the agent folder and log the step", async function () {
			let { collection, item } = await paperInProject();
			let m = await PA.detectLinks(item, { collection, text: PAPER_TEXT });
			assert.equal(m.stage, 'links');
			assert.isNull(m.links.confirmed, 'nothing is confirmed until the user does');
			let dir = await PA.existingDirFor(item, collection);
			// In the paper's own folder in the project, beside its PDF
			assert.equal(dir, PathUtils.join(await Ahafrog.Projects.itemFolderFor(item, collection), 'agents'));
			assert.equal(PathUtils.filename(PathUtils.parent(PathUtils.parent(dir))), 'papers');
			assert.equal(await IOUtils.readUTF8(PathUtils.join(dir, 'paper.txt')), PAPER_TEXT);
			await PA.confirmLinks(item, [{ url: 'https://github.com/frog-lab/sleep-insight', kind: 'code' }, { url: 'not a url' }], { collection });
			let log = await PA.readLog(dir);
			assert.deepEqual(log.map(l => l.step), ['links-found', 'links-confirmed']);
			assert.equal(log[1].actor, 'user');
			assert.lengthOf(log[1].links, 1);
		});
	});

	describe("extracting the reported results", function () {
		it("should ask the model and keep only results with a value", async function () {
			let { collection, item } = await paperInProject();
			let chat = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(RESULTS_REPLY);
			let m = await PA.extractResults(item, { collection, text: PAPER_TEXT });
			assert.equal(chat.firstCall.args[0].surface, 'paper2agent');
			assert.include(chat.firstCall.args[0].messages[1].content, 'accuracy 0.912');
			assert.equal(m.stage, 'results');
			assert.lengthOf(m.results.proposed, 2);
			let [r1, r2] = m.results.proposed;
			assert.equal(r1.value, 0.912);
			assert.deepEqual(r1.tolerance, { rel: 0.05 });
			assert.equal(r1.where.table, '2');
			assert.equal(r2.value, 0.8, 'numeric strings become numbers');
			assert.deepEqual(r2.tolerance, { rel: 0.05 }, 'default tolerance for a number');
			assert.equal(PA.refFor(r1), 'Table 2, p. 6');
			assert.deepEqual(r1.check, { quote: 'found', value: 'in-quote' });
			assert.deepEqual(r2.check, { quote: 'none', value: 'in-text' }, '"0.80" is printed in the text');
			let system = chat.firstCall.args[0].messages[0].content;
			assert.include(system, 'character for character');
			assert.include(system, 'leave it out');
			assert.include(chat.firstCall.args[0].messages[1].content, PA.outputLanguage());
			assert.deepEqual(PA.parseWhere('Fig. 3b, p. 4'), { figure: '3b', table: null, page: 4, section: null });
		});
	});

	describe("building, verifying and exposing", function () {
		it("should not build before links and results are confirmed", async function () {
			let { collection, item } = await paperInProject();
			await PA.detectLinks(item, { collection, text: PAPER_TEXT });
			let error;
			try {
				await PA.build(item, { collection, agent: await fakeAgent() });
			}
			catch (e) {
				error = e;
			}
			assert.match(String(error), /confirm the links and the results/);
		});

		it("should run the local agent in the paper's folder and fold in its manifest", async function () {
			let { collection, item } = await paperInProject();
			await PA.detectLinks(item, { collection, text: PAPER_TEXT });
			await PA.confirmLinks(item, [{ url: 'https://github.com/frog-lab/sleep-insight', kind: 'code' }], { collection });
			sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(RESULTS_REPLY);
			await PA.extractResults(item, { collection, text: PAPER_TEXT });
			let proposed = (await PA.load(item, collection)).results.proposed;
			await PA.confirmResults(item, proposed, { collection });

			let events = [];
			let handle = await PA.build(item, { collection, agent: await fakeAgent(), onEvent: ev => events.push(ev) });
			let m = await handle.done;

			assert.deepEqual(events.filter(e => e.kind != 'stderr').map(e => e.kind), ['text', 'tool', 'result']);
			assert.equal(events[1].text, 'Bash: git clone --depth 1 https://github.com/frog-lab/sleep-insight repo');
			assert.equal(m.stage, 'built');
			assert.equal(m.paper.title, 'Deep sleep predicts insight', 'the agent cannot rewrite the paper');
			assert.equal(m.links.confirmed[0].url, 'https://github.com/frog-lab/sleep-insight');
			assert.deepEqual(m.tools.map(t => t.name), ['accuracy', 'auc'], 'a tool without an entry is dropped');
			assert.deepEqual(m.tests.map(t => t.id), ['t1', 't2'], 'a test of a missing tool is dropped');
			assert.equal(m.tests[0].expect[0].value, 0.912, 'expected values come from the answer key, not the agent');
			assert.equal(m.tests[0].expect[0].ref, 'Table 2, p. 6');
			assert.equal(m.tests[1].expect[0].value, 0.8);
			assert.deepEqual(m.tests[1].expect[0].tolerance, { rel: 0.05 }, 'the agent cannot widen the tolerance');
			assert.lengthOf(m.tests[0].expect, 1, 'an expectation without a result id is the agent\'s number, not the paper\'s');
			assert.equal(m.build.dropped, 1);
			assert.equal(m.builtBy.name, 'Fake Agent');
			assert.equal(m.build.exitCode, 0);
			assert.include(m.notes, 'AUC did not reproduce');

			let dir = await PA.existingDirFor(item, collection);
			assert.include(await IOUtils.readUTF8(PathUtils.join(dir, 'TASK.md')), 'NEVER install anything system-wide');
			let steps = (await PA.readLog(dir)).map(l => l.step);
			assert.includeMembers(steps, ['build-start', 'agent', 'build-finished']);
			let start = (await PA.readLog(dir)).find(l => l.step == 'build-start');
			assert.equal(start.actor, 'user');
			assert.include(start.command, '<TASK.md>', 'the log names the task file rather than inlining it');
		});

		it("should verify against the paper and expose only passing tools", async function () {
			let { collection, item } = await builtAndVerified();
			let m = await PA.load(item, collection);
			assert.equal(m.stage, 'tested');
			let t1 = m.status.tests.t1;
			assert.equal(t1.state, 'pass');
			assert.equal(t1.comparisons[0].actual, 0.91);
			assert.closeTo(t1.comparisons[0].relDiff, (0.91 - 0.912) / 0.912, 1e-9);
			assert.equal(m.status.tests.t2.state, 'fail');
			assert.equal(m.status.tests.t2.comparisons[0].actual, 0.61);
			assert.deepEqual(m.status.tools, { accuracy: 'pass', auc: 'fail' });
			assert.deepEqual(PA.badge(m), { passed: 1, total: 2, verified: true });

			let refused;
			try {
				await PA.expose(item, ['accuracy', 'auc'], { collection });
			}
			catch (e) {
				refused = e;
			}
			assert.match(String(refused), /only passing tools/);
			assert.deepEqual((await PA.toolsFor(item.id)), [], 'nothing exposed yet');

			await PA.expose(item, ['accuracy'], { collection });
			let tools = await PA.toolsFor(item.id);
			assert.lengthOf(tools, 1);
			assert.equal(tools[0].type, 'function');
			assert.equal(tools[0].function.name, 'accuracy');
			assert.include(tools[0].function.description, 'reproduced 1/2');
			assert.deepEqual(tools[0].function.parameters.properties, { subset: { type: 'string' } });

			let r = await PA.callTool(item.id, 'accuracy', { subset: 'mine' });
			assert.isTrue(r.ok);
			assert.deepEqual(r.output, { accuracy: 0.5, n: 10 });
			let record = await IOUtils.readJSON(r.runFile);
			assert.deepEqual(record.args, { subset: 'mine' });
			assert.equal(record.source, 'chat');

			let notExposed;
			try {
				await PA.callTool(item.id, 'auc', {});
			}
			catch (e) {
				notExposed = e;
			}
			assert.match(String(notExposed), /not an exposed tool/);
		});

		it("should compare with tolerance, paths and strings", function () {
			assert.isTrue(PA.compare({ path: 'a.b[1]', value: 10, tolerance: { abs: 0.5 } }, { a: { b: [0, 10.4] } }).pass);
			assert.isFalse(PA.compare({ path: 'a', value: 10, tolerance: { abs: 0.5 } }, { a: 10.6 }).pass);
			assert.isTrue(PA.compare({ path: 'a', value: 100, tolerance: { rel: 0.01 } }, { a: '99.2' }).pass);
			assert.isFalse(PA.compare({ path: 'missing', value: 1 }, { a: 1 }).pass);
			assert.isTrue(PA.compare({ path: 'label', value: 'Insight' }, { label: ' insight ' }).pass);
			assert.isTrue(PA.compare({ path: 'ok', value: true }, { ok: true }).pass);
		});
	});

	describe("MCP endpoint", function () {
		async function post(body, headers = {}) {
			let xhr = await Zotero.HTTP.request('POST',
				'http://127.0.0.1:' + Zotero.Server.port + '/mcp/paper-agents', {
					body: JSON.stringify(body),
					headers: {
						'Content-Type': 'application/json',
						Authorization: 'Bearer ' + Ahafrog.LibraryMCP.getToken(),
						...headers
					},
					successCodes: false
				});
			return { status: xhr.status, json: xhr.responseText ? JSON.parse(xhr.responseText) : null };
		}

		it("should list and call only exposed, passing tools", async function () {
			let { collection, item } = await builtAndVerified();
			let list = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
			assert.equal(list.status, 200);
			assert.notInclude(list.json.result.tools.map(t => t.name), `${item.key}__accuracy`, 'not exposed yet');

			await PA.expose(item, ['accuracy'], { collection });
			list = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
			let mine = list.json.result.tools.filter(t => t.name.startsWith(item.key + '__'));
			assert.deepEqual(mine.map(t => t.name), [`${item.key}__accuracy`]);
			assert.equal(mine[0].inputSchema.type, 'object');

			let scoped = await post({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, {});
			assert.ok(scoped.json.result);

			let call = await post({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: `${item.key}__accuracy`, arguments: {} } });
			assert.isFalse(call.json.result.isError);
			assert.deepEqual(call.json.result.structuredContent.output, { accuracy: 0.91, n: 1000 });
			let auc = await post({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: `${item.key}__auc`, arguments: {} } });
			assert.ok(auc.json.error, 'a failing tool is not callable');

			let dir = await PA.existingDirFor(item, collection);
			let call1 = (await PA.readLog(dir)).filter(l => l.step == 'tool-call' && l.source == 'mcp');
			assert.lengthOf(call1, 1);
			assert.equal(call1[0].actor, 'agent');

			let init = await post({ jsonrpc: '2.0', id: 6, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
			assert.equal(init.json.result.serverInfo.name, 'ahafrog-paper-agents');
			assert.equal((await post({ jsonrpc: '2.0', id: 7, method: 'tools/list' }, { Authorization: '' })).status, 401);
			assert.equal((await post({ jsonrpc: '2.0', id: 8, method: 'tools/list' }, { Origin: 'https://evil.example' })).status, 403);
		});
	});

	describe("several papers", function () {
		it("should plan, run, summarise and save a hypothesis with evidence", async function () {
			let a = await builtAndVerified();
			await PA.expose(a.item, ['accuracy'], { collection: a.collection });
			// A second paper in the same project, its agent written directly
			let b = await createDataObject('item', { title: 'REM and remote associates', collections: [a.collection.id] });
			let dirA = await PA.existingDirFor(a.item, a.collection);
			let manifestA = await PA.load(a.item, a.collection);
			let dirB = await PA.dirFor(b, a.collection);
			await IOUtils.makeDirectory(PathUtils.join(dirB, 'tools'), { ignoreExisting: true });
			await IOUtils.copy(PathUtils.join(dirA, 'tools', 'acc.sh'), PathUtils.join(dirB, 'tools', 'acc.sh'));
			await PA.writeManifest(dirB, {
				...manifestA,
				paper: { ...manifestA.paper, key: b.key, title: 'REM and remote associates' },
				exposed: ['accuracy'],
				tools: [manifestA.tools[0]],
				tests: [manifestA.tests[0]],
				status: { tests: { t1: { state: 'pass' } }, tools: {}, verifiedAt: new Date().toISOString() }
			});

			let agents = await PA.listForProject(a.collection);
			assert.deepEqual(agents.map(x => x.item.id).sort(), [a.item.id, b.id].sort());
			let tools = await PA.projectTools(a.collection, [a.item.id, b.id]);
			assert.deepEqual(tools.map(t => t.function.name).sort(), [`${a.item.key}__accuracy`, `${b.key}__accuracy`].sort());

			let chat = sinon.stub(Ahafrog.AI.Provider, 'chat');
			chat.onFirstCall().resolves(JSON.stringify({ calls: [
				{ tool: `${a.item.key}__accuracy`, args: {}, why: 'baseline' },
				{ tool: `${b.key}__accuracy`, args: { subset: 'rem' }, why: 'on REM data' },
				{ tool: 'invented__tool', args: {} }
			] }));
			chat.onSecondCall().resolves('Accuracy holds on the baseline [P1] but drops on REM data [P2].\nHypothesis: The insight effect depends on REM.');
			let plan = await PA.planCrossPaper(a.collection, [a.item.id, b.id], 'Does the effect hold on REM data?');
			assert.deepEqual(plan.calls.map(c => c.key), [a.item.key, b.key], 'invented tools are dropped');

			let analysis = await PA.runPlan(a.collection, plan);
			assert.deepEqual(analysis.calls.map(c => c.ok), [true, true]);
			assert.deepEqual(analysis.calls[1].output, { accuracy: 0.5, n: 10 });
			assert.deepEqual(analysis.papers.map(p => p.n), [1, 2]);
			assert.include(analysis.summary, '[P2]');
			assert.isTrue(await IOUtils.exists(analysis.file));
			assert.include(chat.secondCall.args[0].messages[1].content, '"accuracy":0.5');

			let task = await PA.saveHypothesis(a.collection, analysis);
			assert.equal(task.title, 'The insight effect depends on REM.');
			let planner = await Ahafrog.Planner.load(a.collection);
			let saved = planner.tasks.find(t => t.id == task.id);
			assert.equal(saved.kind, 'hypothesis');
			assert.equal(saved.status, 'todo');
			assert.match(saved.analysis, /^code\/\.ahafrog\/agents\/_analyses\/.+\.json$/);
			let types = saved.evidence.map(e => e.type);
			assert.equal(types.filter(t => t == 'tool-run').length, 2);
			assert.equal(types.filter(t => t == 'paper').length, 2);
			let table = saved.evidence.find(e => e.type == 'table');
			assert.equal(table.ref, 'Table 2, p. 6', 'the paper result the tool was verified against');
			let run = saved.evidence.find(e => e.type == 'tool-run' && e.paper == b.key);
			// The run is recorded in the paper's own folder, papers/<paper>/agents/
			let folderB = PathUtils.filename(await Ahafrog.Projects.itemFolderFor(b, a.collection));
			assert.equal(run.file.split('/').slice(0, 4).join('/'), `papers/${folderB}/agents/runs`);
			assert.match(run.file, /\.json$/);
			assert.isTrue(await IOUtils.exists(PathUtils.join(Ahafrog.Projects.folderFor(a.collection), ...run.file.split('/'))));

			let cards = await PA.canvasCards(a.collection, analysis);
			assert.lengthOf(cards, 3, 'the hypothesis and one card per paper agent');
			assert.include(cards[0].html, 'depends on REM');
			assert.include(cards[2].html, 'REM and remote associates');
		});
	});

	describe("scientific safeguards", function () {
		it("should check each result's quote and value against the paper's text", function () {
			let text = 'The classifier reached an accu-\nracy of 0.912 on held-out data.\nRecall was .74 and F1 0.80.';
			let [a, b, c, d] = PA.checkResults(PA.normalizeResults([
				{ id: 'a', value: 0.912, quote: 'reached an accuracy of 0.912' },
				{ id: 'b', value: 0.74, quote: 'Recall was .74' },
				{ id: 'c', value: 0.91, quote: 'accuracy of 0.91 on held-out' },
				{ id: 'd', value: 0.8, quote: '' }
			]), text);
			assert.deepEqual(a.check, { quote: 'found', value: 'in-quote' }, 'a line-break hyphen is not a difference');
			assert.deepEqual(b.check, { quote: 'found', value: 'in-quote' }, '.74 is how 0.74 is often printed');
			assert.deepEqual(c.check, { quote: 'missing', value: 'missing' }, '0.91 is not 0.912');
			assert.deepEqual(d.check, { quote: 'none', value: 'in-text' });
			assert.deepEqual(PA.uncheckedResults([a, b, c, d]).map(r => r.id), ['c', 'd']);
		});

		it("should check confirmed results again, after the researcher's edits", async function () {
			let { collection, item } = await paperInProject();
			await PA.detectLinks(item, { collection, text: PAPER_TEXT });
			let m = await PA.confirmResults(item, [
				{ id: 'r1', claim: 'acc', value: '0.912', quote: 'accuracy 0.912' },
				{ id: 'r2', claim: 'acc typo', value: '0.921', quote: 'accuracy 0.912' }
			], { collection });
			assert.equal(m.results.confirmed[0].check.value, 'in-quote');
			assert.equal(m.results.confirmed[1].check.value, 'missing');
			let log = await PA.readLog(await PA.existingDirFor(item, collection));
			assert.deepEqual(log.find(l => l.step == 'results-confirmed').unchecked, ['r2']);
		});

		it("should not compare against a tolerance that is not a number", function () {
			assert.deepEqual(PA.normalizeResults([{ value: 1, tolerance: { rel: NaN } }])[0].tolerance, { rel: 0.05 });
			let UI = PA.UI;
			assert.deepEqual(UI.parseTolerance('5'), { rel: 0.05 });
			assert.deepEqual(UI.parseTolerance('5%'), { rel: 0.05 });
			assert.deepEqual(UI.parseTolerance('±0.02'), { abs: 0.02 });
			assert.deepEqual(UI.parseTolerance('+/-0.02'), { abs: 0.02 });
			assert.isNull(UI.parseTolerance('abc'));
			assert.isNull(UI.parseTolerance(''));
		});

		it("should write each step to the provenance ledger as a person, a model or a data source", async function () {
			let record = sinon.stub(Ahafrog.AI.Ledger, 'record').callsFake(async () => 'e' + record.callCount);
			let { collection, item } = await builtAndVerified();
			await PA.expose(item, ['accuracy'], { collection });
			await PA.callTool(item.id, 'accuracy', {}, { collection, source: 'chat' });
			let events = record.args.map(([e]) => [e.actor.kind, e.action, e.data?.step || e.data?.tool || '']);
			assert.deepInclude(events, ['source', 'extract', 'links']);
			assert.deepInclude(events, ['human', 'decide', 'links']);
			assert.deepInclude(events, ['ai', 'extract', 'results']);
			assert.deepInclude(events, ['human', 'decide', 'results']);
			assert.deepInclude(events, ['human', 'decide', 'build']);
			assert.deepInclude(events, ['ai', 'run', 'build'], 'the local agent is a model');
			assert.deepInclude(events, ['source', 'verify', '']);
			assert.deepInclude(events, ['human', 'decide', 'expose']);
			assert.deepInclude(events, ['human', 'ask', 'accuracy']);
			assert.deepInclude(events, ['source', 'run', 'accuracy']);
			let build = record.args.map(a => a[0]).find(e => e.action == 'run' && e.data.step == 'build');
			assert.equal(build.actor.id, 'fake 1.0@' + PA.PROMPT_VERSIONS.build);
			assert.include(build.inputs, `item:${item.key}`);
			assert.match(build.outputs[0], new RegExp(`^artifact:paper-agent/${item.key}@`));
			let dir = await PA.existingDirFor(item, collection);
			assert.equal((await PA.readLog(dir)).find(l => l.step == 'results-extracted').actor, 'ai');
		});

		it("should not fall back to Coding's agent when Settings says none", async function () {
			sinon.stub(Ahafrog.AI.Coding.Agents, 'preferred').resolves({ id: 'claude', kind: 'cli', path: '/bin/sh' });
			Zotero.Prefs.set('ai.route.paper2agent.agent', 'none');
			try {
				assert.isNull(await PA.resolveAgent());
			}
			finally {
				Zotero.Prefs.clear('ai.route.paper2agent.agent');
			}
		});

		it("should not wait for ever on a tool whose child keeps its output open", async function () {
			let dir = await getTempDirectory();
			await IOUtils.writeUTF8(PathUtils.join(dir, 'bg.sh'), '#!/bin/sh\n(sleep 60) &\necho \'{"a": 1}\'\n');
			let started = Date.now();
			let run = await PA.runTool(dir, { name: 'bg', entry: ['sh', 'bg.sh'] }, {});
			assert.isTrue(run.ok, run.error);
			assert.deepEqual(run.output, { a: 1 });
			assert.isBelow(Date.now() - started, 30000);
		});

		it("should not summarise when no run succeeded, and flag citations of no paper", async function () {
			let { collection, item } = await builtAndVerified();
			let chat = sinon.stub(Ahafrog.AI.Provider, 'chat');
			let analysis = await PA.runPlan(collection, {
				question: 'q',
				calls: [{ id: 'c1', tool: `${item.key}__accuracy`, itemID: item.id, key: item.key, args: {} }]
			});
			assert.isFalse(analysis.calls[0].ok, 'not exposed, so it does not run');
			assert.equal(analysis.summaryError, 'no-runs');
			assert.isFalse(chat.called, 'no model is asked to summarise nothing');

			assert.deepEqual(PA.unknownCitations('Holds [P1], and [P3] agrees [P1].', [{ n: 1 }, { n: 2 }]), ['[P3]']);
			chat.resolves('ok [P1]\nHypothesis: h');
			await PA.summarize({ question: 'q', papers: [{ n: 1, title: 't', key: item.key }], calls: [] });
			let system = chat.lastCall.args[0].messages[0].content;
			assert.include(system, PA.outputLanguage());
			assert.include(system, 'use only the tags');
			assert.include(system, 'not a finding of the paper');
		});

		it("should stop a cross-paper run that was cancelled", async function () {
			let { collection, item } = await builtAndVerified();
			let aborter = new AbortController();
			aborter.abort();
			let error;
			try {
				await PA.runPlan(collection, { question: 'q', calls: [{ id: 'c1', tool: `${item.key}__accuracy`, itemID: item.id, key: item.key, args: {} }] },
					{ signal: aborter.signal });
			}
			catch (e) {
				error = e;
			}
			assert.equal(error?.name, 'AbortError');
		});
	});

	describe("UI", function () {
		it("should register the item pane section", function () {
			let key = Ahafrog.PaperAgents.UI._paneKey;
			assert.ok(key);
			let options = Zotero.ItemPaneManager.customSectionData.options;
			assert.ok((Array.isArray(options) ? options : Object.values(options)).find(s => s.paneID == key));
		});

		it("should show the badge and tools for a paper, and run a tool from the try form", async function () {
			let { collection, item } = await builtAndVerified();
			let body = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
			win.document.documentElement.append(body);
			let summary;
			let pane = await Ahafrog.PaperAgents.UI.renderSection(body, item, { setSectionSummary: s => (summary = s) });
			await win.document.l10n.translateFragment(pane);
			assert.equal(pane.querySelector('.af-pa-badge').dataset.state, 'partial');
			assert.match(pane.querySelector('.af-pa-badge').textContent, /1.*2/);
			assert.match(summary, /1.*2/);
			assert.deepEqual([...pane.querySelectorAll('.af-pa-tool')].map(l => [l.dataset.tool, l.dataset.state]),
				[['accuracy', 'pass'], ['auc', 'fail']]);
			let tryBox = pane.querySelector('.af-pa-try');
			assert.ok(tryBox, 'a passing tool can be tried');
			tryBox.querySelector('[data-arg="subset"]').value = 'x';
			tryBox.querySelector('.af-pa-try-run').click();
			let out = tryBox.querySelector('.af-pa-output');
			for (let i = 0; i < 50 && !out.dataset.ok; i++) {
				await Zotero.Promise.delay(100);
			}
			assert.equal(out.dataset.ok, 'true');
			assert.deepEqual(JSON.parse(out.textContent), { accuracy: 0.5, n: 10 });
			body.remove();
			let dir = await PA.existingDirFor(item, collection);
			assert.ok((await PA.readLog(dir)).find(l => l.step == 'tool-call' && l.source == 'item-pane'));

			// The real section in the item pane
			await win.ZoteroPane.collectionsView.selectCollection(collection.id);
			await win.ZoteroPane.selectItem(item.id);
			let key = Ahafrog.PaperAgents.UI._paneKey;
			let details = win.document.getElementById('zotero-item-details');
			details?.scrollToPane?.(key, 'instant');
			let real;
			for (let i = 0; i < 50 && !(real = details?.querySelector('.af-pa-pane .af-pa-badge')); i++) {
				await Zotero.Promise.delay(100);
			}
			assert.ok(real, 'the section renders in the item pane');
			await snapshot(details, 'item-pane');
		});

		it("should say a paper outside any project cannot become an agent", async function () {
			let item = await createDataObject('item');
			let body = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
			let pane = await Ahafrog.PaperAgents.UI.renderSection(body, item);
			assert.ok(pane.querySelector('[data-l10n-id="paper-agent-no-project"]'));
			assert.notOk(pane.querySelector('.af-pa-open-builder'));
		});

		it("should drive the builder's steps from its buttons", async function () {
			let { collection, item } = await paperInProject();
			sinon.stub(PA, 'paperText').resolves(PAPER_TEXT);
			sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(RESULTS_REPLY);
			let agent = await fakeAgent();
			sinon.stub(PA, 'resolveAgent').resolves(agent);
			let confirm = sinon.stub(Ahafrog.AF.Dialog, 'confirm').resolves(true);
			let dialog = Ahafrog.PaperAgents.UI.openBuilder(win, item);
			let pa = dialog._pa;
			await pa.ready;
			assert.isTrue(dialog.open);
			assert.isTrue(dialog.querySelector('.af-pa-confirm-links').disabled, 'nothing to confirm before looking');

			await pa.findLinks();
			let rows = dialog.querySelectorAll('.af-pa-link');
			assert.isAtLeast(rows.length, 3);
			// The user unticks the unrelated library
			for (let row of rows) {
				if (row.querySelector('.af-pa-link-url').value.includes('unrelated')) {
					row.querySelector('input[type=checkbox]').checked = false;
				}
			}
			await pa.confirmLinks();
			assert.notOk(pa.manifest.links.confirmed.some(l => l.url.includes('unrelated')));
			assert.equal(dialog.querySelector('[data-step="links"]').dataset.state, 'done');

			await pa.extractResults();
			let results = dialog.querySelectorAll('.af-pa-result');
			assert.lengthOf(results, 2);
			// The user corrects a tolerance to ±0.01
			results[0].querySelector('[data-field="tolerance"]').value = '±0.01';
			await pa.confirmResults();
			assert.deepEqual(pa.manifest.results.confirmed[0].tolerance, { abs: 0.01 });
			assert.equal(pa.manifest.results.confirmed[0].where.table, '2');
			assert.equal(pa.manifest.results.confirmed[0].quote, 'accuracy 0.912', 'the paper\'s sentence survives confirming');
			let rowsAfter = dialog.querySelectorAll('.af-pa-result');
			assert.isUndefined(rowsAfter[0].dataset.unchecked);
			assert.equal(rowsAfter[1].dataset.unchecked, 'true', 'a result without a quote is marked for checking');
			assert.ok(rowsAfter[1].querySelector('[data-l10n-id="paper-agent-check-quote-none"]'));

			// "定位原文" steps the builder aside, opens the PDF at the quote,
			// and the way back keeps an edit not yet confirmed
			let evidence = sinon.stub(Ahafrog.AI.Evidence, 'open').resolves(null);
			rowsAfter[0].querySelector('[data-field="unit"]').value = 'edited';
			rowsAfter[0].querySelector('.af-pa-locate').click();
			await Zotero.Promise.delay(0);
			assert.isTrue(evidence.calledOnce);
			assert.equal(evidence.firstCall.args[0], item);
			assert.equal(evidence.firstCall.args[1].quote, 'accuracy 0.912');
			assert.equal(evidence.firstCall.args[1].pageLabel, '6');
			assert.isFalse(dialog.open, 'the builder does not cover the reader');
			let back = win.document.querySelector('.af-pa-return');
			assert.ok(back);
			back.click();
			assert.isTrue(dialog.open);
			assert.notOk(win.document.querySelector('.af-pa-return'));
			assert.equal(dialog.querySelector('.af-pa-result [data-field="unit"]').value, 'edited');
			// Without a quote the claim is what the reader looks for
			rowsAfter[1].querySelector('.af-pa-locate').click();
			await Zotero.Promise.delay(0);
			assert.equal(evidence.secondCall.args[1].quote, '');
			assert.equal(evidence.secondCall.args[1].claim, 'AUC');
			win.document.querySelector('.af-pa-return').click();
			evidence.restore();

			await pa.build();
			assert.isTrue(confirm.calledOnce, 'building asks first');
			assert.equal(pa.manifest.tools.length, 2);
			assert.isAtLeast(dialog.querySelectorAll('.af-pa-log-line').length, 3);

			await pa.verify();
			assert.equal(confirm.callCount, 2, 'running tests asks first');
			assert.deepEqual(pa.manifest.status.tools, { accuracy: 'pass', auc: 'fail' });
			let boxes = [...dialog.querySelectorAll('.af-pa-expose input[type=checkbox]')];
			assert.deepEqual(boxes.map(b => b.disabled), [false, true], 'a failing tool cannot be ticked');
			boxes[0].checked = true;
			await pa.expose();
			assert.deepEqual(pa.manifest.exposed, ['accuracy']);
			await snapshot(dialog, 'builder');
			pa.close();
			assert.isFalse(win.document.contains(dialog));
			assert.ok(collection);
		});

		it("should run a cross-paper analysis from the project view", async function () {
			let a = await builtAndVerified();
			await PA.expose(a.item, ['accuracy'], { collection: a.collection });
			sinon.stub(Ahafrog.AF.Dialog, 'confirm').resolves(true);
			let chat = sinon.stub(Ahafrog.AI.Provider, 'chat');
			chat.onFirstCall().resolves(JSON.stringify({ calls: [{ tool: `${a.item.key}__accuracy`, args: {}, why: 'baseline' }] }));
			chat.onSecondCall().resolves('Accuracy reproduces [P1].\nHypothesis: Deep sleep helps.');
			let dialog = await Ahafrog.Projects.runAction('paper-agents', a.collection, win);
			let pa = dialog._pa;
			await pa.ready;
			assert.lengthOf(pa.agents, 1);
			assert.isFalse(dialog.querySelector('.af-pa-agent input').disabled);
			pa.select([a.item.id]);
			dialog.querySelector('.af-pa-question').value = 'Does it reproduce?';
			await pa.makePlan();
			assert.lengthOf(dialog.querySelectorAll('.af-pa-call'), 1);
			await pa.runPlan();
			assert.equal(pa.analysis.calls[0].ok, true);
			assert.include(dialog.querySelector('.af-pa-summary').textContent, '[P1]');
			let task = await pa.saveHypothesis();
			assert.equal(task.title, 'Deep sleep helps.');
			await snapshot(dialog, 'project');
		});
	});

	// Light and dark PNGs of a dialog, when AF_SNAPSHOT_DIR is set
	async function snapshot(dialog, name) {
		let outDir = Services.env.get('AF_SNAPSHOT_DIR');
		if (!outDir) {
			return;
		}
		await IOUtils.makeDirectory(outDir, { createAncestors: true, ignoreExisting: true });
		for (let [scheme, value] of [['light', 1], ['dark', 0]]) {
			Zotero.Prefs.set('browser.theme.toolbar-theme', value, true);
			await Zotero.Promise.delay(900);
			await win.document.l10n.translateFragment(dialog);
			let title = dialog.querySelector('.af-dialog-title, .af-pa-badge');
			assert.notEqual(title.textContent.trim(), '', 'Fluent text is in the DOM before the snapshot');
			let canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
			canvas.width = win.innerWidth;
			canvas.height = win.innerHeight;
			canvas.getContext('2d').drawWindow(win, 0, 0, canvas.width, canvas.height, 'rgb(255,255,255)', 0x04 | 0x02);
			let bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0));
			await IOUtils.write(PathUtils.join(outDir, `paper-agents-${name}-${scheme}.png`), bytes);
			// Again without the retained layers, which can be a frame behind
			// in an unfocused test window
			canvas.getContext('2d').drawWindow(win, 0, 0, canvas.width, canvas.height, 'rgb(255,255,255)', 0x02);
			bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0));
			await IOUtils.write(PathUtils.join(outDir, `paper-agents-${name}-${scheme}-fresh.png`), bytes);
		}
		Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
	}
});
