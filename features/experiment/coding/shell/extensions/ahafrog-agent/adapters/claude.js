// Claude Code, driven the way its own Agent SDK drives it: print mode with
// stream-json both ways, one process per chat thread kept open across turns,
// and permission prompts answered by us over the same pipe
// (--permission-prompt-tool stdio -> control_request "can_use_tool").
//
// Checked against Claude Code 2.1.293. An adapter turns the agent's own
// protocol into the runner's events and back; nothing else in this extension
// knows what Claude Code's messages look like. Codex, Gemini and the rest get
// a file like this one.
//
// Events (see runner.js): session, model, text, thinking, tool, toolResult,
// permission, done. editsOf() tells the runner which permission requests are
// plain file edits (policy.js).

'use strict';

const id = 'claude';
const ledgerName = 'claude-code';

// Tools whose file_path is something the agent read or wrote, for the ledger
const READS = ['Read', 'NotebookRead'];
const WRITES = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];

function args({ sessionId }) {
	let a = [
		'-p',
		'--input-format', 'stream-json',
		'--output-format', 'stream-json',
		'--verbose',
		'--include-partial-messages',
		'--permission-prompt-tool', 'stdio',
	];
	if (sessionId) {
		a.push('--resume', sessionId);
	}
	return a;
}

function initialize() {
	return [{ type: 'control_request', request_id: 'ahafrog-init', request: { subtype: 'initialize' } }];
}

function user(text) {
	return { type: 'user', message: { role: 'user', content: text } };
}

function permission(requestId, allow, input) {
	let response = allow
		? { behavior: 'allow', updatedInput: input || {} }
		: { behavior: 'deny', message: 'The user declined this in the chat.' };
	return { type: 'control_response', response: { subtype: 'success', request_id: requestId, response } };
}

function interrupt() {
	return { type: 'control_request', request_id: 'ahafrog-interrupt-' + Date.now(), request: { subtype: 'interrupt' } };
}

function textOfResult(content) {
	if (typeof content == 'string') {
		return content;
	}
	if (Array.isArray(content)) {
		return content.map(c => (c && c.type == 'text' ? c.text : c && c.type == 'image' ? '[image]' : '')).join('\n');
	}
	return content == null ? '' : JSON.stringify(content);
}

/**
 * One line of Claude Code's output -> runner events.
 *
 * Partial messages (stream_event) carry the text as it is written; the
 * finished assistant message repeats it whole, so a block is announced as
 * deltas and then once more as final under the same id.
 */
function parse(m) {
	let events = [];
	if (!m || typeof m != 'object') {
		return events;
	}
	if (m.type == 'system' && m.subtype == 'init') {
		events.push({ type: 'session', sessionId: m.session_id });
		if (m.model) {
			events.push({ type: 'model', model: m.model });
		}
	}
	else if (m.type == 'stream_event' && !m.parent_tool_use_id) {
		let e = m.event || {};
		if (e.type == 'content_block_delta' && e.delta) {
			if (e.delta.type == 'text_delta') {
				events.push({ type: 'text', delta: e.delta.text });
			}
			else if (e.delta.type == 'thinking_delta') {
				events.push({ type: 'thinking', delta: e.delta.thinking });
			}
		}
	}
	else if (m.type == 'assistant' && m.message && !m.parent_tool_use_id) {
		for (let block of m.message.content || []) {
			if (block.type == 'text' && block.text) {
				events.push({ type: 'text', final: block.text });
			}
			else if (block.type == 'thinking' && block.thinking) {
				events.push({ type: 'thinking', final: block.thinking });
			}
			else if (block.type == 'tool_use') {
				events.push({ type: 'tool', id: block.id, name: block.name, input: block.input || {} });
			}
		}
	}
	else if (m.type == 'user' && m.message && Array.isArray(m.message.content) && !m.parent_tool_use_id) {
		for (let block of m.message.content) {
			if (block.type == 'tool_result') {
				events.push({
					type: 'toolResult',
					id: block.tool_use_id,
					ok: !block.is_error,
					output: textOfResult(block.content),
				});
			}
		}
	}
	else if (m.type == 'control_request' && m.request && m.request.subtype == 'can_use_tool') {
		events.push({
			type: 'permission',
			requestId: m.request_id,
			toolId: m.request.tool_use_id || null,
			name: m.request.tool_name,
			input: m.request.input || {},
			description: m.request.description || '',
		});
	}
	else if (m.type == 'result') {
		events.push({
			type: 'done',
			ok: !m.is_error && m.subtype == 'success',
			error: m.is_error || m.subtype != 'success' ? (m.result || m.subtype || 'error') : null,
			sessionId: m.session_id,
			costUSD: m.total_cost_usd,
		});
	}
	return events;
}

/** The files a tool call read and wrote, for the ledger. */
function filesOf(name, input) {
	let file = input && (input.file_path || input.notebook_path);
	if (!file) {
		return { reads: [], writes: [] };
	}
	return {
		reads: READS.includes(name) ? [file] : [],
		writes: WRITES.includes(name) ? [file] : [],
	};
}

/**
 * The files a call writes, when writing them is all it does; null for
 * anything else (a command, a fetch, a subagent). What policy.js may let
 * through without asking.
 */
function editsOf(name, input) {
	if (!WRITES.includes(name)) {
		return null;
	}
	let file = input && (input.file_path || input.notebook_path);
	return file ? [file] : null;
}

module.exports = { id, ledgerName, args, initialize, user, permission, interrupt, parse, filesOf, editsOf };
