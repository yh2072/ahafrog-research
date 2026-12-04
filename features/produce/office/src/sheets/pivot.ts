// A pivot table: rows of records in, a cross-tabulation out.
//
// Pure arithmetic over a grid -- no Univer, no DOM -- so it runs in node and
// every number below is checked against one worked by hand.
//
// What makes this one a research pivot rather than a generic one is the list
// of summaries: n, mean, SD and SEM are what a results table is made of, and
// "mean +/- SEM per condition per timepoint" is the single most common thing
// anyone does to a sheet of measurements. Excel's pivot has no SEM at all.
//
// Two decisions worth knowing about:
//
//   - A missing combination is left EMPTY, never zero. "We did not run that
//     condition" and "we ran it and measured nothing" are different claims,
//     and a pivot that writes 0 for the first one invents data.
//   - The layout is flat: every body row repeats its row labels instead of
//     indenting under a merged heading. That is Excel's "tabular form", and
//     it is the only form a chart, a statistics package or our own .xlsx
//     exporter can read back without unpicking merges.

import { cellText, num } from './charts';

export type Aggregation =
	| 'sum' | 'count' | 'countUnique' | 'average' | 'median'
	| 'min' | 'max' | 'stdev' | 'sem';

export const AGGREGATIONS: Aggregation[] = [
	'sum', 'count', 'countUnique', 'average', 'median', 'min', 'max', 'stdev', 'sem',
];

export interface PivotValue {
	/** A column index within the source range. */
	column: number;
	as: Aggregation;
	/** Overrides the column's own name in the header. */
	label?: string;
}

export interface PivotSpec {
	/** Source column indices down the side, outermost first. */
	rows: number[];
	/** Source column indices across the top, outermost first. */
	columns: number[];
	values: PivotValue[];
	/** The source's first row holds column names. Default true. */
	headerRow?: boolean;
	/** A grand total row and column. Default true. */
	totals?: boolean;
	/** What an empty key is called. Default "(blank)" / "（空）". */
	blankLabel?: string;
}

export interface PivotResult {
	/** The whole table, header rows first, ready to write into a sheet. */
	cells: any[][];
	/** How many of those rows are header. */
	headerRows: number;
	/** How many leading columns are row labels. */
	labelColumns: number;
	/** Source rows that held no usable key or value. */
	skipped: number;
}

const SEPARATOR = '\u0000';

/** The label a summary wears when the user has not named it. */
export function aggregationLabel(as: Aggregation, column: string, zh: boolean): string {
	let zhName: Record<Aggregation, string> = {
		sum: '求和', count: '计数', countUnique: '去重计数', average: '平均',
		median: '中位数', min: '最小', max: '最大', stdev: '标准差', sem: '标准误',
	};
	let enName: Record<Aggregation, string> = {
		sum: 'Sum', count: 'Count', countUnique: 'Unique', average: 'Mean',
		median: 'Median', min: 'Min', max: 'Max', stdev: 'SD', sem: 'SEM',
	};
	let name = zh ? zhName[as] : enName[as];
	return column ? (zh ? `${column} ${name}` : `${name} of ${column}`) : name;
}

/**
 * One summary of a bag of cell values.
 *
 * @return a number, or null when there is nothing to summarise -- which the
 *     caller writes as an empty cell rather than as zero
 */
export function summarise(values: any[], as: Aggregation): number | null {
	if (as == 'count') {
		// Everything present counts, text included: "how many measurements"
		return values.filter(v => cellText(v).trim() !== '').length || null;
	}
	if (as == 'countUnique') {
		let seen = new Set(values.map(v => cellText(v).trim()).filter(t => t !== ''));
		return seen.size || null;
	}
	let numbers = values.map(num).filter((n): n is number => n !== null);
	if (!numbers.length) {
		return null;
	}
	switch (as) {
		case 'sum':
			return numbers.reduce((a, b) => a + b, 0);
		case 'average':
			return numbers.reduce((a, b) => a + b, 0) / numbers.length;
		case 'min':
			return Math.min(...numbers);
		case 'max':
			return Math.max(...numbers);
		case 'median': {
			let sorted = numbers.slice().sort((a, b) => a - b);
			let half = sorted.length >> 1;
			return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
		}
		case 'stdev':
		case 'sem': {
			// The sample standard deviation, dividing by n-1: these are
			// measurements of a population, not the population
			if (numbers.length < 2) {
				return null;
			}
			let mean = numbers.reduce((a, b) => a + b, 0) / numbers.length;
			let ss = numbers.reduce((a, b) => a + (b - mean) * (b - mean), 0);
			let sd = Math.sqrt(ss / (numbers.length - 1));
			return as == 'sem' ? sd / Math.sqrt(numbers.length) : sd;
		}
		default:
			return null;
	}
}

/**
 * A key on its way into a cell.
 *
 * Keys are strings while they are bucketing records, because that is what a
 * Map wants. But a timepoint column headed by the text "7" will not sort,
 * chart or compute as a number afterwards, so a key that is simply a number
 * written out goes back in as one. "1,200", "007" and "50%" do not survive
 * the round trip to a number unchanged, so they stay as they were typed.
 */
function keyCell(key: string): any {
	let n = num(key);
	return n !== null && String(n) === key ? n : key;
}

/** Keys sort as numbers when they are numbers, and as text otherwise. */
function compareKeys(a: string, b: string): number {
	let x = num(a);
	let y = num(b);
	if (x !== null && y !== null) {
		return x - y;
	}
	if (x !== null) {
		return -1;
	}
	if (y !== null) {
		return 1;
	}
	return a.localeCompare(b, undefined, { numeric: true });
}

/** Combinations in order, outermost field first. */
function sortCombos(combos: string[][]): string[][] {
	return combos.slice().sort((a, b) => {
		for (let i = 0; i < Math.max(a.length, b.length); i++) {
			let d = compareKeys(a[i] ?? '', b[i] ?? '');
			if (d) {
				return d;
			}
		}
		return 0;
	});
}

function headerName(grid: any[][], column: number, headerRow: boolean): string {
	if (headerRow && grid.length) {
		let name = cellText(grid[0][column]).trim();
		if (name) {
			return name;
		}
	}
	return columnLetter(column);
}

/** A, B, ... Z, AA -- what a sheet calls a column with no name of its own. */
export function columnLetter(index: number): string {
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
 * Cross-tabulate a grid.
 *
 * @param grid the source cells, including the header row when there is one
 * @param spec which columns go where, and how the values are summarised
 * @param zh whether the default labels are in Chinese
 */
export function pivot(grid: any[][], spec: PivotSpec, zh = false): PivotResult {
	let headerRow = spec.headerRow !== false;
	let totals = spec.totals !== false;
	let blank = spec.blankLabel || (zh ? '（空）' : '(blank)');
	let rowFields = spec.rows || [];
	let colFields = spec.columns || [];
	let values = (spec.values || []).filter(v => v && Number.isInteger(v.column));
	if (!values.length) {
		throw new Error('a pivot needs at least one value to summarise');
	}
	if (!rowFields.length && !colFields.length) {
		throw new Error('a pivot needs at least one field down the side or across the top');
	}

	let body = headerRow ? grid.slice(1) : grid;
	// Bucket every record under its row key and its column key at once
	let buckets = new Map<string, any[][]>();
	let rowCombos = new Map<string, string[]>();
	let colCombos = new Map<string, string[]>();
	let skipped = 0;
	let keyOf = (record: any[], fields: number[]) =>
		fields.map(c => cellText(record[c]).trim() || blank);

	for (let record of body) {
		if (!record || !record.length || record.every(cell => cellText(cell).trim() === '')) {
			skipped++;
			continue;
		}
		let rowKey = keyOf(record, rowFields);
		let colKey = keyOf(record, colFields);
		rowCombos.set(rowKey.join(SEPARATOR), rowKey);
		colCombos.set(colKey.join(SEPARATOR), colKey);
		let at = rowKey.join(SEPARATOR) + '\u0001' + colKey.join(SEPARATOR);
		let bucket = buckets.get(at);
		if (!bucket) {
			bucket = values.map(() => []);
			buckets.set(at, bucket);
		}
		values.forEach((v, i) => bucket![i].push(record[v.column]));
	}

	let rowKeys = sortCombos([...rowCombos.values()]);
	let colKeys = sortCombos([...colCombos.values()]);
	// With nothing across the top there is one nameless column group, so the
	// value columns still line up under the row labels
	let groups = colFields.length ? colKeys : [[]];

	let labelColumns = Math.max(1, rowFields.length);
	let valueLabels = values.map(v =>
		v.label || aggregationLabel(v.as, headerName(grid, v.column, headerRow), zh));
	// One header row per field across the top, then one for the value names.
	// The value row is there even for a single value: it is what says which
	// column the numbers under it are a summary of
	let headerRows = colFields.length + 1;
	let width = labelColumns + groups.length * values.length + (totals ? values.length : 0);
	let cells: any[][] = [];
	for (let r = 0; r < headerRows; r++) {
		cells.push(new Array(width).fill(''));
	}

	// The column-field values, one row each, written once per group
	colFields.forEach((field, depth) => {
		let name = headerName(grid, field, headerRow);
		cells[depth][Math.max(0, labelColumns - 1)] = name;
		groups.forEach((group, g) => {
			let at = labelColumns + g * values.length;
			// Repeated above every value column of the group rather than
			// merged: a merged header is unreadable to everything downstream
			for (let i = 0; i < values.length; i++) {
				cells[depth][at + i] = group[depth] == null ? '' : keyCell(group[depth]);
			}
		});
	});

	let last = headerRows - 1;
	rowFields.forEach((field, i) => {
		cells[last][i] = headerName(grid, field, headerRow);
	});
	if (!rowFields.length) {
		cells[last][0] = zh ? '合计' : 'Total';
	}
	groups.forEach((_group, g) => {
		valueLabels.forEach((label, i) => {
			cells[last][labelColumns + g * values.length + i] = label;
		});
	});
	let totalAt = labelColumns + groups.length * values.length;
	if (totals) {
		let word = zh ? '总计' : 'Total';
		valueLabels.forEach((label, i) => {
			cells[last][totalAt + i] = values.length > 1 ? `${word} · ${label}` : word;
		});
		if (colFields.length) {
			cells[0][totalAt] = word;
		}
	}

	let valuesAt = (rowKey: string[], colKey: string[], i: number): any[] => {
		let bucket = buckets.get(rowKey.join(SEPARATOR) + '\u0001' + colKey.join(SEPARATOR));
		return bucket ? bucket[i] : [];
	};
	let acrossRow = (rowKey: string[], i: number): any[] => {
		let all: any[] = [];
		for (let colKey of colKeys) {
			all = all.concat(valuesAt(rowKey, colKey, i));
		}
		return all;
	};

	for (let rowKey of rowKeys) {
		let line: any[] = new Array(width).fill('');
		rowFields.forEach((_f, i) => {
			line[i] = rowKey[i] == null ? '' : keyCell(rowKey[i]);
		});
		if (!rowFields.length) {
			line[0] = zh ? '合计' : 'Total';
		}
		groups.forEach((group, g) => {
			values.forEach((v, i) => {
				let got = summarise(colFields.length ? valuesAt(rowKey, group, i) : acrossRow(rowKey, i), v.as);
				line[labelColumns + g * values.length + i] = got === null ? '' : got;
			});
		});
		if (totals) {
			values.forEach((v, i) => {
				// Summarised again from the records, not from the row's own
				// cells: the mean of means is not the mean, and the SD of
				// SDs is not anything
				let got = summarise(acrossRow(rowKey, i), v.as);
				line[totalAt + i] = got === null ? '' : got;
			});
		}
		cells.push(line);
	}

	if (totals && rowFields.length) {
		let line: any[] = new Array(width).fill('');
		line[0] = zh ? '总计' : 'Total';
		let down = (colKey: string[] | null, i: number): any[] => {
			let all: any[] = [];
			for (let rowKey of rowKeys) {
				all = all.concat(colKey ? valuesAt(rowKey, colKey, i) : acrossRow(rowKey, i));
			}
			return all;
		};
		groups.forEach((group, g) => {
			values.forEach((v, i) => {
				let got = summarise(down(colFields.length ? group : null, i), v.as);
				line[labelColumns + g * values.length + i] = got === null ? '' : got;
			});
		});
		if (totals) {
			values.forEach((v, i) => {
				let got = summarise(down(null, i), v.as);
				line[totalAt + i] = got === null ? '' : got;
			});
		}
		cells.push(line);
	}

	return { cells, headerRows, labelColumns, skipped };
}
