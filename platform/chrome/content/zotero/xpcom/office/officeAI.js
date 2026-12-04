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
 * Writing help in documents: rewrite a selection three ways, paraphrase,
 * check grammar and style, and cite the project's papers.
 *
 * Nothing here edits the document. Every result becomes a pending revision
 * in Ahafrog.Office.Review and waits for the user to accept or reject it --
 * the three rewrites wait one step earlier still, for the user to pick one.
 *
 * @namespace
 */
Ahafrog.Office.AI = new function () {
	let t = (id, args) => Ahafrog.Office.Review.t(id, args);
	let make = (...args) => Ahafrog.Office.Review.make(...args);

	// Paragraphs per model call: long passages go in chunks so one reply
	// never has to carry the whole document
	const CHUNK_CHARS = 2400;

	this.ACTIONS = ['rewrite', 'paraphrase', 'grammar', 'insert-citation', 'suggest-citations', 'restyle-citations', 'bibliography'];

	/**
	 * Run an action from the AI menu or the editor's context menu.
	 */
	this.run = async function (instance, action) {
		try {
			switch (action) {
				case 'rewrite':
					return await this.rewrite(instance);
				case 'paraphrase':
					return await this.paraphrase(instance);
				case 'grammar':
				case 'proofread':
					return await this.grammar(instance);
				case 'continue':
					return await this.continueWriting(instance);
				case 'translate':
					return await this.translate(instance);
				case 'summarize':
					return await this.summarize(instance);
				case 'chat':
					return await Ahafrog.Office.Writing.showChat(instance);
				case 'create':
					return await Ahafrog.Office.Writing.showCreate(instance);
				case 'format':
					return await Ahafrog.Office.Format.showPanel(instance);
				case 'insert-citation':
					return await Ahafrog.Office.Cite.showPicker(instance);
				case 'suggest-citations':
					return await Ahafrog.Office.Cite.suggest(instance);
				case 'bibliography':
					return await Ahafrog.Office.Cite.refreshBibliography(instance);
				case 'restyle-citations':
					return await Ahafrog.Office.Cite.restyleAll(instance);
				default:
					if (MODES[action]) {
						return await this.transform(instance, action);
					}
			}
		}
		catch (e) {
			Zotero.logError(e);
			instance.reviewPanel?.showWork(null);
			Ahafrog.AF.Mascot?.toast(instance._window, {
				mood: 'sad',
				message: e.userMessage || t('office-ai-failed'),
				duration: 5000,
			});
		}
		return null;
	};

	function userError(id) {
		let e = new Error(id);
		e.userMessage = t(id);
		return e;
	}
	this.userError = userError;

	async function ensureModel() {
		if (!await Ahafrog.AI.Provider.isConfigured()) {
			throw userError('office-ai-not-configured');
		}
	}

	/**
	 * One completion, thinking stripped.
	 */
	async function complete(system, user, { maxTokens = 2000, temperature, surface = 'office' } = {}) {
		let text = await Ahafrog.AI.Provider.chat({
			messages: [
				{ role: 'system', content: system },
				{ role: 'user', content: user },
			],
			maxTokens,
			temperature,
			// Ahafrog.AI.Routing picks the model for the surface
			surface,
		});
		return Ahafrog.AI.Chat?.stripThinking ? Ahafrog.AI.Chat.stripThinking(text) : String(text || '');
	}
	this._complete = complete;

	/**
	 * The first JSON value in a reply: models wrap it in prose or fences.
	 */
	function parseJSON(text) {
		text = String(text || '').replace(/```(?:json)?/gi, '').trim();
		try {
			return JSON.parse(text);
		}
		catch (e) {
			// Look for the outermost array or object
		}
		for (let [open, close] of [['[', ']'], ['{', '}']]) {
			let a = text.indexOf(open);
			let b = text.lastIndexOf(close);
			if (a >= 0 && b > a) {
				try {
					return JSON.parse(text.slice(a, b + 1));
				}
				catch (e) {
					// Try the other kind
				}
			}
		}
		return null;
	}
	this.parseJSON = parseJSON;

	function languageHint(text) {
		return /[\u4e00-\u9fff]/.test(text) ? 'Chinese' : 'the same language as the text';
	}

	/**
	 * The selection, as text and an anchor for a revision; null if empty.
	 */
	async function selectedRange(instance) {
		let sel = await instance.call('selection');
		if (!sel || sel.collapsed || !sel.text.trim()) {
			return null;
		}
		return sel;
	}

	// -- Three versions --

	/**
	 * Ask how to change the selection, get three versions, let the user pick
	 * one. The pick becomes a pending revision.
	 */
	this.rewrite = async function (instance, { instruction } = {}) {
		await ensureModel();
		let sel = await selectedRange(instance);
		if (!sel) {
			throw userError('office-ai-no-selection');
		}
		if (instruction === undefined) {
			instruction = await Ahafrog.AF.Dialog.prompt(instance._window, {
				title: t('office-ai-rewrite-title'),
				message: sel.text.length > 120 ? sel.text.slice(0, 120) + '…' : sel.text,
				placeholder: t('office-ai-rewrite-placeholder'),
				accept: t('office-ai-rewrite-go'),
			});
			if (instruction === null) {
				return null;
			}
		}
		let panel = instance.reviewPanel;
		panel.busy();
		let versions = await this.threeVersions(sel.text, instruction || '');
		if (!versions.length) {
			throw userError('office-ai-failed');
		}
		return this.showChoices(instance, sel, instruction, versions);
	};

	this.threeVersions = async function (text, instruction) {
		let reply = await complete(
			'You revise passages of academic writing. Produce exactly three '
				+ 'alternative versions of the passage that follow the instruction, '
				+ 'each a complete replacement for the passage, differing from each other '
				+ 'in wording or approach. Keep the meaning and any citations. Write in '
				+ languageHint(text) + '. Keep paragraph breaks as \\n. Reply with only a JSON '
				+ 'array of three strings.',
			`Instruction: ${instruction || 'Improve clarity and flow.'}\n\nPassage:\n${text}`,
			{ maxTokens: Math.min(4000, 600 + text.length * 4), temperature: 0.8 }
		);
		let parsed = parseJSON(reply);
		if (parsed && !Array.isArray(parsed)) {
			parsed = parsed.versions || parsed.options || Object.values(parsed);
		}
		let versions = Array.isArray(parsed)
			? parsed.map(v => (typeof v == 'string' ? v : v?.text || '')).map(v => v.trim()).filter(Boolean)
			: Ahafrog.AI.Chat?.parseNumberedLines?.(reply) || [];
		return versions.slice(0, 3);
	};

	/**
	 * The three versions side by side in the panel. Nothing changes in the
	 * document until the user picks one and then accepts it.
	 *
	 * @return {Promise<Object|null>} the revision made from the pick
	 */
	this.showChoices = function (instance, sel, instruction, versions) {
		let panel = instance.reviewPanel;
		let doc = panel.doc;
		let box = make(doc, 'div', 'office-ai-choices');
		box.append(make(doc, 'div', 'office-ai-choices-title', t('office-ai-choose')));
		if (instruction) {
			box.append(make(doc, 'div', 'office-ai-choices-instruction', instruction));
		}
		return new Promise((resolve) => {
			versions.forEach((text, i) => {
				let option = make(doc, 'div', 'office-ai-choice');
				option.append(
					make(doc, 'div', 'office-ai-choice-label', t('office-ai-version-label', { n: i + 1 })),
					make(doc, 'div', 'office-ai-choice-text', text),
				);
				let use = make(doc, 'button', 'af-btn office-ai-choice-use', t('office-ai-use-version'));
				use.addEventListener('click', async () => {
					panel.showWork(null);
					let rev = await instance.review.add({
						author: 'ai',
						kind: 'rewrite',
						mode: 'proposed',
						anchor: {
							paragraphId: sel.paragraphId,
							endParagraphId: sel.endParagraphId,
							start: sel.start,
							before: sel.text,
						},
						after: text,
						reason: instruction || '',
						alternatives: versions,
					});
					resolve(rev);
				});
				option.append(use);
				box.append(option);
			});
			let cancel = make(doc, 'button', 'af-btn af-btn-bare office-ai-choices-cancel', t('office-ai-cancel'));
			cancel.addEventListener('click', () => {
				panel.showWork(null);
				resolve(null);
			});
			box.append(cancel);
			panel.showWork(box);
		});
	};

	// -- Paraphrase and grammar: one pending revision per paragraph or fix --

	/**
	 * What to work on: the selected part of one paragraph, the selected
	 * paragraphs, or (nothing selected) the paragraph at the caret -- or the
	 * whole document, for checks.
	 *
	 * @return {Object[]} [{ paragraphId, start, text }]
	 */
	async function targets(instance, { wholeDocWhenCollapsed = false } = {}) {
		let sel = await instance.call('selection');
		let paragraphs = (await instance.call('paragraphs')).filter(p => !p.block);
		if (sel && !sel.collapsed && !sel.endParagraphId && sel.text.trim()) {
			return [{ paragraphId: sel.paragraphId, start: sel.start, text: sel.text }];
		}
		let chosen;
		if (sel && !sel.collapsed) {
			let ids = new Set(sel.paragraphIds);
			chosen = paragraphs.filter(p => ids.has(p.id));
		}
		else if (wholeDocWhenCollapsed || !sel) {
			chosen = paragraphs;
		}
		else {
			chosen = paragraphs.filter(p => p.id == sel.paragraphId);
		}
		return chosen.filter(p => p.text.trim())
			.map(p => ({ paragraphId: p.id, start: 0, text: p.text }));
	}
	this._targets = targets;

	function chunk(items) {
		let out = [];
		let current = [];
		let size = 0;
		for (let item of items) {
			if (current.length && size + item.text.length > CHUNK_CHARS) {
				out.push(current);
				current = [];
				size = 0;
			}
			current.push(item);
			size += item.text.length;
		}
		if (current.length) {
			out.push(current);
		}
		return out;
	}

	function numbered(items) {
		return items.map((item, i) => `[${i + 1}] ${item.text}`).join('\n\n');
	}

	/**
	 * Smart-edit modes: each rewrites the target paragraphs one way. One
	 * pending revision per paragraph; the mode is the revision's kind.
	 */
	const MODES = {
		paraphrase: 'Paraphrase: restate in fresh wording with the same meaning.',
		polish: 'Polish: fix awkward phrasing and improve flow and clarity. Keep the meaning and roughly the length.',
		shorten: 'Shorten: make it about 30-50% more concise without dropping any claim.',
		expand: 'Expand: elaborate with more explanation and connecting reasoning (about 50% longer). Do not invent data, results or citations.',
		rework: 'Rewrite: restructure the sentences so the argument is clearer.',
		synonyms: 'Replace repeated or weak words with precise synonyms. Keep the sentence structure.',
		academic: 'Make it academic: a precise, formal register suitable for a peer-reviewed journal, with appropriately hedged claims.',
		formal: 'Make it formal: remove colloquial and conversational expressions.',
	};
	this.MODES = Object.keys(MODES);

	this.paraphrase = function (instance, options = {}) {
		return this.transform(instance, 'paraphrase', options);
	};

	this.transform = async function (instance, mode, { instruction = '' } = {}) {
		await ensureModel();
		let items = await targets(instance);
		if (!items.length) {
			throw userError('office-ai-no-selection');
		}
		let panel = instance.reviewPanel;
		let made = [];
		let batches = chunk(items);
		for (let [n, batch] of batches.entries()) {
			panel.busy(t('office-ai-progress', { done: n, total: batches.length }));
			let reply = await complete(
				'You edit academic writing. ' + (MODES[mode] || MODES.paraphrase) + ' Apply this to '
					+ 'each numbered paragraph separately, keeping terminology, numbers and '
					+ 'citations exactly. Write in ' + languageHint(batch[0].text) + '. '
					+ (instruction ? 'Also: ' + instruction + '. ' : '')
					+ 'Plain text, no markdown. Reply with only a JSON array of strings, one '
					+ 'per paragraph, in order, the same count as the input.',
				numbered(batch),
				{ maxTokens: Math.min(6000, 400 + batch.reduce((n, i) => n + i.text.length, 0) * 3) }
			);
			let parsed = parseJSON(reply);
			if (!Array.isArray(parsed)) {
				continue;
			}
			let revs = [];
			batch.forEach((item, i) => {
				let after = typeof parsed[i] == 'string' ? cleanText(parsed[i]) : '';
				if (!after || after == item.text) {
					return;
				}
				revs.push({
					author: 'ai',
					kind: mode,
					mode: 'proposed',
					anchor: { paragraphId: item.paragraphId, start: item.start, before: item.text },
					after,
					reason: instruction,
				});
			});
			made.push(...await instance.review.addMany(revs));
			panel.toggle(true);
		}
		panel.showWork(null);
		if (!made.length) {
			Ahafrog.AF.Mascot?.toast(instance._window, { mood: 'happy', message: t('office-ai-nothing-found') });
		}
		return made;
	};

	/**
	 * Model text as document text: no markdown marks, single line breaks
	 * between paragraphs.
	 */
	function cleanText(text) {
		return String(text || '')
			.replace(/\*\*([^*]+)\*\*/g, '$1')
			.replace(/^#{1,6}\s+/gm, '')
			.replace(/\r\n/g, '\n')
			.replace(/\n{2,}/g, '\n')
			.trim();
	}
	this.cleanText = cleanText;

	/**
	 * Where new text goes: into the paragraph at the caret when it is empty,
	 * otherwise as new paragraphs after it.
	 *
	 * @return {Object} { anchor, prefix } -- prefix goes before the new text
	 */
	async function insertionPoint(instance) {
		let sel = await instance.call('selection');
		let paragraphs = await instance.call('paragraphs');
		let id = sel ? (sel.endParagraphId || sel.paragraphId) : null;
		let p = paragraphs.find(q => q.id == id)
			|| [...paragraphs].reverse().find(q => q.text.trim())
			|| paragraphs[paragraphs.length - 1];
		if (!p) {
			return null;
		}
		if (!p.text.trim()) {
			return { anchor: { paragraphId: p.id, before: '', start: 0 }, prefix: '', paragraph: p };
		}
		return {
			anchor: { paragraphId: p.id, before: '', start: p.text.length, context: p.text.slice(-30) },
			prefix: '\n',
			paragraph: p,
		};
	}
	this.insertionPoint = insertionPoint;

	/**
	 * Propose new text at the caret as a pending insertion.
	 *
	 * @param {Object[]} [cites] - citations inside text: [{ start, end, itemKeys, libraryID }]
	 */
	this.proposeInsertion = async function (instance, text, { kind, reason = '', cites = null, at = null } = {}) {
		at = at || await insertionPoint(instance);
		if (!at || !text) {
			return null;
		}
		let after = at.prefix + text;
		return instance.review.add({
			author: 'ai',
			kind,
			mode: 'proposed',
			anchor: at.anchor,
			after,
			reason,
			cites: cites ? cites.map(c => ({ ...c, start: c.start + at.prefix.length, end: c.end + at.prefix.length })) : undefined,
		});
	};

	/**
	 * The document's text, for context: paragraphs joined, the end kept when
	 * it is too long (what comes last is what is being written).
	 */
	async function documentText(instance, max = 6000) {
		let paragraphs = await instance.call('paragraphs');
		let text = paragraphs.filter(p => !p.block)
			.map(p => p.text)
			.join('\n')
			.trim();
		return text.length > max ? '…' + text.slice(-max) : text;
	}
	this.documentText = documentText;

	/**
	 * 续写: continue from the caret paragraph.
	 */
	this.continueWriting = async function (instance) {
		await ensureModel();
		let at = await insertionPoint(instance);
		let paragraphs = await instance.call('paragraphs');
		let upTo = paragraphs.slice(0, paragraphs.findIndex(p => p.id == at?.paragraph.id) + 1)
			.map(p => p.text)
			.join('\n')
			.trim();
		if (!upTo) {
			throw userError('office-ai-empty-document');
		}
		instance.reviewPanel.busy();
		let reply = await complete(
			'You continue academic writing. Write the next one or two paragraphs that '
				+ 'follow on naturally from the text, in the same voice and in '
				+ languageHint(upTo) + '. Do not repeat what is written, do not invent '
				+ 'data or citations. Plain text, no markdown, no preamble.',
			upTo.slice(-5000),
			{ maxTokens: 1200, temperature: 0.7 }
		);
		instance.reviewPanel.showWork(null);
		let text = cleanText(reply);
		if (!text) {
			throw userError('office-ai-failed');
		}
		return this.proposeInsertion(instance, text, { kind: 'continue', at });
	};

	/**
	 * 平行翻译: each paragraph's translation as a pending new paragraph right
	 * after it, Chinese to English and anything else to Chinese.
	 */
	this.translate = async function (instance) {
		await ensureModel();
		let items = (await targets(instance, { wholeDocWhenCollapsed: true }));
		let paragraphs = await instance.call('paragraphs');
		// Whole paragraphs only: a translation goes after its paragraph
		let ids = new Set(items.map(i => i.paragraphId));
		items = paragraphs.filter(p => ids.has(p.id) && p.text.trim())
			.map(p => ({ paragraphId: p.id, start: 0, text: p.text }));
		if (!items.length) {
			throw userError('office-ai-no-selection');
		}
		let panel = instance.reviewPanel;
		let made = [];
		let batches = chunk(items);
		for (let [n, batch] of batches.entries()) {
			panel.busy(t('office-ai-progress', { done: n, total: batches.length }));
			let reply = await complete(
				'You translate academic writing. Translate each numbered paragraph: '
					+ 'Chinese into English, anything else into Chinese. Keep terminology '
					+ 'precise, keep numbers and citations as they are. Reply with only a '
					+ 'JSON array of strings, one per paragraph, in order.',
				numbered(batch),
				{ maxTokens: Math.min(6000, 400 + batch.reduce((n, i) => n + i.text.length, 0) * 3), temperature: 0 }
			);
			let parsed = parseJSON(reply);
			if (!Array.isArray(parsed)) {
				continue;
			}
			let revs = [];
			batch.forEach((item, i) => {
				let text = typeof parsed[i] == 'string' ? cleanText(parsed[i]) : '';
				if (!text) {
					return;
				}
				revs.push({
					author: 'ai',
					kind: 'translate',
					mode: 'proposed',
					anchor: { paragraphId: item.paragraphId, before: '', start: item.text.length, context: item.text.slice(-30) },
					after: '\n' + text.replace(/\n/g, ' '),
				});
			});
			made.push(...await instance.review.addMany(revs));
			panel.toggle(true);
		}
		panel.showWork(null);
		return made;
	};

	/**
	 * Tools > Translate document: a new document beside this one, every
	 * paragraph translated, headings and lists kept as they were. Tables
	 * and images stay in the original; inline formatting is not carried
	 * (a translation moves words, so its runs would not line up).
	 *
	 * @param {'zh'|'en'} to
	 */
	this.translateDocument = async function (instance, to) {
		await ensureModel();
		let result = await instance._request('office:export', { format: 'json' });
		if (!result.bytes) {
			throw new Error(result.error || 'Office: no snapshot');
		}
		let snapshot = JSON.parse(new TextDecoder().decode(result.bytes));
		let body = snapshot.body || {};
		let stream = body.dataStream || '';
		// Main-body paragraphs only: a table cell's are inside \x1a..\x0f
		let paragraphs = [];
		let start = 0;
		let depth = 0;
		for (let p of body.paragraphs || []) {
			let raw = stream.slice(start, p.startIndex);
			for (let c of raw) {
				if (c == '\x1a') depth++;
				else if (c == '\x0f') depth--;
			}
			let text = raw.replace(/[\x00-\x1f\ufffc]/g, '');
			if (depth == 0 && !/[\x1a\x0f]/.test(raw)) {
				paragraphs.push({ text, style: p.paragraphStyle || {}, bullet: p.bullet || null });
			}
			start = p.startIndex + 1;
		}
		let items = paragraphs.map((p, i) => ({ index: i, text: p.text })).filter(i => i.text.trim());
		if (!items.length) {
			throw userError('office-ai-no-selection');
		}
		let target = to == 'en' ? 'English' : 'Simplified Chinese';
		let panel = instance.reviewPanel;
		let batches = chunk(items);
		for (let [n, batch] of batches.entries()) {
			panel?.busy(t('office-ai-progress', { done: n, total: batches.length }));
			let reply = await complete(
				`You translate academic writing into ${target}. Translate each numbered paragraph. `
					+ 'Keep terminology precise, keep numbers, names and citations as they are. Reply with only a '
					+ 'JSON array of strings, one per paragraph, in order.',
				numbered(batch),
				{ maxTokens: Math.min(6000, 400 + batch.reduce((m, i) => m + i.text.length, 0) * 3), temperature: 0 }
			);
			let parsed = parseJSON(reply);
			if (Array.isArray(parsed)) {
				batch.forEach((item, i) => {
					if (typeof parsed[i] == 'string' && parsed[i].trim()) {
						paragraphs[item.index].text = cleanText(parsed[i]).replace(/\n/g, ' ');
					}
				});
			}
		}
		panel?.showWork(null);
		let dataStream = '';
		let out = [];
		for (let p of paragraphs) {
			dataStream += p.text;
			out.push({ startIndex: dataStream.length, paragraphStyle: p.style, ...(p.bullet ? { bullet: p.bullet } : {}) });
			dataStream += '\r';
		}
		dataStream += '\n';
		let title = Ahafrog.Office.titleOf(instance.file) + (to == 'en' ? ' (EN)' : ' (\u4e2d\u6587)');
		let translated = {
			id: 'af-translated',
			title,
			body: { dataStream, paragraphs: out, textRuns: [], customRanges: [], customBlocks: [], sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'translated' }] },
			documentStyle: snapshot.documentStyle,
		};
		let path = await Ahafrog.Office._freePath(instance.collection, title, '.docx');
		await IOUtils.writeUTF8(path, '');
		return Ahafrog.Office.open({
			file: path,
			collection: instance.collection,
			window: instance._window,
			importData: { format: 'snapshot', bytes: new TextEncoder().encode(JSON.stringify(translated)) },
		});
	};

	/**
	 * Tools > Dictionary: what the selected word or phrase means, in a
	 * dialog. Words are looked up with the model; there is no offline
	 * dictionary in the app.
	 */
	this.define = async function (instance, word) {
		word = String(word || '').trim().slice(0, 80);
		if (!word) {
			throw userError('office-ai-no-selection');
		}
		await ensureModel();
		instance.reviewPanel?.busy(t('office-docs-dictionary-busy', { word }));
		try {
			let reply = await complete(
				'You are a concise bilingual dictionary for academic readers. For the given word or phrase give: '
					+ 'pronunciation if useful, part of speech, the meanings (most common first, at most four), '
					+ 'a short example sentence, and the Chinese (or, for a Chinese term, English) equivalent. '
					+ 'Plain text, no markdown.',
				word,
				{ maxTokens: 600, temperature: 0 }
			);
			Zotero.alert(instance._window, word, cleanText(reply));
			return reply;
		}
		finally {
			instance.reviewPanel?.showWork(null);
		}
	};

	/**
	 * 总结: a summary of the selection (or the document) shown first; the
	 * user can put it in the document as a pending insertion.
	 */
	this.summarize = async function (instance) {
		await ensureModel();
		let sel = await instance.call('selection');
		let source = sel && !sel.collapsed && sel.text.trim() ? sel.text : await documentText(instance, 12000);
		if (!source.trim()) {
			throw userError('office-ai-empty-document');
		}
		let panel = instance.reviewPanel;
		panel.busy();
		let reply = await complete(
			'Summarize the academic text for its author: the main question, approach, '
				+ 'findings and open issues, in one short paragraph of at most 150 words, in '
				+ languageHint(source) + '. Plain text, no markdown.',
			source,
			{ maxTokens: 800, temperature: 0.2 }
		);
		let text = cleanText(reply);
		if (!text) {
			throw userError('office-ai-failed');
		}
		let doc = panel.doc;
		let box = make(doc, 'div', 'office-ai-choices office-ai-summary');
		box.append(make(doc, 'div', 'office-ai-choices-title', t('office-ai-summary-title')));
		let card = make(doc, 'div', 'office-ai-choice');
		card.append(make(doc, 'div', 'office-ai-choice-text', text));
		let insert = make(doc, 'button', 'af-btn office-ai-insert', t('office-ai-insert-pending'));
		insert.addEventListener('click', async () => {
			panel.showWork(null);
			await this.proposeInsertion(instance, text, { kind: 'summary' });
		});
		card.append(insert);
		let close = make(doc, 'button', 'af-btn af-btn-bare office-ai-choices-cancel', t('office-cite-done'));
		close.addEventListener('click', () => panel.showWork(null));
		box.append(card, close);
		panel.showWork(box);
		return text;
	};

	/**
	 * Grammar and style: each fix is a small pending revision over the exact
	 * words it changes, with a short reason.
	 */
	this.grammar = async function (instance) {
		await ensureModel();
		let items = await targets(instance, { wholeDocWhenCollapsed: true });
		if (!items.length) {
			throw userError('office-ai-no-selection');
		}
		let panel = instance.reviewPanel;
		let made = [];
		let batches = chunk(items);
		for (let [n, batch] of batches.entries()) {
			panel.busy(t('office-ai-progress', { done: n, total: batches.length }));
			let reply = await complete(
				'You are a careful copy editor for academic writing, like Grammarly. '
					+ 'Find grammar errors, wrong word choice, agreement errors, typos, '
					+ 'wordiness and unclear phrasing in the numbered paragraphs. For each '
					+ 'issue give the paragraph number, the exact original words copied '
					+ 'verbatim (short, just the part to change), the replacement, and a '
					+ 'reason of at most 6 words in ' + languageHint(batch[0].text) + '. '
					+ 'Do not rewrite content that is fine. Reply with only a JSON array of '
					+ 'objects {"p": number, "original": string, "replacement": string, '
					+ '"reason": string}; [] if there is nothing to fix.',
				numbered(batch),
				{ maxTokens: 3000, temperature: 0 }
			);
			let parsed = parseJSON(reply);
			if (!Array.isArray(parsed)) {
				continue;
			}
			let revs = [];
			let seen = new Set();
			for (let issue of parsed) {
				let item = batch[(Number(issue?.p) || 0) - 1];
				let original = String(issue?.original || '');
				let replacement = String(issue?.replacement ?? '');
				if (!item || !original || original == replacement) {
					continue;
				}
				let at = item.text.indexOf(original);
				let key = item.paragraphId + ':' + at;
				// Words the model did not copy exactly cannot be anchored
				if (at < 0 || seen.has(key)) {
					continue;
				}
				seen.add(key);
				revs.push({
					author: 'ai',
					kind: 'grammar',
					mode: 'proposed',
					anchor: { paragraphId: item.paragraphId, start: item.start + at, before: original },
					after: replacement,
					reason: String(issue.reason || '').slice(0, 40),
				});
			}
			made.push(...await instance.review.addMany(revs));
			panel.toggle(true);
		}
		panel.showWork(null);
		if (!made.length) {
			Ahafrog.AF.Mascot?.toast(instance._window, { mood: 'happy', message: t('office-ai-nothing-found') });
		}
		return made;
	};

	// 16px line icons for the ribbon, drawn for this app (stroke = currentColor)
	const ICONS = {
		create: 'M8 1.5l1.6 3.4 3.4 1.6-3.4 1.6L8 11.5 6.4 8.1 3 6.5l3.4-1.6zM12.5 11l.7 1.5 1.5.7-1.5.7-.7 1.5-.7-1.5-1.5-.7 1.5-.7z',
		edit: 'M3 13h3l7-7-3-3-7 7zM9 4l3 3',
		continue: 'M2.5 4h8M2.5 7h8M2.5 10h5M10 10.5l2 2 2-2M12 7v5.5',
		proofread: 'M3 8.5l3 3 7-7M3 4h4',
		versions: 'M2.5 3.5h7v4h-7zM4.5 9.5h7v4h-7zM11.5 5.5h2v6',
		translate: 'M2 3.5h6M5 2v1.5M3.5 3.5c.5 2.5 2 4 4 5M6.5 3.5c-.5 2.5-2 4-4 5M9 14l2.5-6 2.5 6M9.8 12h3.4',
		summarize: 'M3 3.5h10M3 6.5h10M3 9.5h6M3 12.5h4',
		chat: 'M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z',
		format: 'M3 2.5h10v11H3zM5 5h6M5 7.5h6M5 10h3.5',
		cite: 'M4 5.5h3v3c0 2-1 3-3 3.5M9.5 5.5h3v3c0 2-1 3-3 3.5',
		more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
	};

	function icon(doc, name) {
		let svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
		svg.setAttribute('viewBox', '0 0 16 16');
		svg.setAttribute('width', '16');
		svg.setAttribute('height', '16');
		svg.setAttribute('aria-hidden', 'true');
		svg.classList.add('office-ribbon-icon');
		let path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
		path.setAttribute('d', ICONS[name] || ICONS.more);
		svg.append(path);
		return svg;
	}

	const SMART_EDIT = ['polish', 'shorten', 'expand', 'rework', 'synonyms', 'academic', 'formal', 'paraphrase'];
	const CITE_MENU = ['insert-citation', 'suggest-citations', 'restyle-citations', 'bibliography'];

	/**
	 * The AI row under the office bar: one button per action, two drop-down
	 * groups, and a "more" menu that takes whatever does not fit.
	 */
	this.buildRibbon = function (instance, parent) {
		let doc = parent.ownerDocument;
		let ribbon = make(doc, 'div', 'office-ai-ribbon');
		ribbon.setAttribute('role', 'toolbar');
		let popups = [];
		let menuFor = (actions) => {
			let popup = doc.createXULElement('menupopup');
			popup.classList.add('office-ai-menu');
			for (let action of actions) {
				let item = doc.createXULElement('menuitem');
				item.setAttribute('label', t('office-ai-action-' + action));
				item.dataset.action = action;
				item.addEventListener('command', () => this.run(instance, action));
				popup.append(item);
			}
			popups.push(popup);
			return popup;
		};
		let button = (name, label, onClick, { primary = false, dropdown = false } = {}) => {
			let b = make(doc, 'button', 'office-ribbon-btn' + (primary ? ' primary' : ''));
			b.dataset.action = name;
			b.append(icon(doc, ICON_OF[name] || name), make(doc, 'span', 'office-ribbon-label', label));
			if (dropdown) {
				b.append(make(doc, 'span', 'office-ribbon-caret', '▾'));
			}
			b.addEventListener('click', () => onClick(b));
			ribbon.append(b);
			return b;
		};
		const ICON_OF = { 'smart-edit': 'edit', rewrite3: 'versions', 'cite-menu': 'cite' };
		let run = action => () => this.run(instance, action);

		button('create', t('office-ai-action-create'), run('create'), { primary: true });
		let smart = menuFor(SMART_EDIT);
		button('smart-edit', t('office-ai-action-smart-edit'), b => smart.openPopup(b, 'after_start'), { dropdown: true });
		button('continue', t('office-ai-action-continue'), run('continue'));
		button('proofread', t('office-ai-action-proofread'), run('proofread'));
		button('rewrite3', t('office-ai-action-rewrite3'), run('rewrite'));
		button('translate', t('office-ai-action-translate'), run('translate'));
		button('summarize', t('office-ai-action-summarize'), run('summarize'));
		button('chat', t('office-ai-action-chat'), run('chat'));
		button('format', t('office-ai-action-format'), run('format'));
		let cite = menuFor(CITE_MENU);
		cite.append(Ahafrog.Office.Cite.styleMenu(instance, doc));
		button('cite-menu', t('office-ai-action-cite-menu'), b => cite.openPopup(b, 'after_start'), { dropdown: true });

		// What does not fit goes into "more"
		let more = make(doc, 'button', 'office-ribbon-btn office-ribbon-more');
		more.append(icon(doc, 'more'));
		more.title = t('office-ai-more');
		more.hidden = true;
		let morePopup = doc.createXULElement('menupopup');
		morePopup.classList.add('office-ai-menu');
		popups.push(morePopup);
		more.addEventListener('click', () => morePopup.openPopup(more, 'after_end'));
		ribbon.append(more);

		let fit = () => {
			let buttons = [...ribbon.querySelectorAll('.office-ribbon-btn:not(.office-ribbon-more)')];
			buttons.forEach(b => b.hidden = false);
			more.hidden = true;
			let width = ribbon.clientWidth;
			if (!width || ribbon.scrollWidth <= width) {
				return;
			}
			more.hidden = false;
			let room = width - more.offsetWidth - 8;
			let hidden = [];
			for (let b of buttons.slice().reverse()) {
				if (b.offsetLeft + b.offsetWidth <= room || b.classList.contains('primary')) {
					break;
				}
				b.hidden = true;
				hidden.unshift(b);
			}
			morePopup.replaceChildren();
			for (let b of hidden) {
				let action = b.dataset.action;
				let actions = action == 'smart-edit' ? SMART_EDIT : (action == 'cite-menu' ? CITE_MENU : [action == 'rewrite3' ? 'rewrite' : action]);
				for (let a of actions) {
					let item = doc.createXULElement('menuitem');
					item.setAttribute('label', t('office-ai-action-' + (action == 'rewrite3' ? 'rewrite3' : a)));
					item.addEventListener('command', () => this.run(instance, a));
					morePopup.append(item);
				}
				if (action == 'cite-menu') {
					morePopup.append(Ahafrog.Office.Cite.styleMenu(instance, doc));
				}
			}
		};
		let observer = new doc.defaultView.ResizeObserver(() => fit());
		observer.observe(ribbon);
		parent.append(ribbon, ...popups);
		return { ribbon, fit, destroy: () => observer.disconnect() };
	};
};

/**
 * Citations in documents, from the library: each citation is a custom range
 * in the text carrying the cited items' keys, so it can be found again and
 * the bibliography rebuilt from whatever the document cites.
 *
 * Formatted with the user's Quick Copy style when the styles are loaded,
 * otherwise in author-date form.
 *
 * @namespace
 */
Ahafrog.Office.Cite = new function () {
	let t = (id, args) => Ahafrog.Office.Review.t(id, args);
	let make = (...args) => Ahafrog.Office.Review.make(...args);
	const DEFAULT_STYLE = 'http://www.zotero.org/styles/apa';

	/**
	 * The document's style (AI 排版 can set one), else the Quick Copy style.
	 */
	this.styleID = function (instance) {
		if (instance?.review?.citationStyle) {
			return instance.review.citationStyle;
		}
		try {
			let setting = Zotero.QuickCopy.unserializeSetting(Zotero.Prefs.get('export.quickCopy.setting'));
			if (setting?.mode == 'bibliography' && setting.id) {
				return setting.id;
			}
		}
		catch (e) {
			// Fall through to the default
		}
		return DEFAULT_STYLE;
	};

	async function style(id) {
		try {
			await Zotero.Styles.init();
			return Zotero.Styles.get(id || Ahafrog.Office.Cite.styleID()) || null;
		}
		catch (e) {
			return null;
		}
	}

	/**
	 * Whether the style puts its citations at the foot of the page.
	 *
	 * A note style -- Chicago notes, Turabian -- renders a citation as the
	 * body of a footnote: `Slater and Wilbur, "A Framework for Immersive
	 * Virtual Environments (FIVE)."` That is right at the foot of the page
	 * and wrong in the middle of a sentence. Zotero's Quick Copy default is
	 * a note style, so a document whose author has not chosen one is in one.
	 *
	 * So a citation in a note style goes into the document as a real
	 * footnote: the mark in the run of text, this text in the note. The
	 * host does that for any citation marked `footnote` (review.ts
	 * insertBody), which is every path that writes one -- Insert citation,
	 * a suggestion, a paste from the reader, a drafted section, a restyle.
	 */
	async function isNoteStyle(id) {
		let s = await style(id);
		return !!s && s.class == 'note';
	}
	this.isNoteStyle = isNoteStyle;

	// Citations are English whatever language the app is in ("et al.", "p.",
	// "Retrieved from") -- what journals expect. ahafrog.cite.locale overrides
	function locale() {
		return Zotero.Prefs.get('ahafrog.cite.locale') || 'en-US';
	}

	/**
	 * A space between a claim and its citation, as Word users type it --
	 * except after a space already, or after CJK punctuation.
	 */
	function needsSpace(context) {
		return !!context && !/\s$/.test(context) && !/[\u3000-\u303f\uff00-\uffef]$/.test(context);
	}

	function year(item) {
		let date = item.getField('date', true, true) || '';
		return date.slice(0, 4).replace(/^0000$/, '') || 'n.d.';
	}

	function fallbackCitation(items, locators = []) {
		return '(' + items.map((item, i) => `${item.firstCreator || item.getDisplayTitle()}, ${year(item)}`
			+ (locators[i] ? `, p. ${locators[i]}` : '')).join('; ') + ')';
	}

	function fallbackEntry(item) {
		let creators = item.getCreators().map(c => c.lastName + (c.firstName ? ', ' + c.firstName.charAt(0) + '.' : ''));
		let parts = [];
		parts.push((creators.join(', ') || item.firstCreator || '') + ` (${year(item)}).`);
		parts.push(item.getDisplayTitle() + '.');
		let pub = item.getField('publicationTitle', false, true);
		if (pub) {
			parts.push(pub + '.');
		}
		return parts.join(' ').trim();
	}

	function citationItems({ items, locators = [] }) {
		return items.map((item, i) => (locators[i]
			? { id: item.id, locator: String(locators[i]), label: 'page' }
			: { id: item.id }));
	}

	/**
	 * Citations formatted where they stand in the document: a numeric style
	 * numbers papers in the order the document first cites them (the
	 * bibliography's order, see refreshBibliography), and the same paper
	 * cited again keeps its number. A citation formatted on its own has
	 * nothing before it, so in a numeric style it is always [1].
	 *
	 * A note style's citations stay one footnote each, as before: in the
	 * document's run of text (noteIndex 0) the style's ibid. would be wrong.
	 *
	 * @param {Array<{ items: Zotero.Item[], locators?: String[] }>} clusters - in document order
	 * @param {String} [styleID]
	 * @return {Promise<String[]>} one text per cluster
	 */
	this.formatCitations = async function (clusters, styleID) {
		if (!clusters.length) {
			return [];
		}
		let s = await style(styleID);
		if (s) {
			try {
				let csl = s.getCiteProc(locale(), 'text');
				let texts = null;
				if (s.class != 'note') {
					let built = csl.rebuildProcessorState(clusters.map((c, i) => ({
						citationID: 'afcite' + i,
						citationItems: citationItems(c),
						properties: { noteIndex: 0 },
					})), 'text', []);
					// citeproc-rs rebuilds without handing the texts back
					if (Array.isArray(built)) {
						let byID = new Map(built.map(([id, , text]) => [id, text]));
						texts = clusters.map((c, i) => byID.get('afcite' + i));
					}
				}
				if (!texts) {
					csl.updateItems([...new Set(clusters.flatMap(c => c.items.map(item => item.id)))]);
					texts = clusters.map(c => csl.previewCitationCluster(
						{ citationItems: citationItems(c), properties: {} }, [], [], 'text'));
				}
				csl.free?.();
				return clusters.map((c, i) => (texts[i] && texts[i].trim()
					? texts[i].trim()
					: fallbackCitation(c.items, c.locators)));
			}
			catch (e) {
				Zotero.debug('Office.Cite: style failed, using author-date: ' + e);
			}
		}
		return clusters.map(c => fallbackCitation(c.items, c.locators));
	};

	/**
	 * @param {Zotero.Item[]} items
	 * @param {String} [styleID]
	 * @param {String[]} [locators] - a page per item ('' for none)
	 * @param {Object[]} [prior] - the clusters the document cites before this
	 *   one (documentClusters), so a numeric style numbers it after them
	 */
	this.formatCitation = async function (items, styleID, locators = [], prior = []) {
		let texts = await this.formatCitations([...prior, { items, locators }], styleID);
		return texts[texts.length - 1];
	};

	/**
	 * The document's citations as clusters to format against, in the order
	 * the document cites them.
	 */
	this.documentClusters = async function (instance) {
		let cites = await instance.call('citations');
		return (cites || []).map(cite => this.itemsOf(cite)).filter(c => c.items.length);
	};

	async function isNumeric(id) {
		let s = await style(id);
		return !!s && s.class != 'note' && s.categories == 'numeric';
	}

	/**
	 * Keep a numeric style's numbers true: a citation inserted before others,
	 * or one taken out, moves the numbers of those after it. Like caption
	 * numbers, this brings the document into line in place rather than
	 * proposing each shifted number for review. Only a citation whose text
	 * differs from the new one in its digits alone is rewritten, so this
	 * never restyles (restyleCitations does that, for review).
	 *
	 * @return {Promise<Number>} how many citations were renumbered
	 */
	this.renumber = async function (instance) {
		let styleID = this.styleID(instance);
		if (!await isNumeric(styleID)) {
			return 0;
		}
		let cites = (await instance.call('citations')).filter(c => !c.footnote);
		let clusters = cites.map(cite => this.itemsOf(cite));
		let live = cites.filter((c, i) => clusters[i].items.length);
		let texts = await this.formatCitations(clusters.filter(c => c.items.length), styleID);
		let digitless = s => String(s || '').replace(/\d+/g, '#').trim();
		let count = 0;
		for (let [i, cite] of live.entries()) {
			let text = texts[i];
			let current = String(cite.text || '');
			if (text == current.trim() || digitless(text) != digitless(current)) {
				continue;
			}
			// Keep any space the citation's range carries around it
			let after = current.replace(current.trim(), text);
			let result = await instance.call('apply', {
				anchor: { paragraphId: '', before: current, rangeId: cite.rangeId },
				after,
				citation: {
					itemKeys: cite.itemKeys,
					libraryID: cite.libraryID,
					locators: cite.locators,
					evidence: cite.evidence,
					rangeId: cite.rangeId,
				},
			});
			if (result?.ok) {
				count++;
			}
		}
		return count;
	};

	/**
	 * The papers a citation in the document points at, in its order, with
	 * the page each is cited at.
	 *
	 * @param {Object} cite - from the host's citations()
	 * @return {{ items: Zotero.Item[], locators: String[] }}
	 */
	this.itemsOf = function (cite) {
		let items = [];
		let locators = [];
		(cite.itemKeys || []).forEach((key, i) => {
			let item = Zotero.Items.getByLibraryAndKey(cite.libraryID || Zotero.Libraries.userLibraryID, key);
			if (item) {
				items.push(item);
				locators.push((cite.locators || [])[i] || '');
			}
		});
		return { items, locators };
	};

	// The styles offered in the 引用 menu: all installed with the app. Quick
	// Copy ships on a Chicago footnote style, where three papers cited at once
	// are one note numbered "1", and without a choice here that was the only
	// look a document could have
	const MENU_STYLES = [
		['ieee', 'ieee'],
		['apa', 'apa'],
		['chicago-author-date', 'chicago-author-date'],
		['chicago-notes', 'chicago-shortened-notes-bibliography'],
	].map(([label, name]) => ({ label, id: 'http://www.zotero.org/styles/' + name }));
	this.MENU_STYLES = MENU_STYLES;

	/**
	 * The 引用样式 submenu, ticking the document's style.
	 */
	this.styleMenu = function (instance, doc) {
		let menu = doc.createXULElement('menu');
		menu.classList.add('office-cite-style-menu');
		menu.setAttribute('label', t('office-cite-style-menu'));
		let popup = doc.createXULElement('menupopup');
		for (let { label, id } of MENU_STYLES) {
			let item = doc.createXULElement('menuitem');
			item.setAttribute('type', 'radio');
			item.setAttribute('label', t('office-cite-style-' + label));
			item.dataset.style = id;
			item.addEventListener('command', () => {
				this.setStyle(instance, id).catch(e => Zotero.logError(e));
			});
			popup.append(item);
		}
		popup.addEventListener('popupshowing', () => {
			let current = this.styleID(instance);
			for (let item of popup.children) {
				item.toggleAttribute('checked', item.dataset.style == current);
			}
		});
		menu.append(popup);
		return menu;
	};

	/**
	 * Give this document a citation style and bring what it already cites
	 * into it, as changes to accept.
	 */
	this.setStyle = async function (instance, styleID) {
		// Switching again before accepting replaces the earlier proposal
		for (let rev of instance.review.pending().filter(r => r.kind == 'cite-style')) {
			await instance.review.reject(rev.id);
		}
		instance.review.citationStyle = styleID;
		await instance.review.changed();
		return this.restyleAll(instance);
	};

	/**
	 * Every citation in the document's style, from its papers -- pasted ones
	 * and inserted ones alike -- each a pending change to accept or reject,
	 * then the bibliography. Says so when everything already matches.
	 */
	this.restyleAll = async function (instance) {
		let revs = await Ahafrog.Office.Format.restyleCitations(instance);
		let count = revs?.length || 0;
		await this.refreshBibliography(instance, { onlyIfPresent: true });
		Ahafrog.AF?.Mascot?.toast(instance._window, {
			mood: count ? 'aha' : 'happy',
			message: t(count ? 'office-cite-restyled' : 'office-cite-restyled-none', { count })
		});
		return revs;
	};

	/**
	 * A paste from the reader or a note that carried Zotero citations (the
	 * host took it over, see review.ts parsePaste): each citation becomes a
	 * live one, written in this document's style, so it restyles and joins
	 * the bibliography like one inserted here. A citation whose paper is not
	 * in the library stays the text it was.
	 */
	this.paste = async function (instance, { at, end, text, cites }) {
		let styleID = this.styleID(instance);
		let footnote = await isNoteStyle(styleID);
		// Numbered after what the document already cites, and after each other
		let prior = await this.documentClusters(instance);
		let out = '';
		let last = 0;
		let live = [];
		for (let cite of (cites || []).sort((a, b) => a.start - b.start)) {
			let resolved = (cite.uris || []).map((uri, i) => {
				let obj = Zotero.URI.getURIItemLibraryKey(uri);
				let item = obj && Zotero.Items.getByLibraryAndKey(obj.libraryID, obj.key);
				return item
					? { item, locator: (cite.locators || [])[i] || '', evidence: (cite.evidence || [])[i] || null }
					: null;
			}).filter(Boolean);
			out += text.slice(last, cite.start);
			last = cite.end;
			if (!resolved.length) {
				out += text.slice(cite.start, cite.end);
				continue;
			}
			let items = resolved.map(r => r.item);
			let locators = resolved.map(r => r.locator);
			let formatted = await this.formatCitation(items, styleID, locators, prior);
			prior.push({ items, locators });
			live.push({
				start: out.length,
				end: out.length + formatted.length,
				itemKeys: items.map(item => item.key),
				libraryID: items[0].libraryID,
				locators,
				evidence: resolved.map(r => r.evidence),
				...(footnote ? { footnote: true } : {}),
			});
			out += formatted;
		}
		out += text.slice(last);
		let result = await instance.call('insertPasted', { at, end, text: out, cites: live });
		if (live.length) {
			await this.renumber(instance);
			await this.refreshBibliography(instance, { onlyIfPresent: true });
		}
		return result;
	};

	this.formatBibliography = async function (items, styleID) {
		let s = await style(styleID);
		if (s && items.length) {
			try {
				let csl = s.getCiteProc(locale(), 'text');
				let text = Zotero.Cite.makeFormattedBibliographyOrCitationList(csl, items, 'text');
				csl.free?.();
				let lines = String(text || '').split(/\r?\n/)
					.map(l => l.trim())
					.filter(Boolean);
				if (lines.length) {
					return lines;
				}
			}
			catch (e) {
				Zotero.debug('Office.Cite: bibliography failed, using author-date: ' + e);
			}
		}
		return items.map(fallbackEntry).sort((a, b) => a.localeCompare(b));
	};

	/**
	 * The papers a document can cite first: its project's.
	 */
	this.projectItems = async function (instance) {
		let collection = instance.collection;
		let ids = collection ? await Ahafrog.AI.Ask.scopeItemIDs(collection) : [];
		let items = (await Zotero.Items.getAsync(ids)).filter(item => item?.isRegularItem());
		await Zotero.Items.loadDataTypes(items);
		return items;
	};

	this.searchLibrary = async function (query, libraryID = Zotero.Libraries.userLibraryID) {
		let s = new Zotero.Search();
		s.libraryID = libraryID;
		s.addCondition('quicksearch-titleCreatorYear', 'contains', query);
		s.addCondition('itemType', 'isNot', 'attachment');
		s.addCondition('itemType', 'isNot', 'note');
		let ids = (await s.search()).slice(0, 50);
		let items = (await Zotero.Items.getAsync(ids)).filter(item => item?.isRegularItem());
		await Zotero.Items.loadDataTypes(items);
		return items;
	};

	function matches(item, query) {
		let hay = [item.getDisplayTitle(), item.firstCreator, item.getField('date', true, true)]
			.join(' ').toLowerCase();
		return query.toLowerCase().split(/\s+/)
			.filter(Boolean)
			.every(w => hay.includes(w));
	}

	/**
	 * Where a citation goes: after the selection, or at the caret.
	 */
	async function insertionAnchor(instance) {
		let sel = await instance.call('selection');
		if (!sel) {
			let paragraphs = await instance.call('paragraphs');
			let last = paragraphs[paragraphs.length - 1];
			return last ? { paragraphId: last.id, before: '', start: last.text.length } : null;
		}
		let paragraphId = sel.endParagraphId || sel.paragraphId;
		let start = sel.endParagraphId ? sel.end : (sel.collapsed ? sel.start : sel.start + sel.text.length);
		let paragraphs = await instance.call('paragraphs');
		let p = paragraphs.find(q => q.id == paragraphId);
		let context = p ? p.text.slice(Math.max(0, start - 30), start) : '';
		return { paragraphId, before: '', start, context, claim: sel.collapsed ? '' : sel.text };
	}
	this._insertionAnchor = insertionAnchor;

	/**
	 * Insert a citation the user chose. It is the user's own change, so it
	 * goes straight into the text -- and into the review list, so it can be
	 * reverted like any tracked edit.
	 *
	 * @param {OfficeInstance} instance
	 * @param {Zotero.Item[]} items
	 */
	this.insert = async function (instance, items, { anchor } = {}) {
		if (!items.length) {
			return null;
		}
		anchor = anchor || await insertionAnchor(instance);
		if (!anchor) {
			return null;
		}
		let styleID = this.styleID(instance);
		let text = await this.formatCitation(items, styleID, [], await this.documentClusters(instance));
		// At the foot of the page the citation is the note; what goes in the
		// sentence is the mark, and a mark takes no space before it
		let footnote = await isNoteStyle(styleID);
		let lead = !footnote && needsSpace(anchor.context) ? ' ' : '';
		let citation = {
			itemKeys: items.map(item => item.key),
			libraryID: items[0].libraryID,
			...(footnote ? { footnote: true } : {}),
		};
		let { claim: _claim, ...where } = anchor;
		let result = await instance.call('apply', {
			anchor: where,
			after: lead + text,
			citation,
		});
		if (!result?.ok) {
			throw Ahafrog.Office.AI.userError('review-conflict');
		}
		let rev = await instance.review.add({
			author: 'me',
			kind: 'citation',
			mode: 'applied',
			anchor: { paragraphId: anchor.paragraphId, before: '', rangeId: result.rangeId, context: anchor.context },
			after: lead + text,
			citation: Object.assign(citation, { rangeId: result.rangeId }),
			reason: items.map(item => item.getDisplayTitle()).join('; ').slice(0, 120),
		});
		// Put before citations already there: theirs move up one
		await this.renumber(instance);
		await this.refreshBibliography(instance, { onlyIfPresent: true });
		return rev;
	};

	/**
	 * A picker over the project's papers (and, when searched, the library):
	 * tick papers, insert one citation for all of them.
	 */
	this.showPicker = async function (instance) {
		let panel = instance.reviewPanel;
		let doc = panel.doc;
		let anchor = await insertionAnchor(instance);
		let projectItems = await this.projectItems(instance);
		let box = make(doc, 'div', 'office-cite-picker');
		box.append(make(doc, 'div', 'office-ai-choices-title', t('office-cite-title')));
		let input = make(doc, 'input', 'office-cite-search');
		input.type = 'search';
		input.placeholder = t('office-cite-search');
		let list = make(doc, 'div', 'office-cite-results');
		let chosen = new Map();
		let insert = make(doc, 'button', 'af-btn office-cite-insert', t('office-cite-insert'));
		insert.disabled = true;
		let cancel = make(doc, 'button', 'af-btn af-btn-bare', t('office-ai-cancel'));
		let buttons = make(doc, 'div', 'office-review-buttons');
		buttons.append(insert, cancel);
		box.append(input, list, buttons);

		let show = (items) => {
			list.replaceChildren();
			if (!items.length) {
				list.append(make(doc, 'div', 'office-review-empty', t('office-cite-none')));
			}
			for (let item of items.slice(0, 50)) {
				let row = make(doc, 'label', 'office-cite-row');
				let check = make(doc, 'input');
				check.type = 'checkbox';
				check.checked = chosen.has(item.id);
				check.addEventListener('change', () => {
					if (check.checked) {
						chosen.set(item.id, item);
					}
					else {
						chosen.delete(item.id);
					}
					insert.disabled = !chosen.size;
				});
				let text = make(doc, 'span', 'office-cite-row-text');
				text.append(
					make(doc, 'span', 'office-cite-row-title', item.getDisplayTitle()),
					make(doc, 'span', 'office-cite-row-meta', `${item.firstCreator || ''} ${year(item)}`.trim()),
				);
				row.append(check, text);
				list.append(row);
			}
		};
		let searchTimer = null;
		input.addEventListener('input', () => {
			doc.defaultView.clearTimeout(searchTimer);
			searchTimer = doc.defaultView.setTimeout(async () => {
				let query = input.value.trim();
				if (!query) {
					show(projectItems);
					return;
				}
				let inProject = projectItems.filter(item => matches(item, query));
				// Nothing in the project: look in the whole library
				show(inProject.length ? inProject : await this.searchLibrary(query, instance.collection?.libraryID));
			}, 200);
		});
		show(projectItems);

		return new Promise((resolve) => {
			insert.addEventListener('click', async () => {
				panel.showWork(null);
				try {
					resolve(await this.insert(instance, [...chosen.values()], { anchor }));
				}
				catch (e) {
					Ahafrog.AF.Mascot?.toast(instance._window, { mood: 'sad', message: e.userMessage || String(e.message || e) });
					resolve(null);
				}
			});
			cancel.addEventListener('click', () => {
				panel.showWork(null);
				resolve(null);
			});
			panel.showWork(box);
			input.focus();
		});
	};

	// -- Suggesting papers for a claim --

	function words(text) {
		return new Set(String(text || '').toLowerCase()
			.match(/[a-z][a-z-]{2,}|[\u4e00-\u9fff]{2}/g) || []);
	}

	/**
	 * Text a project keeps for each paper (Coding writes it):
	 * <project>/.ahafrog/papers/<key>.txt. Best effort.
	 */
	async function paperText(instance, item) {
		try {
			let folder = Ahafrog.Projects.folderFor(instance.collection);
			let path = folder && await Ahafrog.Projects.paperTextPath(folder, item.key);
			if (path) {
				return await IOUtils.readUTF8(path);
			}
		}
		catch {
			// Fall back to the library's own index
		}
		// A project Coding has not grounded yet: the full text the library
		// indexed, so a recommendation can still quote the paper itself
		try {
			let attachment = await item.getBestAttachment();
			if (attachment && Zotero.FullText.isCachedMIMEType(attachment.attachmentContentType)
					&& await Zotero.FullText.isFullyIndexed(attachment)) {
				return (await attachment.attachmentText) || '';
			}
		}
		catch {
			// No text: the abstract is all there is
		}
		return '';
	}
	this._paperText = paperText;

	function squash(text) {
		return String(text || '').replace(/[\u00ad]/g, '')
			.replace(/-\s+/g, '')
			.replace(/\s+/g, ' ')
			.trim()
			.toLowerCase();
	}

	/**
	 * The quote the model gave, if the paper really says it; else the
	 * sentence of the passage that shares most words with the claim. Never a
	 * paraphrase: what a citation points at must be findable in the paper.
	 */
	function groundQuote(quote, full, passage, claimWords) {
		quote = String(quote || '').replace(/\s+/g, ' ')
			.replace(/^["\u201c\u2018']+|["\u201d\u2019']+$/g, '')
			.trim();
		if (quote.length >= 20 && squash(full || passage).includes(squash(quote))) {
			return quote;
		}
		let sentences = String(passage || '').split(/(?<=[.!?\u3002\uff01\uff1f])\s+/)
			.map(x => x.trim())
			.filter(x => x.length >= 30);
		let best = '';
		let bestScore = 0;
		for (let sentence of sentences) {
			let w = words(sentence);
			let score = 0;
			for (let c of claimWords) {
				if (w.has(c)) {
					score++;
				}
			}
			if (score > bestScore) {
				bestScore = score;
				best = sentence;
			}
		}
		return best;
	}

	/**
	 * The passage of a paper's full text that shares most words with the claim.
	 */
	function bestPassage(text, claimWords, size = 600) {
		if (!text) {
			return '';
		}
		let best = '';
		let bestScore = 0;
		for (let i = 0; i < Math.min(text.length, 200000); i += size / 2) {
			let window = text.slice(i, i + size);
			let w = words(window);
			let score = 0;
			for (let c of claimWords) {
				if (w.has(c)) {
					score++;
				}
			}
			if (score > bestScore) {
				bestScore = score;
				best = window;
			}
		}
		return best.replace(/\s+/g, ' ').trim();
	}

	/**
	 * The project's papers ranked by how many words they share with a query
	 * (title, abstract, and the full text a project keeps), each with its
	 * best-matching passage.
	 */
	this.rankPapers = async function (instance, query, limit = 15) {
		let items = await this.projectItems(instance);
		let queryWords = words(query);
		let scored = [];
		for (let item of items) {
			let abstract = item.getField('abstractNote') || '';
			let full = await paperText(instance, item);
			let hay = words(item.getDisplayTitle() + ' ' + abstract + ' ' + full.slice(0, 20000));
			let score = 0;
			for (let w of queryWords) {
				if (hay.has(w)) {
					score++;
				}
			}
			scored.push({ item, score, abstract, passage: bestPassage(full, queryWords), year: year(item) });
		}
		return scored.sort((a, b) => b.score - a.score).slice(0, limit);
	};

	/**
	 * Papers from the project that support the selected claim, ranked by the
	 * model, shown for the user to pick. Picked ones become pending citation
	 * revisions after the claim.
	 */
	this.suggest = async function (instance) {
		if (!await Ahafrog.AI.Provider.isConfigured()) {
			throw Ahafrog.Office.AI.userError('office-ai-not-configured');
		}
		let anchor = await insertionAnchor(instance);
		if (!anchor?.claim?.trim()) {
			throw Ahafrog.Office.AI.userError('office-ai-no-selection');
		}
		let panel = instance.reviewPanel;
		panel.busy();
		let items = await this.projectItems(instance);
		if (!items.length) {
			throw Ahafrog.Office.AI.userError('office-cite-none');
		}
		let claimWords = words(anchor.claim);
		let scored = [];
		for (let item of items) {
			let abstract = item.getField('abstractNote') || '';
			let full = await paperText(instance, item);
			let hay = words(item.getDisplayTitle() + ' ' + abstract + ' ' + full.slice(0, 20000));
			let score = 0;
			for (let w of claimWords) {
				if (hay.has(w)) {
					score++;
				}
			}
			scored.push({ item, score, abstract, full, passage: bestPassage(full, claimWords, 1200) });
		}
		scored.sort((a, b) => b.score - a.score);
		let candidates = scored.slice(0, 30);
		let listing = candidates.map((c, i) => {
			let lines = [`[${i + 1}] ${c.item.getDisplayTitle()} (${c.item.firstCreator || ''}, ${year(c.item)})`];
			if (c.abstract) {
				lines.push('Abstract: ' + c.abstract.slice(0, 500));
			}
			if (c.passage) {
				lines.push('Passage: ' + c.passage.replace(/\s+/g, ' ').slice(0, 1200));
			}
			return lines.join('\n');
		}).join('\n\n');
		let reply = await Ahafrog.Office.AI._complete(
			'You help an academic cite sources. Given a claim and numbered papers '
				+ 'from their project, pick at most 3 papers that directly support the '
				+ 'claim. Only pick papers whose content supports it; pick none rather '
				+ 'than a weak match. For each pick, copy the evidence: one or two '
				+ 'sentences quoted word for word from that paper\'s Passage (or its '
				+ 'Abstract) that back the claim -- never reworded, never from another '
				+ 'paper. Give a reason of at most 15 words in '
				+ (/[\u4e00-\u9fff]/.test(anchor.claim) ? 'Chinese' : 'English')
				+ '. Reply with only a JSON array of {"n": number, "quote": string, "reason": string}.',
			`Claim: ${anchor.claim}\n\nPapers:\n${listing}`,
			{ maxTokens: 1500, temperature: 0 }
		);
		let parsed = Ahafrog.Office.AI.parseJSON(reply);
		let picks = (Array.isArray(parsed) ? parsed : [])
			.map(p => ({ c: candidates[(Number(p?.n) || 0) - 1], reason: String(p?.reason || ''), quote: p?.quote }))
			.filter(p => p.c)
			.slice(0, 3);
		for (let p of picks) {
			p.quote = groundQuote(p.quote, p.c.full + ' ' + p.c.abstract, p.c.passage || p.c.abstract, claimWords);
		}
		if (!picks.length) {
			panel.showWork(null);
			Ahafrog.AF.Mascot?.toast(instance._window, { mood: 'sad', message: t('office-cite-no-suggestions') });
			return [];
		}
		return this.showSuggestions(instance, anchor, picks);
	};

	this.showSuggestions = async function (instance, anchor, picks) {
		let panel = instance.reviewPanel;
		let doc = panel.doc;
		let box = make(doc, 'div', 'office-ai-choices office-cite-suggestions');
		box.append(make(doc, 'div', 'office-ai-choices-title', t('office-cite-suggest-title')));
		box.append(make(doc, 'div', 'office-ai-choices-instruction', anchor.claim.slice(0, 160)));
		let made = [];
		let styleID = this.styleID(instance);
		let footnote = await isNoteStyle(styleID);
		let prior = await this.documentClusters(instance);
		for (let { c, reason, quote } of picks) {
			let option = make(doc, 'div', 'office-ai-choice');
			let citation = await this.formatCitation([c.item], styleID, [], prior);
			let evidence = quote ? { quote } : null;
			option.append(
				make(doc, 'div', 'office-ai-choice-label', citation),
				make(doc, 'div', 'office-ai-choice-text', c.item.getDisplayTitle()),
			);
			if (reason) {
				option.append(make(doc, 'div', 'office-review-reason', reason));
			}
			// What the paper actually says: the claim is only as good as this
			if (quote) {
				let block = make(doc, 'blockquote', 'office-cite-evidence', '\u201c' + quote + '\u201d');
				option.append(block);
			}
			let source = make(doc, 'button', 'af-btn af-btn-bare office-cite-source', t('office-cite-open'));
			source.addEventListener('click', () => {
				this.openSource(instance, {
					itemKeys: [c.item.key],
					libraryID: c.item.libraryID,
					evidence: [evidence],
				}).catch(e => Zotero.logError(e));
			});
			option.append(source);
			let add = make(doc, 'button', 'af-btn office-cite-add', t('office-cite-add'));
			add.addEventListener('click', async () => {
				add.disabled = true;
				let lead = !footnote && needsSpace(anchor.context) ? ' ' : '';
				made.push(await instance.review.add({
					author: 'ai',
					kind: 'cite-suggest',
					mode: 'proposed',
					anchor: { paragraphId: anchor.paragraphId, before: '', start: anchor.start, context: anchor.context },
					after: lead + citation,
					citation: {
						itemKeys: [c.item.key],
						libraryID: c.item.libraryID,
						evidence: [evidence],
						...(footnote ? { footnote: true } : {}),
					},
					reason: reason || c.item.getDisplayTitle(),
				}));
			});
			option.append(add);
			box.append(option);
		}
		let done = make(doc, 'button', 'af-btn af-btn-bare office-ai-choices-cancel', t('office-cite-done'));
		done.addEventListener('click', () => panel.showWork(null));
		box.append(done);
		panel.showWork(box);
		return picks;
	};

	// -- Back to the source --

	/**
	 * Open the paper a citation stands for and light up the sentence that
	 * backs the claim, by the most exact way the citation knows it:
	 *   the reader annotation it was copied from (key) -- already drawn;
	 *   the position on the page it was copied from;
	 *   its quoted sentence, matched against the page's own text;
	 *   else, for a citation with neither, the sentence of the paper most like
	 *   the claim it follows in the document, on or near its page ("p. 45").
	 * A paper with no file to read is selected in the library instead.
	 *
	 * @param {OfficeInstance} instance
	 * @param {Object} cite - { itemKeys, libraryID, locators?, evidence?, claim? }
	 */
	this.openSource = async function (instance, { itemKeys, libraryID, locators = [], evidence = [], claim = '' }) {
		let win = instance?._window || Zotero.getMainWindow();
		// The first paper the citation has evidence for, else its first
		let i = Math.max(0, (evidence || []).findIndex(e => e && (e.quote || e.position || e.annotationKey)));
		let item = itemKeys?.[i]
			&& Zotero.Items.getByLibraryAndKey(libraryID || Zotero.Libraries.userLibraryID, itemKeys[i]);
		if (!item) {
			Ahafrog.AF?.Mascot?.toast(win, { mood: 'sad', message: t('office-cite-source-missing') });
			return null;
		}
		let ev = (evidence || [])[i] || null;
		let attachment = null;
		if (ev?.attachmentURI) {
			let obj = Zotero.URI.getURIItemLibraryKey(ev.attachmentURI);
			attachment = obj && Zotero.Items.getByLibraryAndKey(obj.libraryID, obj.key);
		}
		return Ahafrog.AI.Evidence.open(attachment || item, {
			annotationKey: ev?.annotationKey,
			position: ev?.position,
			quote: ev?.quote || '',
			claim: ev?.quote ? '' : claim,
			pageLabel: ev?.pageLabel || locators[i] || '',
			win,
		});
	};

	// -- Bibliography --

	/**
	 * Write (or rewrite) the bibliography: a heading and one paragraph per
	 * cited item, in the order the document first cites them for numeric
	 * styles and alphabetically otherwise (the style decides). Where it is
	 * is remembered by paragraph id in the review part.
	 *
	 * @param {Object} [options]
	 * @param {Boolean} [options.onlyIfPresent] - refresh only an existing one
	 */
	this.refreshBibliography = async function (instance, { onlyIfPresent = false } = {}) {
		let model = instance.review;
		let paragraphs = await instance.call('paragraphs');
		let current = model.bibliography;
		let present = current && paragraphs.some(p => p.id == current.headingId);
		if (onlyIfPresent && !present) {
			return null;
		}
		let cites = await instance.call('citations');
		let seen = new Set();
		let items = [];
		for (let cite of cites) {
			for (let item of this.itemsOf(cite).items) {
				if (seen.has(item.id)) {
					continue;
				}
				seen.add(item.id);
				items.push(item);
			}
		}
		if (items.length) {
			await Zotero.Items.loadDataTypes(items);
		}
		let lines = await this.formatBibliography(items, this.styleID(instance));
		if (present) {
			let ids = new Set(paragraphs.map(p => p.id));
			await instance.call('removeParagraphs', { ids: (current.entryIds || []).filter(id => ids.has(id)) });
			let entryIds = await instance.call('appendParagraphs', { texts: lines, afterID: current.headingId });
			model.bibliography = { headingId: current.headingId, entryIds };
		}
		else {
			let ids = await instance.call('appendParagraphs', { texts: [t('office-cite-bibliography-heading'), ...lines] });
			model.bibliography = { headingId: ids[0], entryIds: ids.slice(1) };
		}
		await model.changed();
		return model.bibliography;
	};
};
