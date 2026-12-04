// The chat panel's side of the agent CLIs.
//
// The panel (vs/ahafrog/agentChat.js) calls the ahafrog.agent.* commands
// below; what the agent does comes back through the workbench command
// _ahafrog.agent.event. The app hears about a pick (so the next Coding tab
// starts on it) and about every finished turn (for the provenance ledger)
// through its local endpoints, on the token in the project's .mcp.json.

'use strict';

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { AgentSession, adapterFor, quote } = require('./runner');

const sessions = new Map();

// Found by the app (agents.js); only the ones an adapter can drive in the chat
function agents() {
	try {
		return JSON.parse(process.env.AHAFROG_AGENTS || '[]').filter(a => a && a.id && a.path);
	}
	catch (e) {
		return [];
	}
}

function workspaceFolder() {
	let folder = (vscode.workspace.workspaceFolders || [])[0];
	return folder ? folder.uri.fsPath : null;
}

// Same lookup as ahafrog-follow: the library MCP server's URL and token
function appEndpoint(folder, route) {
	let config;
	try {
		config = JSON.parse(fs.readFileSync(path.join(folder, '.mcp.json'), 'utf8'));
	}
	catch (e) {
		return null;
	}
	let server = config.mcpServers && config.mcpServers['ahafrog-library'];
	if (!server || !server.url) {
		return null;
	}
	let url = new URL(server.url);
	url.pathname = route;
	return { url: url.toString(), headers: server.headers || {} };
}

async function tellApp(route, body) {
	let folder = workspaceFolder();
	let endpoint = folder && appEndpoint(folder, route);
	if (!endpoint) {
		return null;
	}
	try {
		let response = await fetch(endpoint.url, {
			method: 'POST',
			headers: Object.assign({ 'Content-Type': 'application/json' }, endpoint.headers),
			body: JSON.stringify(Object.assign({ workspace: folder }, body)),
		});
		return response.ok ? await response.json() : null;
	}
	catch (e) {
		console.error('ahafrog-agent: ' + e);
		return null;
	}
}

function emit(threadId, event) {
	vscode.commands.executeCommand('_ahafrog.agent.event', { threadId, event }).then(undefined, (e) => {
		console.error('ahafrog-agent: the chat did not take an event: ' + e);
	});
}

/**
 * @param {Object} request - { threadId, agentId, text, sessionId, turnId }
 * @return {Object} { ok, error }
 */
function send(request) {
	let { threadId, agentId, text, sessionId, turnId } = request || {};
	let agent = agents().find(a => a.id == agentId);
	if (!agent || !adapterFor(agent.id)) {
		return { ok: false, error: 'unavailable' };
	}
	let cwd = workspaceFolder();
	if (!cwd) {
		return { ok: false, error: 'no-folder' };
	}
	let session = sessions.get(threadId);
	if (session && session.agent.id != agent.id) {
		session.close();
		session = null;
	}
	if (!session) {
		session = new AgentSession({
			threadId,
			agent,
			cwd,
			sessionId,
			emit: event => emit(threadId, event),
			onTurn: turn => tellApp('/ahafrog/coding/agentTurn', turn),
		});
		sessions.set(threadId, session);
	}
	session.send(String(text || ''), turnId || null);
	return { ok: true };
}

function respond(request) {
	let session = request && sessions.get(request.threadId);
	return !!(session && session.respond(request.requestId, !!request.allow));
}

function interrupt(request) {
	let session = request && sessions.get(request.threadId);
	if (session) {
		session.interrupt();
	}
	return true;
}

function close(request) {
	let session = request && sessions.get(request.threadId);
	if (session) {
		session.close();
		sessions.delete(request.threadId);
	}
	return true;
}

// The same agent, in a terminal of its own, for when the researcher wants
// its full interface
function openTerminal(request) {
	let agent = agents().find(a => a.id == (request && request.agentId));
	if (!agent) {
		return false;
	}
	let terminal = vscode.window.createTerminal({
		name: agent.name,
		shellPath: '/bin/zsh',
		shellArgs: ['-lic', 'exec ' + quote(agent.path)],
		cwd: workspaceFolder() || undefined,
	});
	terminal.show();
	return true;
}

function activate(context) {
	let register = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, fn));
	register('ahafrog.agent.send', send);
	register('ahafrog.agent.respond', respond);
	register('ahafrog.agent.interrupt', interrupt);
	register('ahafrog.agent.close', close);
	register('ahafrog.agent.pick', request => tellApp('/ahafrog/coding/agentPick', { agent: (request && request.agentId) || 'none' }));
	register('ahafrog.agent.openTerminal', openTerminal);
	context.subscriptions.push({ dispose: () => sessions.forEach(s => s.close()) });
}

function deactivate() {
	sessions.forEach(s => s.close());
}

module.exports = { activate, deactivate };
