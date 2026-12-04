// Text that is really a table.
//
// A chart in a paper is almost always drawn from numbers that are already in
// the paper -- a results table -- or pasted out of a spreadsheet. Both arrive
// as text, so both end up here: rows out, which is what charts.ts eats.
//
// Pure on purpose. Univer's table tokens are the only thing here that knows
// about the editor, and they are four characters.

// How Univer writes a table into a document's dataStream. Cell text ends at
// the cell's own paragraph mark, so a cell is "everything up to \r".
const TABLE_START = '\u001A';
const ROW_START = '\u001B';
const CELL_START = '\u001C';
const CELL_END = '\u001D';
const ROW_END = '\u000E';
const TABLE_END = '\u000F';

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;

/**
 * The cells of a table the user has selected in a document.
 *
 * Returns null when the text holds no table, so the caller can fall back to
 * reading it as pasted text instead of charting a sentence.
 */
export function rowsFromDocument(text: string): string[][] | null {
	if (!text || text.indexOf(ROW_START) < 0) {
		return null;
	}
	// A selection may start inside the table, so there is not always a
	// TABLE_START to anchor on -- the rows are what matters
	let body = text.slice(text.indexOf(ROW_START));
	let end = body.indexOf(TABLE_END);
	if (end >= 0) {
		body = body.slice(0, end);
	}
	let rows: string[][] = [];
	for (let raw of body.split(ROW_START)) {
		if (!raw) {
			continue;
		}
		let cells = raw.split(CELL_START).slice(1).map((cell) => {
			let at = cell.indexOf(CELL_END);
			return clean(at >= 0 ? cell.slice(0, at) : cell);
		});
		if (cells.length) {
			rows.push(cells);
		}
	}
	return rows.length ? rows : null;
}

/**
 * Pasted text as rows: tabs if there are any, otherwise commas.
 *
 * Tabs win because that is what a spreadsheet puts on the clipboard, and a
 * cell with a comma in it ("1,234") is common enough that guessing commas
 * first would split numbers in half.
 */
export function rowsFromText(text: string): string[][] {
	let lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim() !== '');
	if (!lines.length) {
		return [];
	}
	let tabbed = lines.some(l => l.includes('\t'));
	return lines.map(line => (tabbed ? line.split('\t') : splitCSV(line)).map(c => c.trim()));
}

/** A CSV line, respecting quotes around a cell that holds a comma. */
function splitCSV(line: string): string[] {
	let out: string[] = [];
	let cell = '';
	let quoted = false;
	for (let i = 0; i < line.length; i++) {
		let ch = line[i];
		if (quoted) {
			if (ch == '"') {
				if (line[i + 1] == '"') {
					cell += '"';
					i++;
				}
				else {
					quoted = false;
				}
			}
			else {
				cell += ch;
			}
		}
		else if (ch == '"') {
			quoted = true;
		}
		else if (ch == ',') {
			out.push(cell);
			cell = '';
		}
		else {
			cell += ch;
		}
	}
	out.push(cell);
	return out;
}

/** Rows as something a text box can show and the user can correct. */
export function rowsToText(rows: string[][]): string {
	return (rows || []).map(r => (r || []).join('\t')).join('\n');
}

/**
 * The rows in a stretch of document text, however they were written there.
 *
 * A selected table first; failing that, the text read as pasted rows.
 */
export function rowsFromSelection(text: string): string[][] {
	// Not clean(): that folds newlines into spaces, which is right inside a
	// cell and fatal between rows
	return rowsFromDocument(text) || rowsFromText(stripControl(text));
}

/** Control characters the editor uses for structure, but not line breaks. */
function stripControl(text: string): string {
	return String(text || '').replace(CONTROL, '');
}

function clean(text: string): string {
	// Paragraph and section marks inside a cell become nothing: a cell that
	// holds two paragraphs is still one cell
	return String(text || '')
		.replace(/\r\n/g, ' ')
		.replace(/[\r\n]/g, ' ')
		.replace(CONTROL, '')
		.trim();
}
