"use strict";

// Translation, Markdown and the PDF's own outline inside the reader's Reading
// Mode, end to end: a real reader, Reading Mode switched on the way its
// toolbar switch does it, and a stubbed model. What matters is that the
// additions land on Reading Mode's own page and state, not on a view of ours.
describe("Ahafrog.AI.ReadingMode", function () {
	var win, item, attachment, reader, chatStub, ledgerStub;

	before(async function () {
		this.timeout(60000);
		win = await loadZoteroPane();
		item = await createDataObject('item', { title: 'Reflow Test Paper on Two Columns' });
		attachment = await importFileAttachment('reflow_two_column.pdf', { parentID: item.id });
		await Ahafrog.AI.Reflow.clearCache(attachment);
	});

	after(async function () {
		chatStub?.restore();
		ledgerStub?.restore();
		for (let r of Zotero.Reader._readers) {
			r.close();
		}
		Zotero.Prefs.clear('ai.reader.readingModeTranslation');
		await Ahafrog.AI.Reflow.clearCache(attachment);
		if (item) await item.eraseTx();
		win.close();
	});

	function outlineTitles(items) {
		return [...items].map(i => [i.title, outlineTitles(i.items || [])]);
	}

	it("should add its bar, the PDF's outline and heading levels to Reading Mode", async function () {
		this.timeout(120000);
		await Zotero.FileHandlers.open(attachment);
		reader = Zotero.Reader.getByTabID(win.Zotero_Tabs.selectedID);
		await reader._waitForReader();
		await waitForCallback(() => {
			let viewerDoc = Ahafrog.AI.ReaderPageGeometry.getViewerDocument(reader);
			return !!viewerDoc?.defaultView?.wrappedJSObject?.PDFViewerApplication?.pdfDocument;
		}, 250, 60);

		await reader._internalReader._handleReadingModeEnabledChange(true);
		let sdtDoc;
		await waitForCallback(() => {
			sdtDoc = Ahafrog.AI.ReadingMode.documentsFor(reader)[0];
			return !!Ahafrog.AI.ReadingMode.stateFor(sdtDoc)?.doc;
		}, 250, 120);

		let bar = sdtDoc.getElementById('af-rm-bar');
		assert.ok(bar, 'the controls live on the Reading Mode page');
		assert.lengthOf(bar.querySelectorAll('.af-rm-mode'), 3);
		for (let cls of ['af-rm-translate', 'af-rm-copy', 'af-rm-save', 'af-rm-rebuild']) {
			assert.ok(bar.querySelector('.' + cls), cls);
		}

		// The reader's own outline now is the PDF's bookmarks, nested as they
		// are, each leading to its heading on the Reading Mode page
		let state = Ahafrog.AI.ReadingMode.stateFor(sdtDoc);
		assert.equal(state.doc.outlineSource, 'pdf');
		await waitForCallback(() => reader._internalReader._state.outline?.[0]?.__af, 100, 50);
		let outline = reader._internalReader._state.outline;
		assert.deepEqual(outlineTitles(outline), [
			['1 Introduction', []],
			['2 Methods', [['2.1 Data', []]]],
			['3 Results', []],
			['4 Conclusion', []]
		]);
		let data = outline[1].items[0];
		let heading = sdtDoc.querySelector(data.location.href);
		assert.ok(heading, 'the entry leads to a block on the page');
		assert.include(heading.textContent, '2.1 Data');
		assert.equal(heading.dataset.afLevel, '2', 'Reading Mode draws every heading alike; the level is ours');
	});

	it("should translate in place of the source, or paragraph by paragraph under it", async function () {
		this.timeout(60000);
		let sdtDoc = Ahafrog.AI.ReadingMode.documentsFor(reader)[0];
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ messages }) => {
			let count = (messages[1].content.match(/^\[\d+\]/gm) || []).length;
			if (!count) {
				return '单段译文';
			}
			return Array.from({ length: count }, (_, i) => `[${i + 1}] 译文${i + 1}`).join('\n\n');
		});
		ledgerStub = sinon.stub(Ahafrog.AI.Ledger, 'record').resolves('event');

		await Ahafrog.AI.ReadingMode.translate(sdtDoc);
		let content = sdtDoc.getElementById('sdt-content');
		assert.isTrue(content.classList.contains('af-rm-translation-mode'));
		let state = Ahafrog.AI.ReadingMode.stateFor(sdtDoc);
		let para = state.doc.blocks.find(b => b.text.includes('PARA-L1 begins'));
		let source = sdtDoc.getElementById('sdt-' + para.refs[0]);
		let translation = sdtDoc.querySelector(`.af-rm-translation[data-af-for="${para.refs[0]}"]`);
		assert.ok(translation, 'the translation sits on the Reading Mode page');
		assert.match(translation.textContent, /译文/);
		let view = sdtDoc.defaultView;
		assert.equal(view.getComputedStyle(source).height, '0px',
			'the source folds away, but stays in place for the outline to land on');
		assert.notEqual(view.getComputedStyle(translation).display, 'none');
		assert.isTrue(ledgerStub.called, 'a translation is recorded in the ledger');

		Ahafrog.AI.ReadingMode.setMode(sdtDoc, 'bilingual');
		assert.notEqual(view.getComputedStyle(source).height, '0px');
		assert.notEqual(view.getComputedStyle(translation).display, 'none');

		Ahafrog.AI.ReadingMode.setMode(sdtDoc, 'source');
		assert.equal(view.getComputedStyle(translation).display, 'none');

		// Cached with the conversion: nothing is sent twice
		let calls = chatStub.callCount;
		await Ahafrog.AI.ReadingMode.translate(sdtDoc);
		assert.equal(chatStub.callCount, calls);
	});

	it("should export the document as Markdown, and keep it as a note", async function () {
		this.timeout(30000);
		let sdtDoc = Ahafrog.AI.ReadingMode.documentsFor(reader)[0];
		Ahafrog.AI.ReadingMode.setMode(sdtDoc, 'source');
		let markdown = Ahafrog.AI.ReadingMode.markdown(sdtDoc);
		assert.match(markdown, /^## 2\.1 Data$/m);
		assert.isBelow(markdown.indexOf('PARA-L2 begins'), markdown.indexOf('PARA-R1 begins'));

		Ahafrog.AI.ReadingMode.setMode(sdtDoc, 'translation');
		assert.include(Ahafrog.AI.ReadingMode.markdown(sdtDoc), '译文');

		Ahafrog.AI.ReadingMode.setMode(sdtDoc, 'source');
		let note = await Ahafrog.AI.ReadingMode.saveNote(sdtDoc);
		assert.ok(note);
		assert.equal(note.parentID, item.id);
		assert.include(note.getNote(), '2.1 Data');
	});

	it("should give the reader its own outline back when Reading Mode is switched off", async function () {
		this.timeout(30000);
		await reader._internalReader._handleReadingModeEnabledChange(false);
		await waitForCallback(() => !Ahafrog.AI.ReadingMode.documentsFor(reader).length, 100, 50);
		let outline = reader._internalReader._state.outline || [];
		assert.isFalse(!!outline[0]?.__af, 'the replaced outline goes with Reading Mode');
	});
});
