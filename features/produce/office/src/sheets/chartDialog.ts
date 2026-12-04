// The chart's options panel.
//
// One entry point rather than six, because the settings that matter for a
// research chart are not the kind -- they are the axis titles and, above all,
// which column holds the error. A menu of kinds leaves error bars unreachable,
// and error bars are the thing a lab chart has that a sales chart does not.
//
// It also lists the charts already on the sheet, so changing one later is the
// same panel rather than a second mechanism.

import { makeDialog, select, textBox, checkBox, checks, row } from '../ui/dialog';
import type { Charts } from './chartHost';
import type { ChartSpec, ChartType } from './charts';

type Pair = [string, string];

const KIND_NAMES: Record<ChartType, Pair> = {
	column: ['柱形图', 'Column'],
	bar: ['条形图', 'Bar'],
	line: ['折线图', 'Line'],
	area: ['面积图', 'Area'],
	scatter: ['散点图', 'Scatter'],
	pie: ['饼图', 'Pie'],
};

const WORDS: Record<string, Pair> = {
	title: ['图表', 'Chart'],
	which: ['图表', 'Chart'],
	fresh: ['新建（用选中的单元格）', 'New, from the selected cells'],
	kind: ['类型', 'Type'],
	heading: ['标题', 'Title'],
	xTitle: ['横轴标题', 'Horizontal axis'],
	yTitle: ['纵轴标题', 'Vertical axis'],
	error: ['误差列', 'Error column'],
	none: ['无', 'None'],
	stacked: ['堆叠', 'Stack the series'],
	cancel: ['取消', 'Cancel'],
	ok: ['确定', 'OK'],
	remove: ['删除', 'Delete'],
	close: ['关闭', 'Close'],
	needBlock: ['先选中图表要读的单元格', 'Select the cells the chart is drawn from first'],
};

export function createChartDialog(charts: Charts, isZh: () => boolean,
		onError: (message: string) => void) {
	let say = (id: string) => WORDS[id][isZh() ? 0 : 1];
	let { dialog, field, button } = makeDialog(() => say('close'));

	/** How an existing chart is named in the list. */
	function label(spec: ChartSpec, n: number): string {
		let kind = KIND_NAMES[spec?.type as ChartType] || KIND_NAMES.column;
		return (spec?.title || '').trim() || `${kind[isZh() ? 0 : 1]} ${n}`;
	}

	function open() {
		let existing = charts.list();
		dialog(say('title'), (box, close) => {
			let which = select(
				[['', say('fresh')] as Pair].concat(existing.map((c, i) => [c.id, label(c.data.spec, i + 1)] as Pair))
			);
			let kind = select(charts.kinds().map(k => [k, KIND_NAMES[k][isZh() ? 0 : 1]] as Pair));
			let heading = textBox('', () => apply());
			let xTitle = textBox('', () => apply());
			let yTitle = textBox('', () => apply());
			let stacked = checkBox(false);
			let error = select([['', say('none')]]);
			let buttons = row();

			/**
			 * The error list has to follow whichever chart is being edited:
			 * a new one reads the selection, an existing one reads its own
			 * range, and the two have different columns in them.
			 */
			function refill() {
				let picked = existing.find(c => c.id == which.value);
				let spec = picked?.data.spec;
				let names = charts.seriesNames(picked?.data.range, spec);
				let was = error.value;
				error.replaceChildren();
				let fresh = select(([['', say('none')]] as Pair[])
					.concat(names.map((name, i) => [String(i), name] as Pair)));
				error.replaceChildren(...Array.from(fresh.children));
				kind.value = spec?.type || 'column';
				heading.value = spec?.title || '';
				xTitle.value = spec?.xTitle || '';
				yTitle.value = spec?.yTitle || '';
				stacked.checked = !!spec?.stacked;
				let bar = spec?.errorBars?.[0];
				error.value = bar ? String(bar.source) : was;
				buttons.replaceChildren(
					button(say('cancel'), close),
					...(picked ? [button(say('remove'), () => {
						close();
						charts.remove(picked.id);
					})] : []),
					button(say('ok'), apply, true)
				);
			}

			function spec(): ChartSpec {
				let out: ChartSpec = {
					type: kind.value as ChartType,
					title: heading.value.trim() || undefined,
					xTitle: xTitle.value.trim() || undefined,
					yTitle: yTitle.value.trim() || undefined,
					stacked: stacked.checked || undefined,
				};
				if (error.value !== '') {
					// The error column measures the first series that is not
					// itself the error -- which is the one before it
					let source = Number(error.value);
					out.errorBars = [{ series: source > 0 ? source - 1 : 1, source }];
				}
				return out;
			}

			function apply() {
				let picked = which.value;
				close();
				let want = spec();
				try {
					if (picked) {
						// errorBars always goes, even when empty: update
						// merges onto the old spec, so leaving the key out
						// would keep an error column the user just cleared
						charts.update(picked, { ...want, errorBars: want.errorBars || [] });
					}
					else {
						charts.insert(want);
					}
				}
				catch (e: any) {
					onError(e?.message || String(e));
				}
			}

			which.addEventListener('change', refill);
			box.append(
				...(existing.length ? [field(say('which'), which)] : []),
				field(say('kind'), kind),
				field(say('heading'), heading),
				field(say('xTitle'), xTitle),
				field(say('yTitle'), yTitle),
				field(say('error'), error),
				checks(field(say('stacked'), stacked)),
				buttons
			);
			refill();
			if (!existing.length && !charts.selectionRange()) {
				let hint = document.createElement('div');
				hint.className = 'af-dialog-hint';
				hint.textContent = say('needBlock');
				box.insertBefore(hint, buttons);
			}
		}, { className: 'af-chart-dialog' });
	}

	return { open };
}
