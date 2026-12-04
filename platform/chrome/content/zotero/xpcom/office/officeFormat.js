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
 * AI 排版: give a document a journal's or a standard's house style -- fonts,
 * sizes, spacing, indents, heading looks, margins and citation style -- or
 * the look of a sample .docx.
 *
 * The user sees the document before and after, then applies it as one
 * change in the review list: rejecting it puts the old look back. The AI's
 * part is reading which plain paragraphs are really headings, when a model
 * is set up; the styles themselves are fixed presets. Re-styled citations
 * follow as pending revisions of their own.
 *
 * Sizes are points; 72pt = 1 inch.
 *
 * @namespace
 */
Ahafrog.Office.Format = new function () {
	let t = (id, args) => Ahafrog.Office.Review.t(id, args);
	let make = (...args) => Ahafrog.Office.Review.make(...args);
	const STYLES = 'http://www.zotero.org/styles/';
	// HorizontalAlign in Univer
	const LEFT = 1;
	const CENTER = 2;
	const JUSTIFIED = 4;

	this.PRESETS = [
		{
			id: 'apa',
			citationStyle: STYLES + 'apa',
			spec: {
				body: { ff: 'Times New Roman', fs: 12, lineSpacing: 2, indentFirstLine: 36, align: LEFT, spaceAbove: 0, spaceBelow: 0 },
				headings: {
					title: { fs: 12, bl: 1, align: CENTER },
					1: { fs: 12, bl: 1, align: CENTER },
					2: { fs: 12, bl: 1, align: LEFT },
					3: { fs: 12, bl: 1, it: 1, align: LEFT },
				},
				margins: { top: 72, bottom: 72, left: 72, right: 72 },
			},
		},
		{
			id: 'chicago',
			citationStyle: STYLES + 'chicago-author-date',
			spec: {
				body: { ff: 'Times New Roman', fs: 12, lineSpacing: 2, indentFirstLine: 36, align: LEFT, spaceAbove: 0, spaceBelow: 0 },
				headings: {
					title: { fs: 12, bl: 1, align: CENTER },
					1: { fs: 12, bl: 1, align: CENTER },
					2: { fs: 12, bl: 1, align: LEFT },
					3: { fs: 12, it: 1, align: LEFT },
				},
				margins: { top: 72, bottom: 72, left: 72, right: 72 },
			},
		},
		{
			id: 'ieee',
			citationStyle: STYLES + 'ieee',
			spec: {
				body: { ff: 'Times New Roman', fs: 10, lineSpacing: 1, indentFirstLine: 14, align: JUSTIFIED, spaceAbove: 0, spaceBelow: 0 },
				headings: {
					title: { fs: 24, bl: 0, align: CENTER },
					1: { fs: 10, bl: 0, align: CENTER, spaceAbove: 8, spaceBelow: 4 },
					2: { fs: 10, it: 1, align: LEFT, spaceAbove: 6, spaceBelow: 3 },
					3: { fs: 10, it: 1, align: LEFT },
				},
				margins: { top: 54, bottom: 72, left: 45, right: 45 },
			},
		},
		{
			id: 'mla',
			citationStyle: STYLES + 'modern-language-association',
			spec: {
				body: { ff: 'Times New Roman', fs: 12, lineSpacing: 2, indentFirstLine: 36, align: LEFT, spaceAbove: 0, spaceBelow: 0 },
				headings: {
					title: { fs: 12, bl: 0, align: CENTER },
					1: { fs: 12, bl: 1, align: LEFT },
					2: { fs: 12, it: 1, align: LEFT },
				},
				margins: { top: 72, bottom: 72, left: 72, right: 72 },
			},
		},
		{
			id: 'gbt7714',
			citationStyle: STYLES + 'china-national-standard-gb-t-7714-2015-numeric',
			spec: {
				// 宋体小四正文，1.5 倍行距，首行缩进两字；黑体标题
				body: { ff: 'SimSun', fs: 12, lineSpacing: 1.5, indentFirstLine: 24, align: JUSTIFIED, spaceAbove: 0, spaceBelow: 0 },
				headings: {
					title: { ff: 'SimHei', fs: 16, bl: 1, align: CENTER, spaceBelow: 12 },
					1: { ff: 'SimHei', fs: 14, bl: 1, align: LEFT, spaceAbove: 12, spaceBelow: 6 },
					2: { ff: 'SimHei', fs: 12, bl: 1, align: LEFT, spaceAbove: 6, spaceBelow: 6 },
					3: { ff: 'SimHei', fs: 12, bl: 0, align: LEFT },
				},
				margins: { top: 72, bottom: 72, left: 90, right: 90 },
			},
		},
		{
			id: 'nature',
			citationStyle: STYLES + 'nature',
			spec: {
				body: { ff: 'Arial', fs: 11, lineSpacing: 1.5, indentFirstLine: 0, align: LEFT, spaceAbove: 0, spaceBelow: 6 },
				headings: {
					title: { fs: 16, bl: 1, align: LEFT, spaceBelow: 12 },
					1: { fs: 12, bl: 1, align: LEFT, spaceAbove: 12, spaceBelow: 4 },
					2: { fs: 11, bl: 1, align: LEFT, spaceAbove: 8, spaceBelow: 2 },
					3: { fs: 11, it: 1, align: LEFT },
				},
				margins: { top: 72, bottom: 72, left: 72, right: 72 },
			},
		},
	];

	this.preset = function (id) {
		return this.PRESETS.find(p => p.id == id) || null;
	};

	/**
	 * Ask the model which short paragraphs are headings, for documents
	 * whose headings are plain text. Best effort: {} when there is no model
	 * or no answer.
	 *
	 * @return {Promise<Object>} paragraph id -> 'title' | '1' | '2' | '3'
	 */
	this.detectHeadings = async function (instance) {
		try {
			if (!await Ahafrog.AI.Provider.isConfigured()) {
				return {};
			}
			let paragraphs = (await instance.call('paragraphs')).filter(p => !p.block && p.text.trim());
			let listing = paragraphs.slice(0, 300)
				.map((p, i) => `[${i + 1}] ${p.text.length > 90 ? p.text.slice(0, 90) + '…' : p.text}`)
				.join('\n');
			let reply = await Ahafrog.Office.AI._complete(
				'You read the structure of an academic document. Given its numbered '
					+ 'paragraphs, say which are the title and which are section headings, '
					+ 'with their level (1 = section, 2 = subsection, 3 = sub-subsection). '
					+ 'Body paragraphs are not listed. Reply with only a JSON array of '
					+ '{"p": number, "level": "title" | "1" | "2" | "3"}.',
				listing,
				{ maxTokens: 1500, temperature: 0 }
			);
			let parsed = Ahafrog.Office.AI.parseJSON(reply);
			let map = {};
			for (let entry of Array.isArray(parsed) ? parsed : []) {
				let p = paragraphs[(Number(entry?.p) || 0) - 1];
				let level = String(entry?.level ?? '');
				if (p && ['title', '1', '2', '3'].includes(level) && p.text.length <= 200) {
					map[p.id] = level;
				}
			}
			return map;
		}
		catch (e) {
			Zotero.logError(e);
			return {};
		}
	};

	/**
	 * Apply a look as one pending change.
	 *
	 * @param {Object} target - { id, label, spec, citationStyle? }
	 * @param {Object} [options]
	 * @param {Boolean} [options.headings=true] - let the AI mark plain-text headings
	 * @return {Promise<Object>} the format revision
	 */
	this.apply = async function (instance, target, { headings = true } = {}) {
		let model = instance.review;
		let spec = JSON.parse(JSON.stringify(target.spec));
		if (headings) {
			spec.headingMap = await this.detectHeadings(instance);
		}
		let previous = model.pending().find(r => r.kind == 'format');
		if (previous) {
			// One look at a time: the old pending one is kept as it is now
			await model.accept(previous.id, { quiet: true });
		}
		let formatBefore = await instance.call('formatApply', { spec });
		let citationStyleBefore = model.citationStyle;
		if (target.citationStyle) {
			model.citationStyle = target.citationStyle;
		}
		let rev = await model.add({
			author: 'ai',
			kind: 'format',
			mode: 'applied',
			anchor: { paragraphId: '', before: model._formatLabel || t('office-format-original') },
			after: target.label,
			reason: t('office-format-reason'),
			formatBefore,
			citationStyleBefore,
		});
		model._formatLabel = target.label;
		if (target.citationStyle && target.citationStyle != citationStyleBefore) {
			await this.restyleCitations(instance);
		}
		return rev;
	};

	/**
	 * Citations in the new style, each as a pending replacement.
	 */
	this.restyleCitations = async function (instance) {
		let styleID = Ahafrog.Office.Cite.styleID(instance);
		// A note style's citations belong at the foot of the page, so the
		// restyle moves them there (and back, for a style that is not one)
		let footnote = await Ahafrog.Office.Cite.isNoteStyle(styleID);
		let revs = [];
		let cites = (await instance.call('citations'))
			.map(cite => ({ cite, ...Ahafrog.Office.Cite.itemsOf(cite) }))
			.filter(c => c.items.length);
		// All at once, in document order: a numeric style numbers them as the
		// document cites them. With their pages: "p. 1" must survive a
		// change of style
		let texts = await Ahafrog.Office.Cite.formatCitations(cites, styleID);
		for (let [i, { cite }] of cites.entries()) {
			let text = texts[i];
			if (text == cite.text && !!cite.footnote == footnote) {
				continue;
			}
			revs.push({
				author: 'ai',
				kind: 'cite-style',
				mode: 'proposed',
				anchor: { paragraphId: '', before: cite.text, rangeId: cite.rangeId },
				after: text,
				citation: {
					itemKeys: cite.itemKeys,
					libraryID: cite.libraryID,
					locators: cite.locators,
					evidence: cite.evidence,
					rangeId: cite.rangeId,
					...(footnote ? { footnote: true } : {}),
				},
			});
		}
		return instance.review.addMany(revs);
	};

	/**
	 * A look taken from a sample .docx.
	 */
	this.fromSample = async function (instance, bytes, name) {
		let { spec, look } = await instance.call('formatSpecFromDocx', { bytes: Array.from(bytes) }, 60000);
		return { id: 'sample', label: t('office-format-sample-named', { name: name || '' }), spec, look };
	};

	// -- The panel --

	/**
	 * A small page drawn in CSS: where the title sits, how dense the lines
	 * are, whether paragraphs indent. Not a picture of anything real.
	 */
	function illustration(doc, spec) {
		let page = make(doc, 'div', 'office-format-mini');
		let b = spec.body || {};
		let h = (spec.headings || {}).title || (spec.headings || {})[1] || {};
		page.style.setProperty('--gap', `${Math.round((b.lineSpacing || 1) * 3)}px`);
		page.style.setProperty('--indent', `${Math.min(14, Math.round((b.indentFirstLine || 0) / 3))}px`);
		page.style.setProperty('--pad', `${Math.round(((spec.margins?.left) || 72) / 9)}px`);
		page.dataset.titleAlign = h.align == CENTER ? 'center' : 'left';
		page.dataset.serif = /sans|arial|helvetica|hei/i.test(b.ff || '') ? 'false' : 'true';
		let title = make(doc, 'div', 'office-format-mini-title');
		page.append(title);
		for (let p = 0; p < 3; p++) {
			let para = make(doc, 'div', 'office-format-mini-para');
			for (let i = 0; i < 3; i++) {
				para.append(make(doc, 'div', 'office-format-mini-line'));
			}
			page.append(para);
		}
		return page;
	}

	/**
	 * The document's opening, drawn in a look (before or after).
	 */
	function sample(doc, look, label) {
		let box = make(doc, 'div', 'office-format-sample');
		box.append(make(doc, 'div', 'office-format-sample-label', label));
		let page = make(doc, 'div', 'office-format-sample-page');
		let body = look.body || {};
		let heading = look.heading || {};
		let scale = 0.8;
		let font = (ff, serif) => (ff ? `"${ff}", ` : '') + (serif ? 'serif' : 'sans-serif');
		let h = make(doc, 'div', 'office-format-sample-heading', look.headingText || t('office-format-sample-heading'));
		h.style.fontFamily = font(heading.ff || body.ff, !/arial|hei|sans/i.test(heading.ff || body.ff || ''));
		h.style.fontSize = `${Math.round((heading.fs || 14) * scale)}pt`;
		h.style.fontWeight = heading.bl ? '700' : '400';
		h.style.fontStyle = heading.it ? 'italic' : 'normal';
		h.style.textAlign = heading.align == CENTER ? 'center' : 'start';
		let p = make(doc, 'div', 'office-format-sample-body',
			(look.bodyText || t('office-format-sample-body')).slice(0, 160));
		p.style.fontFamily = font(body.ff, !/arial|hei|sans/i.test(body.ff || ''));
		p.style.fontSize = `${Math.round((body.fs || 11) * scale)}pt`;
		p.style.lineHeight = String(1.2 * (body.lineSpacing || 1));
		p.style.textIndent = `${Math.round((body.indentFirstLine || 0) * scale)}pt`;
		page.style.paddingInline = `${Math.round(((look.margins?.left) || 72) / 6)}px`;
		page.append(h, p);
		box.append(page);
		return box;
	}

	/**
	 * What a preset will look like on this document: its text, the
	 * preset's fonts and spacing.
	 */
	function lookOf(current, spec) {
		let h = (spec.headings || {})[1] || (spec.headings || {}).title || {};
		return {
			body: spec.body,
			heading: { ...spec.body, ...h },
			headingText: current.headingText,
			bodyText: current.bodyText,
			margins: spec.margins,
		};
	}

	/**
	 * Cards are divs: the window's button styles fix a height that cut
	 * them to a sliver. Still keyboard-reachable.
	 */
	function asButton(card, onClick) {
		card.setAttribute('role', 'button');
		card.tabIndex = 0;
		card.addEventListener('click', onClick);
		card.addEventListener('keydown', (e) => {
			if (e.key == 'Enter' || e.key == ' ') {
				e.preventDefault();
				onClick();
			}
		});
	}

	this.showPanel = async function (instance) {
		let panel = instance.reviewPanel;
		let doc = panel.doc;
		let box = make(doc, 'div', 'office-format');
		box.append(make(doc, 'div', 'office-ai-choices-title', t('office-ai-action-format')));
		let grid = make(doc, 'div', 'office-format-grid');
		let current = await instance.call('formatDescribe');
		let preview = make(doc, 'div', 'office-format-preview');

		let choose = (target, card) => {
			grid.querySelectorAll('.office-format-card').forEach(c => c.classList.toggle('selected', c === card));
			preview.replaceChildren();
			let pair = make(doc, 'div', 'office-format-pair');
			pair.append(
				sample(doc, current, t('office-format-before')),
				sample(doc, target.look ? { ...target.look, headingText: current.headingText, bodyText: current.bodyText } : lookOf(current, target.spec), t('office-format-after')),
			);
			preview.append(pair);
			let options = make(doc, 'label', 'office-format-option');
			let detect = make(doc, 'input');
			detect.type = 'checkbox';
			detect.checked = true;
			options.append(detect, make(doc, 'span', '', t('office-format-detect-headings')));
			let apply = make(doc, 'button', 'af-btn office-format-apply', t('office-format-apply'));
			apply.addEventListener('click', async () => {
				apply.disabled = true;
				panel.busy();
				try {
					await this.apply(instance, target, { headings: detect.checked });
					panel.showWork(null);
				}
				catch (e) {
					Zotero.logError(e);
					panel.showWork(null);
					Ahafrog.AF.Mascot?.toast(instance._window, { mood: 'sad', message: e.userMessage || t('office-ai-failed') });
				}
			});
			preview.append(options, apply);
		};

		for (let preset of this.PRESETS) {
			let target = { id: preset.id, label: t('office-format-' + preset.id), spec: preset.spec, citationStyle: preset.citationStyle };
			let card = make(doc, 'div', 'office-format-card');
			card.dataset.id = preset.id;
			card.append(
				illustration(doc, preset.spec),
				make(doc, 'span', 'office-format-name', target.label),
				make(doc, 'span', 'office-format-field', t('office-format-' + preset.id + '-field')),
			);
			asButton(card, () => choose(target, card));
			grid.append(card);
		}
		let sampleCard = make(doc, 'div', 'office-format-card office-format-card-sample');
		sampleCard.dataset.id = 'sample';
		let plus = make(doc, 'div', 'office-format-mini office-format-mini-sample', '+ .docx');
		sampleCard.append(plus,
			make(doc, 'span', 'office-format-name', t('office-format-sample')),
			make(doc, 'span', 'office-format-field', t('office-format-sample-field')));
		asButton(sampleCard, async () => {
			let { FilePicker } = ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');
			let fp = new FilePicker();
			fp.init(instance._window, t('office-format-sample'), fp.modeOpen);
			fp.appendFilter('Word', '*.docx');
			if (await fp.show() !== fp.returnOK) {
				return;
			}
			try {
				let target = await this.fromSample(instance, await IOUtils.read(fp.file), PathUtils.filename(fp.file));
				choose(target, sampleCard);
			}
			catch (e) {
				Zotero.logError(e);
				Ahafrog.AF.Mascot?.toast(instance._window, { mood: 'sad', message: t('af-frog-office-open-failed') || String(e) });
			}
		});
		grid.append(sampleCard);
		let cancel = make(doc, 'button', 'af-btn af-btn-bare office-ai-choices-cancel', t('office-ai-cancel'));
		cancel.addEventListener('click', () => panel.showWork(null));
		box.append(grid, preview, cancel);
		panel.showWork(box);
		return box;
	};
};
