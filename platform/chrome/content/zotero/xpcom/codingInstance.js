/*
	Coding 标签页宿主：沉浸 tab + web workbench + 右栏 context pane。

	布局对齐 StudioInstance（hbox split），但左栏加载 localhost coding
	server URL，右栏只读磁盘 / XPCOM，不以 postMessage 驱动 IDE。
*/

Ahafrog.Coding = new function () {
	let byCollection = new Map(); // collectionKey → instance
	let byID = new Map();
	let nextID = 1;
	let quitObserverRegistered = false;
	let tabObserverID = null;
	let clipboardReadsHooked = false;

	// For tests: the tab's class, so its error page can be drawn without a
	// server (function declarations are hoisted, so it is defined here)
	this._Instance = CodingInstance;

	/**
	 * @param {String} collectionKey
	 * @return {CodingInstance|null}
	 */
	this.getByCollectionKey = function (collectionKey) {
		return byCollection.get(collectionKey) || null;
	};

	/**
	 * @param {Object} options
	 * @param {Zotero.Collection} options.collection
	 * @param {String} options.workspacePath
	 * @param {Window} [options.window]
	 * @return {Promise<CodingInstance>}
	 */
	this.open = async function ({ collection, workspacePath, window: win }) {
		if (!collection || !workspacePath) {
			throw new Error('collection and workspacePath required');
		}
		win = win || Zotero.getMainWindow();
		if (!win) {
			throw new Error('No Zotero window available for Coding tab');
		}
		this._ensureQuitObserver();
		this._ensureTabObserver();
		this._ensureClipboardReads();

		let existing = byCollection.get(collection.key);
		if (existing && existing.tabID) {
			if (existing._window === win && win.Zotero_Tabs._getTab(existing.tabID).tab) {
				win.Zotero_Tabs.select(existing.tabID);
				existing._updateDocShellActivity();
				return existing;
			}
			// Its tab is gone (the window it lived in was closed), so it is
			// not something to bring forward. Drop it and open a new one.
			try {
				await existing.destroy();
			}
			catch (e) {
				Zotero.logError(e);
			}
			this._forget(existing.instanceID);
		}

		let instance = new CodingInstance(win, nextID++, collection, workspacePath);
		byID.set(instance.instanceID, instance);
		byCollection.set(collection.key, instance);
		await instance.init();
		return instance;
	};

	/**
	 * Mirror Reader: keep only the selected Coding tab's remote <browser>
	 * docShell active so OOP content actually paints.
	 */
	this._ensureTabObserver = function () {
		if (tabObserverID) {
			return;
		}
		tabObserverID = Zotero.Notifier.registerObserver({
			notify: (event, type) => {
				if (type !== 'tab' || event !== 'select') {
					return;
				}
				for (let inst of byID.values()) {
					inst._updateDocShellActivity();
				}
			}
		}, ['tab'], 'coding');
	};

	/**
	 * @param {Number} instanceID
	 */
	this._forget = function (instanceID) {
		let inst = byID.get(instanceID);
		if (!inst) {
			return;
		}
		byID.delete(instanceID);
		if (byCollection.get(inst.collectionKey) === inst) {
			byCollection.delete(inst.collectionKey);
		}
		inst.destroy();
	};

	/**
	 * @param {String} collectionKey
	 * @return {Zotero.Collection|null}
	 */
	this.getCollectionByKey = function (collectionKey) {
		if (!collectionKey) {
			return null;
		}
		let collection = Zotero.Collections.getByLibraryAndKey(
			Zotero.Libraries.userLibraryID,
			collectionKey
		);
		if (collection) {
			return collection;
		}
		for (let library of Zotero.Libraries.getAll()) {
			collection = Zotero.Collections.getByLibraryAndKey(
				library.libraryID,
				collectionKey
			);
			if (collection) {
				return collection;
			}
		}
		return null;
	};

	/**
	 * The container a project's workbench always opens in: 1000-60999, from
	 * its folder's path.
	 *
	 * @param {String} workspacePath
	 * @return {Number}
	 */
	this.userContextFor = function (workspacePath) {
		let hash = 0;
		for (let ch of String(workspacePath)) {
			hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
		}
		return 1000 + hash % 60000;
	};

	/**
	 * Whether a page is one of the Coding workbenches themselves: the top
	 * document of a Coding tab's <browser>, from that workbench's own server.
	 * Not a frame inside it -- extension webviews and notebook output run in
	 * frames, with code that is not the workbench's.
	 *
	 * @param {WindowContext} windowContext
	 * @return {Boolean}
	 */
	this.isWorkbenchPage = function (windowContext) {
		try {
			let context = windowContext?.browsingContext;
			if (!context || context.parent) {
				return false;
			}
			let origin = windowContext.documentPrincipal?.originNoSuffix;
			return this._workbenches().some(w => w.browser === context.embedderElement && w.origin === origin);
		}
		catch (e) {
			Zotero.logError(e);
		}
		return false;
	};

	/**
	 * @return {Object[]} [{ browser, origin }] for each open workbench
	 */
	this._workbenches = function () {
		let list = [];
		for (let inst of byID.values()) {
			if (inst._browser && inst._workbenchURL) {
				list.push({ browser: inst._browser, origin: new URL(inst._workbenchURL).origin });
			}
		}
		return list;
	};

	/**
	 * Let the workbench read the clipboard when the user pastes.
	 *
	 * The workbench pastes through navigator.clipboard: the terminal's Cmd+V,
	 * the editor's Paste menu, images into the chat. Gecko asks the user to
	 * confirm each read from a web page with a small "Paste" menu at the
	 * pointer (toolkit ClipboardContextMenu), and anything else -- a key, a
	 * click elsewhere -- is a no, which the workbench reports as "Unable to
	 * read from the browser's clipboard". The workbench is the app's own page
	 * on its own local server, and the read only happens on the user's paste,
	 * so for it alone the answer is yes without asking. Every other page --
	 * the built-in browser, the reader, a webview inside the workbench -- is
	 * still asked; no pref changes.
	 */
	this._ensureClipboardReads = function () {
		if (clipboardReadsHooked) {
			return;
		}
		clipboardReadsHooked = true;
		let { ClipboardContextMenu } = ChromeUtils.importESModule('resource://gre/modules/ClipboardContextMenu.sys.mjs');
		let { PromptUtils } = ChromeUtils.importESModule('resource://gre/modules/PromptUtils.sys.mjs');
		let ask = ClipboardContextMenu.confirmUserPaste;
		ClipboardContextMenu.confirmUserPaste = function (windowContext, ...rest) {
			if (Ahafrog.Coding.isWorkbenchPage(windowContext)) {
				return Promise.resolve(PromptUtils.objectToPropBag({ ok: true }));
			}
			return ask.call(this, windowContext, ...rest);
		};
	};

	this._ensureQuitObserver = function () {
		if (quitObserverRegistered) {
			return;
		}
		quitObserverRegistered = true;
		Services.obs.addObserver({
			observe: function (_subject, topic) {
				if (topic === 'quit-application') {
					// Every signal goes out now; the async tidy-up after it may
					// not get to run before the process exits
					Ahafrog.AI.Coding.Server.killAllNow();
					Ahafrog.AI.Coding.Server.stopAll().catch(e => Zotero.logError(e));
				}
			}
		}, 'quit-application', false);
	};
};

/**
 * @param {Window} win
 * @param {Number} instanceID
 * @param {Zotero.Collection} collection
 * @param {String} workspacePath
 */
function CodingInstance(win, instanceID, collection, workspacePath) {
	this._window = win;
	this.instanceID = instanceID;
	this.collection = collection;
	this.collectionKey = collection.key;
	this.workspacePath = workspacePath;
	this.tabID = null;
	this._browser = null;
	this._pane = null;
	this._split = null;
	this._destroyed = false;
}

// For tests: a tab's own behaviour, without a server behind it
Ahafrog.Coding._Instance = CodingInstance;

CodingInstance.prototype.init = async function () {
	let title = Zotero.ftl.formatValueSync('coding-tab-title', { name: this.collection.name });
	let { id, container } = this._window.Zotero_Tabs.add({
		type: 'coding',
		title,
		data: {
			icon: 'surface-coding',
			instanceID: this.instanceID,
			collectionKey: this.collectionKey,
			workspacePath: this.workspacePath,
		},
		select: true,
		onClose: () => Ahafrog.Coding._forget(this.instanceID),
		confirmClose: () => this._confirmClose(),
	});
	this.tabID = id;
	this._tabContainer = container;

	let split = this._window.document.createXULElement('hbox');
	split.setAttribute('flex', '1');
	split.classList.add('coding-split');
	this._tabContainer.appendChild(split);
	this._split = split;

	let workbenchWrap = this._window.document.createXULElement('vbox');
	workbenchWrap.setAttribute('flex', '1');
	workbenchWrap.classList.add('coding-workbench-wrap');
	split.appendChild(workbenchWrap);
	this._workbenchWrap = workbenchWrap;

	// The <browser> is created lazily in _createWorkbenchBrowser once the
	// server URL is known, so the frameloader is constructed exactly once
	// with its final remoteType. Inserting first and then flipping via
	// changeRemoteness()/construct() (the HiddenBrowser dance) leaves the
	// remote layer tree unbound: DOM mounts and monaco reports healthy, but
	// the parent compositor shows a permanent white pane.
	this._fallback = this._window.document.createElement('div');
	this._fallback.className = 'coding-workbench-fallback';
	this._fallback.hidden = true;
	workbenchWrap.appendChild(this._fallback);

	this._agentBar = this._window.document.createElement('div');
	this._agentBar.className = 'coding-agent-bar';
	workbenchWrap.insertBefore(this._agentBar, this._fallback);
	this._renderAgentBar().catch(e => Zotero.logError(e));

	this._pane = this._window.document.createXULElement('coding-context-pane');
	this._pane.style.width = '300px';
	this._pane.style.minWidth = '260px';
	this._pane.style.maxWidth = '420px';
	split.appendChild(this._pane);

	// Rail starts collapsed (workbench Chat is the primary surface); the
	// strip is the only affordance to reopen it.
	this._strip = this._window.document.createElement('div');
	this._strip.className = 'coding-context-strip';
	let stripBtn = this._window.document.createElement('button');
	this._window.document.l10n.setAttributes(stripBtn, 'coding-context-strip-open');
	stripBtn.addEventListener('click', () => this.setPaneCollapsed(false));
	this._strip.appendChild(stripBtn);
	split.appendChild(this._strip);
	this.setPaneCollapsed(true);

	this._attachConsoleProbe();
	this._removeExitListener = Ahafrog.AI.Coding.Server.onUnexpectedExit?.((path) => {
		if (path == this.workspacePath) {
			this._recover('server');
		}
	});

	// Starting the server and booting the workbench takes seconds; the frog
	// walks over the empty pane until it is up (or fails)
	this._loading = Ahafrog.AF.Mascot?.loading(workbenchWrap, {
		message: Zotero.ftl?.formatValueSync('coding-loading') || '',
		max: 30000,
	});

	try {
		let { url } = await Ahafrog.AI.Coding.Server.start({
			workspacePath: this.workspacePath,
		});
		this._workbenchURL = url;
		this._createWorkbenchBrowser(url);
		this._loadWorkbench(url);
		if (this._pane.bindInstance) {
			this._pane.bindInstance(this, { serverOK: true, workbenchURL: url });
		}
		this._armWorkbenchWatchdog(url);
	}
	catch (e) {
		Zotero.logError(e);
		if (this._pane.bindInstance) {
			this._pane.bindInstance(this, {
				serverOK: false,
				error: String(e.message || e),
			});
		}
		this._showFallback(String(e.message || e), e);
	}
};

/**
 * Create the workbench <browser> with its final remoteType and insert it,
 * so the frameloader (and its remote layer tree) is constructed exactly
 * once. Never flip remoteness on an inserted browser -- the rebuilt layer
 * tree stays unbound from the compositor and the pane renders white.
 * @param {String} url
 */
CodingInstance.prototype._createWorkbenchBrowser = function (url) {
	if (this._browser || !url || !this._workbenchWrap) {
		return;
	}
	let doc = this._window.document;
	let browser = doc.createXULElement('browser');
	browser.setAttribute('type', 'content');
	browser.setAttribute('flex', '1');
	browser.setAttribute('remote', 'true');
	browser.setAttribute('maychangeremoteness', 'true');
	// One container per project, the same every time: the workbench's
	// storage is per origin and container, and it holds the folder's trust,
	// the open files, notebook kernels and chat threads (with the same port,
	// Server.preferredPort). A container per tab was once a guard against a
	// reused process showing a white page; the container stays apart from
	// every other project's, and reopening was checked to load.
	browser.setAttribute('usercontextid', String(Ahafrog.Coding.userContextFor(this.workspacePath)));
	browser.setAttribute('disablehistory', 'true');
	browser.setAttribute('disableglobalhistory', 'true');
	browser.classList.add('coding-workbench');

	// Fission site-isolated type for this http(s) origin + user context
	let uri = Services.io.newURI(url);
	let remoteType = 'webIsolated=' + uri.scheme + '://' + uri.host;
	try {
		let { E10SUtils } = ChromeUtils.importESModule(
			'resource://gre/modules/E10SUtils.sys.mjs'
		);
		let oa = E10SUtils.predictOriginAttributes({ browser });
		let predicted = E10SUtils.getRemoteTypeForURI(
			url,
			true,
			false,
			E10SUtils.DEFAULT_REMOTE_TYPE,
			null,
			oa
		);
		if (predicted && String(predicted).indexOf('webIsolated=') === 0) {
			remoteType = predicted;
		}
	}
	catch (e) {}
	browser.setAttribute('remoteType', remoteType);

	this._workbenchWrap.insertBefore(browser, this._fallback);
	this._browser = browser;
	// The workbench's content process can die (out of memory, a crash in
	// Gecko): the tab then shows nothing at all until it is closed
	browser.addEventListener('oop-browser-crashed', (event) => {
		if (event.isTopFrame !== false) {
			this._recover('content');
		}
	});
	// A drop on the workbench passes through this window first, with the
	// Finder paths and item IDs the page itself is not given; its chat asks
	// for them afterwards (Bridge.noteDrop, vs/ahafrog/chatDrop.js)
	browser.addEventListener('drop', (event) => {
		Ahafrog.AI.Coding.Bridge?.noteDrop(this.workspacePath, event.dataTransfer);
	}, true);
	Zotero.debug('Ahafrog Coding: browser created remoteType=' + remoteType
		+ ' userContext=' + browser.getAttribute('usercontextid'));
	// Same as ReaderTab: inactive remote browsers throttle rAF and may never
	// paint even after monaco mounts (DOM present, white pane).
	this._updateDocShellActivity();
};

/**
 * Keep the OOP workbench painting while this tab is selected.
 * Inactive docShells throttle timers/rAF and can leave a white pane
 * even when .monaco-workbench exists in the content process.
 */
CodingInstance.prototype._updateDocShellActivity = function () {
	if (!this._browser || this._destroyed) {
		return;
	}
	try {
		let active = this._window.Zotero_Tabs.selectedID == this.tabID;
		this._browser.docShellIsActive = active;
		Zotero.debug('Ahafrog Coding: docShellIsActive=' + active
			+ ' tab=' + this.tabID);
	}
	catch (e) {
		Zotero.debug('Ahafrog Coding: docShellIsActive failed: ' + e);
	}
};

/**
 * Load coding web workbench into the content browser.
 * @param {String} url
 */
CodingInstance.prototype._loadWorkbench = function (url) {
	if (!this._browser || !url) {
		return;
	}
	const SANDBOXED_SCRIPTS = 0x80;
	try {
		if (this._browser.browsingContext) {
			this._browser.browsingContext.sandboxFlags &= ~SANDBOXED_SCRIPTS;
		}
	}
	catch (e) {}
	// Tell the workbench which half of the palette to wear. Its own
	// auto-detect lands on a stock dark theme that ignores our colours, so the
	// server picks the base theme from this instead; read at every load, so a
	// reload after switching light/dark gets the new one.
	try {
		let u = new URL(url);
		let dark = this._window.matchMedia('(prefers-color-scheme: dark)').matches;
		u.searchParams.set('afScheme', dark ? 'dark' : 'light');
		// And which language to speak: the app's own, so the workbench never
		// mixes English menus into a Chinese app or the other way round.
		u.searchParams.set('afLocale', Ahafrog.AF.I18n.surfaceLocale());
		// And which agent its chat starts on (agents.js chatPick): the
		// workbench's own storage is new with every port, so the app keeps it
		u.searchParams.set('afAgent', Ahafrog.AI.Coding.Agents.chatPick());
		url = u.toString();
	}
	catch (e) {
		Zotero.logError(e);
	}
	Zotero.debug('Ahafrog Coding: loading workbench ' + url);
	this._browser.loadURI(Services.io.newURI(url), {
		triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
	});
	this._updateDocShellActivity();
	if (this._dumpTimer) {
		this._window.clearTimeout(this._dumpTimer);
	}
	// Probe twice — monaco mounts asynchronously after BrowserMain.open().
	this._dumpTimer = this._window.setTimeout(() => {
		this._dumpWorkbenchState().catch(e => Zotero.debug('Ahafrog Coding dump failed: ' + e));
	}, 4000);
	this._window.setTimeout(() => {
		if (this._destroyed) {
			return;
		}
		this._dumpWorkbenchState().then((info) => {
			if (info && info.monaco) {
				this._loadedOK = true;
				this._loading?.done();
				if (this._fallback) {
					this._fallback.hidden = true;
				}
			}
		}).catch(e => Zotero.debug('Ahafrog Coding dump failed: ' + e));
	}, 12000);
};

/**
 * Capture content-process script errors for the workbench origin.
 */
CodingInstance.prototype._attachConsoleProbe = function () {
	if (this._consoleListener) {
		return;
	}
	this._consoleListener = {
		observe(msg) {
			try {
				if (!(msg instanceof Ci.nsIScriptError)) {
					return;
				}
				let src = msg.sourceName || '';
				if (src.indexOf('127.0.0.1') < 0 && src.indexOf('oss-dev') < 0) {
					return;
				}
				Zotero.debug(
					'Ahafrog Coding content error: ' + msg.errorMessage
					+ ' @ ' + src + ':' + msg.lineNumber
				);
			}
			catch (e) {}
		},
		QueryInterface: ChromeUtils.generateQI(['nsIConsoleListener']),
	};
	try {
		Services.console.registerListener(this._consoleListener);
	}
	catch (e) {
		Zotero.debug('Ahafrog Coding: console listener unavailable: ' + e);
		this._consoleListener = null;
	}
};

/**
 * Probe remote document via PageData actor (contentDocument is null OOP).
 */
CodingInstance.prototype._dumpWorkbenchState = async function () {
	let b = this._browser;
	if (!b) {
		return;
	}
	let remoteType = '';
	try {
		remoteType = b.remoteType || '';
	}
	catch (e) {}
	let info = {
		box: Math.round(b.clientWidth) + 'x' + Math.round(b.clientHeight),
		remoteType,
		uri: (b.currentURI && b.currentURI.spec) || '',
		contentTitle: b.contentTitle || '',
		title: null,
		monaco: false,
		docShellIsActive: null,
		bodyLen: -1,
		bodyText: '',
	};
	try {
		info.docShellIsActive = !!b.docShellIsActive;
	}
	catch (e) {}
	try {
		let bc = b.browsingContext && b.browsingContext.top;
		let wg = bc && bc.currentWindowGlobal;
		if (wg) {
			let actor = wg.getActor('PageData');
			info.title = await actor.sendQuery('title');
			info.monaco = await actor.sendQuery('querySelectorMatches', {
				selector: '.monaco-workbench',
			});
			let html = await actor.sendQuery('documentHTML');
			info.bodyLen = html ? html.length : 0;
			if (html && html.indexOf('more than once') >= 0) {
				info.createTwice = true;
			}
			let text = await actor.sendQuery('bodyText');
			info.bodyText = text ? String(text).slice(0, 240) : '';
		}
	}
	catch (e) {
		info.actorError = String(e.message || e);
	}
	Zotero.debug('Ahafrog Coding dump: ' + JSON.stringify(info));
	return info;
};

/**
 * Arm a soft watchdog. Success = monaco mounted (or a real workbench title),
 * not merely "URL contains 127.0.0.1" — that masked permanent white screens.
 *
 * @param {String} url
 */
CodingInstance.prototype._armWorkbenchWatchdog = function (url) {
	if (this._watchdog) {
		this._window.clearTimeout(this._watchdog);
	}
	this._loadedOK = false;
	this._attachLoadProbe();
	// Not one look at 15 seconds: a cold daemon in dev mode loads hundreds of
	// unbundled modules, and the first open of the day routinely mounted
	// after the verdict -- leaving the "could not be shown" panel over a
	// workbench that was there. So the panel goes up at 15 seconds, the
	// workbench keeps being asked for two minutes, and the panel comes down
	// the moment it answers.
	let started = Date.now();
	let check = async () => {
		this._watchdog = null;
		if (this._destroyed || this._loadedOK) {
			return;
		}
		let mounted = false;
		let info = null;
		try {
			info = await this._dumpWorkbenchState();
			mounted = !!(info && (info.monaco
				|| (info.title && info.title.indexOf('Code') >= 0)
				|| (info.contentTitle && info.contentTitle.indexOf('Code') >= 0)));
		}
		catch (e) {}
		Zotero.debug(
			'Ahafrog Coding: watchdog mounted=' + mounted
			+ ' title=' + (info && info.title)
		);
		if (this._destroyed) {
			return;
		}
		if (mounted) {
			this._loadedOK = true;
			this._loading?.done();
			if (this._fallback) {
				this._fallback.hidden = true;
			}
			return;
		}
		if (!this._blankShown) {
			this._blankShown = true;
			this._onWorkbenchBlank();
		}
		if (Date.now() - started < 120000) {
			this._watchdog = this._window.setTimeout(check, 3000);
		}
	};
	this._blankShown = false;
	this._watchdog = this._window.setTimeout(check, 15000);
};

/**
 * Observe navigation/title. Do NOT mark _loadedOK on URI alone — that hid
 * permanent white screens whenever 127.0.0.1 loaded without monaco.
 */
CodingInstance.prototype._attachLoadProbe = function () {
	if (!this._browser || this._loadProbeAttached) {
		return;
	}
	this._loadProbeAttached = true;
	let onLocation = () => {
		try {
			let spec = this._browser.currentURI && this._browser.currentURI.spec;
			if (spec && spec.indexOf('127.0.0.1') >= 0) {
				Zotero.debug('Ahafrog Coding: workbench navigated to ' + spec);
			}
		}
		catch (e) {}
	};
	let onTitle = () => {
		try {
			let title = this._browser.contentTitle || '';
			if (title && /Code|Ahafrog|OSS/i.test(title)) {
				this._loadedOK = true;
				this._loading?.done();
				if (this._fallback) {
					this._fallback.hidden = true;
				}
				Zotero.debug('Ahafrog Coding: workbench title OK: ' + title);
			}
		}
		catch (e) {}
	};
	this._browser.addEventListener('pagetitlechanged', () => {
		onLocation();
		onTitle();
	});
	try {
		let Ci = Components.interfaces;
		let flags = Ci.nsIWebProgress.NOTIFY_STATE_NETWORK
			| Ci.nsIWebProgress.NOTIFY_LOCATION;
		this._progressListener = {
			QueryInterface: ChromeUtils.generateQI([
				'nsIWebProgressListener',
				'nsISupportsWeakReference',
			]),
			onStateChange(webProgress, request, stateFlags) {
				if (!webProgress.isTopLevel) {
					return;
				}
				const STATE_STOP = Ci.nsIWebProgressListener.STATE_STOP;
				const STATE_IS_NETWORK = Ci.nsIWebProgressListener.STATE_IS_NETWORK;
				if ((stateFlags & STATE_STOP) && (stateFlags & STATE_IS_NETWORK)) {
					onLocation();
					onTitle();
				}
			},
			onLocationChange(webProgress) {
				if (webProgress && webProgress.isTopLevel === false) {
					return;
				}
				onLocation();
			},
			onProgressChange() {},
			onStatusChange() {},
			onSecurityChange() {},
		};
		this._browser.addProgressListener(this._progressListener, flags);
	}
	catch (e) {
		Zotero.debug('Ahafrog Coding: progress listener unavailable: ' + e);
	}
};

/**
 * Called when the embedded workbench never navigates / mounts.
 */
CodingInstance.prototype._onWorkbenchBlank = function () {
	this._showFallback(Zotero.ftl.formatValueSync('coding-fallback-blank'));
};

/**
 * What went wrong and the ways forward.
 *
 * A server that could not find its shell says so in words, with a way to
 * point at it (Locate…): it used to print "Ahafrog coding server not
 * configured (pref ahafrog.codingServer)" -- a pref name, and no way on.
 *
 * @param {String} message
 * @param {Error} [error] - with .code from Coding.Server._spawnReal
 */
CodingInstance.prototype._showFallback = function (message, error) {
	if (!this._fallback) {
		return;
	}
	this._loading?.done();
	this._fallback.hidden = false;
	this._fallback.textContent = '';
	let doc = this._window.document;
	// Something went wrong: met with sympathy, then the ways forward below
	let frog = Ahafrog.AF.Mascot?.create(doc, 'crying', { once: true, then: 'sad' });
	if (frog) {
		this._fallback.appendChild(frog);
	}
	let noShell = error?.code == 'coding-shell-missing' || error?.code == 'coding-shell-moved';
	let p = doc.createElement('p');
	if (error?.code == 'coding-shell-missing') {
		doc.l10n.setAttributes(p, 'coding-fallback-no-shell');
	}
	else if (error?.code == 'coding-shell-moved') {
		doc.l10n.setAttributes(p, 'coding-fallback-shell-moved', { path: error.script || '' });
	}
	else {
		p.textContent = message;
	}
	this._fallback.appendChild(p);
	let hint = doc.createElement('p');
	hint.className = 'coding-fallback-hint';
	doc.l10n.setAttributes(hint, 'coding-fallback-retry-hint');
	this._fallback.appendChild(hint);

	let start = () => {
		this._recoveries = [];
		this._loading = Ahafrog.AF.Mascot?.loading(this._workbenchWrap, {
			message: Zotero.ftl?.formatValueSync('coding-loading') || '',
			max: 30000,
		});
		return this.reloadWorkbench().catch((e) => {
			Zotero.logError(e);
			this._showFallback(String(e.message || e), e);
		});
	};
	if (noShell) {
		let locate = doc.createElement('button');
		locate.className = 'coding-fallback-locate';
		doc.l10n.setAttributes(locate, 'coding-fallback-locate');
		locate.addEventListener('click', async () => {
			locate.disabled = true;
			try {
				if (await this.locateShell()) {
					await start();
					return;
				}
			}
			catch (e) {
				Zotero.logError(e);
			}
			locate.disabled = false;
		});
		this._fallback.appendChild(locate);
	}
	let retry = doc.createElement('button');
	doc.l10n.setAttributes(retry, 'coding-fallback-retry');
	retry.addEventListener('click', () => {
		retry.disabled = true;
		start();
	});
	this._fallback.appendChild(retry);
	if (this._workbenchURL) {
		let openWeb = this._window.document.createElement('button');
		this._window.document.l10n.setAttributes(openWeb, 'coding-fallback-open-browser');
		openWeb.addEventListener('click', () => {
			Zotero.launchURL(this._workbenchURL);
		});
		this._fallback.appendChild(openWeb);
	}
	let openExt = this._window.document.createElement('button');
	this._window.document.l10n.setAttributes(openExt, 'coding-fallback-open-external');
	openExt.addEventListener('click', () => {
		Ahafrog.AI.Coding.Launch.openFolder(this.workspacePath).catch(e => Zotero.logError(e));
	});
	this._fallback.appendChild(openExt);
};

/**
 * Ask where the Coding shell is and remember it: the checkout, or its
 * features/experiment/coding/shell, whichever the user picks.
 *
 * @return {Promise<Boolean>} true when a shell was found and remembered
 */
CodingInstance.prototype.locateShell = async function () {
	let Server = Ahafrog.AI.Coding.Server;
	let doc = this._window.document;
	let { FilePicker } = ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');
	let fp = new FilePicker();
	fp.init(this._window, await doc.l10n.formatValue('coding-fallback-locate-title'), fp.modeGetFolder);
	if ((await fp.show()) !== fp.returnOK) {
		return false;
	}
	let script = await Server.scriptIn(fp.file);
	if (!script) {
		await Ahafrog.AF.Dialog.show(this._window, {
			title: await doc.l10n.formatValue('coding-fallback-locate-title'),
			message: await doc.l10n.formatValue('coding-fallback-locate-wrong'),
			cancel: false,
		});
		return false;
	}
	Server.setServerScript(script);
	return true;
};

/**
 * The strip above the workbench: the desktop agents on this machine
 * (WorkBuddy, Cursor, ...), each a button that opens the project folder in it.
 *
 * Which agent runs here is chosen in the chat's own picker now, where it runs
 * (shell/extensions/ahafrog-agent); the CLI agents are offered there too, to
 * open in a terminal. With no desktop agent installed the strip is hidden.
 */
CodingInstance.prototype._renderAgentBar = async function () {
	let bar = this._agentBar;
	if (!bar) {
		return;
	}
	let doc = this._window.document;
	let Agents = Ahafrog.AI.Coding.Agents;
	bar.textContent = '';
	let apps = (await Agents.detect()).filter(a => a.kind == 'app');
	bar.hidden = !apps.length;
	for (let app of apps) {
		let open = doc.createElement('button');
		open.className = 'coding-agent-app';
		doc.l10n.setAttributes(open, 'coding-agent-open-in', { name: app.name });
		open.addEventListener('click', () => {
			Agents.openApp(app, this.workspacePath).catch(e => Zotero.logError(e));
		});
		bar.appendChild(open);
	}
};

CodingInstance.prototype.reloadWorkbench = async function () {
	if (this._fallback) {
		this._fallback.hidden = true;
		this._fallback.textContent = '';
	}
	let { url } = await Ahafrog.AI.Coding.Server.restart(this.workspacePath);
	this._workbenchURL = url;
	// A new <browser> for the new server. The old page reloaded in place, at
	// the same origin as before (Server.preferredPort), mixed the last page's
	// modules with the new page's: a white workbench
	this._replaceBrowser();
	this._createWorkbenchBrowser(url);
	this._loadWorkbench(url);
	if (this._pane.bindInstance) {
		this._pane.bindInstance(this, { serverOK: true, workbenchURL: url });
	}
	this._armWorkbenchWatchdog(url);
};

/**
 * Bring the workbench back after its server or its content process died:
 * a new <browser> for a crashed page, a new server for a dead one. Three
 * times in two minutes at most -- something that keeps dying is shown as
 * the failure it is, with the way to start again by hand.
 *
 * @param {String} what - 'server' | 'content'
 */
CodingInstance.prototype._recover = async function (what) {
	if (this._destroyed || this._recovering) {
		return;
	}
	let now = Date.now();
	this._recoveries = (this._recoveries || []).filter(at => now - at < 120000);
	if (this._recoveries.length >= 3) {
		this._showFallback(Zotero.ftl.formatValueSync('coding-fallback-blank'));
		return;
	}
	this._recoveries.push(now);
	this._recovering = true;
	Zotero.debug('Ahafrog Coding: recovering from a dead ' + what);
	this._loading?.done();
	this._loading = Ahafrog.AF.Mascot?.loading(this._workbenchWrap, {
		message: Zotero.ftl?.formatValueSync('coding-restarting') || '',
		max: 30000,
	});
	try {
		if (what == 'content' && this._browser) {
			// A crashed frameloader cannot be reused; the server is fine
			this._replaceBrowser();
			this._createWorkbenchBrowser(this._workbenchURL);
			this._loadWorkbench(this._workbenchURL);
			this._armWorkbenchWatchdog(this._workbenchURL);
		}
		else {
			await this.reloadWorkbench();
		}
	}
	catch (e) {
		Zotero.logError(e);
		this._showFallback(String(e.message || e), e);
	}
	finally {
		this._recovering = false;
	}
};

/**
 * Whether the tab may close: yes, unless the workbench has files with
 * unsaved changes and the user would rather go back to them.
 *
 * The workbench keeps unsaved work for later in its own storage, which is
 * new with every start (the port changes), so a closed tab's unsaved edits
 * are gone. The page says it has some by refusing to unload; nothing is
 * shown by Gecko with 'dontUnload', the question is the app's own.
 *
 * @return {Promise<Boolean>}
 */
CodingInstance.prototype._confirmClose = async function () {
	let browser = this._browser;
	if (!browser || this._destroyed) {
		return true;
	}
	let permitUnload = true;
	try {
		({ permitUnload } = await browser.asyncPermitUnload('dontUnload'));
	}
	catch (e) {
		// A crashed or unloaded page has nothing to keep
		return true;
	}
	if (permitUnload) {
		return true;
	}
	return this._askToClose();
};

/**
 * @return {Boolean} true to close without saving
 */
CodingInstance.prototype._askToClose = function () {
	let [title, text, close] = Zotero.ftl.formatValuesSync([
		'coding-close-unsaved-title', 'coding-close-unsaved-message', 'coding-close-unsaved-close',
	]);
	let ps = Services.prompt;
	let choice = ps.confirmEx(this._window, title, text,
		ps.BUTTON_POS_0 * ps.BUTTON_TITLE_IS_STRING + ps.BUTTON_POS_1 * ps.BUTTON_TITLE_CANCEL + ps.BUTTON_POS_1_DEFAULT,
		close, null, null, null, {});
	return choice == 0;
};

/**
 * Drop the workbench <browser>, so the next _createWorkbenchBrowser() makes a
 * fresh one.
 */
CodingInstance.prototype._replaceBrowser = function () {
	if (!this._browser) {
		return;
	}
	if (this._progressListener) {
		try {
			this._browser.removeProgressListener(this._progressListener);
		}
		catch (e) {}
		this._progressListener = null;
	}
	this._browser.remove();
	this._browser = null;
	this._loadProbeAttached = false;
};

CodingInstance.prototype.setPaneCollapsed = function (collapsed) {
	if (!this._pane) {
		return;
	}
	this._pane.hidden = !!collapsed;
	if (this._strip) {
		this._strip.hidden = !collapsed;
	}
};

CodingInstance.prototype.close = function () {
	if (this.tabID) {
		let id = this.tabID;
		this.tabID = null;
		this._window.Zotero_Tabs.close(id);
	}
	Ahafrog.Coding._forget(this.instanceID);
};

CodingInstance.prototype.destroy = async function () {
	if (this._destroyed) {
		return;
	}
	this._destroyed = true;
	this._removeExitListener?.();
	if (this._watchdog) {
		this._window.clearTimeout(this._watchdog);
		this._watchdog = null;
	}
	if (this._dumpTimer) {
		this._window.clearTimeout(this._dumpTimer);
		this._dumpTimer = null;
	}
	if (this._consoleListener) {
		try {
			Services.console.unregisterListener(this._consoleListener);
		}
		catch (e) {}
		this._consoleListener = null;
	}
	try {
		await Ahafrog.AI.Coding.Server.release(this.workspacePath);
	}
	catch (e) {
		Zotero.logError(e);
	}
};
