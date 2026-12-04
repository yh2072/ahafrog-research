// Charts for the spreadsheet. Univer 1.2's open presets ship none, so this is
// ours from the ground up.
//
// Two pure functions, no Univer in sight:
//
//   readRange(rows, spec)  -- a block of cells becomes categories + series
//   chartSVG(spec, rows)   -- that becomes an SVG string
//
// Keeping them pure is the point: the chart can be tested without a grid, a
// renderer or a browser, and the same SVG goes to the float DOM on screen, to
// the .xlsx exporter, and to a figure dropped into a paper.
//
// What a research chart needs that a business chart does not: error bars, and
// colours that survive both colour-blindness and a grayscale print. The two
// palettes below were not chosen by eye -- each slot was fitted to the OKLCH
// lightness band for its surface and then checked for CVD separation
// (deutan/tritan dE >= 8 on every adjacent pair), chroma floor and contrast.

export type ChartType = 'column' | 'bar' | 'line' | 'area' | 'scatter' | 'pie';

/** Which series holds the +/- for which other series. */
export interface ErrorBar {
	series: number;
	source: number;
}

export interface ChartSpec {
	type: ChartType;
	title?: string;
	/** Series run down the columns (default) or across the rows. */
	orientation?: 'columns' | 'rows';
	/** The first row names the series. */
	headerRow?: boolean;
	/** The first column labels the categories. */
	headerColumn?: boolean;
	stacked?: boolean;
	legend?: boolean;
	xTitle?: string;
	yTitle?: string;
	yMin?: number;
	yMax?: number;
	errorBars?: ErrorBar[];
	width?: number;
	height?: number;
	theme?: 'light' | 'dark';
	palette?: string[];
}

export interface ChartSeries {
	name: string;
	values: (number | null)[];
}

export interface ChartData {
	categories: string[];
	series: ChartSeries[];
}

// Fitted to OKLCH L 0.43-0.77 on a white surface; every adjacent pair clears
// dE 8 under deuteranopia and tritanopia, and 15 under normal vision.
export const PALETTE_LIGHT = [
	'#1F6FB2', '#D55E00', '#009E73', '#7B52AB',
	'#E69F00', '#56B4E9', '#CC79A7', '#8C8C00',
];

// The same eight identities re-stepped for L 0.48-0.67 on a dark surface --
// chosen, not flipped. Slots 2, 3 and 8 already sat in both bands.
export const PALETTE_DARK = [
	'#3B8FD6', '#D55E00', '#009E73', '#9B69D6',
	'#B17A00', '#0E9FD6', '#B46A93', '#8C8C00',
];

interface Ink {
	text: string;
	muted: string;
	grid: string;
	axis: string;
	surface: string;
}

const INK: Record<'light' | 'dark', Ink> = {
	light: { text: '#1F2328', muted: '#6A737D', grid: '#E4E7EA', axis: '#C2C8CE', surface: '#FFFFFF' },
	dark: { text: '#E6E8EA', muted: '#9BA1A6', grid: '#32373B', axis: '#4A5055', surface: '#1A1A1A' },
};

/** The gap the marks leave so two fills never touch. */
const GAP = 2;

function esc(s: unknown): string {
	return String(s ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

/** A cell as a number, or null if it is not one. Empty is not zero. */
export function num(v: any): number | null {
	if (typeof v == 'number') {
		return Number.isFinite(v) ? v : null;
	}
	if (typeof v == 'string') {
		let t = v.trim().replace(/,/g, '');
		if (!t) {
			return null;
		}
		// A trailing % is a number in the cell's clothing
		let pct = t.endsWith('%');
		let n = Number(pct ? t.slice(0, -1) : t);
		return Number.isFinite(n) ? (pct ? n / 100 : n) : null;
	}
	if (v && typeof v == 'object' && 'v' in v) {
		return num((v as any).v);
	}
	return null;
}

const FONT = 'system-ui,-apple-system,\'Segoe UI\',sans-serif';

/**
 * Text as presentation attributes, not a <style> block.
 *
 * An inline <svg>'s <style> is NOT scoped to that svg -- it applies to the
 * whole host document. Two charts on one page and the later one repaints the
 * earlier one's labels, which is exactly what happens when a sheet holds a
 * light chart and a dark one. Attributes also survive being pasted into a
 * paper, where none of our CSS follows.
 */
function text(x: number, y: number, anchor: string, fill: string, size: number,
		weight: number, body: string, transform?: string): string {
	let pos = transform ? `transform="${transform}"` : `x="${r(x)}" y="${r(y)}"`;
	return `<text ${pos} text-anchor="${anchor}" font-family="${FONT}" font-size="${size}"`
		+ (weight == 400 ? '' : ` font-weight="${weight}"`)
		+ ` fill="${fill}">${esc(body)}</text>`;
}

export function cellText(v: any): string {
	if (v && typeof v == 'object' && 'v' in v) {
		return cellText((v as any).v);
	}
	return v == null ? '' : String(v);
}

/**
 * A rectangle of cells becomes categories and series.
 *
 * Rows may be ragged and may hold Univer cell objects ({ v }) or bare values.
 */
export function readRange(rows: any[][], spec: ChartSpec = { type: 'column' }): ChartData {
	let grid: any[][] = (rows || []).map(r => Array.isArray(r) ? r.slice() : [r]);
	if (spec.orientation == 'rows') {
		let w = grid.reduce((m, r) => Math.max(m, r.length), 0);
		let flipped: any[][] = [];
		for (let c = 0; c < w; c++) {
			flipped.push(grid.map(r => r[c]));
		}
		grid = flipped;
	}
	if (!grid.length) {
		return { categories: [], series: [] };
	}

	let width = grid.reduce((m, r) => Math.max(m, r.length), 0);
	let headerRow = spec.headerRow == null ? looksLikeHeaderRow(grid) : spec.headerRow;
	let headerColumn = spec.headerColumn == null
		? looksLikeLabelColumn(grid, headerRow, width)
		: spec.headerColumn;

	let names: string[] = [];
	let body = grid;
	if (headerRow) {
		names = (grid[0] || []).map(cellText);
		body = grid.slice(1);
	}

	let first = headerColumn ? 1 : 0;
	let categories = body.map((r, i) => headerColumn ? cellText(r[0]) : String(i + 1));
	let series: ChartSeries[] = [];
	for (let c = first; c < width; c++) {
		series.push({
			name: names[c] || columnName(c, first),
			values: body.map(r => num(r[c])),
		});
	}
	return { categories, series };
}

function columnName(c: number, first: number): string {
	return 'Series ' + (c - first + 1);
}

/** A first row of text over columns of numbers is a header, not data. */
function looksLikeHeaderRow(grid: any[][]): boolean {
	if (grid.length < 2) {
		return false;
	}
	let head = grid[0] || [];
	let next = grid[1] || [];
	let headNums = head.filter(v => num(v) !== null).length;
	let nextNums = next.filter(v => num(v) !== null).length;
	return headNums < nextNums;
}

/**
 * Does the first column label the rows rather than hold a series?
 *
 * Text in the first column settles it. Numbers do not: a column headed Day,
 * Dose or Time is the x axis, and plotting it as a series is the single most
 * common thing a spreadsheet gets wrong about scientific data. So once a
 * header row has named the columns, the first one is the axis -- someone who
 * means it as data says headerColumn: false.
 */
function looksLikeLabelColumn(grid: any[][], headerRow: boolean, width: number): boolean {
	let body = headerRow ? grid.slice(1) : grid;
	if (!body.length || width < 2) {
		return false;
	}
	let textish = body.filter(r => r.length > 1 && num(r[0]) === null && cellText(r[0]) !== '').length;
	if (textish > body.length / 2) {
		return true;
	}
	return headerRow;
}

export interface Scale {
	lo: number;
	hi: number;
	step: number;
	ticks: number[];
	decimals: number;
}

/**
 * Round numbers on the axis: a step of 1, 2 or 5 times a power of ten.
 */
export function niceScale(min: number, max: number, count = 5): Scale {
	if (!Number.isFinite(min) || !Number.isFinite(max)) {
		min = 0;
		max = 1;
	}
	if (min > max) {
		[min, max] = [max, min];
	}
	if (min == max) {
		// A flat series still needs an axis to sit on
		let pad = Math.abs(min) > 0 ? Math.abs(min) / 2 : 1;
		min -= pad;
		max += pad;
	}
	let raw = (max - min) / Math.max(1, count);
	let mag = Math.pow(10, Math.floor(Math.log10(raw)));
	let norm = raw / mag;
	let step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
	let lo = Math.floor(min / step) * step;
	let hi = Math.ceil(max / step) * step;
	let ticks: number[] = [];
	// Walk by index, not by adding step: adding accumulates float error
	let n = Math.round((hi - lo) / step);
	for (let i = 0; i <= n; i++) {
		ticks.push(lo + i * step);
	}
	let decimals = Math.min(8, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)));
	return { lo, hi, step, ticks, decimals };
}

function fmt(v: number, decimals: number): string {
	if (v === 0) {
		return '0';
	}
	let a = Math.abs(v);
	if (a >= 1e7 || a < 1e-4) {
		return v.toExponential(1).replace('e+', 'e');
	}
	return v.toFixed(decimals);
}

/** Round to 2dp without trailing zeros -- for the SVG's own coordinates. */
function r(v: number): string {
	return (Math.round(v * 100) / 100).toString();
}

function visibleSeries(data: ChartData, spec: ChartSpec) {
	let hidden = new Set((spec.errorBars || []).map(e => e.source));
	return data.series
		.map((s, i) => ({ s, i }))
		.filter(x => !hidden.has(x.i));
}

function errorFor(spec: ChartSpec, index: number): number | null {
	let e = (spec.errorBars || []).find(x => x.series == index);
	return e ? e.source : null;
}

export function chartSVG(spec: ChartSpec, rows: any[][]): string {
	return chartSVGFromData(spec, readRange(rows, spec));
}

export function chartSVGFromData(spec: ChartSpec, data: ChartData): string {
	let theme = spec.theme == 'dark' ? 'dark' : 'light';
	let ink = INK[theme];
	let palette = spec.palette?.length ? spec.palette : (theme == 'dark' ? PALETTE_DARK : PALETTE_LIGHT);
	let W = Math.max(160, spec.width || 480);
	let H = Math.max(120, spec.height || 300);
	let shown = visibleSeries(data, spec);
	// A legend is always there for two or more series; one series is named by
	// the title, so a box saying the same thing twice is noise
	let legend = spec.legend !== false && shown.length > 1;

	let parts: string[] = [];
	let push = (s: string) => parts.push(s);

	let top = spec.title ? 30 : 12;
	let bottom = 34 + (spec.xTitle ? 16 : 0) + (legend ? 20 : 0);
	let left = 12;
	let right = 14;

	if (spec.title) {
		push(text(W / 2, 19, 'middle', ink.text, 13, 600, spec.title));
	}

	if (spec.type == 'pie') {
		push(pie(spec, data, shown, palette, ink, { W, H, top, bottom: legend ? 24 : 8 }));
	}
	else {
		let horizontal = spec.type == 'bar';
		let { lo, hi, ticks, decimals } = valueScale(spec, data, shown);
		// The value labels decide how much room the axis needs
		let widest = Math.max(...ticks.map(t => fmt(t, decimals).length));
		if (horizontal) {
			let labelW = Math.max(...data.categories.map(c => c.length), 1);
			left = 12 + Math.min(120, labelW * 6.2) + (spec.yTitle ? 16 : 0);
		}
		else {
			left = 14 + widest * 6.6 + (spec.yTitle ? 16 : 0);
		}
		let plot = { x: left, y: top, w: W - left - right, h: H - top - bottom };
		// Scatter reads x off the category column, so it gets a second value
		// axis -- worked out once here so the points land on its own gridlines
		let xScale = spec.type == 'scatter' ? scatterScale(data) : null;
		push(axes(spec, data, { lo, hi, ticks, decimals }, plot, horizontal, ink, xScale));
		if (spec.type == 'line' || spec.type == 'area' || spec.type == 'scatter') {
			push(lines(spec, data, shown, palette, { lo, hi }, plot, ink, xScale));
		}
		else {
			push(bars(spec, data, shown, palette, { lo, hi }, plot, horizontal, ink));
		}
	}

	if (legend) {
		push(legendRow(shown, palette, ink, W, H));
	}

	return [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img"`,
		` aria-label="${esc(spec.title || spec.type + ' chart')}">`,
		parts.join(''),
		`</svg>`,
	].join('');
}

/** A stack only means something where the marks sit on each other. */
function stacks(spec: ChartSpec): boolean {
	return !!spec.stacked && (spec.type == 'column' || spec.type == 'bar' || spec.type == 'area');
}

function valueScale(spec: ChartSpec, data: ChartData, shown: { s: ChartSeries; i: number }[]): Scale {
	let all: number[] = [];
	if (stacks(spec)) {
		for (let k = 0; k < data.categories.length; k++) {
			let up = 0;
			let down = 0;
			for (let { s } of shown) {
				let v = s.values[k];
				if (v == null) {
					continue;
				}
				if (v >= 0) {
					up += v;
				}
				else {
					down += v;
				}
			}
			all.push(up, down);
		}
	}
	else {
		for (let { s, i } of shown) {
			let src = errorFor(spec, i);
			let err = src == null ? null : data.series[src];
			s.values.forEach((v, k) => {
				if (v == null) {
					return;
				}
				let e = Math.abs(err?.values[k] ?? 0);
				all.push(v + e, v - e);
			});
		}
	}
	if (!all.length) {
		all = [0, 1];
	}
	let min = Math.min(...all);
	let max = Math.max(...all);
	// Bars measure from zero; a line does not have to
	let zeroed = spec.type != 'line' && spec.type != 'scatter';
	if (zeroed) {
		min = Math.min(0, min);
		max = Math.max(0, max);
	}
	let scale = niceScale(min, max);
	if (spec.yMin != null) {
		scale.lo = spec.yMin;
	}
	if (spec.yMax != null) {
		scale.hi = spec.yMax;
	}
	if (spec.yMin != null || spec.yMax != null) {
		let again = niceScale(scale.lo, scale.hi);
		scale.ticks = again.ticks.filter(t => t >= scale.lo - 1e-9 && t <= scale.hi + 1e-9);
		scale.decimals = again.decimals;
	}
	return scale;
}

/** Numeric categories become an x axis; anything else keeps even spacing. */
function scatterScale(data: ChartData): Scale | null {
	let raw = data.categories.map(num);
	if (!raw.length || raw.some(v => v === null)) {
		return null;
	}
	let xs = raw as number[];
	return niceScale(Math.min(...xs), Math.max(...xs));
}

interface Plot { x: number; y: number; w: number; h: number }

function axes(spec: ChartSpec, data: ChartData, scale: Scale, plot: Plot,
		horizontal: boolean, ink: Ink, xScale?: Scale | null): string {
	let out: string[] = [];
	let span = scale.hi - scale.lo || 1;
	let n = Math.max(1, data.categories.length);
	let band = (horizontal ? plot.h : plot.w) / n;

	// The grid runs across the value axis only, and stays recessive
	for (let t of scale.ticks) {
		let f = (t - scale.lo) / span;
		if (horizontal) {
			let x = plot.x + f * plot.w;
			out.push(`<line x1="${r(x)}" y1="${r(plot.y)}" x2="${r(x)}" y2="${r(plot.y + plot.h)}" stroke="${t == 0 ? ink.axis : ink.grid}" stroke-width="1"/>`);
			out.push(text(x, plot.y + plot.h + 15, 'middle', ink.muted, 11, 400, fmt(t, scale.decimals)));
		}
		else {
			let y = plot.y + plot.h - f * plot.h;
			out.push(`<line x1="${r(plot.x)}" y1="${r(y)}" x2="${r(plot.x + plot.w)}" y2="${r(y)}" stroke="${t == 0 ? ink.axis : ink.grid}" stroke-width="1"/>`);
			out.push(text(plot.x - 6, y + 3.5, 'end', ink.muted, 11, 400, fmt(t, scale.decimals)));
		}
	}

	if (xScale) {
		let xSpan = xScale.hi - xScale.lo || 1;
		for (let t of xScale.ticks) {
			let x = plot.x + ((t - xScale.lo) / xSpan) * plot.w;
			out.push(`<line x1="${r(x)}" y1="${r(plot.y)}" x2="${r(x)}" y2="${r(plot.y + plot.h)}" stroke="${t == 0 ? ink.axis : ink.grid}" stroke-width="1"/>`);
			out.push(text(x, plot.y + plot.h + 15, 'middle', ink.muted, 11, 400, fmt(t, xScale.decimals)));
		}
	}

	// Category labels. Scatter reads its own x off the labels, so it gets the
	// value axis treatment instead
	if (spec.type != 'scatter') {
		data.categories.forEach((c, k) => {
			if (!c) {
				return;
			}
			if (horizontal) {
				let y = plot.y + band * (k + 0.5);
				out.push(text(plot.x - 6, y + 3.5, 'end', ink.muted, 11, 400, c));
			}
			else {
				// Too many to read straight: show every other, then every third
				let every = band < 26 ? Math.ceil(26 / band) : 1;
				if (k % every) {
					return;
				}
				let x = plot.x + band * (k + 0.5);
				out.push(text(x, plot.y + plot.h + 15, 'middle', ink.muted, 11, 400, c));
			}
		});
	}

	if (spec.yTitle) {
		let cy = plot.y + plot.h / 2;
		out.push(text(0, 0, 'middle', ink.text, 11, 400, spec.yTitle, `translate(11 ${r(cy)}) rotate(-90)`));
	}
	if (spec.xTitle) {
		out.push(text(plot.x + plot.w / 2, plot.y + plot.h + 30, 'middle', ink.text, 11, 400, spec.xTitle));
	}
	return out.join('');
}

function bars(spec: ChartSpec, data: ChartData, shown: { s: ChartSeries; i: number }[],
		palette: string[], scale: { lo: number; hi: number }, plot: Plot, horizontal: boolean,
		ink: Ink): string {
	let out: string[] = [];
	let span = scale.hi - scale.lo || 1;
	let n = Math.max(1, data.categories.length);
	let band = (horizontal ? plot.h : plot.w) / n;
	let groupSpan = band * 0.78;
	let k = shown.length || 1;
	let thickness = spec.stacked ? groupSpan : Math.max(1, (groupSpan - GAP * (k - 1)) / k);
	let at = (v: number) => (v - scale.lo) / span;
	let radius = Math.min(4, thickness / 2);

	data.categories.forEach((cat, c) => {
		let base = (horizontal ? plot.y : plot.x) + band * c + (band - groupSpan) / 2;
		let stackUp = 0;
		let stackDown = 0;
		shown.forEach(({ s, i }, j) => {
			let v = s.values[c];
			if (v == null) {
				return;
			}
			let from: number;
			let to: number;
			if (spec.stacked) {
				if (v >= 0) {
					from = stackUp;
					stackUp += v;
					to = stackUp;
				}
				else {
					from = stackDown;
					stackDown += v;
					to = stackDown;
				}
			}
			else {
				from = Math.min(Math.max(0, scale.lo), scale.hi);
				to = v;
			}
			let f0 = at(from);
			let f1 = at(to);
			let near = Math.min(f0, f1);
			let far = Math.max(f0, f1);
			let off = spec.stacked ? 0 : j * (thickness + GAP);
			// The rounded end is the one the value reaches, so a bar below zero
			// rounds downwards and the baseline stays a straight line
			let fill = palette[i % palette.length];
			let label = `${s.name}${cat ? ' — ' + cat : ''}: ${v}`;
			// Stacked segments butt together, so each loses GAP/2 at the far end
			let shrink = spec.stacked && far - near > 0 ? GAP / 2 : 0;
			let up = f1 >= f0;
			if (horizontal) {
				let x = plot.x + near * plot.w + (up ? 0 : shrink);
				let w = Math.max(0, (far - near) * plot.w - shrink);
				out.push(rounded(x, base + off, w, thickness, radius, up ? 'right' : 'left', fill, label));
			}
			else {
				let y = plot.y + plot.h - far * plot.h + (up ? shrink : 0);
				let h = Math.max(0, (far - near) * plot.h - shrink);
				out.push(rounded(base + off, y, thickness, h, radius, up ? 'top' : 'bottom', fill, label));
			}

			let src = errorFor(spec, i);
			let e = src == null ? null : data.series[src]?.values[c];
			if (e != null && e !== 0 && !spec.stacked) {
				out.push(whisker(v, Math.abs(e), at, plot, horizontal,
					base + off + thickness / 2, thickness, ink));
			}
		});
	});
	return out.join('');
}

/**
 * A bar with its far end rounded and its base square, so the baseline stays
 * a straight line and the bar still reads as a bar at 3px wide.
 */
function rounded(x: number, y: number, w: number, h: number, rad: number,
		cap: 'top' | 'bottom' | 'left' | 'right', fill: string, label: string): string {
	let vertical = cap == 'top' || cap == 'bottom';
	let k = Math.min(rad, vertical ? h : w, (vertical ? w : h) / 2);
	let body: string;
	if (!(k > 0.5) || w <= 0 || h <= 0) {
		body = `<rect x="${r(x)}" y="${r(y)}" width="${r(Math.max(0, w))}" height="${r(Math.max(0, h))}" fill="${fill}"/>`;
	}
	else if (cap == 'top') {
		body = `<path d="M${r(x)} ${r(y + h)}V${r(y + k)}q0 ${r(-k)} ${r(k)} ${r(-k)}h${r(w - 2 * k)}q${r(k)} 0 ${r(k)} ${r(k)}V${r(y + h)}Z" fill="${fill}"/>`;
	}
	else if (cap == 'bottom') {
		body = `<path d="M${r(x)} ${r(y)}V${r(y + h - k)}q0 ${r(k)} ${r(k)} ${r(k)}h${r(w - 2 * k)}q${r(k)} 0 ${r(k)} ${r(-k)}V${r(y)}Z" fill="${fill}"/>`;
	}
	else if (cap == 'right') {
		body = `<path d="M${r(x)} ${r(y)}h${r(w - k)}q${r(k)} 0 ${r(k)} ${r(k)}v${r(h - 2 * k)}q0 ${r(k)} ${r(-k)} ${r(k)}H${r(x)}Z" fill="${fill}"/>`;
	}
	else {
		body = `<path d="M${r(x + w)} ${r(y)}H${r(x + k)}q${r(-k)} 0 ${r(-k)} ${r(k)}v${r(h - 2 * k)}q0 ${r(k)} ${r(k)} ${r(k)}H${r(x + w)}Z" fill="${fill}"/>`;
	}
	return `<g><title>${esc(label)}</title>${body}</g>`;
}

function whisker(v: number, e: number, at: (n: number) => number, plot: Plot,
		horizontal: boolean, centre: number, thickness: number, ink: Ink): string {
	let capHalf = Math.max(2, Math.min(5, thickness / 3));
	let a = at(v - e);
	let b = at(v + e);
	// Neutral, not the bar's colour: the whisker is a measurement, not a series
	let stroke = ink.text;
	if (horizontal) {
		let x1 = plot.x + a * plot.w;
		let x2 = plot.x + b * plot.w;
		return `<g stroke="${stroke}" stroke-width="1.25" fill="none">`
			+ `<line x1="${r(x1)}" y1="${r(centre)}" x2="${r(x2)}" y2="${r(centre)}"/>`
			+ `<line x1="${r(x1)}" y1="${r(centre - capHalf)}" x2="${r(x1)}" y2="${r(centre + capHalf)}"/>`
			+ `<line x1="${r(x2)}" y1="${r(centre - capHalf)}" x2="${r(x2)}" y2="${r(centre + capHalf)}"/></g>`;
	}
	let y1 = plot.y + plot.h - a * plot.h;
	let y2 = plot.y + plot.h - b * plot.h;
	return `<g stroke="${stroke}" stroke-width="1.25" fill="none">`
		+ `<line x1="${r(centre)}" y1="${r(y1)}" x2="${r(centre)}" y2="${r(y2)}"/>`
		+ `<line x1="${r(centre - capHalf)}" y1="${r(y1)}" x2="${r(centre + capHalf)}" y2="${r(y1)}"/>`
		+ `<line x1="${r(centre - capHalf)}" y1="${r(y2)}" x2="${r(centre + capHalf)}" y2="${r(y2)}"/></g>`;
}

function lines(spec: ChartSpec, data: ChartData, shown: { s: ChartSeries; i: number }[],
		palette: string[], scale: { lo: number; hi: number }, plot: Plot, ink: Ink,
		xScale?: Scale | null): string {
	let out: string[] = [];
	let span = scale.hi - scale.lo || 1;
	let n = Math.max(1, data.categories.length);
	// Scatter takes x off the category column; everything else is evenly spaced
	let xs: number[] = [];
	if (xScale) {
		let w = xScale.hi - xScale.lo || 1;
		xs = data.categories.map(c => plot.x + (((num(c) ?? 0) - xScale.lo) / w) * plot.w);
	}
	if (!xs.length) {
		xs = data.categories.map((_, k) => n == 1
			? plot.x + plot.w / 2
			: plot.x + (k / (n - 1)) * plot.w);
	}
	let y = (v: number) => plot.y + plot.h - ((v - scale.lo) / span) * plot.h;

	// A stacked area sits on the one below it, so each series remembers the
	// floor it was drawn on -- that floor is what its fill closes back along
	let stacked = stacks(spec);
	let floor: number[] = data.categories.map(() => 0);
	let zero = Math.min(Math.max(0, scale.lo), scale.hi);

	for (let { s, i } of shown) {
		let colour = palette[i % palette.length];
		let under = floor.slice();
		let tops = s.values.map((v, k) => v == null ? null : (stacked ? under[k] + v : v));
		if (stacked) {
			floor = tops.map((v, k) => v == null ? under[k] : v);
		}

		// A gap in the data is a gap in the line, not a straight hop over it
		let runs: { x: number; y: number; v: number; k: number }[][] = [];
		let run: { x: number; y: number; v: number; k: number }[] = [];
		s.values.forEach((v, k) => {
			let top = tops[k];
			if (v == null || top == null) {
				if (run.length) {
					runs.push(run);
					run = [];
				}
				return;
			}
			run.push({ x: xs[k], y: y(top), v, k });
		});
		if (run.length) {
			runs.push(run);
		}

		if (spec.type != 'scatter') {
			for (let seg of runs) {
				let d = seg.map((p, j) => `${j ? 'L' : 'M'}${r(p.x)} ${r(p.y)}`).join('');
				if (spec.type == 'area' && seg.length > 1) {
					let back = seg.slice().reverse()
						.map(p => `L${r(p.x)} ${r(y(stacked ? under[p.k] : zero))}`).join('');
					out.push(`<path d="${d}${back}Z" fill="${colour}" fill-opacity="0.16"/>`);
				}
				out.push(`<path d="${d}" fill="none" stroke="${colour}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
			}
		}

		// Markers: >= 8px across, with a surface ring so overlaps stay readable
		let marker = spec.type == 'scatter' || s.values.filter(v => v != null).length <= 24;
		if (marker) {
			for (let seg of runs) {
				for (let p of seg) {
					out.push(`<g><title>${esc(`${s.name}${data.categories[p.k] ? ' — ' + data.categories[p.k] : ''}: ${p.v}`)}</title>`
						+ `<circle cx="${r(p.x)}" cy="${r(p.y)}" r="4" fill="${colour}" stroke="${ink.surface}" stroke-width="${GAP}"/></g>`);
				}
			}
		}

		let src = errorFor(spec, i);
		if (src != null) {
			let err = data.series[src];
			tops.forEach((v, k) => {
				let e = v == null ? null : err?.values[k];
				if (v == null || e == null || e === 0) {
					return;
				}
				let a = Math.abs(e);
				out.push(`<g stroke="${colour}" stroke-width="1.25" fill="none">`
					+ `<line x1="${r(xs[k])}" y1="${r(y(v - a))}" x2="${r(xs[k])}" y2="${r(y(v + a))}"/>`
					+ `<line x1="${r(xs[k] - 3.5)}" y1="${r(y(v - a))}" x2="${r(xs[k] + 3.5)}" y2="${r(y(v - a))}"/>`
					+ `<line x1="${r(xs[k] - 3.5)}" y1="${r(y(v + a))}" x2="${r(xs[k] + 3.5)}" y2="${r(y(v + a))}"/></g>`);
			});
		}
	}
	return out.join('');
}

function pie(spec: ChartSpec, data: ChartData, shown: { s: ChartSeries; i: number }[],
		palette: string[], ink: Ink, box: { W: number; H: number; top: number; bottom: number }): string {
	// One ring, from the first series that has numbers in it
	let series = shown[0]?.s;
	let values = (series?.values || []).map(v => v == null || v < 0 ? 0 : v);
	let total = values.reduce((a, b) => a + b, 0);
	let cx = box.W / 2;
	let cy = box.top + (box.H - box.top - box.bottom) / 2;
	let rad = Math.max(10, Math.min(box.W / 2 - 50, (box.H - box.top - box.bottom) / 2 - 6));
	if (!(total > 0)) {
		return '';
	}
	let out: string[] = [];
	let angle = -Math.PI / 2;
	values.forEach((v, k) => {
		if (!v) {
			return;
		}
		let sweep = (v / total) * Math.PI * 2;
		let end = angle + sweep;
		let colour = palette[k % palette.length];
		let x0 = cx + rad * Math.cos(angle);
		let y0 = cy + rad * Math.sin(angle);
		let x1 = cx + rad * Math.cos(end);
		let y1 = cy + rad * Math.sin(end);
		let large = sweep > Math.PI ? 1 : 0;
		let label = `${data.categories[k] || k + 1}: ${v} (${(v / total * 100).toFixed(1)}%)`;
		let d = values.filter(Boolean).length == 1
			? `M${r(cx - rad)} ${r(cy)}a${r(rad)} ${r(rad)} 0 1 0 ${r(rad * 2)} 0a${r(rad)} ${r(rad)} 0 1 0 ${r(-rad * 2)} 0Z`
			: `M${r(cx)} ${r(cy)}L${r(x0)} ${r(y0)}A${r(rad)} ${r(rad)} 0 ${large} 1 ${r(x1)} ${r(y1)}Z`;
		// The 2px ring is the gap between slices
		out.push(`<g><title>${esc(label)}</title><path d="${d}" fill="${colour}" stroke="${ink.surface}" stroke-width="${GAP}"/></g>`);
		// Direct labels while they still fit; below that the legend carries it
		if (values.filter(Boolean).length <= 6 && sweep > 0.25) {
			let mid = angle + sweep / 2;
			let lx = cx + (rad + 14) * Math.cos(mid);
			// A slice pointing straight up puts its label in the title's lap
			let ly = Math.max(box.top + 10, cy + (rad + 14) * Math.sin(mid));
			let anchor = Math.cos(mid) > 0.1 ? 'start' : Math.cos(mid) < -0.1 ? 'end' : 'middle';
			out.push(text(lx, ly + 3.5, anchor, ink.muted, 11, 400, (v / total * 100).toFixed(0) + '%'));
		}
		angle = end;
	});
	return out.join('');
}

function legendRow(shown: { s: ChartSeries; i: number }[], palette: string[],
		ink: Ink, W: number, H: number): string {
	let items = shown.map(({ s, i }) => ({ name: s.name, colour: palette[i % palette.length] }));
	let widths = items.map(it => 14 + it.name.length * 6.1 + 12);
	let total = widths.reduce((a, b) => a + b, 0);
	let x = Math.max(8, (W - total) / 2);
	let y = H - 8;
	return items.map((it, k) => {
		let at = x;
		x += widths[k];
		return `<g><rect x="${r(at)}" y="${r(y - 8)}" width="9" height="9" rx="2" fill="${it.colour}"/>`
			+ text(at + 14, y, 'start', ink.text, 11, 400, it.name) + '</g>';
	}).join('');
}
