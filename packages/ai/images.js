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
 * Asking a model for a picture.
 *
 * This is for the figures a paper needs drawn rather than measured: a concept
 * diagram, a graphical abstract, a poster panel. A data plot is not one of
 * them -- a bar chart or a scatter has to come from the numbers, through code
 * that can be read and rerun, and Ahafrog.Draw.AI already writes SVG the user
 * can check line by line. Nothing here should ever be pointed at a figure
 * that makes a quantitative claim.
 *
 * Two protocols cover every endpoint worth supporting:
 *
 *   openai-images     POST /images/generations, and multipart /images/edits
 *                     when the request carries reference images. Everything
 *                     OpenAI-compatible, which is nearly everything.
 *   gemini-generate   POST /models/{id}:generateContent, with the image
 *                     coming back as an inline_data part.
 *
 * The model comes from the 'image' role in Settings -> AI -> Models
 * (ai.imageModel). The protocol is worked out from the model and the
 * endpoint, and ai.imageProtocol overrides that; ai.imageBaseURL points image
 * requests somewhere other than the chat endpoint, which is what a user with
 * a text provider and a separate image provider needs.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.Images = new function () {
	const PROTOCOLS = ['openai-images', 'gemini-generate'];
	this.PROTOCOLS = PROTOCOLS;

	const DEFAULT_SIZE = '1024x1024';
	// Only sizes an endpoint is likely to accept; a free-text size that the
	// endpoint rejects fails the whole request after the slow part
	const SIZES = ['1024x1024', '1024x1536', '1536x1024', '2048x2048'];
	// Image generation is slow in a way chat is not: a minute for one picture
	// is normal, and there is no first token to prove the request is alive
	const REQUEST_TIMEOUT_MS = 300000;
	const GEMINI_HOSTS = /(^|\.)googleapis\.com$/;

	// Tests replace the transport here; the real one is the global fetch(),
	// needed for the multipart /images/edits request
	this._fetchForTest = null;

	this.Error = function (message, { status, reason, cause } = {}) {
		this.message = message;
		this.status = status;
		this.reason = reason;
		this.cause = cause;
		this.stack = new Error().stack;
	};
	this.Error.prototype = Object.create(Error.prototype);

	/**
	 * Where an image request goes, and whether it can go anywhere.
	 *
	 * @return {Promise<Object>} { ready, reason, model, protocol, baseURL, apiKey }
	 */
	this.getConfig = async function () {
		let chat = await Ahafrog.AI.Provider.getConfig();
		let model = String(Zotero.Prefs.get('ai.imageModel') || '').trim();
		let baseURL = String(Zotero.Prefs.get('ai.imageBaseURL') || '').trim().replace(/\/+$/, '')
			|| chat.baseURL || '';
		let protocol = this.protocolFor({ model, baseURL });
		let apiKey = chat.apiKey || await Ahafrog.AI.Provider.getAPIKey();
		let common = { model, protocol, baseURL, apiKey, size: this.defaultSize() };

		if (!model) {
			return { ready: false, reason: 'no-model', ...common };
		}
		if (!baseURL) {
			return { ready: false, reason: 'no-endpoint', ...common };
		}
		return { ready: true, ...common };
	};

	/**
	 * Which protocol an endpoint speaks.
	 *
	 * The stored override wins. Otherwise: Google's own endpoint and Google's
	 * own model names mean generateContent, and everything else is assumed
	 * OpenAI-compatible, which is what a relay serving a Gemini model will
	 * also be.
	 *
	 * @return {String} one of PROTOCOLS
	 */
	this.protocolFor = function ({ model, baseURL } = {}) {
		let stored = String(Zotero.Prefs.get('ai.imageProtocol') || '').trim();
		if (PROTOCOLS.includes(stored)) {
			return stored;
		}
		let host = '';
		try {
			host = new URL(baseURL).host;
		}
		catch {
			// No usable address yet; the model name is the only hint left
		}
		if (GEMINI_HOSTS.test(host)) {
			return 'gemini-generate';
		}
		if (/^(gemini|imagen)/i.test(String(model || '')) && /googleapis|google/i.test(host)) {
			return 'gemini-generate';
		}
		return 'openai-images';
	};

	this.isConfigured = async function () {
		return (await this.getConfig()).ready;
	};

	/**
	 * The size an image request uses when the caller names none.
	 *
	 * A poster is portrait and a figure panel is landscape, and the cost is
	 * the same either way, so this is worth setting once rather than passing
	 * at every call site.
	 *
	 * @return {String} e.g. '1024x1536'
	 */
	this.defaultSize = function () {
		let stored = String(Zotero.Prefs.get('ai.imageSize') || '').trim();
		return /^\d{3,5}x\d{3,5}$/.test(stored) ? stored : DEFAULT_SIZE;
	};

	this.SIZES = SIZES;

	/**
	 * Generate one or more images.
	 *
	 * @param {Object} options
	 * @param {String} options.prompt - what to draw
	 * @param {Object[]} [options.references] - images to work from, as
	 *     { mimeType, data } with base64 data, or { url } with a data: URL
	 * @param {String} [options.size] - e.g. '1024x1024'
	 * @param {Integer} [options.n]
	 * @param {AbortSignal} [options.signal]
	 * @return {Promise<Object[]>} [{ mimeType, data }], data base64
	 */
	this.generate = async function ({ prompt, references = [], size, n = 1, signal } = {}) {
		if (!String(prompt || '').trim()) {
			throw new this.Error('An image needs something to draw.', { reason: 'no-prompt' });
		}
		let config = await this.getConfig();
		if (!config.ready) {
			throw new this.Error(_configMessage(config.reason), { reason: config.reason });
		}
		let refs = references.map(_normalizeReference).filter(Boolean);
		return config.protocol === 'gemini-generate'
			? _gemini.call(this, config, { prompt, refs, signal })
			: _openAI.call(this, config, {
				prompt, refs, size: size || config.size, n, signal
			});
	};

	function _configMessage(reason) {
		switch (reason) {
			case 'no-model':
				return 'No image model is set. Give one the Images use in Settings → AI → Models.';
			case 'no-endpoint':
				return 'No endpoint for image requests. Set one in Settings → AI.';
			default:
				return 'Image generation is not configured.';
		}
	}

	/**
	 * A reference image as { mimeType, data }, whichever way it was given.
	 *
	 * @return {Object|null} null for anything unusable, which is dropped
	 *     rather than failing the whole request
	 */
	function _normalizeReference(ref) {
		if (!ref) {
			return null;
		}
		if (ref.data) {
			return { mimeType: ref.mimeType || 'image/png', data: String(ref.data) };
		}
		let url = ref.url || ref.image_url?.url || '';
		let m = /^data:([^;,]+);base64,(.*)$/s.exec(url);
		return m ? { mimeType: m[1], data: m[2] } : null;
	}

	/**
	 * OpenAI Images.
	 *
	 * Without references this is a plain JSON POST to /images/generations.
	 * With them it has to be a multipart POST to /images/edits -- the
	 * reference images are file parts, not JSON -- which is why this one call
	 * goes through fetch() rather than Zotero.HTTP.request.
	 */
	async function _openAI(config, { prompt, refs, size, n, signal }) {
		let url;
		let init;
		if (refs.length) {
			let form = new FormData();
			form.append('model', config.model);
			form.append('prompt', prompt);
			form.append('n', String(n));
			form.append('size', size);
			for (let [i, ref] of refs.entries()) {
				form.append('image[]', _blob(ref), `reference-${i + 1}.${_extension(ref.mimeType)}`);
			}
			url = `${config.baseURL}/images/edits`;
			// No Content-Type: fetch writes it with the multipart boundary,
			// and one set by hand would be missing that boundary
			init = { method: 'POST', headers: _authHeaders(config), body: form };
		}
		else {
			url = `${config.baseURL}/images/generations`;
			init = {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', ..._authHeaders(config) },
				body: JSON.stringify({ model: config.model, prompt, n, size })
			};
		}

		let body = await _send.call(this, url, init, signal);
		let images = (body?.data || []).map((entry) => {
			if (entry?.b64_json) {
				return { mimeType: 'image/png', data: entry.b64_json };
			}
			// Some hosts answer with a URL instead; the caller is told so
			// rather than handed an empty image
			return entry?.url ? { url: entry.url } : null;
		}).filter(Boolean);
		if (!images.length) {
			throw new this.Error(
				'The image endpoint answered without an image.', { reason: 'bad-response' }
			);
		}
		return images;
	}

	/** Gemini generateContent: the image comes back as an inline_data part. */
	async function _gemini(config, { prompt, refs, signal }) {
		let parts = [{ text: prompt }];
		for (let ref of refs) {
			// eslint-disable-next-line camelcase -- the wire format's name, not ours
			parts.push({ inline_data: { mime_type: ref.mimeType, data: ref.data } });
		}
		let url = `${config.baseURL}/models/${encodeURIComponent(config.model)}:generateContent`;
		let body = await _send.call(this, url, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'x-goog-api-key': config.apiKey || ''
			},
			body: JSON.stringify({ contents: [{ parts }] })
		}, signal);

		let images = [];
		for (let candidate of body?.candidates || []) {
			for (let part of candidate?.content?.parts || []) {
				let inline = part?.inlineData || part?.inline_data;
				if (inline?.data) {
					images.push({
						mimeType: inline.mimeType || inline.mime_type || 'image/png',
						data: inline.data
					});
				}
			}
		}
		if (!images.length) {
			throw new this.Error(
				'The model answered without an image. It may have refused the prompt.',
				{ reason: 'bad-response' }
			);
		}
		return images;
	}

	function _authHeaders(config) {
		return config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {};
	}

	function _blob(ref) {
		let binary = atob(ref.data);
		let bytes = new Uint8Array(binary.length);
		for (let i = 0; i < binary.length; i++) {
			bytes[i] = binary.charCodeAt(i);
		}
		return new Blob([bytes], { type: ref.mimeType });
	}

	function _extension(mimeType) {
		switch (String(mimeType || '').toLowerCase()) {
			case 'image/jpeg':
			case 'image/jpg':
				return 'jpg';
			case 'image/webp':
				return 'webp';
			default:
				return 'png';
		}
	}

	async function _send(url, init, signal) {
		let timeoutController = new AbortController();
		let timeoutId = setTimeout(() => timeoutController.abort(), REQUEST_TIMEOUT_MS);
		init.signal = signal && typeof AbortSignal.any === 'function'
			? AbortSignal.any([signal, timeoutController.signal])
			: (signal || timeoutController.signal);

		let response;
		try {
			let send = Ahafrog.AI.Images._fetchForTest || fetch;
			response = await send(url, init);
		}
		catch (e) {
			if (e.name === 'AbortError' && signal?.aborted) {
				throw e;
			}
			throw new Ahafrog.AI.Images.Error(
				"Couldn't reach the image endpoint. Check the address in Settings → AI.",
				{ reason: 'unreachable', cause: e }
			);
		}
		finally {
			clearTimeout(timeoutId);
		}

		if (!response.ok) {
			let detail = '';
			try {
				let json = await response.json();
				detail = json?.error?.message || json?.message || '';
			}
			catch {
				// An HTML error page has nothing worth quoting
			}
			throw new Ahafrog.AI.Images.Error(
				_statusMessage(response.status, detail),
				{ status: response.status, reason: response.status === 401 || response.status === 403
					? 'bad-key'
					: 'failed' }
			);
		}
		try {
			return await response.json();
		}
		catch (e) {
			throw new Ahafrog.AI.Images.Error(
				'The image endpoint answered with something other than JSON.',
				{ reason: 'bad-response', cause: e }
			);
		}
	}

	function _statusMessage(status, detail) {
		let base;
		switch (status) {
			case 401:
			case 403:
				base = 'The image endpoint rejected the API key. Check it in Settings → AI.';
				break;
			case 404:
				base = "The image endpoint or model wasn't found. Check the model's Images "
					+ 'settings in Settings → AI → Models.';
				break;
			case 429:
				base = 'The image endpoint is rate-limiting requests. Wait a moment and try again.';
				break;
			default:
				base = status >= 500
					? 'The image endpoint reported an error. This is usually temporary.'
					: `The image endpoint returned an error (${status}).`;
		}
		return detail ? `${base}\n\n${detail}` : base;
	}
};
