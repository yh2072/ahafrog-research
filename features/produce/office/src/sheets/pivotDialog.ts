// The pivot table's options panel.
//
// Five things decide a pivot and the panel asks for exactly those: what goes
// down the side, what goes across the top, and up to two summaries. Fields
// are picked by COLUMN NAME, never by letter -- nobody knows that the latency
// is in column F, and a panel that asks is a panel nobody finishes.
//
// Two summaries rather than one because the research answer is almost always
// a pair: mean and SEM, or mean and n. One would make the panel a lie.

import { makeDialog, select, checkBox, checks, row } from '../ui/dialog';
import { AGGREGATIONS, Aggregation, PivotSpec, PivotValue } from './pivot';

type Pair = [string, string];

const AGG_NAMES: Record<Aggregation, Pair> = {
	sum: ['求和', 'Sum'],
	count: ['计数（n）', 'Count (n)'],
	countUnique: ['去重计数', 'Unique values'],
	average: ['平均', 'Mean'],
	median: ['中位数', 'Median'],
	min: ['最小', 'Min'],
	max: ['最大', 'Max'],
	stdev: ['标准差（SD）', 'Std dev (SD)'],
	sem: ['标准误（SEM）', 'Std error (SEM)'],
};

const WORDS: Record<string, Pair> = {
	title: ['数据透视表', 'Pivot table'],
	which: ['透视表', 'Pivot'],
	fresh: ['新建（用选中的区域，或整张表）', 'New, from the selection or the whole sheet'],
	rowField: ['行', 'Down the side'],
	rowField2: ['行（第二层）', 'Down the side, nested'],
	colField: ['列', 'Across the top'],
	value: ['值', 'Summarise'],
	how: ['汇总方式', 'As'],
	value2: ['再加一个值', 'And also'],
	how2: ['第二个的汇总方式', 'And as'],
	none: ['无', 'None'],
	headerRow: ['第一行是列名', 'The first row holds the column names'],
	totals: ['显示总计', 'Show totals'],
	cancel: ['取消', 'Cancel'],
	ok: ['确定', 'OK'],
	remove: ['删除这张透视表', 'Delete this pivot'],
	close: ['关闭', 'Close'],
	noRecords: ['这张表里没有可以汇总的记录', 'There are no records on this sheet to summarise'],
	needField: ['「行」和「列」至少要选一个', 'Pick something for down the side or across the top'],
};

export function createPivotDialog(pivots: any, isZh: () => boolean,
		onError: (message: string) => void) {
	let say = (id: string) => WORDS[id][isZh() ? 0 : 1];
	let { dialog, field, button } = makeDialog(() => say('close'));

	function open() {
		let existing = pivots.list();
		dialog(say('title'), (box, close) => {
			let which = select(
				[['', say('fresh')] as Pair].concat(existing.map((p: any) => [p.sheetId, p.name] as Pair))
			);
			let headerRow = checkBox(true);
			let totals = checkBox(true);
			let rowField = select([]);
			let rowField2 = select([]);
			let colField = select([]);
			let value = select([]);
			let value2 = select([]);
			let how = select(AGGREGATIONS.map(a => [a, AGG_NAMES[a][isZh() ? 0 : 1]] as Pair), 'average');
			let how2 = select(AGGREGATIONS.map(a => [a, AGG_NAMES[a][isZh() ? 0 : 1]] as Pair), 'sem');
			let buttons = row();

			/**
			 * The field lists are the source's column names, so they follow
			 * whichever pivot is being edited -- a new one reads the
			 * selection, an existing one its own source.
			 */
			function refill() {
				let picked = existing.find((p: any) => p.sheetId == which.value);
				let place = picked?.data;
				let spec: PivotSpec | undefined = place?.spec;
				let source = place
					? { sheetId: place.sourceSheetId, range: place.sourceRange }
					: pivots.selectedSource();
				let names: string[] = pivots.fieldNames(source, spec ? spec.headerRow !== false : headerRow.checked);
				let options = names.map((name, i) => [String(i), name] as Pair);
				let withNone = ([['', say('none')]] as Pair[]).concat(options);

				let fill = (el: HTMLSelectElement, list: Pair[], value?: string) => {
					let fresh = select(list, value);
					el.replaceChildren(...Array.from(fresh.children));
					if (value != null) {
						el.value = value;
					}
				};
				fill(rowField, withNone, String(spec?.rows?.[0] ?? (options.length ? '0' : '')));
				fill(rowField2, withNone, spec?.rows?.[1] != null ? String(spec.rows[1]) : '');
				fill(colField, withNone, spec?.columns?.[0] != null ? String(spec.columns[0]) : '');
				// The last column is the usual measurement, so it is the
				// default thing to summarise
				fill(value, options, String(spec?.values?.[0]?.column ?? Math.max(0, options.length - 1)));
				fill(value2, withNone, spec?.values?.[1] != null ? String(spec.values[1].column) : '');
				how.value = spec?.values?.[0]?.as || 'average';
				how2.value = spec?.values?.[1]?.as || 'sem';
				headerRow.checked = spec ? spec.headerRow !== false : true;
				totals.checked = spec ? spec.totals !== false : true;
				buttons.replaceChildren(
					button(say('cancel'), close),
					...(picked ? [button(say('remove'), () => {
						close();
						pivots.remove(picked.sheetId);
					})] : []),
					button(say('ok'), apply, true)
				);
				return { names, source };
			}

			function wanted(): PivotSpec {
				let rows: number[] = [];
				if (rowField.value !== '') {
					rows.push(Number(rowField.value));
				}
				if (rowField2.value !== '' && rowField2.value !== rowField.value) {
					rows.push(Number(rowField2.value));
				}
				let columns: number[] = colField.value !== '' ? [Number(colField.value)] : [];
				let values: PivotValue[] = [{ column: Number(value.value), as: how.value as Aggregation }];
				if (value2.value !== '') {
					values.push({ column: Number(value2.value), as: how2.value as Aggregation });
				}
				return { rows, columns, values, headerRow: headerRow.checked, totals: totals.checked };
			}

			function apply() {
				let spec = wanted();
				if (!spec.rows.length && !spec.columns.length) {
					onError(say('needField'));
					return;
				}
				let picked = which.value;
				close();
				try {
					if (picked) {
						pivots.update(picked, spec);
					}
					else {
						pivots.create(spec);
					}
				}
				catch (e: any) {
					onError(e?.message || String(e));
				}
			}

			which.addEventListener('change', refill);
			headerRow.addEventListener('change', refill);
			box.append(
				...(existing.length ? [field(say('which'), which)] : []),
				field(say('rowField'), rowField),
				field(say('rowField2'), rowField2),
				field(say('colField'), colField),
				field(say('value'), value),
				field(say('how'), how),
				field(say('value2'), value2),
				field(say('how2'), how2),
				checks(field(say('headerRow'), headerRow), field(say('totals'), totals)),
				buttons
			);
			let { names } = refill();
			if (!existing.length && !names.length) {
				let hint = document.createElement('div');
				hint.className = 'af-dialog-hint';
				hint.textContent = say('noRecords');
				box.insertBefore(hint, buttons);
			}
		}, { className: 'af-pivot-dialog' });
	}

	return { open };
}
