"use strict";

// Asking a model for a picture: the two protocols that cover every endpoint
// worth supporting, and what each failure says.
describe("Ahafrog.AI.Images", function () {
	this.timeout(30000);
	var Images;
	var PREFS = [
		'ai.provider', 'ai.baseURL', 'ai.channel', 'ai.model',
		'ai.imageModel', 'ai.imageProtocol', 'ai.imageBaseURL'
	];

	// One transparent pixel, as a reference image
	var PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

	before(function () {
		Images = Ahafrog.AI.Images;
	});

	function clearPrefs() {
		for (let p of PREFS) {
			Zotero.Prefs.clear(p);
		}
	}

	beforeEach(function () {
		clearPrefs();
		Zotero.Prefs.set('ai.channel', 'custom');
		Zotero.Prefs.set('ai.provider', 'custom');
		Zotero.Prefs.set('ai.baseURL', 'http://localhost:9/v1');
		Zotero.Prefs.set('ai.imageModel', 'gpt-image-1');
	});
	afterEach(function () {
		sinon.restore();
		Images._fetchForTest = null;
		clearPrefs();
	});

	// Record the request and answer with a JSON body, as fetch() does
	function capture(body, { status = 200 } = {}) {
		let calls = [];
		Images._fetchForTest = async (url, init) => {
			calls.push({ url, init });
			return new Response(JSON.stringify(body), {
				status,
				headers: { 'Content-Type': 'application/json' }
			});
		};
		return calls;
	}

	describe("protocolFor()", function () {
		it("assumes an OpenAI-compatible endpoint, which nearly everything is", function () {
			assert.equal(
				Images.protocolFor({ model: 'gpt-image-1', baseURL: 'https://api.openai.com/v1' }),
				'openai-images');
			// A Gemini model behind a relay is reached the relay's way
			assert.equal(
				Images.protocolFor({ model: 'gemini-3-flash-image', baseURL: 'https://relay.example.org/v1' }),
				'openai-images');
		});

		it("uses generateContent at Google's own endpoint", function () {
			assert.equal(
				Images.protocolFor({
					model: 'gemini-3-flash-image',
					baseURL: 'https://generativelanguage.googleapis.com/v1beta'
				}),
				'gemini-generate');
		});

		it("lets the stored protocol win over the guess", function () {
			Zotero.Prefs.set('ai.imageProtocol', 'gemini-generate');
			assert.equal(
				Images.protocolFor({ model: 'gpt-image-1', baseURL: 'https://api.openai.com/v1' }),
				'gemini-generate');
		});
	});

	describe("getConfig()", function () {
		it("says when no model holds the Images use", async function () {
			Zotero.Prefs.set('ai.imageModel', '');
			let config = await Images.getConfig();
			assert.isFalse(config.ready);
			assert.equal(config.reason, 'no-model');
		});

		it("sends image requests to their own endpoint when one is set", async function () {
			Zotero.Prefs.set('ai.imageBaseURL', 'https://images.example.org/v1/');
			let config = await Images.getConfig();
			assert.equal(config.baseURL, 'https://images.example.org/v1');
		});

		it("shares the chat endpoint otherwise", async function () {
			let config = await Images.getConfig();
			assert.equal(config.baseURL, 'http://localhost:9/v1');
		});
	});

	describe("generate() over OpenAI Images", function () {
		it("posts to /images/generations and returns the image", async function () {
			let calls = capture({ data: [{ b64_json: PIXEL }] });
			let images = await Images.generate({ prompt: 'a schematic of a two-stage pipeline' });
			assert.lengthOf(images, 1);
			assert.equal(images[0].data, PIXEL);
			assert.equal(calls[0].url, 'http://localhost:9/v1/images/generations');
			let body = JSON.parse(calls[0].init.body);
			assert.equal(body.model, 'gpt-image-1');
			assert.equal(body.prompt, 'a schematic of a two-stage pipeline');
			assert.equal(body.size, '1024x1024');
		});

		// References can't travel as JSON, so this one request is multipart
		it("posts to /images/edits as multipart when given reference images", async function () {
			let calls = capture({ data: [{ b64_json: PIXEL }] });
			await Images.generate({
				prompt: 'redraw this panel in the paper palette',
				references: [{ mimeType: 'image/png', data: PIXEL }]
			});
			assert.equal(calls[0].url, 'http://localhost:9/v1/images/edits');
			// Duck-typed: the FormData the module builds comes from its own
			// compartment, so instanceof against this one's global fails
			let form = calls[0].init.body;
			assert.isFunction(form.getAll, 'the body is a FormData, not JSON');
			assert.equal(form.get('model'), 'gpt-image-1');
			assert.lengthOf(form.getAll('image[]'), 1);
			// fetch() writes the boundary; one set by hand would lack it
			assert.notProperty(calls[0].init.headers, 'Content-Type');
		});

		it("takes a reference given as a data URL", async function () {
			let calls = capture({ data: [{ b64_json: PIXEL }] });
			await Images.generate({
				prompt: 'again',
				references: [{ url: `data:image/png;base64,${PIXEL}` }]
			});
			assert.lengthOf(calls[0].init.body.getAll('image[]'), 1);
		});

		it("hands back a URL when that is all the host returns", async function () {
			capture({ data: [{ url: 'https://cdn.example.org/out.png' }] });
			let images = await Images.generate({ prompt: 'x' });
			assert.equal(images[0].url, 'https://cdn.example.org/out.png');
		});
	});

	describe("generate() over Gemini generateContent", function () {
		beforeEach(function () {
			Zotero.Prefs.set('ai.imageBaseURL', 'https://generativelanguage.googleapis.com/v1beta');
			Zotero.Prefs.set('ai.imageModel', 'gemini-3-flash-image');
		});

		it("posts to the model's generateContent and reads the inline part", async function () {
			let calls = capture({
				candidates: [{
					content: { parts: [{ text: 'here you go' }, { inlineData: { mimeType: 'image/png', data: PIXEL } }] }
				}]
			});
			let images = await Images.generate({ prompt: 'a graphical abstract' });
			assert.equal(images[0].data, PIXEL);
			assert.equal(images[0].mimeType, 'image/png');
			assert.equal(calls[0].url,
				'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-image:generateContent');
			let body = JSON.parse(calls[0].init.body);
			assert.equal(body.contents[0].parts[0].text, 'a graphical abstract');
		});

		it("sends reference images as inline parts", async function () {
			let calls = capture({
				candidates: [{ content: { parts: [{ inlineData: { data: PIXEL } }] } }]
			});
			await Images.generate({
				prompt: 'use this figure',
				references: [{ mimeType: 'image/jpeg', data: PIXEL }]
			});
			let parts = JSON.parse(calls[0].init.body).contents[0].parts;
			assert.lengthOf(parts, 2);
			assert.equal(parts[1].inline_data.mime_type, 'image/jpeg');
		});

		it("says the model answered without an image", async function () {
			capture({ candidates: [{ content: { parts: [{ text: "I can't draw that" }] } }] });
			let error = await getPromiseError(Images.generate({ prompt: 'something refused' }));
			assert.instanceOf(error, Images.Error);
			assert.equal(error.reason, 'bad-response');
		});
	});

	describe("generate() failures", function () {
		it("refuses an empty prompt", async function () {
			let error = await getPromiseError(Images.generate({ prompt: '  ' }));
			assert.equal(error.reason, 'no-prompt');
		});

		it("says no image model is set", async function () {
			Zotero.Prefs.set('ai.imageModel', '');
			let error = await getPromiseError(Images.generate({ prompt: 'x' }));
			assert.equal(error.reason, 'no-model');
		});

		it("says the key was rejected, with the endpoint's own words", async function () {
			capture({ error: { message: 'Invalid API key' } }, { status: 401 });
			let error = await getPromiseError(Images.generate({ prompt: 'x' }));
			assert.equal(error.reason, 'bad-key');
			assert.equal(error.status, 401);
			assert.include(error.message, 'Invalid API key');
		});

		it("says it couldn't reach the endpoint", async function () {
			Images._fetchForTest = async () => {
				throw new Error('NS_ERROR_CONNECTION_REFUSED');
			};
			let error = await getPromiseError(Images.generate({ prompt: 'x' }));
			assert.equal(error.reason, 'unreachable');
		});
	});
});
