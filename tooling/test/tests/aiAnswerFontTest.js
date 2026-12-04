"use strict";

// An AI answer is set in the app's face, and follows Settings -> General ->
// 界面字体 like the rest of the app -- in the reader's rail, the Ask pane and
// the notebook alike. The rail once declared `font: message-box`, the system
// font, which put every answer there in PingFang whatever was chosen.
//
// Every OTHER chrome surface is checked at once in appFontTest.js; this one
// stays because an answer bubble is built in JS, per part (paragraph, list
// item, citation link, follow-up chip), and a part that forgets to inherit is
// not reachable from a static walk of the window.
describe("AI answer font", function () {
	this.timeout(60000);
	var win, doc, collection, renderMessage, renderSuggestions;

	before(async function () {
		win = await loadZoteroPane();
		// `global: "current"` as the panes themselves import it (aiChatBox.js,
		// aiAskPane.js, aiNotebook.js). Without it the module is loaded into the
		// shared system global, where the bare `Ahafrog` it reaches for does not
		// exist -- so renderMessage threw "Ahafrog is not defined" and this test
		// had been red for reasons that had nothing to do with type.
		({ renderMessage } = ChromeUtils.importESModule(
			"chrome://zotero/content/elements/utils/aiConversation.mjs",
			{ global: "current" }
		));
		({ renderSuggestions } = ChromeUtils.importESModule(
			"chrome://zotero/content/elements/utils/aiThreads.mjs",
			{ global: "current" }
		));
		doc = win.document;
		collection = await createDataObject('collection');
		await createDataObject('item', { title: 'A paper', collections: [collection.id] });
	});

	after(async function () {
		Zotero.Prefs.clear('ahafrog.font.ui');
		await collection.eraseTx();
		win.close();
	});

	function bubbleIn(container) {
		let item = {
			isNote: () => false,
			getField: f => (f == 'firstCreator' ? '张三' : '2020'),
			getDisplayTitle: () => '论文'
		};
		let session = { resolveCitation: id => (id == 'item:ABCD1234' ? { item, page: 3 } : null) };
		let bubble = renderMessage(doc, { role: 'assistant', content: '模型的回答 [item:ABCD1234]。\n\n- 一条' }, 0, session, () => {});
		container.append(bubble);
		// The follow-up questions under an answer
		let suggest = doc.createElement('div');
		suggest.className = 'ai-suggest';
		renderSuggestions(suggest, { kind: 'followups', questions: ['接着问什么？'], onPick: () => {} });
		bubble.append(suggest);
		return bubble;
	}

	async function surfaces() {
		let tabID = await Ahafrog.AI.Notebook.open(collection.id, { win });
		let notebook = null;
		await waitForCallback(() => {
			notebook = [...doc.querySelectorAll('ai-notebook')].find(el => el.collectionID == collection.id);
			return notebook?.querySelector('.ai-notebook-messages');
		}, 50, 10);
		return {
			tabID,
			containers: {
				rail: doc.querySelector('#zotero-ai-item-rail .ai-chat-messages'),
				context: doc.querySelector('#zotero-context-ai-rail .ai-chat-messages'),
				ask: doc.querySelector('#zotero-ai-pane-inner .ai-ask-messages'),
				notebook: notebook.querySelector('.ai-notebook-messages')
			}
		};
	}

	it("uses the app's face everywhere, and follows the font setting", async function () {
		let { tabID, containers } = await surfaces();
		let bubbles = [];
		try {
			for (let face of ['wenkai', 'songti']) {
				Zotero.Prefs.set('ahafrog.font.ui', face);
				let app = win.getComputedStyle(doc.documentElement).fontFamily;
				assert.include(app, face == 'songti' ? 'AF Songti' : 'AF WenKai');
				for (let [name, container] of Object.entries(containers)) {
					assert.ok(container, `${name} is there`);
					let bubble = bubbleIn(container);
					bubbles.push(bubble);
					let parts = {
						bubble,
						paragraph: bubble.querySelector('p'),
						item: bubble.querySelector('li'),
						citation: bubble.querySelector('a.ai-citation'),
						followUp: bubble.querySelector('.ai-suggest-chip')
					};
					for (let [part, el] of Object.entries(parts)) {
						assert.ok(el, `${name} ${part} is drawn`);
						assert.equal(win.getComputedStyle(el).fontFamily, app, `${name} ${part} (${face})`);
					}
				}
			}
		}
		finally {
			bubbles.forEach(b => b.remove());
			win.Zotero_Tabs.close(tabID);
		}
	});
});
