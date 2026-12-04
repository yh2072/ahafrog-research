"use strict";

describe("Ahafrog.AI.Studio.Store", function () {
	var S, C;

	before(function () {
		S = Ahafrog.AI.Studio.Store;
		C = Ahafrog.AI.Studio.Constraints;
	});

	it("should save the artifact as an attachment item", async function () {
		let item = await S.save({
			html: '<html><body><h1>汇报</h1></body></html>',
			constraints: [],
			title: '组会汇报'
		});
		assert.isTrue(item.isAttachment());
		assert.equal(item.getField('title'), '组会汇报');
		assert.equal(item.attachmentContentType, 'text/html');
	});

	it("should round-trip the html", async function () {
		let html = '<html><body><h1>你好</h1></body></html>';
		let item = await S.save({ html, constraints: [], title: 't' });
		let loaded = await S.load(item);
		assert.include(loaded.html, '你好');
	});

	it("should round-trip the constraint list", async function () {
		let constraints = [
			C.create({ kind: 'brief', text: '换配色', origin: 'typed' })
		];
		let item = await S.save({ html: '<html></html>', constraints, title: 't' });
		let loaded = await S.load(item);
		assert.deepEqual(loaded.constraints, constraints);
	});

	it("should return an empty list when no constraints file exists", async function () {
		let item = await S.save({ html: '<html></html>', constraints: [], title: 't' });
		let dir = Zotero.Attachments.getStorageDirectory(item).path;
		await IOUtils.remove(PathUtils.join(dir, 'constraints.json'), { ignoreAbsent: true });
		let loaded = await S.load(item);
		assert.deepEqual(loaded.constraints, []);
	});

	it("should overwrite constraints without touching the html", async function () {
		let item = await S.save({
			html: '<html><body>原文</body></html>',
			constraints: [],
			title: 't'
		});
		await S.saveConstraints(item, [
			C.create({ kind: 'brief', text: '新的', origin: 'typed' })
		]);
		let loaded = await S.load(item);
		assert.include(loaded.html, '原文');
		assert.lengthOf(loaded.constraints, 1);
	});

	it("should overwrite the html without touching the constraints", async function () {
		let item = await S.save({
			html: '<html><body>第一版</body></html>',
			constraints: [C.create({ kind: 'brief', text: '保留我', origin: 'typed' })],
			title: 't'
		});
		await S.saveHTML(item, '<html><body>第二版</body></html>');
		let loaded = await S.load(item);
		assert.include(loaded.html, '第二版');
		assert.notInclude(loaded.html, '第一版');
		assert.lengthOf(loaded.constraints, 1);
		assert.equal(loaded.constraints[0].text, '保留我');
	});

	it("should attach to a parent item when one is given", async function () {
		let parent = await createDataObject('item', { itemType: 'journalArticle' });
		let item = await S.save({
			html: '<html></html>', constraints: [], title: 't',
			parentItemID: parent.id
		});
		assert.equal(item.parentItemID, parent.id);
	});

	// 修正案要求 artifact 从附件 URL 加载而非 document.write，因此这个 URL 必须可构造
	it("should expose a zotero://attachment URL for the saved item", async function () {
		let item = await S.save({ html: '<html></html>', constraints: [], title: 't' });
		let url = S.getURL(item);
		assert.match(url, /^zotero:\/\/attachment\/[^/]+\/items\/[A-Z0-9]{8}\/$/);
	});

	describe("chat log", function () {
		it("should round-trip chat entries beside the attachment", async function () {
			let item = await S.save({ html: '<html></html>', title: 'chat 测试' });
			let entries = [
				{ at: 1, role: 'user', text: '第二页改标题' },
				{ at: 2, role: 'system', event: 'patched', slides: [1] }
			];
			await S.saveChat(item, entries);
			assert.deepEqual(await S.loadChat(item), entries);
		});

		it("should return an empty array when no chat was saved", async function () {
			let item = await S.save({ html: '<html></html>', title: '无 chat' });
			assert.deepEqual(await S.loadChat(item), []);
		});
	});
});
