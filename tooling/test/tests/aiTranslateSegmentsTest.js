"use strict";

// Segmentation. The structured-text pack already knows where a paragraph
// starts and ends in a two-column paper, which is the hard part -- this only
// has to walk it without inventing or losing anything.
describe("Ahafrog.AI.Translate segmentation", function () {
	var TR = () => Ahafrog.AI.Translate;

	function para(text, pageRects) {
		return {
			type: 'paragraph',
			content: [{ text }],
			anchor: pageRects ? { pageRects } : {}
		};
	}

	var structure = {
		catalog: {
			pages: [
				{ label: 'i', viewRect: [0, 0, 612, 792] },
				{ label: '2', viewRect: [0, 0, 612, 792] }
			]
		},
		content: [
			{
				type: 'heading',
				level: 1,
				content: [{ text: 'Methods' }],
				anchor: { pageRects: [[0, 72, 700, 540, 730]] }
			},
			para('First paragraph.', [[0, 72, 600, 540, 690]]),
			{
				type: 'image',
				anchor: { pageRects: [[0, 72, 300, 540, 590]] }
			},
			{
				type: 'table',
				content: [{
					type: 'tablerow',
					content: [{ type: 'tablecell', content: [para('Cell text.')] }]
				}],
				anchor: { pageRects: [[0, 72, 100, 540, 200]] }
			},
			{
				type: 'list',
				content: [{
					type: 'listitem',
					content: [para('An item.', [[1, 72, 600, 540, 620]])]
				}]
			},
			para('   ', [[1, 72, 500, 540, 520]])
		]
	};

	it("should emit one segment per text block, in reading order", function () {
		let segments = TR().segmentStructure(structure);
		assert.deepEqual(segments.map(s => s.source),
			['Methods', 'First paragraph.', 'An item.']);
	});

	it("should skip images, and the insides of tables", function () {
		let segments = TR().segmentStructure(structure);
		assert.notInclude(segments.map(s => s.source), 'Cell text.',
			'a mistranslated axis label is worse than an untranslated one');
	});

	it("should drop blocks with no text rather than translating whitespace", function () {
		let segments = TR().segmentStructure(structure);
		assert.lengthOf(segments, 3);
	});

	it("should carry the page and its label from the anchor", function () {
		let segments = TR().segmentStructure(structure);
		assert.equal(segments[0].pageIndex, 0);
		assert.equal(segments[0].pageLabel, 'i', 'the reader sees the label, not the index');
		assert.equal(segments[2].pageIndex, 1);
		assert.equal(segments[2].pageLabel, '2');
	});

	it("should strip the page index off the rects, leaving a plain box", function () {
		let segments = TR().segmentStructure(structure);
		assert.deepEqual(segments[1].rects, [[72, 600, 540, 690]]);
	});

	it("should give every segment a distinct id in reading order", function () {
		let segments = TR().segmentStructure(structure);
		assert.deepEqual(segments.map(s => s.id), [0, 1, 2]);
	});

	it("should survive a block with no anchor at all", function () {
		let segments = TR().segmentStructure({
			catalog: { pages: [] },
			content: [para('Anchorless.')]
		});
		assert.lengthOf(segments, 1);
		assert.isNull(segments[0].pageIndex);
		assert.deepEqual(segments[0].rects, [], 'no geometry is not the same as bad geometry');
	});
});
