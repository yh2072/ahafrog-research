/*
	studio 标签页的宿主。

	载体是 <iframe type="content">，与 note-editor 同款（elements/noteEditor.js:52），
	而非 reader 用的 <browser>。理由是消息通路：note-editor 的内容侧用
	window.postMessage，宿主直接在 contentWindow 上挂监听（editorInstance.js:178），
	这条通路让 Open Design 桥代码的 fork 只需一个三行垫片。

	artifact 一律从 zotero://attachment/... 加载，绝不 document.write 进 chrome 页面 --
	后者会让模型生成的脚本继承 chrome 特权。见设计文档第 6 节第 5 条。

	Wave E：OD 空间语法 -- 左 <studio-pane>（chat）+ resize + 右 workspace
	（viewer toolbar + iframe）。Inspect 浮在预览上。

	Workspace：先开一个以条目为上下文的 Studio 标签页（landing UI），
	生成或打开 artifact 后再挂上 iframe 分栏 -- 与 AI Notebook 一样是「先有 tab」。
*/

Ahafrog.Studio = new function () {
	// 实例号用于消息信封的双因子闸门，多个 studio 标签页可并存
	let instances = new Map();
	let nextID = 1;
	// parentItemID -> <studio-workspace>
	let workspaces = new Map();

	/**
	 * 开一个 studio 标签页渲染某个 artifact 附件。
	 *
	 * @param {Object} options
	 * @param {Zotero.Item} options.item -- artifact 附件，由 Store.save() 产生
	 * @param {String} [options.title]
	 * @param {Window} [options.window]
	 * @param {Object} [options.session] -- Ahafrog.AI.Studio.Session 实例
	 * @param {String} [options.tabID] -- 复用已有标签（workspace 转入预览）
	 * @param {Element} [options.container] -- 挂载目标；省略则新建标签容器
	 * @return {Promise<StudioInstance>}
	 */
	this.open = async function ({ item, title, window, session, tabID, container }) {
		let win = window || Zotero.getMainWindow();
		let instance = new StudioInstance(win, nextID++, item, session || null);
		instances.set(instance.instanceID, instance);
		await instance.init(title || item.getField('title') || '', { tabID, container });
		return instance;
	};

	/**
	 * Open (or focus) a Studio workspace tab for a regular parent item.
	 *
	 * Like AI Notebook: the tab is the unit of work. Generation and artifact
	 * preview happen inside this tab rather than only from the item-pane rail.
	 *
	 * @param {Object} options
	 * @param {Zotero.Item} options.item -- regular parent item
	 * @param {Window} [options.window]
	 * @param {Boolean} [options.openInBackground]
	 * @return {Promise<String|null>} tab ID
	 */
	this.openWorkspace = async function ({ item, window, openInBackground, resumeNewest } = {}) {
		let win = window || Zotero.getMainWindow();
		if (!win || !item) {
			return null;
		}

		// Design runs in AhaFrog's own surface again. It used to hand every
		// entry point to a vendored web app behind a local daemon; the thing
		// that app rendered was always one of our own HTML artifacts, loaded
		// from zotero://attachment/, so the <studio-workspace> below shows the
		// same document without a second process, a second port, a second data
		// directory, or 274 lines repainting someone else's UI to look like
		// ours. Ahafrog.Studio.Daemon is still on disk and still reachable by
		// name; nothing routes to it.
		if (!item.isRegularItem() || item.isFeedItem) {
			throw new Error('Studio workspace requires a regular library item');
		}

		let existing = workspaces.get(item.id);
		if (existing?.tabID) {
			win.Zotero_Tabs.select(existing.tabID);
			return existing.tabID;
		}

		let title = await win.document.l10n.formatValue(
			'studio-workspace-tab-title',
			{ title: item.getDisplayTitle() }
		);
		if (!title) {
			title = `${Zotero.ftl?.formatValueSync('menu-tools-ai-studio-title') || 'Studio'} · ${item.getDisplayTitle()}`;
		}

		let tabID;
		let { id, container } = win.Zotero_Tabs.add({
			type: 'studio',
			title,
			data: { parentItemID: item.id },
			select: !openInBackground,
			onClose: () => {
				let workspace = workspaces.get(item.id);
				workspaces.delete(item.id);
				if (workspace && typeof workspace.destroy === 'function') {
					workspace.destroy();
				}
			}
		});
		tabID = id;

		let workspace = win.document.createXULElement('studio-workspace');
		container.appendChild(workspace);
		workspace.tabID = tabID;
		workspace.parentItem = item;
		workspaces.set(item.id, workspace);

		container.addEventListener('tab-selection-change', (event) => {
			if (event.detail.selected && typeof workspace.onShown === 'function') {
				workspace.onShown();
			}
		});

		workspace.resumeNewest = resumeNewest !== false;
		await workspace.load();
		return tabID;
	};

	/**
	 * The one way into design, whatever the subject is.
	 *
	 * Design used to be reached eight different ways -- the Tools menu, the
	 * item pane, two context menus, the Workbench, the notebook, a tab
	 * restore, "convert to presentation" -- and each decided for itself
	 * whether to spawn the vendored workspace or fall back to this element.
	 * They answer here now, so there is one answer to "which workspace is
	 * open" and one place a change to that lands.
	 *
	 * @param {Object} [options]
	 * @param {Zotero.Item} [options.item] - a paper
	 * @param {Zotero.Collection} [options.collection] - a project
	 * @param {Zotero.Item[]} [options.items] - chosen papers, for a deck
	 * @param {String} [options.mode] - prototype | deck | design | image
	 * @param {Window} [options.window]
	 * @param {Boolean} [options.openInBackground]
	 * @return {Promise<String|null>} tab ID
	 */
	this.openDesign = async function ({
		item, collection, items, mode, window, openInBackground
	} = {}) {
		let win = window || Zotero.getMainWindow();
		if (!win) {
			return null;
		}
		// An artifact attachment stands in for the paper it belongs to: every
		// menu that can reach this can also be pointed at a child item, and
		// openWorkspace() refuses anything that is not a regular item
		if (item && !item.isRegularItem?.() && item.parentItem) {
			item = item.parentItem;
		}
		if (item && !item.isRegularItem?.()) {
			item = null;
		}
		// No subject named: the project the user is working in, if any. A
		// scratch surface with nothing to read is the last resort, not the
		// default -- the reason this lives in a reference manager is that it
		// starts from the literature.
		if (!item && !collection && !items?.length) {
			collection = Ahafrog.Projects?.getCurrent?.() || null;
		}
		// A named output type (or a named set of papers) is a request to make
		// something, so the workspace opens on the form. Everything else is
		// someone coming back, and opens on what they were working on
		let resumeNewest = !mode && !items?.length;
		let tabID = collection
			? await this.openProjectWorkspace({
				collection, window: win, openInBackground, resumeNewest
			})
			: (item
				? await this.openWorkspace({ item, window: win, openInBackground, resumeNewest })
				: await this.openProjectWorkspace({
					collection: null, window: win, openInBackground, resumeNewest
				}));
		let workspace = tabID && workspaceForTab(win, tabID);
		if (workspace) {
			if (items?.length) {
				workspace.subjectItems = items;
			}
			if (mode) {
				workspace.mode = mode;
			}
		}
		return tabID;
	};

	/**
	 * The <studio-workspace> living in a tab, or null.
	 */
	function workspaceForTab(win, tabID) {
		for (let workspace of workspaces.values()) {
			if (workspace.tabID === tabID) {
				return workspace;
			}
		}
		return win.document.querySelector(`#${CSS.escape(tabID)} studio-workspace`) || null;
	}

	/**
	 * Open (or focus) a design workspace for a whole project.
	 *
	 * The same element and the same generation path as a paper's workspace --
	 * only the subject is wider. This is what the daemon-backed surface was
	 * for, and the reason it existed (a project has no single parent item) is
	 * a null parentItemID, not a different product.
	 *
	 * @param {Object} options
	 * @param {Zotero.Collection} options.collection
	 * @param {Window} [options.window]
	 * @param {Boolean} [options.openInBackground]
	 * @return {Promise<String|null>} tab ID
	 */
	this.openProjectWorkspace = async function ({ collection, window, openInBackground, resumeNewest } = {}) {
		let win = window || Zotero.getMainWindow();
		if (!win) {
			return null;
		}
		// A null collection is a scratch surface: the workspace opens on its
		// landing screen with nothing to read yet, which is what the menu
		// item does when no project is chosen
		let key = collection ? 'collection:' + collection.id : 'scratch';
		let existing = workspaces.get(key);
		if (existing?.tabID) {
			win.Zotero_Tabs.select(existing.tabID);
			return existing.tabID;
		}

		let studioName = Zotero.ftl?.formatValueSync('menu-tools-ai-studio-title')
			|| 'Studio';
		let title = studioName;
		if (collection) {
			title = await win.document.l10n.formatValue(
				'studio-workspace-tab-title', { title: collection.name }
			) || `${studioName} · ${collection.name}`;
		}

		let { id, container } = win.Zotero_Tabs.add({
			type: 'studio',
			title,
			data: { collectionID: collection ? collection.id : null },
			select: !openInBackground,
			onClose: () => {
				let workspace = workspaces.get(key);
				workspaces.delete(key);
				if (workspace && typeof workspace.destroy === 'function') {
					workspace.destroy();
				}
			}
		});

		let workspace = win.document.createXULElement('studio-workspace');
		container.appendChild(workspace);
		workspace.tabID = id;
		if (collection) {
			workspace.collection = collection;
		}
		workspaces.set(key, workspace);

		container.addEventListener('tab-selection-change', (event) => {
			if (event.detail.selected && typeof workspace.onShown === 'function') {
				workspace.onShown();
			}
		});

		workspace.resumeNewest = resumeNewest !== false;
		await workspace.load();
		return id;
	};

	/**
	 * @param {Integer} parentItemID
	 * @return {Element|undefined}
	 */
	this.getWorkspace = function (parentItemID) {
		return workspaces.get(parentItemID);
	};

	/**
	 * @param {String} tabID
	 * @return {Element|undefined}
	 */
	this.getWorkspaceByTabID = function (tabID) {
		for (let workspace of workspaces.values()) {
			if (workspace.tabID === tabID) {
				return workspace;
			}
		}
		return undefined;
	};

	this.get = function (instanceID) {
		return instances.get(instanceID);
	};

	this._forget = function (instanceID) {
		instances.delete(instanceID);
	};

	function StudioInstance(win, instanceID, item, session) {
		this._window = win;
		this.instanceID = instanceID;
		this.item = item;
		this.session = session;
		this.tabID = null;
		this._iframe = null;
		this._pane = null;
		this._handlers = new Map();
		this._messageHandler = this._messageHandler.bind(this);
		this._ownsTab = true;
	}

	Object.defineProperty(StudioInstance.prototype, '_iframeWindow', {
		get: function () {
			return this._iframe && this._iframe.contentWindow;
		}
	});

	StudioInstance.prototype.init = async function (title, { tabID, container } = {}) {
		if (tabID && container) {
			// Mount into an existing workspace tab -- do not create a second tab
			this.tabID = tabID;
			this._tabContainer = container;
			this._ownsTab = false;
			while (this._tabContainer.firstChild) {
				this._tabContainer.firstChild.remove();
			}
			if (title) {
				this._window.Zotero_Tabs.rename(this.tabID, title);
			}
			let tab = this._window.Zotero_Tabs._getTab(this.tabID)?.tab;
			if (tab) {
				tab.data = Object.assign({}, tab.data || {}, {
					instanceID: this.instanceID,
					itemID: this.item.id
				});
			}
		}
		else {
			let { id, container: tabContainer } = this._window.Zotero_Tabs.add({
				type: 'studio',
				title,
				data: { instanceID: this.instanceID, itemID: this.item.id },
				select: true,
				onClose: () => Ahafrog.Studio._forget(this.instanceID)
			});
			this.tabID = id;
			this._tabContainer = tabContainer;
			this._ownsTab = true;
		}

		// OD spatial grammar: chat left, preview (+ toolbar) right
		let doc = this._window.document;
		let split = doc.createXULElement('hbox');
		split.setAttribute('flex', '1');
		split.classList.add('studio-split');
		this._tabContainer.appendChild(split);

		this._pane = doc.createXULElement('studio-pane');
		this._pane.style.width = '460px';
		this._pane.style.minWidth = '345px';
		this._pane.style.maxWidth = '720px';
		this._pane.style.flex = '0 0 auto';
		split.appendChild(this._pane);

		let handle = doc.createXULElement('box');
		handle.classList.add('studio-split-resize');
		handle.setAttribute('width', '8');
		split.appendChild(handle);
		this._wireResize(handle);

		let workspace = doc.createXULElement('vbox');
		workspace.setAttribute('flex', '1');
		workspace.classList.add('studio-stage-workspace');
		workspace.style.minWidth = '400px';
		split.appendChild(workspace);

		this._toolbarHost = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div');
		this._toolbarHost.className = 'studio-viewer-toolbar';
		workspace.appendChild(this._toolbarHost);

		let canvasWrap = doc.createXULElement('hbox');
		canvasWrap.setAttribute('flex', '1');
		canvasWrap.classList.add('studio-stage-canvas');
		workspace.appendChild(canvasWrap);

		this._iframe = doc.createXULElement('iframe');
		this._iframe.setAttribute('type', 'content');
		this._iframe.setAttribute('flex', '1');
		this._iframe.classList.add('studio-iframe');
		canvasWrap.appendChild(this._iframe);

		this._floatHost = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div');
		this._floatHost.className = 'studio-inspect-float-host';
		canvasWrap.appendChild(this._floatHost);

		if (this.session) {
			this._pane.bindSession(this.session);
			this._pane.setConstraints(this.session.constraints || []);
		}

		await this._load();
		this._pane.bindInstance(this);
		if (typeof this._pane.mountChrome === 'function') {
			this._pane.mountChrome({
				toolbarHost: this._toolbarHost,
				floatHost: this._floatHost
			});
		}
	};

	StudioInstance.prototype._wireResize = function (handle) {
		let pane = this._pane;
		let dragging = false;
		let startX = 0;
		let startW = 0;
		let onMove = (e) => {
			if (!dragging) {
				return;
			}
			let dx = e.clientX - startX;
			let next = Math.min(720, Math.max(345, startW + dx));
			pane.style.width = next + 'px';
		};
		let onUp = () => {
			if (!dragging) {
				return;
			}
			dragging = false;
			this._window.removeEventListener('pointermove', onMove);
			this._window.removeEventListener('pointerup', onUp);
			handle.classList.remove('is-dragging');
		};
		handle.addEventListener('pointerdown', (e) => {
			if (e.button !== 0) {
				return;
			}
			dragging = true;
			startX = e.clientX;
			startW = pane.getBoundingClientRect().width;
			handle.classList.add('is-dragging');
			this._window.addEventListener('pointermove', onMove);
			this._window.addEventListener('pointerup', onUp);
			e.preventDefault();
		});
	};

	/**
	 * 导航到 artifact 并等它就绪。
	 */
	StudioInstance.prototype._load = function () {
		let url = Ahafrog.AI.Studio.Store.getURL(this.item);
		return new Promise((resolve) => {
			let onLoad = (event) => {
				if (!this._iframe
						|| !this._iframe.contentWindow
						|| this._iframe.contentWindow.document !== event.target
						|| !event.target.location.href.startsWith('zotero://attachment/')) {
					return;
				}
				this._window.removeEventListener('DOMContentLoaded', onLoad);
				this._pendingLoadListener = null;
				this._iframeWindow.addEventListener('message', this._messageHandler);
				resolve();
			};
			this._pendingLoadListener = onLoad;
			this._window.addEventListener('DOMContentLoaded', onLoad);
			this._iframe.setAttribute('src', 'about:blank');
			this._iframe.setAttribute('src', url);
		});
	};

	StudioInstance.prototype.reload = function () {
		return this._load();
	};

	StudioInstance.prototype._messageHandler = function (e) {
		if (e.source !== this._iframeWindow || !e.data) {
			return;
		}
		let handlers = this._handlers.get(e.data.type);
		if (handlers) {
			for (let fn of handlers) {
				fn(e.data);
			}
		}
	};

	StudioInstance.prototype.postToArtifact = function (msg) {
		this._iframeWindow.postMessage(msg, '*');
	};

	StudioInstance.prototype.onMessage = function (type, handler) {
		if (!this._handlers.has(type)) {
			this._handlers.set(type, []);
		}
		this._handlers.get(type).push(handler);
	};

	StudioInstance.prototype.close = function () {
		if (this._pendingLoadListener) {
			this._window.removeEventListener(
				'DOMContentLoaded', this._pendingLoadListener);
			this._pendingLoadListener = null;
		}
		if (this.tabID && this._ownsTab) {
			this._window.Zotero_Tabs.close(this.tabID);
			this.tabID = null;
		}
		Ahafrog.Studio._forget(this.instanceID);
	};
};
