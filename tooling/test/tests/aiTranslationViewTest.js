"use strict";

// The fallback reflow tab (it kept the translation view's name so saved
// sessions still restore; the reflow people use is the reader's Reading Mode,
// see aiReadingModeTest). What is checked is what a reader relies on: the sidebar is the
// paper's outline and follows the reading, every block leads back to its page,
// and the translation appears beside or instead of the source without
// rebuilding the page.
describe("Ahafrog.AI.TranslationView", function () {
	var win, item, attachment, chatStub, structureStub, openStub, ledgerStub, tabID;

	before(async function () {
		win = await loadZoteroPane();
		item = await createDataObject('item', { title: 'A reflowed paper' });
		attachment = await importFileAttachment('test.pdf', { parentID: item.id });
	});

	after(async function () {
		if (item) await item.eraseTx();
		win.close();
	});

	beforeEach(async function () {
		await Ahafrog.AI.Reflow.clearCache(attachment);
		ledgerStub = sinon.stub(Ahafrog.AI.Ledger, 'record').resolves('event');
	});

	afterEach(async function () {
		if (tabID) {
			win.Zotero_Tabs.close(tabID);
			tabID = null;
		}
		chatStub?.restore();
		structureStub?.restore();
		openStub?.restore();
		ledgerStub?.restore();
		chatStub = structureStub = openStub = ledgerStub = null;
		Ahafrog.AI.Translate.clearCache();
		await Ahafrog.AI.Reflow.clearCache(attachment);
	});

	function block(type, text, pageIndex) {
		return {
			type,
			content: [{ text }],
			anchor: { pageRects: [[pageIndex, 72, 600, 540, 690]] }
		};
	}

	function stubStructure() {
		let filler = 'A long paragraph that takes up room on the screen. '.repeat(40);
		structureStub = sinon.stub(Ahafrog.AI.Context, 'getAttachmentStructure').resolves({
			catalog: {
				pages: [{ label: '1' }, { label: '2' }],
				outline: [
					{ title: '1 Introduction', ref: [0] },
					{ title: '2 Methods', ref: [2], children: [{ title: '2.1 Data', ref: [4] }] }
				]
			},
			content: [
				block('heading', '1 Introduction', 0),
				block('paragraph', 'The first paragraph. ' + filler, 0),
				block('heading', '2 Methods', 1),
				block('paragraph', 'The second paragraph. ' + filler, 1),
				block('heading', '2.1 Data', 1),
				block('paragraph', 'The third paragraph. ' + filler, 1)
			]
		});
	}

	async function openView() {
		tabID = await Ahafrog.AI.TranslationView.open(attachment, { win });
		let view = Ahafrog.AI.TranslationView.getByTabID(tabID).view;
		await waitForCallback(() => view.querySelectorAll('.ai-reflow-block').length === 6, 100, 100);
		return view;
	}

	it("should lay the paper out in one column, with its own outline beside it", async function () {
		this.timeout(30000);
		stubStructure();
		let view = await openView();

		let entries = [...view.querySelectorAll('.ai-reflow-outline-entry')];
		assert.deepEqual(entries.map(e => e.textContent), ['1 Introduction', '2 Methods', '2.1 Data']);
		assert.equal(entries[2].style.getPropertyValue('--level'), '2', 'nesting comes from the outline');

		// Clicking an entry goes to its section and marks it as current
		entries[2].querySelector('button').click();
		let heading = view.querySelector('.ai-reflow-block[data-block-id="4"]');
		await waitForCallback(() => entries[2].classList.contains('is-current'), 50, 40);
		assert.isTrue(entries[2].classList.contains('is-current'));
		assert.isBelow(Math.abs(heading.getBoundingClientRect().top
			- view.querySelector('.ai-reflow-scroll').getBoundingClientRect().top), 4);

		// Scrolling back to the top hands the highlight back
		view.querySelector('.ai-reflow-scroll').scrollTop = 0;
		view.querySelector('.ai-reflow-scroll').dispatchEvent(new Event('scroll'));
		await waitForCallback(() => entries[0].classList.contains('is-current'), 50, 40);
		assert.isFalse(entries[2].classList.contains('is-current'));
	});

	it("should take a paragraph back to its page in the PDF", async function () {
		this.timeout(30000);
		stubStructure();
		openStub = sinon.stub(Zotero.Reader, 'open').resolves();
		let view = await openView();
		view.querySelector('.ai-reflow-block[data-block-id="3"] .ai-reflow-page').click();
		await waitForCallback(() => openStub.called, 50, 20);
		let [itemID, location] = openStub.firstCall.args;
		assert.equal(itemID, attachment.id);
		assert.equal(location.position.pageIndex, 1);
		assert.deepEqual(location.position.rects, [[72, 600, 540, 690]]);
	});

	it("should show the translation in place of the source, or under it", async function () {
		this.timeout(30000);
		stubStructure();
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ messages }) => {
			let count = (messages[1].content.match(/^\[\d+\]/gm) || []).length;
			if (!count) {
				// A batch of one goes unnumbered
				return '单段译文';
			}
			return Array.from({ length: count }, (_, i) => `[${i + 1}] 译文${i + 1}`).join('\n\n');
		});
		let view = await openView();
		let article = view.querySelector('.ai-reflow-article');

		view.querySelector('.ai-reflow-translate').click();
		await waitForCallback(() => view.querySelectorAll('.ai-reflow-block.has-translation').length === 6, 100, 100);
		assert.equal(article.dataset.mode, 'translation');
		let first = view.querySelector('.ai-reflow-block[data-block-id="1"]');
		assert.match(first.querySelector('.ai-reflow-translation').textContent, /译文/);
		assert.equal(win.getComputedStyle(first.querySelector('.ai-reflow-source')).display, 'none',
			'translation mode reads the translation alone');

		view.querySelector('.ai-reflow-mode[data-mode="bilingual"]').click();
		assert.equal(article.dataset.mode, 'bilingual');
		assert.notEqual(win.getComputedStyle(first.querySelector('.ai-reflow-source')).display, 'none');
		assert.notEqual(win.getComputedStyle(first.querySelector('.ai-reflow-translation')).display, 'none');

		// Cached with the conversion: reopening costs nothing
		let calls = chatStub.callCount;
		win.Zotero_Tabs.close(tabID);
		let again = await openView();
		await waitForCallback(() => again.querySelectorAll('.ai-reflow-block.has-translation').length === 6, 100, 50);
		assert.equal(chatStub.callCount, calls);
		assert.equal(again.querySelector('.ai-reflow-article').dataset.mode, 'translation',
			'a translation already made is what reopening shows');
	});

	it("should leave the reader toolbar to Reading Mode, with in-place translation only behind its pref", function () {
		let render = () => {
			let doc = new DOMParser().parseFromString('<html><head></head><body></body></html>', 'text/html');
			let appended = [];
			Zotero.Reader._dispatchEvent({
				type: 'renderToolbar',
				reader: { itemID: attachment.id },
				doc,
				append: (...nodes) => appended.push(...nodes)
			});
			return appended;
		};
		Ahafrog.AI.ReaderTranslate.init();
		let pref = Zotero.Prefs.get('ai.reader.inPlaceTranslation');
		try {
			Zotero.Prefs.set('ai.reader.inPlaceTranslation', false);
			let classes = render().map(n => n.className);
			assert.isFalse(classes.some(c => c.includes('ai-reflow-button')),
				'there is no separate reflow view to open: Reading Mode is the reflow');
			assert.isFalse(classes.some(c => c.includes('ai-translate-doc-button')),
				'in-place translation is retired from the toolbar');

			Zotero.Prefs.set('ai.reader.inPlaceTranslation', true);
			classes = render().map(n => n.className);
			assert.isTrue(classes.some(c => c.includes('ai-translate-doc-button')));
		}
		finally {
			if (pref === undefined) {
				Zotero.Prefs.clear('ai.reader.inPlaceTranslation');
			}
			else {
				Zotero.Prefs.set('ai.reader.inPlaceTranslation', pref);
			}
		}
	});
});
