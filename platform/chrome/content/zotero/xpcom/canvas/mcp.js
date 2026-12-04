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
 * The canvas as an MCP server, so an agent can lay out a board.
 *
 * A third endpoint rather than more tools on Zotero.LibraryMCP, which says of
 * itself that it is read-only on purpose and that an agent which can change
 * things is a later, separate decision. This is that decision, and keeping it
 * apart is how the library's promise stays true: nothing here writes to the
 * library. It changes a board in a project's canvas/ folder and nothing else.
 * Zotero.PaperAgents already set the precedent of a second endpoint on the
 * same token.
 *
 * The work is Ahafrog.Canvas.Boards'. This file is the wire: JSON-RPC 2.0 over
 * POST at /mcp-canvas, same rules as the other two -- 127.0.0.1 only, this
 * profile's token, any Origin refused outright.
 *
 * The agent's own file tools do the authoring: it writes
 * `<project>/canvas/<name>.afboard.json` with Write/Edit, and calls
 * apply_board to compile it onto the board. See
 * docs/superpowers/specs/2026-11-25-agent-driven-canvas-design.md.
 *
 * @namespace
 */
/* eslint-disable camelcase -- MCP tool names and arguments are snake_case on the wire */
Ahafrog.Canvas = Ahafrog.Canvas || {};

Ahafrog.Canvas.MCP = new function () {
	const PATH = '/mcp-canvas';
	const SERVER_NAME = 'ahafrog-canvas';
	this.PATH = PATH;
	this.SERVER_NAME = SERVER_NAME;

	const ERRORS = {
		INVALID_REQUEST: -32600,
		METHOD_NOT_FOUND: -32601,
		INVALID_PARAMS: -32602,
		INTERNAL_ERROR: -32603,
		PARSE_ERROR: -32700
	};

	let projectProp = {
		type: 'string',
		description: 'Project (collection) key, from list_projects on the ahafrog-library server. '
			+ 'Omit to use the project the researcher is currently in.'
	};
	let canvasProp = {
		type: 'string',
		description: 'The canvas, by its name or by the path list_canvases gave'
	};

	const SPEC_SHAPE = 'A board spec: { "title"?, "nodes": [{ "id", "kind"?: note|shape|text, '
		+ '"text"?, "hue"?: Red|Orange|Yellow|Green|Blue|Purple|Magenta|Grey, '
		+ '"shape"?: rect|ellipse|diamond, "item"?: library item key, "x"?, "y"?, "w"?, "h"? }], '
		+ '"edges": [{ "from", "to", "label"? }] }. Leave x/y out and the board lays nodes out '
		+ 'from the edges: roots on the left, children to the right. ids are yours and must be '
		+ 'stable -- applying again updates the same nodes.';

	this.TOOLS = [
		{
			name: 'list_canvases',
			title: 'List a project\'s canvases',
			description: 'The boards in a project, newest first, with each one\'s spec file if it has one.',
			inputSchema: {
				type: 'object',
				properties: { project: projectProp }
			},
			annotations: { readOnlyHint: true, openWorldHint: false }
		},
		{
			name: 'create_canvas',
			title: 'Make a new canvas',
			description: 'A new, empty board in a project. Answers with the path its spec file goes at; '
				+ 'write the spec there, then call apply_board.',
			inputSchema: {
				type: 'object',
				properties: {
					project: projectProp,
					title: { type: 'string', description: 'What to call the board' }
				},
				required: ['title']
			},
			annotations: { readOnlyHint: false, openWorldHint: false }
		},
		{
			name: 'apply_board',
			title: 'Put a spec on the board',
			description: 'Compile a canvas\'s spec onto its board. Reads '
				+ '<project>/canvas/<name>.afboard.json unless you pass `spec`, which is written '
				+ 'there first. An upsert by your ids: a node the spec does not name is left '
				+ 'alone, and a node that already exists keeps where the researcher moved it. '
				+ 'Opens the board so they can see it; the whole apply is one undo. ' + SPEC_SHAPE,
			inputSchema: {
				type: 'object',
				properties: {
					project: projectProp,
					canvas: canvasProp,
					spec: { type: 'object', description: SPEC_SHAPE }
				},
				required: ['canvas']
			},
			annotations: { readOnlyHint: false, openWorldHint: false }
		},
		{
			name: 'describe_board',
			title: 'Read the board back',
			description: 'The board as it is now, in spec shape -- what the researcher has made of it. '
				+ 'Nodes you put there come back under your own ids; one they drew themselves comes '
				+ 'back as board:<id>. Lossy on purpose: text, boxes and connectors, not a '
				+ 'round-trip of the document.',
			inputSchema: {
				type: 'object',
				properties: { project: projectProp, canvas: canvasProp },
				required: ['canvas']
			},
			annotations: { readOnlyHint: true, openWorldHint: false }
		},
		{
			name: 'list_templates',
			title: 'The academic board templates',
			description: 'The app\'s research templates (literature matrix, taxonomy, related-work '
				+ 'map, conceptual framework, question tree, system architecture, data pipeline, '
				+ 'experiment design, ablation grid, IMRaD outline, reproducibility checklist, '
				+ 'submission timeline, rebuttal board, group meeting) as specs. Start from one, '
				+ 'fill it in from the project, and apply it. Needs a canvas to read them from: '
				+ 'pass one, or make one first.',
			inputSchema: {
				type: 'object',
				properties: { project: projectProp, canvas: canvasProp }
			},
			annotations: { readOnlyHint: true, openWorldHint: false }
		}
	];

	class ToolError extends Error {}

	/**
	 * The project a call is about.
	 *
	 * A key when the agent gave one, otherwise the project the researcher is
	 * in -- which is almost always the one they are talking about, and saves
	 * the agent a round trip through list_projects.
	 */
	function _project(args) {
		let key = String(args?.project || '').trim();
		if (!key) {
			let current = Ahafrog.Projects?.getCurrent?.();
			if (!current) {
				throw new ToolError('No project given and none is current; '
					+ 'pass project (a collection key from list_projects)');
			}
			return current;
		}
		for (let library of Zotero.Libraries.getAll()) {
			let collection = Zotero.Collections.getByLibraryAndKey(library.libraryID, key);
			if (collection && !collection.deleted) {
				if (!Ahafrog.Projects.isProject(collection)) {
					throw new ToolError(`Collection ${key} is not a project (it has no folder)`);
				}
				return collection;
			}
		}
		throw new ToolError(`No project with key ${key}`);
	}

	function _canvasName(args) {
		let name = String(args?.canvas || '').trim();
		if (!name) {
			throw new ToolError('canvas is required (a name or a path from list_canvases)');
		}
		return name;
	}

	let _tools = {
		list_canvases: async (args) => {
			let collection = _project(args);
			return {
				project: collection.key,
				canvases: (await Ahafrog.Canvas.Boards.list(collection)).map(c => ({
					title: c.title,
					path: c.path,
					spec: c.spec,
					modified: new Date(c.modified).toISOString()
				}))
			};
		},

		create_canvas: async (args) => {
			let collection = _project(args);
			let title = String(args?.title || '').trim();
			if (!title) {
				throw new ToolError('title is required');
			}
			let made = await Ahafrog.Canvas.Boards.create(collection, title);
			return Object.assign({ project: collection.key }, made, {
				next: 'Write the spec to the `spec` path, then call apply_board with '
					+ 'canvas: ' + JSON.stringify(made.title)
			});
		},

		apply_board: async (args) => {
			let collection = _project(args);
			let spec = args?.spec;
			if (spec !== undefined && (!spec || typeof spec != 'object' || Array.isArray(spec))) {
				throw new ToolError('spec must be an object');
			}
			try {
				return Object.assign(
					{ project: collection.key },
					await Ahafrog.Canvas.Boards.apply(collection, _canvasName(args), { spec })
				);
			}
			catch (e) {
				throw new ToolError(String(e.message || e));
			}
		},

		describe_board: async (args) => {
			let collection = _project(args);
			try {
				return Object.assign(
					{ project: collection.key },
					await Ahafrog.Canvas.Boards.describe(collection, _canvasName(args))
				);
			}
			catch (e) {
				throw new ToolError(String(e.message || e));
			}
		},

		list_templates: async (args) => {
			let collection = _project(args);
			// The templates live in the editor (they need its palette), so one
			// board has to be up to read them from
			let name = String(args?.canvas || '').trim()
				|| (await Ahafrog.Canvas.Boards.list(collection))[0]?.title;
			if (!name) {
				throw new ToolError('This project has no canvas yet; call create_canvas first');
			}
			let path = await Ahafrog.Canvas.Boards.find(collection, name);
			if (!path) {
				throw new ToolError('No canvas named ' + name + ' in ' + collection.name);
			}
			let instance = await Ahafrog.Canvas.Boards.instanceFor(path, collection);
			let zh = /^zh/i.test(Ahafrog.AF?.I18n?.surfaceLocale?.() || '');
			let result = await instance.call('templates', { zh }, 20000);
			return { project: collection.key, templates: result?.templates || [] };
		}
	};

	this.instructions = function () {
		return 'Lay out a board in the researcher\'s AhaFrog-Research project. '
			+ 'A board is a file in <project>/canvas/; what you author is a plain JSON spec '
			+ 'beside it, <name>.afboard.json, which you write with your ordinary file tools '
			+ 'and then compile with apply_board. Start with list_canvases, or create_canvas '
			+ 'for a new board. Node ids are yours and must stay stable: applying a spec again '
			+ 'updates the same nodes rather than duplicating them. Positions are the '
			+ 'researcher\'s -- leave x/y out and the board places new nodes from the edges, '
			+ 'and a node they moved keeps where they put it. Use describe_board to see what '
			+ 'they changed before you write over it. Set a node\'s `item` to a library item '
			+ 'key (search_library on the ahafrog-library server) to link it back to that paper.';
	};

	/**
	 * Run one tool.
	 *
	 * @return {Promise<Object>} an MCP CallToolResult
	 */
	this.callTool = async function (name, args = {}) {
		let fn = Object.hasOwn(_tools, name) ? _tools[name] : null;
		if (!fn) {
			let e = new Error(`Unknown tool: ${name}`);
			e.rpcCode = ERRORS.INVALID_PARAMS;
			throw e;
		}
		try {
			let value = await fn(args && typeof args == 'object' ? args : {});
			return {
				content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
				structuredContent: value
			};
		}
		catch (e) {
			if (!(e instanceof ToolError)) {
				Zotero.logError(e);
			}
			// A tool that failed is a result the agent should read, not a
			// protocol error: it may well fix the spec and try again
			return {
				content: [{ type: 'text', text: String(e.message || e) }],
				isError: true
			};
		}
	};

	function _error(id, code, message) {
		return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
	}

	/**
	 * @param {Object} message
	 * @return {Promise<Object|null>} null for a notification
	 */
	this.handleMessage = async function (message) {
		if (!message || typeof message != 'object' || Array.isArray(message)
				|| message.jsonrpc !== '2.0') {
			return _error(message?.id, ERRORS.INVALID_REQUEST, 'Not a JSON-RPC 2.0 message');
		}
		let { id, method, params } = message;
		if (typeof method != 'string' || id === undefined) {
			// A notification, or a response to something we never sent
			return null;
		}
		let versions = Ahafrog.LibraryMCP?.PROTOCOL_VERSIONS || ['2025-06-18'];
		try {
			switch (method) {
				case 'initialize':
					return {
						jsonrpc: '2.0',
						id,
						result: {
							protocolVersion: versions.includes(params?.protocolVersion)
								? params.protocolVersion
								: versions[0],
							capabilities: { tools: { listChanged: false } },
							serverInfo: {
								name: SERVER_NAME,
								title: 'AhaFrog-Research canvas',
								version: Zotero.version
							},
							instructions: this.instructions()
						}
					};
				case 'ping':
					return { jsonrpc: '2.0', id, result: {} };
				case 'tools/list':
					return { jsonrpc: '2.0', id, result: { tools: this.TOOLS } };
				case 'tools/call': {
					if (!params || typeof params.name != 'string') {
						return _error(id, ERRORS.INVALID_PARAMS, 'params.name is required');
					}
					return {
						jsonrpc: '2.0',
						id,
						result: await this.callTool(params.name, params.arguments || {})
					};
				}
				case 'resources/list':
					return { jsonrpc: '2.0', id, result: { resources: [] } };
				case 'prompts/list':
					return { jsonrpc: '2.0', id, result: { prompts: [] } };
				default:
					return _error(id, ERRORS.METHOD_NOT_FOUND, `Method not found: ${method}`);
			}
		}
		catch (e) {
			if (e.rpcCode) {
				return _error(id, e.rpcCode, e.message);
			}
			Zotero.logError(e);
			return _error(id, ERRORS.INTERNAL_ERROR, String(e.message || e));
		}
	};

	/**
	 * Same rules as the library server: local only, this profile's token,
	 * no Origin.
	 */
	this.handleHTTP = async function ({ method, headers, data }) {
		let json = { 'Content-Type': 'application/json' };
		let fail = (status, code, message, extra = {}) => [
			status,
			{ ...json, ...extra },
			JSON.stringify(_error(null, code, message))
		];
		if (headers.origin) {
			return fail(403, ERRORS.INVALID_REQUEST, 'Requests from web pages are not allowed');
		}
		let given = String(headers.authorization || '').replace(/^Bearer\s+/i, '').trim()
			|| String(headers['x-ahafrog-token'] || '').trim();
		if (!given || !Ahafrog.LibraryMCP || given !== Ahafrog.LibraryMCP.getToken()) {
			return fail(401, ERRORS.INVALID_REQUEST, 'Missing or wrong token',
				{ 'WWW-Authenticate': 'Bearer realm="ahafrog-canvas"' });
		}
		if (method == 'GET') {
			// No server-to-client stream: everything is answered inline
			return [405, { Allow: 'POST' }, ''];
		}
		if (data === null || data === undefined || typeof data == 'string') {
			return fail(400, ERRORS.PARSE_ERROR,
				'Expected a JSON body (Content-Type: application/json)');
		}
		let messages = Array.isArray(data) ? data : [data];
		let replies = (await Promise.all(messages.map(m => this.handleMessage(m)))).filter(Boolean);
		if (!replies.length) {
			return [202, null, ''];
		}
		return [200, json, JSON.stringify(Array.isArray(data) ? replies : replies[0])];
	};

	this.endpointURL = function () {
		return `http://127.0.0.1:${Zotero.Server.port}${PATH}`;
	};

	/**
	 * The entry for a project's .mcp.json (Claude Code shape).
	 *
	 * @return {Object}
	 */
	this.clientConfig = function () {
		return {
			type: 'http',
			url: this.endpointURL(),
			headers: { Authorization: 'Bearer ' + Ahafrog.LibraryMCP.getToken() }
		};
	};

	if (Zotero.Server) {
		let Endpoint = function () {};
		Endpoint.prototype = {
			supportedMethods: ['GET', 'POST'],
			supportedDataTypes: ['application/json'],
			// Let the request through to init(), which refuses any Origin with
			// a real answer and requires the token either way
			allowRequestsFromUnsafeWebContent: true,
			permitBookmarklet: false,
			init: async function (request) {
				return Ahafrog.Canvas.MCP.handleHTTP(request);
			}
		};
		Zotero.Server.Endpoints[PATH] = Endpoint;
	}
};
