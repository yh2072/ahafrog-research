"use strict";

// What existing features write to the ledger: imports, questions and
// answers, database lookups. The model and the databases are stubbed.
describe("Ahafrog.AI.Ledger.Hooks", function () {
	this.timeout(60000);
	var Ledger, stubs = [];

	// The notifier calls observers after the transaction commits, and the
	// hook's own write is async; wait for it rather than guess a delay
	async function eventsFor(ref, count = 1) {
		for (let i = 0; i < 50; i++) {
			let events = await Ledger.Store.touching([ref]);
			if (events.length >= count) {
				return events;
			}
			await Zotero.Promise.delay(40);
		}
		return Ledger.Store.touching([ref]);
	}

	before(function () {
		Ledger = Ahafrog.AI.Ledger;
	});

	beforeEach(async function () {
		let dir = await getTempDirectory();
		await Ledger.Store.useFile(PathUtils.join(dir, 'ledger-hooks-test.sqlite'));
		// Not on at startup in the test profile unless the app ran its init
		Ledger.Hooks.init();
	});

	afterEach(async function () {
		for (let s of stubs) {
			s.restore();
		}
		stubs = [];
		await Ledger.Store.useFile(null);
	});

	it("records a new paper as the person's import", async function () {
		let item = await createDataObject('item', { title: 'Imported paper' });
		let [event] = await eventsFor(`item:${item.key}`);
		assert.equal(event.action, 'import');
		assert.deepEqual([event.actorKind, event.actor], ['human', 'local']);
		assert.equal(event.data.title, 'Imported paper');
		await item.eraseTx();
	});

	it("does not credit the person with papers a sync brings down", async function () {
		stubs.push(sinon.stub(Zotero.Sync.Runner, 'syncInProgress').get(() => true));
		let item = createUnsavedDataObject('item', { title: 'From a collaborator' });
		await item.saveTx({ skipSelect: true });
		await Zotero.Promise.delay(300);
		assert.lengthOf(await Ledger.Store.touching([`item:${item.key}`]), 0);
		await item.eraseTx();
	});

	it("does not record notes or attachments as imports", async function () {
		let note = await createDataObject('item', { itemType: 'note' });
		await Zotero.Promise.delay(300);
		assert.lengthOf(await Ledger.Store.touching([`note:${note.key}`, `item:${note.key}`]), 0);
		await note.eraseTx();
	});

	it("records a question, its answer, and the lookups the answer drew on", async function () {
		let paper = await createDataObject('item', { title: 'ApoE in Alzheimer disease' });
		let record = {
			source: 'UniProt', id: 'P02649', title: 'APOE', summary: 's',
			url: 'https://www.uniprot.org/uniprotkb/P02649'
		};
		stubs.push(
			sinon.stub(Ahafrog.AI.Connectors, 'consult').resolves([record]),
			sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(
				`Lipid transport [item:${paper.key}#p3], per UniProt [record:1]. Made up [item:ZZZZZZZZ].`
			),
			sinon.stub(Ahafrog.AI.Retrieval, 'decideMode').resolves('stuff'),
			sinon.stub(Ahafrog.AI.Context, 'build').resolves({
				text: '', index: new Map(), tokens: 0, truncated: false, hasPageMarkers: false
			}),
			sinon.stub(Ahafrog.AI.MainFigures, 'buildContext').resolves({
				registerIn() {},
				// The real buildContext always answers with these
				figures: [],
				assetCatalog: [],
				vision: { parts: [], legend: '', hasFigures: false }
			})
		);
		let session = new Ahafrog.AI.Chat.Session({
			libraryID: paper.libraryID,
			itemIDs: [paper.id],
			scopeName: 'ApoE'
		});
		await session.ask('What does APOE do?');
		let noteRef = `note:${session.note.key}`;

		let events = await Ledger.lineage(noteRef);
		let byAction = Object.fromEntries(events.map(e => [e.action, e]));
		assert.sameMembers(Object.keys(byAction), ['import', 'lookup', 'ask', 'answer']);
		assert.equal(byAction.ask.actorKind, 'human');
		assert.equal(byAction.ask.data.question, 'What does APOE do?');
		assert.equal(byAction.answer.actorKind, 'ai');
		assert.match(byAction.answer.actor, /@chat-1$/);
		assert.sameMembers(byAction.answer.inputs, [
			`event:${byAction.ask.id}`,
			`item:${paper.key}#p3`,
			'record:UniProt/P02649'
		], 'the question is an input; an invented citation is not');
		assert.equal(byAction.lookup.actor, 'UniProt');

		let counts = await Ledger.contributions([noteRef]);
		assert.equal(counts.human.ask, 1);
		assert.equal(counts.ai.answer, 1);
		await session.note.eraseTx();
		await paper.eraseTx();
	});

	it("does not fail an answer when the ledger cannot be written", async function () {
		stubs.push(sinon.stub(Ledger.Store, 'append').rejects(new Error('disk full')));
		let note = await createDataObject('item', { itemType: 'note' });
		await Ledger.Hooks.recordExchange({
			note, question: 'q', turn: { content: 'a' }, turnIndex: 1
		});
		await Ledger.Hooks.recordLookups([{ source: 'UniProt', id: 'P1', title: 't' }]);
		await note.eraseTx();
	});

	it("records a burst of editor saves as one edit by the person", async function () {
		let note = await createDataObject('item', { itemType: 'note' });
		for (let text of ['<p>a</p>', '<p>ab</p>', '<p>abc</p>']) {
			note.setNote(text);
			await note.saveTx({ notifierData: { noteEditorID: 'editor-1' } });
		}
		// Let the last notification reach the hook before flushing
		await Zotero.Promise.delay(200);
		await Ledger.Hooks.flushEdits();
		let [edit] = await eventsFor(`note:${note.key}`);
		assert.equal(edit.action, 'edit');
		assert.equal(edit.actorKind, 'human');
		assert.equal(edit.data.saves, 3);
		await note.eraseTx();
	});

	it("does not take code that writes a note for a person's edit", async function () {
		let note = await createDataObject('item', { itemType: 'note' });
		note.setNote('<p>A model wrote this.</p>');
		await note.saveTx();
		await Zotero.Promise.delay(200);
		await Ledger.Hooks.flushEdits();
		assert.lengthOf(await Ledger.Store.touching([`note:${note.key}`]), 0);
		await note.eraseTx();
	});

	it("lists the paper citations an answer makes", function () {
		assert.deepEqual(
			Ledger.Hooks.citedItems('a [item:AAAAAAAA] b [item:AAAAAAAA#p2] c [item:AAAAAAAA] [note:BBBBBBBB]'),
			['item:AAAAAAAA', 'item:AAAAAAAA#p2']
		);
	});
});
