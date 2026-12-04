"use strict";

describe("Ahafrog.AI.Studio.Patch", function () {
	var P;

	before(function () {
		P = Ahafrog.AI.Studio.Patch;
	});

	var slide = (i, body) => `<section class="slide${i === 0 ? ' active' : ''}" data-od-id="s${i}"><h2>标题${i}</h2>${body || ''}</section>`;

	var deck = slides => `<!doctype html><html><head><title>t</title>
<style>.k{color:red}</style>
<script data-od-tweaks-bridge>void 0;</script>
</head><body>
<div class="deck-stage" id="deck-stage">
${slides.join('\n')}
</div>
<nav class="deck-counter"></nav>
</body></html>`;

	describe("#listSlides()", function () {
		it("should list every slide with its offset", function () {
			let html = deck([slide(0), slide(1), slide(2)]);
			let slides = P.listSlides(html);
			assert.lengthOf(slides, 3);
			assert.equal(slides[1].index, 1);
			assert.equal(html.slice(
				slides[1].start, slides[1].start + slides[1].html.length
			), slides[1].html);
		});

		it("should return empty for a document without slides", function () {
			assert.lengthOf(P.listSlides('<!doctype html><html><body><p>x</p></body></html>'), 0);
		});
	});

	describe("#outline()", function () {
		it("should extract per-slide headings", function () {
			let out = P.outline(deck([slide(0), slide(1)]));
			assert.deepEqual(out, [
				{ index: 0, title: '标题0' },
				{ index: 1, title: '标题1' }
			]);
		});
	});

	describe("#slideElementId()", function () {
		it("should return the first data-od-id in the slide", function () {
			assert.equal(P.slideElementId(deck([slide(0), slide(1)]), 1), 's1');
		});

		it("should return empty for a missing index", function () {
			assert.equal(P.slideElementId(deck([slide(0)]), 5), '');
		});
	});

	describe("#parseRoute()", function () {
		it("should accept a patch route, dedup and sort", function () {
			assert.deepEqual(
				P.parseRoute('{"mode":"patch","slides":[2,0,2]}'),
				{ mode: 'patch', slides: [0, 2] }
			);
		});

		it("should accept JSON wrapped in prose", function () {
			assert.deepEqual(
				P.parseRoute('Sure! {"mode":"full"} hope that helps'),
				{ mode: 'full' }
			);
		});

		it("should fall back to full on garbage", function () {
			assert.deepEqual(P.parseRoute('not json'), { mode: 'full' });
			assert.deepEqual(P.parseRoute('{"mode":"patch","slides":[]}'), { mode: 'full' });
			assert.deepEqual(P.parseRoute('{"mode":"patch","slides":[-1]}'), { mode: 'full' });
		});
	});

	describe("#applySections()", function () {
		it("should replace only the targeted slide", function () {
			let html = deck([slide(0), slide(1), slide(2)]);
			let replacement = '<section class="slide" data-od-id="s1"><h2>新标题</h2></section>';
			let out = P.applySections(html, [1], [replacement]);
			assert.include(out, '新标题');
			assert.include(out, '标题0');
			assert.include(out, '标题2');
			assert.notInclude(out, '标题1');
		});

		it("should replace multiple slides at their own offsets", function () {
			let html = deck([slide(0), slide(1), slide(2)]);
			let out = P.applySections(html, [0, 2], [
				'<section class="slide active" data-od-id="s0"><h2>甲</h2></section>',
				'<section class="slide" data-od-id="s2"><h2>乙</h2></section>'
			]);
			assert.include(out, '甲');
			assert.include(out, '乙');
			assert.include(out, '标题1');
		});

		it("should throw on a length mismatch", function () {
			assert.throws(() => P.applySections(deck([slide(0)]), [0], []));
		});

		it("should throw on an out-of-range index", function () {
			assert.throws(() => P.applySections(deck([slide(0)]), [3],
				['<section class="slide">x</section>']));
		});
	});

	describe("#headContext()", function () {
		it("should keep CSS and drop scripts", function () {
			let ctx = P.headContext(deck([slide(0)]));
			assert.include(ctx, '.k{color:red}');
			assert.notInclude(ctx, 'data-od-tweaks-bridge');
		});
	});

	describe("#route()", function () {
		var stub;

		afterEach(function () {
			if (stub) {
				stub.restore();
				stub = null;
			}
		});

		it("should call the provider with a low token cap and parse the reply", async function () {
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
				.resolves('{"mode":"patch","slides":[1]}');
			let route = await P.route({
				message: '第二页标题改成结论',
				outline: [{ index: 0, title: 'a' }, { index: 1, title: 'b' }],
				activeSlide: 1
			});
			assert.deepEqual(route, { mode: 'patch', slides: [1] });
			assert.isAtMost(stub.firstCall.args[0].maxTokens, 300);
			let sent = stub.firstCall.args[0].messages.map(m => m.content).join('\n');
			assert.include(sent, '第二页标题改成结论');
			assert.include(sent, '"activeSlide": 1');
		});

		it("should fall back to full on an unparsable reply", async function () {
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('我觉得都要改');
			let route = await P.route({ message: 'x', outline: [], activeSlide: 0 });
			assert.deepEqual(route, { mode: 'full' });
		});
	});

	describe("#run()", function () {
		var stub;

		afterEach(function () {
			if (stub) {
				stub.restore();
				stub = null;
			}
		});

		it("should merge the returned section back into the document", async function () {
			let html = deck([slide(0), slide(1), slide(2)]);
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(
				'<section class="slide" data-od-id="s1"><h2>补丁标题</h2></section>');
			let out = await P.run({ html, indices: [1], instruction: '改第二页' });
			assert.include(out, '补丁标题');
			assert.include(out, '标题0');
			assert.include(out, '标题2');
			let sent = stub.firstCall.args[0].messages.map(m => m.content).join('\n');
			assert.include(sent, '改第二页');
			assert.include(sent, '.k{color:red}');
			assert.include(sent, '标题1');
			// 相邻页作为只读上下文
			assert.include(sent, '标题0');
			assert.include(sent, 'editable="false"');
		});

		it("should throw when the section count does not match", async function () {
			let html = deck([slide(0), slide(1)]);
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('好的，改完了');
			let thrown;
			try {
				await P.run({ html, indices: [1], instruction: 'x' });
			}
			catch (e) {
				thrown = e;
			}
			assert.ok(thrown);
		});

		it("should throw on out-of-range targets without calling the provider", async function () {
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat');
			let thrown;
			try {
				await P.run({ html: deck([slide(0)]), indices: [4], instruction: 'x' });
			}
			catch (e) {
				thrown = e;
			}
			assert.ok(thrown);
			assert.isFalse(stub.called);
		});

		it("should surface the figure catalog to the prompt when provided", async function () {
			let html = deck([slide(0), slide(1)]);
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(
				'<section class="slide" data-od-id="s1"><h2>t</h2></section>');
			await P.run({
				html,
				indices: [1],
				instruction: 'add the architecture figure',
				figureAssets: '# FIGURE ASSETS\n\n- Figure 1 -> <img src="figures/K-f0.png" data-figure="item:K#f0">'
			});
			let sent = stub.firstCall.args[0].messages.map(m => m.content).join('\n');
			assert.include(sent, 'FIGURE ASSETS');
			assert.include(sent, 'data-figure="item:K#f0"');
		});

		it("should omit figure assets when none provided", async function () {
			let html = deck([slide(0), slide(1)]);
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(
				'<section class="slide" data-od-id="s1"><h2>t</h2></section>');
			await P.run({ html, indices: [1], instruction: 'x' });
			let sent = stub.firstCall.args[0].messages.map(m => m.content).join('\n');
			assert.notInclude(sent, 'FIGURE ASSETS');
		});
	});
});
