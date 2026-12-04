/*
	Studio tab host.

	Studio's surface is the design workspace vendored under open-design/: a local
	daemon serving a static web UI. So this is the Coding tab's shape rather than
	the Canvas tab's -- a remote <browser> pointed at 127.0.0.1, not an iframe
	loading resource://.

	The awkward parts are copied deliberately, not reinvented. Both were paid for
	once already in codingInstance.js:
	  - a fresh userContext, so the content process is not reused
	  - docShell activity follow the selected tab, or an inactive remote browser
	    throttles rAF and never paints (DOM present, blank pane)
*/

Ahafrog.Studio = Ahafrog.Studio || {};

// Studio and Coding are full web apps in our own tabs, and the default 10s
// content watchdog killed their startup scripts mid-render ("Script terminated
// by timeout"), leaving a blank canvas. Raise the default, but keep a bound so
// a runaway page still can't hang forever. Set here rather than in a prefs
// file because those only reach a staged app through a full rebuild.
try {
	let defaults = Services.prefs.getDefaultBranch('');
	if (defaults.getIntPref('dom.max_script_run_time', 10) < 60) {
		defaults.setIntPref('dom.max_script_run_time', 60);
	}
}
catch (e) {
	Zotero.debug('Studio: could not raise dom.max_script_run_time -- ' + e, 2);
}

Ahafrog.Studio.Tab = new function () {
	// Studio: the tab says what the workspace is for, in the
	// app's language, not the vendored app's product name
	function studioName() {
		return Zotero.ftl?.formatValueSync('menu-tools-ai-studio-title') || 'Studio';
	}

	// Open Design keeps its own language choice in localStorage and, without
	// one, follows navigator.languages -- which is not the app's setting. A
	// pick tagged 'manual' wins over both (its i18n/index.tsx
	// detectInitialLocale), so the app's language is written there once the
	// page is up, and the page reloaded if it had started in another one.
	// (The parent cannot write it before the load: legacy DOM storage refuses
	// createStorage without a window.)
	const OD_LOCALE_KEY = 'ahafrog-research:locale';
	const OD_LOCALE_SOURCE_KEY = 'ahafrog-research:locale-source';
	// Design Studio's whole settings object (its state/config.ts). Its
	// "API vs local agent" switch is `mode` ('api' | 'daemon') in there, so
	// the app's AI settings reach it the same way the language does
	const OD_CONFIG_KEY = 'ahafrog-research:config';

	/**
	 * Studio's config after applying the app's AI settings for Studio.
	 *
	 * API mode (Settings → AI → Studio: API) carries the app's own endpoint,
	 * key and model, so the user sets up one provider, once. Agent mode only
	 * flips `mode` back: the API fields are left as they were. Every other
	 * field of Studio's config is kept.
	 *
	 * @param {String|null} raw - Studio's stored config JSON, if any
	 * @param {Object} settings - { mode: 'api'|'agent', provider } where
	 *     provider is Ahafrog.AI.Provider.getConfig()'s result
	 * @return {String|null} the JSON to store, or null to leave it alone
	 */
	this.studioConfigFor = function (raw, { mode, provider }) {
		let config = {};
		try {
			config = raw ? JSON.parse(raw) || {} : {};
		}
		catch (e) {
			config = {};
		}
		let next = { ...config };
		if (mode == 'api' && provider?.ready && provider.channel == 'custom') {
			let protocol = provider.api == 'anthropic' ? 'anthropic' : 'openai';
			// Studio adds /v1/messages to an Anthropic base itself
			let baseUrl = protocol == 'anthropic'
				? provider.baseURL.replace(/\/v1\/?$/, '')
				: provider.baseURL;
			Object.assign(next, {
				mode: 'api',
				apiKey: provider.apiKey || '',
				baseUrl,
				apiProviderBaseUrl: baseUrl,
				model: provider.model,
				apiProtocol: protocol,
			});
		}
		else {
			next.mode = 'daemon';
		}
		// A fresh Studio has no stored config: only its mode differs from its
		// defaults when we leave it on the agent
		if (!raw && next.mode == 'daemon') {
			return null;
		}
		let json = JSON.stringify(next);
		return json == raw ? null : json;
	};

	/**
	 * @param {XULBrowserElement} browser - the workspace browser, loading or loaded
	 * @param {Object} [options]
	 * @param {Boolean} [options.reload=true] - reload when the language changed
	 * @return {Promise<{locale: String, changed: Boolean}|null>}
	 */
	this.pinLanguage = async function (browser, { reload = true } = {}) {
		let locale = Ahafrog.AF.I18n.isChinese() ? 'zh-CN' : 'en';
		for (let i = 0; i < 300; i++) {
			try {
				let wg = browser.browsingContext?.currentWindowGlobal;
				let spec = wg?.documentURI?.spec || '';
				if (wg && /^https?:/.test(spec)) {
					let actor = wg.getActor('PageData');
					let items = { [OD_LOCALE_KEY]: locale, [OD_LOCALE_SOURCE_KEY]: 'manual' };
					// The AI settings travel with the language: one write, at
					// most one reload
					try {
						let stored = await actor.sendQuery('getLocalStorage', { keys: [OD_CONFIG_KEY] });
						let config = this.studioConfigFor(stored?.[OD_CONFIG_KEY] ?? null, {
							mode: Ahafrog.AI.Routing?.modeFor('studio') || 'agent',
							provider: await Ahafrog.AI.Provider.getConfig(),
						});
						if (config) {
							items[OD_CONFIG_KEY] = config;
						}
					}
					catch (e) {
						Zotero.debug('Studio: AI settings not applied: ' + e, 2);
					}
					let changed = await actor.sendQuery('setLocalStorage', { items });
					if (changed && reload) {
						browser.reload();
					}
					return { locale, changed };
				}
			}
			catch (e) {
				// The document can be swapped mid-query; try the next one
			}
			await Zotero.Promise.delay(100);
		}
		return null;
	};

	let instances = new Map();
	let nextID = 1;

	// Settings → AI → Studio changed while Studio is open: apply it now (the
	// page reloads once) rather than at the next launch
	this.applySettingsToOpen = function () {
		for (let instance of instances.values()) {
			if (instance._browser) {
				this.pinLanguage(instance._browser).catch(e => Zotero.logError(e));
			}
		}
	};
	Zotero.Prefs.registerObserver('ai.route.studio.mode', () => this.applySettingsToOpen());

	/**
	 * Open the Studio tab, or focus the one already open.
	 *
	 * One tab, not one per item: the daemon is a single workspace service, and
	 * a second tab would be a second view of the same session pretending to be
	 * independent.
	 *
	 * @param {Object} [options]
	 * @param {Window} [options.window]
	 * @param {Zotero.Collection} [options.collection] - the project this
	 *     workspace is for. Omitted, it is resolved from the app's own context.
	 * @return {Promise<StudioInstance|null>} null when open-design is absent
	 */
	this.open = async function ({ window: win, collection } = {}) {
		win = win || Zotero.getMainWindow();
		// The workspace used to open with no subject at all. Home's design card
		// resolved a project, checked it, and then called this without it -- so
		// the card said "design, in project X" and opened a Studio that had
		// never heard of X, and nothing it produced could be filed anywhere.
		// Resolving here as well means the menu entry is grounded too, rather
		// than only the path that happens to pass one.
		collection = this.projectFor(win, collection);
		for (let instance of [...instances.values()]) {
			// A tab whose start failed shows only the reason. Focusing it again
			// left the user on that message for good -- every click on 设计
			// returned to it and nothing retried -- so it is replaced instead.
			if (instance.tabID && !instance._browser && instance.lastError) {
				instance.close();
				continue;
			}
			if (instance.tabID) {
				// One workspace, so a second open re-points the existing one
				// rather than leaving it working on the previous project
				let changed = instance.projectCollectionID !== (collection?.id || null);
				instance.setProject(collection);
				win.Zotero_Tabs.select(instance.tabID);
				if (changed) {
					// A new project is a new subject; the paper the tab was
					// grounded on before no longer outranks it
					instance.groundedProjectID = null;
					instance.groundOnProject();
				}
				return instance;
			}
		}
		if (!Ahafrog.Studio.Daemon.isAvailable()) {
			return null;
		}
		let instance = new StudioInstance(win, nextID++);
		instances.set(instance.instanceID, instance);
		instance.setProject(collection);
		await instance.init();
		return instance;
	};

	/**
	 * Which project a workspace opened now would belong to.
	 *
	 * The rule, in one place, because three entry points need the same answer:
	 * an explicit project wins, otherwise the app's own context decides. Public
	 * because "which project is this for" is a question the surface should be
	 * able to answer, not only something open() knows in passing.
	 *
	 * @param {Window} [win]
	 * @param {Zotero.Collection} [collection] - an explicit project
	 * @return {Zotero.Collection|null}
	 */
	this.projectFor = function (win, collection) {
		return collection || Ahafrog.Projects?.contextFor(win) || null;
	};

	/**
	 * Open the workspace on a library item.
	 *
	 * What the item-scoped Studio did, carried onto this surface: the design
	 * starts from the paper rather than from nothing. The project is keyed off
	 * the item, so reopening a paper returns to its work instead of starting
	 * again.
	 *
	 * @param {Zotero.Item} item
	 * @param {Object} [options]
	 * @param {Window} [options.window]
	 * @return {Promise<StudioInstance|null>}
	 */
	this.openForItem = async function (item, { window: win } = {}) {
		let instance = await this.open({ window: win });
		if (!instance || !item) {
			return instance;
		}
		// After the tab, not before: grounding needs a running daemon, and a
		// failure here must leave the workspace open rather than nothing
		try {
			let projectID = await Ahafrog.Studio.Grounding.ensureProject(item);
			if (projectID) {
				instance.groundedProjectID = projectID;
				instance.groundedItemID = item.id;
				instance.showProject(projectID);
			}
		}
		catch (e) {
			Zotero.logError(e);
		}
		return instance;
	};

	/**
	 * Open a slide deck grounded in a paper, or in a collection of them.
	 *
	 * Figures are extracted before the tab so the workspace opens with
	 * something to work from; extraction runs a vision model per page and can
	 * take minutes, so it reports progress rather than appearing to hang.
	 *
	 * @param {Object} scope - { item } or { collection }
	 * @param {Object} [options]
	 * @param {Window} [options.window]
	 * @param {Function} [options.onProgress]
	 * @return {Promise<StudioInstance|null>}
	 */
	this.openDeck = async function (scope, { window: win, onProgress } = {}) {
		let instance = await this.open({ window: win });
		if (!instance) {
			return null;
		}
		try {
			let result = await Ahafrog.Studio.Grounding.ensureDeckProject(scope, {
				onProgress: (done, total) => {
					// Was a Chinese literal, shown as-is in an English UI. Sync,
					// so a late string cannot land after clearStatus()
					instance.setStatus(Zotero.ftl?.formatValueSync('studio-extracting-figures', { done, total })
						|| `${done}/${total}`);
					onProgress?.(done, total);
				}
			});
			if (result) {
				instance.groundedProjectID = result.projectID;
				instance.groundedItemID = scope.item?.id || null;
				instance.figureCount = result.figures.length;
				instance.showProject(result.projectID);
			}
			else {
				instance.lastError = Ahafrog.Studio.Grounding.lastError || null;
			}
		}
		catch (e) {
			Zotero.logError(e);
			instance.lastError = String(e.message || e);
		}
		instance.clearStatus();
		return instance;
	};

	this.get = function (instanceID) {
		return instances.get(instanceID);
	};

	// Script errors from the workspace page, into the debug log. The page runs
	// in another process, so without this a workspace that renders half its
	// UI leaves no trace of why. Registered once; matches the daemon's origin.
	var _consoleOrigins = new Set();
	var _consoleListener = null;
	this._attachConsoleProbe = function (origin) {
		_consoleOrigins.add(origin);
		if (_consoleListener) {
			return;
		}
		_consoleListener = {
			observe(msg) {
				try {
					if (!(msg instanceof Ci.nsIScriptError)) {
						return;
					}
					let src = msg.sourceName || '';
					if (![..._consoleOrigins].some(o => src.startsWith(o))) {
						return;
					}
					Zotero.debug('Studio content error: ' + msg.errorMessage
						+ ' @ ' + src + ':' + msg.lineNumber + ':' + msg.columnNumber);
				}
				catch (e) {}
			},
			QueryInterface: ChromeUtils.generateQI(['nsIConsoleListener']),
		};
		try {
			Services.console.registerListener(_consoleListener);
		}
		catch (e) {
			Zotero.debug('Studio: console listener unavailable: ' + e);
			_consoleListener = null;
		}
	};

	this._forget = function (instanceID) {
		instances.delete(instanceID);
	};

	function StudioInstance(win, instanceID) {
		this._window = win;
		this.instanceID = instanceID;
		this.tabID = null;
		this._browser = null;
		this._container = null;
		this.url = null;
		this.lastError = null;
		// Set when the workspace was opened on a library item
		this.groundedProjectID = null;
		this.groundedItemID = null;
		this.figureCount = 0;
		this.shownProjectID = null;
		// Which project this workspace belongs to. Distinct from
		// groundedProjectID, which is open-design's *own* project id for a
		// generated deck -- this is the research project the app is working in,
		// and it is what decides where the work is filed on disk.
		this.projectCollectionID = null;
	}

	/**
	 * Say which project the workspace is working in.
	 *
	 * Cheap on purpose: naming the subject must not run the figure extraction
	 * that openDeck() does, because that takes minutes and the user only asked
	 * to open the workspace.
	 *
	 * @param {Zotero.Collection|null} collection
	 */
	StudioInstance.prototype.setProject = function (collection) {
		this.projectCollectionID = collection?.id || null;
		if (this.tabID && collection) {
			// The tab says which project it is for, which is the whole reason a
			// second project's work does not silently land in the first one
			try {
				this._window.Zotero_Tabs.rename(this.tabID, `${studioName()} — ${collection.name}`);
			}
			catch (e) {
				Zotero.debug('Studio: could not rename tab: ' + e);
			}
		}
	};

	/**
	 * The project's collection, or null when the workspace has no subject.
	 *
	 * Re-read rather than held: a collection object cached at open time would
	 * go stale if it were renamed or deleted while the workspace stayed open.
	 *
	 * @return {Zotero.Collection|null}
	 */
	StudioInstance.prototype.getProject = function () {
		if (!this.projectCollectionID) {
			return null;
		}
		return Zotero.Collections.get(this.projectCollectionID) || null;
	};

	StudioInstance.prototype.init = async function () {
		let { id, container } = this._window.Zotero_Tabs.add({
			// Not type:'studio' yet -- that is the existing item-scoped artifacts
			// workspace, with four entry points and an element behind it. This
			// surface has to prove it opens before that one is retired; until
			// then they coexist and the cutover is a separate, revertible step.
			type: 'studio-design',
			title: studioName(),
			data: { instanceID: this.instanceID },
			select: true,
			onClose: () => {
				this._teardown();
				Ahafrog.Studio.Tab._forget(this.instanceID);
			}
		});
		this.tabID = id;
		this._container = container;
		// The tab exists now, so the name the project gave it can be applied --
		// setProject() runs before init() and had nothing to rename
		this.setProject(this.getProject());

		// Something on screen before the daemon answers. A tab that is blank for
		// however long a cold start takes is indistinguishable from a broken one.
		this._status = this._window.document.createXULElement('vbox');
		this._status.classList.add('studio-status');
		this._status.textContent = await this._string('studio-starting');
		this._container.appendChild(this._status);

		try {
			let session = await Ahafrog.Studio.Daemon.acquire();
			this.url = session.url;
			// Before the browser loads, so the workspace paints in the app's
			// look from the first frame. Scoped to the daemon's origin and a
			// no-op when already applied for it.
			Ahafrog.Studio.Skin?.apply(session.url);
			this._createBrowser(session.url);
		}
		catch (e) {
			Zotero.logError(e);
			this.lastError = String(e.message || e);
			this._status.textContent = this.lastError;
			return;
		}
		// Not awaited: the workspace is usable while the papers are written out,
		// and a large project should not hold the tab on a status line
		this.groundOnProject();
	};

	/**
	 * Open the design project that belongs to the current research project.
	 *
	 * Callers that already built a paper- or deck-grounded project (openWorkspace,
	 * openDeck) set groundedProjectID first; that more specific subject wins.
	 */
	StudioInstance.prototype.groundOnProject = async function () {
		let collection = this.getProject();
		if (!collection || !this._browser) {
			return;
		}
		// Re-checked when the id arrives: the user may have switched project, or
		// a paper-grounded open may have claimed the tab meanwhile
		let show = (id) => {
			if (id && id !== this.shownProjectID
					&& this.getProject()?.id === collection.id && !this.groundedProjectID) {
				this.showProject(id);
			}
		};
		try {
			// A project opened before is shown as soon as it is linked; its
			// grounding refresh carries on behind it
			show(await Ahafrog.Studio.Grounding.ensureWorkspaceProject(collection, { onReady: show }));
		}
		catch (e) {
			Zotero.logError(e);
		}
	};

	/**
	 * Say what is happening while the tab is still empty.
	 *
	 * Figure extraction is slow enough that silence reads as a hang.
	 */
	StudioInstance.prototype.setStatus = function (text) {
		if (this._status) {
			this._status.hidden = false;
			this._status.textContent = text;
		}
	};

	StudioInstance.prototype.clearStatus = function () {
		if (this._status && this._browser) {
			this._status.hidden = true;
		}
	};

	/**
	 * Point the workspace at a project.
	 *
	 * Without this the tab sits on the workspace's home screen and the project
	 * we just built is somewhere behind a menu -- which reads as "it did not
	 * couple to my paper at all", because from the screen nothing did.
	 *
	 * @param {String} projectID
	 */
	StudioInstance.prototype.showProject = function (projectID) {
		if (!this._browser || !this.url || !projectID) {
			return;
		}
		let target = this.url.replace(/\/?$/, '/')
			+ 'projects/' + encodeURIComponent(projectID);
		try {
			this._browser.fixupAndLoadURIString(target, {
				triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()
			});
			this.shownProjectID = projectID;
		}
		catch (e) {
			Zotero.logError(e);
		}
	};

	StudioInstance.prototype._string = async function (id) {
		try {
			return await this._window.document.l10n.formatValue(id);
		}
		catch (e) {
			return '';
		}
	};

	StudioInstance.prototype._createBrowser = function (url) {
		if (this._browser || !url) {
			return;
		}
		let doc = this._window.document;
		let browser = doc.createXULElement('browser');
		browser.setAttribute('type', 'content');
		browser.setAttribute('flex', '1');
		browser.setAttribute('remote', 'true');
		browser.setAttribute('maychangeremoteness', 'true');
		// A fresh user context per instance: reusing a content process that has
		// already booted this origin is what gave the Coding tab a white screen
		browser.setAttribute('usercontextid', String(2000 + this.instanceID));
		browser.setAttribute('disablehistory', 'true');
		browser.setAttribute('disableglobalhistory', 'true');
		browser.classList.add('studio-workspace');

		let uri = Services.io.newURI(url);
		let remoteType = 'webIsolated=' + uri.scheme + '://' + uri.host;
		try {
			let { E10SUtils } = ChromeUtils.importESModule(
				'resource://gre/modules/E10SUtils.sys.mjs');
			let oa = E10SUtils.predictOriginAttributes({ browser });
			let predicted = E10SUtils.getRemoteTypeForURI(
				url, true, false, E10SUtils.DEFAULT_REMOTE_TYPE, null, oa);
			if (predicted && String(predicted).indexOf('webIsolated=') === 0) {
				remoteType = predicted;
			}
		}
		catch (e) {}
		browser.setAttribute('remoteType', remoteType);

		this._container.appendChild(browser);
		this._browser = browser;
		if (this._status) {
			this._status.hidden = true;
		}
		Zotero.debug('Studio: browser created remoteType=' + remoteType);
		Ahafrog.Studio.Tab._attachConsoleProbe(uri.prePath);
		this._updateActivity();
		browser.fixupAndLoadURIString(url, {
			triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()
		});
		Ahafrog.Studio.Tab.pinLanguage(browser).catch(e => Zotero.logError(e));
	};

	/**
	 * Keep the workspace painting while its tab is selected.
	 *
	 * Without this an inactive remote browser throttles rAF and can stay blank
	 * after the DOM is up -- the same failure the Coding tab hit.
	 */
	StudioInstance.prototype._updateActivity = function () {
		if (!this._browser) {
			return;
		}
		try {
			let selected = this._window.Zotero_Tabs.selectedID === this.tabID;
			this._browser.docShellIsActive = selected;
		}
		catch (e) {
			Zotero.debug('Studio: could not set docShell activity: ' + e);
		}
	};

	StudioInstance.prototype.onTabSelected = function () {
		this._updateActivity();
	};

	StudioInstance.prototype._teardown = function () {
		this.tabID = null;
		this._browser = null;
		// The daemon outlives this tab only if something else is holding it
		Ahafrog.Studio.Daemon.release();
	};

	StudioInstance.prototype.close = function () {
		if (this.tabID) {
			let id = this.tabID;
			this._teardown();
			this._window.Zotero_Tabs.close(id);
		}
		Ahafrog.Studio.Tab._forget(this.instanceID);
	};
};
