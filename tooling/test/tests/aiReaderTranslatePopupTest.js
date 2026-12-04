"use strict";

// The selection popup. The translation gets its own space under the actions
// once there is one; before that the original is not repeated -- it is
// already highlighted on the page -- and the button toggles between the two.
describe("Ahafrog.AI.ReaderTranslate popup", function () {
	var chatStub, saveStub;

	// afterEach, not a finally inside the test: a test that times out is
	// abandoned by mocha while its own body keeps running, so cleanup written
	// as `finally` can outlive the test and leave a stub standing in front of
	// whatever runs next.
	afterEach(function () {
		chatStub?.restore();
		saveStub?.restore();
		chatStub = saveStub = null;
		Ahafrog.AI.Translate.clearCache();
	});

	// The reader hands a handler a document, an append function and the
	// selection. Standing that up directly keeps this about the popup rather
	// than about waiting for a PDF to render.
	function renderPopup(text) {
		let doc = new DOMParser().parseFromString('<html><head></head><body></body></html>', 'text/html');
		let appended = [];
		Zotero.Reader._dispatchEvent({
			type: 'renderTextSelectionPopup',
			reader: {},
			doc,
			params: { annotation: { text } },
			append: (...nodes) => appended.push(...nodes)
		});
		// Other features (paraphrase, practice) add to the same popup, so the
		// translation's container is found by what it is, not where it is
		return { doc, container: appended.find(n => n.classList?.contains('ai-translate')) };
	}

	it("should replace the passage with its translation, and back again", async function () {
		Ahafrog.AI.ReaderTranslate.init();
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('这是译文。');

		let { doc, container } = renderPopup('This is the source.');
		assert.ok(container, 'the popup handler must render something');

		let passage = container.querySelector('.ai-translate-passage');
		let button = container.querySelector('.ai-translate-button');
		assert.isTrue(passage.hidden,
			'nothing is repeated in the popup before there is a translation');

		button.click();
		await waitForCallback(() => passage.textContent === '这是译文。', 50, 5);
		assert.equal(passage.textContent, '这是译文。',
			'the translation takes the passage\'s place rather than stacking under it');
		assert.isFalse(passage.hidden);

		// The button is now the way back to the source
		button.click();
		assert.equal(passage.textContent, 'This is the source.');
		button.click();
		assert.equal(passage.textContent, '这是译文。');

		// Styles have to reach a document that loads none of ours
		assert.ok(doc.getElementById('ai-translate-popup-style'),
			'reader.html loads the reader bundle stylesheet, not the app\'s');
	});

	it("should offer to keep a passage only once there is one to keep", async function () {
		Ahafrog.AI.ReaderTranslate.init();
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('存下来的译文。');
		let item = await createDataObject('item', { title: 'Quotable paper' });
		let attachment = await importFileAttachment('test.pdf', { parentID: item.id });
		saveStub = sinon.stub(Ahafrog.AI.TranslationNote, 'savePassage').resolves();

		try {
			let doc = new DOMParser().parseFromString('<html><body></body></html>', 'text/html');
			let appended = [];
			Zotero.Reader._dispatchEvent({
				type: 'renderTextSelectionPopup',
				reader: { itemID: attachment.id },
				doc,
				params: { annotation: { text: 'A quotable sentence.', pageLabel: '4' } },
				append: (...nodes) => appended.push(...nodes)
			});
			let container = appended.find(n => n.classList?.contains('ai-translate'));
			let save = container.querySelector('.ai-translate-save-button');
			assert.isTrue(save.hidden, 'nothing to save before anything is translated');

			let passage = container.querySelector('.ai-translate-passage');
			container.querySelector('.ai-translate-button').click();
			await waitForCallback(() => !save.hidden, 50, 5);

			save.click();
			await waitForCallback(() => saveStub.called, 50, 5);
			let [, arg] = saveStub.firstCall.args;
			assert.equal(arg.source, 'A quotable sentence.', 'the original is the point of saving');
			assert.equal(arg.text, '存下来的译文。');
			assert.equal(arg.annotation.pageLabel, '4',
				'the selection travels with it, or the note cannot navigate back');
			assert.equal(passage.textContent, '存下来的译文。');
		}
		finally {
			await item.eraseTx();
		}
	});

	it("should say what went wrong instead of leaving a dead button", async function () {
		Ahafrog.AI.ReaderTranslate.init();
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').rejects(new Error('no provider configured'));

		let { container } = renderPopup('Another passage.');
		let button = container.querySelector('.ai-translate-button');
		let note = container.querySelector('.ai-translate-note');

		button.click();
		await waitForCallback(() => !note.hidden, 50, 5);
		assert.include(note.textContent, 'no provider configured');
		assert.isFalse(button.disabled, 'a failure must leave the button usable');
	});
});
