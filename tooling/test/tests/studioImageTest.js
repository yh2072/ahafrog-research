"use strict";

// Studio's image mode. Picking an image skill used to produce an HTML
// document, because every output kind went through the HTML generator; now the
// language model writes the prompt and the image model draws it.
describe("Ahafrog.AI.Studio.Generate image mode", function () {
	this.timeout(30000);
	var Generate, Images;
	var PREFS = [
		'ai.provider', 'ai.baseURL', 'ai.channel', 'ai.model',
		'ai.imageModel', 'ai.imageProtocol', 'ai.imageBaseURL', 'ai.imageSize'
	];
	var PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

	var POSTER_SKILL = [
		'# Conference Poster Image Skill',
		'Produce one finished image asset per turn.',
		'Compose the prompt: subject and composition, lighting and mood,',
		'palette and textures, then what to avoid.'
	].join('\n');

	before(function () {
		Generate = Ahafrog.AI.Studio.Generate;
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

	/** The language model writes this prompt; the image model answers with a pixel */
	function stubBoth(promptText, { images } = {}) {
		let chat = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ onToken }) => {
			if (onToken) {
				onToken(promptText);
			}
			return promptText;
		});
		let calls = [];
		Images._fetchForTest = async (url, init) => {
			calls.push({ url, init });
			return new Response(JSON.stringify(
				images || { data: [{ b64_json: PIXEL }] }
			), { status: 200, headers: { 'Content-Type': 'application/json' } });
		};
		return { chat, calls };
	}

	describe("#buildImagePrompt()", function () {
		it("asks for the prompt itself, not an image and not a document", function () {
			let messages = Generate.buildImagePrompt({
				skillBody: POSTER_SKILL,
				pack: { items: [] }
			});
			let system = messages[0].content;
			assert.equal(messages[0].role, 'system');
			assert.include(system, 'Conference Poster Image Skill');
			assert.include(system, 'prompt for an image model');
			assert.notInclude(system, 'HTML');
		});

		// A picture in a paper reads as a claim. The same rule Draw.AI applies
		// to generated SVG has to apply here
		it("forbids numbers, statistics and data plots inside the image", function () {
			let system = Generate.buildImagePrompt({
				skillBody: POSTER_SKILL,
				pack: {}
			})[0].content;
			assert.include(system, 'p-value');
			assert.include(system, 'sample size');
			assert.include(system, 'fabricated measurement');
			assert.include(system, 'never for a data plot');
		});

		it("carries the sources and the user's constraints", function () {
			let messages = Generate.buildImagePrompt({
				skillBody: POSTER_SKILL,
				pack: { items: [{ title: 'Hippocampal replay' }] },
				constraints: [{ text: 'portrait, A0' }, { text: 'muted palette' }]
			});
			assert.include(messages[1].content, 'Hippocampal replay');
			let last = messages[messages.length - 1].content;
			assert.include(last, 'portrait, A0');
			assert.include(last, 'muted palette');
		});

		it("includes the prompt template when the skill has one", function () {
			let system = Generate.buildImagePrompt({
				skillBody: POSTER_SKILL,
				promptTemplateBody: 'Exploded-view poster, isometric',
				pack: {}
			})[0].content;
			assert.include(system, '<prompt-template>');
			assert.include(system, 'Exploded-view poster, isometric');
		});
	});

	describe("#runImage()", function () {
		it("writes a prompt, then draws it", async function () {
			let { chat, calls } = stubBoth('A conference poster for SfN 2026, portrait.');
			let html = await Generate.runImage({
				skillBody: POSTER_SKILL,
				pack: {},
				title: 'SfN poster'
			});

			assert.isTrue(chat.calledOnce, 'one language-model call for the prompt');
			assert.lengthOf(calls, 1, 'one image call');
			assert.equal(calls[0].url, 'http://localhost:9/v1/images/generations');
			let body = JSON.parse(calls[0].init.body);
			assert.equal(body.prompt, 'A conference poster for SfN 2026, portrait.');
			assert.equal(body.model, 'gpt-image-1');
			assert.include(html, `data:image/png;base64,${PIXEL}`);
		});

		// Nothing streams while an image renders, so the prompt being written
		// is the only honest progress to show
		it("streams the prompt to the caller's token sink", async function () {
			stubBoth('Muted academic palette, three figure panels.');
			let seen = [];
			await Generate.runImage({
				skillBody: POSTER_SKILL,
				pack: {},
				onToken: d => seen.push(d)
			});
			assert.include(seen.join(''), 'Muted academic palette');
		});

		// One default, in Images.defaultSize(). A default inside the Studio
		// path would quietly shadow the one the user set
		it("uses the size set in preferences", async function () {
			Zotero.Prefs.set('ai.imageSize', '1024x1536');
			let { calls } = stubBoth('Portrait poster.');
			await Generate.runImage({ skillBody: POSTER_SKILL, pack: {} });
			assert.equal(JSON.parse(calls[0].init.body).size, '1024x1536');
		});

		it("lets the caller override the size", async function () {
			let { calls } = stubBoth('Landscape panel.');
			await Generate.runImage({
				skillBody: POSTER_SKILL, pack: {}, size: '1536x1024'
			});
			assert.equal(JSON.parse(calls[0].init.body).size, '1536x1024');
		});

		// Being told there is no image model after the prompt call has already
		// run is the worst possible order
		it("says no image model is set before spending a prompt call", async function () {
			Zotero.Prefs.set('ai.imageModel', '');
			let { chat } = stubBoth('never written');
			let error = await getPromiseError(Generate.runImage({
				skillBody: POSTER_SKILL, pack: {}
			}));
			assert.ok(error);
			assert.equal(error.reason, 'no-model');
			assert.include(error.message, 'Settings');
			assert.isFalse(chat.called, 'no language-model call was spent');
		});

		it("refuses an empty prompt from the model", async function () {
			stubBoth('   ');
			let error = await getPromiseError(Generate.runImage({
				skillBody: POSTER_SKILL, pack: {}
			}));
			assert.include(error.message, 'no image prompt');
		});
	});

	describe("#imageDocument()", function () {
		it("is a complete HTML document that passes the artifact checks", function () {
			let html = Generate.imageDocument({
				title: 'SfN poster',
				prompt: 'A poster.',
				images: [{ mimeType: 'image/png', data: PIXEL }]
			});
			assert.isFalse(Generate.isTruncated(html));
			let check = Ahafrog.AI.Studio.Validate.check(html, { outputKind: 'image' });
			assert.isTrue(check.ok, JSON.stringify(check.errors));
		});

		// Comment anchors are keyed on data-od-id, so an image artifact has to
		// carry them like any other
		it("stamps ids the comment anchors can attach to", function () {
			let html = Generate.imageDocument({
				title: 'T', prompt: 'p', images: [{ data: PIXEL }, { data: PIXEL }]
			});
			let ids = Generate.liveElementIds(html);
			assert.includeMembers(ids, [
				'studio-image-1', 'studio-image-1-img', 'studio-image-2'
			]);
		});

		it("keeps the prompt with the picture, so the artifact records its own making", function () {
			let html = Generate.imageDocument({
				title: 'T',
				prompt: 'Muted blues, one accent.',
				images: [{ data: PIXEL }]
			});
			assert.include(html, 'data-image-prompt="Muted blues, one accent."');
			assert.include(html, '>Muted blues, one accent.<');
		});

		it("escapes a title and prompt that contain markup", function () {
			let html = Generate.imageDocument({
				title: '<script>x</script>',
				prompt: 'a "quoted" <b>thing</b>',
				images: [{ data: PIXEL }]
			});
			assert.notInclude(html, '<script>x</script>');
			assert.include(html, '&lt;script&gt;');
			assert.include(html, '&quot;quoted&quot;');
		});

		it("takes a URL when that is all the endpoint returned", function () {
			let html = Generate.imageDocument({
				title: 'T', prompt: 'p', images: [{ url: 'https://cdn.example.org/a.png' }]
			});
			assert.include(html, 'src="https://cdn.example.org/a.png"');
		});
	});
});
