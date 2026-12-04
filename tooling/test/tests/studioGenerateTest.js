"use strict";

describe("Ahafrog.AI.Studio.Generate", function () {
	var G, C, stub;

	before(function () {
		G = Ahafrog.AI.Studio.Generate;
		C = Ahafrog.AI.Studio.Constraints;
	});

	afterEach(function () {
		if (stub) {
			stub.restore();
			stub = null;
		}
	});

	describe("#readSkill()", function () {
		it("should read the vendored deck skill", async function () {
			let body = await G.readSkill('deck-swiss-international');
			assert.isString(body);
			assert.isAbove(body.length, 500);
			assert.include(body, 'deck-swiss-international');
		});

		it("should default to the pinned deck skill", async function () {
			assert.equal(await G.readSkill(), await G.readSkill('deck-swiss-international'));
		});

		it("should reject a name that escapes the skills directory", async function () {
			let err;
			try {
				await G.readSkill('../../../etc/passwd');
			}
			catch (e) {
				err = e;
			}
			assert.ok(err, "路径穿越必须被拒绝");
			assert.match(err.message, /Invalid skill name/);
		});
	});

	describe("#buildPrompt() figures", function () {
		function figCtx() {
			return {
				vision: {
					hasFigures: true,
					legend: 'LEGEND-TEXT',
					parts: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } }]
				},
				assetCatalog: [
					{ citationId: 'item:ABCD1234#f0', src: 'figures/ABCD1234-f0.png', page: 3, number: 1 }
				]
			};
		}

		it("should list figure assets in the system prompt", function () {
			let msgs = G.buildPrompt({
				skillBody: 'SKILL', outputKind: 'deck', pack: { text: 'x' },
				constraints: [], figCtx: figCtx()
			});
			assert.include(msgs[0].content, 'FIGURE ASSETS');
			assert.include(msgs[0].content, 'figures/ABCD1234-f0.png');
			assert.include(msgs[0].content, 'data-figure="item:ABCD1234#f0"');
		});

		it("should attach image parts to the sources message", function () {
			let msgs = G.buildPrompt({
				skillBody: 'SKILL', outputKind: 'deck', pack: { text: 'x' },
				constraints: [], figCtx: figCtx()
			});
			let sources = msgs.find(m => Array.isArray(m.content));
			assert.ok(sources, 'sources message should be multimodal');
			assert.include(sources.content[0].text, 'LEGEND-TEXT');
			assert.equal(sources.content[1].type, 'image_url');
		});

		it("should stay text-only with no figures", function () {
			let msgs = G.buildPrompt({
				skillBody: 'SKILL', outputKind: 'deck', pack: { text: 'x' }, constraints: []
			});
			assert.notInclude(msgs[0].content, 'FIGURE ASSETS');
			assert.isString(msgs.find(m => m.role === 'user').content);
		});
	});

	describe("#buildPrompt()", function () {
		it("should place the skill body in the system message", function () {
			let msgs = G.buildPrompt({
				skillBody: 'SKILL BODY HERE',
				pack: { sources: [] },
				constraints: []
			});
			assert.equal(msgs[0].role, 'system');
			assert.include(msgs[0].content, 'SKILL BODY HERE');
		});

		it("should append a design-system block when provided", function () {
			let msgs = G.buildPrompt({
				skillBody: 'SKILL',
				designSystemBody: 'USE KAMI PAPER TONES',
				pack: {},
				constraints: []
			});
			assert.include(msgs[0].content, '<design-system>');
			assert.include(msgs[0].content, 'USE KAMI PAPER TONES');
			assert.include(msgs[0].content, '</design-system>');
		});

		it("should append an html-framework block when provided", function () {
			let msgs = G.buildPrompt({
				skillBody: 'SKILL',
				frameworkBody: '<html><!-- SLOT --></html>',
				outputKind: 'deck',
				pack: {},
				constraints: []
			});
			assert.include(msgs[0].content, '<html-framework>');
			assert.include(msgs[0].content, '<!-- SLOT -->');
			assert.include(msgs[0].content, 'Output kind: deck');
			assert.include(msgs[0].content, 'Do NOT add in-slide page counters');
			assert.include(msgs[0].content, 'never raw vw');
		});

		it("should append craft and prompt-template blocks when provided", function () {
			let msgs = G.buildPrompt({
				skillBody: 'SKILL',
				craftBody: '# Typography craft rules',
				promptTemplateBody: 'A cinematic still of a frog',
				outputKind: 'image',
				pack: {},
				constraints: []
			});
			assert.include(msgs[0].content, '<craft>');
			assert.include(msgs[0].content, 'Typography craft rules');
			assert.include(msgs[0].content, '<prompt-template>');
			assert.include(msgs[0].content, 'cinematic still');
		});

		it("should omit the design-system block when empty", function () {
			let msgs = G.buildPrompt({
				skillBody: 'SKILL',
				designSystemBody: '  ',
				pack: {},
				constraints: []
			});
			assert.notInclude(msgs[0].content, '<design-system>');
		});

		it("should ask for stable data-od-id attributes", function () {
			let msgs = G.buildPrompt({ skillBody: 's', pack: {}, constraints: [] });
			assert.include(msgs[0].content, 'data-od-id');
		});

		it("should include every constraint's text", function () {
			let msgs = G.buildPrompt({
				skillBody: 's',
				pack: { sources: [] },
				constraints: [
					C.create({ kind: 'brief', text: '第三页改成对比结构', origin: 'typed' }),
					C.create({ kind: 'style', text: 'h2 的行高为 1.2', origin: 'promoted',
						anchor: { elementId: 'e', selector: 's', label: 'h2', slideIndex: 0 } })
				]
			});
			let all = msgs.map(m => m.content).join('\n');
			assert.include(all, '第三页改成对比结构');
			assert.include(all, 'h2 的行高为 1.2');
		});

		it("should mark anchored constraints with their selector and slide", function () {
			let msgs = G.buildPrompt({
				skillBody: 's',
				pack: {},
				constraints: [
					C.create({ kind: 'note', text: '数据没对上', origin: 'comment',
						anchor: { elementId: 'e1', selector: '[data-od-id="e1"]',
							label: 'td', slideIndex: 4 } })
				]
			});
			let all = msgs.map(m => m.content).join('\n');
			assert.include(all, '[data-od-id="e1"]');
			assert.include(all, '4');
		});

		it("should omit the constraints block entirely when there are none", function () {
			let msgs = G.buildPrompt({ skillBody: 's', pack: {}, constraints: [] });
			let all = msgs.map(m => m.content).join('\n');
			assert.notInclude(all, '<constraints>');
			assert.notInclude(all, '<attached-preview-comments>');
		});

		// fork 自 Open Design comments.ts:443 -- 少了这段，模型会顺手重排
		// 用户没圈中的地方，把别处的手改冲掉
		it("should carry the hard-scope instruction with anchored constraints", function () {
			let msgs = G.buildPrompt({
				skillBody: 's',
				pack: {},
				constraints: [
					C.create({ kind: 'note', text: '数据没对上', origin: 'comment',
						anchor: { elementId: 'e1', selector: '[data-od-id="e1"]',
							label: 'td', slideIndex: 4 } })
				]
			});
			let all = msgs.map(m => m.content).join('\n');
			assert.include(all, '<attached-preview-comments>');
			assert.include(all, 'change ONLY the elements identified below');
			assert.include(all, 'Do NOT modify sibling sub-pages');
			assert.include(all, 'ask the user before proceeding');
		});

		it("should not impose hard scope when every constraint is global", function () {
			let msgs = G.buildPrompt({
				skillBody: 's',
				pack: {},
				constraints: [C.create({ kind: 'brief', text: '整体换成暖色', origin: 'typed' })]
			});
			let all = msgs.map(m => m.content).join('\n');
			assert.include(all, '整体换成暖色');
			assert.notInclude(all, 'Hard scope',
				'没有锚点时限制作用域是错的 -- 用户要改的就是全局');
		});

		it("should number anchored constraints and list their fields", function () {
			let msgs = G.buildPrompt({
				skillBody: 's',
				pack: {},
				constraints: [
					C.create({ kind: 'note', text: '甲', origin: 'comment',
						anchor: { elementId: 'a', selector: '[data-od-id="a"]',
							label: 'h2', slideIndex: 0 } }),
					C.create({ kind: 'style', text: '乙', origin: 'promoted',
						anchor: { elementId: 'b', selector: '[data-od-id="b"]',
							label: 'p', slideIndex: 1 } })
				]
			});
			let all = msgs.map(m => m.content).join('\n');
			assert.include(all, '1. a');
			assert.include(all, '2. b');
			assert.include(all, 'kind: style');
		});
	});

	describe("#run()", function () {
		it("should return the model's html", async function () {
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
				.resolves('<html><body>ok</body></html>');
			let html = await G.run({ skillBody: 's', pack: {}, constraints: [] });
			assert.equal(html, '<html><body>ok</body></html>');
		});

		it("should strip a markdown code fence when the model wraps its output", async function () {
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
				.resolves('```html\n<html><body>ok</body></html>\n```');
			let html = await G.run({ skillBody: 's', pack: {}, constraints: [] });
			assert.equal(html, '<html><body>ok</body></html>');
		});

		it("should strip an unlabelled fence too", async function () {
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
				.resolves('```\n<html></html>\n```');
			assert.equal(
				await G.run({ skillBody: 's', pack: {}, constraints: [] }),
				'<html></html>'
			);
		});
	});

	describe("#liveElementIds()", function () {
		it("should list every data-od-id in a document", function () {
			let ids = G.liveElementIds('<html><body>'
				+ '<h2 data-od-id="a">x</h2><p data-od-id="b">y</p><p>z</p>'
				+ '</body></html>');
			assert.deepEqual(ids.sort(), ['a', 'b']);
		});

		it("should return an empty list when nothing is annotated", function () {
			assert.deepEqual(G.liveElementIds('<html><body><p>z</p></body></html>'), []);
		});
	});
});
