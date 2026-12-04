"use strict";

// Whole-document translation. The unit is the block, and the numbering that
// comes back is the only thing tying a translation to the paragraph it belongs
// to -- so most of this file is about what happens when that numbering is
// wrong.
describe("Ahafrog.AI.Translate document", function () {
	var TR = () => Ahafrog.AI.Translate;
	var item, attachment, chatStub, structureStub, textStub;

	before(async function () {
		item = await createDataObject('item', { title: 'Translatable paper' });
		attachment = await importFileAttachment('test.pdf', { parentID: item.id });
	});

	after(async function () {
		if (item) await item.eraseTx();
	});

	afterEach(async function () {
		chatStub?.restore();
		structureStub?.restore();
		textStub?.restore();
		chatStub = structureStub = textStub = null;
		TR().clearCache();
		await TR().clearDocumentCache(attachment).catch(() => {});
	});

	function para(text, pageIndex) {
		return {
			type: 'paragraph',
			content: [{ text }],
			anchor: { pageRects: [[pageIndex, 72, 600, 540, 690]] }
		};
	}

	function stubStructure(texts) {
		structureStub = sinon.stub(Ahafrog.AI.Context, 'getAttachmentStructure').resolves({
			catalog: { pages: [{ label: '1', viewRect: [0, 0, 612, 792] }] },
			content: texts.map(t => para(t, 0))
		});
	}

	// The model is asked for "[1] ...\n\n[2] ..." and answers in kind
	function numbered(count, prefix = '译文') {
		return Array.from({ length: count }, (_, i) => `[${i + 1}] ${prefix}${i + 1}`).join('\n\n');
	}

	it("should translate every segment and keep it beside its source", async function () {
		stubStructure(['First block.', 'Second block.']);
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(numbered(2));

		let doc = await TR().translateStructured(attachment);
		assert.lengthOf(doc.segments, 2);
		assert.equal(doc.segments[0].source, 'First block.');
		assert.equal(doc.segments[0].text, '译文1');
		assert.equal(doc.segments[1].source, 'Second block.');
		assert.equal(doc.segments[1].text, '译文2');
		assert.isFalse(doc.degraded);
	});

	it("should halve a batch that comes back miscounted, not accept it", async function () {
		stubStructure(['A one.', 'B two.', 'C three.', 'D four.']);
		let calls = [];
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async (opts) => {
			let asked = (opts.messages[1].content.match(/^\[\d+\]/gm) || []).length;
			calls.push(asked);
			// Drop one from the first, full-size batch. A translation silently
			// shifted by one paragraph is undetectable to the reader.
			return asked === 4 ? numbered(3) : numbered(asked);
		});

		let doc = await TR().translateStructured(attachment);
		assert.include(calls, 4, 'it tries the whole batch first');
		assert.include(calls, 2, 'then halves it');
		assert.equal(doc.segments[0].text, '译文1');
		assert.equal(doc.segments[3].text, '译文2', 'the second half is numbered from one again');
		assert.isTrue(doc.segments.every(s => !s.error));
	});

	it("should leave one segment untranslated rather than misplace it", async function () {
		stubStructure(['A one.', 'B two.']);
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async (opts) => {
			let asked = (opts.messages[1].content.match(/^\[\d+\]/gm) || []).length;
			if (asked > 1) {
				return numbered(asked - 1);
			}
			// A lone segment goes through the single-passage path, which has no
			// numbering to get wrong -- fail it outright
			throw new Error('provider exploded');
		});

		let doc = await TR().translateStructured(attachment);
		assert.isNull(doc.segments[0].text);
		assert.isOk(doc.segments[0].error, 'a failure the reader can see beats a lie');
		assert.isNull(doc.segments[1].text);
	});

	it("should not let one failed segment cost the rest of the document", async function () {
		stubStructure(['A one.', 'B two.']);
		let seen = 0;
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async (opts) => {
			let asked = (opts.messages[1].content.match(/^\[\d+\]/gm) || []).length;
			if (asked > 1) {
				return numbered(asked - 1);
			}
			seen++;
			if (seen === 1) {
				throw new Error('provider exploded');
			}
			return '第二段';
		});

		let doc = await TR().translateStructured(attachment);
		assert.isOk(doc.segments[0].error);
		assert.equal(doc.segments[1].text, '第二段');
	});

	it("should report progress so a long document isn't a blank wait", async function () {
		stubStructure(['A.', 'B.', 'C.']);
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(numbered(3));
		let seen = [];
		await TR().translateStructured(attachment, { onProgress: r => seen.push(r) });
		let last = seen[seen.length - 1];
		assert.equal(last.total, 3);
		assert.equal(last.done, 3);
		assert.isArray(last.segments, 'the finished segments travel with the count');
	});

	it("should reuse a saved translation instead of paying again", async function () {
		stubStructure(['Only block.']);
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('缓存内容');
		await TR().translateStructured(attachment);
		let after = chatStub.callCount;

		let second = await TR().translateStructured(attachment);
		assert.equal(chatStub.callCount, after,
			're-translating a whole document is the expensive mistake here');
		assert.equal(second.segments[0].text, '缓存内容');
		assert.isTrue(second.cached);
	});

	it("should ignore a cache from the page-shaped format", async function () {
		// A cache that predates alignment cannot answer the questions the
		// overlay asks, and half-reading it would be worse than redoing it
		let path = PathUtils.join(
			Zotero.Attachments.getStorageDirectory(attachment).path,
			'.zotero-ai-translation.json'
		);
		await Zotero.File.createDirectoryIfMissingAsync(PathUtils.parent(path));
		await IOUtils.writeUTF8(path, JSON.stringify({
			version: 1, language: Zotero.locale, pages: [{ number: 1, text: 'old' }]
		}));

		stubStructure(['Only block.']);
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('新内容');
		let doc = await TR().translateStructured(attachment);
		assert.equal(doc.segments[0].text, '新内容');
	});

	it("should still translate a document with no structured pack", async function () {
		structureStub = sinon.stub(Ahafrog.AI.Context, 'getAttachmentStructure').resolves(null);
		textStub = sinon.stub(Ahafrog.AI.Context, 'getAttachmentText').resolves({
			pages: [], text: 'Flat paragraph one.\n\nFlat paragraph two.'
		});
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('整段译文');

		let doc = await TR().translateStructured(attachment);
		assert.isTrue(doc.degraded, 'no geometry, so no overlay -- but still a translation');
		assert.isAbove(doc.segments.length, 0);
		assert.deepEqual(doc.segments[0].rects, []);
	});

	it("should say so when there is no text at all", async function () {
		structureStub = sinon.stub(Ahafrog.AI.Context, 'getAttachmentStructure').resolves(null);
		textStub = sinon.stub(Ahafrog.AI.Context, 'getAttachmentText').resolves({ pages: [], text: '' });
		let error = null;
		try {
			await TR().translateStructured(attachment);
		}
		catch (e) {
			error = e;
		}
		assert.isOk(error, 'a scanned PDF should say it is a scan, not render blank');
		assert.match(error.message, /No text could be extracted/);
	});
});
