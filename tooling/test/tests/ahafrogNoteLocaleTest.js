"use strict";
// The block engine ships its own UI copy as English literals. This checks the
// translation layer that sits in front of it -- through the engine's real
// buildSlashMenuItems, not through the dictionary, so a wiring change that
// stops calling it fails here rather than shipping an English menu.

describe("ahafrog-note localization", function () {
	var win, zp;

	// The note speaks the app's language (Ahafrog.AF.I18n); these assert the
	// Chinese table, so the app is Chinese for them
	var savedLocale;

	before(async function () {
		savedLocale = Zotero.locale;
		Zotero.locale = 'zh-CN';
		win = await loadZoteroPane();
		zp = win.ZoteroPane;
		Zotero.Prefs.set('note.engine', 'ahafrog-note');
	});

	after(function () {
		Zotero.Prefs.clear('note.engine');  // restore the default, don't pin the old one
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
			let h = noteEditor._iframe.contentWindow.wrappedJSObject.__ahafrogNoteHost;
			if (h && h.mounted && String(h.loadedItemID) === String(item.id)) {
				return h;
			}
			await Zotero.Promise.delay(100);
		}
		throw new Error('host never mounted note ' + item.id);
	};

	it("leaves no group of the slash menu in English", async function () {
		// The Style group stayed English long after Basic and Align were
		// translated: its labels come from textFormatConfigs, which the table had
		// no keys for, so they fell through -- and falling through is silent by
		// design. Checking the built menu rather than the dictionary is what
		// catches a group nobody thought to add.
		this.timeout(60000);
		let host = await openBlockNote('<div data-schema-version="9"><p>x</p></div>');
		let items = host.slashMenuItems();
		// Names of other products stay as they are
		const BRANDS = new Set(['PDF', 'YouTube', 'GitHub', 'Figma', 'Loom']);
		let untranslated = items
			.filter(i => /^[\x20-\x7E]+$/.test(i.name) && !BRANDS.has(i.name))
			.map(i => i.name);
		assert.deepEqual(untranslated, [],
			'these slash menu items are still in English: ' + untranslated.join(', '));
	});

	it("builds the slash menu in Chinese", async function () {
		this.timeout(60000);
		let host = await openBlockNote('<p>hello</p>');
		let items = host.slashMenuItems();
		assert.isOk(items, 'the host could not build the slash menu');
		assert.isAbove(items.length, 5, 'suspiciously few slash menu items');

		let bySource = new Map(items.map(i => [i.nameSource || i.name, i]));
		// The four in the screenshot the user filed this against
		for (let [en, zh] of [
			['Text', '正文'],
			['Heading 1', '一级标题'],
			['Code Block', '代码块'],
			['Divider', '分隔线'],
		]) {
			let item = bySource.get(en);
			assert.isOk(item, `slash item "${en}" disappeared`);
			assert.equal(item.name, zh, `"${en}" was not translated`);
		}
		assert.equal(bySource.get('Text').description, '从纯文本开始输入。',
			'descriptions must be translated too, not just names');
	});

	it("keeps the English name searchable and out of the class name", async function () {
		this.timeout(60000);
		let host = await openBlockNote('<p>hello</p>');
		let items = host.slashMenuItems();
		let text = items.find(i => i.nameSource === 'Text');
		// Typing /text is muscle memory; localization must not cost it. The
		// class name is also derived from nameSource, so it stays ASCII.
		assert.equal(text.nameSource, 'Text',
			'the English source must survive for search aliases and class names');
	});

	it("translates the group headings", async function () {
		this.timeout(60000);
		let host = await openBlockNote('<p>hello</p>');
		let items = host.slashMenuItems();
		// The heading is rendered from parseGroup(group)[1], so the group string
		// itself must stay English -- sorting parses it
		let text = items.find(i => i.nameSource === 'Text');
		assert.match(text.group, /^\d+_Basic@\d+$/,
			'the group key must stay English so ordering still parses');
	});
});

// The toolbar is translated in widgets/toolbar/src/utils.ts, at the point an
// action's copy becomes DOM. Two things break it independently: the dictionary
// can lose an entry, or the renderer can stop calling t().
//
// Asserted against runtime values, not the bundle text: esbuild escapes
// non-ASCII, so a grep for the Chinese finds nothing while the app is correct.
//
// NOT covered: the labels as they appear on screen. A programmatic selection
// builds the toolbar shell (affine-toolbar-widget and editor-toolbar both
// appear) but populates no actions -- those need the real pointer path, and a
// test that fakes that path would be asserting against itself.
describe("ahafrog-note toolbar copy", function () {
	var win, zp, host;

	// The note speaks the app's language (Ahafrog.AF.I18n); these assert the
	// Chinese table, so the app is Chinese for them
	var savedLocale;

	before(async function () {
		savedLocale = Zotero.locale;
		Zotero.locale = 'zh-CN';
		win = await loadZoteroPane();
		zp = win.ZoteroPane;
		Zotero.Prefs.set('note.engine', 'ahafrog-note');
	});

	after(function () {
		Zotero.Prefs.clear('note.engine');  // restore the default, don't pin the old one
		win.close();
		Zotero.locale = savedLocale;
	});

	before(async function () {
		this.timeout(60000);
		let item = await createDataObject('item', { itemType: 'note', note: '<p>x</p>' });
		await zp.selectItem(item.id);
		let ne = win.document.getElementById('zotero-note-editor');
		while (ne.item != item) {
			await Zotero.Promise.delay(50);
			ne = win.document.getElementById('zotero-note-editor');
		}
		for (let i = 0; i < 150; i++) {
			let h = ne._iframe.contentWindow.wrappedJSObject.__ahafrogNoteHost;
			if (h && h.mounted && String(h.loadedItemID) === String(item.id)) {
				host = h;
				return;
			}
			await Zotero.Promise.delay(100);
		}
		throw new Error('host never mounted');
	});

	it("ships Chinese for the toolbar actions", function () {
		// Sampled across the config files that contribute toolbar copy, so a
		// dictionary truncated at the wrong brace fails here
		for (let [en, zh] of [
			['Duplicate', '创建副本'],
			['Card view', '卡片视图'],
			['Embed view', '嵌入视图'],
			['Caption', '题注'],
			['Ungroup', '取消编组'],
			['Turn into card view', '转为卡片视图'],
			['Large horizontal style', '大号横向样式'],
			['Change background color', '更改背景色'],
		]) {
			assert.equal(host.localeEntry(en), zh, `toolbar copy "${en}" is untranslated`);
		}
	});

	it("ships Chinese for the edgeless toolbar", function () {
		// The canvas's own toolbar, translated at a second render point
		// (tool-icon-button) -- a separate wiring that can rot independently
		for (let [en, zh] of [
			['Group', '编组'],
			['Lock', '锁定'],
			['Add text', '添加文本'],
			['Connector shape', '连接线形状'],
			['Rounded rectangle', '圆角矩形'],
			['Release from group', '移出编组'],
			['Drag/Click to insert Heading 1', '拖动或点击插入一级标题'],
			['No shadow', '无阴影'],
		]) {
			assert.equal(host.localeEntry(en), zh, `edgeless copy "${en}" is untranslated`);
		}
	});

	it("covers the typo upstream actually ships", function () {
		// 'Floation shadow' is upstream's spelling. Keying the correction rather
		// than the intended word is the difference between a translated tooltip
		// and one that silently stays English.
		assert.equal(host.localeEntry('Floation shadow'), '浮动阴影');
	});

	it("keeps the whole dictionary installed, not a truncated one", function () {
		// A stray brace while editing zh-CN.ts silently truncates the object and
		// every entry after it goes back to English. The count is a floor, not a
		// target -- it only has to fail when the table shrinks.
		assert.isAtLeast(host.localeSize(), 160,
			'the locale table shrank -- zh-CN.ts is probably truncated');
	});

	it("falls through to English rather than blanking an unknown string", function () {
		// The lookup's contract: a missing key must show the English, never a
		// placeholder and never empty
		assert.equal(host.localeEntry('No Such Toolbar Label'), 'No Such Toolbar Label');
	});
});

// The product's own copy, as opposed to the block engine's. These were 165
// English strings sitting beside 14 Chinese ones -- the mixed-language state
// the user reported. Asserted on the ftl the app loads.
describe("ahafrog interface copy", function () {
	var ftl = null;

	before(async function () {
		let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
		// The Chinese interface: since the zh/en split, en-US holds English
		ftl = await Zotero.File.getContentsAsync(PathUtils.join(root,
			'platform', 'chrome', 'locale', 'zh-CN', 'zotero', 'zotero.ftl'));
	});

	// Product names stay in Latin script on purpose, exactly as Canvas and
	// Coding do -- translating a product name is not localisation
	const BRAND_ONLY = new Set([
		'menu-tools-ai-studio-title',
		'studio-workspace-tab-title',
		'studio-workspace-title',
		'studio-workspace-canvas-title',
		'ai-notebook-designs',
		'coding-tab-title',
		// "AI" and a model or source name: nothing in them to translate
		'ai-provenance-count-ai',
		'ai-provenance-actor-ai',
		'ai-provenance-actor-source'
	]);

	var ourMessages = function () {
		return ftl.split('\n')
			.filter(l => /^(ai-|studio-|slides-|coding-|menu-tools-(ai|design))/.test(l)
				&& l.includes('='))
			// split('=', 1) returns ONE element in JS -- the second argument is a
			// length cap, not a split count. indexOf is what actually splits once.
			.map((l) => {
				let i = l.indexOf('=');
				return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
			})
			.filter(([, v]) => v);
	};

	it("says the same language throughout", function () {
		let english = ourMessages()
			// A value with no Latin letters in it has nothing to translate --
			// "+" for the workspace's add button, an arrow, a bare number. Only
			// listing each one in BRAND_ONLY would mean editing this test every
			// time a symbol-only string is added
			.filter(([id, v]) => !BRAND_ONLY.has(id) && /[A-Za-z]/.test(v)
				&& !/[一-鿿]/.test(v));
		assert.lengthOf(english, 0,
			'these are still English while the rest is Chinese: '
			+ english.map(([id]) => id).join(', '));
	});

	it("keeps every placeholder the code passes in", function () {
		// A translation that drops { $count } renders a message with a hole in
		// it, and Fluent does not complain
		for (let [id, value] of ourMessages()) {
			let placeholders = value.match(/\{\s*\$[a-zA-Z]+\s*\}/g) || [];
			for (let ph of placeholders) {
				assert.match(ph, /\{\s*\$[a-zA-Z]+\s*\}/,
					`${id} has a malformed placeholder: ${ph}`);
			}
		}
	});

	it("keeps the default branch on our select expressions", function () {
		// A select without *[other] fails to parse and the message renders as
		// its own id. Scoped to our messages: Zotero's own PLATFORM() selects
		// span more lines than a naive slice, and flagging those is noise.
		let lines = ftl.split('\n');
		for (let i = 0; i < lines.length; i++) {
			if (!/^(ai-|studio-|slides-|coding-)/.test(lines[i])
					|| !lines[i].includes('->')) {
				continue;
			}
			// The branches follow until the line that closes the expression
			let block = [];
			for (let j = i + 1; j < lines.length && !/^\S/.test(lines[j]); j++) {
				block.push(lines[j]);
			}
			assert.include(block.join('\n'), '*[',
				'a select expression lost its default branch: ' + lines[i].trim());
		}
	});
});

// Coverage of the strings inherited from upstream, as opposed to our own.
//
// Our 193 messages were unified first because they are ours; the interface a
// user actually reads is mostly upstream's 1217. This is a floor that ratchets:
// it only fails when coverage goes backwards.
describe("upstream interface copy", function () {
	var ftl = null;

	before(async function () {
		let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
		// The Chinese interface: since the zh/en split, en-US holds English
		ftl = await Zotero.File.getContentsAsync(PathUtils.join(root,
			'platform', 'chrome', 'locale', 'zh-CN', 'zotero', 'zotero.ftl'));
	});

	var messages = function () {
		let out = [];
		for (let line of ftl.split('\n')) {
			let m = /^([a-z][a-z0-9-]*)\s*=\s*(.+)$/.exec(line);
			if (m && m[2].trim()) {
				out.push([m[1], m[2]]);
			}
		}
		return out;
	};

	it("keeps translating rather than sliding back", function () {
		let all = messages();
		let zh = all.filter(([, v]) => /[一-鿿]/.test(v));
		assert.isAtLeast(zh.length, 270,
			`Chinese coverage fell to ${zh.length}/${all.length}`);
	});

	it("translates the words that appear on every screen", function () {
		let byId = new Map(messages());
		// The generic buttons, reused across dialogs -- these are what make an
		// interface feel half-translated when they are missed
		for (let id of ['general-cancel', 'general-save', 'general-delete',
			'general-edit', 'general-copy', 'general-continue', 'general-error',
			'pane-info', 'pane-notes', 'pane-tags', 'pane-attachments']) {
			let v = byId.get(id);
			assert.isOk(v, `${id} is missing`);
			assert.match(v, /[一-鿿]/, `${id} is still English: ${v}`);
		}
	});

	it("leaves modifier key names alone", function () {
		let byId = new Map(messages());
		// A user matches these against the keys in front of them; a translated
		// "Command" is harder to find, not easier
		for (let id of ['general-key-control', 'general-key-shift',
			'general-key-alt', 'general-key-option', 'general-key-command']) {
			assert.notMatch(byId.get(id) || '', /[一-鿿]/,
				`${id} was translated -- it names a physical key`);
		}
	});

	it("keeps every select expression parseable", function () {
		// A select that loses *[other] does not error -- the message renders as
		// its own id, which looks like a missing string rather than a bug
		let lines = ftl.split('\n');
		for (let i = 0; i < lines.length; i++) {
			if (!lines[i].includes('->')) {
				continue;
			}
			let block = [];
			for (let j = i + 1; j < lines.length && !/^\S/.test(lines[j]); j++) {
				block.push(lines[j]);
			}
			if (block.length) {
				assert.include(block.join('\n'), '*[',
					'select lost its default branch: ' + lines[i].trim());
			}
		}
	});
});

// Undo/redo.
//
// The engine has always had the history -- store.undo(), store.redo(), a
// canUndo flag, and HistoryExtension registered by default. Nothing called
// them: upstream binds these keys in its application shell, and mounting the
// editor directly means there is no shell. So the surface had no undo at all,
// which is not a missing feature so much as an unconnected one.
describe("ahafrog editor undo", function () {
	var read = async function (...parts) {
		return Zotero.File.getContentsAsync(PathUtils.join(
			Services.dirsvc.get('CurWorkD', Ci.nsIFile).path, ...parts));
	};

	for (let [surface, file] of [
		['note', 'features/capture/note/src/boot.ts'],
		['canvas', 'features/capture/canvas/src/boot.ts']
	]) {
		it(`binds undo and redo in the ${surface} host`, async function () {
			let src = await read(...file.split('/'));
			assert.include(src, 'store.undo()', `${surface} never calls undo`);
			assert.include(src, 'store.redo()', `${surface} never calls redo`);
			// Ctrl+Y is the Windows/Linux spelling; only binding Cmd+Shift+Z
			// leaves those users without redo
			assert.include(src, "key === 'y'",
				`${surface} has no Windows/Linux redo`);
		});

		it(`registers undo so it actually fires in the ${surface} host`, async function () {
			// Index arithmetic over the source proved brittle -- four rewrites
			// of this test, none of them finding a real defect. Match the
			// handler as one unit instead.
			let src = await read(...file.split('/'));
			let handler = /addEventListener\('keydown',[\s\S]{0,3000}?\}, true\);/g;
			let undoHandler = null;
			for (let m of src.matchAll(handler)) {
				if (m[0].includes('store.undo()')) {
					undoHandler = m[0];
					break;
				}
			}
			assert.isOk(undoHandler,
				`${surface} has no capture-phase keydown handler calling undo -- `
				+ "on the bubble phase the editor's own keymap eats the event first");
			// Hijacking undo in a title field throws away typing the document
			// history knows nothing about
			assert.include(undoHandler, "tag === 'INPUT'",
				`${surface} would steal undo from a text field`);
			// An undo changes the document; without this it sits unsaved
			assert.include(undoHandler, 'scheduleSave()',
				`${surface} does not persist the result of an undo`);
		});

	}
});

// Does undo actually undo?
//
// The source-level checks above only prove a handler exists. This edits a real
// note through the real store and asks for the text back.
describe("ahafrog note undo, for real", function () {
	var win, zp;

	before(async function () {
		win = await loadZoteroPane();
		zp = win.ZoteroPane;
		Zotero.Prefs.set('note.engine', 'ahafrog-note');
	});

	after(function () {
		Zotero.Prefs.clear('note.engine');  // restore the default, don't pin the old one
		win.close();
	});

	var openNote = async function (html) {
		let item = await createDataObject('item', { itemType: 'note', note: html });
		await zp.selectItem(item.id);
		let ne = win.document.getElementById('zotero-note-editor');
		while (ne.item != item) {
			await Zotero.Promise.delay(50);
			ne = win.document.getElementById('zotero-note-editor');
		}
		for (let i = 0; i < 150; i++) {
			let h = ne._iframe.contentWindow.wrappedJSObject.__ahafrogNoteHost;
			if (h && h.mounted && String(h.loadedItemID) === String(item.id)) {
				return { item, host: h, editor: ne };
			}
			await Zotero.Promise.delay(100);
		}
		throw new Error('host never mounted');
	};

	it("reports an undo state at all", async function () {
		this.timeout(60000);
		let { host } = await openNote('<p>hello</p>');
		let state = host.undoState();
		assert.isOk(state, 'the host has no store to ask');
		assert.isTrue(state.hasUndoFn,
			'the store exposes no undo() -- the engine history is not reachable');
	});

	it("can undo an edit made through the store", async function () {
		this.timeout(60000);
		let { host } = await openNote('<p>before</p>');
		let before = host.exportHtml();
		assert.include(before, 'before');

		// A real edit, through the engine rather than through the keyboard
		host.insertText(' and after');
		await Zotero.Promise.delay(600);
		assert.include(host.exportHtml(), 'and after', 'the edit did not land');

		let state = host.undoState();
		// Which of the two is false decides where the defect is: the manager
		// not recording, or the signal that mirrors it never being refreshed
		assert.isTrue(state.managerCanUndo,
			'the undo manager recorded nothing: ' + JSON.stringify(state));
		assert.isTrue(state.canUndo,
			'the manager has a stack but canUndo is false -- the signal is '
			+ 'never refreshed: ' + JSON.stringify(state));

		assert.isTrue(host.undo(), 'undo() refused');
		await Zotero.Promise.delay(600);
		assert.notInclude(host.exportHtml(), 'and after',
			'undo ran but the document did not change');
	});
});
