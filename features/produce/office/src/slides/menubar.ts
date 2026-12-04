// The slides editor's menu bar: File, Edit, View, Insert, Slide and Tools,
// laid out the way Google Slides lays them out, above Univer's own toolbar.
// It shares the document editor's look (styles.css .af-menubar, .af-menu)
// and its shortcut helpers.
//
// What the deck itself can do runs here (slides.ts ops, Univer's slide
// commands); what needs the app -- files, presenting, PDF, AI -- goes to
// chrome as office:slides-menu { action } (officeSlides.js menu()). Items this
// editor cannot offer are shown disabled with the reason as their tooltip,
// not left out.
//
// Every item has an id; office:call slidesMenu { id } runs one (tests).

import { keyLabel, matchesKey } from '../docs/menubar';

interface Item {
	id?: string;
	label?: string;
	key?: string;
	run?: () => any;
	checked?: () => boolean;
	disabled?: () => boolean;
	note?: string;
	children?: () => Item[];
	sep?: boolean;
}

export interface SlidesMenuAPI {
	apply: (ops: any[]) => any;
	describe: () => any;
	activePage: () => string | null;
	exec: (id: string, params?: any) => any;
	post: (type: string, payload?: any) => void;
	fit: () => any;
	undo: () => boolean;
	newPage: () => any;
	toggleNotes: () => void;
	notesOpen: () => boolean;
}

const ZH: Record<string, string> = {
	'menu.file': '文件', 'menu.edit': '编辑', 'menu.view': '视图', 'menu.insert': '插入', 'menu.slide': '幻灯片', 'menu.tools': '工具',
	'search.placeholder': '搜索菜单（⌥/）', 'search.none': '没有匹配的菜单项',
	'file.new': '新建幻灯片', 'file.import': '导入幻灯片…', 'file.download': '下载', 'file.download.pptx': 'PowerPoint (.pptx)',
	'file.download.pdf': 'PDF 文档 (.pdf)', 'file.open-external': '用 PowerPoint / Keynote 打开', 'file.reveal': '在文件夹中显示',
	'file.page-setup': '页面设置', 'file.print': '打印', 'file.copy': '创建副本', 'file.history': '版本历史',
	'page.169': '宽屏 16:9', 'page.43': '标准 4:3', 'page.1610': '16:10',
	'edit.undo': '撤销', 'edit.redo': '重做', 'edit.cut': '剪切', 'edit.copy': '复制', 'edit.paste': '粘贴',
	'edit.find-replace': '查找和替换', 'edit.delete-slide': '删除幻灯片',
	'view.present': '放映', 'view.present-start': '从头开始放映', 'view.notes': '显示演讲者备注', 'view.fit': '适合窗口',
	'view.fullscreen': '全屏',
	'insert.image': '图片…', 'insert.text': '文本框', 'insert.shape': '形状', 'insert.shape.rect': '矩形', 'insert.shape.ellipse': '椭圆',
	'insert.table': '表格', 'insert.chart': '图表', 'insert.line': '线条', 'insert.video': '视频', 'insert.audio': '音频',
	'insert.link': '链接', 'insert.comment': '评论', 'insert.new-slide': '新幻灯片', 'insert.slide-numbers': '幻灯片编号',
	'slide.new': '新幻灯片', 'slide.duplicate': '复制幻灯片', 'slide.delete': '删除幻灯片', 'slide.skip': '跳过幻灯片',
	'slide.move': '移动幻灯片', 'slide.move.up': '上移', 'slide.move.down': '下移', 'slide.move.start': '移到开头', 'slide.move.end': '移到末尾',
	'slide.background': '更改背景…', 'slide.transition': '切换效果', 'slide.theme': '更改主题…',
	'tools.outline': 'AI 生成大纲→幻灯片', 'tools.report': '从论文生成组会汇报', 'tools.notes': 'AI 演讲者备注',
	'tools.polish': 'AI 润色本页', 'tools.shorten': 'AI 精简本页', 'tools.spelling': '拼写检查',
	'note.univer': '这个编辑器还不支持', 'note.last': '至少要保留一页',
	'find.title': '查找和替换', 'find.find': '查找', 'find.with': '替换为', 'find.case': '区分大小写', 'find.all': '全部替换',
	'find.done': '已替换 {n} 处', 'find.none': '没有找到',
	'bg.title': '更改背景', 'bg.color': '颜色', 'bg.this': '应用于本页', 'bg.all': '应用于全部', 'bg.reset': '重置',
	'dialog.close': '关闭',
};
const EN: Record<string, string> = {
	'menu.file': 'File', 'menu.edit': 'Edit', 'menu.view': 'View', 'menu.insert': 'Insert', 'menu.slide': 'Slide', 'menu.tools': 'Tools',
	'search.placeholder': 'Search the menus (⌥/)', 'search.none': 'No matching menu items',
	'file.new': 'New deck', 'file.import': 'Import slides…', 'file.download': 'Download', 'file.download.pptx': 'PowerPoint (.pptx)',
	'file.download.pdf': 'PDF document (.pdf)', 'file.open-external': 'Open in PowerPoint / Keynote', 'file.reveal': 'Show in folder',
	'file.page-setup': 'Page setup', 'file.print': 'Print', 'file.copy': 'Make a copy', 'file.history': 'Version history',
	'page.169': 'Widescreen 16:9', 'page.43': 'Standard 4:3', 'page.1610': '16:10',
	'edit.undo': 'Undo', 'edit.redo': 'Redo', 'edit.cut': 'Cut', 'edit.copy': 'Copy', 'edit.paste': 'Paste',
	'edit.find-replace': 'Find and replace', 'edit.delete-slide': 'Delete slide',
	'view.present': 'Present', 'view.present-start': 'Present from the beginning', 'view.notes': 'Show speaker notes',
	'view.fit': 'Fit to window', 'view.fullscreen': 'Full screen',
	'insert.image': 'Image…', 'insert.text': 'Text box', 'insert.shape': 'Shape', 'insert.shape.rect': 'Rectangle', 'insert.shape.ellipse': 'Ellipse',
	'insert.table': 'Table', 'insert.chart': 'Chart', 'insert.line': 'Line', 'insert.video': 'Video', 'insert.audio': 'Audio',
	'insert.link': 'Link', 'insert.comment': 'Comment', 'insert.new-slide': 'New slide', 'insert.slide-numbers': 'Slide numbers',
	'slide.new': 'New slide', 'slide.duplicate': 'Duplicate slide', 'slide.delete': 'Delete slide', 'slide.skip': 'Skip slide',
	'slide.move': 'Move slide', 'slide.move.up': 'Up', 'slide.move.down': 'Down', 'slide.move.start': 'To beginning', 'slide.move.end': 'To end',
	'slide.background': 'Change background…', 'slide.transition': 'Transition', 'slide.theme': 'Change theme…',
	'tools.outline': 'AI outline → slides', 'tools.report': 'Group meeting from papers', 'tools.notes': 'AI speaker notes',
	'tools.polish': 'AI polish this slide', 'tools.shorten': 'AI shorten this slide', 'tools.spelling': 'Spelling',
	'note.univer': 'Not available in this editor yet', 'note.last': 'A deck keeps at least one slide',
	'find.title': 'Find and replace', 'find.find': 'Find', 'find.with': 'Replace with', 'find.case': 'Match case', 'find.all': 'Replace all',
	'find.done': 'Replaced {n}', 'find.none': 'Not found',
	'bg.title': 'Change background', 'bg.color': 'Colour', 'bg.this': 'This slide', 'bg.all': 'All slides', 'bg.reset': 'Reset',
	'dialog.close': 'Close',
};

function t(key: string, args: Record<string, string | number> = {}) {
	let table = /^zh/i.test(document.documentElement.lang || '') ? ZH : EN;
	return (table[key] ?? EN[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(args[name] ?? ''));
}

export function createSlidesMenubar(api: SlidesMenuAPI) {
	let open: { panels: HTMLElement[]; title?: HTMLElement } | null = null;
	let app = (action: string, extra: any = {}) => () => api.post('office:slides-menu', { action, ...extra });
	let pages = () => api.describe()?.pages || [];
	let active = () => api.activePage();
	let index = () => pages().findIndex((p: any) => p.id == active());
	let unsupported = (id: string, label: string): Item => ({ id, label, disabled: () => true, note: t('note.univer') });
	let move = (to: () => number) => () => api.apply([{ op: 'movePage', pageId: active(), to: to() }]);
	let newSlide = () => api.apply([{ op: 'addPage', page: api.newPage(), afterId: active() }]);

	let menus: { id: string; label: string; items: () => Item[] }[] = [
		{
			id: 'file',
			label: t('menu.file'),
			items: () => [
				{ id: 'new-deck', label: t('file.new'), run: app('new-deck') },
				{ id: 'import', label: t('file.import'), run: app('import') },
				unsupported('copy', t('file.copy')),
				{ sep: true },
				{ id: 'download', label: t('file.download'), children: () => [
					{ id: 'download-pptx', label: t('file.download.pptx'), run: app('download-pptx') },
					{ id: 'download-pdf', label: t('file.download.pdf'), run: app('pdf') },
				] },
				{ id: 'open-external', label: t('file.open-external'), run: app('open-external') },
				{ id: 'reveal', label: t('file.reveal'), run: app('reveal') },
				{ sep: true },
				unsupported('history', t('file.history')),
				{ sep: true },
				{ id: 'page-setup', label: t('file.page-setup'), children: () => {
					let size = api.describe()?.pageSize || { width: 960, height: 540 };
					let ratio = size.width / size.height;
					return [
						['169', 960, 540],
						['43', 720, 540],
						['1610', 864, 540],
					].map(([k, w, h]) => ({
						id: 'page-' + k,
						label: t('page.' + k),
						checked: () => Math.abs(ratio - (w as number) / (h as number)) < 0.01,
						run: () => api.apply([{ op: 'pageSize', width: w, height: h }]),
					}));
				} },
				{ id: 'print', label: t('file.print'), key: 'Mod+p', run: app('print') },
			],
		},
		{
			id: 'edit',
			label: t('menu.edit'),
			items: () => [
				{ id: 'undo', label: t('edit.undo'), key: 'Mod+z', run: () => api.undo() || api.exec('univer.command.undo') },
				{ id: 'redo', label: t('edit.redo'), key: 'Mod+Shift+z', run: () => api.exec('univer.command.redo') },
				{ sep: true },
				unsupported('cut', t('edit.cut')),
				unsupported('copy-element', t('edit.copy')),
				unsupported('paste', t('edit.paste')),
				{ sep: true },
				{ id: 'delete-slide', label: t('edit.delete-slide'), disabled: () => pages().length <= 1, note: t('note.last'),
					run: () => api.apply([{ op: 'deletePage', pageId: active() }]) },
				{ sep: true },
				{ id: 'find-replace', label: t('edit.find-replace'), key: 'Mod+Shift+h', run: () => findDialog() },
			],
		},
		{
			id: 'view',
			label: t('menu.view'),
			items: () => [
				{ id: 'present', label: t('view.present'), key: 'Mod+Enter', run: app('present') },
				{ id: 'present-start', label: t('view.present-start'), run: app('present', { fromStart: true }) },
				{ sep: true },
				{ id: 'notes', label: t('view.notes'), checked: () => api.notesOpen(), run: () => api.toggleNotes() },
				{ id: 'fit', label: t('view.fit'), run: () => api.fit() },
				{ id: 'fullscreen', label: t('view.fullscreen'), run: app('fullscreen') },
			],
		},
		{
			id: 'insert',
			label: t('menu.insert'),
			items: () => [
				{ id: 'image', label: t('insert.image'), run: () => api.exec('slide.command.insert-float-image') },
				{ id: 'text', label: t('insert.text'), run: () => api.exec('slide.command.add-text') },
				{ id: 'shape', label: t('insert.shape'), children: () => [
					{ id: 'shape-rect', label: t('insert.shape.rect'), run: () => api.exec('slide.command.insert-float-shape.rectangle') },
					{ id: 'shape-ellipse', label: t('insert.shape.ellipse'), run: () => api.exec('slide.command.insert-float-shape.ellipse') },
				] },
				unsupported('table', t('insert.table')),
				unsupported('chart', t('insert.chart')),
				unsupported('line', t('insert.line')),
				{ sep: true },
				unsupported('video', t('insert.video')),
				unsupported('audio', t('insert.audio')),
				{ sep: true },
				unsupported('link', t('insert.link')),
				unsupported('comment', t('insert.comment')),
				{ sep: true },
				{ id: 'new-slide', label: t('insert.new-slide'), key: 'Mod+m', run: newSlide },
				{ id: 'slide-numbers', label: t('insert.slide-numbers'), run: () => api.apply([{ op: 'slideNumbers' }]) },
			],
		},
		{
			id: 'slide',
			label: t('menu.slide'),
			items: () => [
				{ id: 'slide-new', label: t('slide.new'), key: 'Mod+m', run: newSlide },
				{ id: 'slide-duplicate', label: t('slide.duplicate'), key: 'Mod+d', run: () => api.apply([{ op: 'duplicatePage', pageId: active() }]) },
				{ id: 'slide-delete', label: t('slide.delete'), disabled: () => pages().length <= 1, note: t('note.last'),
					run: () => api.apply([{ op: 'deletePage', pageId: active() }]) },
				unsupported('slide-skip', t('slide.skip')),
				{ id: 'slide-move', label: t('slide.move'), children: () => [
					{ id: 'move-up', label: t('slide.move.up'), disabled: () => index() <= 0, run: move(() => index() - 1) },
					{ id: 'move-down', label: t('slide.move.down'), disabled: () => index() >= pages().length - 1, run: move(() => index() + 1) },
					{ id: 'move-start', label: t('slide.move.start'), disabled: () => index() <= 0, run: move(() => 0) },
					{ id: 'move-end', label: t('slide.move.end'), disabled: () => index() >= pages().length - 1, run: move(() => pages().length - 1) },
				] },
				{ sep: true },
				{ id: 'background', label: t('slide.background'), run: () => backgroundDialog() },
				unsupported('transition', t('slide.transition')),
				{ sep: true },
				{ id: 'theme', label: t('slide.theme'), run: app('ai', { ai: 'theme' }) },
			],
		},
		{
			id: 'tools',
			label: t('menu.tools'),
			items: () => [
				{ id: 'ai-outline', label: t('tools.outline'), run: app('ai', { ai: 'outline' }) },
				{ id: 'ai-report', label: t('tools.report'), run: app('ai', { ai: 'report' }) },
				{ id: 'ai-notes', label: t('tools.notes'), run: app('ai', { ai: 'notes' }) },
				{ sep: true },
				{ id: 'ai-polish', label: t('tools.polish'), run: app('ai', { ai: 'polish' }) },
				{ id: 'ai-shorten', label: t('tools.shorten'), run: app('ai', { ai: 'shorten' }) },
				{ sep: true },
				unsupported('spelling', t('tools.spelling')),
			],
		},
	];

	// -- Running --

	function leaves(items: Item[] = [], path: string[] = []): { item: Item; path: string[] }[] {
		let out: { item: Item; path: string[] }[] = [];
		let walk = (list: Item[], trail: string[]) => {
			for (let item of list) {
				if (item.sep) continue;
				if (item.children) walk(item.children(), [...trail, item.label || '']);
				else out.push({ item, path: trail });
			}
		};
		if (items.length) walk(items, path);
		else for (let menu of menus) walk(menu.items(), [menu.label]);
		return out;
	}

	let isDisabled = (item: Item) => !!item.disabled?.();

	async function run(item: Item) {
		closeMenus();
		if (isDisabled(item) || !item.run) {
			return false;
		}
		try {
			return await item.run();
		}
		catch (e: any) {
			api.post('office:error', { message: 'slides menu: ' + (e?.message || e) });
			return false;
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
	bar.className = 'af-menubar af-slides-menubar';
	bar.setAttribute('role', 'menubar');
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
			if (open?.title && open.title !== button) {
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
		e.stopPropagation();
		if (e.key == 'Escape') {
			search.value = '';
			search.blur();
			closeMenus();
		}
		else if (e.key == 'Enter') {
			(open?.panels[0]?.querySelector('.af-menu-item:not([aria-disabled="true"])') as HTMLElement | null)?.click();
			search.value = '';
			search.blur();
		}
	});
	bar.append(search);
	document.body.prepend(bar);
	document.documentElement.classList.add('af-has-menubar');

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
					open?.panels.push(panelFor(item.children!(), box.right - 2, box.top - 4, depth + 1));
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
		panel.style.left = Math.max(4, Math.min(x, window.innerWidth - panel.offsetWidth - 4)) + 'px';
		panel.style.top = Math.max(4, Math.min(y, window.innerHeight - panel.offsetHeight - 4)) + 'px';
		return panel;
	}

	function openMenu(title: HTMLElement, items: Item[]) {
		closeMenus();
		let box = title.getBoundingClientRect();
		open = { panels: [], title };
		title.classList.add('open');
		open.panels.push(panelFor(items, box.left, box.bottom + 2, 0));
	}

	function showSearch() {
		let q = search.value.trim().toLowerCase();
		closeMenus();
		if (!q) {
			return;
		}
		let found = leaves().filter(({ item, path }) => (item.label + ' ' + path.join(' ')).toLowerCase().includes(q)).slice(0, 14);
		let box = search.getBoundingClientRect();
		open = { panels: [] };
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

	// -- Shortcuts --

	let shortcuts: [string, () => any][] = [
		['Mod+m', () => runByID('slide-new')],
		['Mod+d', () => runByID('slide-duplicate')],
		['Mod+Enter', () => runByID('present')],
		['Mod+Shift+h', () => runByID('find-replace')],
		['Mod+p', () => runByID('print')],
		['Alt+/', () => search.focus()],
	];
	window.addEventListener('keydown', (e) => {
		if (e.isComposing || e.keyCode == 229) {
			return;
		}
		// The notes pane and dialogs keep their keys
		if ((e.target as HTMLElement)?.closest?.('textarea, input, .af-dialog')) {
			return;
		}
		for (let [spec, fn] of shortcuts) {
			if (matchesKey(e, spec)) {
				e.preventDefault();
				e.stopPropagation();
				Promise.resolve(fn()).catch(err => api.post('office:error', { message: 'slides menu: ' + (err?.message || err) }));
				return;
			}
		}
		if (e.key == 'Escape' && open) {
			closeMenus();
		}
	}, true);

	// -- Dialogs --

	function dialog(title: string, build: (box: HTMLElement, close: () => void) => void) {
		document.querySelector('.af-dialog.af-slides-dialog')?.remove();
		let box = document.createElement('div');
		box.className = 'af-dialog af-slides-dialog';
		box.setAttribute('role', 'dialog');
		let head = document.createElement('div');
		head.className = 'af-dialog-head';
		let h = document.createElement('span');
		h.textContent = title;
		let x = document.createElement('button');
		x.className = 'af-dialog-x';
		x.textContent = '×';
		x.title = t('dialog.close');
		let close = () => box.remove();
		x.addEventListener('click', close);
		head.append(h, x);
		box.append(head);
		box.addEventListener('keydown', (e) => {
			e.stopPropagation();
			if (e.key == 'Escape') {
				e.preventDefault();
				close();
			}
		});
		build(box, close);
		document.body.append(box);
		(box.querySelector('input') as HTMLElement | null)?.focus();
		return box;
	}

	function row(label: string, input: HTMLElement) {
		let l = document.createElement('label');
		l.className = 'af-dialog-row';
		let span = document.createElement('span');
		span.textContent = label;
		l.append(span, input);
		return l;
	}

	function button(label: string, onClick: () => void, primary = false) {
		let b = document.createElement('button');
		b.className = 'af-dialog-btn' + (primary ? ' primary' : '');
		b.textContent = label;
		b.addEventListener('click', onClick);
		return b;
	}

	function findDialog() {
		return dialog(t('find.title'), (box) => {
			let find = document.createElement('input');
			let replacement = document.createElement('input');
			let matchCase = document.createElement('input');
			matchCase.type = 'checkbox';
			let status = document.createElement('div');
			status.className = 'af-dialog-status';
			let all = button(t('find.all'), async () => {
				let result = await api.apply([{ op: 'replace', find: find.value, with: replacement.value, matchCase: matchCase.checked }]);
				status.textContent = result?.ok ? t('find.done', { n: result.replaced }) : t('find.none');
			}, true);
			let buttons = document.createElement('div');
			buttons.className = 'af-dialog-buttons';
			buttons.append(all);
			box.append(row(t('find.find'), find), row(t('find.with'), replacement), row(t('find.case'), matchCase), status, buttons);
		});
	}

	function backgroundDialog() {
		return dialog(t('bg.title'), (box, close) => {
			let page = pages().find((p: any) => p.id == active());
			let color = document.createElement('input');
			color.type = 'color';
			color.value = /^#[0-9a-f]{6}$/i.test(page?.background || '') ? page.background : '#ffffff';
			let buttons = document.createElement('div');
			buttons.className = 'af-dialog-buttons';
			buttons.append(
				button(t('bg.this'), () => {
					api.apply([{ op: 'background', pageId: active(), color: color.value }]);
					close();
				}, true),
				button(t('bg.all'), () => {
					api.apply([{ op: 'background', color: color.value }]);
					close();
				}),
				button(t('bg.reset'), () => {
					api.apply([{ op: 'background', pageId: active(), color: '#ffffff' }]);
					close();
				}),
			);
			box.append(row(t('bg.color'), color), buttons);
		});
	}

	return {
		runByID,
		items: () => leaves().map(({ item, path }) => ({ id: item.id, label: item.label, path, disabled: isDisabled(item) })),
	};
}
