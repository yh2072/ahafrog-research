/*
	***** BEGIN LICENSE BLOCK *****

	Copyright © 2026 AhaFrog
	https://www.ahafrog.com

	This file is part of AhaFrog Research.

	***** END LICENSE BLOCK *****
*/

/**
 * The one list of what a project can hold and what it can start.
 *
 * It replaced nine hand-kept tables that had drifted apart: Find papers was
 * matcha in the item pane and sky on the Workbench, Code matcha in one and
 * lavender in the other, and Design was called 学术设计 in one place and 设计
 * one pane over. Everything that offers a way into a project now reads this.
 *
 * -- RECONSTRUCTED 2026-11-23 ------------------------------------------
 * The original was deleted and had no copy in git, in the packaged app or
 * anywhere else. It is rebuilt here from the sources that survived, not from
 * memory, and each field below says which one it came from:
 *
 *   ids, order, hues, icons, folders  homeView.js's CREATE and KINDS tables
 *   actions                           projects.js runAction's own switch
 *   which files are a work            projectWorks.js's WORKS table
 *   the colour rule                   itemMessagePane.js: "No hue is
 *                                     deliberate for a button that makes no
 *                                     work of its own"
 *   the folder-shaped kind (latex)    worksRegistryTest.js
 *   label / newLabel                  .ftl keys checked to resolve
 *
 * Two things are therefore NOT guaranteed to match what was lost: the split
 * between kinds() and the plain entries, and whether studio claims files of
 * its own. Both are constrained by worksRegistryTest.js and nothing more.
 * ----------------------------------------------------------------------
 *
 * @namespace
 */
Zotero.Works = new function () {
	// A hue belongs to a kind of work. A button that starts something which
	// makes no work of its own -- a search, the browser, an agent run -- takes
	// no hue, which is what keeps the palette meaning one thing.
	const ENTRIES = [
		// Things you make. Studio's designs are works too, so it sits with
		// them rather than after the literature tools.
		{ id: 'notes', entry: 'note', action: 'note', hue: 'pink', icon: 'pen',
			folder: 'notes', label: 'home-shelf-notes', newLabel: 'home-create-note' },
		{ id: 'office', entry: 'doc', action: 'doc', hue: 'sky', icon: 'report',
			folder: 'office', label: 'home-shelf-office', newLabel: 'home-create-doc',
			files: name => /\.(docx|xlsx|pptx)$/i.test(name) && !name.startsWith('~$'),
			openFile: (file, collection, win) =>
				Zotero.Office.open({ file, collection, window: win }) },
		{ id: 'canvas', entry: 'canvas', action: 'canvas', hue: 'tangerine', icon: 'shapes',
			folder: 'canvas', label: 'home-shelf-canvas', newLabel: 'home-create-canvas',
			files: name => /\.afcanvas$/i.test(name),
			openFile: (file, collection, win) =>
				Zotero.Canvas.open({ file, collection, window: win }) },
		{ id: 'draw', entry: 'draw', action: 'draw', hue: 'lavender', icon: 'brush',
			folder: 'draw', label: 'home-shelf-draw', newLabel: 'home-create-draw',
			files: name => /\.svg$/i.test(name),
			openFile: (file, collection, win) =>
				Zotero.Draw.open({ file, collection, window: win }) },
		// A paper is a folder, not a file: everything under latex/<Paper>/ is
		// that one work, and the item points at the file a person opens
		{ id: 'latex', entry: 'latex', action: 'latex', hue: 'matcha', icon: 'tex',
			folder: 'latex', label: 'home-shelf-latex', newLabel: 'home-create-latex',
			dir: true,
			representative: name => /\.tex$/i.test(name),
			// Which .tex is the paper is the paper's own answer, kept in its
			// settings by createPaper and read here the way LaTeX.list reads it.
			// The predicate above is the fallback, for a folder that has no
			// settings yet -- a paper copied in by hand
			representativeIn: async (dir) => {
				let { main } = await Zotero.LaTeX.loadSettings(dir);
				let path = PathUtils.join(dir, main);
				return await IOUtils.exists(path) ? path : null;
			},
			// open() takes the paper's folder, not a file inside it: everything
			// under latex/<Paper>/ is the one work, and that is what opens
			openFile: (file, collection, win) =>
				Zotero.LaTeX.open({ dir: PathUtils.parent(file), collection, window: win }) },
		{ id: 'studio', entry: 'studio', action: 'studio', hue: 'butter', icon: 'sparkle',
			folder: 'studio', label: 'home-shelf-studio', newLabel: 'home-create-studio' },
		// Getting at the literature: no hue, by the rule above
		{ id: 'find-papers', action: 'find-papers', icon: 'search',
			label: 'paper-search-action', newLabel: 'paper-search-action',
			when: () => !!Zotero.PaperSearch?.Dialog },
		{ id: 'browser', action: 'browser', icon: 'globe',
			label: 'web-browser-action', newLabel: 'web-browser-action',
			when: () => !!Zotero.WebBrowser },
		{ id: 'paper-agents', action: 'paper-agents', icon: 'agent',
			label: 'project-panel-paper-agents', newLabel: 'project-panel-paper-agents',
			when: () => !!Zotero.PaperAgents?.UI },
		// A coding project is a folder of its own, opened by the shell rather
		// than by one of our editors, so it is an entry with a folder but not
		// a kind of work the library lists file by file
		{ id: 'code', entry: 'code', action: 'coding', hue: 'lavender', icon: 'code',
			folder: 'code', label: 'home-shelf-code', newLabel: 'home-create-code' }];

	/**
	 * Every way into a project, in the order they are offered.
	 *
	 * @return {Object[]}
	 */
	this.entries = function () {
		return ENTRIES.filter(e => !e.when || e.when());
	};

	/**
	 * The kinds of work a project holds -- the ones with a folder and an
	 * editor of their own. These are what the works grid lists and filters,
	 * and what the colour rule applies to.
	 *
	 * @return {Object[]}
	 */
	this.kinds = function () {
		return this.entries().filter(e => e.folder && (e.files || e.dir || e.id == 'notes' || e.id == 'studio'));
	};

	/**
	 * @param {String} id
	 * @return {Object|undefined}
	 */
	this.get = function (id) {
		return ENTRIES.find(e => e.id == id || e.entry == id);
	};

	/** Kinds whose work is a single file. */
	this.fileKinds = function () {
		return this.entries().filter(e => e.files && !e.dir);
	};

	/** Kinds whose work is a folder, represented by one file inside it. */
	this.dirKinds = function () {
		return this.entries().filter(e => e.dir);
	};

	/**
	 * Which kind of work a file in a project folder is, if any.
	 *
	 * @param {String} folder - the folder's name, e.g. 'office'
	 * @param {String} name - the file's name
	 * @return {String|null} the kind's id
	 */
	this.kindOfFile = function (folder, name) {
		let kind = ENTRIES.find(e => e.folder == folder && e.files);
		return kind && kind.files(name) ? kind.id : null;
	};

	/**
	 * Which kind of work a path inside a project is part of.
	 *
	 * For a folder-shaped kind this answers for everything under one work's
	 * folder, including its build output: a paper's main.pdf is the paper,
	 * not a second work. A loose file straight in latex/ is not a paper at
	 * all, because nothing says which work it would be.
	 *
	 * @param {String} root - the project's folder
	 * @param {String} path - a path inside it
	 * @return {String|null}
	 */
	this.kindOfPath = function (root, path) {
		let rel = relative(root, path);
		if (!rel || rel.length < 2) {
			return null;
		}
		let [folder, ...rest] = rel;
		let kind = ENTRIES.find(e => e.folder == folder);
		if (!kind) {
			return null;
		}
		if (kind.dir) {
			// root/latex/<Paper>/... -- one level down at least
			return rest.length > 1 ? kind.id : null;
		}
		if (kind.files) {
			return rest.length == 1 && kind.files(rest[0]) ? kind.id : null;
		}
		return rest.length ? kind.id : null;
	};

	/**
	 * The folder that holds one work, for a folder-shaped kind.
	 *
	 * @param {String} root - the project's folder
	 * @param {String} path - a path inside one of its works
	 * @return {String|null}
	 */
	this.workDirOf = function (root, path) {
		let rel = relative(root, path);
		if (!rel || rel.length < 2) {
			return null;
		}
		let kind = ENTRIES.find(e => e.folder == rel[0]);
		if (!kind?.dir) {
			return null;
		}
		return PathUtils.join(root, rel[0], rel[1]);
	};

	/** A path inside the project, as its parts, or null when it is outside. */
	function relative(root, path) {
		if (!root || !path) {
			return null;
		}
		let a = PathUtils.split(root);
		let b = PathUtils.split(path);
		if (b.length <= a.length) {
			return null;
		}
		for (let i = 0; i < a.length; i++) {
			if (a[i] !== b[i]) {
				return null;
			}
		}
		return b.slice(a.length);
	}
}();
