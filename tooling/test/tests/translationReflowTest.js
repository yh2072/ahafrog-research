"use strict";

// The reflow engine: figure placement, the cache, and translation that only
// pays for what is missing. The structure is stubbed -- reading order has its
// own test (pdfStructureTest) -- so these are about what is built on it.
describe("Ahafrog.AI.Reflow", function () {
	var item, attachment, structureStub, chatStub, ledgerStub;

	function block(type, text, pageIndex, extra = {}) {
		return { type, content: [{ text }], anchor: { pageRects: [[pageIndex, 72, 600, 540, 690]] }, ...extra };
	}

	function structure(content) {
		return {
			catalog: { pages: [{ label: '1' }, { label: '2' }], outline: [] },
			content
		};
	}

	before(async function () {
		item = await createDataObject('item', { title: 'A reflowed paper' });
		attachment = await importFileAttachment('test.pdf', { parentID: item.id });
	});

	after(async function () {
		if (item) await item.eraseTx();
	});

	beforeEach(async function () {
		await Ahafrog.AI.Reflow.clearCache(attachment);
		ledgerStub = sinon.stub(Ahafrog.AI.Ledger, 'record').resolves('event');
	});

	afterEach(async function () {
		structureStub?.restore();
		chatStub?.restore();
		ledgerStub?.restore();
		structureStub = chatStub = ledgerStub = null;
		Ahafrog.AI.Translate.clearCache();
		await Ahafrog.AI.Reflow.clearCache(attachment);
	});

	describe("#placeFigures()", function () {
		let blocks = [
			{ id: 0, kind: 'heading', text: '1 Introduction', pageIndex: 0 },
			{ id: 1, kind: 'para', text: 'Nothing to see.', pageIndex: 0 },
			{ id: 2, kind: 'para', text: 'As Figure 2 shows, and Fig. 1a too.', pageIndex: 1 },
			{ id: 3, kind: 'para', text: 'Figure 21 is a different figure.', pageIndex: 1 },
			{ id: 4, kind: 'caption', text: 'Figure 3: Unmentioned.', pageIndex: 2, figure: { type: 'figure', number: 3 } },
			{ id: 5, kind: 'para', text: 'Last page.', pageIndex: 3 }
		];

		it("should put a figure after the first paragraph that mentions it", function () {
			let [one, two] = Ahafrog.AI.Reflow.placeFigures(blocks, [
				{ number: 1, pageIndex: 3 },
				{ number: 2, pageIndex: 3 }
			]);
			assert.equal(one.afterBlockId, 2, '"Fig. 1a" mentions figure 1');
			assert.equal(two.afterBlockId, 2);
		});

		it("should fall back to the caption, then to the figure's page", function () {
			let [three, four] = Ahafrog.AI.Reflow.placeFigures(blocks, [
				{ number: 3, pageIndex: 2 },
				{ number: 4, pageIndex: 3 }
			]);
			assert.equal(three.afterBlockId, 3, 'just before its caption');
			assert.equal(three.captionBlockId, 4);
			assert.equal(three.caption, 'Figure 3: Unmentioned.');
			assert.equal(four.afterBlockId, 5, 'unmentioned and uncaptioned: its own page');
		});
	});

	it("should convert once and serve the cache after that", async function () {
		structureStub = sinon.stub(Ahafrog.AI.Context, 'getAttachmentStructure').resolves(structure([
			block('heading', '1 Introduction', 0),
			block('paragraph', 'The first paragraph.', 0)
		]));
		let first = await Ahafrog.AI.Reflow.get(attachment);
		assert.isFalse(first.cached);
		assert.lengthOf(first.blocks, 2);
		let second = await Ahafrog.AI.Reflow.get(attachment);
		assert.isTrue(second.cached, 'opening it again reads the file beside the attachment');
		assert.equal(structureStub.callCount, 1);
		assert.deepEqual(second.blocks.map(b => b.text), first.blocks.map(b => b.text));
	});

	it("should translate only what has no translation yet, and say so in the ledger", async function () {
		structureStub = sinon.stub(Ahafrog.AI.Context, 'getAttachmentStructure').resolves(structure([
			block('heading', '1 Introduction', 0),
			block('paragraph', 'The first paragraph.', 0),
			block('math', 'E = mc^2 (1)', 0),
			block('paragraph', 'The second paragraph.', 1)
		]));
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('[1] 1 引言\n\n[2] 第一段。\n\n[3] 第二段。');

		let doc = await Ahafrog.AI.Reflow.get(attachment);
		let translations = await Ahafrog.AI.Reflow.translate(attachment, doc);
		assert.equal(chatStub.callCount, 1);
		assert.equal(translations.get(0), '1 引言');
		assert.equal(translations.get(3), '第二段。');
		assert.isFalse(translations.has(2), 'equations are never translated');

		// Ledger: an AI translation, from the pages it read
		assert.isTrue(ledgerStub.calledOnce);
		let event = ledgerStub.firstCall.args[0];
		assert.equal(event.action, 'translate');
		assert.equal(event.actor.kind, 'ai');
		assert.sameMembers(event.inputs, [`item:${attachment.key}#p1`, `item:${attachment.key}#p2`]);

		// Reopened: the translation is there and costs nothing
		let again = await Ahafrog.AI.Reflow.get(attachment);
		assert.isTrue(again.cached);
		assert.equal(Ahafrog.AI.Reflow.translationsFor(again).get(1), '第一段。');
		await Ahafrog.AI.Reflow.translate(attachment, again);
		assert.equal(chatStub.callCount, 1, 'nothing missing, nothing sent');

		// One paragraph changed: only it goes to the model
		structureStub.resolves(structure([
			block('heading', '1 Introduction', 0),
			block('paragraph', 'The first paragraph, revised.', 0),
			block('paragraph', 'The second paragraph.', 1)
		]));
		chatStub.resolves('第一段（修订）。');
		let rebuilt = await Ahafrog.AI.Reflow.get(attachment, { force: true });
		let after = await Ahafrog.AI.Reflow.translate(attachment, rebuilt);
		assert.equal(chatStub.callCount, 2);
		assert.include(chatStub.secondCall.args[0].messages[1].content, 'revised');
		assert.notInclude(chatStub.secondCall.args[0].messages[1].content, 'second');
		assert.equal(after.get(1), '第一段（修订）。');
		assert.equal(after.get(2), '第二段。');
	});

	it("should translate a single paragraph on its own", async function () {
		structureStub = sinon.stub(Ahafrog.AI.Context, 'getAttachmentStructure').resolves(structure([
			block('paragraph', 'One.', 0),
			block('paragraph', 'Two.', 0)
		]));
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('二。');
		let doc = await Ahafrog.AI.Reflow.get(attachment);
		let translations = await Ahafrog.AI.Reflow.translate(attachment, doc, { blockIds: [1] });
		assert.equal(chatStub.callCount, 1);
		assert.equal(translations.get(1), '二。');
		assert.isFalse(translations.has(0));
	});

	it("should export Markdown with headings, lists and tables intact", async function () {
		structureStub = sinon.stub(Ahafrog.AI.Context, 'getAttachmentStructure').resolves({
			catalog: { pages: [{ label: '1' }], outline: [] },
			content: [
				block('heading', '2.1 Data', 0),
				{ type: 'paragraph', content: [{ text: 'Plain ' }, { text: 'bold', style: { bold: true } }, { text: ' and x' }, { text: '2', style: { sup: true } }], anchor: { pageRects: [[0, 1, 2, 3, 4]] } },
				{ type: 'list', ordered: true, content: [
					{ type: 'listitem', content: [{ text: 'first' }], anchor: {} },
					{ type: 'listitem', content: [{ text: 'second' }], anchor: {} }
				], anchor: { pageRects: [[0, 1, 2, 3, 4]] } },
				{ type: 'table', content: [
					{ type: 'tablerow', content: [{ type: 'tablecell', content: [block('paragraph', 'a', 0)], anchor: {} }, { type: 'tablecell', content: [block('paragraph', 'b', 0)], anchor: {} }], anchor: {} },
					{ type: 'tablerow', content: [{ type: 'tablecell', content: [block('paragraph', '1', 0)], anchor: {} }, { type: 'tablecell', content: [block('paragraph', '2', 0)], anchor: {} }], anchor: {} }
				], anchor: { pageRects: [[0, 1, 2, 3, 4]] } },
				block('math', 'a + b = c', 0)
			]
		});
		let doc = await Ahafrog.AI.Reflow.get(attachment);
		let markdown = Ahafrog.AI.Reflow.toMarkdown(doc);
		assert.include(markdown, '## 2.1 Data');
		assert.include(markdown, 'Plain **bold** and x<sup>2</sup>');
		assert.include(markdown, '1. first\n2. second');
		assert.include(markdown, '| a | b |\n| --- | --- |\n| 1 | 2 |');
		assert.include(markdown, '$$\na + b = c\n$$');
	});
});
