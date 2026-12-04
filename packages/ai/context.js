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
 * Turn a selection of Zotero objects into the text an answer gets grounded in.
 *
 * Adapted from Open Notebook's Notebook.get_context(), with its three document
 * kinds mapped onto things Zotero already has:
 *
 *     source  -> a regular item, with the text of its best attachment
 *     insight -> a child note this feature wrote, tagged so it can be told apart
 *     note    -> a note the user wrote
 *
 * Every block is headed by the ID the model must cite, and those IDs are Zotero
 * item keys rather than freshly minted ones. That is the point: a key survives
 * sync, is stable across devices, and turns into zotero://select/... without a
 * lookup table, so a citation in an answer is a working link rather than a
 * string that has to be resolved against a side index.
 *
 * Where structured text is available the block is split by page, which lets the
 * model cite [item:KEY#p12] and lets the reader open at that page.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.Context = new function () {
	// Marks a note this feature generated. An automatic tag rather than
	// something in the note's HTML: the note editor round-trips content through
	// its own schema and is free to drop attributes it doesn't know, whereas a
	// tag is item metadata the editor never touches. It also means insights show
	// up in the tag selector and are cleared by "Delete Automatic Tags"
	const INSIGHT_TAG_PREFIX = 'AI/';

	// Written onto the note's wrapper div as well, following the precedent of
	// data-citation-items on annotation notes. Secondary to the tag -- it's what
	// tells an exported or copied note where it came from
	const INSIGHT_ATTR = 'data-ahafrog-insight';

	// The attachment an insight was read from, when that is one part of the
	// item -- a chapter cut from a book -- rather than the item as a whole
	const INSIGHT_SOURCE_ATTR = 'data-ahafrog-insight-source';
	const INSIGHT_SOURCE_RE = /data-ahafrog-insight-source="([^"]*)"/;

	// Rough characters-per-token. Real tokenizers vary by model and language,
	// and shipping one to be slightly less wrong about where to truncate isn't
	// worth the weight -- this only has to be close enough to keep a request
	// under the model's limit, and it errs high on CJK text, which is the safe
	// direction
	const CHARS_PER_TOKEN = 4;

	const DEFAULT_BUDGET_TOKENS = 100000;

	// The first line of a paper converted to Markdown by the Coding bridge
	// (features/experiment/coding/bridge/project.js), once it is a note
	const CONVERTED_COPY_MARKER = '<!-- ahafrog-managed: converted from ';

	// Below this an excerpt is a sentence or two, which says less about a
	// paper than its abstract already does
	const MIN_EXCERPT_TOKENS = 300;

	/**
	 * @param {String} text
	 * @return {Integer} approximate token count
	 */
	function estimateTokens(text) {
		return Math.ceil((text || '').length / CHARS_PER_TOKEN);
	}
	this.estimateTokens = estimateTokens;

	/**
	 * Build the context for a set of items.
	 *
	 * @param {Zotero.Item[]} items - regular items and/or notes, as selected in
	 *     the items tree. Attachments are resolved from their parents rather
	 *     than treated as sources in their own right.
	 * @param {Object} [options]
	 * @param {Integer} [options.budget] - token ceiling for the assembled text
	 * @param {Zotero.Item} [options.attachment] - the attachment to read for
	 *     its parent instead of the parent's best one: the chapter, when the
	 *     question is about a chapter of a book
	 * @param {Boolean} [options.includeFullText] - false keeps it to metadata,
	 *     abstracts and notes, which is enough for questions about what is in
	 *     the library rather than what a paper says
	 * @param {Function} [options.onProgress] - called with (done, total) as
	 *     attachment text is extracted, which is the slow part
	 * @param {Boolean} [options.everySource] - keep every source, however
	 *     many, and share the budget out as depth: full text where it fits,
	 *     its opening and conclusion where it does not, the abstract last.
	 *     For a synthesis, which is wrong if it leaves a paper out
	 * @return {Promise<Object>} { text, index, truncated, tokens, depths }
	 *     index maps a citation ID to { type, key, itemID, page }; depths
	 *     maps each kept source's key to 'full', 'excerpt' or 'abstract'
	 */
	this.build = async function (items, options = {}) {
		let {
			budget = Zotero.Prefs.get('ai.contextBudget') || DEFAULT_BUDGET_TOKENS,
			includeFullText = true,
			onProgress,
			artifactIds = null,
			attachment = null,
			everySource = false
		} = options;

		let sources = [];
		let notes = [];

		// A selected attachment stands in for its parent: the user meant the
		// paper, and the parent is what carries the metadata and the citable key
		let seen = new Set();
		let resolved = [];
		for (let item of items) {
			let target = item.isAttachment() && item.parentItem ? item.parentItem : item;
			if (!seen.has(target.id)) {
				seen.add(target.id);
				resolved.push(target);
			}
		}

		let done = 0;
		for (let item of resolved) {
			if (item.isNote()) {
				notes.push(_buildNote(item));
			}
			else if (item.isRegularItem()) {
				let read = attachment?.parentItemID === item.id ? attachment : null;
				sources.push(await _buildSource(item, includeFullText, read));
			}
			if (onProgress) {
				onProgress(++done, resolved.length);
			}
		}

		let kept = everySource
			? _fitEvery(sources, notes, budget)
			: _fitToBudget(sources, notes, budget);

		let index = new Map();
		let blocks = [];
		for (let source of kept.sources) {
			blocks.push(_renderSource(source, index));
		}
		for (let note of kept.notes) {
			blocks.push(_renderNote(note, index));
		}

		let text = blocks.join('\n\n');

		// Optional Artifact Registry blocks (Chat @artifact chips).
		if (artifactIds?.length && Ahafrog.AI.Artifacts?.Context?.resolveMany) {
			let libraryID = resolved[0]?.libraryID || Zotero.Libraries.userLibraryID;
			try {
				let { blocks: artBlocks, missing } = await Ahafrog.AI.Artifacts.Context.resolveMany(
					libraryID, artifactIds
				);
				if (artBlocks.length) {
					text = (text ? text + '\n\n' : '') + artBlocks.join('\n\n');
				}
				for (let id of missing) {
					text += `\n\n### Artifact [@${id}] (missing)\nThe referenced artifact is no longer available.`;
				}
			}
			catch (e) {
				Zotero.logError(e);
			}
		}

		return {
			text,
			index,
			truncated: kept.truncated,
			// Whether anything in here can be cited down to a page. Structured
			// text isn't available for every attachment, so the citation rules
			// are adjusted to match what the context can actually support
			hasPageMarkers: kept.sources.some(source => source.pages.length > 0),
			tokens: estimateTokens(text),
			depths: new Map(kept.sources.map(source => [source.key, _depth(source)]))
		};
	};

	/**
	 * Gather everything about one regular item.
	 *
	 * Full text is fetched per page where the structured-text pack allows it, so
	 * that a citation can name a page. Attachment extraction is the expensive
	 * step and the reason build() reports progress.
	 */
	async function _buildSource(item, includeFullText, chosen = null) {
		let source = {
			key: item.key,
			itemID: item.id,
			title: item.getDisplayTitle(),
			creators: item.getField('firstCreator'),
			year: item.getField('date', true, true).substr(0, 4),
			itemType: Zotero.ItemTypes.getLocalizedString(item.itemTypeID),
			abstract: item.getField('abstractNote'),
			pages: [],
			fullText: '',
			insights: [],
			notes: []
		};

		// A paper converted to Markdown for a coding workspace comes back as
		// a child note, sometimes several times over. It is the paper, not
		// something the user wrote about it: counted as a note it went in
		// whole whatever the budget, so one paper's copies could fill it
		let copy = '';
		for (let note of Zotero.Items.get(item.getNotes())) {
			let entry = _buildNote(note);
			if (entry.text.startsWith(CONVERTED_COPY_MARKER)) {
				copy = copy || entry.text.replace(/^[^\n]*\n*/, '');
				continue;
			}
			(entry.insightType ? source.insights : source.notes).push(entry);
		}

		if (includeFullText) {
			let attachment = chosen || await item.getBestAttachment();
			if (attachment) {
				let extracted = await _extractText(attachment);
				source.pages = extracted.pages;
				source.fullText = extracted.text;
			}
			// The copy stands in only where the file itself gave nothing
			if (!source.pages.length && !source.fullText) {
				source.fullText = copy;
			}
		}

		source.estimatedTokens = estimateTokens(
			source.abstract + source.fullText
			+ source.insights.map(n => n.text).join('')
			+ source.notes.map(n => n.text).join('')
		);
		return source;
	}

	/**
	 * Get an attachment's text, split by page when possible.
	 *
	 * Prefers Ahafrog.SDT, which caches a structured pack and keeps page
	 * boundaries. Falls back to attachmentText, which is a flat string -- fine
	 * for grounding an answer, just not for pointing at a page.
	 *
	 * @return {Promise<Object>} { pages: [{ number, text }], text }
	 */
	this.getAttachmentText = (...args) => _extractText(...args);

	/**
	 * The structured-document-text tree for an attachment, or null.
	 *
	 * _extractText() materializes this and then keeps only the flat string.
	 * Anything that needs to know where a paragraph *is* -- rather than only
	 * what it says -- needs the tree, so it is exposed rather than rebuilt.
	 *
	 * @param {Zotero.Item} attachment
	 * @return {Promise<Object|null>} { metadata, catalog: { pages }, content }
	 */
	this.getAttachmentStructure = async function (attachment) {
		try {
			let pack = await Ahafrog.SDT.getPack(attachment.id, { isPriority: true });
			if (!pack.ok) {
				// 'unavailable' (this type has no processor) and 'failed'
				// (generation broke) are different problems, and only one is
				// worth investigating
				Zotero.debug(`AI: no structured text for item ${attachment.id} (${pack.reason})`, 2);
				return null;
			}
			let reader = await Ahafrog.SDT.getReader(attachment.id);
			return reader ? await reader.materialize() : null;
		}
		catch (e) {
			Zotero.logError(e);
			return null;
		}
	};

	async function _extractText(attachment) {
		try {
			// getPack() rather than getReader(): the reader collapses every
			// failure to null, and the difference between 'unavailable' (this
			// file type has no processor) and 'failed' (generation broke) is the
			// difference between expected and worth investigating
			// The pack is still built: it is what a working per-page path will
			// read, and building it here keeps that work warm rather than
			// deferring the whole cost to the day the mapping lands.
			let pack = await Ahafrog.SDT.getPack(attachment.id, { isPriority: true });
			if (!pack.ok) {
				Zotero.debug(`AI: no structured text for item ${attachment.id} `
					+ `(${pack.reason}); falling back to flat text, so citations `
					+ `for this item can't name a page`, 2);
			}
			// The per-page path is not implemented, and used to pretend it was:
			// it called sdt.getFulltextFromStructuredText(structure, [i]), a
			// function this module has never exported. So every item threw here
			// and fell through to the flat text below -- "falling back" in the
			// log has always meant "always", and no citation has ever carried a
			// page number from structured text.
			//
			// Deliberately left unimplemented rather than guessed. Pages map to
			// blocks through contentRange boundaries and
			// getContentRangeBlockSpan(), neither exported; the exported
			// getLogicalBlockText(structure, ref) takes an index *path* into
			// structure.content -- not a page, and not a block. Rebuilding that
			// mapping by counting blocks per page would look right and quietly
			// misattribute any passage whose block spans a page boundary, which
			// is the case getPartChain() exists to handle. A citation pointing at
			// the wrong page is worse than one with no page at all.
			//
			// Finishing it needs a page->text call exported from the pack; then
			// this branch can return { pages, text } and citations can name a
			// page.
		}
		catch (e) {
			// A pack that can't be built or read is not a reason to give up on
			// the item -- the flat text below is still useful
			Zotero.debug(`AI: structured text unavailable for item ${attachment.id}, falling back`, 2);
			Zotero.logError(e);
		}

		try {
			return { pages: [], text: await attachment.attachmentText || '' };
		}
		catch (e) {
			Zotero.logError(e);
			return { pages: [], text: '' };
		}
	}

	/**
	 * @param {Zotero.Item} note
	 * @return {Object} { key, itemID, title, text, insightType }
	 */
	function _buildNote(note) {
		let html = note.getNote();
		return {
			key: note.key,
			itemID: note.id,
			title: note.getNoteTitle(),
			text: _htmlToText(html),
			insightType: _getInsightType(note),
			estimatedTokens: estimateTokens(html)
		};
	}

	/**
	 * Read the marker this feature writes onto notes it generates.
	 *
	 * @param {Zotero.Item} note
	 * @return {String|null} the transformation's title, or null for a note the
	 *     user wrote
	 */
	function _getInsightType(note) {
		let tag = note.getTags().find(t => t.tag.startsWith(INSIGHT_TAG_PREFIX));
		return tag ? tag.tag.slice(INSIGHT_TAG_PREFIX.length) : null;
	}
	this.getInsightType = _getInsightType;
	this.INSIGHT_TAG_PREFIX = INSIGHT_TAG_PREFIX;
	this.INSIGHT_ATTR = INSIGHT_ATTR;
	this.INSIGHT_SOURCE_ATTR = INSIGHT_SOURCE_ATTR;

	/**
	 * The key of the attachment an insight was read from, or null for an
	 * insight about the item as a whole.
	 *
	 * @param {Zotero.Item} note
	 * @return {String|null}
	 */
	this.getInsightSource = function (note) {
		return (note.getNote() || '').match(INSIGHT_SOURCE_RE)?.[1] || null;
	};

	/**
	 * Flatten note HTML to something worth spending tokens on.
	 *
	 * Block-level tags become newlines first, otherwise paragraphs run together
	 * into one wall of text and the model loses the structure the user gave the
	 * note.
	 */
	function _htmlToText(html) {
		return (html || '')
			.replace(/<\s*(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\s*\/?>/gi, '\n')
			.replace(/<[^>]+>/g, '')
			.replace(/&nbsp;/g, ' ')
			.replace(/&lt;/g, '<')
			.replace(/&gt;/g, '>')
			.replace(/&quot;/g, '"')
			.replace(/&#39;/g, "'")
			// Ampersand last, so an escaped entity isn't decoded twice
			.replace(/&amp;/g, '&')
			.replace(/\n{3,}/g, '\n\n')
			.trim();
	}

	/**
	 * Decide what survives when the selection doesn't fit in the budget.
	 *
	 * Breadth before depth, in two passes.
	 *
	 * The first pass reserves room for every source's dense layer -- title,
	 * abstract, any insights already generated for it, and the user's own notes
	 * on it. That layer is kept whole for as many sources as it fits, because a
	 * question asked over thirty papers is usually a question about the set, and
	 * an answer that never mentions twenty of them is wrong in a way the user
	 * can't see. Insights earn their place here specifically: an insight is a
	 * summary of the full text, so per token it carries far more than the pages
	 * it was distilled from. Keeping insights and dropping full text is the
	 * better trade whenever both won't fit, and it is a trade only available
	 * because insights are ordinary notes that persist between sessions.
	 *
	 * The second pass shares whatever is left among the full texts, max-min
	 * fair: everyone gets an equal share, and a source needing less than its
	 * share returns the remainder to the others. Short papers therefore come
	 * through complete while long ones are cut, rather than one 80-page thesis
	 * crowding out nine articles.
	 *
	 * @param {Object[]} sources - each has { key, title, abstract, pages,
	 *     fullText, insights, notes, estimatedTokens }. Order is the user's
	 *     selection order.
	 * @param {Object[]} notes - standalone notes, each with { estimatedTokens }
	 * @param {Integer} budget - token ceiling for everything returned
	 * @return {Object} { sources, notes, truncated } - the subset to render, with
	 *     any per-source trimming already applied. truncated is true if anything
	 *     was dropped or shortened, which the UI surfaces.
	 */
	function _fitToBudget(sources, notes, budget) {
		let truncated = false;
		let used = notes.reduce((sum, note) => sum + note.estimatedTokens, 0);

		let kept = [];
		for (let source of sources) {
			let cost = _essentialTokens(source);
			if (used + cost > budget) {
				// Stop rather than skip ahead to a smaller source: the list
				// order is the order the user is looking at, and silently
				// answering from items 1-8 and 14 would be harder to reason
				// about than answering from 1-8
				truncated = true;
				break;
			}
			used += cost;
			kept.push(source);
		}

		let remaining = Math.max(0, budget - used);
		let claimants = kept.filter(source => _fullTextTokens(source) > 0);

		while (claimants.length) {
			let share = Math.floor(remaining / claimants.length);
			let fitting = claimants.filter(source => _fullTextTokens(source) <= share);
			if (!fitting.length) {
				// Nobody fits in an equal share, so everyone is cut to it and
				// the pool is exhausted
				for (let source of claimants) {
					_truncateFullText(source, share);
				}
				truncated = true;
				break;
			}
			for (let source of fitting) {
				remaining -= _fullTextTokens(source);
			}
			claimants = claimants.filter(source => _fullTextTokens(source) > share);
		}

		return { sources: kept, notes, truncated };
	}

	/**
	 * Fit every source, however many, by giving each less.
	 *
	 * _fitToBudget() keeps sources whole in list order and stops at the first
	 * that does not fit, which suits a question about a few papers. A
	 * synthesis is about all of them: a review of forty-six papers that read
	 * one is not a review. So nothing is dropped here. Every source keeps its
	 * title and abstract -- abstracts cut to an equal share only when even
	 * they will not all fit -- and the rest of the budget is shared out
	 * max-min fair among what each source has beyond that: its insights, the
	 * user's notes on it, then its full text. A full text that does not fit
	 * its share is cut to its opening and its conclusion (_excerpt()), and one
	 * whose share is too small to say anything is left out, leaving the
	 * abstract.
	 *
	 * @return {Object} { sources, notes, truncated }, as _fitToBudget()
	 */
	function _fitEvery(sources, notes, budget) {
		let truncated = false;
		let used = notes.reduce((sum, note) => sum + note.estimatedTokens, 0);
		if (used > budget / 2) {
			// Standalone notes are extra; the papers come first
			notes = [];
			used = 0;
			truncated = true;
		}

		let base = source => estimateTokens(source.title + source.abstract);
		let baseTotal = sources.reduce((sum, source) => sum + base(source), 0);
		if (used + baseTotal > budget && sources.length) {
			let titles = sources.reduce((sum, source) => sum + estimateTokens(source.title), 0);
			let share = Math.max(0, Math.floor((budget - used - titles) / sources.length));
			for (let source of sources) {
				if (estimateTokens(source.abstract) > share) {
					source.abstract = source.abstract.slice(0, share * CHARS_PER_TOKEN);
					source.abstractCut = true;
				}
			}
			baseTotal = sources.reduce((sum, source) => sum + base(source), 0);
			truncated = true;
		}
		used += baseTotal;

		let extra = source => source.insights.concat(source.notes)
			.reduce((sum, note) => sum + estimateTokens(note.text), 0) + _fullTextTokens(source);
		let remaining = Math.max(0, budget - used);
		let claimants = sources.filter(source => extra(source) > 0);
		while (claimants.length) {
			let share = Math.floor(remaining / claimants.length);
			let fitting = claimants.filter(source => extra(source) <= share);
			if (!fitting.length) {
				for (let source of claimants) {
					_shrinkExtra(source, share);
				}
				truncated = true;
				break;
			}
			for (let source of fitting) {
				remaining -= extra(source);
			}
			claimants = claimants.filter(source => extra(source) > share);
		}

		return { sources, notes, truncated };
	}

	/**
	 * Cut what a source has beyond its abstract to an allowance: insights
	 * first, as the densest; then the user's notes; then the full text, as
	 * an excerpt.
	 */
	function _shrinkExtra(source, allowance) {
		let left = allowance;
		for (let list of ['insights', 'notes']) {
			let kept = [];
			for (let note of source[list]) {
				let cost = estimateTokens(note.text);
				if (cost > left) {
					// Keep the opening of one that half fits; a sliver of
					// one does not say anything
					if (left >= MIN_EXCERPT_TOKENS) {
						kept.push({ ...note, text: note.text.slice(0, left * CHARS_PER_TOKEN) });
					}
					left = 0;
					break;
				}
				left -= cost;
				kept.push(note);
			}
			source[list] = kept;
		}
		if (_fullTextTokens(source) > left) {
			source.fullTextCut = true;
			let text = source.pages.length
				? source.pages.map(page => page.text).join('\n\n')
				: source.fullText;
			source.pages = [];
			source.fullText = left >= MIN_EXCERPT_TOKENS ? _excerpt(text, left) : '';
		}
	}

	// Headings a paper's conclusion goes under, and the references after it
	const CONCLUSION_RE = /^[ \t]*(?:#{1,6}[ \t]*)?(?:[\dIVX]+\.?[ \t]+)?(?:general[ \t]+discussion|discussion(?:[ \t]+and[ \t]+conclusions?)?|conclusions?|concluding[ \t]+remarks|summary[ \t]+and[ \t]+conclusions?|讨论|结论|总结|结语)[ \t]*[:：.]?[ \t]*$/gim;
	const REFERENCES_RE = /^[ \t]*(?:#{1,6}[ \t]*)?(?:references|bibliography|works[ \t]+cited|参考文献)[ \t]*$/gim;

	/**
	 * The parts of a paper worth most per token when not all of it fits: its
	 * opening -- abstract, question, introduction -- and its conclusion,
	 * found by heading. The middle is method and detail, and the end is
	 * references. With no conclusion heading to find, the last stretch
	 * before the references stands in for it.
	 *
	 * @param {String} text
	 * @param {Integer} allowance - tokens
	 * @return {String}
	 */
	function _excerpt(text, allowance) {
		let chars = allowance * CHARS_PER_TOKEN;
		let end = text.length;
		for (let match of text.matchAll(REFERENCES_RE)) {
			// The last such heading in the back half: an early one is a
			// word in a sentence, or a table of contents
			if (match.index > text.length / 2) {
				end = match.index;
			}
		}
		let body = text.slice(0, end);
		if (body.length <= chars) {
			return body.trim();
		}
		let conclusion = -1;
		for (let match of body.matchAll(CONCLUSION_RE)) {
			if (match.index > body.length / 3) {
				conclusion = match.index;
			}
		}
		let gap = '\n\n[…]\n\n';
		let headChars = Math.floor(chars / 2);
		let tail = conclusion >= 0
			? body.slice(conclusion, conclusion + chars - headChars)
			: body.slice(body.length - (chars - headChars));
		return (body.slice(0, headChars).trim() + gap + tail.trim()).trim();
	}

	/**
	 * How much of a source the context carries.
	 */
	function _depth(source) {
		if (!source.fullText && !source.pages.length) {
			return 'abstract';
		}
		return source.fullTextCut ? 'excerpt' : 'full';
	}

	/**
	 * What a source costs before any of its full text is counted.
	 */
	function _essentialTokens(source) {
		return estimateTokens(
			source.title + source.abstract
			+ source.insights.map(n => n.text).join('')
			+ source.notes.map(n => n.text).join('')
		);
	}

	function _fullTextTokens(source) {
		return source.pages.length
			? source.pages.reduce((sum, page) => sum + estimateTokens(page.text), 0)
			: estimateTokens(source.fullText);
	}

	/**
	 * Cut a source's full text down to a token allowance, from the front.
	 *
	 * Front-loaded on purpose: a paper puts its question, method and headline
	 * result in the first pages and its references in the last, so the opening
	 * pages are worth more per token than the closing ones.
	 */
	function _truncateFullText(source, allowance) {
		if (source.pages.length) {
			let spent = 0;
			let pages = [];
			for (let page of source.pages) {
				let cost = estimateTokens(page.text);
				if (spent + cost > allowance) {
					break;
				}
				spent += cost;
				pages.push(page);
			}
			source.pages = pages;
			source.fullText = pages.map(page => page.text).join('\n\n');
		}
		else {
			source.fullText = source.fullText.slice(0, allowance * CHARS_PER_TOKEN);
		}
	}

	/**
	 * Render one source as a citable block.
	 *
	 * Page markers are emitted inline rather than as separate blocks so the
	 * running text stays continuous -- a sentence split across a page break
	 * still reads as one sentence, while the marker before it tells the model
	 * which page to cite.
	 */
	function _renderSource(source, index) {
		let id = `item:${source.key}`;
		index.set(id, { type: 'item', key: source.key, itemID: source.itemID });

		let lines = [`## [${id}] ${source.title}`, ''];

		let meta = [source.itemType, source.creators, source.year].filter(Boolean);
		if (meta.length) {
			lines.push(meta.join(' · '), '');
		}
		if (source.abstract) {
			lines.push('### Abstract', '', source.abstract, '');
		}

		if (source.pages.length) {
			lines.push('### Full text', '');
			for (let page of source.pages) {
				index.set(`${id}#p${page.number}`, {
					type: 'item',
					key: source.key,
					itemID: source.itemID,
					page: page.number
				});
				lines.push(`[page ${page.number}]`, page.text, '');
			}
		}
		else if (source.fullText) {
			// Said, so the model knows the middle of the paper was not read
			lines.push(source.fullTextCut
				? '### Excerpts from the full text (opening and conclusion; the rest was cut for length)'
				: '### Full text', '', source.fullText, '');
		}

		if (source.insights.length) {
			lines.push('### Insights previously generated for this item', '');
			for (let insight of source.insights) {
				let insightID = `note:${insight.key}`;
				index.set(insightID, { type: 'note', key: insight.key, itemID: insight.itemID });
				lines.push(`[${insightID}] ${insight.insightType}`, insight.text, '');
			}
		}

		if (source.notes.length) {
			lines.push("### The user's notes on this item", '');
			for (let note of source.notes) {
				let noteID = `note:${note.key}`;
				index.set(noteID, { type: 'note', key: note.key, itemID: note.itemID });
				lines.push(`[${noteID}] ${note.title}`, note.text, '');
			}
		}

		return lines.join('\n').trim();
	}

	function _renderNote(note, index) {
		let id = `note:${note.key}`;
		index.set(id, { type: 'note', key: note.key, itemID: note.itemID });
		return `## [${id}] ${note.title}\n\n${note.text}`.trim();
	}

	/**
	 * Turn a citation from an answer back into something clickable.
	 *
	 * @param {String} id - e.g. "item:ABCD1234" or "item:ABCD1234#p12"
	 * @param {Map} index - from build()
	 * @param {Integer} libraryID
	 * @return {Object|null} { uri, page, item } or null for an ID the model made up
	 */
	this.resolveCitation = function (id, index, libraryID) {
		let entry = _indexGet(index, id);
		// Figure thumbs: if the turn index missed assets (retrieve rebuild, plain
		// object index, etc.), fall back to the session MainFigures cache.
		let needsFigure = /#f\d+$/.test(id || '');
		if (needsFigure && (!entry?.figureDataURL && !entry?.figurePath)) {
			let cached = Ahafrog.AI.MainFigures?.lookupCitation?.(id);
			if (cached) {
				entry = Object.assign({}, entry || {}, cached);
			}
		}
		if (!entry) {
			return null;
		}
		let library = Zotero.Libraries.get(libraryID);
		let prefix = library.libraryType === 'user'
			? 'zotero://select/library'
			: `zotero://select/groups/${library.groupID}`;
		let item = entry.itemID
			? Zotero.Items.get(entry.itemID)
			: (entry.key
				? Zotero.Items.getByLibraryAndKey(libraryID, entry.key)
				: null);
		return {
			uri: `${prefix}/items/${entry.key}`,
			page: entry.page || null,
			item,
			figureId: entry.figureId || null,
			figureNumber: entry.figureNumber || null,
			figurePath: entry.figurePath || null,
			figureDataURL: entry.figureDataURL || null,
			// The retrieved text the answer read there (Retrieval), for
			// finding the paragraph rather than only the page
			passages: entry.passages || null
		};
	};

	/**
	 * Resolve "record:N" against the database records a turn was given.
	 *
	 * Records live on the turn rather than in its index, because the turn is
	 * what gets saved: a reopened conversation still links them. The number
	 * is the record's position in that list, so one the model made up past
	 * the end resolves to nothing and stays plain text.
	 *
	 * @param {String} id - e.g. "record:2"
	 * @param {Object[]} [records] - the turn's Ahafrog.AI.Connectors records
	 * @return {Object|null} { uri, record, item: null }
	 */
	this.resolveRecord = function (id, records) {
		let match = /^record:(\d{1,2})$/.exec(id || '');
		let record = match && records ? records[Number(match[1]) - 1] : null;
		if (!record) {
			return null;
		}
		return {
			// Only a web page: a saved note is data, and a click on it must not
			// launch anything else
			uri: /^https:\/\//.test(record.url || '') ? record.url : null,
			record,
			item: null
		};
	};

	function _indexGet(index, id) {
		if (!index || !id) {
			return null;
		}
		if (typeof index.get === 'function') {
			return index.get(id) || null;
		}
		return index[id] || null;
	}
};
