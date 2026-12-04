"use strict";

// Main figures in the notebook's own panes -- the thumbnail beside each paper
// and the figures grid. Both read from the cache only: this runs on every
// scope change, and extraction is minutes of work per paper.
describe("AI notebook figures", function () {
	var win, collection, item, attachment;

	before(async function () {
		win = await loadZoteroPane();
		// Once an earlier suite has started the background preparer, importing
		// the PDF below queues a real figure extraction; offline it caches an
		// empty result, and this suite's own ensure() joins that run
		Zotero.Prefs.set('ahafrog.prepareOnImport', false);
		collection = await createDataObject('collection');
		item = await createDataObject('item', {
			title: 'Paper with a figure',
			collections: [collection.id]
		});
		attachment = await importFileAttachment('test.pdf', { parentID: item.id });
	});

	after(async function () {
		Zotero.Prefs.clear('ahafrog.prepareOnImport');
		if (collection) await collection.eraseTx();
		if (item) await item.eraseTx();
		win.close();
	});

	// Each notebook opens its own tab, and every one of them leaves an
	// <ai-notebook> in the document -- querySelector would keep returning the
	// first one opened, which is not the notebook under test
	async function openNotebook(collectionID = collection.id) {
		let tabID = await Ahafrog.AI.Notebook.open(collectionID, { win });
		let el = null;
		await waitForCallback(() => {
			let candidates = [...win.document.querySelectorAll('ai-notebook')];
			el = candidates.find(c => c.collectionID == collectionID && c._session);
			return el;
		}, 50, 10);
		return { tabID, el };
	}

	it("should show a paper's cached figure beside its title", async function () {
		this.timeout(45000);
		let png = new Uint8Array([
			137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
			0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137
		]);
		await Ahafrog.AI.MainFigures.ensure(attachment, {
			detect: async () => [{ page: 1, box: [1, 2, 3, 4], conf: 0.95, bytes: png }],
			assignNumbers: async cands => new Map([[cands[0].candId, 1]])
		});

		let { el } = await openNotebook();
		await waitForCallback(
			() => el.querySelector('.ai-notebook-source-thumb img'),
			100,
			15
		);
		let thumb = el.querySelector('.ai-notebook-source-thumb img');
		assert.ok(thumb, 'the source row should carry the paper\'s figure');
		assert.match(thumb.src, /^data:image\//);
	});

	it("should list the figure in the figures pane", async function () {
		this.timeout(45000);
		let { el } = await openNotebook();
		await waitForCallback(
			() => el.querySelector('.ai-notebook-figure img'),
			100,
			15
		);
		let cells = el.querySelectorAll('.ai-notebook-figure');
		assert.isAtLeast(cells.length, 1);
		assert.include(cells[0].title, 'Paper with a figure');
		assert.include(cells[0].title, 'Fig. 1');
	});

	it("should keep the pane out of the way when nothing is cached", async function () {
		this.timeout(45000);
		// A collection whose papers have no figures yet is the normal first
		// state; an empty grid with a heading would just be clutter
		let empty = await createDataObject('collection');
		await createDataObject('item', { title: 'No figures', collections: [empty.id] });
		let { el } = await openNotebook(empty.id);
		await Zotero.Promise.delay(500);
		assert.isTrue(el.querySelector('.ai-notebook-figure-grid').hidden);
		await empty.eraseTx();
	});

	it("should say when a collection's papers simply have no figures", async function () {
		this.timeout(45000);
		// Hiding the pane made "not extracted yet", "extracted, none found"
		// and "extraction broke" the same blank space -- the user reported
		// exactly that as "nothing shows up"
		let bare = await createDataObject('collection');
		let paper = await createDataObject('item', { title: 'Text only', collections: [bare.id] });
		await importFileAttachment('test.pdf', { parentID: paper.id });

		let { el } = await openNotebook(bare.id);
		await waitForCallback(() => el._figuresState === 'done', 200, 30);
		await el._renderFigures();

		let empty = el.querySelector('.ai-notebook-figures-empty');
		assert.isFalse(empty.hidden, 'an empty result must state itself');
		assert.equal(empty.getAttribute('data-l10n-id'), 'ai-notebook-figures-none');
		await bare.eraseTx();
		await paper.eraseTx();
	});

	it("should stay quiet while extraction is still running", async function () {
		this.timeout(45000);
		// Before extraction finishes there is nothing to claim; the status
		// line carries the progress instead
		let pending = await createDataObject('collection');
		let { el } = await openNotebook(pending.id);
		el._figuresState = 'extracting';
		await el._renderFigures();
		assert.isTrue(el.querySelector('.ai-notebook-figures-empty').hidden);
		assert.isTrue(el.querySelector('.ai-notebook-figures-title').hidden);
		await pending.eraseTx();
	});
});