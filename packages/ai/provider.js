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
 * The one place that talks to a language model.
 *
 * Everything speaks the OpenAI chat-completions shape, which is what the
 * Ahafrog service will expose and what every endpoint a user is likely to point
 * at already speaks, so there is a single request format rather than an adapter
 * per vendor.
 *
 * Two channels: the Ahafrog service, and whatever OpenAI-compatible endpoint the
 * user configures. The service isn't running yet, so AHAFROG_BASE_URL is empty
 * and getConfig() falls through to the user's own settings; when the service
 * exists, filling in that constant is the whole change.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.Provider = new function () {
	// Ahafrog's hosted endpoint. Empty until the service exists -- see the note
	// above getConfig() for what an empty value means
	const AHAFROG_BASE_URL = '';

	const LOGIN_MANAGER_HOST = 'chrome://zotero';
	const LOGIN_MANAGER_REALM = 'Ahafrog AI (encrypted)';

	const DEFAULT_MODEL = 'gpt-4o-mini';
	const DEFAULT_EMBEDDING_MODEL = 'text-embedding-3-small';
	// Long enough for a slow model to produce a first token on a large context.
	// Streaming resets this per chunk, so it bounds silence rather than the
	// whole response
	const REQUEST_TIMEOUT_MS = 120000;
	// DashScope compatible-mode caps at 10 inputs per /embeddings call; OpenAI
	// allows more, but 10 is safe everywhere and keeps payloads small.
	const EMBED_BATCH_SIZE = 10;
	// Stay under common ~8192-token per-row limits for multilingual embedders
	const EMBED_MAX_CHARS = 6000;
	// Anthropic requires max_tokens on every request
	const ANTHROPIC_DEFAULT_MAX_TOKENS = 8192;
	const ANTHROPIC_VERSION = '2023-06-01';

	/**
	 * The providers Settings -> AI offers.
	 *
	 * api: the wire format -- 'openai' (chat/completions) or 'anthropic'
	 * (/v1/messages). Everything except Anthropic speaks the OpenAI shape.
	 * models/fastModels are suggestions, not a whitelist: a provider adds
	 * models faster than this list can follow, so the field stays free text.
	 * thinkingOff: send enable_thinking:false. DashScope's Qwen3 hybrids think
	 * by default and stream the thinking where we do not read it; strict
	 * OpenAI-compatible hosts reject unknown fields, so only hosts known to
	 * accept it get it.
	 */
	this.PRESETS = [
		{
			id: 'openai', api: 'openai', baseURL: 'https://api.openai.com/v1',
			models: ['gpt-4.1', 'gpt-4o'], fastModels: ['gpt-4.1-mini', 'gpt-4o-mini'],
			embeddingModel: 'text-embedding-3-small', keyURL: 'https://platform.openai.com/api-keys'
		},
		{
			id: 'anthropic', api: 'anthropic', baseURL: 'https://api.anthropic.com/v1',
			models: ['claude-opus-5-5', 'claude-sonnet-5-5'], fastModels: ['claude-haiku-4-5', 'claude-sonnet-5-5'],
			embeddingModel: '', keyURL: 'https://console.anthropic.com/settings/keys'
		},
		{
			id: 'deepseek', api: 'openai', baseURL: 'https://api.deepseek.com/v1',
			models: ['deepseek-chat', 'deepseek-reasoner'], fastModels: ['deepseek-chat'],
			embeddingModel: '', keyURL: 'https://platform.deepseek.com/api_keys'
		},
		{
			id: 'dashscope', api: 'openai', baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
			models: ['qwen3.7-plus', 'qwen-max', 'qwen-plus'], fastModels: ['qwen-flash', 'qwen-turbo', 'qwen-plus'],
			embeddingModel: 'text-embedding-v4', thinkingOff: true,
			keyURL: 'https://bailian.console.aliyun.com/?apiKey=1'
		},
		{
			id: 'moonshot', api: 'openai', baseURL: 'https://api.moonshot.cn/v1',
			models: ['kimi-k2-turbo-preview', 'moonshot-v1-128k'], fastModels: ['moonshot-v1-8k', 'kimi-k2-turbo-preview'],
			embeddingModel: '', keyURL: 'https://platform.moonshot.cn/console/api-keys'
		},
		{
			id: 'zhipu', api: 'openai', baseURL: 'https://open.bigmodel.cn/api/paas/v4',
			models: ['glm-4.6', 'glm-4-plus'], fastModels: ['glm-4-flash', 'glm-4-air'],
			embeddingModel: 'embedding-3', keyURL: 'https://open.bigmodel.cn/usercenter/apikeys'
		},
		{
			id: 'openrouter', api: 'openai', baseURL: 'https://openrouter.ai/api/v1',
			models: ['anthropic/claude-sonnet-4.5', 'openai/gpt-4o'], fastModels: ['openai/gpt-4o-mini'],
			// Multilingual, 8k context, about a cent per million tokens. The
			// default text-embedding-3-small is weak across languages, which is
			// what a Chinese question over an English paper is
			embeddingModel: 'baai/bge-m3', keyURL: 'https://openrouter.ai/keys'
		},
		{
			id: 'ollama', api: 'openai', baseURL: 'http://localhost:11434/v1',
			models: ['qwen3', 'llama3.1'], fastModels: ['qwen3', 'llama3.2'],
			embeddingModel: 'nomic-embed-text', needsKey: false, keyURL: ''
		},
		{
			// Anything OpenAI-compatible. Keeps sending enable_thinking:false,
			// which is what every endpoint got before presets existed
			id: 'custom', api: 'openai', baseURL: '', models: [], fastModels: [],
			embeddingModel: '', thinkingOff: true, keyURL: ''
		},
	];

	this.getPreset = function (id) {
		return this.PRESETS.find(p => p.id === id) || null;
	};

	/**
	 * Which preset is in use: the stored pick, else the one whose endpoint the
	 * stored base URL matches (profiles configured before presets existed),
	 * else 'custom' when there is any endpoint at all.
	 *
	 * @return {String} a preset id, or '' when nothing is configured
	 */
	this.currentProviderID = function () {
		let stored = Zotero.Prefs.get('ai.provider');
		if (stored && this.getPreset(stored)) {
			return stored;
		}
		let baseURL = (Zotero.Prefs.get('ai.baseURL') || '').replace(/\/+$/, '');
		if (!baseURL) {
			return '';
		}
		let host;
		try {
			host = new URL(baseURL).host;
		}
		catch {
			return 'custom';
		}
		let match = this.PRESETS.find((p) => {
			if (!p.baseURL) {
				return false;
			}
			try {
				return new URL(p.baseURL).host === host;
			}
			catch {
				return false;
			}
		});
		return match ? match.id : 'custom';
	};

	/**
	 * The last chat request's measurements, for Settings' test button, for
	 * tests, and for anyone asking why an answer was slow.
	 *
	 * { surface, model, api, promptChars, promptTokens, ttftMs, totalMs,
	 *   outputChars }
	 */
	this.lastStats = null;

	// Tests replace the transport here; the real one is the global fetch()
	this._fetchForTest = null;

	/**
	 * A request that failed in a way worth telling the user about.
	 *
	 * Carries the HTTP status so callers can distinguish "your key is wrong"
	 * from "the provider is down" without parsing message text.
	 */
	this.Error = function (message, { status, cause, fatal } = {}) {
		this.message = message;
		this.status = status;
		// Asking again, or asking for less, will not help: a missing or
		// rejected key, an unknown model, a rate limit, no connection
		this.fatal = !!fatal || [401, 402, 403, 404, 429].includes(status);
		this.cause = cause;
		this.stack = new Error().stack;
	};
	this.Error.prototype = Object.create(Error.prototype);

	/**
	 * Read the stored API key.
	 *
	 * Kept out of prefs on purpose: prefs are plaintext on disk, and are visible
	 * to anything that can read the profile. This follows what sync does with
	 * the Zotero API key -- encrypt through the OS keystore (Keychain, DPAPI,
	 * libsecret), then park the ciphertext in the login manager.
	 *
	 * @return {Promise<String>} the key, or '' if none is stored
	 */
	this.getAPIKey = async function (providerID) {
		let id = providerID === undefined ? this.currentProviderID() : providerID;
		// A key saved before keys were per provider is the fallback for every
		// provider, so an existing setup keeps working after the upgrade
		let login = (id && _getLoginInfo(id)) || _getLoginInfo('');
		if (!login) {
			return '';
		}
		try {
			return await Zotero.OSKeyStore.decrypt(login.password);
		}
		catch (e) {
			// A keystore that can't decrypt its own ciphertext means the key is
			// unrecoverable -- report it as absent so the user is asked to
			// re-enter rather than shown a decryption error they can't act on
			Zotero.logError(e);
			return '';
		}
	};

	/**
	 * Store or clear the API key.
	 *
	 * @param {String} apiKey - empty string or null removes the stored key
	 * @return {Promise}
	 */
	this.setAPIKey = async function (apiKey, providerID) {
		let id = providerID === undefined ? this.currentProviderID() : providerID;
		let oldLoginInfo = _getLoginInfo(id || '');

		if (!apiKey) {
			if (oldLoginInfo) {
				Services.logins.removeLogin(oldLoginInfo);
			}
			// The pre-per-provider key stands in for every provider, so
			// clearing one has to clear it too, or the cleared key comes back
			let legacy = id ? _getLoginInfo('') : null;
			if (legacy) {
				Services.logins.removeLogin(legacy);
			}
			return;
		}

		let storedValue;
		try {
			storedValue = await Zotero.OSKeyStore.encrypt(apiKey);
		}
		catch (e) {
			Zotero.OSKeyStore.alertSaveFailed();
			throw e;
		}

		let nsLoginInfo = new Components.Constructor(
			"@mozilla.org/login-manager/loginInfo;1",
			Components.interfaces.nsILoginInfo,
			"init"
		);
		let loginInfo = new nsLoginInfo(
			LOGIN_MANAGER_HOST,
			null,
			LOGIN_MANAGER_REALM,
			_loginUsername(id || ''),
			storedValue,
			'',
			''
		);

		if (oldLoginInfo) {
			Services.logins.modifyLogin(oldLoginInfo, loginInfo);
		}
		else {
			await Services.logins.addLoginAsync(loginInfo);
		}
	};

	// One login per provider, told apart by username, so switching provider
	// and back does not mean typing the key again. '' is the key saved before
	// keys were per provider
	function _loginUsername(providerID) {
		return providerID ? `AI API Key:${providerID}` : 'AI API Key';
	}

	function _getLoginInfo(providerID) {
		let logins;
		try {
			logins = Services.logins.findLogins(LOGIN_MANAGER_HOST, null, LOGIN_MANAGER_REALM);
		}
		catch (e) {
			Zotero.logError(e);
			return null;
		}
		let username = _loginUsername(providerID);
		return logins.find(l => l.username === username) || null;
	}

	/**
	 * Work out which endpoint to use and whether it's usable.
	 *
	 * The Ahafrog service wins when it exists and the user hasn't overridden it.
	 * Since it doesn't exist yet, an install with no configuration reports
	 * ready: false, which is what the UI keys off to send the user to
	 * preferences instead of firing a request that can only fail.
	 *
	 * @return {Promise<Object>} { ready, baseURL, model, apiKey, channel, reason }
	 */
	this.getConfig = async function () {
		let channel = Zotero.Prefs.get('ai.channel') || 'ahafrog';
		let model = Zotero.Prefs.get('ai.model') || DEFAULT_MODEL;

		if (channel === 'ahafrog' && AHAFROG_BASE_URL) {
			return {
				ready: true,
				channel: 'ahafrog',
				baseURL: AHAFROG_BASE_URL,
				model,
				// The service authenticates with the user's Zotero API key
				// rather than a separate one
				apiKey: await Zotero.Sync.Data.Local.getAPIKey()
			};
		}

		let providerID = this.currentProviderID();
		let preset = this.getPreset(providerID) || this.getPreset('custom');
		let baseURL = (Zotero.Prefs.get('ai.baseURL') || preset.baseURL || '').replace(/\/+$/, '');
		let apiKey = await this.getAPIKey(providerID);
		let fastModel = Zotero.Prefs.get('ai.fastModel') || '';
		let common = {
			channel: 'custom',
			provider: providerID || 'custom',
			api: preset.api,
			thinkingOff: !!preset.thinkingOff,
			baseURL,
			model,
			fastModel
		};

		if (!baseURL) {
			return { ready: false, reason: 'no-endpoint', ...common, baseURL: undefined };
		}
		// A model running on this machine (Ollama, LM Studio) takes no key
		if (!apiKey && preset.needsKey !== false && !_isLocalURL(baseURL)) {
			return { ready: false, reason: 'no-key', ...common };
		}
		return { ready: true, ...common, apiKey };
	};

	function _isLocalURL(url) {
		try {
			let host = new URL(url).hostname;
			return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
		}
		catch {
			return false;
		}
	}

	/**
	 * @return {Promise<Boolean>} whether a request would have somewhere to go
	 */
	this.isConfigured = async function () {
		return (await this.getConfig()).ready;
	};

	/**
	 * Send a chat completion.
	 *
	 * Always streamed over fetch() + SSE. Callers that only need the final
	 * string omit onToken; callers that paint tokens as they arrive pass one.
	 * Embeddings stay on a separate non-stream endpoint.
	 *
	 * @param {Object} options
	 * @param {Object[]} options.messages - [{ role, content }]
	 * @param {String} [options.model] - overrides the configured model
	 * @param {Integer} [options.maxTokens]
	 * @param {Number} [options.temperature]
	 * @param {Function} [options.onToken] - called with each text delta
	 * @param {AbortSignal} [options.signal]
	 * @param {String} [options.surface] - which feature is asking (see
	 *     Ahafrog.AI.Routing.SURFACES); interactive surfaces get the fast model
	 *     when one is set. Ignored when options.model is given
	 * @return {Promise<String>} the complete response text
	 */
	this.chat = async function ({ messages, model, maxTokens, temperature, onToken, signal, surface }) {
		let config = await this.getConfig();
		if (!config.ready) {
			throw new this.Error(_configErrorMessage(config.reason), { fatal: true });
		}

		let chosen = model
			|| (surface && Ahafrog.AI.Routing ? Ahafrog.AI.Routing.modelFor(surface) : '')
			|| config.model;
		let stats = {
			surface: surface || '',
			model: chosen,
			api: config.api,
			promptChars: _promptChars(messages),
			promptTokens: 0,
			ttftMs: null,
			totalMs: null,
			outputChars: 0
		};
		stats.promptTokens = Math.ceil(stats.promptChars / 4);
		this.lastStats = stats;

		let request = config.api === 'anthropic'
			? _anthropicRequest(config, { messages, model: chosen, maxTokens })
			: _openAIRequest(config, { messages, model: chosen, maxTokens, temperature });

		let sink = typeof onToken === 'function' ? onToken : () => {};
		let started = Date.now();
		let timed = (delta) => {
			if (stats.ttftMs === null) {
				stats.ttftMs = Date.now() - started;
			}
			sink(delta);
		};
		let finish = (text) => {
			stats.finishReason = request.finishReason || null;
			stats.totalMs = Date.now() - started;
			stats.outputChars = text.length;
			Zotero.debug(`AI.Provider: ${stats.surface || '-'} ${stats.api}/${stats.model} `
				+ `prompt=${stats.promptChars} chars (~${stats.promptTokens} tok) `
				+ `ttft=${stats.ttftMs}ms total=${stats.totalMs}ms out=${stats.outputChars} chars`);
			return text;
		};
		try {
			return finish(await _streamCompletion(config, request, timed, signal));
		}
		catch (e) {
			// Vision-incapable endpoints often 4xx on image_url parts. Drop
			// images once and retry as text so chat still works.
			if (!_looksLikeVisionRejection(e) || !_messagesHaveImages(messages)) {
				throw e;
			}
			Zotero.debug('AI.Provider: vision rejected; retrying without images');
			let stripped = _stripImageParts(messages);
			request = config.api === 'anthropic'
				? _anthropicRequest(config, { messages: stripped, model: chosen, maxTokens })
				: _openAIRequest(config, { messages: stripped, model: chosen, maxTokens, temperature });
			return finish(await _streamCompletion(config, request, timed, signal));
		}
	};

	/**
	 * The smallest request that proves endpoint, key and model work together,
	 * timed. Checking them separately would miss the common failure: a valid
	 * key against a model the account cannot use.
	 *
	 * @param {Object} [options]
	 * @param {String} [options.model]
	 * @return {Promise<Object>} { model, ttftMs, totalMs, text }
	 */
	this.testConnection = async function ({ model } = {}) {
		let text = await this.chat({
			messages: [{ role: 'user', content: 'Reply with the word OK.' }],
			model,
			maxTokens: 16
		});
		let stats = this.lastStats || {};
		return { model: stats.model, ttftMs: stats.ttftMs, totalMs: stats.totalMs, text };
	};

	function _promptChars(messages) {
		let n = 0;
		for (let m of messages || []) {
			if (typeof m.content === 'string') {
				n += m.content.length;
			}
			else if (Array.isArray(m.content)) {
				for (let part of m.content) {
					if (part?.type === 'text') {
						n += (part.text || '').length;
					}
				}
			}
		}
		return n;
	}

	function _openAIRequest(config, { messages, model, maxTokens, temperature }) {
		let body = {
			model,
			messages,
			stream: true
		};
		if (config.thinkingOff) {
			// Qwen3.x hybrid models (e.g. qwen3.7-plus) think by default.
			// Thinking streams into delta.reasoning_content, which we do not
			// surface -- and it burns max_tokens before any answer text.
			// eslint-disable-next-line camelcase -- the wire format's name, not ours
			body.enable_thinking = false;
		}
		if (maxTokens) {
			// eslint-disable-next-line camelcase -- the wire format's name, not ours
			body.max_tokens = maxTokens;
		}
		if (temperature !== undefined) {
			body.temperature = temperature;
		}
		return {
			url: `${config.baseURL}/chat/completions`,
			headers: _headers(config),
			body,
			parse: _parseSSELine
		};
	}

	/**
	 * The same request in Anthropic's Messages shape.
	 *
	 * System messages move to the top-level system field; image_url parts
	 * become image blocks; consecutive turns from one role are merged, since
	 * the API wants user and assistant to alternate. temperature is not sent:
	 * current Claude models reject sampling parameters. thinking is not sent
	 * either -- models that think do it adaptively, and only text deltas are
	 * read, so no reasoning reaches the answer.
	 */
	function _anthropicRequest(config, { messages, model, maxTokens }) {
		let system = [];
		let turns = [];
		for (let m of messages || []) {
			if (m.role === 'system') {
				system.push(typeof m.content === 'string'
					? m.content
					: (m.content || []).filter(p => p?.type === 'text').map(p => p.text).join('\n'));
				continue;
			}
			let role = m.role === 'assistant' ? 'assistant' : 'user';
			let blocks = _anthropicBlocks(m.content);
			if (!blocks.length) {
				continue;
			}
			let last = turns[turns.length - 1];
			if (last && last.role === role) {
				last.content.push(...blocks);
			}
			else {
				turns.push({ role, content: blocks });
			}
		}
		let body = {
			model,
			// eslint-disable-next-line camelcase -- the wire format's name, not ours
			max_tokens: maxTokens || ANTHROPIC_DEFAULT_MAX_TOKENS,
			stream: true,
			messages: turns
		};
		if (system.length) {
			body.system = system.join('\n\n');
		}
		return {
			url: `${config.baseURL}/messages`,
			headers: {
				'Content-Type': 'application/json',
				'x-api-key': config.apiKey || '',
				'anthropic-version': ANTHROPIC_VERSION
			},
			body,
			parse: _parseAnthropicSSELine
		};
	}

	function _anthropicBlocks(content) {
		if (typeof content === 'string') {
			return content ? [{ type: 'text', text: content }] : [];
		}
		let blocks = [];
		for (let part of content || []) {
			if (part?.type === 'text' && part.text) {
				blocks.push({ type: 'text', text: part.text });
			}
			else if (part?.type === 'image_url') {
				let url = part.image_url?.url || '';
				let m = /^data:([^;,]+);base64,(.*)$/s.exec(url);
				blocks.push(m
					// eslint-disable-next-line camelcase -- the wire format's name, not ours
					? { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } }
					: { type: 'image', source: { type: 'url', url } });
			}
		}
		return blocks;
	}

	/**
	 * Text from one Anthropic SSE line. Only text deltas count; thinking
	 * deltas, pings and lifecycle events are skipped. An error event mid-stream
	 * (overloaded, for one) is thrown, not swallowed into a short answer.
	 */
	function _parseAnthropicSSELine(line, request) {
		line = line.trim();
		if (!line.startsWith('data:')) {
			return null;
		}
		let payload = line.slice(5).trim();
		if (!payload) {
			return null;
		}
		let event;
		try {
			event = JSON.parse(payload);
		}
		catch {
			Zotero.debug(`AI: skipping unparseable SSE payload: ${payload}`, 2);
			return null;
		}
		if (event.type === 'error') {
			throw new Ahafrog.AI.Provider.Error(
				_statusMessage(event.error?.type === 'overloaded_error' ? 529 : 500,
					event.error?.message || '')
			);
		}
		if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
			return event.delta.text || null;
		}
		if (event.type === 'message_delta' && event.delta?.stop_reason && request) {
			// Said the same way as the other API, so callers check one word
			request.finishReason = event.delta.stop_reason == 'max_tokens'
				? 'length'
				: event.delta.stop_reason;
		}
		return null;
	}

	/**
	 * The embedding model requests are actually sent with.
	 *
	 * Usually ai.embeddingModel. OpenRouter is the exception: every id it serves
	 * is `vendor/model`, and the default here, `text-embedding-3-small`, is not
	 * one -- it is rejected, so every vector request failed and retrieval
	 * silently fell back to whatever did not need vectors. A bare name on
	 * OpenRouter therefore means the OpenAI model of that name.
	 *
	 * Also the key an index is cached under, so an index built with one model is
	 * never searched with another.
	 *
	 * @return {String}
	 */
	this.embeddingModel = function () {
		let model = (Zotero.Prefs.get('ai.embeddingModel') || DEFAULT_EMBEDDING_MODEL).trim();
		let base = String(Zotero.Prefs.get('ai.baseURL') || '');
		let onOpenRouter = Zotero.Prefs.get('ai.provider') === 'openrouter'
			|| /(^|\/\/|\.)openrouter\.ai(\/|$)/i.test(base);
		if (onOpenRouter && !model.includes('/')) {
			return 'openai/' + model;
		}
		return model;
	};

	/**
	 * Embed a batch of texts.
	 *
	 * Batched rather than one call per chunk: a paper produces hundreds of
	 * chunks, and the per-request overhead would dominate. The embedding model is
	 * configured separately from the chat model -- they are different models even
	 * at the same provider, and pointing one at the other's endpoint fails in a
	 * way that is hard to read.
	 *
	 * @param {String[]} texts
	 * @param {Object} [options]
	 * @param {AbortSignal} [options.signal]
	 * @return {Promise<Float32Array[]>} one vector per input, in order
	 */
	this.embed = async function (texts, { signal } = {}) {
		let config = await this.getConfig();
		if (!config.ready) {
			throw new this.Error(_configErrorMessage(config.reason));
		}

		if (config.api === 'anthropic') {
			// Retrieval over a whole library needs vectors; chat about a paper
			// does not (it picks passages locally), so this only bites the
			// library-wide paths
			throw new Ahafrog.AI.Provider.Error(
				"Anthropic has no embeddings endpoint. Library-wide search needs an "
					+ "OpenAI-compatible provider with an embedding model in Settings → AI."
			);
		}
		let model = this.embeddingModel();
		let prepared = (texts || []).map((t) => {
			let s = String(t || '');
			return s.length > EMBED_MAX_CHARS ? s.slice(0, EMBED_MAX_CHARS) : s;
		});
		let ordered = new Array(prepared.length);
		for (let i = 0; i < prepared.length; i += EMBED_BATCH_SIZE) {
			let batch = prepared.slice(i, i + EMBED_BATCH_SIZE);
			let xhr;
			try {
				xhr = await Zotero.HTTP.request('POST', `${config.baseURL}/embeddings`, {
					headers: _headers(config),
					body: JSON.stringify({ model, input: batch }),
					responseType: 'json',
					timeout: REQUEST_TIMEOUT_MS,
					cancellerReceiver: signal
						? canceller => signal.addEventListener('abort', canceller, { once: true })
						: undefined
				});
			}
			catch (e) {
				throw _translateError(e);
			}

			let data = xhr.response?.data;
			if (!Array.isArray(data) || data.length !== batch.length) {
				throw new Ahafrog.AI.Provider.Error(
					"The embedding endpoint returned a response in an unexpected format."
				);
			}
			// Providers are not required to return the batch in order; map onto
			// the global offset for this sub-batch
			for (let entry of data) {
				let localIdx = entry.index ?? data.indexOf(entry);
				ordered[i + localIdx] = Float32Array.from(entry.embedding);
			}
		}
		return ordered;
	};

	function _configErrorMessage(reason) {
		switch (reason) {
			case 'no-endpoint':
				return "No AI endpoint is configured. Set one in Settings → AI.";
			case 'no-key':
				return "No API key is set for the configured AI endpoint. Add one in Settings → AI.";
			default:
				return "AI is not configured.";
		}
	}

	function _headers(config) {
		let headers = { 'Content-Type': 'application/json' };
		if (config.apiKey) {
			headers.Authorization = `Bearer ${config.apiKey}`;
		}
		return headers;
	}

	/**
	 * Streamed chat completion over fetch() + SSE.
	 *
	 * Zotero.HTTP.request is built on XMLHttpRequest, which only hands back a
	 * body once it is complete, so streaming has to go around it. This follows
	 * Zotero.HTTP.download(), which reaches for fetch() and a ReadableStream for
	 * the same reason. All chat completions use this path -- including callers
	 * that ignore onToken -- so proxies that abort large buffered XHR bodies do
	 * not break Studio / Ask / prefs tests.
	 */
	async function _streamCompletion(config, request, onToken, signal) {
		let response;
		let timeoutId = null;
		let timeoutController = new AbortController();
		timeoutId = setTimeout(
			() => timeoutController.abort(),
			REQUEST_TIMEOUT_MS
		);
		let fetchSignal = signal && typeof AbortSignal.any === 'function'
			? AbortSignal.any([signal, timeoutController.signal])
			: (signal || timeoutController.signal);

		try {
			let send = Ahafrog.AI.Provider._fetchForTest || fetch;
			response = await send(request.url, {
				method: 'POST',
				headers: request.headers,
				body: JSON.stringify(request.body),
				signal: fetchSignal
			});
		}
		catch (e) {
			if (e.name === 'AbortError') {
				if (signal?.aborted) {
					throw e;
				}
				throw new Zotero.HTTP.TimeoutException(REQUEST_TIMEOUT_MS);
			}
			throw new Ahafrog.AI.Provider.Error(
				"Couldn't reach the AI endpoint. Check the address in Settings → AI and your network connection.",
				{ cause: e }
			);
		}
		finally {
			// Drop the connect timeout once headers arrive. Generation can run
			// for minutes; killing a healthy stream mid-body is worse than
			// waiting. Callers still cancel via signal.
			clearTimeout(timeoutId);
		}

		if (!response.ok) {
			// Errors arrive as a normal JSON body even on a streaming request
			let detail = '';
			try {
				let json = await response.json();
				detail = json?.error?.message || '';
			}
			catch {
				// A provider that returns HTML for an error has nothing useful
				// to extract; the status alone carries the message
			}
			throw new Ahafrog.AI.Provider.Error(
				_statusMessage(response.status, detail),
				{ status: response.status }
			);
		}

		let reader = response.body.getReader();
		let decoder = new TextDecoder();
		let buffer = '';
		let text = '';

		while (true) {
			let { done, value } = await reader.read();
			if (done) {
				break;
			}
			// A chunk can split an SSE line anywhere, including mid-UTF-8, so
			// the decoder streams and the tail of the buffer is held back until
			// a newline proves it complete
			buffer += decoder.decode(value, { stream: true });

			let lines = buffer.split('\n');
			buffer = lines.pop();

			for (let line of lines) {
				let delta = request.parse(line, request);
				if (delta) {
					text += delta;
					onToken(delta);
				}
			}
		}
		// A last frame with no trailing newline is still a frame
		let tail = request.parse(buffer + decoder.decode(), request);
		if (tail) {
			text += tail;
			onToken(tail);
		}

		if (!text) {
			throw new Ahafrog.AI.Provider.Error(
				"The AI endpoint returned an empty streamed response. Check the "
					+ "model name in Settings → AI and try again."
			);
		}
		return text;
	}

	/**
	 * Pull the text delta out of one SSE line.
	 *
	 * @return {String|null} null for anything that isn't a content delta --
	 *     blank lines, comments, the [DONE] sentinel, and the role-only first
	 *     chunk providers send before any text
	 */
	function _parseSSELine(line, request) {
		line = line.trim();
		if (!line.startsWith('data:')) {
			return null;
		}
		let payload = line.slice(5).trim();
		if (!payload || payload === '[DONE]') {
			return null;
		}
		try {
			let choice = JSON.parse(payload).choices?.[0];
			// Why the answer ended: 'length' is a cut-off, which a long
			// document has to say rather than end mid-sentence in silence
			if (choice?.finish_reason && request) {
				request.finishReason = choice.finish_reason;
			}
			return choice?.delta?.content || null;
		}
		catch {
			// Don't fail a long answer over one malformed frame
			Zotero.debug(`AI: skipping unparseable SSE payload: ${payload}`, 2);
			return null;
		}
	}

	function _translateError(e) {
		if (e.name === 'AbortError' || e instanceof Zotero.HTTP.CancelledException) {
			return e;
		}
		// Duck-type UnexpectedStatusException -- instanceof can fail across
		// chrome compartment boundaries for constructors hung on Zotero.HTTP.
		let status = typeof e?.status === 'number' ? e.status : null;
		if (status !== null && (e.xmlhttp || e.channelStatus !== undefined)) {
			if (status === 0) {
				let aborted = e.channelStatus === 2152398850; // NS_BINDING_ABORTED
				return new Ahafrog.AI.Provider.Error(
					aborted
						? "The connection to the AI endpoint was interrupted. Try again; if it keeps happening, check VPN/proxy software that may intercept this app."
						: "Couldn't reach the AI endpoint. Check the address in Settings → AI and your network connection.",
					{ status: 0, cause: e, fatal: true }
				);
			}
			let detail = '';
			try {
				let body = JSON.parse(e.xmlhttp.responseText);
				// OpenAI: { error: { message } }; DashScope often: { message } / { code, message }
				detail = body?.error?.message || body?.message || body?.error?.code || '';
			}
			catch {
				// Non-JSON error body -- fall back to the status message
			}
			return new Ahafrog.AI.Provider.Error(_statusMessage(status, detail), { status, cause: e });
		}
		return new Ahafrog.AI.Provider.Error(
			"Couldn't reach the AI endpoint. Check the address in Settings → AI and your network connection.",
			{ cause: e, fatal: true }
		);
	}

	/**
	 * Turn a status code into something the user can act on.
	 *
	 * The provider's own message is appended where there is one -- it usually
	 * names the actual problem (an unknown model, a context overflow) more
	 * precisely than the status does.
	 */
	function _statusMessage(status, detail) {
		let base;
		switch (status) {
			case 401:
			case 403:
				base = "The AI endpoint rejected the API key. Check it in Settings → AI.";
				break;
			case 404:
				base = "The AI endpoint or model wasn't found. Check the address and model name in Settings → AI.";
				break;
			case 429:
				base = "The AI endpoint is rate-limiting requests. Wait a moment and try again.";
				break;
			default:
				base = status >= 500
					? "The AI endpoint reported an error. This is usually temporary."
					: `The AI endpoint returned an error (${status}).`;
		}
		return detail ? `${base}\n\n${detail}` : base;
	}

	function _messagesHaveImages(messages) {
		return (messages || []).some(m => Array.isArray(m.content)
			&& m.content.some(p => p?.type === 'image_url'));
	}

	function _stripImageParts(messages) {
		return (messages || []).map((m) => {
			if (!Array.isArray(m.content)) {
				return m;
			}
			let text = m.content
				.filter(p => p?.type === 'text')
				.map(p => p.text)
				.join('\n');
			return { role: m.role, content: text };
		});
	}

	function _looksLikeVisionRejection(e) {
		let status = e?.status;
		if (status && status >= 400 && status < 500) {
			let msg = String(e.message || '').toLowerCase();
			if (/image|vision|multimodal|content[_\s-]?type|invalid/.test(msg)) {
				return true;
			}
			// Some hosts just say "bad request" for unknown content parts
			if (status === 400) {
				return true;
			}
		}
		return false;
	}
};
