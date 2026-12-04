"use strict";

// PDF page space has its origin at the bottom left and is measured in points;
// CSS has its origin at the top left and is measured in rendered pixels. The
// overlay lives or dies on this conversion, and it is pure arithmetic, so it
// is tested without a browser.
describe("Ahafrog.AI.ReaderPageGeometry", function () {
	var G = () => Ahafrog.AI.ReaderPageGeometry;

	// US Letter, no rotation, no offset
	var letter = { viewRect: [0, 0, 612, 792], rotation: 0 };

	it("should scale by the rendered width and flip the y axis", function () {
		// Rendered at 1224px wide -- exactly 2x
		let box = G().pdfRectToCSS([100, 692, 300, 742], letter, 1224, 1584);
		assert.equal(box.left, 200, 'x scales by 2');
		assert.equal(box.width, 400, '200pt wide at 2x');
		assert.equal(box.height, 100, '50pt tall at 2x');
		// Top of the rect is 742 from the bottom, so 792-742=50 from the top
		assert.equal(box.top, 100, 'y is measured from the top in CSS');
	});

	it("should honour a non-zero page origin", function () {
		// Effective boxes can have a non-zero origin, e.g. [-50, -50, 562, 742]
		let page = { viewRect: [-50, -50, 562, 742], rotation: 0 };
		let box = G().pdfRectToCSS([-50, 692, 50, 742], page, 612, 792);
		assert.equal(box.left, 0, 'the left edge of the page is left: 0');
		assert.equal(box.top, 0, 'the top edge of the page is top: 0');
	});

	it("should accept rects given corner-first in either order", function () {
		let a = G().pdfRectToCSS([100, 692, 300, 742], letter, 612, 792);
		let b = G().pdfRectToCSS([300, 742, 100, 692], letter, 612, 792);
		assert.deepEqual(a, b, 'a rect is a rect whichever corner came first');
	});

	it("should swap the axes for a page rotated a quarter turn", function () {
		let page = { viewRect: [0, 0, 612, 792], rotation: 90 };
		// Rotated, the page renders 792 wide and 612 tall at 1x
		let box = G().pdfRectToCSS([0, 0, 100, 200], page, 792, 612);
		assert.equal(box.width, 200, "the rect's pdf height becomes its css width");
		assert.equal(box.height, 100, 'and its pdf width becomes its css height');
	});

	it("should refuse a page whose rendered shape disagrees with the source", function () {
		// A manual rotation in the reader leaves the intrinsic rotation at 0
		// while the div comes back landscape. Placing text from that mapping
		// would put it somewhere confidently wrong.
		assert.isTrue(G().aspectMatches(letter, 612, 792));
		assert.isFalse(G().aspectMatches(letter, 792, 612));
	});
});
