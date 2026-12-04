"use strict";

// "追问本文" with a paper agent: the model may propose one tool call, the
// researcher runs it from a card, and the answer is finished from the result.
// The model and the paper agent are stubbed: no network, no Python.
describe("AI chat and paper-agent tools", function () {
	this.timeout(60000);
	var item, stubs = [], chatCalls, toolCalls;

	const TOOL = {
		type: 'function',
		function: {
			name: 'predict_yield',
			description: 'Predict yield -- from the paper "Crops"',
			parameters: { type: 'object', properties: { rain: { type: 'number' } } }
		}
	};

	let nextAnswer;

	before(async function () {
		item = await createDataObject('item', { title: 'Crops' });
		stubs.push(
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true),
			sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(({ messages }) => {
				chatCalls.push(messages);
				return Promise.resolve(nextAnswer(messages));
			}),
			// Planning a database lookup would be a model call ahead of the answer
			sinon.stub(Ahafrog.AI.Connectors, 'consult').resolves([]),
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
			}),
			sinon.stub(Ahafrog.PaperAgents, 'toolsFor').callsFake(async id => (id == item.id ? [TOOL] : [])),
			sinon.stub(Ahafrog.PaperAgents, 'callTool').callsFake(async (itemID, name, args) => {
				toolCalls.push({ itemID, name, args });
				return { ok: true, output: { yield: 7.25 }, runId: 'abcdef1234567890', durationMs: 12 };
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
		toolCalls = [];
	});

	function session() {
		return new Ahafrog.AI.Chat.Session({
			libraryID: item.libraryID,
			itemIDs: [item.id],
			scopeName: 'Crops'
		});
	}

	const PROPOSING = 'From the text, yield rises with rain.\n\n```ahafrog-tool\n'
		+ '{"tool": "predict_yield", "arguments": {"rain": 30}, "why": "Shows yield at 30 mm"}\n```';

	it("offers the paper's tools in the prompt, and proposes without running", async function () {
		nextAnswer = () => PROPOSING;
		let s = session();
		let turn = await s.ask('What yield at 30 mm of rain?');
		assert.include(chatCalls[0][0].content, 'predict_yield', 'the tool is described to the model');
		assert.equal(turn.content, 'From the text, yield rises with rain.', 'the block is not shown as prose');
		assert.deepInclude(turn.toolProposal, {
			tool: 'predict_yield', itemID: item.id, args: { rain: 30 }, status: 'proposed'
		});
		assert.lengthOf(toolCalls, 0, 'a proposal never runs by itself');
		await s.note.eraseTx();
	});

	it("drops a proposal for a tool it was not offered", async function () {
		nextAnswer = () => 'Sure.\n```ahafrog-tool\n{"tool": "rm_rf", "arguments": {}}\n```';
		let s = session();
		let turn = await s.ask('Anything?');
		assert.equal(turn.content, 'Sure.');
		assert.notProperty(turn, 'toolProposal');
		await s.note.eraseTx();
	});

	it("runs only when asked, and finishes the answer from the result", async function () {
		nextAnswer = () => PROPOSING;
		let s = session();
		await s.ask('What yield at 30 mm of rain?');
		nextAnswer = (messages) => {
			assert.include(messages[messages.length - 1].content, '7.25', 'the model sees the output');
			return 'At 30 mm the model gives 7.25 t/ha (run abcdef12).';
		};
		let turn = await s.runToolProposal(1);
		assert.deepEqual(toolCalls, [{ itemID: item.id, name: 'predict_yield', args: { rain: 30 } }]);
		assert.equal(turn.toolProposal.status, 'done');
		assert.equal(turn.toolProposal.runId, 'abcdef1234567890');
		assert.include(turn.content, '7.25 t/ha');
		assert.equal(s.messages.length, 2, 'still one question and one answer');

		// Saved with the conversation, and not offered twice
		let reloaded = Ahafrog.AI.Chat.fromNote(s.note);
		assert.equal(reloaded.messages[1].toolProposal.status, 'done');
		let err;
		try {
			await s.runToolProposal(1);
		}
		catch (e) {
			err = e;
		}
		assert.ok(err, 'a call that ran cannot be run again from the same card');
		await s.note.eraseTx();
	});

	it("declining keeps the card, marked not run", async function () {
		nextAnswer = () => PROPOSING;
		let s = session();
		await s.ask('What yield at 30 mm of rain?');
		await s.dismissToolProposal(1);
		assert.equal(s.messages[1].toolProposal.status, 'declined');
		assert.lengthOf(toolCalls, 0);
		await s.note.eraseTx();
	});

	it("leaves the prompt alone for a paper without an agent", async function () {
		let other = await createDataObject('item', { title: 'No agent' });
		nextAnswer = () => 'Plain answer.';
		let s = new Ahafrog.AI.Chat.Session({ libraryID: other.libraryID, itemIDs: [other.id], scopeName: 'x' });
		await s.ask('Hi?');
		assert.notInclude(chatCalls[0][0].content, 'PAPER AGENT TOOLS');
		await s.note.eraseTx();
		await other.eraseTx();
	});

	it("renders a Run card that runs the tool and asks the surface to redraw", async function () {
		let win = await loadZoteroPane();
		let doc = win.document;
		// The window's global, not the shared one: the module reads Ahafrog
		// as an ambient global, and the shared system global has none
		let { renderMessage } = ChromeUtils.importESModule(
			'chrome://zotero/content/elements/utils/aiConversation.mjs',
			{ global: 'current' }
		);
		nextAnswer = () => PROPOSING;
		let s = session();
		await s.ask('What yield at 30 mm of rain?');
		let bubble = renderMessage(doc, s.messages[1], 1, s, () => {});
		doc.documentElement.append(bubble);
		let card = bubble.querySelector('.ai-tool-proposal');
		assert.ok(card, 'a proposal shows as a card');
		assert.include(card.querySelector('.ai-tool-proposal-args').textContent, '30');
		nextAnswer = () => 'Done: 7.25.';
		let changed = new Promise(resolve => bubble.addEventListener('ai-conversation-changed', resolve, { once: true }));
		card.querySelector('.ai-tool-proposal-run').click();
		await changed;
		assert.lengthOf(toolCalls, 1);
		let redrawn = renderMessage(doc, s.messages[1], 1, s, () => {});
		assert.notOk(redrawn.querySelector('.ai-tool-proposal-run'), 'no Run button after it ran');
		assert.ok(redrawn.querySelector('.ai-tool-proposal-state'));
		bubble.remove();
		await s.note.eraseTx();
		win.close();
	});
});
