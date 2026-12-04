"use strict";

describe("Ahafrog.AI.Studio.Collectors", function () {
	var K;

	before(function () {
		K = Ahafrog.AI.Studio.Collectors;
	});

	var TARGET = {
		type: 'od:comment-target',
		elementId: 'title-1',
		selector: '[data-od-id="title-1"]',
		label: 'h2.slide-title',
		text: '标题',
		position: { x: 10, y: 20, width: 100, height: 40 },
		htmlHint: '<h2 data-od-id="title-1">',
		style: { color: 'rgb(0, 0, 0)', fontSize: '32px', lineHeight: 'normal' },
		slideIndex: 2
	};

	describe("#anchorFromTarget()", function () {
		it("should keep only the four durable fields", function () {
			assert.deepEqual(K.anchorFromTarget(TARGET), {
				elementId: 'title-1',
				selector: '[data-od-id="title-1"]',
				label: 'h2.slide-title',
				slideIndex: 2
			});
		});

		it("should default slideIndex to null when absent", function () {
			let t = Object.assign({}, TARGET);
			delete t.slideIndex;
			assert.isNull(K.anchorFromTarget(t).slideIndex);
		});

		it("should not carry the one-shot context fields", function () {
			let a = K.anchorFromTarget(TARGET);
			assert.doesNotHaveAnyKeys(a, ['position', 'style', 'htmlHint', 'text', 'type']);
		});
	});

	describe("#fromComment()", function () {
		it("should produce a note constraint carrying the user's words verbatim", function () {
			let c = K.fromComment(TARGET, '这里数据没对上');
			assert.equal(c.kind, 'note');
			assert.equal(c.origin, 'comment');
			assert.equal(c.text, '这里数据没对上');
			assert.equal(c.anchor.elementId, 'title-1');
		});
	});

	describe("#fromStyleEdit()", function () {
		it("should render a line-height edit as readable text", function () {
			let c = K.fromStyleEdit(TARGET, 'lineHeight', '1.2');
			assert.equal(c.kind, 'style');
			assert.equal(c.origin, 'promoted');
			assert.include(c.text, 'h2.slide-title');
			assert.include(c.text, '1.2');
			assert.include(c.text, '行高');
		});

		it("should render a color edit as readable text", function () {
			let c = K.fromStyleEdit(TARGET, 'color', '#ff0000');
			assert.include(c.text, '#ff0000');
			assert.include(c.text, '文字颜色');
		});

		it("should fall back to the raw property name for unmapped properties", function () {
			let c = K.fromStyleEdit(TARGET, 'borderRadius', '8px');
			assert.include(c.text, 'borderRadius');
			assert.include(c.text, '8px');
		});
	});

	describe("#fromTextEdit()", function () {
		it("should promote a text commit to a note constraint", function () {
			let c = K.fromTextEdit(TARGET, '新标题');
			assert.equal(c.kind, 'note');
			assert.equal(c.origin, 'promoted');
			assert.equal(c.anchor.elementId, 'title-1');
			assert.include(c.text, 'h2.slide-title');
			assert.include(c.text, '新标题');
		});
	});

	describe("#reanchor()", function () {
		it("should keep constraints whose element still exists", function () {
			let c = K.fromComment(TARGET, '甲');
			let out = K.reanchor([c], ['title-1']);
			assert.lengthOf(out, 1);
			assert.isNotNull(out[0].anchor);
			assert.isUndefined(out[0].orphaned);
		});

		it("should orphan constraints whose element is gone", function () {
			let c = K.fromComment(TARGET, '甲');
			let out = K.reanchor([c], ['someone-else']);
			assert.lengthOf(out, 1, "不得丢弃，只降级");
			assert.isNull(out[0].anchor);
			assert.isTrue(out[0].orphaned);
			assert.equal(out[0].text, '甲', "用户的原话必须保住");
		});

		it("should leave anchorless constraints untouched", function () {
			let c = Ahafrog.AI.Studio.Constraints.create({
				kind: 'brief', text: '换配色', origin: 'typed'
			});
			assert.deepEqual(K.reanchor([c], []), [c]);
		});
	});
});
