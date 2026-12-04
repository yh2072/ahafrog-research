"use strict";

describe("Ahafrog.AI.WebSearch", function () {
	var stubs = [];
	var consult;

	// Database lookups have their own tests (aiConnectorsTest); here they
	// default to none, so a chat stub's call order is only topic then answer
	beforeEach(function () {
		consult = stub(Ahafrog.AI.Connectors, 'consult', s => s.resolves([]));
	});

	afterEach(function () {
		stubs.forEach(s => s.restore());
		stubs = [];
	});

	function stub(object, method, behaviour) {
		let s = sinon.stub(object, method);
		behaviour(s);
		stubs.push(s);
		return s;
	}

	it("lists database records to cite as [record:N] after the papers", async function () {
		stub(Ahafrog.AI.ScholarSearch, 'recall', s => s.resolves([
			{ title: 'Alpha', doi: '10.1/a', abstract: 'a' }
		]));
		stub(Ahafrog.AI.Provider, 'embed', s => s.rejects(new Error('no key')));
		consult.resolves([
			{ source: 'UniProt', id: 'P00533', title: 'EGFR', summary: 'A receptor.', url: '' }
		]);
		let chat = stub(Ahafrog.AI.Provider, 'chat', s => s.resolves('ok [record:1]'));

		let result = await Ahafrog.AI.WebSearch.answer('what does EGFR do?');

		let sent = chat.lastCall.args[0].messages.map(m => m.content).join('\n');
		assert.include(sent, '[1] Alpha');
		assert.include(sent, '[record:1] UniProt P00533: EGFR');
		assert.notInclude(sent, '[2]', 'records are not numbered on from the papers');
		assert.equal(result.records[0].id, 'P00533');
	});

	it("still answers from papers when the databases fail", async function () {
		stub(Ahafrog.AI.ScholarSearch, 'recall', s => s.resolves([
			{ title: 'Alpha', doi: '10.1/a', abstract: 'a' }
		]));
		stub(Ahafrog.AI.Provider, 'embed', s => s.rejects(new Error('no key')));
		consult.rejects(new Error('offline'));
		stub(Ahafrog.AI.Provider, 'chat', s => s.resolves('ok [1]'));

		let result = await Ahafrog.AI.WebSearch.answer('question');
		assert.deepEqual(result.records, []);
		assert.lengthOf(result.papers, 1);
	});

	it("orders citations by similarity, so [1] is papers[0]", async function () {
		stub(Ahafrog.AI.ScholarSearch, 'recall', s => s.resolves([
			{ title: 'Off topic', doi: '10.1/off', abstract: 'unrelated' },
			{ title: 'On topic', doi: '10.1/on', abstract: 'exactly the thing' }
		]));
		stub(Ahafrog.AI.Provider, 'embed', s => s.callsFake(async (texts) => {
			// The topic and the second paper point the same way; the first is
			// orthogonal to both
			return texts.map(t => (/exactly|thing/.test(t) ? [1, 0] : [0, 1]));
		}));
		// chat is called twice -- first to extract the topic phrase, then to
		// synthesise. The topic has to be the thing being searched for, or the
		// ranking is measured against the wrong vector
		stub(Ahafrog.AI.Provider, 'chat', (s) => {
			s.onFirstCall().resolves('the thing');
			s.resolves('The answer [1].');
		});

		let result = await Ahafrog.AI.WebSearch.answer('what is the thing?');
		assert.equal(result.papers[0].title, 'On topic');
		assert.include(result.text, '[1]');
	});

	it("degrades to no papers rather than throwing when recall is empty", async function () {
		stub(Ahafrog.AI.ScholarSearch, 'recall', s => s.resolves([]));
		stub(Ahafrog.AI.Provider, 'chat', s => s.resolves('Nothing found.'));

		let result = await Ahafrog.AI.WebSearch.answer('obscure question');
		assert.deepEqual(result.papers, []);
		assert.isString(result.text);
	});

	// Ranking is an improvement, not a precondition. A missing embedding key
	// must not cost the user the whole answer.
	it("falls back to recall order when embedding fails", async function () {
		stub(Ahafrog.AI.ScholarSearch, 'recall', s => s.resolves([
			{ title: 'First', doi: '10.1/a', abstract: 'a' },
			{ title: 'Second', doi: '10.1/b', abstract: 'b' }
		]));
		stub(Ahafrog.AI.Provider, 'embed', s => s.rejects(new Error('no key')));
		stub(Ahafrog.AI.Provider, 'chat', s => s.resolves('Answer [1][2].'));

		let result = await Ahafrog.AI.WebSearch.answer('question');
		assert.deepEqual(result.papers.map(p => p.title), ['First', 'Second']);
	});

	it("numbers the shortlist it hands the model from 1", async function () {
		stub(Ahafrog.AI.ScholarSearch, 'recall', s => s.resolves([
			{ title: 'Alpha', doi: '10.1/a', abstract: 'a', year: 2020, venue: 'V' },
			{ title: 'Beta', doi: '10.1/b', abstract: 'b', year: 2021, venue: 'W' }
		]));
		stub(Ahafrog.AI.Provider, 'embed', s => s.rejects(new Error('no key')));
		let chat = stub(Ahafrog.AI.Provider, 'chat', s => s.resolves('ok'));

		await Ahafrog.AI.WebSearch.answer('question');

		// The last call is the synthesis; the first may be topic extraction
		let sent = chat.lastCall.args[0].messages.map(m => m.content).join('\n');
		assert.include(sent, '[1] Alpha');
		assert.include(sent, '[2] Beta');
	});

	it("searches an English topic phrase rather than the raw question", async function () {
		let recall = stub(Ahafrog.AI.ScholarSearch, 'recall', s => s.resolves([]));
		let chat = stub(Ahafrog.AI.Provider, 'chat', (s) => {
			s.onFirstCall().resolves('sparse autoencoder interpretability');
			s.resolves('answer');
		});

		await Ahafrog.AI.WebSearch.answer('稀疏自编码器可解释性怎么做？');

		assert.isTrue(chat.called);
		assert.equal(recall.firstCall.args[0], 'sparse autoencoder interpretability');
	});

	it("falls back to the question when topic extraction fails", async function () {
		let recall = stub(Ahafrog.AI.ScholarSearch, 'recall', s => s.resolves([]));
		stub(Ahafrog.AI.Provider, 'chat', (s) => {
			s.onFirstCall().rejects(new Error('offline'));
			s.resolves('answer');
		});

		await Ahafrog.AI.WebSearch.answer('a plain question');
		assert.equal(recall.firstCall.args[0], 'a plain question');
	});
});
