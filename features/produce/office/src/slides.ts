// Slides, host side: what chrome needs to propose changes to a deck -- and
// nothing that decides about them.
//
// Chrome owns the proposals (xpcom/office/officeSlides.js). The host
//   - describes the deck: pages, their text boxes, speaker notes;
//   - applies one accepted change, after checking that what it changes is
//     still what the proposal saw (otherwise it refuses, and chrome marks
//     the proposal as conflicting);
//   - shows a page.
//
// Univer's open-source slides have no command for most of this (their own
// operations act on the active page only and keep no undo), so a change is
// made on a copy of the snapshot and the unit is rebuilt from it.

import { ICommandService, IUniverInstanceService, UniverInstanceType } from '@univerjs/core';
import { IRenderManagerService } from '@univerjs/engine-render';
import { SLIDE_KEY } from '@univerjs/slides';
import { paragraphsOf, recolor, richFromParagraphs, setRichText } from './convert/deck';
import { createSlidesMenubar } from './slides/menubar';
import { deckToSlides } from './convert/deck';
import { pptxToDeck } from './convert/pptx';

const ELEMENT = { SHAPE: 0, IMAGE: 1, TEXT: 2 };

let counter = 0;
const newID = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

function textOf(el: any): string {
	if (el.type == ELEMENT.TEXT && el.richText) {
		let rt = el.richText;
		return rt.text ?? rt.rich?.body?.dataStream?.replace(/\r\n?$/, '').replace(/\r/g, '\n') ?? '';
	}
	if (el.type == ELEMENT.SHAPE) {
		return el.shape?.text || '';
	}
	return '';
}

function setTextOf(el: any, text: string) {
	if (el.type == ELEMENT.TEXT) {
		// Rich, in the box's own look (see textBox)
		setRichText(el, text);
	}
	else if (el.type == ELEMENT.SHAPE) {
		el.shape = { ...(el.shape || {}), text };
	}
}

/** A page with new ids for it and everything on it. */
function copyPage(page: any) {
	let next = JSON.parse(JSON.stringify(page));
	next.id = newID('page');
	let elements: Record<string, any> = {};
	for (let el of Object.values<any>(next.pageElements || {})) {
		el.id = newID(el.type == ELEMENT.TEXT ? 'text' : el.type == ELEMENT.IMAGE ? 'image' : 'shape');
		elements[el.id] = el;
	}
	next.pageElements = elements;
	return next;
}

/** Every place a text occurs in a run, replaced; runs keep their look. */
function replaceIn(el: any, find: string, replacement: string, matchCase: boolean) {
	let pattern = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? 'g' : 'gi');
	let count = 0;
	if (el.type == ELEMENT.TEXT && el.richText) {
		let paragraphs = paragraphsOf(el);
		for (let p of paragraphs) {
			for (let run of p.runs) {
				run.text = run.text.replace(pattern, () => {
					count++;
					return replacement;
				});
			}
		}
		if (count) {
			delete el.richText.text;
			el.richText.rich = richFromParagraphs(paragraphs, { width: el.width || 100, height: el.height || 40 });
		}
	}
	else if (el.type == ELEMENT.SHAPE && el.shape?.text) {
		el.shape.text = el.shape.text.replace(pattern, () => {
			count++;
			return replacement;
		});
	}
	return count;
}

/** A text element as the converter writes them (pptx.ts textElement). */
export function textBox(text: string, box: any, style: Record<string, any> = {}) {
	let id = newID('text');
	return {
		id,
		zIndex: style.zIndex || 2,
		left: box.left, top: box.top, width: box.width, height: box.height,
		title: style.role || 'text', description: '',
		type: ELEMENT.TEXT,
		// Rich, not plain: Univer draws a plain box 50pt in from its edges
		// (as a "modern" document), so the layouts here, and the .pptx, would
		// put the text 67px from where the editor shows it
		richText: {
			fs: style.fs || 20, cl: { rgb: style.color || '#1e2430' }, bl: style.bold ? 1 : 0,
			rich: richFromParagraphs(String(text).split('\n').map(line => ({
				runs: [{ text: line, fs: style.fs || 20, color: style.color || '#1e2430', bold: !!style.bold }],
			})), box),
		},
	};
}

function shapeBox(box: any, fill: string, zIndex = 1) {
	let id = newID('shape');
	return {
		id, zIndex, ...box, title: 'accent', description: '',
		type: ELEMENT.SHAPE,
		shape: { shapeType: 'rect', text: '', shapeProperties: { shapeBackgroundFill: { rgb: fill } } },
	};
}

/**
 * A page from a slide spec: { title, bullets[], notes, layout, theme? }.
 * Layouts: 'title' (deck opener), 'bullets', 'section', 'references'.
 */
export function buildPage(spec: any, pageSize: any) {
	let W = pageSize?.width || 960;
	let H = pageSize?.height || 540;
	let theme = spec.theme || {};
	let ink = theme.ink || '#1e2430';
	let soft = theme.inkSoft || '#4a5363';
	let elements: Record<string, any> = {};
	let add = (el: any) => {
		elements[el.id] = el;
	};
	let layout = spec.layout || 'bullets';
	let bullets: string[] = (spec.bullets || []).map((b: any) => String(b).trim()).filter(Boolean);
	if (layout == 'title' || layout == 'section') {
		if (theme.accent) {
			add(shapeBox({ left: 80, top: H * 0.3 - 18, width: 72, height: 8 }, theme.accent));
		}
		add(textBox(spec.title || '', { left: 80, top: H * 0.3, width: W - 160, height: 90 },
			{ fs: layout == 'title' ? 40 : 34, bold: true, color: ink, role: 'title' }));
		let sub = spec.subtitle || bullets.join(' · ');
		if (sub) {
			add(textBox(sub, { left: 80, top: H * 0.3 + 100, width: W - 160, height: 60 },
				{ fs: 20, color: soft, role: 'subtitle' }));
		}
	}
	else {
		if (theme.accent) {
			add(shapeBox({ left: 0, top: 0, width: 12, height: H }, theme.accent));
		}
		add(textBox(spec.title || '', { left: 60, top: 36, width: W - 120, height: 64 },
			{ fs: 30, bold: true, color: ink, role: 'title' }));
		let fs = layout == 'references' ? 13 : (bullets.length > 5 ? 17 : 20);
		let body = bullets.map(b => (layout == 'references' ? b : '• ' + b)).join('\n');
		let sources: string[] = (spec.sources || []).map((s: any) => String(s).trim()).filter(Boolean);
		add(textBox(body, { left: 60, top: 116, width: W - 120, height: H - (sources.length ? 172 : 156) },
			{ fs, color: ink, role: 'body' }));
		// The papers this slide cites, at its foot: a slide shown or exported
		// on its own still says where its claims come from
		if (sources.length && layout != 'references') {
			add(textBox(sources.join('; '), { left: 60, top: H - 48, width: W - 120, height: 28 },
				{ fs: 11, color: soft, role: 'source' }));
		}
	}
	let id = newID('page');
	return {
		id,
		pageType: 0,
		zIndex: 1,
		title: spec.title || id,
		description: '',
		pageBackgroundFill: { rgb: theme.background || '#ffffff' },
		pageElements: elements,
		afNotes: spec.notes || '',
	};
}

export function createSlides(univer: any, getUnitID: () => string | null, save: () => void, post?: (type: string, payload?: any) => void, strings: Record<string, string> = {}, saveSoon?: () => void, setUnitID?: (id: string) => void) {
	let injector = univer.__getInjector();
	// Accepted changes rebuild the unit, outside Univer's undo -- so they keep
	// their own: the deck before each one, and what it looked like right after
	// (an undo is refused once the user has edited past it)
	// local: a change made from the menu bar, which chrome keeps no card for
	let undoStack: { token: string; before: any; after: string; local?: boolean }[] = [];
	const UNDO_DEPTH = 20;

	function unit() {
		let id = getUnitID();
		return id ? injector.get(IUniverInstanceService).getUnit(id, UniverInstanceType.UNIVER_SLIDE) : null;
	}

	function snapshot() {
		return unit()?.getSnapshot() || null;
	}

	function describe() {
		let snap: any = snapshot();
		if (!snap) {
			return null;
		}
		let active = unit()?.getActivePage?.()?.id || snap.body?.pageOrder?.[0] || null;
		let pages = (snap.body?.pageOrder || []).map((id: string, index: number) => {
			let page = snap.body.pages[id];
			let elements = Object.values<any>(page?.pageElements || {})
				.sort((a, b) => (a.top - b.top) || (a.left - b.left))
				.map(el => ({
					id: el.id,
					type: el.type,
					role: el.title || '',
					text: textOf(el),
					left: el.left, top: el.top, width: el.width, height: el.height,
					fs: el.richText?.fs,
					color: el.richText?.cl?.rgb || el.shape?.shapeProperties?.shapeBackgroundFill?.rgb,
				}));
			return {
				id,
				index,
				background: page?.pageBackgroundFill?.rgb || '#ffffff',
				notes: page?.afNotes || '',
				elements,
			};
		});
		return { pageSize: snap.pageSize, active, pages, title: snap.title || '' };
	}

	/**
	 * Rebuild the unit from a changed snapshot and save it.
	 */
	function replace(next: any, showPage?: string | null) {
		let id = getUnitID()!;
		let service = injector.get(IUniverInstanceService);
		if (setUnitID) {
			// The new deck under a new id first, then the old one gone: Univer's
			// UI follows the unit it shows, and disposing the only deck before
			// making its successor left the editor blank -- toolbar and all --
			// after every accepted slide, theme or undo
			// The new deck's slide frame is sized from the current deck: give
			// the outgoing one the new size first (page setup changes it)
			let outgoing: any = unit();
			if (outgoing?.getSnapshot && next.pageSize) {
				outgoing.getSnapshot().pageSize = next.pageSize;
			}
			next.id = newID('deck');
			univer.createUnit(UniverInstanceType.UNIVER_SLIDE, next);
			// Pages are shown through the current deck's render
			service.setCurrentUnitForType(next.id);
			service.focusUnit(next.id);
			setUnitID(next.id);
			service.disposeUnit(id);
		}
		else {
			service.disposeUnit(id);
			univer.createUnit(UniverInstanceType.UNIVER_SLIDE, next);
		}
		if (showPage) {
			show(showPage);
		}
		refreshNotes(true);
		fitSoon();
		save();
	}

	function show(pageId: string) {
		let u: any = unit();
		let page = u?.getPage?.(pageId);
		if (!page) {
			return false;
		}
		u.setActivePage(page);
		// A deck just rebuilt has no render yet, and activating a page before
		// it exists does nothing -- the main view stayed empty. Try until it
		// takes, for a couple of seconds
		let unitId = getUnitID();
		let tries = 0;
		let attempt = async () => {
			let done = false;
			try {
				done = !!await injector.get(ICommandService).executeCommand('slide.operation.activate-slide', { id: pageId, unitId });
			}
			catch (e) {
				// Not registered or not rendered yet
			}
			if (!done && ++tries < 25 && getUnitID() == unitId) {
				window.setTimeout(attempt, 100);
			}
		};
		attempt();
		// A rebuilt deck's render shows its first page once it is set up,
		// after we asked for ours: ask again once it has
		for (let delay of [400, 1000]) {
			window.setTimeout(() => {
				if (getUnitID() == unitId && unit()?.getActivePage?.()?.id == pageId) {
					tries = 0;
					attempt();
				}
			}, delay);
		}
		return true;
	}

	/**
	 * One accepted change.
	 *
	 * ops:
	 *   { op: 'addPage', page, afterId? }
	 *   { op: 'setText', pageId, elementId, before, text }
	 *   { op: 'setNotes', pageId, before?, notes }
	 *   { op: 'theme', theme: { background, ink, inkSoft, accent } }
	 *
	 * @return { ok, reason?, pageId? }
	 */
	function apply({ ops, local }: { ops: any[]; local?: boolean }) {
		let current: any = snapshot();
		if (!current) {
			return { ok: false, reason: 'not-loaded' };
		}
		let next = JSON.parse(JSON.stringify(current));
		let body = next.body;
		let show: string | null = null;
		let replaced = 0;
		for (let op of ops || []) {
			if (op.op == 'addPage') {
				let page = JSON.parse(JSON.stringify(op.page));
				// Never two pages with one id
				if (body.pages[page.id]) {
					page.id = newID('page');
				}
				body.pages[page.id] = page;
				let at = op.afterId ? body.pageOrder.indexOf(op.afterId) : -1;
				if (at < 0) {
					body.pageOrder.push(page.id);
				}
				else {
					body.pageOrder.splice(at + 1, 0, page.id);
				}
				show = page.id;
			}
			else if (op.op == 'setText') {
				let el = body.pages[op.pageId]?.pageElements?.[op.elementId];
				if (!el) {
					return { ok: false, reason: 'gone' };
				}
				if (op.before !== undefined && textOf(el) !== op.before) {
					return { ok: false, reason: 'changed' };
				}
				setTextOf(el, op.text);
				show = op.pageId;
			}
			else if (op.op == 'setNotes') {
				let page = body.pages[op.pageId];
				if (!page) {
					return { ok: false, reason: 'gone' };
				}
				if (op.before !== undefined && (page.afNotes || '') !== op.before) {
					return { ok: false, reason: 'changed' };
				}
				page.afNotes = op.notes;
				show = op.pageId;
			}
			else if (op.op == 'deletePage') {
				if (body.pageOrder.length <= 1 || !body.pages[op.pageId]) {
					return { ok: false, reason: body.pages[op.pageId] ? 'last' : 'gone' };
				}
				let at = body.pageOrder.indexOf(op.pageId);
				body.pageOrder.splice(at, 1);
				delete body.pages[op.pageId];
				show = body.pageOrder[Math.min(at, body.pageOrder.length - 1)];
			}
			else if (op.op == 'duplicatePage') {
				let page = body.pages[op.pageId];
				if (!page) {
					return { ok: false, reason: 'gone' };
				}
				let copy = copyPage(page);
				body.pages[copy.id] = copy;
				body.pageOrder.splice(body.pageOrder.indexOf(op.pageId) + 1, 0, copy.id);
				show = copy.id;
			}
			else if (op.op == 'movePage') {
				let at = body.pageOrder.indexOf(op.pageId);
				if (at < 0) {
					return { ok: false, reason: 'gone' };
				}
				let to = Math.max(0, Math.min(body.pageOrder.length - 1, op.to));
				body.pageOrder.splice(at, 1);
				body.pageOrder.splice(to, 0, op.pageId);
				show = op.pageId;
			}
			else if (op.op == 'background') {
				for (let id of op.pageId ? [op.pageId] : body.pageOrder) {
					if (body.pages[id]) {
						body.pages[id].pageBackgroundFill = { rgb: op.color };
					}
				}
				show = op.pageId || null;
			}
			else if (op.op == 'pageSize') {
				let old = next.pageSize || { width: 960, height: 540 };
				let sx = op.width / old.width;
				let sy = op.height / old.height;
				next.pageSize = { width: op.width, height: op.height };
				// Boxes keep their place on the page; text keeps its size
				for (let id of body.pageOrder) {
					for (let el of Object.values<any>(body.pages[id].pageElements || {})) {
						el.left = (el.left || 0) * sx;
						el.width = (el.width || 0) * sx;
						el.top = (el.top || 0) * sy;
						el.height = (el.height || 0) * sy;
						if (el.richText?.rich?.documentStyle?.pageSize) {
							el.richText.rich.documentStyle.pageSize = { width: el.width, height: el.height };
						}
					}
				}
			}
			else if (op.op == 'replace') {
				let count = 0;
				for (let id of body.pageOrder) {
					for (let el of Object.values<any>(body.pages[id].pageElements || {})) {
						count += replaceIn(el, String(op.find || ''), String(op.with ?? ''), !!op.matchCase);
					}
				}
				if (!op.find || !count) {
					return { ok: false, reason: 'none', count: 0 };
				}
				replaced = count;
			}
			else if (op.op == 'slideNumbers') {
				// Toggled: numbers on every slide, or off again
				let on = !body.pageOrder.some((id: string) => Object.values<any>(body.pages[id].pageElements || {}).some(el => el.title == 'slide-number'));
				let size = next.pageSize || { width: 960, height: 540 };
				for (let [i, id] of body.pageOrder.entries()) {
					let page = body.pages[id];
					for (let el of Object.values<any>(page.pageElements || {})) {
						if (el.title == 'slide-number') {
							delete page.pageElements[el.id];
						}
					}
					if (on) {
						let n = textBox(String(i + 1), { left: size.width - 92, top: size.height - 40, width: 60, height: 24 },
							{ fs: 11, color: '#8a93a3', role: 'slide-number', zIndex: 50 });
						n.richText.rich.body.paragraphs[0].paragraphStyle = { horizontalAlign: 3 };
						page.pageElements[n.id] = n;
					}
				}
			}
			else if (op.op == 'theme') {
				let theme = op.theme || {};
				for (let id of body.pageOrder) {
					let page = body.pages[id];
					page.pageBackgroundFill = { rgb: theme.background || '#ffffff' };
					for (let el of Object.values<any>(page.pageElements || {})) {
						if (el.type == ELEMENT.TEXT && el.richText) {
							let title = el.title == 'title' || (el.richText.bl && (el.richText.fs || 0) >= 26);
							let soft = el.title == 'subtitle' || el.title == 'source';
							recolor(el, title ? (theme.ink || '#1e2430') : (soft ? (theme.inkSoft || theme.ink) : (theme.ink || '#1e2430')));
						}
						else if (el.type == ELEMENT.SHAPE && el.title == 'accent' && el.shape?.shapeProperties) {
							el.shape.shapeProperties.shapeBackgroundFill = { rgb: theme.accent || '#7FB9E6' };
						}
					}
				}
				next.afTheme = theme.id || null;
			}
			else {
				return { ok: false, reason: 'unknown op ' + op.op };
			}
		}
		let token = newID('undo');
		let before = current;
		replace(next, show);
		undoStack.push({ token, before, after: JSON.stringify(snapshot()), local: !!local });
		if (undoStack.length > UNDO_DEPTH) {
			undoStack.shift();
		}
		return { ok: true, pageId: show, undoToken: token, replaced };
	}

	/**
	 * Take back the most recent accepted change, and only that one, and only
	 * while the deck is still exactly as that change left it.
	 *
	 * @return { ok, reason? } reason: 'not-last' | 'changed' | 'not-loaded'
	 */
	function undo({ token }: { token?: string } = {}) {
		let top = undoStack[undoStack.length - 1];
		if (!top || (token && top.token != token)) {
			return { ok: false, reason: 'not-last' };
		}
		let now = snapshot();
		if (!now) {
			return { ok: false, reason: 'not-loaded' };
		}
		if (JSON.stringify(now) != top.after) {
			return { ok: false, reason: 'changed' };
		}
		undoStack.pop();
		let active = unit()?.getActivePage?.()?.id || null;
		replace(top.before, top.before.body?.pages?.[active] ? active : null);
		return { ok: true, token: top.token };
	}

	// -- Fit ----------------------------------------------------------------
	//
	// Univer opens a deck at 100% and centres it in a scene wider than the
	// tab, so a 960 px slide in a normal window ran off the right edge. Fit
	// the whole slide with a margin (never above 150%), on load and on resize;
	// ctrl+wheel still zooms by hand

	function fit() {
		let id = getUnitID();
		let render: any = id && injector.get(IRenderManagerService).getRenderUnitById(id);
		let scene = render?.scene;
		let engine = render?.engine;
		let page = (snapshot() as any)?.pageSize;
		if (!scene || !engine?.width || !page?.width) {
			return false;
		}
		let s = Math.min(1.5, (engine.width - 64) / page.width, (engine.height - 48) / page.height);
		if (!(s > 0.05)) {
			return false;
		}
		scene.scale(s, s);
		let view = scene.getViewport(SLIDE_KEY.VIEW);
		if (view) {
			// In scene units: the slide sits centred in the scene
			// ((scene - page) / 2); put that centre in the middle of what the
			// tab shows (engine size / scale). After a beat: scaling fires
			// Univer's own one-shot centring, which uses the unscaled size and
			// would otherwise win
			let center = () => view.scrollToViewportPos({
				viewportScrollX: (scene.width - page.width) / 2 - (engine.width / s - page.width) / 2,
				viewportScrollY: (scene.height - page.height) / 2 - (engine.height / s - page.height) / 2,
			});
			center();
			window.setTimeout(center, 0);
			// Whenever Univer's own centring runs (on a transform change, at a
			// time of its choosing), put ours back after it -- for a short
			// window only, so a later ctrl+wheel zoom is the user's
			let sub = engine.onTransformChange$?.subscribeEvent?.(() => window.setTimeout(center, 0));
			window.setTimeout(() => sub?.unsubscribe?.(), 1500);
		}
		return true;
	}

	let fitTimer: number | null = null;
	function fitSoon(delay = 120) {
		if (fitTimer) {
			clearTimeout(fitTimer);
		}
		fitTimer = window.setTimeout(() => {
			fitTimer = null;
			// The render is created a beat after the unit: try a few times
			let tries = 0;
			let attempt = () => {
				if (!fit() && ++tries < 20) {
					window.setTimeout(attempt, 100);
				}
			};
			attempt();
		}, delay);
	}
	window.addEventListener('resize', () => fitSoon());
	fitSoon(300);

	// -- Speaker notes ------------------------------------------------------
	//
	// Univer's slides have no notes pane. The notes live on the page as
	// afNotes (what the .pptx converter writes as PowerPoint's notes), and are
	// edited here, on the live page object: no rebuild per keystroke

	let notesPane: HTMLElement | null = null;
	let notesBox: HTMLTextAreaElement | null = null;
	let notesPage: string | null = null;

	function activePageID() {
		return unit()?.getActivePage?.()?.id || (snapshot() as any)?.body?.pageOrder?.[0] || null;
	}

	function refreshNotes(force = false) {
		if (!notesBox) {
			return;
		}
		let id = activePageID();
		// Never overwrite what the user is typing
		if (!force && id == notesPage && document.activeElement == notesBox) {
			return;
		}
		notesPage = id;
		let page = id ? unit()?.getPage?.(id) : null;
		notesBox.value = page?.afNotes || '';
		notesBox.disabled = !page;
	}

	function installNotes() {
		if (notesPane) {
			return;
		}
		let doc = document;
		notesPane = doc.createElement('section');
		notesPane.className = 'af-slide-notes';
		let head = doc.createElement('button');
		head.type = 'button';
		head.className = 'af-slide-notes-head';
		head.textContent = strings['notes-label'] || 'Speaker notes';
		head.setAttribute('aria-expanded', 'true');
		head.addEventListener('click', () => {
			let open = !notesPane!.classList.toggle('collapsed');
			head.setAttribute('aria-expanded', String(open));
			doc.documentElement.classList.toggle('af-notes-collapsed', !open);
			window.dispatchEvent(new Event('resize'));
		});
		notesBox = doc.createElement('textarea');
		notesBox.className = 'af-slide-notes-text';
		notesBox.placeholder = strings['notes-placeholder'] || '';
		notesBox.addEventListener('input', () => {
			let page = notesPage ? unit()?.getPage?.(notesPage) : null;
			if (!page) {
				return;
			}
			page.afNotes = notesBox!.value;
			// The document's own save timer: a flush or closing the tab then
			// takes the last words typed here too
			if (saveSoon) {
				saveSoon();
			}
			else {
				save();
			}
		});
		// Keys typed here are for the notes, not the slide editor's shortcuts
		notesBox.addEventListener('keydown', e => e.stopPropagation());
		notesPane.append(head, notesBox);
		doc.body.append(notesPane);
		doc.documentElement.classList.add('af-has-notes');
		window.dispatchEvent(new Event('resize'));
		refreshNotes(true);
		// Follows the slide being shown. Polled: Univer's slide switch has no
		// event of its own we can rely on across versions (setTimeout, never
		// requestAnimationFrame -- it does not fire in an unpainted XUL iframe)
		let tick = () => {
			refreshNotes();
			window.setTimeout(tick, 400);
		};
		window.setTimeout(tick, 400);
	}
	installNotes();

	/**
	 * ⌘Z / Ctrl+Z straight after accepting: take the change back (chrome is
	 * told, so its card goes back to pending). Once the user has edited past
	 * it, the key is Univer's again.
	 */
	window.addEventListener('keydown', (event: KeyboardEvent) => {
		if (!post || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.key.toLowerCase() != 'z') {
			return;
		}
		if (!undoLast()) {
			return;
		}
		event.preventDefault();
		event.stopImmediatePropagation();
	}, true);

	/**
	 * Take back the last change of ours if nothing was edited since: a menu
	 * bar change here, an accepted proposal through chrome (so its card goes
	 * back to pending).
	 *
	 * @return whether there was one to take back
	 */
	function undoLast() {
		let top = undoStack[undoStack.length - 1];
		if (!top || JSON.stringify(snapshot()) != top.after) {
			return false;
		}
		if (top.local) {
			undo({ token: top.token });
		}
		else if (post) {
			post('office:slides-undo', { token: top.token });
		}
		else {
			return false;
		}
		return true;
	}

	let menubar = post ? createSlidesMenubar({
		apply: (ops: any[]) => apply({ ops, local: true }),
		describe: () => describe(),
		activePage: () => activePageID(),
		exec: (id: string, params: any = {}) => injector.get(ICommandService).executeCommand(id, { unitId: getUnitID(), ...params }),
		post,
		fit: () => fit(),
		undo: () => undoLast(),
		newPage: () => buildPage({ title: '', layout: 'bullets', bullets: [] }, (snapshot() as any)?.pageSize),
		toggleNotes: () => (notesPane?.querySelector('.af-slide-notes-head') as HTMLElement | null)?.click(),
		notesOpen: () => !!notesPane && !notesPane.classList.contains('collapsed'),
	}) : null;

	return {
		methods: {
			slidesDescribe: () => describe(),
			slidesApply: (args: any) => apply(args),
			slidesShow: ({ pageId }: any) => show(pageId),
			// The pages in order, as drawn for presenting and PDF (officeSlides.js)
			slidesSnapshot: () => {
				let snap: any = snapshot();
				if (!snap) {
					return null;
				}
				let order: string[] = snap.body?.pageOrder || [];
				return {
					pageSize: snap.pageSize || { width: 960, height: 540 },
					active: activePageID(),
					pages: order.map(id => snap.body.pages[id]).filter(Boolean),
				};
			},
			slidesUndo: (args: any) => undo(args),
			// The menu bar (slides/menubar.ts), for tests and chrome's menus
			slidesMenu: ({ id }: any) => menubar?.runByID(id),
			// File > Import slides: another .pptx's slides after this one,
			// as one change (one undo)
			slidesImport: async ({ bytes }: any) => {
				let deck = await pptxToDeck(new Uint8Array(bytes));
				let built: any = deckToSlides(deck, 'import', '', () => null);
				if (!built) {
					return { ok: false, reason: 'empty' };
				}
				let after = activePageID();
				let ops = built.body.pageOrder.map((id: string) => {
					let page = { ...built.body.pages[id], id: newID('page') };
					let op = { op: 'addPage', page, afterId: after };
					after = page.id;
					return op;
				});
				let result: any = apply({ ops, local: true });
				return { ...result, count: ops.length };
			},
			slidesMenuItems: () => menubar?.items() || [],
			slidesFit: () => fit(),
			// For tests: how the slide sits in the tab
			slidesView: () => {
				let id = getUnitID();
				let render: any = id && injector.get(IRenderManagerService).getRenderUnitById(id);
				let view = render?.scene?.getViewport?.(SLIDE_KEY.VIEW);
				return {
					canvasWidth: render?.engine?.width, canvasHeight: render?.engine?.height,
					sceneWidth: render?.scene?.width, sceneHeight: render?.scene?.height,
					scale: render?.scene?.scaleX, page: (snapshot() as any)?.pageSize,
					scrollX: view?.viewportScrollX, scrollY: view?.viewportScrollY,
				};
			},
			// For tests and scripted edits: what typing in the pane does
			slidesTypeNotes: ({ text }: any) => {
				refreshNotes(true);
				notesBox!.value = text;
				notesBox!.dispatchEvent(new Event('input'));
				return notesPage;
			},
			slidesBuildPage: ({ spec }: any) => buildPage(spec, (snapshot() as any)?.pageSize),
		} as Record<string, (args: any) => any>,
	};
}
