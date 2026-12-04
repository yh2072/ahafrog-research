"use strict";

describe("AI.Pending helpers", function () {
	var createPendingBubble, setPendingStage, setPendingStreaming, appendPendingStream;
	var doc;

	var win;

	before(async function () {
		({ createPendingBubble, setPendingStage, setPendingStreaming, appendPendingStream }
			= ChromeUtils.importESModule(
				"chrome://zotero/content/elements/utils/aiPending.mjs"
			));
		win = await loadZoteroPane();
		doc = win.document;
	});

	after(function () {
		win.close();
	});

	it("should build a preparing bubble with stage label", function () {
		let el = createPendingBubble(doc, { stageLabel: 'Planning…' });
		assert.include(el.className, 'ai-message');
		assert.include(el.className, 'pending');
		assert.ok(el.querySelector('.ai-pending-spinner'));
		assert.ok(el.querySelector('.ai-pending-dots'));
		assert.equal(el.querySelector('.ai-pending-stage').textContent, 'Planning…');
	});

	it("should switch from preparing to streaming text", function () {
		let el = createPendingBubble(doc, { stageLabel: 'Working…' });
		setPendingStreaming(el, 'Hello');
		assert.isNotOk(el.querySelector('.ai-pending-chrome'));
		assert.equal(el.querySelector('.ai-pending-stream').textContent, 'Hello');
		appendPendingStream(el, ' world');
		assert.equal(el.querySelector('.ai-pending-stream').textContent, 'Hello world');
	});

	it("should restore preparing chrome when stage is set again", function () {
		let el = createPendingBubble(doc, { stageLabel: 'A' });
		setPendingStreaming(el, 'partial');
		setPendingStage(el, 'Searching…');
		assert.ok(el.querySelector('.ai-pending-chrome'));
		assert.equal(el.querySelector('.ai-pending-stage').textContent, 'Searching…');
		assert.isNotOk(el.querySelector('.ai-pending-stream'));
	});
});
