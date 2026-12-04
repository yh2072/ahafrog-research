"use strict";

describe("Ahafrog.AI.FigureExplain caching", function () {
	var item, attachment, chat;

	// A 1x1 PNG. The vision model is stubbed, so the bytes only have to be a
	// readable file that loadFigure() can turn into a data URL.
	const PNG = new Uint8Array([
		0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D,
		0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
		0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00,
		0x0A, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
		0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00, 0x00, 0x00, 0x00, 0x49,
		0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82
	]);

	const WALKTHROUGH = JSON.stringify({
		summary: 'A bar chart.',
		steps: [{ title: 'Axes', detail: 'Time on x.', x: 5, y: 5 }]
	});

	async function seedManifest() {
		let stat = await Ahafrog.AI.MainFigures.getSourceStat(attachment);
		await Ahafrog.AI.MainFigures.writeManifest(attachment, {
			version: await _manifestVersion(),
			source: stat,
			figures: [{
				id: 'fig1', number: 1, page: 1, box: [0, 0, 10, 10],
				conf: 0.9, file: 'mains/fig1.png'
			}]
		});
		let dir = await Ahafrog.AI.MainFigures.cacheDirForAttachment(attachment);
		await IOUtils.write(PathUtils.join(dir, 'mains', 'fig1.png'), PNG);
	}

	// The manifest version is private to MainFigures; read it back from a
	// manifest that module wrote rather than hard-coding a number that will
	// drift.
	async function _manifestVersion() {
		let existing = await Ahafrog.AI.MainFigures.readManifest(attachment);
		return existing ? existing.version : 4;
	}

	beforeEach(async function () {
		item = await createDataObject('item', { title: 'Figure paper' });
		attachment = await importFileAttachment('test.pdf', { parentID: item.id });
		await seedManifest();
	});

	afterEach(async function () {
		if (chat) {
			chat.restore();
			chat = null;
		}
		if (item) {
			await item.eraseTx();
			item = null;
		}
	});

	it("reads the vision model once and reuses the result", async function () {
		chat = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(WALKTHROUGH);

		let first = await Ahafrog.AI.FigureExplain.ensure(attachment, 'fig1');
		let second = await Ahafrog.AI.FigureExplain.ensure(attachment, 'fig1');

		assert.equal(chat.callCount, 1, "the second call came from cache");
		assert.equal(first.summary, 'A bar chart.');
		assert.deepEqual(second, first);
	});

	it("regenerates when asked to refresh", async function () {
		chat = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(WALKTHROUGH);

		await Ahafrog.AI.FigureExplain.ensure(attachment, 'fig1');
		await Ahafrog.AI.FigureExplain.ensure(attachment, 'fig1', { refresh: true });

		assert.equal(chat.callCount, 2);
	});

	it("makes the result readable without generating", async function () {
		chat = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(WALKTHROUGH);
		await Ahafrog.AI.FigureExplain.ensure(attachment, 'fig1');

		let cached = await Ahafrog.AI.FigureExplain.read(attachment);
		assert.property(cached, 'fig1');
		assert.equal(cached.fig1.summary, 'A bar chart.');
	});

	it("drops an anchor that is not in the paper but keeps its step", async function () {
		chat = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(JSON.stringify({
			summary: 'S',
			steps: [{
				title: 'T', detail: 'D', x: 1, y: 1,
				anchor: 'This sentence is nowhere in the document at all'
			}]
		}));

		let result = await Ahafrog.AI.FigureExplain.ensure(attachment, 'fig1');
		assert.lengthOf(result.steps, 1, "the step survives");
		assert.isNull(result.steps[0].anchor, "the unprovable quote does not");
	});

	it("throws for a figure id the manifest does not have", async function () {
		chat = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(WALKTHROUGH);
		let threw = false;
		try {
			await Ahafrog.AI.FigureExplain.ensure(attachment, 'nope');
		}
		catch (e) {
			threw = true;
		}
		assert.isTrue(threw);
		assert.isFalse(chat.called, "no model call for a figure that isn't there");
	});

	// A failed generation must leave nothing behind, or the retry the user
	// makes next silently returns the failure.
	it("caches nothing when the model fails", async function () {
		chat = sinon.stub(Ahafrog.AI.Provider, 'chat').rejects(new Error('vision down'));

		let threw = false;
		try {
			await Ahafrog.AI.FigureExplain.ensure(attachment, 'fig1');
		}
		catch (e) {
			threw = true;
		}
		assert.isTrue(threw);
		assert.notProperty(await Ahafrog.AI.FigureExplain.read(attachment), 'fig1');
	});

	it("caches nothing when the reply is not a walkthrough", async function () {
		chat = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('I cannot help with that.');

		let threw = false;
		try {
			await Ahafrog.AI.FigureExplain.ensure(attachment, 'fig1');
		}
		catch (e) {
			threw = true;
		}
		assert.isTrue(threw);
		assert.notProperty(await Ahafrog.AI.FigureExplain.read(attachment), 'fig1');
	});

	it("invalidates when the source PDF changes", async function () {
		chat = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(WALKTHROUGH);
		await Ahafrog.AI.FigureExplain.ensure(attachment, 'fig1');
		assert.equal(chat.callCount, 1);

		// Same freshness rule MainFigures uses -- mtime and size against the
		// source file, so crops and walkthroughs invalidate together
		let path = await attachment.getFilePathAsync();
		let bytes = await IOUtils.read(path);
		await IOUtils.write(path, new Uint8Array([...bytes, 0x20]));

		await Ahafrog.AI.FigureExplain.ensure(attachment, 'fig1');
		assert.equal(chat.callCount, 2, "a replaced PDF is read again");
	});
});
