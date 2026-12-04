// 大纲 / Outline: the note's headings in a panel beside it.
//
// Off until asked for (the toggle at the note's top right, or "/" then
// 大纲 / Outline). A click scrolls to the heading; the heading being read is
// marked as the note scrolls; the list follows every edit.
//
// The engine has an outline fragment of its own, but it is built for the
// upstream app's editor container (page and edgeless modes, note cards,
// preview settings) rather than this host's bare page editor. What a note
// needs is small enough to own: the headings, in order, and where they are.
//
// The pure half (outlineOf, activeHeading, outlineWords) takes plain data so
// it can be tested without the engine.

export interface OutlineBlock {
	id: string;
	flavour: string;
	type?: string;
	text?: string;
	children?: OutlineBlock[];
}

export interface OutlineEntry {
	id: string;
	level: number;
	text: string;
}

/**
 * The headings of a block tree, in document order. An empty heading is left
 * out: it has nothing to show and nothing to tell apart from its neighbours.
 */
export function outlineOf(root: OutlineBlock | null | undefined): OutlineEntry[] {
	let out: OutlineEntry[] = [];
	let walk = (block: OutlineBlock) => {
		let m = block.flavour === 'affine:paragraph' && /^h([1-6])$/.exec(block.type || '');
		if (m) {
			let text = (block.text || '').replace(/\s+/g, ' ').trim();
			if (text) {
				out.push({ id: block.id, level: Number(m[1]), text });
			}
		}
		for (let child of block.children || []) {
			walk(child);
		}
	};
	if (root) {
		walk(root);
	}
	return out;
}

/**
 * Which heading is being read: the last one whose top has scrolled to (or
 * past) the reading line; the first before any has.
 *
 * @param tops - each heading's top, relative to the scroll viewport, in order
 * @param line - how far below the viewport's top the reading line sits
 * @return the index into tops, or -1 for none
 */
export function activeHeading(tops: number[], line = 48): number {
	if (!tops.length) {
		return -1;
	}
	let active = 0;
	tops.forEach((top, i) => {
		if (top <= line) {
			active = i;
		}
	});
	return active;
}

export function outlineWords(zh: boolean) {
	return zh
		? {
			title: '大纲',
			toggle: '显示 / 隐藏大纲',
			empty: '还没有标题。输入 / 选「一级标题」至「三级标题」，大纲会列在这里。',
			slashName: '大纲',
			slashDescription: '在笔记旁显示标题大纲，点击跳转。',
		}
		: {
			title: 'Outline',
			toggle: 'Show / hide outline',
			empty: "No headings yet. Type '/' and pick Heading 1-3; they will be listed here.",
			slashName: 'Outline',
			slashDescription: "Show the note's headings beside it; click one to jump there.",
		};
}

/** The store's blocks as OutlineBlocks. */
export function blocksOf(model: any): OutlineBlock | null {
	if (!model) {
		return null;
	}
	return {
		id: model.id,
		flavour: model.flavour,
		type: model.props?.type,
		text: model.props?.text?.toString?.() ?? '',
		children: (model.children || []).map(blocksOf).filter(Boolean) as OutlineBlock[],
	};
}

export interface OutlineController {
	readonly open: boolean;
	toggle(force?: boolean): void;
	refresh(): void;
}

/**
 * The panel and its toggle, in the host's viewport.
 *
 * @param getRoot - the store's root model, now (the note can be swapped)
 * @param getScroller - the element the note scrolls in
 */
export function mountOutline({ viewport, getRoot, getScroller, zh }: {
	viewport: HTMLElement;
	getRoot: () => any;
	getScroller: () => HTMLElement | null;
	zh: boolean;
}): OutlineController {
	let words = outlineWords(zh);
	let doc = viewport.ownerDocument;

	let button = doc.createElement('button');
	button.id = 'outline-toggle';
	button.type = 'button';
	button.title = words.toggle;
	button.setAttribute('aria-label', words.toggle);
	button.setAttribute('aria-pressed', 'false');
	button.textContent = '☰';

	let panel = doc.createElement('nav');
	panel.id = 'outline';
	panel.hidden = true;
	panel.setAttribute('aria-label', words.title);
	let heading = doc.createElement('div');
	heading.className = 'outline-title';
	heading.textContent = words.title;
	let list = doc.createElement('ol');
	list.className = 'outline-list';
	let empty = doc.createElement('p');
	empty.className = 'outline-empty';
	empty.textContent = words.empty;
	panel.append(heading, list, empty);
	viewport.append(button, panel);

	let entries: OutlineEntry[] = [];
	let refreshTimer: any = null;

	let blockElement = (id: string) => getScroller()
		?.querySelector(`[data-block-id="${CSS.escape(id)}"]`) as HTMLElement | null;

	let markActive = () => {
		if (panel.hidden) {
			return;
		}
		let scroller = getScroller();
		let top = scroller ? scroller.getBoundingClientRect().top : 0;
		let tops = entries.map(e => {
			let el = blockElement(e.id);
			return el ? el.getBoundingClientRect().top - top : Infinity;
		});
		let active = activeHeading(tops);
		list.querySelectorAll('li').forEach((li, i) => {
			li.classList.toggle('is-active', i === active);
		});
	};

	let render = () => {
		entries = outlineOf(blocksOf(getRoot()));
		let minLevel = Math.min(...entries.map(e => e.level));
		list.replaceChildren(...entries.map((entry) => {
			let li = doc.createElement('li');
			li.dataset.blockId = entry.id;
			li.dataset.level = String(entry.level);
			// Indented from the note's own top level: a note that starts at
			// 标题 2 is not pushed in a step for nothing
			li.style.setProperty('--outline-indent', String(entry.level - minLevel));
			let link = doc.createElement('button');
			link.type = 'button';
			link.textContent = entry.text;
			link.title = entry.text;
			link.addEventListener('click', () => {
				let el = blockElement(entry.id);
				if (el) {
					el.scrollIntoView({ block: 'start', behavior: 'smooth' });
					el.classList.add('outline-target');
					setTimeout(() => el.classList.remove('outline-target'), 1200);
				}
			});
			li.append(link);
			return li;
		}));
		empty.hidden = entries.length > 0;
		markActive();
	};

	let controller: OutlineController = {
		get open() {
			return !panel.hidden;
		},
		toggle(force?: boolean) {
			let open = force ?? panel.hidden;
			panel.hidden = !open;
			button.setAttribute('aria-pressed', String(open));
			viewport.classList.toggle('has-outline', open);
			if (open) {
				render();
			}
		},
		refresh() {
			// Closed, it costs nothing; open, at most every 150ms while typing
			if (panel.hidden) {
				return;
			}
			clearTimeout(refreshTimer);
			refreshTimer = setTimeout(render, 150);
		},
	};

	button.addEventListener('click', () => controller.toggle());
	// Capture: the scroller is replaced when a note is swapped in
	doc.addEventListener('scroll', markActive, true);
	return controller;
}
