"use strict";

describe("Ahafrog.AI hybrid retrieval", function () {
	let Retrieval = () => Ahafrog.AI.Retrieval;

	// A paper-sized text of distinct paragraphs, with one sentence worth
	// finding a long way in
	const NEEDLE = 'SipIt reconstructs the exact input from hidden activations.';
	function paperText(paragraphs = 60, needleAt = 41) {
		let out = [];
		for (let n = 0; n < paragraphs; n++) {
			let body = `Section ${n} studies topic${n} with method${n}. `.repeat(22);
			out.push(n === needleAt ? NEEDLE + ' ' + body : body);
		}
		return out.join('\n\n');
	}

	function fakeChunks(n) {
		return Array.from({ length: n }, (_, i) => ({
			doc: {}, i, text: `chunk ${i}`, page: null, terms: [`word${i}`]
		}));
	}

	describe("_spreadOrder()", function () {
		it("is a permutation that starts at the beginning", function () {
			let order = Retrieval()._spreadOrder(40);
			assert.equal(order[0], 0);
			assert.sameMembers(order, Array.from({ length: 40 }, (_, i) => i));
		});

		it("covers the whole range in any prefix, not just its start", function () {
			let n = 60;
			let prefix = Retrieval()._spreadOrder(n).slice(0, 8).sort((a, b) => a - b);
			assert.isAtLeast(prefix[prefix.length - 1], n * 0.7, 'reaches the back of the document');
			let gaps = prefix.slice(1).map((v, i) => v - prefix[i]);
			assert.isBelow(Math.max(...gaps), n * 0.35, 'no stretch of the document is skipped');
		});

		it("handles one chunk and none", function () {
			assert.deepEqual(Retrieval()._spreadOrder(1), [0]);
			assert.deepEqual(Retrieval()._spreadOrder(0), []);
		});
	});

	describe("_rank()", function () {
		it("spreads over the document when the question matches nothing", function () {
			// The bug: a Chinese question over an English paper scored every chunk
			// zero, and ties went to document order -- the first few chunks, always
			let all = fakeChunks(60);
			let doc = all[0].doc;
			all.forEach(c => (c.doc = doc));
			Retrieval()._rank(all, Retrieval()._terms('这篇论文的主要贡献是什么'), null);

			assert.isTrue(all.every(c => c.score === 0), 'nothing to rank on');
			let picked = all.slice().sort((a, b) => (b.score - a.score) || (a.spread - b.spread))
				.slice(0, 8).map(c => c.i);
			assert.isAtLeast(Math.max(...picked), 40, 'a chunk from the back of the paper is chosen');
			assert.isAbove(picked.filter(i => i >= 20).length, 3, 'not only the opening');
		});

		it("lets vectors decide when keywords cannot", function () {
			let all = fakeChunks(30);
			let doc = all[0].doc;
			all.forEach(c => (c.doc = doc));
			let vectors = new Map(all.map(c => [c, c.i === 17 ? 0.9 : 0.1]));
			Retrieval()._rank(all, Retrieval()._terms('这篇论文的主要贡献是什么'), vectors);
			let best = all.slice().sort((a, b) => b.score - a.score)[0];
			assert.equal(best.i, 17);
		});

		it("keeps an exact keyword hit alongside the vector's favourite", function () {
			let all = fakeChunks(30);
			let doc = all[0].doc;
			all.forEach(c => (c.doc = doc));
			all[22].terms = ['sipit', 'sipit'];
			// The vector prefers chunk 5; only chunk 22 has the word asked about
			let vectors = new Map(all.map(c => [c, c.i === 5 ? 0.9 : 0.1]));
			Retrieval()._rank(all, ['sipit'], vectors);
			let top2 = all.slice().sort((a, b) => b.score - a.score).slice(0, 2).map(c => c.i);
			assert.sameMembers(top2, [5, 22]);
		});

		it("uses keywords alone when there are no vectors", function () {
			let all = fakeChunks(10);
			let doc = all[0].doc;
			all.forEach(c => (c.doc = doc));
			all[7].terms = ['needle'];
			Retrieval()._rank(all, ['needle'], null);
			let best = all.slice().sort((a, b) => b.score - a.score)[0];
			assert.equal(best.i, 7);
		});
	});

	describe("retrieveLexical()", function () {
		let item, attachment, stubs;
		let text = paperText();

		beforeEach(async function () {
			Retrieval()._resetVectorBackoff();
			item = await createDataObject('item', { title: 'Injective LMs' });
			attachment = await importFileAttachment('test.pdf', { parentID: item.id });
			stubs = [
				sinon.stub(Ahafrog.AI.Context, 'getAttachmentText').resolves({ text, pages: [] })
			];
		});

		afterEach(async function () {
			stubs.forEach(s => s.restore());
			Retrieval()._resetVectorBackoff();
			await item.eraseTx();
		});

		// ~6 chunks of the ~60 fit
		const BUDGET = 2400;

		it("does not hand the model only the opening of a long paper", async function () {
			stubs.push(sinon.stub(Ahafrog.AI.Provider, 'getConfig').resolves({ ready: false }));
			let result = await Retrieval().retrieveLexical('这篇论文的主要贡献是什么', [item.id], { budget: BUDGET });

			assert.equal(result.mode, 'lexical');
			assert.isNotEmpty(result.passages);
			assert.isTrue(result.truncated);
			// Chunks, in document order, are numbered by where they start in the text
			let starts = result.passages.map(p => text.indexOf(p.text.slice(0, 60)));
			let last = Math.max(...starts);
			assert.isAbove(last, text.length * 0.6, 'reaches the back of the paper');
		});

		it("finds the passage a vector says is relevant even when no word matches", async function () {
			let chunks = Ahafrog.AI.Embeddings.chunk(text, []);
			let cached = chunks.map(c => ({
				...c, vector: Float32Array.from(c.text.includes('SipIt') ? [1, 0] : [0, 1])
			}));
			stubs.push(
				sinon.stub(Ahafrog.AI.Provider, 'getConfig').resolves({ ready: true, api: 'openai' }),
				sinon.stub(Ahafrog.AI.Embeddings, 'peek').resolves(cached),
				sinon.stub(Ahafrog.AI.Embeddings, 'embedQuery').resolves(Float32Array.from([1, 0]))
			);
			let result = await Retrieval().retrieveLexical('这个方法能做什么', [item.id], { budget: BUDGET });

			assert.equal(result.mode, 'hybrid');
			assert.isTrue(result.passages.some(p => p.text.includes(NEEDLE)),
				'the chunk the vector chose is in the context');
			// ...and it is first by score, not just present
			assert.include(result.passages.slice().sort((a, b) => b.score - a.score)[0].text, 'SipIt');
		});

		it("indexes in the background and answers from keywords on the first turn", async function () {
			let ensure = sinon.stub(Ahafrog.AI.Embeddings, 'ensure').resolves({ ok: true, chunks: [] });
			stubs.push(
				ensure,
				sinon.stub(Ahafrog.AI.Provider, 'getConfig').resolves({ ready: true, api: 'openai' }),
				sinon.stub(Ahafrog.AI.Embeddings, 'peek').resolves(null),
				sinon.stub(Ahafrog.AI.Embeddings, 'embedQuery').rejects(new Error('must not be called'))
			);
			let result = await Retrieval().retrieveLexical('SipIt exact input', [item.id], { budget: BUDGET });

			assert.equal(result.mode, 'lexical');
			assert.isTrue(ensure.calledWith(attachment.id), 'the index is started');
			assert.isTrue(result.passages.some(p => p.text.includes(NEEDLE)), 'keywords still find it');
		});

		it("falls back to keywords, and stops asking, when embeddings fail", async function () {
			let embed = sinon.stub(Ahafrog.AI.Embeddings, 'embedQuery').rejects(new Error('model not found'));
			stubs.push(
				embed,
				sinon.stub(Ahafrog.AI.Provider, 'getConfig').resolves({ ready: true, api: 'openai' }),
				sinon.stub(Ahafrog.AI.Embeddings, 'peek').resolves(
					Ahafrog.AI.Embeddings.chunk(text, []).map(c => ({ ...c, vector: Float32Array.from([1, 0]) }))
				)
			);
			let first = await Retrieval().retrieveLexical('SipIt exact input', [item.id], { budget: BUDGET });
			assert.equal(first.mode, 'lexical');
			assert.isTrue(first.passages.some(p => p.text.includes(NEEDLE)));

			await Retrieval().retrieveLexical('SipIt exact input', [item.id], { budget: BUDGET });
			assert.equal(embed.callCount, 1, 'the second turn does not retry straight away');
		});

		it("does not use vectors on a provider with no embeddings endpoint", async function () {
			let peek = sinon.stub(Ahafrog.AI.Embeddings, 'peek');
			stubs.push(
				peek,
				sinon.stub(Ahafrog.AI.Provider, 'getConfig').resolves({ ready: true, api: 'anthropic' })
			);
			let result = await Retrieval().retrieveLexical('SipIt', [item.id], { budget: BUDGET });
			assert.equal(result.mode, 'lexical');
			assert.isFalse(peek.called);
		});
	});

	describe("Provider.embeddingModel()", function () {
		let prefs = ['ai.embeddingModel', 'ai.baseURL', 'ai.provider'];
		let saved;

		beforeEach(function () {
			saved = prefs.map(p => [p, Zotero.Prefs.prefHasUserValue(p), Zotero.Prefs.get(p)]);
		});

		afterEach(function () {
			for (let [pref, had, value] of saved) {
				if (had) {
					Zotero.Prefs.set(pref, value);
				}
				else {
					Zotero.Prefs.clear(pref);
				}
			}
		});

		it("gives a bare model the OpenAI prefix on OpenRouter, which rejects it otherwise", function () {
			Zotero.Prefs.set('ai.provider', 'openrouter');
			Zotero.Prefs.set('ai.baseURL', 'https://openrouter.ai/api/v1');
			Zotero.Prefs.set('ai.embeddingModel', 'text-embedding-3-small');
			assert.equal(Ahafrog.AI.Provider.embeddingModel(), 'openai/text-embedding-3-small');
		});

		it("leaves an OpenRouter id that already has a vendor alone", function () {
			Zotero.Prefs.set('ai.provider', 'openrouter');
			Zotero.Prefs.set('ai.embeddingModel', 'baai/bge-m3');
			assert.equal(Ahafrog.AI.Provider.embeddingModel(), 'baai/bge-m3');
		});

		it("leaves other providers alone", function () {
			Zotero.Prefs.set('ai.provider', 'openai');
			Zotero.Prefs.set('ai.baseURL', 'https://api.openai.com/v1');
			Zotero.Prefs.set('ai.embeddingModel', 'text-embedding-3-small');
			assert.equal(Ahafrog.AI.Provider.embeddingModel(), 'text-embedding-3-small');
		});

		it("recognises OpenRouter from its address when the provider is custom", function () {
			Zotero.Prefs.set('ai.provider', 'custom');
			Zotero.Prefs.set('ai.baseURL', 'https://openrouter.ai/api/v1');
			Zotero.Prefs.set('ai.embeddingModel', 'text-embedding-3-large');
			assert.equal(Ahafrog.AI.Provider.embeddingModel(), 'openai/text-embedding-3-large');
		});
	});
});
