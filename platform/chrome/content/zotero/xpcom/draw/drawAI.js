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
 * AI beside a drawing: the model proposes, the user decides.
 *
 *   - 描述生成: a figure from a description (schematic, flowchart, graphical
 *     abstract) in the app palette, with the bundled science illustrations
 *     where they fit. Shown as a ghost over the page; accepted, it goes in
 *     as one group (one undo step).
 *   - 改进所选: the selected element relabelled, aligned or recoloured to the
 *     palette, proposed as a replacement for it.
 *   - 图注: a figure caption, added as a text line when accepted.
 *
 * Everything the model writes passes Ahafrog.AF.SVG.sanitize before the host
 * sees it: no scripts, no handlers, nothing loaded from outside.
 *
 * @namespace
 */
Ahafrog.Draw.AI = new function () {
	let t = (id, args) => Ahafrog.AF.Proposals.t(id, args);
	let make = (...args) => Ahafrog.AF.Proposals.make(...args);

	this.PALETTE = {
		sky: '#7FB9E6',
		butter: '#F4D77A',
		pink: '#F98BA9',
		lavender: '#D6BEEA',
		matcha: '#B7C96A',
		tangerine: '#FF8F45',
		ink: '#1E2430',
		inkSoft: '#4A5363',
		paper: '#FFFFFF',
	};

	function paletteText() {
		return Object.entries(this.PALETTE).map(([k, v]) => `${k} ${v}`).join(', ');
	}

	// Bumped when what the model is told changes in a way a reader of the
	// ledger should be able to tell apart
	this.PROMPT_VERSION = 'draw-2';

	// Helvetica/Arial for Latin and a CJK sans for each system, so a Chinese
	// label keeps its glyphs once the SVG leaves the app (host.js FIGURE_FONT)
	const FONT = 'Helvetica, Arial, PingFang SC, Hiragino Sans GB, Microsoft YaHei, Noto Sans CJK SC, sans-serif';

	// A figure in a paper is a claim. Labels and numbers the model made up
	// read exactly like the real ones, so it is told not to, and what it
	// returns is checked (unsupportedNumbers) before the user sees it
	const FACT_RULES = 'Use only the facts, labels, numbers, units and relationships given to you. Never invent '
		+ 'data values, sample sizes, statistics, p-values, effect sizes, doses, time points or citations; where '
		+ 'the figure needs a value you were not given, write a visible placeholder such as "[n = ?]" instead of a '
		+ 'guess. Do not draw data plots (bars, scatter, curves on axes) from values you were not given, and never '
		+ 'sketch an "illustrative" trend.';

	const SVG_RULES = 'Output one standalone SVG only (no prose, no markdown fences): '
		+ '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H">. Use only rect, circle, ellipse, '
		+ 'line, polyline, polygon, path, text, g, defs, marker, linearGradient. No <script>, no <style>, '
		+ 'no foreignObject, no event attributes, no external links or images, '
		+ `font-family="${FONT}" on text. Text at least 14px, labels inside or beside their shapes, arrows with markers. `
		+ 'To place an illustration from the icon library write <use href="#icon:KEYWORD" x=".." y=".." '
		+ 'width=".." height=".."/> with an English keyword (e.g. mouse, neuron, dna, cell, brain, flask, '
		+ 'microscope, heart, virus, antibody); the app fills it in.';

	function complete(system, user, options = {}) {
		return Ahafrog.Office.AI._complete(system, user, Object.assign({ surface: 'draw' }, options));
	}

	function language(text) {
		return /[一-鿿]/.test(text || '') || /^zh/i.test(Zotero.locale || '') ? 'Chinese' : 'English';
	}

	function modelName() {
		let model = '';
		try {
			model = Ahafrog.AI.Routing?.modelFor('draw') || '';
		}
		catch (e) {
			Zotero.debug('Draw.AI: no model for draw (' + e + ')', 2);
		}
		return model || Zotero.Prefs.get('ai.model') || 'unknown-model';
	}

	/** The words on an SVG: what a reader takes as its claims. */
	function svgTexts(svg) {
		try {
			let doc = new DOMParser().parseFromString(String(svg || ''), 'image/svg+xml');
			return [...doc.getElementsByTagNameNS('http://www.w3.org/2000/svg', 'text')]
				.map(t => t.textContent.trim())
				.filter(Boolean);
		}
		catch (e) {
			return [];
		}
	}
	this.svgTexts = svgTexts;

	function numbersIn(text) {
		return String(text || '')
			// Full-width digits, as a Chinese source may write them
			.replace(/[\uFF10-\uFF19]/g, d => String.fromCharCode(d.charCodeAt(0) - 0xFEE0))
			// 12,345 and 12 345 are one number
			.replace(/(\d)[,\u2009\u00A0 ](?=\d{3}(?!\d))/g, '$1')
			.match(/\d*\.?\d+/g) || [];
	}

	/**
	 * Numbers on a figure that none of its sources contain -- the values a
	 * model is likeliest to have made up: an n, a p, a percentage, a dose.
	 * A single digit is let through (step 1, panel 2, "Figure 3"); 0.50 and
	 * .5 are the same number.
	 *
	 * @param {String[]} texts - what the figure says
	 * @param {String[]} sources - everything it was allowed to say
	 * @return {String[]} each unsupported number once, in order
	 */
	this.unsupportedNumbers = function (texts, sources) {
		let known = new Set();
		for (let n of numbersIn(sources.join('\n'))) {
			known.add(n);
			known.add(String(Number(n)));
		}
		let out = [];
		for (let n of numbersIn(texts.join('\n'))) {
			if (/^\d$/.test(n) || known.has(n) || known.has(String(Number(n))) || out.includes(n)) {
				continue;
			}
			out.push(n);
		}
		return out;
	};

	/**
	 * The sources an agent figure names in its <desc> (the draw brief asks
	 * for one): item:KEY or item:KEY#pN per line, "user" for the request.
	 */
	this.citedSources = function (svg) {
		let refs = [];
		let user = false;
		try {
			let doc = new DOMParser().parseFromString(String(svg || ''), 'image/svg+xml');
			for (let desc of doc.getElementsByTagNameNS('http://www.w3.org/2000/svg', 'desc')) {
				let text = desc.textContent;
				for (let m of text.matchAll(/item:([A-Z0-9]{8})(#[pf]\d+)?/g)) {
					if (!refs.includes(m[0])) {
						refs.push(m[0]);
					}
				}
				user ||= /(^|\s)user(\s|$)/m.test(text);
			}
		}
		catch (e) {
			Zotero.debug('Draw.AI: unreadable <desc> (' + e + ')', 2);
		}
		return { refs, user };
	};

	/**
	 * What a cited paper says, for checking the figure against: its title,
	 * abstract and the full text Zotero indexed.
	 */
	async function sourceText(item) {
		let parts = [];
		let parent = item.isAttachment() ? item.parentItem : item;
		if (parent) {
			parts.push(parent.getField('title'), parent.getField('abstractNote') || '', parent.getField('date') || '');
		}
		let attachment = item.isAttachment() ? item : await item.getBestAttachment();
		if (attachment) {
			try {
				let path = Zotero.Fulltext.getItemCacheFile(attachment).path;
				if (await IOUtils.exists(path)) {
					parts.push((await IOUtils.readUTF8(path)).slice(0, 4000000));
				}
			}
			catch (e) {
				Zotero.debug('Draw.AI: no full text for ' + item.key + ' (' + e + ')', 2);
			}
		}
		return parts.join('\n');
	}

	/**
	 * An agent figure checked against what it cites: which sources exist,
	 * and which of its numbers none of them (nor the user's request) holds.
	 */
	this.checkAgainstSources = async function (svg, { libraryID, requests = [] }) {
		let { refs, user } = this.citedSources(svg);
		let sources = [];
		let unknownSources = [];
		let sourceLabels = [];
		let texts = [...requests];
		for (let ref of refs) {
			let key = ref.slice(5, 13);
			let item = Zotero.Items.getByLibraryAndKey(libraryID, key);
			if (!item) {
				unknownSources.push(key);
				continue;
			}
			sources.push(ref);
			let parent = item.isAttachment() && item.parentItem ? item.parentItem : item;
			let label = parent.getDisplayTitle();
			if (!sourceLabels.includes(label)) {
				sourceLabels.push(label);
			}
			texts.push(await sourceText(item));
		}
		return {
			sources,
			sourceLabels,
			unknownSources,
			noSources: !sources.length && !user,
			unsupported: this.unsupportedNumbers(svgTexts(svg), texts),
		};
	};

	/**
	 * The drawing as the ledger names it: its file in the project, at the
	 * version on disk now (a hash, as Coding names its files).
	 */
	async function drawingRef(instance) {
		let hash = 'gone';
		try {
			let bytes = await IOUtils.read(instance.file);
			let hasher = Cc['@mozilla.org/security/hash;1'].createInstance(Ci.nsICryptoHash);
			hasher.init(hasher.SHA256);
			hasher.update(bytes, bytes.length);
			hash = [...hasher.finish(false)].slice(0, 8)
				.map(c => c.charCodeAt(0).toString(16).padStart(2, '0'))
				.join('');
		}
		catch (e) {
			// Not written yet
		}
		let where = instance.collection?.key || 'local';
		return Ahafrog.AI.Ledger?.ref(`artifact:draw/${where}/${encodeURIComponent(PathUtils.filename(instance.file))}@${hash}`);
	}
	this._drawingRef = drawingRef;

	/**
	 * An accepted proposal, in the ledger: the model's making of it, from
	 * its sources and the drawing it was made for, and the person's decision
	 * to take it, with the drawing it became.
	 */
	this._record = async function (instance, p) {
		let Ledger = Ahafrog.AI.Ledger;
		if (!Ledger?.record) {
			return null;
		}
		let d = p.data || {};
		await instance.flush();
		let after = await drawingRef(instance);
		let libraryID = instance.collection?.libraryID ?? Zotero.Libraries.userLibraryID;
		let project = instance.collection ? Ledger.ref('collection:' + instance.collection.key) : null;
		let created = Date.parse(p.createdAt);
		let aiID = await Ledger.record({
			actor: Ledger.actors.ai(d.model || 'unknown-model', d.promptVersion || this.PROMPT_VERSION),
			action: 'create',
			inputs: [project, ...(d.sources || []), d.drawingBefore].filter(Boolean),
			outputs: after ? [after] : [],
			data: {
				surface: 'draw',
				kind: p.kind,
				request: d.request ? String(d.request).slice(0, 500) : undefined,
				unsupported: d.unsupported?.length ? d.unsupported : undefined,
				unknownSources: d.unknownSources?.length ? d.unknownSources : undefined,
			},
			libraryID,
			at: Number.isFinite(created) ? created : undefined,
		});
		await Ledger.record({
			actor: Ledger.actors.human(),
			action: 'decide',
			decision: 'accept',
			inputs: aiID ? [`event:${aiID}`] : [],
			outputs: after ? [after] : [],
			data: { surface: 'draw', kind: p.kind },
			libraryID,
		});
		return aiID;
	};

	async function ensureModel() {
		if (!await Ahafrog.AI.Provider.isConfigured()) {
			throw Ahafrog.Office.AI.userError('office-ai-not-configured');
		}
	}

	this.createPanel = function (instance, parent) {
		let panel = new Ahafrog.AF.Proposals.Panel(parent, {
			title: t('draw-ai-panel-title'),
			empty: t('draw-ai-empty'),
			className: 'af-draw-proposals',
			apply: p => this.apply(instance, p),
			preview: (doc, p) => this.preview(doc, p),
			onSelect: p => this.showGhost(instance, p),
			onChange: (panel) => {
				this._updateToggle(instance);
				// The ghost shows the newest pending figure; none when none is left
				let next = panel.pending().find(p => p.data?.svg);
				if (next) {
					this.showGhost(instance, next);
				}
				else {
					instance.call('clearPreview').catch(() => {});
				}
			},
			onToggle: (open) => {
				instance._aiToggle?.classList.toggle('active', open);
				if (open && instance.agent?.isOpen()) {
					instance.agent.toggle(false);
				}
			},
		});
		panel.setTools([
			// A figure is the agent's job now: it reads the project's papers and
			// main figures and takes a prompt the user writes, where the old
			// one-shot call saw only a sentence
			{ id: 'figure', label: t('draw-ai-action-figure'), primary: true, run: () => instance.toggleAgent(true) },
			{ id: 'improve', label: t('draw-ai-action-improve'), run: () => this.run(instance, 'improve') },
			{ id: 'caption', label: t('draw-ai-action-caption'), run: () => this.run(instance, 'caption') },
		]);
		instance.ai = panel;
		this._updateToggle(instance);
		return panel;
	};

	/**
	 * The agent beside the drawing. An SVG it writes becomes a proposal on
	 * this canvas -- the same ghost and accept/reject as the panel above --
	 * so nothing lands in the drawing without the user taking it.
	 */
	this.createAgentPanel = function (instance, parent) {
		return new Ahafrog.AF.AgentPanel.Panel(parent, {
			kind: 'draw',
			title: t('agent-title-draw'),
			file: instance.file,
			collection: instance.collection,
			placeholder: t('agent-placeholder-draw'),
			exts: ['svg', 'png'],
			suggestions: ['schematic', 'flowchart', 'abstract', 'timeline'].map(id => ({
				label: t('draw-ai-chip-' + id),
				prompt: t('draw-ai-chip-' + id + '-prompt'),
			})),
			onToggle: open => instance._agentToggle?.classList.toggle('active', open),
			resultActions: (path) => {
				if (!path.toLowerCase().endsWith('.svg')) {
					return [];
				}
				return [
					{
						label: t('agent-action-insert'),
						primary: true,
						run: () => this.proposeFile(instance, path),
					},
					{
						label: t('agent-action-open'),
						run: () => Ahafrog.Draw.open({ file: path, collection: instance.collection, window: instance._window }),
					},
				];
			},
		});
	};

	/**
	 * An SVG file from the agent, as a pending figure on this canvas.
	 */
	this.proposeFile = async function (instance, path) {
		let svg = Ahafrog.AF.SVG.sanitize(await IOUtils.readUTF8(path));
		if (!svg) {
			throw Ahafrog.Office.AI.userError('draw-ai-no-svg');
		}
		// What the user asked the agent, for the numbers they gave it
		let requests = [...instance.agent?.log?.querySelectorAll?.('.af-agent-user') || []].map(n => n.textContent);
		let check = await this.checkAgainstSources(svg, {
			libraryID: instance.collection?.libraryID ?? Zotero.Libraries.userLibraryID,
			requests,
		});
		await instance.ai.propose([{
			kind: 'draw-figure',
			label: t('draw-ai-kind-figure'),
			title: PathUtils.filename(path),
			data: Object.assign({
				svg,
				model: instance.agent?.agentSelect?.value || 'agent',
				promptVersion: this.PROMPT_VERSION,
				request: requests[requests.length - 1] || null,
				drawingBefore: await drawingRef(instance),
			}, check),
		}]);
		// The proposal and its ghost are on the other panel now
		instance.toggleAgent(false);
		instance.ai.toggle(true);
	};

	this._updateToggle = function (instance) {
		if (instance._aiToggle) {
			instance._aiToggle.textContent = t('draw-ai-toggle', { count: instance.ai?.pending().length || 0 });
		}
	};

	this.showGhost = function (instance, p) {
		if (!p?.data?.svg) {
			return;
		}
		instance.call('preview', { svg: p.data.svg, targetId: p.data.targetId || null })
			.catch(e => Zotero.logError(e));
	};

	this.preview = function (doc, p) {
		let body = null;
		if (p.data?.svg) {
			// An <img> of the SVG: drawn, never run
			body = make(doc, 'img', 'af-draw-preview');
			body.alt = p.title || '';
			body.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(p.data.svg);
		}
		else if (p.kind == 'draw-caption') {
			body = make(doc, 'div', 'office-review-diff af-proposal-text', p.data.text);
		}
		let checks = this.checkNotes(p.data || {});
		if (!body || !checks.length) {
			return body;
		}
		let box = make(doc, 'div', 'af-draw-proposal');
		box.append(body);
		for (let { warn, text } of checks) {
			box.append(make(doc, 'div', 'af-draw-check' + (warn ? ' af-draw-check-warn' : ''), text));
		}
		return box;
	};

	/**
	 * What the card says about where a proposal came from and what in it
	 * nothing supports.
	 *
	 * @return {Object[]} [{ warn, text }]
	 */
	this.checkNotes = function (d) {
		let notes = [];
		if (d.unknownSources?.length) {
			notes.push({ warn: true, text: t('draw-ai-check-unknown-sources', { keys: d.unknownSources.join(', ') }) });
		}
		if (d.noSources) {
			notes.push({ warn: true, text: t('draw-ai-check-no-sources') });
		}
		if (d.unsupported?.length) {
			notes.push({ warn: true, text: t('draw-ai-check-unsupported', { numbers: d.unsupported.slice(0, 12).join(', ') }) });
		}
		if (d.sourceLabels?.length) {
			notes.push({ warn: false, text: t('draw-ai-check-sources', { sources: d.sourceLabels.slice(0, 5).join('; ') }) });
		}
		return notes;
	};

	this.apply = async function (instance, p) {
		let d = p.data || {};
		let result;
		if (p.kind == 'draw-caption') {
			result = await instance.call('addCaption', { text: d.text });
		}
		else {
			result = await instance.call('insert', { svg: d.svg, targetId: d.targetId || null, before: d.before || null });
		}
		if (!result?.ok) {
			return false;
		}
		// Kept: into the ledger, without holding up the panel
		instance._ledgerWrite = this._record(instance, p).catch(e => Zotero.logError(e));
		return true;
	};

	this.run = async function (instance, action) {
		try {
			if (action == 'figure') {
				return await this.askFigure(instance);
			}
			if (action == 'improve') {
				return await this.improveSelection(instance);
			}
			if (action == 'caption') {
				return await this.caption(instance);
			}
		}
		catch (e) {
			Zotero.logError(e);
			instance.ai?.showWork(null);
			Ahafrog.AF.Mascot?.toast(instance._window, {
				mood: 'sad',
				message: e.userMessage || t('office-ai-failed'),
				duration: 5000,
			});
		}
		return null;
	};

	this.askFigure = async function (instance) {
		let prompt = await instance.ai.ask({
			title: t('draw-ai-figure-title'),
			placeholder: t('draw-ai-figure-placeholder'),
			go: t('draw-ai-figure-go'),
			chips: ['schematic', 'flowchart', 'abstract', 'timeline'].map(id => ({
				label: t('draw-ai-chip-' + id),
				value: t('draw-ai-chip-' + id + '-prompt'),
			})),
		});
		if (!prompt) {
			return null;
		}
		return this.figure(instance, prompt);
	};

	/**
	 * Ask for a figure; propose it (the sanitized SVG) as one pending item.
	 */
	this.figure = async function (instance, prompt) {
		await ensureModel();
		instance.ai.busy();
		let deck = await instance.call('describe');
		let reply = await complete(
			'You draw clear scientific figures for papers and talks as SVG. '
				+ `Palette (use these, pastel fills with ink outlines and text): ${paletteText.call(this)}. `
				+ SVG_RULES + FACT_RULES + ` Fit the figure in about ${Math.round(deck.width * 0.8)}x${Math.round(deck.height * 0.8)}. `
				+ `Labels in ${language(prompt)}.`,
			prompt,
			{ maxTokens: 6000, temperature: 0.4 }
		);
		let svg = Ahafrog.AF.SVG.sanitize(reply);
		if (!svg) {
			throw Ahafrog.Office.AI.userError('draw-ai-no-svg');
		}
		return instance.ai.propose([{
			kind: 'draw-figure',
			label: t('draw-ai-kind-figure'),
			title: prompt.slice(0, 80),
			data: {
				svg,
				model: modelName(),
				request: prompt,
				drawingBefore: await drawingRef(instance),
				// Its only source is the sentence the user wrote
				unsupported: this.unsupportedNumbers(svgTexts(svg), [prompt]),
			},
		}]);
	};

	/**
	 * 改进所选: the selection redrawn -- relabelled, aligned, recoloured --
	 * as a replacement proposal for it.
	 */
	this.improveSelection = async function (instance, { instruction } = {}) {
		let deck = await instance.call('describe');
		let sel = deck.selection;
		if (!sel) {
			throw Ahafrog.Office.AI.userError('draw-ai-no-selection');
		}
		if (instruction === undefined) {
			instruction = await instance.ai.ask({
				title: t('draw-ai-improve-title'),
				placeholder: t('draw-ai-improve-placeholder'),
				go: t('draw-ai-improve-go'),
				value: t('draw-ai-improve-default'),
			});
			if (!instruction) {
				return null;
			}
		}
		await ensureModel();
		instance.ai.busy();
		let reply = await complete(
			'You improve one element of a scientific drawing. Return the element redrawn as '
				+ '<svg xmlns="http://www.w3.org/2000/svg" viewBox="..."> whose children replace it, in the SAME '
				+ 'coordinate system and at the same place and size (viewBox covering its box). Keep its meaning; '
				+ `relabel, align and recolour as asked. Keep every label's wording and every number exactly unless `
				+ 'the instruction itself changes them; add no labels, numbers or units the element does not have. '
				+ `Palette: ${paletteText.call(this)}. ` + SVG_RULES + FACT_RULES,
			'Instruction: ' + instruction
				+ '\nElement box: ' + JSON.stringify(sel.box)
				+ '\nElement:\n' + sel.markup.slice(0, 12000)
				+ (sel.context ? '\nIt shows this symbol:\n' + sel.context : ''),
			{ maxTokens: 6000, temperature: 0.3 }
		);
		let svg = Ahafrog.AF.SVG.sanitize(reply);
		if (!svg) {
			throw Ahafrog.Office.AI.userError('draw-ai-no-svg');
		}
		return instance.ai.propose([{
			kind: 'draw-improve',
			label: t('draw-ai-kind-improve'),
			title: instruction.slice(0, 80),
			data: {
				svg,
				targetId: sel.id,
				before: sel.markup,
				model: modelName(),
				request: instruction,
				drawingBefore: await drawingRef(instance),
				// A tidy-up carries over the element's numbers, nothing new
				unsupported: this.unsupportedNumbers(svgTexts(svg),
					[...svgTexts(`<svg xmlns="http://www.w3.org/2000/svg">${sel.markup}</svg>`), sel.context || '', instruction]),
			},
		}]);
	};

	/**
	 * 图注: a caption from what the drawing shows.
	 */
	this.caption = async function (instance) {
		await ensureModel();
		let deck = await instance.call('describe');
		if (!deck.texts.length && !Object.keys(deck.counts).length) {
			throw Ahafrog.Office.AI.userError('draw-ai-empty-drawing');
		}
		instance.ai.busy();
		let reply = await complete(
			'You write figure captions for scientific papers: "Figure N. <title sentence>. <one or two sentences '
				+ 'explaining the panels/flow>." Describe only what the figure shows: no numbers, sample sizes, '
				+ 'statistics, methods or conclusions that are not written on it; where the caption needs one, write '
				+ '"[?]". Plain text, one paragraph, in '
				+ language(deck.texts.join(' ')) + '.',
			'Drawing title: ' + Ahafrog.Draw.titleOf(instance.file)
				+ '\nText on the drawing: ' + deck.texts.join(' | ')
				+ '\nElements: ' + JSON.stringify(deck.counts),
			{ maxTokens: 500, temperature: 0.4 }
		);
		let text = Ahafrog.Office.AI.cleanText(reply).replace(/\n+/g, ' ');
		if (!text) {
			throw Ahafrog.Office.AI.userError('office-ai-failed');
		}
		return instance.ai.propose([{
			kind: 'draw-caption',
			label: t('draw-ai-kind-caption'),
			data: {
				text,
				model: modelName(),
				drawingBefore: await drawingRef(instance),
				unsupported: this.unsupportedNumbers([text], [...deck.texts, Ahafrog.Draw.titleOf(instance.file)]),
			},
		}]);
	};
};
