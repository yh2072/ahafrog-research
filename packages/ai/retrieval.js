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
 * The decision between sending documents and sending passages.
 *
 * Chat, Ask and Studio all face the same fork: a handful of papers fits in the
 * prompt whole, thirty papers do not. This module owns that fork so the three
 * of them agree on where it lies and on what the passage side looks like --
 * decideMode() says which way to go, ensure()/retrieve() are the passage side
 * built on Ahafrog.AI.Embeddings (and, for multi-paper scopes, on
 * Ahafrog.AI.HippoRAG), and formatPassages() renders what came back
 * in the same citable shape Context.build() emits, so the citation rules in
 * Prompts and resolveCitation() work identically on either path.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.Retrieval = new function () {
	const DEFAULT_BUDGET_TOKENS = 100000;

	/**
	 * Decide whether a scope should be stuffed whole or searched.
	 *
	 * 'retrieve' only when the text overflows the budget AND something is
	 * actually searchable: a scope of attachment-less items can overflow on
	 * abstracts and notes alone, and retrieval over no indexable text returns
	 * nothing, while Context.build() at least truncates to the budget.
	 *
	 * @param {Integer[]} itemIDs
	 * @param {Integer} contextBudget - token ceiling the caller has for context
	 * @return {Promise<String>} 'stuff' | 'retrieve'
	 */
	this.decideMode = async function (itemIDs, contextBudget) {
		let budget = contextBudget
			|| Zotero.Prefs.get('ai.contextBudget')
			|| DEFAULT_BUDGET_TOKENS;
		let estimate = Ahafrog.AI.Context.estimateTokens;

		let total = 0;
		let searchable = false;
		for (let item of _resolve(itemIDs)) {
			if (item.isNote()) {
				total += estimate(item.getNote());
				continue;
			}
			total += estimate(item.getField('abstractNote'));
			let attachment = await item.getBestAttachment();
			if (attachment) {
				searchable = true;
				let { text } = await Ahafrog.AI.Context.getAttachmentText(attachment);
				total += estimate(text);
			}
			// The remaining items can only push the total higher, so the answer
			// is already known -- and not extracting the rest is the point on a
			// large scope
			if (total > budget && searchable) {
				return 'retrieve';
			}
		}
		return total > budget && searchable ? 'retrieve' : 'stuff';
	};

	/**
	 * Build or refresh the chunk indexes behind a scope.
	 *
	 * @param {Integer[]} itemIDs
	 * @param {Object} [options]
	 * @param {Function} [options.onProgress] - (done, total) over items
	 * @param {AbortSignal} [options.signal]
	 */
	this.ensure = async function (itemIDs, options = {}) {
		let { onProgress, signal } = options;
		let items = _resolve(itemIDs).filter(item => item.isRegularItem());
		let done = 0;
		for (let item of items) {
			let attachment = await item.getBestAttachment();
			if (attachment) {
				await Ahafrog.AI.Embeddings.ensure(attachment.id, { signal });
			}
			if (onProgress) {
				onProgress(++done, items.length);
			}
		}
		// The graph is an addition to the vector index, never a precondition
		// for it: failing here leaves retrieve() on the vector path
		if (this.useGraph(itemIDs)) {
			try {
				if (await Ahafrog.AI.HippoRAG.canRun()) {
					await Ahafrog.AI.HippoRAG.ensure(await _sources(itemIDs), { signal });
				}
			}
			catch (e) {
				if (_isAbort(e)) {
					throw e;
				}
				Zotero.logError(e);
			}
		}
	};

	/**
	 * Whether retrieve() ranks this scope with HippoRAG: the preference is
	 * on and the scope has more papers than ai.hipporag.stuffMaxItems. A
	 * scope of a few papers is better served by plain similarity, and by not
	 * paying for the extraction.
	 *
	 * @param {Integer[]} itemIDs
	 * @return {Boolean}
	 */
	this.useGraph = function (itemIDs) {
		return !!Ahafrog.AI.HippoRAG && Ahafrog.AI.HippoRAG.appliesTo(
			_resolve(itemIDs).filter(item => item.isRegularItem()).length
		);
	};

	/**
	 * Retrieve the passages a question needs from a scope.
	 *
	 * HippoRAG ranks the scope when useGraph() says so and it can run;
	 * otherwise, and whenever it fails, vector similarity does.
	 *
	 * @param {String} query
	 * @param {Integer[]} itemIDs
	 * @param {Object} [options]
	 * @param {Integer} [options.limit]
	 * @param {AbortSignal} [options.signal]
	 * @return {Promise<Object>} { passages, index, mode } -- passages are
	 *     [{ itemID, key, title, text, page, score }] best first, and the index
	 *     maps citation IDs to the same metadata Context.build() records, so a
	 *     citation into a retrieved turn resolves like any other. mode is
	 *     'hipporag' or 'vector'
	 */
	this.retrieve = async function (query, itemIDs, options = {}) {
		if (this.useGraph(itemIDs)) {
			let graph = await this.retrieveGraph(query, itemIDs, options);
			if (graph) {
				return graph;
			}
		}
		let { limit = 12, signal } = options;
		let hits = await Ahafrog.AI.Embeddings.search(itemIDs, query, { limit, signal });
		return _toResult(hits, 'vector');
	};

	/**
	 * HippoRAG retrieval alone, for a caller with its own fallback.
	 *
	 * @param {String} query
	 * @param {Integer[]} itemIDs
	 * @param {Object} [options] - as for retrieve()
	 * @return {Promise<Object|null>} retrieve()'s shape with mode 'hipporag',
	 *     or null when it cannot run (no embeddings endpoint), finds nothing
	 *     to walk from, or fails. Only an abort is thrown
	 */
	this.retrieveGraph = async function (query, itemIDs, options = {}) {
		let { limit = 12, signal } = options;
		try {
			if (!await Ahafrog.AI.HippoRAG.canRun()) {
				return null;
			}
			let hits = await Ahafrog.AI.HippoRAG.retrieve(
				query, await _sources(itemIDs), { limit, signal }
			);
			return hits && hits.length ? _toResult(hits, 'hipporag') : null;
		}
		catch (e) {
			if (_isAbort(e)) {
				throw e;
			}
			Zotero.debug('AI: HippoRAG retrieval failed; using the fallback', 2);
			Zotero.logError(e);
			return null;
		}
	};

	async function _sources(itemIDs) {
		let sources = [];
		for (let item of _resolve(itemIDs)) {
			if (!item.isRegularItem()) {
				continue;
			}
			let attachment = await item.getBestAttachment();
			if (attachment) {
				sources.push({ itemID: item.id, attachment });
			}
		}
		return sources;
	}

	function _isAbort(e) {
		return e?.name === 'AbortError'
			|| (Zotero.HTTP.CancelledException && e instanceof Zotero.HTTP.CancelledException);
	}

	/**
	 * Hits as retrieve() returns them: passages with titles and keys, and a
	 * citation index with both the document and the page form.
	 *
	 * Each index entry also keeps the text of the passages it was given
	 * (entry.passages), so a citation can be followed back to the paragraph
	 * the answer read rather than only to its page (Ahafrog.AI.Evidence).
	 *
	 * @param {Object[]} hits - [{ itemID, text, page, score }], best first
	 * @param {String} mode
	 */
	function _toResult(hits, mode) {
		let index = new Map();
		let passages = [];
		for (let hit of hits) {
			let item = Zotero.Items.get(hit.itemID);
			if (!item) {
				continue;
			}
			let id = `item:${item.key}`;
			if (!index.has(id)) {
				index.set(id, { type: 'item', key: item.key, itemID: item.id });
			}
			if (hit.page) {
				let pageID = `${id}#p${hit.page}`;
				if (!index.has(pageID)) {
					index.set(pageID, {
						type: 'item',
						key: item.key,
						itemID: item.id,
						page: hit.page
					});
				}
				_addPassage(index.get(pageID), hit.text);
			}
			else {
				_addPassage(index.get(id), hit.text);
			}
			passages.push({
				itemID: item.id,
				key: item.key,
				title: item.getDisplayTitle(),
				text: hit.text,
				page: hit.page || null,
				score: hit.score
			});
		}
		return { passages, index, mode };
	}

	function _addPassage(entry, text) {
		if (!entry || !text) {
			return;
		}
		entry.passages ||= [];
		if (!entry.passages.includes(text)) {
			entry.passages.push(text);
		}
	}
	this.addPassage = _addPassage;

	/**
	 * Pick the passages a question needs without calling any model.
	 *
	 * The vector path above costs an embedding call per ten chunks the first
	 * time a paper is asked about, and nothing at all works on a provider with
	 * no embeddings endpoint (Anthropic). Interactive chat needs neither: a
	 * BM25 ranking over the text Zotero has already extracted is instant and
	 * good enough to find the section a follow-up is about. Latin text is
	 * ranked by word, CJK text by character bigram.
	 *
	 * Each item keeps its abstract, and the chosen passages are emitted in
	 * document order, so the model reads them the way the paper does.
	 *
	 * @param {String} query - the question, plus whatever else the turn is
	 *     about (the previous question, for a follow-up)
	 * @param {Integer[]} itemIDs
	 * @param {Object} options
	 * @param {Integer} options.budget - estimated-token ceiling for the text
	 * @return {Promise<Object>} { text, index, passages, truncated, mode:
	 *     'lexical' } -- passages is [] when the scope has nothing to search
	 */
	this.retrieveLexical = async function (query, itemIDs, { budget, vectorQuery, signal }) {
		let estimate = Ahafrog.AI.Context.estimateTokens;
		let docs = [];
		for (let item of _resolve(itemIDs)) {
			if (item.isNote()) {
				let text = Zotero.Utilities.unescapeHTML(item.getNote() || '').trim();
				if (text) {
					docs.push({
						id: `note:${item.key}`,
						entry: { type: 'note', key: item.key, itemID: item.id },
						title: item.getNoteTitle(),
						header: '',
						chunks: _lexicalChunks(item.id, item.dateModified, text, [])
					});
				}
				continue;
			}
			if (!item.isRegularItem()) {
				continue;
			}
			let abstract = item.getField('abstractNote') || '';
			let chunks = [];
			let attachment = await item.getBestAttachment();
			let attachmentID = attachment ? attachment.id : null;
			if (attachment) {
				let { text, pages } = await Ahafrog.AI.Context.getAttachmentText(attachment);
				chunks = _lexicalChunks(attachment.id, attachment.attachmentSyncedHash
					|| attachment.dateModified, text || '', pages || []);
			}
			docs.push({
				id: `item:${item.key}`,
				entry: { type: 'item', key: item.key, itemID: item.id },
				title: item.getDisplayTitle(),
				header: abstract ? `Abstract: ${abstract}` : '',
				attachmentID,
				chunks
			});
		}

		let all = [];
		for (let doc of docs) {
			doc.chunks.forEach((c, i) => all.push({ doc, i, ...c }));
		}
		if (!all.length) {
			return { text: '', index: new Map(), passages: [], truncated: false, mode: 'lexical' };
		}

		let vectors = await _vectorScores(docs, all, vectorQuery || query, signal);
		_rank(all, _terms(query), vectors);

		// Headers first: an abstract is the cheapest orientation there is
		let used = 0;
		for (let doc of docs) {
			used += estimate(doc.title) + estimate(doc.header) + 4;
		}
		let total = all.reduce((sum, c) => sum + estimate(c.text), 0);
		let chosen = new Set();
		// Best-scoring first. A question that matches nothing used to fall back
		// to document order, which is head truncation: ask in Chinese about an
		// English paper and every chunk scored zero, so the model only ever saw
		// the abstract and introduction. The tie-break is now an even spread
		// over the document, so at worst the model sees a sample of all of it
		let ranked = all.slice().sort((a, b) => (b.score - a.score)
			|| (a.spread - b.spread)
			|| (docs.indexOf(a.doc) - docs.indexOf(b.doc)) || (a.i - b.i));
		for (let c of ranked) {
			let cost = estimate(c.text);
			if (used + cost > budget) {
				continue;
			}
			used += cost;
			chosen.add(c);
		}

		let index = new Map();
		let passages = [];
		let blocks = [];
		for (let doc of docs) {
			let mine = all.filter(c => c.doc === doc && chosen.has(c));
			if (!mine.length && !doc.header) {
				continue;
			}
			// A copy: the entry is the document's, and passages are this turn's
			index.set(doc.id, { ...doc.entry });
			let lines = [`## [${doc.id}] ${doc.title}`, ''];
			if (doc.header) {
				lines.push(doc.header, '');
			}
			let lastIndex = -2;
			for (let c of mine) {
				if (c.page) {
					let pageID = `${doc.id}#p${c.page}`;
					if (!index.has(pageID)) {
						index.set(pageID, { ...doc.entry, page: c.page });
					}
					_addPassage(index.get(pageID), c.text);
					lines.push(`[page ${c.page}]`);
				}
				else if (c.i !== lastIndex + 1 && lastIndex !== -2) {
					// Mark the gap so a reader (and the model) knows text was left out
					lines.push('[…]');
				}
				if (!c.page) {
					_addPassage(index.get(doc.id), c.text);
				}
				lines.push(c.text, '');
				lastIndex = c.i;
				passages.push({
					itemID: doc.entry.itemID,
					key: doc.entry.key,
					title: doc.title,
					text: c.text,
					page: c.page || null,
					score: c.score
				});
			}
			blocks.push(lines.join('\n').trim());
		}
		return {
			text: blocks.join('\n\n'),
			index,
			passages,
			truncated: chosen.size < all.length,
			totalTokens: total,
			mode: vectors ? 'hybrid' : 'lexical'
		};
	};

	// -- Hybrid ranking ---------------------------------------------------------

	// Reciprocal rank fusion constant. 60 is the value from the paper that
	// introduced it and is what everyone uses; it only sets how fast a list's
	// influence falls off with rank
	const RRF_K = 60;
	// The question is one small request, but it is on the path of an answer
	const QUERY_EMBED_TIMEOUT_MS = 6000;
	// After a failed embeddings call, do not try again on every turn: the cause
	// (no model by that name, no key, offline) is not going to fix itself in
	// seconds, and each retry would add its timeout to the person's wait
	const VECTOR_BACKOFF_MS = 5 * 60 * 1000;
	// A book is not indexed behind someone's back over one question about it
	const MAX_BACKGROUND_CHUNKS = 1200;
	let _vectorBackoffUntil = 0;
	// For tests: a failure in one must not switch vectors off for the next
	this._resetVectorBackoff = () => {
		_vectorBackoffUntil = 0;
	};

	function _backoff(error, ms = VECTOR_BACKOFF_MS) {
		_vectorBackoffUntil = Date.now() + ms;
		Zotero.debug('AI: embeddings unavailable for retrieval, using keywords only: '
			+ (error && error.message), 2);
	}

	/**
	 * Cosine similarity of the question to every chunk that already has a
	 * vector, or null when there is nothing to add to the keyword ranking.
	 *
	 * Never makes a person wait for an index: a paper that has none is indexed
	 * in the background and keyword-ranked this turn, vector-ranked from the
	 * next. Any failure turns vectors off for a few minutes and the turn goes
	 * on without them.
	 *
	 * @return {Promise<Map|null>} chunk -> similarity
	 */
	async function _vectorScores(docs, all, query, signal) {
		if (Zotero.Prefs.get('ai.retrieval.vector') === false || Date.now() < _vectorBackoffUntil) {
			return null;
		}
		let Embeddings = Ahafrog.AI.Embeddings;
		try {
			let config = await Ahafrog.AI.Provider.getConfig();
			if (!config.ready || config.api === 'anthropic') {
				return null;
			}
			let indexed = [];
			for (let doc of docs) {
				if (!doc.attachmentID) {
					continue;
				}
				let cached = await Embeddings.peek(doc.attachmentID);
				if (cached) {
					indexed.push({ doc, byText: new Map(cached.map(e => [e.text, e.vector])) });
				}
				else if (doc.chunks.length <= MAX_BACKGROUND_CHUNKS) {
					Embeddings.ensure(doc.attachmentID).catch(e => _backoff(e));
				}
			}
			if (!indexed.length) {
				return null;
			}
			let timer;
			let queryVector = await Promise.race([
				Embeddings.embedQuery(query, { signal }),
				new Promise((resolve, reject) => {
					timer = setTimeout(() => reject(new Error('embedding the question timed out')),
						QUERY_EMBED_TIMEOUT_MS);
				})
			]).finally(() => clearTimeout(timer));

			let scores = new Map();
			for (let { doc, byText } of indexed) {
				for (let c of all) {
					let vector = c.doc === doc && byText.get(c.text);
					if (vector) {
						scores.set(c, Embeddings.similarity(queryVector, vector));
					}
				}
			}
			return scores.size ? scores : null;
		}
		catch (e) {
			if (_isAbort(e)) {
				throw e;
			}
			_backoff(e);
			return null;
		}
	}

	/**
	 * Score every chunk: BM25 and, when there are vectors, vector similarity,
	 * fused by reciprocal rank so neither scale has to be calibrated against
	 * the other. Keywords carry names, numbers and exact terms; vectors carry
	 * meaning, including across languages, which keywords cannot at all.
	 *
	 * Sets score (higher is better; 0 means neither list ranked it) and spread
	 * (the chunk's place in an even sampling of its document, the tie-break).
	 */
	function _rank(all, queryTerms, vectors) {
		_bm25(all, queryTerms);
		for (let c of all) {
			c.bm25 = c.score;
			c.score = 0;
		}
		let lists = [all.filter(c => c.bm25 > 0).sort((a, b) => b.bm25 - a.bm25)];
		if (vectors && vectors.size) {
			lists.push(all.filter(c => vectors.has(c)).sort((a, b) => vectors.get(b) - vectors.get(a)));
		}
		for (let list of lists) {
			list.forEach((c, rank) => {
				c.score += 1 / (RRF_K + rank + 1);
			});
		}

		let byDoc = new Map();
		for (let c of all) {
			if (!byDoc.has(c.doc)) {
				byDoc.set(c.doc, []);
			}
			byDoc.get(c.doc).push(c);
		}
		for (let chunks of byDoc.values()) {
			let order = _spreadOrder(chunks.length);
			let place = new Map(order.map((index, rank) => [index, rank]));
			chunks.forEach((c, index) => {
				c.spread = place.get(index);
			});
		}
	}
	this._rank = _rank;

	/**
	 * 0..n-1 ordered so that any prefix is spread evenly over the range: the
	 * first is 0, and each next one lands in the largest gap left (golden-ratio
	 * stepping, which never clusters). Taking chunks in this order samples a
	 * document the way an even stride would, without needing to know how many
	 * will fit.
	 */
	function _spreadOrder(n) {
		const PHI = 0.6180339887498949;
		let order = [];
		let seen = new Set();
		for (let j = 0; order.length < n && j < n * 20; j++) {
			let index = Math.floor(((j * PHI) % 1) * n);
			if (!seen.has(index)) {
				seen.add(index);
				order.push(index);
			}
		}
		for (let index = 0; index < n; index++) {
			if (!seen.has(index)) {
				order.push(index);
			}
		}
		return order;
	}
	this._spreadOrder = _spreadOrder;

	// attachmentID -> { stamp, chunks }. Memory only; chunking is cheap, the
	// point is not to redo it on every keystroke-fast follow-up
	let _chunkCache = new Map();

	function _lexicalChunks(id, stamp, text, pages) {
		let cached = _chunkCache.get(id);
		let key = `${stamp}|${text.length}`;
		if (cached && cached.key === key) {
			return cached.chunks;
		}
		let chunks = Ahafrog.AI.Embeddings.chunk(text, pages)
			.map(c => (typeof c === 'string' ? { text: c, page: null } : c))
			.map(c => ({ text: c.text, page: c.page || null, terms: _terms(c.text) }));
		_chunkCache.set(id, { key, chunks });
		return chunks;
	}

	const STOPWORDS = new Set(('the a an and or of to in on for with by is are was were be been '
		+ 'this that these those it its as at from which what how why when who whom does do did '
		+ 'can could would should will about into than then there their they them we our you your '
		+ 'i me my he she his her not no but if so such also more most other some any all each '
		+ 'paper study authors author article').split(' '));

	/**
	 * Index terms: lower-cased Latin/digit words of 2+ characters that are not
	 * stopwords, and overlapping bigrams over runs of CJK characters (a single
	 * CJK character is too common to rank on, a whole run is too rare).
	 */
	function _terms(text) {
		let out = [];
		let s = String(text || '').toLowerCase();
		for (let m of s.matchAll(/[a-z0-9][a-z0-9-]+/g)) {
			if (!STOPWORDS.has(m[0])) {
				out.push(m[0]);
			}
		}
		for (let m of s.matchAll(/[㐀-鿿豈-﫿]+/g)) {
			let run = m[0];
			if (run.length === 1) {
				out.push(run);
			}
			for (let i = 0; i + 1 < run.length; i++) {
				out.push(run.slice(i, i + 2));
			}
		}
		return out;
	}
	this._terms = _terms;

	function _bm25(chunks, queryTerms) {
		const k1 = 1.2;
		const b = 0.75;
		let unique = [...new Set(queryTerms)];
		let df = new Map(unique.map(t => [t, 0]));
		let avg = 0;
		for (let c of chunks) {
			c.tf = new Map();
			for (let t of c.terms) {
				if (df.has(t)) {
					c.tf.set(t, (c.tf.get(t) || 0) + 1);
				}
			}
			for (let t of c.tf.keys()) {
				df.set(t, df.get(t) + 1);
			}
			avg += c.terms.length;
		}
		avg = avg / chunks.length || 1;
		let n = chunks.length;
		for (let c of chunks) {
			let score = 0;
			for (let [t, f] of c.tf) {
				let idf = Math.log(1 + (n - df.get(t) + 0.5) / (df.get(t) + 0.5));
				score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * c.terms.length / avg));
			}
			c.score = score;
			delete c.tf;
		}
	}

	/**
	 * Render passages as context text.
	 *
	 * One block per document with inline [page N] markers, the shape
	 * Context.build() gives full text, so the page-citation rule in the system
	 * prompt applies to a retrieved turn without a second format.
	 *
	 * @param {Object[]} passages - from retrieve()
	 * @return {String}
	 */
	this.formatPassages = function (passages) {
		let byItem = new Map();
		for (let passage of passages || []) {
			if (!byItem.has(passage.key)) {
				byItem.set(passage.key, {
					title: passage.title,
					pieces: []
				});
			}
			byItem.get(passage.key).pieces.push(passage);
		}

		let blocks = [];
		for (let [key, entry] of byItem) {
			let lines = [`## [item:${key}] ${entry.title}`, ''];
			for (let piece of entry.pieces) {
				if (piece.page) {
					lines.push(`[page ${piece.page}]`);
				}
				lines.push(piece.text, '');
			}
			blocks.push(lines.join('\n').trim());
		}
		return blocks.join('\n\n');
	};

	/**
	 * The items a scope actually means: an attachment stands in for its parent,
	 * duplicates collapse, and IDs that no longer resolve drop out.
	 */
	function _resolve(itemIDs) {
		let seen = new Set();
		let resolved = [];
		for (let item of Zotero.Items.get(itemIDs || [])) {
			let target = item.isAttachment() && item.parentItem
				? item.parentItem
				: item;
			if (!seen.has(target.id)) {
				seen.add(target.id);
				resolved.push(target);
			}
		}
		return resolved;
	}
};
