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

    Portions adapted from AIPOCH Open-Science (Apache-2.0),
    packages/connector-core @ b0e6516.

    ***** END LICENSE BLOCK *****
*/

/**
 * Scientific databases as a second source of evidence beside the literature.
 *
 * A question like "what binds EGFR" is answered better by ChEMBL than by
 * abstracts that mention it. Each database contributes tools -- a small
 * description, a parameter spec and a run() -- registered by the files under
 * connectors/. This module owns everything the tools share: argument checks,
 * the HTTP context, a whole-call deadline, and picking which tools a question
 * needs.
 *
 * Requests go through Zotero.HTTP, so the proxy, certificate and offline
 * handling the rest of the app uses applies here too. Zotero.HTTP.request takes
 * no AbortSignal; the signal is bridged to its cancellerReceiver.
 *
 * Every tool returns records in one shape, so the answer and the pane never
 * need to know which database a record came from:
 *
 *   { source, id, title, summary, url }
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.Connectors = new function () {
	// One stalled database must not hold the answer hostage; the literature
	// sources use the same budget
	const REQUEST_TIMEOUT = 10000;
	const CALL_DEADLINE = 15000;
	// A couple of short retries for a 5xx blip. 429 is not retried here: a
	// Retry-After can ask for minutes, far past the deadline
	const RETRY_DELAYS = [500, 1500];
	const RETRY_MAX = 2000;
	// Records per call and per question. Each one costs prompt space beside
	// the papers' abstracts
	const MAX_RECORDS_PER_CALL = 5;
	const MAX_RECORDS = 12;
	const MAX_CALLS = 3;

	let _tools = new Map();

	/**
	 * @param {Object[]} tools - { id, source, description, params, required,
	 *     requireOne, run(ctx, args) }
	 */
	this.register = function (tools) {
		for (let tool of tools) {
			if (!tool.id || !tool.source || typeof tool.run != 'function') {
				throw new Error(`Connector tool needs id, source and run(): ${tool.id}`);
			}
			_tools.set(tool.id, tool);
		}
	};

	/**
	 * Take tools back out again.
	 *
	 * The five files beside this one register once at load and stay. A tool
	 * that came from somewhere the researcher can switch off -- an MCP server
	 * in Settings -- has to be removable, or a server that was turned off
	 * would keep offering its tools to the planner.
	 *
	 * @param {String[]} ids
	 */
	this.unregister = function (ids) {
		for (let id of ids || []) {
			_tools.delete(id);
		}
	};

	this.get = function (id) {
		return _tools.get(id);
	};

	this.list = function () {
		return [..._tools.values()];
	};

	/**
	 * Check arguments against a tool's parameter spec.
	 *
	 * A model writes these arguments, so anything it invents -- an unknown
	 * field, a number as a string -- is refused here rather than sent on to a
	 * database that would answer with a confusing error or, worse, with
	 * unfiltered results.
	 *
	 * @return {String|null} what is wrong, or null if nothing is
	 */
	this.checkArgs = function (tool, args) {
		if (!args || typeof args != 'object' || Array.isArray(args)) {
			return 'arguments must be an object';
		}
		let params = tool.params || {};
		for (let [name, value] of Object.entries(args)) {
			let spec = params[name];
			if (!spec) {
				return `unknown argument "${name}"`;
			}
			if (value === null || value === undefined) {
				continue;
			}
			if (spec.type == 'string' && (typeof value != 'string' || !value.trim())) {
				return `"${name}" must be non-empty text`;
			}
			if (spec.type == 'integer' && !Number.isSafeInteger(value)) {
				return `"${name}" must be an integer`;
			}
			if (spec.type == 'boolean' && typeof value != 'boolean') {
				return `"${name}" must be true or false`;
			}
			// The hand-written tools use only the three above. These are for
			// a tool whose spec came from an MCP server's inputSchema, where
			// the shapes JSON Schema allows are wider
			if (spec.type == 'number' && (typeof value != 'number' || !Number.isFinite(value))) {
				return `"${name}" must be a number`;
			}
			if (spec.type == 'array' && !Array.isArray(value)) {
				return `"${name}" must be a list`;
			}
			if (spec.type == 'object'
					&& (typeof value != 'object' || Array.isArray(value))) {
				return `"${name}" must be an object`;
			}
			if (spec.enum && !spec.enum.includes(value)) {
				return `"${name}" must be one of ${spec.enum.join(', ')}`;
			}
		}
		for (let name of tool.required || []) {
			if (args[name] === null || args[name] === undefined) {
				return `"${name}" is required`;
			}
		}
		if (tool.requireOne
				&& !tool.requireOne.some(name => args[name] !== null && args[name] !== undefined)) {
			return `one of ${tool.requireOne.join(', ')} is required`;
		}
		return null;
	};

	function _userAgent() {
		return `AhaFrog-Research/${Zotero.version} (https://github.com/zotero/zotero)`;
	}

	/**
	 * Keep credentials some databases take in the query string (NCBI's
	 * api_key and email) out of logs and error text.
	 */
	this.redactURL = function (url) {
		try {
			let parsed = new URL(url);
			parsed.searchParams.delete('api_key');
			parsed.searchParams.delete('email');
			return parsed.toString();
		}
		catch {
			return String(url);
		}
	};

	async function _request(method, url, { body, contentType, signal } = {}) {
		if (signal && signal.aborted) {
			throw new Zotero.HTTP.CancelledException();
		}
		let cancel = null;
		let onAbort = () => cancel && cancel();
		if (signal) {
			signal.addEventListener('abort', onAbort, { once: true });
		}
		let headers = { 'User-Agent': _userAgent(), Accept: 'application/json' };
		if (contentType) {
			headers['Content-Type'] = contentType;
		}
		try {
			let xhr = await Zotero.HTTP.request(method, url, {
				body,
				headers,
				responseType: 'text',
				timeout: REQUEST_TIMEOUT,
				errorDelayIntervals: RETRY_DELAYS,
				errorDelayMax: RETRY_MAX,
				noRetryOnThrottle: true,
				cancellerReceiver: (fn) => {
					cancel = fn;
				}
			});
			return xhr.responseText;
		}
		finally {
			if (signal) {
				signal.removeEventListener('abort', onAbort);
			}
		}
	}

	/**
	 * What a tool's run() gets: JSON in, JSON out, the call's signal applied.
	 *
	 * getJSON(url, { missingOK }) -- missingOK lists the statuses that mean
	 * "nothing here" for that database (Ensembl answers an unknown symbol with
	 * 400) and resolve to null instead of throwing.
	 */
	function _context(signal) {
		let getJSON = async (url, { missingOK = [] } = {}) => {
			try {
				return JSON.parse(await _request('GET', url, { signal }));
			}
			catch (e) {
				if (e instanceof Zotero.HTTP.UnexpectedStatusException
						&& missingOK.includes(e.status)) {
					return null;
				}
				throw e;
			}
		};
		let postJSON = async (url, data) => JSON.parse(await _request('POST', url, {
			body: JSON.stringify(data),
			contentType: 'application/json',
			signal
		}));
		return { getJSON, postJSON, signal };
	}

	/**
	 * Run one tool.
	 *
	 * @param {String} id
	 * @param {Object} args
	 * @param {Object} [options] - { signal }
	 * @return {Promise<Object[]>} records, at most MAX_RECORDS_PER_CALL
	 */
	this.call = async function (id, args, { signal } = {}) {
		let tool = _tools.get(id);
		if (!tool) {
			throw new Error(`Unknown connector tool: ${id}`);
		}
		let problem = this.checkArgs(tool, args);
		if (problem) {
			throw new Error(`${id}: ${problem}`);
		}

		// One controller for the whole call, so the deadline and the caller's
		// cancel both stop every request a multi-step run() has in flight
		let controller = new AbortController();
		let onAbort = () => controller.abort();
		if (signal) {
			if (signal.aborted) {
				throw new Zotero.HTTP.CancelledException();
			}
			signal.addEventListener('abort', onAbort, { once: true });
		}
		let timer;
		let deadline = new Promise((resolve, reject) => {
			timer = setTimeout(() => {
				controller.abort();
				reject(new Error(`${id} took longer than ${CALL_DEADLINE / 1000}s`));
			}, CALL_DEADLINE);
		});
		try {
			let records = await Promise.race([
				tool.run(_context(controller.signal), args),
				deadline
			]);
			return (records || [])
				.filter(record => record && record.id && record.title)
				.slice(0, MAX_RECORDS_PER_CALL)
				.map(record => ({ ...record, source: record.source || tool.source }));
		}
		finally {
			clearTimeout(timer);
			if (signal) {
				signal.removeEventListener('abort', onAbort);
			}
		}
	};

	/**
	 * The tool catalogue as the planner reads it.
	 */
	this.describe = function () {
		return this.list().map((tool) => {
			let params = Object.entries(tool.params || {})
				.map(([name, spec]) => {
					let type = spec.enum ? spec.enum.map(v => JSON.stringify(v)).join('|') : spec.type;
					let required = (tool.required || []).includes(name) ? ', required' : '';
					return `    ${name} (${type}${required}): ${spec.description || ''}`;
				})
				.join('\n');
			let oneOf = tool.requireOne ? `\n    at least one of: ${tool.requireOne.join(', ')}` : '';
			return `- ${tool.id} [${tool.source}]: ${tool.description}\n${params}${oneOf}`;
		}).join('\n');
	};

	/**
	 * Pull the calls out of the planner's reply.
	 *
	 * Lenient about the wrapping (a code fence, a sentence before the array)
	 * and strict about the content: an unknown tool or a bad argument drops
	 * that one call, never the whole plan.
	 *
	 * @param {String} text
	 * @return {Object[]} [{ tool, args }], at most MAX_CALLS
	 */
	this.parsePlan = function (text) {
		let match = String(text || '').match(/\[[\s\S]*\]/);
		if (!match) {
			return [];
		}
		let parsed;
		try {
			parsed = JSON.parse(match[0]);
		}
		catch {
			return [];
		}
		if (!Array.isArray(parsed)) {
			return [];
		}
		let calls = [];
		let seen = new Set();
		for (let entry of parsed) {
			if (!entry || typeof entry != 'object') {
				continue;
			}
			let tool = _tools.get(entry.tool);
			let args = entry.args || {};
			if (!tool || this.checkArgs(tool, args)) {
				continue;
			}
			let key = entry.tool + JSON.stringify(args);
			if (seen.has(key)) {
				continue;
			}
			seen.add(key);
			calls.push({ tool: entry.tool, args });
		}
		return calls.slice(0, MAX_CALLS);
	};

	/**
	 * Whether a question is worth a planning request at all.
	 *
	 * Planning costs one model round trip on every literature question; most
	 * questions ("what is known about sleep and memory") need no database.
	 *
	 * @param {String} question
	 * @return {Boolean}
	 */
	this.worthPlanning = function (question) {
		// TODO(user): decide when to skip planning -- see the design note
		return Boolean(question && question.trim());
	};

	/**
	 * Which tools this question needs, with what arguments.
	 *
	 * @return {Promise<Object[]>} [{ tool, args }]; [] when none apply or
	 *     planning failed
	 */
	this.plan = async function (question, { signal } = {}) {
		if (!_tools.size || !this.worthPlanning(question)) {
			return [];
		}
		try {
			let text = await Ahafrog.AI.Provider.chat({
				messages: [
					{
						role: 'system',
						content: 'You choose which scientific database lookups help answer '
							+ 'a research question. Tools:\n\n' + this.describe() + '\n\n'
							+ `Reply with a JSON array of at most ${MAX_CALLS} calls, each `
							+ '{"tool": "<id>", "args": {...}}, using English identifiers '
							+ '(gene symbols, compound names, conditions) whatever the '
							+ "question's language. Reply [] if the question is not about "
							+ 'specific genes, proteins, compounds, variants, traits or '
							+ 'trials. Output the array alone.'
					},
					{ role: 'user', content: question }
				],
				maxTokens: 300,
				signal
			});
			return this.parsePlan(Ahafrog.AI.Chat.stripThinking(text));
		}
		catch (e) {
			Zotero.debug(`AI: connector planning failed (${e}); no database lookups`, 2);
			return [];
		}
	};

	/**
	 * Plan, run every call, and merge the records.
	 *
	 * A failing database costs only its own records, like a failing literature
	 * source in ScholarSearch.recall().
	 *
	 * @return {Promise<Object[]>} records, at most MAX_RECORDS
	 */
	this.consult = async function (question, { signal } = {}) {
		// Off means no planning call and nothing sent to any database
		if (!Zotero.Prefs.get('ai.connectors.enabled')) {
			return [];
		}
		// Any MCP server the researcher added contributes its tools to the
		// same registry, but only once something is actually asked: an app
		// that reaches out to every configured server at startup is an app
		// that announces when it was launched
		if (this.MCP) {
			await this.MCP.ensure({ signal });
		}
		let calls = await this.plan(question, { signal });
		if (!calls.length) {
			return [];
		}
		let settled = await Promise.allSettled(
			calls.map(call => this.call(call.tool, call.args, { signal }))
		);
		let records = [];
		let seen = new Set();
		settled.forEach((result, i) => {
			if (result.status != 'fulfilled') {
				Zotero.debug(`AI: ${calls[i].tool} failed: `
					+ this.redactURL(String(result.reason)), 2);
				return;
			}
			for (let record of result.value) {
				let key = `${record.source}:${record.id}`;
				if (!seen.has(key)) {
					seen.add(key);
					records.push(record);
				}
			}
		});
		return records.slice(0, MAX_RECORDS);
	};
};
