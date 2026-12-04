"use strict";

// Settings -> AI: provider presets, per-surface routing (direct API vs local
// agent), and the bounded context that keeps follow-up questions fast.
describe("Ahafrog.AI.Routing", function () {
	this.timeout(60000);
	var Routing, Provider;
	var PREFS = [
		'ai.provider', 'ai.baseURL', 'ai.model', 'ai.fastModel', 'ai.channel',
		'ai.contextBudget', 'ai.chatFullText', 'ai.chatContextBudget',
		'ai.chatFollowUpBudget', 'ai.chatHistory', 'ahafrog.coding.agent'
	];

	before(function () {
		Routing = Ahafrog.AI.Routing;
		Provider = Ahafrog.AI.Provider;
	});

	function clearPrefs() {
		for (let p of PREFS) {
			Zotero.Prefs.clear(p);
		}
		for (let s of Routing.SURFACES) {
			Zotero.Prefs.clear(`ai.route.${s.id}.mode`);
			Zotero.Prefs.clear(`ai.route.${s.id}.agent`);
		}
	}

	beforeEach(clearPrefs);
	afterEach(function () {
		sinon.restore();
		Provider._fetchForTest = null;
		clearPrefs();
	});

	// A Response whose body arrives as the given SSE frames, split across
	// chunks the way a network delivers them
	function sseResponse(frames, { status = 200 } = {}) {
		let text = frames.join('');
		let bytes = new TextEncoder().encode(text);
		let stream = new ReadableStream({
			start(controller) {
				for (let i = 0; i < bytes.length; i += 37) {
					controller.enqueue(bytes.slice(i, i + 37));
				}
				controller.close();
			}
		});
		return new Response(stream, { status, headers: { 'Content-Type': 'text/event-stream' } });
	}

	function openAIFrames(...deltas) {
		return [
			...deltas.map(d => `data: ${JSON.stringify({ choices: [{ delta: { content: d } }] })}\n\n`),
			'data: [DONE]\n\n'
		];
	}

	function captureFetch(response) {
		let calls = [];
		Provider._fetchForTest = async (url, init) => {
			calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
			return typeof response === 'function' ? response() : response;
		};
		return calls;
	}

	describe("routing", function () {
		it("should default chat surfaces to the API and the rest to a local agent", function () {
			for (let id of ['chat', 'notebook', 'office', 'latex']) {
				assert.equal(Routing.modeFor(id), 'api', id);
			}
			for (let id of ['coding', 'studio', 'paper2agent']) {
				assert.equal(Routing.modeFor(id), 'agent', id);
			}
		});

		it("should persist a mode and an agent per surface", function () {
			Routing.setMode('office', 'agent');
			Routing.setAgent('studio', 'codex');
			assert.equal(Zotero.Prefs.get('ai.route.office.mode'), 'agent');
			assert.equal(Routing.modeFor('office'), 'agent');
			assert.equal(Routing.agentPref('studio'), 'codex');
			assert.throws(() => Routing.setMode('chat', 'telepathy'));
		});

		it("should keep Coding's agent in its existing pref", function () {
			Routing.setAgent('coding', 'codex');
			assert.equal(Zotero.Prefs.get('ahafrog.coding.agent'), 'codex');
			Zotero.Prefs.set('ahafrog.coding.agent', 'claude');
			assert.equal(Routing.agentPref('coding'), 'claude');
		});

		it("should resolve the agent a surface runs", async function () {
			sinon.stub(Ahafrog.AI.Coding.Agents, 'detect').resolves([
				{ id: 'claude', name: 'Claude Code', kind: 'cli', path: '/x/claude', version: '2.0' },
				{ id: 'codex', name: 'Codex', kind: 'cli', path: '/x/codex', version: '1.0' },
				{ id: 'cursor', name: 'Cursor', kind: 'app', path: '/Applications/Cursor.app', version: '' }
			]);
			// Auto: the first CLI found
			assert.equal((await Routing.agentFor('coding')).id, 'claude');
			// The pick, while it is installed
			Routing.setAgent('coding', 'codex');
			assert.equal((await Routing.agentFor('coding')).id, 'codex');
			// A pick that has gone falls back rather than to nothing
			Routing.setAgent('coding', 'aider');
			assert.equal((await Routing.agentFor('coding')).id, 'claude');
			// Off is off
			Routing.setAgent('coding', 'none');
			assert.isNull(await Routing.agentFor('coding'));
			// And an API-mode surface runs no agent at all
			Routing.setAgent('coding', 'codex');
			Routing.setMode('coding', 'api');
			assert.isNull(await Routing.agentFor('coding'));
			assert.isNull(await Routing.agentFor('chat'));
		});

		it("should use the fast model only for interactive surfaces", function () {
			Zotero.Prefs.set('ai.model', 'main-model');
			assert.equal(Routing.modelFor('chat'), 'main-model', "no fast model set");
			Zotero.Prefs.set('ai.fastModel', 'quick-model');
			assert.equal(Routing.modelFor('chat'), 'quick-model');
			assert.equal(Routing.modelFor('notebook'), 'quick-model');
			assert.equal(Routing.modelFor('suggest'), 'quick-model');
			assert.equal(Routing.modelFor('office'), 'main-model');
			assert.equal(Routing.modelFor('latex'), 'main-model');
		});

		it("should map agents to Open Design runtimes", function () {
			assert.equal(Routing.studioRuntimeID('claude'), 'claude');
			assert.equal(Routing.studioRuntimeID('trae'), 'trae-cli');
			assert.isNull(Routing.studioRuntimeID('gemini'));
		});
	});

	describe("Studio agent", function () {
		it("should write the picked agent into Open Design's config", async function () {
			sinon.stub(Ahafrog.AI.Coding.Agents, 'detect').resolves([
				{ id: 'claude', name: 'Claude Code', kind: 'cli', path: '/x/claude', version: '' },
				{ id: 'codex', name: 'Codex', kind: 'cli', path: '/x/codex', version: '' }
			]);
			let request = sinon.stub(Zotero.HTTP, 'request').resolves({ status: 200 });

			// "First one found" is Open Design's own default: nothing written
			assert.isNull(await Ahafrog.Studio.Daemon.applyAgentRoute('http://127.0.0.1:7456'));
			assert.isFalse(request.called);

			Routing.setAgent('studio', 'codex');
			assert.equal(await Ahafrog.Studio.Daemon.applyAgentRoute('http://127.0.0.1:7456/'), 'codex');
			assert.equal(request.firstCall.args[0], 'PUT');
			assert.equal(request.firstCall.args[1], 'http://127.0.0.1:7456/api/app-config');
			assert.deepEqual(JSON.parse(request.firstCall.args[2].body), { agentId: 'codex' });

			// API mode leaves Studio alone
			request.resetHistory();
			Routing.setMode('studio', 'api');
			assert.isNull(await Ahafrog.Studio.Daemon.applyAgentRoute('http://127.0.0.1:7456'));
			assert.isFalse(request.called);
		});
	});

	describe("provider presets", function () {
		beforeEach(function () {
			sinon.stub(Provider, 'getAPIKey').resolves('sk-test');
		});

		it("should infer the preset from an existing endpoint", function () {
			Zotero.Prefs.set('ai.baseURL', 'https://dashscope.aliyuncs.com/compatible-mode/v1/');
			assert.equal(Provider.currentProviderID(), 'dashscope');
			Zotero.Prefs.set('ai.baseURL', 'https://llm.example.org/v1');
			assert.equal(Provider.currentProviderID(), 'custom');
			Zotero.Prefs.set('ai.provider', 'openai');
			assert.equal(Provider.currentProviderID(), 'openai');
		});

		it("should send the OpenAI shape without vendor-only fields", async function () {
			Zotero.Prefs.set('ai.provider', 'openai');
			Zotero.Prefs.set('ai.baseURL', 'https://api.openai.com/v1');
			Zotero.Prefs.set('ai.model', 'gpt-4.1');
			let calls = captureFetch(sseResponse(openAIFrames('Hel', 'lo')));
			let tokens = [];
			let text = await Provider.chat({
				messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'Q' }],
				maxTokens: 50,
				onToken: t => tokens.push(t)
			});
			assert.equal(text, 'Hello');
			assert.deepEqual(tokens, ['Hel', 'lo']);
			assert.equal(calls[0].url, 'https://api.openai.com/v1/chat/completions');
			assert.equal(calls[0].headers.Authorization, 'Bearer sk-test');
			assert.equal(calls[0].body.model, 'gpt-4.1');
			assert.equal(calls[0].body.max_tokens, 50);
			assert.isTrue(calls[0].body.stream);
			assert.notProperty(calls[0].body, 'enable_thinking',
				"OpenAI rejects fields it does not know");
			assert.isNumber(Provider.lastStats.ttftMs);
			assert.equal(Provider.lastStats.promptChars, 2);
		});

		it("should turn thinking off for DashScope", async function () {
			Zotero.Prefs.set('ai.provider', 'dashscope');
			Zotero.Prefs.set('ai.baseURL', 'https://dashscope.aliyuncs.com/compatible-mode/v1');
			let calls = captureFetch(sseResponse(openAIFrames('OK')));
			await Provider.chat({ messages: [{ role: 'user', content: 'Q' }] });
			assert.equal(calls[0].url, 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');
			assert.strictEqual(calls[0].body.enable_thinking, false);
		});

		it("should use the fast model for a chat surface", async function () {
			Zotero.Prefs.set('ai.provider', 'deepseek');
			Zotero.Prefs.set('ai.baseURL', 'https://api.deepseek.com/v1');
			Zotero.Prefs.set('ai.model', 'deepseek-reasoner');
			Zotero.Prefs.set('ai.fastModel', 'deepseek-chat');
			let calls = captureFetch(() => sseResponse(openAIFrames('OK')));
			await Provider.chat({ messages: [{ role: 'user', content: 'Q' }], surface: 'chat' });
			await Provider.chat({ messages: [{ role: 'user', content: 'Q' }], surface: 'office' });
			await Provider.chat({ messages: [{ role: 'user', content: 'Q' }], surface: 'chat', model: 'explicit' });
			assert.equal(calls[0].body.model, 'deepseek-chat');
			assert.equal(calls[1].body.model, 'deepseek-reasoner');
			assert.equal(calls[2].body.model, 'explicit');
		});

		it("should need no key for a local model", async function () {
			Provider.getAPIKey.resolves('');
			Zotero.Prefs.set('ai.provider', 'ollama');
			Zotero.Prefs.set('ai.baseURL', 'http://localhost:11434/v1');
			Zotero.Prefs.set('ai.model', 'qwen3');
			assert.isTrue(await Provider.isConfigured());
			let calls = captureFetch(sseResponse(openAIFrames('OK')));
			await Provider.chat({ messages: [{ role: 'user', content: 'Q' }] });
			assert.equal(calls[0].url, 'http://localhost:11434/v1/chat/completions');
			assert.notProperty(calls[0].headers, 'Authorization');

			Zotero.Prefs.set('ai.provider', 'openai');
			Zotero.Prefs.set('ai.baseURL', 'https://api.openai.com/v1');
			assert.isFalse(await Provider.isConfigured(), "a hosted provider still needs a key");
		});
	});

	describe("Anthropic adapter", function () {
		beforeEach(function () {
			sinon.stub(Provider, 'getAPIKey').resolves('sk-ant-test');
			Zotero.Prefs.set('ai.provider', 'anthropic');
			Zotero.Prefs.set('ai.baseURL', 'https://api.anthropic.com/v1');
			Zotero.Prefs.set('ai.model', 'claude-opus-5-5');
		});

		function frame(type, data) {
			return `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
		}

		it("should speak the Messages API and stream text deltas", async function () {
			let calls = captureFetch(sseResponse([
				frame('message_start', { message: { id: 'msg_1', type: 'message' } }),
				frame('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '' } }),
				frame('content_block_delta', { index: 0, delta: { type: 'thinking_delta', thinking: 'hmm' } }),
				frame('content_block_stop', { index: 0 }),
				'event: ping\ndata: {"type": "ping"}\n\n',
				frame('content_block_start', { index: 1, content_block: { type: 'text', text: '' } }),
				frame('content_block_delta', { index: 1, delta: { type: 'text_delta', text: '你好，' } }),
				frame('content_block_delta', { index: 1, delta: { type: 'text_delta', text: 'world' } }),
				frame('content_block_stop', { index: 1 }),
				frame('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 3 } }),
				frame('message_stop', {})
			]));
			let tokens = [];
			let text = await Provider.chat({
				messages: [
					{ role: 'system', content: 'Be brief.' },
					{ role: 'user', content: 'First' },
					{ role: 'assistant', content: 'Answer' },
					{ role: 'user', content: 'Second' },
					{
						role: 'user',
						content: [
							{ type: 'text', text: 'and this figure' },
							{ type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }
						]
					}
				],
				temperature: 0.2,
				onToken: t => tokens.push(t)
			});
			assert.equal(text, '你好，world', "thinking deltas must not reach the answer");
			assert.deepEqual(tokens, ['你好，', 'world']);

			let { url, headers, body } = calls[0];
			assert.equal(url, 'https://api.anthropic.com/v1/messages');
			assert.equal(headers['x-api-key'], 'sk-ant-test');
			assert.equal(headers['anthropic-version'], '2023-06-01');
			assert.notProperty(headers, 'Authorization');
			assert.equal(body.model, 'claude-opus-5-5');
			assert.equal(body.system, 'Be brief.');
			assert.isAbove(body.max_tokens, 0, "max_tokens is required");
			assert.isTrue(body.stream);
			assert.notProperty(body, 'temperature', "current Claude models reject sampling params");
			assert.notProperty(body, 'enable_thinking');
			// Roles alternate: the two trailing user turns are merged
			assert.deepEqual(body.messages.map(m => m.role), ['user', 'assistant', 'user']);
			let last = body.messages[2].content;
			assert.deepEqual(last[0], { type: 'text', text: 'Second' });
			assert.deepEqual(last[2], {
				type: 'image',
				source: { type: 'base64', media_type: 'image/png', data: 'AAAA' }
			});
			assert.equal(Provider.lastStats.api, 'anthropic');
			assert.isNumber(Provider.lastStats.ttftMs);
		});

		it("should surface an error event instead of a short answer", async function () {
			captureFetch(sseResponse([
				frame('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Par' } }),
				frame('error', { error: { type: 'overloaded_error', message: 'Overloaded' } })
			]));
			let error;
			try {
				await Provider.chat({ messages: [{ role: 'user', content: 'Q' }] });
			}
			catch (e) {
				error = e;
			}
			assert.ok(error);
			assert.include(error.message, 'Overloaded');
		});

		it("should report an HTTP error with the provider's message", async function () {
			captureFetch(new Response(JSON.stringify({
				type: 'error',
				error: { type: 'authentication_error', message: 'invalid x-api-key' }
			}), { status: 401 }));
			let error;
			try {
				await Provider.chat({ messages: [{ role: 'user', content: 'Q' }] });
			}
			catch (e) {
				error = e;
			}
			assert.equal(error.status, 401);
			assert.include(error.message, 'invalid x-api-key');
		});

		it("should time the test connection", async function () {
			captureFetch(sseResponse([
				frame('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'OK' } })
			]));
			let result = await Provider.testConnection({ model: 'claude-haiku-4-5' });
			assert.equal(result.model, 'claude-haiku-4-5');
			assert.equal(result.text, 'OK');
			assert.isNumber(result.ttftMs);
			assert.isNumber(result.totalMs);
		});
	});

	describe("follow-up context", function () {
		var item, attachment, paper, captured;
		var ZEBRA = 'The zebrafish larvae were imaged under a light-sheet microscope at 4 dpf.';

		before(async function () {
			// A long paper: 260 sections of ordinary prose, one of which is the
			// only place a follow-up's subject appears
			let sections = [];
			for (let i = 1; i <= 260; i++) {
				let body = `Section ${i}. We report measurements of condition ${i} across `
					+ `participants, with controls described in the methods. `.repeat(12);
				if (i === 187) {
					body += ZEBRA;
				}
				sections.push(body);
			}
			paper = sections.join('\n\n');
			item = await createDataObject('item', { title: 'A Long Paper' });
			item.setField('abstractNote', 'We study conditions across many sections.');
			await item.saveTx();
			attachment = await importFileAttachment('test.pdf', { parentID: item.id });
			// The text every context path reads (Ahafrog.SDT is stubbed to fail,
			// so all of them fall back to this)
			Object.defineProperty(attachment, 'attachmentText', {
				configurable: true,
				get: () => Promise.resolve(paper)
			});
		});

		after(async function () {
			delete attachment.attachmentText;
			await item.eraseTx();
		});

		beforeEach(function () {
			captured = [];
			sinon.stub(Ahafrog.SDT, 'getPack').resolves({ ok: false, reason: 'test' });
			sinon.stub(Ahafrog.AI.MainFigures, 'buildContext').resolves({
				registerIn() {},
				// The real buildContext always answers with these
				figures: [],
				assetCatalog: [],
				vision: { parts: [], legend: '', hasFigures: false }
			});
			sinon.stub(Provider, 'chat').callsFake(async ({ messages, surface }) => {
				captured.push({ messages, surface });
				return `An answer [item:${item.key}].`;
			});
			// Planning a database lookup is a model call of its own, which
			// would land in captured ahead of the answer
			sinon.stub(Ahafrog.AI.Connectors, 'consult').resolves([]);
			// The user's dev profile setting -- a budget large enough for the
			// whole paper
			Zotero.Prefs.set('ai.contextBudget', 1000000);
		});

		function size(messages) {
			return messages.reduce((n, m) => n + (typeof m.content === 'string'
				? m.content.length
				: m.content.reduce((k, p) => k + (p.text || '').length, 0)), 0);
		}

		async function twoTurns() {
			let session = new Ahafrog.AI.Chat.Session({ libraryID: item.libraryID, itemIDs: [item.id] });
			sinon.stub(session, 'persist').resolves();
			await session.ask('What do the authors measure?');
			await session.ask('How were the zebrafish imaged?');
			return session;
		}

		it("should not resend the whole paper on a follow-up", async function () {
			let session = await twoTurns();
			let [first, second] = captured.map(c => size(c.messages));
			Zotero.debug(`aiRoutingTest: paper=${paper.length} chars, `
				+ `turn1=${first} chars, turn2=${second} chars (bounded policy)`);
			dump(`\n[aiRouting measure] paper=${paper.length} turn1=${first} turn2=${second} (bounded)\n`);

			assert.isBelow(first, Routing.DEFAULT_CHAT_BUDGET * 4 + 8000,
				"the first turn is capped at the chat budget");
			assert.isBelow(second, Routing.DEFAULT_FOLLOW_UP_BUDGET * 4 + 8000,
				"a follow-up is capped at the follow-up budget plus history");
			assert.include(captured[1].messages[0].content, ZEBRA,
				"the passage the follow-up is about is found");
			assert.include(captured[1].messages[0].content, `[item:${item.key}]`,
				"the context stays citable");
			assert.equal(captured[1].surface, 'chat');
			// The citation index still resolves against the follow-up's context
			assert.ok(session.resolveCitation(`item:${item.key}`, 3));
		});

		it("should keep full text every turn available behind the setting", async function () {
			Zotero.Prefs.set('ai.chatFullText', true);
			await twoTurns();
			let [first, second] = captured.map(c => size(c.messages));
			dump(`\n[aiRouting measure] paper=${paper.length} turn1=${first} turn2=${second} (full text every turn)\n`);
			assert.isAbove(second, paper.length, "the whole paper is resent");
		});

		it("should cap the history a chat request carries", async function () {
			Zotero.Prefs.set('ai.chatHistory', 2);
			let session = new Ahafrog.AI.Chat.Session({ libraryID: item.libraryID, itemIDs: [item.id] });
			sinon.stub(session, 'persist').resolves();
			for (let q of ['One?', 'Two?', 'Three?']) {
				await session.ask(q);
			}
			// system + 2 prior + the question
			assert.lengthOf(captured[2].messages, 4);
		});
	});

	describe("lexical retrieval", function () {
		it("should rank CJK text by bigram", function () {
			let terms = Ahafrog.AI.Retrieval._terms('睡眠与创造力 REM sleep');
			assert.include(terms, '睡眠');
			assert.include(terms, '创造');
			assert.include(terms, 'rem');
			assert.notInclude(terms, 'the');
		});
	});

	describe("preferences pane", function () {
		var win;

		afterEach(function () {
			win?.close();
			win = null;
		});

		it("should list every surface with its default mode", async function () {
			sinon.stub(Ahafrog.AI.Coding.Agents, 'detect').resolves([
				{ id: 'claude', name: 'Claude Code', kind: 'cli', path: '/x/claude', version: '2.0.1' }
			]);
			win = await loadPrefPane('ai');
			await win.Zotero_Preferences.AI._routesReady;
			let doc = win.document;
			for (let s of Routing.SURFACES) {
				let mode = doc.getElementById(`ai-route-${s.id}-mode`);
				assert.ok(mode, s.id);
				assert.equal(mode.value, s.mode, s.id);
				assert.equal(doc.getElementById(`ai-route-${s.id}-agent`).disabled, s.mode !== 'agent');
			}
			// Unset prefs must not show as the text "undefined"
			assert.equal(doc.getElementById('ai-chat-budget').value, '');

			let office = doc.getElementById('ai-route-office-mode');
			office.value = 'agent';
			office.dispatchEvent(new win.Event('command'));
			assert.equal(Routing.modeFor('office'), 'agent');
			assert.isFalse(doc.getElementById('ai-route-office-agent').disabled);
		});

		// The model fields are gone: models live in their own catalog now
		// (Ahafrog.AI.Models), and picking a provider still seeds the role
		// prefs with that provider's suggestions
		it("should fill a provider's endpoint and models", async function () {
			sinon.stub(Ahafrog.AI.Coding.Agents, 'detect').resolves([]);
			win = await loadPrefPane('ai');
			let doc = win.document;
			let provider = doc.getElementById('ai-provider');
			provider.value = 'anthropic';
			await win.Zotero_Preferences.AI._selectProvider();
			assert.equal(Zotero.Prefs.get('ai.provider'), 'anthropic');
			assert.equal(Zotero.Prefs.get('ai.baseURL'), 'https://api.anthropic.com/v1');
			assert.equal(Zotero.Prefs.get('ai.model'), 'claude-opus-5-5');
			assert.equal(Zotero.Prefs.get('ai.fastModel'), 'claude-haiku-4-5');
			// A model the user typed is not replaced
			Zotero.Prefs.set('ai.model', 'my-own-model');
			provider.value = 'deepseek';
			await win.Zotero_Preferences.AI._selectProvider();
			assert.equal(Zotero.Prefs.get('ai.model'), 'my-own-model');
			assert.equal(Zotero.Prefs.get('ai.fastModel'), 'deepseek-chat');
			Zotero.Prefs.clear('ai.embeddingModel');
		});

		it("should show the frog with the test result", async function () {
			sinon.stub(Ahafrog.AI.Coding.Agents, 'detect').resolves([]);
			win = await loadPrefPane('ai');
			await win.Zotero_Preferences.AI._routesReady;
			let doc = win.document;
			// Nothing detected: an idle frog waits beside "look again"
			assert.equal(doc.querySelector('#ai-agents-frog .af-frog')?.dataset.mood, 'idle');

			sinon.stub(Provider, 'testConnection').resolves({ model: 'm', ttftMs: 321, totalMs: 400, text: 'OK' });
			await win.Zotero_Preferences.AI._test();
			assert.include(doc.getElementById('ai-test-result').textContent, '321');
			assert.equal(doc.querySelector('#ai-test-frog .af-frog').dataset.mood, 'happy');

			Provider.testConnection.rejects(new Error('The AI endpoint rejected the API key.'));
			await win.Zotero_Preferences.AI._test();
			assert.include(doc.getElementById('ai-test-result').textContent, 'rejected');
			assert.equal(doc.querySelector('#ai-test-frog .af-frog').dataset.mood, 'sad');
		});

		// Design review, not an assertion: AF_SNAPSHOT_DIR=<dir> to write PNGs
		for (let [scheme, value] of [['light', 1], ['dark', 0]]) {
			it(`captures the pane (${scheme})`, async function () {
				let outDir = Services.env.get('AF_SNAPSHOT_DIR');
				if (!outDir) {
					this.skip();
				}
				Zotero.Prefs.set('browser.theme.toolbar-theme', value, true);
				// Dark shows the nothing-installed state (idle frog), light
				// whatever this machine really has
				if (scheme == 'dark') {
					sinon.stub(Ahafrog.AI.Coding.Agents, 'detect').resolves([]);
				}
				try {
					win = await loadPrefPane('ai');
					win.resizeTo(1000, 1300);
					await win.Zotero_Preferences.AI._routesReady;
					sinon.stub(Provider, 'testConnection').resolves({ model: 'qwen-flash', ttftMs: 412, totalMs: 655, text: 'OK' });
					await win.Zotero_Preferences.AI._test();
					await Zotero.Promise.delay(1500);
					let c = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
					c.width = win.innerWidth;
					c.height = win.innerHeight;
					c.getContext('2d').drawWindow(win, 0, 0, c.width, c.height, 'rgb(255,255,255)');
					let bytes = Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), ch => ch.charCodeAt(0));
					await IOUtils.makeDirectory(outDir, { ignoreExisting: true, createAncestors: true });
					await IOUtils.write(PathUtils.join(outDir, `ai-prefs-${scheme}.png`), bytes);
				}
				finally {
					Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
				}
			});
		}
	});
});
