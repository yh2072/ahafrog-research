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
 * HippoRAG: passage retrieval over a knowledge graph, for multi-paper scopes.
 *
 * Vector search ranks each chunk against the question on its own, so a
 * question whose answer is spread over papers -- "which of these methods were
 * evaluated on the dataset Smith introduced?" -- finds the chunks that look
 * like the question and misses the ones that are only connected to them. The
 * HippoRAG approach (Gutiérrez et al., 2024) adds the connections:
 *
 * - Offline, an LLM reads every chunk once (named entities, then triples).
 *   Entities become graph nodes, chunks become passage nodes, triples link
 *   entities to each other, and entities whose embeddings are close enough
 *   are linked as synonyms, so "BERT" in one paper meets "BERT-base" in the
 *   next.
 * - Online, the question is matched to the closest facts, an LLM keeps the
 *   ones that actually bear on it, and personalized PageRank spreads from
 *   those facts' entities (and, weakly, from the passages the question
 *   resembles) through the graph. Passages are ranked by where the walk
 *   settles.
 *
 * Chunks are Ahafrog.AI.Embeddings' own chunks, read from its index, so a
 * graph passage is the same text, with the same page, as a vector hit, and
 * the passage vectors come for free.
 *
 * Storage follows Embeddings: what is per-document (the extraction) lives in
 * a cache file beside the attachment, keyed by a hash of the chunk text, so
 * only changed documents are read again. What is shared across documents
 * (entity and fact vectors, synonymy edges) lives in one file per library in
 * the data directory. The graph itself is assembled per question from those,
 * for the scope at hand; that is a few thousand nodes and costs nothing next
 * to the model calls.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.HippoRAG = new function () {
	const EXTRACTION_FILE_NAME = '.zotero-ai-hipporag';
	const EXTRACTION_VERSION = 1;
	const STORE_VERSION = 1;

	// Extraction calls in flight per document. Two calls per chunk over a
	// whole scope is the expensive part; this keeps it bounded without making
	// it serial
	const EXTRACT_CONCURRENCY = 4;
	const EMBED_BATCH = 64;

	// HippoRAG 2's weighting: passages the question resembles are seeds too,
	// but a small fraction of an entity seed, so the graph rather than plain
	// similarity decides the order
	const PASSAGE_SEED_WEIGHT = 0.05;

	const PPR_MAX_ITERATIONS = 100;
	const PPR_TOLERANCE = 1e-8;

	// The library's own edges, relative to an extracted entity's 1. Lower
	// because they are a weaker claim: two papers by one author are related in
	// a way that may or may not bear on the question, while a shared entity was
	// read out of both passages. It is a ratio rather than an absolute --
	// pagerank() divides a node's rank by its weighted degree, so this decides
	// how much of a passage's outflow goes to the library hubs instead of to
	// its entities, and the hubs' own fan-out dilutes itself
	const LIBRARY_LINK_WEIGHT = 0.5;

	// Per-attachment extraction in progress, shared by concurrent callers
	// (Ask runs its searches in parallel)
	var _extracting = new Map();
	// libraryID -> store promise, and the queue that serializes its updates
	var _stores = new Map();
	var _storeQueues = new Map();

	/**
	 * Whether a scope of this many papers should go through the graph.
	 *
	 * @param {Integer} itemCount - regular items in the scope
	 * @return {Boolean}
	 */
	this.appliesTo = function (itemCount) {
		if (!Zotero.Prefs.get('ai.hipporag.enabled')) {
			return false;
		}
		let max = Zotero.Prefs.get('ai.hipporag.stuffMaxItems');
		return itemCount > (Number.isInteger(max) ? max : 8);
	};

	/**
	 * Both halves need vectors, and Anthropic has no embeddings endpoint.
	 *
	 * @return {Promise<Boolean>}
	 */
	this.canRun = async function () {
		let config = await Ahafrog.AI.Provider.getConfig();
		return !!config.ready && config.api !== 'anthropic';
	};

	/**
	 * The library's own graph, as hub nodes per item.
	 *
	 * The expensive half of HippoRAG is asking an LLM to read every chunk and
	 * name the entities and relations in it. A Zotero library already holds a
	 * graph of exactly that shape, written by hand and free to read: who wrote
	 * what, what is filed together, what is tagged alike, what the user marked
	 * as related. Those are the connections a researcher actually follows when
	 * they think "the other paper by her", and they are more reliable than
	 * anything open information extraction infers from prose.
	 *
	 * Returned as hub keys rather than item pairs on purpose. A tag on 200
	 * items would be 19,900 passage-to-passage edges; one hub node is 200, and
	 * pagerank() already divides by weighted degree, so a broad tag dilutes
	 * itself instead of flooding the walk.
	 *
	 * Nothing here calls out, and nothing here needs the LLM.
	 *
	 * @param {Object[]} sources - [{ itemID, attachment }], as ensure() takes
	 * @return {Promise<Map>} itemID -> [hubKey, ...]
	 */
	this.libraryLinks = async function (sources) {
		let links = new Map();
		if (!Zotero.Prefs.get('ai.hipporag.libraryLinks')) {
			return links;
		}
		let itemIDs = [...new Set(sources.map(s => s.itemID))];
		let items = await Zotero.Items.getAsync(itemIDs);
		// getAsync() brings primary data only, and relatedItems asserts that
		// 'relations' is loaded rather than loading it, so without this the
		// first item with a relation throws
		await Zotero.Items.loadDataTypes(items);
		// key -> itemID: relatedItems hands back item keys, not URIs
		let byKey = new Map(items.map(item => [item.key, item.id]));

		for (let item of items) {
			let keys = new Set();
			// Surname plus first initial, the way a citation style matches
			// people. It conflates two authors who share both -- a cost
			// accepted because the alternative, exact full names, misses the
			// far more common case of the same person recorded as "J. Smith"
			// in one record and "Jane Smith" in another. An institutional
			// author has no given name and keeps the surname field alone
			for (let creator of item.getCreators()) {
				let initial = (creator.firstName || '').trim().slice(0, 1);
				let name = _key(creator.lastName
					? creator.lastName + (initial ? ', ' + initial : '')
					: creator.firstName);
				if (name) {
					keys.add('a:' + name);
				}
			}
			for (let tag of item.getTags()) {
				let name = _key(tag.tag);
				if (name) {
					keys.add('t:' + name);
				}
			}
			for (let collectionID of item.getCollections()) {
				keys.add('c:' + collectionID);
			}
			// Related items, but only inside the scope: a relation to a paper
			// that is not being searched has no passages to reach, so its hub
			// would be a dead end that still takes a share of the outflow
			for (let otherKey of item.relatedItems || []) {
				let otherID = byKey.get(otherKey);
				if (otherID !== undefined && otherID !== item.id) {
					keys.add('x:' + Math.min(item.id, otherID) + '-' + Math.max(item.id, otherID));
				}
			}
			if (keys.size) {
				links.set(item.id, [...keys]);
			}
		}
		// A hub reached from one item only connects nothing -- it would take a
		// share of that passage's outflow and hand it back. Drop them, which
		// also means a private tag or a one-item collection costs nothing
		let seen = new Map();
		for (let keys of links.values()) {
			for (let key of keys) {
				seen.set(key, (seen.get(key) || 0) + 1);
			}
		}
		for (let [itemID, keys] of links) {
			let kept = keys.filter(key => seen.get(key) > 1);
			if (kept.length) {
				links.set(itemID, kept);
			}
			else {
				links.delete(itemID);
			}
		}
		return links;
	};

	/**
	 * Build or refresh the graph data behind a set of documents.
	 *
	 * @param {Object[]} sources - [{ itemID, attachment }], the regular item and
	 *     the attachment its text comes from
	 * @param {Object} [options]
	 * @param {AbortSignal} [options.signal]
	 * @return {Promise<Object>} { records, store } -- records are
	 *     [{ itemID, attachmentID, chunks: [{ text, page, vector, entities,
	 *     triples }] }]
	 */
	this.ensure = async function (sources, { signal } = {}) {
		let records = [];
		for (let source of sources) {
			_throwIfAborted(signal);
			let record = await _extractOnce(source, signal);
			if (record) {
				records.push(record);
			}
		}
		let libraryID = sources.length
			? sources[0].attachment.libraryID
			: Zotero.Libraries.userLibraryID;
		let store = await _updateStore(libraryID, records, signal);
		return { records, store };
	};

	/**
	 * Rank a scope's passages for a question.
	 *
	 * @param {String} query
	 * @param {Object[]} sources - as for ensure()
	 * @param {Object} [options]
	 * @param {Integer} [options.limit]
	 * @param {AbortSignal} [options.signal]
	 * @return {Promise<Object[]|null>} [{ itemID, text, page, score }] best
	 *     first, or null when the scope has no extracted facts to walk from
	 */
	this.retrieve = async function (query, sources, { limit = 12, signal } = {}) {
		let { records, store } = await this.ensure(sources, { signal });
		let links = await this.libraryLinks(sources);
		let graph = this.buildGraph(records, store.synonyms, links);
		if (!graph.facts.length || !graph.passages.length) {
			return null;
		}

		let [queryVector] = await Ahafrog.AI.Provider.embed([query], { signal });
		queryVector = _normalize(queryVector);

		// Query to facts: the closest linkingTopK by embedding
		let topK = Zotero.Prefs.get('ai.hipporag.linkingTopK') || 30;
		let linked = [];
		for (let fact of graph.facts) {
			let vector = store.facts.get(fact.key);
			if (vector) {
				linked.push({ ...fact, score: _dot(queryVector, vector) });
			}
		}
		linked.sort((a, b) => b.score - a.score);
		linked = linked.slice(0, topK);

		let kept = await _rerank(query, linked, signal);

		// Entity seeds, each divided by how many passages mention the entity:
		// a fact about "neural network" should not pull in every chunk of
		// every paper the way a fact about one named dataset does
		let seeds = new Map();
		for (let fact of kept) {
			for (let entity of [fact.subject, fact.object]) {
				let node = graph.nodeIndex.get('e:' + entity);
				if (node === undefined) {
					continue;
				}
				let weight = Math.max(fact.score, 0) / (graph.passageCount.get(node) || 1);
				seeds.set(node, (seeds.get(node) || 0) + weight);
			}
		}

		// Passage seeds from plain similarity, min-max scaled. When no fact
		// survived the filter they are the only seeds, and the walk degrades to
		// dense retrieval smoothed over the graph rather than to nothing
		let dense = graph.passages.map(p => _dot(queryVector, p.vector));
		let lo = Math.min(...dense);
		let hi = Math.max(...dense);
		let passageWeight = seeds.size ? PASSAGE_SEED_WEIGHT : 1;
		graph.passages.forEach((p, i) => {
			let scaled = hi > lo ? (dense[i] - lo) / (hi - lo) : 1;
			if (scaled > 0) {
				seeds.set(p.node, (seeds.get(p.node) || 0) + scaled * passageWeight);
			}
		});

		let damping = (Zotero.Prefs.get('ai.hipporag.damping') ?? 50) / 100;
		let ranks = this.pagerank(graph.adjacency, seeds, damping);

		return graph.passages
			.map(p => ({ itemID: p.itemID, text: p.text, page: p.page, score: ranks[p.node] }))
			.sort((a, b) => b.score - a.score)
			.slice(0, limit);
	};

	/**
	 * Assemble the graph for a scope.
	 *
	 * Nodes are entities ('e:' + normalized name) and passages (one per
	 * chunk). Edges are undirected and weighted: passage-entity for every
	 * entity a chunk mentions, subject-object for every triple, and the
	 * library's synonymy edges between entities that are both in the scope.
	 *
	 * @param {Object[]} records - from ensure()
	 * @param {Map} [synonyms] - entity key -> [[otherKey, similarity]]
	 * @param {Map} [links] - itemID -> [hubKey, ...], from libraryLinks().
	 *     Passed in rather than read here so this stays synchronous and pure,
	 *     the same reason synonyms are
	 * @return {Object} { adjacency, nodeIndex, passages, facts, passageCount }
	 *     -- adjacency[i] is [[j, weight]]
	 */
	this.buildGraph = function (records, synonyms = new Map(), links = new Map()) {
		let nodeIndex = new Map();
		let edges = [];
		let node = (id) => {
			if (!nodeIndex.has(id)) {
				nodeIndex.set(id, edges.length);
				edges.push(new Map());
			}
			return nodeIndex.get(id);
		};
		let link = (a, b, weight) => {
			if (a === b) {
				return;
			}
			edges[a].set(b, (edges[a].get(b) || 0) + weight);
			edges[b].set(a, (edges[b].get(a) || 0) + weight);
		};

		let passages = [];
		let facts = new Map();
		let passageCount = new Map();
		for (let record of records) {
			record.chunks.forEach((chunk, i) => {
				let p = node(`p:${record.attachmentID}:${i}`);
				passages.push({
					node: p,
					itemID: record.itemID,
					text: chunk.text,
					page: chunk.page || null,
					vector: chunk.vector
				});

				let mentioned = new Set((chunk.entities || []).map(_key).filter(Boolean));
				for (let [s, r, o] of chunk.triples || []) {
					let subject = _key(s);
					let object = _key(o);
					if (!subject || !object) {
						continue;
					}
					mentioned.add(subject);
					mentioned.add(object);
					link(node('e:' + subject), node('e:' + object), 1);
					let key = _factKey(s, r, o);
					if (!facts.has(key)) {
						facts.set(key, { key, subject, object, text: _factText(s, r, o) });
					}
				}
				for (let entity of mentioned) {
					let e = node('e:' + entity);
					link(p, e, 1);
					passageCount.set(e, (passageCount.get(e) || 0) + 1);
				}

				// The library's own edges: every passage of an item hangs off
				// the same hubs, so a walk that reaches one paper's passage can
				// arrive at another paper by the same author or in the same
				// collection without an LLM having said they are related.
				// Counted in passageCount like an entity, so retrieve()'s
				// seed discount treats a broad hub the same way it treats a
				// word that turns up everywhere
				for (let key of links.get(record.itemID) || []) {
					let h = node(key);
					link(p, h, LIBRARY_LINK_WEIGHT);
					passageCount.set(h, (passageCount.get(h) || 0) + 1);
				}
			});
		}

		for (let [id, e] of nodeIndex) {
			if (!id.startsWith('e:')) {
				continue;
			}
			for (let [other, similarity] of synonyms.get(id.slice(2)) || []) {
				let o = nodeIndex.get('e:' + other);
				// Each pair is stored from both ends; link it from the lower one
				if (o !== undefined && e < o) {
					link(e, o, similarity);
				}
			}
		}

		return {
			adjacency: edges.map(m => [...m]),
			nodeIndex,
			passages,
			facts: [...facts.values()],
			passageCount
		};
	};

	/**
	 * Personalized PageRank by power iteration.
	 *
	 * A walker starts on a seed (picked in proportion to its weight), and at
	 * each step either follows an edge, in proportion to its weight, with
	 * probability `damping`, or jumps back to a seed. A node with no edges
	 * sends its mass back to the seeds, so none leaks out.
	 *
	 * @param {Array[]} adjacency - adjacency[i] is [[j, weight]]
	 * @param {Map} seeds - node -> weight (need not sum to 1)
	 * @param {Number} damping - probability of following an edge, 0..1
	 * @return {Float64Array} stationary probability per node
	 */
	this.pagerank = function (adjacency, seeds, damping) {
		let n = adjacency.length;
		let reset = new Float64Array(n);
		let total = 0;
		for (let [i, weight] of seeds) {
			if (weight > 0) {
				reset[i] += weight;
				total += weight;
			}
		}
		if (!total) {
			return reset;
		}
		for (let i = 0; i < n; i++) {
			reset[i] /= total;
		}
		let degree = adjacency.map(list => list.reduce((sum, [, w]) => sum + w, 0));

		let rank = Float64Array.from(reset);
		for (let iteration = 0; iteration < PPR_MAX_ITERATIONS; iteration++) {
			let next = new Float64Array(n);
			let stranded = 0;
			for (let i = 0; i < n; i++) {
				if (!degree[i]) {
					stranded += rank[i];
					continue;
				}
				let share = damping * rank[i] / degree[i];
				for (let [j, w] of adjacency[i]) {
					next[j] += share * w;
				}
			}
			let restart = (1 - damping) + damping * stranded;
			let change = 0;
			for (let i = 0; i < n; i++) {
				next[i] += restart * reset[i];
				change += Math.abs(next[i] - rank[i]);
			}
			rank = next;
			if (change < PPR_TOLERANCE) {
				break;
			}
		}
		return rank;
	};

	/**
	 * Forget a library's shared vectors and synonymy edges (they rebuild from
	 * the per-document extractions on the next ensure()).
	 *
	 * @param {Integer} libraryID
	 */
	this.clearStore = async function (libraryID) {
		_stores.delete(libraryID);
		await IOUtils.remove(_storePath(libraryID), { ignoreAbsent: true });
	};

	// -- Offline: extraction ------------------------------------------------

	function _extractOnce(source, signal) {
		let id = source.attachment.id;
		if (_extracting.has(id)) {
			return _extracting.get(id);
		}
		let promise = _extract(source, signal)
			.finally(() => _extracting.delete(id));
		_extracting.set(id, promise);
		return promise;
	}

	/**
	 * Read one document: entities and triples per chunk, reusing every chunk
	 * whose text the cache has already seen.
	 */
	async function _extract({ itemID, attachment }, signal) {
		let embedded = await Ahafrog.AI.Embeddings.ensure(attachment.id, { signal });
		if (!embedded.ok || !embedded.chunks.length) {
			return null;
		}
		let chunks = embedded.chunks;
		let sourceHash = _hash(chunks.map(c => c.text).join('\n'));

		let cached = await _readExtraction(attachment);
		let known = new Map();
		if (cached) {
			if (cached.sourceHash === sourceHash) {
				return _record(itemID, attachment, chunks, cached.chunks);
			}
			// The document changed: a re-extracted PDF usually keeps most of
			// its chunks, and those need not be read again
			for (let c of cached.chunks) {
				known.set(c.text, c);
			}
		}

		let extracted = await _mapLimit(chunks, EXTRACT_CONCURRENCY, async (chunk) => {
			let hit = known.get(chunk.text);
			if (hit) {
				return hit;
			}
			_throwIfAborted(signal);
			return { text: chunk.text, ...await _openIE(chunk.text, signal) };
		});
		await _writeExtraction(attachment, { sourceHash, chunks: extracted });
		return _record(itemID, attachment, chunks, extracted);
	}

	function _record(itemID, attachment, chunks, extracted) {
		return {
			itemID,
			attachmentID: attachment.id,
			chunks: chunks.map((c, i) => ({
				text: c.text,
				page: c.page || null,
				vector: c.vector,
				entities: extracted[i]?.entities || [],
				triples: extracted[i]?.triples || []
			}))
		};
	}

	/**
	 * OpenIE for one chunk, in HippoRAG's two steps: named entities first,
	 * then triples with those entities offered as anchors.
	 *
	 * A reply that is not JSON yields nothing for the chunk rather than an
	 * error: one unreadable chunk should not cost the whole document, and the
	 * passage node stays in the graph regardless.
	 */
	async function _openIE(text, signal) {
		let ner = await _askJSON(Ahafrog.AI.Prompts.hipporagNER(text), signal);
		let entities = Array.isArray(ner?.named_entities)
			? [...new Set(ner.named_entities
				.filter(e => typeof e === 'string' && e.trim())
				.map(e => e.trim()))]
			: [];
		let parsed = await _askJSON(Ahafrog.AI.Prompts.hipporagTriples(text, entities), signal);
		let triples = (Array.isArray(parsed?.triples) ? parsed.triples : [])
			.filter(t => Array.isArray(t) && t.length === 3
				&& t.every(part => typeof part === 'string' && part.trim()))
			.map(t => t.map(part => part.trim()));
		return { entities, triples };
	}

	async function _askJSON(prompt, signal) {
		let raw = await Ahafrog.AI.Provider.chat({
			messages: [{ role: 'user', content: prompt }],
			// Thousands of short structured calls: the fast model when there
			// is one
			model: Zotero.Prefs.get('ai.fastModel') || undefined,
			maxTokens: 2048,
			temperature: 0,
			signal
		});
		return _parseJSON(raw);
	}
	this._parseJSON = _parseJSON;

	function _parseJSON(raw) {
		let text = String(raw || '')
			.replace(/<think>[\s\S]*?<\/think>/gi, '')
			.replace(/<think>[\s\S]*$/i, '');
		let start = text.indexOf('{');
		let end = text.lastIndexOf('}');
		if (start === -1 || end <= start) {
			return null;
		}
		try {
			return JSON.parse(text.slice(start, end + 1));
		}
		catch {
			return null;
		}
	}

	// -- Offline: the library store -----------------------------------------

	/**
	 * Add vectors for the entities and facts these records introduce, and
	 * synonymy edges from each new entity to every entity already known.
	 *
	 * Incremental by construction: a library that gains one paper embeds and
	 * compares only that paper's new entities. Changing the embedding model
	 * or the threshold starts the store over, since every vector or every
	 * edge would be wrong.
	 */
	function _updateStore(libraryID, records, signal) {
		let previous = _storeQueues.get(libraryID) || Promise.resolve();
		let next = previous.catch(() => {}).then(async () => {
			let store = await _loadStore(libraryID);
			let model = Ahafrog.AI.Provider.embeddingModel();
			let threshold = (Zotero.Prefs.get('ai.hipporag.synonymyThreshold') ?? 80) / 100;
			if (store.model !== model || store.threshold !== threshold) {
				store = _emptyStore(model, threshold);
			}

			let newEntities = new Set();
			let newFacts = new Map();
			for (let record of records) {
				for (let chunk of record.chunks) {
					for (let name of chunk.entities) {
						let key = _key(name);
						if (key && !store.entities.has(key)) {
							newEntities.add(key);
						}
					}
					for (let [s, r, o] of chunk.triples) {
						for (let part of [s, o]) {
							let key = _key(part);
							if (key && !store.entities.has(key)) {
								newEntities.add(key);
							}
						}
						let key = _factKey(s, r, o);
						if (!store.facts.has(key)) {
							newFacts.set(key, _factText(s, r, o));
						}
					}
				}
			}
			if (!newEntities.size && !newFacts.size) {
				return store;
			}

			let entityKeys = [...newEntities];
			let entityVectors = await _embedAll(entityKeys, signal);
			let factKeys = [...newFacts.keys()];
			let factVectors = await _embedAll(factKeys.map(k => newFacts.get(k)), signal);

			// Compare each new entity with everything known so far, the new
			// ones included, so the comparison is done once per pair
			let known = [...store.entities];
			for (let i = 0; i < entityKeys.length; i++) {
				let key = entityKeys[i];
				let vector = entityVectors[i];
				for (let [other, otherVector] of known) {
					let similarity = _dot(vector, otherVector);
					if (similarity >= threshold) {
						_addSynonym(store, key, other, similarity);
						_addSynonym(store, other, key, similarity);
					}
				}
				store.entities.set(key, vector);
				known.push([key, vector]);
				// Quadratic in the library's entity count; let the UI breathe
				if (i % 200 === 199) {
					_throwIfAborted(signal);
					await Zotero.Promise.delay(0);
				}
			}
			factKeys.forEach((key, i) => store.facts.set(key, factVectors[i]));

			await _saveStore(libraryID, store);
			return store;
		});
		_storeQueues.set(libraryID, next);
		return next;
	}

	function _addSynonym(store, from, to, similarity) {
		if (!store.synonyms.has(from)) {
			store.synonyms.set(from, []);
		}
		store.synonyms.get(from).push([to, similarity]);
	}

	async function _embedAll(texts, signal) {
		let out = [];
		for (let i = 0; i < texts.length; i += EMBED_BATCH) {
			let batch = await Ahafrog.AI.Provider.embed(texts.slice(i, i + EMBED_BATCH), { signal });
			out.push(...batch.map(_normalize));
		}
		return out;
	}

	function _emptyStore(model, threshold) {
		return {
			model,
			threshold,
			entities: new Map(),
			facts: new Map(),
			synonyms: new Map()
		};
	}

	function _storePath(libraryID) {
		return PathUtils.join(Zotero.DataDirectory.dir, 'ai', `hipporag-${libraryID}.json`);
	}

	function _loadStore(libraryID) {
		if (!_stores.has(libraryID)) {
			_stores.set(libraryID, _readStore(libraryID));
		}
		return _stores.get(libraryID);
	}

	async function _readStore(libraryID) {
		let empty = _emptyStore(null, null);
		let json;
		try {
			json = await IOUtils.readJSON(_storePath(libraryID));
		}
		catch (e) {
			if (e.name !== 'NotFoundError') {
				Zotero.debug('AI: HippoRAG store unreadable; it will be rebuilt', 2);
				Zotero.logError(e);
			}
			return empty;
		}
		if (json?.version !== STORE_VERSION) {
			return empty;
		}
		return {
			model: json.model,
			threshold: json.threshold,
			entities: new Map(json.entities.map(([k, v]) => [k, _decodeVector(v)])),
			facts: new Map(json.facts.map(([k, v]) => [k, _decodeVector(v)])),
			synonyms: new Map(json.synonyms)
		};
	}

	async function _saveStore(libraryID, store) {
		_stores.set(libraryID, Promise.resolve(store));
		let path = _storePath(libraryID);
		await Zotero.File.createDirectoryIfMissingAsync(PathUtils.parent(path));
		await IOUtils.writeJSON(path, {
			version: STORE_VERSION,
			model: store.model,
			threshold: store.threshold,
			entities: [...store.entities].map(([k, v]) => [k, _encodeVector(v)]),
			facts: [...store.facts].map(([k, v]) => [k, _encodeVector(v)]),
			synonyms: [...store.synonyms]
		}, { tmpPath: `${path}.tmp` });
	}

	/**
	 * Vectors as base64 of little-endian float32: a quarter the size of the
	 * same numbers as JSON decimals, and read back exactly. Little-endian
	 * explicitly, for the reason Embeddings gives.
	 */
	function _encodeVector(vector) {
		let bytes = new Uint8Array(vector.length * 4);
		let view = new DataView(bytes.buffer);
		for (let i = 0; i < vector.length; i++) {
			view.setFloat32(i * 4, vector[i], true);
		}
		let binary = '';
		for (let i = 0; i < bytes.length; i++) {
			binary += String.fromCharCode(bytes[i]);
		}
		return btoa(binary);
	}

	function _decodeVector(encoded) {
		let binary = atob(encoded);
		let view = new DataView(new ArrayBuffer(binary.length));
		for (let i = 0; i < binary.length; i++) {
			view.setUint8(i, binary.charCodeAt(i));
		}
		let vector = new Float32Array(binary.length / 4);
		for (let i = 0; i < vector.length; i++) {
			vector[i] = view.getFloat32(i * 4, true);
		}
		return vector;
	}

	function _extractionPath(attachment) {
		return PathUtils.join(
			Zotero.Attachments.getStorageDirectory(attachment).path,
			EXTRACTION_FILE_NAME
		);
	}

	async function _readExtraction(attachment) {
		try {
			let json = await IOUtils.readJSON(_extractionPath(attachment));
			return json?.version === EXTRACTION_VERSION && Array.isArray(json.chunks)
				? json
				: null;
		}
		catch (e) {
			if (e.name !== 'NotFoundError') {
				Zotero.logError(e);
			}
			return null;
		}
	}

	async function _writeExtraction(attachment, { sourceHash, chunks }) {
		let path = _extractionPath(attachment);
		await Zotero.File.createDirectoryIfMissingAsync(PathUtils.parent(path));
		await IOUtils.writeJSON(path, {
			version: EXTRACTION_VERSION,
			sourceHash,
			chunks: chunks.map(c => ({ text: c.text, entities: c.entities, triples: c.triples }))
		}, { tmpPath: `${path}.tmp` });
	}

	// -- Online -------------------------------------------------------------

	/**
	 * Keep the linked facts that bear on the question (HippoRAG 2's
	 * recognition-memory filter). An unreadable reply keeps them all: the
	 * filter sharpens the seeds, and without it the walk still works from
	 * the similarity ranking.
	 */
	async function _rerank(query, facts, signal) {
		if (!facts.length) {
			return [];
		}
		let catalog = facts.map((f, i) => ({ id: `f${i}`, text: f.text }));
		let parsed = await _askJSON(Ahafrog.AI.Prompts.hipporagRerank(query, catalog), signal);
		if (!Array.isArray(parsed?.fact_ids)) {
			return facts;
		}
		let wanted = new Set(parsed.fact_ids.map(String));
		return facts.filter((f, i) => wanted.has(`f${i}`));
	}

	// -- Helpers -------------------------------------------------------------

	function _key(name) {
		return String(name || '')
			.toLowerCase()
			.replace(/\s+/g, ' ')
			.trim();
	}

	function _factKey(s, r, o) {
		return [s, r, o].map(_key).join('\t');
	}

	function _factText(s, r, o) {
		return `(${s}, ${r}, ${o})`;
	}

	function _normalize(vector) {
		let sum = 0;
		for (let value of vector) {
			sum += value * value;
		}
		let length = Math.sqrt(sum) || 1;
		let out = new Float32Array(vector.length);
		for (let i = 0; i < vector.length; i++) {
			out[i] = vector[i] / length;
		}
		return out;
	}

	function _dot(a, b) {
		if (!a || !b || a.length !== b.length) {
			return -1;
		}
		let sum = 0;
		for (let i = 0; i < a.length; i++) {
			sum += a[i] * b[i];
		}
		return sum;
	}

	// FNV-1a, as in Embeddings: it decides whether to read a document again,
	// not whether to trust it
	function _hash(text) {
		let hash = 0x811c9dc5;
		for (let i = 0; i < text.length; i++) {
			hash ^= text.charCodeAt(i);
			hash = Math.imul(hash, 0x01000193);
		}
		return (hash >>> 0).toString(16) + ':' + text.length;
	}

	async function _mapLimit(list, limit, fn) {
		let out = new Array(list.length);
		let next = 0;
		let worker = async () => {
			while (next < list.length) {
				let i = next++;
				out[i] = await fn(list[i], i);
			}
		};
		await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
		return out;
	}

	function _throwIfAborted(signal) {
		if (signal?.aborted) {
			throw new DOMException('Aborted', 'AbortError');
		}
	}
};
