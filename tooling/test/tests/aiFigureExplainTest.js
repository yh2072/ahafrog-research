"use strict";

describe("Ahafrog.AI.FigureExplain", function () {
	describe("verifyAnchor", function () {
		// The rule ahafrog-read applies to key points and the reading tour,
		// applied here: an explanation that cannot be traced back is still
		// useful, but a quotation that is not in the paper is not.
		it("accepts a sentence that is in the text, ignoring punctuation", function () {
			let source = 'We trained the model on 1,000 examples. It worked.';
			assert.isTrue(Ahafrog.AI.FigureExplain.verifyAnchor(
				'We trained the model on 1000 examples', source
			));
		});

		it("accepts across a line break in the source", function () {
			let source = 'We trained the\nmodel on examples.';
			assert.isTrue(Ahafrog.AI.FigureExplain.verifyAnchor(
				'We trained the model', source
			));
		});

		it("rejects a sentence the model invented", function () {
			assert.isFalse(Ahafrog.AI.FigureExplain.verifyAnchor(
				'The authors report a 40% improvement', 'Nothing of the sort here.'
			));
		});

		it("rejects something too short to be evidence", function () {
			assert.isFalse(Ahafrog.AI.FigureExplain.verifyAnchor('the', 'the the the'));
		});

		it("rejects an empty or missing sentence", function () {
			assert.isFalse(Ahafrog.AI.FigureExplain.verifyAnchor('', 'anything'));
			assert.isFalse(Ahafrog.AI.FigureExplain.verifyAnchor(null, 'anything'));
		});
	});

	describe("parseResponse", function () {
		it("reads the documented shape", function () {
			let parsed = Ahafrog.AI.FigureExplain.parseResponse(JSON.stringify({
				summary: 'A bar chart.',
				steps: [{
					title: 'Axes', detail: 'Time on x.',
					x: 10, y: 20, bbox: [0, 0, 50, 50], anchor: 'We plot time.'
				}]
			}));
			assert.equal(parsed.summary, 'A bar chart.');
			assert.lengthOf(parsed.steps, 1);
			assert.equal(parsed.steps[0].x, 10);
			assert.equal(parsed.steps[0].y, 20);
			assert.deepEqual(parsed.steps[0].bbox, [0, 0, 50, 50]);
			assert.equal(parsed.steps[0].anchor.en, 'We plot time.');
		});

		it("survives a model that wrapped the JSON in prose", function () {
			let parsed = Ahafrog.AI.FigureExplain.parseResponse(
				'Sure!\n```json\n{"summary":"S","steps":[]}\n```\nHope that helps.'
			);
			assert.equal(parsed.summary, 'S');
			assert.deepEqual(parsed.steps, []);
		});

		it("clamps coordinates to the crop", function () {
			let parsed = Ahafrog.AI.FigureExplain.parseResponse(JSON.stringify({
				summary: 'S',
				steps: [{ title: 'T', detail: 'D', x: 140, y: -20 }]
			}));
			assert.equal(parsed.steps[0].x, 100);
			assert.equal(parsed.steps[0].y, 0);
		});

		it("drops a bbox that is not four numbers", function () {
			let parsed = Ahafrog.AI.FigureExplain.parseResponse(JSON.stringify({
				summary: 'S',
				steps: [{ title: 'T', detail: 'D', bbox: [1, 2] }]
			}));
			assert.isNull(parsed.steps[0].bbox);
		});

		it("returns null for something that is not a walkthrough", function () {
			assert.isNull(Ahafrog.AI.FigureExplain.parseResponse('no json here'));
			assert.isNull(Ahafrog.AI.FigureExplain.parseResponse('{"nope":1}'));
			assert.isNull(Ahafrog.AI.FigureExplain.parseResponse(''));
		});

		it("drops a step with no title and no detail", function () {
			let parsed = Ahafrog.AI.FigureExplain.parseResponse(JSON.stringify({
				summary: 'S',
				steps: [{ title: '', detail: '' }, { title: 'Keep', detail: 'me' }]
			}));
			assert.lengthOf(parsed.steps, 1);
			assert.equal(parsed.steps[0].title, 'Keep');
		});

		it("keeps no more than eight steps", function () {
			let parsed = Ahafrog.AI.FigureExplain.parseResponse(JSON.stringify({
				summary: 'S',
				steps: Array.from({ length: 20 }, (_, i) => ({
					title: `T${i}`, detail: 'D'
				}))
			}));
			assert.lengthOf(parsed.steps, 8);
		});

		it("treats a missing anchor as no anchor rather than an empty one", function () {
			let parsed = Ahafrog.AI.FigureExplain.parseResponse(JSON.stringify({
				summary: 'S',
				steps: [{ title: 'T', detail: 'D', anchor: '   ' }]
			}));
			assert.isNull(parsed.steps[0].anchor);
		});
	});
});
