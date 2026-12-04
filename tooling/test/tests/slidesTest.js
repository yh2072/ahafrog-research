"use strict";
// Slides used to be a button group welded to the canvas toolbar. These cover
// both halves of the split: the canvas no longer carries the control, and the
// feature that replaced it still reaches the frames.

describe("Ahafrog.Slides", function () {
	var win;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	var openCanvas = async function () {
		let item = await createDataObject('item', { itemType: 'journalArticle' });
		let instance = await Ahafrog.Canvas.open({ item, window: win });
		let deadline = Date.now() + 25000;
		while (!instance._hostReady && Date.now() < deadline) {
			await Zotero.Promise.delay(200);
		}
		assert.isTrue(instance._hostReady, 'canvas host never sent canvas:ready');
		return { item, instance };
	};

	it("is not offered for an item that has no canvas", async function () {
		let item = await createDataObject('item', { itemType: 'journalArticle' });
		assert.isFalse(await Ahafrog.Slides.canPresent(item),
			'an item never drawn on must not offer a presentation');
	});

	it("is offered once the item has a canvas", async function () {
		this.timeout(40000);
		let { item, instance } = await openCanvas();
		try {
			assert.isTrue(await Ahafrog.Slides.canPresent(item));
		}
		finally {
			await instance.close();
		}
	});

	it("says so rather than silently doing nothing on an empty canvas", async function () {
		this.timeout(40000);
		// The failure that matters: the user presses Present, nothing moves, and
		// it reads as a broken feature instead of an empty canvas
		let { instance } = await openCanvas();
		try {
			let result = await instance.present();
			assert.equal(result.error, 'no-frames',
				'an empty canvas must refuse with a reason');
		}
		finally {
			await instance.close();
		}
	});

	it("does not claim a slide count for a canvas nobody has opened", function () {
		// "0 slides" on a canvas that has never been read is a lie -- the count
		// lives in the ydoc and only an open canvas can report it
		let closed = { id: -1, isRegularItem: () => true };
		assert.isNull(Ahafrog.Slides.slideCount(closed));
	});

	it("reports what an open canvas holds", async function () {
		this.timeout(40000);
		let { instance } = await openCanvas();
		try {
			// An empty canvas is a real answer, distinct from "unknown"
			assert.equal(Ahafrog.Slides.slideCount(instance.item), 0);
		}
		finally {
			await instance.close();
		}
	});

	it("labels the button from the value, not an attribute", async function () {
		// An html:button takes its label from a Fluent message's value; the
		// .label attribute form renders empty and looks like a broken control
		// Read the file, not a resource:// URL -- the earlier version could not
		// resolve it and skipped, which reads as coverage in the report while
		// asserting nothing
		let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
		let ftl = await Zotero.File.getContentsAsync(PathUtils.join(
			root, 'platform', 'chrome', 'locale', 'en-US', 'zotero', 'zotero.ftl'));
		assert.isOk(ftl, 'could not read zotero.ftl');
		for (let id of ['slides-present', 'slides-present-count', 'slides-present-empty',
			'ai-notebook-figure-to-canvas', 'ai-notebook-open-coding']) {
			let m = new RegExp('^' + id + ' =(.*)$', 'm').exec(ftl);
			assert.isOk(m, `${id} is missing from the ftl`);
			assert.isNotEmpty(m[1].trim(),
				`${id} has no value -- an html:button would render it blank`);
		}
	});

	it("leaves no slides control on the canvas itself", async function () {
		this.timeout(40000);
		let { instance } = await openCanvas();
		try {
			let doc = instance._iframeWindow.document;
			// The split is only real if the canvas stopped carrying the control
			assert.isNull(doc.querySelector('.canvas-slides'),
				'the canvas toolbar must not carry a Slides group any more');
			assert.isNull(doc.querySelector('#slides-present, #slides-menu, #slides-add'),
				'no slides buttons may remain in the canvas chrome');
		}
		finally {
			await instance.close();
		}
	});
});
