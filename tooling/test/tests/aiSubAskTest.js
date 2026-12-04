"use strict";

describe("Ahafrog.AI.Chat sub-asks", function () {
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

	// A side question should not become part of what the next real turn is
	// conditioned on.
	it("keeps a sub-ask out of the main history", async function () {
		stub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('Because of X.');
		let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
		session.messages = [
			{ role: 'user', content: 'why?' },
			{ role: 'assistant', content: 'Because of the thing.' }
		];

		await session.subAsk(1, 'the thing');

		assert.lengthOf(session.messages, 2, "no new turn was appended");
		assert.lengthOf(session.messages[1].asks, 1);
		assert.equal(session.messages[1].asks[0].quote, 'the thing');
		assert.equal(session.messages[1].asks[0].answer, 'Because of X.');
	});

	it("throws for a turn that is not there", async function () {
		let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
		let error = null;
		try {
			await session.subAsk(7, 'nothing');
		}
		catch (e) {
			error = e;
		}
		assert.isNotNull(error);
	});

	it("round-trips sub-asks through the note", async function () {
		let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
		session.messages = [
			{ role: 'user', content: 'why?' },
			{
				role: 'assistant',
				content: 'Because.',
				asks: [{ quote: 'Because', answer: 'Elaborated.' }]
			}
		];
		let note = await session.persist();

		let restored = Ahafrog.AI.Chat.fromNote(note);
		assert.lengthOf(restored.messages[1].asks, 1);
		assert.equal(restored.messages[1].asks[0].answer, 'Elaborated.');
	});

	it("reads a turn saved before sub-asks existed", async function () {
		let note = new Zotero.Item('note');
		note.libraryID = libraryID;
		note.setNote('<div data-schema-version="9" data-ai-conversation="'
			+ encodeURIComponent(JSON.stringify([
				{ role: 'assistant', content: 'Old answer.' }
			]))
			+ '"><h1>AI Conversation</h1></div>');
		await note.saveTx();

		let restored = Ahafrog.AI.Chat.fromNote(note, { libraryID, itemIDs: [] });
		assert.isUndefined(restored.messages[0].asks);
	});

	it("round-trips the papers behind a web-mode answer", async function () {
		let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
		session.messages = [{
			role: 'assistant',
			content: 'From the literature [1].',
			papers: [{ title: 'Cited Paper', doi: '10.1/x', year: 2024 }]
		}];
		let note = await session.persist();

		let restored = Ahafrog.AI.Chat.fromNote(note);
		assert.lengthOf(restored.messages[0].papers, 1);
		assert.equal(restored.messages[0].papers[0].title, 'Cited Paper');
		assert.equal(restored.messages[0].papers[0].doi, '10.1/x');
	});

	it("does not write empty optional fields onto a plain turn", async function () {
		let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
		session.messages = [{ role: 'user', content: 'plain' }];
		let html = session.toHTML();
		let stored = JSON.parse(decodeURIComponent(
			html.match(/data-ai-conversation="([^"]*)"/)[1]
		));
		assert.deepEqual(Object.keys(stored[0]).sort(), ['content', 'role']);
	});
});
