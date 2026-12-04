"use strict";

// Reading order. A two-column page painted in the wrong order reads as
// nonsense once it is one column, and nothing downstream (translation, the
// outline, figure placement) can repair that -- so it is checked on its own,
// on synthetic lines where the expected order is beyond argument, and on a
// real two-column PDF whose text stream does not come out in reading order.
describe("Ahafrog.PDFStructure", function () {
	function line(id, x, y, width = 230) {
		return { id, x, y, width, height: 10 };
	}

	describe("#orderLines()", function () {
		it("should read the left column before the right one, under a full-width title", function () {
			// Interleaved row by row, the way a paint order often comes out
			let lines = [line('title', 54, 40, 500)];
			for (let i = 0; i < 6; i++) {
				lines.push(line(`L${i}`, 54, 100 + i * 14));
				lines.push(line(`R${i}`, 320, 100 + i * 14));
			}
			let ordered = Ahafrog.PDFStructure.orderLines({ width: 612, lines });
			assert.deepEqual(ordered.map(l => l.id), [
				'title',
				'L0',
				'L1',
				'L2',
				'L3',
				'L4',
				'L5',
				'R0',
				'R1',
				'R2',
				'R3',
				'R4',
				'R5'
			]);
		});

		it("should keep a full-width break between the bands it separates", function () {
			let lines = [];
			for (let i = 0; i < 4; i++) {
				lines.push(line(`a${i}`, 54, 100 + i * 14), line(`b${i}`, 320, 100 + i * 14));
			}
			lines.push(line('figure caption', 54, 170, 500));
			for (let i = 0; i < 4; i++) {
				lines.push(line(`c${i}`, 54, 200 + i * 14), line(`d${i}`, 320, 200 + i * 14));
			}
			let ids = Ahafrog.PDFStructure.orderLines({ width: 612, lines }).map(l => l.id);
			assert.deepEqual(ids, [
				'a0',
				'a1',
				'a2',
				'a3',
				'b0',
				'b1',
				'b2',
				'b3',
				'figure caption',
				'c0',
				'c1',
				'c2',
				'c3',
				'd0',
				'd1',
				'd2',
				'd3'
			]);
		});

		it("should leave a single-column page as it is", function () {
			let lines = [];
			for (let i = 0; i < 10; i++) {
				// A hanging indent makes two x clusters inside one column
				lines.push(line(`l${i}`, i % 3 ? 72 : 54, 100 + i * 14, 480));
			}
			let ordered = Ahafrog.PDFStructure.orderLines({ width: 612, lines });
			assert.deepEqual(ordered.map(l => l.id), lines.map(l => l.id));
			assert.isFalse(Ahafrog.PDFStructure.hasTwoColumns({ width: 612, lines }));
		});
	});

	describe("#fromTextPages()", function () {
		// pdf.js text items: transform[4] is x, transform[5] the baseline from
		// the bottom of the page
		function item(str, x, baseline, size = 10) {
			return { str, transform: [size, 0, 0, size, x, 792 - baseline], width: str.length * size * 0.45, height: size };
		}

		it("should rebuild paragraphs in column order, with headings and without folios", function () {
			let items = [item('A Paper Title', 200, 50, 18)];
			let left = ['1 Introduction',
				'Left one starts the paper and',
				'runs on for a while here.',
				'Left two is the second paragraph',
				'which also takes two lines.',
				'More left text goes here now'];
			let right = ['Right one continues the story',
				'with a line of its own here.',
				'2 Methods',
				'Right two describes the method',
				'and ends the column here.',
				'Last right column line now'];
			for (let i = 0; i < 6; i++) {
				items.push(item(left[i], 54, 100 + i * 13, i === 0 ? 12 : 10));
				items.push(item(right[i], 320, 100 + i * 13, i === 2 ? 12 : 10));
			}
			items.push(item('7', 300, 760));
			let structure = Ahafrog.PDFStructure.fromTextPages([
				{ view: [0, 0, 612, 792], width: 612, height: 792, items }
			]);
			let texts = structure.blocks.map(b => b.text);
			let at = s => texts.findIndex(t => t.includes(s));
			assert.isAbove(at('Left one'), at('1 Introduction'));
			assert.isAbove(at('Right one'), at('Left two'),
				'the right column starts after the left column ends');
			assert.isAbove(at('2 Methods'), at('Right one'));
			assert.equal(at('7'), -1, 'a bare page number is furniture, not text');
			let headings = structure.blocks.filter(b => b.kind === 'heading').map(b => b.text);
			assert.includeMembers(headings, ['1 Introduction', '2 Methods']);
			// Rects stay in PDF space, so a block can lead back to its page
			let intro = structure.blocks[at('Left one')];
			assert.equal(intro.rects[0][0], 0);
			assert.isAbove(intro.rects[0][4], intro.rects[0][2]);
		});
	});

	describe("helpers", function () {
		it("should read heading levels from their numbering", function () {
			assert.equal(Ahafrog.PDFStructure.numberingLevel('2 Methods'), 1);
			assert.equal(Ahafrog.PDFStructure.numberingLevel('2.1 Data'), 2);
			assert.equal(Ahafrog.PDFStructure.numberingLevel('3.2.1. Ablations'), 3);
			assert.equal(Ahafrog.PDFStructure.numberingLevel('IV. RESULTS'), 1);
			assert.isNull(Ahafrog.PDFStructure.numberingLevel('Acknowledgments'));
		});

		it("should know which figure or table a caption is for", function () {
			assert.deepEqual(Ahafrog.PDFStructure.captionTarget('Figure 3: Results'), { type: 'figure', number: 3 });
			assert.deepEqual(Ahafrog.PDFStructure.captionTarget('Fig. 12. Something'), { type: 'figure', number: 12 });
			assert.deepEqual(Ahafrog.PDFStructure.captionTarget('Table 2 Scores'), { type: 'table', number: 2 });
			assert.isNull(Ahafrog.PDFStructure.captionTarget('As shown in Figure 3'));
		});

		it("should join a paragraph continued across a column break", function () {
			let structure = Ahafrog.PDFStructure.fromSDT({
				catalog: { pages: [{ label: '1' }], outline: [] },
				content: [
					{ type: 'paragraph', content: [{ text: 'The first half of a hyphen-' }], anchor: { pageRects: [[0, 54, 100, 290, 200]] }, nextPart: [1] },
					{ type: 'paragraph', content: [{ text: 'ated word.' }], anchor: { pageRects: [[0, 320, 600, 560, 700]] }, previousPart: [0] },
					{ type: 'paragraph', content: [{ text: 'Running head' }], anchor: { pageRects: [[0, 54, 760, 560, 770]] }, flowClass: 'excluded' }
				]
			});
			assert.lengthOf(structure.blocks, 1);
			assert.equal(structure.blocks[0].text, 'The first half of a hyphenated word.');
			assert.lengthOf(structure.blocks[0].rects, 2, 'both halves keep their place on the page');
		});
	});

	describe("a real two-column PDF", function () {
		var item, attachment;

		before(async function () {
			this.timeout(60000);
			item = await createDataObject('item', { title: 'Reflow Test Paper on Two Columns' });
			attachment = await importFileAttachment('reflow_two_column.pdf', { parentID: item.id });
		});

		after(async function () {
			if (item) await item.eraseTx();
		});

		it("should come out in reading order", async function () {
			this.timeout(120000);
			let structure = await Ahafrog.AI.Reflow.convert(attachment);
			let texts = structure.blocks.map(b => b.text);
			let at = (s) => {
				let i = texts.findIndex(t => t.includes(s));
				assert.notEqual(i, -1, `"${s}" is missing from the reflow`);
				return i;
			};
			// The fixture's text stream does not run in this order (pdftotext
			// without -layout puts PARA-R1 before the first heading), so this
			// is a real test of the column order, not of the paint order
			let order = ['ABSTRACT-MARK',
				'1 Introduction',
				'PARA-L1 begins',
				'PARA-L2 begins',
				'PARA-R1 begins',
				'2 Methods',
				'PARA-R2 begins',
				'2.1 Data',
				'PARA-L3 begins',
				'3 Results',
				'PARA-R3 begins',
				'4 Conclusion',
				'PARA-R4 begins'];
			let positions = order.map(at);
			for (let i = 1; i < positions.length; i++) {
				assert.isAbove(positions[i], positions[i - 1],
					`"${order[i]}" must come after "${order[i - 1]}"`);
			}
			// A paragraph stays one paragraph, start to end
			let l2 = structure.blocks[at('PARA-L2 begins')];
			assert.include(l2.text, 'PARA-L2 ends');
		});
	});
});
