"use strict";

describe("Ahafrog.AI.Chat openers", function () {
	var libraryID, stub;

	before(function () {
		libraryID = Zotero.Libraries.userLibraryID;
	});

	afterEach(function () {
		if (stub) {
			stub.restore();
			stub = null;
		}
	});

	it("returns at most three questions", async function () {
		let item = await createDataObject('item', { title: 'A Paper' });
		stub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(
			'1. What did they measure?\n2. How big was the sample?\n'
			+ '3. What is the limitation?\n4. Extra one\n5. Another'
		);
		let questions = await Ahafrog.AI.Chat.starterQuestions([item.id]);
		assert.lengthOf(questions, 3);
		assert.equal(questions[0], 'What did they measure?');
	});

	it("strips numbering and blank lines", async function () {
		let item = await createDataObject('item', { title: 'A Paper' });
		stub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(
			'\n1) First question?\n\n2. Second question?\n   \n'
		);
		let questions = await Ahafrog.AI.Chat.starterQuestions([item.id]);
		assert.deepEqual(questions, ['First question?', 'Second question?']);
	});

	// An opener is a convenience. Failing to produce one must not put an error
	// where a blank composer would do.
	it("returns nothing rather than throwing when the model fails", async function () {
		let item = await createDataObject('item', { title: 'A Paper' });
		stub = sinon.stub(Ahafrog.AI.Provider, 'chat').rejects(new Error('offline'));
		assert.deepEqual(await Ahafrog.AI.Chat.starterQuestions([item.id]), []);
	});

	it("asks for nothing when there are no items", async function () {
		stub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('1. Never asked');
		assert.deepEqual(await Ahafrog.AI.Chat.starterQuestions([]), []);
		assert.isFalse(stub.called, "no items means no request at all");
	});

	it("sends the title and abstract it was given", async function () {
		let item = await createDataObject('item', { title: 'Sparse Autoencoders' });
		item.setField('abstractNote', 'We train a sparse dictionary.');
		await item.saveTx();

		stub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('1. Q?');
		await Ahafrog.AI.Chat.starterQuestions([item.id]);

		let sent = stub.firstCall.args[0].messages.map(m => m.content).join('\n');
		assert.include(sent, 'Sparse Autoencoders');
		assert.include(sent, 'sparse dictionary');
	});

	it("offers no follow-ups before the first answer", async function () {
		let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
		assert.deepEqual(await session.followUps(), []);
	});

	it("offers no follow-ups when the last turn is a question", async function () {
		let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
		session.messages = [{ role: 'user', content: 'why?' }];
		assert.deepEqual(await session.followUps(), []);
	});

	it("suggests follow-ups from the last answer", async function () {
		stub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(
			'1. And then?\n2. Why does that hold?'
		);
		let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
		session.messages = [
			{ role: 'user', content: 'why?' },
			{ role: 'assistant', content: 'Because of the thing.' }
		];
		let ups = await session.followUps();
		assert.deepEqual(ups, ['And then?', 'Why does that hold?']);
	});

	it("returns nothing rather than throwing when follow-ups fail", async function () {
		stub = sinon.stub(Ahafrog.AI.Provider, 'chat').rejects(new Error('offline'));
		let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
		session.messages = [{ role: 'assistant', content: 'An answer.' }];
		assert.deepEqual(await session.followUps(), []);
	});
});
