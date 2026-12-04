"use strict";

// The overlay draws into the reader's own pdf.js document, which is two iframes
// down and belongs to a prebuilt bundle we do not control. Every one of these
// assertions is a fact about that bundle rather than about our code -- which is
// exactly why they are asserted: if a reader upgrade moves the viewer iframe,
// stops using .page elements, or makes a page something other than a
// positioning context, the overlay silently stops working, and this is the
// only thing that would say so.
//
// Measured but deliberately not asserted: zoom re-renders a page and wipes its
// children while keeping the same .page element, and scrolling away and back
// keeps both. The overlay answers that by re-appending where its layer is
// missing (see readerTranslateOverlay.js), which stays correct whether or not
// a future reader keeps wiping.
describe("Reader overlay reach", function () {
	var win;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(async function () {
		for (let reader of Zotero.Reader._readers) {
			reader.close();
		}
		win.close();
	});

	it("should let chrome reach the pdf.js page elements and draw on them", async function () {
		this.timeout(60000);
		let pdf = await importFileAttachment('wonderland_short.pdf');
		await Zotero.FileHandlers.open(pdf);
		let reader = Zotero.Reader.getByTabID(win.Zotero_Tabs.selectedID);
		await reader._waitForReader();
		// The viewer renders after the reader itself reports ready
		await Zotero.Promise.delay(3000);

		let viewerDoc = Ahafrog.AI.ReaderPageGeometry.getViewerDocument(reader);
		assert.ok(viewerDoc, 'the nested pdf/web/viewer.html document must be reachable');

		let page = Ahafrog.AI.ReaderPageGeometry.getPageDiv(viewerDoc, 0);
		assert.ok(page, 'pages must still be .page[data-page-number], numbered from 1');
		assert.isAbove(page.clientWidth, 0, 'a rendered page must have a measurable width');
		assert.equal(
			viewerDoc.defaultView.getComputedStyle(page).position,
			'relative',
			'an absolutely positioned overlay is placed against the page, not the viewport'
		);

		let box = viewerDoc.createElement('div');
		box.id = 'ai-overlay-reach-probe';
		box.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px';
		page.appendChild(box);
		assert.ok(viewerDoc.getElementById('ai-overlay-reach-probe'),
			'chrome must be able to append into the viewer document');
		box.remove();
	});
});
