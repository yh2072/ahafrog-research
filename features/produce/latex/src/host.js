// LaTeX host: file tree, CodeMirror editor, pdf.js preview, issues, and the
// AI review panel. Runs at resource://zotero/latex/index.html?instanceID=N,
// driven by chrome (xpcom/latex/latex.js) over postMessage on this window:
// host -> chrome messages carry from:'host', chrome -> host from:'chrome'.
//
// Human in the loop: AI text never goes into the editor by itself. Each
// proposal is split into hunks the user accepts or rejects one by one; only
// an accept changes the buffer, and only the buffer's normal save changes the
// file. Accepts are ordinary editor transactions, so Cmd-Z undoes them.

import { EditorState, StateEffect, Annotation, RangeSetBuilder } from '@codemirror/state';
import {
	EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter,
	drawSelection, Decoration, ViewPlugin,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo } from '@codemirror/commands';
import {
	StreamLanguage, syntaxHighlighting, HighlightStyle, bracketMatching, indentOnInput,
} from '@codemirror/language';
import { stex } from '@codemirror/legacy-modes/mode/stex';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { tags } from '@lezer/highlight';
import { diffLines, diffWordsWithSpace } from 'diff';

const PDFJS = 'resource://zotero/reader/pdf/build/pdf.mjs';
const PDFJS_WORKER = 'resource://zotero/reader/pdf/build/pdf.worker.mjs';
const SAVE_DELAY = 700;
const AUTO_COMPILE_DELAY = 1500;

let instanceID = new URLSearchParams(location.search).get('instanceID');
let S = {
	strings: {},
	mode: null,
	tree: [],
	current: null,
	states: new Map(),
	saved: new Map(),
	bib: [],
	settings: { autoCompile: true, engine: 'pdflatex' },
	engines: [],
	issues: [],
	proposals: [],
	pdf: null,
	zoom: 1,
	compiling: false,
	compileAgain: false,
	texFound: true,
};
let view = null;
let saveTimer = null;
let compileTimer = null;
let nextToken = 1;
let pending = new Map();
let nextProposalID = 1;

const ours = Annotation.define();
const refresh = StateEffect.define();

// -- Messaging ---------------------------------------------------------------

function post(type, payload = {}) {
	window.postMessage({ type, from: 'host', instanceID, ...payload }, '*');
}

function call(method, args = {}) {
	let token = nextToken++;
	return new Promise((resolve, reject) => {
		pending.set(token, { resolve, reject });
		post('latex:call', { token, method, args });
	});
}

window.addEventListener('message', (e) => {
	let data = e.data;
	if (!data || data.from != 'chrome' || String(data.instanceID) !== String(instanceID)) {
		return;
	}
	switch (data.type) {
		case 'latex:init':
			init(data);
			break;
		case 'latex:reply': {
			let p = pending.get(data.token);
			if (p) {
				pending.delete(data.token);
				if (data.error) {
					p.reject(new Error(data.error));
				}
				else {
					p.resolve(data.result);
				}
			}
			break;
		}
		case 'latex:compiling':
			setCompiling(true);
			break;
		case 'latex:compiled':
			onCompiled(data);
			break;
		case 'latex:bib':
			S.bib = data.entries || [];
			if (data.changed) {
				flash(t('refs-updated') + ` · ${S.bib.length}`);
			}
			break;
		case 'latex:flush':
			saveNow().finally(() => post('latex:flushed'));
			break;
	}
});

function t(id) {
	return S.strings[id] || id;
}

// -- DOM helpers -------------------------------------------------------------

function el(tag, attrs = {}, ...children) {
	let node = document.createElement(tag);
	for (let [k, v] of Object.entries(attrs)) {
		if (v === undefined || v === null || v === false) {
			continue;
		}
		if (k == 'class') {
			node.className = v;
		}
		else if (k == 'text') {
			node.textContent = v;
		}
		else if (k.startsWith('on')) {
			node.addEventListener(k.slice(2), v);
		}
		else if (k == 'dataset') {
			Object.assign(node.dataset, v);
		}
		else {
			node.setAttribute(k, v === true ? '' : v);
		}
	}
	for (let child of children.flat()) {
		if (child !== null && child !== undefined && child !== false) {
			node.append(child);
		}
	}
	return node;
}

function $(sel, root = document) {
	return root.querySelector(sel);
}

let flashTimer;
function flash(text, kind = '') {
	let box = $('#flash');
	if (!box) {
		return;
	}
	box.textContent = text;
	box.dataset.kind = kind;
	box.hidden = false;
	clearTimeout(flashTimer);
	flashTimer = setTimeout(() => {
		box.hidden = true;
	}, 3200);
}

// -- The frog ----------------------------------------------------------------
//
// The app's mascot (ui/mascot/mascot.js) lives in chrome; a resource:// page
// cannot load chrome://zotero/skin, so the build copies the same sprite strips
// to mascot/ and this draws them the same way: one 64 x 80 frame at a time.

const FROG_FRAMES = { idle: 120, aha: 138, excited: 50, happy: 40, crying: 60, sad: 120, walk_right: 20 };

function frog(mood, options = {}) {
	let node = el('div', { class: 'frog', 'aria-hidden': 'true' });
	setFrog(node, mood, options);
	return node;
}

function setFrog(node, mood, { scale = 1, once = false, then = null } = {}) {
	let frames = FROG_FRAMES[mood] || FROG_FRAMES.idle;
	node.dataset.mood = mood;
	node.style.width = 64 * scale + 'px';
	node.style.height = 80 * scale + 'px';
	node.style.setProperty('--frog-sheet', `url("mascot/${mood}.png")`);
	node.style.setProperty('--frog-frames', frames);
	node.style.setProperty('--frog-strip', `${-frames * 64 * scale}px`);
	node.style.setProperty('--frog-duration', `${frames / 30}s`);
	node.style.setProperty('--frog-iterations', once ? '1' : 'infinite');
	node.classList.remove('play');
	void node.offsetWidth;
	node.classList.add('play');
	if (once && then) {
		node.addEventListener('animationend', () => setFrog(node, then, { scale }), { once: true });
	}
}

// -- Init --------------------------------------------------------------------

function init(data) {
	S.strings = data.strings || {};
	S.texFound = data.texFound;
	S.mode = data.mode;
	let app = $('#app');
	app.className = '';
	app.replaceChildren();
	document.documentElement.lang = S.strings.locale || 'en-US';
	if (data.mode == 'gallery') {
		renderGallery(app, data);
		return;
	}
	S.settings = data.settings;
	S.aiReady = data.aiReady !== false;
	S.engines = data.engines || [];
	S.tree = data.tree || [];
	S.bib = data.bib || [];
	S.states.clear();
	S.saved.clear();
	S.proposals = [];
	renderEditor(app);
	openText(data.main, data.mainText);
	renderTree();
	if (data.pdf) {
		showPDF(data.pdf);
	}
	if (!S.texFound) {
		showIssues([{ type: 'error', file: null, line: null, message: t('no-tex') }]);
	}
}

// -- Gallery -----------------------------------------------------------------

function renderGallery(app, data) {
	let { latex, word } = data.templates;
	let selected = null;
	let name = el('input', { type: 'text', id: 'paper-name', value: data.defaultTitle || '', 'aria-label': t('gallery-name') });
	let create = el('button', { class: 'btn primary', id: 'gallery-create', disabled: true, text: t('gallery-create') });
	let shown = latex.filter(tp => tp.available);
	let hidden = latex.length - shown.length;
	let card = (tp, kind) => {
		let thumb = kind == 'latex' ? `templates/${tp.id}/thumb.png` : `templates/word/${tp.id}.png`;
		let node = el('button', {
			class: 'tpl-card', type: 'button', dataset: { id: tp.id, kind },
			'aria-pressed': 'false',
		},
		el('div', { class: 'tpl-thumb' }, el('img', { src: thumb, alt: '', loading: 'lazy' })),
		el('div', { class: 'tpl-meta' },
			el('div', { class: 'tpl-publisher', text: tp.publisher }),
			el('div', { class: 'tpl-name', text: tp.name }),
			el('div', { class: 'tpl-desc', text: S.strings['tpl-' + tp.id] || '' }),
			el('div', { class: 'tpl-chips' },
				kind == 'latex' ? el('span', { class: 'chip', text: tp.engine }) : el('span', { class: 'chip', text: '.docx' }),
				// The venue publishes its own style file and we do not ship
				// it: the card says where it comes from
				tp.fetch ? el('span', { class: 'chip soft', text: '↓ ' + tp.fetch.venue }) : null,
				tp.license ? el('span', { class: 'chip soft', text: t('gallery-license') + ' ' + tp.license }) : null)));
		node.addEventListener('click', () => {
			for (let other of app.querySelectorAll('.tpl-card')) {
				other.setAttribute('aria-pressed', 'false');
			}
			node.setAttribute('aria-pressed', 'true');
			selected = { id: tp.id, kind, tp };
			create.disabled = false;
			create.textContent = kind == 'word' ? t('gallery-create-word')
				: tp.fetch ? t('gallery-create-fetch') : t('gallery-create');
			official.hidden = !tp.official;
			ownStyle.hidden = !tp.fetch;
		});
		node.addEventListener('dblclick', () => create.click());
		return node;
	};
	let official = el('button', { class: 'btn bare', hidden: true, text: t('gallery-official') + ' ↗',
		onclick: () => selected?.tp.official && call('launch', { url: selected.tp.official }) });
	async function createWith(styles) {
		if (!selected) {
			return;
		}
		create.disabled = true;
		ownStyle.disabled = true;
		try {
			if (selected.kind == 'word') {
				await call('createWord', { id: selected.id, title: name.value });
			}
			else if (await call('createFromTemplate',
				{ id: selected.id, title: name.value, ...(styles ? { styles } : {}) })) {
				// The tab is the editor now: leave the buttons as they are
				return;
			}
		}
		catch (e) {
			flash(String(e.message || e), 'error');
		}
		create.disabled = false;
		ownStyle.disabled = false;
	}
	// A venue style file is not ours to ship, so a conference template either
	// downloads it from the venue or takes the copy the user already has
	let ownStyle = el('button', { class: 'btn', id: 'gallery-own-style', hidden: true,
		text: t('gallery-own-style'), onclick: () => createWith('pick') });
	// An existing project, zipped or as its files: no template to pick
	let upload = el('button', { class: 'btn', id: 'gallery-upload', text: t('gallery-upload'), onclick: async () => {
		upload.disabled = true;
		try {
			// The name field starts filled in; only what was typed names the
			// folder, otherwise the upload does
			let title = name.value == (data.defaultTitle || '') ? '' : name.value;
			if (await call('createFromUpload', { title })) {
				return;
			}
		}
		catch (e) {
			flash(String(e.message || e), 'error');
		}
		upload.disabled = false;
	} });
	create.addEventListener('click', () => createWith(selected?.tp.fetch ? 'fetch' : null));
	app.append(el('div', { class: 'gallery' },
		el('header', { class: 'gallery-head' },
			el('div', {},
				el('h1', { text: t('gallery-title') }),
				el('p', { class: 'sub', text: t('gallery-sub') + (data.project ? ` · ${data.project}` : '') })),
			el('div', { class: 'gallery-actions' },
				el('label', { class: 'field' }, el('span', { text: t('gallery-name') }), name),
				official, upload, ownStyle, create)),
		!data.texFound ? el('div', { class: 'banner warn', text: t('no-tex') }) : null,
		el('h2', { text: t('gallery-latex') }),
		shown.some(tp => tp.fetch) ? el('p', { class: 'note', text: t('gallery-venue-note') }) : null,
		shown.length
			? el('div', { class: 'tpl-grid', id: 'latex-grid' }, shown.map(tp => card(tp, 'latex')))
			: el('div', { class: 'frog-empty', id: 'latex-grid' }, frog('idle'), el('p', { text: t('no-tex') })),
		hidden ? el('p', { class: 'note', text: t('gallery-hidden') + ` (${hidden})` }) : null,
		el('h2', { text: t('gallery-word') }),
		el('p', { class: 'note', text: t('gallery-word-note') }),
		el('div', { class: 'tpl-grid', id: 'word-grid' }, word.map(tp => card(tp, 'word'))),
		el('div', { id: 'flash', hidden: true })));
}

// -- Editor layout -----------------------------------------------------------

function renderEditor(app) {
	let engine = el('select', { id: 'engine', 'aria-label': t('engine'), title: t('engine') },
		(S.engines.length ? S.engines : [S.settings.engine]).map(e => el('option', { value: e, text: e, selected: e == S.settings.engine })));
	engine.addEventListener('change', async () => {
		S.settings = await call('settings', { autoCompile: S.settings.autoCompile, engine: engine.value });
		compile();
	});
	let auto = el('input', { type: 'checkbox', id: 'auto', checked: S.settings.autoCompile });
	auto.addEventListener('change', async () => {
		S.settings = await call('settings', { autoCompile: auto.checked, autoFix: S.settings.autoFix });
	});
	let autoFixBox = el('input', { type: 'checkbox', id: 'auto-fix', checked: S.settings.autoFix !== false });
	autoFixBox.addEventListener('change', async () => {
		S.settings = await call('settings', { autoCompile: S.settings.autoCompile, autoFix: autoFixBox.checked });
	});
	let aiMenu = el('div', { class: 'menu', id: 'ai-menu', hidden: true, role: 'menu' },
		['improve', 'paraphrase', 'shorten', 'translate-en', 'translate-zh', 'caption'].map(kind =>
			el('button', { type: 'button', role: 'menuitem', dataset: { kind }, text: t('ai-' + kind),
				onclick: () => {
					closeMenus();
					runAI(kind);
				} })),
		el('div', { class: 'menu-sep' }),
		el('div', { class: 'menu-instruct' },
			el('div', { class: 'menu-label', text: t('ai-instruct') }),
			el('textarea', { id: 'ai-instruction', rows: 2, placeholder: t('ai-instruction-placeholder') }),
			el('button', { type: 'button', class: 'btn primary small', text: t('ai-go'), onclick: () => {
				let instruction = $('#ai-instruction').value.trim();
				if (instruction) {
					closeMenus();
					runAI('instruct', { instruction });
				}
			} })));
	app.append(
		el('header', { id: 'toolbar' },
			el('button', { class: 'btn primary', id: 'compile', title: '⌘S / ⌘↵', onclick: () => compile(true) },
				el('span', { class: 'ico', text: '▶' }), el('span', { class: 'label', text: t('compile') })),
			el('label', { class: 'toggle', title: t('auto') }, auto, el('span', { text: t('auto') })),
			el('label', { class: 'toggle', title: t('auto-fix-title') }, autoFixBox,
				el('span', { text: t('auto-fix') })),
			engine,
			el('span', { class: 'sep' }),
			el('button', { class: 'btn', id: 'cite-btn', onclick: () => openCitePicker() }, el('span', { class: 'ico', text: '❝' }), el('span', { text: t('cite') })),
			el('button', { class: 'btn bare', id: 'refresh-refs', title: t('refresh-refs'), onclick: async () => {
				let r = await call('refreshBib');
				S.bib = r.entries;
				flash(t('refs-updated') + ` · ${S.bib.length}`);
			} }, el('span', { text: '↻ ' + t('refresh-refs') })),
			el('span', { class: 'sep' }),
			el('div', { class: 'menu-wrap' },
				el('button', { class: 'btn ai', id: 'ai-btn', 'aria-haspopup': 'menu', onclick: (e) => {
					e.stopPropagation();
					let menu = $('#ai-menu');
					let open = menu.hidden;
					closeMenus();
					menu.hidden = !open;
				} }, el('span', { class: 'ico', text: '✦' }), el('span', { text: t('ai-menu') }), el('span', { class: 'caret', text: '▾' })),
				aiMenu),
			el('span', { class: 'grow' }),
			el('span', { id: 'save-state', class: 'muted' })),
		el('main', { id: 'workspace' },
			el('aside', { id: 'files' },
				el('div', { class: 'pane-head' },
					el('span', { text: t('files') }),
					el('span', { class: 'grow' }),
					el('button', { class: 'icon-btn', title: t('new-file'), 'aria-label': t('new-file'), text: '+', onclick: newFile }),
					el('button', { class: 'icon-btn', id: 'upload-btn', title: t('upload'), 'aria-label': t('upload'), text: '⇪', onclick: uploadFiles }),
					el('button', { class: 'icon-btn', title: t('add-figure'), 'aria-label': t('add-figure'), text: '🖼', onclick: addFigure }),
					el('button', { class: 'icon-btn', title: t('add-style'), 'aria-label': t('add-style'), text: '📐', onclick: addStyleFile })),
				el('ul', { id: 'tree', role: 'tree' })),
			el('div', { class: 'gutter', dataset: { side: 'left' } }),
			el('section', { id: 'editor' }),
			el('div', { class: 'gutter', dataset: { side: 'right' } }),
			el('section', { id: 'side' },
				el('div', { class: 'tabs', role: 'tablist' },
					['preview', 'issues', 'ai'].map(id => el('button', {
						role: 'tab', id: 'tab-' + id, dataset: { tab: id }, 'aria-selected': id == 'preview' ? 'true' : 'false',
						onclick: () => selectTab(id),
					}, el('span', { text: t(id) }), el('span', { class: 'count', id: 'count-' + id })))),
				el('div', { class: 'panel', id: 'panel-preview' },
					el('div', { class: 'pdf-tools' },
						el('button', { class: 'icon-btn', title: t('zoom-out'), text: '−', onclick: () => zoom(1 / 1.15) }),
						el('span', { id: 'zoom-label', text: '100%' }),
						el('button', { class: 'icon-btn', title: t('zoom-in'), text: '+', onclick: () => zoom(1.15) }),
						el('button', { class: 'btn bare small', text: t('fit-width'), onclick: () => {
							S.zoom = 1;
							renderPDF();
						} }),
						el('button', { class: 'btn bare small', id: 'synctex-forward', title: t('synctex-forward') + ' (⌘⇧J)', text: '⇢ ' + t('synctex-forward'), onclick: () => showInPDF() }),
						el('span', { class: 'grow' }),
						el('span', { class: 'muted small', text: t('synctex-hint') })),
					el('div', { id: 'pages' }, el('div', { class: 'empty frog-empty', id: 'pdf-empty' },
						frog('idle'),
						el('p', { text: t('no-pdf') })))),
				el('div', { class: 'panel', id: 'panel-issues', hidden: true }, el('ul', { id: 'issues' })),
				el('div', { class: 'panel', id: 'panel-ai', hidden: true },
					el('p', { class: 'muted ai-intro', text: t('ai-empty') }),
					el('div', { id: 'proposals' })))),
		el('div', { id: 'flash', hidden: true }),
		el('div', { id: 'cite-picker', hidden: true }));

	document.addEventListener('click', (e) => {
		if (!e.target.closest('.menu-wrap')) {
			closeMenus();
		}
	});
	setupGutters();
	let side = $('#side');
	new ResizeObserver(() => reportLayout()).observe(side);
	window.addEventListener('resize', reportLayout);
	reportLayout();
	let resizeTimer;
	new ResizeObserver(() => {
		clearTimeout(resizeTimer);
		resizeTimer = setTimeout(() => S.pdf && S.zoom && renderPDF(), 200);
	}).observe($('#pages'));

	view = new EditorView({ parent: $('#editor') });
	document.addEventListener('keydown', (e) => {
		if ((e.metaKey || e.ctrlKey) && (e.key == 's' || e.key == 'Enter')) {
			e.preventDefault();
			compile(true);
		}
		if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() == 'j') {
			e.preventDefault();
			showInPDF();
		}
		if (e.key == 'Escape') {
			closeMenus();
			closeCitePicker();
		}
	});
}

function reportLayout() {
	let r = $('#pages')?.getBoundingClientRect();
	if (r) {
		post('latex:layout', { rect: { x: r.left, y: r.top, width: r.width, height: r.height } });
	}
}

function setupGutters() {
	for (let gutter of document.querySelectorAll('.gutter')) {
		gutter.addEventListener('pointerdown', (e) => {
			e.preventDefault();
			gutter.setPointerCapture(e.pointerId);
			let ws = $('#workspace');
			let side = gutter.dataset.side;
			let move = (ev) => {
				let rect = ws.getBoundingClientRect();
				if (side == 'left') {
					ws.style.setProperty('--files-w', Math.max(120, Math.min(420, ev.clientX - rect.left)) + 'px');
				}
				else {
					ws.style.setProperty('--side-w', Math.max(260, Math.min(rect.width - 360, rect.right - ev.clientX)) + 'px');
				}
			};
			let up = () => {
				gutter.removeEventListener('pointermove', move);
				gutter.removeEventListener('pointerup', up);
				reportLayout();
				if (S.pdf) {
					renderPDF();
				}
			};
			gutter.addEventListener('pointermove', move);
			gutter.addEventListener('pointerup', up);
		});
	}
}

function closeMenus() {
	for (let m of document.querySelectorAll('.menu')) {
		m.hidden = true;
	}
}

function selectTab(id) {
	for (let tab of document.querySelectorAll('#side .tabs [role=tab]')) {
		tab.setAttribute('aria-selected', tab.dataset.tab == id ? 'true' : 'false');
	}
	for (let panel of document.querySelectorAll('#side .panel')) {
		panel.hidden = panel.id != 'panel-' + id;
	}
	reportLayout();
}

// -- Editor ------------------------------------------------------------------

const highlight = HighlightStyle.define([
	{ tag: [tags.tagName, tags.keyword], color: 'var(--af-syntax-keyword)' },
	{ tag: [tags.atom, tags.special(tags.variableName), tags.variableName], color: 'var(--af-syntax-attr)' },
	{ tag: [tags.string, tags.literal], color: 'var(--af-syntax-string)' },
	{ tag: tags.number, color: 'var(--af-syntax-number)' },
	{ tag: tags.comment, color: 'var(--af-syntax-comment)', fontStyle: 'italic' },
	{ tag: [tags.bracket, tags.punctuation], color: 'var(--af-ink-soft)' },
	{ tag: [tags.heading, tags.strong], color: 'var(--af-syntax-title)', fontWeight: '600' },
	{ tag: tags.invalid, color: 'var(--af-danger)' },
]);

const theme = EditorView.theme({
	'&': { height: '100%', backgroundColor: 'var(--af-surface)', color: 'var(--af-ink)' },
	'.cm-scroller': { fontFamily: 'ui-monospace, "SF Mono", Menlo, "PingFang SC", monospace', fontSize: '13.5px', lineHeight: '1.6' },
	'.cm-content': { caretColor: 'var(--af-ink)', padding: '12px 0 40vh' },
	'.cm-gutters': { backgroundColor: 'var(--af-surface)', color: 'var(--af-ink-faint)', border: 'none', paddingRight: '6px' },
	'.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--af-ink)' },
	'.cm-activeLine': { backgroundColor: 'var(--af-hover)' },
	'&.cm-focused .cm-cursor': { borderLeftColor: 'var(--af-ink)' },
	'.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': { backgroundColor: 'var(--af-selection) !important' },
	'.cm-matchingBracket': { backgroundColor: 'var(--af-accent-soft)', outline: 'none' },
	'.cm-tooltip': { background: 'var(--af-surface-raised)', border: '1px solid var(--af-line)', borderRadius: '10px', boxShadow: 'var(--af-shadow-float)', color: 'var(--af-ink)' },
	'.cm-tooltip-autocomplete > ul > li': { padding: '3px 10px' },
	'.cm-tooltip-autocomplete > ul > li[aria-selected]': { background: 'var(--af-accent-soft)', color: 'var(--af-ink)' },
	'.cm-completionDetail': { color: 'var(--af-ink-soft)', fontStyle: 'normal', marginLeft: '10px' },
	'.cm-completionInfo': { maxWidth: '360px', padding: '6px 10px' },
	'.cm-panels': { background: 'var(--af-surface-raised)', color: 'var(--af-ink)' },
	'.cm-searchMatch': { backgroundColor: 'var(--af-butter-soft)' },
});

const CITE_RE = /\\(?:[a-zA-Z]*cite[a-zA-Z]*|nocite)\*?(?:\[[^\]]*\]){0,2}\{[^}]*$/;
const REF_RE = /\\(?:ref|eqref|autoref|cref|Cref|pageref|label)\{[^}]*$/;

function completions(ctx) {
	let line = ctx.state.doc.lineAt(ctx.pos);
	let before = line.text.slice(0, ctx.pos - line.from);
	let word = ctx.matchBefore(/[^{,\s]*/);
	if (CITE_RE.test(before)) {
		return {
			from: word.from,
			options: S.bib.map(e => ({
				label: e.key,
				detail: [e.author, e.year].filter(Boolean).join(' '),
				info: e.title,
				type: 'text',
				boost: e.file == 'refs.bib' ? 1 : 0,
			})),
			validFor: /^[^,}\s]*$/,
		};
	}
	if (REF_RE.test(before) && !/\\label\{[^}]*$/.test(before)) {
		let labels = [...ctx.state.doc.toString().matchAll(/\\label\{([^}]+)\}/g)].map(m => m[1]);
		return { from: word.from, options: [...new Set(labels)].map(l => ({ label: l, type: 'variable' })), validFor: /^[^}\s]*$/ };
	}
	let cmd = ctx.matchBefore(/\\[a-zA-Z]*/);
	if (cmd && (cmd.text.length > 1 || ctx.explicit)) {
		return {
			from: cmd.from,
			options: COMMANDS.map(c => ({ label: c, type: 'keyword' })),
			validFor: /^\\[a-zA-Z]*$/,
		};
	}
	return null;
}

const COMMANDS = ['\\section{}', '\\subsection{}', '\\subsubsection{}', '\\paragraph{}', '\\cite{}', '\\citep{}',
	'\\citet{}', '\\parencite{}', '\\textcite{}', '\\ref{}', '\\eqref{}', '\\label{}', '\\emph{}', '\\textbf{}',
	'\\textit{}', '\\texttt{}', '\\footnote{}', '\\includegraphics[width=\\linewidth]{}', '\\caption{}',
	'\\begin{figure}', '\\begin{table}', '\\begin{equation}', '\\begin{itemize}', '\\begin{enumerate}',
	'\\begin{align}', '\\end{}', '\\item ', '\\input{}', '\\url{}', '\\href{}{}', '\\frac{}{}', '\\mathrm{}'];

function extensions() {
	return [
		lineNumbers(),
		highlightActiveLineGutter(),
		highlightActiveLine(),
		history(),
		drawSelection(),
		indentOnInput(),
		bracketMatching(),
		closeBrackets(),
		highlightSelectionMatches(),
		StreamLanguage.define(stex),
		syntaxHighlighting(highlight),
		autocompletion({ override: [completions], activateOnTyping: true }),
		keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...completionKeymap, indentWithTab]),
		EditorView.lineWrapping,
		theme,
		proposalDecorations,
		EditorView.updateListener.of(onUpdate),
	];
}

function openText(path, text) {
	if (view && S.current) {
		S.states.set(S.current, view.state);
	}
	let state = S.states.get(path);
	if (!state) {
		state = EditorState.create({ doc: text, extensions: extensions() });
		S.states.set(path, state);
		S.saved.set(path, text);
	}
	S.current = path;
	view.setState(state);
	renderTree();
	renderSaveState();
}

async function openFile(path) {
	if (path == S.current) {
		return true;
	}
	let entry = S.tree.find(f => f.path == path);
	if (entry && !entry.text) {
		call('openExternal', { path });
		return false;
	}
	await saveNow();
	if (S.states.has(path)) {
		openText(path, null);
		return true;
	}
	let text = await call('read', { path });
	openText(path, text);
	return true;
}

async function jumpTo(path, line) {
	if (path && path != S.current && !await openFile(path)) {
		return;
	}
	if (!line) {
		view.focus();
		return;
	}
	let doc = view.state.doc;
	let l = doc.line(Math.max(1, Math.min(line, doc.lines)));
	view.dispatch({ selection: { anchor: l.from }, effects: EditorView.scrollIntoView(l.from, { y: 'center' }) });
	view.focus();
}

function onUpdate(update) {
	if (update.docChanged) {
		for (let tr of update.transactions) {
			if (tr.docChanged) {
				mapProposals(tr);
			}
		}
		scheduleSave();
	}
}

function scheduleSave() {
	renderSaveState('saving');
	clearTimeout(saveTimer);
	saveTimer = setTimeout(() => saveNow(), SAVE_DELAY);
}

async function saveNow() {
	clearTimeout(saveTimer);
	if (!view || !S.current) {
		return;
	}
	if (S.current) {
		S.states.set(S.current, view.state);
	}
	let writes = [];
	for (let [path, state] of S.states) {
		let text = state.doc.toString();
		if (S.saved.get(path) !== text) {
			S.saved.set(path, text);
			writes.push(call('write', { path, text }).catch((e) => {
				S.saved.delete(path);
				flash(String(e.message || e), 'error');
			}));
		}
	}
	if (!writes.length) {
		renderSaveState();
		return;
	}
	await Promise.all(writes);
	renderSaveState();
	if (S.settings.autoCompile) {
		clearTimeout(compileTimer);
		compileTimer = setTimeout(() => compile(), AUTO_COMPILE_DELAY);
	}
}

function renderSaveState(state) {
	let node = $('#save-state');
	if (!node) {
		return;
	}
	let dirty = view && S.current && S.saved.get(S.current) !== view.state.doc.toString();
	node.textContent = state == 'saving' || dirty ? t('saving') : t('saved');
}

// -- Files -------------------------------------------------------------------

function renderTree() {
	let ul = $('#tree');
	if (!ul) {
		return;
	}
	ul.replaceChildren(...S.tree.map((f) => {
		let depth = f.path.split('/').length - 1;
		let name = f.path.split('/').pop();
		let icon = f.dir ? '▸' : /\.tex$/.test(name) ? 'T' : /\.bib$/.test(name) ? 'B' : /\.(pdf|png|jpe?g|eps|svg)$/i.test(name) ? '◧' : '·';
		return el('li', {
			role: 'treeitem', class: (f.dir ? 'dir' : 'file') + (f.path == S.current ? ' current' : '') + (!f.dir && !f.text ? ' binary' : ''),
			style: `--depth:${depth}`, title: f.path,
			onclick: () => !f.dir && openFile(f.path),
		}, el('span', { class: 'file-ico', text: icon }), el('span', { class: 'file-name', text: name }));
	}));
}

async function newFile() {
	let pane = $('#files .pane-head');
	if ($('#new-file-input')) {
		$('#new-file-input').focus();
		return;
	}
	let input = el('input', { id: 'new-file-input', type: 'text', placeholder: t('new-file-placeholder') });
	pane.after(input);
	input.focus();
	input.addEventListener('keydown', async (e) => {
		if (e.key == 'Escape') {
			input.remove();
		}
		if (e.key == 'Enter' && input.value.trim()) {
			try {
				let r = await call('newFile', { name: input.value.trim() });
				S.tree = r.tree;
				input.remove();
				await openFile(r.path);
			}
			catch (err) {
				flash(String(err.message || err), 'error');
			}
		}
	});
	input.addEventListener('blur', () => setTimeout(() => input.remove(), 150));
}

/**
 * Files or a zip into the open paper. Nothing already there is overwritten,
 * so the document being edited cannot change underneath the editor.
 */
async function uploadFiles() {
	let r;
	try {
		r = await call('upload');
	}
	catch (e) {
		flash(String(e.message || e), 'error');
		return;
	}
	if (!r) {
		return;
	}
	S.tree = r.tree;
	renderTree();
	let parts = [r.written.length ? `${t('uploaded')} ${r.written.length}` : t('upload-nothing')];
	if (r.renamed.length) {
		parts.push(`${t('upload-renamed')} ${r.renamed.join(', ')}`);
	}
	if (r.skipped.length) {
		parts.push(`${t('upload-skipped')} ${r.skipped.slice(0, 5).join(', ')}`);
	}
	flash(parts.join(' · '));
	if (r.written.length) {
		compile();
	}
}

async function addFigure() {
	let r = await call('pickFigure');
	if (!r) {
		return;
	}
	S.tree = r.tree;
	renderTree();
	let label = r.path.split('/').pop().replace(/\.\w+$/, '').replace(/[^\w-]/g, '-');
	let snippet = `\\begin{figure}[t]\n\t\\centering\n\t\\includegraphics[width=0.8\\linewidth]{${r.path}}\n\t\\caption{}\n\t\\label{fig:${label}}\n\\end{figure}\n`;
	let pos = view.state.doc.lineAt(view.state.selection.main.head).to;
	view.dispatch({ changes: { from: pos, insert: '\n' + snippet }, selection: { anchor: pos + 1 + snippet.indexOf('\\caption{') + 9 } });
	view.focus();
}

/**
 * A style, class or bibliography-style file the user downloaded from a venue
 * themselves: it is copied next to main.tex, where TeX looks first, and the
 * preamble is repointed at it. The repointing happens in the editor's own
 * document, so it reaches disk through the normal save and undoes like
 * anything typed.
 */
async function addStyleFile() {
	if (S.current != S.settings.main && !await openFile(S.settings.main)) {
		return;
	}
	let r = await call('addStyle', { text: view.state.doc.toString() });
	if (!r) {
		return;
	}
	S.tree = r.tree;
	renderTree();
	if (r.text && r.text != view.state.doc.toString()) {
		view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: r.text } });
	}
	flash(t(r.changed.length ? 'style-added' : 'style-copied') + ' · ' + r.names.join(', '));
	await saveNow();
	compile();
}

// -- Compile -----------------------------------------------------------------

async function compile(now = false) {
	clearTimeout(compileTimer);
	if (now) {
		await saveNow();
		clearTimeout(compileTimer);
	}
	if (S.compiling) {
		S.compileAgain = true;
		return;
	}
	setCompiling(true);
	try {
		await call('compile');
	}
	catch (e) {
		flash(String(e.message || e), 'error');
	}
	finally {
		setCompiling(false);
		if (S.compileAgain) {
			S.compileAgain = false;
			compile();
		}
	}
}

function setCompiling(on) {
	S.compiling = on;
	let btn = $('#compile');
	if (btn) {
		btn.classList.toggle('busy', on);
		$('.label', btn).textContent = on ? t('compiling') : t('compile');
	}
}

function onCompiled(data) {
	// Chrome may have started this compile itself (first PDF, a test), so
	// the button is reset here and not only where the host asked
	setCompiling(false);
	showIssues(data.issues || [], { failed: !data.ok });
	if (data.pdf) {
		showPDF(data.pdf);
	}
	let errors = (data.issues || []).filter(i => i.type == 'error').length;
	if (data.noTeX) {
		flash(t('no-tex'), 'error');
	}
	else if (!data.ok) {
		flash((data.timedOut ? t('compile-timeout') : t('compile-failed')) + (errors ? ` · ${errors} ${t('errors')}` : ''), 'error');
		if (errors) {
			selectTab('issues');
			autoFix(data.issues || []);
		}
	}
}

// What the last failed compile was already asked about, so a recompile that
// did not fix it does not buy the same proposal again.
let autoFixed = '';

/**
 * Ask for the fix without waiting to be asked.
 *
 * The first error only. TeX reports everything that followed from it as well,
 * so fixing the first usually clears the list, and one model call per reported
 * line would spend four to repair one mistake.
 *
 * Nothing is changed: this lands in the AI tab as an ordinary proposal, with
 * its hunks still to be read and accepted. "Automatic" here means the asking,
 * not the editing.
 */
function autoFix(issues) {
	if (S.settings.autoFix === false || !S.aiReady) {
		return;
	}
	let issue = issues.find(i => i.type == 'error' && i.file && i.line);
	if (!issue) {
		return;
	}
	let tag = `${issue.file}:${issue.line}:${issue.message}`;
	if (tag == autoFixed) {
		return;
	}
	autoFixed = tag;
	fixWithAI(issue).catch(e => flash(t('ai-error') + ': ' + (e.message || e), 'error'));
}

function showIssues(issues, { failed = false } = {}) {
	S.issues = issues;
	let ul = $('#issues');
	if (!ul) {
		return;
	}
	let order = { error: 0, warning: 1, typesetting: 2 };
	let sorted = [...issues].sort((a, b) => order[a.type] - order[b.type]);
	let errors = issues.filter(i => i.type == 'error').length;
	let warnings = issues.filter(i => i.type == 'warning').length;
	let count = $('#count-issues');
	count.textContent = errors ? String(errors) : warnings ? String(warnings) : '';
	count.dataset.kind = errors ? 'error' : warnings ? 'warning' : '';
	if (!sorted.length) {
		ul.replaceChildren(el('li', { class: 'empty-line frog-empty' }, frog('happy', { once: true, then: 'idle' }), el('span', { text: t('no-issues') })));
		return;
	}
	// A failed compile: the frog cries beside the list, then sits sadly by it
	let head = failed
		? el('li', { class: 'issues-mood' }, frog('crying', { scale: 0.75, once: true, then: 'sad' }),
			el('span', { text: t('compile-failed') + (errors ? ` · ${errors} ${t('errors')}` : '') }))
		: null;
	ul.replaceChildren(...[head].filter(Boolean), ...sorted.map((issue) => {
		let where = issue.file ? `${issue.file}${issue.line ? ':' + issue.line : ''}` : (issue.source || '');
		if (issue.inside) {
			where += ` · ${t('issue-inside')} ${issue.inside}`;
		}
		let li = el('li', { class: 'issue ' + issue.type, tabindex: '0' },
			el('div', { class: 'issue-head' },
				el('span', { class: 'issue-kind', text: issue.type == 'error' ? t('errors') : issue.type == 'warning' ? t('warnings') : t('typesetting') }),
				el('span', { class: 'issue-where', text: where }),
				el('span', { class: 'grow' }),
				issue.type == 'error' && issue.line ? el('button', { class: 'btn ai small', text: '✦ ' + t('ai-fix'), onclick: (e) => {
					e.stopPropagation();
					fixWithAI(issue);
				} }) : null),
			el('div', { class: 'issue-msg', text: issue.message === 'timeout' ? t('compile-timeout') : issue.message }),
			issue.context ? el('code', { class: 'issue-ctx', text: issue.context }) : null,
			issue.hint ? el('div', { class: 'issue-hint' }, el('strong', { text: t('hint-label') }), ' ' + issue.hint) : null);
		li.addEventListener('click', () => issue.file && jumpTo(issue.file, issue.line));
		return li;
	}));
}

// -- PDF ---------------------------------------------------------------------

let pdfjs = null;
let renderSeq = 0;
// The document on screen, kept open so pages scrolled to later can be drawn
let shownDoc = null;
let pageObserver = null;
// Draw page n of the PDF on screen now, without waiting to be scrolled to
let drawPage = () => Promise.resolve();
const PAGE_GAP = 14;
const PAGES_PADDING = 16;

async function loadPDFJS() {
	if (!pdfjs) {
		pdfjs = await import(PDFJS);
		pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
	}
	return pdfjs;
}

function showPDF(bytes) {
	S.pdf = bytes;
	return renderPDF();
}

/**
 * Lay out every page at its size, but draw only the ones on screen (and
 * those near it); the rest are drawn as they scroll into view. A 100-page
 * thesis used to be painted in full, at device resolution, on every compile,
 * zoom step and pane resize.
 *
 * The new pages replace the old ones only once those on screen are drawn, so
 * the preview never blanks while the next compile's PDF is loading.
 */
async function renderPDF() {
	let pages = $('#pages');
	if (!S.pdf || !pages) {
		return;
	}
	// Hidden behind another tab: the ResizeObserver renders once it is shown
	if (!pages.clientWidth) {
		return;
	}
	let seq = ++renderSeq;
	let lib = await loadPDFJS();
	// pdf.js detaches the buffer it is given: keep ours
	let doc = await lib.getDocument({ data: new Uint8Array(S.pdf.slice(0)), isEvalSupported: false }).promise;
	let stale = () => {
		if (seq != renderSeq) {
			doc.destroy();
			return true;
		}
		return false;
	};
	if (stale()) {
		return;
	}
	let ratio = pages.scrollHeight ? pages.scrollTop / pages.scrollHeight : 0;
	let width = pages.clientWidth - 2 * PAGES_PADDING;
	let dpr = window.devicePixelRatio || 1;
	let slots = [];
	let total = PAGES_PADDING;
	for (let n = 1; n <= doc.numPages; n++) {
		let page = await doc.getPage(n);
		let base = page.getViewport({ scale: 1 });
		let scale = Math.max(0.2, (width / base.width) * S.zoom);
		let canvas = el('canvas', { class: 'page', dataset: { page: n, scale } });
		let cssHeight = Math.floor(base.height * scale);
		canvas.style.width = Math.floor(base.width * scale) + 'px';
		canvas.style.height = cssHeight + 'px';
		canvas.addEventListener('dblclick', onPageClick);
		slots.push({ page, canvas, scale, top: total, height: cssHeight, drawn: null });
		total += cssHeight + PAGE_GAP;
	}
	if (stale()) {
		return;
	}
	let draw = (slot) => {
		if (!slot.drawn) {
			let viewport = slot.page.getViewport({ scale: slot.scale * dpr });
			slot.canvas.width = Math.floor(viewport.width);
			slot.canvas.height = Math.floor(viewport.height);
			slot.drawn = slot.page.render({ canvasContext: slot.canvas.getContext('2d'), viewport }).promise
				// Superseded and destroyed mid-draw
				.catch(() => {});
		}
		return slot.drawn;
	};
	let top = ratio * total;
	let margin = pages.clientHeight;
	await Promise.all(slots
		.filter(s => s.top + s.height >= top - margin && s.top <= top + 2 * margin)
		.map(draw));
	if (stale()) {
		return;
	}
	pageObserver?.disconnect();
	pages.replaceChildren(...slots.map(s => s.canvas));
	pages.scrollTop = ratio * pages.scrollHeight;
	$('#zoom-label').textContent = Math.round(S.zoom * 100) + '%';
	shownDoc?.destroy();
	shownDoc = doc;
	drawPage = n => (slots[n - 1] ? draw(slots[n - 1]) : Promise.resolve());
	pageObserver = new IntersectionObserver((entries) => {
		for (let entry of entries) {
			if (entry.isIntersecting) {
				let slot = slots[parseInt(entry.target.dataset.page) - 1];
				draw(slot);
				pageObserver.unobserve(entry.target);
			}
		}
	}, { root: pages, rootMargin: '100% 0px' });
	for (let slot of slots) {
		if (!slot.drawn) {
			pageObserver.observe(slot.canvas);
		}
	}
}

function zoom(factor) {
	S.zoom = Math.max(0.4, Math.min(4, S.zoom * factor));
	renderPDF();
}

// Double-click a spot in the PDF to go to its source line (SyncTeX)
async function onPageClick(e) {
	let canvas = e.currentTarget;
	let scale = parseFloat(canvas.dataset.scale);
	let rect = canvas.getBoundingClientRect();
	let x = (e.clientX - rect.left) / scale;
	let y = (e.clientY - rect.top) / scale;
	let hit = await call('synctex', { page: parseInt(canvas.dataset.page), x, y });
	if (hit) {
		jumpTo(hit.path, hit.line);
	}
}

// The other way: the cursor's line, marked in the PDF (SyncTeX)
async function showInPDF() {
	if (!S.pdf || !view || !/\.tex$/i.test(S.current || '')) {
		flash(t('synctex-miss'));
		return;
	}
	let line = view.state.doc.lineAt(view.state.selection.main.head).number;
	let hit = await call('synctexView', { path: S.current, line }).catch(() => null);
	if (!hit) {
		flash(t('synctex-miss'));
		return;
	}
	selectTab('preview');
	let pages = $('#pages');
	if (!pages.querySelector('canvas.page')) {
		await renderPDF();
	}
	let canvas = pages.querySelector(`canvas.page[data-page="${hit.page}"]`);
	if (!canvas) {
		return;
	}
	let scale = parseFloat(canvas.dataset.scale);
	let r = canvas.getBoundingClientRect();
	let pr = pages.getBoundingClientRect();
	let x0 = r.left - pr.left + pages.scrollLeft;
	let y0 = r.top - pr.top + pages.scrollTop;
	let width = Math.min(r.width, Math.max(40, hit.width * scale));
	let mark = el('div', { class: 'sync-mark', 'aria-hidden': 'true' });
	Object.assign(mark.style, {
		left: Math.max(x0, x0 + hit.x * scale - 4) + 'px',
		top: y0 + hit.y * scale - 3 + 'px',
		width: width + 8 + 'px',
		height: Math.max(14, hit.height * scale) + 6 + 'px',
	});
	pages.querySelector('.sync-mark')?.remove();
	pages.append(mark);
	setTimeout(() => mark.remove(), 2400);
	// A smooth scroll and its IntersectionObserver lag, or stall in a
	// background window: the page being pointed at is drawn regardless
	drawPage(hit.page);
	pages.scrollTo({ top: Math.max(0, y0 + hit.y * scale - pages.clientHeight / 3), behavior: 'smooth' });
}

// -- Citations ---------------------------------------------------------------

function citeCommand() {
	let text = S.states.get('main.tex')?.doc.toString() || view.state.doc.toString();
	if (/\\usepackage(\[[^\]]*\])?\{biblatex\}/.test(text)) {
		return '\\parencite';
	}
	if (/\\usepackage(\[[^\]]*\])?\{natbib\}|aastex/.test(text)) {
		return '\\citep';
	}
	return '\\cite';
}

function openCitePicker() {
	let box = $('#cite-picker');
	let input = el('input', { type: 'search', placeholder: t('cite-search'), 'aria-label': t('cite-search') });
	let list = el('ul', { class: 'cite-list', role: 'listbox' });
	let chosen = 0;
	let results = [];
	let render = () => {
		let q = input.value.trim().toLowerCase();
		results = S.bib.filter(e => !q || [e.key, e.title, e.author, e.year].join(' ').toLowerCase().includes(q)).slice(0, 200);
		chosen = Math.min(chosen, Math.max(0, results.length - 1));
		if (!results.length) {
			list.replaceChildren(el('li', { class: 'empty-line', text: t('cite-empty') }));
			return;
		}
		list.replaceChildren(...results.map((e, i) => el('li', {
			role: 'option', 'aria-selected': i == chosen ? 'true' : 'false',
			onclick: () => insertCite(e.key), onmouseenter: () => {
				chosen = i;
				render();
			},
		},
		el('div', { class: 'cite-title', text: e.title || e.key }),
		el('div', { class: 'cite-sub' }, el('span', { text: [e.author, e.year].filter(Boolean).join(' · ') }), el('code', { text: e.key })))));
	};
	input.addEventListener('input', () => {
		chosen = 0;
		render();
	});
	input.addEventListener('keydown', (e) => {
		if (e.key == 'ArrowDown') {
			chosen = Math.min(results.length - 1, chosen + 1);
			render();
			e.preventDefault();
		}
		else if (e.key == 'ArrowUp') {
			chosen = Math.max(0, chosen - 1);
			render();
			e.preventDefault();
		}
		else if (e.key == 'Enter' && results[chosen]) {
			insertCite(results[chosen].key);
		}
	});
	box.replaceChildren(el('div', { class: 'cite-card' },
		el('div', { class: 'cite-head', text: t('cite') }), input, list));
	box.hidden = false;
	box.onclick = (e) => {
		if (e.target == box) {
			closeCitePicker();
		}
	};
	render();
	input.focus();
}

function closeCitePicker() {
	let box = $('#cite-picker');
	if (box && !box.hidden) {
		box.hidden = true;
		view?.focus();
	}
}

function insertCite(key) {
	closeCitePicker();
	let { head } = view.state.selection.main;
	let line = view.state.doc.lineAt(head);
	let before = line.text.slice(0, head - line.from);
	let insert;
	if (CITE_RE.test(before)) {
		insert = (/[{,]\s*$/.test(before) ? '' : ',') + key;
	}
	else {
		insert = `${citeCommand()}{${key}}`;
	}
	view.dispatch({ changes: { from: head, insert }, selection: { anchor: head + insert.length } });
	view.focus();
}

// -- AI proposals ------------------------------------------------------------
//
// A proposal covers a range of one file: [from, from + length) where length
// is the current text of its segments (same text + each hunk's old or new
// side, by decision). User edits elsewhere move it; a user edit inside it
// makes it stale, and a stale proposal can no longer be accepted.

function paragraphAt(state, pos) {
	let doc = state.doc;
	let line = doc.lineAt(pos);
	if (!line.text.trim()) {
		return null;
	}
	let first = line;
	let last = line;
	while (first.number > 1 && doc.line(first.number - 1).text.trim()) {
		first = doc.line(first.number - 1);
	}
	while (last.number < doc.lines && doc.line(last.number + 1).text.trim()) {
		last = doc.line(last.number + 1);
	}
	return { from: first.from, to: last.to };
}

function figureAt(state, pos) {
	let text = state.doc.toString();
	let begin = /\\begin\{(figure\*?)\}/g;
	let m;
	let found = null;
	while ((m = begin.exec(text)) && m.index <= pos) {
		let endTag = `\\end{${m[1]}}`;
		let end = text.indexOf(endTag, m.index);
		if (end >= pos - endTag.length && end != -1) {
			found = { from: m.index, to: end + endTag.length };
		}
	}
	return found;
}

function contextAround(state, from, to) {
	let doc = state.doc;
	return doc.sliceString(Math.max(0, from - 600), from) + '\n[...]\n' + doc.sliceString(to, Math.min(doc.length, to + 300));
}

async function runAI(kind, extra = {}) {
	let state = view.state;
	let sel = state.selection.main;
	let range;
	if (kind == 'caption') {
		range = figureAt(state, sel.head);
		if (!range) {
			flash(t('ai-need-figure'), 'error');
			return;
		}
	}
	else {
		range = sel.empty ? paragraphAt(state, sel.head) : { from: sel.from, to: sel.to };
	}
	if (!range || !state.doc.sliceString(range.from, range.to).trim()) {
		flash(t('ai-need-selection'), 'error');
		return;
	}
	let request = {
		kind: kind.startsWith('translate') ? 'translate' : kind,
		lang: kind == 'translate-zh' ? 'zh' : 'en',
		text: state.doc.sliceString(range.from, range.to),
		context: contextAround(state, range.from, range.to),
		versions: kind == 'instruct' ? 3 : 1,
		...extra,
	};
	return requestProposal(request, range, t('ai-' + kind));
}

async function fixWithAI(issue) {
	if (issue.file && issue.file != S.current && !await openFile(issue.file)) {
		return;
	}
	let doc = view.state.doc;
	let a = doc.line(Math.max(1, issue.line - 3));
	let b = doc.line(Math.min(doc.lines, issue.line + 3));
	let range = { from: a.from, to: b.to };
	return requestProposal({
		kind: 'fix',
		text: doc.sliceString(range.from, range.to),
		error: issue.message + (issue.context ? ` (near: ${issue.context})` : ''),
		line: issue.line - a.number + 1,
		context: contextAround(view.state, range.from, range.to),
	}, range, t('ai-fix'));
}

async function requestProposal(request, range, label) {
	selectTab('ai');
	// Registered before the model answers, so edits made while it writes
	// move (or invalidate) the range like any other proposal's
	let p = {
		id: nextProposalID++, path: S.current, label, kind: request.kind, instruction: request.instruction || '',
		from: range.from, length: request.text.length, original: request.text,
		versions: null, waiting: true, stale: false, segments: null, hunks: [],
	};
	S.proposals.unshift(p);
	renderProposals();
	refreshDecorations();
	try {
		p.versions = await call('ai', request);
	}
	catch (e) {
		S.proposals = S.proposals.filter(x => x != p);
		renderProposals();
		refreshDecorations();
		flash(t('ai-error') + ': ' + (e.message || e), 'error');
		return null;
	}
	p.waiting = false;
	if (p.versions.length > 1) {
		renderProposals();
	}
	else {
		setReplacement(p, p.versions[0]);
	}
	return p;
}

function setReplacement(p, replacement) {
	p.replacement = replacement;
	p.segments = [];
	p.hunks = [];
	let parts = diffLines(p.original, replacement);
	let hunk = null;
	for (let part of parts) {
		if (!part.added && !part.removed) {
			hunk = null;
			p.segments.push({ same: part.value });
			continue;
		}
		if (!hunk) {
			hunk = { id: p.hunks.length, old: '', new: '', state: 'pending' };
			p.hunks.push(hunk);
			p.segments.push({ hunk });
		}
		if (part.removed) {
			hunk.old += part.value;
		}
		else {
			hunk.new += part.value;
		}
	}
	if (!p.hunks.length) {
		flash(t('ai-no-change'));
		S.proposals = S.proposals.filter(x => x != p);
		call('history', { kind: p.kind, instruction: p.instruction, file: p.path, original: p.original, proposed: replacement, decision: 'no-change' }).catch(() => {});
		renderProposals();
		return;
	}
	renderProposals();
	refreshDecorations();
}

function currentText(p) {
	if (!p.segments) {
		return p.original;
	}
	return p.segments.map(s => s.same !== undefined ? s.same : s.hunk.state == 'accepted' ? s.hunk.new : s.hunk.old).join('');
}

function hunkOffset(p, hunk) {
	let offset = p.from;
	for (let s of p.segments) {
		if (s.hunk == hunk) {
			return offset;
		}
		offset += s.same !== undefined ? s.same.length : s.hunk.state == 'accepted' ? s.hunk.new.length : s.hunk.old.length;
	}
	return offset;
}

function mapProposals(tr) {
	let mine = tr.annotation(ours);
	for (let p of S.proposals) {
		if (p.path != S.current || p.stale || p.id === mine) {
			continue;
		}
		let to = p.from + p.length;
		let inside = false;
		tr.changes.iterChangedRanges((fromA, toA) => {
			if (fromA < to && toA > p.from) {
				inside = true;
			}
		});
		if (inside) {
			p.stale = true;
			continue;
		}
		p.from = tr.changes.mapPos(p.from, 1);
	}
	renderProposals();
}

function decide(p, hunk, decision) {
	if (p.stale || hunk.state != 'pending') {
		return;
	}
	if (decision == 'accept') {
		if (p.path != S.current) {
			openFile(p.path).then(() => decide(p, hunk, decision));
			return;
		}
		let at = hunkOffset(p, hunk);
		if (view.state.doc.sliceString(at, at + hunk.old.length) !== hunk.old) {
			p.stale = true;
			renderProposals();
			return;
		}
		hunk.state = 'accepted';
		p.length = currentText(p).length;
		view.dispatch({
			changes: { from: at, to: at + hunk.old.length, insert: hunk.new },
			annotations: ours.of(p.id),
			scrollIntoView: true,
		});
	}
	else {
		hunk.state = 'rejected';
	}
	call('history', {
		kind: p.kind, instruction: p.instruction, file: p.path, decision,
		original: hunk.old, proposed: hunk.new,
	}).catch(() => {});
	renderProposals();
	refreshDecorations();
	// A fix that has been taken whole is worth compiling: either the error is
	// gone, or the next one is now the first, and autoFix asks about that one
	if (decision == 'accept' && p.kind == 'fix'
			&& p.hunks.length && p.hunks.every(h => h.state != 'pending')) {
		compile(true);
	}
}

function decideAll(p, decision) {
	for (let hunk of p.hunks) {
		// A made-up citation is accepted one hunk at a time, after a look
		if (decision == 'accept' && inventedCites(hunk.old, hunk.new).length) {
			continue;
		}
		if (hunk.state == 'pending' && !p.stale) {
			decide(p, hunk, decision);
		}
	}
}

function dismiss(p) {
	S.proposals = S.proposals.filter(x => x != p);
	renderProposals();
	refreshDecorations();
}

function syncAIIntro() {
	let intro = $('.ai-intro');
	if (intro) {
		intro.hidden = !!$('#proposals').children.length;
	}
	let open = S.proposals.filter(p => !p.stale && (!p.segments || p.hunks.some(h => h.state == 'pending'))).length;
	let count = $('#count-ai');
	if (count) {
		count.textContent = open ? String(open) : '';
		count.dataset.kind = open ? 'ai' : '';
	}
}

function citeKeys(text) {
	let keys = new Set();
	for (let m of String(text).matchAll(/\\[a-zA-Z]*cite[a-zA-Z]*\*?(?:\[[^\]]*\]){0,2}\{([^}]*)\}/g)) {
		for (let key of m[1].split(',')) {
			key = key.trim();
			if (key && key != '*') {
				keys.add(key);
			}
		}
	}
	return keys;
}

/**
 * Keys a proposal cites that neither the text it replaces nor any .bib of
 * the paper has: the model made them up, whatever it was told
 */
function inventedCites(oldText, newText) {
	let known = new Set(S.bib.map(e => e.key));
	let before = citeKeys(oldText);
	return [...citeKeys(newText)].filter(k => !before.has(k) && !known.has(k));
}

function inventedBanner(keys) {
	return keys.length
		? el('div', { class: 'banner warn small invented', text: t('ai-unknown-cite') + ' ' + keys.join(', ') })
		: null;
}

function wordDiff(oldText, newText) {
	let out = el('div', { class: 'diff' });
	for (let part of diffWordsWithSpace(oldText, newText)) {
		out.append(el(part.added ? 'ins' : part.removed ? 'del' : 'span', { text: part.value }));
	}
	return out;
}

function renderProposals() {
	let box = $('#proposals');
	if (!box) {
		return;
	}
	box.replaceChildren(...S.proposals.map((p) => {
		if (p.waiting) {
			return el('div', { class: 'proposal thinking', dataset: { id: p.id } },
				el('div', { class: 'proposal-head' }, el('span', { class: 'proposal-kind', text: p.label }),
					el('span', { class: 'muted', text: t('ai-thinking') })),
				el('div', { class: 'thinking-frog' }, frog('aha', { scale: 0.75 }),
					el('div', { class: 'thinking-dots' }, el('i'), el('i'), el('i'))));
		}
		let done = p.segments && p.hunks.every(h => h.state != 'pending');
		let card = el('div', { class: 'proposal' + (p.stale ? ' stale' : '') + (done ? ' done' : ''), dataset: { id: p.id } });
		let head = el('div', { class: 'proposal-head' },
			el('span', { class: 'proposal-kind', text: p.label }),
			p.path != S.current ? el('span', { class: 'chip', text: p.path }) : null,
			el('span', { class: 'grow' }),
			el('button', { class: 'icon-btn', title: t('ai-dismiss'), 'aria-label': t('ai-dismiss'), text: '×', onclick: () => dismiss(p) }));
		card.append(head);
		if (p.instruction) {
			card.append(el('div', { class: 'proposal-instruction', text: '“' + p.instruction + '”' }));
		}
		if (p.stale) {
			card.append(el('div', { class: 'banner warn small', text: t('ai-stale') }));
		}
		if (!p.segments) {
			// Three versions: pick one, then review it hunk by hunk
			card.append(el('div', { class: 'versions' }, p.versions.map((v, i) => el('div', { class: 'version' },
				el('div', { class: 'version-head' },
					el('span', { text: `${t('ai-version')} ${i + 1}` }),
					el('span', { class: 'grow' }),
					el('button', { class: 'btn small', disabled: p.stale, text: t('ai-choose'), onclick: () => setReplacement(p, v) })),
				inventedBanner(inventedCites(p.original, v)),
				wordDiff(p.original, v)))));
			return card;
		}
		let pendingCount = p.hunks.filter(h => h.state == 'pending').length;
		if (pendingCount > 1 && !p.stale) {
			card.append(el('div', { class: 'proposal-bulk' },
				el('button', { class: 'btn small accept', text: t('ai-accept-all'), onclick: () => decideAll(p, 'accept') }),
				el('button', { class: 'btn small bare', text: t('ai-reject-all'), onclick: () => decideAll(p, 'reject') })));
		}
		for (let hunk of p.hunks) {
			card.append(el('div', { class: 'hunk ' + hunk.state, dataset: { hunk: hunk.id } },
				hunk.state == 'pending' ? inventedBanner(inventedCites(hunk.old, hunk.new)) : null,
				wordDiff(hunk.old, hunk.new),
				hunk.state == 'pending' ? el('div', { class: 'hunk-actions' },
					el('button', { class: 'btn small accept', dataset: { act: 'accept' }, disabled: p.stale, text: '✓ ' + t('ai-accept'), onclick: () => decide(p, hunk, 'accept') }),
					el('button', { class: 'btn small bare', dataset: { act: 'reject' }, disabled: p.stale, text: '✕ ' + t('ai-reject'), onclick: () => decide(p, hunk, 'reject') }),
					el('span', { class: 'grow' }),
					el('button', { class: 'link', text: '↧', title: hunk.old.slice(0, 80), onclick: () => {
						if (p.path == S.current && !p.stale) {
							let at = hunkOffset(p, hunk);
							view.dispatch({ selection: { anchor: at, head: at + hunk.old.length }, effects: EditorView.scrollIntoView(at, { y: 'center' }) });
							view.focus();
						}
					} }))
					: el('div', { class: 'hunk-state', text: hunk.state == 'accepted' ? '✓ ' + t('ai-accept') : '✕ ' + t('ai-reject') })));
		}
		if (p.hunks.some(h => h.state == 'accepted')) {
			card.append(el('div', { class: 'muted small', text: t('ai-undo-hint') }));
		}
		return card;
	}));
	syncAIIntro();
}

// Pending hunks are marked in the editor, so the user sees where each lands
const proposalDecorations = ViewPlugin.fromClass(class {
	constructor(v) {
		this.decorations = build(v);
	}

	update(u) {
		if (u.docChanged || u.transactions.some(tr => tr.effects.some(e => e.is(refresh)))) {
			this.decorations = build(u.view);
		}
	}
}, { decorations: v => v.decorations });

function build(v) {
	let builder = new RangeSetBuilder();
	let marks = [];
	for (let p of S.proposals) {
		if (p.path != S.current || p.stale) {
			continue;
		}
		if (!p.segments) {
			marks.push([p.from, p.from + p.length, 'cm-ai-range']);
			continue;
		}
		for (let hunk of p.hunks) {
			if (hunk.state == 'pending' && hunk.old.length) {
				let at = hunkOffset(p, hunk);
				marks.push([at, at + hunk.old.length, 'cm-ai-hunk']);
			}
		}
	}
	marks.sort((a, b) => a[0] - b[0]);
	let last = -1;
	for (let [from, to, cls] of marks) {
		if (from < last || to > v.state.doc.length || from >= to) {
			continue;
		}
		builder.add(from, to, Decoration.mark({ class: cls }));
		last = to;
	}
	return builder.finish();
}

function refreshDecorations() {
	view?.dispatch({ effects: refresh.of(null) });
}

// -- Test and debugging handle -------------------------------------------------

window.afLatex = {
	get view() {
		return view;
	},
	get state() {
		return S;
	},
	select(text) {
		let at = view.state.doc.toString().indexOf(text);
		if (at < 0) {
			return false;
		}
		view.dispatch({ selection: { anchor: at, head: at + text.length } });
		return true;
	},
	runAI,
	fixWithAI,
	decide(index, hunk, decision) {
		let p = S.proposals[index];
		decide(p, p.hunks[hunk], decision);
	},
	undo() {
		return undo(view);
	},
	saveNow,
	compile,
	openFile,
	jumpTo,
	showInPDF,
	inventedCites,
	addStyleFile,
};

post('latex:ready');
