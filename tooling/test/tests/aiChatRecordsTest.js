"use strict";

// "追问本文" with scientific databases: the question is also put to
// Ahafrog.AI.Connectors, and the answer cites what came back as [record:N].
// The model and the databases are stubbed: no network.
describe("AI chat and database records", function () {
	this.timeout(60000);
	var item, stubs = [], chatCalls, consult;

	const RECORDS = [
		{
			source: 'UniProt',
			id: 'P02649',
			title: 'APOE -- Apolipoprotein E (Homo sapiens)',
			summary: 'Reviewed. FUNCTION: Mediates the binding of lipoproteins to receptors.',
			url: 'https://www.uniprot.org/uniprotkb/P02649'
		},
		{
			source: 'ClinicalTrials.gov',
			id: 'NCT03634007',
			title: 'AAV-mediated APOE2 gene therapy',
			summary: 'RECRUITING. Phase 1.',
			url: 'https://clinicaltrials.gov/study/NCT03634007'
		}
	];

	before(async function () {
		item = await createDataObject('item', { title: 'ApoE in Alzheimer disease' });
		consult = sinon.stub(Ahafrog.AI.Connectors, 'consult');
		stubs.push(
			consult,
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true),
			sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(({ messages }) => {
				chatCalls.push(messages);
				return Promise.resolve('ApoE carries lipids [record:1]; a gene therapy '
					+ 'trial is recruiting [record:2], and [record:7] is made up.');
			}),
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
	});

	after(async function () {
		for (let s of stubs) {
			s.restore();
		}
		await item.eraseTx();
	});

	beforeEach(function () {
		chatCalls = [];
		consult.reset();
		consult.resolves(RECORDS);
	});

	function session() {
		return new Ahafrog.AI.Chat.Session({
			libraryID: item.libraryID,
			itemIDs: [item.id],
			scopeName: 'ApoE in Alzheimer disease'
		});
	}

	it("asks the databases and gives the model their records to cite", async function () {
		let s = session();
		let turn = await s.ask('What does APOE do?');
		assert.equal(consult.firstCall.args[0], 'What does APOE do?');
		let system = chatCalls[0][0].content;
		assert.include(system, '[record:1] UniProt P02649: APOE');
		assert.include(system, '[record:2] ClinicalTrials.gov NCT03634007');
		assert.include(system, '`[record:2]`', 'the model is told how to cite a record');
		assert.deepEqual(turn.records, RECORDS);
		await s.note.eraseTx();
	});

	it("says nothing about records when no database bears on the question", async function () {
		consult.resolves([]);
		let s = session();
		let turn = await s.ask('What is the main argument?');
		assert.notInclude(chatCalls[0][0].content, 'DATABASE RECORDS');
		assert.notProperty(turn, 'records');
		await s.note.eraseTx();
	});

	it("answers from the library when the databases fail", async function () {
		consult.rejects(new Error('offline'));
		let s = session();
		let turn = await s.ask('What does APOE do?');
		assert.include(turn.content, 'ApoE carries lipids');
		assert.notProperty(turn, 'records');
		await s.note.eraseTx();
	});

	it("resolves a record citation after the conversation is reopened, and not an invented one", async function () {
		let s = session();
		await s.ask('What does APOE do?');
		let reopened = Ahafrog.AI.Chat.fromNote(s.note);
		let resolved = reopened.resolveCitation('record:2', 1);
		assert.equal(resolved.uri, 'https://clinicaltrials.gov/study/NCT03634007');
		assert.equal(resolved.record.id, 'NCT03634007');
		assert.isNull(reopened.resolveCitation('record:7', 1), 'past the end of the list');
		assert.isNull(reopened.resolveCitation('record:1', 0), 'a question has no records');
		await s.note.eraseTx();
	});

	it("links record citations in the saved note, by database and ID", async function () {
		let html = Ahafrog.AI.Markdown.toNoteHTML('Lipids [record:1], invented [record:7].', {
			records: RECORDS,
			libraryID: item.libraryID
		});
		assert.include(html, '<a href="https://www.uniprot.org/uniprotkb/P02649" '
			+ 'class="ai-citation">UniProt P02649</a>');
		assert.include(html, '[record:7]', 'an invented record stays plain text');
	});

	it("does not link a stored record whose link is not a web page", function () {
		let resolved = Ahafrog.AI.Context.resolveRecord('record:1', [
			Object.assign({}, RECORDS[0], { url: 'file:///etc/passwd' })
		]);
		assert.isNull(resolved.uri);
	});

	it("renders a record citation as a link labelled by database and ID", async function () {
		let win = await loadZoteroPane();
		let doc = win.document;
		let { renderMessage } = ChromeUtils.importESModule(
			'chrome://zotero/content/elements/utils/aiConversation.mjs',
			{ global: 'current' }
		);
		let s = session();
		await s.ask('What does APOE do?');
		let opened = [];
		let bubble = renderMessage(doc, s.messages[1], 1, s, resolved => opened.push(resolved));
		let links = [...bubble.querySelectorAll('.ai-citation-record')];
		assert.deepEqual(links.map(a => a.textContent), ['UniProt P02649', 'ClinicalTrials.gov NCT03634007']);
		assert.include(bubble.textContent, '[record:7]', 'an invented record stays plain text');

		let launch = sinon.stub(Zotero, 'launchURL');
		try {
			links[0].click();
			assert.equal(launch.firstCall.args[0], 'https://www.uniprot.org/uniprotkb/P02649');
			assert.lengthOf(opened, 0, 'a record does not open as a library item');
		}
		finally {
			launch.restore();
		}
		await s.note.eraseTx();
	});
});
