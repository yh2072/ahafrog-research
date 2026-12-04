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

"use strict";

Zotero_Preferences.AI = {
	// Transformations are per-library, and this pane edits the user's own
	// library. Group libraries get theirs from whoever set them up there
	get _libraryID() {
		return Zotero.Libraries.userLibraryID;
	},

	_selectedName: null,

	init: async function () {
		this._provider = document.getElementById('ai-provider');
		this._baseURL = document.getElementById('ai-base-url');
		this._keyField = document.getElementById('ai-api-key');
		this._testResult = document.getElementById('ai-test-result');
		this._list = document.getElementById('ai-transformations-list');
		this._titleField = document.getElementById('ai-transformation-title');
		this._promptField = document.getElementById('ai-transformation-prompt');
		this._revertButton = document.getElementById('ai-transformation-revert');
		this._removeButton = document.getElementById('ai-transformation-remove');

		this._provider.value = Ahafrog.AI.Provider.currentProviderID() || 'custom';
		this._provider.addEventListener('command', () => this._guard(() => this._selectProvider()));
		document.getElementById('ai-get-key')
			.addEventListener('click', () => this._openKeyPage());

		document.getElementById('ai-api-key-save')
			.addEventListener('command', () => this._saveKey());
		document.getElementById('ai-api-key-clear')
			.addEventListener('command', () => this._clearKey());
		document.getElementById('ai-test')
			.addEventListener('command', () => this._test());
		document.getElementById('ai-agents-redetect')
			.addEventListener('command', () => this._renderRoutes({ refresh: true }));

		this._list.addEventListener('select', () => this._loadSelected());
		document.getElementById('ai-transformation-save')
			.addEventListener('command', () => this._guard(() => this._saveTransformation()));
		document.getElementById('ai-transformation-add')
			.addEventListener('command', () => this._guard(() => this._addTransformation()));
		document.getElementById('ai-transformation-remove')
			.addEventListener('command', () => this._guard(() => this._removeTransformation()));
		document.getElementById('ai-transformation-revert')
			.addEventListener('command', () => this._guard(() => this._revertTransformation()));
		document.getElementById('ai-transformations-reset')
			.addEventListener('command', () => this._guard(() => this._resetTransformations()));

		// Prefs with no default in defaults/preferences (by design -- the
		// defaults live in code) can't use the preference attribute, which
		// would show an unset pref as the text "undefined"
		this._bind('ai-chat-budget', 'ai.chatContextBudget', 'int');
		this._bind('ai-chat-full-text', 'ai.chatFullText', 'bool');
		this._initPaperSearch();
		this._initMCP();

		this._updateProviderUI();
		await this._initModels();
		await this._updateKeyPlaceholder();
		// Agent detection runs version probes and takes a moment; the rest of
		// the pane must not wait for it
		this._routesReady = this._renderRoutes().catch(e => Zotero.logError(e));

		await Zotero.SyncedSettings.loadAll(this._libraryID);
		this._renderList();
	},

	uninit: function () {},

	// 找论文's default filters: the same form the dialog shows, saved to the
	// paperSearch.* prefs on every change
	_initPaperSearch: function () {
		let container = document.getElementById('ai-paper-search-filters');
		let form = Ahafrog.PaperSearch.FilterForm.build(document, Ahafrog.PaperSearch.defaultFilters(), {
			onChange: filters => Ahafrog.PaperSearch.saveDefaults(filters)
		});
		container.replaceChildren(form);
		document.getElementById('ai-paper-search-reset').addEventListener('command', () => {
			Ahafrog.PaperSearch.resetDefaults();
			form._psf.set(Ahafrog.PaperSearch.defaultFilters());
		});

		// One key per source, handled like the model key: never read back
		// into the field, a placeholder says one is saved
		for (let source of Ahafrog.PaperSearch.SOURCES) {
			let id = 'ai-paper-search-key-' + source;
			let field = document.getElementById(id);
			let showSaved = async () => {
				field.placeholder = await Ahafrog.PaperSearch.getSourceKey(source)
					? await document.l10n.formatValue('preferences-ai-api-key-set')
					: '';
			};
			let save = async (key) => {
				await Ahafrog.PaperSearch.setSourceKey(source, key);
				field.value = '';
				await showSaved();
			};
			document.getElementById(id + '-save').addEventListener('command', () => {
				if (field.value.trim()) {
					save(field.value).catch(e => Zotero.logError(e));
				}
			});
			document.getElementById(id + '-clear').addEventListener('command', () => {
				save('').catch(e => Zotero.logError(e));
			});
			field.addEventListener('keydown', (event) => {
				if (event.key == 'Enter' && field.value.trim()) {
					save(field.value).catch(e => Zotero.logError(e));
				}
			});
			document.getElementById(id + '-get').addEventListener('click', () => {
				Zotero.launchURL(Ahafrog.PaperSearch.KEY_URLS[source]);
			});
			showSaved().catch(e => Zotero.logError(e));
		}
	},

	// MCP servers: the other direction of the library's own MCP server. A URL
	// and an optional token here, and that server's tools join the built-in
	// databases in the same registry
	_initMCP: function () {
		this._mcpURL = document.getElementById('ai-mcp-url');
		this._mcpToken = document.getElementById('ai-mcp-token');
		this._mcpResult = document.getElementById('ai-mcp-result');
		document.getElementById('ai-mcp-test')
			.addEventListener('command', () => this._testMCP());
		document.getElementById('ai-mcp-add-server')
			.addEventListener('command', () => this._guard(() => this._addMCP()));
		this._mcpURL.addEventListener('keydown', (event) => {
			if (event.key == 'Enter') {
				this._guard(() => this._addMCP());
			}
		});
		// Reaching out to the servers is what tells us which tools they have,
		// so opening this pane is also what warms the registry for the next
		// question
		this._mcpReady = this._renderMCP({ refresh: true })
			.catch(e => Zotero.logError(e));
	},

	/**
	 * One row per server: whether it is on, what it is, what it offers, and
	 * its token -- which, like every other key here, is never read back into
	 * the field.
	 */
	_renderMCP: async function ({ refresh = false } = {}) {
		let MCP = Ahafrog.AI.Connectors.MCP;
		let container = document.getElementById('ai-mcp-servers');
		let html = tag => document.createElementNS('http://www.w3.org/1999/xhtml', tag);
		let servers = MCP.getServers();
		if (!servers.length) {
			let empty = html('div');
			empty.className = 'ai-mcp-empty';
			document.l10n.setAttributes(empty, 'preferences-ai-mcp-none');
			container.replaceChildren(empty);
			return;
		}

		let rows = [];
		for (let server of servers) {
			let enabled = document.createXULElement('checkbox');
			enabled.setAttribute('native', 'true');
			enabled.checked = server.enabled;
			document.l10n.setAttributes(enabled, 'preferences-ai-mcp-use');
			enabled.addEventListener('command', () => {
				MCP.setEnabled(server.id, enabled.checked);
				this._renderMCP({ refresh: enabled.checked }).catch(e => Zotero.logError(e));
			});

			let info = html('div');
			let name = html('div');
			name.className = 'ai-mcp-name';
			name.textContent = server.name;
			let url = html('div');
			url.className = 'ai-mcp-url';
			url.textContent = server.url;
			let status = html('div');
			status.className = 'ai-mcp-status';
			status.dataset.serverId = server.id;
			info.append(name, url, status);
			this._setMCPStatus(status, server, { checking: refresh && server.enabled });

			let token = html('input');
			token.type = 'password';
			token.className = 'ai-mcp-token';
			if (MCP.hasToken(server.id)) {
				document.l10n.formatValue('preferences-ai-api-key-set')
					.then((text) => {
						token.placeholder = text;
					});
			}
			let saveToken = async () => {
				await MCP.setToken(server.id, token.value);
				token.value = '';
				await this._renderMCP({ refresh: true });
			};
			token.addEventListener('keydown', (event) => {
				if (event.key == 'Enter' && token.value.trim()) {
					this._guard(saveToken);
				}
			});
			let save = document.createXULElement('button');
			document.l10n.setAttributes(save, 'preferences-ai-api-key-save');
			save.addEventListener('command', () => {
				if (token.value.trim()) {
					this._guard(saveToken);
				}
			});

			let remove = document.createXULElement('button');
			document.l10n.setAttributes(remove, 'preferences-ai-mcp-remove');
			remove.addEventListener('command', () => this._guard(async () => {
				await MCP.removeServer(server.id);
				await this._renderMCP();
			}));

			let buttons = html('div');
			buttons.className = 'ai-mcp-buttons';
			buttons.append(token, save, remove);
			rows.push(enabled, info, buttons);
		}
		container.replaceChildren(...rows);

		if (!refresh) {
			return;
		}
		await Ahafrog.AI.Connectors.MCP.refresh();
		for (let server of servers) {
			let status = container.querySelector(`.ai-mcp-status[data-server-id="${server.id}"]`);
			if (status) {
				this._setMCPStatus(status, server, {});
			}
		}
	},

	/**
	 * What a server is contributing, in its own words -- tool names come from
	 * the server, so they are set as text, never parsed as markup.
	 */
	_setMCPStatus: function (element, server, { checking }) {
		if (!server.enabled) {
			document.l10n.setAttributes(element, 'preferences-ai-mcp-off');
			return;
		}
		if (checking) {
			document.l10n.setAttributes(element, 'preferences-ai-mcp-checking');
			return;
		}
		let { tools, error } = Ahafrog.AI.Connectors.MCP.statusFor(server.id);
		if (tools.length) {
			document.l10n.setAttributes(element, 'preferences-ai-mcp-tools', {
				count: tools.length,
				names: tools.map(tool => tool.id.split('.').slice(2).join('.')).join(', ')
			});
			delete element.dataset.state;
			return;
		}
		document.l10n.setAttributes(element, 'preferences-ai-mcp-unreachable', {
			reason: error || '-'
		});
		element.dataset.state = 'error';
	},

	/**
	 * Ask the endpoint what it is and what it offers, then close the session.
	 *
	 * A session of its own, and no tool is called: finding out whether a
	 * server works should not also do something on it.
	 */
	_testMCP: async function () {
		let url = this._mcpURL.value.trim();
		if (!url) {
			return;
		}
		this._frog('ai-mcp-frog', 'walk_right');
		this._setMCPResult(await document.l10n.formatValue('preferences-ai-mcp-testing'));
		try {
			let info = await Ahafrog.AI.Connectors.MCP.testConnection({
				url,
				token: this._mcpToken.value.trim()
			});
			this._mcpTested = { url, name: info.name };
			this._setMCPResult(await document.l10n.formatValue('preferences-ai-mcp-test-result', {
				name: info.name || new URL(url).host,
				version: info.protocolVersion,
				count: info.tools.length,
				names: info.tools.join(', ') || '-'
			}), 'ok');
			this._frog('ai-mcp-frog', 'happy', { once: true, then: 'idle' });
		}
		catch (e) {
			Zotero.logError(e);
			this._mcpTested = null;
			this._setMCPResult(e.message, 'error');
			this._frog('ai-mcp-frog', 'sad');
		}
	},

	_addMCP: async function () {
		let url = this._mcpURL.value.trim();
		if (!url) {
			return;
		}
		// A name the server gave us when it was tested beats one made from
		// its host, and is the only thing the test result is kept for
		let name = this._mcpTested && this._mcpTested.url == url
			? this._mcpTested.name
			: '';
		await Ahafrog.AI.Connectors.MCP.addServer({
			url,
			name,
			token: this._mcpToken.value.trim()
		});
		this._mcpURL.value = '';
		this._mcpToken.value = '';
		this._mcpTested = null;
		this._setMCPResult('');
		await this._renderMCP({ refresh: true });
	},

	_setMCPResult: function (text, state) {
		if (!text) {
			this._frog('ai-mcp-frog', null);
		}
		this._mcpResult.textContent = text;
		if (state) {
			this._mcpResult.dataset.state = state;
		}
		else {
			delete this._mcpResult.dataset.state;
		}
	},

	// How many rows the list draws at once. A gateway lists hundreds of
	// models and a richlistbox is not virtualised; the filter is how the user
	// reaches the rest
	_MODEL_ROWS: 200,

	/**
	 * Settings -> AI -> Models: what this provider has, and what each model
	 * is for.
	 *
	 * The list comes from the endpoint when the user asks it to (Fetch) and
	 * from the provider's built-in suggestions until then, and it always says
	 * which of the two it is showing -- a stale hardcoded list presented as
	 * the endpoint's own is the one thing worse than no list.
	 *
	 * Assignments write through to ai.model / ai.fastModel /
	 * ai.embeddingModel, so what is read here is what every surface uses, and
	 * a profile configured before any of this existed opens with its own
	 * models already listed and assigned.
	 */
	_initModels: async function () {
		let Models = Ahafrog.AI.Models;
		this._modelsList = document.getElementById('ai-models-list');
		this._modelsFilter = document.getElementById('ai-models-filter');
		this._modelsMineOnly = document.getElementById('ai-models-mine-only');
		this._modelsStatus = document.getElementById('ai-models-status');
		this._modelNameField = document.getElementById('ai-model-name');
		this._selectedModel = null;

		// The row labels are drawn synchronously for every model in the list,
		// so the role names are fetched once rather than per row. 'other' is
		// not a role a model can hold -- suggestRole() returns it for the
		// rerankers, speech and video models an endpoint also lists
		let named = [...Models.ROLES, 'other'];
		let roleNames = await Promise.all(named.map(
			role => document.l10n.formatValue(`preferences-ai-model-role-short-${role}`)));
		this._roleNames = Object.fromEntries(named.map((role, i) => [role, roleNames[i] || role]));
		this._modelsUnset = await document.l10n.formatValue('preferences-ai-models-unset');
		this._modelsFilter.placeholder
			= await document.l10n.formatValue('preferences-ai-models-filter');
		document.getElementById('ai-model-add-id').placeholder
			= await document.l10n.formatValue('preferences-ai-model-add-placeholder');

		document.getElementById('ai-models-fetch')
			.addEventListener('command', () => this._fetchModels());
		this._modelsFilter.addEventListener('input', () => this._renderModels());
		this._modelsMineOnly.addEventListener('command', () => this._renderModels());
		this._modelsList.addEventListener('select', () => this._loadSelectedModel());

		for (let role of Models.ROLES) {
			let box = document.getElementById(`ai-model-role-${role}`);
			box.addEventListener('command', () => this._guard(() => {
				if (!this._selectedModel) {
					return;
				}
				Models.setRole(this._providerID(), this._selectedModel, role, box.checked);
				this._renderModels();
			}));
		}
		this._modelNameField.addEventListener('change', () => this._guard(() => {
			if (!this._selectedModel) {
				return;
			}
			Models.setLabel(this._providerID(), this._selectedModel, this._modelNameField.value);
			this._renderModels();
		}));

		let addField = document.getElementById('ai-model-add-id');
		let add = () => this._guard(() => {
			let id = addField.value.trim();
			if (!id) {
				return;
			}
			Models.addManual(this._providerID(), id);
			addField.value = '';
			this._selectedModel = id;
			// A model added by hand is one the user means to use, so it has
			// to be reachable in the list even with a filter in the box
			this._modelsFilter.value = '';
			this._modelsMineOnly.checked = false;
			this._renderModels();
		});
		document.getElementById('ai-model-add').addEventListener('command', add);
		addField.addEventListener('keydown', (event) => {
			if (event.key == 'Enter') {
				add();
			}
		});
		document.getElementById('ai-model-remove').addEventListener('command', () => this._guard(() => {
			if (!this._selectedModel) {
				return;
			}
			Models.remove(this._providerID(), this._selectedModel);
			this._selectedModel = null;
			this._renderModels();
		}));

		this._initImageSettings();
		this._renderModels();
	},

	/**
	 * How image requests are sent, shown only once a model holds the Images
	 * use -- three controls for a feature nobody is using yet are three
	 * controls in the way.
	 *
	 * These are one setting each, not one per model: there is one image
	 * model at a time, the same way there is one main model.
	 */
	_initImageSettings: function () {
		let protocol = document.getElementById('ai-image-protocol');
		let size = document.getElementById('ai-image-size');
		let baseURL = document.getElementById('ai-image-base-url');

		protocol.value = Zotero.Prefs.get('ai.imageProtocol') || '';
		size.value = Ahafrog.AI.Images.defaultSize();
		baseURL.value = Zotero.Prefs.get('ai.imageBaseURL') || '';
		baseURL.placeholder = this._baseURL.value || this._preset().baseURL || '';

		protocol.addEventListener('command', () => {
			// Empty means "work it out from the model and the endpoint"
			Zotero.Prefs.set('ai.imageProtocol', protocol.value || '');
		});
		size.addEventListener('command', () => {
			Zotero.Prefs.set('ai.imageSize', size.value);
		});
		baseURL.addEventListener('change', () => {
			Zotero.Prefs.set('ai.imageBaseURL', baseURL.value.trim());
		});
	},

	_updateImageSettings: function (assignments) {
		let box = document.getElementById('ai-image-settings');
		box.hidden = !assignments.image;
		document.getElementById('ai-image-base-url').placeholder
			= this._baseURL.value || this._preset().baseURL || '';
	},

	_providerID: function () {
		return this._provider.value || 'custom';
	},

	/**
	 * Ask the endpoint for its models.
	 *
	 * The endpoint and key come from the fields rather than the prefs, so a
	 * URL the user has typed but not yet committed is the one asked. A
	 * failure says which failure it was and leaves the saved catalog exactly
	 * as it was -- it never falls back to the built-in names, which would
	 * look like a successful fetch of a stale list.
	 */
	_fetchModels: async function () {
		let Models = Ahafrog.AI.Models;
		this._frog('ai-models-frog', 'walk_right');
		document.l10n.setAttributes(this._modelsStatus, 'preferences-ai-models-fetching');
		delete this._modelsStatus.dataset.state;
		try {
			await Models.refresh({
				providerID: this._providerID(),
				baseURL: this._baseURL.value.trim() || undefined
			});
			this._frog('ai-models-frog', 'happy', { once: true, then: 'idle' });
			this._renderModels();
		}
		catch (e) {
			Zotero.logError(e);
			let reasons = {
				'no-endpoint': 'preferences-ai-models-error-no-endpoint',
				'bad-key': 'preferences-ai-models-error-bad-key',
				'not-supported': 'preferences-ai-models-error-not-supported',
				unreachable: 'preferences-ai-models-error-unreachable',
				'rate-limited': 'preferences-ai-models-error-rate-limited',
				'bad-response': 'preferences-ai-models-error-bad-response'
			};
			document.l10n.setAttributes(
				this._modelsStatus,
				reasons[e.reason] || 'preferences-ai-models-error-failed',
				{ detail: e.message || '' }
			);
			this._modelsStatus.dataset.state = 'error';
			this._frog('ai-models-frog', 'sad');
			// The list itself is still worth showing, and still says where
			// its names came from
			this._renderModels({ keepStatus: true });
		}
	},

	/**
	 * Draw the list, the status line and the summary of what is in use.
	 *
	 * Models the user has switched on come first: a fetch brings in whatever
	 * the endpoint lists, and the handful that matter must not end up below
	 * four hundred rows of gateway aliases.
	 */
	_renderModels: function ({ keepStatus = false } = {}) {
		let Models = Ahafrog.AI.Models;
		let catalog = Models.getCatalog(this._providerID());
		this._catalog = catalog;

		if (!keepStatus) {
			delete this._modelsStatus.dataset.state;
			if (catalog.source === 'fetched') {
				document.l10n.setAttributes(this._modelsStatus, 'preferences-ai-models-fetched', {
					count: catalog.models.filter(m => m.listed).length,
					when: catalog.fetchedAt
						? new Date(catalog.fetchedAt).toLocaleString()
						: ''
				});
			}
			else {
				document.l10n.setAttributes(this._modelsStatus, 'preferences-ai-models-builtin', {
					count: catalog.models.length
				});
			}
		}

		let needle = this._modelsFilter.value.trim().toLowerCase();
		let matches = catalog.models.filter((m) => {
			if (this._modelsMineOnly.checked && !m.enabled) {
				return false;
			}
			if (!needle) {
				return true;
			}
			return m.id.toLowerCase().includes(needle)
				|| (m.label || '').toLowerCase().includes(needle);
		});
		// A stable partition rather than a sort: inside each group the
		// endpoint's own order is the most informative one
		let shown = [
			...matches.filter(m => m.enabled),
			...matches.filter(m => !m.enabled)
		];
		let hidden = Math.max(0, shown.length - this._MODEL_ROWS);
		shown = shown.slice(0, this._MODEL_ROWS);

		let rows = shown.map(m => this._modelRow(m));
		if (hidden) {
			let note = document.createXULElement('richlistitem');
			note.disabled = true;
			let label = document.createXULElement('label');
			document.l10n.setAttributes(label, 'preferences-ai-models-more', { count: hidden });
			note.append(label);
			rows.push(note);
		}
		this._modelsList.replaceChildren(...rows);

		let index = shown.findIndex(m => m.id === this._selectedModel);
		this._modelsList.selectedIndex = index;
		this._loadSelectedModel();

		let assignments = Models.assignments();
		let summary = Models.ROLES
			.map(role => `${this._roleNames[role]}: ${assignments[role] || this._modelsUnset}`)
			.join(' · ');
		document.l10n.setAttributes(document.getElementById('ai-models-in-use'),
			'preferences-ai-models-in-use', { summary });
		this._updateImageSettings(assignments);
	},

	_modelRow: function (model) {
		let row = document.createXULElement('richlistitem');
		row.value = model.id;
		row.className = 'ai-models-row';

		let enabled = document.createXULElement('checkbox');
		enabled.setAttribute('native', 'true');
		enabled.checked = model.enabled;
		// Without this the click lands on the row as well, which moves the
		// selection out from under the box the user aimed at
		enabled.addEventListener('click', event => event.stopPropagation());
		enabled.addEventListener('command', () => this._guard(() => {
			Ahafrog.AI.Models.setEnabled(this._providerID(), model.id, enabled.checked);
			this._selectedModel = model.id;
			this._renderModels();
		}));

		let name = document.createXULElement('label');
		name.className = 'ai-models-row-name';
		name.setAttribute('value', model.label || model.id);
		name.setAttribute('crop', 'end');

		let roles = document.createXULElement('label');
		roles.className = 'ai-models-row-roles';
		roles.setAttribute('value', model.roles.map(r => this._roleNames[r]).join(' · '));

		row.append(enabled, name, roles);
		if (!model.listed) {
			row.setAttribute('data-unlisted', 'true');
		}
		return row;
	},

	_loadSelectedModel: function () {
		let id = this._modelsList.selectedItem?.value || null;
		this._selectedModel = id;
		let model = id && this._catalog.models.find(m => m.id === id);

		this._modelNameField.value = model?.label || '';
		this._modelNameField.disabled = !model;
		document.getElementById('ai-model-remove').disabled = !model;
		for (let role of Ahafrog.AI.Models.ROLES) {
			let box = document.getElementById(`ai-model-role-${role}`);
			box.checked = !!model?.roles.includes(role);
			box.disabled = !model;
		}

		let idLine = document.getElementById('ai-models-detail-id');
		idLine.textContent = model ? model.id : '';
		let note = document.getElementById('ai-models-detail-note');
		if (model && !model.listed) {
			// Either added by hand or dropped by the endpoint since the last
			// fetch; either way it still works if the endpoint accepts the id
			document.l10n.setAttributes(note, 'preferences-ai-model-unlisted');
			note.hidden = false;
		}
		else if (model) {
			let suggested = Ahafrog.AI.Models.suggestRole(model.id);
			document.l10n.setAttributes(note, 'preferences-ai-model-suggested', {
				role: this._roleNames[suggested] || suggested
			});
			note.hidden = false;
		}
		else {
			note.hidden = true;
		}
	},

	_bind: function (id, pref, kind) {
		let elem = document.getElementById(id);
		let value = Zotero.Prefs.get(pref);
		if (kind == 'bool') {
			elem.checked = value === true;
			elem.addEventListener('command', () => Zotero.Prefs.set(pref, elem.checked));
			return;
		}
		elem.value = value === undefined ? '' : String(value);
		elem.addEventListener('change', () => {
			let raw = elem.value.trim();
			if (!raw) {
				Zotero.Prefs.clear(pref);
				return;
			}
			if (kind == 'int') {
				let n = parseInt(raw);
				if (Number.isFinite(n) && n > 0) {
					Zotero.Prefs.set(pref, n);
				}
				return;
			}
			Zotero.Prefs.set(pref, raw);
		});
	},

	_preset: function () {
		return Ahafrog.AI.Provider.getPreset(this._provider.value)
			|| Ahafrog.AI.Provider.getPreset('custom');
	},

	/**
	 * Switch provider: point the endpoint at it and suggest its models.
	 *
	 * The role prefs are only rewritten when they are empty or still hold a
	 * suggestion from another provider -- a model the user chose is theirs,
	 * and a provider's catalog carries its own assignments. ai.channel is set
	 * to 'custom' so a stale 'ahafrog' channel (the hosted service, which
	 * does not exist yet) can never win over the choice.
	 */
	_selectProvider: async function () {
		let preset = this._preset();
		let known = new Set(Ahafrog.AI.Provider.PRESETS.flatMap(p => [...p.models, ...p.fastModels]));
		let knownEmbed = new Set(Ahafrog.AI.Provider.PRESETS.map(p => p.embeddingModel).filter(Boolean));
		Zotero.Prefs.set('ai.provider', preset.id);
		Zotero.Prefs.set('ai.channel', 'custom');
		if (preset.baseURL) {
			Zotero.Prefs.set('ai.baseURL', preset.baseURL);
			this._baseURL.value = preset.baseURL;
		}
		let setIfOurs = (pref, value, knownSet) => {
			let current = Zotero.Prefs.get(pref) || '';
			if (!current || knownSet.has(current)) {
				if (value) {
					Zotero.Prefs.set(pref, value);
				}
				else {
					Zotero.Prefs.clear(pref);
				}
			}
		};
		setIfOurs('ai.model', preset.models[0], known);
		setIfOurs('ai.fastModel', preset.fastModels[0], known);
		setIfOurs('ai.embeddingModel', preset.embeddingModel, knownEmbed);
		// Prefs with no default in defaults/preferences (by design -- the
		// defaults live in code) can't use the preference attribute, which
		// would show an unset pref as the text "undefined"
		this._bind('ai-chat-budget', 'ai.chatContextBudget', 'int');
		this._bind('ai-chat-full-text', 'ai.chatFullText', 'bool');

		this._updateProviderUI();
		this._selectedModel = null;
		this._renderModels();
		await this._updateKeyPlaceholder();
		this._setTestResult('');
	},

	_updateProviderUI: function () {
		let preset = this._preset();
		this._baseURL.placeholder = preset.baseURL || 'https://api.example.com/v1';
		document.getElementById('ai-get-key').hidden = !preset.keyURL;
		// A local model takes no key
		this._keyField.disabled = preset.needsKey === false;
	},

	_openKeyPage: function () {
		let url = this._preset().keyURL;
		if (url) {
			Zotero.launchURL(url);
		}
	},

	_updateKeyPlaceholder: async function () {
		// A stored key is never read back into the field -- the point of the
		// keystore is that it isn't casually readable, and a placeholder is
		// enough to say "one is set"
		let has = !!(await Ahafrog.AI.Provider.getAPIKey(this._provider.value));
		this._keyField.placeholder = has
			? await document.l10n.formatValue('preferences-ai-api-key-set')
			: '';
	},

	_saveKey: async function () {
		let key = this._keyField.value.trim();
		if (!key) {
			return;
		}
		// Choosing a provider in the menu is what makes it the current one; a
		// key saved without touching the menu belongs to what the menu shows
		if (!Zotero.Prefs.get('ai.provider')) {
			Zotero.Prefs.set('ai.provider', this._provider.value);
		}
		await Ahafrog.AI.Provider.setAPIKey(key, this._provider.value);
		this._keyField.value = '';
		await this._updateKeyPlaceholder();
		this._setTestResult('');
	},

	_clearKey: async function () {
		await Ahafrog.AI.Provider.setAPIKey('', this._provider.value);
		this._keyField.value = '';
		await this._updateKeyPlaceholder();
		this._setTestResult('');
	},

	/**
	 * Send the smallest possible request to the main model, and to the fast
	 * model when one is set, and report how long the first token took --
	 * that number is what a follow-up question feels like.
	 */
	/**
	 * Put the frog in a slot, or take it out (mood null). Decorative only:
	 * the text beside it says the same thing.
	 */
	_frog: function (slotID, mood, options = {}) {
		let slot = document.getElementById(slotID);
		let Mascot = Ahafrog.AF?.Mascot;
		if (!slot || !Mascot || !mood) {
			slot?.replaceChildren();
			return;
		}
		let frog = slot.firstElementChild;
		if (frog) {
			Mascot.setMood(frog, mood, options);
		}
		else {
			slot.append(Mascot.create(document, mood, { scale: 0.5, ...options }));
		}
	},

	_test: async function () {
		this._frog('ai-test-frog', 'walk_right');
		this._setTestResult(await document.l10n.formatValue('preferences-ai-test-running'));
		let models = [Zotero.Prefs.get('ai.model') || ''];
		let fast = Zotero.Prefs.get('ai.fastModel') || '';
		if (fast && fast !== models[0]) {
			models.push(fast);
		}
		let lines = [];
		try {
			for (let model of models) {
				let r = await Ahafrog.AI.Provider.testConnection({ model: model || undefined });
				lines.push(await document.l10n.formatValue('preferences-ai-test-result', {
					model: r.model,
					ttft: r.ttftMs ?? '-',
					total: r.totalMs ?? '-'
				}));
			}
			this._setTestResult(lines.join('\n'), 'ok');
			this._frog('ai-test-frog', 'happy', { once: true, then: 'idle' });
		}
		catch (e) {
			Zotero.logError(e);
			this._setTestResult([...lines, e.message].join('\n'), 'error');
			this._frog('ai-test-frog', 'sad');
		}
	},

	_setTestResult: function (text, state) {
		if (!text) {
			this._frog('ai-test-frog', null);
		}
		this._testResult.textContent = text;
		if (state) {
			this._testResult.dataset.state = state;
		}
		else {
			delete this._testResult.dataset.state;
		}
	},

	/**
	 * One row per surface: what it is, how it talks to a model, and which
	 * local agent it runs when that is the answer.
	 */
	_renderRoutes: async function ({ refresh = false } = {}) {
		let Routing = Ahafrog.AI.Routing;
		let grid = document.getElementById('ai-routes');
		let status = document.getElementById('ai-agents-status');
		document.l10n.setAttributes(status, 'preferences-ai-agents-detecting');
		this._frog('ai-agents-frog', 'walk_right');

		let agents = [];
		try {
			agents = (await Ahafrog.AI.Coding.Agents.detect({ refresh }))
				.filter(a => a.kind == 'cli');
		}
		catch (e) {
			Zotero.logError(e);
		}
		if (agents.length) {
			document.l10n.setAttributes(status, 'preferences-ai-agents-found', {
				count: agents.length,
				names: agents.map(a => a.name).join(', ')
			});
			this._frog('ai-agents-frog', null);
		}
		else {
			// Nothing found is not an error -- the frog waits with the button
			document.l10n.setAttributes(status, 'preferences-ai-agents-none');
			this._frog('ai-agents-frog', 'idle');
		}

		let html = tag => document.createElementNS('http://www.w3.org/1999/xhtml', tag);
		let head = (l10nID) => {
			let cell = html('div');
			cell.className = 'ai-routes-head';
			document.l10n.setAttributes(cell, l10nID);
			return cell;
		};
		let menulist = (id, entries, value) => {
			let list = document.createXULElement('menulist');
			list.id = id;
			list.setAttribute('native', 'true');
			let popup = document.createXULElement('menupopup');
			for (let { value: v, l10n, label } of entries) {
				let item = document.createXULElement('menuitem');
				item.value = v;
				if (l10n) {
					document.l10n.setAttributes(item, l10n);
				}
				else {
					item.setAttribute('label', label);
				}
				popup.append(item);
			}
			list.append(popup);
			list.value = value;
			return list;
		};

		let cells = [
			head('preferences-ai-routes-col-feature'),
			head('preferences-ai-routes-col-mode'),
			head('preferences-ai-routes-col-agent')
		];
		let agentEntries = [
			{ value: '', l10n: 'preferences-ai-agent-auto' },
			...agents.map(a => ({ value: a.id, label: a.version ? `${a.name} ${a.version}` : a.name })),
			{ value: 'none', l10n: 'preferences-ai-agent-off' }
		];
		for (let surface of Routing.SURFACES) {
			let name = html('div');
			let title = html('span');
			document.l10n.setAttributes(title, `preferences-ai-route-${surface.id}`);
			name.append(title);

			let mode = menulist(`ai-route-${surface.id}-mode`, [
				{ value: 'api', l10n: 'preferences-ai-mode-api' },
				{ value: 'agent', l10n: 'preferences-ai-mode-agent' }
			], Routing.modeFor(surface.id));

			let pick = Routing.agentPref(surface.id);
			// A pick that is no longer installed still shows as itself
			let entries = agentEntries.some(e => e.value === pick)
				? agentEntries
				: [...agentEntries, { value: pick, label: pick }];
			let agent = menulist(`ai-route-${surface.id}-agent`, entries, pick);
			agent.disabled = mode.value !== 'agent';

			mode.addEventListener('command', () => {
				Routing.setMode(surface.id, mode.value);
				agent.disabled = mode.value !== 'agent';
			});
			agent.addEventListener('command', () => {
				Routing.setAgent(surface.id, agent.value);
			});
			cells.push(name, mode, agent);
		}
		grid.replaceChildren(...cells);
	},

	/**
	 * Run a transformation action, showing anything that goes wrong.
	 *
	 * A `command` listener that rejects is swallowed by the event loop, so
	 * without this a failed save looks exactly like a button that does nothing.
	 */
	_guard: async function (fn) {
		try {
			await fn();
		}
		catch (e) {
			Zotero.logError(e);
			Services.prompt.alert(
				window,
				await document.l10n.formatValue('preferences-pane-ai'),
				e.message
			);
		}
	},

	_renderList: function () {
		let transformations = Ahafrog.AI.Transformations.getAll(this._libraryID);
		this._list.replaceChildren();
		for (let transformation of transformations) {
			let row = document.createXULElement('richlistitem');
			row.value = transformation.name;
			let label = document.createXULElement('label');
			label.setAttribute('value', transformation.title);
			row.append(label);
			this._list.append(row);
		}

		let index = transformations.findIndex(t => t.name === this._selectedName);
		this._list.selectedIndex = index === -1 ? 0 : index;
		this._loadSelected();
	},

	_loadSelected: function () {
		let name = this._list.selectedItem?.value;
		this._selectedName = name || null;

		let transformation = name && Ahafrog.AI.Transformations.get(this._libraryID, name);
		this._titleField.value = transformation?.title || '';
		this._promptField.value = transformation?.prompt || '';

		// Reverting only means anything for a built-in the user has edited;
		// there is nothing to revert a custom transformation to
		this._revertButton.disabled = !transformation?.builtIn || !transformation?.edited;
		this._removeButton.disabled = !transformation;
	},

	_saveTransformation: async function () {
		if (!this._selectedName) {
			return;
		}
		await Ahafrog.AI.Transformations.save(this._libraryID, {
			name: this._selectedName,
			title: this._titleField.value.trim(),
			description: Ahafrog.AI.Transformations.get(this._libraryID, this._selectedName)?.description,
			prompt: this._promptField.value
		});
		this._renderList();
	},

	_addTransformation: async function () {
		let title = await document.l10n.formatValue('preferences-ai-transformation-new');
		// A stable internal name, distinct from the title the user can rename
		// freely. Time-based rather than a counter so two devices adding one
		// while offline don't collide on the same name
		let name = `custom-${Date.now().toString(36)}`;
		await Ahafrog.AI.Transformations.save(this._libraryID, {
			name,
			title,
			description: '',
			prompt: ''
		});
		this._selectedName = name;
		this._renderList();
		this._titleField.focus();
		this._titleField.select();
	},

	_removeTransformation: async function () {
		if (!this._selectedName) {
			return;
		}
		let transformation = Ahafrog.AI.Transformations.get(this._libraryID, this._selectedName);
		let confirmed = Services.prompt.confirm(
			window,
			await document.l10n.formatValue('preferences-ai-transformation-remove-title'),
			await document.l10n.formatValue('preferences-ai-transformation-remove-message', {
				title: transformation.title
			})
		);
		if (!confirmed) {
			return;
		}
		await Ahafrog.AI.Transformations.remove(this._libraryID, this._selectedName);
		this._selectedName = null;
		this._renderList();
	},

	_revertTransformation: async function () {
		let builtIn = Ahafrog.AI.Transformations.getBuiltIn(this._selectedName);
		if (!builtIn) {
			return;
		}
		await Ahafrog.AI.Transformations.save(this._libraryID, builtIn);
		this._renderList();
	},

	_resetTransformations: async function () {
		let confirmed = Services.prompt.confirm(
			window,
			await document.l10n.formatValue('preferences-ai-transformations-reset-title'),
			await document.l10n.formatValue('preferences-ai-transformations-reset-message')
		);
		if (!confirmed) {
			return;
		}
		await Ahafrog.AI.Transformations.resetToDefaults(this._libraryID);
		this._selectedName = null;
		this._renderList();
	}
};
