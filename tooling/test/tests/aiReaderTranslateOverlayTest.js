"use strict";

// The overlay, end to end in a real reader with a stubbed model. What matters
// here is not that a translation appears but that it appears *somewhere in
// particular* -- over the paragraph it translates, on the right page, and gone
// again when switched off.
describe("Ahafrog.AI.ReaderTranslateOverlay", function () {
	var win, item, attachment, reader, chatStub, structureStub;

	before(async function () {
		win = await loadZoteroPane();
		item = await createDataObject('item', { title: 'Overlaid paper' });
		attachment = await importFileAttachment('wonderland_short.pdf', { parentID: item.id });
	});

	after(async function () {
		for (let r of Zotero.Reader._readers) {
			r.close();
		}
		if (item) await item.eraseTx();
		win.close();
	});

	afterEach(async function () {
		if (reader) {
			Ahafrog.AI.ReaderTranslateOverlay.destroy(reader);
		}
		chatStub?.restore();
		structureStub?.restore();
		chatStub = structureStub = null;
		Ahafrog.AI.Translate.clearCache();
		await Ahafrog.AI.Translate.clearDocumentCache(attachment).catch(() => {});
	});

	async function openReader() {
		await Zotero.FileHandlers.open(attachment);
		reader = Zotero.Reader.getByTabID(win.Zotero_Tabs.selectedID);
		await reader._waitForReader();
		// The viewer renders after the reader itself reports ready
		await Zotero.Promise.delay(3000);
		return reader;
	}

	function stubDocument() {
		structureStub = sinon.stub(Ahafrog.AI.Context, 'getAttachmentStructure').resolves({
			catalog: {
				pages: [
					{ label: '1', viewRect: [0, 0, 612, 792], rotation: 0 },
					{ label: '2', viewRect: [0, 0, 612, 792], rotation: 0 }
				]
			},
			content: [
				{
					type: 'heading',
					content: [{ text: 'Down the Rabbit-Hole' }],
					anchor: { pageRects: [[0, 100, 700, 500, 730]] }
				},
				{
					type: 'paragraph',
					content: [{ text: 'Alice was beginning to get very tired.' }],
					anchor: { pageRects: [[0, 100, 600, 500, 680]] }
				},
				{
					type: 'paragraph',
					content: [{ text: 'So she was considering in her own mind.' }],
					anchor: { pageRects: [[1, 100, 600, 500, 680]] }
				}
			]
		});
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat')
			.resolves('[1] 掉进兔子洞\n\n[2] 爱丽丝开始觉得非常累了。\n\n[3] 于是她心里盘算着。');
	}

	it("should draw each translation over its own paragraph, then take it away", async function () {
		this.timeout(90000);
		await openReader();
		stubDocument();

		let on = await Ahafrog.AI.ReaderTranslateOverlay.toggle(reader);
		assert.isTrue(on, 'a PDF with page structure must be overlayable');

		let viewerDoc = Ahafrog.AI.ReaderPageGeometry.getViewerDocument(reader);
		let page = Ahafrog.AI.ReaderPageGeometry.getPageDiv(viewerDoc, 0);
		let blocks = [...page.querySelectorAll('.ai-translate-block')];
		assert.lengthOf(blocks, 2, 'both of page one\'s blocks, and not page two\'s');
		assert.equal(blocks[0].textContent, '掉进兔子洞');
		assert.isTrue(blocks[0].classList.contains('is-heading'));

		// Placed, not merely present. The heading's rect sits above the
		// paragraph's in PDF space, so it must sit above it on screen too --
		// the y axis is flipped between the two, and getting that backwards
		// would put every translation on the wrong half of the page.
		let headingTop = parseFloat(blocks[0].style.top);
		let paraTop = parseFloat(blocks[1].style.top);
		assert.isBelow(headingTop, paraTop, 'the heading is above the paragraph');
		assert.isAbove(parseFloat(blocks[0].style.width), 0);

		// Opaque, or the reader sees two languages at once
		let background = viewerDoc.defaultView.getComputedStyle(blocks[0]).backgroundColor;
		assert.notEqual(background, 'rgba(0, 0, 0, 0)',
			'the styles have to reach a document that loads none of ours');

		// Clicking shows what is underneath
		blocks[0].click();
		assert.isTrue(blocks[0].classList.contains('is-peeking'));
		blocks[0].click();
		assert.isFalse(blocks[0].classList.contains('is-peeking'));

		let off = await Ahafrog.AI.ReaderTranslateOverlay.toggle(reader);
		assert.isFalse(off);
		assert.lengthOf([...viewerDoc.querySelectorAll('.ai-translate-block')], 0,
			'switching off must leave the PDF exactly as it was');
	});

	it("should put the overlay back when pdf.js re-renders a page", async function () {
		this.timeout(90000);
		await openReader();
		stubDocument();
		await Ahafrog.AI.ReaderTranslateOverlay.toggle(reader);

		let viewerDoc = Ahafrog.AI.ReaderPageGeometry.getViewerDocument(reader);
		let before = Ahafrog.AI.ReaderPageGeometry.getPageDiv(viewerDoc, 0)
			.querySelectorAll('.ai-translate-block').length;
		assert.equal(before, 2);

		// Zoom wipes a page's children while keeping the element -- measured,
		// see the design's spike results
		reader._internalReader.zoomIn();
		await Zotero.Promise.delay(3000);

		let after = Ahafrog.AI.ReaderPageGeometry.getPageDiv(viewerDoc, 0)
			.querySelectorAll('.ai-translate-block').length;
		assert.equal(after, 2, 'a zoom must not be the end of the translation');
	});

	it("should open the read-through when there is nowhere to draw", async function () {
		this.timeout(90000);
		await openReader();
		structureStub = sinon.stub(Ahafrog.AI.Context, 'getAttachmentStructure').resolves(null);
		sinon.stub(Ahafrog.AI.Context, 'getAttachmentText').resolves({ pages: [], text: 'Flat text.' });
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('平铺文本。');
		let openStub = sinon.stub(Ahafrog.AI.TranslationView, 'open').resolves('tab-1');

		try {
			let on = await Ahafrog.AI.ReaderTranslateOverlay.toggle(reader);
			assert.isFalse(on, 'without geometry there is nowhere to put a translation');
			// The toolbar toggle is the only way into either surface, so a
			// document that cannot be overlaid must still get its reader to a
			// translation rather than to a message about one
			assert.isTrue(openStub.called,
				'the read-through is what the reader actually asked for');
		}
		finally {
			openStub.restore();
			Ahafrog.AI.Context.getAttachmentText.restore();
		}
	});
});
