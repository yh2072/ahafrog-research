"use strict";

// Settings -> AI -> Models, through the pane itself: Fetch really does list
// what the endpoint reports, ticking a use really does reach the pref the rest
// of the app reads, and a failed fetch says what failed.
describe("Settings -> AI -> Models", function () {
	this.timeout(60000);
	var PREFS = [
		'ai.provider', 'ai.baseURL', 'ai.model', 'ai.fastModel',
		'ai.embeddingModel', 'ai.imageModel', 'ai.channel'
	];

	function clearPrefs() {
		for (let p of PREFS) {
			Zotero.Prefs.clear(p);
		}
		for (let id of ['openai', 'ollama', 'custom']) {
			Ahafrog.AI.Models.clearCatalog(id);
		}
	}

	beforeEach(clearPrefs);
	afterEach(function () {
		sinon.restore();
		clearPrefs();
	});

	function serve(body, { status = 200 } = {}) {
		sinon.stub(Zotero.HTTP, 'request').callsFake(async () => {
			return { status, response: body, responseText: JSON.stringify(body) };
		});
	}

	/**
	 * Open the pane and hand back its AI section.
	 *
	 * Every caller closes the window in the same turn: a live app window left
	 * on screen during a test run is indistinguishable from the real one.
	 */
	async function openPane() {
		let win = await loadWindow('chrome://zotero/content/preferences/preferences.xhtml', {
			pane: 'zotero-prefpane-ai'
		});
		await win.Zotero_Preferences.waitForFirstPaneLoad();
		return win;
	}

	function rowIDs(win) {
		return [...win.document.getElementById('ai-models-list').children]
			.map(row => row.value)
			.filter(Boolean);
	}

	it("lists what the endpoint reports, and leaves it all switched off", async function () {
		Zotero.Prefs.set('ai.provider', 'ollama');
		Zotero.Prefs.set('ai.baseURL', 'http://localhost:11434/v1');
		serve({ models: [{ name: 'qwen3:8b' }, { name: 'llama3.2:latest' }, { name: 'nomic-embed-text' }] });

		let win = await openPane();
		try {
			await win.Zotero_Preferences.AI._fetchModels();
			assert.includeMembers(rowIDs(win), ['qwen3:8b', 'llama3.2:latest', 'nomic-embed-text']);
			let catalog = Ahafrog.AI.Models.getCatalog('ollama');
			assert.equal(catalog.source, 'fetched');
			// Only what the endpoint listed: the pref defaults in
			// defaults/preferences are themselves real assignments, and the
			// catalog has to show them or the next click would wipe them
			let listed = catalog.models.filter(m => m.listed);
			assert.lengthOf(listed, 3);
			assert.lengthOf(listed.filter(m => m.enabled), 0);
		}
		finally {
			win.close();
		}
	});

	it("puts a model to work once a use is ticked", async function () {
		Zotero.Prefs.set('ai.provider', 'ollama');
		Zotero.Prefs.set('ai.baseURL', 'http://localhost:11434/v1');
		serve({ models: [{ name: 'qwen3:8b' }] });

		let win = await openPane();
		try {
			let AI = win.Zotero_Preferences.AI;
			await AI._fetchModels();

			// What clicking the row and ticking "Main model" does
			AI._selectedModel = 'qwen3:8b';
			let box = win.document.getElementById('ai-model-role-language');
			box.checked = true;
			box.dispatchEvent(new win.Event('command'));
			await Zotero.Promise.delay(1);

			assert.equal(Zotero.Prefs.get('ai.model'), 'qwen3:8b');
			assert.equal(Ahafrog.AI.Routing.modelFor('latex'), 'qwen3:8b');
		}
		finally {
			win.close();
		}
	});

	it("says the key was rejected rather than showing a built-in list as the endpoint's", async function () {
		Zotero.Prefs.set('ai.provider', 'openai');
		Zotero.Prefs.set('ai.baseURL', 'https://api.example.org/v1');
		serve({ error: { message: 'Incorrect API key provided' } }, { status: 401 });

		let win = await openPane();
		try {
			await win.Zotero_Preferences.AI._fetchModels();
			let status = win.document.getElementById('ai-models-status');
			assert.equal(status.dataset.state, 'error');
			assert.equal(status.getAttribute('data-l10n-id'), 'preferences-ai-models-error-bad-key');
			assert.equal(Ahafrog.AI.Models.getCatalog('openai').source, 'builtin');
		}
		finally {
			win.close();
		}
	});

	it("says this endpoint has no model list, and takes a name by hand instead", async function () {
		Zotero.Prefs.set('ai.provider', 'custom');
		Zotero.Prefs.set('ai.baseURL', 'https://no-listing.example.org/v1');
		serve({ error: { message: 'Not Found' } }, { status: 404 });

		let win = await openPane();
		try {
			let AI = win.Zotero_Preferences.AI;
			await AI._fetchModels();
			assert.equal(
				win.document.getElementById('ai-models-status').getAttribute('data-l10n-id'),
				'preferences-ai-models-error-not-supported');

			let field = win.document.getElementById('ai-model-add-id');
			field.value = 'house-relay/mystery-model';
			win.document.getElementById('ai-model-add').dispatchEvent(new win.Event('command'));
			await Zotero.Promise.delay(1);
			assert.include(rowIDs(win), 'house-relay/mystery-model');
		}
		finally {
			win.close();
		}
	});

	// An upgraded profile: whatever was typed into the old Main/Fast/Embedding
	// fields is listed and assigned, with nothing for the user to redo
	it("opens with the models an older profile was already using", async function () {
		Zotero.Prefs.set('ai.provider', 'custom');
		Zotero.Prefs.set('ai.baseURL', 'https://my-relay.example.org/v1');
		Zotero.Prefs.set('ai.model', 'legacy-main');
		Zotero.Prefs.set('ai.fastModel', 'legacy-fast');

		let win = await openPane();
		try {
			assert.includeMembers(rowIDs(win), ['legacy-main', 'legacy-fast']);
			let catalog = Ahafrog.AI.Models.getCatalog('custom');
			assert.deepEqual(catalog.models.find(m => m.id === 'legacy-main').roles, ['language']);
			assert.deepEqual(catalog.models.find(m => m.id === 'legacy-fast').roles, ['fast']);
			// And they are still what a request uses
			assert.equal(Ahafrog.AI.Routing.modelFor('chat'), 'legacy-fast');
			assert.equal(Ahafrog.AI.Routing.modelFor('office'), 'legacy-main');
		}
		finally {
			win.close();
		}
	});
});
