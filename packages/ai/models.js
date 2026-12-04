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
 * Which models a provider has, and what each one is for.
 *
 * Before this, a model was a model name typed into a text field: a provider
 * shipped something new and the user had to spell it right, and an Ollama
 * install's actual models were invisible to the app. This module asks the
 * endpoint (`GET /models`) and keeps the answer as a per-provider catalog the
 * user assigns roles in.
 *
 * The role prefs stay the source of truth for what a request uses --
 * ai.model, ai.fastModel, ai.embeddingModel are read by routing.js,
 * provider.js and drawAI.js exactly as before. This module is the catalog and
 * the assignment UI behind them: every change writes through to those prefs
 * (project()), and a catalog that has never been saved is seeded from them
 * (getCatalog()), so a profile configured before any of this existed opens
 * with its models already assigned and nothing to migrate.
 *
 * Two rules are borrowed from a design that got them right: a newly
 * discovered model arrives switched off, so fetching three hundred of them
 * does not bury the handful you use; and a refresh keeps every name, role and
 * switch the user set, including for a model the endpoint has stopped listing.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.Models = new function () {
	// A role is one job, and one pref. 'fast' is a language role of its own
	// rather than part of 'language' because routing.js really does pick
	// between them: interactive surfaces (Ask, the notebook) take the fast
	// model when one is set, everything else takes the main one
	const ROLE_PREFS = {
		language: 'ai.model',
		fast: 'ai.fastModel',
		embedding: 'ai.embeddingModel',
		image: 'ai.imageModel'
	};

	this.ROLES = Object.keys(ROLE_PREFS);
	this.ROLE_PREFS = ROLE_PREFS;

	// One catalog per provider, so switching provider and back doesn't mean
	// fetching and assigning again
	const CATALOG_PREF_ROOT = 'ai.catalog.';
	// A list of model names is a small response; a minute of waiting for one
	// means something is wrong with the endpoint, not that it is slow
	const DISCOVERY_TIMEOUT_MS = 20000;
	// A gateway can list thousands. Past this the pane is unusable anyway and
	// the pref would be megabytes
	const MAX_MODELS = 2000;

	/**
	 * Discovery that failed in a way the user can act on.
	 *
	 * reason is what to tell them, as one of a small set the pane has a
	 * sentence for -- never a silent fall back to the built-in suggestions,
	 * which would look like a successful fetch of a stale list:
	 *
	 *   no-endpoint   nothing is configured to ask
	 *   bad-key       401/403 -- the key is wrong or lacks permission
	 *   not-supported 404/405/501 -- this endpoint does not list its models
	 *   unreachable   no answer at all: wrong address, offline, blocked
	 *   rate-limited  429
	 *   bad-response  answered, but not with a list of models
	 *   failed        anything else, with the status
	 */
	this.DiscoveryError = function (message, { reason, status, cause } = {}) {
		this.message = message;
		this.reason = reason || 'failed';
		this.status = status;
		this.cause = cause;
		this.stack = new Error().stack;
	};
	this.DiscoveryError.prototype = Object.create(Error.prototype);

	/**
	 * Ask the endpoint what it has.
	 *
	 * @param {Object} [options] - defaults to the configured provider
	 * @param {String} [options.providerID]
	 * @param {String} [options.baseURL]
	 * @param {String} [options.apiKey]
	 * @return {Promise<Object>} { source: 'fetched', models: [{ id, label }],
	 *     fetchedAt } -- throws DiscoveryError rather than returning a list
	 *     it did not get from the endpoint
	 */
	this.discover = async function (options = {}) {
		let { providerID, baseURL, apiKey } = await _endpoint(options);
		let preset = Ahafrog.AI.Provider.getPreset(providerID)
			|| Ahafrog.AI.Provider.getPreset('custom');
		if (!baseURL) {
			throw new this.DiscoveryError(
				'No AI endpoint is configured.', { reason: 'no-endpoint' }
			);
		}

		let headers = preset.api === 'anthropic'
			? { 'x-api-key': apiKey || '', 'anthropic-version': '2023-06-01' }
			: {};
		if (preset.api !== 'anthropic' && apiKey) {
			headers.Authorization = `Bearer ${apiKey}`;
		}

		let xhr;
		try {
			xhr = await Zotero.HTTP.request('GET', `${baseURL}/models`, {
				headers,
				responseType: 'json',
				timeout: DISCOVERY_TIMEOUT_MS,
				// A 404 here is an answer, not a failure to report as one:
				// plenty of OpenAI-compatible hosts never implement /models
				successCodes: false
			});
		}
		catch (e) {
			throw _discoveryError.call(this, e);
		}
		if (xhr.status < 200 || xhr.status >= 300) {
			throw _statusError.call(this, xhr.status, _detail(xhr));
		}

		let models = _parseList(xhr.response !== undefined ? xhr.response : _json(xhr));
		if (!models) {
			throw new this.DiscoveryError(
				'The endpoint answered, but not with a list of models.',
				{ reason: 'bad-response', status: xhr.status }
			);
		}
		return {
			source: 'fetched',
			providerID,
			fetchedAt: Date.now(),
			models: models.slice(0, MAX_MODELS)
		};
	};

	async function _endpoint({ providerID, baseURL, apiKey } = {}) {
		let id = providerID === undefined
			? (Ahafrog.AI.Provider.currentProviderID() || 'custom')
			: providerID;
		let preset = Ahafrog.AI.Provider.getPreset(id) || Ahafrog.AI.Provider.getPreset('custom');
		let url = baseURL === undefined
			? (Zotero.Prefs.get('ai.baseURL') || preset.baseURL || '')
			: baseURL;
		let key = apiKey === undefined ? await Ahafrog.AI.Provider.getAPIKey(id) : apiKey;
		return { providerID: id, baseURL: String(url || '').replace(/\/+$/, ''), apiKey: key };
	}

	function _json(xhr) {
		try {
			return JSON.parse(xhr.responseText);
		}
		catch {
			return null;
		}
	}

	function _detail(xhr) {
		let body = xhr.response !== undefined && xhr.response !== null ? xhr.response : _json(xhr);
		return body?.error?.message || body?.message || body?.error?.code || '';
	}

	/**
	 * The shapes a list of models comes back in.
	 *
	 * OpenAI and everything compatible: { data: [{ id }] }. Anthropic adds
	 * display_name. Ollama's native endpoint (not its /v1 one) says
	 * { models: [{ name }] }, which costs two lines to accept.
	 *
	 * @return {Object[]|null} null when this isn't a list of models at all
	 */
	function _parseList(body) {
		let rows = null;
		if (Array.isArray(body)) {
			rows = body;
		}
		else if (Array.isArray(body?.data)) {
			rows = body.data;
		}
		else if (Array.isArray(body?.models)) {
			rows = body.models;
		}
		if (!rows) {
			return null;
		}
		let seen = new Set();
		let models = [];
		for (let row of rows) {
			let id = typeof row === 'string' ? row : (row?.id || row?.name || row?.model || '');
			id = String(id || '').trim();
			if (!id || seen.has(id)) {
				continue;
			}
			seen.add(id);
			let label = typeof row === 'object' && row
				? String(row.display_name || row.displayName || '').trim()
				: '';
			models.push({ id, label: label && label !== id ? label : '' });
		}
		// An endpoint that answers with an empty list has answered; that is
		// different from one that cannot answer, and the pane says so
		return models;
	}

	function _discoveryError(e) {
		if (e instanceof Zotero.HTTP.TimeoutException) {
			return new this.DiscoveryError(
				"The endpoint didn't answer in time.", { reason: 'unreachable', cause: e }
			);
		}
		// Duck-type UnexpectedStatusException: instanceof can fail across
		// chrome compartment boundaries for constructors hung on Zotero.HTTP
		let status = typeof e?.status === 'number' ? e.status : null;
		if (status !== null && (e.xmlhttp || e.channelStatus !== undefined)) {
			if (status === 0) {
				return new this.DiscoveryError(
					"Couldn't reach the endpoint.", { reason: 'unreachable', status: 0, cause: e }
				);
			}
			let detail = '';
			try {
				let body = JSON.parse(e.xmlhttp.responseText);
				detail = body?.error?.message || body?.message || body?.error?.code || '';
			}
			catch {
				// Non-JSON error body -- the status carries the message
			}
			return _statusError.call(this, status, detail, e);
		}
		return new this.DiscoveryError(
			"Couldn't reach the endpoint.", { reason: 'unreachable', cause: e }
		);
	}

	function _statusError(status, detail, cause) {
		let reason;
		switch (status) {
			case 401:
			case 403:
				reason = 'bad-key';
				break;
			case 404:
			case 405:
			case 501:
				reason = 'not-supported';
				break;
			case 429:
				reason = 'rate-limited';
				break;
			default:
				reason = 'failed';
		}
		return new this.DiscoveryError(
			detail || `The endpoint returned ${status}.`,
			{ reason, status, cause }
		);
	}

	/**
	 * The catalog for a provider: what the pane shows and what project()
	 * writes to the role prefs.
	 *
	 * Never empty when anything is configured. With nothing saved yet it is
	 * built from the preset's suggestions plus whatever the role prefs
	 * already name, so an existing profile opens with its own models listed
	 * and assigned -- the whole backward compatibility story, with no
	 * migration step to get wrong.
	 *
	 * @param {String} [providerID]
	 * @return {Object} { providerID, source: 'fetched'|'builtin', fetchedAt,
	 *     models: [{ id, label, renamed, roles, enabled, listed }] }
	 */
	this.getCatalog = function (providerID) {
		let id = providerID || Ahafrog.AI.Provider.currentProviderID() || 'custom';
		let saved = _readCatalog(id);
		if (saved) {
			return _seed(id, saved);
		}
		return _seed(id, {
			providerID: id,
			source: 'builtin',
			fetchedAt: null,
			models: _builtinModels(id)
		});
	};

	/**
	 * The preset's hardcoded names, which are suggestions and labelled as
	 * such: a provider adds models faster than this list can follow.
	 */
	function _builtinModels(providerID) {
		let preset = Ahafrog.AI.Provider.getPreset(providerID);
		if (!preset) {
			return [];
		}
		let ids = [...preset.models, ...preset.fastModels];
		if (preset.embeddingModel) {
			ids.push(preset.embeddingModel);
		}
		let seen = new Set();
		return ids.filter(mid => mid && !seen.has(mid) && seen.add(mid))
			.map(mid => _entry(mid));
	}

	function _entry(id, props = {}) {
		return {
			id,
			label: '',
			renamed: false,
			roles: [],
			enabled: false,
			listed: true,
			...props
		};
	}

	/**
	 * Make sure the catalog accounts for every model the role prefs name.
	 *
	 * This is what keeps an upgrade invisible: whatever the user typed into
	 * the old text fields is in the list, holding the role it was typed into,
	 * switched on.
	 *
	 * It is also an invariant project() depends on. project() writes the
	 * catalog's assignments to the role prefs, so a role whose pref names a
	 * model the catalog does not list would be written empty on the user's
	 * next click -- their configuration destroyed by a UI that never showed
	 * it. Every non-empty role pref is therefore represented here, whatever
	 * provider it looks like it belongs to. Switching provider is handled
	 * where it belongs, in the pane: _selectProvider rewrites the role prefs
	 * to the new provider's suggestions before this ever runs.
	 */
	function _seed(providerID, catalog) {
		let models = catalog.models.map(m => _entry(m.id, m));
		let byID = new Map(models.map(m => [m.id, m]));
		for (let role of Object.keys(ROLE_PREFS)) {
			let value = String(Zotero.Prefs.get(ROLE_PREFS[role]) || '').trim();
			if (!value) {
				continue;
			}
			let entry = byID.get(value);
			if (!entry) {
				entry = _entry(value, { listed: catalog.source !== 'fetched' });
				models.push(entry);
				byID.set(value, entry);
			}
			if (!entry.roles.includes(role)) {
				entry.roles = [...entry.roles, role];
			}
			entry.enabled = true;
		}
		return { ...catalog, providerID, models };
	}

	function _readCatalog(providerID) {
		let raw = Zotero.Prefs.get(CATALOG_PREF_ROOT + providerID);
		if (!raw) {
			return null;
		}
		let parsed;
		try {
			parsed = JSON.parse(raw);
		}
		catch (e) {
			// A corrupt catalog is not worth refusing to open the pane over;
			// the suggestions and the role prefs are enough to rebuild from
			Zotero.logError(e);
			return null;
		}
		if (!Array.isArray(parsed?.models)) {
			return null;
		}
		return {
			providerID,
			source: parsed.source === 'fetched' ? 'fetched' : 'builtin',
			fetchedAt: Number(parsed.fetchedAt) || null,
			models: parsed.models
				.filter(m => m && typeof m.id === 'string' && m.id)
				.map(m => _entry(m.id, {
					label: typeof m.label === 'string' ? m.label : '',
					renamed: m.renamed === true,
					roles: Array.isArray(m.roles)
						? m.roles.filter(r => Object.hasOwn(ROLE_PREFS, r))
						: [],
					enabled: m.enabled === true,
					listed: m.listed !== false
				}))
		};
	}

	this.saveCatalog = function (catalog) {
		let id = catalog.providerID;
		if (!id) {
			throw new Error('A catalog is saved per provider and needs a providerID');
		}
		Zotero.Prefs.set(CATALOG_PREF_ROOT + id, JSON.stringify({
			source: catalog.source === 'fetched' ? 'fetched' : 'builtin',
			fetchedAt: catalog.fetchedAt || null,
			models: catalog.models.map(m => ({
				id: m.id,
				label: m.label || '',
				renamed: !!m.renamed,
				roles: m.roles || [],
				enabled: !!m.enabled,
				listed: m.listed !== false
			}))
		}));
	};

	this.clearCatalog = function (providerID) {
		Zotero.Prefs.clear(CATALOG_PREF_ROOT + providerID);
	};

	/**
	 * Fold a freshly fetched list into what the user has already set up.
	 *
	 * Everything the user decided survives: the name they gave a model, its
	 * roles, whether it is on. A model the endpoint has stopped listing
	 * survives too, marked listed:false -- a gateway dropping an alias for a
	 * week should not silently unassign the model the user runs everything
	 * on. Only Remove takes one out. Anything genuinely new arrives off, with
	 * no roles, so fetching a gateway's six hundred models costs the user
	 * nothing but a longer list.
	 *
	 * @param {Object} saved - a catalog (from getCatalog)
	 * @param {Object} fetched - a discover() result
	 * @return {Object} the merged catalog, not saved
	 */
	this.merge = function (saved, fetched) {
		let previous = new Map((saved?.models || []).map(m => [m.id, m]));
		let models = [];
		let seen = new Set();
		for (let found of fetched.models) {
			let prev = previous.get(found.id);
			models.push(prev
				? {
					...prev,
					// The endpoint's own display name refreshes, unless the
					// user has given the model a name of their own
					label: prev.renamed ? prev.label : (found.label || ''),
					listed: true
				}
				: _entry(found.id, { label: found.label || '' }));
			seen.add(found.id);
		}
		for (let m of saved?.models || []) {
			if (!seen.has(m.id)) {
				models.push({ ...m, listed: false });
			}
		}
		return {
			providerID: fetched.providerID || saved?.providerID,
			source: 'fetched',
			fetchedAt: fetched.fetchedAt || Date.now(),
			models
		};
	};

	/**
	 * Fetch, merge into what is saved, save, and write the roles through.
	 *
	 * @param {Object} [options] - as discover()
	 * @return {Promise<Object>} the saved catalog
	 */
	this.refresh = async function (options = {}) {
		let fetched = await this.discover(options);
		let catalog = this.merge(this.getCatalog(fetched.providerID), fetched);
		this.saveCatalog(catalog);
		this.project(catalog);
		return catalog;
	};

	/**
	 * Write the assignments to the prefs every consumer already reads.
	 *
	 * One model per role, because one pref holds one name. A role no model
	 * holds is written empty rather than cleared: ai.model and
	 * ai.embeddingModel have defaults in defaults/preferences, so clearing
	 * them restores those defaults -- and then getCatalog() would seed the
	 * default straight back in and the user would watch their untick put a
	 * different model in the slot. Every reader of these prefs already falls
	 * back (`Zotero.Prefs.get('ai.model') || DEFAULT_MODEL`), so an empty
	 * value and a cleared one behave the same at request time.
	 */
	this.project = function (catalog) {
		for (let role of Object.keys(ROLE_PREFS)) {
			let holder = catalog.models.find(m => m.enabled && (m.roles || []).includes(role));
			Zotero.Prefs.set(ROLE_PREFS[role], holder ? holder.id : '');
		}
	};

	/** The model each role currently resolves to, read back from the prefs. */
	this.assignments = function () {
		let out = {};
		for (let role of Object.keys(ROLE_PREFS)) {
			out[role] = String(Zotero.Prefs.get(ROLE_PREFS[role]) || '');
		}
		return out;
	};

	/**
	 * Give a model a role, or take it away.
	 *
	 * Giving takes the role off whoever held it (one pref, one name) and
	 * switches the model on: a role on a switched-off model would be an
	 * assignment with no effect, which is worse than no assignment at all.
	 *
	 * @return {Object} the saved catalog
	 */
	this.setRole = function (providerID, modelID, role, on) {
		if (!Object.hasOwn(ROLE_PREFS, role)) {
			throw new Error(`Unknown model role '${role}'`);
		}
		return _update.call(this, providerID, (models) => {
			for (let m of models) {
				if (m.id === modelID) {
					m.roles = on
						? [...new Set([...m.roles, role])]
						: m.roles.filter(r => r !== role);
					if (on) {
						m.enabled = true;
					}
				}
				else if (on) {
					m.roles = m.roles.filter(r => r !== role);
				}
			}
		});
	};

	/**
	 * Switch a model on or off. Switching off drops its roles too, so the
	 * list never shows an assignment that isn't in force.
	 */
	this.setEnabled = function (providerID, modelID, enabled) {
		return _update.call(this, providerID, (models) => {
			let m = models.find(x => x.id === modelID);
			if (!m) {
				return;
			}
			m.enabled = !!enabled;
			if (!enabled) {
				m.roles = [];
			}
		});
	};

	/** Rename a model for display. An empty name goes back to the endpoint's. */
	this.setLabel = function (providerID, modelID, label) {
		return _update.call(this, providerID, (models) => {
			let m = models.find(x => x.id === modelID);
			if (m) {
				m.label = String(label || '').trim();
				m.renamed = !!m.label;
			}
		});
	};

	/**
	 * Add a model by name.
	 *
	 * Discovery is optional by necessity: an endpoint is allowed not to list
	 * its models, and a gateway alias may not appear in any list. The name is
	 * sent exactly as given.
	 */
	this.addManual = function (providerID, modelID) {
		let id = String(modelID || '').trim();
		if (!id) {
			throw new Error('A model needs a name');
		}
		return _update.call(this, providerID, (models) => {
			if (!models.some(m => m.id === id)) {
				models.push(_entry(id, { listed: false }));
			}
		});
	};

	this.remove = function (providerID, modelID) {
		return _update.call(this, providerID, (models) => {
			let i = models.findIndex(m => m.id === modelID);
			if (i !== -1) {
				models.splice(i, 1);
			}
		});
	};

	function _update(providerID, fn) {
		let id = providerID || Ahafrog.AI.Provider.currentProviderID() || 'custom';
		let catalog = this.getCatalog(id);
		fn(catalog.models);
		this.saveCatalog(catalog);
		this.project(catalog);
		return catalog;
	}

	/**
	 * What a model name looks like it is for, by its name alone.
	 *
	 * A hint for grouping a long list, never an assignment: a name is not a
	 * capability, and the endpoint is the only authority on what a model can
	 * do. Deliberately conservative -- an unrecognised name is language,
	 * which is what almost everything on these endpoints is.
	 *
	 * @return {String} a role name
	 */
	this.suggestRole = function (modelID) {
		let id = String(modelID || '').toLowerCase();
		if (/embed|bge|gte-|e5-|text-embedding|m3e|jina-clip/.test(id)) {
			return 'embedding';
		}
		if (/image|dall-?e|imagen|seedream|flux|stable-?diffusion|\bsd3\b|kolors|wanx|qwen-vl-plus-latest-image/.test(id)) {
			return 'image';
		}
		if (/rerank|whisper|tts|speech|audio|moderation|video|veo|sora|seedance|kling/.test(id)) {
			// Real models the endpoint lists, with no role here yet; grouping
			// them away from the language models is the whole point
			return 'other';
		}
		return 'language';
	};
};
