"use strict";

// An answer that goes and looks something up before writing itself: the model
// asks for a search in a fenced block, the search runs without anyone's
// permission (it only reads), and the answer is written from what came back.
// The model and retrieval are stubbed: no network, no index.
describe("AI lookup", function () {
	this.timeout(60000);
	var item, other, stubs = [], chatCalls, retrieveCalls;

	let nextAnswer, nextPassages;

	before(async function () {
		item = await createDataObject('item', { title: 'Rainfall and yield' });
		other = await createDataObject('item', { title: 'Soil nitrogen and yield' });
		stubs.push(
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true),
			sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(({ messages }) => {
				chatCalls.push(messages);
				return Promise.resolve(nextAnswer(messages, chatCalls.length));
			}),
			sinon.stub(Ahafrog.AI.Connectors, 'consult').resolves([]),
			sinon.stub(Ahafrog.AI.Retrieval, 'decideMode').resolves('stuff'),
			sinon.stub(Ahafrog.AI.Retrieval, 'ensure').resolves(),
			sinon.stub(Ahafrog.AI.Retrieval, 'retrieve').callsFake((query, itemIDs) => {
				retrieveCalls.push({ query, itemIDs: [...itemIDs] });
				let passages = nextPassages();
				return Promise.resolve({
					mode: 'vector',
					passages,
					index: new Map(passages.filter(p => p.page).map(p => [
						`item:${p.key}#p${p.page}`,
						{ type: 'item', key: p.key, itemID: p.itemID, page: p.page }
					]))
				});
			}),
			sinon.stub(Ahafrog.AI.Context, 'build').resolves({
				text: '', index: new Map(), tokens: 0, truncated: false, hasPageMarkers: false
			}),
			sinon.stub(Ahafrog.AI.MainFigures, 'buildContext').resolves({
				registerIn() {},
				figures: [],
				assetCatalog: [],
				vision: { parts: [], legend: '', hasFigures: false }
			}),
			sinon.stub(Ahafrog.PaperAgents, 'toolsFor').resolves([])
		);
	});

	after(async function () {
		for (let s of stubs) {
			s.restore();
		}
		await item.eraseTx();
		await other.eraseTx();
	});

	beforeEach(function () {
		chatCalls = [];
		retrieveCalls = [];
		nextPassages = () => [{
			itemID: item.id,
			key: item.key,
			title: item.getDisplayTitle(),
			text: 'Yield rose 12% per 10 mm of rain.',
			page: 4
		}];
	});

	function session(ids) {
		return new Ahafrog.AI.Chat.Session({
			libraryID: item.libraryID,
			itemIDs: ids || [item.id],
			scopeName: 'Rainfall and yield'
		});
	}

	function block(tool, args, why) {
		return '```ahafrog-lookup\n'
			+ JSON.stringify({ tool, arguments: args, why: why || 'because' })
			+ '\n```';
	}

	it("describes the tools to the model", async function () {
		nextAnswer = () => 'Plain answer.';
		let s = session();
		await s.ask('What does rain do to yield?');
		let system = chatCalls[0][0].content;
		assert.include(system, 'find_passages');
		assert.include(system, 'read_paper');
		assert.include(system, 'search_library');
		await s.note.eraseTx();
	});

	it("runs the search the answer asks for, and answers from the result",
		async function () {
			nextAnswer = (messages, call) => (call === 1
				? block('find_passages', { query: 'rainfall yield elasticity' })
				: 'Yield rises about 12% per 10 mm [item:' + item.key + '#p4].');
			let s = session();
			let turn = await s.ask('How much does rain matter?');

			assert.lengthOf(chatCalls, 2, 'the answer took a second call');
			assert.deepEqual(retrieveCalls, [{
				query: 'rainfall yield elasticity',
				itemIDs: [item.id]
			}], "the model's own wording is what was searched, not the question");

			let sent = chatCalls[1];
			assert.include(sent[sent.length - 1].content, 'LOOKUP RESULT');
			assert.include(sent[sent.length - 1].content, 'Yield rose 12%');

			assert.include(turn.content, '12% per 10 mm');
			assert.notInclude(turn.content, 'ahafrog-lookup', 'the block is not shown as prose');
			assert.deepEqual(
				turn.lookups.map(l => l.tool), ['find_passages'],
				'the turn records what it looked up'
			);
			assert.include(turn.lookups[0].label, 'rainfall yield elasticity');

			// Passages found this way are citable like any other
			assert.ok(turn.index.has(`item:${item.key}#p4`));
			await s.note.eraseTx();
		});

	it("stops after its last round rather than looking up forever",
		async function () {
			nextAnswer = () => 'Still thinking.\n' + block('find_passages', { query: 'again' });
			let s = session();
			let turn = await s.ask('Why?');

			let rounds = Ahafrog.AI.Lookup.MAX_ROUNDS;
			assert.lengthOf(chatCalls, rounds + 1, 'one opening call plus the rounds');
			assert.lengthOf(turn.lookups, rounds);
			assert.equal(turn.content, 'Still thinking.',
				'a block left in the final answer is dropped, not shown');
			await s.note.eraseTx();
		});

	it("tells the model when a search found nothing, instead of failing",
		async function () {
			nextPassages = () => [];
			nextAnswer = (messages, call) => (call === 1
				? block('find_passages', { query: 'penguins' })
				: 'These papers say nothing about penguins.');
			let s = session();
			let turn = await s.ask('Anything about penguins?');
			assert.include(chatCalls[1][chatCalls[1].length - 1].content, 'Nothing in these papers');
			assert.include(turn.content, 'nothing about penguins');
			await s.note.eraseTx();
		});

	it("ignores a block naming a tool that does not exist", async function () {
		nextAnswer = () => 'Sure.\n' + block('rm_rf', {});
		let s = session();
		let turn = await s.ask('Anything?');
		assert.lengthOf(chatCalls, 1, 'nothing was run, so nothing was asked again');
		assert.equal(turn.content, 'Sure.');
		assert.notProperty(turn, 'lookups');
		await s.note.eraseTx();
	});

	it("finds papers the conversation does not have, by title", async function () {
		nextAnswer = (messages, call) => (call === 1
			? block('search_library', { query: 'nitrogen' })
			: 'There is also a nitrogen paper.');
		let s = session();
		let turn = await s.ask('What else is in the project?');
		let sent = chatCalls[1][chatCalls[1].length - 1].content;
		assert.include(sent, other.key, 'the paper it does not have is offered');
		assert.notInclude(sent, item.key, 'the one already in the conversation is not');
		assert.equal(turn.lookups[0].tool, 'search_library');
		await s.note.eraseTx();
	});

	it("keeps the lookups when the conversation is reopened", async function () {
		nextAnswer = (messages, call) => (call === 1
			? block('find_passages', { query: 'rain' })
			: 'Done.');
		let s = session();
		await s.ask('How much does rain matter?');
		let reloaded = Ahafrog.AI.Chat.fromNote(s.note);
		assert.deepEqual(
			reloaded.messages[1].lookups.map(l => l.label),
			s.messages[1].lookups.map(l => l.label)
		);
		await s.note.eraseTx();
	});
});
