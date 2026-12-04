// xlsx <-> Univer workbook snapshot.
//
// Univer's own xlsx exchange is a paid server feature, so this is ExcelJS
// on both sides. It carries what a research spreadsheet actually holds --
// values, formulas, merges, column widths, row heights, number formats and the
// common cell styles -- and says nothing about charts, pivots or macros, which
// it drops. That is why an imported .xlsx is never overwritten: the original
// stays beside the working copy (see OfficeFiles in chrome).

import { hex6 } from './color';
import ExcelJS from 'exceljs';

// Univer measures in px; Excel widths are in characters and heights in points.
const PX_PER_CHAR = 7.5;
const PX_PER_PT = 96 / 72;

type Style = Record<string, any>;

function argbToHex(argb?: string): string | undefined {
	if (!argb || argb.length < 6) {
		return undefined;
	}
	return '#' + argb.slice(-6).toLowerCase();
}

function hexToArgb(hex?: string): string | undefined {
	if (!hex) {
		return undefined;
	}
	let h = hex6(hex);
	return h ? 'FF' + h : undefined;
}

const H_ALIGN: Record<string, number> = { left: 1, center: 2, right: 3, justify: 4 };
const V_ALIGN: Record<string, number> = { top: 1, middle: 2, bottom: 3 };
// Univer's BorderStyleTypes, in order, are Excel's border styles
const BORDER_STYLES = ['none', 'thin', 'hair', 'dotted', 'dashed', 'dashDot', 'dashDotDot', 'double',
	'medium', 'mediumDashed', 'mediumDashDot', 'mediumDashDotDot', 'slantDashDot', 'thick'];
const BORDER_SIDES: [string, string][] = [['t', 'top'], ['b', 'bottom'], ['l', 'left'], ['r', 'right']];
// What a formula evaluates to when it fails; Excel stores these as errors,
// not as text that happens to start with '#'
const ERRORS = new Set(['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A',
	'#GETTING_DATA', '#SPILL!', '#CALC!']);

function colNumber(letters: string) {
	let n = 0;
	for (let ch of letters.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64;
	return n;
}

function colLetters(n: number) {
	let s = '';
	for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
	return s;
}

const MAX_COL = 16384;
const MAX_ROW = 1048576;

/**
 * A formula as it reads moved down dr rows and right dc columns, the way a
 * spreadsheet moves a filled or copied formula: $-anchored parts stay put,
 * text in quotes and quoted sheet names are left alone, and a reference
 * pushed off the sheet becomes #REF!.
 *
 * Univer stores a filled range as one formula plus cells that only name it
 * (`si`); Excel needs each cell's own formula.
 */
export function moveFormula(formula: string, dr: number, dc: number) {
	let col = (abs: string, letters: string) => {
		let n = abs ? colNumber(letters) : colNumber(letters) + dc;
		return n < 1 || n > MAX_COL ? null : abs + colLetters(n);
	};
	let row = (abs: string, digits: string) => {
		let n = abs ? Number(digits) : Number(digits) + dr;
		return n < 1 || n > MAX_ROW ? null : abs + n;
	};
	return formula.split(/("(?:[^"]|"")*"|'(?:[^']|'')*')/).map((part, i) => {
		if (i % 2) return part;
		return part
			// A1, $A$1, Sheet1!B2 -- never LOG10( or a name like ABCD1
			.replace(/(?<![A-Za-z0-9_.$])(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(!])/g, (m, ca, c, ra, r) => {
				if (colNumber(c) > MAX_COL) return m;
				let a = col(ca, c);
				let b = row(ra, r);
				return a && b ? a + b : '#REF!';
			})
			// Whole columns (A:C) and whole rows (1:3)
			.replace(/(?<![A-Za-z0-9_.$])(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})(?![A-Za-z0-9_(])/g, (m, a1, c1, a2, c2) => {
				if (colNumber(c1) > MAX_COL || colNumber(c2) > MAX_COL) return m;
				let a = col(a1, c1);
				let b = col(a2, c2);
				return a && b ? a + ':' + b : '#REF!';
			})
			.replace(/(?<![A-Za-z0-9_.$])(\$?)(\d+):(\$?)(\d+)(?![A-Za-z0-9_.(])/g, (m, a1, r1, a2, r2) => {
				let a = row(a1, r1);
				let b = row(a2, r2);
				return a && b ? a + ':' + b : '#REF!';
			});
	}).join('');
}

/**
 * Each cell's own formula: a cell that only names a shared formula (`si`)
 * gets its origin's formula moved to where it sits.
 */
function formulasOf(cellData: Record<string, Record<string, any>>) {
	let origins = new Map<string, { r: number; c: number; f: string }>();
	for (let [r, cols] of Object.entries(cellData || {})) {
		for (let [c, data] of Object.entries(cols || {})) {
			if (data?.si && data.f) origins.set(data.si, { r: Number(r), c: Number(c), f: String(data.f) });
		}
	}
	return (r: number, c: number, data: any): string | null => {
		if (data.f) return String(data.f);
		let origin = data.si ? origins.get(data.si) : null;
		return origin ? moveFormula(origin.f, r - origin.r, c - origin.c) : null;
	};
}

/** A cell's value as Excel should store it: numbers as numbers, TRUE as true. */
function plainValue(data: any) {
	let v = data.v;
	if (data.t == 3) {
		return v === true || v === 1 || String(v).toUpperCase() == 'TRUE';
	}
	// Univer can hold a number as text ('1.204E+24'); typed as a number, it
	// must reach Excel as one, or SUM() over it is 0
	if (data.t == 2 && typeof v == 'string' && v.trim() !== '' && Number.isFinite(Number(v))) {
		return Number(v);
	}
	return v;
}

function styleFromCell(cell: ExcelJS.Cell): Style | null {
	let s: Style = {};
	let f = cell.font || {};
	if (f.bold) s.bl = 1;
	if (f.italic) s.it = 1;
	if (f.underline) s.ul = { s: 1 };
	if (f.strike) s.st = { s: 1 };
	if (f.size) s.fs = f.size;
	if (f.name) s.ff = f.name;
	let color = argbToHex((f.color as any)?.argb);
	if (color) s.cl = { rgb: color };
	let fill = cell.fill as any;
	if (fill?.type == 'pattern' && fill.fgColor?.argb) {
		s.bg = { rgb: argbToHex(fill.fgColor.argb) };
	}
	let a = cell.alignment || {};
	if (a.horizontal && H_ALIGN[a.horizontal]) s.ht = H_ALIGN[a.horizontal];
	if (a.vertical && V_ALIGN[a.vertical]) s.vt = V_ALIGN[a.vertical];
	if (a.wrapText) s.tb = 3;
	if (cell.numFmt && cell.numFmt != 'General') s.n = { pattern: cell.numFmt };
	// Borders: a three-line table is nothing but its rules
	let bd: Style = {};
	for (let [key, side] of BORDER_SIDES) {
		let b = (cell.border as any)?.[side];
		let type = b?.style ? BORDER_STYLES.indexOf(b.style) : -1;
		if (type > 0) bd[key] = { s: type, cl: { rgb: argbToHex(b.color?.argb) || '#000000' } };
	}
	if (Object.keys(bd).length) s.bd = bd;
	return Object.keys(s).length ? s : null;
}

function cellValue(cell: ExcelJS.Cell): Record<string, any> | null {
	let v: any = cell.value;
	if (v === null || v === undefined) {
		return null;
	}
	if (typeof v == 'object' && ('formula' in v || 'sharedFormula' in v)) {
		// A shared formula's cell reads its own formula, already moved
		let result = v.result ?? null;
		if (result && typeof result == 'object') {
			result = 'error' in result ? result.error : null;
		}
		else if (result instanceof Date) {
			result = result.getTime() / 86400000 + 25569;
		}
		return { f: '=' + ('formula' in v ? v.formula : (cell as any).formula), v: result };
	}
	if (typeof v == 'object' && 'error' in v) {
		return { v: v.error, t: 1 };
	}
	if (typeof v == 'object' && 'richText' in v) {
		return { v: v.richText.map((r: any) => r.text).join(''), t: 1 };
	}
	if (typeof v == 'object' && 'text' in v) {
		// hyperlink
		return { v: v.text, t: 1 };
	}
	if (v instanceof Date) {
		// Excel serial date, which is what the number format then renders
		return { v: v.getTime() / 86400000 + 25569, t: 2 };
	}
	if (typeof v == 'number') return { v, t: 2 };
	if (typeof v == 'boolean') return { v: v ? 1 : 0, t: 3 };
	return { v: String(v), t: 1 };
}

export async function xlsxToWorkbook(bytes: Uint8Array, id: string, name: string) {
	let wb = new ExcelJS.Workbook();
	await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
	let styles: Record<string, Style> = {};
	let styleIDs = new Map<string, string>();
	let styleFor = (s: Style) => {
		let key = JSON.stringify(s);
		let sid = styleIDs.get(key);
		if (!sid) {
			sid = 's' + styleIDs.size;
			styleIDs.set(key, sid);
			styles[sid] = s;
		}
		return sid;
	};
	let sheets: Record<string, any> = {};
	let sheetOrder: string[] = [];
	wb.eachSheet((ws, index) => {
		let sheetID = 'sheet-' + index;
		sheetOrder.push(sheetID);
		let cellData: Record<number, Record<number, any>> = {};
		let maxRow = 0;
		let maxCol = 0;
		ws.eachRow({ includeEmpty: false }, (row, r) => {
			row.eachCell({ includeEmpty: false }, (cell, c) => {
				let data = cellValue(cell) || {};
				let s = styleFromCell(cell);
				if (s) data.s = styleFor(s);
				if (!Object.keys(data).length) return;
				(cellData[r - 1] ||= {})[c - 1] = data;
				maxRow = Math.max(maxRow, r);
				maxCol = Math.max(maxCol, c);
			});
		});
		let columnData: Record<number, any> = {};
		ws.columns?.forEach((col, i) => {
			if (col?.width) columnData[i] = { w: Math.round(col.width * PX_PER_CHAR) };
			if (col?.hidden) (columnData[i] ||= {}).hd = 1;
		});
		let rowData: Record<number, any> = {};
		ws.eachRow({ includeEmpty: true }, (row, r) => {
			if (row.height) rowData[r - 1] = { h: Math.round(row.height * PX_PER_PT) };
			if (row.hidden) (rowData[r - 1] ||= {}).hd = 1;
		});
		// A header row or label column frozen in Excel stays frozen
		let view: any = ws.views?.[0];
		let freeze = view?.state == 'frozen' && (view.xSplit || view.ySplit)
			? { xSplit: view.xSplit || 0, ySplit: view.ySplit || 0, startRow: view.ySplit || 0, startColumn: view.xSplit || 0 }
			: undefined;
		let mergeData = Object.keys((ws as any)._merges || {}).map((key) => {
			let m = (ws as any)._merges[key].model;
			return { startRow: m.top - 1, endRow: m.bottom - 1, startColumn: m.left - 1, endColumn: m.right - 1 };
		});
		sheets[sheetID] = {
			id: sheetID,
			name: ws.name,
			cellData,
			mergeData,
			columnData,
			rowData,
			rowCount: Math.max(100, maxRow + 20),
			columnCount: Math.max(26, maxCol + 5),
			hidden: ws.state == 'hidden' ? 1 : 0,
			...(freeze ? { freeze } : {}),
		};
	});
	if (!sheetOrder.length) {
		sheetOrder.push('sheet-1');
		sheets['sheet-1'] = { id: 'sheet-1', name: 'Sheet1', cellData: {}, rowCount: 100, columnCount: 26 };
	}
	return { id, name, appVersion: '1.2.0', locale: 'zhCN', styles, sheetOrder, sheets };
}

/**
 * A chart, as the other program will see it.
 *
 * .xlsx has no room for one of ours short of hand-written <c:chart> XML, so
 * what goes in the file is a picture where the chart is. Reopening the file
 * here brings the live chart back -- the package carries Univer's snapshot
 * beside the Office parts.
 */
export interface SheetPicture {
	sheetId: string;
	/** Fractional cell anchor: whole part the cell, fraction into it. */
	col: number;
	row: number;
	width: number;
	height: number;
	png: number[] | Uint8Array;
}

export async function workbookToXlsx(snapshot: any, pictures: SheetPicture[] = []): Promise<Uint8Array> {
	let wb = new ExcelJS.Workbook();
	wb.creator = 'AhaFrog-Research';
	// The results written below are this editor's; Excel recomputes them on
	// open rather than trusting them
	wb.calcProperties.fullCalcOnLoad = true;
	let styles = snapshot.styles || {};
	for (let sheetID of snapshot.sheetOrder || Object.keys(snapshot.sheets || {})) {
		let sheet = snapshot.sheets[sheetID];
		if (!sheet) continue;
		let ws = wb.addWorksheet(sheet.name || sheetID);
		if (sheet.hidden) ws.state = 'hidden';
		let freeze = sheet.freeze;
		if (freeze && (freeze.xSplit > 0 || freeze.ySplit > 0)) {
			ws.views = [{ state: 'frozen', xSplit: Math.max(0, freeze.xSplit), ySplit: Math.max(0, freeze.ySplit) }];
		}
		for (let [c, col] of Object.entries<any>(sheet.columnData || {})) {
			if (col?.w) ws.getColumn(Number(c) + 1).width = col.w / PX_PER_CHAR;
			if (col?.hd) ws.getColumn(Number(c) + 1).hidden = true;
		}
		for (let [r, row] of Object.entries<any>(sheet.rowData || {})) {
			if (row?.h) ws.getRow(Number(r) + 1).height = row.h / PX_PER_PT;
			if (row?.hd) ws.getRow(Number(r) + 1).hidden = true;
		}
		let formulaAt = formulasOf(sheet.cellData);
		for (let [r, cols] of Object.entries<any>(sheet.cellData || {})) {
			for (let [c, data] of Object.entries<any>(cols || {})) {
				if (!data) continue;
				let cell = ws.getCell(Number(r) + 1, Number(c) + 1);
				let formula = formulaAt(Number(r), Number(c), data);
				if (formula) {
					let result = data.v ?? undefined;
					if (typeof result == 'string' && ERRORS.has(result)) {
						result = { error: result };
					}
					else if (result !== undefined) {
						result = plainValue(data);
					}
					cell.value = { formula: formula.replace(/^=/, ''), result } as any;
				}
				else if (data.v !== undefined && data.v !== null) {
					cell.value = plainValue(data);
				}
				else if (data.p?.body?.dataStream) {
					// Rich text cell: keep the text
					cell.value = data.p.body.dataStream.replace(/\r\n?$/, '').replace(/\r/g, '\n');
				}
				let s: Style | undefined = typeof data.s == 'string' ? styles[data.s] : data.s;
				if (s) applyStyle(cell, s);
			}
		}
		for (let m of sheet.mergeData || []) {
			ws.mergeCells(m.startRow + 1, m.startColumn + 1, m.endRow + 1, m.endColumn + 1);
		}
		for (let pic of pictures) {
			if (pic.sheetId != sheetID) {
				continue;
			}
			try {
				let id = wb.addImage({ buffer: new Uint8Array(pic.png) as any, extension: 'png' });
				ws.addImage(id, {
					tl: { col: pic.col, row: pic.row } as any,
					ext: { width: pic.width, height: pic.height },
				});
			}
			catch (e) {
				// A picture that will not go in does not cost the workbook
			}
		}
	}
	let buffer = await wb.xlsx.writeBuffer();
	return new Uint8Array(buffer as ArrayBuffer);
}

function applyStyle(cell: ExcelJS.Cell, s: Style) {
	let font: any = {};
	if (s.bl) font.bold = true;
	if (s.it) font.italic = true;
	if (s.ul?.s) font.underline = true;
	if (s.st?.s) font.strike = true;
	if (s.fs) font.size = s.fs;
	if (s.ff) font.name = s.ff;
	let cl = hexToArgb(s.cl?.rgb);
	if (cl) font.color = { argb: cl };
	if (Object.keys(font).length) cell.font = font;
	let bg = hexToArgb(s.bg?.rgb);
	if (bg) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
	let align: any = {};
	let h = Object.keys(H_ALIGN).find(k => H_ALIGN[k] == s.ht);
	let v = Object.keys(V_ALIGN).find(k => V_ALIGN[k] == s.vt);
	if (h) align.horizontal = h;
	if (v) align.vertical = v;
	if (s.tb == 3) align.wrapText = true;
	if (Object.keys(align).length) cell.alignment = align;
	if (s.n?.pattern) cell.numFmt = s.n.pattern;
	let border: any = {};
	for (let [key, side] of BORDER_SIDES) {
		let b = s.bd?.[key];
		let style = b?.s ? BORDER_STYLES[b.s] : null;
		if (style) border[side] = { style, color: { argb: hexToArgb(b.cl?.rgb) || 'FF000000' } };
	}
	if (Object.keys(border).length) cell.border = border;
}
