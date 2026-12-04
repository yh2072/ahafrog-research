/*---------------------------------------------------------------------------------------------
 *  AhaFrog Research: the chat panel runs the agent the researcher picked.
 *
 *  The chat's model picker lists "AhaFrog AI · <the app's model>" -- Void's own loop, with
 *  its own tools -- and the agent CLIs the app found on this machine (agents.js). Picking
 *  Claude Code means the chat *is* Claude Code: each message goes to a Claude Code process
 *  in the project folder (extensions/ahafrog-agent), and what it does comes back here and is
 *  drawn in Void's own thread -- its text and thinking as assistant messages, its tool calls
 *  as tool cards, its permission requests as the cards' approve / cancel buttons.
 *
 *  chatThreadService.js hands over to this module in four places (the loop, approve, reject,
 *  stop), each a one-line `if (afAgent...) return`. The picker is in the sidebar bundle
 *  (ModelSelectBox) and the tool card next to MCPToolWrapper there.
 *
 *  The pick is remembered by the app, not here: the workbench's storage is per port and the
 *  port changes every launch. The server passes the app's pick in as configuration
 *  (webClientServer.js, ahafrogAgents) and every change goes back (ahafrog.agent.pick).
 *--------------------------------------------------------------------------------------------*/
import { CommandsRegistry, ICommandService } from '../platform/commands/common/commands.js';
import { registerWorkbenchContribution2 } from '../workbench/common/contributions.js';
import { IBrowserWorkbenchEnvironmentService } from '../workbench/services/environment/browser/environmentService.js';
import { IWorkspaceTrustManagementService, IWorkspaceTrustRequestService } from '../platform/workspace/common/workspaceTrust.js';
import { generateUuid } from '../base/common/uuid.js';
import { afT } from './i18n.js';

let commandService = null;
let trust = null;
let chatService = null;
let config = { agents: [], selected: null };
let selected = null;
const listeners = new Set();
// threadId -> what the current turn has streamed so far
const runs = new Map();

function fmt(english, ...args) {
	return afT(english).replace(/\{(\d)\}/g, (_, i) => args[i] ?? '');
}

// --- the pick ---------------------------------------------------------------------------

/** Agents the chat can drive (an adapter exists in extensions/ahafrog-agent). */
export function afAgentChatAgents() {
	return config.agents.filter(a => a.chat);
}

/** Every agent CLI the app found, for "open in a terminal". */
export function afAgentAllAgents() {
	return config.agents;
}

/** The agent the chat runs, or null for AhaFrog AI. */
export function afAgentSelected() {
	return selected ? afAgentChatAgents().find(a => a.id === selected) || null : null;
}

export function afAgentSelect(agentId) {
	let next = agentId && afAgentChatAgents().some(a => a.id === agentId) ? agentId : null;
	if (next === selected) {
		return;
	}
	selected = next;
	listeners.forEach(fn => fn());
	commandService?.executeCommand('ahafrog.agent.pick', { agentId: next || 'none' }).then(undefined, () => {});
}

export function afAgentSubscribe(fn) {
	listeners.add(fn);
	return () => listeners.delete(fn);
}

export function afAgentOpenTerminal(agentId) {
	commandService?.executeCommand('ahafrog.agent.openTerminal', { agentId }).then(undefined, () => {});
}

/** The picker's labels, in the app's language. */
export function afAgentLabels() {
	return {
		builtin: model => `AhaFrog AI · ${model}`,
		openInTerminal: name => fmt('Open {0} in a terminal', name),
		inChat: afT('Runs in the chat'),
	};
}

// --- the loop ---------------------------------------------------------------------------

/**
 * Start a turn for the thread's latest user message. Called instead of Void's own loop
 * when an agent is picked; resolves when the turn ends.
 */
export function afAgentRun(service, threadId) {
	let agent = afAgentSelected();
	let thread = service.state.allThreads[threadId];
	if (!agent || !thread) {
		return Promise.resolve();
	}
	let last = [...thread.messages].reverse().find(m => m.role === 'user');
	let saved = thread.state.afAgentSession;
	let sessionId = saved && saved.agentId === agent.id ? saved.sessionId : null;
	let run = { agentId: agent.id, turnId: generateUuid(), text: '', thinking: '', aborted: false, resolve: null };
	let done = new Promise(resolve => run.resolve = resolve);
	runs.set(threadId, run);
	setStreaming(service, threadId, run);
	// Just after the folder is trusted, the extension that runs the agent is
	// still being switched on: its command is briefly not there yet
	let attempt = (n) => commandService.executeCommand('ahafrog.agent.send', {
		threadId,
		agentId: agent.id,
		text: last ? last.content : '',
		sessionId,
		turnId: run.turnId,
	}).catch(e => (n > 0 && /not found/.test(String(e))
		? new Promise(resolve => setTimeout(resolve, 500)).then(() => attempt(n - 1))
		: Promise.reject(e)));
	let send = () => attempt(20).then((result) => {
		if (!result || !result.ok) {
			finish(service, threadId, { ok: false, error: result?.error === 'no-folder' ? afT('Open the project folder first.') : fmt('{0} could not be started.', agent.name) });
		}
	}, (e) => {
		finish(service, threadId, { ok: false, error: String(e) });
	});
	// The agent runs code in the folder, which a folder in Restricted Mode
	// does not allow (the extension that runs it is off there): ask first,
	// with the workbench's own dialog, rather than fail on a missing command
	let trusted = !trust || trust.management.isWorkspaceTrusted()
		? Promise.resolve(true)
		: trust.request.requestWorkspaceTrust({ message: fmt('{0} works in this folder: it reads files, changes them and runs commands.', agent.name) });
	trusted.then((yes) => {
		if (!yes) {
			finish(service, threadId, { ok: false, error: fmt('Trust this folder to let {0} work in it.', agent.name) });
			return undefined;
		}
		return send();
	}, e => finish(service, threadId, { ok: false, error: String(e) }));
	return done;
}

function interruptor(threadId) {
	return Promise.resolve(() => {
		commandService.executeCommand('ahafrog.agent.interrupt', { threadId }).then(undefined, () => {});
	});
}

function setStreaming(service, threadId, run) {
	service._setStreamState(threadId, {
		isRunning: 'LLM',
		llmInfo: { displayContentSoFar: run.text, reasoningSoFar: run.thinking, toolCallSoFar: null },
		interrupt: interruptor(threadId),
	});
}

// What has streamed so far becomes a message of its own, before a tool card or the end
function flush(service, threadId, run, finalText) {
	let text = finalText ?? run.text;
	if (text || run.thinking) {
		service._addMessageToThread(threadId, { role: 'assistant', displayContent: text, reasoning: run.thinking, anthropicReasoning: null });
	}
	run.text = '';
	run.thinking = '';
}

function toolIndex(service, threadId, toolId) {
	let messages = service.state.allThreads[threadId]?.messages || [];
	for (let i = messages.length - 1; i >= 0; i--) {
		if (messages[i].role === 'tool' && messages[i].afAgent && messages[i].id === toolId) {
			return i;
		}
	}
	return -1;
}

function editTool(service, threadId, toolId, change) {
	let i = toolIndex(service, threadId, toolId);
	if (i < 0) {
		return null;
	}
	let message = { ...service.state.allThreads[threadId].messages[i], ...change };
	service._editMessageInThread(threadId, i, message);
	return message;
}

function finish(service, threadId, { ok, error }) {
	let run = runs.get(threadId);
	if (!run) {
		return;
	}
	runs.delete(threadId);
	flush(service, threadId, run);
	// A stopped turn ends quietly; Claude Code reports the interruption as an error
	if (ok || run.aborted) {
		service._setStreamState(threadId, undefined);
	}
	else {
		service._setStreamState(threadId, { isRunning: undefined, error: { message: fmt('The agent stopped: {0}', error || ''), fullError: null } });
	}
	service._addUserCheckpoint({ threadId });
	run.resolve();
}

function onEvent({ threadId, event }) {
	let service = chatService;
	let run = runs.get(threadId);
	if (!service || !event) {
		return;
	}
	// From a turn that was stopped: the chat has moved on
	if (run && event.turnId && event.turnId !== run.turnId) {
		return;
	}
	if (event.type === 'session' && event.sessionId && run) {
		service._setThreadState(threadId, { afAgentSession: { agentId: run.agentId, sessionId: event.sessionId } });
		return;
	}
	if (!run) {
		return;
	}
	switch (event.type) {
		case 'text':
			if (event.final !== undefined) {
				flush(service, threadId, run, event.final);
			}
			else {
				run.text += event.delta || '';
			}
			break;
		case 'thinking':
			run.thinking = event.final !== undefined ? event.final : run.thinking + (event.delta || '');
			break;
		case 'tool':
			flush(service, threadId, run);
			service._addMessageToThread(threadId, {
				role: 'tool', type: 'running_now', afAgent: run.agentId,
				name: event.name, params: event.input, rawParams: event.input,
				id: event.id, content: '', result: null, mcpServerName: undefined,
			});
			break;
		case 'toolResult':
			editTool(service, threadId, event.id, { type: event.ok ? 'success' : 'tool_error', result: event.output, content: event.output });
			break;
		case 'permission': {
			flush(service, threadId, run);
			let change = { type: 'tool_request', afRequestId: event.requestId };
			if (!editTool(service, threadId, event.toolId, change)) {
				// Asked about a call it has not shown: show it now
				service._addMessageToThread(threadId, {
					role: 'tool', afAgent: run.agentId, name: event.name, params: event.input, rawParams: event.input,
					id: event.toolId || event.requestId, content: '', result: null, mcpServerName: undefined, ...change,
				});
			}
			service._setStreamState(threadId, { isRunning: 'awaiting_user' });
			return;
		}
		case 'done':
			if (event.sessionId) {
				service._setThreadState(threadId, { afAgentSession: { agentId: run.agentId, sessionId: event.sessionId } });
			}
			finish(service, threadId, event);
			return;
	}
	if (runs.has(threadId) && service.streamState[threadId]?.isRunning !== 'awaiting_user') {
		setStreaming(service, threadId, run);
	}
}

// --- hand-overs from chatThreadService.js -------------------------------------------------

/** The thread's pending agent request, if the latest tool request is one. */
function pendingRequest(service, threadId) {
	let messages = service.state.allThreads[threadId]?.messages || [];
	for (let i = messages.length - 1; i >= 0; i--) {
		let m = messages[i];
		if (m.role === 'tool' && m.type === 'tool_request') {
			return m.afAgent && m.afRequestId ? m : null;
		}
	}
	return null;
}

/** Approve or decline the agent's request; false if it is not an agent's. */
export function afAgentAnswer(service, threadId, allow) {
	let request = pendingRequest(service, threadId);
	if (!request) {
		return false;
	}
	commandService.executeCommand('ahafrog.agent.respond', { threadId, requestId: request.afRequestId, allow }).then(undefined, () => {});
	editTool(service, threadId, request.id, allow
		? { type: 'running_now', afRequestId: undefined }
		: { type: 'rejected', afRequestId: undefined, content: afT('Declined in the chat.') });
	let run = runs.get(threadId);
	if (run) {
		setStreaming(service, threadId, run);
	}
	return true;
}

/** Stop the agent's turn; false if no agent is running in the thread. */
export function afAgentAbort(service, threadId) {
	let run = runs.get(threadId);
	if (!run) {
		return false;
	}
	run.aborted = true;
	commandService.executeCommand('ahafrog.agent.interrupt', { threadId }).then(undefined, () => {});
	// Cards still spinning or waiting will not finish now
	let messages = service.state.allThreads[threadId]?.messages || [];
	messages.forEach((m) => {
		if (m.role === 'tool' && m.afAgent && (m.type === 'running_now' || m.type === 'tool_request')) {
			editTool(service, threadId, m.id, { type: 'rejected', afRequestId: undefined, content: afT('Stopped.') });
		}
	});
	finish(service, threadId, { ok: true });
	return true;
}

export function afAgentAttach(service) {
	chatService = service;
}

// --- the tool card --------------------------------------------------------------------------

function basename(p) {
	return String(p || '').split('/').filter(Boolean).pop() || String(p || '');
}

const TITLES = {
	Read: 'Read file',
	NotebookRead: 'Read notebook',
	Write: 'Write file',
	Edit: 'Edit file',
	MultiEdit: 'Edit file',
	NotebookEdit: 'Edit notebook',
	Bash: 'Run command',
	BashOutput: 'Read command output',
	KillShell: 'Stop command',
	Grep: 'Search text',
	Glob: 'Find files',
	LS: 'List folder',
	WebFetch: 'Fetch page',
	WebSearch: 'Search the web',
	Task: 'Subagent',
	Agent: 'Subagent',
	TodoWrite: 'Update to-dos',
};

/**
 * How an agent's tool call reads in the chat: { title, desc1, body, isError }.
 * body is markdown for the card's expandable part.
 */
export function afAgentToolView(m) {
	let input = m.params || {};
	let title;
	let desc1 = '';
	let mcp = /^mcp__(.+?)__(.+)$/.exec(m.name || '');
	if (mcp) {
		title = fmt('Call {0}', mcp[2]);
		desc1 = mcp[1];
	}
	else {
		title = afT(TITLES[m.name] || m.name || 'Tool');
	}
	if (input.file_path || input.notebook_path) {
		desc1 = basename(input.file_path || input.notebook_path);
	}
	else if (input.command) {
		desc1 = String(input.command).split('\n')[0];
	}
	else if (input.pattern) {
		desc1 = String(input.pattern);
	}
	else if (input.url || input.query) {
		desc1 = String(input.url || input.query);
	}
	else if (input.description) {
		desc1 = String(input.description);
	}
	let fence = s => '```\n' + String(s).replace(/```/g, '`​``') + '\n```';
	let parts = [];
	if (m.name === 'Bash' && input.command) {
		parts.push(fence('$ ' + input.command));
	}
	else if ((m.name === 'Edit' || m.name === 'MultiEdit') && (input.new_string || input.edits)) {
		let edits = input.edits || [{ old_string: input.old_string, new_string: input.new_string }];
		parts.push(edits.map(e => fence((e.old_string ? '- ' + String(e.old_string).replace(/\n/g, '\n- ') + '\n' : '') + '+ ' + String(e.new_string || '').replace(/\n/g, '\n+ '))).join('\n'));
	}
	else if (m.name === 'Write' && input.content) {
		parts.push(fence(String(input.content).slice(0, 4000)));
	}
	else if (!input.file_path && Object.keys(input).length) {
		parts.push(fence(JSON.stringify(input, null, 2).slice(0, 4000)));
	}
	if (typeof m.result === 'string' && m.result.trim() && m.type !== 'tool_request') {
		parts.push(fence(m.result.length > 8000 ? m.result.slice(0, 8000) + '\n…' : m.result));
	}
	return { title, desc1, body: parts.join('\n\n'), isError: m.type === 'tool_error' };
}

// --- wiring -------------------------------------------------------------------------------

CommandsRegistry.registerCommand('_ahafrog.agent.event', (_accessor, payload) => onEvent(payload || {}));

class AhafrogAgentChatContribution {
	static { this.ID = 'workbench.contrib.ahafrogAgentChat'; }
	constructor(environmentService, commands, trustManagement, trustRequest) {
		commandService = commands;
		trust = { management: trustManagement, request: trustRequest };
		let given = environmentService.options?.ahafrogAgents;
		if (given && Array.isArray(given.agents)) {
			config = { agents: given.agents, selected: given.selected || null };
			selected = afAgentChatAgents().some(a => a.id === config.selected) ? config.selected : null;
			listeners.forEach(fn => fn());
		}
	}
}
IBrowserWorkbenchEnvironmentService(AhafrogAgentChatContribution, undefined, 0);
ICommandService(AhafrogAgentChatContribution, undefined, 1);
IWorkspaceTrustManagementService(AhafrogAgentChatContribution, undefined, 2);
IWorkspaceTrustRequestService(AhafrogAgentChatContribution, undefined, 3);
registerWorkbenchContribution2(AhafrogAgentChatContribution.ID, AhafrogAgentChatContribution, 1 /* WorkbenchPhase.BlockStartup */);
