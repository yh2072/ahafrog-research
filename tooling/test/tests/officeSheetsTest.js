"use strict";

// Charts for the spreadsheet (the host's sheets/charts.ts).
//
// Univer's open presets ship no chart at all, so this is ours. The renderer is
// a pure function -- cells in, SVG out -- which is why these tests can read
// the drawing itself rather than poke at a canvas.
describe("Office sheets: charts", function () {
	this.timeout(90000);
	var win, root, collection;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	beforeEach(async function () {
		root = await getTempDirectory();
		await Ahafrog.Projects.setRoot(root);
		collection = await createDataObject('collection', { name: 'Charts Project' });
	});

	afterEach(async function () {
		sinon.restore();
		for (let tab of [...win.Zotero_Tabs._tabs]) {
			if (tab.type === 'office') {
				win.Zotero_Tabs.close(tab.id);
			}
		}
		await collection.eraseTx();
		await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
	});

	// A knockdown experiment, written the way it is written in a lab book:
	// the group, the mean, and the spread beside it
	const KNOCKDOWN = [
		['Group', 'Mean', 'SD'],
		['WT', 12, 1.4],
		['KO', 7.5, 0.9],
		['Rescue', 11.2, 2.1],
	];

	// A time course, with the day in the first column
	const COURSE = [
		['Day', 'Treated', 'Control'],
		[0, 1, 1],
		[1, 1.8, 1.1],
		[2, 3.1, 1.3],
		[3, 6.4, 1.5],
	];

	let sheet;

	async function chart(spec, rows) {
		if (!sheet) {
			sheet = await Ahafrog.Office.create(collection, 'sheet', 'Charts', win);
			await sheet.whenLoaded();
		}
		return sheet.call('chartSVG', { spec, rows });
	}

	afterEach(function () {
		sheet = null;
	});

	/** Every <text> the chart drew, in order. */
	function labels(svg) {
		return [...svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map(m => m[1]);
	}

	/** Every <title> -- the chart's own hover text, one per mark. */
	function marks(svg) {
		return [...svg.matchAll(/<title>([^<]*)<\/title>/g)].map(m => m[1]);
	}

	/** Every plotted point: what it says, and where it was drawn. */
	function points(svg) {
		return [...svg.matchAll(/<g><title>([^<]*)<\/title><circle cx="([\d.-]+)" cy="([\d.-]+)"/g)]
			.map(m => ({ label: m[1], x: Number(m[2]), y: Number(m[3]) }));
	}

	/** The y the zero gridline sits on, which is where bars start from. */
	function baselineY(svg) {
		let axis = [...svg.matchAll(/<line x1="[\d.-]+" y1="([\d.-]+)" x2="[\d.-]+" y2="([\d.-]+)" stroke="(#[0-9A-Fa-f]{6})"/g)];
		// The zero line is drawn in the axis colour; the rest of the grid is lighter
		let colours = axis.map(m => m[3]);
		let axisColour = colours.find(c => colours.filter(x => x === c).length === 1);
		let zero = axis.find(m => m[3] === axisColour);
		return zero ? Number(zero[1]) : null;
	}

	it("should keep the error column out of the chart and draw it as whiskers", async function () {
		let svg = await chart(
			{ type: 'column', errorBars: [{ series: 0, source: 1 }] },
			KNOCKDOWN
		);
		// Three bars, one per group -- the SD column is a measurement of the
		// Mean series, not a fourth thing to plot
		let bars = marks(svg);
		assert.lengthOf(bars, 3, 'one mark per group');
		assert.notInclude(labels(svg).join(' '), 'SD', 'SD was plotted as its own series');
		assert.include(bars[0], 'Mean');
		// A whisker is three strokes: the stem and two caps, in the ink colour
		let whiskers = [...svg.matchAll(/<g stroke="#[0-9A-Fa-f]{6}" stroke-width="1.25"/g)];
		assert.lengthOf(whiskers, 3, 'a whisker on every bar');
	});

	it("should read a numeric first column as the axis, not as a series", async function () {
		// Day / Dose / Time in column A is the single thing spreadsheets get
		// wrong most often about lab data
		let svg = await chart({ type: 'line' }, COURSE);
		let text = labels(svg).join(' ');
		assert.notInclude(text, 'Day', 'Day was charted as a series');
		assert.include(text, 'Treated');
		assert.include(text, 'Control');
		assert.lengthOf(marks(svg), 8, 'four points on each of two series');
	});

	it("should chart that same column as data when told to", async function () {
		let svg = await chart({ type: 'line', headerColumn: false }, COURSE);
		assert.include(labels(svg).join(' '), 'Day');
		assert.lengthOf(marks(svg), 12, 'three series of four points');
	});

	it("should give a scatter chart an x axis of its own", async function () {
		let svg = await chart({ type: 'scatter' }, [
			['Dose', 'Response'],
			[0.1, 2.2],
			[1, 6.8],
			[10, 9.8],
		]);
		let text = labels(svg);
		// Evenly spaced categories would read 0.1, 1, 10; a real axis is
		// round numbers across the range
		assert.include(text, '0');
		assert.include(text, '10');
		assert.notInclude(text, '0.1', 'the x axis is spacing the values, not labelling them');
	});

	it("should stack an area on the one below it, not on zero", async function () {
		let flat = await chart({ type: 'area' }, COURSE);
		let stacked = await chart({ type: 'area', stacked: true }, COURSE);
		let last = svg => points(svg).filter(p => p.label.startsWith('Control')).pop();
		// Control's last day is 1.5 either way. Alone it sits near the floor;
		// stacked it rides on Treated's 6.4, which is most of the way up
		assert.include(last(flat).label, ': 1.5');
		assert.include(last(stacked).label, ': 1.5', 'the mark reported the running total, not the cell');
		assert.isBelow(last(stacked).y, last(flat).y - 100, 'the series was not stacked');
	});

	it("should start every bar on the baseline, above or below zero", async function () {
		let svg = await chart({ type: 'column' }, [
			['Gene', 'log2FC'],
			['up', 2.1],
			['down', -2.8],
		]);
		let zero = baselineY(svg);
		assert.isNotNull(zero, 'the chart drew a zero line');
		let paths = [...svg.matchAll(/<path d="M([\d.-]+) ([\d.-]+)V([\d.-]+)/g)]
			.map(m => ({ start: Number(m[2]), to: Number(m[3]) }));
		assert.lengthOf(paths, 2);
		for (let p of paths) {
			// The square end is the one on the axis; the rounded end is the
			// one the value reaches
			assert.closeTo(p.start, zero, 0.51, 'a bar left the baseline');
		}
		assert.isBelow(paths[0].to, zero, 'the positive bar grows upwards');
		assert.isAbove(paths[1].to, zero, 'the negative bar grows downwards');
	});

	it("should not let one chart's colours repaint another chart's labels", async function () {
		// An inline <svg>'s <style> is not scoped to that svg -- it applies to
		// the whole page. Two charts in one sheet and the second would recolour
		// the first, which is how a dark chart greys out a light one
		let light = await chart({ type: 'column', theme: 'light', title: 'A' }, KNOCKDOWN);
		let dark = await chart({ type: 'column', theme: 'dark', title: 'B' }, KNOCKDOWN);
		assert.notInclude(light, '<style>');
		assert.notInclude(dark, '<style>');
		// Each chart carries its own ink on every piece of text
		assert.include(light, 'fill="#1F2328"');
		assert.include(dark, 'fill="#E6E8EA"');
	});

	// --- charts on the grid -------------------------------------------------

	/** A workbook with the knockdown table already in A1:C4. */
	async function openWorkbook() {
		let cellData = {};
		KNOCKDOWN.forEach((row, r) => {
			cellData[r] = {};
			row.forEach((v, c) => {
				cellData[r][c] = { v };
			});
		});
		let file = await Ahafrog.Office._freePath(collection, 'Grid', '.xlsx');
		await IOUtils.writeUTF8(file, '');
		let snapshot = {
			id: 'grid', name: 'Grid', sheetOrder: ['s1'], styles: {},
			sheets: { s1: { id: 's1', name: 'S', cellData, rowCount: 50, columnCount: 10 } },
		};
		let instance = await Ahafrog.Office.open({
			file,
			collection,
			window: win,
			importData: { format: 'snapshot', bytes: new TextEncoder().encode(JSON.stringify(snapshot)) },
		});
		await instance.whenLoaded();
		return instance;
	}

	const TABLE = { startRow: 0, startColumn: 0, endRow: 3, endColumn: 2 };

	it("should put a chart on the grid, drawn from the cells it was given", async function () {
		let book = await openWorkbook();
		let added = await book.call('insertChart', {
			spec: { type: 'column', title: 'Expression', errorBars: [{ series: 0, source: 1 }] },
			range: TABLE,
		});
		assert.ok(added && added.id, 'the chart went on the sheet');

		let [chart] = await book.call('charts');
		assert.ok(chart, 'the sheet knows about its chart');
		assert.equal(chart.data.spec.title, 'Expression');
		assert.deepEqual(chart.data.range, TABLE, 'the chart remembers which cells it reads');
		assert.equal(chart.data.sheetId, 's1');
	});

	it("should redraw itself when the cells it reads change", async function () {
		let book = await openWorkbook();
		let { id } = await book.call('insertChart', { spec: { type: 'column' }, range: TABLE });
		let before = await book.call('chartImage', { id });
		assert.include(before, 'WT: 12', 'the chart drew what the cell said');

		// B2 -- WT's mean
		await book.call('runCommand', {
			id: 'sheet.command.set-range-values',
			params: {
				subUnitId: 's1',
				range: { startRow: 1, startColumn: 1, endRow: 1, endColumn: 1 },
				value: { v: 20 },
			},
		});
		let after = await book.call('chartImage', { id });
		assert.include(after, 'WT: 20', 'the chart kept drawing the old value');
		assert.notInclude(after, 'WT: 12');
	});

	it("should change a chart's kind without forgetting its cells", async function () {
		let book = await openWorkbook();
		let { id } = await book.call('insertChart', {
			spec: { type: 'column', title: 'Expression' },
			range: TABLE,
		});
		let now = await book.call('updateChart', { id, spec: { type: 'pie' } });
		assert.equal(now.spec.type, 'pie');
		assert.equal(now.spec.title, 'Expression', 'the title went with the kind');
		assert.deepEqual(now.range, TABLE);
		// A pie is wedges, not bars on an axis
		let svg = await book.call('chartImage', { id });
		assert.include(svg, '<path d="M', 'the pie drew no wedges');
		assert.include(svg, '%', 'a pie says what share each slice is');
	});

	it("should refuse to chart a single cell", async function () {
		let book = await openWorkbook();
		let threw = null;
		try {
			await book.call('insertChart', {
				spec: { type: 'column' },
				range: { startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 },
			});
		}
		catch (e) {
			threw = e;
		}
		assert.ok(threw, 'one cell was charted');
		assert.include(String(threw.message || threw), 'select the cells');
	});

	it("should hand the chart over as a picture for export and for papers", async function () {
		let book = await openWorkbook();
		let { id } = await book.call('insertChart', { spec: { type: 'column' }, range: TABLE });
		let bytes = await book.call('chartPng', { id, width: 300, height: 200, scale: 2 });
		assert.isAbove(bytes.length, 500, 'the picture is empty');
		// A PNG, and drawn at the scale that was asked for
		assert.deepEqual(bytes.slice(0, 8), [137, 80, 78, 71, 13, 10, 26, 10], 'not a PNG');
		let width = (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
		let height = (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
		assert.equal(width, 600);
		assert.equal(height, 400);
	});

	it("should put the chart into the .xlsx as a picture, for Excel", async function () {
		let book = await openWorkbook();
		await book.call('insertChart', { spec: { type: 'column', title: 'Expression' }, range: TABLE });
		let result = await book._request('office:export', { format: 'xlsx' });
		assert.ok(result.bytes, 'exported: ' + result.error);
		let path = PathUtils.join(root, 'charted-' + Date.now() + '.xlsx');
		await IOUtils.write(path, new Uint8Array(result.bytes));

		let reader = Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
		reader.open(Zotero.File.pathToFile(path));
		try {
			// Excel has no idea what one of our charts is, so what it gets is
			// a picture anchored where the chart sits
			assert.isTrue(reader.hasEntry('xl/media/image1.png'), 'no picture in the workbook');
			let entries = [];
			let e = reader.findEntries('xl/drawings/*');
			while (e.hasMore()) {
				entries.push(e.getNext());
			}
			assert.isNotEmpty(entries, 'the picture was not anchored to the sheet');
		}
		finally {
			reader.close();
		}
	});

	/** The chart options panel, as the user sees it. */
	async function openDialog(book) {
		await book.call('openChartDialog');
		let doc = book._iframe.contentDocument;
		let box = doc.querySelector('.af-chart-dialog');
		assert.ok(box, 'the options panel did not open');
		let fields = {};
		for (let label of box.querySelectorAll('.af-dialog-field')) {
			fields[label.querySelector('span').textContent] = label.querySelector('select, input');
		}
		return {
			box,
			fields,
			ok: () => [...box.querySelectorAll('.af-dialog-btn')].find(b => b.classList.contains('primary')).click(),
		};
	}

	it("should let the panel say which column holds the error", async function () {
		// The whole reason the panel exists: a menu of chart kinds leaves
		// error bars unreachable, and they are what a lab chart needs
		let book = await openWorkbook();
		// The table selected, as a click-drag would, so the panel reads its
		// columns
		let picked = await book.call('selectRange', { range: TABLE });
		assert.ok(picked, 'the cells were not selected');
		assert.equal(picked.endColumn, TABLE.endColumn);
		let panel = await openDialog(book);
		let error = panel.fields[Object.keys(panel.fields).find(k => k.includes('误差') || k.includes('Error'))];
		assert.ok(error, 'the panel never asked about error columns');
		// It offers the table's own columns by name, not "column 2"
		let offered = [...error.options].map(o => o.textContent);
		assert.include(offered, 'SD', 'the panel listed the columns by position, not by name');

		error.value = String([...error.options].findIndex(o => o.textContent === 'SD') - 1);
		panel.ok();
		await Zotero.Promise.delay(200);

		let [chart] = await book.call('charts');
		assert.ok(chart, 'the panel made no chart');
		assert.deepEqual(chart.data.spec.errorBars, [{ series: 0, source: 1 }],
			'the panel did not pass the error column through');
		let svg = await book.call('chartImage', { id: chart.id });
		assert.notInclude(svg, '>SD<', 'the error column was charted as a series');
	});

	it("should take a chart off the grid when asked", async function () {
		let book = await openWorkbook();
		let { id } = await book.call('insertChart', { spec: { type: 'line' }, range: TABLE });
		assert.lengthOf(await book.call('charts'), 1);
		assert.isTrue(await book.call('removeChart', { id }));
		assert.lengthOf(await book.call('charts'), 0, 'the chart stayed on the sheet');
	});

	it("should leave a gap in the line where the data has one", async function () {
		let svg = await chart({ type: 'line' }, [
			['Day', 'OD'],
			[0, 0.1],
			[1, 0.4],
			[2, null],
			[3, 1.2],
			[4, 1.9],
		]);
		// Two strokes, not one straight hop over the missing day
		let strokes = [...svg.matchAll(/<path d="[^"]*" fill="none"/g)];
		assert.lengthOf(strokes, 2, 'the line jumped the gap');
		assert.lengthOf(marks(svg), 4, 'a point for every day that has one');
	});
});
