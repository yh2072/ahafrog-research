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
 * Named, reusable instructions applied to one document at a time.
 *
 * The model comes from Open Notebook, which found that most of what people want
 * from an "AI feature" is one prompt they wrote once and now run on everything.
 * A transformation is little more than a title and a prompt; the value is that
 * it's saved, editable, and produces something durable.
 *
 * The result is written back as a child note, so an insight is an ordinary
 * Zotero object from then on -- it syncs, it's searchable, it can be cited, it
 * can be edited, and it feeds back into the context of a later question. This is
 * the payoff of not inventing a parallel store: Open Notebook had to build
 * insights as their own table with their own sync story, and here it's free.
 *
 * Definitions live in a synced setting, the same route Zotero.NoteTree takes, so
 * a transformation written on one machine shows up on the others.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.Transformations = new function () {
	const SETTING = 'aiTransformations';
	this.SYNTHESIS_TAG = 'ahafrog-synthesis';

	// Enough room for a thorough answer on a long paper without letting a
	// runaway generation bill the user for a novel
	const MAX_OUTPUT_TOKENS = 4096;
	// A whole project's report, largest first
	const SYNTHESIS_OUTPUT_TOKENS = [16000, 8192, MAX_OUTPUT_TOKENS];

	// Marks a note as the output of a cross-document run, so the collection can
	// find its own syntheses the way the notebook finds its conversation
	const SYNTHESIS_TAG = 'ahafrog-synthesis';
	const SYNTHESIS_ATTR = 'data-ahafrog-synthesis';

	/**
	 * Shipped defaults.
	 *
	 * Each prompt closes by asking for the document's own language, because the
	 * instruction is in English but the paper often isn't, and a Chinese paper
	 * summarized into English is a worse note than the same summary in Chinese.
	 *
	 * These are only defaults: once a user edits one, their version is stored
	 * and this list stops applying to it.
	 */
	const BUILT_IN = [
		{
			// scope: 'collection' reads every paper in a collection and writes
			// one note. A template with no scope is per-item -- which is what
			// every template stored before this field existed will look like.
			name: 'literature-review',
			scope: 'collection',
			title: 'Literature review',
			description: 'One review across every paper in the collection.',
			prompt: `You are writing a short literature review over the documents provided.

Cover the collection as a whole rather than paper by paper: what question do these works share, where do they agree, where do they conflict, and what does the body of work establish. Group by theme, not by document.

Cite the documents you draw on. Do not discuss a document that is not in the context. If the collection is too heterogeneous to review as one body, say so and describe the groupings you do see.

Write in the dominant language of the documents.`
		},
		{
			name: 'research-gaps',
			scope: 'collection',
			title: 'Research gaps',
			description: 'What this body of work leaves unanswered.',
			prompt: `You are identifying what the documents provided do NOT establish.

List the open questions, contradictions left unresolved, and methodological limits that recur across these works. For each, cite the documents that motivate it. Prefer gaps the documents themselves point at over gaps you infer.

Do not pad the list: three well-grounded gaps are worth more than ten speculative ones.

Write in the dominant language of the documents.`
		},
		{
			name: 'summary',
			title: 'Summary',
			description: 'A short prose summary of what the document argues and finds.',
			prompt: `You are summarizing a research document for someone deciding whether to read it in full.

Write 3-5 paragraphs of prose covering: the question the work addresses, what was done, what was found, and what the authors conclude from it. Lead with the finding rather than the background.

Do not use bullet points. Do not restate the title. Do not pad with phrases like "this paper presents". Write in the same language as the document.`
		},
		{
			name: 'key-insights',
			title: 'Key Insights',
			description: 'The specific claims worth remembering, as a list.',
			prompt: `Extract the claims from this document that are worth remembering.

Give 5-10 items. Each is one sentence stating a specific claim -- a number, a mechanism, a result, a limitation -- not a topic. "Accuracy improved 4.2 points over the baseline on WMT14" is an insight; "the paper discusses accuracy" is not.

Where the document gives a figure, keep the figure. Where a claim is hedged by the authors, keep the hedge. Write in the same language as the document.`
		},
		{
			name: 'outline',
			title: 'Structural Outline',
			description: 'The document\'s argument, section by section.',
			prompt: `Reconstruct this document's argument as a nested outline.

Follow the document's own structure where it has one. Under each heading, state in one line what that section establishes and how it moves the argument forward -- not what it is "about".

Keep it to two levels of nesting. Write in the same language as the document.`
		},
		{
			name: 'methodology-critique',
			title: 'Methodological Critique',
			description: 'What would give a careful reader pause.',
			prompt: `Read this document as a skeptical reviewer in its field.

Cover, where each applies: whether the design can support the causal claims made; sample size, selection, and statistical power; what the comparisons or baselines omit; threats to validity the authors do not address; and whether the stated conclusions exceed the evidence.

Be specific and quote the document where you are objecting to something concrete. Where the work is sound, say so rather than inventing a weakness -- a critique that finds fault everywhere is no more useful than one that finds fault nowhere. Write in the same language as the document.`
		}
	];

	/**
	 * All transformations for a library: the built-ins, plus the user's, with a
	 * user's edit of a built-in replacing it in place.
	 *
	 * @param {Integer} libraryID
	 * @return {Object[]} [{ name, title, description, prompt, builtIn, edited }]
	 */
	this.getAll = function (libraryID) {
		let stored = Zotero.SyncedSettings.get(libraryID, SETTING) || [];
		let byName = new Map(stored.map(t => [t.name, t]));

		let all = BUILT_IN.map((builtIn) => {
			let override = byName.get(builtIn.name);
			byName.delete(builtIn.name);
			// A deleted built-in is stored as a tombstone rather than simply
			// being absent, since absence is indistinguishable from "this
			// version shipped a new built-in"
			if (override?.deleted) {
				return null;
			}
			return override
				? { ...builtIn, ...override, builtIn: true, edited: true }
				: { ...builtIn, builtIn: true, edited: false };
		}).filter(Boolean);

		for (let custom of byName.values()) {
			if (!custom.deleted) {
				all.push({ ...custom, builtIn: false, edited: true });
			}
		}
		return all;
	};

	/**
	 * @param {Integer} libraryID
	 * @param {String} name
	 * @return {Object|null}
	 */
	this.get = function (libraryID, name) {
		return this.getAll(libraryID).find(t => t.name === name) || null;
	};

	/**
	 * Create or update a transformation.
	 *
	 * @param {Integer} libraryID
	 * @param {Object} transformation - { name, title, description, prompt }
	 * @return {Promise}
	 */
	this.save = async function (libraryID, transformation) {
		// The prompt is allowed to be empty here. Adding a transformation and
		// writing its prompt are two separate actions in the UI, so a new one
		// necessarily starts blank -- rejecting that is what made the Add button
		// do nothing at all. run() is where an empty prompt is refused, because
		// that's the point at which it actually matters.
		if (!transformation.name || !transformation.title) {
			throw new Error("A transformation needs a name and a title");
		}
		let stored = (Zotero.SyncedSettings.get(libraryID, SETTING) || [])
			.filter(t => t.name !== transformation.name);
		stored.push({
			name: transformation.name,
			title: transformation.title,
			description: transformation.description || '',
			prompt: transformation.prompt
		});
		await Zotero.SyncedSettings.set(libraryID, SETTING, stored);
	};

	/**
	 * Remove a transformation. A built-in is tombstoned rather than deleted, so
	 * it doesn't reappear on the next launch.
	 *
	 * @param {Integer} libraryID
	 * @param {String} name
	 * @return {Promise}
	 */
	this.remove = async function (libraryID, name) {
		let stored = (Zotero.SyncedSettings.get(libraryID, SETTING) || [])
			.filter(t => t.name !== name);
		if (BUILT_IN.some(t => t.name === name)) {
			stored.push({ name, deleted: true });
		}
		await Zotero.SyncedSettings.set(libraryID, SETTING, stored);
	};

	/**
	 * Drop every customization and go back to the shipped set.
	 *
	 * @param {Integer} libraryID
	 * @return {Promise}
	 */
	this.resetToDefaults = async function (libraryID) {
		await Zotero.SyncedSettings.clear(libraryID, SETTING);
	};

	/**
	 * Run a transformation over an item and save the result as a child note.
	 *
	 * @param {Zotero.Item} item - a regular item
	 * @param {Object|String} transformation - a transformation, or its name
	 * @param {Object} [options]
	 * @param {Function} [options.onToken] - streams the answer as it arrives
	 * @param {Function} [options.onProgress] - (done, total) during text extraction
	 * @param {AbortSignal} [options.signal]
	 * @param {Boolean} [options.replaceExisting] - overwrite an earlier insight
	 *     of the same kind instead of adding a second one
	 * @return {Promise<Zotero.Item>} the note that was created or updated
	 */
	this.run = async function (item, transformation, options = {}) {
		if (typeof transformation === 'string') {
			let name = transformation;
			transformation = this.get(item.libraryID, name);
			if (!transformation) {
				throw new Error(`No transformation named ${name}`);
			}
		}
		if (!transformation.prompt?.trim()) {
			throw new Error(
				`"${transformation.title}" has no instructions yet. `
				+ `Write them in Settings → AI.`
			);
		}

		// One item, and its own notes left out: a transformation reads the
		// document, and feeding it last week's summary invites the model to
		// paraphrase that instead of the paper
		let citeIds = options.artifactIds;
		if (!citeIds?.length && Ahafrog.AI.Artifacts?.citeTargetsForItem) {
			try {
				citeIds = await Ahafrog.AI.Artifacts.citeTargetsForItem(item);
			}
			catch (e) {
				Zotero.logError(e);
				citeIds = [];
			}
		}
		// A chapter of a book is read on its own: its text, its figures, and
		// an insight kept apart from the whole book's
		let attachment = options.attachment?.parentItemID === item.id ? options.attachment : null;
		let context = await Ahafrog.AI.Context.build([item], {
			onProgress: options.onProgress,
			artifactIds: citeIds,
			attachment
		});
		if (!context.text.trim()) {
			throw new Error(
				`"${item.getDisplayTitle()}" has no text to work from. `
				+ `It needs an abstract, or an attachment whose text can be read.`
			);
		}

		let vision = { parts: [], legend: '', hasFigures: false };
		let figures = [];
		try {
			let figCtx = await Ahafrog.AI.MainFigures.buildContext([item], {
				topN: 2,
				cap: 2,
				attachment,
				signal: options.signal,
				onProgress: options.onProgress
			});
			vision = figCtx.vision || vision;
			// A context that found nothing still has to leave an array here:
			// the prompt below asks for figures.length, and a paper with no
			// figures is the ordinary case, not an error
			figures = figCtx.figures || [];
		}
		catch (e) {
			if (e?.name === 'AbortError') {
				throw e;
			}
			Zotero.debug('AI.Transformations: main-figure buildContext failed: ' + e);
		}

		let output = await Ahafrog.AI.Provider.chat({
			messages: [
				{
					role: 'system',
					content: Ahafrog.AI.Prompts.transformationSystem(
						transformation.prompt, { hasFigures: vision.hasFigures }
					) + '\n\n' + (figures.length
						? 'Use only these image references when embedding figures: '
							+ figures.map(f => `![Figure ${f.number}](zotero://attachment/figure-${f.number})`).join(', ')
							+ '. Put each on a line of its own, with its caption on the next line. '
						: 'No figure images are available: do not embed any image. ')
						+ 'Never invent image URLs or use example.com/placeholder images. If a figure is unavailable, describe it in prose.'
				},
				{
					role: 'user',
					content: vision.hasFigures
						? [
							{ type: 'text', text: `${vision.legend}\n\n${context.text}` },
							...vision.parts
						]
						: context.text
				}
			],
			maxTokens: MAX_OUTPUT_TOKENS,
			onToken: options.onToken,
			signal: options.signal
		});

		// Reasoning models emit their deliberation on the same channel as the
		// answer; left in, it becomes the bulk of the saved note
		let note = await _saveInsight(
			item, transformation, Ahafrog.AI.Chat.stripThinking(output), options.replaceExisting, attachment, figures
		);
		if (Ahafrog.AI.Artifacts?.linkInsightCites) {
			try {
				await Ahafrog.AI.Artifacts.linkInsightCites(item, note, citeIds);
			}
			catch (e) {
				Zotero.logError(e);
			}
		}
		return note;
	};

	/**
	 * Write the output to a child note.
	 *
	 * @return {Promise<Zotero.Item>}
	 */
	async function _saveInsight(item, transformation, output, replaceExisting, attachment, figures = []) {
		let note;
		if (replaceExisting) {
			// Only the same kind of insight about the same part: a chapter's
			// summary does not replace the book's, or another chapter's
			note = Zotero.Items.get(item.getNotes())
				.find(n => Ahafrog.AI.Context.getInsightType(n) === transformation.title
					&& Ahafrog.AI.Context.getInsightSource(n) === (attachment?.key || null));
		}
		if (!note) {
			note = new Zotero.Item('note');
			note.libraryID = item.libraryID;
			note.parentItemID = item.id;
		}

		note.setNote(_toNoteHTML(transformation, output, attachment));
		note.addTag(Ahafrog.AI.Context.INSIGHT_TAG_PREFIX + transformation.title, 1);
		await note.saveTx({
			notifierData: { autoSyncDelay: Zotero.Notes.AUTO_SYNC_DELAY }
		});
		await _embedNoteFigures(note, figures);
		// A figure the model named that was not among the crops it was shown
		// is still in the PDF
		try {
			await Ahafrog.AI.Transformations.repairNoteFigures(note);
		}
		catch (e) {
			Zotero.logError(e);
		}
		return note;
	}

	// What a generated note calls a figure before it is one: the reference the
	// prompt hands out, and the placeholder older prompts let the model invent
	const FIGURE_REF = n => `(?:https?:\\/\\/example\\.com\\/fig${n}_placeholder\\.png|zotero:\\/\\/attachment\\/figure-${n})`;
	// As the Markdown renderer left it: an <img>, or "!" and a link from before
	// it knew images
	const FIGURE_TOKEN = n => `!<a\\b[^>]*href="${FIGURE_REF(n)}"[^>]*>[^<]*<\\/a>|<img\\b[^>]*src="${FIGURE_REF(n)}"[^>]*>`;

	/**
	 * Every figure reference in the HTML, replaced by what fn makes of its
	 * caption. A reference with text after it in its paragraph is a figure and
	 * that text its caption: the block editor shows an image only alone in a
	 * <p> or in a <figure>, so an image left sharing a paragraph is not shown.
	 */
	function _replaceFigureRefs(html, n, fn) {
		let token = FIGURE_TOKEN(n);
		return html
			.replace(
				new RegExp(`<figure>\\s*(?:${token})\\s*(?:<figcaption>([\\s\\S]*?)<\\/figcaption>)?\\s*<\\/figure>`, 'g'),
				(match, caption) => fn(caption || '')
			)
			.replace(
				new RegExp(`<p>\\s*(?:${token})((?:(?!<\\/p>)[\\s\\S])*)<\\/p>`, 'g'),
				(match, caption) => fn(caption)
			)
			// In the middle of a sentence or a list item: where it stands
			.replace(new RegExp(token, 'g'), () => fn(null));
	}

	// Persist paper crops as the note's own attachments, not external URLs or
	// cache paths that the editor cannot resolve after reopening the note.
	async function _embedNoteFigures(note, figures, { dropUnresolved = false } = {}) {
		let original = note.getNote();
		let html = original;
		for (let figure of figures) {
			if (!figure.number || (!figure.path && !figure.blob)) continue;
			let number = Number(figure.number);
			if (!Number.isInteger(number)) continue;
			if (!new RegExp(FIGURE_TOKEN(number)).test(html)) continue;
			let image = await Zotero.Attachments.importEmbeddedImage({
				blob: figure.blob || new Blob([await IOUtils.read(figure.path)], { type: 'image/png' }),
				parentItemID: note.id
			});
			let img = `<img data-attachment-key="${image.key}" alt="Figure ${number}"/>`;
			let pageNote = figure.fullPage ? `图 ${number} 所在原文页（PDF 第 ${figure.page} 页）` : '';
			html = _replaceFigureRefs(html, number, caption => (caption === null && !pageNote
				? img
				: Ahafrog.AI.Markdown.figureHTML(img, [caption, pageNote].filter(Boolean).join(' '))));
		}
		if (dropUnresolved) {
			// A figure the PDF does not have was never an image. Its caption
			// stays as a sentence; the dead reference would otherwise send
			// every later opening of the note back through the PDF
			html = _replaceFigureRefs(html, '\\d+', caption => (caption && caption.trim() ? `<p>${caption.trim()}</p>` : ''));
		}
		if (html !== original && note.getNote() === original) {
			note.setNote(html);
			await note.saveTx();
			return true;
		}
		return false;
	}

	/** Repair old generated notes using verified, numbered crops already on disk. */
	this.repairNoteFigures = async function (note) {
		if (!note?.isNote() || !note.parentItemID
			|| !Ahafrog.AI.Context.getInsightType(note)
			|| !new RegExp(FIGURE_TOKEN('\\d+')).test(note.getNote())) return false;
		let parent = Zotero.Items.get(note.parentItemID);
		let sourceKey = Ahafrog.AI.Context.getInsightSource(note);
		let attachment = sourceKey
			? Zotero.Items.getByLibraryAndKey(note.libraryID, sourceKey)
			: await parent.getBestAttachment();
		if (!attachment?.isPDFAttachment()) return false;
		let figures = await Ahafrog.AI.MainFigures.getTop(attachment, 100);
		// Detector failures can leave a valid but empty cache. Recover the
		// original PDF page containing an explicit caption instead of relying
		// on a publisher request while the note editor is opening.
		let requested = [...note.getNote().matchAll(new RegExp(FIGURE_REF('(\\d+)'), 'g'))]
			.map(match => Number(match[1] || match[2]));
		let missing = [...new Set(requested)].filter(n => !figures.some(f => f.number === n));
		if (missing.length && Zotero.PDFWorker.renderPageImage) {
			let extracted = await Zotero.PDFWorker.getFullText(attachment.id, null, true);
			let pages = (extracted.text || '').split('\f');
			for (let number of missing) {
				let caption = new RegExp(`(?:^|\\n)\\s*(?:Fig(?:ure)?\\.?|图)\\s*${number}\\s*[|｜:：.]`, 'i');
				let pageIndex = pages.findIndex(text => caption.test(text));
				if (pageIndex < 0) continue;
				let bytes = await Zotero.PDFWorker.renderPageImage(attachment.id, pageIndex);
				figures.push({ number, page: pageIndex + 1, fullPage: true,
					blob: new Blob([bytes], { type: 'image/png' }) });
			}
		}
		return _embedNoteFigures(note, figures, { dropUnresolved: true });
	};

	/**
	 * Wrap the model's Markdown in the note HTML the editor expects.
	 *
	 * The heading carries the transformation's title, which is what the items
	 * list shows as the note's name -- without it every insight on an item would
	 * be titled by whatever its first sentence happens to be.
	 */
	function _toNoteHTML(transformation, output, attachment) {
		// An insight runs over one item and carries no citation index, so
		// citations stay plain text -- but its formulas still get rendered
		let body = Ahafrog.AI.Markdown.toNoteHTML(output);
		let escape = Zotero.Utilities.htmlSpecialChars;
		let source = attachment
			? ` ${Ahafrog.AI.Context.INSIGHT_SOURCE_ATTR}="${escape(attachment.key)}"`
			: '';
		// Under the book, a chapter's insight is named for its chapter, or the
		// book's notes would be a row of identical "Summary"s
		let heading = attachment
			? `${transformation.title} · ${attachment.getDisplayTitle()}`
			: transformation.title;
		return `<div data-schema-version="9" `
			+ `${Ahafrog.AI.Context.INSIGHT_ATTR}="${escape(transformation.title)}"${source}>`
			+ `<h1>${escape(heading)}</h1>`
			+ `${body}</div>`;
	}

	/**
	 * Run a cross-document transformation over a collection.
	 *
	 * Unlike run(), which reads one paper and writes a child note, this reads
	 * every paper in scope and writes ONE note into the collection.
	 *
	 * @param {Integer} collectionID
	 * @param {Object|String} transformation - must be scope: 'collection'
	 * @param {Object} [options]
	 * @param {Integer} [options.budget] - context ceiling, for tests
	 * @param {Boolean} [options.includeSubcollections=true] - false reads only
	 *     the collection's own papers, not its subcollections'
	 * @param {AbortSignal} [options.signal]
	 * @return {Promise<Zotero.Item>} the note that was created
	 */
	this.runOverCollection = async function (collectionID, transformation, options = {}) {
		let collection = Zotero.Collections.get(collectionID);
		if (!collection) {
			throw new Error(`No collection ${collectionID}`);
		}
		let libraryID = collection.libraryID;

		if (typeof transformation === 'string') {
			let name = transformation;
			transformation = this.get(libraryID, name);
			if (!transformation) {
				throw new Error(`No transformation named ${name}`);
			}
		}
		if (transformation.scope !== 'collection') {
			// Running a per-item template over a collection would quietly
			// describe whichever paper happened to come first
			throw new Error(
				`"${transformation.title}" is a per-item transformation; `
				+ `only a cross-document one can run over a collection.`
			);
		}

		let itemIDs;
		if (options.includeSubcollections === false) {
			// The collection's own papers only, as the library lists them
			await collection.loadDataType('childItems');
			itemIDs = collection.getChildItems(true);
		}
		else {
			itemIDs = await Ahafrog.AI.Notebook.getScopeItemIDs(collectionID);
		}
		let items = Zotero.Items.get(itemIDs).filter(i => i.isRegularItem() && !i.deleted);
		if (!items.length) {
			throw new Error('This collection has nothing to synthesise yet.');
		}

		let context = await _synthesisContext(items, options.budget);
		// The rest of the project: the researcher's notes, data, drafts and
		// code beside the papers. A report on the papers alone describes the
		// field; the project is what the researcher is doing with it
		let project = '';
		try {
			let home = Ahafrog.Projects?.isProject(collection) ? collection : Ahafrog.Projects?.projectFor(collection);
			project = home ? await Ahafrog.Projects.projectContext(home, { papers: false }) : '';
		}
		catch (e) {
			Zotero.logError(e);
		}
		let system = Ahafrog.AI.Prompts.synthesisSystem(transformation, context.text)
			+ _languageInstruction();
		if (project) {
			system += '\n\nThe research project these documents belong to -- the researcher\'s '
				+ 'own notes, data, drafts and code. Use it to frame the synthesis around what '
				+ 'they are working on; cite only the documents above.\n\n' + project;
		}
		let messages = [
			{ role: 'system', content: system },
			{ role: 'user', content: `Apply "${transformation.title}" to these ${items.length} documents.` }
		];
		// A review of a whole project runs long: room for it, stepping down
		// for an endpoint that refuses that much output in one reply
		let answer;
		for (let i = 0; i < SYNTHESIS_OUTPUT_TOKENS.length; i++) {
			try {
				answer = await Ahafrog.AI.Provider.chat({
					messages,
					maxTokens: SYNTHESIS_OUTPUT_TOKENS[i],
					signal: options.signal
				});
				break;
			}
			catch (e) {
				let tooMany = /max[_ ]?tokens|maximum|too large|output.*limit|exceed/i.test(String(e?.message))
					&& (e?.status == 400 || e?.status == 422 || e?.status === undefined);
				if (!tooMany || i == SYNTHESIS_OUTPUT_TOKENS.length - 1) {
					throw e;
				}
				Zotero.debug(`AI.Transformations: ${SYNTHESIS_OUTPUT_TOKENS[i]} output tokens refused; trying fewer`);
			}
		}
		let cutOff = Ahafrog.AI.Provider.lastStats?.finishReason == 'length';

		let note = new Zotero.Item('note');
		note.libraryID = libraryID;
		note.setNote(_toSynthesisHTML(transformation, collection, answer, context.index, libraryID, {
			used: _sourceKeys(context.index).size,
			total: items.length,
			depths: context.depths,
			cutOff,
		}));
		note.setCollections([collectionID]);
		note.addTag(SYNTHESIS_TAG, 1);
		await note.saveTx();
		return note;
	};

	/**
	 * Context for a synthesis.
	 *
	 * Deliberately NOT retrieval. Retrieval returns the best passages, which
	 * for a large collection means a few papers in depth and the rest absent --
	 * and a review that silently omits papers is worse than a shallow one. So
	 * every paper goes in, and when the full texts together will not fit,
	 * each gets an equal share of the room: short papers whole, long ones cut
	 * to their opening and conclusion, the abstract where even that will not
	 * fit. Coverage is kept and depth is spread.
	 */
	async function _synthesisContext(items, budget) {
		let ceiling = budget || Zotero.Prefs.get('ai.contextBudget') || 100000;
		let context = await Ahafrog.AI.Context.build(items, {
			budget: ceiling,
			includeFullText: true,
			everySource: true
		});
		if (context.truncated) {
			Zotero.debug(`AI.Transformations: ${items.length} documents exceed the context `
				+ 'budget; each is cut to its share rather than any left out');
		}
		return context;
	}

	/**
	 * The report is for the person reading it, in the app's language, not
	 * in the language most papers happen to be written in.
	 */
	function _languageInstruction() {
		let locale = Zotero.locale || '';
		let name;
		try {
			name = new Intl.DisplayNames(['en'], { type: 'language' }).of(locale);
		}
		catch {}
		if (!name || locale.startsWith('en')) {
			return '';
		}
		if (locale == 'zh-CN') {
			name = 'Simplified Chinese';
		}
		else if (locale == 'zh-TW') {
			name = 'Traditional Chinese';
		}
		return `\n\n# LANGUAGE\n\nWrite the whole synthesis, headings included, in ${name}. `
			+ 'Keep paper titles, author names and citation IDs exactly as given.';
	}

	/**
	 * The papers a context actually carries, by key. Fewer than were asked
	 * for when even their abstracts would not all fit.
	 */
	function _sourceKeys(index) {
		let keys = new Set();
		for (let [id, entry] of index || []) {
			if (id.startsWith('item:') && entry?.key) {
				keys.add(entry.key);
			}
		}
		return keys;
	}

	/**
	 * A shipped template's title in the user's language. One the user wrote
	 * or edited keeps the title they gave it.
	 */
	function _displayTitle(transformation) {
		let builtIn = BUILT_IN.find(t => t.name === transformation.name);
		if (builtIn && builtIn.title === transformation.title) {
			try {
				let localized = Zotero.ftl.formatValueSync(`ai-synthesis-title-${builtIn.name}`);
				if (localized && localized != `ai-synthesis-title-${builtIn.name}`) {
					return localized;
				}
			}
			catch {}
		}
		return transformation.title;
	}
	this.displayTitle = _displayTitle;

	function _ftl(id, args) {
		try {
			return Zotero.ftl.formatValueSync(id, args) || '';
		}
		catch (e) {
			Zotero.logError(e);
			return '';
		}
	}

	/**
	 * The report's references: every paper it cites, in the user's citation
	 * style, each linked back to its item. A reader of the exported copy has
	 * no library to click into, so the list is what lets them find the
	 * sources at all.
	 */
	function _referencesHTML(output, index, libraryID) {
		let cited = [];
		let seen = new Set();
		for (let match of String(output).matchAll(/\[(item:[A-Z0-9]{8})(?:#[pf]\d+)?\]/g)) {
			let entry = index?.get(match[1]);
			if (!entry?.key || seen.has(entry.key)) {
				continue;
			}
			seen.add(entry.key);
			let item = entry.itemID
				? Zotero.Items.get(entry.itemID)
				: Zotero.Items.getByLibraryAndKey(libraryID, entry.key);
			if (item) {
				cited.push(item);
			}
		}
		if (!cited.length) {
			return '';
		}
		// One entry per paper, in the order the report first cites them, so
		// each line links to its own item whatever the style does to titles
		let format = (item) => {
			let year = item.getField('date', true, true).substr(0, 4);
			return [item.getField('firstCreator'), year && `(${year})`, item.getDisplayTitle()]
				.filter(Boolean).join(' ');
		};
		try {
			let style = Zotero.Styles.get(Zotero.Prefs.get('export.lastStyle'))
				|| Zotero.Styles.get('http://www.zotero.org/styles/apa');
			let locale = Zotero.Prefs.get('export.lastLocale') || Zotero.locale;
			let engine = style.getCiteProc(locale, 'text');
			format = item => String(Zotero.Cite.makeFormattedBibliographyOrCitationList(
				engine, [item], 'text') || '').trim();
		}
		catch (e) {
			Zotero.debug('AI.Transformations: references in plain form: ' + e);
		}
		let library = Zotero.Libraries.get(libraryID);
		let prefix = library.libraryType === 'user'
			? 'zotero://select/library'
			: `zotero://select/groups/${library.groupID}`;
		let esc = Zotero.Utilities.htmlSpecialChars;
		let rows = cited.map((item) => {
			let line;
			try {
				line = format(item);
			}
			catch {
				line = '';
			}
			line = line || item.getDisplayTitle();
			return `<li><a href="${prefix}/items/${item.key}">${esc(line)}</a></li>`;
		});
		return `<h2>${esc(_ftl('ai-synthesis-references') || 'References')}</h2><ol>${rows.join('')}</ol>`;
	}

	/**
	 * Citation IDs in the answer that point at nothing in the context: the
	 * model made them up, or mangled a real one. They stay in the text as
	 * written, and are listed so the reader checks them rather than trusts
	 * them.
	 */
	function _unresolved(output, index) {
		let out = new Set();
		for (let match of String(output).matchAll(/\[((?:item|note):[A-Z0-9]{8})((?:#[pf]\d+)?)\]/g)) {
			if (!index?.get(match[1])) {
				out.add(match[1]);
			}
		}
		return [...out];
	}

	/**
	 * "Based on 46 of the 46 papers: 12 in full, 30 from their opening and
	 * conclusion, 4 from the abstract only." Each depth is counted, so a
	 * reader knows which claims stand on what.
	 */
	function _coverageLine(coverage) {
		let counts = { full: 0, excerpt: 0, abstract: 0 };
		for (let depth of coverage.depths?.values() || []) {
			counts[depth]++;
		}
		let args = {
			used: coverage.used,
			total: coverage.total,
			date: new Date().toLocaleDateString(Zotero.locale || undefined),
		};
		if (counts.full == coverage.used) {
			return _ftl('ai-synthesis-coverage-full', args);
		}
		let parts = ['full', 'excerpt', 'abstract']
			.filter(depth => counts[depth])
			.map(depth => _ftl(`ai-synthesis-depth-${depth}`, { count: counts[depth] }));
		let depth;
		try {
			depth = new Intl.ListFormat(Zotero.locale || undefined, { type: 'conjunction' }).format(parts);
		}
		catch {
			depth = parts.join(', ');
		}
		return _ftl('ai-synthesis-coverage-mixed', { ...args, depth });
	}

	function _toSynthesisHTML(transformation, collection, output, index, libraryID, coverage) {
		let esc = Zotero.Utilities.htmlSpecialChars;
		let body = Ahafrog.AI.Markdown.toNoteHTML(output, { index, libraryID });
		let title = `${_displayTitle(transformation)} — ${collection.name}`;
		// What the report stands on, said up front: how many of the project's
		// papers it read, and how deeply
		let basis = '';
		if (coverage) {
			let line = _coverageLine(coverage);
			if (line) {
				basis = `<p><em>${esc(line)}</em></p>`;
			}
		}
		// Stopped by the length limit: said at the end, where the text stops
		let cutOff = coverage?.cutOff
			? `<p><strong>${esc(_ftl('ai-synthesis-cut-off') || 'The report reached the length limit and stops here.')}</strong></p>`
			: '';
		let unresolved = _unresolved(output, index);
		let warning = unresolved.length
			? `<p><strong>${esc(_ftl('ai-synthesis-unresolved', {
				count: unresolved.length,
				ids: unresolved.join(', '),
			}) || `Unresolved citations: ${unresolved.join(', ')}`)}</strong></p>`
			: '';
		return `<div data-schema-version="9" `
			+ `${SYNTHESIS_ATTR}="${esc(transformation.title)}">`
			+ `<h1>${esc(title)}</h1>`
			+ basis
			+ `${body}`
			+ cutOff
			+ warning
			+ _referencesHTML(output, index, libraryID)
			+ `</div>`;
	}

	/**
	 * Exposed for the preferences pane, which shows the shipped prompt next to a
	 * user's edited version so they can see what they changed.
	 */
	this.getBuiltIn = function (name) {
		let builtIn = BUILT_IN.find(t => t.name === name);
		return builtIn ? { ...builtIn } : null;
	};
};
