"use strict";
// What a note in the block editor says has to be what is saved, and what it
// cites has to open at the cited place. Each case here was wrong in a way the
// screen did not show: an outline's sub-points missing from the saved HTML,
// the app's note font ignored, a citation that opened nothing.

describe("ahafrog-note fidelity", function () {
	var win, zp;

	// What extensions.zotero.note.fontFamily still defaults to, from stock
	// Zotero: Latin only, no Chinese face anywhere in it.
	const STOCK_NOTE_STACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", '
		+ '"Helvetica Neue", Helvetica, Arial, sans-serif';

	before(async function () {
		win = await loadZoteroPane();
		zp = win.ZoteroPane;
		Zotero.Prefs.set('note.engine', 'ahafrog-note');
	});

	after(function () {
		Zotero.Prefs.clear('note.engine');
		Zotero.Prefs.clear('note.fontSize');
		Zotero.Prefs.clear('note.fontFamily');
		win.close();
	});

	var openBlockNote = async function (html, parentItemID) {
		let item = await createDataObject('item', { itemType: 'note', note: html, parentItemID });
		await zp.selectItem(item.id);
		let noteEditor = win.document.getElementById('zotero-note-editor');
		while (noteEditor.item != item) {
			await Zotero.Promise.delay(50);
			noteEditor = win.document.getElementById('zotero-note-editor');
		}
		for (let i = 0; i < 150; i++) {
			let h = noteEditor._iframe.contentWindow.wrappedJSObject.__ahafrogNoteHost;
			if (h && h.mounted && String(h.loadedItemID) === String(item.id)) {
				return { host: h, item, noteEditor };
			}
			await Zotero.Promise.delay(100);
		}
		throw new Error('host never mounted note ' + item.id);
	};

	it("keeps a nested list nested through the engine", async function () {
		this.timeout(60000);
		let inner = '<ul><li>Claim<ul><li>Evidence A</li><li>Evidence B</li></ul></li><li>Next</li></ul>';
		let { host } = await openBlockNote(`<div data-schema-version="9">${inner}</div>`);
		assert.equal(host.exportHtml(), `<div data-schema-version="9">${inner}</div>`);
	});

	it("does not run the paragraphs of a list item together", async function () {
		this.timeout(60000);
		let { host } = await openBlockNote(
			'<div data-schema-version="9"><ul><li><p>First point</p><p>its detail</p></li></ul></div>');
		let html = host.exportHtml();
		assert.notInclude(html, 'First pointits detail');
		assert.include(html, 'its detail');
	});

	it("draws the note in the app's note font, and follows a change to it", async function () {
		this.timeout(60000);
		Zotero.Prefs.set('note.fontSize', '19');
		Zotero.Prefs.set('note.fontFamily', 'Georgia');
		let { host } = await openBlockNote('<div data-schema-version="9"><p>x</p></div>');
		for (let i = 0; i < 50 && host.fontState().base != '19px'; i++) {
			await Zotero.Promise.delay(50);
		}
		assert.equal(host.fontState().base, '19px');
		assert.include(host.fontState().family, 'Georgia');

		Zotero.Prefs.set('note.fontSize', '13');
		for (let i = 0; i < 50 && host.fontState().base != '13px'; i++) {
			await Zotero.Promise.delay(50);
		}
		assert.equal(host.fontState().base, '13px');
	});

	it("leaves a note on the app's face when no note font was chosen", async function () {
		this.timeout(60000);
		// note.fontFamily shipped with stock Zotero's default: a Latin-only
		// system stack. boot.ts puts whatever arrives IN FRONT of the app's
		// face, so that default quietly took the Latin half of every note away
		// from Settings -> 界面字体 and left it in the system font, while the
		// Chinese around it followed the setting. One line, two typefaces.
		// Nothing in this fork's Settings offers the pref, so the only way to
		// see it was to read a note.
		Zotero.Prefs.clear('note.fontFamily');
		let { noteEditor, host } = await openBlockNote(
			'<div data-schema-version="9"><p>Handgloves 2026 的研究</p></div>');
		for (let i = 0; i < 50 && !host.fontState().family.includes('AF '); i++) {
			await Zotero.Promise.delay(50);
		}
		// fontState reads the resolved value, so this is the whole stack the
		// note ends up with. It has to BEGIN with the app's face: the bug was
		// not that the face was missing but that a Latin-only stack sat in
		// front of it, which only shows on the Latin half of a line.
		assert.match(host.fontState().family, /^"?AF WenKai"?,/,
			'a stack of its own is still forced in front of the app face');

		let doc = noteEditor._iframe.contentDocument;
		let view = doc.defaultView;
		let root = doc.getElementById('page-root') || doc.documentElement;
		let family = view.getComputedStyle(root).fontFamily;
		assert.include(family, 'AF WenKai', 'the note reads the app face');

		// And it renders in it. font-display: swap means an unloaded face
		// measures as the fallback, which is the thing being told apart.
		await doc.fonts.load('40px "AF WenKai Text"');
		let width = (stack) => {
			let el = doc.createElement('div');
			el.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;'
				+ 'font-size:40px;font-family:' + stack;
			el.textContent = 'Handgloves 2026';
			doc.body.append(el);
			let w = el.getBoundingClientRect().width;
			el.remove();
			return w;
		};
		assert.notEqual(width(family), width(STOCK_NOTE_STACK),
			'Latin in a note is still being drawn in the system face');
	});

	describe("a citation's page", function () {
		it("is the locator when the locator is a page", function () {
			let label = Zotero.EditorInstance.citationPageLabel;
			assert.equal(label({ locator: '12' }), '12');
			assert.equal(label({ locator: '12', label: 'page' }), '12');
			assert.equal(label({ locator: 'xiv' }), 'xiv');
		});

		it("is the first page of a range", function () {
			let label = Zotero.EditorInstance.citationPageLabel;
			assert.equal(label({ locator: '12-15' }), '12');
			assert.equal(label({ locator: '12–15' }), '12');
			assert.equal(label({ locator: '12, 18' }), '12');
		});

		it("is nothing for a chapter, a figure or no locator", function () {
			let label = Zotero.EditorInstance.citationPageLabel;
			// Opened as a page, chapter 3 lands on page 3: the wrong passage
			assert.isNull(label({ locator: '3', label: 'chapter' }));
			assert.isNull(label({ locator: '2', label: 'figure' }));
			assert.isNull(label({}));
			assert.isNull(label({ locator: '' }));
		});
	});

	it("writes a citation's library text as text, not markup", function () {
		let html = Zotero.EditorInstanceUtilities.formatCitation({
			citationItems: [{ itemData: { title: 'Why <i>p</i> < 0.05 & more' }, locator: '3' }]
		});
		assert.include(html, 'Why &lt;i&gt;p&lt;/i&gt; &lt; 0.05 &amp; more');
		assert.notInclude(html, '<i>');
	});

	describe("a quoted annotation", function () {
		var paper, pdf, encoded;

		before(async function () {
			paper = await createDataObject('item', { title: 'Annotated paper' });
			pdf = await importPDFAttachment(paper);
			encoded = encodeURIComponent(JSON.stringify({
				attachmentURI: Zotero.URI.getItemURI(pdf),
				annotationKey: 'ANNOTKEY',
				color: '#ff6666',
				pageLabel: '5',
				position: { pageIndex: 4, rects: [[10, 10, 50, 20]] }
			}));
		});

		it("is drawn in its colour and saved as it came", async function () {
			this.timeout(60000);
			let inner = `<p><span class="highlight" data-annotation="${encoded}">“the <strong>key</strong> result”</span> and mine</p>`;
			let { host, noteEditor } = await openBlockNote(`<div data-schema-version="9">${inner}</div>`);
			let doc = noteEditor._iframe.contentDocument;
			let el;
			for (let i = 0; i < 50 && !(el = doc.querySelector('ahafrog-annotation')); i++) {
				await Zotero.Promise.delay(50);
			}
			assert.ok(el, 'the quote renders as an annotation');
			assert.include(el.style.backgroundColor.replace(/\s/g, ''), 'rgba(255,102,102', 'in its own colour');
			assert.ok(el.querySelector('strong, [style*="font-weight"]'), 'marks inside the quote still render');
			assert.equal(host.exportHtml(), `<div data-schema-version="9">${inner}</div>`);
		});

		it("opens its PDF at the passage on Cmd/Ctrl-click, and not on a plain click", async function () {
			this.timeout(60000);
			let { noteEditor } = await openBlockNote(
				`<div data-schema-version="9"><p><span class="underline" data-annotation="${encoded}">quoted</span></p></div>`);
			let doc = noteEditor._iframe.contentDocument;
			let win2 = noteEditor._iframe.contentWindow;
			let el;
			for (let i = 0; i < 50 && !(el = doc.querySelector('ahafrog-annotation')); i++) {
				await Zotero.Promise.delay(50);
			}
			assert.ok(el);
			let viewPDF = sinon.stub(Zotero.getActiveZoteroPane(), 'viewPDF').resolves();
			try {
				el.dispatchEvent(new win2.MouseEvent('click', { bubbles: true }));
				await Zotero.Promise.delay(300);
				assert.isFalse(viewPDF.called, 'a plain click is a click into the text');

				let mod = Zotero.isMac ? { metaKey: true } : { ctrlKey: true };
				el.dispatchEvent(new win2.MouseEvent('click', Object.assign({ bubbles: true }, mod)));
				for (let i = 0; i < 50 && !viewPDF.called; i++) {
					await Zotero.Promise.delay(50);
				}
				assert.isTrue(viewPDF.calledOnce);
				assert.equal(viewPDF.firstCall.args[0], pdf.id);
				assert.deepEqual(viewPDF.firstCall.args[1].position.pageIndex, 4);
			}
			finally {
				viewPDF.restore();
			}
		});
	});

	it("keeps the user's edits when a change lands from elsewhere mid-edit, and files the other version", async function () {
		this.timeout(60000);
		let parent = await createDataObject('item', { title: 'Paper with a note' });
		let { host, item, noteEditor } = await openBlockNote(
			'<div data-schema-version="9"><p>Draft</p></div>', parent.id);
		let doc = noteEditor._iframe.contentDocument;
		doc.dispatchEvent(new noteEditor._iframe.contentWindow.InputEvent('beforeinput', { bubbles: true }));
		host.insertText(' typed by the user');

		item.setNote('<div data-schema-version="9"><p>Written by an agent</p></div>');
		await item.saveTx();

		let copy;
		for (let i = 0; i < 100; i++) {
			copy = Zotero.Items.get(parent.getNotes()).find(n => n.id != item.id);
			if (copy && item.getNote().includes('typed by the user')) {
				break;
			}
			await Zotero.Promise.delay(100);
		}
		assert.include(item.getNote(), 'Draft typed by the user', "the user's version is the note");
		assert.notInclude(item.getNote(), 'Written by an agent');
		assert.ok(copy, 'the other version is filed beside it');
		assert.include(copy.getNote(), 'Written by an agent');
	});

	// It did, in the app: typing "/" in a note filed a copy titled "(the
	// version written elsewhere)" holding exactly what the user had typed
	it("does not file the editor's own save as a version from elsewhere", async function () {
		this.timeout(60000);
		let parent = await createDataObject('item', { title: 'Paper with a note' });
		let { host, item, noteEditor } = await openBlockNote(
			'<div data-schema-version="9"><p>Draft</p></div>', parent.id);
		let win = noteEditor._iframe.contentWindow;
		let doc = noteEditor._iframe.contentDocument;
		doc.dispatchEvent(new win.InputEvent('beforeinput', { bubbles: true }));
		host.insertText(' one');
		for (let i = 0; i < 100 && !item.getNote().includes('Draft one'); i++) {
			await Zotero.Promise.delay(100);
		}
		let saved = item.getNote();
		assert.include(saved, 'Draft one');

		// The user goes on typing, and that is saved too; then the earlier
		// save comes back, as from a second editor on the note or a sync
		doc.dispatchEvent(new win.InputEvent('beforeinput', { bubbles: true }));
		host.insertText(' two');
		for (let i = 0; i < 100 && !item.getNote().includes('Draft one two'); i++) {
			await Zotero.Promise.delay(100);
		}
		item.setNote(saved);
		await item.saveTx();
		for (let i = 0; i < 100 && !item.getNote().includes('Draft one two'); i++) {
			await Zotero.Promise.delay(100);
		}
		// And the same text the note already shows, from elsewhere
		item.setNote(item.getNote() + ' ');
		await item.saveTx();
		await Zotero.Promise.delay(1500);
		assert.include(host.exportHtml(), 'Draft one two', 'what the user typed stays on screen');
		assert.include(item.getNote(), 'Draft one two');
		assert.lengthOf(parent.getNotes(), 1, 'no copy is filed');
	});

	// An AI conversation note was found holding its four turns in the
	// wrapper and "<p></p>" for a body: opening it and pressing Cmd-Z undid
	// the import itself, and the empty page was saved
	it("does not undo a note away: opening it is not an edit", async function () {
		this.timeout(60000);
		let html = '<div data-schema-version="9" data-ai-conversation="%5B%5D">'
			+ '<h1>AI: a paper</h1><h2>Q</h2><p>Is there code?</p></div>';
		let { host, item } = await openBlockNote(html);
		assert.isFalse(host.undoState().managerCanUndo, 'the opened note is in the undo history');
		host.forceUndo();
		await Zotero.Promise.delay(600);
		assert.include(host.exportHtml(), 'Is there code?');

		// What the user did is still undoable, back to the note as opened
		host.insertText(' typed');
		await Zotero.Promise.delay(600);
		assert.isTrue(host.undo());
		await Zotero.Promise.delay(1500);
		assert.include(host.exportHtml(), 'Is there code?');
		assert.notInclude(host.exportHtml(), 'typed');
		assert.include(item.getNote(), 'AI: a paper');
	});

	it("applies a change from elsewhere when the user is not editing", async function () {
		this.timeout(60000);
		let { item, noteEditor } = await openBlockNote('<div data-schema-version="9"><p>Old</p></div>');
		await Zotero.Promise.delay(3500);
		item.setNote('<div data-schema-version="9"><p>New from elsewhere</p></div>');
		await item.saveTx();
		let host;
		for (let i = 0; i < 100; i++) {
			host = noteEditor._iframe.contentWindow.wrappedJSObject.__ahafrogNoteHost;
			if ((host.exportHtml() || '').includes('New from elsewhere')) {
				break;
			}
			await Zotero.Promise.delay(100);
		}
		assert.include(host.exportHtml(), 'New from elsewhere');
		assert.include(item.getNote(), 'New from elsewhere');
	});

	it("writes an image's caption into the note, and opens it under the image again", async function () {
		this.timeout(60000);
		let note = await createDataObject('item', { itemType: 'note', note: '<p>x</p>' });
		let bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 218, 99, 252, 207, 192, 80, 15, 0, 4, 133, 1, 128, 132, 169, 140, 33, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
		let att = await Zotero.Attachments.importEmbeddedImage({
			blob: new Blob([bytes], { type: 'image/png' }), parentItemID: note.id });
		note.setNote(`<div data-schema-version="9"><figure><img data-attachment-key="${att.key}"/><figcaption>Fig. 1: before</figcaption></figure></div>`);
		await note.saveTx();
		await zp.selectItem(note.id);
		let ne = win.document.getElementById('zotero-note-editor');
		while (ne.item != note) {
			await Zotero.Promise.delay(50);
			ne = win.document.getElementById('zotero-note-editor');
		}
		let caption = null;
		for (let i = 0; i < 100; i++) {
			caption = await ne._iframe.contentWindow.eval(`(() => {
				const store = window.__ahafrogNoteHost?.store;
				const img = store?.getModelsByFlavour('affine:image')[0];
				return img ? img.props.caption : null;
			})()`);
			if (caption) {
				break;
			}
			await Zotero.Promise.delay(100);
		}
		assert.equal(caption, 'Fig. 1: before', 'the native image carries the caption it was saved with');

		await ne._iframe.contentWindow.eval(`(() => {
			const store = window.__ahafrogNoteHost.store;
			const img = store.getModelsByFlavour('affine:image')[0];
			store.updateBlock(img, { caption: 'Fig. 1: after <edit>' });
		})()`);
		for (let i = 0; i < 100 && !note.getNote().includes('after'); i++) {
			await Zotero.Promise.delay(100);
		}
		assert.include(note.getNote(),
			`<figure><img data-attachment-key="${att.key}"`);
		assert.include(note.getNote(), '<figcaption>Fig. 1: after &lt;edit&gt;</figcaption></figure>');
	});

	it("opens a cited PDF at the cited page when its citation is clicked", async function () {
		this.timeout(60000);
		let paper = await createDataObject('item', { title: 'Cited paper' });
		let pdf = await importPDFAttachment(paper);
		let { noteEditor } = await openBlockNote('<div data-schema-version="9"><p>x</p></div>');
		let instance = noteEditor._editorInstance;
		let viewPDF = sinon.stub(Zotero.getActiveZoteroPane(), 'viewPDF').resolves();
		let select = sinon.stub(instance, '_showInLibrary');
		try {
			let uris = [Zotero.URI.getItemURI(paper)];
			await instance._onAhafrogShowCitationItem({
				citation: { citationItems: [{ uris, locator: '7-9' }], properties: {} }
			});
			assert.isTrue(viewPDF.calledOnce, 'the PDF was not opened');
			assert.equal(viewPDF.firstCall.args[0], pdf.id);
			assert.deepEqual(viewPDF.firstCall.args[1], { pageLabel: '7' });
			assert.isFalse(select.called);

			// A chapter is not a page: show the item instead
			viewPDF.resetHistory();
			await instance._onAhafrogShowCitationItem({
				citation: { citationItems: [{ uris, locator: '3', label: 'chapter' }], properties: {} }
			});
			assert.isFalse(viewPDF.called);
			assert.isTrue(select.calledOnce);
			assert.deepEqual(select.firstCall.args[0], [paper.id]);
		}
		finally {
			viewPDF.restore();
			select.restore();
		}
	});
});
