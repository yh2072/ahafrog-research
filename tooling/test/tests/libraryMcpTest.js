"use strict";

/* eslint-disable camelcase -- the APIs' and MCP's own wire names */

describe("Ahafrog.LibraryMCP", function () {
	var url, token, MCP;

	before(async function () {
		MCP = Ahafrog.LibraryMCP;
		url = 'http://127.0.0.1:' + Zotero.Server.port + '/mcp';
	});

	// The runner clears every pref after each test, so the token is made
	// afresh per test -- read it at the moment of the request
	beforeEach(function () {
		token = MCP.getToken();
	});

	afterEach(function () {
		sinon.restore();
	});

	// A real request to the running local server, as an agent would send it
	async function post(body, headers = {}) {
		let xhr = await Zotero.HTTP.request('POST', url, {
			body: typeof body == 'string' ? body : JSON.stringify(body),
			headers: {
				'Content-Type': 'application/json',
				Accept: 'application/json, text/event-stream',
				Authorization: 'Bearer ' + token,
				...headers
			},
			successCodes: false
		});
		let json = null;
		try {
			json = xhr.responseText ? JSON.parse(xhr.responseText) : null;
		}
		catch (e) {}
		return { status: xhr.status, json, xhr };
	}

	let nextID = 1;
	async function rpc(method, params) {
		let id = nextID++;
		let { status, json } = await post({ jsonrpc: '2.0', id, method, params });
		assert.equal(status, 200);
		assert.equal(json.id, id);
		return json;
	}

	async function call(name, args) {
		let json = await rpc('tools/call', { name, arguments: args });
		assert.notOk(json.error, JSON.stringify(json.error));
		return json.result;
	}

	it("should make a stable per-profile token", function () {
		assert.match(token, /^[0-9a-f]{48}$/);
		assert.equal(MCP.getToken(), token);
	});

	it("should answer initialize with the negotiated protocol version", async function () {
		let json = await rpc('initialize', {
			protocolVersion: '2025-06-18',
			capabilities: {},
			clientInfo: { name: 'test', version: '1' }
		});
		assert.equal(json.jsonrpc, '2.0');
		assert.equal(json.result.protocolVersion, '2025-06-18');
		assert.equal(json.result.serverInfo.name, 'ahafrog-library');
		assert.ok(json.result.capabilities.tools);
		assert.isString(json.result.instructions);

		let old = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {} });
		assert.equal(old.result.protocolVersion, '2025-03-26');
		let unknown = await rpc('initialize', { protocolVersion: '1999-01-01', capabilities: {} });
		assert.equal(unknown.result.protocolVersion, '2025-06-18', 'our latest when theirs is unknown');
	});

	it("should accept notifications with 202 and no body", async function () {
		let { status, xhr } = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
		assert.equal(status, 202);
		assert.equal(xhr.responseText, '');
	});

	it("should answer ping and list the read-only tools", async function () {
		assert.deepEqual((await rpc('ping')).result, {});
		let { result } = await rpc('tools/list');
		let names = result.tools.map(t => t.name).sort();
		assert.deepEqual(names, ['get_annotations', 'get_figure', 'get_fulltext', 'get_item',
			'get_notes', 'list_figures', 'list_projects', 'search_library']);
		for (let tool of result.tools) {
			assert.equal(tool.inputSchema.type, 'object');
			assert.isTrue(tool.annotations.readOnlyHint);
		}
	});

	it("should refuse a request without the token, or with a wrong one", async function () {
		let body = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
		let none = await post(body, { Authorization: '' });
		assert.equal(none.status, 401);
		assert.notOk(none.json.result);
		let wrong = await post(body, { Authorization: 'Bearer ' + 'f'.repeat(48) });
		assert.equal(wrong.status, 401);
	});

	it("should refuse a request from a web page even with the token", async function () {
		let { status, json } = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' },
			{ Origin: 'https://evil.example' });
		assert.equal(status, 403);
		assert.notOk(json.result);
	});

	it("should answer GET with 405 (no server stream)", async function () {
		let xhr = await Zotero.HTTP.request('GET', url, {
			headers: { Authorization: 'Bearer ' + token },
			successCodes: false
		});
		assert.equal(xhr.status, 405);
	});

	it("should report unknown methods and tools as errors", async function () {
		let json = await rpc('resources/subscribe', {});
		assert.equal(json.error.code, -32601);
		let tool = await rpc('tools/call', { name: 'delete_everything', arguments: {} });
		assert.equal(tool.error.code, -32602);
		let bad = await post('{"jsonrpc":"2.0","id":3,"method":');
		assert.equal(bad.status, 400);
	});

	describe("tools", function () {
		var project, sub, paper, note, attachment, pdf;

		before(async function () {
			await Ahafrog.Projects.setRoot(await getTempDirectory());
			project = await createDataObject('collection', { name: 'MCP Thesis' });
			await Ahafrog.Projects.ensure(project);
			sub = await createDataObject('collection', { name: 'MCP Chapter', parentID: project.id });
			paper = await createDataObject('item', {
				itemType: 'journalArticle',
				title: 'Quokka sleep spindles and creative insight',
				collections: [sub.id]
			});
			paper.setField('DOI', '10.1234/quokka.2024');
			paper.setField('date', '2024-03-01');
			paper.setField('abstractNote', 'We studied quokkas.');
			paper.setCreators([{ firstName: 'Ada', lastName: 'Lovelace', creatorType: 'author' }]);
			paper.addTag('sleep');
			await paper.saveTx();
			note = new Zotero.Item('note');
			note.parentID = paper.id;
			note.setNote('<h1>Reading note</h1><p>Spindles <b>predict</b> insight.</p>');
			await note.saveTx();
			attachment = await importTextAttachment(paper);
			pdf = await importPDFAttachment(paper);
			await createAnnotation('highlight', pdf, { comment: 'key result' });
		});

		it("should list projects with subprojects", async function () {
			let result = await call('list_projects', {});
			assert.notOk(result.isError);
			let thesis = result.structuredContent.projects.find(p => p.key == project.key);
			assert.ok(thesis);
			assert.equal(thesis.subprojects[0].key, sub.key);
			assert.equal(JSON.parse(result.content[0].text).projects.length,
				result.structuredContent.projects.length);
		});

		it("should search the library, scoped to a project and its subprojects", async function () {
			let result = await call('search_library', { query: 'quokka', collection: project.key });
			let keys = result.structuredContent.items.map(i => i.key);
			assert.deepEqual(keys, [paper.key]);
			assert.equal(result.structuredContent.items[0].doi, '10.1234/quokka.2024');
			assert.equal(result.structuredContent.items[0].year, '2024');

			let listing = await call('search_library', { collection: sub.key });
			assert.include(listing.structuredContent.items.map(i => i.key), paper.key);

			let none = await call('search_library', {});
			assert.isTrue(none.isError);
		});

		it("should return an item's metadata", async function () {
			let result = await call('get_item', { key: paper.key });
			let item = result.structuredContent;
			assert.equal(item.title, 'Quokka sleep spindles and creative insight');
			assert.equal(item.abstract, 'We studied quokkas.');
			assert.deepEqual(item.tags, ['sleep']);
			assert.equal(item.creators[0].name, 'Ada Lovelace');
			assert.equal(item.collections[0].key, sub.key);
			assert.sameMembers(item.attachments.map(a => a.key), [attachment.key, pdf.key]);
			assert.equal(item.notes, 1);
			assert.equal(item.annotations, 1);

			let missing = await call('get_item', { key: 'ZZZZZZZZ' });
			assert.isTrue(missing.isError);
		});

		it("should return full text in pages", async function () {
			// The text attachment itself (the paper's best attachment is its PDF)
			let result = await call('get_fulltext', { key: attachment.key, max_chars: 1000 });
			let ft = result.structuredContent;
			assert.isTrue(ft.available);
			assert.equal(ft.attachmentKey, attachment.key);
			assert.include(ft.text, 'Zotero');
			assert.isAtMost(ft.text.length, 1000);
		});

		it("should return notes as plain text", async function () {
			let result = await call('get_notes', { key: paper.key });
			let [n] = result.structuredContent.notes;
			assert.equal(n.key, note.key);
			assert.include(n.text, 'Spindles predict insight.');
			assert.notInclude(n.text, '<b>');
		});

		it("should return annotations", async function () {
			let result = await call('get_annotations', { key: paper.key });
			let [a] = result.structuredContent.annotations;
			assert.equal(a.type, 'highlight');
			assert.equal(a.comment, 'key result');
			assert.equal(a.attachmentKey, pdf.key);
		});

		it("should list figures and return one as an image", async function () {
			let entry = { id: 'f1', number: 2, page: 3, conf: 0.9, file: 'mains/f1.png' };
			sinon.stub(Ahafrog.AI.MainFigures, 'rankedManifestFigures').resolves([entry]);
			sinon.stub(Ahafrog.AI.MainFigures, 'loadFigure').resolves({
				id: 'f1', number: 2, page: 3, dataURL: 'data:image/png;base64,iVBORw0KGgo='
			});
			let list = await call('list_figures', { key: paper.key });
			assert.deepEqual(list.structuredContent.figures,
				[{ id: 'f1', number: 2, page: 3, confidence: 0.9 }]);
			let fig = await call('get_figure', { key: paper.key, figure_id: 'f1' });
			let image = fig.content.find(c => c.type == 'image');
			assert.equal(image.mimeType, 'image/png');
			assert.equal(image.data, 'iVBORw0KGgo=');
			let missing = await call('get_figure', { key: paper.key, figure_id: 'nope' });
			assert.isTrue(missing.isError);
		});
	});

	describe("Coding .mcp.json", function () {
		var dir;

		beforeEach(async function () {
			dir = await getTempDirectory();
		});

		it("should write .mcp.json when absent, pointing at the endpoint with the token", async function () {
			assert.isTrue(await Ahafrog.AI.Coding.Agents.writeMcpConfig(dir));
			let json = await IOUtils.readJSON(PathUtils.join(dir, '.mcp.json'));
			let server = json.mcpServers['ahafrog-library'];
			assert.equal(server.type, 'http');
			assert.equal(server.url, url);
			assert.equal(server.headers.Authorization, 'Bearer ' + token);
			assert.ok(json['ahafrog-managed']);

			// And it works: the written config is enough to call the server
			let xhr = await Zotero.HTTP.request('POST', server.url, {
				body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' }),
				headers: { 'Content-Type': 'application/json', ...server.headers },
				successCodes: false
			});
			assert.equal(xhr.status, 200);
		});

		it("should rewrite its own .mcp.json but never a researcher's", async function () {
			let path = PathUtils.join(dir, '.mcp.json');
			await IOUtils.writeJSON(path, { 'ahafrog-managed': 'x', mcpServers: { old: {} } });
			assert.isTrue(await Ahafrog.AI.Coding.Agents.writeMcpConfig(dir));
			assert.notOk((await IOUtils.readJSON(path)).mcpServers.old);

			let own = '{"mcpServers":{"mine":{"command":"my-server"}}}';
			await IOUtils.writeUTF8(path, own);
			assert.isFalse(await Ahafrog.AI.Coding.Agents.writeMcpConfig(dir));
			assert.equal(await IOUtils.readUTF8(path), own);
		});

		it("should mention the MCP tools in AGENTS.md", async function () {
			await Ahafrog.AI.Coding.Agents.writeAgentFiles(dir, 'Thesis');
			let text = await IOUtils.readUTF8(PathUtils.join(dir, 'AGENTS.md'));
			assert.include(text, 'ahafrog-library');
			assert.include(text, 'search_library');
		});
	});
});
