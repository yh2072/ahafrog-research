// The document editor's menu bar: Edit, View, Insert, Format and Tools, a
// menu search, and the Editing / Suggesting / Viewing switch -- laid out the
// way Google Docs lays them out, above Univer's own toolbar.
//
// Every item has an id; office:call docsAction { id } runs one (tests, and
// chrome's own menus). Items this editor cannot offer are shown disabled,
// with the reason as their tooltip, rather than left out without a word.

import { NamedStyleType } from '@univerjs/core';
import { t } from './strings';
import { makeDialog, select, textBox, checkBox, checks, row } from '../ui/dialog';
import { chartSVG, readRange } from '../sheets/charts';
import type { ChartSpec, ChartType } from '../sheets/charts';
import { rowsFromText, rowsToText } from '../sheets/tabular';
import { svgToPngDataURL } from '../sheets/raster';
import { namedFontSizes } from '../fonts/catalog';
import type { Mode, Tools } from './tools';

interface Item {
	id?: string;
	label?: string;
	key?: string;
	run?: () => any;
	checked?: () => boolean;
	disabled?: () => boolean;
	// Why an item is disabled, as its tooltip
	note?: string;
	children?: () => Item[];
	sep?: boolean;
}

const isMac = /Mac/.test(navigator.platform);

/** A shortcut as the platform writes it: ⌘⇧H on a Mac, Ctrl+Shift+H elsewhere */
export function keyLabel(spec?: string) {
	if (!spec) {
		return '';
	}
	let parts = spec.split('+');
	let key = parts.pop()!;
	if (isMac) {
		let map: Record<string, string> = { Mod: '⌘', Shift: '⇧', Alt: '⌥', Ctrl: '⌃' };
		return parts.map(p => map[p] || p).join('') + (key == 'Enter' ? '↩' : key.toUpperCase());
	}
	let map: Record<string, string> = { Mod: 'Ctrl', Shift: 'Shift', Alt: 'Alt', Ctrl: 'Ctrl' };
	return [...parts.map(p => map[p] || p), key.length == 1 ? key.toUpperCase() : key].join('+');
}

/** Does a keydown match a spec like 'Mod+Shift+H'? */
export function matchesKey(e: KeyboardEvent, spec: string) {
	let parts = spec.split('+');
	let key = parts.pop()!;
	let want = new Set(parts);
	let mod = isMac ? e.metaKey : e.ctrlKey;
	if (want.has('Mod') != mod || want.has('Shift') != e.shiftKey || want.has('Alt') != e.altKey) {
		return false;
	}
	if (isMac && !want.has('Ctrl') && e.ctrlKey) {
		return false;
	}
	// Alt and Shift change e.key on a Mac (⌥/ is ÷): compare the physical key
	let code = e.code;
	if (/^[A-Z]$/.test(key.toUpperCase()) && key.length == 1 && /[a-z]/i.test(key)) {
		return code == 'Key' + key.toUpperCase();
	}
	if (/^\d$/.test(key)) {
		return code == 'Digit' + key;
	}
	let codes: Record<string, string> = {
		'/': 'Slash', '\\': 'Backslash', '[': 'BracketLeft', ']': 'BracketRight', '.': 'Period',
		',': 'Comma', Enter: 'Enter', '=': 'Equal', '-': 'Minus',
	};
	return code == codes[key];
}

export function createMenubar(tools: Tools, env: { post: (type: string, payload?: any) => void; strings: Record<string, string> }) {
	let { post } = env;
	let open: { root: HTMLElement; panels: HTMLElement[]; title?: HTMLElement } | null = null;
	let outlineOn = false;
	let ai = (action: string) => () => post('office:menu', { action });
	let docs = (action: string, extra: any = {}) => () => post('office:docs', { action, ...extra });
	let viewing = () => tools.mode() == 'viewing';

	let headings = (): Item[] => [
		{ id: 'style-normal', label: t('format.style.normal'), key: 'Mod+Alt+0', run: () => tools.exec('doc.command.set-paragraph-named-style', { value: NamedStyleType.NORMAL_TEXT }) },
		{ id: 'style-title', label: t('format.style.title'), run: () => tools.exec('doc.command.set-paragraph-named-style', { value: NamedStyleType.TITLE }) },
		{ id: 'style-subtitle', label: t('format.style.subtitle'), run: () => tools.exec('doc.command.set-paragraph-named-style', { value: NamedStyleType.SUBTITLE }) },
		...[1, 2, 3, 4, 5].map(n => ({
			id: 'style-h' + n,
			label: t('format.style.h', { n }),
			key: 'Mod+Alt+' + n,
			run: () => tools.exec('doc.command.set-paragraph-named-style', { value: NamedStyleType.HEADING_1 + n - 1 }),
		})),
	];

	let spacingItems = (): Item[] => {
		let style = tools.paragraphStyleAt();
		let line = style.spacingRule ? null : (style.lineSpacing ?? 1);
		return [
			...[[1, 'single'], [1.15, '115'], [1.5, '15'], [2, 'double']].map(([v, k]) => ({
				id: 'spacing-' + k,
				label: t('format.spacing.' + k),
				checked: () => line == v,
				run: () => tools.setParagraph({ lineSpacing: v, spacingRule: 0 }),
			})),
			{ sep: true },
			(style.spaceAbove?.v || 0) > 0
				? { id: 'spacing-before-remove', label: t('format.spacing.before-remove'), run: () => tools.spacing('spaceAbove', false) }
				: { id: 'spacing-before-add', label: t('format.spacing.before-add'), run: () => tools.spacing('spaceAbove', true) },
			(style.spaceBelow?.v || 0) > 0
				? { id: 'spacing-after-remove', label: t('format.spacing.after-remove'), run: () => tools.spacing('spaceBelow', false) }
				: { id: 'spacing-after-add', label: t('format.spacing.after-add'), run: () => tools.spacing('spaceBelow', true) },
			{ sep: true },
			{ id: 'spacing-custom', label: t('format.spacing.custom'), run: () => tools.exec('sidebar.operation.doc-paragraph-setting-panel') },
		];
	};

	let modeItems = (): Item[] => (['editing', 'suggesting', 'viewing'] as Mode[]).map(m => ({
		id: 'mode-' + m,
		label: t('mode.' + m),
		checked: () => tools.mode() == m,
		run: () => tools.setMode(m),
	}));

	let menus: { id: string; label: string; items: () => Item[] }[] = [
		{
			id: 'edit',
			label: t('menu.edit'),
			items: () => [
				{ id: 'undo', label: t('edit.undo'), key: 'Mod+z', run: () => tools.exec('univer.command.undo') },
				{ id: 'redo', label: t('edit.redo'), key: 'Mod+Shift+z', run: () => tools.exec('univer.command.redo') },
				{ sep: true },
				{ id: 'cut', label: t('edit.cut'), key: 'Mod+x', run: () => tools.exec('univer.command.cut') },
				{ id: 'copy', label: t('edit.copy'), key: 'Mod+c', run: () => tools.exec('univer.command.copy') },
				{ id: 'paste', label: t('edit.paste'), key: 'Mod+v', run: docs('paste', { plain: false }) },
				{ id: 'paste-plain', label: t('edit.paste-plain'), key: 'Mod+Shift+v', run: docs('paste', { plain: true }) },
				{ sep: true },
				{ id: 'select-all', label: t('edit.select-all'), key: 'Mod+a', run: () => tools.exec('doc.command.select-all') },
				{
					id: 'delete',
					label: t('edit.delete'),
					// The selection only, as Docs does: with a caret, nothing
					disabled: () => {
						let r = tools.range();
						return !r || r.startOffset == r.endOffset;
					},
					run: () => tools.exec('doc.command.delete-left'),
				},
				{ sep: true },
				{ id: 'find-replace', label: t('edit.find-replace'), key: 'Mod+Shift+h', run: () => findDialog(true) },
			],
		},
		{
			id: 'view',
			label: t('menu.view'),
			items: () => [
				{ id: 'view-mode', label: t('view.mode'), children: modeItems },
				{ sep: true },
				{ id: 'comments', label: t('view.comments.panel'), run: () => tools.exec('docs.operation.toggle-comment-panel') },
				{ id: 'outline', label: t('view.outline'), key: 'Mod+Alt+a', checked: () => outlineOn, run: () => toggleOutline() },
				{ id: 'print-layout', label: t('view.print-layout'), checked: () => tools.isPaged(), run: () => tools.exec('doc.command.switch-mode') },
				{ id: 'ruler', label: t('view.ruler'), disabled: () => true, note: t('na.ruler') },
				{ id: 'equation-toolbar', label: t('view.equation-toolbar'), disabled: () => true, note: t('na.equation-toolbar') },
				{ id: 'non-printing', label: t('view.non-printing'), disabled: () => true, note: t('na.non-printing') },
				{ sep: true },
				{
					id: 'zoom', label: t('view.zoom'), children: () => [50, 75, 90, 100, 125, 150, 200].map(z => ({
						id: 'zoom-' + z, label: z + '%', run: () => tools.exec('doc.command.set-zoom-ratio', { zoomRatio: z / 100 }),
					})),
				},
				{ id: 'fullscreen', label: t('view.fullscreen'), key: isMac ? 'Mod+Ctrl+f' : 'F11', run: docs('fullscreen') },
			],
		},
		{
			id: 'insert',
			label: t('menu.insert'),
			items: () => [
				{ id: 'image', label: t('insert.image'), children: () => [{ id: 'image-upload', label: t('insert.image.upload'), run: () => tools.pickImage() }] },
				{ id: 'table', label: t('insert.table'), run: () => tableDialog() },
				{
					id: 'building-blocks', label: t('insert.building-blocks'), children: () => ['meeting-notes', 'email-draft', 'paper-outline'].map(k => ({
						id: 'bb-' + k, label: t('bb.' + k), run: () => tools.buildingBlock(k),
					})),
				},
				{
					id: 'smart-chips', label: t('insert.smart-chips'), children: () => [
						{ id: 'chip-date', label: t('insert.date'), run: () => tools.insertText(tools.today()) },
						{ id: 'chip-people', label: '@', disabled: () => true, note: t('na.smart-people') },
					],
				},
				{ id: 'link', label: t('insert.link'), key: 'Mod+k', run: () => tools.exec('doc.operation.show-hyper-link-edit-popup') },
				{
					id: 'drawing', label: t('insert.drawing'), children: () => [
						{ id: 'drawing-rect', label: t('insert.drawing.rect'), run: () => tools.exec('doc.command.insert-float-shape.rectangle') },
						{ id: 'drawing-ellipse', label: t('insert.drawing.ellipse'), run: () => tools.exec('doc.command.insert-float-shape.ellipse') },
					],
				},
				{ id: 'chart', label: t('insert.chart'), run: () => chartDialog() },
				{ id: 'symbols', label: t('insert.symbols'), run: () => symbolsDialog() },
				{ id: 'equation', label: t('insert.equation'), run: () => equationDialog() },
				{ sep: true },
				{ id: 'tab', label: t('insert.tab'), run: () => tools.insertText('\t') },
				{ id: 'hr', label: t('insert.hr'), run: () => tools.exec('doc.command.horizontal-line') },
				{
					id: 'break', label: t('insert.break'), children: () => [
						{ id: 'break-page', label: t('insert.break.page'), key: 'Mod+Enter', run: () => tools.insertText('\f') },
						{ id: 'break-column', label: t('insert.break.column'), run: () => tools.exec('docs.operation.insert-column-break') },
						{ id: 'break-section', label: t('insert.break.section'), run: () => tools.exec('docs.operation.insert-section-break', { sectionType: 3 }) },
						{ id: 'break-section-continuous', label: t('insert.break.section-continuous'), run: () => tools.exec('docs.operation.insert-section-break', { sectionType: 1 }) },
					],
				},
				{ id: 'bookmark', label: t('insert.bookmark'), run: () => bookmarkDialog() },
				{
					id: 'page-elements', label: t('insert.page-elements'), children: () => [
						{ id: 'header', label: t('insert.header'), run: () => tools.exec('doc.command.open-header-footer-panel', { editArea: 'HEADER' }) },
						{ id: 'footer', label: t('insert.footer'), run: () => tools.exec('doc.command.open-header-footer-panel', { editArea: 'FOOTER' }) },
						{ id: 'page-number', label: t('insert.page-number'), run: () => tools.insertPageField('PAGE') },
						{ id: 'page-count', label: t('insert.page-count'), run: () => tools.insertPageField('NUMPAGES') },
						{ id: 'footnote', label: t('insert.footnote'), key: 'Mod+Alt+f', run: () => footnoteDialog() },
						{ id: 'caption', label: t('insert.caption'), run: () => captionDialog() },
						{ id: 'xref', label: t('insert.xref'), run: () => crossRefDialog() },
						{ id: 'caption-list', label: t('insert.caption-list'), run: () => captionListDialog() },
					],
				},
				{ sep: true },
				{ id: 'citation', label: t('insert.citation'), run: ai('insert-citation') },
				{ id: 'comment', label: t('insert.comment'), key: 'Mod+Alt+m', run: () => tools.exec('docs.operation.start-add-comment') },
			],
		},
		{
			id: 'format',
			label: t('menu.format'),
			items: () => [
				{
					id: 'text', label: t('format.text'), children: () => [
						{ id: 'bold', label: t('format.bold'), key: 'Mod+b', run: () => tools.exec('doc.command.set-inline-format-bold') },
						{ id: 'italic', label: t('format.italic'), key: 'Mod+i', run: () => tools.exec('doc.command.set-inline-format-italic') },
						{ id: 'underline', label: t('format.underline'), key: 'Mod+u', run: () => tools.exec('doc.command.set-inline-format-underline') },
						{ id: 'strike', label: t('format.strike'), key: 'Mod+Shift+x', run: () => tools.exec('doc.command.set-inline-format-strikethrough') },
						{ id: 'superscript', label: t('format.superscript'), key: 'Mod+.', run: () => tools.exec('doc.command.set-inline-format-superscript') },
						{ id: 'subscript', label: t('format.subscript'), key: 'Mod+,', run: () => tools.exec('doc.command.set-inline-format-subscript') },
						{ sep: true },
						{ id: 'size-up', label: t('format.size-up'), key: 'Mod+Shift+.', run: () => tools.stepFontSize(1) },
						{ id: 'size-down', label: t('format.size-down'), key: 'Mod+Shift+,', run: () => tools.stepFontSize(-1) },
						{
							// Word's Chinese size names: 小四 is what a style guide asks for, not "12"
							id: 'size-named', label: t('format.size-named'), children: () => namedFontSizes().map(size => ({
								id: 'size-named-' + size.pt, label: size.name + '  ' + size.pt, run: () => tools.setFontSize(size.pt),
							})),
						},
						{ sep: true },
						{
							id: 'case', label: t('format.case'), children: () => (['lower', 'upper', 'title'] as const).map(k => ({
								id: 'case-' + k, label: t('format.case.' + k), run: () => tools.changeCase(k),
							})),
						},
					],
				},
				{ id: 'paragraph-styles', label: t('format.paragraph-styles'), children: headings },
				{
					id: 'align-indent', label: t('format.align-indent'), children: () => [
						{ id: 'align-left', label: t('format.align.left'), key: 'Mod+Shift+l', run: () => tools.exec('doc.command.align-left') },
						{ id: 'align-center', label: t('format.align.center'), key: 'Mod+Shift+e', run: () => tools.exec('doc.command.align-center') },
						{ id: 'align-right', label: t('format.align.right'), key: 'Mod+Shift+r', run: () => tools.exec('doc.command.align-right') },
						{ id: 'align-justify', label: t('format.align.justify'), key: 'Mod+Shift+j', run: () => tools.exec('doc.command.align-justify') },
						{ sep: true },
						{ id: 'indent-more', label: t('format.indent.more'), key: 'Mod+]', run: () => tools.indent(1) },
						{ id: 'indent-less', label: t('format.indent.less'), key: 'Mod+[', run: () => tools.indent(-1) },
						{ id: 'indent-options', label: t('format.indent.options'), run: () => tools.exec('sidebar.operation.doc-paragraph-setting-panel') },
					],
				},
				{ id: 'spacing', label: t('format.spacing'), children: spacingItems },
				{
					id: 'columns', label: t('format.columns'), children: () => [
						...[1, 2, 3].map(n => ({ id: 'columns-' + n, label: t('format.columns.n', { n }), checked: () => tools.columnCount() == n, run: () => tools.setColumns(n) })),
						{ id: 'columns-more', label: t('format.columns.more'), run: () => tools.exec('sidebar.operation.doc-section-setting-panel') },
					],
				},
				{
					id: 'lists', label: t('format.lists'), children: () => [
						{ id: 'list-bullet', label: t('format.list.bullet'), key: 'Mod+Shift+8', run: () => tools.exec('doc.command.bullet-list') },
						{ id: 'list-number', label: t('format.list.number'), key: 'Mod+Shift+7', run: () => tools.exec('doc.command.order-list') },
						{ id: 'list-check', label: t('format.list.check'), key: 'Mod+Shift+9', run: () => tools.exec('doc.command.check-list') },
					],
				},
				{ sep: true },
				{ id: 'headers-footers', label: t('format.headers-footers'), run: () => tools.exec('doc.command.open-header-footer-panel', { editArea: 'HEADER' }) },
				{ id: 'page-numbers', label: t('format.page-numbers'), run: () => tools.insertPageField('PAGE') },
				{
					id: 'orientation', label: t('format.orientation'), children: () => {
						let landscape = tools.snapshot()?.documentStyle?.pageOrient == 1;
						return [
							{ id: 'orientation-portrait', label: t('format.orientation.portrait'), checked: () => !landscape, run: () => tools.setOrientation(false) },
							{ id: 'orientation-landscape', label: t('format.orientation.landscape'), checked: () => landscape, run: () => tools.setOrientation(true) },
							{ id: 'page-setup', label: t('format.page-setup'), run: () => tools.exec('docs.operation.open-page-setting') },
						];
					},
				},
				tools.isPaged()
					? { id: 'pageless', label: t('format.pageless'), run: () => tools.exec('doc.command.switch-mode') }
					: { id: 'pages', label: t('format.pages'), run: () => tools.exec('doc.command.switch-mode') },
				{ sep: true },
				{
					id: 'table-format', label: t('format.table'), children: () => [
						{ id: 'table-row-above', label: t('format.table.row-above'), run: () => tools.exec('doc.command.table-insert-row-above') },
						{ id: 'table-row-below', label: t('format.table.row-below'), run: () => tools.exec('doc.command.table-insert-row-bellow') },
						{ id: 'table-col-left', label: t('format.table.col-left'), run: () => tools.exec('doc.command.table-insert-column-left') },
						{ id: 'table-col-right', label: t('format.table.col-right'), run: () => tools.exec('doc.command.table-insert-column-right') },
					],
				},
				{ id: 'image-format', label: t('format.image'), children: () => [{ id: 'image-options', label: t('format.image.options'), run: () => tools.exec('sidebar.operation.doc-image') }] },
				{
					id: 'borders', label: t('format.borders'), children: () => [
						{ id: 'border-bottom', label: t('format.borders.bottom'), run: () => tools.border('bottom') },
						{ id: 'border-box', label: t('format.borders.box'), run: () => tools.border('box') },
						{ id: 'border-none', label: t('format.borders.none'), run: () => tools.border('none') },
						{ sep: true },
						...['#FFF2CC', '#E2EFDA', '#DDEBF7', '#FCE4D6', '#EDEDED'].map(c => ({ id: 'shading-' + c.slice(1).toLowerCase(), label: t('format.shading') + ' ' + c, run: () => tools.shading(c) })),
						{ id: 'shading-none', label: t('format.shading.none'), run: () => tools.shading(null) },
					],
				},
				{ sep: true },
				{ id: 'clear-formatting', label: t('format.clear'), key: 'Mod+\\', run: () => tools.exec('ui.command.clear-formatting') },
			],
		},
		{
			id: 'tools',
			label: t('menu.tools'),
			items: () => [
				{ id: 'spelling', label: t('tools.spelling'), key: 'Mod+Alt+x', run: ai('proofread') },
				{ id: 'word-count', label: t('tools.word-count'), key: 'Mod+Shift+c', run: () => wordCountDialog() },
				{ id: 'review', label: t('tools.review'), run: docs('review') },
				{ id: 'compare', label: t('tools.compare'), run: docs('compare') },
				{
					id: 'citations', label: t('tools.citations'), children: () => [
						{ id: 'cite-insert', label: t('tools.cite.insert'), run: ai('insert-citation') },
						{ id: 'cite-suggest', label: t('tools.cite.suggest'), run: ai('suggest-citations') },
						{ id: 'cite-bibliography', label: t('tools.cite.bibliography'), run: ai('bibliography') },
						{ id: 'cite-restyle', label: t('tools.cite.restyle'), run: ai('restyle-citations') },
					],
				},
				{ id: 'line-numbers', label: t('tools.line-numbers.show'), checked: () => tools.lineNumbers(), run: () => tools.setLineNumbers(!tools.lineNumbers()) },
				{ id: 'linked-objects', label: t('tools.linked-objects'), disabled: () => true, note: t('na.linked-objects') },
				{ id: 'dictionary', label: t('tools.dictionary'), key: 'Mod+Shift+y', run: () => post('office:docs', { action: 'dictionary', word: selectedText() }) },
				{
					id: 'translate', label: t('tools.translate'), children: () => [
						{ id: 'translate-zh', label: t('translate.to') + ' ' + t('translate.zh'), run: docs('translate', { to: 'zh' }) },
						{ id: 'translate-en', label: t('translate.to') + ' ' + t('translate.en'), run: docs('translate', { to: 'en' }) },
					],
				},
				{ id: 'voice', label: t('tools.voice'), disabled: () => true, note: t('na.voice') },
				{ sep: true },
				{ id: 'preferences', label: t('tools.preferences'), run: () => prefsDialog() },
				{ id: 'accessibility', label: t('tools.accessibility'), disabled: () => true, note: t('na.accessibility') },
				{ sep: true },
				{ id: 'print', label: t('file.print'), key: 'Mod+p', run: () => tools.print() },
				{ id: 'shortcuts', label: t('help.shortcuts'), key: 'Mod+/', run: () => tools.exec('base-ui.operation.toggle-shortcut-panel') },
			],
		},
	];

	// Edits a viewer may not make; reading, finding and printing stay
	const EDITS = new Set(['undo', 'redo', 'cut', 'paste', 'paste-plain', 'delete', 'spelling', 'compare', 'translate']);

	function selectedText() {
		let r = tools.range();
		if (!r) {
			return '';
		}
		return String(tools.body().dataStream || '').slice(Math.min(r.startOffset, r.endOffset), Math.max(r.startOffset, r.endOffset))
			.replace(/[\x00-\x1f]/g, ' ').trim();
	}

	/** Every runnable item, with the path to it (for search and docsAction) */
	function leaves() {
		let out: { item: Item; path: string[] }[] = [];
		let walk = (items: Item[], path: string[]) => {
			for (let item of items) {
				if (item.sep) continue;
				if (item.children) {
					walk(item.children(), [...path, item.label || '']);
				}
				else if (item.id) {
					out.push({ item, path });
				}
			}
		};
		for (let menu of menus) {
			walk(menu.items(), [menu.label]);
		}
		return out;
	}

	function isDisabled(item: Item) {
		return !!item.disabled?.() || (viewing() && !!item.id && (EDITS.has(item.id) || /^(insert|format)$/.test(menuOf(item.id) || '')));
	}

	let menuOfCache = new Map<string, string>();
	function menuOf(id: string) {
		if (!menuOfCache.size) {
			for (let menu of menus) {
				let walk = (items: Item[]) => items.forEach((i) => {
					if (i.id) menuOfCache.set(i.id, menu.id);
					if (i.children) walk(i.children());
				});
				walk(menu.items());
			}
		}
		return menuOfCache.get(id);
	}

	async function run(item: Item) {
		closeMenus();
		if (!item.run || isDisabled(item)) {
			return false;
		}
		try {
			let value = await item.run();
			return value === undefined ? true : value;
		}
		finally {
			tools.changed();
		}
	}

	function runByID(id: string) {
		let found = leaves().find(l => l.item.id == id);
		if (!found) {
			throw new Error('no such menu item: ' + id);
		}
		return run(found.item);
	}

	// -- Drawing --

	let bar = document.createElement('div');
	bar.className = 'af-menubar';
	bar.setAttribute('role', 'menubar');
	// Clicks in the bar must not take the caret out of the document
	bar.addEventListener('pointerdown', (e) => {
		if (!(e.target as HTMLElement).closest('input')) {
			e.preventDefault();
		}
	});
	for (let menu of menus) {
		let button = document.createElement('button');
		button.className = 'af-menubar-title';
		button.textContent = menu.label;
		button.dataset.menu = menu.id;
		button.setAttribute('role', 'menuitem');
		button.addEventListener('click', () => {
			if (open?.title === button) {
				closeMenus();
				return;
			}
			openMenu(button, menu.items());
		});
		button.addEventListener('pointerenter', () => {
			if (open && open.title !== button) {
				openMenu(button, menu.items());
			}
		});
		bar.append(button);
	}
	let search = document.createElement('input');
	search.className = 'af-menubar-search';
	search.type = 'search';
	search.placeholder = t('search.placeholder');
	search.addEventListener('input', () => showSearch());
	search.addEventListener('focus', () => showSearch());
	search.addEventListener('keydown', (e) => {
		if (e.key == 'Escape') {
			search.value = '';
			search.blur();
			closeMenus();
		}
		else if (e.key == 'Enter') {
			let first = open?.panels[0]?.querySelector('.af-menu-item:not([aria-disabled="true"])') as HTMLElement | null;
			first?.click();
			search.value = '';
			search.blur();
		}
		else if (e.key == 'ArrowDown') {
			e.preventDefault();
			(open?.panels[0]?.querySelector('.af-menu-item') as HTMLElement | null)?.focus();
		}
	});
	bar.append(search);
	let spacer = document.createElement('div');
	spacer.className = 'af-menubar-spacer';
	bar.append(spacer);
	let modeButton = document.createElement('button');
	modeButton.className = 'af-menubar-mode';
	modeButton.addEventListener('click', () => openMenu(modeButton, modeItems().map(i => ({ ...i, label: i.label + ' — ' + t('mode.' + i.id!.slice(5) + '.hint') })), true));
	bar.append(modeButton);
	document.body.prepend(bar);
	document.documentElement.classList.add('af-has-menubar');
	let banner = document.createElement('div');
	banner.className = 'af-viewing-banner';
	banner.textContent = t('mode.viewing.banner');
	document.body.append(banner);

	function updateMode() {
		let m = tools.mode();
		modeButton.textContent = t('mode.' + m) + ' ▾';
		modeButton.dataset.mode = m;
	}
	tools.onChange(() => {
		updateMode();
		if (outlineOn) {
			renderOutline();
		}
	});
	// Headings typed or retitled show in the outline after a short pause
	let outlineTimer: number | null = null;
	tools.onEdit(() => {
		if (!outlineOn) {
			return;
		}
		if (outlineTimer) {
			clearTimeout(outlineTimer);
		}
		outlineTimer = window.setTimeout(() => {
			outlineTimer = null;
			renderOutline();
		}, 500);
	});
	updateMode();

	function closeMenus() {
		open?.panels.forEach(p => p.remove());
		open?.title?.classList.remove('open');
		open = null;
	}

	function panelFor(items: Item[], x: number, y: number, depth: number) {
		let panel = document.createElement('div');
		panel.className = 'af-menu';
		panel.setAttribute('role', 'menu');
		panel.addEventListener('pointerdown', e => e.preventDefault());
		for (let item of items) {
			if (item.sep) {
				let hr = document.createElement('div');
				hr.className = 'af-menu-sep';
				panel.append(hr);
				continue;
			}
			let row = document.createElement('div');
			row.className = 'af-menu-item';
			row.tabIndex = -1;
			row.setAttribute('role', item.checked ? 'menuitemcheckbox' : 'menuitem');
			if (item.id) row.dataset.id = item.id;
			let check = document.createElement('span');
			check.className = 'af-menu-check';
			check.textContent = item.checked?.() ? '✓' : '';
			let label = document.createElement('span');
			label.className = 'af-menu-label';
			label.textContent = item.label || '';
			let key = document.createElement('span');
			key.className = 'af-menu-key';
			key.textContent = item.children ? '▸' : keyLabel(item.key);
			row.append(check, label, key);
			if (isDisabled(item)) {
				row.setAttribute('aria-disabled', 'true');
				if (item.note) row.title = item.note;
			}
			if (item.children) {
				row.setAttribute('aria-haspopup', 'true');
				let show = () => {
					open?.panels.splice(depth + 1).forEach(p => p.remove());
					let box = row.getBoundingClientRect();
					let child = panelFor(item.children!(), box.right - 2, box.top - 4, depth + 1);
					open?.panels.push(child);
				};
				row.addEventListener('pointerenter', show);
				row.addEventListener('click', show);
			}
			else {
				row.addEventListener('pointerenter', () => open?.panels.splice(depth + 1).forEach(p => p.remove()));
				row.addEventListener('click', () => run(item));
			}
			row.addEventListener('keydown', (e) => {
				let rows = [...panel.querySelectorAll('.af-menu-item')] as HTMLElement[];
				let i = rows.indexOf(row);
				if (e.key == 'ArrowDown') rows[(i + 1) % rows.length]?.focus();
				else if (e.key == 'ArrowUp') rows[(i - 1 + rows.length) % rows.length]?.focus();
				else if (e.key == 'Enter' || e.key == ' ' || e.key == 'ArrowRight') row.click();
				else if (e.key == 'Escape' || e.key == 'ArrowLeft') closeMenus();
				else return;
				e.preventDefault();
			});
			panel.append(row);
		}
		document.body.append(panel);
		let w = panel.offsetWidth;
		let h = panel.offsetHeight;
		panel.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 4)) + 'px';
		panel.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 4)) + 'px';
		return panel;
	}

	function openMenu(title: HTMLElement, items: Item[], alignRight = false) {
		closeMenus();
		let box = title.getBoundingClientRect();
		open = { root: title, panels: [], title };
		title.classList.add('open');
		let panel = panelFor(items, box.left, box.bottom + 2, 0);
		if (alignRight) {
			panel.style.left = Math.max(4, box.right - panel.offsetWidth) + 'px';
		}
		open.panels.push(panel);
	}

	function showSearch() {
		let q = search.value.trim().toLowerCase();
		if (!q) {
			closeMenus();
			return;
		}
		let found = leaves().filter(({ item, path }) => (item.label + ' ' + path.join(' ')).toLowerCase().includes(q)).slice(0, 14);
		closeMenus();
		let box = search.getBoundingClientRect();
		open = { root: search, panels: [] };
		let items: Item[] = found.length
			? found.map(({ item, path }) => ({ ...item, label: item.label + '  ·  ' + path.join(' › ') }))
			: [{ label: t('search.none'), disabled: () => true }];
		open.panels.push(panelFor(items, box.left, box.bottom + 2, 0));
	}

	document.addEventListener('pointerdown', (e) => {
		let target = e.target as HTMLElement;
		if (open && !target.closest('.af-menu') && !target.closest('.af-menubar')) {
			closeMenus();
		}
	}, true);

	// -- Shortcuts Univer does not have --

	let shortcuts: [string, () => any][] = [
		['Mod+Shift+h', () => findDialog(true)],
		['Mod+f', () => findDialog(false)],
		['Mod+Shift+c', () => wordCountDialog()],
		['Mod+Alt+m', () => tools.exec('docs.operation.start-add-comment')],
		['Mod+Alt+0', () => runByID('style-normal')],
		...[1, 2, 3, 4, 5].map(n => ['Mod+Alt+' + n, () => runByID('style-h' + n)] as [string, () => any]),
		['Mod+Shift+9', () => runByID('list-check')],
		['Mod+]', () => runByID('indent-more')],
		['Mod+[', () => runByID('indent-less')],
		['Mod+\\', () => runByID('clear-formatting')],
		['Mod+Enter', () => runByID('break-page')],
		['Mod+Shift+v', () => runByID('paste-plain')],
		['Mod+p', () => runByID('print')],
		['Mod+Alt+f', () => runByID('footnote')],
		['Mod+Alt+a', () => runByID('outline')],
		['Mod+Alt+x', () => runByID('spelling')],
		['Mod+Shift+.', () => runByID('size-up')],
		['Mod+Shift+,', () => runByID('size-down')],
		['Mod+Shift+y', () => runByID('dictionary')],
		['Alt+/', () => search.focus()],
		[isMac ? 'Mod+Ctrl+f' : 'F11', () => runByID('fullscreen')],
	];
	window.addEventListener('keydown', (e) => {
		// An input method's keys are its own until it commits
		if (e.isComposing || e.keyCode == 229) {
			return;
		}
		if ((e.target as HTMLElement)?.closest?.('.af-dialog, .af-menubar-search')) {
			return;
		}
		for (let [spec, fn] of shortcuts) {
			if (spec == 'F11' ? e.key == 'F11' : matchesKey(e, spec)) {
				e.preventDefault();
				e.stopPropagation();
				Promise.resolve(fn()).catch(err => post('office:error', { message: 'menu: ' + (err?.message || err) }));
				return;
			}
		}
		if (e.key == 'Escape' && open) {
			closeMenus();
		}
	}, true);

	// -- Dialogs --

	let { dialog, field, button } = makeDialog(() => t('dialog.close'));

	/**
	 * A chart from the numbers that are already in the paper.
	 *
	 * The document has no chart object -- it holds a picture. That is the
	 * honest arrangement for a manuscript anyway: what the journal gets is a
	 * figure. The data stays in the box, so the chart can be redrawn by
	 * opening this again rather than starting over.
	 */
	function chartDialog() {
		// Univer has no chart of its own, so these names are ours
		const KINDS: ChartType[] = ['column', 'bar', 'line', 'area', 'scatter', 'pie'];
		dialog(t('chart.title'), (box, close) => {
			let data = document.createElement('textarea');
			data.className = 'af-chart-data';
			data.rows = 6;
			data.value = rowsToText(tools.selectedRows());
			let kind = select(KINDS.map(k => [k, t('chart.' + k)] as [string, string]));
			let heading = textBox('', () => insert());
			let xTitle = textBox('', () => insert());
			let yTitle = textBox('', () => insert());
			let stacked = checkBox(false);
			let error = select([['', t('chart.none')]]);
			let hint = document.createElement('div');
			hint.className = 'af-dialog-hint';
			hint.textContent = t('chart.hint');

			// The error list is the columns of whatever is in the box, so it
			// has to follow the box rather than be filled once
			function refillError() {
				let was = error.value;
				let names = readRange(rowsFromText(data.value)).series.map(x => x.name);
				error.replaceChildren();
				let option = document.createElement('option');
				option.value = '';
				option.textContent = t('chart.none');
				error.append(option);
				names.forEach((name, i) => {
					let o = document.createElement('option');
					o.value = String(i);
					o.textContent = name;
					error.append(o);
				});
				error.value = was;
			}
			data.addEventListener('input', refillError);

			async function insert() {
				let rows = rowsFromText(data.value);
				if (rows.length < 2) {
					hint.textContent = t('chart.empty');
					return;
				}
				let spec: ChartSpec = {
					type: kind.value as ChartType,
					title: heading.value.trim() || undefined,
					xTitle: xTitle.value.trim() || undefined,
					yTitle: yTitle.value.trim() || undefined,
					stacked: stacked.checked || undefined,
				};
				if (error.value !== '') {
					let source = Number(error.value);
					spec.errorBars = [{ series: source > 0 ? source - 1 : 1, source }];
				}
				close();
				let svg = chartSVG({ ...spec, theme: 'light', width: 480, height: 300 }, rows);
				let url = await svgToPngDataURL(svg, 480, 300, 2);
				await tools.insertImage(url);
			}

			refillError();
			box.append(
				field(t('chart.data'), data), hint,
				field(t('chart.kind'), kind),
				field(t('chart.heading'), heading),
				field(t('chart.x'), xTitle),
				field(t('chart.y'), yTitle),
				field(t('chart.error'), error),
				checks(field(t('chart.stacked'), stacked)),
				row(button(t('dialog.cancel'), close), button(t('dialog.ok'), insert, true))
			);
		}, { className: 'af-chart-dialog' });
	}

	function findDialog(withReplace: boolean) {
		let current = -1;
		dialog(t('find.title'), (box) => {
			let find = document.createElement('input');
			find.className = 'af-find-input';
			find.value = selectedText().slice(0, 100);
			let replace = document.createElement('input');
			replace.className = 'af-replace-input';
			let matchCase = document.createElement('input');
			matchCase.type = 'checkbox';
			let whole = document.createElement('input');
			whole.type = 'checkbox';
			let status = document.createElement('div');
			status.className = 'af-find-status';
			let options = () => ({ matchCase: matchCase.checked, wholeWord: whole.checked });
			let go = (step: number) => {
				let found = tools.matches(find.value, options());
				if (!found.length) {
					status.textContent = find.value ? t('find.none') : '';
					current = -1;
					return;
				}
				current = (current + step + found.length) % found.length;
				tools.selectRange(found[current].start, found[current].end);
				status.textContent = t('find.count', { i: current + 1, n: found.length });
			};
			find.addEventListener('input', () => {
				current = -1;
				go(1);
			});
			find.addEventListener('keydown', (e) => {
				if (e.key == 'Enter') {
					e.preventDefault();
					go(e.shiftKey ? -1 : 1);
				}
			});
			matchCase.addEventListener('change', () => go(0));
			whole.addEventListener('change', () => go(0));
			let row = document.createElement('div');
			row.className = 'af-dialog-row';
			let checks = document.createElement('div');
			checks.className = 'af-dialog-checks';
			let caseLabel = field(t('find.case'), matchCase);
			let wholeLabel = field(t('find.whole'), whole);
			checks.append(caseLabel, wholeLabel);
			box.append(field(t('find.find'), find));
			if (withReplace) {
				box.append(field(t('find.replace'), replace));
			}
			box.append(checks, status);
			row.append(button(t('find.prev'), () => go(-1)), button(t('find.next'), () => go(1), !withReplace));
			if (withReplace) {
				row.append(
					button(t('find.replace-one'), () => {
						let found = tools.matches(find.value, options());
						if (current < 0 || !found[current]) {
							go(1);
							return;
						}
						if (viewing() || found[current].entity) {
							go(1);
							return;
						}
						tools.replaceAt(found[current].start, found[current].end, replace.value);
						current--;
						setTimeout(() => go(1), 0);
					}),
					button(t('find.replace-all'), () => {
						if (viewing()) return;
						let n = tools.replaceAll(find.value, replace.value, options());
						status.textContent = t('find.replaced', { n });
						current = -1;
					}, true),
				);
			}
			box.append(row);
			if (find.value) setTimeout(() => go(1), 0);
		}, { className: 'af-dialog-find' });
	}

	function wordCountDialog() {
		dialog(t('count.title'), (box, close) => {
			let all = tools.countText(String(tools.body().dataStream || ''));
			let text = selectedText();
			let sel = text ? tools.countText(text) : null;
			let table = document.createElement('table');
			table.className = 'af-count-table';
			let rows: [string, number | string, (number | string)?][] = [
				[t('count.pages'), tools.pageCount()],
				[t('count.words'), all.words, sel?.words],
				[t('count.cjk'), all.cjk, sel?.cjk],
				[t('count.chars'), all.chars, sel?.chars],
				[t('count.chars-no-space'), all.charsNoSpaces, sel?.charsNoSpaces],
				[t('count.paragraphs'), all.paragraphs, sel?.paragraphs],
			];
			let head = document.createElement('tr');
			head.innerHTML = '<th></th>';
			let th1 = document.createElement('th');
			th1.textContent = t('count.document');
			head.append(th1);
			if (sel) {
				let th2 = document.createElement('th');
				th2.textContent = t('count.selection');
				head.append(th2);
			}
			table.append(head);
			for (let [label, value, inSelection] of rows) {
				let tr = document.createElement('tr');
				for (let v of sel ? [label, value, inSelection ?? '—'] : [label, value]) {
					let td = document.createElement('td');
					td.textContent = String(v);
					tr.append(td);
				}
				table.append(tr);
			}
			box.append(table);
			let row = document.createElement('div');
			row.className = 'af-dialog-row';
			row.append(button(t('dialog.ok'), close, true));
			box.append(row);
		}, { modal: true, className: 'af-dialog-count' });
	}

	function tableDialog() {
		dialog(t('table.title'), (box, close) => {
			let grid = document.createElement('div');
			grid.className = 'af-table-grid';
			let label = document.createElement('div');
			label.className = 'af-table-size';
			label.textContent = t('table.size', { r: 1, c: 1 });
			let cells: HTMLElement[] = [];
			for (let r = 1; r <= 8; r++) {
				for (let c = 1; c <= 10; c++) {
					let cell = document.createElement('div');
					cell.className = 'af-table-cell';
					cell.dataset.r = String(r);
					cell.dataset.c = String(c);
					cell.addEventListener('pointerenter', () => {
						cells.forEach(x => x.classList.toggle('on', Number(x.dataset.r) <= r && Number(x.dataset.c) <= c));
						label.textContent = t('table.size', { r, c });
					});
					cell.addEventListener('click', () => {
						close();
						tools.exec('doc.command.create-table', { rowCount: r, colCount: c });
					});
					cells.push(cell);
					grid.append(cell);
				}
			}
			box.append(grid, label);
		}, { className: 'af-dialog-table' });
	}

	function symbolsDialog() {
		dialog(t('symbols.title'), (box) => {
			let grid = document.createElement('div');
			grid.className = 'af-symbols';
			for (let s of tools.symbols) {
				let b = document.createElement('button');
				b.textContent = s;
				b.addEventListener('pointerdown', e => e.preventDefault());
				b.addEventListener('click', () => tools.insertText(s));
				grid.append(b);
			}
			box.append(grid);
		}, { className: 'af-dialog-symbols' });
	}

	function equationDialog() {
		dialog(t('equation.title'), (box, close) => {
			let input = document.createElement('input');
			input.className = 'af-equation-input';
			let hint = document.createElement('div');
			hint.className = 'af-dialog-hint';
			hint.textContent = t('equation.hint');
			let insert = () => {
				close();
				tools.insertEquation(input.value.replace(/\^2/g, '²').replace(/\^3/g, '³').replace(/sqrt/g, '√'));
			};
			input.addEventListener('keydown', (e) => {
				if (e.key == 'Enter') insert();
			});
			let row = document.createElement('div');
			row.className = 'af-dialog-row';
			row.append(button(t('dialog.cancel'), close), button(t('dialog.ok'), insert, true));
			box.append(input, hint, row);
		}, { modal: true, className: 'af-dialog-equation' });
	}

	/**
	 * A numbered caption. The number is not asked for: it comes from where the
	 * caption ends up, and moves when something is inserted above it.
	 */
	function captionDialog() {
		dialog(t('caption.title'), (box, close) => {
			let kind = document.createElement('select');
			for (let id of ['figure', 'table', 'equation']) {
				let option = document.createElement('option');
				option.value = id;
				option.textContent = t('caption.' + id);
				kind.append(option);
			}
			let input = document.createElement('input');
			input.type = 'text';
			let insert = () => {
				let text = input.value.trim();
				close();
				tools.insertCaption(kind.value, text);
			};
			input.addEventListener('keydown', (e) => {
				if (e.key == 'Enter') insert();
			});
			let row = document.createElement('div');
			row.className = 'af-dialog-row';
			row.append(button(t('dialog.cancel'), close), button(t('dialog.ok'), insert, true));
			box.append(field(t('caption.kind'), kind), field(t('caption.text'), input), row);
		});
	}

	/** A list of the document's figures or tables, with their numbers. */
	function captionListDialog() {
		dialog(t('caption-list.title'), (box, close) => {
			let kind = document.createElement('select');
			for (let id of ['figure', 'table', 'equation']) {
				let option = document.createElement('option');
				option.value = id;
				option.textContent = t('caption.' + id);
				kind.append(option);
			}
			let insert = () => {
				let picked = kind.value;
				close();
				tools.insertCaptionList(picked);
			};
			let row = document.createElement('div');
			row.className = 'af-dialog-row';
			row.append(button(t('dialog.cancel'), close), button(t('dialog.ok'), insert, true));
			box.append(field(t('caption-list.kind'), kind), row);
		});
	}

	/** "as shown in 图 1", kept true by renumbering. */
	function crossRefDialog() {
		dialog(t('xref.title'), (box, close) => {
			let captions = tools.captions();
			if (!captions.length) {
				let hint = document.createElement('div');
				hint.className = 'af-dialog-hint';
				hint.textContent = t('xref.none');
				let only = document.createElement('div');
				only.className = 'af-dialog-row';
				only.append(button(t('dialog.ok'), close, true));
				box.append(hint, only);
				return;
			}
			let pick = document.createElement('select');
			for (let cap of captions) {
				let option = document.createElement('option');
				option.value = cap.rangeId;
				option.textContent = cap.text;
				pick.append(option);
			}
			let insert = () => {
				let id = pick.value;
				close();
				tools.insertCrossReference(id);
			};
			let row = document.createElement('div');
			row.className = 'af-dialog-row';
			row.append(button(t('dialog.cancel'), close), button(t('dialog.ok'), insert, true));
			box.append(field(t('xref.pick'), pick), row);
		});
	}

	function footnoteDialog() {
		dialog(t('footnote.title'), (box, close) => {
			let input = document.createElement('textarea');
			input.className = 'af-footnote-input';
			input.rows = 3;
			let insert = () => {
				let text = input.value.trim();
				close();
				if (text) tools.insertFootnote(text);
			};
			input.addEventListener('keydown', (e) => {
				if (e.key == 'Enter' && (e.metaKey || e.ctrlKey)) insert();
			});
			box.append(field(t('footnote.text'), input));
			let existing = tools.footnotes();
			if (existing.length) {
				let list = document.createElement('div');
				list.className = 'af-footnote-list';
				let h = document.createElement('div');
				h.className = 'af-dialog-hint';
				h.textContent = t('footnote.edit');
				list.append(h);
				for (let note of existing) {
					let area = document.createElement('textarea');
					area.rows = 2;
					area.value = note.text;
					area.dataset.noteId = note.noteId;
					area.addEventListener('change', () => tools.setFootnoteText(note.noteId, area.value));
					list.append(field(String(note.number), area));
				}
				box.append(list);
			}
			let row = document.createElement('div');
			row.className = 'af-dialog-row';
			row.append(button(t('dialog.cancel'), close), button(t('dialog.ok'), insert, true));
			box.append(row);
		}, { modal: true, className: 'af-dialog-footnote' });
	}

	function bookmarkDialog() {
		dialog(t('bookmark.title'), (box) => {
			let name = document.createElement('input');
			name.className = 'af-bookmark-name';
			name.placeholder = t('bookmark.name');
			name.value = selectedText().slice(0, 30);
			let list = document.createElement('div');
			list.className = 'af-bookmark-list';
			let render = () => {
				list.replaceChildren();
				let all = tools.bookmarks();
				if (!all.length) {
					let empty = document.createElement('div');
					empty.className = 'af-dialog-hint';
					empty.textContent = t('bookmark.empty');
					list.append(empty);
				}
				for (let b of all) {
					let row = document.createElement('div');
					row.className = 'af-bookmark-row';
					let label = document.createElement('span');
					label.textContent = b.name + ' — ' + b.text;
					row.append(
						label,
						button(t('bookmark.go'), () => tools.selectRange(b.start, b.end)),
						button(t('bookmark.remove'), () => {
							tools.removeRange(b.rangeId);
							setTimeout(render, 0);
						}),
					);
					list.append(row);
				}
			};
			let add = () => {
				if (viewing()) return;
				let id = tools.addBookmark(name.value.trim() || 'bookmark');
				if (id) {
					name.value = '';
					setTimeout(render, 0);
				}
			};
			name.addEventListener('keydown', (e) => {
				if (e.key == 'Enter') add();
			});
			let row = document.createElement('div');
			row.className = 'af-dialog-row';
			row.append(name, button(t('bookmark.add'), add, true));
			box.append(row, list);
			render();
		}, { className: 'af-dialog-bookmark' });
	}

	function prefsDialog() {
		dialog(t('prefs.title'), (box, close) => {
			let prefs = tools.prefs();
			let quotes = document.createElement('input');
			quotes.type = 'checkbox';
			quotes.checked = !!prefs.smartQuotes;
			let links = document.createElement('input');
			links.type = 'checkbox';
			links.checked = !!prefs.autoLinks;
			let ts = tools.snapshot()?.documentStyle?.textStyle || {};
			let font = document.createElement('input');
			font.value = ts.ff || 'Arial';
			let size = document.createElement('input');
			size.type = 'number';
			size.min = '6';
			size.max = '72';
			size.value = String(ts.fs || 11);
			let checks = document.createElement('div');
			checks.className = 'af-dialog-checks';
			checks.append(field(t('prefs.smart-quotes'), quotes), field(t('prefs.auto-links'), links));
			box.append(checks, field(t('prefs.default-font'), font), field(t('prefs.default-size'), size));
			let row = document.createElement('div');
			row.className = 'af-dialog-row';
			row.append(button(t('dialog.cancel'), close), button(t('dialog.ok'), () => {
				tools.setPrefs({ smartQuotes: quotes.checked, autoLinks: links.checked });
				let fs = Number(size.value);
				if (!viewing() && (font.value.trim() != (ts.ff || 'Arial') || fs != (ts.fs || 11))) {
					tools.setDefaultText({ ff: font.value.trim() || undefined, fs: fs > 0 ? fs : undefined });
				}
				close();
			}, true));
			box.append(row);
		}, { modal: true, className: 'af-dialog-prefs' });
	}

	// -- Outline --

	let outline = document.createElement('nav');
	outline.className = 'af-outline';
	outline.hidden = true;
	document.body.append(outline);

	function toggleOutline(on = !outlineOn) {
		outlineOn = on;
		outline.hidden = !on;
		document.documentElement.classList.toggle('af-has-outline', on);
		if (on) {
			renderOutline();
		}
		// Univer sizes itself to its container on resize
		window.dispatchEvent(new Event('resize'));
	}

	function renderOutline() {
		let raw = new Map<string, any>((tools.body().paragraphs || []).map((p: any) => [p.paragraphId, p]));
		let all = tools.paragraphs();
		let heads = all.filter((p: any) => {
			let named = raw.get(p.id)?.paragraphStyle?.namedStyleType;
			return named >= NamedStyleType.TITLE && named <= NamedStyleType.HEADING_5 && named != NamedStyleType.SUBTITLE && p.text.trim();
		});
		outline.replaceChildren();
		let h = document.createElement('div');
		h.className = 'af-outline-title';
		h.textContent = t('outline.title');
		outline.append(h);
		if (!heads.length) {
			let empty = document.createElement('div');
			empty.className = 'af-outline-empty';
			empty.textContent = t('outline.empty');
			outline.append(empty);
		}
		for (let p of heads) {
			let named = raw.get(p.id).paragraphStyle.namedStyleType;
			let link = document.createElement('a');
			link.className = 'af-outline-item';
			link.dataset.level = String(named == NamedStyleType.TITLE ? 0 : named - NamedStyleType.HEADING_1 + 1);
			link.textContent = p.text;
			link.href = '#';
			link.addEventListener('click', (e) => {
				e.preventDefault();
				tools.selectRange(p.start, p.start);
			});
			outline.append(link);
		}
	}

	return {
		runByID,
		ids: () => leaves().map(l => l.item.id!),
		toggleOutline,
		element: bar,
		setMode: (m: Mode) => tools.setMode(m, { fromChrome: true }),
	};
}
