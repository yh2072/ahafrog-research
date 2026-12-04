"use strict";
// 大纲 / Outline in a note (features/capture/note/src/outline.ts): off until
// asked for, lists the note's headings in order, follows edits, and says so
// when the note has none. In the engine's real host, in Chinese.

describe("ahafrog-note outline", function () {
	this.timeout(60000);
	var win, zp, savedLocale;

	before(async function () {
		savedLocale = Zotero.locale;
		Zotero.locale = 'zh-CN';
		win = await loadZoteroPane();
		zp = win.ZoteroPane;
		Zotero.Prefs.set('note.engine', 'ahafrog-note');
	});

	after(function () {
		Zotero.Prefs.clear('note.engine');
		win.close();
		Zotero.locale = savedLocale;
	});

	var openBlockNote = async function (html) {
		let item = await createDataObject('item', { itemType: 'note', note: html });
		await zp.selectItem(item.id);
		let noteEditor = win.document.getElementById('zotero-note-editor');
		while (noteEditor.item != item) {
			await Zotero.Promise.delay(50);
			noteEditor = win.document.getElementById('zotero-note-editor');
		}
		for (let i = 0; i < 150; i++) {
			let cw = noteEditor._iframe.contentWindow;
			let h = cw.wrappedJSObject.__ahafrogNoteHost;
			if (h && h.mounted && String(h.loadedItemID) === String(item.id)) {
				return { host: h, doc: cw.document, item };
			}
			await Zotero.Promise.delay(100);
		}
		throw new Error('host never mounted note ' + item.id);
	};

	var listed = doc => [...doc.querySelectorAll('#outline .outline-list li')].map(li => li.textContent);

	async function until(fn, what) {
		for (let i = 0; i < 40; i++) {
			if (fn()) {
				return;
			}
			await Zotero.Promise.delay(50);
		}
		assert.fail('timed out waiting for ' + what);
	}

	it("is off until opened, then lists the headings in order", async function () {
		let { host, doc, item } = await openBlockNote(
			'<div data-schema-version="9"><h1>连接组与动力学</h1><p>正文</p><h2>Methods</h2><h3>结果 Results</h3></div>');
		let panel = doc.getElementById('outline');
		assert.ok(panel, 'the panel is in the note');
		assert.isTrue(panel.hidden, 'off by default');
		assert.isFalse(host.outline.open);
		let toggle = doc.getElementById('outline-toggle');
		assert.equal(toggle.title, '显示 / 隐藏大纲');

		toggle.click();
		assert.isTrue(host.outline.open);
		assert.deepEqual(listed(doc), ['连接组与动力学', 'Methods', '结果 Results']);
		assert.equal(doc.querySelector('#outline .outline-title').textContent, '大纲');
		assert.isTrue(doc.querySelector('#outline .outline-empty').hidden);

		toggle.click();
		assert.isTrue(panel.hidden, 'and closes again');
		await item.eraseTx();
	});

	it("follows the note as it is edited", async function () {
		let { host, doc, item } = await openBlockNote(
			'<div data-schema-version="9"><h1>Intro</h1><p>body</p></div>');
		host.outline.toggle(true);
		assert.deepEqual(listed(doc), ['Intro']);

		// Typing into the heading (the first paragraph), the way the keyboard does
		assert.isTrue(host.insertText(' 引言'));
		await until(() => listed(doc)[0] == 'Intro 引言', 'the edited heading');

		// Blocks written into the note -- the path a 问问文库 answer takes
		host.insertFragment('<h2>新的一节</h2><p>answer text</p>');
		await until(() => listed(doc).length == 2, 'the new heading');
		assert.deepEqual(listed(doc), ['Intro 引言', '新的一节']);
		await item.eraseTx();
	});

	it("says what to do in an empty note", async function () {
		let { host, doc, item } = await openBlockNote('<div data-schema-version="9"><p></p></div>');
		host.outline.toggle(true);
		assert.deepEqual(listed(doc), []);
		let empty = doc.querySelector('#outline .outline-empty');
		assert.isFalse(empty.hidden);
		assert.include(empty.textContent, '一级标题');
		await item.eraseTx();
	});

	it("can be opened from the slash menu", async function () {
		let { host, item } = await openBlockNote('<p>x</p>');
		let outline = host.slashMenuItems().find(i => (i.nameSource || i.name) == 'Outline');
		assert.ok(outline, 'a slash item for the outline');
		assert.equal(outline.name, '大纲');
		let ask = host.slashMenuItems().find(i => (i.nameSource || i.name) == 'Ask your library');
		assert.equal(ask.name, '问问文库', 'the item the empty note points at, in the same words');
		await item.eraseTx();
	});
});
