"use strict";

describe("Note Editor", function () {
	var win, zp;
	
	before(function* () {
		win = yield loadZoteroPane();
		zp = win.ZoteroPane;
	});
	
	after(function () {
		win.close();
	});
	
	// Everything below the block-engine describe tests the legacy ProseMirror
	// editor, and was written when legacy was what `note.engine` defaulted to.
	// It no longer is (defaults/preferences/zotero.js:126 says ahafrog-note), so
	// a suite that does not say which engine it wants silently gets the other
	// one and waits forever for a selector that engine never renders. Which
	// editor a test is about is part of the test, not part of the environment.
	var useLegacyEngine = function () {
		// beforeEach, not before: the harness resets prefs between tests
		beforeEach(function () {
			Zotero.Prefs.set('note.engine', 'legacy');
		});
	};

	var waitForNoteEditor = async function (item) {
		var noteEditor = win.document.getElementById('zotero-note-editor');
		while (noteEditor.item != item) {
			Zotero.debug("Waiting for note editor");
			await Zotero.Promise.delay(50);
			noteEditor = win.document.getElementById('zotero-note-editor');
		}
		return new Zotero.Promise((resolve, reject) => {
			noteEditor.onInit(() => resolve(noteEditor));
		});
	};

	// 建一条笔记、选中它、等编辑器就绪，返回 iframe 里的 window。
	// waitForCallback 的 timeout 参数单位是秒（support.js 里是 timeout*1000）。
	var openNote = async function (html) {
		var item = await createDataObject('item', { itemType: 'note', note: html });
		await zp.selectItem(item.id);
		var noteEditor = await waitForNoteEditor(item);
		var editorWindow = noteEditor._iframe.contentWindow;
		await waitForCallback(
			() => editorWindow.document.querySelector('.ProseMirror'),
			50,
			5
		);
		return editorWindow;
	};

	// 真实按键无法跨 chrome/content 边界模拟：doc.execCommand('insertText') 在
	// iframe 里什么都不做（已验证 textContent 仍为空），而 Zotero 注入的
	// zoteroExecCommand 只放行 cut/copy/paste（editorInstance.js:101）。
	// 所以这里从文档状态那一侧驱动 -- 插入文本用的是 ProseMirror 处理完输入之后
	// 走的同一条路径，覆盖 plugin.update() → popup state → React 渲染这一整链，
	// 但不覆盖浏览器把按键变成文本的那一步。
	var typeInEditor = async function (editorWindow, text) {
		var view = editorWindow.wrappedJSObject._currentEditorInstance._editorCore.view;
		view.focus();
		view.dispatch(view.state.tr.insertText(text));
		await Zotero.Promise.delay(200);
		return view;
	};

	describe("Slash menu", function () {
		useLegacyEngine();

		it("should open when '/' is at the cursor in an empty paragraph", async function () {
			var editorWindow = await openNote('<p></p>');
			var doc = editorWindow.document;

			await typeInEditor(editorWindow, '/');

			await waitForCallback(() => doc.querySelector('.slash-menu-popup'), 50, 5);
			assert.ok(doc.querySelector('.slash-menu-popup'));
			// Phase A：组标题应出现（Style / List / Insert / Callout）
			var groups = doc.querySelectorAll('.slash-menu-popup .af-menu-group-name');
			assert.isAtLeast(groups.length, 4, 'expected Style/List/Insert/Callout group headers');
		});

		it("should filter as the query grows", async function () {
			var editorWindow = await openNote('<p></p>');
			var doc = editorWindow.document;

			await typeInEditor(editorWindow, '/表格');

			await waitForCallback(() => doc.querySelector('.slash-menu-popup'), 50, 5);
			var items = doc.querySelectorAll('.slash-menu-popup .af-menu-item');
			assert.lengthOf(items, 1, 'only the table item matches 表格');
		});

		it("should stay closed inside a URL", async function () {
			var editorWindow = await openNote('<p></p>');
			var doc = editorWindow.document;

			await typeInEditor(editorWindow, 'https:/');

			// 给它足够时间去弹 -- 它不该弹
			await Zotero.Promise.delay(500);
			assert.notOk(doc.querySelector('.slash-menu-popup'));
		});

		it("should open after chinese punctuation", async function () {
			var editorWindow = await openNote('<p></p>');
			var doc = editorWindow.document;

			await typeInEditor(editorWindow, '用了这个方法。/');

			await waitForCallback(() => doc.querySelector('.slash-menu-popup'), 50, 5);
			assert.ok(doc.querySelector('.slash-menu-popup'));
		});
	});

	describe("Table popup", function () {
		useLegacyEngine();

		it("should appear on desktop when the caret is inside a table", async function () {
			// 以前 TablePopup 只挂在 ios/web 上，桌面用户选中表格后没有任何增删行列入口
			var editorWindow = await openNote('<p></p>');
			var doc = editorWindow.document;
			var editorCore = editorWindow.wrappedJSObject._currentEditorInstance._editorCore;

			editorCore.pluginState.table.insertTable(2, 2);
			assert.isTrue(editorCore.pluginState.table.isTableSelected(),
				'insertTable should leave the caret inside the table');

			await waitForCallback(() => doc.querySelector('.table-popup'), 50, 5);
			assert.ok(doc.querySelector('.table-popup'), 'table popup missing on desktop');
			assert.isAtLeast(doc.querySelectorAll('.table-popup button').length, 7,
				'expected insert/delete row/column/table controls');
		});

		it("should show hover add controls that insert a row", async function () {
			var editorWindow = await openNote('<p></p>');
			var doc = editorWindow.document;
			var editorCore = editorWindow.wrappedJSObject._currentEditorInstance._editorCore;

			editorCore.pluginState.table.insertTable(2, 2);
			await waitForCallback(() => doc.querySelector('.table-add-row'), 50, 5);
			assert.ok(doc.querySelector('.table-add-row'));
			assert.ok(doc.querySelector('.table-add-column'));

			var rowsBefore = doc.querySelectorAll('.tableWrapper tr').length;
			doc.querySelector('.table-add-row').dispatchEvent(
				new editorWindow.MouseEvent('mousedown', { bubbles: true, cancelable: true })
			);
			await waitForCallback(
				() => doc.querySelectorAll('.tableWrapper tr').length > rowsBefore,
				50,
				5
			);
			assert.isAbove(doc.querySelectorAll('.tableWrapper tr').length, rowsBefore);
		});
	});

	describe("Insert menu", function () {
		useLegacyEngine();

		it("should be visible on desktop", async function () {
			// 回归防护：这个菜单原本是 ['ios','web'].includes(viewMode) 才渲染，
			// 桌面用户因此完全没有可见的插入入口
			var editorWindow = await openNote('<p></p>');
			var doc = editorWindow.document;

			await waitForCallback(() => doc.querySelector('.insert-dropdown'), 50, 5);
			assert.ok(doc.querySelector('.insert-dropdown'));
		});

		it("should keep the toolbar on a single row", async function () {
			// 上一次加按钮把搜索按钮挤到了第二行，而当时的测试只断言"按钮存在"，
			// 全绿但界面是坏的。这条锁住布局本身。
			var editorWindow = await openNote('<p></p>');
			var doc = editorWindow.document;

			await waitForCallback(() => doc.querySelector('.toolbar .middle'), 50, 5);
			var children = [...doc.querySelector('.toolbar .middle').children];
			var tops = children.map(c => Math.round(c.getBoundingClientRect().top));
			var rows = new Set(tops);
			assert.equal(rows.size, 1,
				`toolbar wrapped into ${rows.size} rows; tops=${JSON.stringify(tops)}`);
		});

		it("should expose bold and italic on the toolbar", async function () {
			var editorWindow = await openNote('<p></p>');
			var doc = editorWindow.document;

			await waitForCallback(() => doc.querySelector('.toolbar .middle'), 50, 5);
			var titles = [...doc.querySelectorAll('.toolbar .middle button')]
				.map(b => b.title || b.getAttribute('title') || '');
			assert.isTrue(titles.some(t => /bold|粗体/i.test(t)), 'expected Bold on the main toolbar');
			assert.isTrue(titles.some(t => /italic|斜体/i.test(t)), 'expected Italic on the main toolbar');
		});

		it("should render menu items as a vertical list, not one char per line", async function () {
			// "太丑了" 的根因：.insert-dropdown .popup 是 display:flex（为三个并排
			// 图标设计的），文字项被压成一字一行。这里断言每项都比它高。
			var editorWindow = await openNote('<p></p>');
			var doc = editorWindow.document;

			await waitForCallback(() => doc.querySelector('.insert-dropdown button'), 50, 5);
			doc.querySelector('.insert-dropdown > button').click();
			await waitForCallback(() => doc.querySelectorAll('.af-menu-item').length, 50, 5);

			var items = [...doc.querySelectorAll('.af-menu-item')];
			assert.isAbove(items.length, 10, 'menu lists every insertable block');
			for (let item of items) {
				let r = item.getBoundingClientRect();
				assert.isAbove(r.width, r.height,
					`"${item.textContent}" is ${Math.round(r.width)}x${Math.round(r.height)} -- text is stacking vertically`);
			}
			// 竖向排列：每一项的 top 都不同
			var tops = new Set(items.map(i => Math.round(i.getBoundingClientRect().top)));
			assert.equal(tops.size, items.length, 'items are stacked vertically');
		});
	});

	describe("Block decorations", function () {
		useLegacyEngine();

		it("should decorate a task marker", async function () {
			var editorWindow = await openNote('<ul><li>☐ write intro</li></ul>');
			var doc = editorWindow.document;

			await waitForCallback(() => doc.querySelector('.task-marker'), 50, 5);
			assert.ok(doc.querySelector('.task-marker'));
		});

		it("should decorate a warning callout", async function () {
			var editorWindow = await openNote('<blockquote><p>⚠️ check the sample size</p></blockquote>');
			var doc = editorWindow.document;

			await waitForCallback(() => doc.querySelector('.callout-warning'), 50, 5);
			assert.ok(doc.querySelector('.callout-warning'));
		});

		it("should syntax highlight a code block", async function () {
			var editorWindow = await openNote('<pre>function main() { return 1; }</pre>');
			var doc = editorWindow.document;

			await waitForCallback(() => doc.querySelector('pre [class^="hljs-"]'), 50, 5);
			assert.ok(doc.querySelector('pre [class^="hljs-"]'));
		});

		it("should not strike through the checkbox of a done task", async function () {
			// 删除线不能被子元素的 text-decoration: none 取消 -- 祖先的装饰会传播。
			// 唯一的解法是让 marker 成为 inline-block，另起装饰上下文。
			// 这里锁住那个解法本身，因为回退成 inline 时界面只是"略丑"，很容易漏掉。
			var editorWindow = await openNote('<ul><li>☑ read the paper</li></ul>');
			var doc = editorWindow.document;

			await waitForCallback(() => doc.querySelector('.task-marker'), 50, 5);
			var marker = doc.querySelector('.task-marker');
			assert.equal(editorWindow.getComputedStyle(marker).display, 'inline-block');
		});

		it("should give the callout emoji its own decoration", async function () {
			var editorWindow = await openNote('<blockquote><p>💡 try a smaller warmup</p></blockquote>');
			var doc = editorWindow.document;

			await waitForCallback(() => doc.querySelector('.callout-emoji'), 50, 5);
			assert.equal(doc.querySelector('.callout-emoji').textContent, '💡');
		});
	});

	describe("Ahafrog styles", function () {
		useLegacyEngine();

		it("should load the design tokens", async function () {
			// 单条断言就能抓住"新 partial 没进包"或"omni.ja 是旧的"这两种失败 --
			// 它们的症状都是界面回到 Zotero 原样，而每一条视觉测试都会同时变红，
			// 有这条在，红的原因一眼可辨。
			var editorWindow = await openNote('<p>x</p>');
			var doc = editorWindow.document;

			var ink = editorWindow.getComputedStyle(doc.documentElement)
				.getPropertyValue('--af-ink').trim();
			assert.isNotEmpty(ink, '--af-ink is unset; the ahafrog token layer did not load');
		});

		it("should scale headings above body text", async function () {
			// 断言的是关系而不是具体像素：字号跟着宿主的 --font-size 走，
			// 写死数值会在用户调整笔记字号后失效。
			var editorWindow = await openNote('<h1>A</h1><h2>B</h2><h3>C</h3><p>body</p>');
			var doc = editorWindow.document;

			await waitForCallback(() => doc.querySelector('.primary-editor h1'), 50, 5);
			var size = sel => parseFloat(
				editorWindow.getComputedStyle(doc.querySelector('.primary-editor ' + sel)).fontSize
			);

			assert.isAbove(size('h1'), size('h2'), 'h1 must outrank h2');
			assert.isAbove(size('h2'), size('h3'), 'h2 must outrank h3');
			assert.isAbove(size('h3'), size('p'), 'h3 must outrank body text');
		});
	});

	describe("Outline", function () {
		useLegacyEngine();

		it("should list every heading", async function () {
			var editorWindow = await openNote('<h1>A</h1><p>x</p><h2>B</h2><h3>C</h3>');
			var doc = editorWindow.document;

			await waitForCallback(() => doc.querySelector('.outline-viewer'), 50, 5);
			assert.lengthOf(doc.querySelectorAll('.outline-indicator'), 3);
			var labels = [...doc.querySelectorAll('.outline-item')].map(i => i.textContent);
			assert.deepEqual(labels, ['A', 'B', 'C']);
		});

		it("should stay hidden when there is nothing to outline", async function () {
			// 一个标题的目录是噪声，没有标题更是
			var editorWindow = await openNote('<h1>Only one</h1><p>x</p>');
			var doc = editorWindow.document;

			await Zotero.Promise.delay(500);
			assert.notOk(doc.querySelector('.outline-viewer'));
		});

		it("should sit inside the editor without covering the text column", async function () {
			// 它是 position: fixed 的 -- 一旦祖先链上出现 transform，包含块就会
			// 从 iframe 视口变成那个祖先，细条会飘到别处。这条锁住落点。
			var editorWindow = await openNote('<h1>A</h1><h2>B</h2>');
			var doc = editorWindow.document;

			await waitForCallback(() => doc.querySelector('.outline-viewer'), 50, 5);
			var strip = doc.querySelector('.outline-viewer').getBoundingClientRect();
			var editor = doc.querySelector('.primary-editor').getBoundingClientRect();

			assert.isAbove(strip.width, 0, 'outline strip has no size');
			assert.isAtMost(Math.round(strip.right), Math.round(editor.right) + 2,
				'outline strip escaped the editor on the right');
			assert.isAtLeast(strip.left, editor.left,
				'outline strip drifted left, over the text column');
		});
	});

	describe("Image resizing", function () {
		useLegacyEngine();

		var openNoteWithImage = async function () {
			var note = await createDataObject('item', { itemType: 'note', note: '<p>x</p>' });
			var attachment = await createEmbeddedImage(note);
			await note.loadDataObjects?.();
			note.setNote(`<p><img data-attachment-key="${attachment.key}" width="200" height="100"></p>`);
			await note.saveTx();
			await zp.selectItem(note.id);
			var noteEditor = await waitForNoteEditor(note);
			var editorWindow = noteEditor._iframe.contentWindow;
			await waitForCallback(
				() => editorWindow.document.querySelector('.regular-image'),
				50,
				10
			);
			return editorWindow;
		};

		it("should build four corner handles for an attachment image", async function () {
			var editorWindow = await openNoteWithImage();
			var doc = editorWindow.document;

			assert.ok(doc.querySelector('.regular-image .image-resizer'));
			assert.lengthOf(doc.querySelectorAll('.image-resize-handle'), 4);
		});

		it("should only show the handles once the image is selected and editable", async function () {
			// selectNode() 打的是 .selected 与 .resizable 两个类。这里直接驱动那份
			// CSS 契约，不去模拟 ProseMirror 的节点选区 -- 后者要跨 iframe 拿到
			// NodeSelection 构造器，测的东西反而会变成"能不能拿到类"。
			var editorWindow = await openNoteWithImage();
			var doc = editorWindow.document;
			var block = doc.querySelector('.regular-image');
			var handle = doc.querySelector('.image-resize-handle');

			assert.equal(editorWindow.getComputedStyle(handle).display, 'none',
				'handles must stay hidden while the image is not selected');

			block.classList.add('selected', 'resizable');
			assert.equal(editorWindow.getComputedStyle(handle).display, 'block');

			// 只读时不给把手 -- 摆一个拖不动的把手比没有更让人困惑
			block.classList.remove('resizable');
			assert.equal(editorWindow.getComputedStyle(handle).display, 'none');
		});
	});

	// ahafrog-note block engine -- opt in via pref, distinct from the legacy
	// ProseMirror tests above.
	describe("ahafrog-note engine", function () {
		// Set per-test -- the harness resets prefs between tests.
		beforeEach(function () {
			Zotero.Prefs.set('note.engine', 'ahafrog-note');
		});

		after(function () {
			Zotero.Prefs.clear('note.engine');  // restore the default, don't pin the old one
		});

		// Open a note under the block engine; resolve the host's debug handle
		// once the editor has mounted (proves boot + init + importHtml ran).
		var openBlockNote = async function (html) {
			var item = await createDataObject('item', { itemType: 'note', note: html });
			await zp.selectItem(item.id);
			var noteEditor = win.document.getElementById('zotero-note-editor');
			while (noteEditor.item != item) {
				await Zotero.Promise.delay(50);
				noteEditor = win.document.getElementById('zotero-note-editor');
			}
			var editorWindow = noteEditor._iframe.contentWindow;
			// Wait until the host has this specific note mounted -- the iframe is
			// reused across notes, so "mounted" alone can reflect a prior note.
			let ready = false;
			for (let i = 0; i < 150; i++) {
				let h = editorWindow.wrappedJSObject.__ahafrogNoteHost;
				if (h && h.mounted && String(h.loadedItemID) === String(item.id)) {
					ready = true;
					break;
				}
				await Zotero.Promise.delay(100);
			}
			if (!ready) {
				let h = editorWindow.wrappedJSObject.__ahafrogNoteHost;
				throw new Error('host never mounted note ' + item.id
					+ ' -- present=' + !!h
					+ ' mounted=' + (h && h.mounted)
					+ ' loadedItemID=' + (h && h.loadedItemID)
					+ ' lastError=' + (h && h.lastError)
					+ ' | ne.engine=' + noteEditor._engine
					+ ' ne.loadedEngine=' + noteEditor._loadedEngine
					+ ' ne.booted=' + noteEditor._ahafrogBooted
					+ ' ne.fellBack=' + noteEditor._fellBack
					+ ' pref=' + Zotero.Prefs.get('note.engine')
					+ ' src=' + noteEditor._iframe.getAttribute('src'));
			}
			return { item, editorWindow, noteEditor };
		};

		it("boots the block engine and round-trips note HTML through the real store", async function () {
			let { editorWindow } = await openBlockNote('<p>hello world</p>');
			let host = editorWindow.wrappedJSObject.__ahafrogNoteHost;
			let exported = host.exportHtml();
			// importHtml -> live engine store -> exportHtml must preserve content
			assert.include(exported, 'hello world');
		});

		it("should actually paint the editor, not a blank iframe", async function () {
			// This started life as a diagnostic that threw its findings, because a
			// note once opened as a white rectangle with the host reporting itself
			// mounted -- everything "working" and nothing on screen. A dump that
			// always fails is not a test, but what it was dumping is worth holding
			// on to, so it asserts instead of reporting.
			this.timeout(30000);
			let { editorWindow } = await openBlockNote('<p>render me</p>');
			await Zotero.Promise.delay(500);
			let doc = editorWindow.document;

			let skeleton = doc.getElementById('skeleton');
			let banner = doc.getElementById('banner');
			assert.isTrue(!skeleton || skeleton.hidden, 'the loading skeleton must give way');
			assert.isTrue(!banner || banner.hidden,
				'a visible banner means the host fell back or errored: '
				+ (doc.getElementById('banner-text') || {}).textContent);

			let pageEditor = doc.querySelector('page-editor');
			assert.ok(pageEditor, 'the engine mounts into <page-editor>');
			assert.isAbove(pageEditor.childElementCount, 0, '<page-editor> must have rendered into');
			assert.ok(doc.querySelector('affine-page-root'),
				'the block engine renders an affine-page-root; without it the iframe is blank');

			// The white screen was a laid-out element with no area, which every
			// existence check above would have missed
			let rect = doc.getElementById('page-root').getBoundingClientRect();
			assert.isAbove(rect.width, 0, 'page-root has no width -- this is the white screen');
			assert.isAbove(rect.height, 0, 'page-root has no height -- this is the white screen');
		});

		it("persists a ydoc attachment on save and reloads it", async function () {
			this.timeout(30000);
			let { item, editorWindow, noteEditor } = await openBlockNote('<p>persist me</p>');
			let inst = noteEditor.getCurrentInstance();
			assert.equal(inst._engine, 'ahafrog-note', 'editor uses block engine');
			let host = editorWindow.wrappedJSObject.__ahafrogNoteHost;
			host.forceSave();
			let found = null;
			for (let i = 0; i < 100; i++) {
				found = await Zotero.Notes.AhafrogStore.find(item);
				if (found) break;
				await Zotero.Promise.delay(100);
			}
			if (!found) {
				let errs = Zotero.getErrors(true).slice(0, 5).join(' || ');
				throw new Error('no ydoc after forceSave. note.len=' + (item.note || '').length
					+ ' exported=' + JSON.stringify(host.exportHtml()) + ' errors=' + errs);
			}
			let bytes = await Zotero.Notes.AhafrogStore.readBytes(found);
			assert.isAbove(bytes.length, 0, 'ydoc has bytes');
		});

		it("inserts a citation fragment at the cursor and round-trips it", async function () {
			this.timeout(30000);
			let { editorWindow } = await openBlockNote('<p>see</p>');
			let host = editorWindow.wrappedJSObject.__ahafrogNoteHost;
			let raw = '<span class="citation" data-citation="%7B%22citationItems%22%3A%5B%5D%7D">(Doe 2021)</span>';
			// This is the tail of the request-citation -> dialog -> insert-html
			// pipeline; the dialog itself is the reused legacy quickFormat window.
			host.insertFragment(raw);
			let exported = host.exportHtml();
			assert.include(exported, 'data-citation="%7B%22citationItems%22%3A%5B%5D%7D"',
				'citation payload preserved');
			assert.include(exported, '(Doe 2021)', 'citation display text preserved');
		});

		it("inserts a block-level annotation fragment as blocks", async function () {
			this.timeout(30000);
			let { editorWindow } = await openBlockNote('<p>notes</p>');
			let host = editorWindow.wrappedJSObject.__ahafrogNoteHost;
			// serializeAnnotations produces block-level HTML (paragraphs with a
			// highlight span); it must append as blocks, not flatten inline.
			let frag = '<p><span class="highlight" data-annotation="%7B%22k%22%3A1%7D">quoted bit</span></p>';
			host.insertFragment(frag);
			let exported = host.exportHtml();
			assert.include(exported, 'data-annotation="%7B%22k%22%3A1%7D"', 'annotation payload preserved');
			assert.include(exported, 'quoted bit');
			assert.include(exported, 'notes', 'original content kept');
		});

		// Reload the same note into the (reused) host after selecting away.
		var reopenBlockNote = async function (item) {
			var other = await createDataObject('item', { itemType: 'note', note: '<p>other</p>' });
			await zp.selectItem(other.id);
			await Zotero.Promise.delay(200);
			await zp.selectItem(item.id);
			var noteEditor = win.document.getElementById('zotero-note-editor');
			var editorWindow = noteEditor._iframe.contentWindow;
			for (let i = 0; i < 150; i++) {
				let h = editorWindow.wrappedJSObject.__ahafrogNoteHost;
				if (h && h.mounted && String(h.loadedItemID) === String(item.id)) {
					return { editorWindow, host: h };
				}
				await Zotero.Promise.delay(100);
			}
			throw new Error('reopen: host never remounted note ' + item.id);
		};

		it("discards the ydoc and re-imports when the HTML changed externally", async function () {
			this.timeout(30000);
			let { item, editorWindow } = await openBlockNote('<p>original body</p>');
			let host = editorWindow.wrappedJSObject.__ahafrogNoteHost;
			host.forceSave();
			await waitForCallback(async () => !!(await Zotero.Notes.AhafrogStore.find(item)), 100, 15);

			// Simulate another client editing the note HTML directly (no host).
			await Zotero.DB.executeTransaction(async () => {
				item.setNote('<div data-schema-version="9"><p>externally changed</p></div>');
				await item.save();
			});

			let reopened = await reopenBlockNote(item);
			let exported = reopened.host.exportHtml();
			assert.include(exported, 'externally changed', 'reimported the external HTML');
			assert.notInclude(exported, 'original body', 'stale ydoc content dropped');
		});

		// The slash item's action calls the host's requestCitation(), which posts
		// ahafrognote:request-citation. Chrome must turn that into the quickFormat
		// citation dialog. Spy on _openCitationDialog so no real window opens.
		it("requestCitation opens the Zotero citation dialog", async function () {
			this.timeout(30000);
			let { editorWindow, noteEditor } = await openBlockNote('<p></p>');
			let instance = noteEditor._editorInstance;

			let opened = null;
			let orig = instance._openCitationDialog;
			instance._openCitationDialog = function (nodeID) {
				opened = nodeID;
			};
			try {
				editorWindow.wrappedJSObject.__ahafrogNoteHost.requestCitation();
				await waitForCallback(() => opened !== null, 50, 5);
			}
			finally {
				instance._openCitationDialog = orig;
			}
			assert.equal(opened, 'ahafrog-citation', 'citation dialog requested with the ahafrog node id');
		});

		// Cmd/Ctrl+Shift+K must reach the host's capture-phase listener even though
		// the block editor keymap would otherwise consume the keydown.
		it("Cmd/Ctrl+Shift+K requests a citation", async function () {
			this.timeout(30000);
			let { editorWindow, noteEditor } = await openBlockNote('<p></p>');
			let instance = noteEditor._editorInstance;

			let opened = null;
			let orig = instance._openCitationDialog;
			instance._openCitationDialog = function (nodeID) {
				opened = nodeID;
			};
			try {
				let host = editorWindow.document.querySelector('editor-host')
					|| editorWindow.document.body;
				let ev = new editorWindow.KeyboardEvent('keydown', {
					key: 'k', code: 'KeyK', shiftKey: true, metaKey: true, ctrlKey: true,
					bubbles: true, cancelable: true
				});
				host.dispatchEvent(ev);
				await waitForCallback(() => opened !== null, 50, 5);
			}
			finally {
				instance._openCitationDialog = orig;
			}
			assert.equal(opened, 'ahafrog-citation', 'Cmd/Ctrl+Shift+K opened the citation dialog');
		});

		// A citation attribute must render as a distinct <span class="citation">
		// element in the live editor (baseline: it used to render as plain text).
		it("renders an inserted citation as a clickable element", async function () {
			this.timeout(30000);
			let { editorWindow } = await openBlockNote('<p>x</p>');
			let host = editorWindow.wrappedJSObject.__ahafrogNoteHost;
			let cit = encodeURIComponent(JSON.stringify({
				citationItems: [{ uris: ['http://zotero.org/x'] }], properties: {}
			}));
			host.insertFragment('<span class="citation" data-citation="' + cit + '">(Ref)</span>');
			let doc = editorWindow.document;
			await waitForCallback(
				() => doc.querySelector('#page-root span.citation[data-citation]'), 50, 5);
			assert.ok(doc.querySelector('#page-root span.citation[data-citation]'),
				'citation renders as a span.citation element');
		});

		// Clicking a citation resolves its item URI and reveals it in the library.
		it("clicking a citation reveals the cited item in the library", async function () {
			this.timeout(30000);
			let cited = await createDataObject('item', { itemType: 'book', title: 'Cited Book' });
			let uri = Zotero.URI.getItemURI(cited);
			let { editorWindow, noteEditor } = await openBlockNote('<p>x</p>');
			let instance = noteEditor._editorInstance;

			let shown = null;
			let orig = instance._showInLibrary;
			instance._showInLibrary = function (ids) {
				shown = ids;
			};
			try {
				let host = editorWindow.wrappedJSObject.__ahafrogNoteHost;
				let cit = encodeURIComponent(JSON.stringify({
					citationItems: [{ uris: [uri] }], properties: {}
				}));
				host.insertFragment('<span class="citation" data-citation="' + cit + '">(Cited Book)</span>');
				let doc = editorWindow.document;
				await waitForCallback(
					() => doc.querySelector('#page-root span.citation[data-citation]'), 50, 5);
				doc.querySelector('#page-root span.citation[data-citation]').click();
				await waitForCallback(() => shown !== null, 50, 5);
			}
			finally {
				instance._showInLibrary = orig;
			}
			let ids = Array.isArray(shown) ? shown : [shown];
			assert.include(ids, cited.id, 'showInLibrary called with the cited item id');
		});

		// Put a native affine:image block into the live store the way pasting an
		// image does: bytes into the workspace blob store, sourceId on the model.
		// Nothing else about the block is Zotero's -- that is the whole problem
		// this covers.
		var insertNativeImage = async function (host) {
			// 1x1 transparent PNG. The host does the insert: constructing a Blob
			// on the chrome side and handing it to the engine trips the Xray
			// compartment checks.
			return host.insertImage('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'
				+ 'AAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');
		};

		it("imports a newly inserted image as an embedded-image attachment", async function () {
			this.timeout(30000);
			// The engine's blob store is in memory and nothing persists it, so an
			// image that does not become a Zotero attachment on save is gone on
			// reload -- and because exportHtml drops an unrecorded image block,
			// the save used to be skipped as a no-op entirely.
			let { item, editorWindow } = await openBlockNote('<p>before image</p>');
			let host = editorWindow.wrappedJSObject.__ahafrogNoteHost;
			await insertNativeImage(host);
			await host.forceSave();

			let exported = host.exportHtml();
			assert.match(exported, /<img [^>]*data-attachment-key="[A-Z0-9]+"/,
				'export must reference the image by attachment key: ' + exported);
			assert.include(exported, 'before image', 'existing content kept');

			let key = /data-attachment-key="([A-Z0-9]+)"/.exec(exported)[1];
			let attachment = Zotero.Items.getByLibraryAndKey(item.libraryID, key);
			assert.ok(attachment, 'the key must resolve to a real attachment');
			assert.equal(attachment.parentItemID, item.id, 'attached to the note');
			assert.equal(attachment.attachmentContentType, 'image/png');

			// The note item itself, not just the host's view of it -- this is what
			// survives a restart
			await waitForCallback(() => (item.getNote() || '').includes(key), 100, 20);
			assert.include(item.getNote(), 'data-attachment-key="' + key + '"',
				'the saved note HTML must carry the key');
		});

		it("still shows the image after the note is reopened", async function () {
			this.timeout(30000);
			let { item, editorWindow } = await openBlockNote('<p>round trip</p>');
			let host = editorWindow.wrappedJSObject.__ahafrogNoteHost;
			await insertNativeImage(host);
			await host.forceSave();
			let key = /data-attachment-key="([A-Z0-9]+)"/.exec(host.exportHtml())[1];
			await waitForCallback(() => (item.getNote() || '').includes(key), 100, 20);

			// Reopening rebuilds the workspace, so the original sourceId points at
			// nothing; hydration has to fetch the attachment and rebuild the block
			let reopened = await reopenBlockNote(item);
			await waitForCallback(
				() => reopened.editorWindow.document.querySelector('#page-root affine-image, #page-root img'),
				100, 30);
			assert.ok(
				reopened.editorWindow.document.querySelector('#page-root affine-image, #page-root img'),
				'the image must render again after reopening');
			assert.include(reopened.host.exportHtml(), 'data-attachment-key="' + key + '"',
				'the key survives the reopen, so the attachment is not GCed as unused');
		});
	});
});
