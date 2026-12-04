"use strict";

// Pivot tables for the spreadsheet (the host's sheets/pivot.ts and
// sheets/pivotHost.ts).
//
// Univer's open presets ship no pivot, so this is ours. The arithmetic is a
// pure function -- records in, a table of cells out -- so most of what is
// below is checked against figures worked by hand rather than against a
// previous run.
describe("Office sheets: pivot tables", function () {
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
		collection = await createDataObject('collection', { name: 'Pivot Project' });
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

	// Records as a lab book holds them: one row per measurement, two animals
	// per condition per day. Chosen so every figure below is exact -- each
	// pair is 4 apart, so each SD is sqrt(8) and each SEM is exactly 2
	const RECORDS = [
		['Condition', 'Day', 'Mouse', 'Latency'],
		['Control', 1, 'm1', 10],
		['Control', 1, 'm2', 14],
		['Control', 7, 'm1', 12],
		['Control', 7, 'm2', 16],
		['Drug', 1, 'm3', 22],
		['Drug', 1, 'm4', 26],
		['Drug', 7, 'm3', 30],
		['Drug', 7, 'm4', 34],
	];

	let book;

	afterEach(function () {
		book = null;
	});

	/** A workbook with the records in A1:D9, and nothing else. */
	async function openWorkbook(rows = RECORDS) {
		let cellData = {};
		rows.forEach((row, r) => {
			cellData[r] = {};
			row.forEach((v, c) => {
				cellData[r][c] = { v };
			});
		});
		let file = await Ahafrog.Office._freePath(collection, 'Records', '.xlsx');
		await IOUtils.writeUTF8(file, '');
		let snapshot = {
			id: 'records', name: 'Records', sheetOrder: ['s1'], styles: {},
			sheets: { s1: { id: 's1', name: 'Data', cellData, rowCount: 60, columnCount: 12 } },
		};
		let instance = await Ahafrog.Office.open({
			file,
			collection,
			window: win,
			importData: { format: 'snapshot', bytes: new TextEncoder().encode(JSON.stringify(snapshot)) },
		});
		await instance.whenLoaded();
		book = instance;
		return instance;
	}

	const SOURCE = { sheetId: 's1', range: { startRow: 0, startColumn: 0, endRow: 8, endColumn: 3 } };

	// waitFor is per-file in this suite, as in the other office tests
	async function waitFor(fn, what) {
		for (let i = 0; i < 80; i++) {
			if (await fn()) {
				return true;
			}
			await Zotero.Promise.delay(100);
		}
		throw new Error('timed out waiting for ' + what);
	}

	/**
	 * Numbers rounded so a comparison reads, text left alone.
	 *
	 * An untouched cell comes back from the sheet as null and from the pivot
	 * itself as '', and the difference is not one worth asserting on.
	 */
	function shown(cells) {
		return cells.map(row => row.map((c) => {
			if (c == null) {
				return '';
			}
			return typeof c === 'number' ? Math.round(c * 1000) / 1000 : c;
		}));
	}

	/** The arithmetic on its own, with no sheet in the way. */
	async function table(spec, rows = RECORDS) {
		let instance = book || await openWorkbook();
		return instance.call('pivotOf', { rows, spec });
	}

	// --- the arithmetic -----------------------------------------------------

	it("should cross-tabulate records into the table a results section wants", async function () {
		let r = await table({ rows: [0], columns: [1], values: [{ column: 3, as: 'average' }] });
		assert.deepEqual(shown(r.cells), [
			['Day', 1, 7, 'Total'],
			['Condition', 'Mean of Latency', 'Mean of Latency', 'Total'],
			['Control', 12, 14, 13],
			['Drug', 24, 32, 28],
			['Total', 18, 23, 20.5],
		]);
		assert.equal(r.headerRows, 2, 'the day, then what the numbers under it are');
		assert.equal(r.labelColumns, 1);
	});

	it("should total from the records, not from the numbers it just wrote", async function () {
		// Control is 10, 14, 12, 16 -- mean 13. The mean of the two day means
		// (12 and 14) is also 13, so that pair proves nothing; the unbalanced
		// table below does
		let uneven = [
			['G', 'D', 'V'],
			['A', 1, 10],
			['A', 2, 20],
			['A', 2, 30],
		];
		let r = await table({ rows: [0], columns: [1], values: [{ column: 2, as: 'average' }] }, uneven);
		// Day 1 mean 10, day 2 mean 25; the mean of those is 17.5, but the
		// mean of the three measurements is 20
		assert.equal(r.cells[2][3], 20, 'the mean of means is not the mean');
		assert.notEqual(r.cells[2][3], 17.5);

		// And an SD is not the SD of SDs at all
		let sd = await table({ rows: [0], columns: [1], values: [{ column: 2, as: 'stdev' }] }, uneven);
		assert.closeTo(sd.cells[2][3], 10, 1e-12, 'SD of 10, 20, 30 is 10');
	});

	it("should put mean, SEM and n beside each other", async function () {
		let r = await table({
			rows: [0], columns: [1], totals: false,
			values: [
				{ column: 3, as: 'average' },
				{ column: 3, as: 'sem' },
				{ column: 3, as: 'count' },
			],
		});
		assert.deepEqual(shown(r.cells), [
			['Day', 1, 1, 1, 7, 7, 7],
			['Condition', 'Mean of Latency', 'SEM of Latency', 'Count of Latency',
				'Mean of Latency', 'SEM of Latency', 'Count of Latency'],
			['Control', 12, 2, 2, 14, 2, 2],
			['Drug', 24, 2, 2, 32, 2, 2],
		]);
	});

	it("should leave a combination nobody measured empty, never zero", async function () {
		let gaps = [
			['Condition', 'Day', 'Value'],
			['Control', 1, 5],
			['Drug', 7, 9],
		];
		let r = await table({ rows: [0], columns: [1], values: [{ column: 2, as: 'sum' }], totals: false }, gaps);
		assert.deepEqual(shown(r.cells), [
			['Day', 1, 7],
			['Condition', 'Sum of Value', 'Sum of Value'],
			['Control', 5, ''],
			['Drug', '', 9],
		]);
		// The claim this protects: a sum of nothing is not a measurement of 0
		assert.strictEqual(r.cells[2][2], '');
	});

	it("should refuse a spec that is not a pivot", async function () {
		let threw = async (spec) => {
			try {
				await table(spec);
				return '';
			}
			catch (e) {
				return String(e.message || e);
			}
		};
		assert.match(await threw({ rows: [0], columns: [], values: [] }), /at least one value/);
		assert.match(await threw({ rows: [], columns: [], values: [{ column: 3, as: 'sum' }] }),
			/down the side or across the top/);
	});

	it("should keep a numeric key a number, so the column still sorts", async function () {
		let r = await table({ rows: [1], columns: [], values: [{ column: 3, as: 'count' }], totals: false });
		assert.deepEqual(r.cells.slice(1).map(row => row[0]), [1, 7], 'days 1 and 7, not "1" and "7"');
	});

	// --- on the grid --------------------------------------------------------

	it("should write the pivot onto a sheet of its own", async function () {
		let instance = await openWorkbook();
		let made = await instance.call('createPivot', {
			spec: { rows: [0], columns: [1], values: [{ column: 3, as: 'average' }] },
			source: SOURCE,
		});
		assert.ok(made && made.sheetId, 'no sheet was made');
		assert.match(made.name, /^Pivot/, 'and it is named for what it is');

		let cells = await instance.call('sheetValues', { sheetId: made.sheetId, rows: 5, columns: 4 });
		assert.deepEqual(shown(cells), [
			['Day', 1, 7, 'Total'],
			['Condition', 'Mean of Latency', 'Mean of Latency', 'Total'],
			['Control', 12, 14, 13],
			['Drug', 24, 32, 28],
			['Total', 18, 23, 20.5],
		]);

		let [listed] = await instance.call('pivots');
		assert.equal(listed.sheetId, made.sheetId, 'the workbook knows it has a pivot');
		assert.equal(listed.data.sourceSheetId, 's1', 'and which records it is built from');
		assert.deepEqual(listed.data.spec.rows, [0]);
	});

	it("should rebuild itself when a measurement changes", async function () {
		let instance = await openWorkbook();
		let made = await instance.call('createPivot', {
			spec: { rows: [0], columns: [], values: [{ column: 3, as: 'average' }], totals: false },
			source: SOURCE,
		});
		let before = await instance.call('sheetValues', { sheetId: made.sheetId, rows: 3, columns: 2 });
		assert.equal(before[1][1], 13, 'Control is 10, 14, 12, 16');

		// D2 -- the first Control latency, 10 becomes 50
		await instance.call('runCommand', {
			id: 'sheet.command.set-range-values',
			params: {
				subUnitId: 's1',
				range: { startRow: 1, startColumn: 3, endRow: 1, endColumn: 3 },
				value: { v: 50 },
			},
		});
		// The refresh is debounced, since the event fires per keystroke
		await waitFor(async () => {
			let now = await instance.call('sheetValues', { sheetId: made.sheetId, rows: 3, columns: 2 });
			return now[1][1] === 23;
		}, 'the pivot followed the edit; cells = '
			+ JSON.stringify(await instance.call('sheetValues', { sheetId: made.sheetId, rows: 3, columns: 2 }))
			+ ' wakeups = ' + JSON.stringify(await instance.call('pivotWakeups')));
		let after = await instance.call('sheetValues', { sheetId: made.sheetId, rows: 3, columns: 2 });
		assert.equal(after[1][1], 23, '50, 14, 12 and 16 is 92, over four');
		assert.equal(after[2][1], 28, 'and Drug did not move');
	});

	it("should rebuild because it was told, not because someone looked", async function () {
		// The failure this guards against is the quiet one: a pivot that
		// still shows the right numbers only because something recomputed
		// them on the way out. The chart suite's equivalent test cannot tell
		// the difference, because reading a chart re-reads its cells -- a
		// pivot is cells, so this can.
		let instance = await openWorkbook();
		await instance.call('createPivot', {
			spec: { rows: [0], columns: [], values: [{ column: 3, as: 'average' }], totals: false },
			source: SOURCE,
		});
		await instance.call('runCommand', {
			id: 'sheet.command.set-range-values',
			params: {
				subUnitId: 's1',
				range: { startRow: 1, startColumn: 3, endRow: 1, endColumn: 3 },
				value: { v: 50 },
			},
		});
		await waitFor(() => instance.call('pivotWakeups').then(w => w.refreshed > 0),
			'a rebuild the edit asked for');
		let woke = await instance.call('pivotWakeups');
		assert.isAbove(woke.event + woke.command, 0, 'nothing woke the pivot up');
		assert.isAbove(woke.ran, 0, 'the wake-up never got as far as rebuilding');
		assert.equal(woke.error, '', 'the rebuild gave up: ' + woke.error);
		// Its own writing comes back as an edit, and must not start another
		assert.isAbove(woke.blocked, 0, 'writing the table did not guard against itself');
	});

	it("should come back live after a save and a reopen", async function () {
		let instance = await openWorkbook();
		await instance.call('createPivot', {
			spec: { rows: [0], columns: [], values: [{ column: 3, as: 'average' }], totals: false },
			source: SOURCE,
		});
		let file = instance.file;
		await instance.flush();
		win.Zotero_Tabs.close(instance.tabID);

		let again = await Ahafrog.Office.open({ file, collection, window: win });
		await again.whenLoaded();
		book = again;
		let [listed] = await again.call('pivots');
		assert.ok(listed, 'the pivot did not survive the round trip');
		assert.equal(listed.data.spec.values[0].as, 'average');

		// Live, not a block of frozen numbers: change a record and it moves
		await again.call('runCommand', {
			id: 'sheet.command.set-range-values',
			params: {
				subUnitId: listed.data.sourceSheetId,
				range: { startRow: 1, startColumn: 3, endRow: 1, endColumn: 3 },
				value: { v: 50 },
			},
		});
		await waitFor(async () => {
			let now = await again.call('sheetValues', { sheetId: listed.sheetId, rows: 3, columns: 2 });
			return now[1][1] === 23;
		}, 'the reopened pivot followed the edit; cells = '
			+ JSON.stringify(await again.call('sheetValues', { sheetId: listed.sheetId, rows: 3, columns: 2 })));
	});

	it("should change what it summarises, and shrink without leaving a tail", async function () {
		let instance = await openWorkbook();
		let made = await instance.call('createPivot', {
			spec: { rows: [0], columns: [1], values: [{ column: 3, as: 'average' }] },
			source: SOURCE,
		});
		let wide = await instance.call('sheetValues', { sheetId: made.sheetId, rows: 5, columns: 5 });
		assert.equal(wide[0][3], 'Total', 'the wide table has a total column');

		// Fewer columns than before: no day across the top, and no totals
		await instance.call('updatePivot', {
			sheetId: made.sheetId,
			spec: { columns: [], totals: false, values: [{ column: 3, as: 'count' }] },
		});
		let narrow = await instance.call('sheetValues', { sheetId: made.sheetId, rows: 5, columns: 5 });
		assert.deepEqual(shown(narrow).slice(0, 3), [
			['Condition', 'Count of Latency', '', '', ''],
			['Control', 4, '', '', ''],
			['Drug', 4, '', '', ''],
		], 'the old wider table was cleared, not left around the new one');
		assert.deepEqual(shown(narrow)[3], ['', '', '', '', ''], 'and nothing below it either');
	});

	it("should take the pivot's sheet away with it", async function () {
		let instance = await openWorkbook();
		let made = await instance.call('createPivot', {
			spec: { rows: [0], columns: [], values: [{ column: 3, as: 'sum' }] },
			source: SOURCE,
		});
		assert.lengthOf(await instance.call('pivots'), 1);
		assert.isTrue(await instance.call('removePivot', { sheetId: made.sheetId }));
		assert.lengthOf(await instance.call('pivots'), 0, 'the pivot stayed in the workbook');
	});

	// --- the options panel --------------------------------------------------

	it("should offer the fields by column name, not by letter", async function () {
		let instance = await openWorkbook();
		let names = await instance.call('pivotFields', { source: SOURCE });
		assert.deepEqual(names, ['Condition', 'Day', 'Mouse', 'Latency']);

		// Without a header row there are no names to offer, so letters it is
		let letters = await instance.call('pivotFields', { source: SOURCE, headerRow: false });
		assert.deepEqual(letters, ['A', 'B', 'C', 'D']);
	});

	it("should build a pivot from the panel, mean and SEM by default", async function () {
		let instance = await openWorkbook();
		// The records selected, as a click-drag would leave them
		await instance.call('selectRange', { range: SOURCE.range });
		await instance.call('openPivotDialog');

		let doc = instance._iframe.contentDocument;
		let box = doc.querySelector('.af-pivot-dialog');
		assert.ok(box, 'the options panel did not open');
		let fields = {};
		for (let label of box.querySelectorAll('.af-dialog-field')) {
			fields[label.querySelector('span').textContent] = label.querySelector('select, input');
		}
		assert.deepEqual([...fields['Down the side'].options].map(o => o.textContent),
			['None', 'Condition', 'Day', 'Mouse', 'Latency'], 'the fields are the column names');
		assert.equal(fields['Summarise'].value, '3', 'the last column is what gets summarised');
		assert.equal(fields.As.value, 'average', 'as a mean');
		assert.equal(fields['And as'].value, 'sem', 'with SEM waiting beside it');

		fields['Down the side'].value = '0';
		fields['Across the top'].value = '1';
		fields['And also'].value = '3';
		[...box.querySelectorAll('.af-dialog-btn')].find(b => b.classList.contains('primary')).click();

		await waitFor(() => instance.call('pivots').then(list => list.length === 1), 'the panel made a pivot');
		let [made] = await instance.call('pivots');
		let cells = await instance.call('sheetValues', { sheetId: made.sheetId, rows: 4, columns: 5 });
		assert.deepEqual(shown(cells)[1].slice(0, 3),
			['Condition', 'Mean of Latency', 'SEM of Latency']);
		assert.deepEqual(shown(cells)[2].slice(0, 3), ['Control', 12, 2]);
	});
});
