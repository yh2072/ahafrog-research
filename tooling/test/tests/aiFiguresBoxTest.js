"use strict";

describe("ai-figures-box", function () {
	var win, doc, box, item, attachment, getTop;

	before(async function () {
		win = await loadZoteroPane();
		doc = win.document;
	});

	after(function () {
		win.close();
	});

	beforeEach(async function () {
		item = await createDataObject('item', { title: 'Figure paper' });
		attachment = await importFileAttachment('test.pdf', { parentID: item.id });
		box = doc.createXULElement('ai-figures-box');
		doc.documentElement.append(box);
	});

	afterEach(async function () {
		if (getTop) {
			getTop.restore();
			getTop = null;
		}
		box.remove();
		doc.querySelectorAll('ai-figure-viewer').forEach(v => v.remove());
		if (item) {
			await item.eraseTx();
			item = null;
		}
	});

	function stubFigures(figures) {
		getTop = sinon.stub(Ahafrog.AI.MainFigures, 'getTop').resolves(figures);
	}

	const TWO = [
		{ id: 'fig1', number: 1, page: 1, conf: 0.9,
			dataURL: 'data:image/png;base64,iVBORw0KGgo=' },
		{ id: 'fig2', number: 2, page: 3, conf: 0.8,
			dataURL: 'data:image/png;base64,iVBORw0KGgo=' }
	];

	it("lists the item's figures as thumbnails", async function () {
		stubFigures(TWO);
		box.item = item;
		await box.render();

		let thumbs = box.querySelectorAll('.ai-figures-thumb');
		assert.lengthOf(thumbs, 2);
		assert.equal(thumbs[0].dataset.figureId, 'fig1');
	});

	it("labels each thumbnail with its figure number", async function () {
		stubFigures(TWO);
		box.item = item;
		await box.render();

		// Fluent fills the label, so let it run before reading it
		let nodes = [...box.querySelectorAll('.ai-figures-label')];
		await box.ownerDocument.l10n.translateElements(nodes);
		let labels = nodes.map(el => el.textContent);
		assert.include(labels.join(' '), '1');
		assert.include(labels.join(' '), '2');
	});

	// An empty box reads as broken. Say there is nothing rather than show
	// nothing.
	it("says so when the item has no figures", async function () {
		stubFigures([]);
		box.item = item;
		await box.render();

		assert.lengthOf(box.querySelectorAll('.ai-figures-thumb'), 0);
		assert.isNotNull(box.querySelector('.ai-figures-empty'));
	});

	it("survives an attachment with no cache yet", async function () {
		getTop = sinon.stub(Ahafrog.AI.MainFigures, 'getTop')
			.rejects(new Error('no cache'));
		box.item = item;
		await box.render();

		assert.isNotNull(box.querySelector('.ai-figures-empty'),
			"a missing cache is not an error the user needs to see");
	});

	it("offers to extract the figures of a paper nobody has looked at", async function () {
		stubFigures([]);
		let ensure = sinon.stub(Ahafrog.AI.MainFigures, 'ensure').resolves({ figures: [] });
		try {
			box.item = item;
			await box.render();
			let button = box.querySelector('.ai-figures-extract');
			assert.isFalse(button.hidden);

			button.click();
			// The empty answer stays "not looked yet" under a stub, so the
			// button coming back is how the run is known to be over
			await waitForCallback(() => !button.hidden && !button.disabled, 50, 5);
			assert.include(ensure.getCalls().map(c => c.args[0].id), attachment.id,
				`ensure calls: ${ensure.callCount}`);
		}
		finally {
			ensure.restore();
		}
	});

	it("opens the viewer on the figure that was clicked", async function () {
		stubFigures(TWO);
		box.item = item;
		await box.render();

		let opened = null;
		let open = sinon.stub(Ahafrog.AI.FigureExplain, 'ensure')
			.callsFake(async (att, figureId) => {
				opened = figureId;
				return { summary: 'S', steps: [] };
			});
		try {
			box.querySelectorAll('.ai-figures-thumb')[1].click();
			await waitForCallback(() => opened !== null, 50, 5);
		}
		finally {
			open.restore();
		}

		assert.equal(opened, 'fig2');
		let viewer = doc.querySelector('ai-figure-viewer');
		assert.isNotNull(viewer);
		assert.isFalse(viewer.hidden);
	});

	it("renders nothing at all for an item with no attachment", async function () {
		let bare = await createDataObject('item', { title: 'No file' });
		try {
			stubFigures(TWO);
			box.item = bare;
			await box.render();
			assert.lengthOf(box.querySelectorAll('.ai-figures-thumb'), 0);
		}
		finally {
			await bare.eraseTx();
		}
	});
});
