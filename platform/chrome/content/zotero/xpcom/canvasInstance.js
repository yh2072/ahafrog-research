/*
	Canvas tab host -- Track 2 ahafrog-note MVP.

	Opens a dedicated type:'canvas' tab with an iframe loading
	resource://zotero/canvas/. Separate from Ahafrog.Studio (AI artifacts).
	Persistence: YDoc bytes via Ahafrog.Canvas.Store attachment + postMessage.
*/

Ahafrog.Canvas = new function () {
	let instances = new Map();
	let nextID = 1;

	/**
	 * Open or focus a Canvas tab for an item.
	 *
	 * Either an item (the older, item-anchored canvas) or a file in a
	 * project's canvas/ folder (see Ahafrog.Canvas.Files). A file canvas needs
	 * its project too: that is the library its asks and artifacts come from.
	 *
	 * @param {Object} options
	 * @param {Zotero.Item} [options.item]
	 * @param {String} [options.file] - path to a .afcanvas file
	 * @param {Zotero.Collection} [options.collection] - required with file
	 * @param {String} [options.title]
	 * @param {Window} [options.window]
	 * @return {Promise<CanvasInstance>}
	 */
	this.open = async function ({ item, file, collection, title, window }) {
		if (!item && !file) {
			throw new Error('Canvas.open requires an item or a file');
		}
		if (file && !collection) {
			throw new Error('Canvas.open with a file requires its project collection');
		}
		let win = window || Zotero.getMainWindow();

		// Reuse an open Canvas tab for the same surface
		for (let instance of instances.values()) {
			let same = file ? instance.file === file : instance.item?.id === item.id;
			if (same && instance.tabID) {
				win.Zotero_Tabs.select(instance.tabID);
				return instance;
			}
		}

		let instance = new CanvasInstance(win, nextID++, item || null,
			file ? { path: file, collection } : null);
		instances.set(instance.instanceID, instance);
		if (!title && file) {
			let meta = await Ahafrog.Canvas.Files.readMeta(file);
			// The tab's icon says it is a canvas; the title is the canvas's name
			title = meta.title || Ahafrog.Canvas.Files.titleFromPath(file);
		}
		await instance.init(title || formatCanvasTabTitle(item));
		return instance;
	};

	this.get = function (instanceID) {
		return instances.get(instanceID);
	};

	/**
	 * Rename a file canvas (double-click on its tab; tabs.js). The name is
	 * the canvas's title in its meta, not its file name: images and links
	 * point at the file, so the file stays put.
	 */
	this.renameTab = async function (tab, title) {
		let file = tab.data?.canvasFile;
		if (!file) {
			return null;
		}
		let meta = await Ahafrog.Canvas.Files.readMeta(file);
		meta.title = String(title).trim();
		await Ahafrog.Canvas.Files.writeMeta(file, meta);
		let instance = instances.get(tab.data.instanceID);
		instance?._post('canvas:title', { instanceID: instance.instanceID, title: meta.title });
		return meta.title;
	};

	/**
	 * The open canvas for an item, if there is one.
	 *
	 * Lets a caller work with a canvas the user already has on screen instead of
	 * opening a second tab for the same surface.
	 */
	this.getByItem = function (item) {
		if (!item) {
			return null;
		}
		for (let instance of instances.values()) {
			if (instance.item?.id === item.id && instance.tabID) {
				return instance;
			}
		}
		return null;
	};

	this._forget = function (instanceID) {
		instances.delete(instanceID);
	};

	/**
	 * Open Canvas for parentItem and insert an artifact stub block/card.
	 *
	 * @param {Zotero.Item} parentItem
	 * @param {Object} payload
	 * @param {'page'|'edgeless'} payload.mode
	 * @param {String} payload.artifactId
	 * @param {String} [payload.title]
	 * @param {String} [payload.kind]
	 * @param {String} [payload.excerpt]
	 * @param {Window} [payload.window]
	 * @return {Promise<CanvasInstance>}
	 */
	this.insertFromArtifact = async function (parentItem, payload = {}) {
		let instance = await this.open({
			item: parentItem,
			window: payload.window
		});
		await instance.insertFromArtifact(payload);
		return instance;
	};

	/**
	 * Tab title for a Canvas surface. Owner may retune wording later.
	 */
	function formatCanvasTabTitle(item) {
		let base = item.getDisplayTitle() || item.getField('title') || '';
		return base
			? Zotero.ftl.formatValueSync('canvas-tab-title', { title: base })
			: Zotero.ftl.formatValueSync('canvas-tab-untitled');
	}

	function CanvasInstance(win, instanceID, item, fileCtx) {
		this._window = win;
		this.instanceID = instanceID;
		this.item = item;
		// File canvases: the path and the project it lives in
		this.file = fileCtx?.path || null;
		this.collection = fileCtx?.collection || null;
		this.tabID = null;
		this._iframe = null;
		this._attachment = null;
		this._hostReady = false;
		// Which canvas:load the host's saves must be based on
		this._loadToken = 0;
		this._pendingInserts = [];
		this._pendingSaveBytes = null;
		this._saving = false;
		// token -> resolve, for the flush the host acks before a close
		this._pendingFlushes = new Map();
		this._flushToken = 0;
		this._saveChain = null;
		// Only one presentation can be starting at a time, so a token would be
		// ceremony -- the resolve itself identifies the request
		this._pendingPresent = null;
		// token -> resolve, for note HTML exported back out of the canvas
		this._pendingExports = new Map();
		this._exportToken = 0;
		// Last frame count the host reported, so Slides can say what it will
		// present without opening anything
		this.frameCount = 0;
		this._messageHandler = this._messageHandler.bind(this);
		this._onDrop = this._onDrop.bind(this);
	}

	/**
	 * What the host is told this surface is called. The item id for item
	 * canvases; for file canvases a stable string from the path, so the host's
	 * workspace id is the same every time that file is opened.
	 */
	Object.defineProperty(CanvasInstance.prototype, 'docID', {
		get: function () {
			if (this.item) {
				return this.item.id;
			}
			return 'file-' + Zotero.Utilities.Internal.md5(this.file, false).slice(0, 12);
		}
	});

	Object.defineProperty(CanvasInstance.prototype, 'libraryID', {
		get: function () {
			// this.item.libraryID -- reading this.libraryID here recursed until
			// the stack ran out, so every Ask, artifact embed and artifact open
			// on an item canvas threw
			return this.item ? this.item.libraryID : this.collection.libraryID;
		}
	});

	Object.defineProperty(CanvasInstance.prototype, '_iframeWindow', {
		get: function () {
			return this._iframe && this._iframe.contentWindow;
		}
	});

	CanvasInstance.prototype.init = async function (title) {
		let { id, container } = this._window.Zotero_Tabs.add({
			type: 'canvas',
			title,
			data: {
				icon: 'surface-canvas',
				instanceID: this.instanceID,
				itemID: this.item?.id,
				// Restored by path + project key, so a reopened app finds the
				// file canvas again (tabs.js)
				canvasFile: this.file || undefined,
				collectionKey: this.collection?.key
			},
			select: true,
			onClose: () => {
				this._teardown();
				Ahafrog.Canvas._forget(this.instanceID);
			}
		});
		this.tabID = id;
		this._tabContainer = container;

		this._iframe = this._window.document.createXULElement('iframe');
		this._iframe.setAttribute('type', 'content');
		this._iframe.setAttribute('flex', '1');
		this._iframe.classList.add('canvas-iframe');
		this._tabContainer.appendChild(this._iframe);
		// AI proposals beside the board (canvas/canvasAI.js); the host's AI
		// button opens it
		this.ai = Ahafrog.Canvas.AI?.createPanel(this, this._tabContainer) || null;
		// The frog walks until the board is drawn (the host reports its
		// frame count once the document is up)
		this._loading = Ahafrog.AF.Mascot?.loading(this._tabContainer, {
			message: Zotero.ftl?.formatValueSync('canvas-loading') || '',
			max: 12000,
		});

		await this._load();
	};

	CanvasInstance.prototype._load = function () {
		let url = 'resource://zotero/canvas/index.html'
			+ `?itemID=${encodeURIComponent(this.docID)}`
			+ `&instanceID=${encodeURIComponent(this.instanceID)}`
			+ `&lang=${Ahafrog.AF.I18n.surfaceLocale()}`;
		return new Promise((resolve) => {
			// XUL iframes don't reliably fire 'load' on the element; Studio and
			// note-editor listen for the content DOMContentLoaded on the chrome
			// window and match the target document
			let onLoad = (event) => {
				if (!this._iframe
						|| !this._iframe.contentWindow
						|| this._iframe.contentWindow.document !== event.target
						|| !event.target.location.href.startsWith('resource://zotero/canvas/')) {
					return;
				}
				this._window.removeEventListener('DOMContentLoaded', onLoad);
				// Content posts to window.parent, which is the content window
				// itself in a XUL type=content iframe -- listen on contentWindow
				this._iframeWindow.addEventListener('message', this._messageHandler);
				// Capture phase on the content window, from chrome: Zotero's own
				// drag types (zotero/item, zotero/annotation) do not reach a
				// content iframe's script, so the engine only ever saw the
				// drag's plain text -- a pasted citation with no way back
				this._iframeWindow.addEventListener('drop', this._onDrop, true);
				resolve();
			};
			this._window.addEventListener('DOMContentLoaded', onLoad);
			this._iframe.setAttribute('src', url);
		});
	};

	CanvasInstance.prototype._post = function (type, payload) {
		if (!this._iframeWindow) {
			return;
		}
		this._iframeWindow.postMessage(
			Object.assign({ type }, payload || {}),
			'*'
		);
	};

	// Match on instanceID, not e.source -- after tab close the iframe's
	// contentWindow is already dead and the final pagehide flush would be lost
	CanvasInstance.prototype._messageHandler = function (e) {
		let data = e.data;
		if (!data || String(data.instanceID) !== String(this.instanceID)) {
			return;
		}
		if (e.data.type === 'canvas:ready') {
			this._onReady().catch(err => Zotero.logError(err));
			return;
		}
		if (e.data.type === 'canvas:save') {
			// Only a save of the document this side sent. The host boots a blank
			// doc of its own when canvas:load is slow, and a save of that --
			// posted before the real doc arrived, or while _onReady was still
			// reading the file -- would overwrite the canvas with nothing
			if (!this._hostReady || e.data.loadToken !== this._loadToken) {
				Zotero.debug('canvas: dropped a save not based on the loaded document', 2);
				return;
			}
			// Chained so a close can wait for the write rather than race it
			this._saveChain = (this._saveChain || Promise.resolve())
				.then(() => this._onSave(e.data))
				.catch(err => Zotero.logError(err));
			return;
		}
		if (e.data.type === 'canvas:restore-failed') {
			// On the save chain, so the copy is made before the blank board the
			// host is now showing can be written over the file
			this._saveChain = (this._saveChain || Promise.resolve())
				.then(() => this._backupUnreadable())
				.catch(err => Zotero.logError(err));
			return;
		}
		if (e.data.type === 'canvas:open-link') {
			this._onOpenLink(e.data);
			return;
		}
		if (e.data.type === 'canvas:loaded') {
			this._loading?.done();
			return;
		}
		if (e.data.type === 'canvas:ai-open') {
			this.ai?.toggle();
			return;
		}
		if (e.data.type === 'canvas:result') {
			let resolve = this._pendingCalls?.get(e.data.token);
			if (resolve) {
				this._pendingCalls.delete(e.data.token);
				resolve(e.data);
			}
			return;
		}
		if (e.data.type === 'canvas:frame-count') {
			this._loading?.done();
			this.frameCount = Number(e.data.frames) || 0;
			if (this._onFrameCount) {
				this._onFrameCount(this.frameCount);
			}
			return;
		}
		if (e.data.type === 'canvas:note-html') {
			let resolve = this._pendingExports.get(e.data.token);
			if (resolve) {
				this._pendingExports.delete(e.data.token);
				resolve(e.data);
			}
			return;
		}
		if (e.data.type === 'canvas:present-result') {
			let resolve = this._pendingPresent;
			if (resolve) {
				this._pendingPresent = null;
				resolve(e.data);
			}
			return;
		}
		if (e.data.type === 'canvas:flushed') {
			let resolve = this._pendingFlushes.get(e.data.token);
			if (resolve) {
				this._pendingFlushes.delete(e.data.token);
				resolve();
			}
			return;
		}
		if (e.data.type === 'canvas:error') {
			this._loading?.done();
			Zotero.logError(new Error(
				`Canvas host error: ${e.data.message || 'unknown'}`
			));
			return;
		}
		if (e.data.type === 'canvas:open-artifact') {
			this._onOpenArtifact(e.data).catch(err => Zotero.logError(err));
			return;
		}
		if (e.data.type === 'canvas:request-image') {
			this._onRequestImage(e.data).catch(err => Zotero.logError(err));
			return;
		}
		if (e.data.type === 'canvas:import-image') {
			this._onImportImage(e.data).catch(err => Zotero.logError(err));
			return;
		}
		if (e.data.type === 'canvas:image-capture-failed') {
			// Bytes that are on screen but never reached disk -- they will be
			// gone on the next open, so this is loss, not a missing read
			Zotero.logError(new Error('canvas: image not persisted for block '
				+ e.data.blockId + ': ' + e.data.reason));
			return;
		}
		if (e.data.type === 'canvas:request-ask') {
			this._onRequestAsk().catch(err => Zotero.logError(err));
			return;
		}
		if (e.data.type === 'canvas:get-artifact-html') {
			this._onGetArtifactHTML(e.data).catch(err => Zotero.logError(err));
		}
	};

	CanvasInstance.prototype._onReady = async function () {
		let bytes;
		let title;
		if (this.file) {
			bytes = await Ahafrog.Canvas.Files.read(this.file);
			title = (await Ahafrog.Canvas.Files.readMeta(this.file)).title
				|| Ahafrog.Canvas.Files.titleFromPath(this.file);
		}
		else {
			let att = await Ahafrog.Canvas.Store.ensure(this.item);
			this._attachment = att;
			bytes = await Ahafrog.Canvas.Store.readBytes(att);
			title = this.item.getDisplayTitle() || '';
		}
		// Saves echo this back; see the canvas:save handler
		this._loadToken = (this._loadToken || 0) + 1;
		this._post('canvas:load', {
			instanceID: this.instanceID,
			itemID: this.docID,
			loadToken: this._loadToken,
			ydocBytes: (bytes && bytes.length) ? bytes : null,
			// Used as the default doc title when creating an empty canvas
			title
		});
		this._hostReady = true;
		let pending = this._pendingInserts.splice(0);
		for (let payload of pending) {
			this._postInsert(payload);
		}
	};

	/**
	 * @param {Object} payload
	 * @param {'page'|'edgeless'} payload.mode
	 * @param {String} payload.artifactId
	 * @param {String} [payload.title]
	 * @param {String} [payload.kind]
	 * @param {String} [payload.excerpt]
	 * @param {String} [payload.html] - the source note's HTML. The host turns
	 *     this into real blocks; excerpt is only the fallback for sources that
	 *     have no HTML, since flattening a note to one string loses its
	 *     headings, lists and citations.
	 */
	CanvasInstance.prototype.insertFromArtifact = async function (payload) {
		if (!payload?.artifactId) {
			throw new Error('insertFromArtifact requires artifactId');
		}
		let body = {
			mode: payload.mode === 'edgeless' ? 'edgeless' : 'page',
			artifactId: payload.artifactId,
			title: payload.title || payload.artifactId,
			kind: payload.kind || '',
			excerpt: payload.excerpt || '',
			html: payload.html || ''
		};
		if (!this._hostReady) {
			this._pendingInserts.push(body);
			return;
		}
		this._postInsert(body);
	};

	CanvasInstance.prototype._postInsert = function (payload) {
		let blockType = payload.mode === 'edgeless'
			? 'ahafrog-note-card'
			: 'ahafrog-artifact-ref';
		this._post('canvas:insert', {
			instanceID: this.instanceID,
			itemID: this.docID,
			mode: payload.mode,
			block: {
				type: blockType,
				artifactId: payload.artifactId,
				title: payload.title,
				kind: payload.kind,
				excerpt: payload.excerpt,
				html: payload.html
			}
		});
	};

	/**
	 * Host iframe asks for renderable artifact content (studio-html embeds).
	 * Always answers, with html: null when the artifact can't be served, so
	 * the host can show a placeholder instead of waiting forever.
	 */
	/**
	 * Host asks for an image's bytes.
	 *
	 * The canvas hangs off a regular item rather than a note, and that item is
	 * what scopes the request: an image the canvas pasted is imported as its
	 * attachment (see _onImportImage), so the same ownership test that protects
	 * notes -- serve only what belongs to the asking surface -- applies here
	 * unchanged. Figure requests carry their own scoping.
	 */
	CanvasInstance.prototype._onRequestImage = async function (data) {
		let request = { attachmentKey: data.attachmentKey, figure: data.figure };
		let result = this.file
			? await Ahafrog.Canvas.Files.resolveImage(this.file, request, this.libraryID)
			: await Zotero.NoteImages.resolve(request, { ownerItem: this.item });
		this._post('canvas:image-data', {
			instanceID: this.instanceID,
			itemID: this.docID,
			token: data.token,
			bytes: result.bytes || null,
			mimeType: result.mimeType || null,
			error: result.error || null
		});
	};

	/**
	 * Host hands over the bytes of an image the user just inserted. It becomes
	 * an embedded-image attachment of the canvas's item, which is the only thing
	 * that outlives the iframe -- the engine's blob store is in memory.
	 *
	 * Always answers, including on failure: the host awaits this before saving.
	 */
	CanvasInstance.prototype._onImportImage = async function (data) {
		let result = this.file
			? await Ahafrog.Canvas.Files.importImage(this.file, data.dataURL)
			: await Zotero.NoteImages.importFromDataURL({
				dataURL: data.dataURL,
				ownerItem: this.item
			});
		if (result.error) {
			Zotero.logError(new Error('canvas: image import failed: ' + result.error));
		}
		this._post('canvas:image-imported', {
			instanceID: this.instanceID,
			itemID: this.docID,
			token: data.token,
			attachmentKey: result.attachmentKey || null,
			error: result.error || null
		});
	};

	CanvasInstance.prototype._onGetArtifactHTML = async function (data) {
		let artifactId = data.artifactId;
		if (!artifactId) {
			return;
		}
		let html = null;
		try {
			if (Ahafrog.AI.Artifacts?.resolve) {
				let { zoteroItem } = await Ahafrog.AI.Artifacts.resolve(
					this.libraryID, artifactId
				);
				if (zoteroItem?.isAttachment()
						&& zoteroItem.attachmentContentType === 'text/html') {
					let path = await zoteroItem.getFilePathAsync();
					if (path) {
						html = await Zotero.File.getContentsAsync(path);
					}
				}
			}
		}
		catch (e) {
			Zotero.logError(e);
		}
		this._post('canvas:artifact-html', {
			instanceID: this.instanceID,
			itemID: this.docID,
			artifactId,
			html
		});
	};

	/**
	 * Answer a question from the project's literature, onto the board.
	 *
	 * The same Ahafrog.AI.Ask.runForSurface() the note editor calls -- one ask,
	 * one idea of scope, one citation rendering. Only where the answer lands
	 * differs, which is the only thing that should differ between a document and
	 * a whiteboard.
	 */
	CanvasInstance.prototype._onRequestAsk = async function () {
		let win = this._window || Zotero.getMainWindow();
		try {
			let result = await Ahafrog.AI.Ask.runForSurface({
				window: win,
				libraryID: this.libraryID
			});
			if (!result) {
				return;
			}
			this._post('canvas:ask-html', {
				instanceID: this.instanceID,
				itemID: this.docID,
				title: result.question,
				html: result.html
			});
		}
		catch (e) {
			Zotero.logError(e);
		}
	};

	CanvasInstance.prototype._onOpenArtifact = async function (data) {
		let artifactId = data.artifactId;
		if (!artifactId || !Ahafrog.AI.Artifacts?.resolve) {
			return;
		}
		let { zoteroItem, missing } = await Ahafrog.AI.Artifacts.resolve(
			this.libraryID, artifactId
		);
		if (missing || !zoteroItem) {
			Zotero.debug('Canvas open-artifact: missing ' + artifactId);
			return;
		}
		ZoteroPane.selectItem(zoteroItem.id);
	};

	// Latest-wins serial queue -- concurrent canvas:save messages must not
	// interleave writes or land out of order
	CanvasInstance.prototype._onSave = async function (data) {
		if (!data.ydocBytes || !data.ydocBytes.length) {
			return;
		}
		this._pendingSaveBytes = new Uint8Array(data.ydocBytes);
		if (this._saving) {
			return;
		}
		this._saving = true;
		try {
			while (this._pendingSaveBytes) {
				let bytes = this._pendingSaveBytes;
				this._pendingSaveBytes = null;
				if (this.file) {
					try {
						await Ahafrog.Canvas.Files.write(this.file, bytes);
					}
					catch (e) {
						Zotero.logError(e);
						await Ahafrog.Canvas.Files.write(this.file, bytes);
					}
					continue;
				}
				if (!this._attachment) {
					this._attachment = await Ahafrog.Canvas.Store.ensure(this.item);
				}
				try {
					await Ahafrog.Canvas.Store.writeBytes(this._attachment, bytes);
				}
				catch (e) {
					Zotero.logError(e);
					await Ahafrog.Canvas.Store.writeBytes(this._attachment, bytes);
				}
			}
		}
		finally {
			this._saving = false;
		}
	};

	/**
	 * Keep a copy of a canvas file the host could not read.
	 *
	 * Beside the original, under a name the canvas list and the project's
	 * works ignore (both look for a trailing .afcanvas), so it is out of the
	 * way but findable in Finder.
	 *
	 * @return {Promise<String|null>} the backup's path
	 */
	CanvasInstance.prototype._backupUnreadable = async function () {
		let path = this.file;
		if (!path) {
			this._attachment ||= await Ahafrog.Canvas.Store.ensure(this.item);
			path = await this._attachment.getFilePathAsync();
		}
		if (!path || !await IOUtils.exists(path)) {
			return null;
		}
		let backup = path + '.unreadable-' + Date.now();
		await IOUtils.copy(path, backup);
		Zotero.logError(new Error('canvas: could not read ' + path + '; kept a copy at ' + backup));
		return backup;
	};

	/**
	 * Papers and annotations dropped from the library or a reader.
	 */
	CanvasInstance.prototype._onDrop = function (event) {
		let dt = event.dataTransfer;
		let annotations = dt?.getData('zotero/annotation');
		let items = dt?.getData('zotero/item');
		if (!annotations && !items) {
			// Images, files and text are the engine's to handle
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		this.insertLibraryObjects({
			annotations: annotations ? JSON.parse(annotations) : [],
			itemIDs: items ? items.split(',').map(id => parseInt(id)) : [],
		}).catch(e => Zotero.logError(e));
	};

	/**
	 * Put papers and annotations on the board as cards that link back.
	 *
	 * A paper card names the paper and links to it in the library; an
	 * annotation card quotes it and links to its place in the PDF -- the
	 * zotero:// links the host forwards on click (canvas:open-link). One card
	 * per object, so they can be arranged on the board independently.
	 *
	 * @param {Object} objects
	 * @param {Object[]} [objects.annotations] - the reader's zotero/annotation JSON
	 * @param {Integer[]} [objects.itemIDs]
	 * @return {Promise<Integer>} how many cards were inserted
	 */
	CanvasInstance.prototype.insertLibraryObjects = async function ({ annotations = [], itemIDs = [] }) {
		let esc = Zotero.Utilities.htmlSpecialChars;
		let isZH = /^zh/i.test(Ahafrog.AF?.I18n?.surfaceLocale?.() || '');
		let link = (item, path) => 'zotero://' + path + '/'
			+ Zotero.API.getLibraryPrefix(item.libraryID) + '/items/' + item.key;
		let cards = [];
		for (let annotation of annotations) {
			let attachment = Zotero.Items.get(annotation.attachmentItemID);
			if (!attachment) {
				continue;
			}
			let paper = attachment.parentItem || attachment;
			let page = annotation.pageLabel || '';
			let query = new URLSearchParams(Object.assign(
				page ? { page } : {},
				annotation.id ? { annotation: annotation.id } : {}
			));
			let href = link(attachment, 'open-pdf') + '?' + query;
			let quote = annotation.text
				? `<blockquote><p>${esc(annotation.text)}</p></blockquote>`
				: `<p><em>${esc(isZH ? '［图片注释］' : '[image annotation]')}</em></p>`;
			let comment = annotation.comment ? `<p>${esc(annotation.comment)}</p>` : '';
			let where = page ? (isZH ? `，第 ${page} 页` : `, p. ${page}`) : '';
			cards.push({
				artifactId: 'annotation-' + (annotation.id || attachment.key),
				title: paper.getDisplayTitle(),
				html: quote + comment
					+ `<p><a href="${esc(href)}">${esc(paper.getDisplayTitle() + where)}</a></p>`,
			});
		}
		for (let item of Zotero.Items.get(itemIDs)) {
			if (!item || item.isAnnotation()) {
				continue;
			}
			// A PDF dragged from the tree stands for its paper
			let paper = item.isRegularItem() ? item : (item.parentItem || item);
			let creator = paper.getField?.('firstCreator') || '';
			let year = paper.getField?.('date', true, true)?.slice(0, 4) || '';
			let byline = [creator, year].filter(Boolean).join(', ');
			cards.push({
				artifactId: 'item-' + paper.key,
				title: paper.getDisplayTitle(),
				html: `<h3>${esc(paper.getDisplayTitle())}</h3>`
					+ (byline ? `<p>${esc(byline)}</p>` : '')
					+ `<p><a href="${esc(link(paper, 'select'))}">`
					+ esc(isZH ? '在文献库中显示' : 'Show in Library') + '</a></p>',
			});
		}
		for (let card of cards) {
			await this.insertFromArtifact(Object.assign({ mode: 'edgeless', kind: 'library' }, card));
		}
		return cards.length;
	};

	/**
	 * A zotero:// link clicked on the board. Only the kinds the cards above
	 * make: the link text arrived from the iframe, so it is a request, not a
	 * command to load an arbitrary URI.
	 */
	CanvasInstance.prototype._onOpenLink = function (data) {
		let href = String(data.href || '');
		if (!/^zotero:\/\/(select|open-pdf)\//.test(href)) {
			return;
		}
		let pane = this._window.ZoteroPane || Zotero.getActiveZoteroPane();
		pane?.loadURI(href);
	};

	CanvasInstance.prototype._teardown = function () {
		// Keep listening briefly -- the iframe's pagehide flush arrives after tab close
		let iframeWindow = this._iframeWindow;
		let handler = this._messageHandler;
		this._window.setTimeout(() => {
			try {
				if (iframeWindow) {
					iframeWindow.removeEventListener('message', handler);
				}
			}
			catch {}
		}, 2000);
		this.tabID = null;
	};

	/**
	 * Give the host one last full save before the tab goes.
	 *
	 * The host's save is debounced and its pagehide handler reaches only the
	 * synchronous half, so an image inserted inside that window never becomes
	 * an attachment -- the engine's blob store is in memory, so those bytes are
	 * gone on the next open. Closing is the last moment the round trip fits.
	 *
	 * Resolves on timeout rather than rejecting: a host that never answers must
	 * delay a close, not prevent it.
	 */
	/**
	 * Run a presentation of this canvas's frames.
	 *
	 * The canvas knows how to present; Ahafrog.Slides decides when to. Resolves
	 * with the host's own verdict so the caller can explain a refusal -- an
	 * empty canvas must not look like a broken button.
	 *
	 * @return {Promise<Object>} { frames } or { error: 'no-frames' | 'not-ready' }
	 */
	CanvasInstance.prototype.present = async function (timeout = 10000) {
		if (!this._iframeWindow) {
			return { error: 'not-ready' };
		}
		// The host may still be booting; it answers either way once it is up
		let deadline = Date.now() + timeout;
		while (!this._hostReady && Date.now() < deadline) {
			await Zotero.Promise.delay(100);
		}
		if (!this._hostReady) {
			return { error: 'not-ready' };
		}
		let answered = new Promise((resolve) => {
			this._pendingPresent = resolve;
			this._window.setTimeout(() => {
				if (this._pendingPresent === resolve) {
					this._pendingPresent = null;
					resolve({ error: 'not-ready' });
				}
			}, timeout);
		});
		this._post('canvas:present', { instanceID: this.instanceID });
		return answered;
	};

	/**
	 * What is on this canvas, as note HTML.
	 *
	 * Flushes first: an image inserted moments ago is still only bytes in the
	 * engine's in-memory blob store until capture has run, and exporting before
	 * that produces HTML referencing an attachment that does not exist yet.
	 *
	 * @return {Promise<Object>} { html } or { error }
	 */
	/**
	 * Resolve once the host has a document mounted.
	 *
	 * `_hostReady` only says the handshake completed; the store arrives with the
	 * doc, and asking for an export in between gets an empty answer that looks
	 * like an empty canvas.
	 */
	CanvasInstance.prototype.whenReady = async function (timeout = 25000) {
		let deadline = Date.now() + timeout;
		while (Date.now() < deadline) {
			if (this._hostReady
					&& this._iframeWindow?.wrappedJSObject?.__ahafrogCanvasHost?.mounted) {
				return true;
			}
			await Zotero.Promise.delay(100);
		}
		return false;
	};

	/**
	 * Call one of the host's AI methods (canvas/src/ai.ts).
	 */
	CanvasInstance.prototype.call = async function (method, args = {}, timeout = 15000) {
		if (!await this.whenReady()) {
			throw new Error('Canvas: not ready');
		}
		this._pendingCalls ||= new Map();
		let token = 'call' + (++this._exportToken);
		let answered = new Promise((resolve, reject) => {
			this._pendingCalls.set(token, resolve);
			this._window.setTimeout(() => {
				if (this._pendingCalls.delete(token)) {
					reject(new Error('Canvas: ' + method + ' timed out'));
				}
			}, timeout);
		});
		this._post('canvas:call', { instanceID: this.instanceID, token, method, args });
		let result = await answered;
		if (result.error) {
			throw new Error('Canvas host: ' + result.error);
		}
		return result.value;
	};

	CanvasInstance.prototype.exportNoteHTML = async function (timeout = 10000) {
		if (!this._hostReady || !this._iframeWindow) {
			return { error: 'not-ready' };
		}
		await this._flushHost();
		let token = 'exp' + (++this._exportToken);
		let answered = new Promise((resolve) => {
			this._pendingExports.set(token, resolve);
			this._window.setTimeout(() => {
				if (this._pendingExports.delete(token)) {
					resolve({ error: 'timeout' });
				}
			}, timeout);
		});
		this._post('canvas:export-note', { instanceID: this.instanceID, token });
		return answered;
	};

	/**
	 * Wait until what is in the document is also in the file.
	 *
	 * The host's save is debounced, so a caller that reads the canvas file
	 * (or hands it to something that does) right after changing the board
	 * would be racing that timer. Board specs need this: an agent that
	 * applies a spec and reads the board back a moment later must see its
	 * own work -- see canvas/boards.js.
	 */
	CanvasInstance.prototype.flush = async function (timeout = 3000) {
		return this._flushHost(timeout);
	};

	CanvasInstance.prototype._flushHost = async function (timeout = 3000) {
		if (!this._hostReady || !this._iframeWindow) {
			return;
		}
		let token = 'flush' + (++this._flushToken);
		let acked = new Promise((resolve) => {
			this._pendingFlushes.set(token, resolve);
			this._window.setTimeout(() => {
				if (this._pendingFlushes.delete(token)) {
					Zotero.debug('canvas: flush on close timed out', 2);
					resolve();
				}
			}, timeout);
		});
		this._post('canvas:flush', { instanceID: this.instanceID, token });
		await acked;
		// The ack only says the host posted its update; the write it triggered
		// is handled asynchronously on this side
		await this._saveChain;
	};

	CanvasInstance.prototype.close = async function () {
		try {
			await this._flushHost();
		}
		catch (e) {
			Zotero.logError(e);
		}
		if (this.tabID) {
			let id = this.tabID;
			this._teardown();
			this._window.Zotero_Tabs.close(id);
		}
		Ahafrog.Canvas._forget(this.instanceID);
	};
};
