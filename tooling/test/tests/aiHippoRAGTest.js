"use strict";

describe("Ahafrog.AI.HippoRAG", function () {
	var HippoRAG;

	before(function () {
		HippoRAG = Ahafrog.AI.HippoRAG;
	});

	describe("pagerank", function () {
		it("should rank a chain by distance from the seed", function () {
			// 0 - 1 - 2 - 3
			let adjacency = [[[1, 1]], [[0, 1], [2, 1]], [[1, 1], [3, 1]], [[2, 1]]];
			let ranks = HippoRAG.pagerank(adjacency, new Map([[0, 1]]), 0.5);
			assert.isAbove(ranks[0], ranks[1]);
			assert.isAbove(ranks[1], ranks[2]);
			assert.isAbove(ranks[2], ranks[3]);
			assert.closeTo(ranks.reduce((a, b) => a + b, 0), 1, 1e-6);
		});

		it("should favour the node that connects two seeds", function () {
			// Seeds 0 and 4; node 2 is reachable from both, 5 and 6 from one
			//   5 - 0 - 2 - 4 - 6
			let edges = [[5, 0], [0, 2], [2, 4], [4, 6]];
			let adjacency = Array.from({ length: 7 }, () => []);
			for (let [a, b] of edges) {
				adjacency[a].push([b, 1]);
				adjacency[b].push([a, 1]);
			}
			let ranks = HippoRAG.pagerank(adjacency, new Map([[0, 1], [4, 1]]), 0.5);
			assert.isAbove(ranks[2], ranks[5]);
			assert.isAbove(ranks[2], ranks[6]);
		});

		it("should follow heavier edges more", function () {
			// 0 links to 1 with weight 3 and to 2 with weight 1
			let adjacency = [[[1, 3], [2, 1]], [[0, 3]], [[0, 1]]];
			let ranks = HippoRAG.pagerank(adjacency, new Map([[0, 1]]), 0.5);
			assert.isAbove(ranks[1], ranks[2]);
		});

		it("should keep the mass of a node with no edges", function () {
			let ranks = HippoRAG.pagerank([[], [[2, 1]], [[1, 1]]], new Map([[0, 1]]), 0.5);
			assert.closeTo(ranks[0], 1, 1e-6);
		});

		it("should return zeros with no seeds", function () {
			let ranks = HippoRAG.pagerank([[[1, 1]], [[0, 1]]], new Map(), 0.5);
			assert.deepEqual([...ranks], [0, 0]);
		});
	});

	describe("buildGraph", function () {
		it("should link passages, entities, triples and synonyms", function () {
			let records = [{
				itemID: 1,
				attachmentID: 10,
				chunks: [{
					text: 'Smith introduced the Foo dataset.',
					page: 3,
					vector: Float32Array.from([1, 0]),
					entities: ['Smith', 'Foo dataset'],
					triples: [['Smith', 'introduced', 'Foo dataset']]
				}]
			}, {
				itemID: 2,
				attachmentID: 20,
				chunks: [{
					text: 'Model X was evaluated on FOO.',
					page: 5,
					vector: Float32Array.from([0, 1]),
					entities: ['Model X', 'FOO'],
					triples: [['Model X', 'evaluated on', 'FOO']]
				}]
			}];
			let synonyms = new Map([
				['foo dataset', [['foo', 0.9]]],
				['foo', [['foo dataset', 0.9]]]
			]);
			let graph = HippoRAG.buildGraph(records, synonyms);

			assert.lengthOf(graph.passages, 2);
			assert.equal(graph.passages[0].page, 3);
			assert.lengthOf(graph.facts, 2);

			let node = id => graph.nodeIndex.get(id);
			let weight = (a, b) => (graph.adjacency[a].find(([j]) => j === b) || [])[1];
			// Names are matched case-insensitively
			assert.isDefined(node('e:smith'));
			assert.isUndefined(node('e:Smith'));
			// Passage to the entities it mentions
			assert.equal(weight(graph.passages[0].node, node('e:smith')), 1);
			// Subject to object, both ways
			assert.equal(weight(node('e:smith'), node('e:foo dataset')), 1);
			assert.equal(weight(node('e:foo dataset'), node('e:smith')), 1);
			// Synonymy once per pair, at its similarity
			assert.closeTo(weight(node('e:foo dataset'), node('e:foo')), 0.9, 1e-9);
			assert.equal(graph.passageCount.get(node('e:foo dataset')), 1);
		});

		it("should hang passages off the library's own hubs", function () {
			let records = [{
				itemID: 1,
				attachmentID: 10,
				chunks: [{
					text: 'Smith introduced the Foo dataset.',
					vector: Float32Array.from([1, 0]),
					entities: ['Smith'],
					triples: []
				}]
			}, {
				itemID: 2,
				attachmentID: 20,
				// Two chunks, so the hub's count is per passage and not per item
				chunks: [
					{ text: 'An unrelated method.', vector: Float32Array.from([0, 1]), entities: [], triples: [] },
					{ text: 'And its evaluation.', vector: Float32Array.from([0, 1]), entities: [], triples: [] }
				]
			}];
			// Both papers by one author; only the second is tagged
			let links = new Map([
				[1, ['a:smith, j']],
				[2, ['a:smith, j', 't:methods']]
			]);
			let graph = HippoRAG.buildGraph(records, new Map(), links);

			let node = id => graph.nodeIndex.get(id);
			let weight = (a, b) => (graph.adjacency[a].find(([j]) => j === b) || [])[1];
			let hub = node('a:smith, j');
			assert.isDefined(hub);
			// Lower than an entity's 1 -- a shared author is a weaker claim
			assert.equal(weight(graph.passages[0].node, hub), 0.5);
			assert.equal(weight(graph.passages[1].node, hub), 0.5);
			// Reached from all three passages, so retrieve()'s seed discount
			// treats it like a word that turns up everywhere
			assert.equal(graph.passageCount.get(hub), 3);
			// Nothing links the two papers' text, so the hub is the only path
			let path = graph.adjacency[graph.passages[0].node].map(([j]) => j);
			assert.include(path, hub);
			assert.notInclude(path, graph.passages[1].node);
		});

		it("should leave the graph alone without library links", function () {
			let records = [{
				itemID: 1,
				attachmentID: 10,
				chunks: [{
					text: 'Smith introduced the Foo dataset.',
					vector: Float32Array.from([1, 0]),
					entities: ['Smith'],
					triples: []
				}]
			}];
			let withOut = HippoRAG.buildGraph(records);
			let withEmpty = HippoRAG.buildGraph(records, new Map(), new Map());
			assert.equal(withOut.adjacency.length, withEmpty.adjacency.length);
			assert.equal(withOut.nodeIndex.size, withEmpty.nodeIndex.size);
		});
	});

	describe("_parseJSON", function () {
		it("should read JSON wrapped in a fence or behind reasoning", function () {
			assert.deepEqual(
				HippoRAG._parseJSON('<think>hm</think>```json\n{ "named_entities": ["A"] }\n```'),
				// eslint-disable-next-line camelcase
				{ named_entities: ['A'] }
			);
			assert.isNull(HippoRAG._parseJSON('no json here'));
		});
	});

	describe("Retrieval", function () {
		// Three papers' worth of chunks, keyed by attachment once created
		var items, attachments, chunksByAttachment;
		var stubs;

		// Hand-made vectors: one dimension per topic, so similarity is
		// predictable. The query resembles Smith's paper and nothing else
		const TOPICS = ['smith', 'foo', 'model x', 'cooking', 'bar'];
		function vectorFor(text) {
			let lower = text.toLowerCase();
			let vector = TOPICS.map(t => (lower.includes(t) ? 1 : 0));
			vector.push(0.01);
			return Float32Array.from(vector);
		}

		const PASSAGES = [
			[{ text: 'Smith introduced the Foo dataset.', page: 3 }],
			[
				{ text: 'Model X was evaluated on Foo.', page: 5 },
				{ text: 'An aside on cooking pasta.', page: 6 }
			],
			[{ text: 'Model Y was evaluated on Bar.', page: 2 }]
		];

		const TRIPLES = {
			'Smith introduced the Foo dataset.': [['Smith', 'introduced', 'Foo']],
			'Model X was evaluated on Foo.': [['Model X', 'evaluated on', 'Foo']],
			'An aside on cooking pasta.': [],
			'Model Y was evaluated on Bar.': [['Model Y', 'evaluated on', 'Bar']]
		};

		function fakeChat({ messages }) {
			let prompt = messages[0].content;
			let passage = prompt.split('# PARAGRAPH\n\n')[1];
			if (prompt.includes('Extract named entities')) {
				let triples = TRIPLES[passage.trim()] || [];
				let entities = [...new Set(triples.flatMap(([s, , o]) => [s, o]))];
				// eslint-disable-next-line camelcase
				return JSON.stringify({ named_entities: entities });
			}
			if (prompt.includes('Extract factual triples')) {
				return JSON.stringify({ triples: TRIPLES[passage.trim()] || [] });
			}
			if (prompt.includes('Select which facts')) {
				// Keep the facts about Smith or Foo
				let ids = [...prompt.matchAll(/\[(f\d+)\] (.*)/g)]
					.filter(m => /smith|foo/i.test(m[2]))
					.map(m => m[1]);
				// eslint-disable-next-line camelcase
				return JSON.stringify({ fact_ids: ids });
			}
			throw new Error('Unexpected prompt');
		}

		before(async function () {
			items = [];
			attachments = [];
			chunksByAttachment = new Map();
			for (let chunks of PASSAGES) {
				let item = await createDataObject('item');
				let attachment = await importFileAttachment('test.pdf', { parentID: item.id });
				items.push(item);
				attachments.push(attachment);
				chunksByAttachment.set(attachment.id, chunks.map(c => ({
					...c,
					vector: vectorFor(c.text)
				})));
			}
		});

		after(async function () {
			for (let item of items) {
				await item.eraseTx();
			}
		});

		beforeEach(async function () {
			// Three papers is a multi-paper scope at this setting
			Zotero.Prefs.set('ai.hipporag.enabled', true);
			Zotero.Prefs.set('ai.hipporag.stuffMaxItems', 2);
			await HippoRAG.clearStore(Zotero.Libraries.userLibraryID);
			for (let attachment of attachments) {
				await IOUtils.remove(PathUtils.join(
					Zotero.Attachments.getStorageDirectory(attachment).path,
					'.zotero-ai-hipporag'
				), { ignoreAbsent: true });
			}
			stubs = {
				config: sinon.stub(Ahafrog.AI.Provider, 'getConfig')
					.resolves({ ready: true, api: 'openai' }),
				embed: sinon.stub(Ahafrog.AI.Provider, 'embed')
					.callsFake(async texts => texts.map(vectorFor)),
				chat: sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async args => fakeChat(args)),
				ensure: sinon.stub(Ahafrog.AI.Embeddings, 'ensure')
					.callsFake(async id => ({ ok: true, chunks: chunksByAttachment.get(id) })),
				search: sinon.stub(Ahafrog.AI.Embeddings, 'search').resolves([
					{ itemID: 0, text: 'vector hit', page: 1, score: 1 }
				])
			};
			// The vector path's hit, for whichever paper the test asks about
			stubs.search.callsFake(async () => [
				{ itemID: items[0].id, text: 'vector hit', page: 1, score: 1 }
			]);
		});

		afterEach(async function () {
			for (let stub of Object.values(stubs)) {
				stub.restore();
			}
			Zotero.Prefs.clear('ai.hipporag.enabled');
			Zotero.Prefs.clear('ai.hipporag.stuffMaxItems');
			await HippoRAG.clearStore(Zotero.Libraries.userLibraryID);
		});

		it("should build the graph once and reuse the extraction", async function () {
			let sources = items.map((item, i) => ({ itemID: item.id, attachment: attachments[i] }));
			let { records, store } = await HippoRAG.ensure(sources);

			assert.lengthOf(records, 3);
			assert.deepEqual(records[1].chunks[0].triples, [['Model X', 'evaluated on', 'Foo']]);
			assert.equal(records[1].chunks[0].page, 5);
			assert.isTrue(store.entities.has('foo'));
			assert.isTrue(store.facts.has('model x\tevaluated on\tfoo'));
			// Two calls (entities, triples) per chunk
			assert.equal(stubs.chat.callCount, 8);

			let calls = stubs.chat.callCount;
			let embedCalls = stubs.embed.callCount;
			await HippoRAG.ensure(sources);
			assert.equal(stubs.chat.callCount, calls, 'extraction should come from the cache');
			assert.equal(stubs.embed.callCount, embedCalls, 'no new entities to embed');
		});

		it("should store synonymy edges above the threshold", async function () {
			// 'Foo' and 'Foo dataset' embed identically here
			let original = TRIPLES['Smith introduced the Foo dataset.'];
			TRIPLES['Smith introduced the Foo dataset.'] = [['Smith', 'introduced', 'Foo dataset']];
			try {
				let sources = items.map((item, i) => ({ itemID: item.id, attachment: attachments[i] }));
				let { store } = await HippoRAG.ensure(sources);
				let synonyms = store.synonyms.get('foo dataset') || [];
				assert.include(synonyms.map(([key]) => key), 'foo');
				// 'Bar' shares no topic with 'Foo'
				assert.notInclude(synonyms.map(([key]) => key), 'bar');
			}
			finally {
				TRIPLES['Smith introduced the Foo dataset.'] = original;
			}
		});

		it("should rank a passage linked through the graph above an unrelated one", async function () {
			let result = await Ahafrog.AI.Retrieval.retrieve(
				"Which models were tested on Smith's data?",
				items.map(item => item.id),
				{ limit: 10 }
			);
			assert.equal(result.mode, 'hipporag');
			let texts = result.passages.map(p => p.text);
			// The query resembles none of paper two's text, yet the Foo
			// fact carries the walk to it, past the cooking aside in the same
			// paper and past paper three
			let linked = texts.indexOf('Model X was evaluated on Foo.');
			assert.isAbove(linked, -1);
			assert.isBelow(linked, texts.indexOf('An aside on cooking pasta.'));
			assert.isBelow(linked, texts.indexOf('Model Y was evaluated on Bar.'));

			let passage = result.passages[linked];
			assert.equal(passage.page, 5);
			assert.equal(passage.key, items[1].key);
			assert.isTrue(result.index.has(`item:${items[1].key}#p5`));
			assert.isFalse(stubs.search.called, 'the vector path should not run');
		});

		it("should fall back to vectors with no embeddings endpoint", async function () {
			stubs.config.resolves({ ready: true, api: 'anthropic' });
			let result = await Ahafrog.AI.Retrieval.retrieve('question', items.map(item => item.id));
			assert.equal(result.mode, 'vector');
			assert.isFalse(stubs.chat.called);
		});

		it("should fall back to vectors when extraction fails", async function () {
			stubs.chat.rejects(new Error('model unavailable'));
			let result = await Ahafrog.AI.Retrieval.retrieve('question', items.map(item => item.id));
			assert.equal(result.mode, 'vector');
			assert.equal(result.passages[0].text, 'vector hit');
		});

		it("should not ensure the graph for a failing scope in a way that throws", async function () {
			stubs.chat.rejects(new Error('model unavailable'));
			await Ahafrog.AI.Retrieval.ensure(items.map(item => item.id));
		});

		it("should leave a small scope on vectors", async function () {
			Zotero.Prefs.set('ai.hipporag.stuffMaxItems', 8);
			let result = await Ahafrog.AI.Retrieval.retrieve('question', items.map(item => item.id));
			assert.equal(result.mode, 'vector');
			assert.isFalse(stubs.chat.called);
			assert.isFalse(stubs.config.called);
		});

		it("should stay off when the preference is off", async function () {
			Zotero.Prefs.set('ai.hipporag.enabled', false);
			assert.isFalse(Ahafrog.AI.Retrieval.useGraph(items.map(item => item.id)));
		});

		describe("libraryLinks", function () {
			// The scope's own metadata, restored after each case so the other
			// tests see the plain items they created
			async function setMetadata(index, { creators, tags } = {}) {
				let item = items[index];
				if (creators) {
					item.setCreators(creators.map(name => ({
						firstName: name.split(' ')[0],
						lastName: name.split(' ').slice(1).join(' '),
						creatorType: 'author'
					})));
				}
				if (tags) {
					for (let tag of tags) {
						item.addTag(tag);
					}
				}
				await item.saveTx();
			}

			afterEach(async function () {
				for (let item of items) {
					item.setCreators([]);
					item.setTags([]);
					await item.saveTx();
				}
				Zotero.Prefs.clear('ai.hipporag.libraryLinks');
			});

			it("should read authors, tags and collections out of the library", async function () {
				await setMetadata(0, { creators: ['Jane Smith'], tags: ['methods', 'only-here'] });
				await setMetadata(1, { creators: ['Jane Smith'], tags: ['methods'] });
				let collection = await createDataObject('collection');
				await Zotero.DB.executeTransaction(async function () {
					collection.addItem(items[1].id);
					collection.addItem(items[2].id);
					await collection.save();
				});

				let sources = items.map((item, i) => ({ itemID: item.id, attachment: attachments[i] }));
				let links = await Ahafrog.AI.HippoRAG.libraryLinks(sources);

				// Shared author reaches both papers
				assert.include(links.get(items[0].id), 'a:smith, j');
				assert.include(links.get(items[1].id), 'a:smith, j');
				// Shared tag, lowercased
				assert.include(links.get(items[0].id), 't:methods');
				assert.include(links.get(items[1].id), 't:methods');
				// A hub reached from one item only connects nothing, so it is
				// dropped rather than left to take a share of the outflow
				assert.notInclude(links.get(items[0].id) || [], 't:only-here');
				// Shared collection
				assert.include(links.get(items[1].id), 'c:' + collection.id);
				assert.include(links.get(items[2].id), 'c:' + collection.id);

				await collection.eraseTx();
			});

			it("should link items the user marked as related", async function () {
				// relatedItems hands back item keys, not URIs -- looking them
				// up the wrong way produced no edges and no error
				await Zotero.DB.executeTransaction(async function () {
					items[0].addRelatedItem(items[2]);
					await items[0].save();
					items[2].addRelatedItem(items[0]);
					await items[2].save();
				});
				try {
					let sources = items.map((item, i) => ({ itemID: item.id, attachment: attachments[i] }));
					let links = await Ahafrog.AI.HippoRAG.libraryLinks(sources);
					let hub = 'x:' + Math.min(items[0].id, items[2].id)
						+ '-' + Math.max(items[0].id, items[2].id);
					assert.include(links.get(items[0].id), hub);
					assert.include(links.get(items[2].id), hub);
					// The paper in the middle is related to neither
					assert.notInclude(links.get(items[1].id) || [], hub);
				}
				finally {
					await Zotero.DB.executeTransaction(async function () {
						items[0].removeRelatedItem(items[2]);
						await items[0].save();
						items[2].removeRelatedItem(items[0]);
						await items[2].save();
					});
				}
			});

			it("should return nothing when the preference is off", async function () {
				await setMetadata(0, { creators: ['Jane Smith'] });
				await setMetadata(1, { creators: ['Jane Smith'] });
				Zotero.Prefs.set('ai.hipporag.libraryLinks', false);
				let sources = items.map((item, i) => ({ itemID: item.id, attachment: attachments[i] }));
				let links = await Ahafrog.AI.HippoRAG.libraryLinks(sources);
				assert.equal(links.size, 0);
			});
		});
	});
});
