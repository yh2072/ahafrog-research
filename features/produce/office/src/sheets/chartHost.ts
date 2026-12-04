// Charts on the grid.
//
// charts.ts turns cells into an SVG; this puts that SVG on the sheet as a
// Univer float DOM, which is a real DOM node the canvas positions, drags and
// resizes for us. A float DOM renders a *registered component*, not a picture,
// so the chart stays live: edit a cell inside its range and it redraws at the
// size it is currently drawn, text crisp, no re-export.
//
// Where the chart lives: the float DOM's `data` is saved into the Univer
// snapshot, and package.ts carries that snapshot inside the .xlsx as
// ahafrog/univer.json. So a chart survives save and reopen here, and is lost
// only in the case everything Univer-only is lost -- another program rewriting
// the file, which the digest already detects.

import React from 'react';
import { chartSVG, readRange, ChartSpec, ChartType } from './charts';
import { svgToPngBytes } from './raster';

/** The component key the float DOM looks up. */
export const CHART_COMPONENT = 'ahafrog-chart';

export interface ChartRange {
	startRow: number;
	startColumn: number;
	endRow: number;
	endColumn: number;
}

/** What is saved with the drawing: enough to redraw it from the cells. */
export interface ChartPlacement {
	spec: ChartSpec;
	sheetId: string;
	range: ChartRange;
}

export interface ChartsEnv {
	univerAPI: any;
	saveSoon: () => void;
}

const DEFAULT_W = 480;
const DEFAULT_H = 300;

export function createCharts(env: ChartsEnv) {
	let { univerAPI, saveSoon } = env;
	// Every mounted chart puts a redraw callback here; a cell change rings all
	// of them. Charts are few and redrawing one is string work, so there is
	// nothing to be gained by working out which ranges actually moved
	let mounted = new Set<() => void>();
	// Rasterising runs on every save, and a save runs shortly after every
	// keystroke. Keyed on what the picture is actually of, so it is redrawn
	// only when the chart or its cells changed
	let pngCache = new Map<string, { key: string; png: number[] }>();

	function dark(): boolean {
		return !!window.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
	}

	function sheetOf(sheetId: string) {
		let wb = univerAPI.getActiveWorkbook?.();
		if (!wb) {
			return null;
		}
		return (sheetId && wb.getSheetBySheetId?.(sheetId)) || wb.getActiveSheet?.() || null;
	}

	/** The cells a chart is drawn from, as a plain grid. */
	function rowsOf(place: ChartPlacement): any[][] {
		let ws = sheetOf(place.sheetId);
		let r = place?.range;
		if (!ws || !r) {
			return [];
		}
		try {
			return ws.getRange(r.startRow, r.startColumn,
				r.endRow - r.startRow + 1, r.endColumn - r.startColumn + 1).getValues() || [];
		}
		catch (e) {
			// The sheet shrank under the chart, or the range was never valid
			return [];
		}
	}

	/**
	 * What this chart should show right now, at this size.
	 *
	 * The component calls it on every redraw and the tests call it directly --
	 * no canvas needed to check that a chart followed an edit.
	 */
	function renderOf(place: ChartPlacement, width?: number, height?: number): string {
		return chartSVG({
			...(place?.spec || { type: 'column' }),
			theme: dark() ? 'dark' : 'light',
			width: Math.max(160, Math.round(width || place?.spec?.width || DEFAULT_W)),
			height: Math.max(120, Math.round(height || place?.spec?.height || DEFAULT_H)),
		}, rowsOf(place));
	}

	/**
	 * The chart itself.
	 *
	 * It measures its own box and renders at that many pixels rather than
	 * scaling one fixed drawing -- a scaled SVG blurs its text, and the axis
	 * labels are the part that has to stay readable.
	 */
	function ChartView(props: any): any {
		let place = props?.data as ChartPlacement;
		let box = React.useRef<HTMLDivElement | null>(null);
		let [size, setSize] = React.useState({ w: 0, h: 0 });
		let [, redraw] = React.useReducer((n: number) => n + 1, 0);

		React.useEffect(() => {
			mounted.add(redraw);
			return () => {
				mounted.delete(redraw);
			};
		}, []);

		React.useEffect(() => {
			let node = box.current;
			if (!node || typeof ResizeObserver == 'undefined') {
				return undefined;
			}
			let ro = new ResizeObserver(() => {
				setSize({ w: node.clientWidth, h: node.clientHeight });
			});
			ro.observe(node);
			setSize({ w: node.clientWidth, h: node.clientHeight });
			return () => ro.disconnect();
		}, []);

		return React.createElement('div', {
			ref: box,
			style: { width: '100%', height: '100%', overflow: 'hidden' },
			dangerouslySetInnerHTML: { __html: renderOf(place, size.w, size.h) },
		});
	}

	let registered = false;
	function register() {
		if (registered) {
			return;
		}
		registered = true;
		univerAPI.registerComponent?.(CHART_COMPONENT, ChartView);
		// A cell edit anywhere redraws every chart. Charts read their own
		// range, so a chart that does not care simply draws the same thing
		univerAPI.addEvent?.(univerAPI.Event?.SheetValueChanged, () => {
			for (let fn of mounted) {
				fn();
			}
		});
	}

	/** Free space to the right of the cells the chart is drawn from. */
	function placeBeside(ws: any, range: ChartRange) {
		let x = 0;
		for (let c = 0; c <= range.endColumn && c < 200; c++) {
			x += ws.getColumnWidth?.(c) || 0;
		}
		let y = 0;
		for (let r = 0; r < range.startRow && r < 500; r++) {
			y += ws.getRowHeight?.(r) || 0;
		}
		x += 16;
		return { startX: x, startY: y, endX: x + DEFAULT_W, endY: y + DEFAULT_H };
	}

	function selected(): { ws: any; range: ChartRange } | null {
		let ws = univerAPI.getActiveWorkbook?.()?.getActiveSheet?.();
		let sel = ws?.getActiveRange?.();
		if (!ws || !sel) {
			return null;
		}
		let r = sel.getRange();
		return { ws, range: { startRow: r.startRow, startColumn: r.startColumn, endRow: r.endRow, endColumn: r.endColumn } };
	}

	/**
	 * Put a chart on the sheet, drawn from the selected cells.
	 *
	 * A single cell is not a chart: the selection has to be a block, which is
	 * also how the user says which columns belong to it.
	 */
	function insert(spec: ChartSpec, range?: ChartRange): { id: string } | null {
		register();
		let here = selected();
		let ws = here?.ws || univerAPI.getActiveWorkbook?.()?.getActiveSheet?.();
		let use = range || here?.range;
		if (!ws || !use || (use.endRow == use.startRow && use.endColumn == use.startColumn)) {
			throw new Error('select the cells the chart is drawn from first');
		}
		let data: ChartPlacement = { spec: spec || { type: 'column' }, sheetId: ws.getSheetId(), range: use };
		let added = ws.addFloatDomToPosition({
			componentKey: CHART_COMPONENT,
			initPosition: placeBeside(ws, use),
			allowTransform: true,
			data,
		});
		if (!added) {
			throw new Error('the chart could not be placed on this sheet');
		}
		saveSoon();
		return { id: added.id };
	}

	/** Every chart on the active sheet, with what it is drawn from. */
	function list(): { id: string; data: ChartPlacement }[] {
		let ws = univerAPI.getActiveWorkbook?.()?.getActiveSheet?.();
		let all = ws?.getAllFloatDoms?.() || [];
		return all
			.filter((d: any) => d.componentKey == CHART_COMPONENT)
			.map((d: any) => ({ id: d.id, data: d.data as ChartPlacement }));
	}

	function get(id: string): ChartPlacement | null {
		return list().find(c => c.id == id)?.data || null;
	}

	/** Change a chart's kind, titles or error bars without moving it. */
	function update(id: string, spec: Partial<ChartSpec>): ChartPlacement {
		let ws = univerAPI.getActiveWorkbook?.()?.getActiveSheet?.();
		let was = get(id);
		if (!ws || !was) {
			throw new Error('no such chart: ' + id);
		}
		let data: ChartPlacement = { ...was, spec: { ...was.spec, ...spec } as ChartSpec };
		ws.updateFloatDom(id, { data });
		for (let fn of mounted) {
			fn();
		}
		saveSoon();
		return data;
	}

	function remove(id: string): boolean {
		let ws = univerAPI.getActiveWorkbook?.()?.getActiveSheet?.();
		if (!ws || !get(id)) {
			return false;
		}
		ws.removeFloatDom(id);
		saveSoon();
		return true;
	}

	/** The SVG a chart is showing, for export and for the tests. */
	function svgOf(id: string, width?: number, height?: number): string {
		let place = get(id);
		if (!place) {
			throw new Error('no such chart: ' + id);
		}
		return renderOf(place, width, height);
	}

	/**
	 * The chart as PNG bytes.
	 *
	 * .xlsx has no way to hold an SVG (ExcelJS writes images, not <c:chart>),
	 * and .docx wants a raster too, so the one thing both the exporter and
	 * "put this figure in the paper" need is pixels. Drawn at 2x by default:
	 * a chart that lands in a manuscript gets looked at closely.
	 */
	async function pngOf(id: string, opts: { width?: number; height?: number; scale?: number } = {}): Promise<number[]> {
		let place = get(id);
		if (!place) {
			throw new Error('no such chart: ' + id);
		}
		let w = Math.max(160, Math.round(opts.width || place.spec?.width || DEFAULT_W));
		let h = Math.max(120, Math.round(opts.height || place.spec?.height || DEFAULT_H));
		let scale = Math.min(4, Math.max(1, opts.scale || 2));
		let rows = rowsOf(place);
		let key = JSON.stringify([place.spec, rows, w, h, scale]);
		let hit = pngCache.get(id);
		if (hit && hit.key == key) {
			return hit.png;
		}
		// Light, always: a chart going into a document is on paper, where our
		// dark theme would print as a black box
		let png = await svgToPngBytes(
			chartSVG({ ...place.spec, theme: 'light', width: w, height: h }, rows), w, h, scale);
		pngCache.set(id, { key, png });
		return png;
	}

	/**
	 * A pixel offset as a fractional row/column, which is how a spreadsheet
	 * anchors a picture: whole part the cell, fraction the way into it.
	 */
	function anchor(ws: any, px: number, size: (i: number) => number, limit: number): number {
		let at = 0;
		for (let i = 0; i < limit; i++) {
			let step = size.call(ws, i) || 0;
			if (!step) {
				continue;
			}
			if (at + step > px) {
				return i + (px - at) / step;
			}
			at += step;
		}
		return limit;
	}

	/**
	 * Every chart as a picture Excel can place.
	 *
	 * An .xlsx cannot hold one of ours -- we would have to write <c:chart> XML
	 * by hand -- so what the other program sees is a picture where the chart
	 * is. Reopening the file here restores the live chart instead, because the
	 * package carries Univer's snapshot beside the Office parts.
	 */
	async function exportImages(): Promise<{ sheetId: string; col: number; row: number; width: number; height: number; png: number[] }[]> {
		let ws = univerAPI.getActiveWorkbook?.()?.getActiveSheet?.();
		if (!ws) {
			return [];
		}
		let all = (ws.getAllFloatDoms?.() || []).filter((d: any) => d.componentKey == CHART_COMPONENT);
		let out = [];
		for (let dom of all) {
			let pos = dom.position || {};
			let width = Math.max(40, Math.round(pos.width || DEFAULT_W));
			let height = Math.max(40, Math.round(pos.height || DEFAULT_H));
			try {
				out.push({
					sheetId: (dom.data as ChartPlacement)?.sheetId || ws.getSheetId(),
					col: anchor(ws, pos.left || 0, ws.getColumnWidth, 200),
					row: anchor(ws, pos.top || 0, ws.getRowHeight, 2000),
					width,
					height,
					png: await pngOf(dom.id, { width, height, scale: 2 }),
				});
			}
			catch (e) {
				// One chart that will not draw does not stop the export
			}
		}
		return out;
	}

	/**
	 * What the columns of a range are called, so the options panel can ask
	 * which of them holds the error rather than making the user count.
	 */
	function seriesNames(range?: ChartRange, spec?: ChartSpec): string[] {
		let use = range || selected()?.range;
		if (!use) {
			return [];
		}
		let ws = univerAPI.getActiveWorkbook?.()?.getActiveSheet?.();
		let place: ChartPlacement = {
			spec: spec || { type: 'column' },
			sheetId: ws?.getSheetId?.() || '',
			range: use,
		};
		return readRange(rowsOf(place), place.spec).series.map(x => x.name);
	}

	/** The block the user has selected, if it is a block and not one cell. */
	function selectionRange(): ChartRange | null {
		let here = selected();
		let r = here?.range;
		if (!r || (r.startRow == r.endRow && r.startColumn == r.endColumn)) {
			return null;
		}
		return r;
	}

	const KINDS: ChartType[] = ['column', 'bar', 'line', 'area', 'scatter', 'pie'];

	return {
		register,
		insert,
		list,
		get,
		update,
		remove,
		svgOf,
		pngOf,
		exportImages,
		seriesNames,
		selectionRange,
		renderOf,
		kinds: () => KINDS.slice(),
	};
}

export type Charts = ReturnType<typeof createCharts>;
