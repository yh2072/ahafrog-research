"use strict";

describe("Ahafrog.AI.FigureMenu", function () {
	describe("hitTest", function () {
		// Manifest boxes are in PAGE coordinates, which is exactly what
		// pagePosition carries. The viewer's percentages are of the crop; the
		// two never meet outside this function.
		const FIGURES = [
			{ id: 'fig1', page: 1, box: [10, 10, 100, 50] },
			{ id: 'fig2', page: 3, box: [0, 0, 20, 20] }
		];

		function at(pageIndex, x, y) {
			return { pageIndex, rects: [[x, y, x + 1, y + 1]] };
		}

		it("finds the figure the pointer is inside", function () {
			let hit = Ahafrog.AI.FigureMenu.hitTest(FIGURES, at(0, 50, 30));
			assert.isNotNull(hit);
			assert.equal(hit.id, 'fig1');
		});

		it("accepts a point on the boundary", function () {
			assert.isNotNull(Ahafrog.AI.FigureMenu.hitTest(FIGURES, at(0, 10, 10)));
			assert.isNotNull(Ahafrog.AI.FigureMenu.hitTest(FIGURES, at(0, 110, 60)));
		});

		it("finds nothing outside every box", function () {
			assert.isNull(Ahafrog.AI.FigureMenu.hitTest(FIGURES, at(0, 500, 500)));
		});

		// Manifest pages are 1-based, the reader's pageIndex is 0-based. Getting
		// this wrong would silently offer the wrong figure.
		it("matches the page, not just the box", function () {
			// fig2's box would contain this point, but it is on page 3
			assert.isNull(Ahafrog.AI.FigureMenu.hitTest(FIGURES, at(0, 5, 5)));
			let hit = Ahafrog.AI.FigureMenu.hitTest(FIGURES, at(2, 5, 5));
			assert.equal(hit.id, 'fig2');
		});

		// A reader build without the pagePosition patch passes undefined here.
		// Finding nothing is exactly right: the menu item simply never appears.
		it("finds nothing without a page position", function () {
			assert.isNull(Ahafrog.AI.FigureMenu.hitTest(FIGURES, undefined));
			assert.isNull(Ahafrog.AI.FigureMenu.hitTest(FIGURES, { pageIndex: 0 }));
			assert.isNull(Ahafrog.AI.FigureMenu.hitTest(FIGURES, { pageIndex: 0, rects: [] }));
		});

		it("ignores a malformed box rather than throwing", function () {
			let hit = Ahafrog.AI.FigureMenu.hitTest(
				[{ id: 'bad', page: 1, box: [1, 2] }], at(0, 1, 2)
			);
			assert.isNull(hit);
		});

		it("finds nothing in an empty manifest", function () {
			assert.isNull(Ahafrog.AI.FigureMenu.hitTest([], at(0, 1, 1)));
			assert.isNull(Ahafrog.AI.FigureMenu.hitTest(null, at(0, 1, 1)));
		});
	});

	describe("onViewContextMenu", function () {
		var item, attachment;

		beforeEach(async function () {
			item = await createDataObject('item', { title: 'Menu paper' });
			attachment = await importFileAttachment('test.pdf', { parentID: item.id });
			Ahafrog.AI.FigureMenu.forget();
		});

		afterEach(async function () {
			Ahafrog.AI.FigureMenu.forget();
			if (item) {
				await item.eraseTx();
				item = null;
			}
		});

		function fakeEvent(pagePosition, appended) {
			return {
				reader: { itemID: attachment.id },
				// The test window's own chrome document. getMainWindow() is
				// null under the test runner, and the handler only needs
				// something that can create a XUL element
				doc: document,
				params: { pagePosition },
				append: (...items) => appended.push(...items)
			};
		}

		// appendCustomItemGroups throws if append() is called after the event
		// turn, so the handler must not await anything.
		it("appends synchronously, without awaiting", async function () {
			let stat = await Ahafrog.AI.MainFigures.getSourceStat(attachment);
			await Ahafrog.AI.MainFigures.writeManifest(attachment, {
				version: 4,
				source: stat,
				figures: [{ id: 'fig1', number: 1, page: 1, box: [0, 0, 100, 100],
					conf: 0.9, file: 'mains/fig1.png' }]
			});
			await Ahafrog.AI.FigureMenu.warm(attachment.id);

			let appended = [];
			let result = Ahafrog.AI.FigureMenu.onViewContextMenu(
				fakeEvent({ pageIndex: 0, rects: [[10, 10, 11, 11]] }, appended)
			);

			assert.isUndefined(result, "the handler is not a promise");
			assert.lengthOf(appended, 1);
		});

		it("appends nothing when the pointer is not over a figure", async function () {
			let stat = await Ahafrog.AI.MainFigures.getSourceStat(attachment);
			await Ahafrog.AI.MainFigures.writeManifest(attachment, {
				version: 4,
				source: stat,
				figures: [{ id: 'fig1', number: 1, page: 1, box: [0, 0, 10, 10],
					conf: 0.9, file: 'mains/fig1.png' }]
			});
			await Ahafrog.AI.FigureMenu.warm(attachment.id);

			let appended = [];
			Ahafrog.AI.FigureMenu.onViewContextMenu(
				fakeEvent({ pageIndex: 0, rects: [[900, 900, 901, 901]] }, appended)
			);
			assert.lengthOf(appended, 0);
		});

		it("appends nothing when nothing was warmed", function () {
			let appended = [];
			Ahafrog.AI.FigureMenu.onViewContextMenu(
				fakeEvent({ pageIndex: 0, rects: [[10, 10, 11, 11]] }, appended)
			);
			assert.lengthOf(appended, 0);
		});
	});
});
