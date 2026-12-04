"use strict";

// Reading Mode translation that "did not save": the cache was written only
// once the whole paper was through, and a rejected key was retried paragraph
// by paragraph until the page was all dashes. The model is stubbed.
describe("Ahafrog.AI.Reflow translation persistence", function () {
	var item, attachment, stub, doc;

	// Long enough that each is a request of its own
	let block = (id, word) => ({ id, kind: 'para', text: `${word} `.repeat(500).trim(), pageIndex: 0 });

	beforeEach(async function () {
		Ahafrog.AI.Translate.clearCache();
		item = await createDataObject('item');
		attachment = await importFileAttachment('test.pdf', { parentID: item.id });
		doc = { version: 2, blocks: [block(0, 'alpha'), block(1, 'bravo'), block(2, 'charlie')], outline: [] };
	});

	afterEach(async function () {
		stub?.restore();
		Ahafrog.AI.Translate.clearCache();
		await item.eraseTx();
	});

	async function savedOnDisk() {
		let path = PathUtils.join(
			Zotero.Attachments.getStorageDirectory(attachment).path, '.zotero-ai-reflow.json');
		if (!(await IOUtils.exists(path))) {
			return [];
		}
		return Object.values(JSON.parse(await IOUtils.readUTF8(path)).translations['zh-CN'] || {});
	}

	it("keeps what was translated before a later request failed", async function () {
		let calls = 0;
		stub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async () => {
			if (++calls > 1) {
				throw new Ahafrog.AI.Provider.Error('no connection', { fatal: true });
			}
			return '第一段';
		});
		let error = await getPromiseError(
			Ahafrog.AI.Reflow.translate(attachment, doc, { to: 'zh-CN' }));
		assert.include(error.message, 'no connection');
		assert.deepEqual(await savedOnDisk(), ['第一段']);
	});

	it("stops at the first rejected key rather than trying every paragraph", async function () {
		stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
			.rejects(new Ahafrog.AI.Provider.Error('rejected the API key', { status: 401 }));
		let error = await getPromiseError(
			Ahafrog.AI.Reflow.translate(attachment, doc, { to: 'zh-CN' }));
		assert.include(error.message, 'API key');
		assert.equal(stub.callCount, 1);
	});

	it("carries on past a failure that is only about one paragraph", async function () {
		let calls = 0;
		stub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async () => {
			if (++calls === 2) {
				throw new Ahafrog.AI.Provider.Error('context too long', { status: 400 });
			}
			return `译文${calls}`;
		});
		await Ahafrog.AI.Reflow.translate(attachment, doc, { to: 'zh-CN' });
		assert.sameMembers(await savedOnDisk(), ['译文1', '译文3']);
	});
});
