"use strict";

// Settings -> AI: the model catalog. Asking an endpoint what it has instead of
// making the user spell a model name, assigning roles to what comes back, and
// never losing those assignments on a refresh.
describe("Ahafrog.AI.Models", function () {
	this.timeout(30000);
	var Models;
	var PREFS = [
		'ai.provider', 'ai.baseURL', 'ai.model', 'ai.fastModel',
		'ai.embeddingModel', 'ai.imageModel', 'ai.channel'
	];
	var PROVIDERS = ['openai', 'anthropic', 'deepseek', 'ollama', 'custom', 'openrouter', 'dashscope'];

	before(function () {
		Models = Ahafrog.AI.Models;
	});

	function clearPrefs() {
		for (let p of PREFS) {
			Zotero.Prefs.clear(p);
		}
		for (let id of PROVIDERS) {
			Models.clearCatalog(id);
		}
	}

	beforeEach(clearPrefs);
	afterEach(function () {
		sinon.restore();
		clearPrefs();
	});

	// Answer Zotero.HTTP.request with a parsed JSON body, as responseType
	// 'json' does, and record what was asked for
	function serve(body, { status = 200 } = {}) {
		let calls = [];
		sinon.stub(Zotero.HTTP, 'request').callsFake(async (method, url, options) => {
			calls.push({ method, url, headers: options?.headers || {} });
			return { status, response: body, responseText: JSON.stringify(body) };
		});
		return calls;
	}

	function statusError(status, body) {
		return new Zotero.HTTP.UnexpectedStatusException(
			{
				status,
				statusText: '',
				responseText: body === undefined ? '' : JSON.stringify(body),
				getAllResponseHeaders: () => ''
			},
			'https://example.org/v1/models',
			`HTTP ${status}`
		);
	}

	function openai() {
		return { providerID: 'openai', baseURL: 'https://api.example.org/v1', apiKey: 'sk-test' };
	}

	describe("discover()", function () {
		it("reads the OpenAI-compatible list and asks the right endpoint", async function () {
			let calls = serve({
				object: 'list',
				data: [{ id: 'gpt-4.1' }, { id: 'gpt-4.1-mini' }, { id: 'text-embedding-3-small' }]
			});
			let result = await Models.discover(openai());
			assert.equal(result.source, 'fetched');
			assert.deepEqual(result.models.map(m => m.id),
				['gpt-4.1', 'gpt-4.1-mini', 'text-embedding-3-small']);
			assert.equal(calls.length, 1);
			assert.equal(calls[0].method, 'GET');
			assert.equal(calls[0].url, 'https://api.example.org/v1/models');
			assert.equal(calls[0].headers.Authorization, 'Bearer sk-test');
		});

		it("keeps Anthropic's display names and sends its own auth header", async function () {
			let calls = serve({
				data: [
					{ id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5' },
					{ id: 'claude-haiku-4-5', display_name: 'claude-haiku-4-5' }
				]
			});
			let result = await Models.discover({
				providerID: 'anthropic',
				baseURL: 'https://api.anthropic.com/v1',
				apiKey: 'sk-ant'
			});
			assert.equal(result.models[0].label, 'Claude Opus 5.5');
			// A display name identical to the id carries nothing
			assert.equal(result.models[1].label, '');
			assert.equal(calls[0].headers['x-api-key'], 'sk-ant');
			assert.isUndefined(calls[0].headers.Authorization);
			assert.ok(calls[0].headers['anthropic-version']);
		});

		it("reads Ollama's own shape, so a local install's real models show up", async function () {
			serve({ models: [{ name: 'qwen3:8b' }, { name: 'nomic-embed-text:latest' }] });
			let result = await Models.discover({
				providerID: 'ollama', baseURL: 'http://localhost:11434/v1', apiKey: ''
			});
			assert.deepEqual(result.models.map(m => m.id), ['qwen3:8b', 'nomic-embed-text:latest']);
		});

		it("sends no key to a local endpoint that has none", async function () {
			let calls = serve({ data: [{ id: 'qwen3' }] });
			await Models.discover({ providerID: 'ollama', baseURL: 'http://localhost:11434/v1', apiKey: '' });
			assert.isUndefined(calls[0].headers.Authorization);
		});

		it("drops duplicates and keeps the endpoint's order", async function () {
			serve({ data: [{ id: 'a' }, { id: 'b' }, { id: 'a' }, { id: '' }, { id: 'c' }] });
			let result = await Models.discover(openai());
			assert.deepEqual(result.models.map(m => m.id), ['a', 'b', 'c']);
		});
	});

	// Each failure says which one it is. Falling back to the hardcoded
	// suggestions here would look exactly like a successful fetch of a stale
	// list, which is the one outcome worth ruling out
	describe("discover() failures", function () {
		it("says the key was rejected on 401", async function () {
			sinon.stub(Zotero.HTTP, 'request')
				.rejects(statusError(401, { error: { message: 'Incorrect API key provided' } }));
			let error = await getPromiseError(Models.discover(openai()));
			assert.instanceOf(error, Models.DiscoveryError);
			assert.equal(error.reason, 'bad-key');
			assert.equal(error.status, 401);
			assert.include(error.message, 'Incorrect API key');
		});

		it("says the endpoint doesn't list models on 404", async function () {
			serve({ error: { message: 'Not Found' } }, { status: 404 });
			let error = await getPromiseError(Models.discover(openai()));
			assert.equal(error.reason, 'not-supported');
			assert.equal(error.status, 404);
		});

		it("says it couldn't connect when nothing answers", async function () {
			sinon.stub(Zotero.HTTP, 'request').rejects(new Error('NS_ERROR_CONNECTION_REFUSED'));
			let error = await getPromiseError(Models.discover({
				providerID: 'ollama', baseURL: 'http://localhost:11434/v1', apiKey: ''
			}));
			assert.equal(error.reason, 'unreachable');
		});

		it("says so when nothing is configured to ask", async function () {
			let error = await getPromiseError(Models.discover({
				providerID: 'custom', baseURL: '', apiKey: ''
			}));
			assert.equal(error.reason, 'no-endpoint');
		});

		it("says so when the answer isn't a list of models", async function () {
			serve({ hello: 'world' });
			let error = await getPromiseError(Models.discover(openai()));
			assert.equal(error.reason, 'bad-response');
		});

		it("doesn't quietly return the built-in suggestions", async function () {
			sinon.stub(Zotero.HTTP, 'request').rejects(statusError(401));
			let error = await getPromiseError(Models.discover(openai()));
			assert.ok(error);
			// Nothing was saved, so the catalog still says where its names
			// come from
			assert.equal(Models.getCatalog('openai').source, 'builtin');
		});
	});

	describe("getCatalog()", function () {
		it("offers the preset's names, switched off, before anything is fetched", function () {
			let catalog = Models.getCatalog('deepseek');
			assert.equal(catalog.source, 'builtin');
			assert.includeMembers(catalog.models.map(m => m.id), ['deepseek-chat', 'deepseek-reasoner']);
			let unassigned = catalog.models.filter(m => !m.roles.length);
			assert.isTrue(unassigned.every(m => !m.enabled));
		});

		// The whole backward-compatibility story: an upgraded profile opens
		// with the models it was already using, already assigned
		it("lists what the role prefs already name, assigned and switched on", function () {
			Zotero.Prefs.set('ai.provider', 'custom');
			Zotero.Prefs.set('ai.baseURL', 'https://my-relay.example.org/v1');
			Zotero.Prefs.set('ai.model', 'my-own-model');
			Zotero.Prefs.set('ai.fastModel', 'my-own-small');
			Zotero.Prefs.set('ai.embeddingModel', 'my-own-embed');

			let catalog = Models.getCatalog('custom');
			let main = catalog.models.find(m => m.id === 'my-own-model');
			assert.ok(main, 'the configured main model is listed');
			assert.deepEqual(main.roles, ['language']);
			assert.isTrue(main.enabled);
			assert.deepEqual(
				catalog.models.find(m => m.id === 'my-own-small').roles, ['fast']);
			assert.deepEqual(
				catalog.models.find(m => m.id === 'my-own-embed').roles, ['embedding']);
		});

		// project() writes the catalog's assignments back to the role prefs,
		// so a configured model the catalog failed to list would be wiped by
		// the user's next click. Whatever provider the name looks like it
		// belongs to, it has to be in the list
		it("never leaves a configured model out, whatever it looks like", function () {
			// A relay serving a model whose name belongs to a different
			// provider's preset is an ordinary setup, not a mistake
			Zotero.Prefs.set('ai.model', 'gpt-4o');
			let catalog = Models.getCatalog('custom');
			let main = catalog.models.find(m => m.id === 'gpt-4o');
			assert.ok(main, 'the configured model is listed');
			assert.deepEqual(main.roles, ['language']);

			// And a click that saves the catalog leaves it in place
			Models.addManual('custom', 'something-else');
			assert.equal(Zotero.Prefs.get('ai.model'), 'gpt-4o');
		});

		it("rebuilds from the prefs when the saved catalog is unreadable", function () {
			Zotero.Prefs.set('ai.catalog.custom', '{not json');
			Zotero.Prefs.set('ai.model', 'still-works');
			let catalog = Models.getCatalog('custom');
			assert.include(catalog.models.map(m => m.id), 'still-works');
		});
	});

	describe("roles", function () {
		function fetched(ids) {
			return {
				providerID: 'openai', source: 'fetched', fetchedAt: Date.now(),
				models: ids.map(id => ({ id, label: '' }))
			};
		}

		it("write through to the prefs every consumer already reads", async function () {
			serve({ data: [{ id: 'gpt-4.1' }, { id: 'gpt-4.1-mini' }, { id: 'text-embedding-3-small' }] });
			await Models.refresh(openai());

			Models.setRole('openai', 'gpt-4.1', 'language', true);
			Models.setRole('openai', 'gpt-4.1-mini', 'fast', true);
			Models.setRole('openai', 'text-embedding-3-small', 'embedding', true);

			assert.equal(Zotero.Prefs.get('ai.model'), 'gpt-4.1');
			assert.equal(Zotero.Prefs.get('ai.fastModel'), 'gpt-4.1-mini');
			assert.equal(Zotero.Prefs.get('ai.embeddingModel'), 'text-embedding-3-small');
			// And so the surfaces resolve to them without knowing this
			// module exists
			assert.equal(Ahafrog.AI.Routing.modelFor('chat'), 'gpt-4.1-mini');
			assert.equal(Ahafrog.AI.Routing.modelFor('latex'), 'gpt-4.1');
		});

		it("give a role to one model at a time", function () {
			Models.addManual('openai', 'first');
			Models.addManual('openai', 'second');
			Models.setRole('openai', 'first', 'language', true);
			let catalog = Models.setRole('openai', 'second', 'language', true);
			assert.deepEqual(catalog.models.find(m => m.id === 'first').roles, []);
			assert.deepEqual(catalog.models.find(m => m.id === 'second').roles, ['language']);
			assert.equal(Zotero.Prefs.get('ai.model'), 'second');
		});

		it("switch a model on with its first role, so an assignment is never inert", function () {
			Models.addManual('openai', 'picked');
			let catalog = Models.setRole('openai', 'picked', 'language', true);
			assert.isTrue(catalog.models.find(m => m.id === 'picked').enabled);
		});

		it("let one model hold several roles", function () {
			Models.addManual('openai', 'does-both');
			Models.setRole('openai', 'does-both', 'language', true);
			Models.setRole('openai', 'does-both', 'fast', true);
			assert.equal(Zotero.Prefs.get('ai.model'), 'does-both');
			assert.equal(Zotero.Prefs.get('ai.fastModel'), 'does-both');
		});

		it("clear the pref when a role is taken away", function () {
			Models.addManual('openai', 'quick');
			Models.setRole('openai', 'quick', 'fast', true);
			assert.equal(Zotero.Prefs.get('ai.fastModel'), 'quick');
			Models.setRole('openai', 'quick', 'fast', false);
			assert.equal(Zotero.Prefs.get('ai.fastModel'), '');
		});

		it("drop a model's roles when it is switched off", function () {
			Models.addManual('openai', 'retired');
			Models.setRole('openai', 'retired', 'language', true);
			assert.equal(Zotero.Prefs.get('ai.model'), 'retired');
			let catalog = Models.setEnabled('openai', 'retired', false);
			assert.deepEqual(catalog.models.find(m => m.id === 'retired').roles, []);
			assert.equal(Zotero.Prefs.get('ai.model'), '');
		});

		// ai.model and ai.embeddingModel have defaults in
		// defaults/preferences, so clearing them would hand the slot back to
		// those defaults -- and the next getCatalog() would seed the default
		// in as the assigned model, which looks like the untick assigning
		// something else
		it("leave an unassigned role empty rather than back at the pref default", function () {
			Models.addManual('openai', 'mine');
			Models.setRole('openai', 'mine', 'language', true);
			Models.setRole('openai', 'mine', 'language', false);
			assert.equal(Zotero.Prefs.get('ai.model'), '');
			assert.notInclude(
				Models.getCatalog('openai').models
					.filter(m => m.roles.includes('language'))
					.map(m => m.id),
				'gpt-4o-mini');
		});

		it("keep an image model in its own slot", function () {
			Models.addManual('openai', 'gpt-image-1');
			Models.setRole('openai', 'gpt-image-1', 'image', true);
			assert.equal(Zotero.Prefs.get('ai.imageModel'), 'gpt-image-1');
			assert.equal(Models.assignments().image, 'gpt-image-1');
		});

		it("refuse a role that means nothing", function () {
			Models.addManual('openai', 'whatever');
			assert.throws(() => Models.setRole('openai', 'whatever', 'telepathy', true));
		});
	});

	describe("refresh()", function () {
		function serveList(ids) {
			return serve({ data: ids.map(id => ({ id })) });
		}

		it("brings new models in switched off, so a long list buries nothing", async function () {
			serveList(Array.from({ length: 60 }, (_, i) => `model-${i}`));
			let catalog = await Models.refresh(openai());
			let listed = catalog.models.filter(m => m.listed);
			assert.lengthOf(listed, 60);
			assert.lengthOf(listed.filter(m => m.enabled), 0);
			assert.lengthOf(listed.filter(m => m.roles.length), 0);
		});

		// The point of the whole exercise: a second Fetch must not cost the
		// user the configuration they did after the first one
		it("keeps the roles, the switch and the name the user set", async function () {
			serveList(['keep-me', 'rename-me', 'ignore-me']);
			await Models.refresh(openai());
			Models.setRole('openai', 'keep-me', 'language', true);
			Models.setLabel('openai', 'rename-me', 'My relay model');
			Models.setEnabled('openai', 'rename-me', true);

			sinon.restore();
			serveList(['keep-me', 'rename-me', 'ignore-me', 'brand-new']);
			let catalog = await Models.refresh(openai());

			let kept = catalog.models.find(m => m.id === 'keep-me');
			assert.deepEqual(kept.roles, ['language']);
			assert.isTrue(kept.enabled);
			assert.equal(Zotero.Prefs.get('ai.model'), 'keep-me');

			let renamed = catalog.models.find(m => m.id === 'rename-me');
			assert.equal(renamed.label, 'My relay model');
			assert.isTrue(renamed.enabled);

			let fresh = catalog.models.find(m => m.id === 'brand-new');
			assert.isFalse(fresh.enabled);
			assert.deepEqual(fresh.roles, []);
		});

		it("keeps a model the endpoint has stopped listing, and says it is gone", async function () {
			serveList(['stays', 'vanishes']);
			await Models.refresh(openai());
			Models.setRole('openai', 'vanishes', 'language', true);

			sinon.restore();
			serveList(['stays']);
			let catalog = await Models.refresh(openai());

			let gone = catalog.models.find(m => m.id === 'vanishes');
			assert.ok(gone, 'a gateway dropping an alias must not unassign the user\'s model');
			assert.isFalse(gone.listed);
			assert.deepEqual(gone.roles, ['language']);
			assert.equal(Zotero.Prefs.get('ai.model'), 'vanishes');
		});

		it("takes the endpoint's display name back when the user hasn't renamed it", async function () {
			serve({ data: [{ id: 'x', display_name: 'Old Name' }] });
			await Models.refresh(openai());
			sinon.restore();
			serve({ data: [{ id: 'x', display_name: 'New Name' }] });
			let catalog = await Models.refresh(openai());
			assert.equal(catalog.models.find(m => m.id === 'x').label, 'New Name');
		});

		it("marks the list as fetched, so the pane can say where the names came from", async function () {
			assert.equal(Models.getCatalog('openai').source, 'builtin');
			serveList(['a']);
			await Models.refresh(openai());
			assert.equal(Models.getCatalog('openai').source, 'fetched');
			assert.ok(Models.getCatalog('openai').fetchedAt);
		});

		it("leaves a failed fetch with the configuration untouched", async function () {
			serveList(['works']);
			await Models.refresh(openai());
			Models.setRole('openai', 'works', 'language', true);

			sinon.restore();
			sinon.stub(Zotero.HTTP, 'request').rejects(statusError(401));
			await getPromiseError(Models.refresh(openai()));

			assert.equal(Zotero.Prefs.get('ai.model'), 'works');
			assert.deepEqual(
				Models.getCatalog('openai').models.find(m => m.id === 'works').roles, ['language']);
		});

		it("keeps each provider's list to itself", async function () {
			serveList(['openai-model']);
			await Models.refresh(openai());
			sinon.restore();
			serveList(['local-model']);
			await Models.refresh({ providerID: 'ollama', baseURL: 'http://localhost:11434/v1', apiKey: '' });

			assert.notInclude(Models.getCatalog('openai').models.map(m => m.id), 'local-model');
			assert.include(Models.getCatalog('ollama').models.map(m => m.id), 'local-model');
		});
	});

	describe("addManual()", function () {
		it("takes a model the endpoint never lists", function () {
			let catalog = Models.addManual('custom', 'some-gateway/alias:v2');
			let added = catalog.models.find(m => m.id === 'some-gateway/alias:v2');
			assert.ok(added);
			assert.isFalse(added.listed);
			assert.isFalse(added.enabled);
		});

		it("adds a name once", function () {
			Models.addManual('custom', 'twice');
			let catalog = Models.addManual('custom', 'twice');
			assert.lengthOf(catalog.models.filter(m => m.id === 'twice'), 1);
		});

		it("refuses an empty name", function () {
			assert.throws(() => Models.addManual('custom', '   '));
		});
	});

	describe("remove()", function () {
		it("takes a model out and releases its roles", function () {
			Models.addManual('custom', 'bye');
			Models.setRole('custom', 'bye', 'language', true);
			assert.equal(Zotero.Prefs.get('ai.model'), 'bye');
			let catalog = Models.remove('custom', 'bye');
			assert.notInclude(catalog.models.map(m => m.id), 'bye');
			assert.equal(Zotero.Prefs.get('ai.model'), '');
		});
	});

	describe("suggestRole()", function () {
		it("groups a long list by what the names look like", function () {
			assert.equal(Models.suggestRole('text-embedding-3-large'), 'embedding');
			assert.equal(Models.suggestRole('bge-m3'), 'embedding');
			assert.equal(Models.suggestRole('gpt-image-1'), 'image');
			assert.equal(Models.suggestRole('flux-1-schnell'), 'image');
			assert.equal(Models.suggestRole('whisper-1'), 'other');
			assert.equal(Models.suggestRole('gpt-4.1'), 'language');
			assert.equal(Models.suggestRole('some-relay/unknown-thing'), 'language');
		});
	});
});
