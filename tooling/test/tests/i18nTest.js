"use strict";
// One interface language everywhere: the app's (Zotero.locale, Settings ->
// General -> Language) decides what every embedded surface speaks. Each check
// below runs once with the app in Chinese and once in English, and asserts
// against what the surface actually shows -- a surface that picks its own
// language passes one of the two runs and fails the other.

describe("One interface language", function () {
	this.timeout(180000);
	var win, savedLocale;

	var deep = function (root, selector, out = []) {
		for (let el of root.querySelectorAll('*')) {
			if (el.matches(selector)) out.push(el);
			if (el.shadowRoot) deep(el.shadowRoot, selector, out);
		}
		return out;
	};

	var until = async function (fn, what, tries = 150) {
		for (let i = 0; i < tries; i++) {
			let value = await fn();
			if (value) {
				return value;
			}
			await Zotero.Promise.delay(100);
		}
		throw new Error('timed out waiting for ' + what);
	};

	var origScriptPath;

	before(function () {
		savedLocale = Zotero.locale;
		// The test profile is not inside the repo, so the shell is not
		// auto-detected: point the server at this checkout's
		origScriptPath = Ahafrog.AI.Coding.Server.getServerScriptPath;
		let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
		let script = PathUtils.join(root, 'features', 'experiment', 'coding', 'shell', 'scripts', 'code-server.sh');
		Ahafrog.AI.Coding.Server.getServerScriptPath = function () {
			return origScriptPath.call(this) || script;
		};
	});

	after(async function () {
		Zotero.locale = savedLocale;
		await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
		Zotero.Prefs.clear('note.engine');
		Ahafrog.AI.Coding.Server.getServerScriptPath = origScriptPath;
	});

	it("maps the app locale to the two surface languages", function () {
		for (let [locale, expected] of [['zh-CN', 'zh-CN'], ['zh-TW', 'zh-CN'], ['en-US', 'en-US'], ['de', 'en-US'], ['', 'en-US']]) {
			Zotero.locale = locale;
			assert.equal(Ahafrog.AF.I18n.surfaceLocale(), expected, `app locale "${locale}"`);
		}
	});

	for (let [locale, zh] of [['zh-CN', true], ['en-US', false]]) {
		describe(`with the app in ${locale}`, function () {
			var collection;

			before(async function () {
				Zotero.locale = locale;
				win = await loadZoteroPane();
				await Ahafrog.Projects.setRoot(await getTempDirectory());
				collection = await createDataObject('collection', { name: 'Lang ' + locale });
			});

			after(async function () {
				for (let tab of [...win.Zotero_Tabs._tabs]) {
					if (['draw', 'canvas', 'coding'].includes(tab.type)) {
						win.Zotero_Tabs.close(tab.id);
					}
				}
				win.close();
				Zotero.locale = savedLocale;
			});

			it("draws in that language: SVG-Edit, drawer and bar", async function () {
				let instance = await Ahafrog.Draw.create(collection, 'Lang', win);
				// The loading frog leaves when SVG-Edit is ready
				await until(() => {
					let d = instance._iframe.contentDocument;
					return d && d.getElementById('container') && !d.getElementById('af-loading');
				}, 'draw editor ready');
				let doc = instance._iframe.contentDocument;
				assert.equal(doc.documentElement.lang, zh ? 'zh-CN' : 'en');
				assert.equal(doc.getElementById('tab-templates').textContent, zh ? '模版' : 'Templates');
				assert.equal(doc.getElementById('asset-search').placeholder,
					zh ? '搜索图标，例如 细胞、箭头、brain' : 'Search icons, e.g. cell, arrow, brain');
				// Template titles come from templates.json in both languages
				let firstTemplate = await until(() => doc.querySelector('.tpl span'), 'template list');
				assert.equal(firstTemplate.textContent, zh ? '学术海报' : 'Academic poster');
				// SVG-Edit's own UI: the file menu we relabel, and a tool title
				// from its locale file
				let menu = deep(doc, 'se-menu#main_button')[0];
				assert.ok(menu, 'main menu rendered');
				let menuText = [...menu.wrappedJSObject.$label.childNodes]
					.filter(n => n.nodeType == 3).map(n => n.nodeValue.trim()).join('');
				assert.equal(menuText, zh ? '文件' : 'File');
				// The tab's bar is chrome: Fluent, which follows the app's real
				// language (the Zotero.locale stub here does not reach it), so
				// check it is a Fluent message rather than its rendering
				let exportBtn = instance._iframe.closest('.office-column').querySelector('.office-bar button');
				assert.equal(exportBtn.getAttribute('data-l10n-id'), 'draw-export');
			});

			it("opens the canvas in that language", async function () {
				let file = await Ahafrog.Canvas.Files.create(collection, 'Lang');
				let inst = await Ahafrog.Canvas.open({ file, collection, window: win });
				let cw = inst._iframe.contentWindow;
				let host = await until(() => {
					let h = cw.wrappedJSObject.__ahafrogCanvasHost;
					return h && h.mounted && h;
				}, 'canvas mounted');
				let doc = inst._iframe.contentDocument;
				assert.equal(doc.documentElement.lang, zh ? 'zh-CN' : 'en');
				assert.equal(doc.querySelector('.canvas-brand').textContent.trim(), zh ? '画布' : 'Canvas');
				// The engine's copy: the table is installed only for Chinese
				assert.equal(host.localeEntry('Text'), zh ? '正文' : 'Text');
			});

			it("opens notes in that language", async function () {
				Zotero.Prefs.set('note.engine', 'ahafrog-note');
				let item = await createDataObject('item', { itemType: 'note', note: '<p>hello</p>' });
				await win.ZoteroPane.selectItem(item.id);
				let noteEditor = await until(() => {
					let ne = win.document.getElementById('zotero-note-editor');
					return ne && ne.item == item && ne;
				}, 'note editor');
				let host = await until(() => {
					let h = noteEditor._iframe.contentWindow.wrappedJSObject.__ahafrogNoteHost;
					return h && h.mounted && String(h.loadedItemID) === String(item.id) && h;
				}, 'note host mounted');
				let doc = noteEditor._iframe.contentDocument;
				assert.equal(doc.documentElement.lang, zh ? 'zh-CN' : 'en');
				assert.equal(doc.getElementById('skeleton-text').textContent, zh ? '正在打开笔记…' : 'Loading note…');
				let text = host.slashMenuItems().find(i => (i.nameSource || i.name) == 'Text');
				assert.equal(text.name, zh ? '正文' : 'Text');
				let cite = host.slashMenuItems().find(i => (i.nameSource || i.name) == 'Insert Citation');
				if (cite) {
					assert.equal(cite.name, zh ? '插入引用' : 'Insert Citation');
				}
				Zotero.Prefs.clear('note.engine');
			});

			it("tells Design Studio which language to use", async function () {
				// Open Design reads a 'manual' pick from its localStorage before
				// anything else; the app writes its own language there once the
				// page is up. Any http page stands in for the daemon here.
				let browser = win.document.createXULElement('browser');
				browser.setAttribute('type', 'content');
				browser.setAttribute('remote', 'true');
				browser.setAttribute('maychangeremoteness', 'true');
				browser.setAttribute('usercontextid', String(2999 + (zh ? 1 : 0)));
				win.document.documentElement.append(browser);
				try {
					let port = Zotero.Prefs.get('httpServer.port');
					browser.fixupAndLoadURIString(`http://127.0.0.1:${port}/connector/ping`, {
						triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()
					});
					let first = await Ahafrog.Studio.Tab.pinLanguage(browser, { reload: false });
					assert.deepEqual(first, { locale: zh ? 'zh-CN' : 'en', changed: true });
					let second = await Ahafrog.Studio.Tab.pinLanguage(browser, { reload: false });
					assert.isFalse(second.changed, 'an unchanged language does not reload the workspace');
				}
				finally {
					browser.remove();
				}
			});

			it("serves the Coding workbench in that language", async function () {
				let workspacePath = await getTempDirectory();
				let { url } = await Ahafrog.AI.Coding.Server.start({ workspacePath });
				try {
					let u = new URL(url);
					u.searchParams.set('afScheme', 'light');
					u.searchParams.set('afLocale', Ahafrog.AF.I18n.surfaceLocale());
					let xhr = await Zotero.HTTP.request('GET', u.toString(), { responseType: 'text' });
					let html = xhr.responseText;
					assert.include(html, `globalThis._VSCODE_NLS_LANGUAGE = '${zh ? 'zh-cn' : 'en'}'`);
					let tableTag = /<script src="([^"]*\/out\/vs\/ahafrog\/nls\/zh-cn\.js)"><\/script>/.exec(html);
					if (zh) {
						assert.ok(tableTag, 'the Chinese table is loaded in a Chinese app');
						let table = await Zotero.HTTP.request('GET', new URL(tableTag[1], u).toString(), { responseType: 'text' });
						assert.include(table.responseText, 'globalThis._AF_NLS');
						assert.include(table.responseText, '"Explorer":"资源管理器"');
					}
					else {
						assert.isNull(tableTag, 'an English app loads no table');
					}
					// The Void helper the watermark ("Chat ⌘L / Quick Edit ⌘K") and
					// the React panels use is served next to it
					let base = /src="([^"]*)\/out\/vs\/code\/browser\/workbench\/workbench\.js"/.exec(html);
					assert.ok(base, 'workbench entry script in the page');
					let helper = await Zotero.HTTP.request('GET', new URL(base[1] + '/out/vs/ahafrog/i18n.js', u).toString(), { responseType: 'text' });
					assert.include(helper.responseText, "'Quick Edit': '快速编辑'");
				}
				finally {
					await Ahafrog.AI.Coding.Server.release(workspacePath);
				}
			});

			it("renders the Coding watermark in that language", async function () {
				let workspacePath = await getTempDirectory();
				let inst = await Ahafrog.Coding.open({ collection, workspacePath, window: win });
				try {
					let b = inst._browser;
					let text = await until(async () => {
						try {
							let wg = b.browsingContext?.top?.currentWindowGlobal;
							if (!wg) {
								return null;
							}
							let actor = wg.getActor('PageData');
							let ok = await actor.sendQuery('querySelectorMatches', { selector: '.editor-group-watermark dt' });
							if (!ok) {
								return null;
							}
							return String(await actor.sendQuery('bodyText') || '');
						}
						catch (e) {
							return null;
						}
					}, 'Coding watermark', 600);
					if (zh) {
						assert.include(text, '聊天');
						assert.include(text, '快速编辑');
						assert.notInclude(text, 'Quick Edit');
					}
					else {
						assert.include(text, 'Chat');
						assert.include(text, 'Quick Edit');
						assert.notInclude(text, '快速编辑');
					}
				}
				finally {
					inst.close();
				}
			});
		});
	}
});

describe("Studio follows the app's AI settings", function () {
	const API = { ready: true, channel: 'custom', api: 'openai', baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen3-max', apiKey: 'sk-test' };

	it("puts Studio on the app's own endpoint, key and model in API mode", function () {
		let raw = JSON.stringify({ mode: 'daemon', theme: 'dark', agentId: 'claude' });
		let next = JSON.parse(Ahafrog.Studio.Tab.studioConfigFor(raw, { mode: 'api', provider: API }));
		assert.equal(next.mode, 'api');
		assert.equal(next.baseUrl, API.baseURL);
		assert.equal(next.model, 'qwen3-max');
		assert.equal(next.apiProtocol, 'openai');
		assert.equal(next.apiKey, 'sk-test');
		assert.equal(next.theme, 'dark', "Studio's other settings are kept");
		assert.equal(next.agentId, 'claude');
	});

	it("gives Studio an Anthropic base without /v1, which Studio adds itself", function () {
		let next = JSON.parse(Ahafrog.Studio.Tab.studioConfigFor(null, {
			mode: 'api', provider: { ...API, api: 'anthropic', baseURL: 'https://api.anthropic.com/v1' }
		}));
		assert.equal(next.apiProtocol, 'anthropic');
		assert.equal(next.baseUrl, 'https://api.anthropic.com');
	});

	it("switches back to the local agent without touching the API fields", function () {
		let raw = JSON.stringify({ mode: 'api', apiKey: 'sk-test', model: 'qwen3-max' });
		let next = JSON.parse(Ahafrog.Studio.Tab.studioConfigFor(raw, { mode: 'agent', provider: API }));
		assert.equal(next.mode, 'daemon');
		assert.equal(next.model, 'qwen3-max');
	});

	it("leaves Studio alone when nothing would change, or API is not set up", function () {
		let raw = JSON.stringify({ mode: 'daemon' });
		assert.isNull(Ahafrog.Studio.Tab.studioConfigFor(raw, { mode: 'agent', provider: API }));
		assert.isNull(Ahafrog.Studio.Tab.studioConfigFor(null, { mode: 'agent', provider: API }), 'a fresh Studio stays on its defaults');
		let unready = JSON.parse(Ahafrog.Studio.Tab.studioConfigFor(JSON.stringify({ mode: 'api' }), { mode: 'api', provider: { ready: false } }));
		assert.equal(unready.mode, 'daemon', 'no usable endpoint: the agent, not a broken API mode');
	});
});
