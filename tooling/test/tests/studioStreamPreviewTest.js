"use strict";

describe("Ahafrog.AI.Studio.StreamPreview", function () {
	var SP;

	before(function () {
		SP = Ahafrog.AI.Studio.StreamPreview;
	});

	it("should extract complete section.slide blocks from a buffer", function () {
		let buf = 'prefix <section class="slide active"><h1>A</h1></section>'
			+ '<section class="slide"><h1>B</h1></section> trailing';
		let slides = SP.extractCompleteSlides(buf);
		assert.lengthOf(slides, 2);
		assert.include(slides[0], '>A<');
		assert.include(slides[1], '>B<');
	});

	it("should ignore incomplete slides still streaming", function () {
		let buf = '<section class="slide active"><h1>A</h1></section>'
			+ '<section class="slide"><h1>partial';
		assert.lengthOf(SP.extractCompleteSlides(buf), 1);
	});

	it("should merge slides into a deck-framework skeleton", async function () {
		let skeleton = await Ahafrog.AI.Studio.Catalog.readTemplate('deck-framework');
		let slides = [
			'<section class="slide"><h1 data-od-id="a">One</h1></section>',
			'<section class="slide"><h1 data-od-id="b">Two</h1></section>'
		];
		let merged = SP.mergeSlides(skeleton, slides);
		assert.include(merged, 'id="deck-stage"');
		assert.include(merged, 'One');
		assert.include(merged, 'Two');
		assert.include(merged, 'class="slide active"');
		assert.include(merged, 'deck-counter');
		assert.notInclude(merged, 'SLOT: slide 1');
	});

	it("should build a skeleton with generating placeholders", async function () {
		let framework = await Ahafrog.AI.Studio.Catalog.readTemplate('deck-framework');
		let html = SP.buildSkeleton({
			frameworkBody: framework,
			title: 'Demo',
			outputKind: 'deck'
		});
		assert.include(html, 'Generating');
		assert.include(html, 'Demo');
	});

	it("should include the raw sections in update meta", async function () {
		let skeleton = SP.buildSkeleton({ title: 't', outputKind: 'deck' });
		let metas = [];
		let s = SP.createSession({
			skeletonHtml: skeleton,
			throttleMs: 0,
			onUpdate: (html, meta) => {
				metas.push(meta);
			}
		});
		s.onToken('<section class="slide active"><h2>一</h2></section>');
		s.onToken('<section class="slide"><h2>二</h2></section>');
		await s.flush();
		let last = metas[metas.length - 1];
		assert.equal(last.slideCount, 2);
		assert.lengthOf(last.slides, 2);
		assert.include(last.slides[1], '二');
	});

});

describe("Ahafrog.AI.Studio.Validate", function () {
	var V;

	before(function () {
		V = Ahafrog.AI.Studio.Validate;
	});

	it("should accept a minimal deck document", function () {
		let html = `<!doctype html><html><head></head><body>
<div id="deck-stage" class="deck-stage">
<section class="slide active"><h1>Hi</h1></section>
</div></body></html>`;
		let r = V.check(html, { outputKind: 'deck' });
		assert.isTrue(r.ok, r.errors.join('; '));
	});

	it("should reject Tailwind CDN and missing stage", function () {
		let bad = `<html><head>
<script src="https://cdn.tailwindcss.com"></script>
</head><body><div class="p-4">x</div></body></html>`;
		let r = V.check(bad, { outputKind: 'deck' });
		assert.isFalse(r.ok);
		assert.include(r.errors.join(' '), 'Tailwind');
		assert.include(r.errors.join(' '), 'deck-stage');
	});

	it("should reject max-width 1280 second stages", function () {
		let html = `<html><body>
<div id="deck-stage" class="deck-stage" style="max-width:1280px">
<section class="slide active"></section>
</div>
<style>.x{max-width:1280px}</style>
</body></html>`;
		let r = V.check(html, { outputKind: 'deck' });
		assert.isFalse(r.ok);
		assert.include(r.errors.join(' '), '1280');
	});

	describe("stripUncataloguedFigures", function () {
		let catalog = [
			{ citationId: 'item:ABCD1234#f0', src: 'figures/ABCD1234-f0.png', path: '/cache/a.png' }
		];

		it("should strip figures whose id is not in the catalog, keeping alt text", function () {
			let html = 'A<img data-figure="item:ZZZZ0000#f9" src="x" alt="Figure 9">B';
			let out = V.stripUncataloguedFigures(html, catalog);
			assert.notInclude(out, 'data-figure');
			assert.include(out, 'Figure 9');
			assert.include(out, 'A');
			assert.include(out, 'B');
		});

		it("should keep catalogued figures during strip", function () {
			let html = '<img data-figure="item:ABCD1234#f0" src="figures/ABCD1234-f0.png">';
			let out = V.stripUncataloguedFigures(html, catalog);
			assert.include(out, 'data-figure="item:ABCD1234#f0"');
		});
	});
});
