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
 * Which way each AI surface talks to a model.
 *
 * Two ways exist. 'api' is a direct request to the model the user configured
 * in Settings -> AI (their own key): the fastest path, and the right one for
 * a question about a paper or a rewrite in a document. 'agent' hands the work
 * to a coding agent already installed on this machine (Claude Code, Codex,
 * ...), which can read files, run code and iterate -- what Coding, Studio and
 * Paper2Agent need, and far too slow for a follow-up question.
 *
 * Each surface has a default and the user can override it per surface. The
 * prefs live under extensions.zotero.ai.route.* and are deliberately not in
 * defaults/preferences: the defaults are here, so an unset pref means "the
 * default" and changing a default later reaches everyone who never touched it.
 *
 * Coding keeps its own long-standing pref (ahafrog.coding.agent) as the one
 * place its agent is stored, so the Coding tab's agent bar and this module
 * can never disagree.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.Routing = new function () {
	const PREF_ROOT = 'ai.route.';
	// Coding's agent pick predates this module; it stays where it was
	const CODING_AGENT_PREF = 'ahafrog.coding.agent';

	// Interactive chat context, in estimated tokens (Context.estimateTokens:
	// ~4 chars per token). 12k tokens is ~48k chars -- a whole typical paper
	// on the first turn, while staying a request that answers in seconds.
	// Follow-ups get half: the history already carries the thread
	const DEFAULT_CHAT_BUDGET = 12000;
	const DEFAULT_FOLLOW_UP_BUDGET = 6000;
	// Prior turns kept in a chat request. Older answers are on screen and in
	// the saved note; resending all of them makes every turn slower than the
	// last
	const DEFAULT_CHAT_HISTORY = 8;

	/**
	 * The surfaces, in the order Settings lists them.
	 *
	 * fast: whether an interactive request here may use the fast model.
	 */
	this.SURFACES = [
		{ id: 'chat', mode: 'api', fast: true },
		{ id: 'notebook', mode: 'api', fast: true },
		{ id: 'office', mode: 'api', fast: false },
		{ id: 'latex', mode: 'api', fast: false },
		{ id: 'coding', mode: 'agent', fast: false },
		{ id: 'studio', mode: 'agent', fast: false },
		{ id: 'paper2agent', mode: 'agent', fast: false },
	];

	// Not surfaces of their own, but requests a surface makes that should be
	// quick: suggested questions, side questions about an answer
	const FAST_ALIASES = new Set(['suggest', 'subask']);

	function _surface(id) {
		return this.SURFACES.find(s => s.id === id) || null;
	}

	/**
	 * @param {String} surface
	 * @return {String} 'api' | 'agent'
	 */
	this.modeFor = function (surface) {
		let def = _surface.call(this, surface);
		let stored = Zotero.Prefs.get(PREF_ROOT + surface + '.mode');
		if (stored === 'api' || stored === 'agent') {
			return stored;
		}
		return def ? def.mode : 'api';
	};

	this.defaultModeFor = function (surface) {
		let def = _surface.call(this, surface);
		return def ? def.mode : 'api';
	};

	this.setMode = function (surface, mode) {
		if (mode !== 'api' && mode !== 'agent') {
			throw new Error(`Unknown AI mode '${mode}'`);
		}
		Zotero.Prefs.set(PREF_ROOT + surface + '.mode', mode);
	};

	/**
	 * The agent id the user picked for a surface: '' means "the first one
	 * found", 'none' means "no agent".
	 *
	 * @return {String}
	 */
	this.agentPref = function (surface) {
		if (surface === 'coding') {
			return Zotero.Prefs.get(CODING_AGENT_PREF) || '';
		}
		return Zotero.Prefs.get(PREF_ROOT + surface + '.agent') || '';
	};

	this.setAgent = function (surface, id) {
		let value = id || '';
		if (surface === 'coding') {
			if (value) {
				Zotero.Prefs.set(CODING_AGENT_PREF, value);
			}
			else {
				Zotero.Prefs.clear(CODING_AGENT_PREF);
			}
			return;
		}
		if (value) {
			Zotero.Prefs.set(PREF_ROOT + surface + '.agent', value);
		}
		else {
			Zotero.Prefs.clear(PREF_ROOT + surface + '.agent');
		}
	};

	/**
	 * The local agent a surface should run, or null.
	 *
	 * Null when the surface is in 'api' mode, when the user turned the agent
	 * off, or when nothing is installed. A pick that is no longer installed
	 * falls back to the first agent found rather than to nothing -- the same
	 * rule Coding.Agents.preferred() has always applied.
	 *
	 * @param {String} surface
	 * @return {Promise<Object|null>} { id, name, kind, path, version }
	 */
	this.agentFor = async function (surface) {
		if (this.modeFor(surface) !== 'agent') {
			return null;
		}
		let Agents = Ahafrog.AI.Coding?.Agents;
		if (!Agents) {
			return null;
		}
		let pick = this.agentPref(surface);
		if (pick === 'none') {
			return null;
		}
		let cli = (await Agents.detect()).filter(a => a.kind == 'cli');
		return cli.find(a => a.id == pick) || cli[0] || null;
	};

	/**
	 * The model a request from this surface should use.
	 *
	 * Interactive surfaces use the fast model when one is set; everything else,
	 * and every surface when no fast model is set, uses the main model.
	 *
	 * @param {String} surface
	 * @return {String} '' when no model is configured
	 */
	this.modelFor = function (surface) {
		let main = Zotero.Prefs.get('ai.model') || '';
		let fast = Zotero.Prefs.get('ai.fastModel') || '';
		let def = _surface.call(this, surface);
		let interactive = FAST_ALIASES.has(surface) || !!def?.fast;
		return interactive && fast ? fast : main;
	};

	/**
	 * Whether chat should resend the whole scope every turn, the behaviour
	 * before interactive budgets existed. Off unless the user asks for it.
	 */
	this.chatFullTextEveryTurn = function () {
		return Zotero.Prefs.get('ai.chatFullText') === true;
	};

	/**
	 * Token ceilings for chat context.
	 *
	 * @param {Object} [options]
	 * @param {Boolean} [options.followUp] - a turn after the first
	 * @return {Integer} estimated tokens
	 */
	this.chatContextBudget = function ({ followUp = false } = {}) {
		let first = Number(Zotero.Prefs.get('ai.chatContextBudget')) || DEFAULT_CHAT_BUDGET;
		if (!followUp) {
			return first;
		}
		let later = Number(Zotero.Prefs.get('ai.chatFollowUpBudget')) || DEFAULT_FOLLOW_UP_BUDGET;
		return Math.min(first, later);
	};

	/**
	 * How many prior messages a chat request carries.
	 */
	this.chatHistoryLimit = function () {
		return Number(Zotero.Prefs.get('ai.chatHistory')) || DEFAULT_CHAT_HISTORY;
	};

	this.DEFAULT_CHAT_BUDGET = DEFAULT_CHAT_BUDGET;
	this.DEFAULT_FOLLOW_UP_BUDGET = DEFAULT_FOLLOW_UP_BUDGET;

	/**
	 * Open Design's runtime id for one of our agents, or null when Open Design
	 * has no runtime for it. The ids are mostly shared; Trae's CLI is the
	 * exception, and Gemini CLI has no Open Design runtime at all.
	 */
	const OD_RUNTIME_IDS = {
		claude: 'claude',
		codex: 'codex',
		codebuddy: 'codebuddy',
		qwen: 'qwen',
		'cursor-agent': 'cursor-agent',
		opencode: 'opencode',
		kimi: 'kimi',
		copilot: 'copilot',
		qoder: 'qoder',
		trae: 'trae-cli',
		deepseek: 'deepseek',
		aider: 'aider',
		amp: 'amp',
	};
	this.studioRuntimeID = function (agentID) {
		return OD_RUNTIME_IDS[agentID] || null;
	};
};
