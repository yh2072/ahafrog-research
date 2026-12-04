"use strict";

describe("AI figure recovery from local PDF", function () {
	it("renders a real PDF page as PNG without a detector", async function () {
		let pdf = await importFileAttachment('recognizePDF_test_title.pdf');
		let bytes = await Zotero.PDFWorker.renderPageImage(pdf.id, 0);
		assert.deepEqual(Array.from(bytes.slice(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
		assert.isAbove(bytes.length, 1000);
	});

	it("repairs an old placeholder into a persistent note image when the crop cache is empty", async function () {
		let parent = await createDataObject('item');
		await importFileAttachment('recognizePDF_test_title.pdf', { parentItemID: parent.id });
		let note = new Zotero.Item('note');
		note.libraryID = parent.libraryID;
		note.parentItemID = parent.id;
		note.addTag(Ahafrog.AI.Context.INSIGHT_TAG_PREFIX + '公众号文章', 1);
		note.setNote('<p>!<a href="https://example.com/fig2_placeholder.png">图2</a> 原有图注</p>');
		await note.saveTx();
		let sandbox = sinon.createSandbox();
		try {
			sandbox.stub(Ahafrog.AI.MainFigures, 'getTop').resolves([]);
			sandbox.stub(Zotero.PDFWorker, 'getFullText').resolves({ text: 'Fig. 2 | Results of neural predictivity.' });
			assert.isTrue(await Ahafrog.AI.Transformations.repairNoteFigures(note));
			let html = note.getNote();
			// A figure, not an image sharing a paragraph with its caption: the
			// block editor shows the first and drops the second
			assert.match(html, /<figure><img data-attachment-key="[A-Z0-9]{8}" alt="Figure 2"\/><figcaption>原有图注 图 2 所在原文页（PDF 第 1 页）<\/figcaption><\/figure>/);
			assert.notInclude(html, 'placeholder');
			assert.isFalse(await Ahafrog.AI.Transformations.repairNoteFigures(note));
		}
		finally {
			sandbox.restore();
		}
	});

	it("drops a reference to a figure the PDF does not have, and keeps its caption", async function () {
		let parent = await createDataObject('item');
		await importFileAttachment('recognizePDF_test_title.pdf', { parentItemID: parent.id });
		let note = new Zotero.Item('note');
		note.libraryID = parent.libraryID;
		note.parentItemID = parent.id;
		note.addTag(Ahafrog.AI.Context.INSIGHT_TAG_PREFIX + '公众号文章', 1);
		note.setNote('<p>前文</p><figure><img src="zotero://attachment/figure-7" alt="Figure 7"/><figcaption>图7说明</figcaption></figure>');
		await note.saveTx();
		let sandbox = sinon.createSandbox();
		try {
			sandbox.stub(Ahafrog.AI.MainFigures, 'getTop').resolves([]);
			sandbox.stub(Zotero.PDFWorker, 'getFullText').resolves({ text: 'No captions here.' });
			assert.isTrue(await Ahafrog.AI.Transformations.repairNoteFigures(note));
			assert.include(note.getNote(), '<p>前文</p><p>图7说明</p>');
			assert.notInclude(note.getNote(), 'figure-7');
			// Nothing left to send a later opening back through the PDF
			assert.isFalse(await Ahafrog.AI.Transformations.repairNoteFigures(note));
		}
		finally {
			sandbox.restore();
		}
	});
});
