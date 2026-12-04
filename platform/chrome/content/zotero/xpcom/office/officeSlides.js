/*
	***** BEGIN LICENSE BLOCK *****

	Copyright © 2026 Ahafrog

	This file is part of Zotero.

	Zotero is free software: you can redistribute it and/or modify
	it under the terms of the GNU Affero General Public License as published by
	the Free Software Foundation, either version 3 of the License, or
	(at your option) any later version.

	Zotero is distributed in the hope that it will be useful,
	but WITHOUT ANY WARRANTY; without even the implied warranty of
	MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
	GNU Affero General Public License for more details.

	You should have received a copy of the GNU Affero General Public License
	along with Zotero.  If not, see <http://www.gnu.org/licenses/>.

	***** END LICENSE BLOCK *****
*/

/**
 * AI in slide decks, with the document review's rules: the model proposes,
 * the user accepts or rejects each proposal, nothing reaches the deck before.
 *
 *   - 生成大纲→幻灯片: an outline from a prompt, the project's papers or one
 *     of the project's documents; one proposed slide per outline entry,
 *     previewed, accepted one by one (in outline order);
 *   - 润色 / 精简: the current slide's text boxes, one proposal each;
 *   - 演讲者备注: speaker notes per slide (carried into the .pptx notes);
 *   - 从论文生成组会汇报: a talk grounded in the project's papers, with [n]
 *     citations and a references slide formatted from the library;
 *   - 统一风格: one of the app's palette themes for the whole deck.
 *
 * Proposals live in the .pptx's ahafrog/review.json part ({ kind: 'slides',
 * proposals }), so a pass left half-reviewed is still there next time.
 * The host's slides.ts applies an accepted proposal after checking that
 * what it changes is still what the model saw.
 *
 * @namespace
 */
Ahafrog.Office.Slides = new function () {
	let t = (id, args) => Ahafrog.AF.Proposals.t(id, args);
	let make = (...args) => Ahafrog.AF.Proposals.make(...args);

	// The app palette (themes/_ahafrog-palette.scss): a soft ground, ink, and
	// the full colour as accent bar
	this.THEMES = [
		{ id: 'sky', accent: '#7FB9E6', background: '#F1F7FC', ink: '#1E2430', inkSoft: '#4A5363' },
		{ id: 'butter', accent: '#F4D77A', background: '#FEFAEE', ink: '#1E2430', inkSoft: '#4A5363' },
		{ id: 'pink', accent: '#F98BA9', background: '#FEF2F5', ink: '#1E2430', inkSoft: '#4A5363' },
		{ id: 'lavender', accent: '#D6BEEA', background: '#F9F5FC', ink: '#1E2430', inkSoft: '#4A5363' },
		{ id: 'matcha', accent: '#B7C96A', background: '#F6F9EE', ink: '#1E2430', inkSoft: '#4A5363' },
		{ id: 'tangerine', accent: '#FF8F45', background: '#FFF4EC', ink: '#1E2430', inkSoft: '#4A5363' },
		{ id: 'night', accent: '#7FB9E6', background: '#1E2430', ink: '#F7F9FC', inkSoft: '#C9D1DC' },
	];

	function complete(system, user, options = {}) {
		return Ahafrog.Office.AI._complete(system, user, Object.assign({ surface: 'office' }, options));
	}

	function language(text) {
		if (/[一-鿿]/.test(text || '')) {
			return 'Chinese';
		}
		return /^zh/i.test(Zotero.locale || '') ? 'Chinese' : 'the language of the request';
	}

	async function ensureModel() {
		if (!await Ahafrog.AI.Provider.isConfigured()) {
			throw Ahafrog.Office.AI.userError('office-ai-not-configured');
		}
	}

	// -- Panel and persistence --

	this.restore = function (instance, json) {
		let items = [];
		if (json) {
			try {
				let data = JSON.parse(json);
				if (data?.kind == 'slides' && Array.isArray(data.proposals)) {
					items = data.proposals;
				}
			}
			catch (e) {
				Zotero.logError(new Error('Office.Slides: unreadable proposals part: ' + e));
			}
		}
		instance._slidesTheme = null;
		if (instance.proposals) {
			instance.proposals.items = items;
			instance.proposals.render();
			instance._slidesCountChanged?.();
		}
	};

	this.createPanel = function (instance, parent) {
		let panel = new Ahafrog.AF.Proposals.Panel(parent, {
			title: t('slides-ai-panel-title'),
			empty: t('slides-ai-empty'),
			className: 'af-slides-proposals',
			apply: p => this.apply(instance, p),
			undo: p => this.undo(instance, p),
			preview: (doc, p) => this.preview(doc, instance, p),
			onSelect: (p) => {
				let pageId = p.data?.pageId || p.data?.addedPageId;
				if (pageId) {
					instance.call('slidesShow', { pageId }).catch(() => {});
				}
			},
			onChange: () => {
				instance._slidesCountChanged?.();
				return this.save(instance);
			},
			onToggle: open => instance._slidesToggle?.classList.toggle('active', open),
		});
		return panel;
	};

	this.save = async function (instance) {
		let json = JSON.stringify({ version: 1, kind: 'slides', proposals: instance.proposals.serialize() });
		try {
			await instance.call('setReview', { json });
		}
		catch (e) {
			Zotero.logError(e);
		}
	};

	// -- Applying --

	/**
	 * @return {Promise<Boolean>} false when the deck no longer matches
	 */
	this.apply = async function (instance, p) {
		let d = p.data || {};
		let ops;
		if (p.kind == 'slide-new') {
			ops = [{ op: 'addPage', page: d.page, afterId: await afterIdFor(instance, p) }];
		}
		else if (p.kind == 'slide-text') {
			ops = [{ op: 'setText', pageId: d.pageId, elementId: d.elementId, before: d.before, text: d.after }];
		}
		else if (p.kind == 'slide-notes') {
			ops = [{ op: 'setNotes', pageId: d.pageId, before: d.before, notes: d.notes }];
		}
		else if (p.kind == 'slide-theme') {
			ops = [{ op: 'theme', theme: d.theme }];
		}
		else {
			return false;
		}
		let result = await instance.call('slidesApply', { ops });
		if (!result?.ok) {
			return false;
		}
		d.undoToken = result.undoToken || null;
		if (p.kind == 'slide-new') {
			d.addedPageId = result.pageId;
			await recordAccept(instance, p);
		}
		if (p.kind == 'slide-theme') {
			instance._slidesTheme = d.theme;
		}
		return true;
	};

	/**
	 * Take an accepted change back out of the deck (the panel offers only the
	 * most recent one; the host refuses if the deck was edited since).
	 *
	 * @return {Promise<Boolean>}
	 */
	this.undo = async function (instance, p) {
		let d = p.data || {};
		if (!d.undoToken) {
			return false;
		}
		let result = await instance.call('slidesUndo', { token: d.undoToken });
		if (!result?.ok) {
			return false;
		}
		delete d.undoToken;
		delete d.addedPageId;
		if (p.kind == 'slide-theme') {
			instance._slidesTheme = null;
		}
		return true;
	};

	/**
	 * ⌘Z in the deck right after accepting (the host checked that nothing was
	 * edited since): the same as the panel's Undo.
	 */
	this.undoFromKey = async function (instance, token) {
		let last = instance.proposals?.lastAccepted();
		if (last && last.data?.undoToken == token) {
			await instance.proposals.undo(last.id);
		}
	};

	/**
	 * A new slide goes after the last slide already accepted from its own
	 * outline, so accepting in any order keeps the outline's order.
	 */
	async function afterIdFor(instance, p) {
		let pass = instance.proposals.items.filter(q => q.data?.pass == p.data.pass);
		let index = pass.indexOf(p);
		let deck = await instance.call('slidesDescribe');
		let present = new Set((deck?.pages || []).map(pg => pg.id));
		for (let i = index - 1; i >= 0; i--) {
			let id = pass[i].data?.addedPageId;
			if (pass[i].status == 'accepted' && id && present.has(id)) {
				return id;
			}
		}
		// Before the first already-placed later one, else at the end
		for (let i = index + 1; i < pass.length; i++) {
			let id = pass[i].data?.addedPageId;
			if (pass[i].status == 'accepted' && id && present.has(id)) {
				let order = deck.pages.map(pg => pg.id);
				let at = order.indexOf(id);
				return at > 0 ? order[at - 1] : null;
			}
		}
		return null;
	}

	// -- Previews --

	/**
	 * A slide drawn small from its page JSON: boxes at their places, text at
	 * a quarter size. Read-only HTML, nothing from the page runs.
	 */
	this.pagePreview = function (doc, page, pageSize = { width: 960, height: 540 }) {
		let scale = 0.26;
		let box = make(doc, 'div', 'af-slide-preview');
		box.style.width = Math.round(pageSize.width * scale) + 'px';
		box.style.height = Math.round(pageSize.height * scale) + 'px';
		box.style.background = page?.pageBackgroundFill?.rgb || '#ffffff';
		let elements = Object.values(page?.pageElements || {}).sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
		for (let el of elements) {
			let node = make(doc, 'div', 'af-slide-preview-el');
			node.style.left = (el.left || 0) * scale + 'px';
			node.style.top = (el.top || 0) * scale + 'px';
			node.style.width = (el.width || 0) * scale + 'px';
			node.style.height = (el.height || 0) * scale + 'px';
			if (el.type == 2 && el.richText) {
				node.textContent = pageText(el);
				node.style.fontSize = Math.max(5, (el.richText.fs || 18) * scale * 1.33) + 'px';
				node.style.fontWeight = el.richText.bl ? '700' : '400';
				node.style.color = el.richText.cl?.rgb || '#1e2430';
			}
			else if (el.type == 0) {
				node.style.background = el.shape?.shapeProperties?.shapeBackgroundFill?.rgb || 'transparent';
				node.textContent = el.shape?.text || '';
			}
			else {
				node.classList.add('af-slide-preview-image');
			}
			box.append(node);
		}
		return box;
	};

	// -- Showing and printing --
	//
	// Univer's open-source slides have no presentation mode and no PDF. Both
	// draw the deck from its pages here, at full size: the same boxes, text
	// sizes and colours that go into the .pptx

	const SHOW_FONT = '-apple-system, "Helvetica Neue", Helvetica, Arial, "PingFang SC", '
		+ '"Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

	function pageText(el) {
		let rt = el.richText || {};
		return rt.text ?? rt.rich?.body?.dataStream?.replace(/\r\n?$/, '').replace(/\r/g, '\n') ?? '';
	}

	/**
	 * One page as positioned HTML, scale 1 being the page's own px.
	 * Read-only: text goes in as text, and only data: images are drawn.
	 */
	this.renderPage = function (doc, page, pageSize, scale) {
		let ns = 'http://www.w3.org/1999/xhtml';
		let box = doc.createElementNS(ns, 'div');
		box.className = 'af-slide-page';
		Object.assign(box.style, {
			position: 'relative',
			overflow: 'hidden',
			width: pageSize.width * scale + 'px',
			height: pageSize.height * scale + 'px',
			background: page?.pageBackgroundFill?.rgb || '#ffffff',
			fontFamily: SHOW_FONT,
		});
		let elements = Object.values(page?.pageElements || {}).sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
		for (let el of elements) {
			let node = doc.createElementNS(ns, 'div');
			Object.assign(node.style, {
				position: 'absolute',
				boxSizing: 'border-box',
				overflow: 'hidden',
				whiteSpace: 'pre-wrap',
				overflowWrap: 'break-word',
				lineHeight: '1.25',
				left: (el.left || 0) * scale + 'px',
				top: (el.top || 0) * scale + 'px',
				width: (el.width || 0) * scale + 'px',
				height: (el.height || 0) * scale + 'px',
			});
			if (el.type == 2 && el.richText) {
				let rt = el.richText;
				node.textContent = pageText(el);
				// fs is in points, as in the .pptx; the page is 96 px to the inch
				node.style.fontSize = (rt.fs || 18) * 96 / 72 * scale + 'px';
				node.style.fontWeight = rt.bl ? '700' : '400';
				node.style.fontStyle = rt.it ? 'italic' : 'normal';
				node.style.color = rt.cl?.rgb || '#1e2430';
			}
			else if (el.type == 0) {
				node.style.background = el.shape?.shapeProperties?.shapeBackgroundFill?.rgb || 'transparent';
				if (el.shape?.shapeType == 'ellipse') {
					node.style.borderRadius = '50%';
				}
				node.textContent = el.shape?.text || '';
			}
			else if (el.type == 1) {
				let url = String(el.image?.imageProperties?.contentUrl || '');
				if (url.startsWith('data:image/')) {
					let img = doc.createElementNS(ns, 'img');
					img.src = url;
					Object.assign(img.style, { width: '100%', height: '100%', objectFit: 'fill', display: 'block' });
					node.append(img);
				}
			}
			box.append(node);
		}
		return box;
	};

	/**
	 * The deck full screen, from the slide being edited (or the first):
	 * → Space PageDown or a click for the next slide, ← PageUp for the one
	 * before, Home/End, Esc to stop.
	 */
	this.present = async function (instance, { from } = {}) {
		let deck = await instance.call('slidesSnapshot');
		if (!deck?.pages?.length) {
			return null;
		}
		let win = instance._window;
		let doc = win.document;
		let ns = 'http://www.w3.org/1999/xhtml';
		let overlay = doc.createElementNS(ns, 'div');
		overlay.className = 'af-slide-show';
		overlay.setAttribute('role', 'dialog');
		overlay.tabIndex = -1;
		Object.assign(overlay.style, {
			position: 'fixed', inset: '0', zIndex: '2147483000', background: '#000',
			display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'none',
		});
		let counter = doc.createElementNS(ns, 'div');
		Object.assign(counter.style, {
			position: 'absolute', right: '16px', bottom: '10px', color: 'rgba(255,255,255,.45)',
			font: '12px ' + SHOW_FONT,
		});
		let index = Math.max(0, deck.pages.findIndex(pg => pg.id == (from || deck.active)));
		let wasFull = win.fullScreen;
		let draw = () => {
			let scale = Math.min(win.innerWidth / deck.pageSize.width, win.innerHeight / deck.pageSize.height);
			overlay.replaceChildren(this.renderPage(doc, deck.pages[index], deck.pageSize, scale), counter);
			counter.textContent = `${index + 1} / ${deck.pages.length}`;
		};
		let go = (i) => {
			index = Math.min(deck.pages.length - 1, Math.max(0, i));
			draw();
		};
		let stop = () => {
			win.removeEventListener('keydown', onKey, true);
			win.removeEventListener('resize', draw);
			overlay.remove();
			if (!wasFull) {
				win.fullScreen = false;
			}
			// Back in the editor on the slide last shown
			instance.call('slidesShow', { pageId: deck.pages[index].id }).catch(() => {});
		};
		let onKey = (event) => {
			let keys = {
				ArrowRight: () => go(index + 1), ArrowDown: () => go(index + 1), PageDown: () => go(index + 1),
				' ': () => go(index + 1), Enter: () => go(index + 1),
				ArrowLeft: () => go(index - 1), ArrowUp: () => go(index - 1), PageUp: () => go(index - 1),
				Backspace: () => go(index - 1),
				Home: () => go(0), End: () => go(deck.pages.length - 1),
				Escape: stop,
			};
			if (keys[event.key]) {
				event.preventDefault();
				event.stopPropagation();
				keys[event.key]();
			}
		};
		overlay.addEventListener('click', () => go(index + 1));
		overlay.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			go(index - 1);
		});
		win.addEventListener('keydown', onKey, true);
		win.addEventListener('resize', draw);
		(doc.body || doc.documentElement).append(overlay);
		if (!wasFull) {
			win.fullScreen = true;
		}
		draw();
		overlay.focus();
		return { overlay, go, stop, index: () => index };
	};

	/**
	 * The deck as a PDF beside the .pptx, one page per slide at the slide's
	 * own size, drawn as present() draws it.
	 *
	 * @return {Promise<String>} the path written
	 */
	/**
	 * Print the deck: the slides drawn into the host's own page, shown only
	 * to the printer, at the slide's size and with no margins.
	 *
	 * @param {Object} [options]
	 * @param {String} [options.toFile] - a PDF path, printed without a dialog
	 */
	this.print = async function (instance, { toFile } = {}) {
		let deck = await instance.call('slidesSnapshot');
		if (!deck?.pages?.length) {
			throw Ahafrog.Office.AI.userError('slides-pdf-empty');
		}
		let hostDoc = instance._iframe.contentWindow.document;
		let { width, height } = deck.pageSize;
		let style = hostDoc.createElement('style');
		style.textContent = `@media screen { .af-print-deck { display: none; } }
			@media print {
				@page { size: ${width / 96}in ${height / 96}in; margin: 0; }
				html, body { margin: 0 !important; padding: 0 !important; overflow: visible !important;
					height: auto !important; background: none !important; }
				body > :not(.af-print-deck) { display: none !important; }
				.af-print-deck > .af-slide-page { break-after: page; }
			}`;
		let sheet = hostDoc.createElement('div');
		sheet.className = 'af-print-deck';
		for (let page of deck.pages) {
			sheet.append(this.renderPage(hostDoc, page, deck.pageSize, 1));
		}
		hostDoc.head.append(style);
		hostDoc.body.append(sheet);
		try {
			let settings = Cc['@mozilla.org/gfx/printsettings-service;1']
				.getService(Ci.nsIPrintSettingsService)
				.createNewPrintSettings();
			if (toFile) {
				settings.printSilent = true;
				settings.outputDestination = Ci.nsIPrintSettings.kOutputDestinationFile;
				settings.outputFormat = Ci.nsIPrintSettings.kOutputFormatPDF;
				settings.toFileName = toFile;
			}
			settings.paperSizeUnit = Ci.nsIPrintSettings.kPaperSizeInches;
			settings.paperWidth = width / 96;
			settings.paperHeight = height / 96;
			settings.orientation = Ci.nsIPrintSettings.kPortraitOrientation;
			settings.marginTop = settings.marginBottom = settings.marginLeft = settings.marginRight = 0;
			settings.unwriteableMarginTop = settings.unwriteableMarginBottom = 0;
			settings.unwriteableMarginLeft = settings.unwriteableMarginRight = 0;
			settings.headerStrLeft = settings.headerStrCenter = settings.headerStrRight = '';
			settings.footerStrLeft = settings.footerStrCenter = settings.footerStrRight = '';
			settings.printBGColors = true;
			settings.printBGImages = true;
			settings.shrinkToFit = false;
			settings.scaling = 1;
			await instance._iframe.browsingContext.print(settings);
		}
		catch (e) {
			// Cancelled in the system dialog
			if (toFile || !/abort/i.test(String(e?.name || e))) {
				throw e;
			}
		}
		finally {
			sheet.remove();
			style.remove();
		}
	};

	/**
	 * The deck as a PDF beside the .pptx, one page per slide at the slide's
	 * own size, drawn as present() draws it.
	 *
	 * @return {Promise<String>} the path written
	 */
	this.exportPDF = async function (instance, { reveal = true } = {}) {
		let dir = PathUtils.parent(instance.file);
		let stem = Ahafrog.Office.titleOf(instance.file);
		let path = PathUtils.join(dir, `${stem}.pdf`);
		for (let n = 2; await IOUtils.exists(path); n++) {
			path = PathUtils.join(dir, `${stem} ${n}.pdf`);
		}
		await this.print(instance, { toFile: path });
		if (reveal) {
			Zotero.File.reveal(path);
		}
		return path;
	};

	/**
	 * The deck menu bar's items that need the app (host slides/menubar.ts).
	 *
	 * @param {Object} data - { action, ... }
	 */
	this.menu = async function (instance, data) {
		let win = instance._window;
		try {
			switch (data.action) {
				case 'new-deck': {
					if (!instance.collection) {
						throw Ahafrog.Office.AI.userError('slides-ai-no-project');
					}
					await Ahafrog.Office.create(instance.collection, 'slides',
						Zotero.ftl.formatValueSync('office-new-slides-default'), win);
					break;
				}
				case 'import': {
					let path = await pickFile(win, 'open', 'pptx');
					if (path) {
						let bytes = await IOUtils.read(path);
						let result = await instance.call('slidesImport', { bytes }, 120000);
						if (!result?.ok) {
							throw Ahafrog.Office.AI.userError('office-import-unsupported');
						}
					}
					break;
				}
				case 'download-pptx': {
					let path = await pickFile(win, 'save', 'pptx', PathUtils.filename(instance.file));
					if (path) {
						await instance.flush();
						await IOUtils.copy(instance.file, path);
					}
					break;
				}
				case 'pdf':
					await instance.flush();
					await this.exportPDF(instance);
					break;
				case 'open-external':
					await instance.flush();
					Zotero.launchFile(instance.file);
					break;
				case 'reveal':
					Zotero.File.reveal(instance.file);
					break;
				case 'print':
					await this.print(instance);
					break;
				case 'present': {
					let deck = data.fromStart ? await instance.call('slidesSnapshot') : null;
					await this.present(instance, { from: deck?.pages?.[0]?.id });
					break;
				}
				case 'fullscreen':
					win.fullScreen = !win.fullScreen;
					break;
				case 'ai':
					if (this.ACTIONS.includes(data.ai)) {
						instance.proposals?.toggle?.(true);
						await this.run(instance, data.ai);
					}
					break;
			}
		}
		catch (e) {
			Zotero.logError(e);
			Ahafrog.AF.Mascot?.toast(win, {
				mood: 'sad',
				message: e.userMessage || t('office-ai-failed'),
				duration: 5000,
			});
		}
	};

	async function pickFile(win, mode, ext, defaultName) {
		let { FilePicker } = ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');
		let fp = new FilePicker();
		fp.init(win, '', mode == 'save' ? fp.modeSave : fp.modeOpen);
		if (defaultName) {
			fp.defaultString = defaultName;
		}
		fp.defaultExtension = ext;
		fp.appendFilter('PowerPoint', '*.' + ext);
		let rv = await fp.show();
		return rv == fp.returnOK || rv == fp.returnReplace ? fp.file : null;
	}

	/**
	 * Present and Export PDF, on the office bar of a deck.
	 */
	this.buildBar = function (instance, bar) {
		let doc = bar.ownerDocument;
		let ns = 'http://www.w3.org/1999/xhtml';
		let fail = (e) => {
			Zotero.logError(e);
			Ahafrog.AF.Mascot?.toast(instance._window, {
				mood: 'sad',
				message: e.userMessage || t('slides-pdf-failed'),
				duration: 5000,
			});
		};
		let present = doc.createElementNS(ns, 'button');
		present.className = 'af-btn af-btn-bare af-slides-present';
		present.textContent = t('slides-present');
		present.addEventListener('click', () => this.present(instance).catch(fail));
		let pdf = doc.createElementNS(ns, 'button');
		pdf.className = 'af-btn af-btn-bare af-slides-pdf';
		pdf.textContent = t('slides-export-pdf');
		pdf.addEventListener('click', async () => {
			pdf.disabled = true;
			try {
				await instance.flush();
				await this.exportPDF(instance);
			}
			catch (e) {
				fail(e);
			}
			finally {
				pdf.disabled = false;
			}
		});
		bar.append(present, pdf);
		return { present, pdf };
	};

	this.preview = function (doc, instance, p) {
		let d = p.data || {};
		if (p.kind == 'slide-new') {
			let wrap = make(doc, 'div', 'af-proposal-body');
			wrap.append(this.pagePreview(doc, d.page, d.pageSize));
			// What to check before accepting, said on the card
			let spec = d.spec || {};
			if (spec.unsupported?.length) {
				wrap.append(make(doc, 'div', 'af-proposal-note af-slide-warning',
					t('slides-ai-unsupported', { figures: spec.unsupported.join(', ') })));
			}
			if (spec.unknownCites?.length) {
				wrap.append(make(doc, 'div', 'af-proposal-note af-slide-warning',
					t('slides-ai-unknown-cites', { cites: spec.unknownCites.map(n => `[${n}]`).join(' ') })));
			}
			if (spec.uncited) {
				wrap.append(make(doc, 'div', 'af-proposal-note af-slide-warning', t('slides-ai-uncited')));
			}
			if (d.page?.afNotes) {
				wrap.append(make(doc, 'div', 'af-proposal-note', t('slides-ai-notes-label') + ' ' + d.page.afNotes));
			}
			return wrap;
		}
		if (p.kind == 'slide-text') {
			return Ahafrog.AF.Proposals.diff(doc, d.before, d.after);
		}
		if (p.kind == 'slide-notes') {
			return d.before
				? Ahafrog.AF.Proposals.diff(doc, d.before, d.notes)
				: make(doc, 'div', 'office-review-diff af-proposal-text', d.notes);
		}
		if (p.kind == 'slide-theme') {
			let wrap = make(doc, 'div', 'af-proposal-body');
			if (d.sample) {
				wrap.append(this.pagePreview(doc, d.sample, d.pageSize));
			}
			return wrap;
		}
		return null;
	};

	// -- Actions --

	this.run = async function (instance, action) {
		try {
			switch (action) {
				case 'outline':
					return await this.showOutline(instance);
				case 'polish':
				case 'shorten':
					return await this.rewriteSlide(instance, action);
				case 'notes':
					return await this.speakerNotes(instance);
				case 'report':
					return await this.groupReport(instance);
				case 'theme':
					return this.showThemes(instance);
			}
		}
		catch (e) {
			Zotero.logError(e);
			instance.proposals?.showWork(null);
			Ahafrog.AF.Mascot?.toast(instance._window, {
				mood: 'sad',
				message: e.userMessage || t('office-ai-failed'),
				duration: 5000,
			});
		}
		return null;
	};

	/**
	 * The outline box: a prompt, and where the content comes from.
	 */
	this.showOutline = async function (instance) {
		let panel = instance.proposals;
		let doc = panel.doc;
		let box = make(doc, 'div', 'office-ai-create af-slides-outline');
		box.append(make(doc, 'div', 'office-ai-choices-title', t('slides-ai-outline-title')));
		let input = make(doc, 'textarea', 'office-ai-create-input');
		input.rows = 3;
		input.placeholder = t('slides-ai-outline-placeholder');
		let source = make(doc, 'select', 'af-proposals-select');
		let add = (value, label) => {
			let o = make(doc, 'option', '', label);
			o.value = value;
			source.append(o);
		};
		add('prompt', t('slides-ai-source-prompt'));
		if (instance.collection) {
			add('papers', t('slides-ai-source-papers'));
			try {
				for (let entry of (await Ahafrog.Office.list(instance.collection)).filter(e => e.kind == 'doc').slice(0, 12)) {
					add('doc:' + entry.path, t('slides-ai-source-doc', { title: entry.title }));
				}
			}
			catch (e) {
				Zotero.logError(e);
			}
		}
		let count = make(doc, 'input', 'af-proposals-number');
		count.type = 'number';
		count.min = '3';
		count.max = '20';
		count.value = '6';
		count.title = t('slides-ai-count');
		let row = make(doc, 'div', 'af-proposals-row');
		row.append(source, count);
		let buttons = make(doc, 'div', 'office-review-buttons');
		let go = make(doc, 'button', 'af-btn af-proposals-go', t('slides-ai-outline-go'));
		let cancel = make(doc, 'button', 'af-btn af-btn-bare', t('proposal-cancel'));
		cancel.addEventListener('click', () => panel.showWork(null));
		go.addEventListener('click', () => {
			let prompt = input.value.trim();
			let from = source.value;
			if (!prompt && from == 'prompt') {
				input.focus();
				return;
			}
			this.outline(instance, { prompt, source: from, count: Number(count.value) || 6 })
				.catch((e) => {
					Zotero.logError(e);
					panel.showWork(null);
					Ahafrog.AF.Mascot?.toast(instance._window, { mood: 'sad', message: e.userMessage || t('office-ai-failed') });
				});
		});
		buttons.append(go, cancel);
		box.append(input, row, buttons);
		panel.showWork(box);
		input.focus();
		return box;
	};

	/**
	 * Text of a project document (.docx): its paragraphs, from the Office
	 * XML every writer of the file keeps current.
	 */
	this.documentText = async function (path, max = 12000) {
		let reader = Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
		reader.open(Zotero.File.pathToFile(path));
		try {
			let xml = Zotero.File.getContents(reader.getInputStream('word/document.xml'), 'utf-8');
			let paragraphs = xml.split(/<\/w:p>/).map(p => (p.match(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g) || [])
				.map(run => run.replace(/<[^>]+>/g, ''))
				.join(''))
				.map(p => p.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim())
				.filter(Boolean);
			let text = paragraphs.join('\n');
			return text.length > max ? text.slice(0, max) + '…' : text;
		}
		finally {
			reader.close();
		}
	};

	function paperListing(papers) {
		return papers.map((p, i) => {
			let lines = [`[${i + 1}] ${p.item.getDisplayTitle()} (${p.item.firstCreator || ''}, ${p.year})`];
			if (p.abstract) {
				lines.push('Abstract: ' + p.abstract.slice(0, 600));
			}
			if (p.passage) {
				lines.push('Passage: ' + p.passage.slice(0, 500));
			}
			return lines.join('\n');
		}).join('\n\n');
	}
	this.paperListing = paperListing;

	const DECK_FORMAT = 'Reply with JSON only: {"slides": [{"title": "...", "layout": "title"|"section"|"bullets", '
		+ '"bullets": ["..."], "notes": "what the speaker says, 2-4 sentences"}]}. The first slide uses layout "title" '
		+ 'with the talk title and a one-line subtitle in bullets. 3-6 short bullets per content slide, no markdown.';

	// [1], [1, 3], [1，3], [1、3]
	const CITE = /\[(\d+(?:\s*[,，、]\s*\d+)*)\]/g;
	// A figure: a number with its decimals, thousands and percent sign
	const FIGURE = /(?<![\d.,])(\d+(?:[.,]\d+)*|\.\d+)(\s*%)?/g;

	/**
	 * The figures in a text worth checking against a source: decimals,
	 * percentages and numbers of two or more digits. A bare 1-9 is too often
	 * "Study 2" or "3 experiments" to say anything.
	 *
	 * @return {Map<Number, String>} value -> as written
	 */
	function figures(text) {
		let out = new Map();
		for (let m of String(text || '').replace(CITE, ' ').matchAll(FIGURE)) {
			let written = m[1].replace(/,(?=\d{3}(?!\d))/g, '');
			if (written.includes(',')) {
				// "1,2" is a list, not a number
				continue;
			}
			let value = Number(written);
			if (!Number.isFinite(value) || (!m[2] && !written.includes('.') && written.length < 2)) {
				continue;
			}
			out.set(value, m[0].trim());
		}
		return out;
	}
	this.figures = figures;

	/**
	 * Hold a model's deck to what it was given.
	 *
	 *   - a citation [n] with no paper n is taken out of the text (and named
	 *     on the proposal): a reference to nothing is worse than none;
	 *   - each slide keeps the papers it cites, for the line of sources at its
	 *     foot and for the ledger;
	 *   - a figure on a slide that appears nowhere in what the model was given
	 *     is named on the proposal, for the user to check before accepting.
	 *
	 * @param {Object[]} specs - from parseDeck; changed in place
	 * @param {Object[]} papers - as numbered in the prompt (may be empty)
	 * @param {String} given - everything the model was shown
	 */
	function groundDeck(specs, papers, given) {
		let known = figures(given);
		for (let spec of specs) {
			let cited = new Set();
			let unknown = new Set();
			let clean = text => String(text || '').replace(CITE, (whole, list) => {
				let kept = list.split(/\s*[,，、]\s*/).map(Number).filter((n) => {
					if (papers[n - 1]) {
						cited.add(n);
						return true;
					}
					unknown.add(n);
					return false;
				});
				return kept.length ? `[${kept.join(', ')}]` : '';
			})
				.replace(/[ \t]{2,}/g, ' ')
				.replace(/\s+([。，．.,;；])/g, '$1')
				.trim();
			spec.title = clean(spec.title);
			spec.bullets = spec.bullets.map(clean).filter(Boolean);
			spec.notes = clean(spec.notes);
			let unsupported = new Set();
			for (let text of [spec.title, ...spec.bullets, spec.notes]) {
				for (let [value, written] of figures(text)) {
					if (!known.has(value)) {
						unsupported.add(written);
					}
				}
			}
			let numbers = [...cited].sort((a, b) => a - b);
			spec.cites = numbers.map(n => ({ n, key: papers[n - 1].item.key, libraryID: papers[n - 1].item.libraryID }));
			// Who said it, on the slide itself: a slide shown or exported on
			// its own still names its sources
			spec.sources = numbers.map((n) => {
				let p = papers[n - 1];
				return `[${n}] ${p.item.firstCreator || p.item.getDisplayTitle()}, ${p.year || 'n.d.'}`;
			});
			if (spec.layout == 'title') {
				spec.sources = [];
			}
			spec.unknownCites = [...unknown].sort((a, b) => a - b);
			spec.unsupported = [...unsupported];
			spec.uncited = papers.length > 0 && spec.layout == 'bullets' && !numbers.length;
		}
		return specs;
	}
	this.groundDeck = groundDeck;

	function parseDeck(reply) {
		let data = Ahafrog.Office.AI.parseJSON(reply);
		let slides = Array.isArray(data) ? data : data?.slides;
		if (!Array.isArray(slides)) {
			return [];
		}
		return slides.filter(s => s && (s.title || s.bullets?.length)).map(s => ({
			title: String(s.title || '').trim(),
			layout: ['title', 'section', 'bullets'].includes(s.layout) ? s.layout : 'bullets',
			bullets: (Array.isArray(s.bullets) ? s.bullets : []).map(b => String(b).replace(/^[-•*]\s*/, '').trim()).filter(Boolean),
			notes: String(s.notes || '').trim(),
		}));
	}
	this.parseDeck = parseDeck;

	/**
	 * Slides proposed from an outline the model writes.
	 *
	 * @param {Object} options - { prompt, source: 'prompt'|'papers'|'doc:<path>', count }
	 */
	this.outline = async function (instance, { prompt = '', source = 'prompt', count = 6 } = {}) {
		await ensureModel();
		let panel = instance.proposals;
		panel.busy();
		let context = '';
		let papers = [];
		if (source == 'papers') {
			papers = await Ahafrog.Office.Cite.rankPapers(instance, prompt || instance.collection?.name || '', 8);
			context = '\n\nThe project\'s papers:\n' + paperListing(papers);
		}
		else if (source.startsWith('doc:')) {
			context = '\n\nThe document to present:\n' + await this.documentText(source.slice(4));
		}
		let system = 'You plan slide decks for researchers. ' + DECK_FORMAT
			+ ` About ${count} slides. Write in ${language(prompt + context.slice(0, 400))}.`
			+ (papers.length ? ' When a bullet uses a paper, end it with its number as [n]. Do not invent findings.' : '')
			+ ' Use no number, statistic or result that is not in the text given; leave a figure out rather than guess it.';
		let user = (prompt || t('slides-ai-default-prompt')) + context;
		let reply = await complete(system, user, { maxTokens: 3500, temperature: 0.5 });
		let specs = parseDeck(reply);
		if (!specs.length) {
			throw Ahafrog.Office.AI.userError('office-ai-failed');
		}
		groundDeck(specs, papers, user);
		if (papers.length) {
			specs.push(await referencesSlide(instance, specs, papers));
		}
		return this.proposeSlides(instance, specs.filter(Boolean), t('slides-ai-group-outline'));
	};

	/**
	 * A references slide for the papers the deck cites as [n].
	 */
	async function referencesSlide(instance, specs, papers) {
		let cited = new Set();
		for (let s of specs) {
			for (let text of [s.title, ...s.bullets, s.notes]) {
				for (let m of String(text || '').matchAll(CITE)) {
					for (let n of m[1].split(/[,，、]/)) {
						cited.add(Number(n.trim()));
					}
				}
			}
		}
		let numbers = [...cited].sort((a, b) => a - b).filter(n => papers[n - 1]);
		let items = numbers.map(n => papers[n - 1].item);
		if (!items.length) {
			return null;
		}
		let styleID = Ahafrog.Office.Cite.styleID({ review: null, collection: instance.collection });
		// One entry per paper, formatted on its own: a style's bibliography
		// comes back in its own order (APA sorts by author), which is not the
		// order the slides number them in -- [2] would name another paper
		let lines = [];
		for (let n of numbers) {
			let item = papers[n - 1].item;
			let entry = (await Ahafrog.Office.Cite.formatBibliography([item], styleID)).join(' ');
			lines.push(`[${n}] ${entry || item.getDisplayTitle()}`);
		}
		return {
			title: t('slides-ai-references'),
			layout: 'references',
			bullets: lines,
			notes: '',
			cites: items.map(item => ({ key: item.key, libraryID: item.libraryID })),
		};
	}

	/**
	 * One proposal per slide spec, built as pages by the host (in the deck's
	 * theme when one was applied).
	 */
	this.proposeSlides = async function (instance, specs, group) {
		let deck = await instance.call('slidesDescribe');
		let pass = Ahafrog.AF.Proposals.newID();
		let theme = instance._slidesTheme || themeOfDeck(deck);
		let draft = await recordDraft(instance, specs, group);
		let proposals = [];
		for (let spec of specs) {
			let page = await instance.call('slidesBuildPage', { spec: Object.assign({}, spec, { theme }) });
			proposals.push({
				kind: 'slide-new',
				label: t('slides-ai-kind-new'),
				title: spec.title,
				group,
				text: spec.bullets.join('\n'),
				data: { pass, spec, page, pageSize: deck?.pageSize, cites: spec.cites, draft },
			});
		}
		return instance.proposals.propose(proposals);
	};

	// -- Ledger --
	//
	// A proposed deck is the model's draft, from the papers it cites; an
	// accepted slide is the person's decision to put that draft in the deck.
	// The two events make a slide's lineage read back to its papers.

	const PROMPT_VERSION = 'slides-1';

	function citeRefs(cites) {
		return (cites || []).filter(c => c?.key).map(c => `item:${c.key}`);
	}

	function slideRef(instance, pageId) {
		let file = encodeURIComponent(PathUtils.filename(instance.file || 'deck.pptx'));
		return `artifact:slides/${file}@${pageId}`;
	}

	async function recordDraft(instance, specs, group) {
		let Ledger = Ahafrog.AI?.Ledger;
		if (!Ledger?.record) {
			return null;
		}
		let model = '';
		try {
			model = Ahafrog.AI.Routing?.modelFor('office') || '';
		}
		catch (e) {
			Zotero.debug('Office.Slides: no model name: ' + e, 2);
		}
		let collection = instance.collection;
		return Ledger.record({
			actor: Ledger.actors.ai(model, PROMPT_VERSION),
			action: 'draft',
			inputs: [
				...(collection ? [`collection:${collection.key}`] : []),
				...specs.flatMap(s => citeRefs(s.cites)),
			],
			data: {
				surface: 'slides',
				group,
				slides: specs.map(s => s.title).slice(0, 40),
				unsupported: specs.flatMap(s => s.unsupported || []).slice(0, 40),
				unknownCites: specs.flatMap(s => s.unknownCites || []),
			},
			libraryID: collection?.libraryID ?? null,
		});
	}

	async function recordAccept(instance, p) {
		let Ledger = Ahafrog.AI?.Ledger;
		let d = p.data || {};
		if (!Ledger?.record || !d.addedPageId) {
			return null;
		}
		return Ledger.record({
			actor: Ledger.actors.human(),
			action: 'decide',
			decision: 'accept',
			inputs: [...(d.draft ? [`event:${d.draft}`] : []), ...citeRefs(d.cites)],
			outputs: [slideRef(instance, d.addedPageId)],
			data: {
				surface: 'slides',
				title: String(p.title || '').slice(0, 200),
				// What the person accepted it with, in their sight on the card
				unsupported: d.spec?.unsupported || [],
			},
			libraryID: instance.collection?.libraryID ?? null,
		});
	}

	function themeOfDeck(deck) {
		let bg = String(deck?.pages?.[0]?.background || '').toLowerCase();
		return Ahafrog.Office.Slides.THEMES.find(th => th.background.toLowerCase() == bg) || null;
	}

	/**
	 * 润色 / 精简 the current slide's text boxes.
	 */
	this.rewriteSlide = async function (instance, mode) {
		await ensureModel();
		let deck = await instance.call('slidesDescribe');
		let page = deck?.pages.find(p => p.id == deck.active) || deck?.pages[0];
		let boxes = (page?.elements || []).filter(el => el.text && el.text.trim());
		if (!boxes.length) {
			throw Ahafrog.Office.AI.userError('slides-ai-no-text');
		}
		instance.proposals.busy();
		let how = mode == 'shorten'
			? 'Make each text shorter and punchier for a slide: keep every point, cut words, at most 60% of the length.'
			: 'Polish each text for a research talk: clear, parallel, concise, correct terminology; keep the meaning and the line structure.';
		let reply = await complete(
			'You edit slide text. ' + how + ' Keep bullet lines as lines. Reply with JSON only: '
				+ '[{"id": "<box id>", "text": "<new text>"}], one entry per box you change. Same language as the text.',
			JSON.stringify(boxes.map(b => ({ id: b.id, text: b.text }))),
			{ maxTokens: 2000, temperature: 0.4 }
		);
		let changes = Ahafrog.Office.AI.parseJSON(reply);
		let proposals = [];
		for (let change of Array.isArray(changes) ? changes : []) {
			let box = boxes.find(b => b.id == change?.id);
			let text = String(change?.text ?? '').trim();
			if (!box || !text || text == box.text) {
				continue;
			}
			proposals.push({
				kind: 'slide-text',
				label: t('slides-ai-kind-' + mode),
				group: t('slides-ai-group-slide', { n: page.index + 1 }),
				data: { pageId: page.id, elementId: box.id, before: box.text, after: text },
			});
		}
		instance.proposals.showWork(null);
		if (!proposals.length) {
			throw Ahafrog.Office.AI.userError('office-ai-nothing-found');
		}
		return instance.proposals.propose(proposals);
	};

	/**
	 * 演讲者备注 for every slide.
	 */
	this.speakerNotes = async function (instance) {
		await ensureModel();
		let deck = await instance.call('slidesDescribe');
		let pages = (deck?.pages || []).filter(p => p.elements.some(el => el.text?.trim()));
		if (!pages.length) {
			throw Ahafrog.Office.AI.userError('slides-ai-no-text');
		}
		instance.proposals.busy();
		let outline = pages.map(p => ({
			slide: p.index + 1,
			text: p.elements.map(el => el.text).filter(Boolean).join('\n').slice(0, 1200),
		}));
		let reply = await complete(
			'You write speaker notes for a research talk: what the speaker says for each slide, 2-5 natural '
				+ 'sentences, adding the reasoning behind the bullets, no new facts. Reply with JSON only: '
				+ '[{"slide": n, "notes": "..."}]. Same language as the slides.',
			JSON.stringify(outline),
			{ maxTokens: 3000, temperature: 0.5 }
		);
		let notes = Ahafrog.Office.AI.parseJSON(reply);
		let proposals = [];
		for (let entry of Array.isArray(notes) ? notes : []) {
			let page = pages.find(p => p.index + 1 == Number(entry?.slide));
			let text = String(entry?.notes || '').trim();
			if (!page || !text || text == page.notes) {
				continue;
			}
			proposals.push({
				kind: 'slide-notes',
				label: t('slides-ai-kind-notes'),
				group: t('slides-ai-group-slide', { n: page.index + 1 }),
				data: { pageId: page.id, before: page.notes || '', notes: text },
			});
		}
		instance.proposals.showWork(null);
		if (!proposals.length) {
			throw Ahafrog.Office.AI.userError('office-ai-nothing-found');
		}
		return instance.proposals.propose(proposals);
	};

	/**
	 * 从论文生成组会汇报: a talk on the project's papers, grounded and cited.
	 */
	this.groupReport = async function (instance) {
		if (!instance.collection) {
			throw Ahafrog.Office.AI.userError('slides-ai-no-project');
		}
		let topic = await instance.proposals.ask({
			title: t('slides-ai-report-title'),
			placeholder: t('slides-ai-report-placeholder'),
			go: t('slides-ai-report-go'),
			value: instance.collection.name,
		});
		if (!topic) {
			return null;
		}
		await ensureModel();
		instance.proposals.busy();
		let papers = await Ahafrog.Office.Cite.rankPapers(instance, topic, 8);
		if (!papers.length) {
			throw Ahafrog.Office.AI.userError('slides-ai-no-papers');
		}
		let system = 'You prepare a lab group-meeting presentation (组会汇报) from the papers given. '
			+ 'Structure: title; background and question; for the key papers, method and main findings; '
			+ 'comparison and open problems; what this means for our project; discussion questions. '
			+ DECK_FORMAT + ' Use only what the papers say; end every bullet that uses a paper with [n]. '
			+ 'Quote numbers, statistics and results exactly as the papers give them, and none they do not give. '
			+ `About 8-10 slides. Write in ${language(topic)}.`;
		let user = 'Topic: ' + topic + '\n\nPapers:\n' + paperListing(papers);
		let reply = await complete(system, user, { maxTokens: 4000, temperature: 0.4 });
		let specs = parseDeck(reply);
		if (!specs.length) {
			throw Ahafrog.Office.AI.userError('office-ai-failed');
		}
		groundDeck(specs, papers, user);
		specs.push(await referencesSlide(instance, specs, papers));
		return this.proposeSlides(instance, specs.filter(Boolean), t('slides-ai-group-report'));
	};

	/**
	 * 统一风格: palette swatches; picking one proposes it.
	 */
	this.showThemes = function (instance) {
		let panel = instance.proposals;
		let doc = panel.doc;
		let box = make(doc, 'div', 'office-ai-create af-slides-themes');
		box.append(make(doc, 'div', 'office-ai-choices-title', t('slides-ai-theme-title')));
		let grid = make(doc, 'div', 'af-theme-grid');
		for (let theme of this.THEMES) {
			let b = make(doc, 'button', 'af-theme-swatch');
			b.dataset.theme = theme.id;
			b.title = t('slides-ai-theme-' + theme.id);
			b.style.background = theme.background;
			let bar = make(doc, 'span', 'af-theme-swatch-bar');
			bar.style.background = theme.accent;
			let label = make(doc, 'span', 'af-theme-swatch-label', t('slides-ai-theme-' + theme.id));
			label.style.color = theme.ink;
			b.append(bar, label);
			b.addEventListener('click', () => this.proposeTheme(instance, theme.id).catch(e => Zotero.logError(e)));
			grid.append(b);
		}
		let cancel = make(doc, 'button', 'af-btn af-btn-bare', t('proposal-cancel'));
		cancel.addEventListener('click', () => panel.showWork(null));
		box.append(grid, cancel);
		panel.showWork(box);
		return box;
	};

	this.proposeTheme = async function (instance, id) {
		let theme = this.THEMES.find(th => th.id == id);
		if (!theme) {
			return null;
		}
		let deck = await instance.call('slidesDescribe');
		let first = deck?.pages[0];
		let sample = await instance.call('slidesBuildPage', {
			spec: {
				title: first?.elements.find(el => el.text)?.text.split('\n')[0] || t('slides-ai-theme-sample'),
				layout: 'title',
				bullets: [],
				theme,
			},
		});
		return instance.proposals.propose([{
			kind: 'slide-theme',
			label: t('slides-ai-kind-theme'),
			title: t('slides-ai-theme-' + id),
			data: { theme, sample, pageSize: deck?.pageSize },
		}]);
	};

	// -- Ribbon --

	this.ACTIONS = ['outline', 'polish', 'shorten', 'notes', 'report', 'theme'];

	this.buildRibbon = function (instance, parent) {
		let doc = parent.ownerDocument;
		let ribbon = make(doc, 'div', 'office-ai-ribbon af-slides-ribbon');
		ribbon.setAttribute('role', 'toolbar');
		for (let action of this.ACTIONS) {
			let b = make(doc, 'button', 'office-ribbon-btn' + (action == 'outline' ? ' primary' : ''));
			b.dataset.action = action;
			b.append(make(doc, 'span', 'office-ribbon-label', t('slides-ai-action-' + action)));
			b.addEventListener('click', () => this.run(instance, action));
			ribbon.append(b);
		}
		let toggle = make(doc, 'button', 'office-ribbon-btn af-proposals-toggle');
		toggle.addEventListener('click', () => instance.proposals?.toggle());
		ribbon.append(toggle);
		instance._slidesToggle = toggle;
		instance._slidesCountChanged = () => {
			let count = instance.proposals?.pending().length || 0;
			toggle.textContent = t('slides-ai-toggle', { count });
		};
		instance._slidesCountChanged();
		parent.append(ribbon);
		return { ribbon, destroy: () => {} };
	};
};
