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
 * Let an answer go and look something up before it is written.
 *
 * Every surface used to work the same way: retrieve once, on the researcher's
 * own words, hand the model what came back, and take whatever it said. That
 * makes the answer only as good as a single similarity search over one phrasing
 * of the question. "How does this differ from the other paper's method?" is one
 * sentence covering two searches, and a conversation scoped to three papers
 * could not mention a fourth that answers it.
 *
 * So the model gets to search. Three read-only tools, in the same fenced-block
 * protocol the paper agents already use (Ahafrog.AI.Chat's TOOL_BLOCK) rather
 * than native function calling -- these have to work against whatever endpoint
 * the researcher has configured, and many of them do not implement tool calls.
 *
 * These are read-only and cheap, so they run without asking. A paper agent's
 * tools run the paper's own code and keep needing a click; that distinction is
 * the reason this is a separate protocol word (`ahafrog-lookup`) rather than
 * more entries in the same list.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.Lookup = new function () {
	// Each round is a model call, so the ceiling is a cost ceiling as much as a
	// loop guard. Three is enough for "search, read the hit, check a second
	// paper" and short of a model that searches instead of answering.
	const MAX_ROUNDS = 3;

	const BLOCK = /```ahafrog-lookup\s*([\s\S]*?)```/;

	// Passages per lookup. Smaller than the opening context's 12: a lookup is a
	// targeted follow-up, and several small results read better across rounds
	// than one big one that crowds out the papers already in hand.
	const PASSAGE_LIMIT = 8;

	// Enough for an abstract and the first pages, which is what "what is this
	// paper about" needs; a real read comes from read_paper with a query.
	const OPENING_BUDGET_TOKENS = 4000;

	// Titles only, so the model can ask for one by key rather than being handed
	// the text of papers nobody asked about.
	const SEARCH_LIMIT = 12;

	this.MAX_ROUNDS = MAX_ROUNDS;

	/**
	 * The system-prompt section describing the tools.
	 *
	 * @param {Object} [options]
	 * @param {Boolean} [options.hasProject] - a collection is in scope, so
	 *     search_library has somewhere narrower than the library to look
	 * @param {Integer} [options.rounds]
	 * @return {String}
	 */
	this.section = function ({ hasProject = false, rounds = MAX_ROUNDS } = {}) {
		let where = hasProject
			? 'this project, and then the rest of the library'
			: 'the library';
		return `# LOOKING THINGS UP

The sources above were retrieved from the researcher's wording, not yours, and
they are not everything available. When they do not hold what the question
needs, look it up: end your reply with exactly one block, and write nothing
after it.

\`\`\`ahafrog-lookup
{"tool": "<name>", "arguments": { ... }, "why": "<one short sentence>"}
\`\`\`

Tools -- all read-only, and they run straight away:

- \`find_passages\` {"query": "..."} -- search the papers of this conversation.
  Use your own wording. Several short, specific queries across rounds beat one
  long one.
- \`read_paper\` {"key": "ABCD1234", "query": "..."} -- passages from one paper,
  named by the key in its [item:KEY] heading. Omit query for its opening.
- \`search_library\` {"query": "..."} -- papers in ${where} that are NOT in this
  conversation. Returns titles and keys only; follow it with read_paper.

Rules:

- Look up before you answer. Never write part of an answer above the block.
- At most ${rounds} lookups for one question. When you have enough, answer.
- Never cite a paper you have not read a passage of.
- Say nothing about a lookup in the final answer: the researcher sees what was
  looked up on its own.
- A paper agent's tools, if you were offered any, are a different thing: those
  run the paper's code and wait on the researcher, so you propose one only at
  the very end, after you have finished looking things up and written the
  answer. Never put both kinds of block in one reply.`;
	};

	/**
	 * Split an answer into its text and the lookup it asked for.
	 *
	 * @param {String} answer
	 * @return {Object} { text, call } -- call is null when there is none, or
	 *     when the block names a tool that does not exist
	 */
	this.parse = function (answer) {
		let match = BLOCK.exec(answer || '');
		if (!match) {
			return { text: answer || '', call: null };
		}
		let text = (answer.slice(0, match.index) + answer.slice(match.index + match[0].length)).trim();
		let call = null;
		try {
			let parsed = JSON.parse(match[1].trim());
			if (typeof parsed?.tool === 'string' && TOOLS[parsed.tool]) {
				call = {
					tool: parsed.tool,
					args: parsed.arguments && typeof parsed.arguments === 'object'
						? parsed.arguments
						: {},
					why: typeof parsed.why === 'string' ? parsed.why : ''
				};
			}
		}
		catch (e) {
			// A half-written block is not worth failing an answer over; the
			// text around it still stands on its own
			Zotero.debug('AI.Lookup: unparseable block -- ' + e, 2);
		}
		return { text, call };
	};

	/**
	 * Run one lookup.
	 *
	 * Never throws for a bad query or an empty result: "nothing found" is an
	 * answer the model can act on, and a thrown error would lose the turn.
	 * Aborts do propagate -- those mean the researcher cancelled.
	 *
	 * @param {Object} call - from parse()
	 * @param {Object} scope
	 * @param {Integer[]} scope.itemIDs - the conversation's papers
	 * @param {Integer} [scope.collectionID]
	 * @param {Integer} [scope.libraryID]
	 * @param {Object} [options]
	 * @param {AbortSignal} [options.signal]
	 * @return {Promise<Object>} { tool, why, label, text, index }
	 */
	this.run = async function (call, scope, { signal } = {}) {
		let run = TOOLS[call?.tool];
		if (!run) {
			return _result(call, 'That tool does not exist.', new Map());
		}
		try {
			return await run(call, scope, { signal });
		}
		catch (e) {
			if (e?.name === 'AbortError') {
				throw e;
			}
			Zotero.logError(e);
			return _result(call, 'That lookup failed: ' + (e.message || e), new Map());
		}
	};

	/**
	 * The lookup's result as a message to send back.
	 *
	 * A user turn rather than a tool role: the protocol is text, so there is no
	 * tool role to use, and every endpoint understands this one.
	 *
	 * @param {Object} result - from run()
	 * @return {Object} a chat message
	 */
	this.resultMessage = function (result) {
		return {
			role: 'user',
			content: `# LOOKUP RESULT\n\n`
				+ `\`${result.tool}\` returned:\n\n${result.text}\n\n`
				+ 'Answer now from this and what you already had, or look one '
				+ 'more thing up if you still cannot.'
		};
	};

	// The keys are what the model writes in the block, so they are the wire
	// format's names rather than ours.
	/* eslint-disable camelcase */
	const TOOLS = {

		/**
		 * Retrieval over the conversation's own papers, on the model's wording.
		 */
		async find_passages(call, scope, { signal }) {
			let query = String(call.args.query || '').trim();
			if (!query) {
				return _result(call, 'find_passages needs a query.', new Map());
			}
			let itemIDs = scope.itemIDs || [];
			if (!itemIDs.length) {
				return _result(call, 'This conversation has no papers to search.', new Map());
			}
			await Zotero.AI.Retrieval.ensure(itemIDs, {
				collectionID: scope.collectionID,
				signal
			});
			let found = await Zotero.AI.Retrieval.retrieve(query, itemIDs, {
				limit: PASSAGE_LIMIT,
				collectionID: scope.collectionID,
				signal
			});
			if (!found.passages.length) {
				return _result(call, `Nothing in these papers matches "${query}".`, new Map());
			}
			return _result(
				call,
				Zotero.AI.Retrieval.formatPassages(found.passages),
				found.index
			);
		},

		/**
		 * One paper, by key: its passages for a query, or its opening.
		 */
		async read_paper(call, scope, { signal }) {
			let key = String(call.args.key || '').trim().replace(/^item:/, '');
			let libraryID = scope.libraryID || Zotero.Libraries.userLibraryID;
			let item = key && Zotero.Items.getByLibraryAndKey(libraryID, key);
			if (!item) {
				return _result(call, `No paper has the key ${key || '(none given)'}.`, new Map());
			}
			if (item.isAttachment() && item.parentItem) {
				item = item.parentItem;
			}
			let query = String(call.args.query || '').trim();
			if (query) {
				await Zotero.AI.Retrieval.ensure([item.id], { signal });
				let found = await Zotero.AI.Retrieval.retrieve(query, [item.id], {
					limit: PASSAGE_LIMIT,
					signal
				});
				if (found.passages.length) {
					return _result(
						call,
						Zotero.AI.Retrieval.formatPassages(found.passages),
						found.index
					);
				}
				// Fall through to the opening: an unindexed attachment finds
				// nothing however good the query, and saying "no match" would
				// read as "the paper does not discuss it"
			}
			let built = await Zotero.AI.Context.build([item], {
				budget: OPENING_BUDGET_TOKENS
			});
			return _result(
				call,
				built.text || `[item:${item.key}] ${item.getDisplayTitle()} has no readable text.`,
				built.index
			);
		},

		/**
		 * Papers the conversation does not already have.
		 */
		async search_library(call, scope) {
			let query = String(call.args.query || '').trim();
			if (!query) {
				return _result(call, 'search_library needs a query.', new Map());
			}
			let libraryID = scope.libraryID || Zotero.Libraries.userLibraryID;
			let have = new Set(scope.itemIDs || []);
			let found = await _search(query, libraryID, scope.collectionID);
			// The project first, then the rest of the library: a paper filed
			// beside the ones in hand is likelier to be the one meant than a
			// title-match from somewhere else entirely
			let rows = [];
			for (let item of found) {
				if (have.has(item.id) || !item.isRegularItem()) {
					continue;
				}
				rows.push(item);
				if (rows.length >= SEARCH_LIMIT) {
					break;
				}
			}
			if (!rows.length) {
				return _result(
					call,
					`No other paper matches "${query}".`,
					new Map()
				);
			}
			let index = new Map();
			let lines = [];
			for (let item of rows) {
				index.set(`item:${item.key}`, {
					type: 'item',
					key: item.key,
					itemID: item.id
				});
				let year = (item.getField('date', true, true) || '').substr(0, 4);
				lines.push(`- [item:${item.key}] ${item.getDisplayTitle()}`
					+ ` -- ${item.getField('firstCreator') || 'unknown'}`
					+ (year ? `, ${year}` : ''));
			}
			return _result(
				call,
				lines.join('\n') + '\n\nUse read_paper with one of these keys to '
					+ 'read it. You have not read any of them yet.',
				index
			);
		}
	};
	/* eslint-enable camelcase */

	/**
	 * Items matching a quick search, project first.
	 *
	 * Title/creator/year rather than full text: this answers "is there a paper
	 * about X", and a full-text search would return the paper in hand for
	 * almost any query.
	 */
	async function _search(query, libraryID, collectionID) {
		let out = [];
		let seen = new Set();
		let scopes = collectionID ? [collectionID, null] : [null];
		for (let scope of scopes) {
			let search = new Zotero.Search();
			search.libraryID = libraryID;
			if (scope) {
				search.addCondition('collection', 'is', Zotero.Collections.get(scope).key);
				search.addCondition('recursive', 'true');
			}
			search.addCondition('quicksearch-titleCreatorYear', 'contains', query);
			for (let id of await search.search()) {
				if (seen.has(id)) {
					continue;
				}
				seen.add(id);
				let item = Zotero.Items.get(id);
				if (item) {
					out.push(item);
				}
			}
		}
		return out;
	}

	function _result(call, text, index) {
		return {
			tool: call?.tool || 'unknown',
			args: call?.args || {},
			why: call?.why || '',
			label: _label(call),
			text,
			index: index || new Map()
		};
	}

	/**
	 * What the researcher sees while it runs. The model's query, not a generic
	 * "searching…": watching what it decided to look for is most of how you
	 * tell a good answer from a plausible one.
	 */
	function _label(call) {
		let args = call?.args || {};
		let term = args.query || args.key || '';
		return term ? `${call.tool}: ${term}` : (call?.tool || '');
	}
};
