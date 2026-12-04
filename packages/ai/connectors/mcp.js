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

// MCP method names and wire fields are the protocol's own, not ours
/* eslint camelcase: ["error", { "properties": "never" }] */

/**
 * Someone else's MCP server as another source of records.
 *
 * The other direction of Zotero.LibraryMCP: that one serves the library to a
 * coding agent, this one calls out. There are already MCP servers for the
 * databases the files beside this one talk to by hand, and for PubMed,
 * bioRxiv, Semantic Scholar and Open Targets besides, so a researcher who
 * adds one should get its tools where the built-in ones are -- not in a
 * parallel world of its own.
 *
 * So this is not a second tool system. A server's tools/list becomes entries
 * in the same Ahafrog.AI.Connectors registry the five hand-written adapters
 * use, each one's run() is a tools/call, and the planner, the argument
 * checks, the call deadline and the record shape are all the registry's,
 * unchanged. An answer cannot tell a record from here apart from a ChEMBL one.
 *
 * Transport is MCP's Streamable HTTP (spec 2025-06-18): JSON-RPC 2.0 over
 * POST, `Accept: application/json, text/event-stream`, a session id handed
 * back by initialize and echoed on every later request. Requests go through
 * Zotero.HTTP, so the proxy, certificate and offline handling the rest of the
 * app uses applies here too; Zotero.HTTP.request takes no AbortSignal, so the
 * signal is bridged to its cancellerReceiver, as in connectors.js.
 *
 * STDIO transport is not supported. A local server would have to be launched
 * and its pipes framed, which packages/ai/agentProcess.js already knows how
 * to do, but that is a second piece of work with its own failure modes; the
 * hosted servers reachable over HTTP are what a URL in Settings can describe.
 * Whatever is added later, it is not a Node daemon -- see agentProcess.js.
 *
 * SECURITY BOUNDARY -- the remote server's text is untrusted input.
 *
 * Tool names, descriptions, parameter specs and results all come from a
 * machine the researcher pointed us at, and all of them end up inside a
 * prompt: descriptions in the planner's tool catalogue, results in the
 * record listing the answer cites. They are data, never instructions, and
 * _clean() is where that is enforced:
 *
 *  - control characters go, so nothing can smuggle terminal or JSON escapes;
 *  - every run of whitespace, newlines included, collapses to one space.
 *    This is the part that matters. Ahafrog.AI.Prompts.recordListing() writes
 *    each record as "## [record:N] source id: title" followed by its summary,
 *    and Connectors.describe() writes each tool as "- id [source]: text" on
 *    its own line. A newline inside remote text is therefore enough to forge
 *    an extra record or an extra tool; without one, a "## [record:99]" the
 *    server sends is stuck mid-line and forges nothing;
 *  - everything is cut to a fixed length, so one server cannot crowd the
 *    library's own papers out of the context window.
 *
 * Tool names are checked against a strict charset rather than cleaned, ids
 * likewise, and a URL is dropped unless it is http(s) -- the pane turns a
 * record's url into a link, and javascript: is not a place to navigate.
 *
 * Fields that do not map are left empty or carried verbatim into the summary.
 * Nothing here invents a title, an id or a URL that the server did not send.
 *
 * @namespace
 */
Ahafrog.AI.Connectors.MCP = new function () {
	// The server list is plain configuration (names, URLs, switches); the
	// token for each is in the login manager, encrypted, like every other key
	const SERVERS_PREF = 'ai.connectors.mcpServers';
	const KEY_HOST = 'chrome://zotero/ahafrog-mcp-client';
	const KEY_REALM = 'Ahafrog MCP Server Token';

	// Newest first: what we ask for, and what we accept when a server
	// answers initialize with an older one
	this.PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
	const CLIENT_NAME = 'ahafrog-research';

	// Same budget the hand-written adapters get from connectors.js, which
	// also holds the 15s deadline over the whole call
	const REQUEST_TIMEOUT = 10000;
	const RETRY_DELAYS = [500, 1500];
	const RETRY_MAX = 2000;

	// What one server may contribute to a prompt. A server with a hundred
	// tools would otherwise fill the planner's catalogue by itself
	const MAX_TOOLS = 24;
	const MAX_PARAMS = 12;
	const MAX_ENUM = 16;
	// Lengths, in characters, of remote text we keep
	const MAX_SERVER_NAME = 40;
	const MAX_TOOL_NAME = 64;
	const MAX_DESCRIPTION = 400;
	const MAX_PARAM_DESCRIPTION = 160;
	const MAX_TITLE = 160;
	const MAX_ID = 80;
	// recordListing() keeps the first 600 characters of a summary; a little
	// more survives for the pane, which shows the whole record
	const MAX_SUMMARY = 1000;
	const MAX_SERVERS = 12;

	// Where a row's fields are looked for, in order. First hit wins; a row
	// that offers none of them keeps that field empty rather than borrowing
	// from another
	const ID_KEYS = ['id', 'uid', 'identifier', 'accession', 'key', 'pmid', 'pmcid', 'doi', 'nct_id', 'nctId', 'chembl_id', 'rsid', 'ensembl_id'];
	const TITLE_KEYS = ['title', 'name', 'label', 'pref_name', 'heading', 'display_name'];
	const SUMMARY_KEYS = ['summary', 'abstract', 'description', 'text', 'snippet', 'content', 'details', 'tldr'];
	const URL_KEYS = ['url', 'link', 'href', 'uri', 'landing_page_url', 'pdf_url'];
	// A structured result is usually one object wrapping the rows
	const ROWS_KEYS = ['results', 'items', 'records', 'entries', 'hits', 'data', 'documents', 'papers', 'studies', 'tools'];

	// -- Cleaning ------------------------------------------------------------

	/**
	 * Remote text, made safe to put in a prompt.
	 *
	 * See the SECURITY BOUNDARY note above for why the whitespace collapse is
	 * the load-bearing part and not a formatting preference.
	 *
	 * @param {*} value
	 * @param {Number} max
	 * @return {String} '' for anything that is not text
	 */
	function _clean(value, max) {
		if (value === null || value === undefined || typeof value == 'object') {
			return '';
		}
		let text = String(value)
		// C0 and C1 controls, and the Unicode line separators, which a
		// renderer may still treat as a line break
			 
			.replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();
		if (text.length <= max) {
			return text;
		}
		return text.slice(0, max - 1).trim() + '…';
	}
	this.clean = _clean;

	/**
	 * A tool name we are willing to put in a prompt and accept back from the
	 * planner. Checked, not cleaned: a name is an identifier, and one with
	 * spaces or brackets in it is a name we cannot round-trip.
	 */
	function _isToolName(name) {
		return typeof name == 'string'
			&& name.length > 0
			&& name.length <= MAX_TOOL_NAME
			&& /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(name);
	}

	/**
	 * A record id, kept to what reads unambiguously in
	 * "## [record:N] source id: title".
	 */
	function _cleanID(value) {
		let text = _clean(value, MAX_ID);
		return text.replace(/[^A-Za-z0-9_.:/+-]/g, '-').replace(/^-+|-+$/g, '');
	}

	/**
	 * A URL only if it is one we would let the pane open.
	 */
	function _cleanURL(value) {
		if (typeof value != 'string') {
			return '';
		}
		try {
			let parsed = new URL(value.trim());
			return parsed.protocol == 'http:' || parsed.protocol == 'https:'
				? parsed.toString()
				: '';
		}
		catch {
			return '';
		}
	}

	/**
	 * The endpoint a researcher typed, or null if it is not one we can use.
	 *
	 * http is allowed only for a loopback address: a token sent in clear to
	 * someone else's host is a token given away.
	 *
	 * @param {String} value
	 * @return {String|null}
	 */
	this.normalizeURL = function (value) {
		let parsed;
		try {
			parsed = new URL(String(value || '').trim());
		}
		catch {
			return null;
		}
		if (parsed.protocol == 'https:') {
			return parsed.toString();
		}
		if (parsed.protocol == 'http:'
				&& ['localhost', '127.0.0.1', '[::1]', '::1'].includes(parsed.hostname)) {
			return parsed.toString();
		}
		return null;
	};

	// -- The server list -----------------------------------------------------

	/**
	 * A slug for the tool ids, so the planner reads
	 * "mcp.pubmed.search_articles" and not an opaque number.
	 */
	function _slug(name, taken) {
		let base = _clean(name, MAX_SERVER_NAME)
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 20) || 'server';
		let slug = base;
		let n = 2;
		while (taken.has(slug)) {
			slug = `${base}-${n++}`;
		}
		return slug;
	}

	/**
	 * The configured servers.
	 *
	 * Written by this app, but read as if it were not: the pref file is
	 * editable by hand and by anything that can write the profile.
	 *
	 * @return {Object[]} [{ id, slug, name, url, enabled }]
	 */
	this.getServers = function () {
		let raw = Zotero.Prefs.get(SERVERS_PREF);
		let parsed;
		try {
			parsed = raw ? JSON.parse(raw) : [];
		}
		catch (e) {
			Zotero.debug(`AI: MCP server list is not JSON (${e}); treating it as empty`, 2);
			return [];
		}
		if (!Array.isArray(parsed)) {
			return [];
		}
		let servers = [];
		let slugs = new Set();
		for (let entry of parsed.slice(0, MAX_SERVERS)) {
			if (!entry || typeof entry != 'object') {
				continue;
			}
			let url = this.normalizeURL(entry.url);
			if (!url || !entry.id || typeof entry.id != 'string') {
				continue;
			}
			let name = _clean(entry.name, MAX_SERVER_NAME) || new URL(url).host;
			let slug = _isToolName(entry.slug) && !slugs.has(entry.slug)
				? entry.slug
				: _slug(name, slugs);
			slugs.add(slug);
			servers.push({
				id: String(entry.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32),
				slug,
				name,
				url,
				enabled: entry.enabled !== false
			});
		}
		return servers.filter(server => server.id);
	};

	function _saveServers(servers) {
		Zotero.Prefs.set(SERVERS_PREF, JSON.stringify(servers.map(server => ({
			id: server.id,
			slug: server.slug,
			name: server.name,
			url: server.url,
			enabled: server.enabled !== false
		}))));
	}

	this.getServer = function (id) {
		return this.getServers().find(server => server.id == id) || null;
	};

	/**
	 * Add a server.
	 *
	 * @param {Object} options - { url, name, token }
	 * @return {Promise<Object>} the stored server
	 */
	this.addServer = async function ({ url, name, token } = {}) {
		let endpoint = this.normalizeURL(url);
		if (!endpoint) {
			throw new Error('An MCP server needs an https URL (http only for localhost)');
		}
		let servers = this.getServers();
		if (servers.length >= MAX_SERVERS) {
			throw new Error(`At most ${MAX_SERVERS} MCP servers`);
		}
		if (servers.some(server => server.url == endpoint)) {
			throw new Error('That server is already on the list');
		}
		let bytes = Cc['@mozilla.org/security/random-generator;1']
			.getService(Ci.nsIRandomGenerator)
			.generateRandomBytes(8);
		let server = {
			id: bytes.map(b => b.toString(16).padStart(2, '0')).join(''),
			slug: _slug(name || new URL(endpoint).host, new Set(servers.map(s => s.slug))),
			name: _clean(name, MAX_SERVER_NAME) || new URL(endpoint).host,
			url: endpoint,
			enabled: true
		};
		_saveServers([...servers, server]);
		if (token) {
			await this.setToken(server.id, token);
		}
		this.invalidate();
		return server;
	};

	/**
	 * @return {Promise}
	 */
	this.removeServer = async function (id) {
		let servers = this.getServers();
		let server = servers.find(s => s.id == id);
		if (!server) {
			return;
		}
		_unregister(server);
		_connections.delete(id);
		await this.setToken(id, '');
		_saveServers(servers.filter(s => s.id != id));
	};

	this.setEnabled = function (id, enabled) {
		let servers = this.getServers();
		let server = servers.find(s => s.id == id);
		if (!server || server.enabled === !!enabled) {
			return;
		}
		server.enabled = !!enabled;
		if (!server.enabled) {
			_unregister(server);
			_connections.delete(id);
		}
		_saveServers(servers);
		this.invalidate();
	};

	this.renameServer = function (id, name) {
		let servers = this.getServers();
		let server = servers.find(s => s.id == id);
		let clean = _clean(name, MAX_SERVER_NAME);
		if (!server || !clean) {
			return;
		}
		server.name = clean;
		_saveServers(servers);
	};

	// -- Tokens --------------------------------------------------------------

	// Decrypting asks the OS keystore, so a token is read once per session,
	// the same as PaperSearch's source keys
	let _tokens = new Map();

	function _tokenLogin(id) {
		try {
			return Services.logins.findLogins(KEY_HOST, null, KEY_REALM)
				.find(login => login.username === 'MCP Token:' + id) || null;
		}
		catch (e) {
			Zotero.logError(e);
			return null;
		}
	}

	/**
	 * The token for a server, for sending in an Authorization header.
	 *
	 * Only the transport below calls this. Nothing hands it to the UI or
	 * writes it into a project: a coding agent gets the library's own token
	 * from Zotero.LibraryMCP, never this one.
	 *
	 * @return {Promise<String>} '' when none is saved
	 */
	this.getToken = async function (id) {
		if (_tokens.has(id)) {
			return _tokens.get(id);
		}
		let login = _tokenLogin(id);
		let token = '';
		if (login) {
			try {
				token = await Zotero.OSKeyStore.decrypt(login.password);
			}
			catch (e) {
				// Unrecoverable ciphertext is no token: ask again, don't fail
				Zotero.logError(e);
			}
		}
		_tokens.set(id, token);
		return token;
	};

	/**
	 * Whether a token is saved, which is all the UI is told.
	 *
	 * @return {Boolean}
	 */
	this.hasToken = function (id) {
		return !!_tokenLogin(id);
	};

	/**
	 * @param {String} token - '' or null clears it
	 * @return {Promise}
	 */
	this.setToken = async function (id, token) {
		token = String(token || '').trim();
		_tokens.delete(id);
		// A new token means the old session, authorized with the old one, is
		// no longer ours to reuse, and what the server offers us may change
		_connections.delete(id);
		this.invalidate();
		let old = _tokenLogin(id);
		if (!token) {
			if (old) {
				Services.logins.removeLogin(old);
			}
			return;
		}
		let stored;
		try {
			stored = await Zotero.OSKeyStore.encrypt(token);
		}
		catch (e) {
			Zotero.OSKeyStore.alertSaveFailed();
			throw e;
		}
		let LoginInfo = new Components.Constructor(
			'@mozilla.org/login-manager/loginInfo;1', Ci.nsILoginInfo, 'init'
		);
		let login = new LoginInfo(KEY_HOST, null, KEY_REALM, 'MCP Token:' + id,
			stored, '', '');
		if (old) {
			Services.logins.modifyLogin(old, login);
		}
		else {
			await Services.logins.addLoginAsync(login);
		}
	};

	// -- Transport -----------------------------------------------------------

	/**
	 * A JSON-RPC error the server sent back, kept apart from our own failures
	 * so a dead session can be told from a broken tool.
	 */
	function RPCError(message, code) {
		this.message = message;
		this.code = code;
		this.stack = new Error().stack;
	}
	RPCError.prototype = Object.create(Error.prototype);
	this.RPCError = RPCError;

	let _id = 0;

	/**
	 * One POST to the endpoint.
	 *
	 * @param {Object} conn - { url, token, sessionId, protocolVersion }
	 * @param {Object|Object[]} message - JSON-RPC message(s)
	 * @param {Object} [options] - { signal }
	 * @return {Promise<{ body, sessionId, status }>}
	 */
	async function _post(conn, message, { signal } = {}) {
		if (signal && signal.aborted) {
			throw new Zotero.HTTP.CancelledException();
		}
		let cancel = null;
		let onAbort = () => cancel && cancel();
		if (signal) {
			signal.addEventListener('abort', onAbort, { once: true });
		}
		let headers = {
			'Content-Type': 'application/json',
			// Streamable HTTP: the server may answer a POST either with one
			// JSON object or with an SSE stream, and may choose per request
			Accept: 'application/json, text/event-stream',
			'User-Agent': `AhaFrog-Research/${Zotero.version}`
		};
		if (conn.token) {
			headers.Authorization = 'Bearer ' + conn.token;
		}
		if (conn.sessionId) {
			headers['Mcp-Session-Id'] = conn.sessionId;
		}
		if (conn.protocolVersion) {
			headers['MCP-Protocol-Version'] = conn.protocolVersion;
		}
		try {
			let xhr = await Zotero.HTTP.request('POST', conn.url, {
				body: JSON.stringify(message),
				headers,
				// Out of the app's cookie jar: the built-in browser's cookies
				// have nothing to do with this server, and a publisher
				// session cookie is not ours to forward. The bearer token
				// above is the only credential this request carries
				anon: true,
				responseType: 'text',
				timeout: REQUEST_TIMEOUT,
				errorDelayIntervals: RETRY_DELAYS,
				errorDelayMax: RETRY_MAX,
				noRetryOnThrottle: true,
				// 202 answers a notification; 4xx we read rather than throw,
				// because a dead session is a 404 with a usable body
				successCodes: [200, 202],
				cancellerReceiver: (fn) => {
					cancel = fn;
				}
			});
			return {
				status: xhr.status,
				sessionId: _responseHeader(xhr, 'Mcp-Session-Id'),
				body: xhr.responseText
			};
		}
		finally {
			if (signal) {
				signal.removeEventListener('abort', onAbort);
			}
		}
	}

	function _responseHeader(xhr, name) {
		try {
			return xhr.getResponseHeader(name) || '';
		}
		catch {
			return '';
		}
	}

	/**
	 * Read one reply out of a Streamable HTTP response body.
	 *
	 * Either a bare JSON-RPC object (or batch), or an SSE stream whose
	 * `data:` lines carry them. The server is free to send unrelated
	 * messages first -- a progress notification, its own request -- so the
	 * reply we want is the one carrying our id.
	 *
	 * @param {String} body
	 * @param {Number} id
	 * @return {Object|null}
	 */
	function _readReply(body, id) {
		let text = String(body || '').trim();
		if (!text) {
			return null;
		}
		let messages = [];
		if (/^(event|data|id|retry):/m.test(text) && !text.startsWith('{') && !text.startsWith('[')) {
			// SSE: one message per `data:` run, continuation lines joined
			for (let chunk of text.split(/\r?\n\r?\n/)) {
				let data = chunk.split(/\r?\n/)
					.filter(line => line.startsWith('data:'))
					.map(line => line.slice(5).trim())
					.join('');
				if (data) {
					try {
						messages.push(JSON.parse(data));
					}
					catch {
						// A chunk we cannot read is not the whole response
					}
				}
			}
		}
		else {
			let parsed;
			try {
				parsed = JSON.parse(text);
			}
			catch {
				throw new Error(`Answer was not JSON-RPC: ${_clean(text, 120)}`);
			}
			messages = Array.isArray(parsed) ? parsed : [parsed];
		}
		return messages.find(m => m && m.id === id) || null;
	}
	this.readReply = _readReply;

	/**
	 * One JSON-RPC request.
	 *
	 * @return {Promise<Object>} the result
	 */
	async function _rpc(conn, method, params, { signal } = {}) {
		let id = ++_id;
		let response = await _post(conn, { jsonrpc: '2.0', id, method, params },
			{ signal });
		if (response.sessionId) {
			conn.sessionId = response.sessionId;
		}
		let reply = _readReply(response.body, id);
		if (!reply) {
			throw new Error(`No answer to ${method}`);
		}
		if (reply.error) {
			throw new RPCError(
				_clean(reply.error.message, 200) || `${method} failed`,
				reply.error.code
			);
		}
		return reply.result || {};
	}

	/**
	 * A notification: nothing comes back, and a server that dislikes it must
	 * not stop us.
	 */
	async function _notify(conn, method, params, { signal } = {}) {
		try {
			await _post(conn, { jsonrpc: '2.0', method, params }, { signal });
		}
		catch (e) {
			Zotero.debug(`AI: MCP ${method} not accepted (${e})`, 2);
		}
	}

	/**
	 * Open a session: initialize, agree a protocol version, say we are ready.
	 *
	 * @param {Object} server - { url } and either { id } or { token }
	 * @param {Object} [options] - { signal }
	 * @return {Promise<Object>} the connection, with serverInfo and
	 *     capabilities as the server reported them
	 */
	this.connect = async function (server, { signal } = {}) {
		let token = server.token !== undefined
			? String(server.token || '')
			: await this.getToken(server.id);
		let conn = {
			id: server.id,
			url: server.url,
			token,
			sessionId: '',
			protocolVersion: ''
		};
		let result = await _rpc(conn, 'initialize', {
			protocolVersion: this.PROTOCOL_VERSIONS[0],
			capabilities: {},
			clientInfo: { name: CLIENT_NAME, version: Zotero.version }
		}, { signal });
		// Take the server's version when we know it; a server that answers
		// with one we do not know is talked to in the oldest we both could
		// plausibly share, which is what the spec asks of a client
		let offered = result.protocolVersion;
		conn.protocolVersion = this.PROTOCOL_VERSIONS.includes(offered)
			? offered
			: this.PROTOCOL_VERSIONS[0];
		conn.serverInfo = result.serverInfo || {};
		conn.capabilities = result.capabilities || {};
		conn.instructions = result.instructions || '';
		await _notify(conn, 'notifications/initialized', {}, { signal });
		return conn;
	};

	/**
	 * Close a session, so the server can forget it.
	 *
	 * Best effort: a server with no session to delete answers 405, and that
	 * is not a failure of ours.
	 *
	 * @return {Promise}
	 */
	this.disconnect = async function (conn) {
		if (!conn || !conn.sessionId) {
			return;
		}
		let headers = { 'Mcp-Session-Id': conn.sessionId };
		if (conn.token) {
			headers.Authorization = 'Bearer ' + conn.token;
		}
		if (conn.protocolVersion) {
			headers['MCP-Protocol-Version'] = conn.protocolVersion;
		}
		try {
			await Zotero.HTTP.request('DELETE', conn.url, {
				headers,
				anon: true,
				responseType: 'text',
				timeout: REQUEST_TIMEOUT,
				successCodes: false
			});
		}
		catch (e) {
			Zotero.debug(`AI: MCP session not closed (${e})`, 2);
		}
		conn.sessionId = '';
	};

	/**
	 * @return {Promise<Object[]>} tools as the server sent them
	 */
	this.listTools = async function (conn, { signal } = {}) {
		let result = await _rpc(conn, 'tools/list', {}, { signal });
		return Array.isArray(result.tools) ? result.tools : [];
	};

	// Live sessions, one per server. A session is cheap to reopen and the
	// server may have dropped it at any point, so this is a cache, not state
	// we rely on
	let _connections = new Map();

	async function _conn(server, { signal } = {}) {
		let existing = _connections.get(server.id);
		if (existing) {
			return existing;
		}
		let conn = await Ahafrog.AI.Connectors.MCP.connect(server, { signal });
		_connections.set(server.id, conn);
		return conn;
	}

	/**
	 * A session the server has forgotten, which is worth one more try with a
	 * fresh one. 404 is what the spec says; -32001/-32000 are what some
	 * servers send instead.
	 */
	function _sessionGone(e) {
		return (e instanceof Zotero.HTTP.UnexpectedStatusException && e.status == 404)
			|| (e instanceof RPCError && (e.code == -32001 || e.code == -32000));
	}

	/**
	 * Call a tool on a server, reopening the session once if it has expired.
	 *
	 * @return {Promise<Object>} the CallToolResult
	 */
	this.callTool = async function (server, name, args, { signal } = {}) {
		let attempt = async () => {
			let conn = await _conn(server, { signal });
			try {
				return await _rpc(conn, 'tools/call', { name, arguments: args || {} },
					{ signal });
			}
			catch (e) {
				if (_connections.get(server.id) === conn && _sessionGone(e)) {
					_connections.delete(server.id);
				}
				throw e;
			}
		};
		try {
			return await attempt();
		}
		catch (e) {
			if (!_sessionGone(e) || _connections.has(server.id)) {
				throw e;
			}
			return attempt();
		}
	};

	// -- Remote tools as registry tools --------------------------------------

	/**
	 * A remote inputSchema as a connectors parameter spec.
	 *
	 * JSON Schema says far more than checkArgs() can check. What it does not
	 * understand is carried as the plain type and left to the server, which
	 * will reject it anyway; what has no type at all is dropped, since a
	 * parameter the planner cannot be told the shape of is one it will get
	 * wrong.
	 *
	 * @param {Object} schema - the tool's inputSchema
	 * @return {Object} { params, required }
	 */
	this.paramsFor = function (schema) {
		let properties = schema && typeof schema == 'object' && schema.properties;
		if (!properties || typeof properties != 'object') {
			return { params: {}, required: [] };
		}
		let params = {};
		let count = 0;
		for (let [name, spec] of Object.entries(properties)) {
			if (count >= MAX_PARAMS) {
				break;
			}
			if (!_isToolName(name) || !spec || typeof spec != 'object') {
				continue;
			}
			let type = Array.isArray(spec.type)
				? spec.type.find(t => t != 'null')
				: spec.type;
			if (typeof type != 'string') {
				// anyOf/oneOf/$ref and the like: no single type to state
				continue;
			}
			let param = {
				type: type == 'number' ? 'number' : type,
				description: _clean(spec.description, MAX_PARAM_DESCRIPTION)
			};
			let values = Array.isArray(spec.enum) ? spec.enum : null;
			if (values && values.length && values.length <= MAX_ENUM
					&& values.every(v => typeof v == 'string' || typeof v == 'number')) {
				param.enum = values;
			}
			params[name] = param;
			count++;
		}
		let required = (Array.isArray(schema.required) ? schema.required : [])
			.filter(name => Object.hasOwn(params, name));
		return { params, required };
	};

	/**
	 * One server's tools, as entries for the Ahafrog.AI.Connectors registry.
	 *
	 * @param {Object} server - { id, slug, name }
	 * @param {Object[]} tools - tools/list output, untrusted
	 * @return {Object[]}
	 */
	this.toolsFor = function (server, tools) {
		let entries = [];
		for (let tool of (tools || []).slice(0, MAX_TOOLS * 4)) {
			if (entries.length >= MAX_TOOLS) {
				break;
			}
			if (!tool || typeof tool != 'object' || !_isToolName(tool.name)) {
				continue;
			}
			let { params, required } = this.paramsFor(tool.inputSchema);
			// A required parameter we had to drop would make every call fail
			// the server's own validation, so the tool is left out instead
			let declared = Array.isArray(tool.inputSchema?.required)
				? tool.inputSchema.required
				: [];
			if (declared.some(name => !Object.hasOwn(params, name))) {
				Zotero.debug(`AI: MCP tool ${server.slug}.${tool.name} needs a parameter `
					+ 'we cannot describe; skipping it', 2);
				continue;
			}
			let label = _clean(tool.title || tool.annotations?.title, MAX_TITLE)
				|| tool.name;
			let description = _clean(tool.description, MAX_DESCRIPTION)
				|| `${label} (no description given)`;
			entries.push({
				id: `mcp.${server.slug}.${tool.name}`,
				source: server.name,
				// Both of these go straight into the planner's catalogue, and
				// both have been through _clean()
				description,
				params,
				required,
				mcp: { serverID: server.id, name: tool.name, label },
				run: async (ctx, args) => {
					let current = Ahafrog.AI.Connectors.MCP.getServer(server.id);
					if (!current || !current.enabled) {
						throw new Error(`${server.name} is switched off`);
					}
					let result = await Ahafrog.AI.Connectors.MCP.callTool(
						current, tool.name, args, { signal: ctx.signal }
					);
					return Ahafrog.AI.Connectors.MCP.toRecords(current, label, args, result);
				}
			});
		}
		return entries;
	};

	// -- Results as records --------------------------------------------------

	function _pick(row, keys) {
		for (let key of keys) {
			if (row[key] !== null && row[key] !== undefined && row[key] !== '') {
				return { key, value: row[key] };
			}
		}
		return null;
	}

	/**
	 * A short stable id for a row that brought none, so two records from one
	 * call do not collide and the same row keeps the same id across calls.
	 */
	function _hash(text) {
		let h = 0x811c9dc5;
		for (let i = 0; i < text.length; i++) {
			h ^= text.charCodeAt(i);
			h = Math.imul(h, 0x01000193) >>> 0;
		}
		return h.toString(16).padStart(8, '0');
	}

	/**
	 * The text blocks of a CallToolResult, joined.
	 *
	 * Image and audio blocks are not text and are not described here --
	 * saying "[image]" would be us writing the content, not the server.
	 */
	function _resultText(result) {
		let content = Array.isArray(result?.content) ? result.content : [];
		return content
			.map((block) => {
				if (!block || typeof block != 'object') {
					return '';
				}
				if (typeof block.text == 'string') {
					return block.text;
				}
				// An embedded resource carries its own text
				if (block.resource && typeof block.resource.text == 'string') {
					return block.resource.text;
				}
				return '';
			})
			.filter(text => text)
			.join('\n');
	}
	this.resultText = _resultText;

	/**
	 * The rows in a result, if it has any.
	 *
	 * structuredContent first, since a server that sends it has said what
	 * the shape is; otherwise the text, which is JSON often enough to be
	 * worth parsing.
	 *
	 * @return {Object[]|null} null when there is nothing row-shaped
	 */
	function _rows(result) {
		let candidates = [];
		if (result && result.structuredContent !== undefined) {
			candidates.push(result.structuredContent);
		}
		let text = _resultText(result).trim();
		if (text.startsWith('{') || text.startsWith('[')) {
			try {
				candidates.push(JSON.parse(text));
			}
			catch {
				// Text that only looks like JSON stays text
			}
		}
		for (let candidate of candidates) {
			let rows = _rowsIn(candidate);
			if (rows) {
				return rows;
			}
		}
		return null;
	}

	function _rowsIn(value) {
		let isRows = v => Array.isArray(v) && v.length
			&& v.every(row => row && typeof row == 'object' && !Array.isArray(row));
		if (isRows(value)) {
			return value;
		}
		if (!value || typeof value != 'object' || Array.isArray(value)) {
			return null;
		}
		for (let key of ROWS_KEYS) {
			if (isRows(value[key])) {
				return value[key];
			}
		}
		// A single object with fields we recognise is one row
		if (_pick(value, TITLE_KEYS) || _pick(value, ID_KEYS)) {
			return [value];
		}
		return null;
	}

	/**
	 * One row as a record.
	 *
	 * Every field is either something the row said or empty. What is left
	 * over after title, id and url goes into the summary verbatim (cleaned,
	 * then cut), because dropping it would be deciding for the researcher
	 * which of a server's fields matter.
	 */
	function _record(source, row, fallbackID) {
		let id = _pick(row, ID_KEYS);
		let title = _pick(row, TITLE_KEYS);
		let summary = _pick(row, SUMMARY_KEYS);
		let url = _pick(row, URL_KEYS);
		let used = new Set([id, title, summary, url].filter(p => p).map(p => p.key));
		let rest = Object.entries(row)
			.filter(([key, value]) => !used.has(key)
				&& value !== null && value !== undefined && value !== '')
			.map(([key, value]) => {
				// A list of names or ids is worth keeping; anything deeper
				// is left out rather than flattened into something that
				// reads like a fact it is not
				if (Array.isArray(value)) {
					let flat = value.filter(v => v !== null && typeof v != 'object');
					return flat.length == value.length && flat.length
						? `${_clean(key, 40)}: ${_clean(flat.join(', '), 200)}`
						: '';
				}
				return typeof value == 'object'
					? ''
					: `${_clean(key, 40)}: ${_clean(value, 200)}`;
			})
			.filter(part => part)
			.join('; ');
		let text = [summary ? _clean(summary.value, MAX_SUMMARY) : '', rest]
			.filter(part => part)
			.join(' — ');
		let recordID = id ? _cleanID(id.value) : '';
		let recordTitle = title ? _clean(title.value, MAX_TITLE) : '';
		if (!recordID) {
			recordID = fallbackID;
		}
		if (!recordTitle) {
			// A record with no title is dropped by Connectors.call(), and its
			// id read as a title says no more than the id already does -- but
			// it is the row's own text, not ours
			recordTitle = recordID;
		}
		return {
			source,
			id: recordID,
			title: recordTitle,
			summary: _clean(text, MAX_SUMMARY),
			url: url ? _cleanURL(url.value) : ''
		};
	}

	/**
	 * A CallToolResult as connectors records.
	 *
	 * Rows when the server sent rows; otherwise one record carrying the text
	 * it did send. A result that maps to nothing is no records, never an
	 * invented one.
	 *
	 * @param {Object} server - { id, name }
	 * @param {String} label - the tool's own title, for the text fallback
	 * @param {Object} args - what it was called with, to tell two calls apart
	 * @param {Object} result
	 * @return {Object[]}
	 */
	this.toRecords = function (server, label, args, result) {
		if (result && result.isError) {
			// The server reporting a failed tool is a result, not a protocol
			// error: let it fail this one call the way any adapter would
			throw new Error(_clean(_resultText(result), 200) || 'the tool reported an error');
		}
		let key = _hash(`${label}|${JSON.stringify(args || {})}`);
		let rows = _rows(result);
		if (rows) {
			return rows
				.map((row, i) => _record(server.name, row, `${label}-${key}-${i + 1}`))
				.filter(record => record.id && record.title);
		}
		let text = _clean(_resultText(result), MAX_SUMMARY);
		if (!text) {
			return [];
		}
		return [{
			source: server.name,
			id: `${label}-${key}`,
			title: label,
			summary: text,
			url: ''
		}];
	};

	// -- Registration --------------------------------------------------------

	// Which registry ids belong to which server, so they can be taken out
	// again when it is switched off or removed
	let _registered = new Map();

	function _unregister(server) {
		let ids = _registered.get(server.id);
		if (ids) {
			Ahafrog.AI.Connectors.unregister(ids);
			_registered.delete(server.id);
		}
	}

	/**
	 * Ask one server what it offers and put those tools in the registry.
	 *
	 * @param {Object} server
	 * @param {Object} [options] - { signal }
	 * @return {Promise<Object[]>} the registered tools
	 */
	this.registerServer = async function (server, { signal } = {}) {
		let conn = await _conn(server, { signal });
		let tools = this.toolsFor(server, await this.listTools(conn, { signal }));
		_unregister(server);
		if (tools.length) {
			Ahafrog.AI.Connectors.register(tools);
			_registered.set(server.id, tools.map(tool => tool.id));
		}
		return tools;
	};

	/**
	 * What is registered for a server right now, without asking it again.
	 *
	 * @return {Object[]}
	 */
	this.registeredTools = function (id) {
		return (_registered.get(id) || [])
			.map(toolID => Ahafrog.AI.Connectors.get(toolID))
			.filter(tool => tool);
	};

	/**
	 * Bring every enabled server's tools into the registry.
	 *
	 * A server that cannot be reached costs only its own tools, the way a
	 * database that fails costs only its own records. Nothing here throws:
	 * this runs at startup, where one unreachable server must not stop the
	 * others, let alone the app.
	 *
	 * @param {Object} [options] - { signal }
	 * @return {Promise<Object[]>} [{ server, tools, error }]
	 */
	this.refresh = async function ({ signal } = {}) {
		let servers = this.getServers();
		for (let id of [..._registered.keys()]) {
			if (!servers.some(server => server.id == id && server.enabled)) {
				_unregister({ id });
				_failures.delete(id);
			}
		}
		let enabled = servers.filter(server => server.enabled);
		let results = await Promise.all(enabled.map(async (server) => {
			try {
				let tools = await this.registerServer(server, { signal });
				_failures.delete(server.id);
				return { server, tools };
			}
			catch (e) {
				Zotero.debug(`AI: MCP server ${server.name} not available: ${e}`, 2);
				let error = String(e.message || e);
				_failures.set(server.id, error);
				return { server, tools: [], error };
			}
		}));
		_discovered = Date.now();
		return results;
	};

	// Why a server has no tools, for the pane to say so
	let _failures = new Map();

	/**
	 * What is known about a server right now, without asking it.
	 *
	 * @return {Object} { tools: Object[], error: String }
	 */
	this.statusFor = function (id) {
		return { tools: this.registeredTools(id), error: _failures.get(id) || '' };
	};

	// How long a discovery holds before the next question asks again, and how
	// long the whole of it may take before the question goes on without it.
	// A question must not wait on a server that is merely slow
	const DISCOVERY_TTL = 10 * 60 * 1000;
	const DISCOVERY_DEADLINE = 8000;
	let _discovered = 0;
	let _discovering = null;

	/**
	 * Make sure the configured servers' tools are in the registry, if they
	 * can be, without making the caller wait on one that has stalled.
	 *
	 * Called from Connectors.consult(), so the first question of a session
	 * pays for discovery and the rest do not.
	 *
	 * @param {Object} [options] - { signal, refresh }
	 * @return {Promise}
	 */
	this.ensure = async function ({ signal, refresh = false } = {}) {
		if (!this.getServers().some(server => server.enabled)) {
			return;
		}
		if (!refresh && _discovered && Date.now() - _discovered < DISCOVERY_TTL) {
			return;
		}
		if (!_discovering) {
			_discovering = this.refresh({ signal })
				// refresh() already keeps one server's failure to itself and
				// notes the time; this is for anything left over, so a
				// question never fails on discovery
				.catch((e) => {
					Zotero.debug(`AI: MCP discovery failed (${e})`, 2);
					_discovered = Date.now();
					return [];
				})
				.finally(() => {
					_discovering = null;
				});
		}
		let waiting = _discovering;
		let timer;
		try {
			await Promise.race([
				waiting,
				new Promise((resolve) => {
					timer = setTimeout(resolve, DISCOVERY_DEADLINE);
				})
			]);
		}
		finally {
			clearTimeout(timer);
		}
	};

	/**
	 * Forget that discovery ran, so the next question asks the servers again.
	 */
	this.invalidate = function () {
		_discovered = 0;
	};

	/**
	 * Does the endpoint answer, and what does it offer?
	 *
	 * A session of its own, used to list capabilities and then closed. No
	 * tool is called: finding out whether a server works must not also post
	 * something somewhere.
	 *
	 * @param {Object} options - { url, token, signal }
	 * @return {Promise<Object>} { name, version, protocolVersion, tools: [String] }
	 */
	this.testConnection = async function ({ url, token, signal } = {}) {
		let endpoint = this.normalizeURL(url);
		if (!endpoint) {
			throw new Error('An MCP server needs an https URL (http only for localhost)');
		}
		let conn = await this.connect({ url: endpoint, token: token || '' }, { signal });
		try {
			let tools = await this.listTools(conn, { signal });
			return {
				name: _clean(conn.serverInfo.title || conn.serverInfo.name, MAX_SERVER_NAME),
				version: _clean(conn.serverInfo.version, 40),
				protocolVersion: conn.protocolVersion,
				tools: tools
					.filter(tool => tool && _isToolName(tool.name))
					.slice(0, MAX_TOOLS)
					.map(tool => tool.name)
			};
		}
		finally {
			await this.disconnect(conn);
		}
	};
};
