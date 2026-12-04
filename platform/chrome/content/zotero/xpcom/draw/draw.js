/*
	***** BEGIN LICENSE BLOCK *****

	Copyright © 2026 Ahafrog

	This file is part of Zotero.

	Zotero is free software: you can redistribute it and/or modify
	it under the terms of the GNU Affero General Public License as published by
	the Free Software Foundation, either version 3 of the License, or
	(at your option) any later version.

	Zotero is distributed in the hope that it will be useful,
	but WITHOUT ANY WARRANTY; without even the implied warranty of
	MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
	GNU Affero General Public License for more details.

	You should have received a copy of the GNU Affero General Public License
	along with Zotero.  If not, see <http://www.gnu.org/licenses/>.

	***** END LICENSE BLOCK *****
*/

/**
 * Vector drawings in a project: SVG-Edit hosted at resource://zotero/draw/
 * (built from features/produce/draw/), with templates and open asset packs.
 *
 * A drawing is a plain .svg in <project>/draw/. Unlike the office suite there
 * is no private working format: SVG is already the interchange format, so the
 * file the user opens in Illustrator or Inkscape is the file being edited.
 *
 * @namespace
 */
Ahafrog.Draw = new function () {
	this.EXT = '.svg';

	let instances = new Map();
	let nextID = 1;

	this.titleOf = function (path) {
		let name = PathUtils.filename(path);
		return name.slice(0, name.lastIndexOf('.'));
	};

	/**
	 * @param {Zotero.Collection} collection
	 * @return {Promise<Object[]>} [{ path, title, modified }], newest first
	 */
	this.list = async function (collection) {
		let dir = await Ahafrog.Projects.folderForKind(collection, 'draw');
		let out = [];
		for (let path of await IOUtils.getChildren(dir)) {
			if (!path.toLowerCase().endsWith(this.EXT)) {
				continue;
			}
			let info = await IOUtils.stat(path);
			out.push({ path, title: this.titleOf(path), modified: info.lastModified });
		}
		return out.sort((a, b) => b.modified - a.modified);
	};

	/**
	 * A new, empty drawing, opened. Never reuses an existing name.
	 */
	this.create = async function (collection, title, win) {
		let dir = await Ahafrog.Projects.folderForKind(collection, 'draw');
		let stem = String(title || 'Drawing')
			.replace(/[\/\\:*?"<>|]/g, '-')
			.replace(/^\.+/, '')
			.replace(/[\s.]+$/, '')
			.slice(0, 80)
			.trim() || 'Drawing';
		let path = PathUtils.join(dir, stem + this.EXT);
		let n = 2;
		while (await IOUtils.exists(path)) {
			path = PathUtils.join(dir, `${stem} ${n++}${this.EXT}`);
		}
		await IOUtils.writeUTF8(path, '');
		return this.open({ file: path, collection, window: win });
	};

	/**
	 * Open (or focus) the tab for an .svg file.
	 */
	this.open = async function ({ file, collection, window: win }) {
		win = win || Zotero.getMainWindow();
		for (let instance of instances.values()) {
			if (instance.file === file && instance.tabID) {
				win.Zotero_Tabs.select(instance.tabID);
				return instance;
			}
		}
		let instance = new DrawInstance(win, nextID++, file, collection);
		instances.set(instance.instanceID, instance);
		await instance.init();
		return instance;
	};

	/**
	 * Rename the file behind a tab (double-click on the tab; tabs.js). The
	 * last edit is written first; an existing file of that name is never
	 * replaced.
	 *
	 * @return {Promise<String>} the title the tab should show
	 */
	this.renameTab = async function (tab, title) {
		let instance = instances.get(tab.data?.instanceID);
		if (!instance) {
			return null;
		}
		await instance.flush();
		await instance._saveChain;
		let stem = Zotero.File.getValidFileName(String(title).trim());
		if (!stem) {
			return null;
		}
		let ext = '.svg';
		let path = PathUtils.join(PathUtils.parent(instance.file), stem + ext);
		if (path == instance.file) {
			return stem;
		}
		if (await IOUtils.exists(path)) {
			throw new Error(Zotero.ftl.formatValueSync('tab-rename-exists', { name: stem + ext }));
		}
		await IOUtils.move(instance.file, path);
		instance._renamed?.(path);
		instance.file = path;
		tab.data.file = path;
		instance._nameLabel?.setAttribute('value', PathUtils.filename(path));
		return stem;
	};

	this._forget = function (instanceID) {
		instances.delete(instanceID);
	};

	function DrawInstance(win, instanceID, file, collection) {
		this._window = win;
		this.instanceID = instanceID;
		this.file = file;
		this.collection = collection;
		this.tabID = null;
		this._iframe = null;
		this._saveChain = Promise.resolve();
		this._pending = new Map();
		this._token = 0;
		this._onMessage = this._onMessage.bind(this);
		this.ready = new Promise(resolve => this._resolveReady = resolve);
	}

	DrawInstance.prototype.init = async function () {
		let doc = this._window.document;
		// The tab, the bar and the iframe are the same frame every embedded
		// editor sits in (ui/tab/workTab.js). Only the buttons are ours.
		let frame = Ahafrog.WorkTab.open({
			window: this._window,
			type: 'draw',
			title: Ahafrog.Draw.titleOf(this.file),
			file: this.file,
			data: { instanceID: this.instanceID, file: this.file, collectionKey: this.collection?.key },
			// The AI panel sits beside the drawing, not over it
			split: true,
			onClose: () => {
				this._takePending();
				this._teardown();
				Ahafrog.Draw._forget(this.instanceID);
			},
		});
		this.tabID = frame.tabID;
		this._nameLabel = frame.nameLabel;
		this._iframe = frame.iframe;
		let bar = frame.bar;

		for (let format of ['pdf', 'png', 'svg']) {
			bar.append(Ahafrog.WorkTab.barButton(doc, {
				l10n: 'draw-export',
				args: { format },
				onClick: () => this.exportToFile(format).catch(e => this._fail(e)),
			}));
		}
		bar.append(Ahafrog.WorkTab.revealButton(doc, () => this.file));
		// The agent (ui/agent/agentPanel.js): a local agent drawing from the
		// project's papers and main figures, from a prompt the user writes
		this._agentToggle = Ahafrog.WorkTab.barButton(doc, {
			l10n: 'agent-toggle',
			className: 'af-agent-toggle',
			onClick: () => this.toggleAgent(),
		});
		// The AI panel (drawAI.js): proposals the user accepts or rejects
		this._aiToggle = Ahafrog.WorkTab.barButton(doc, {
			className: 'draw-ai-toggle',
			onClick: () => this.ai?.toggle(),
		});
		bar.append(this._agentToggle, this._aiToggle);

		this.ai = Ahafrog.Draw.AI.createPanel(this, frame.body);
		this.agent = Ahafrog.Draw.AI.createAgentPanel(this, frame.body);

		await new Promise((resolve) => {
			let onLoad = (event) => {
				if (!this._iframe?.contentWindow
						|| this._iframe.contentWindow.document !== event.target
						|| !event.target.location.href.startsWith('resource://zotero/draw/')) {
					return;
				}
				this._window.removeEventListener('DOMContentLoaded', onLoad);
				this._iframe.contentWindow.addEventListener('message', this._onMessage);
				// SVG-Edit's prompts (image URL, layer names) in the app's dialog
				Ahafrog.AF.Dialog.adoptPagePrompts(this._iframe.contentWindow, this._window);
				resolve();
			};
			this._window.addEventListener('DOMContentLoaded', onLoad);
			this._iframe.setAttribute('src',
				`resource://zotero/draw/index.html?instanceID=${this.instanceID}`
					+ `&lang=${Ahafrog.AF.I18n.surfaceLocale()}`);
		});
	};

	DrawInstance.prototype._post = function (type, payload = {}) {
		this._iframe?.contentWindow?.postMessage({ type, instanceID: this.instanceID, ...payload }, '*');
	};

	DrawInstance.prototype._onMessage = function (e) {
		let data = e.data;
		if (!data || String(data.instanceID) !== String(this.instanceID)) {
			return;
		}
		switch (data.type) {
			case 'draw:ready':
				IOUtils.readUTF8(this.file).catch(() => '').then((svg) => {
					this._post('draw:load', { svg: svg.trim() ? svg : null, title: Ahafrog.Draw.titleOf(this.file) });
					this._resolveReady();
				});
				break;
			case 'draw:save':
				this._write(data.svg);
				break;
			case 'draw:exported':
			case 'draw:result':
			case 'draw:flushed': {
				let resolve = this._pending.get(data.token);
				if (resolve) {
					this._pending.delete(data.token);
					resolve(data);
				}
				break;
			}
			case 'draw:error':
				Zotero.logError(new Error('Draw host: ' + data.message));
				break;
		}
	};

	/**
	 * Write the drawing, after any write still running. A failure is said
	 * out loud once -- a drawing that silently stops saving loses an
	 * afternoon -- and again only after a write has worked in between.
	 */
	DrawInstance.prototype._write = function (svg) {
		this._saveChain = this._saveChain
			.then(() => IOUtils.writeUTF8(this.file, svg, { tmpPath: this.file + '.tmp' }))
			.then(() => {
				this._saveFailed = false;
			})
			.catch((err) => {
				Zotero.logError(err);
				if (!this._saveFailed) {
					this._saveFailed = true;
					Zotero.alert(this._window, Zotero.ftl.formatValueSync('draw-save-failed-title'),
						Zotero.ftl.formatValueSync('draw-save-failed', { path: this.file }) + '\n\n' + (err.message || err));
				}
			});
		return this._saveChain;
	};

	/**
	 * The edit the host has not sent yet, written now: the tab is closing,
	 * and a message posted from its pagehide may never be delivered.
	 */
	DrawInstance.prototype._takePending = function () {
		let svg = null;
		try {
			svg = this._iframe?.contentWindow?.wrappedJSObject?.afDrawTakePending?.();
		}
		catch (e) {
			Zotero.logError(e);
		}
		if (typeof svg == 'string' && svg) {
			this._write(svg);
		}
	};

	DrawInstance.prototype._request = function (type, payload = {}, timeout = 60000) {
		let token = ++this._token;
		return new Promise((resolve, reject) => {
			this._pending.set(token, resolve);
			this._post(type, { token, ...payload });
			this._window.setTimeout(() => {
				if (this._pending.delete(token)) {
					reject(new Error('Draw: ' + type + ' timed out'));
				}
			}, timeout);
		});
	};

	/**
	 * Write a vector PDF, a 300 dpi PNG or a standalone SVG copy beside the
	 * drawing.
	 *
	 * @param {'pdf'|'png'|'svg'} format
	 * @param {Object} [options]
	 * @param {Boolean} [options.reveal=true]
	 * @return {Promise<String>} the path written; never an existing file
	 */
	DrawInstance.prototype.exportToFile = async function (format, { reveal = true } = {}) {
		let dir = PathUtils.parent(this.file);
		let stem = Ahafrog.Draw.titleOf(this.file) + (format == 'svg' ? ' (export)' : '');
		let path = PathUtils.join(dir, `${stem}.${format}`);
		let n = 2;
		while (await IOUtils.exists(path)) {
			path = PathUtils.join(dir, `${stem} ${n++}.${format}`);
		}
		if (format == 'pdf') {
			await this._printPDF(path);
		}
		else {
			let result = await this._request('draw:export', { format });
			if (!result.bytes) {
				throw new Error(result.error || 'export failed');
			}
			await IOUtils.write(path, new Uint8Array(result.bytes));
		}
		if (reveal) {
			Zotero.File.reveal(path);
		}
		return path;
	};

	/**
	 * Print the drawing to a PDF page of its own size. Gecko prints SVG as
	 * vectors -- paths stay paths, text stays selectable text in embedded
	 * fonts -- where SVG-Edit's own PDF export was a 96 dpi screenshot.
	 */
	DrawInstance.prototype._printPDF = async function (path) {
		let { width, height } = await this.call('printFrame', {}, 30000);
		try {
			let frame = this._iframe.contentDocument.getElementById('af-print-frame');
			if (!frame?.browsingContext) {
				throw new Error('Draw: no frame to print');
			}
			let PSSVC = Cc['@mozilla.org/gfx/printsettings-service;1'].getService(Ci.nsIPrintSettingsService);
			let settings = PSSVC.createNewPrintSettings();
			settings.printSilent = true;
			settings.outputDestination = Ci.nsIPrintSettings.kOutputDestinationFile;
			settings.outputFormat = Ci.nsIPrintSettings.kOutputFormatPDF;
			settings.toFileName = path;
			// One page the size of the drawing: CSS px are 1/96 in
			settings.paperSizeUnit = Ci.nsIPrintSettings.kPaperSizeInches;
			settings.paperWidth = width / 96;
			settings.paperHeight = height / 96;
			// A wide sheet must also be called landscape: as portrait, Gecko
			// turned it upright and cut the drawing off at 600 pt
			settings.orientation = width > height
				? Ci.nsIPrintSettings.kLandscapeOrientation
				: Ci.nsIPrintSettings.kPortraitOrientation;
			// The frame's @page rule names the same size
			if ('usePageRuleSizeAsPaperSize' in settings) {
				settings.usePageRuleSizeAsPaperSize = true;
			}
			settings.scaling = 1;
			settings.shrinkToFit = false;
			settings.printBGColors = true;
			settings.printBGImages = true;
			for (let side of ['Top', 'Right', 'Bottom', 'Left']) {
				// Which of these exist moves between Gecko versions; setting
				// one that does not throws on the native object
				for (let name of ['margin' + side, 'edge' + side, 'unwriteableMargin' + side]) {
					if (name in settings) {
						settings[name] = 0;
					}
				}
			}
			for (let where of ['header', 'footer']) {
				for (let side of ['Left', 'Center', 'Right']) {
					settings[where + 'Str' + side] = '';
				}
			}
			settings.title = Ahafrog.Draw.titleOf(this.file);
			await frame.browsingContext.print(settings);
		}
		finally {
			this.call('clearPrintFrame').catch(() => {});
		}
		// The promise settles when the job is handed off; wait for the file
		for (let i = 0; i < 100; i++) {
			if (await IOUtils.exists(path) && (await IOUtils.stat(path)).size > 0) {
				return;
			}
			await Zotero.Promise.delay(100);
		}
		throw new Error('Draw: the PDF was not written');
	};

	/**
	 * Call one of the host's AI methods (host.js aiMethods).
	 */
	DrawInstance.prototype.call = async function (method, args = {}, timeout = 30000) {
		await this.ready;
		let result = await this._request('draw:call', { method, args }, timeout);
		if (result.error) {
			throw new Error('Draw host: ' + result.error);
		}
		return result.value;
	};

	DrawInstance.prototype.flush = async function () {
		try {
			await this._request('draw:flush', {}, 5000);
		}
		catch (e) {
			// Nothing left to flush in a host that is gone
		}
		await this._saveChain;
	};

	DrawInstance.prototype._fail = function (e) {
		Zotero.logError(e);
		Zotero.alert(this._window, 'Draw', String(e.message || e));
	};

	/**
	 * Open or close the agent panel. It and the proposals panel share the
	 * side of the drawing, so one closes when the other opens.
	 */
	DrawInstance.prototype.toggleAgent = function (show) {
		let open = show === undefined ? !this.agent?.isOpen() : !!show;
		if (open) {
			this.ai?.toggle(false);
		}
		this.agent?.toggle(open);
	};

	DrawInstance.prototype._teardown = function () {
		this.agent?.destroy();
		let win = this._iframe?.contentWindow;
		let handler = this._onMessage;
		this._window.setTimeout(() => {
			try {
				win?.removeEventListener('message', handler);
			}
			catch (e) {
				// Already gone
			}
		}, 2000);
	};
};
