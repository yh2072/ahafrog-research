"use strict";

// The two shared provenance surfaces: the "来源" timeline under an answer,
// and the queue where a person judges AI proposals.
describe("Provenance UI", function () {
	this.timeout(60000);
	var win, doc, Ledger, paper, stubs = [];
	var Provenance, Decisions, Conversation;

	before(async function () {
		win = await loadZoteroPane();
		doc = win.document;
		Ledger = Ahafrog.AI.Ledger;
		Provenance = ChromeUtils.importESModule(
			'chrome://zotero/content/elements/utils/aiProvenance.mjs',
			{ global: 'current' }
		);
		Decisions = ChromeUtils.importESModule(
			'chrome://zotero/content/elements/utils/aiDecisions.mjs',
			{ global: 'current' }
		);
		Conversation = ChromeUtils.importESModule(
			'chrome://zotero/content/elements/utils/aiConversation.mjs',
			{ global: 'current' }
		);
		paper = await createDataObject('item', { title: 'ApoE in Alzheimer disease' });
	});

	after(async function () {
		await paper.eraseTx();
		win.close();
	});

	beforeEach(async function () {
		let dir = await getTempDirectory();
		await Ledger.Store.useFile(PathUtils.join(dir, 'ledger-ui-test.sqlite'));
	});

	afterEach(async function () {
		for (let s of stubs) {
			s.restore();
		}
		stubs = [];
		await Ledger.Store.useFile(null);
	});

	function mount(element) {
		doc.documentElement.append(element);
		return element;
	}

	describe("timeline", function () {
		it("shows who did each step, and counts them", async function () {
			let events = [
				{ id: '1', at: 1, actorKind: 'human', actor: 'local', action: 'import', inputs: [], outputs: [`item:${paper.key}`], data: { title: 'ApoE' }, libraryID: paper.libraryID },
				{ id: '2', at: 2, actorKind: 'source', actor: 'UniProt', action: 'lookup', inputs: [], outputs: ['record:UniProt/P02649'], data: null, libraryID: paper.libraryID },
				{ id: '3', at: 3, actorKind: 'ai', actor: 'gpt-x@chat-1', action: 'answer', inputs: [`item:${paper.key}#p3`, 'record:UniProt/P02649'], outputs: ['note:NNNNNNNN'], data: { turn: 1 }, libraryID: paper.libraryID }
			];
			let lineage = mount(Provenance.renderLineage(doc, events, { libraryID: paper.libraryID }));
			let rows = [...lineage.querySelectorAll('.ai-provenance-event')];
			assert.deepEqual(rows.map(r => [...r.classList].pop()), ['human', 'source', 'ai']);
			let chips = [...lineage.querySelectorAll('.ai-provenance-chip')].map(c => c.getAttribute('data-l10n-id'));
			assert.deepEqual(chips, ['ai-provenance-count-human', 'ai-provenance-count-ai', 'ai-provenance-count-source']);

			let refs = [...rows[2].querySelectorAll('.ai-provenance-ref')];
			assert.lengthOf(refs, 2, "the conversation note an answer went into is not listed as its source");
			assert.include(refs[0].textContent, 'p. 3');
			assert.equal(refs[1].textContent, 'UniProt P02649');
			lineage.remove();
		});

		it("tells a paper, a page of it and a figure of it apart", function () {
			let lineage = mount(Provenance.renderLineage(doc, [
				{ id: '1', at: 1, actorKind: 'ai', actor: 'm@v', action: 'answer', inputs: [`item:${paper.key}`, `item:${paper.key}#f1`, `item:${paper.key}#p5`], outputs: [], data: null, libraryID: paper.libraryID }
			], { libraryID: paper.libraryID }));
			let labels = [...lineage.querySelectorAll('.ai-provenance-ref')].map(a => a.textContent);
			assert.lengthOf(new Set(labels), 3, labels.join(' | '));
			assert.isTrue(labels.some(l => /Fig\. 2/.test(l)), 'f1 is the second figure');
			assert.isTrue(labels.some(l => /p\. 5$/.test(l)));
			lineage.remove();
		});

		it("says a source is gone rather than linking it", function () {
			let lineage = mount(Provenance.renderLineage(doc, [
				{ id: '1', at: 1, actorKind: 'human', actor: 'local', action: 'import', inputs: [], outputs: ['item:ZZZZZZZZ'], data: { title: 'Deleted paper' }, libraryID: paper.libraryID }
			], { libraryID: paper.libraryID }));
			let gone = lineage.querySelector('.ai-provenance-ref.gone');
			assert.equal(gone.getAttribute('data-l10n-id'), 'ai-provenance-ref-gone');
			assert.include(gone.getAttribute('data-l10n-args'), 'Deleted paper');
			lineage.remove();
		});

		it("names an earlier step by its number, links records, and folds a long list", function () {
			let records = ['record:openalex/W1', 'record:openalex/W2', 'record:DOI/10.1/x', 'record:semanticscholar/abc', 'record:openalex/W3'];
			let lineage = mount(Provenance.renderLineage(doc, [
				{ id: 'aaa', at: 1, actorKind: 'source', actor: 'openalex', action: 'lookup', inputs: [], outputs: records, libraryID: paper.libraryID },
				{ id: 'bbb', at: 2, actorKind: 'ai', actor: 'qwen@rank-1', action: 'rank', inputs: ['event:aaa', 'event:gone', ...records], outputs: [], libraryID: paper.libraryID }
			], { libraryID: paper.libraryID }));
			let rank = lineage.querySelector('[data-step="2"]');
			let step = rank.querySelector('.ai-provenance-ref.step');
			assert.equal(step.getAttribute('data-l10n-id'), 'ai-provenance-ref-step');
			assert.include(step.getAttribute('data-l10n-args'), '1');
			assert.notInclude(rank.textContent, 'event:', 'no raw hash, and no step that is not in the list');
			let doi = [...lineage.querySelectorAll('.ai-provenance-ref.record')].find(a => a.textContent.includes('10.1/x'));
			assert.equal(doi.getAttribute('href'), 'https://doi.org/10.1/x');
			// Step 1 plus four records shown, two folded behind "more"
			let more = rank.querySelector('.ai-provenance-refs-more');
			assert.include(more.getAttribute('data-l10n-args'), '2');
			more.click();
			assert.lengthOf(rank.querySelectorAll('.ai-provenance-ref'), 6);
			lineage.remove();
		});

		it("puts a lazily loaded timeline under each saved answer", async function () {
			// Imported after this test's ledger is in place, so the import is in it
			Ledger.Hooks.init();
			let fresh = await createDataObject('item', { title: 'Lipid transport' });
			await Zotero.Promise.delay(200);
			stubs.push(
				sinon.stub(Ahafrog.AI.Connectors, 'consult').resolves([]),
				sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(`Lipids [item:${fresh.key}].`),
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
				libraryID: fresh.libraryID, itemIDs: [fresh.id], scopeName: 'Lipid transport'
			});
			await session.ask('What does APOE do?');
			let trace = sinon.spy(Ledger, 'trace');
			stubs.push(trace);

			let bubble = mount(Conversation.renderMessage(doc, session.messages[1], 1, session, () => {}));
			let toggle = bubble.querySelector('.ai-provenance-toggle');
			assert.ok(toggle, 'an answer offers its sources');
			assert.isFalse(trace.called, 'nothing is read until asked');
			toggle.click();
			let body = bubble.querySelector('.ai-provenance-body');
			for (let i = 0; i < 50 && !body.querySelector('.ai-provenance-event'); i++) {
				await Zotero.Promise.delay(40);
			}
			let actions = [...body.querySelectorAll('.ai-provenance-action')].map(a => a.getAttribute('data-l10n-id'));
			assert.includeMembers(actions, [
				'ai-provenance-action-import',
				'ai-provenance-action-ask',
				'ai-provenance-action-answer'
			], "one answer's sources include the person's question");
			assert.notOk(Conversation.renderMessage(doc, session.messages[0], 0, session, () => {})
				.querySelector('.ai-provenance-toggle'), 'a question has none');
			bubble.remove();
			await session.note.eraseTx();
			await fresh.eraseTx();
		});
	});

	describe("item pane", function () {
		it("shows where an item came from and what used it", async function () {
			Ledger.Hooks.init();
			let item = await createDataObject('item', { title: 'Used paper' });
			await Zotero.Promise.delay(200);
			await Ledger.record({
				actor: Ledger.actors.ai('gpt-x', 'chat-1'), action: 'answer',
				inputs: [`item:${item.key}#p4`], outputs: ['note:NNNNNNNN'], libraryID: item.libraryID
			});
			let box = mount(doc.createXULElement('ai-provenance-box'));
			box.item = item;
			await box.render();
			let origin = [...box.querySelectorAll('.ai-provenance-origin .ai-provenance-action')]
				.map(a => a.getAttribute('data-l10n-id'));
			let uses = [...box.querySelectorAll('.ai-provenance-uses .ai-provenance-action')]
				.map(a => a.getAttribute('data-l10n-id'));
			assert.deepEqual(origin, ['ai-provenance-action-import']);
			assert.deepEqual(uses, ['ai-provenance-action-answer']);
			box.remove();
			await item.eraseTx();
		});
	});

	describe("decision queue", function () {
		function proposals() {
			return [
				{ id: 'a', ref: `item:${paper.key}`, title: 'Unsure', proposal: 'Include', confidence: 0.5, evidence: [{ text: 'adults with AD', ref: `item:${paper.key}#p2` }] },
				{ id: 'b', ref: 'item:BBBBBBBB', title: 'Flagged', proposal: 'Exclude', confidence: 0.95, flagged: true },
				{ id: 'c', ref: 'item:CCCCCCCC', title: 'Sure 1', proposal: 'Exclude', confidence: 0.9 },
				{ id: 'd', ref: 'item:DDDDDDDD', title: 'Sure 2', proposal: 'Exclude', confidence: 0.99 }
			];
		}

		it("opens what needs a person and folds the rest", function () {
			let queue = mount(Decisions.renderDecisionQueue(doc, { proposals: proposals(), libraryID: paper.libraryID }));
			let open = [...queue.querySelectorAll('.ai-decisions-open .ai-decision-title')].map(t => t.textContent);
			assert.deepEqual(open, ['Unsure', 'Flagged']);
			assert.lengthOf(queue.querySelectorAll('.ai-decisions-handled .ai-decision'), 2);
			assert.include(queue.querySelector('.ai-decision-evidence').textContent, 'adults with AD');
			assert.include(queue.querySelector('.ai-decision-source').textContent, 'p. 2');
			queue.remove();
		});

		it("records a person's judgment apart from the proposal, with keys and with a reason", async function () {
			let decided = [];
			let queue = mount(Decisions.renderDecisionQueue(doc, {
				proposals: proposals(),
				libraryID: paper.libraryID,
				onDecide: (p, d) => decided.push([p.id, d.decision, d.note])
			}));
			let [unsure, flagged] = queue.querySelectorAll('.ai-decisions-open .ai-decision');

			unsure.focus();
			unsure.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'a', bubbles: true }));
			await Zotero.Promise.delay(100);

			flagged.querySelector('.ai-decision-modify').click();
			let reason = flagged.querySelector('.ai-decision-reason');
			assert.isFalse(reason.hidden, 'modifying asks for a reason');
			reason.value = 'wrong population';
			reason.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
			await Zotero.Promise.delay(100);

			assert.deepEqual(decided, [['a', 'accept', undefined], ['b', 'modify', 'wrong population']]);
			let [event] = await Ledger.decisionsFor('item:BBBBBBBB');
			assert.equal(event.actorKind, 'human');
			assert.equal(event.note, 'wrong population');
			queue.remove();
		});

		it("accepts the folded proposals together", async function () {
			let queue = mount(Decisions.renderDecisionQueue(doc, { proposals: proposals(), libraryID: paper.libraryID }));
			queue.querySelector('.ai-decisions-accept-all').click();
			await Zotero.Promise.delay(200);
			assert.lengthOf(await Ledger.decisionsFor('item:CCCCCCCC'), 1);
			assert.lengthOf(await Ledger.decisionsFor('item:DDDDDDDD'), 1);
			assert.lengthOf(await Ledger.decisionsFor('item:BBBBBBBB'), 0, 'an open one is left to the person');
			queue.remove();
		});
	});
});
