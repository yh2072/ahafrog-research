"use strict";

// A citation in an AI answer leads to the paragraph the answer was written
// from, not only to its page: retrieval keeps each passage's text on the
// citation index, the answer keeps the passages each of its citations rests
// on (and so does its note), and a click looks for the passage sentence the
// claim rests on in the PDF, then for the passage whole.
describe("AI citations back to the passage", function () {
	this.timeout(60000);

	// From page 2 of wonderland_short.pdf, as an extraction would give it:
	// its own line breaks, not the PDF's
	const CONSIDERING = 'So she was considering in her own mind (as well as she could, for the '
		+ 'day made her feel very sleepy and stupid), whether the pleasure of making a '
		+ 'daisy-chain would be worth the trouble of getting up and\npicking the daisies, '
		+ 'when suddenly a White Rabbit with pink eyes ran close by her.';
	const NOTHING = 'There was nothing so very remarkable in that, nor did Alice think it so '
		+ 'very much out of the way to hear the Rabbit say to itself, "Oh dear! Oh dear! I '
		+ 'shall be too late!" But when the Rabbit actually took a watch out of its '
		+ 'waistcoat-pocket and looked at it and then hurried on, Alice started to her feet, '
		+ 'for it flashed across her mind that she had never before seen a rabbit with either '
		+ 'a waistcoat-pocket, or a watch to take out of it, and, burning with curiosity, she '
		+ 'ran across the field after it and was just in time to see it pop down a large '
		+ 'rabbit-hole, under the hedge. In another moment, down went Alice after it!';

	describe("Evidence.citedPassages()", function () {
		let index = new Map([
			['item:AAAAAAAA#p2', { key: 'AAAAAAAA', page: 2, passages: [CONSIDERING, NOTHING] }],
			['item:AAAAAAAA', { key: 'AAAAAAAA' }]
		]);

		it("keeps, for each citation, the passage its sentence was written from", function () {
			let answer = 'Alice is bored on the bank. A **White Rabbit** with pink eyes runs close by her '
				+ '[item:AAAAAAAA#p2].\n\n- She follows it down a large rabbit-hole under the hedge [item:AAAAAAAA#p2].';
			let kept = Ahafrog.AI.Evidence.citedPassages(answer, index);
			assert.deepEqual(kept, { 'item:AAAAAAAA#p2': [CONSIDERING, NOTHING] });

			kept = Ahafrog.AI.Evidence.citedPassages('The rabbit has a waistcoat-pocket and a watch [item:AAAAAAAA#p2].', index);
			assert.deepEqual(kept, { 'item:AAAAAAAA#p2': [NOTHING] });
		});

		it("keeps the page's passages when the claim shares no words with them", function () {
			let kept = Ahafrog.AI.Evidence.citedPassages('一只粉红眼睛的白兔从她身边跑过 [item:AAAAAAAA#p2]。', index);
			assert.deepEqual(kept, { 'item:AAAAAAAA#p2': [CONSIDERING, NOTHING] });
		});

		it("keeps nothing for a citation without passages, or one the index does not have", function () {
			assert.isNull(Ahafrog.AI.Evidence.citedPassages('The whole paper [item:AAAAAAAA].', index));
			assert.isNull(Ahafrog.AI.Evidence.citedPassages('Made up [item:ZZZZ9999#p2].', index));
		});

		it("reads the claim a citation closes from the Markdown", function () {
			let answer = 'First point. **Second** point with `code`, and [item:BBBBBBBB] more words [item:AAAAAAAA#p2]';
			assert.equal(Ahafrog.AI.Evidence.claimAt(answer, answer.lastIndexOf('[')),
				'Second point with code, and more words');
		});
	});

	describe("retrieval", function () {
		var item;

		before(async function () {
			item = await createDataObject('item', { title: 'Retrieved' });
		});

		after(async function () {
			await item.eraseTx();
		});

		afterEach(function () {
			sinon.restore();
		});

		it("keeps each passage's text on its citation", async function () {
			sinon.stub(Ahafrog.AI.Retrieval, 'useGraph').returns(false);
			sinon.stub(Ahafrog.AI.Embeddings, 'search').resolves([
				{ itemID: item.id, text: CONSIDERING, page: 2, score: 0.9 },
				{ itemID: item.id, text: NOTHING, page: 2, score: 0.8 },
				{ itemID: item.id, text: 'No page here.', page: null, score: 0.5 }
			]);
			let { index } = await Ahafrog.AI.Retrieval.retrieve('rabbit', [item.id]);
			assert.deepEqual(index.get(`item:${item.key}#p2`).passages, [CONSIDERING, NOTHING]);
			assert.deepEqual(index.get(`item:${item.key}`).passages, ['No page here.']);
			let resolved = Ahafrog.AI.Context.resolveCitation(`item:${item.key}#p2`, index, item.libraryID);
			assert.deepEqual(resolved.passages, [CONSIDERING, NOTHING]);
		});
	});

	describe("a chat answer", function () {
		var item, outsider;

		before(async function () {
			item = await createDataObject('item', { title: 'Alice' });
			outsider = await createDataObject('item', { title: 'Not in this chat' });
		});

		after(async function () {
			await item.eraseTx();
			await outsider.eraseTx();
		});

		afterEach(function () {
			sinon.restore();
		});

		it("keeps its citations' passages, in its note too, and never links a made-up key", async function () {
			let id = `item:${item.key}#p2`;
			sinon.stub(Ahafrog.AI.Connectors, 'consult').resolves([]);
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true);
			sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(
				`A White Rabbit with pink eyes ran close by her [${id}]. `
				+ `Invented [item:ZZZZ9999#p2], and outside [item:${outsider.key}#p2].`
			);
			sinon.stub(Ahafrog.AI.Retrieval, 'decideMode').resolves('stuff');
			sinon.stub(Ahafrog.AI.Context, 'build').resolves({
				text: '',
				index: new Map([[id, { key: item.key, itemID: item.id, page: 2, passages: [NOTHING, CONSIDERING] }]]),
				tokens: 0,
				truncated: false,
				hasPageMarkers: true
			});
			sinon.stub(Ahafrog.AI.MainFigures, 'buildContext').resolves({
				registerIn() {},
				// The real buildContext always answers with these
				figures: [],
				assetCatalog: [],
				vision: { parts: [], legend: '', hasFigures: false }
			});
			let s = new Ahafrog.AI.Chat.Session({ libraryID: item.libraryID, itemIDs: [item.id], scopeName: 'Alice' });
			let turn = await s.ask('What does Alice see?');
			assert.deepEqual(turn.evidence, { [id]: [CONSIDERING] });
			assert.deepEqual(s.resolveCitation(id, 1).passages, [CONSIDERING]);

			let reopened = Ahafrog.AI.Chat.fromNote(s.note);
			assert.deepEqual(reopened.messages[1].evidence, { [id]: [CONSIDERING] });
			let resolved = reopened.resolveCitation(id, 1);
			assert.equal(resolved.page, 2);
			assert.deepEqual(resolved.passages, [CONSIDERING]);
			assert.isNull(reopened.resolveCitation('item:ZZZZ9999#p2', 1));
			assert.isNull(reopened.resolveCitation(`item:${outsider.key}#p2`, 1));
			await s.note.eraseTx();
		});

		it("drops stored evidence that is not paper text under a citation ID", async function () {
			let s = new Ahafrog.AI.Chat.Session({ libraryID: item.libraryID, itemIDs: [item.id], scopeName: 'Alice' });
			s.messages = [
				{ role: 'user', content: 'q' },
				{
					role: 'assistant',
					content: 'a',
					evidence: {
						[`item:${item.key}#p2`]: ['one', 2, null],
						'<b>not an id</b>': ['x'],
						'item:AAAAAAAA#p3': 'not a list'
					}
				}
			];
			await s.persist();
			let reopened = Ahafrog.AI.Chat.fromNote(s.note);
			assert.deepEqual(reopened.messages[1].evidence, { [`item:${item.key}#p2`]: ['one'] });
			await s.note.eraseTx();
		});
	});

	describe("Evidence.open() with passages", function () {
		var win, item, attachment;

		before(async function () {
			win = await loadZoteroPane();
			item = await createDataObject('item', { title: 'Alice in Wonderland' });
			attachment = await importFileAttachment('wonderland_short.pdf', { parentID: item.id });
		});

		after(async function () {
			await item.eraseTx();
			win.close();
		});

		afterEach(function () {
			sinon.restore();
			for (let reader of [...Zotero.Reader._readers]) {
				win.Zotero_Tabs.close(reader.tabID);
			}
		});

		function lit(reader) {
			return reader._internalReader._primaryView._highlightedPosition;
		}

		it("lights the passage sentence the claim rests on", async function () {
			let reader = await Ahafrog.AI.Evidence.open(item, {
				pageIndex: 1,
				passages: [CONSIDERING, NOTHING],
				claim: 'Alice saw the Rabbit take a watch out of its waistcoat-pocket and ran across the field after it'
			});
			let sentence = lit(reader);
			assert.ok(sentence, 'something is lit');
			assert.equal(sentence.pageIndex, 1);
			// The sentence, not the whole passage it is in
			let reader2 = await Ahafrog.AI.Evidence.open(item, { pageIndex: 1, passages: [NOTHING], claim: '' });
			let paragraph = lit(reader2);
			assert.equal(paragraph.pageIndex, 1);
			assert.isAbove(sentence.rects.length, 2);
			assert.isBelow(sentence.rects.length, paragraph.rects.length);
		});

		it("lights the passage when the claim is in another language", async function () {
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(false);
			let reader = await Ahafrog.AI.Evidence.open(item, {
				pageIndex: 1,
				passages: [CONSIDERING],
				claim: '一只粉红眼睛的白兔从她身边跑过'
			});
			let position = lit(reader);
			assert.equal(position.pageIndex, 1);
			assert.isAtLeast(position.rects.length, 4, 'the paragraph, line by line');
		});

		it("lets the model pick the sentence for a claim in another language", async function () {
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true);
			let asked = [];
			// Opening a paper can start other AI work; only the pick is answered
			sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(({ messages }) => {
				let list = messages[1]?.content || '';
				let line = list.split('\n').find(l => l.includes('But when the Rabbit actually took a watch'));
				if (!line) {
					return Promise.resolve('');
				}
				asked.push(list);
				return Promise.resolve(line.match(/^\[(\d+)\]/)[1]);
			});
			let reader = await Ahafrog.AI.Evidence.open(item, {
				pageIndex: 1,
				passages: [NOTHING],
				claim: '兔子从背心口袋里掏出怀表，爱丽丝跟着它跑过田野'
			});
			assert.lengthOf(asked, 1, "the model picked from the passage's sentences");
			assert.notInclude(asked[0], 'So she was considering', 'and only from them');
			let position = lit(reader);
			assert.equal(position.pageIndex, 1);
			let reader2 = await Ahafrog.AI.Evidence.open(item, { pageIndex: 1, passages: [NOTHING], claim: '' });
			assert.isBelow(position.rects.length, lit(reader2).rects.length, 'a sentence, not the passage');
		});

		it("opens the page when the passage is not in the PDF", async function () {
			let reader = await Ahafrog.AI.Evidence.open(attachment, {
				pageIndex: 1,
				passages: ['Nothing of the kind is written anywhere in this book, not one of these words.'],
				claim: ''
			});
			assert.ok(reader, 'the paper still opens');
			assert.notOk(lit(reader));
		});
	});
});
