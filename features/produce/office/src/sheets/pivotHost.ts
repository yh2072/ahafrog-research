// A pivot table on its own sheet.
//
// Where it lives: the spec goes into the output sheet's own custom metadata,
// which is part of IWorksheetData and so is carried by workbook.save() into
// the Univer snapshot -- and package.ts carries that snapshot inside the
// .xlsx. So a pivot survives save and reopen here, and comes back live
// rather than as a block of frozen numbers. Same bargain as charts.
//
// Why its own sheet rather than a range on the source sheet: a pivot is
// rewritten whole on every refresh, so anything underneath it would be
// destroyed. A sheet of its own has nothing underneath, and it is also what
// the user wants to point a chart at or export on its own.

import { pivot, PivotSpec } from './pivot';
import { cellText } from './charts';

/** The key the output sheet's metadata is kept under. */
export const PIVOT_KEY = 'ahafrogPivot';

export interface PivotRange {
	startRow: number;
	startColumn: number;
	endRow: number;
	endColumn: number;
}

export interface PivotPlacement {
	spec: PivotSpec;
	/** The records it is built from. */
	sourceSheetId: string;
	sourceRange: PivotRange;
	/** What was written last time, so a table that shrinks leaves nothing behind. */
	size?: { rows: number; columns: number };
}

export interface PivotEnv {
	univerAPI: any;
	saveSoon: () => void;
	isZh: () => boolean;
}

/** Room to type beside and under the table. */
const SPARE_ROWS = 24;
const SPARE_COLUMNS = 6;

export function createPivots(env: PivotEnv) {
	let { univerAPI, saveSoon, isZh } = env;
	// Writing the table fires the same change event that triggers a refresh,
	// so a refresh that is already running must not start another
	let writing = false;
	let pending: any = null;

	function workbook() {
		return univerAPI.getActiveWorkbook?.() || null;
	}

	function sheetById(sheetId: string) {
		let wb = workbook();
		return (wb && sheetId && wb.getSheetBySheetId?.(sheetId)) || null;
	}

	function placementOf(ws: any): PivotPlacement | null {
		let custom = ws?.getCustomMetadata?.();
		let place = custom && (custom as any)[PIVOT_KEY];
		return place && place.spec ? place as PivotPlacement : null;
	}

	/** Every pivot in the workbook, by the sheet it is written on. */
	function list(): { sheetId: string; name: string; data: PivotPlacement }[] {
		let wb = workbook();
		let out: { sheetId: string; name: string; data: PivotPlacement }[] = [];
		for (let ws of wb?.getSheets?.() || []) {
			let place = placementOf(ws);
			if (place) {
				out.push({ sheetId: ws.getSheetId(), name: ws.getSheetName(), data: place });
			}
		}
		return out;
	}

	function get(sheetId: string): PivotPlacement | null {
		return placementOf(sheetById(sheetId));
	}

	/** The records a pivot is built from, as a plain grid. */
	function rowsOf(place: PivotPlacement): any[][] {
		let ws = sheetById(place.sourceSheetId);
		let r = place.sourceRange;
		if (!ws || !r) {
			return [];
		}
		try {
			return ws.getRange(r.startRow, r.startColumn,
				r.endRow - r.startRow + 1, r.endColumn - r.startColumn + 1).getValues() || [];
		}
		catch (e) {
			// The source sheet was deleted or shrank under the pivot
			return [];
		}
	}

	/**
	 * What the pivot says right now, without writing it.
	 *
	 * The tests use this, and so does the dialog's preview -- neither needs
	 * a sheet to exist first.
	 */
	function tableOf(place: PivotPlacement) {
		return pivot(rowsOf(place), place.spec, isZh());
	}

	/** The column names the source offers, for the options panel. */
	function fieldNames(source?: { sheetId: string; range: PivotRange }, headerRow = true): string[] {
		let use = source || selected();
		if (!use) {
			return [];
		}
		let ws = sheetById(use.sheetId);
		let r = use.range;
		if (!ws) {
			return [];
		}
		let width = r.endColumn - r.startColumn + 1;
		let first: any[] = [];
		try {
			first = ws.getRange(r.startRow, r.startColumn, 1, width).getValues()?.[0] || [];
		}
		catch (e) {
			first = [];
		}
		let out: string[] = [];
		for (let c = 0; c < width; c++) {
			let name = headerRow ? cellText(first[c]).trim() : '';
			out.push(name || letter(r.startColumn + c));
		}
		return out;
	}

	function letter(index: number): string {
		let n = Math.max(0, Math.floor(index));
		let out = '';
		for (;;) {
			out = String.fromCharCode(65 + (n % 26)) + out;
			if (n < 26) {
				return out;
			}
			n = Math.floor(n / 26) - 1;
		}
	}

	/**
	 * The records to build from: the selection when it is a block, otherwise
	 * everything on the sheet.
	 *
	 * A pivot of three of the forty rows someone happened to have selected is
	 * almost never what was meant, so a single cell means "all of it".
	 */
	function selected(): { sheetId: string; range: PivotRange } | null {
		let ws = workbook()?.getActiveSheet?.();
		if (!ws) {
			return null;
		}
		let sel = ws.getActiveRange?.();
		let r = sel?.getRange?.();
		if (r && r.endRow > r.startRow && r.endColumn > r.startColumn) {
			return {
				sheetId: ws.getSheetId(),
				range: { startRow: r.startRow, startColumn: r.startColumn, endRow: r.endRow, endColumn: r.endColumn },
			};
		}
		let all = ws.getDataRange?.()?.getRange?.();
		if (!all || (all.endRow == all.startRow && all.endColumn == all.startColumn)) {
			return null;
		}
		return {
			sheetId: ws.getSheetId(),
			range: { startRow: all.startRow, startColumn: all.startColumn, endRow: all.endRow, endColumn: all.endColumn },
		};
	}

	function freeName(base: string): string {
		let wb = workbook();
		let taken = new Set((wb?.getSheets?.() || []).map((s: any) => s.getSheetName()));
		if (!taken.has(base)) {
			return base;
		}
		for (let i = 2; i < 500; i++) {
			if (!taken.has(base + ' ' + i)) {
				return base + ' ' + i;
			}
		}
		return base + ' ' + Date.now();
	}

	/** Put the table into a sheet, clearing whatever the last one left. */
	function write(ws: any, place: PivotPlacement): { rows: number; columns: number } {
		let table = pivot(rowsOf(place), place.spec, isZh());
		let rows = table.cells.length;
		let columns = Math.max(1, ...table.cells.map(line => line.length));
		writing = true;
		try {
			// The previous table may have been larger; clearing only what it
			// covered leaves the rest of the sheet (and the user's own notes
			// beside it) alone
			let was = place.size;
			if (was && (was.rows > rows || was.columns > columns)) {
				try {
					ws.getRange(0, 0, Math.max(was.rows, rows), Math.max(was.columns, columns)).clearContent();
				}
				catch (e) {
					// The sheet is smaller than it was; nothing to clear
				}
			}
			if (ws.getMaxRows?.() < rows + SPARE_ROWS) {
				ws.setRowCount?.(rows + SPARE_ROWS);
			}
			if (ws.getMaxColumns?.() < columns + SPARE_COLUMNS) {
				ws.setColumnCount?.(columns + SPARE_COLUMNS);
			}
			let padded = table.cells.map(line =>
				line.concat(new Array(Math.max(0, columns - line.length)).fill('')));
			ws.getRange(0, 0, rows, columns).setValues(padded);
			// Bold, and nothing else: a background colour picked here would be
			// wrong in one of the two themes, and the grid already draws lines
			ws.getRange(0, 0, table.headerRows, columns).setFontWeight?.('bold');
			ws.setFrozenRows?.(table.headerRows);
			ws.setFrozenColumns?.(table.labelColumns);
		}
		finally {
			writing = false;
		}
		return { rows, columns };
	}

	function remember(ws: any, place: PivotPlacement) {
		let custom = { ...(ws.getCustomMetadata?.() || {}) } as any;
		custom[PIVOT_KEY] = place;
		ws.setCustomMetadata(custom);
	}

	/**
	 * A new pivot, on a sheet of its own.
	 *
	 * @param spec which columns go where
	 * @param source the records; the selection or the whole sheet by default
	 * @return the new sheet's id and name
	 */
	function create(spec: PivotSpec, source?: { sheetId: string; range: PivotRange }):
			{ sheetId: string; name: string; rows: number; columns: number } {
		watch();
		let wb = workbook();
		let use = source || selected();
		if (!wb || !use) {
			throw new Error('there are no records on this sheet to summarise');
		}
		let place: PivotPlacement = { spec, sourceSheetId: use.sheetId, sourceRange: use.range };
		// Computed before the sheet exists, so a spec that cannot be
		// summarised does not leave an empty sheet behind
		let table = pivot(rowsOf(place), spec, isZh());
		let name = freeName(isZh() ? '透视表' : 'Pivot');
		let ws = wb.create(name, table.cells.length + SPARE_ROWS,
			Math.max(1, ...table.cells.map(l => l.length)) + SPARE_COLUMNS);
		if (!ws) {
			throw new Error('the pivot sheet could not be created');
		}
		let size = write(ws, place);
		remember(ws, { ...place, size });
		saveSoon();
		return { sheetId: ws.getSheetId(), name: ws.getSheetName(), rows: size.rows, columns: size.columns };
	}

	/** Build it again from the records as they are now. */
	function refresh(sheetId: string): { rows: number; columns: number } | null {
		let ws = sheetById(sheetId);
		let place = placementOf(ws);
		if (!ws || !place) {
			return null;
		}
		let size = write(ws, place);
		remember(ws, { ...place, size });
		return size;
	}

	function refreshAll(): number {
		let done = 0;
		for (let { sheetId } of list()) {
			if (refresh(sheetId)) {
				done++;
			}
		}
		return done;
	}

	/** Change what a pivot summarises, keeping its sheet and its source. */
	function update(sheetId: string, spec: Partial<PivotSpec>): PivotPlacement {
		watch();
		let ws = sheetById(sheetId);
		let was = placementOf(ws);
		if (!ws || !was) {
			throw new Error('no pivot on that sheet');
		}
		let place: PivotPlacement = { ...was, spec: { ...was.spec, ...spec } as PivotSpec };
		let size = write(ws, place);
		remember(ws, { ...place, size });
		saveSoon();
		return { ...place, size };
	}

	function remove(sheetId: string): boolean {
		let wb = workbook();
		let ws = sheetById(sheetId);
		if (!wb || !ws || !placementOf(ws)) {
			return false;
		}
		wb.deleteSheet?.(ws);
		saveSoon();
		return true;
	}

	/** Which wake-up actually arrives, for the one test that asks. */
	// Kept because the one failure nobody would ever notice is a pivot that
	// quietly stops rebuilding: these say whether the wake-up arrived, whether
	// it got as far as running, and why it gave up if it did
	let woke: any = { event: 0, command: 0, blocked: 0, ran: 0, refreshed: 0, error: '' };
	let watching = { event: false, command: false };

	/**
	 * A cell changed somewhere: rebuild every pivot, shortly.
	 *
	 * Debounced, because a single edit runs several mutations and the cell
	 * editor fires per keystroke, while rebuilding writes a block of cells.
	 * Guarded against its own writes, which arrive the same way.
	 */
	function wake() {
		if (writing) {
			// Our own writing, arriving back as an edit
			woke.blocked++;
			return;
		}
		clearTimeout(pending);
		pending = setTimeout(() => {
			pending = null;
			woke.ran++;
			try {
				woke.refreshed += refreshAll();
			}
			catch (e: any) {
				// A source sheet that went away is not worth a dialog; the
				// pivot keeps the numbers it last had. Kept, though, rather
				// than dropped: a rebuild that silently stops happening is
				// the one failure nobody would notice
				woke.error = String(e?.message || e);
			}
		}, 200);
	}

	/** The mutations that mean a cell's value is now different. */
	const VALUE_MUTATIONS = [
		'sheet.mutation.set-range-values',
		'sheet.mutation.move-range',
		'sheet.mutation.reorder-range',
		'sheet.mutation.set-row-data',
		'sheet.mutation.set-col-data',
		'sheet.mutation.insert-row',
		'sheet.mutation.insert-col',
		'sheet.mutation.remove-rows',
		'sheet.mutation.remove-col',
	];

	/**
	 * Keep every pivot current.
	 *
	 * Two ways in, because the facade's own SheetValueChanged only fires
	 * once it can work out which ranges an edit touched, and returns
	 * silently when it cannot -- so it cannot be the only way a pivot hears
	 * about an edit. The command listener sees every mutation the workbook
	 * runs and needs nothing worked out. Both land on the same debounce, so
	 * hearing twice costs one rebuild.
	 */
	function watch() {
		if (!watching.event) {
			try {
				univerAPI.addEvent?.(univerAPI.Event?.SheetValueChanged, () => {
					woke.event++;
					wake();
				});
				watching.event = true;
			}
			catch (e) {
				// An older facade without the event: the command listener
				// below is the one that matters anyway
			}
		}
		// The workbook may not exist yet when the host sets up, and a
		// listener on nothing listens to nothing -- so this is tried again
		// whenever a pivot is made or changed, and is idempotent
		if (!watching.command) {
			let wb = workbook();
			if (wb?.onCommandExecuted) {
				wb.onCommandExecuted((command: any) => {
					if (command && VALUE_MUTATIONS.indexOf(command.id) > -1) {
						woke.command++;
						wake();
					}
				});
				watching.command = true;
			}
		}
	}

	/** For the tests: which wake-up arrived, and how many rebuilds it caused. */
	function wakeups() {
		return { ...woke, watching: { ...watching } };
	}

	return {
		create, refresh, refreshAll, update, remove, list, get,
		tableOf, fieldNames, selectedSource: selected, watch, wakeups,
	};
}
