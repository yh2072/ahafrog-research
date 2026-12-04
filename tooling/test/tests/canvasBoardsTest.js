"use strict";

describe("Ahafrog.Canvas.Boards -- a board an agent can drive", function () {
	var win, root, collection;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	beforeEach(async function () {
		root = await getTempDirectory();
		await Ahafrog.Projects.setRoot(root);
		collection = await createDataObject('collection', { name: 'Boards' });
		await Ahafrog.Projects.ensure(collection);
	});

	afterEach(async function () {
		// A live canvas tab looks exactly like the researcher's own window, so
		// none may outlive the test that opened it
		for (let tab of [...win.Zotero_Tabs._tabs]) {
			if (tab.type === 'canvas') {
				win.Zotero_Tabs.close(tab.id);
			}
		}
		await Zotero.SyncedSettings.set(
			Zotero.Libraries.userLibraryID, 'ahafrogProjects', {}
		);
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
		Ahafrog.Projects.setCurrent(null);
	});

	var TREE = {
		title: 'Efficient attention',
		nodes: [
			{ id: 'root', kind: 'shape', text: 'Efficient attention', hue: 'Blue' },
			{ id: 'sparse', kind: 'note', text: 'Sparse attention\n- Longformer\n- BigBird' },
			{ id: 'linear', kind: 'note', text: 'Linear attention', hue: 'Yellow' }
		],
		edges: [
			{ from: 'root', to: 'sparse' },
			{ from: 'root', to: 'linear', label: 'another branch' }
		]
	};

	describe("the spec file", function () {
		it("should sit beside the canvas, named after it", async function () {
			let made = await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			assert.isTrue(made.path.endsWith('.afcanvas'));
			assert.equal(Ahafrog.Canvas.Boards.specPath(made.path),
				made.path.replace(/\.afcanvas$/, '.afboard.json'));
			// The map is ours, not the agent's: it goes in the assets folder
			assert.isTrue(Ahafrog.Canvas.Boards.mapPath(made.path)
				.endsWith('Taxonomy.assets/board.json'));
		});

		it("should round-trip a spec written as a plain file", async function () {
			let made = await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			await IOUtils.writeJSON(Ahafrog.Canvas.Boards.specPath(made.path), TREE);
			let read = await Ahafrog.Canvas.Boards.readSpec(made.path);
			assert.lengthOf(read.nodes, 3);
			assert.equal(read.nodes[0].id, 'root');
		});

		it("should report no spec until one is written", async function () {
			let made = await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			assert.isNull(await Ahafrog.Canvas.Boards.readSpec(made.path));
			let [listed] = await Ahafrog.Canvas.Boards.list(collection);
			assert.isNull(listed.spec, 'a canvas with no spec must say so');
			await Ahafrog.Canvas.Boards.writeSpec(made.path, TREE);
			[listed] = await Ahafrog.Canvas.Boards.list(collection);
			assert.isOk(listed.spec);
		});

		it("should find a canvas by name, by title and by path", async function () {
			let made = await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			assert.equal(await Ahafrog.Canvas.Boards.find(collection, 'Taxonomy'), made.path);
			assert.equal(await Ahafrog.Canvas.Boards.find(collection, 'taxonomy'), made.path);
			assert.equal(await Ahafrog.Canvas.Boards.find(collection, made.path), made.path);
			assert.isNull(await Ahafrog.Canvas.Boards.find(collection, 'Nothing'));
		});

		it("should refuse to apply when there is no spec to apply", async function () {
			await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			let error = null;
			try {
				await Ahafrog.Canvas.Boards.apply(collection, 'Taxonomy');
			}
			catch (e) {
				error = e;
			}
			assert.isOk(error, 'applying nothing must fail rather than open a blank board');
			assert.include(String(error.message), '.afboard.json');
		});
	});

	describe("applying a spec", function () {
		it("should put the spec's nodes and connectors on the board", async function () {
			this.timeout(60000);
			let made = await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			await Ahafrog.Canvas.Boards.writeSpec(made.path, TREE);
			let instance;
			try {
				let result = await Ahafrog.Canvas.Boards.apply(collection, 'Taxonomy');
				assert.equal(result.created, 3, 'three nodes');
				assert.equal(result.updated, 0);
				assert.equal(result.connectors, 2, 'two connectors');
				assert.isEmpty(result.warnings);

				instance = await Ahafrog.Canvas.Boards.instanceFor(made.path, collection);
				let count = await instance.call('count');
				assert.equal(count.notes, 2, 'the two note nodes');
				assert.equal(count.connectors, 2);
			}
			finally {
				await instance?.close();
			}
		});

		it("should keep the map so the same ids update instead of duplicating", async function () {
			this.timeout(60000);
			let made = await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			await Ahafrog.Canvas.Boards.writeSpec(made.path, TREE);
			let instance;
			try {
				await Ahafrog.Canvas.Boards.apply(collection, 'Taxonomy');
				let map = await Ahafrog.Canvas.Boards.readMap(made.path);
				assert.hasAllKeys(map.nodes, ['root', 'sparse', 'linear']);

				// The same spec again: an upsert, not a second copy
				let again = await Ahafrog.Canvas.Boards.apply(collection, 'Taxonomy');
				assert.equal(again.created, 0, 'nothing new on a re-apply');
				assert.equal(again.updated, 3);

				instance = await Ahafrog.Canvas.Boards.instanceFor(made.path, collection);
				let count = await instance.call('count');
				assert.equal(count.notes, 2, 'still two notes, not four');
			}
			finally {
				await instance?.close();
			}
		});

		it("should lay a tree out left to right, with no coordinates in the spec", async function () {
			this.timeout(60000);
			let made = await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			await Ahafrog.Canvas.Boards.writeSpec(made.path, TREE);
			try {
				await Ahafrog.Canvas.Boards.apply(collection, 'Taxonomy');
				let board = await Ahafrog.Canvas.Boards.describe(collection, 'Taxonomy');
				let at = Object.fromEntries(board.nodes.map(n => [n.id, n]));
				// The root has no incoming edge, so it is the leftmost layer and
				// its two children share the next one
				assert.isBelow(at.root.x, at.sparse.x, 'children sit right of their parent');
				assert.isBelow(at.root.x, at.linear.x);
				assert.equal(at.sparse.x, at.linear.x, 'siblings share a layer');
				assert.notEqual(at.sparse.y, at.linear.y, 'siblings are stacked, not on top of each other');
			}
			finally {
				// apply() opened it; open() answers with that same instance
				await (await Ahafrog.Canvas.Boards.instanceFor(made.path, collection)).close();
			}
		});

		it("should report a node whose item key names nothing, and keep going", async function () {
			this.timeout(60000);
			let made = await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			await Ahafrog.Canvas.Boards.writeSpec(made.path, {
				nodes: [{ id: 'a', text: 'Paper', item: 'NOSUCHKY' }]
			});
			let instance;
			try {
				let result = await Ahafrog.Canvas.Boards.apply(collection, 'Taxonomy');
				assert.equal(result.created, 1, 'the node is still made');
				assert.lengthOf(result.warnings, 1);
				assert.include(result.warnings[0], 'NOSUCHKY');
				instance = await Ahafrog.Canvas.Boards.instanceFor(made.path, collection);
			}
			finally {
				await instance?.close();
			}
		});

		it("should link a node to the paper its item key names", async function () {
			this.timeout(60000);
			let paper = await createDataObject('item', {
				itemType: 'journalArticle', title: 'Longformer', collections: [collection.id]
			});
			let made = await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			await Ahafrog.Canvas.Boards.writeSpec(made.path, {
				nodes: [{ id: 'a', text: 'Sparse attention', item: paper.key }]
			});
			let instance;
			try {
				let result = await Ahafrog.Canvas.Boards.apply(collection, 'Taxonomy');
				assert.isEmpty(result.warnings, 'a real key must resolve');
				let board = await Ahafrog.Canvas.Boards.describe(collection, 'Taxonomy');
				// The link's label is the extra line the node gained
				assert.match(board.nodes[0].text, /Sparse attention/);
				assert.lengthOf(board.nodes[0].text.split('\n'), 2,
					'the node gained a line back to the paper');
				instance = await Ahafrog.Canvas.Boards.instanceFor(made.path, collection);
			}
			finally {
				await instance?.close();
			}
		});
	});

	describe("reading the board back", function () {
		it("should give the researcher's version, not the agent's", async function () {
			this.timeout(60000);
			let made = await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			await Ahafrog.Canvas.Boards.writeSpec(made.path, TREE);
			let instance;
			try {
				await Ahafrog.Canvas.Boards.apply(collection, 'Taxonomy');
				instance = await Ahafrog.Canvas.Boards.instanceFor(made.path, collection);

				// Stand in for the researcher: move a node
				let map = await Ahafrog.Canvas.Boards.readMap(made.path);
				let cw = instance._iframeWindow;
				let store = cw.wrappedJSObject.__ahafrogCanvasHost.store;
				let note = store.getBlock(map.nodes.sparse).model;
				// cloneInto: props handed across the chrome boundary have to be
				// a content object or syncBlockProps enumerates nothing
				store.updateBlock(note, Cu.cloneInto({ xywh: '[4242,777,320,140]' }, cw));

				let board = await Ahafrog.Canvas.Boards.describe(collection, 'Taxonomy');
				let moved = board.nodes.find(n => n.id == 'sparse');
				assert.equal(moved.x, 4242, 'describe reports where the researcher put it');
				assert.equal(moved.y, 777);

				// And the next apply leaves that position alone: the layout is
				// theirs, the text is the agent's
				await Ahafrog.Canvas.Boards.writeSpec(made.path, Object.assign({}, TREE, {
					nodes: TREE.nodes.map((n) => {
						return n.id == 'sparse'
							? Object.assign({}, n, { text: 'Sparse attention (revised)' })
							: n;
					})
				}));
				let again = await Ahafrog.Canvas.Boards.apply(collection, 'Taxonomy');
				assert.equal(again.created, 0);

				board = await Ahafrog.Canvas.Boards.describe(collection, 'Taxonomy');
				moved = board.nodes.find(n => n.id == 'sparse');
				assert.equal(moved.x, 4242, 'a re-apply must not move what the researcher moved');
				assert.match(moved.text, /revised/, 'but the text is updated');
			}
			finally {
				await instance?.close();
			}
		});

		it("should report a node the researcher drew under a board: id", async function () {
			this.timeout(60000);
			let made = await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			await Ahafrog.Canvas.Boards.writeSpec(made.path, {
				nodes: [{ id: 'mine', text: 'From the agent' }]
			});
			let instance;
			try {
				await Ahafrog.Canvas.Boards.apply(collection, 'Taxonomy');
				instance = await Ahafrog.Canvas.Boards.instanceFor(made.path, collection);
				// A note the agent never made: ai.ts's own addNote stands in for
				// the researcher writing one
				await instance.call('addNote', { text: 'Mine, by hand' });

				let board = await Ahafrog.Canvas.Boards.describe(collection, 'Taxonomy');
				assert.lengthOf(board.nodes, 2);
				assert.equal(board.unknown, 1, 'one node the map does not know');
				let theirs = board.nodes.find(n => n.id.startsWith('board:'));
				assert.isOk(theirs, 'a hand-drawn node comes back under board:<id>');
				assert.match(theirs.text, /by hand/);
			}
			finally {
				await instance?.close();
			}
		});
	});

	describe("the canvas MCP server", function () {
		function rpc(method, params, id = 1) {
			return Ahafrog.Canvas.MCP.handleMessage(
				Object.assign({ jsonrpc: '2.0', id, method }, params ? { params } : {})
			);
		}

		it("should announce itself and its tools", async function () {
			let init = await rpc('initialize', { protocolVersion: '2025-06-18' });
			assert.equal(init.result.serverInfo.name, 'ahafrog-canvas');
			assert.equal(init.result.protocolVersion, '2025-06-18');
			assert.include(init.result.instructions, 'afboard.json');

			let list = await rpc('tools/list');
			let names = list.result.tools.map(t => t.name);
			assert.includeMembers(names, [
				'list_canvases',
				'create_canvas',
				'apply_board',
				'describe_board',
				'list_templates'
			]);
			// The one server of the three that writes must say so
			let apply = list.result.tools.find(t => t.name == 'apply_board');
			assert.isFalse(apply.annotations.readOnlyHint);
			assert.isTrue(list.result.tools.find(t => t.name == 'list_canvases')
				.annotations.readOnlyHint);
		});

		it("should leave the library server read-only", function () {
			// Adding write tools there would break what its own file promises
			for (let tool of Ahafrog.LibraryMCP.TOOLS) {
				assert.isTrue(tool.annotations.readOnlyHint,
					`${tool.name} on ahafrog-library must stay read-only`);
			}
		});

		it("should refuse a request with no token", async function () {
			let [status] = await Ahafrog.Canvas.MCP.handleHTTP({
				method: 'POST', headers: {}, data: { jsonrpc: '2.0', id: 1, method: 'ping' }
			});
			assert.equal(status, 401);
		});

		it("should refuse a request that came from a web page", async function () {
			let [status] = await Ahafrog.Canvas.MCP.handleHTTP({
				method: 'POST',
				headers: { origin: 'https://example.com',
					authorization: 'Bearer ' + Ahafrog.LibraryMCP.getToken() },
				data: { jsonrpc: '2.0', id: 1, method: 'ping' }
			});
			assert.equal(status, 403, 'an Origin header is a browser, never an agent');
		});

		it("should answer a ping on this profile's token", async function () {
			let [status, , body] = await Ahafrog.Canvas.MCP.handleHTTP({
				method: 'POST',
				headers: { authorization: 'Bearer ' + Ahafrog.LibraryMCP.getToken() },
				data: { jsonrpc: '2.0', id: 7, method: 'ping' }
			});
			assert.equal(status, 200);
			assert.equal(JSON.parse(body).id, 7);
		});

		it("should list a project's canvases through tools/call", async function () {
			await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			let reply = await rpc('tools/call', {
				name: 'list_canvases', arguments: { project: collection.key }
			});
			let value = reply.result.structuredContent;
			assert.lengthOf(value.canvases, 1);
			assert.equal(value.canvases[0].title, 'Taxonomy');
			assert.isNull(value.canvases[0].spec);
		});

		it("should make a canvas and say where its spec goes", async function () {
			let reply = await rpc('tools/call', {
				name: 'create_canvas', arguments: { project: collection.key, title: 'Ablations' }
			});
			let value = reply.result.structuredContent;
			assert.isTrue(value.spec.endsWith('Ablations.afboard.json'));
			assert.isTrue(await IOUtils.exists(value.path));
			assert.include(value.next, 'apply_board');
		});

		it("should use the current project when none is named", async function () {
			Ahafrog.Projects.setCurrent(collection);
			await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			let reply = await rpc('tools/call', { name: 'list_canvases', arguments: {} });
			assert.equal(reply.result.structuredContent.project, collection.key);
		});

		it("should hand back a tool's failure as a result, not a protocol error", async function () {
			let reply = await rpc('tools/call', {
				name: 'describe_board',
				arguments: { project: collection.key, canvas: 'No such board' }
			});
			assert.isUndefined(reply.error, 'a bad argument is the agent\'s to fix, not a crash');
			assert.isTrue(reply.result.isError);
			assert.include(reply.result.content[0].text, 'No such board');
		});

		it("should refuse a collection that is not a project", async function () {
			let plain = await createDataObject('collection', { name: 'Not a project' });
			let reply = await rpc('tools/call', {
				name: 'list_canvases', arguments: { project: plain.key }
			});
			assert.isTrue(reply.result.isError);
			assert.include(reply.result.content[0].text, 'not a project');
		});

		it("should be in a project's .mcp.json beside the other two", async function () {
			let dir = await getTempDirectory();
			let stub = sinon.stub(Ahafrog.LibraryMCP, 'clientConfig')
				.returns({ type: 'http', url: 'http://127.0.0.1:1/mcp' });
			try {
				await Ahafrog.AI.Coding.Agents.writeMcpConfig(dir, collection.key);
				let json = await IOUtils.readJSON(PathUtils.join(dir, '.mcp.json'));
				assert.property(json.mcpServers, 'ahafrog-canvas');
				assert.match(json.mcpServers['ahafrog-canvas'].url, /mcp-canvas$/);
			}
			finally {
				stub.restore();
			}
		});

		it("should tell agents about the spec format in AGENTS.md", async function () {
			let dir = await getTempDirectory();
			await Ahafrog.AI.Coding.Agents.writeAgentFiles(dir, 'Boards');
			let body = await IOUtils.readUTF8(PathUtils.join(dir, 'AGENTS.md'));
			assert.include(body, '.afboard.json');
			assert.include(body, 'ahafrog-canvas');
			// The one rule that keeps a re-apply from duplicating everything
			assert.include(body, 'stable');
		});
	});

	describe("the academic templates as specs", function () {
		it("should come back in the on-disk vocabulary", async function () {
			this.timeout(60000);
			let made = await Ahafrog.Canvas.Boards.create(collection, 'Taxonomy');
			let instance;
			try {
				instance = await Ahafrog.Canvas.Boards.instanceFor(made.path, collection);
				let result = await instance.call('templates', { zh: false }, 20000);
				assert.lengthOf(result.templates, 14, 'all fourteen');
				let ablation = result.templates.find(t => t.id == 'ablation-grid');
				assert.isOk(ablation, 'the ablation grid is there to start from');
				assert.isNotEmpty(ablation.nodes);
				// A template's arrangement is the point of it, so it keeps its
				// coordinates where a spec written from nothing would not
				assert.isNumber(ablation.nodes[0].x);
				for (let node of ablation.nodes) {
					assert.oneOf(node.kind, [
						'note',
						'shape',
						'text'
					]);
					assert.isString(node.id);
				}
			}
			finally {
				await instance?.close();
			}
		});
	});
});
