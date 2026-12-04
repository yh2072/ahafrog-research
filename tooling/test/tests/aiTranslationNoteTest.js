"use strict";

// Keeping a translation. One note per item per language, reused rather than
// duplicated -- and a reader's own excerpts are never collateral damage of a
// bulk re-run.
describe("Ahafrog.AI.TranslationNote", function () {
	var TN = () => Ahafrog.AI.TranslationNote;
	var item, attachment;

	beforeEach(async function () {
		item = await createDataObject('item', { title: 'A paper' });
		attachment = await importFileAttachment('test.pdf', { parentID: item.id });
	});

	afterEach(async function () {
		if (item) await item.eraseTx();
		item = null;
	});

	function translation(segments, language = 'zh-CN') {
		return { language, segments, degraded: false };
	}

	function seg(id, source, text, pageLabel) {
		return { id, kind: 'paragraph', pageIndex: 0, pageLabel, rects: [], source, text, error: null };
	}

	it("should write the translation as a child note of the paper", async function () {
		let note = await TN().saveDocument(attachment, translation([
			seg(0, 'First block.', '第一段', '1')
		]));
		assert.equal(note.parentItemID, item.id, 'the note belongs on the paper, not the file');
		assert.include(note.getNote(), '第一段');
	});

	it("should keep the source out of a whole-document note", async function () {
		let note = await TN().saveDocument(attachment, translation([
			seg(0, 'First block.', '第一段', '1')
		]));
		assert.notInclude(note.getNote(), 'First block.',
			'the original is one click away in the PDF; a second copy only makes this harder to read');
	});

	it("should reuse its note instead of piling up a new one each run", async function () {
		await TN().saveDocument(attachment, translation([seg(0, 'A.', '甲', '1')]));
		await TN().saveDocument(attachment, translation([seg(0, 'A.', '乙', '1')]));
		let notes = Zotero.Items.get(item.getNotes());
		assert.lengthOf(notes, 1);
		assert.include(notes[0].getNote(), '乙');
	});

	it("should keep a different language in a different note", async function () {
		await TN().saveDocument(attachment, translation([seg(0, 'A.', '中文', '1')], 'zh-CN'));
		await TN().saveDocument(attachment, translation([seg(0, 'A.', 'Deutsch', '1')], 'de'));
		assert.lengthOf(item.getNotes(), 2);
	});

	it("should keep both languages of a passage, with a way back to it", async function () {
		let note = await TN().savePassage(attachment, {
			source: 'The effect was small.',
			text: '效应很小。',
			language: 'zh-CN',
			annotation: { type: 'highlight', pageLabel: '4', position: { pageIndex: 3, rects: [[1, 2, 3, 4]] } }
		});
		let html = note.getNote();
		assert.include(html, 'The effect was small.', 'a passage is saved to be quoted later');
		assert.include(html, '效应很小。');
		assert.include(html, 'data-annotation', 'and clicking it must go back to the page it came from');
	});

	it("should not lose saved passages to a whole-document re-run", async function () {
		await TN().savePassage(attachment, {
			source: 'A quotable sentence.',
			text: '一句可引用的话。',
			language: 'zh-CN',
			annotation: { type: 'highlight', pageLabel: '4', position: { pageIndex: 3, rects: [[1, 2, 3, 4]] } }
		});
		await TN().saveDocument(attachment, translation([seg(0, 'A.', '甲', '1')]));
		let notes = Zotero.Items.get(item.getNotes());
		assert.lengthOf(notes, 1);
		assert.include(notes[0].getNote(), '一句可引用的话。',
			"losing a reader's own excerpts to a bulk action is a bug, not a tradeoff");
		assert.include(notes[0].getNote(), '甲');
	});

	it("should keep a standalone PDF's translation as a standalone note", async function () {
		// A note can only be the child of a regular item, so a PDF dragged in
		// without metadata has nothing to hang one on. Refusing would throw the
		// translation away; a loose note at least keeps it.
		let loose = await importFileAttachment('test.pdf');
		try {
			let note = await TN().saveDocument(loose, translation([seg(0, 'A.', '甲', '1')]));
			assert.isFalse(!!note.parentItemID, 'nothing to be a child of');
			assert.include(note.getNote(), '甲');

			// And found again, rather than a second one each run
			await TN().saveDocument(loose, translation([seg(0, 'A.', '乙', '1')]));
			let again = await TN().saveDocument(loose, translation([seg(0, 'A.', '丙', '1')]));
			assert.equal(again.id, note.id, 'the same loose note, not a third one');
			assert.include(again.getNote(), '丙');
		}
		finally {
			await loose.eraseTx();
		}
	});

	it("should not mix up two standalone PDFs' translations", async function () {
		let one = await importFileAttachment('test.pdf');
		let two = await importFileAttachment('wonderland_short.pdf');
		try {
			let a = await TN().saveDocument(one, translation([seg(0, 'A.', '第一份', '1')]));
			let b = await TN().saveDocument(two, translation([seg(0, 'B.', '第二份', '1')]));
			assert.notEqual(a.id, b.id,
				'without a parent to scope by, the tag is all that tells them apart');
			assert.include(a.getNote(), '第一份');
			assert.include(b.getNote(), '第二份');
		}
		finally {
			await one.eraseTx();
			await two.eraseTx();
		}
	});
});
