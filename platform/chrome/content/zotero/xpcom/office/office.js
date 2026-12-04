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
 * Documents, spreadsheets and slide decks inside a project.
 *
 * The editor is Univer, hosted at resource://zotero/office/ (built from
 * features/produce/office/). Working files are plain .docx / .xlsx / .pptx in
 * <project>/office/, so Word, Excel, PowerPoint, WPS and LibreOffice open them
 * as they are. Univer's own snapshot rides inside each package (the host's
 * package.ts), which is how this editor reopens its own files without loss;
 * a file another program saved is re-read from its Office content instead.
 *
 *   - importing a file *copies* it in and keeps a second copy, untouched, in
 *     office/originals/. The converters carry the common content and drop what
 *     they cannot (charts, macros, animations), so the user's own file is
 *     never what gets rewritten.
 *   - a file changed on disk while its tab is open (saved from Word, say) is
 *     not overwritten: saving stops and the bar offers to reload.
 *   - working files from before this (.afdoc/.afsheet/.afslides, Univer JSON)
 *     are converted on open; the old file moves to office/originals/.
 *
 * @namespace
 */
Ahafrog.Office = new function () {
	this.KINDS = {
		doc: { ext: '.docx', format: 'docx', legacy: '.afdoc' },
		sheet: { ext: '.xlsx', format: 'xlsx', legacy: '.afsheet' },
		slides: { ext: '.pptx', format: 'pptx', legacy: '.afslides' },
	};
	// Where unsaved edits wait when a tab closes mid-conversion
	const JOURNAL_DIR = '.ahafrog-journal';
	// What an imported file becomes
	const IMPORT_KIND = { docx: 'doc', xlsx: 'sheet', pptx: 'slides', html: 'doc' };

	let instances = new Map();
	let nextID = 1;

	this.kindOf = function (path) {
		let lower = path.toLowerCase();
		// Word and Excel leave ~$name.docx lock files beside an open document
		if (PathUtils.filename(path).startsWith('~$')) {
			return null;
		}
		for (let [kind, { ext, legacy }] of Object.entries(this.KINDS)) {
			if (lower.endsWith(ext) || lower.endsWith(legacy)) {
				return kind;
			}
		}
		return null;
	};

	this.isLegacy = function (path) {
		return Object.values(this.KINDS).some(k => path.endsWith(k.legacy));
	};

	this._journalPath = function (file) {
		return PathUtils.join(PathUtils.parent(file), JOURNAL_DIR, PathUtils.filename(file) + '.json');
	};

	this.titleOf = function (path) {
		let name = PathUtils.filename(path);
		return name.slice(0, name.lastIndexOf('.'));
	};

	/**
	 * The office files in a project, newest first.
	 *
	 * @param {Zotero.Collection} collection
	 * @return {Promise<Object[]>} [{ path, title, kind, modified }]
	 */
	this.list = async function (collection) {
		let dir = await Ahafrog.Projects.folderForKind(collection, 'office');
		let out = [];
		for (let path of await IOUtils.getChildren(dir)) {
			let kind = this.kindOf(path);
			if (!kind) {
				continue;
			}
			let info = await IOUtils.stat(path);
			out.push({ path, title: this.titleOf(path), kind, modified: info.lastModified });
		}
		return out.sort((a, b) => b.modified - a.modified);
	};

	/**
	 * A free path in the project's office/ folder. Never an existing file.
	 */
	this._freePath = async function (collection, title, ext) {
		let dir = await Ahafrog.Projects.folderForKind(collection, 'office');
		let stem = String(title || 'Untitled')
			.replace(/[\/\\:*?"<>|]/g, '-')
			.replace(/^\.+/, '')
			.replace(/[\s.]+$/, '')
			.slice(0, 80)
			.trim() || 'Untitled';
		let path = PathUtils.join(dir, stem + ext);
		let n = 2;
		while (await IOUtils.exists(path)) {
			path = PathUtils.join(dir, `${stem} ${n++}${ext}`);
		}
		return path;
	};

	/**
	 * Make a new, empty file and open it.
	 *
	 * The file is created empty; the host writes the first real snapshot as
	 * soon as it has built one, so it is never left as a zero-byte placeholder.
	 *
	 * @param {Zotero.Collection} collection
	 * @param {'doc'|'sheet'|'slides'} kind
	 * @param {String} title
	 * @param {Window} [win]
	 */
	this.create = async function (collection, kind, title, win) {
		let path = await this._freePath(collection, title, this.KINDS[kind].ext);
		await IOUtils.writeUTF8(path, '');
		return this.open({ file: path, collection, window: win });
	};

	/**
	 * Bring an Office file into a project as a new working copy.
	 *
	 * The source is read, not moved: it stays where the user had it, and a copy
	 * of the original sits in office/originals/ so the project holds both what
	 * came in and what is being edited.
	 *
	 * @param {Zotero.Collection} collection
	 * @param {String} source - path to a .docx, .xlsx or .pptx
	 * @param {Window} [win]
	 */
	this.importFile = async function (collection, source, win) {
		let format = PathUtils.filename(source).split('.').pop().toLowerCase();
		let kind = IMPORT_KIND[format];
		if (!kind) {
			throw new Error(Zotero.ftl.formatValueSync('office-import-unsupported'));
		}
		let bytes = await IOUtils.read(source);
		if (format != 'html') {
			// Said before anything is copied in: otherwise a file the editor
			// cannot read became an empty tab and a broken file in the project
			this._checkImport(source, bytes, format);
		}
		let title = PathUtils.filename(source).replace(/\.[^.]+$/, '');
		let originals = PathUtils.join(
			await Ahafrog.Projects.folderForKind(collection, 'office'), 'originals');
		await IOUtils.makeDirectory(originals, { ignoreExisting: true });
		// Every import keeps its own original: a second, different
		// "report.docx" used to find the first one's there and keep nothing
		let ext = PathUtils.filename(source).slice(title.length);
		let hash = Zotero.Utilities.Internal.md5(Zotero.File.pathToFile(source));
		let keep = PathUtils.join(originals, PathUtils.filename(source));
		for (let n = 2; await IOUtils.exists(keep); n++) {
			if (Zotero.Utilities.Internal.md5(Zotero.File.pathToFile(keep)) == hash) {
				// This very file is already kept
				keep = null;
				break;
			}
			keep = PathUtils.join(originals, `${title} ${n}${ext}`);
		}
		if (keep) {
			await IOUtils.copy(source, keep);
		}
		let path = await this._freePath(collection, title, this.KINDS[kind].ext);
		if (format == 'html') {
			await IOUtils.writeUTF8(path, '');
			return this.open({ file: path, collection, window: win, importData: { format, bytes } });
		}
		// Already the right format: the copy is the working file, and the
		// host reads it like any file saved by another program
		await IOUtils.write(path, bytes);
		return this.open({ file: path, collection, window: win });
	};

	// The main part each format must declare
	const MAIN_PART = {
		docx: /wordprocessingml\.document\.main|ms-word\.document\.macroEnabled\.main/,
		xlsx: /spreadsheetml\.sheet\.main|ms-excel\.sheet\.macroEnabled\.main/,
		pptx: /presentationml\.presentation\.main|ms-powerpoint\.presentation\.macroEnabled\.main/,
	};

	/**
	 * Throw, in the user's words, if a file is not one the editor can read:
	 * a password-protected or pre-2007 Office file (an OLE compound file, not
	 * a zip), something that is not a zip at all, or a zip of another kind.
	 */
	this._checkImport = function (source, bytes, format) {
		let name = PathUtils.filename(source);
		if (bytes.length >= 4 && bytes[0] == 0xd0 && bytes[1] == 0xcf && bytes[2] == 0x11 && bytes[3] == 0xe0) {
			throw new Error(Zotero.ftl.formatValueSync('office-import-protected', { name }));
		}
		let invalid = () => new Error(Zotero.ftl.formatValueSync('office-import-invalid', { name, format }));
		if (bytes.length < 4 || bytes[0] != 0x50 || bytes[1] != 0x4b) {
			throw invalid();
		}
		let reader = Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
		try {
			reader.open(Zotero.File.pathToFile(source));
		}
		catch (e) {
			throw invalid();
		}
		try {
			let types = reader.hasEntry('[Content_Types].xml')
				? Zotero.File.getContents(reader.getInputStream('[Content_Types].xml'))
				: '';
			if (!MAIN_PART[format].test(types)) {
				throw invalid();
			}
		}
		catch (e) {
			throw e.message?.includes(name) ? e : invalid();
		}
		finally {
			reader.close();
		}
	};

	/**
	 * Ask the user for an Office file and import it.
	 */
	this.pickAndImport = async function (collection, win) {
		let { FilePicker } = ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');
		let fp = new FilePicker();
		fp.init(win, await win.document.l10n.formatValue('office-import-title'), fp.modeOpen);
		fp.appendFilter('Office', '*.docx; *.xlsx; *.pptx');
		if (await fp.show() !== fp.returnOK) {
			return null;
		}
		return this.importFile(collection, fp.file, win);
	};

	/**
	 * Open (or focus) the tab for a working file.
	 *
	 * @param {Object} options
	 * @param {String} options.file
	 * @param {Zotero.Collection} options.collection
	 * @param {Window} [options.window]
	 * @param {Object} [options.importData] - { format, bytes } for a fresh import
	 */
	this.open = async function ({ file, collection, window: win, importData }) {
		win = win || Zotero.getMainWindow();
		for (let instance of instances.values()) {
			if (instance.file === file && instance.tabID) {
				win.Zotero_Tabs.select(instance.tabID);
				return instance;
			}
		}
		let kind = this.kindOf(file);
		if (!kind) {
			throw new Error('Office: not an office file: ' + file);
		}
		if (this.isLegacy(file) && !importData) {
			({ file, importData } = await this._migrate(file, kind, collection));
		}
		let instance = new OfficeInstance(win, nextID++, file, kind, collection, importData);
		instances.set(instance.instanceID, instance);
		await instance.init();
		return instance;
	};

	/**
	 * Move an old Univer-JSON working file to Office format: a new .docx (etc.)
	 * beside it is opened from its snapshot, and the old file goes to
	 * office/originals/ rather than being deleted.
	 */
	this._migrate = async function (file, kind, collection) {
		let text = await IOUtils.readUTF8(file).catch(() => '');
		let dir = PathUtils.parent(file);
		let stem = this.titleOf(file);
		let path = PathUtils.join(dir, stem + this.KINDS[kind].ext);
		let n = 2;
		while (await IOUtils.exists(path)) {
			path = PathUtils.join(dir, `${stem} ${n++}${this.KINDS[kind].ext}`);
		}
		await IOUtils.write(path, new Uint8Array());
		let originals = PathUtils.join(dir, 'originals');
		await IOUtils.makeDirectory(originals, { ignoreExisting: true });
		let kept = PathUtils.join(originals, PathUtils.filename(file));
		if (await IOUtils.exists(kept)) {
			kept = PathUtils.join(originals, `${stem} ${Date.now()}${this.KINDS[kind].legacy}`);
		}
		await IOUtils.move(file, kept);
		// Tabs restored next time point at the new file
		Zotero.debug(`Office: moved ${file} to Office format at ${path}`);
		let importData = text.trim()
			? { format: 'snapshot', bytes: new TextEncoder().encode(text) }
			: null;
		return { file: path, importData };
	};

	this.get = function (instanceID) {
		return instances.get(instanceID);
	};

	/**
	 * Put text into a document as a pending AI revision: the document opens
	 * (or comes to the front) with the insertion listed in its review panel,
	 * and the text changes only when the user accepts it there.
	 *
	 * @param {Object} options
	 * @param {String} [options.file] - a .docx in a project
	 * @param {OfficeInstance} [options.instance] - an open document instead
	 * @param {Zotero.Collection} [options.collection] - the file's project
	 * @param {String} [options.html] - converted to paragraphs of text
	 * @param {String} [options.text] - \n starts a new paragraph
	 * @param {Object} [options.citation] - { text, itemKeys?, libraryID? }:
	 *     appended after the text; with item keys it is a real citation the
	 *     bibliography follows
	 * @param {'cursor'|'end'} [options.where='cursor']
	 * @param {String} [options.kind='insert'] - the revision's kind (review-kind-*)
	 * @param {String} [options.reason]
	 * @param {Window} [options.window]
	 * @return {Promise<Object>} the pending revision
	 */
	this.insertAsRevision = async function ({ file, instance, collection, html, text, citation,
			where = 'cursor', kind = 'insert', reason = '', window: win } = {}) {
		if (!instance) {
			if (!file) {
				throw new Error('Office.insertAsRevision: a file or an instance is required');
			}
			instance = await this.open({ file, collection, window: win });
		}
		else if (instance.tabID) {
			instance._window.Zotero_Tabs.select(instance.tabID);
		}
		if (instance.kind != 'doc') {
			throw new Error('Office.insertAsRevision: not a document');
		}
		await instance.whenLoaded();
		let body = text !== undefined && text !== null ? String(text) : this.htmlToText(html || '');
		body = body.replace(/\r\n?/g, '\n').replace(/\n{2,}/g, '\n').trim();
		let cites = null;
		if (citation?.text) {
			let start = body.length + 1;
			body += ' ' + citation.text;
			if (citation.itemKeys?.length) {
				cites = [{
					start,
					end: start + citation.text.length,
					itemKeys: citation.itemKeys,
					libraryID: citation.libraryID ?? Zotero.Libraries.userLibraryID,
				}];
			}
		}
		if (!body) {
			throw new Error('Office.insertAsRevision: nothing to insert');
		}
		let at = where == 'end'
			? await this._endPoint(instance)
			: await Ahafrog.Office.AI.insertionPoint(instance);
		let revision = await Ahafrog.Office.AI.proposeInsertion(instance, body, { kind, reason, cites, at });
		instance.reviewPanel?.toggle(true);
		return revision;
	};

	/**
	 * Tools > Compare documents: another .docx against this one, its
	 * differences as revisions in the review panel -- accept one and this
	 * document takes the other's wording there.
	 *
	 * Paragraph by paragraph: a paragraph the other has and this lacks is an
	 * insertion after the paragraph before it, one this has and the other
	 * lacks is a deletion, and a changed paragraph is one replacement.
	 */
	this.compare = async function (instance, { file } = {}) {
		let win = instance._window;
		if (!file) {
			let { FilePicker } = ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');
			let fp = new FilePicker();
			fp.init(win, Zotero.ftl.formatValueSync('office-docs-compare-title'), fp.modeOpen);
			fp.appendFilter('Word', '*.docx');
			if (await fp.show() !== fp.returnOK) {
				return [];
			}
			file = fp.file;
		}
		let theirs = (await instance.call('docxParagraphs', { bytes: await IOUtils.read(file) }))
			.filter(p => !p.block).map(p => p.text.replace(/\ufffc/g, ''));
		let ours = (await instance.call('paragraphs')).filter(p => !p.block);
		let ops = this.diffParagraphs(ours.map(p => p.text), theirs);
		let revisions = [];
		let base = { author: 'compare', kind: 'compare', mode: 'proposed' };
		let pendingInsert = null;
		let flushInsert = () => {
			if (!pendingInsert) {
				return;
			}
			let { after, lines } = pendingInsert;
			let text = lines.join('\n');
			revisions.push(after
				? { ...base, anchor: { paragraphId: after.id, before: '', start: after.text.length, context: after.text.slice(-30) }, after: '\n' + text }
				: { ...base, anchor: { paragraphId: ours[0].id, before: '', start: 0 }, after: text + '\n' });
			pendingInsert = null;
		};
		let last = null;
		for (let op of ops) {
			if (op.type == 'insert') {
				if (!ours.length) {
					break;
				}
				pendingInsert ||= { after: last, lines: [] };
				pendingInsert.lines.push(op.text);
				continue;
			}
			flushInsert();
			let p = ours[op.i];
			if (op.type == 'replace') {
				let change = this.changedPart(p.text, op.text);
				if (change) {
					revisions.push({ ...base, anchor: { paragraphId: p.id, before: change.before, start: change.start }, after: change.after });
				}
			}
			else if (op.type == 'delete' && p.text) {
				revisions.push({ ...base, anchor: { paragraphId: p.id, before: p.text, start: 0 }, after: '' });
			}
			last = p;
		}
		flushInsert();
		if (!revisions.length) {
			Ahafrog.AF.Mascot?.toast(win, { message: Zotero.ftl.formatValueSync('office-docs-compare-same'), duration: 4000 });
			return [];
		}
		let made = await instance.review.addMany(revisions);
		instance.reviewPanel?.toggle(true);
		return made;
	};

	/**
	 * The part of a paragraph that differs from the other version: the
	 * common start and end trimmed off, at word boundaries, so accepting the
	 * change leaves the rest -- its citations and footnote marks included --
	 * as it is. Null when the difference would cut through a footnote mark.
	 *
	 * @return {{ start, before, after }|null} start is the offset in `ours`
	 */
	this.changedPart = function (ours, theirs) {
		// Footnote marks (\ufffc) are not in the other version's text
		let map = [];
		let clean = '';
		for (let k = 0; k < ours.length; k++) {
			if (ours[k] != '\ufffc') {
				map.push(k);
				clean += ours[k];
			}
		}
		map.push(ours.length);
		let pre = 0;
		while (pre < clean.length && pre < theirs.length && clean[pre] == theirs[pre]) {
			pre++;
		}
		let suf = 0;
		while (suf < clean.length - pre && suf < theirs.length - pre
				&& clean[clean.length - 1 - suf] == theirs[theirs.length - 1 - suf]) {
			suf++;
		}
		// Whole words: a changed word is shown as one, not as its last letters
		let word = /[A-Za-z0-9\u00c0-\u024f'\u2019-]/;
		while (pre > 0 && word.test(clean[pre - 1]) && (word.test(clean[pre] || '') || word.test(theirs[pre] || ''))) {
			pre--;
		}
		while (suf > 0 && word.test(clean[clean.length - suf]) && (word.test(clean[clean.length - suf - 1] || '') || word.test(theirs[theirs.length - suf - 1] || ''))) {
			suf--;
		}
		let start = map[pre];
		let end = map[clean.length - suf];
		let before = ours.slice(start, end);
		if (before.includes('\ufffc')) {
			return null;
		}
		return { start, before, after: theirs.slice(pre, theirs.length - suf) };
	};

	/**
	 * Paragraph diff: [{ type: 'equal'|'replace'|'delete'|'insert', i, text }],
	 * where i is the index in `a` and text the paragraph from `b`. A run of
	 * deletions followed by insertions pairs up into replacements.
	 */
	this.diffParagraphs = function (a, b) {
		let n = a.length;
		let m = b.length;
		// A footnote mark is not part of the wording
		let norm = s => String(s || '').replace(/\ufffc/g, '')
			.replace(/\s+/g, ' ')
			.trim();
		let na = a.map(norm);
		let nb = b.map(norm);
		let width = m + 1;
		let lcs = new Int32Array((n + 1) * width);
		for (let i = n - 1; i >= 0; i--) {
			for (let j = m - 1; j >= 0; j--) {
				lcs[i * width + j] = na[i] === nb[j]
					? lcs[(i + 1) * width + j + 1] + 1
					: Math.max(lcs[(i + 1) * width + j], lcs[i * width + j + 1]);
			}
		}
		let raw = [];
		let i = 0;
		let j = 0;
		while (i < n || j < m) {
			if (i < n && j < m && na[i] === nb[j]) {
				raw.push({ type: 'equal', i, text: b[j] });
				i++;
				j++;
			}
			// On a tie, the deletion first: it pairs with the insertion after it
			else if (j < m && (i >= n || lcs[i * width + j + 1] > lcs[(i + 1) * width + j])) {
				raw.push({ type: 'insert', i, text: b[j] });
				j++;
			}
			else {
				raw.push({ type: 'delete', i, text: '' });
				i++;
			}
		}
		// delete+insert side by side is one changed paragraph
		let out = [];
		for (let k = 0; k < raw.length; k++) {
			let dels = [];
			while (raw[k]?.type == 'delete') {
				dels.push(raw[k++]);
			}
			let ins = [];
			while (raw[k]?.type == 'insert') {
				ins.push(raw[k++]);
			}
			let pairs = Math.min(dels.length, ins.length);
			for (let x = 0; x < pairs; x++) {
				out.push({ type: 'replace', i: dels[x].i, text: ins[x].text });
			}
			out.push(...dels.slice(pairs), ...ins.slice(pairs));
			if (k < raw.length) {
				out.push(raw[k]);
			}
		}
		return out;
	};

	/**
	 * After the document's last paragraph with text (or into an empty last one).
	 */
	this._endPoint = async function (instance) {
		let paragraphs = (await instance.call('paragraphs')).filter(p => !p.block);
		let last = paragraphs[paragraphs.length - 1];
		if (!last) {
			return null;
		}
		if (!last.text.trim()) {
			return { anchor: { paragraphId: last.id, before: '', start: 0 }, prefix: '', paragraph: last };
		}
		return {
			anchor: { paragraphId: last.id, before: '', start: last.text.length, context: last.text.slice(-30) },
			prefix: '\n',
			paragraph: last,
		};
	};

	/**
	 * HTML as document text: one line per block, inline markup dropped.
	 */
	this.htmlToText = function (html) {
		let doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
		for (let br of doc.querySelectorAll('br')) {
			br.replaceWith('\n');
		}
		for (let block of doc.body.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, blockquote, pre, tr')) {
			block.append('\n');
		}
		return doc.body.textContent.replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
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
		let ext = this.KINDS[instance.kind].ext;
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

	function OfficeInstance(win, instanceID, file, kind, collection, importData) {
		this._window = win;
		this.instanceID = instanceID;
		this.file = file;
		this.kind = kind;
		this.collection = collection;
		this._importData = importData || null;
		this.tabID = null;
		this._iframe = null;
		this._saveChain = Promise.resolve();
		this._pending = new Map();
		this._token = 0;
		// The file's mtime as we last read or wrote it; a different one means
		// another program saved it and our next write would clobber that
		this._mtime = null;
		this._stale = false;
		this._loads = 0;
		this._onMessage = this._onMessage.bind(this);
		// Documents: tracked changes (review.js), and calls into the host
		this.review = null;
		this.reviewPanel = null;
		this._loaded = new Promise(resolve => this._resolveLoaded = resolve);
		this._loadedDone = false;
	}

	OfficeInstance.prototype.init = async function () {
		let doc = this._window.document;
		// The same frame as every other embedded editor (ui/tab/workTab.js).
		// The content waits: a document puts its writing ribbon between the
		// bar and the page.
		let frame = Ahafrog.WorkTab.open({
			window: this._window,
			type: 'office',
			title: Ahafrog.Office.titleOf(this.file),
			file: this.file,
			placeIframe: false,
			// The review or proposals panel sits beside the page, not over it
			split: this.kind == 'doc' || this.kind == 'slides',
			data: {
				instanceID: this.instanceID,
				file: this.file,
				collectionKey: this.collection?.key,
			},
			onClose: () => {
				this._teardown();
				Ahafrog.Office._forget(this.instanceID);
			},
		});
		this.tabID = frame.tabID;
		this._nameLabel = frame.nameLabel;
		this._iframe = frame.iframe;
		let column = frame.column;
		let bar = frame.bar;

		// What Univer's own UI does not know about: exporting, and where the
		// file lives
		let exportBtn = Ahafrog.WorkTab.barButton(doc, {
			l10n: 'office-open-external',
			args: { format: Ahafrog.Office.KINDS[this.kind].format },
			className: 'office-open-external',
			// The file is already .docx/.xlsx/.pptx: the useful action is
			// opening it in the user's Office app, once the last edit is on disk
			onClick: () => this.flush()
				.then(() => Zotero.launchFile(this.file))
				.catch(e => this._fail(e)),
		});
		this._staleNote = doc.createElementNS('http://www.w3.org/1999/xhtml', 'button');
		this._staleNote.className = 'af-btn office-stale';
		this._staleNote.hidden = true;
		doc.l10n.setAttributes(this._staleNote, 'office-changed-elsewhere');
		this._staleNote.addEventListener('click', () => this.reload().catch(e => this._fail(e)));
		// Ahead of the file's name, where it was before the frame was shared
		bar.prepend(this._staleNote);
		let reveal = Ahafrog.WorkTab.revealButton(doc, () => this.file);
		if (this.kind == 'doc') {
			this._buildReviewBar(bar);
		}
		if (this.kind == 'doc' || this.kind == 'slides') {
			// The agent (ui/agent/agentPanel.js): writes a document or a deck
			// from the project's papers and main figures
			this._agentToggle = doc.createElementNS('http://www.w3.org/1999/xhtml', 'button');
			this._agentToggle.className = 'af-btn af-btn-bare af-agent-toggle';
			doc.l10n.setAttributes(this._agentToggle, 'agent-toggle');
			this._agentToggle.addEventListener('click', () => this.toggleAgent());
			bar.append(this._agentToggle);
		}
		if (this.kind == 'slides') {
			// Present and PDF: Univer's open-source slides have neither
			this._slidesBar = Ahafrog.Office.Slides.buildBar(this, bar);
		}
		bar.append(exportBtn, reveal);
		if (this.kind == 'doc') {
			// The AI row: writing actions, all ending in reviewable revisions
			this._ribbon = Ahafrog.Office.AI.buildRibbon(this, column);
		}
		else if (this.kind == 'slides') {
			// Slides: the same, ending in proposals accepted slide by slide
			this._ribbon = Ahafrog.Office.Slides.buildRibbon(this, column);
		}

		// The host's own skeleton paints only once its page loads; the frog
		// walks over the column until the document is really there
		this._loadingFrog = Ahafrog.AF.Mascot?.loading(column, { max: 20000 });

		// The ribbon is in place, so the page can go in under it
		frame.mount();
		if (frame.body) {
			if (this.kind == 'doc') {
				this.reviewPanel = new Ahafrog.Office.Review.Panel(this, frame.body);
			}
			else {
				this.proposals = Ahafrog.Office.Slides.createPanel(this, frame.body);
			}
			this.agent = this._createAgentPanel(frame.body);
		}

		await this._loadHost();

		// Re-theme live when the user picks another accent
		this._unsubscribe = Ahafrog.AF?.Appearance?.subscribe(() => {
			this._post('office:theme', { accent: Ahafrog.AF.Appearance.resolved() });
		});
	};

	OfficeInstance.prototype._loadHost = function () {
		return new Promise((resolve) => {
			// Same as canvas: match DOMContentLoaded by document, and listen on
			// the content window, which is where a type=content iframe posts
			let onLoad = (event) => {
				if (!this._iframe?.contentWindow
						|| this._iframe.contentWindow.document !== event.target
						|| !event.target.location.href.startsWith('resource://zotero/office/')) {
					return;
				}
				this._window.removeEventListener('DOMContentLoaded', onLoad);
				this._iframe.contentWindow.addEventListener('message', this._onMessage);
				// The editor's confirms in the app's dialog
				Ahafrog.AF.Dialog.adoptPagePrompts(this._iframe.contentWindow, this._window);
				resolve();
			};
			this._window.addEventListener('DOMContentLoaded', onLoad);
			// A fresh query each time, so a reload is a real navigation
			this._iframe.setAttribute('src', 'resource://zotero/office/index.html'
				+ `?instanceID=${this.instanceID}&kind=${this.kind}&n=${++this._loads}`);
		});
	};

	OfficeInstance.prototype._post = function (type, payload = {}) {
		this._iframe?.contentWindow?.postMessage(
			{ type, instanceID: this.instanceID, ...payload }, '*');
	};

	OfficeInstance.prototype._onMessage = function (e) {
		let data = e.data;
		if (!data || String(data.instanceID) !== String(this.instanceID)) {
			return;
		}
		switch (data.type) {
			case 'office:ready':
				this._onReady().catch(err => this._fail(err));
				break;
			case 'office:save':
				// Serialised, so a slow write cannot land after a newer one
				this._saveChain = this._saveChain
					.then(() => this._write(new Uint8Array(data.bytes)))
					.catch(err => Zotero.logError(err));
				break;
			case 'office:journal':
				this._saveChain = this._saveChain
					.then(async () => {
						let journal = Ahafrog.Office._journalPath(this.file);
						await IOUtils.makeDirectory(PathUtils.parent(journal), { ignoreExisting: true });
						await IOUtils.writeUTF8(journal, data.snapshot);
					})
					.catch(err => Zotero.logError(err));
				break;
			case 'office:loaded':
				this._onHostLoaded().catch(err => Zotero.logError(err));
				break;
			case 'office:edits':
				this.review?.onEdits(data.changes || []).catch(err => Zotero.logError(err));
				break;
			case 'office:slides-undo':
				Ahafrog.Office.Slides.undoFromKey(this, data.token).catch(err => Zotero.logError(err));
				break;
			case 'office:slides-menu':
				// The deck's menu bar items that need the app (officeSlides.js)
				Ahafrog.Office.Slides.menu(this, data).catch(err => Zotero.logError(err));
				break;
			case 'office:paste':
				Ahafrog.Office.Cite.paste(this, data).catch(err => Zotero.logError(err));
				break;
			case 'office:cite-open':
				Ahafrog.Office.Cite.openSource(this, data).catch(err => Zotero.logError(err));
				break;
			case 'office:menu':
				Ahafrog.Office.AI.run(this, data.action);
				break;
			case 'office:docs':
				// The document menu bar's items that need the app
				this._onDocs(data).catch((err) => {
					Zotero.logError(err);
					Ahafrog.AF.Mascot?.toast(this._window, {
						mood: 'sad',
						message: err.userMessage || Zotero.ftl?.formatValueSync('office-ai-failed') || String(err.message || err),
						duration: 5000,
					});
				});
				break;
			case 'office:result':
			case 'office:exported':
			case 'office:flushed': {
				let resolve = this._pending.get(data.token);
				if (resolve) {
					this._pending.delete(data.token);
					resolve(data);
				}
				break;
			}
			case 'office:error': {
				Zotero.logError(new Error('Office host: ' + data.message));
				// Said in terms of the user's file, not the converter's error
				let id = /^save failed/.test(data.message || '')
					? 'af-frog-office-save-failed' : 'af-frog-office-open-failed';
				let message = Zotero.ftl?.formatValueSync(id);
				if (message) {
					Ahafrog.AF.Mascot?.toast(this._window, { mood: 'sad', message, duration: 5000 });
				}
				break;
			}
		}
	};

	/**
	 * What the document menu bar (the host's docs/menubar.ts) asks of the
	 * app: the clipboard, the review layer, files and AI.
	 */
	OfficeInstance.prototype._onDocs = async function (data) {
		switch (data.action) {
			case 'mode':
				// Suggesting is the review layer's tracking; viewing and
				// editing are the host's own
				if (this.review && this.review.tracking != (data.mode == 'suggesting')) {
					await this.review.setTracking(data.mode == 'suggesting');
					this._reviewChanged();
				}
				break;
			case 'review':
				this.reviewPanel?.toggle(true);
				this._reviewChanged();
				break;
			case 'paste': {
				// A content page cannot read the clipboard; chrome can
				let text = Zotero.Utilities.Internal.getClipboard('text/plain')
					|| Zotero.Utilities.Internal.getClipboard('text/unicode') || '';
				let html = data.plain ? null : Zotero.Utilities.Internal.getClipboard('text/html');
				await this.call('paste', { html, text, plain: !!data.plain });
				break;
			}
			case 'fullscreen':
				this._window.fullScreen = !this._window.fullScreen;
				break;
			case 'compare':
				await Ahafrog.Office.compare(this);
				break;
			case 'translate':
				await Ahafrog.Office.AI.translateDocument(this, data.to == 'en' ? 'en' : 'zh');
				break;
			case 'dictionary':
				await Ahafrog.Office.AI.define(this, data.word);
				break;
		}
	};

	OfficeInstance.prototype._onReady = async function () {
		let bytes = null;
		let journal = null;
		if (!this._importData) {
			bytes = await IOUtils.read(this.file).catch(() => null);
			this._mtime = (await IOUtils.stat(this.file).catch(() => null))?.lastModified ?? null;
			// Edits left over from a close that could not finish -- only if the
			// file has not been saved since by anything else
			let journalPath = Ahafrog.Office._journalPath(this.file);
			let info = await IOUtils.stat(journalPath).catch(() => null);
			if (info && (this._mtime === null || info.lastModified >= this._mtime)) {
				journal = await IOUtils.readUTF8(journalPath).catch(() => null);
			}
		}
		let importData = this._importData;
		this._importData = null;
		let review = null;
		if (this.kind == 'doc') {
			review = importData ? null : await Ahafrog.Office.Review.readFromFile(this.file);
			this._unwatchReview?.();
			this.review = new Ahafrog.Office.Review.Model(this, review);
			this._unwatchReview = this.review.onChange(() => this._reviewChanged());
		}
		else if (this.kind == 'slides') {
			// The deck's AI proposals ride in the same part (officeSlides.js);
			// handed to the host so its saves keep packing it
			review = importData ? null : await Ahafrog.Office.Review.readFromFile(this.file);
			Ahafrog.Office.Slides.restore(this, review);
		}
		if (this._loadedDone) {
			// A reload: calls wait for the new document
			this._loadedDone = false;
			this._loaded = new Promise(resolve => this._resolveLoaded = resolve);
		}
		this._post('office:load', {
			review,
			strings: this.kind == 'doc' ? Ahafrog.Office.Writing.hostStrings()
				: (this.kind == 'slides' ? {
					'notes-label': Zotero.ftl.formatValueSync('slides-notes-label'),
					'notes-placeholder': Zotero.ftl.formatValueSync('slides-notes-placeholder'),
				} : undefined),
			kind: this.kind,
			title: Ahafrog.Office.titleOf(this.file),
			bytes,
			journal,
			import: importData
				? { format: importData.format, bytes: importData.bytes }
				: undefined,
			accent: Ahafrog.AF?.Appearance?.resolved?.(),
			// The editor's own menus follow the app's language
			locale: Ahafrog.AF?.I18n?.surfaceLocale?.() || Zotero.locale,
		});
	};

	/**
	 * Write a save from the host, unless the file changed under us.
	 */
	OfficeInstance.prototype._write = async function (bytes) {
		if (this._stale) {
			return;
		}
		let info = await IOUtils.stat(this.file).catch(() => null);
		if (info && this._mtime !== null && info.lastModified !== this._mtime) {
			this._stale = true;
			this._staleNote.hidden = false;
			return;
		}
		await IOUtils.write(this.file, bytes, { tmpPath: this.file + '.tmp' });
		this._mtime = (await IOUtils.stat(this.file)).lastModified;
		// Saved for real, so any journal is now older than the file
		await IOUtils.remove(Ahafrog.Office._journalPath(this.file), { ignoreAbsent: true });
	};

	/**
	 * Take the file as it is on disk now, dropping edits made here since it
	 * changed elsewhere -- the user chose this from the bar.
	 */
	OfficeInstance.prototype.reload = async function () {
		this._stale = false;
		this._staleNote.hidden = true;
		await this._loadHost();
	};

	OfficeInstance.prototype._renamed = function (path) {
		// The move keeps the mtime; the guard compares against it as before.
		// A pending journal follows the file it belongs to.
		let oldJournal = Ahafrog.Office._journalPath(this.file);
		IOUtils.exists(oldJournal).then(exists => exists
			&& IOUtils.move(oldJournal, Ahafrog.Office._journalPath(path)))
			.catch(e => Zotero.logError(e));
	};

	OfficeInstance.prototype._request = function (type, payload = {}, timeout = 60000) {
		let token = ++this._token;
		return new Promise((resolve, reject) => {
			this._pending.set(token, resolve);
			this._post(type, { token, ...payload });
			this._window.setTimeout(() => {
				if (this._pending.delete(token)) {
					reject(new Error('Office: ' + type + ' timed out'));
				}
			}, timeout);
		});
	};

	/**
	 * Write the Office-format version beside the working file and show it.
	 *
	 * @param {Object} [options]
	 * @param {Boolean} [options.reveal=true] - show it in Finder afterwards
	 * @return {Promise<String>} the path written
	 */
	OfficeInstance.prototype.exportToFile = async function ({ reveal = true } = {}) {
		let format = Ahafrog.Office.KINDS[this.kind].format;
		let result = await this._request('office:export', { format });
		if (!result.bytes) {
			throw new Error(result.error || 'export failed');
		}
		let dir = PathUtils.parent(this.file);
		let stem = Ahafrog.Office.titleOf(this.file);
		let path = PathUtils.join(dir, `${stem}.${format}`);
		let n = 2;
		while (await IOUtils.exists(path)) {
			path = PathUtils.join(dir, `${stem} ${n++}.${format}`);
		}
		await IOUtils.write(path, new Uint8Array(result.bytes));
		if (reveal) {
			Zotero.File.reveal(path);
		}
		return path;
	};

	OfficeInstance.prototype.flush = async function () {
		try {
			await this._request('office:flush', {}, 5000);
		}
		catch (e) {
			// A host that is already gone has nothing left to flush
		}
		await this._saveChain;
	};

	/**
	 * Call one of the host's document methods (review.ts).
	 *
	 * @return {Promise<*>} its return value
	 */
	OfficeInstance.prototype.call = async function (method, args = {}, timeout = 30000) {
		let result = await this._request('office:call', { method, args }, timeout);
		if (result.error) {
			throw new Error('Office host: ' + result.error);
		}
		return result.value;
	};

	/**
	 * Resolves once the host has built the document and can take calls.
	 */
	OfficeInstance.prototype.whenLoaded = function () {
		return this._loaded;
	};

	OfficeInstance.prototype._onHostLoaded = async function () {
		this._loadingFrog?.done();
		if (this.review) {
			if (this.review.tracking) {
				await this.call('setTracking', { on: true });
				await this.call('setMode', { mode: 'suggesting' });
			}
			await this.review.syncMarks();
			// A file Word saved: its paragraphs have new ids, but the .docx
			// still marks which ones are the bibliography
			let marked = await this.call('importedBibliography').catch(() => null);
			let current = this.review.bibliography;
			if (marked?.length && !(current && (await this.call('paragraphs')).some(p => p.id == current.headingId))) {
				this.review.bibliography = { headingId: marked[0], entryIds: marked.slice(1) };
				await this.review.changed();
			}
			this._reviewChanged();
		}
		this._loadedDone = true;
		this._resolveLoaded?.();
	};

	/**
	 * The office bar's document controls: the AI menu, tracking the user's
	 * own edits, and the review panel's toggle with its count.
	 */
	OfficeInstance.prototype._buildReviewBar = function (bar) {
		let doc = bar.ownerDocument;
		let t = id => Ahafrog.Office.Review.t(id);

		let track = doc.createElementNS('http://www.w3.org/1999/xhtml', 'label');
		track.className = 'office-track';
		let box = doc.createElementNS('http://www.w3.org/1999/xhtml', 'input');
		box.type = 'checkbox';
		box.className = 'office-track-input';
		box.addEventListener('change', () => this.review?.setTracking(box.checked)
			// The menu bar's Editing / Suggesting switch follows
			.then(() => this.call('setMode', { mode: box.checked ? 'suggesting' : 'editing' }))
			.catch(e => this._fail(e)));
		let text = doc.createElementNS('http://www.w3.org/1999/xhtml', 'span');
		text.textContent = t('review-track');
		track.append(box, text);
		this._trackBox = box;

		let toggle = doc.createElementNS('http://www.w3.org/1999/xhtml', 'button');
		toggle.className = 'af-btn af-btn-bare office-review-toggle';
		toggle.addEventListener('click', () => {
			this.reviewPanel?.toggle();
			this._reviewChanged();
		});
		this._reviewToggle = toggle;
		bar.append(track, toggle);
	};

	OfficeInstance.prototype._reviewToggled = function (open) {
		this._reviewToggle?.classList.toggle('active', !!open);
	};

	OfficeInstance.prototype._reviewChanged = function () {
		let count = this.review?.pending().length || 0;
		if (this._reviewToggle) {
			this._reviewToggle.textContent = Ahafrog.Office.Review.t('review-toggle', { count });
		}
		if (this._trackBox) {
			this._trackBox.checked = !!this.review?.tracking;
		}
		// New revisions open the panel; the user closes it
		if (count > (this._lastCount || 0)) {
			this.reviewPanel?.toggle(true);
		}
		this._lastCount = count;
		this.reviewPanel?.render().catch(e => Zotero.logError(e));
	};

	OfficeInstance.prototype._fail = function (e) {
		Zotero.logError(e);
		Zotero.alert(this._window, 'Office', String(e.message || e));
	};

	OfficeInstance.prototype._createAgentPanel = function (parent) {
		let t = id => Zotero.ftl?.formatValueSync(id) || id;
		let kind = this.kind;
		return new Ahafrog.AF.AgentPanel.Panel(parent, {
			kind,
			title: t(kind == 'doc' ? 'agent-title-doc' : 'agent-title-slides'),
			file: this.file,
			collection: this.collection,
			placeholder: t(kind == 'doc' ? 'agent-placeholder-doc' : 'agent-placeholder-slides'),
			exts: ['docx', 'pptx', 'xlsx', 'md', 'pdf'],
			suggestions: (kind == 'doc' ? ['review', 'report', 'methods'] : ['talk', 'figures', 'poster'])
				.map(id => ({
					label: t(`agent-suggest-${kind}-${id}`),
					prompt: t(`agent-suggest-${kind}-${id}-prompt`),
				})),
			onToggle: open => this._agentToggle?.classList.toggle('active', open),
			resultActions: (path) => {
				let actions = [];
				if (Ahafrog.Office.kindOf(path)) {
					actions.push({
						label: t('agent-action-open'),
						primary: true,
						run: () => (path == this.file
							? this.reload()
							: Ahafrog.Office.open({ file: path, collection: this.collection, window: this._window })),
					});
				}
				actions.push({ label: t('agent-action-reveal'), run: () => Zotero.File.reveal(path) });
				return actions;
			},
		});
	};

	/**
	 * Open or close the agent panel; on a deck it shares the side of the page
	 * with the slide proposals, so those close while it is open.
	 */
	OfficeInstance.prototype.toggleAgent = function (show) {
		let open = show === undefined ? !this.agent?.isOpen() : !!show;
		if (open) {
			this.proposals?.toggle?.(false);
		}
		this.agent?.toggle(open);
	};

	OfficeInstance.prototype._teardown = function () {
		this.agent?.destroy();
		this._unsubscribe?.();
		this._unwatchReview?.();
		this._ribbon?.destroy();
		// Keep listening briefly: the host's pagehide flush arrives after close
		let win = this._iframe?.contentWindow;
		let handler = this._onMessage;
		this._window.setTimeout(() => {
			try {
				win?.removeEventListener('message', handler);
			}
			catch (e) {
				// The iframe's window is already gone, and its listeners with it
			}
		}, 2000);
	};
};
