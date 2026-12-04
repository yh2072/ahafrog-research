// One running agent per chat thread.
//
// The agent is the CLI the researcher already has (found by the app,
// agents.js, and handed to the server as AHAFROG_AGENTS). It is started
// through a login shell so it sees their PATH and shell setup, in the project
// folder, and kept open between turns: a follow-up is another line on its
// stdin, not a new process. If the process is gone (stopped, crashed, the
// workbench reloaded), the next turn starts it again on the same session.
//
// What comes out is turned into a few agent-neutral events by the adapter
// (adapters/<id>.js) and handed to the chat panel, which draws them
// (vs/ahafrog/agentChat.js in the workbench).

'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { autoAllow } = require('./policy');

const ADAPTERS = {
	claude: require('./adapters/claude'),
};

function adapterFor(agentId) {
	return ADAPTERS[agentId] || null;
}

// A path with its symlinks resolved, also when the file (or its folder) does
// not exist yet: the deepest part that exists is resolved, the rest appended
function realpath(p) {
	let rest = [];
	let at = p;
	while (at && at != path.dirname(at)) {
		try {
			return path.join(fs.realpathSync(at), ...rest.reverse());
		}
		catch (e) {
			rest.push(path.basename(at));
			at = path.dirname(at);
		}
	}
	return p;
}

function quote(s) {
	return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

// The workbench's own variables mean nothing to the agent, and the app's AI
// key is not the agent's to see
function childEnv() {
	let env = {};
	for (let [k, v] of Object.entries(process.env)) {
		if (/^(VSCODE_|ELECTRON_|AHAFROG_AI_)/.test(k)) {
			continue;
		}
		env[k] = v;
	}
	return env;
}

class AgentSession {
	/**
	 * @param {Object} options
	 * @param {String} options.threadId
	 * @param {Object} options.agent - { id, name, path }
	 * @param {String} options.cwd
	 * @param {String|null} options.sessionId - to resume
	 * @param {Function} options.emit - (event) => void
	 * @param {Function} options.onTurn - (turn) => void, when a turn ends
	 */
	constructor({ threadId, agent, cwd, sessionId, emit, onTurn }) {
		this.threadId = threadId;
		this.agent = agent;
		this.adapter = adapterFor(agent.id);
		this.cwd = cwd;
		this.sessionId = sessionId || null;
		this.emit = emit;
		this.onTurn = onTurn;
		this.proc = null;
		this.buffer = '';
		this.stderr = '';
		// Turns in the order the agent will answer them: one that was stopped
		// still ends (with its own result) before the next one starts
		this.turns = [];
		this.model = null;
		this.pendingPermissions = new Map();
	}

	get alive() {
		return !!(this.proc && this.proc.exitCode === null && !this.proc.killed);
	}

	start() {
		let line = 'exec ' + [this.agent.path, ...this.adapter.args({ sessionId: this.sessionId })].map(quote).join(' ');
		this.proc = spawn('/bin/zsh', ['-lic', line], { cwd: this.cwd, env: childEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
		this.buffer = '';
		this.stderr = '';
		this.proc.stdout.setEncoding('utf8');
		this.proc.stderr.setEncoding('utf8');
		this.proc.stdout.on('data', d => this._read(d));
		// A login shell may print to stderr before the agent starts; keep the
		// tail for when the agent dies without saying why
		this.proc.stderr.on('data', (d) => {
			this.stderr = (this.stderr + d).slice(-4000);
		});
		this.proc.on('error', e => this._exited(null, String(e)));
		this.proc.on('exit', code => this._exited(code, null));
		for (let m of this.adapter.initialize()) {
			this._write(m);
		}
	}

	get turn() {
		return this.turns[0] || null;
	}

	/**
	 * @param {String} text
	 * @param {String} turnId - the chat's name for this turn; every event of
	 *     the turn carries it, so the chat can tell a late event from a stopped
	 *     turn from one of the turn it is showing now
	 */
	send(text, turnId) {
		if (!this.alive) {
			this.turns = [];
			this.start();
		}
		this.turns.push({ id: turnId, prompt: text, reads: new Set(), writes: new Set(), approvals: [], tools: new Map(), startedAt: Date.now() });
		this._write(this.adapter.user(text));
	}

	respond(requestId, allow) {
		let request = this.pendingPermissions.get(requestId);
		if (!request) {
			return false;
		}
		this.pendingPermissions.delete(requestId);
		this._write(this.adapter.permission(requestId, allow, request.input));
		if (this.turn) {
			this.turn.approvals.push({ tool: request.name, input: request.input, allow: !!allow, at: Date.now() });
		}
		return true;
	}

	interrupt() {
		if (!this.alive) {
			return;
		}
		// Anything waiting on the user is answered no first, or the agent
		// would sit on it
		for (let requestId of [...this.pendingPermissions.keys()]) {
			this.respond(requestId, false);
		}
		this._write(this.adapter.interrupt());
	}

	close() {
		if (this.proc && this.alive) {
			try {
				this.proc.stdin.end();
			}
			catch (e) {}
			let proc = this.proc;
			setTimeout(() => {
				if (proc.exitCode === null) {
					proc.kill();
				}
			}, 3000);
		}
	}

	_write(message) {
		try {
			this.proc.stdin.write(JSON.stringify(message) + '\n');
		}
		catch (e) {
			this.emit({ type: 'done', ok: false, error: String(e) });
		}
	}

	_read(chunk) {
		this.buffer += chunk;
		let lines = this.buffer.split('\n');
		this.buffer = lines.pop();
		for (let line of lines) {
			if (!line.trim()) {
				continue;
			}
			let message;
			try {
				message = JSON.parse(line);
			}
			catch (e) {
				// The login shell's own chatter, before the agent took over
				continue;
			}
			for (let event of this.adapter.parse(message)) {
				this._handle(event);
			}
		}
	}

	_handle(event) {
		event.turnId = this.turn ? this.turn.id : null;
		if (event.type == 'session' && event.sessionId) {
			this.sessionId = event.sessionId;
		}
		else if (event.type == 'model') {
			this.model = event.model;
		}
		else if (event.type == 'tool' && this.turn) {
			this.turn.tools.set(event.id, event);
		}
		else if (event.type == 'toolResult' && this.turn && event.ok) {
			let tool = this.turn.tools.get(event.id);
			if (tool) {
				let { reads, writes } = this.adapter.filesOf(tool.name, tool.input);
				reads.forEach(f => this.turn.reads.add(f));
				writes.forEach(f => this.turn.writes.add(f));
			}
		}
		else if (event.type == 'permission') {
			// A change to files in the project goes ahead without asking (the
			// researcher's rule, policy.js); it is still in the ledger, with
			// the turn's other writes, once it has been made
			let edits = this.adapter.editsOf ? this.adapter.editsOf(event.name, event.input) : null;
			if (autoAllow({ paths: edits, cwd: this.cwd, realpath })) {
				this._write(this.adapter.permission(event.requestId, true, event.input));
				return;
			}
			this.pendingPermissions.set(event.requestId, event);
		}
		else if (event.type == 'done') {
			this._endTurn(event);
		}
		this.emit(event);
	}

	_endTurn(event) {
		let turn = this.turns.shift();
		this.pendingPermissions.clear();
		if (!turn) {
			return;
		}
		try {
			this.onTurn({
				agent: this.adapter.ledgerName,
				model: this.model,
				sessionId: event.sessionId || this.sessionId,
				prompt: turn.prompt,
				reads: [...turn.reads],
				writes: [...turn.writes],
				approvals: turn.approvals,
				ok: !!event.ok,
				startedAt: turn.startedAt,
				endedAt: Date.now(),
			});
		}
		catch (e) {
			console.error('ahafrog-agent: ' + e);
		}
	}

	_exited(code, error) {
		this.proc = null;
		let why = error || this.stderr.trim().split('\n').slice(-6).join('\n') || ('exit ' + code);
		while (this.turn) {
			this._handle({ type: 'done', ok: false, error: why, exited: true });
		}
	}
}

module.exports = { AgentSession, adapterFor, quote };
