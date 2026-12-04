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
 * LaTeX papers in a project: an Overleaf-like surface (editor, PDF preview,
 * log) hosted at resource://zotero/latex/ (built from features/produce/latex/),
 * compiled with the local TeX installation.
 *
 * A paper is a folder <project>/latex/<name>/ holding main.tex, refs.bib (made
 * from the project's collection), figures and build/ (latexmk's output). The
 * folder is the paper: it compiles the same from a terminal or Overleaf.
 *
 * AI never writes to a file. It returns proposals; the host shows them as
 * hunks the user accepts or rejects, and only accepted text reaches the
 * editor -- and through the editor's normal save, the file.
 *
 * @namespace
 */
Ahafrog.LaTeX = new function () {
	const HOST = 'resource://zotero/latex/';
	const SETTINGS_FILE = '.ahafrog-latex.json';
	const HISTORY_DIR = '.ahafrog';
	const BIBTEX_TRANSLATOR = '9cb70025-a888-4a29-a210-93ec52da40d4';
	const COMPILE_TIMEOUT = 180000;
	const FETCH_TIMEOUT = 60000;
	let ENGINES = { pdflatex: '-pdf', xelatex: '-xelatex', lualatex: '-lualatex' };
	// Files the editor opens as text; anything else is shown or revealed
	let TEXT_EXT = /\.(tex|bib|cls|sty|bst|bbx|cbx|txt|md|cfg|def|ltx|latexmkrc)$/i;
	// Classes that are LaTeX itself, not a TeX Live package: every
	// installation has them, so there is nothing to look up. This is what
	// makes the conference templates work -- a venue style is a package over
	// \documentclass{article}, and article is right here
	let BASE_CLASSES = new Set(['article', 'report', 'book', 'letter', 'proc', 'slides']);
	// A style, class or bibliography-style file: what a venue publishes and
	// what the user may bring in from a copy they already have
	let STYLE_EXT = /\.(sty|cls|bst|bbx|cbx|clo|def|ldf|tex)$/i;
	// What a venue zip is for. Not .tex: its example paper is usually
	// main.tex, and would land on top of the user's
	let ZIP_STYLES = ['*.sty', '*.cls', '*.bst', '*.bbx', '*.cbx', '*.clo', '*.def', '*.ldf'];
	// An archive is unpacked into a paper folder; these never are. latexmkrc
	// is Perl that latexmk runs, so someone else's zip could run anything
	const NEVER_IMPORT = /^(\.?latexmkrc|\..*)$/i;
	const IMPORT_MAX_FILES = 5000;
	const IMPORT_MAX_BYTES = 500 * 1024 * 1024;

	let instances = new Map();
	let nextID = 1;
	let _tex;
	let _templates;
	let _classCache = new Map();

	// -- TeX on this machine ---------------------------------------------

	/**
	 * Where TeX lives. The app is launched from the Dock, so PATH is the
	 * login-less default and never has /Library/TeX/texbin in it: look in the
	 * places TeX Live and MacTeX install to first, then PATH.
	 *
	 * @param {Object} [options]
	 * @param {Boolean} [options.refresh] - look again (after an install)
	 * @return {Promise<Object|null>} { dir, latexmk, pdflatex, xelatex, lualatex,
	 *     kpsewhich, synctex } -- missing tools are null -- or null with no TeX
	 */
	this.findTeX = async function ({ refresh = false } = {}) {
		if (_tex !== undefined && !refresh) {
			return _tex;
		}
		let dirs = ['/Library/TeX/texbin'];
		for (let root of ['/usr/local/texlive', '/opt/texlive']) {
			try {
				let years = (await IOUtils.getChildren(root))
					.filter(p => /\/\d{4}$/.test(p))
					.sort()
					.reverse();
				for (let year of years) {
					for (let arch of await IOUtils.getChildren(PathUtils.join(year, 'bin'))) {
						dirs.push(arch);
					}
				}
			}
			catch (e) {
				// Not installed there
			}
		}
		dirs.push('/opt/homebrew/bin', '/usr/local/bin', '/usr/bin');
		let path = Services.env.get('PATH');
		if (path) {
			dirs.push(...path.split(Zotero.isWin ? ';' : ':'));
		}
		let exe = Zotero.isWin ? '.exe' : '';
		for (let dir of [...new Set(dirs.filter(Boolean))]) {
			try {
				if (!await IOUtils.exists(PathUtils.join(dir, 'latexmk' + exe))) {
					continue;
				}
			}
			catch (e) {
				continue;
			}
			let found = { dir };
			for (let tool of ['latexmk', 'pdflatex', 'xelatex', 'lualatex', 'kpsewhich', 'synctex', 'bibtex', 'biber']) {
				let p = PathUtils.join(dir, tool + exe);
				found[tool] = await IOUtils.exists(p) ? p : null;
			}
			if (found.pdflatex || found.xelatex || found.lualatex) {
				_tex = found;
				return _tex;
			}
		}
		// Not remembered: someone told "install MacTeX" installs it and
		// presses Compile again, without restarting the app
		_tex = undefined;
		_classCache.clear();
		return null;
	};

	function _env(tex) {
		let sep = Zotero.isWin ? ';' : ':';
		return {
			PATH: [tex.dir, Services.env.get('PATH'), '/usr/bin', '/bin'].filter(Boolean).join(sep),
			// One log line per message, so the parser never sees a wrapped path
			// eslint-disable-next-line camelcase -- TeX's own variable names
			max_print_line: '10000',
			// eslint-disable-next-line camelcase
			error_line: '254',
			// eslint-disable-next-line camelcase
			half_error_line: '238',
		};
	}

	/**
	 * Run a TeX tool to completion. stdout and stderr are drained in one loop
	 * (a full pipe would stall latexmk); a timer kills a run that hangs.
	 *
	 * @return {Promise<{ exitCode, output, timedOut }>}
	 */
	async function _run(tex, command, args, { cwd, timeout = COMPILE_TIMEOUT } = {}) {
		let { Subprocess } = ChromeUtils.importESModule('resource://gre/modules/Subprocess.sys.mjs');
		let proc = await Subprocess.call({
			command,
			arguments: args,
			workdir: cwd,
			environment: _env(tex),
			environmentAppend: true,
			stderr: 'stdout',
		});
		let timedOut = false;
		let timer = setTimeout(() => {
			timedOut = true;
			try {
				proc.kill();
			}
			catch (e) {
				// Already gone
			}
		}, timeout);
		let output = '';
		let chunk;
		try {
			while ((chunk = await proc.stdout.readString())) {
				output += chunk;
			}
		}
		catch (e) {
			// Pipe closed by kill()
		}
		let { exitCode } = await proc.wait();
		clearTimeout(timer);
		return { exitCode, output, timedOut };
	}

	/**
	 * Which of these LaTeX classes the installation has.
	 *
	 * @param {String[]} names - without .cls
	 * @return {Promise<Set<String>>}
	 */
	this.availableClasses = async function (names) {
		let tex = await this.findTeX();
		let todo = names.filter(n => !_classCache.has(n));
		if (todo.length && tex?.kpsewhich) {
			let { output } = await _run(tex, tex.kpsewhich, todo.map(n => n + '.cls'), { timeout: 30000 });
			let found = new Set(output.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
				.map(l => l.split(/[\/\\]/).pop().replace(/\.cls$/, '')));
			for (let n of todo) {
				_classCache.set(n, found.has(n));
			}
		}
		return new Set(names.filter(n => _classCache.get(n)));
	};

	// -- Templates -------------------------------------------------------

	/**
	 * The file names a template brings along itself: shipped beside its
	 * main.tex (`bundled`) or named in what it fetches from the venue
	 * (`fetch.provides`). Neither is looked up in the installation.
	 *
	 * @return {String[]}
	 */
	function _carries(t) {
		return [...(t.bundled || []), ...(t.fetch?.provides || [])];
	}

	/**
	 * What a template needs the installation to have: its class, unless that
	 * class is LaTeX's own or the template carries it. A template that brings
	 * its class is never hidden -- not even where kpsewhich is missing and
	 * nothing at all can be looked up.
	 *
	 * @param {Object} t - a template entry
	 * @return {String|null} the class to look up, or null for nothing to check
	 */
	this.classNeeded = function (t) {
		if (BASE_CLASSES.has(t.cls)) {
			return null;
		}
		let cls = (t.cls + '.cls').toLowerCase();
		if (_carries(t).some(name => name.toLowerCase() == cls)) {
			return null;
		}
		return t.cls;
	};

	/**
	 * The template catalogue, each LaTeX entry marked with whether this
	 * machine can set it. Unavailable ones are kept (the gallery says how many
	 * it hid) but never offered.
	 *
	 * @return {Promise<{ latex: Object[], word: Object[], shared: String[] }>}
	 */
	this.templates = async function () {
		if (!_templates) {
			_templates = JSON.parse(await Zotero.File.getResourceAsync(HOST + 'templates/index.json'));
		}
		let available = await this.availableClasses(
			[...new Set(_templates.latex.map(t => this.classNeeded(t)).filter(Boolean))]);
		return {
			shared: _templates.shared,
			latex: _templates.latex.map((t) => {
				let needs = this.classNeeded(t);
				return { ...t, available: !needs || available.has(needs) };
			}),
			word: _templates.word,
		};
	};

	// -- Style files the venue publishes ---------------------------------

	/**
	 * A venue style file is not ours to ship. All four of the conferences this
	 * user submits to publish theirs with no licence of any kind: NeurIPS's
	 * neurips_2025.sty carries only its authors' names, ICML's icml2026.sty
	 * only the copyright line it typesets into the paper, and neither
	 * ICLR/Master-Template nor acl-org/acl-style-files has a LICENSE file
	 * (acl.sty is not on CTAN either). So the repository carries none of them.
	 *
	 * A conference template instead says where the venue publishes them. The
	 * files are either fetched into the paper folder on the user's say-so --
	 * the same download they would do by hand, minus the unzipping -- or
	 * picked from a copy they already have. TeX looks in the paper folder
	 * first, so a .sty sitting beside main.tex is the one latexmk uses, with
	 * nothing installed into a texmf tree.
	 *
	 * Sources are listed newest first and the first that answers wins, so a
	 * template follows the venue into next year's style file on its own; the
	 * preamble is then pointed at the file that actually arrived.
	 */

	function _globToRE(glob) {
		return new RegExp('^' + glob.replace(/[.+^${}()|[\]\\?]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
	}

	function _styleName(path) {
		return PathUtils.filename(path).replace(/\s+/g, '-');
	}

	// PathUtils only reads local paths: handed a URL it throws
	// NS_ERROR_FILE_UNRECOGNIZED_PATH, which is how every template that
	// lists its files one by one failed to download
	function _styleNameFromURL(url) {
		let last = url.split(/[?#]/)[0].split('/').pop();
		return decodeURIComponent(last).replace(/\s+/g, '-');
	}

	/**
	 * The files of a zip, as [{ parts, size, read() }].
	 *
	 * Bytes are read and written by us rather than through extract(), which
	 * on Unix recreates the symlinks an archive records -- a way to write
	 * outside the folder it was unpacked into. Entries that would leave it,
	 * and the Finder's metadata, are not listed at all.
	 */
	function _openZip(zipPath) {
		let reader = Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
		reader.open(Zotero.File.pathToFile(zipPath));
		let files = [];
		let names = reader.findEntries('*');
		while (names.hasMore()) {
			let entry = names.getNext();
			if (entry.endsWith('/')) {
				continue;
			}
			let parts = entry.split(/[\/\\]/).filter(Boolean);
			if (!parts.length || parts.some(x => x == '..' || x == '.' || x.includes(':'))
					|| parts[0] == '__MACOSX') {
				continue;
			}
			let size = reader.getEntry(entry).realSize;
			files.push({ parts, size, read: () => _readZipEntry(reader, entry, size) });
		}
		return { files, close: () => reader.close() };
	}

	function _readZipEntry(reader, entry, size) {
		let stream = Cc['@mozilla.org/binaryinputstream;1'].createInstance(Ci.nsIBinaryInputStream);
		stream.setInputStream(reader.getInputStream(entry));
		let out = new Uint8Array(size);
		let buffer = new ArrayBuffer(65536);
		let at = 0;
		try {
			while (at < size) {
				let n = stream.readArrayBuffer(Math.min(buffer.byteLength, size - at), buffer);
				if (!n) {
					break;
				}
				out.set(new Uint8Array(buffer, 0, n), at);
				at += n;
			}
		}
		finally {
			stream.close();
		}
		return out.subarray(0, at);
	}

	/**
	 * Pull the style files out of an archive, flattened into `dir` (the
	 * venues wrap theirs in a folder; latexmk wants them beside main.tex). An
	 * entry is taken when its name matches one of `take`.
	 *
	 * @return {String[]} the names written
	 */
	async function _unzipStyles(zipPath, dir, take) {
		let patterns = take.map(_globToRE);
		let zip = _openZip(zipPath);
		let written = [];
		try {
			for (let file of zip.files) {
				let name = file.parts[file.parts.length - 1];
				if (name.startsWith('.') || !patterns.some(re => re.test(name))) {
					continue;
				}
				await IOUtils.write(PathUtils.join(dir, name), file.read());
				written.push(name);
			}
		}
		finally {
			zip.close();
		}
		return written;
	}

	/**
	 * Fetch a template's style files into a paper folder.
	 *
	 * @param {Object} spec - the template's `fetch`
	 * @param {String} dir - the paper folder
	 * @return {Promise<{ names: String[], from: String }>}
	 * @throws if no source answered
	 */
	this.fetchStyles = async function (spec, dir) {
		let tmpDir = PathUtils.join(PathUtils.tempDir, 'ahafrog-latex-sty-' + Zotero.Utilities.randomString(8));
		await IOUtils.makeDirectory(tmpDir, { createAncestors: true });
		let last;
		try {
			for (let source of spec.sources) {
				try {
					if (source.zip) {
						let zip = PathUtils.join(tmpDir, 'styles.zip');
						await Zotero.HTTP.download(source.zip, zip, { timeout: FETCH_TIMEOUT });
						let names = await _unzipStyles(zip, dir, spec.take || ['*.sty', '*.bst']);
						if (!names.length) {
							throw new Error('no style file in ' + source.zip);
						}
						return { names, from: source.zip };
					}
					let names = [];
					for (let url of source.files) {
						let name = _styleNameFromURL(url);
						await Zotero.HTTP.download(url, PathUtils.join(dir, name), { timeout: FETCH_TIMEOUT });
						names.push(name);
					}
					return { names, from: source.files[0] };
				}
				catch (e) {
					// Not published yet (next year's files), or offline: try
					// the source below before giving up
					Zotero.debug('LaTeX: style source failed -- ' + e);
					last = e;
				}
			}
		}
		finally {
			IOUtils.remove(tmpDir, { recursive: true }).catch(() => {});
		}
		throw last || new Error('LaTeX: no style source for this template');
	};

	/**
	 * Copy style files the user already has into a paper folder.
	 *
	 * @param {String} dir - the paper folder
	 * @param {String[]} paths - absolute paths: style files, or the zip the
	 *     venue hands them out in
	 * @param {Object} [options]
	 * @param {String[]} [options.take] - globs to take from a zip; every
	 *     style file by default, never its example .tex
	 * @return {Promise<String[]>} the names written
	 */
	this.copyStyles = async function (dir, paths, { take } = {}) {
		let names = [];
		for (let path of paths) {
			let name = _styleName(path);
			if (/\.zip$/i.test(name)) {
				let got = await _unzipStyles(path, dir, take || ZIP_STYLES);
				if (!got.length) {
					throw new Error(Zotero.ftl.formatValueSync('latex-style-none-in-zip', { name }));
				}
				names.push(...got);
				continue;
			}
			if (!STYLE_EXT.test(name)) {
				throw new Error(Zotero.ftl.formatValueSync('latex-style-wrong-kind', { name }));
			}
			await IOUtils.copy(path, PathUtils.join(dir, name));
			names.push(name);
		}
		return names;
	};

	function _loadedPackages(preamble) {
		let out = [];
		let re = /\\(?:usepackage|RequirePackage)(?:\[[^\]]*\])?\{([^}]*)\}/g;
		let m;
		while ((m = re.exec(preamble))) {
			if (!_inComment(preamble, m.index)) {
				out.push(...m[1].split(',').map(p => p.trim()));
			}
		}
		return out;
	}

	/**
	 * Is this position inside a TeX comment? A % runs to the end of the line,
	 * so an example or an alternative the template left commented out is text,
	 * not something to repoint.
	 */
	function _inComment(text, index) {
		let line = text.slice(text.lastIndexOf('\n', index) + 1, index);
		return /(?:^|[^\\])%/.test(line);
	}

	/**
	 * The first match of `re` that is not commented out.
	 */
	function _firstLive(text, re, accept) {
		let all = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
		let m;
		while ((m = all.exec(text))) {
			if (!_inComment(text, m.index) && (!accept || accept(m))) {
				return m;
			}
		}
		return null;
	}

	function _splice(text, m, replacement) {
		return text.slice(0, m.index) + replacement + text.slice(m.index + m[0].length);
	}

	/**
	 * Point a paper's preamble at the style files now sitting beside it.
	 *
	 * A style file is either a class (\documentclass), a package
	 * (\usepackage) or a bibliography style (\bibliographystyle). `family` is
	 * the venue's own naming, e.g. "neurips_*": a \usepackage of another year
	 * of the same family is rewritten rather than joined, so a paper fetched
	 * in 2027 does not keep a 2025 \usepackage beside a 2027 .sty. Only the
	 * preamble is touched, and a file already named there is left alone.
	 *
	 * With a `family`, only the venue's own files are looked at: a venue
	 * bundle also ships its supporting packages (ICLR sends natbib and
	 * fancyhdr along), and those are loaded by the style file, not by the
	 * paper. Without one -- the user's own pick -- every file is taken as
	 * meant for the preamble, which is why they chose it.
	 *
	 * @param {String} text - main.tex
	 * @param {String[]} names - file names now beside it
	 * @param {String} [family] - glob the venue names its style files by
	 * @return {{ text: String, changed: String[] }}
	 */
	this.adaptPreamble = function (text, names, family) {
		let split = text.indexOf('\\begin{document}');
		let pre = split < 0 ? text : text.slice(0, split);
		let rest = split < 0 ? '' : text.slice(split);
		let fam = family ? _globToRE(family) : null;
		let changed = [];
		for (let name of names) {
			let stem = name.replace(/\.[^.]+$/, '');
			if (fam && !fam.test(stem)) {
				continue;
			}
			let ext = (name.match(/\.([^.]+)$/) || ['', ''])[1].toLowerCase();
			if (ext == 'cls') {
				let m = _firstLive(pre, /\\documentclass(\[[^\]]*\])?\{([^}]*)\}/);
				if (m && m[2] != stem) {
					pre = _splice(pre, m, '\\documentclass' + (m[1] || '') + '{' + stem + '}');
					changed.push(name);
				}
			}
			else if (ext == 'sty') {
				if (_loadedPackages(pre).includes(stem)) {
					continue;
				}
				// A \usepackage of the same venue from another year is
				// rewritten rather than joined: a 2027 style file beside a
				// 2025 \usepackage would set last year's layout
				let m = fam && _firstLive(pre, /\\(usepackage|RequirePackage)(\[[^\]]*\])?\{([^}]*)\}/,
					mm => mm[3].split(',').some(p => fam.test(p.trim())));
				if (m) {
					let parts = m[3].split(',').map(p => p.trim());
					parts[parts.findIndex(p => fam.test(p))] = stem;
					pre = _splice(pre, m, '\\' + m[1] + (m[2] || '') + '{' + parts.join(',') + '}');
				}
				else {
					// After the \documentclass line, the only place a package
					// can go
					let cls = _firstLive(pre, /\\documentclass(?:\[[^\]]*\])?\{[^}]*\}[^\n]*\n?/);
					let line = '\\usepackage{' + stem + '}\n';
					pre = cls ? _splice(pre, cls, cls[0] + line) : line + pre;
				}
				changed.push(name);
			}
			else if (ext == 'bst') {
				let bib = /\\bibliographystyle\{([^}]*)\}/;
				let inPreamble = true;
				let m = _firstLive(pre, bib);
				if (!m) {
					inPreamble = false;
					m = _firstLive(rest, bib);
				}
				// No \bibliographystyle at all means biblatex, which takes its
				// style as a package option: nothing here to repoint
				if (m && m[1] != stem && (!fam || fam.test(m[1]))) {
					let swapped = '\\bibliographystyle{' + stem + '}';
					if (inPreamble) {
						pre = _splice(pre, m, swapped);
					}
					else {
						rest = _splice(rest, m, swapped);
					}
					changed.push(name);
				}
			}
		}
		return { text: pre + rest, changed };
	};

	async function _resourceBytes(url) {
		let response = await fetch(url);
		if (!response.ok) {
			throw new Error('LaTeX: missing ' + url);
		}
		return new Uint8Array(await response.arrayBuffer());
	}

	function _stem(title, fallback) {
		return String(title || '')
			.replace(/[\/\\:*?"<>|]/g, '-')
			.replace(/^\.+/, '')
			.replace(/[\s.]+$/, '')
			.slice(0, 80)
			.trim() || fallback;
	}

	/**
	 * Make a paper folder from a template, without opening it.
	 *
	 * A template that needs a style file the venue publishes gets it here, so
	 * that the folder is complete before the first compile: either downloaded
	 * from the venue (`styles: 'fetch'`) or copied from the user's own files
	 * (`styles: [paths]`). The preamble is then pointed at what arrived.
	 *
	 * @param {Zotero.Collection} collection
	 * @param {String} templateID
	 * @param {String} [title]
	 * @param {Object} [options]
	 * @param {'fetch'|String[]} [options.styles] - download the venue's style
	 *     files, or copy these paths in
	 * @return {Promise<String>} the new folder; never an existing one
	 */
	this.createProject = async function (collection, templateID, title, { styles } = {}) {
		let { latex, shared } = await this.templates();
		let template = latex.find(t => t.id == templateID);
		if (!template) {
			throw new Error('LaTeX: unknown template ' + templateID);
		}
		let root = await Ahafrog.Projects.folderForKind(collection, 'latex');
		await IOUtils.makeDirectory(root, { ignoreExisting: true });
		let stem = _stem(title, 'Paper');
		let dir = PathUtils.join(root, stem);
		let n = 2;
		while (await IOUtils.exists(dir)) {
			dir = PathUtils.join(root, `${stem} ${n++}`);
		}
		await IOUtils.makeDirectory(PathUtils.join(dir, 'figures'), { createAncestors: true });
		await IOUtils.write(PathUtils.join(dir, 'main.tex'),
			await _resourceBytes(`${HOST}templates/${template.id}/main.tex`));
		for (let rel of shared) {
			await IOUtils.write(PathUtils.join(dir, ...rel.split('/')),
				await _resourceBytes(`${HOST}templates/_shared/${rel}`));
		}
		// Style and class files the template ships with -- only ever ones we
		// are allowed to redistribute
		for (let name of template.bundled || []) {
			await IOUtils.write(PathUtils.join(dir, _styleName(name)),
				await _resourceBytes(`${HOST}templates/${template.id}/${name}`));
		}
		let added = [];
		let fetchedFrom = null;
		try {
			if (styles == 'fetch') {
				if (!template.fetch) {
					throw new Error('LaTeX: ' + template.id + ' publishes no style files to fetch');
				}
				let got = await this.fetchStyles(template.fetch, dir);
				added = got.names;
				fetchedFrom = got.from;
			}
			else if (styles?.length) {
				added = await this.copyStyles(dir, styles, { take: template.fetch?.take });
			}
		}
		catch (e) {
			// A paper without the venue's style file would not compile, and a
			// half-made folder in the project is worse than none: take it back
			// out and let the gallery say why, so the user can try their own
			// copy instead
			await IOUtils.remove(dir, { recursive: true, ignoreAbsent: true });
			throw new Error(Zotero.ftl.formatValueSync('latex-style-fetch-failed',
				{ venue: template.fetch?.venue || template.publisher }) + ' ' + (e.message || e));
		}
		if (added.length) {
			let mainPath = PathUtils.join(dir, 'main.tex');
			let { text } = this.adaptPreamble(
				await IOUtils.readUTF8(mainPath), added, template.fetch?.family);
			await IOUtils.writeUTF8(mainPath, text);
		}
		await this.writeBib(collection, dir);
		await this.saveSettings(dir, {
			template: template.id,
			engine: template.engine,
			main: 'main.tex',
			autoCompile: true,
			...(added.length ? { styles: added } : {}),
			...(fetchedFrom ? { stylesFrom: fetchedFrom } : {}),
		});
		return dir;
	};

	// -- Uploading --------------------------------------------------------

	/**
	 * Bring files the user picked into a paper folder; a zip is unpacked,
	 * keeping its folders. Nothing already there is overwritten: a different
	 * file of the same name goes in beside it.
	 *
	 * @param {String} dir - the paper folder
	 * @param {String[]} paths - absolute paths
	 * @param {Object} [options]
	 * @param {Boolean} [options.unwrap] - drop a zip's single wrapping folder
	 *     whatever it is called; otherwise only one named after the zip
	 * @return {Promise<{ written: String[], renamed: String[], skipped: String[] }>}
	 *     relative paths
	 */
	this.importFiles = async function (dir, paths, { unwrap = false } = {}) {
		let out = { written: [], renamed: [], skipped: [] };
		let zips = [];
		try {
			let incoming = [];
			for (let path of paths) {
				let name = PathUtils.filename(path);
				if (!/\.zip$/i.test(name)) {
					let { size } = await IOUtils.stat(path);
					incoming.push({ parts: [name], size, read: () => IOUtils.read(path) });
					continue;
				}
				let zip = _openZip(path);
				zips.push(zip);
				let files = zip.files;
				let top = files[0]?.parts[0];
				if (files.length && files.every(f => f.parts.length > 1 && f.parts[0] == top)
						&& (unwrap || top == name.replace(/\.zip$/i, ''))) {
					files = files.map(f => ({ ...f, parts: f.parts.slice(1) }));
				}
				incoming.push(...files);
			}
			// Checked before the first write, so a refusal leaves nothing behind
			if (incoming.length > IMPORT_MAX_FILES
					|| incoming.reduce((sum, f) => sum + f.size, 0) > IMPORT_MAX_BYTES) {
				throw new Error(Zotero.ftl.formatValueSync('latex-upload-too-big'));
			}
			for (let file of incoming) {
				let rel = file.parts.join('/');
				// build/ is where our own compile writes
				if (file.parts.some(x => NEVER_IMPORT.test(x)) || file.parts[0] == 'build') {
					out.skipped.push(rel);
					continue;
				}
				let bytes = await file.read();
				let target = _resolve(dir, rel);
				let parent = PathUtils.parent(target);
				await IOUtils.makeDirectory(parent, { createAncestors: true, ignoreExisting: true });
				let name = file.parts[file.parts.length - 1];
				let n = 2;
				let same = false;
				while (await IOUtils.exists(target)) {
					let old = await IOUtils.read(target).catch(() => null);
					if (old && old.length == bytes.length && old.every((b, i) => b === bytes[i])) {
						same = true;
						break;
					}
					target = PathUtils.join(parent, /\.[^.]+$/.test(name)
						? name.replace(/(\.[^.]+)$/, `-${n++}$1`) : `${name}-${n++}`);
				}
				if (same) {
					continue;
				}
				await IOUtils.write(target, bytes);
				let written = [...file.parts.slice(0, -1), PathUtils.filename(target)].join('/');
				out.written.push(written);
				if (written != rel) {
					out.renamed.push(written);
				}
			}
		}
		finally {
			zips.forEach(zip => zip.close());
		}
		return out;
	};

	/**
	 * The .tex a compile should start from: one at the top of the folder that
	 * declares a document class, main.tex first.
	 *
	 * @return {Promise<{ main: String, engine: String }|null>}
	 */
	this.findMain = async function (dir) {
		let names = (await IOUtils.getChildren(dir))
			.map(path => PathUtils.filename(path))
			.filter(name => /\.tex$/i.test(name))
			.sort((a, b) => (b == 'main.tex') - (a == 'main.tex') || a.localeCompare(b));
		for (let name of names) {
			let text = await _readLenient(PathUtils.join(dir, name));
			if (!_firstLive(text, /\\documentclass/)) {
				continue;
			}
			let engine = 'pdflatex';
			if (_firstLive(text, /\\usepackage(\[[^\]]*\])?\{[^}]*\b(luacode|luatexja)\b/)) {
				engine = 'lualatex';
			}
			// Chinese templates and system fonts do not build under pdfLaTeX
			else if (_firstLive(text, /\\documentclass(\[[^\]]*\])?\{ctex\w*\}/)
					|| _firstLive(text, /\\usepackage(\[[^\]]*\])?\{[^}]*\b(ctex|xeCJK|fontspec)\b/)) {
				engine = 'xelatex';
			}
			return { main: name, engine };
		}
		return null;
	};

	/**
	 * A new paper out of an existing project: its zip, or its files.
	 *
	 * @return {Promise<{ dir: String, skipped: String[] }>} the new folder;
	 *     never an existing one
	 * @throws if there is no document to compile, leaving no folder
	 */
	this.createFromUpload = async function (collection, paths, title) {
		let root = await Ahafrog.Projects.folderForKind(collection, 'latex');
		await IOUtils.makeDirectory(root, { ignoreExisting: true });
		let first = paths.find(path => /\.zip$/i.test(path)) || paths[0];
		let stem = _stem(title || PathUtils.filename(first).replace(/\.[^.]+$/, ''), 'Paper');
		let dir = PathUtils.join(root, stem);
		let n = 2;
		while (await IOUtils.exists(dir)) {
			dir = PathUtils.join(root, `${stem} ${n++}`);
		}
		await IOUtils.makeDirectory(dir, { createAncestors: true });
		try {
			let { skipped } = await this.importFiles(dir, paths, { unwrap: true });
			let found = await this.findMain(dir);
			if (!found) {
				throw new Error(Zotero.ftl.formatValueSync('latex-upload-no-tex'));
			}
			await this.writeBib(collection, dir);
			await this.saveSettings(dir, { engine: found.engine, main: found.main, autoCompile: true });
			return { dir, skipped };
		}
		catch (e) {
			await IOUtils.remove(dir, { recursive: true, ignoreAbsent: true });
			throw e;
		}
	};

	/**
	 * A Word starter from the gallery, opened in the office suite. The .docx
	 * is generated at build time (features/produce/latex/scripts/gen-word.mjs).
	 */
	this.createWord = async function (collection, wordID, title, win) {
		let { word } = await this.templates();
		let template = word.find(t => t.id == wordID);
		if (!template) {
			throw new Error('LaTeX: unknown Word template ' + wordID);
		}
		let bytes = await _resourceBytes(`${HOST}templates/word/${template.id}.docx`);
		let tmpDir = PathUtils.join(PathUtils.tempDir, 'ahafrog-latex-word-' + Zotero.Utilities.randomString(6));
		await IOUtils.makeDirectory(tmpDir, { createAncestors: true });
		let tmp = PathUtils.join(tmpDir, _stem(title, template.publisher + ' ' + template.name) + '.docx');
		await IOUtils.write(tmp, bytes);
		try {
			return await Ahafrog.Office.importFile(collection, tmp, win);
		}
		finally {
			IOUtils.remove(tmpDir, { recursive: true }).catch(() => {});
		}
	};

	// -- Papers in a project ---------------------------------------------

	this.loadSettings = async function (dir) {
		let defaults = {
			engine: 'pdflatex',
			main: 'main.tex',
			autoCompile: true,
			// A failed compile asks the model for the fix on its own. On by
			// default: the first error is the one the person is stuck on, and
			// the proposal still waits to be read before anything is changed
			autoFix: true,
		};
		try {
			return { ...defaults, ...JSON.parse(await IOUtils.readUTF8(PathUtils.join(dir, SETTINGS_FILE))) };
		}
		catch (e) {
			return defaults;
		}
	};

	this.saveSettings = async function (dir, settings) {
		let merged = { ...await this.loadSettings(dir), ...settings };
		if (!ENGINES[merged.engine]) {
			merged.engine = 'pdflatex';
		}
		await IOUtils.writeUTF8(PathUtils.join(dir, SETTINGS_FILE), JSON.stringify(merged, null, '\t') + '\n');
		return merged;
	};

	/**
	 * @return {Promise<Object[]>} [{ path, title, modified }], newest first --
	 *     each a folder with a .tex file in it
	 */
	this.list = async function (collection) {
		let root = PathUtils.join(await Ahafrog.Projects.ensure(collection), 'latex');
		let out = [];
		let children = [];
		try {
			children = await IOUtils.getChildren(root);
		}
		catch (e) {
			return out;
		}
		for (let path of children) {
			let name = PathUtils.filename(path);
			if (name.startsWith('.')) {
				continue;
			}
			let info = await IOUtils.stat(path);
			if (info.type != 'directory') {
				continue;
			}
			let settings = await this.loadSettings(path);
			let main = PathUtils.join(path, settings.main);
			if (!await IOUtils.exists(main)) {
				continue;
			}
			let mainInfo = await IOUtils.stat(main);
			out.push({ path, title: name, modified: Math.max(info.lastModified, mainInfo.lastModified) });
		}
		return out.sort((a, b) => b.modified - a.modified);
	};

	/**
	 * The files of a paper, relative, with build output and our bookkeeping
	 * left out.
	 *
	 * @return {Promise<Object[]>} [{ path, dir, text }]
	 */
	this.tree = async function (dir) {
		let out = [];
		let walk = async (abs, rel, depth) => {
			let children = await IOUtils.getChildren(abs);
			for (let child of children.sort()) {
				let name = PathUtils.filename(child);
				if (name.startsWith('.') || (depth == 0 && name == 'build') || name.endsWith('.tmp')) {
					continue;
				}
				let r = rel ? rel + '/' + name : name;
				let info = await IOUtils.stat(child);
				if (info.type == 'directory') {
					out.push({ path: r, dir: true });
					if (depth < 4) {
						await walk(child, r, depth + 1);
					}
				}
				else {
					out.push({ path: r, dir: false, text: TEXT_EXT.test(name) });
				}
			}
		};
		await walk(dir, '', 0);
		return out;
	};

	/**
	 * A path the host gave us, inside the paper or nowhere.
	 */
	function _resolve(dir, rel) {
		let parts = String(rel || '').split(/[\/\\]/).filter(Boolean);
		if (!parts.length || parts.some(p => p == '..' || p == '.')) {
			throw new Error('LaTeX: bad path ' + rel);
		}
		return PathUtils.join(dir, ...parts);
	}
	this._resolve = _resolve;

	// -- Compiling -------------------------------------------------------

	/**
	 * Read a file TeX wrote. pdfTeX cuts its error context at a fixed byte
	 * width, often in the middle of a UTF-8 character, so readUTF8 would
	 * reject the whole log and every error in it.
	 */
	async function _readLenient(path) {
		return new TextDecoder('utf-8').decode(await IOUtils.read(path));
	}
	this._readLenient = _readLenient;

	/**
	 * What latexmk says went wrong, without the advice it prints after every
	 * failure ("Sometimes, the -f option can be used ...").
	 */
	// latexmk saying the PDF is current. Both wordings: it reports one or the
	// other depending on whether any target needed looking at.
	const UP_TO_DATE = /^Latexmk: (?:Nothing to do for|All targets? \(.*\) (?:are|is) up-to-date)/m;

	function _latexmkReason(output) {
		let lines = output.split(/\r?\n/);
		let advice = lines.findIndex(l => /^Latexmk: Sometimes, the -f option/.test(l));
		if (advice != -1) {
			lines = lines.slice(0, advice);
		}
		lines = lines.map(l => l.trimEnd()).filter(l => l.trim());
		let summary = lines.findIndex(l => /^Collected error summary/.test(l));
		if (summary != -1) {
			return lines.slice(summary + 1).map(l => l.trim()).join('\n');
		}
		return lines.slice(-6).join('\n');
	}
	this._latexmkReason = _latexmkReason;

	/**
	 * Compile a paper with latexmk. Output goes to <dir>/build.
	 *
	 * @param {String} dir
	 * @param {Object} [options]
	 * @param {String} [options.engine] - pdflatex|xelatex|lualatex; default from settings
	 * @param {Number} [options.timeout]
	 * @return {Promise<Object>} { ok, pdfPath, issues, log, output, timedOut, noTeX, ms }
	 */
	this.compile = async function (dir, { engine, timeout = COMPILE_TIMEOUT } = {}) {
		let tex = await this.findTeX();
		if (!tex) {
			return { ok: false, noTeX: true, issues: [], log: '', output: '' };
		}
		let settings = await this.loadSettings(dir);
		engine = engine || settings.engine;
		if (!tex[engine]) {
			engine = ['pdflatex', 'xelatex', 'lualatex'].find(e => tex[e]);
		}
		let main = settings.main;
		let stem = main.replace(/\.tex$/, '');
		let pdfPath = PathUtils.join(dir, 'build', stem + '.pdf');
		let started = Date.now();
		let before = await IOUtils.exists(pdfPath) ? (await IOUtils.stat(pdfPath)).lastModified : 0;
		let run = await _run(tex, tex.latexmk, [
			ENGINES[engine],
			'-interaction=nonstopmode',
			'-file-line-error',
			'-synctex=1',
			'-outdir=build',
			main,
		], { cwd: dir, timeout });
		let log = '';
		try {
			log = await _readLenient(PathUtils.join(dir, 'build', stem + '.log'));
		}
		catch (e) {
			// latexmk failed before TeX ran
		}
		let blg = '';
		try {
			blg = await _readLenient(PathUtils.join(dir, 'build', stem + '.blg'));
		}
		catch (e) {
			// No bibliography run
		}
		let issues = this.parseLog(log, { main });
		issues.push(...this.parseBlg(blg, stem));
		let built = await IOUtils.exists(pdfPath);
		let rebuilt = built
			&& (await IOUtils.stat(pdfPath)).lastModified >= Math.min(before + 1, started - 2000);
		// latexmk that found nothing to do left the PDF alone on purpose: it
		// is already current. Counting an untouched file as a failed build
		// turned every no-op compile into "Compile failed -- 1 Error" with
		// latexmk's own startup banner quoted as the error
		let fresh = rebuilt || (built && UP_TO_DATE.test(run.output));
		let ok = !run.timedOut && run.exitCode == 0 && fresh && !issues.some(i => i.type == 'error');
		if (!ok && !issues.some(i => i.type == 'error')) {
			// latexmk failed without TeX saying why (missing tool, bad option,
			// timeout): its own output is the only explanation there is
			let tail = _latexmkReason(run.output);
			issues.unshift({
				type: 'error',
				file: null,
				line: null,
				message: run.timedOut ? 'timeout' : (tail || 'latexmk exited with code ' + run.exitCode),
				timedOut: run.timedOut,
			});
		}
		for (let issue of issues) {
			let hint = this.explain(issue);
			if (hint) {
				issue.hint = Zotero.ftl.formatValueSync('latex-hint-' + hint.id, hint.args) || null;
			}
		}
		return {
			ok,
			engine,
			pdfPath: await IOUtils.exists(pdfPath) ? pdfPath : null,
			issues,
			log,
			output: run.output,
			timedOut: run.timedOut,
			ms: Date.now() - started,
		};
	};

	/**
	 * Errors and warnings from a TeX log written with -file-line-error and
	 * max_print_line=10000 (no wrapped lines).
	 *
	 * Errors carry their own file:line. Warnings say "on input line N" but not
	 * which file; the file is whichever one TeX had open, followed through the
	 * "(./file.tex" ... ")" nesting the log records.
	 *
	 * @param {String} log
	 * @param {Object} [options]
	 * @param {String} [options.main='main.tex']
	 * @return {Object[]} [{ type: 'error'|'warning'|'typesetting', file, line, message }]
	 */
	this.parseLog = function (log, { main = 'main.tex' } = {}) {
		let issues = [];
		let seen = new Set();
		let add = (issue) => {
			let key = [issue.type, issue.file, issue.line, issue.message].join('|');
			if (!seen.has(key)) {
				seen.add(key);
				issues.push(issue);
			}
		};
		let clean = (file) => {
			if (!file) {
				return null;
			}
			file = file.replace(/^\.\//, '');
			// Anything outside the paper (a class in TeX Live) is not the user's to edit
			return file.startsWith('/') ? null : file;
		};
		let stack = [];
		// The innermost file of the paper's own that is open: an error raised
		// inside a TeX Live class or package belongs to the user's file that
		// loaded or used it -- at an unknown line, not at the package's line
		let userFile = () => {
			for (let k = stack.length - 1; k >= 0; k--) {
				let f = clean(stack[k]);
				if (f && /\.tex$/.test(f)) {
					return f;
				}
			}
			return main;
		};
		let lines = String(log || '').split(/\r?\n/);
		for (let i = 0; i < lines.length; i++) {
			let line = lines[i];
			let fileLine = line.match(/^(\.?\/?[^:\s][^:]*\.\w+):(\d+): (.*)$/);
			if (fileLine) {
				let message = fileLine[3];
				// TeX giving up after the errors it already reported
				if (/^\s*(?:Emergency stop|==> Fatal error)/.test(message)) {
					continue;
				}
				let file = clean(fileLine[1]);
				// "l.42 \foo" on the next lines shows where on the line
				let context = '';
				for (let j = i + 1; j < Math.min(i + 8, lines.length); j++) {
					let m = lines[j].match(/^l\.\d+ (.*)$/);
					if (m) {
						context = m[1].trim();
						break;
					}
				}
				if (file) {
					add({ type: 'error', file, line: parseInt(fileLine[2]), message, context });
				}
				else {
					add({ type: 'error', file: userFile(), line: null, message, context: '', inside: fileLine[1].split('/').pop() });
				}
				continue;
			}
			let bang = line.match(/^! (.*)$/);
			if (bang && !/^\s*(?:Emergency stop|==> Fatal error)/.test(bang[1])) {
				let m = lines.slice(i + 1, i + 8).join('\n').match(/^l\.(\d+)/m);
				let top = clean(stack[stack.length - 1]);
				let external = stack.length && !top;
				add({ type: 'error', file: top || userFile(), line: !external && m ? parseInt(m[1]) : null, message: bang[1] });
				continue;
			}
			let warning = line.match(/^(?:LaTeX|Package [\w-]+|Class [\w-]+|LaTeX Font) Warning: (.*)$/);
			if (warning) {
				let message = warning[1];
				// Package warnings continue on lines starting with "(pkg)"
				while (i + 1 < lines.length && /^\([\w-]+\)\s+/.test(lines[i + 1])) {
					message += ' ' + lines[++i].replace(/^\([\w-]+\)\s+/, '');
				}
				let at = message.match(/on input line (\d+)\.?/);
				message = message.replace(/\s*on input line \d+\.?/, '').trim();
				add({ type: 'warning', file: clean(stack[stack.length - 1]) || main, line: at ? parseInt(at[1]) : null, message });
				continue;
			}
			let box = line.match(/^((?:Over|Under)full \\[hv]box .*?)(?: (?:in paragraph|in alignment|detected) at lines? (\d+)(?:--\d+)?)?$/);
			if (box) {
				add({ type: 'typesetting', file: clean(stack[stack.length - 1]) || main, line: box[2] ? parseInt(box[2]) : null, message: box[1] });
				continue;
			}
			// Follow which file is open
			let re = /\((\.?\/[^\s()]+|[\w-]+\.(?:tex|cls|sty|bbl|aux|toc))|\)/g;
			let m;
			while ((m = re.exec(line))) {
				if (m[0] == ')') {
					stack.pop();
				}
				else {
					stack.push(m[1]);
				}
			}
		}
		return issues;
	};

	/**
	 * BibTeX / Biber problems from the .blg.
	 */
	this.parseBlg = function (blg, stem = 'main') {
		let issues = [];
		for (let line of String(blg || '').split(/\r?\n/)) {
			let m = line.match(/^(?:\[\d+\] .*?)?(ERROR|WARN) - (.*)$/);
			if (m) {
				issues.push({ type: m[1] == 'ERROR' ? 'error' : 'warning', file: null, line: null,
					message: m[2].trim(), source: stem + '.blg' });
				continue;
			}
			let b = line.match(/^(I couldn't open .*|I found no .*|Repeated entry.*|.*---line (\d+) of file (.*))$/);
			if (b) {
				issues.push({ type: /^Repeated|---line/.test(b[1]) ? 'warning' : 'error',
					file: b[3] ? b[3].trim() : null, line: b[2] ? parseInt(b[2]) : null,
					message: b[1].trim(), source: stem + '.blg' });
			}
			let w = line.match(/^Warning--(.*)$/);
			if (w) {
				issues.push({ type: 'warning', file: null, line: null, message: w[1].trim(), source: stem + '.blg' });
			}
		}
		return issues;
	};

	// TeX's messages are terse and English; each pattern names a hint
	// (latex-hint-<id>) that says what usually causes it and what to do
	let HINTS = [
		[/Undefined control sequence/, (m, issue) => {
			let cmds = String(issue.context || '').match(/\\[A-Za-z@]+/g);
			return cmds ? ['undefined-cs-named', { cmd: cmds[cmds.length - 1] }] : ['undefined-cs'];
		}],
		[/Unicode character (\S+) \(U\+[0-9A-F]+\)/, m => ['unicode', { char: m[1] }]],
		[/Missing \$ inserted/, () => ['missing-dollar']],
		[/File [`'"](.+?)' not found/, m => ['file-not-found', { file: m[1] }]],
		[/Environment (\S+) undefined/, m => ['env-undefined', { env: m[1] }]],
		[/\\begin\{([^}]+)\} on input line \d+ ended by \\end\{([^}]+)\}/, m => ['begin-end', { begin: m[1], end: m[2] }]],
		[/Misplaced alignment tab character &/, () => ['ampersand']],
		[/Missing \} inserted|Extra \}, or forgotten|Too many \}'s|Missing \{ inserted/, () => ['braces']],
		[/Runaway argument|Paragraph ended before .* was complete|File ended while scanning/, () => ['runaway']],
		[/There's no line here to end/, () => ['no-line']],
		[/Citation [`'"](.+?)' (?:on page \d+ )?undefined/, m => ['citation', { key: m[1] }]],
		[/I didn't find a database entry for "(.+?)"/, m => ['citation', { key: m[1] }]],
		[/Reference [`'"](.+?)' on page \d+ undefined/, m => ['reference', { key: m[1] }]],
		[/I couldn't open database file (\S+)/, m => ['bib-missing', { file: m[1] }]],
		[/The font "(.+?)" cannot be found/, m => ['font', { font: m[1] }]],
		[/TeX capacity exceeded/, () => ['capacity']],
	];

	/**
	 * What an issue usually means, as a Fluent id and its arguments.
	 *
	 * @return {{ id: String, args: Object }|null}
	 */
	this.explain = function (issue) {
		for (let [re, make] of HINTS) {
			let m = String(issue.message || '').match(re);
			if (m) {
				let [id, args = {}] = make(m, issue);
				return { id, args };
			}
		}
		return null;
	};

	/**
	 * PDF position -> source line (SyncTeX).
	 *
	 * @param {Number} page - 1-based
	 * @param {Number} x - PDF points from the page's left
	 * @param {Number} y - PDF points from the page's top
	 * @return {Promise<{ path, line }|null>} path relative to the paper
	 */
	this.synctexEdit = async function (dir, page, x, y) {
		let tex = await this.findTeX();
		if (!tex?.synctex) {
			return null;
		}
		let settings = await this.loadSettings(dir);
		let pdf = 'build/' + settings.main.replace(/\.tex$/, '.pdf');
		let { output } = await _run(tex, tex.synctex,
			['edit', '-o', `${page}:${x.toFixed(2)}:${y.toFixed(2)}:${pdf}`], { cwd: dir, timeout: 15000 });
		let input = output.match(/^Input:(.*)$/m);
		let line = output.match(/^Line:(\d+)$/m);
		if (!input || !line) {
			return null;
		}
		let abs = PathUtils.normalize(input[1].trim().replace(/\/\.\//g, '/'));
		let base = PathUtils.normalize(dir);
		if (!abs.startsWith(base + '/')) {
			return null;
		}
		return { path: abs.slice(base.length + 1), line: parseInt(line[1]) };
	};

	/**
	 * Source line -> PDF position (SyncTeX), for "show this line in the PDF".
	 *
	 * @param {String} path - relative to the paper
	 * @param {Number} line - 1-based
	 * @return {Promise<{ page, x, y, width, height }|null>} PDF points, y from
	 *     the page's top to the top of the box
	 */
	this.synctexView = async function (dir, path, line) {
		let tex = await this.findTeX();
		if (!tex?.synctex) {
			return null;
		}
		_resolve(dir, path);
		let settings = await this.loadSettings(dir);
		let pdf = 'build/' + settings.main.replace(/\.tex$/, '.pdf');
		let { output } = await _run(tex, tex.synctex,
			['view', '-i', `${line}:0:${path}`, '-o', pdf], { cwd: dir, timeout: 15000 });
		return this.parseSynctexView(output);
	};

	/**
	 * The first box `synctex view` names -- the line's own; later records are
	 * the enclosing boxes
	 */
	this.parseSynctexView = function (output) {
		let record = String(output || '').split(/^Output:/m)[1];
		if (!record) {
			return null;
		}
		let num = (key) => {
			let m = record.match(new RegExp('^' + key + ':(-?[\\d.]+)$', 'm'));
			return m ? parseFloat(m[1]) : NaN;
		};
		let page = num('Page');
		let h = num('h');
		let v = num('v');
		if (!(page >= 1) || isNaN(h) || isNaN(v)) {
			return null;
		}
		let height = num('H') || 0;
		return { page, x: h, y: Math.max(0, v - height), width: num('W') || 0, height };
	};

	// -- References ------------------------------------------------------

	/**
	 * Write <dir>/refs.bib from the project's collection, if it changed.
	 *
	 * Through Zotero's BibTeX export translator when it is installed (the keys
	 * are the ones Better-BibTeX-less users already know from Zotero); a small
	 * writer of our own otherwise, so a paper never lacks its references.
	 *
	 * @return {Promise<{ entries: Object[], changed: Boolean, via: String }>}
	 */
	this.writeBib = async function (collection, dir) {
		let items = (await Zotero.Items.getAsync(collection.getChildItems(true)))
			.filter(item => item.isRegularItem());
		let body = '';
		let via = 'none';
		if (items.length) {
			try {
				body = await this.exportBibTeX(items);
				via = 'translator';
			}
			catch (e) {
				Zotero.debug('LaTeX: BibTeX translator unavailable (' + e + '); using built-in writer');
				body = this.writeBibTeX(items);
				via = 'builtin';
			}
		}
		let header = `% refs.bib -- the references of the project "${collection.name}",\n`
			+ '% regenerated by AhaFrog when its items change. Edit the items in the\n'
			+ '% library, not this file; put hand-written entries in another .bib.\n\n';
		let text = header + body.trim() + '\n';
		let path = PathUtils.join(dir, 'refs.bib');
		let old = null;
		try {
			old = await IOUtils.readUTF8(path);
		}
		catch (e) {
			// First time
		}
		// Only a file this wrote is regenerated. An uploaded project often
		// brings its own refs.bib, and that is not ours to replace
		if (old !== null && !old.startsWith('% refs.bib -- the references of the project')) {
			return { entries: this.parseBib(old), changed: false, via: 'kept' };
		}
		let changed = old !== text;
		if (changed) {
			await IOUtils.writeUTF8(path, text, { tmpPath: path + '.tmp' });
		}
		return { entries: this.parseBib(text), changed, via };
	};

	this.exportBibTeX = async function (items) {
		await Zotero.Translators.init();
		let translator = Zotero.Translators.get(BIBTEX_TRANSLATOR);
		if (!translator) {
			throw new Error('BibTeX translator not installed');
		}
		return new Promise((resolve, reject) => {
			let translation = new Zotero.Translate.Export();
			translation.setItems(items.slice());
			translation.setTranslator(BIBTEX_TRANSLATOR);
			// refs.bib travels with the paper (Overleaf, co-authors, the
			// journal): never the user's notes, which the translator exports
			// as annote by default
			translation.setDisplayOptions({
				exportCharset: 'UTF-8',
				exportNotes: false,
				exportFileData: false,
				useJournalAbbreviation: false,
			});
			translation.setHandler('done', (obj, worked) => {
				if (worked) {
					resolve(this._stripFileFields(translation.string));
				}
				else {
					reject(new Error('BibTeX export failed'));
				}
			});
			translation.setHandler('error', (_, error) => reject(error));
			translation.translate();
		});
	};

	/**
	 * The translator writes each attachment's absolute path on this machine
	 * (file = {...}) whatever its options say; no style reads it, and it
	 * should not leave the computer inside a paper. Its value never holds a
	 * brace (the translator strips them), so it ends at the first "}".
	 */
	this._stripFileFields = function (bib) {
		return String(bib).replace(/,\s*\n\s*file = \{[^}]*\}/g, '');
	};

	/**
	 * Minimal BibTeX for when the export translator is missing.
	 */
	this.writeBibTeX = function (items) {
		let TYPES = {
			journalArticle: 'article', magazineArticle: 'article', newspaperArticle: 'article',
			book: 'book', bookSection: 'incollection', conferencePaper: 'inproceedings',
			thesis: 'phdthesis', report: 'techreport', preprint: 'misc',
		};
		let esc = s => String(s).replace(/([&%$#_])/g, '\\$1').replace(/[{}]/g, '');
		// \url and \doi read these verbatim: an escaped "_" is a different DOI
		let raw = s => String(s).replace(/[{}\s]/g, '');
		let used = new Set();
		let out = [];
		for (let item of items) {
			let creators = item.getCreators().filter(c => c.creatorTypeID == Zotero.CreatorTypes.getPrimaryIDForType(item.itemTypeID) || c.creatorTypeID == Zotero.CreatorTypes.getID('author'));
			let year = (Zotero.Date.strToDate(item.getField('date')).year || '').toString();
			let title = item.getField('title');
			let first = (creators[0]?.lastName || creators[0]?.name || 'anon');
			let word = (title.toLowerCase().match(/[a-z0-9]+/g) || []).find(w => w.length > 3 && !['with', 'from', 'that', 'this', 'what', 'when'].includes(w)) || '';
			let base = (Zotero.Utilities.removeDiacritics(first).toLowerCase().replace(/[^a-z0-9]/g, '') || 'anon') + '_' + word + (year ? '_' + year : '');
			let key = base;
			let n = 2;
			while (used.has(key)) {
				key = base + '_' + n++;
			}
			used.add(key);
			let fields = [];
			let put = (name, value) => {
				if (value) {
					fields.push(`\t${name} = {${esc(value)}}`);
				}
			};
			put('title', title);
			if (creators.length) {
				fields.push('\tauthor = {' + creators.map(c => (c.fieldMode == 1 || !c.firstName ? `{${esc(c.lastName)}}` : `${esc(c.lastName)}, ${esc(c.firstName)}`)).join(' and ') + '}');
			}
			let get = (f) => {
				try {
					// Base-mapped: a thesis's university, a report's institution
					// are its "publisher"
					return item.getField(f, false, true);
				}
				catch (e) {
					return '';
				}
			};
			put(item.itemType == 'conferencePaper' || item.itemType == 'bookSection' ? 'booktitle' : 'journal', get('publicationTitle') || get('proceedingsTitle') || get('bookTitle'));
			// The fields the standard styles require of a thesis and a report
			put(item.itemType == 'thesis' ? 'school' : item.itemType == 'report' ? 'institution' : 'publisher', get('publisher'));
			put('year', year);
			put('volume', get('volume'));
			put('number', get('issue'));
			put('pages', get('pages').replace(/[-–]+/, '--'));
			let putRaw = (name, value) => {
				if (raw(value)) {
					fields.push(`\t${name} = {${raw(value)}}`);
				}
			};
			putRaw('doi', get('DOI').replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, ''));
			putRaw('url', get('url'));
			let type = TYPES[item.itemType] || 'misc';
			if (type == 'phdthesis' && /master|硕士|\bM\.?(A|S|Sc|Phil)\b/i.test(get('thesisType'))) {
				type = 'mastersthesis';
			}
			out.push(`@${type}{${key},\n${fields.join(',\n')}\n}`);
		}
		return out.join('\n\n');
	};

	/**
	 * Keys, titles, authors and years of a .bib, for \cite completion.
	 *
	 * @return {Object[]} [{ key, type, title, author, year }]
	 */
	this.parseBib = function (text) {
		let out = [];
		let re = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g;
		let m;
		text = String(text || '');
		while ((m = re.exec(text))) {
			let type = m[1].toLowerCase();
			if (['comment', 'string', 'preamble'].includes(type)) {
				continue;
			}
			// The entry runs to its matching brace
			let depth = 1;
			let i = re.lastIndex;
			let start = i;
			while (i < text.length && depth) {
				if (text[i] == '{') {
					depth++;
				}
				else if (text[i] == '}') {
					depth--;
				}
				i++;
			}
			let body = text.slice(start, i - 1);
			let field = (name) => {
				let f = body.match(new RegExp('(?:^|[,\\s])' + name + '\\s*=\\s*', 'i'));
				if (!f) {
					return '';
				}
				let j = f.index + f[0].length;
				let value = '';
				if (body[j] == '{') {
					let d = 0;
					for (; j < body.length; j++) {
						if (body[j] == '{') {
							d++;
						}
						else if (body[j] == '}') {
							d--;
							if (!d) {
								break;
							}
						}
						value += body[j];
					}
					value = value.slice(1);
				}
				else if (body[j] == '"') {
					value = body.slice(j + 1, body.indexOf('"', j + 1));
				}
				else {
					value = body.slice(j).match(/^[^,\n]*/)[0];
				}
				return value
					.replace(/\\(La)?TeX\b/g, (m, la) => (la ? 'LaTeX' : 'TeX'))
					.replace(/\\[a-zA-Z]+\s?/g, '')
					.replace(/\\[^a-zA-Z\s]/g, '')
					.replace(/[{}]/g, '')
					.replace(/\s+/g, ' ')
					.trim();
			};
			let author = field('author') || field('editor');
			let authors = author.split(/\s+and\s+/i).filter(Boolean);
			let last = a => (a.includes(',') ? a.split(',')[0] : a.split(' ').pop()).trim();
			out.push({
				key: m[2],
				type,
				title: field('title'),
				author: authors.length > 2
					? last(authors[0]) + ' et al.'
					: authors.map(last).join(' & '),
				year: field('year') || (field('date').match(/\d{4}/) || [''])[0],
			});
			re.lastIndex = i;
		}
		return out;
	};

	/**
	 * Every entry in the paper's .bib files (refs.bib, sample.bib, the user's own).
	 */
	this.bibEntries = async function (dir) {
		let entries = [];
		let seen = new Set();
		for (let file of await this.tree(dir)) {
			if (file.dir || !file.path.endsWith('.bib')) {
				continue;
			}
			try {
				for (let entry of this.parseBib(await IOUtils.readUTF8(_resolve(dir, file.path)))) {
					if (!seen.has(entry.key)) {
						seen.add(entry.key);
						entries.push({ ...entry, file: file.path });
					}
				}
			}
			catch (e) {
				Zotero.debug('LaTeX: unreadable ' + file.path + ': ' + e);
			}
		}
		return entries;
	};

	// -- AI proposals ----------------------------------------------------

	const AI_SYSTEM = 'You are a careful academic editor working directly on LaTeX source. '
		+ 'Reply with LaTeX only: no explanations, no Markdown, no code fences. '
		+ 'Keep every LaTeX command, \\cite/\\ref/\\label key, math expression and % comment '
		+ 'unless the task requires changing it. Keep the paragraph and line structure of the input. '
		+ 'Never add a citation, a \\cite key, a reference, a statistic or a finding that is not in the passage: '
		+ 'you cannot see the bibliography, and an invented reference is a fabrication.';

	let AI_TASKS = {
		improve: 'Improve the clarity, flow, concision and grammar of this passage for a scholarly paper. Keep its meaning, claims and citations.',
		paraphrase: 'Paraphrase this passage: new wording, same meaning, about the same length, same citations.',
		shorten: 'Shorten this passage by about a third without dropping any claim or citation.',
		translate: 'Translate this passage into {lang}. Keep LaTeX commands, math and citation keys unchanged; translate only the prose.',
		instruct: 'Rewrite this passage following the instruction: {instruction}',
		fix: 'This LaTeX does not compile. The compiler reported: "{error}"{where}. Return the same lines with the smallest change that fixes the error. Do not change anything unrelated.',
		caption: 'Write a concise, informative caption for this figure (what is shown and the main takeaway) inside its \\caption{...}, replacing a placeholder caption if there is one. Return the complete figure environment; change nothing else.',
	};

	/**
	 * Ask the model for a proposal. Never touches a file.
	 *
	 * @param {Object} request
	 * @param {String} request.kind - improve|paraphrase|shorten|translate|instruct|fix|caption
	 * @param {String} request.text - the LaTeX to work on
	 * @param {String} [request.instruction] - for instruct
	 * @param {String} [request.lang] - for translate
	 * @param {String} [request.error] - for fix
	 * @param {Number} [request.line] - for fix
	 * @param {String} [request.context] - nearby text, not to be rewritten
	 * @param {Number} [request.versions=1] - instruct asks for 3
	 * @param {AbortSignal} [request.signal]
	 * @return {Promise<String[]>} one or more full replacements for `text`
	 */
	this.propose = async function ({ kind, text, instruction, lang, error, line, context, versions = 1, signal }) {
		let task = AI_TASKS[kind];
		if (!task) {
			throw new Error('LaTeX: unknown AI task ' + kind);
		}
		task = task
			.replace('{lang}', lang == 'zh' ? 'Simplified Chinese' : 'English')
			.replace('{instruction}', String(instruction || '').trim())
			.replace('{error}', String(error || '').trim())
			.replace('{where}', line ? ` at line ${line}` : '');
		if (versions > 1) {
			task += ` Write ${versions} clearly different versions. Separate them with a line containing only =====.`;
		}
		let user = task + '\n\n';
		if (context) {
			user += 'Surrounding text, for context only (do not return it):\n<<<\n' + context + '\n>>>\n\n';
		}
		user += 'Passage:\n<<<\n' + text + '\n>>>';
		let reply = await Ahafrog.AI.Provider.chat({
			messages: [
				{ role: 'system', content: AI_SYSTEM },
				{ role: 'user', content: user },
			],
			temperature: versions > 1 ? 0.8 : 0.3,
			// The user's per-feature model choice (Ahafrog.AI.Routing)
			surface: 'latex',
			signal,
		});
		let parts = versions > 1 ? String(reply).split(/^\s*={5,}\s*$/m) : [String(reply)];
		let out = parts.map(p => this._cleanReply(p, text)).filter(p => p.trim());
		if (!out.length) {
			throw new Error('LaTeX: empty AI reply');
		}
		return out.slice(0, versions);
	};

	this._cleanReply = function (reply, original) {
		let s = String(reply).replace(/^\s*<<<\s*\n?/, '').replace(/\n?\s*>>>\s*$/, '');
		let fence = s.match(/^\s*```[\w-]*\n([\s\S]*?)\n?```\s*$/);
		if (fence) {
			s = fence[1];
		}
		s = s.replace(/^\s*\n/, '').replace(/\s+$/, '');
		// Match the original's leading indent and trailing newline, so a hunk
		// is about words and not about whitespace the model dropped
		let lead = original.match(/^[ \t]*/)[0];
		if (lead && !s.startsWith(lead)) {
			s = lead + s.replace(/^[ \t]+/, '');
		}
		let trail = original.match(/\s*$/)[0];
		return s + trail;
	};

	/**
	 * What was proposed and what the user decided, beside the paper:
	 * <dir>/.ahafrog/ai-history.jsonl (one JSON object per line).
	 */
	let _historyQueue = new Map();
	this.logHistory = function (dir, entry) {
		// One append at a time per paper: two decisions a moment apart would
		// both read the old file, and the second write would drop the first
		let next = (_historyQueue.get(dir) || Promise.resolve())
			.catch(() => {})
			.then(() => this._appendHistory(dir, entry));
		_historyQueue.set(dir, next);
		next.finally(() => {
			if (_historyQueue.get(dir) === next) {
				_historyQueue.delete(dir);
			}
		}).catch(() => {});
		return next;
	};

	this._appendHistory = async function (dir, entry) {
		let folder = PathUtils.join(dir, HISTORY_DIR);
		await IOUtils.makeDirectory(folder, { ignoreExisting: true });
		let path = PathUtils.join(folder, 'ai-history.jsonl');
		let line = JSON.stringify({ time: new Date().toISOString(), ...entry }) + '\n';
		let old = '';
		try {
			old = await IOUtils.readUTF8(path);
		}
		catch (e) {
			// First entry
		}
		await IOUtils.writeUTF8(path, old + line);
	};

	// -- Tabs ------------------------------------------------------------

	/**
	 * Make a paper from a template and open it.
	 */
	this.create = async function (collection, templateID, title, win) {
		let dir = await this.createProject(collection, templateID, title);
		return this.open({ dir, collection, window: win });
	};

	/**
	 * The template gallery, in a tab that turns into the editor once a
	 * LaTeX template is chosen.
	 */
	this.openGallery = async function (collection, win) {
		win = win || Zotero.getMainWindow();
		let instance = new LaTeXInstance(win, nextID++, null, collection);
		instances.set(instance.instanceID, instance);
		await instance.init();
		return instance;
	};

	/**
	 * Open (or focus) the tab for a paper folder.
	 */
	this.open = async function ({ dir, collection, window: win }) {
		win = win || Zotero.getMainWindow();
		for (let instance of instances.values()) {
			if (instance.dir === dir && instance.tabID) {
				win.Zotero_Tabs.select(instance.tabID);
				return instance;
			}
		}
		let instance = new LaTeXInstance(win, nextID++, dir, collection);
		instances.set(instance.instanceID, instance);
		await instance.init();
		return instance;
	};

	this.getInstance = function (instanceID) {
		return instances.get(instanceID);
	};

	/**
	 * Rename the paper folder behind a tab (double-click on the tab).
	 */
	this.renameTab = async function (tab, title) {
		let instance = instances.get(tab.data?.instanceID);
		if (!instance?.dir) {
			return null;
		}
		await instance.flush();
		let stem = Zotero.File.getValidFileName(String(title).trim());
		if (!stem) {
			return null;
		}
		let path = PathUtils.join(PathUtils.parent(instance.dir), stem);
		if (path == instance.dir) {
			return stem;
		}
		if (await IOUtils.exists(path)) {
			throw new Error(Zotero.ftl.formatValueSync('tab-rename-exists', { name: stem }));
		}
		await IOUtils.move(instance.dir, path);
		instance.dir = path;
		tab.data.dir = path;
		instance._nameLabel?.setAttribute('value', stem);
		return stem;
	};

	this._forget = function (instanceID) {
		instances.delete(instanceID);
	};

	// Strings the host shows; formatted here because a resource:// page has
	// no Fluent of its own
	let HOST_STRINGS = [
		'compile',
		'compiling',
		'auto',
		'auto-fix',
		'auto-fix-title',
		'engine',
		'files',
		'new-file',
		'new-file-placeholder',
		'add-figure',
		'preview',
		'issues',
		'ai',
		'no-issues',
		'no-pdf',
		'cite',
		'refresh-refs',
		'refs-updated',
		'cite-search',
		'cite-empty',
		'ai-menu',
		'ai-improve',
		'ai-paraphrase',
		'ai-shorten',
		'ai-translate-en',
		'ai-translate-zh',
		'ai-instruct',
		'ai-caption',
		'ai-fix',
		'ai-instruction-placeholder',
		'ai-go',
		'ai-need-selection',
		'ai-need-figure',
		'ai-thinking',
		'ai-accept',
		'ai-reject',
		'ai-accept-all',
		'ai-reject-all',
		'ai-choose',
		'ai-stale',
		'ai-empty',
		'ai-undo-hint',
		'ai-no-change',
		'ai-version',
		'ai-dismiss',
		'ai-error',
		'ai-original',
		'no-tex',
		'compile-ok',
		'compile-failed',
		'compile-timeout',
		'errors',
		'warnings',
		'typesetting',
		'saved',
		'saving',
		'full-log',
		'zoom-in',
		'zoom-out',
		'fit-width',
		'synctex-hint',
		'gallery-title',
		'gallery-sub',
		'gallery-name',
		'gallery-latex',
		'gallery-word',
		'gallery-word-note',
		'gallery-create',
		'gallery-create-word',
		'gallery-create-fetch',
		'gallery-own-style',
		'gallery-venue-note',
		'gallery-official',
		'gallery-hidden',
		'gallery-license',
		'gallery-source',
		'upload', 'uploaded', 'upload-renamed', 'upload-skipped', 'upload-nothing', 'gallery-upload', 'add-style',
		'style-added',
		'style-copied',
		'new-default',
		'not-text',
		'synctex-forward',
		'synctex-miss',
		'hint-label',
		'issue-inside',
		'ai-unknown-cite',
	];

	function _hostStrings() {
		// The surface speaks the app's interface language (Ahafrog.AF.I18n)
		let out = { locale: Ahafrog.AF?.I18n?.surfaceLocale() || 'en-US' };
		for (let id of HOST_STRINGS) {
			out[id] = Zotero.ftl.formatValueSync('latex-' + id) || id;
		}
		return out;
	}

	function LaTeXInstance(win, instanceID, dir, collection) {
		this._window = win;
		this.instanceID = instanceID;
		this.dir = dir;
		this.collection = collection;
		this.tabID = null;
		this._iframe = null;
		this._compiling = null;
		this._succeededOnce = false;
		this._onMessage = this._onMessage.bind(this);
		this.ready = new Promise(resolve => this._resolveReady = resolve);
		this.lastCompile = null;
	}

	LaTeXInstance.prototype.init = async function () {
		let doc = this._window.document;
		let title = this.dir
			? PathUtils.filename(this.dir)
			: Zotero.ftl.formatValueSync('latex-gallery-title');
		// The same frame as every other embedded editor (ui/tab/workTab.js).
		// The iframe comes back unplaced: a paper's preview needs it inside a
		// positioned stage, under the overlay the frog walks on.
		let frame = Ahafrog.WorkTab.open({
			window: this._window,
			type: 'latex',
			title,
			classes: { column: 'latex-column', bar: 'latex-bar', iframe: 'latex-iframe' },
			placeIframe: false,
			data: {
				icon: 'surface-latex',
				instanceID: this.instanceID,
				dir: this.dir || undefined,
				collectionKey: this.collection?.key,
			},
			onClose: () => {
				this._teardown();
				Ahafrog.LaTeX._forget(this.instanceID);
			},
		});
		this.tabID = frame.tabID;
		this._iframe = frame.iframe;
		let column = frame.column;
		let bar = frame.bar;

		// Not workTab's own file label: a paper is a folder, and the bar
		// carries the compile status and a spacer between name and buttons
		let name = doc.createXULElement('label');
		name.classList.add('office-bar-name');
		name.setAttribute('value', title);
		name.setAttribute('crop', 'center');
		this._nameLabel = name;
		let status = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div');
		status.className = 'latex-status';
		this._status = status;
		let spacer = doc.createXULElement('spacer');
		spacer.setAttribute('flex', '1');
		let reveal = Ahafrog.WorkTab.barButton(doc, {
			l10n: 'home-reveal-folder',
			onClick: async () => {
				Zotero.File.reveal(this.dir
					|| await Ahafrog.Projects.folderForKind(this.collection, 'latex'));
			},
		});
		bar.append(name, status, spacer, reveal);

		// The iframe sits in a positioned box so the frog can walk over the
		// preview pane (whose place the host reports) on a first compile
		let stage = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div');
		stage.className = 'latex-stage';
		this._stage = stage;
		let overlay = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div');
		overlay.className = 'latex-preview-overlay';
		this._overlay = overlay;
		stage.append(this._iframe, overlay);
		column.append(stage);

		if (this.dir) {
			this._observe();
		}

		await new Promise((resolve) => {
			let onLoad = (event) => {
				if (!this._iframe?.contentWindow
						|| this._iframe.contentWindow.document !== event.target
						|| !event.target.location.href.startsWith(HOST)) {
					return;
				}
				this._window.removeEventListener('DOMContentLoaded', onLoad);
				this._iframe.contentWindow.addEventListener('message', this._onMessage);
				resolve();
			};
			this._window.addEventListener('DOMContentLoaded', onLoad);
			this._iframe.setAttribute('src', `${HOST}index.html?instanceID=${this.instanceID}`);
		});
	};

	LaTeXInstance.prototype._post = function (type, payload = {}) {
		this._iframe?.contentWindow?.postMessage({ type, from: 'chrome', instanceID: this.instanceID, ...payload }, '*');
	};

	LaTeXInstance.prototype._onMessage = function (e) {
		let data = e.data;
		if (!data || data.from != 'host' || String(data.instanceID) !== String(this.instanceID)) {
			return;
		}
		switch (data.type) {
			case 'latex:ready':
				this._sendInit().then(() => this._resolveReady(), (err) => {
					Zotero.logError(err);
					this._resolveReady();
				});
				break;
			case 'latex:call':
				this._call(data.method, data.args || {}).then(
					result => this._post('latex:reply', { token: data.token, result }),
					(err) => {
						Zotero.logError(err);
						this._post('latex:reply', { token: data.token, error: String(err.message || err) });
					}
				);
				break;
			case 'latex:layout':
				this._previewRect = data.rect;
				this._placeOverlay();
				break;
			case 'latex:flushed': {
				let resolve = this._flushResolve;
				this._flushResolve = null;
				resolve?.();
				break;
			}
		}
	};

	LaTeXInstance.prototype._sendInit = async function () {
		let strings = _hostStrings();
		let tex = await Ahafrog.LaTeX.findTeX();
		if (!this.dir) {
			let templates = await Ahafrog.LaTeX.templates();
			for (let t of templates.latex) {
				strings['tpl-' + t.id] = Zotero.ftl.formatValueSync('latex-tpl-' + t.id) || '';
			}
			this._post('latex:init', {
				mode: 'gallery',
				strings,
				texFound: !!tex,
				templates,
				defaultTitle: Zotero.ftl.formatValueSync('latex-new-default'),
				project: this.collection?.name || '',
			});
			return;
		}
		let settings = await Ahafrog.LaTeX.loadSettings(this.dir);
		let tree = await Ahafrog.LaTeX.tree(this.dir);
		let mainText = await IOUtils.readUTF8(PathUtils.join(this.dir, settings.main)).catch(() => '');
		let pdf = await this._pdfBytes();
		this._post('latex:init', {
			mode: 'editor',
			strings,
			texFound: !!tex,
			engines: tex ? Object.keys(ENGINES).filter(e => tex[e]) : [],
			settings,
			tree,
			main: settings.main,
			mainText,
			pdf,
			// So a failed compile does not ask for a fix, and then say the
			// model is not set up, every single time
			aiReady: await Ahafrog.AI.Provider.isConfigured().catch(() => false),
			bib: await Ahafrog.LaTeX.bibEntries(this.dir),
		});
		// Pick up items added since the paper was last open
		if (this.collection) {
			this._refreshBib().catch(e => Zotero.logError(e));
		}
	};

	LaTeXInstance.prototype._pdfBytes = async function () {
		let settings = await Ahafrog.LaTeX.loadSettings(this.dir);
		let pdfPath = PathUtils.join(this.dir, 'build', settings.main.replace(/\.tex$/, '.pdf'));
		try {
			return (await IOUtils.read(pdfPath)).buffer;
		}
		catch (e) {
			return null;
		}
	};

	/**
	 * Everything the host may ask of chrome. Paths are relative to the paper
	 * and resolved by _resolve, which refuses to leave it.
	 */
	LaTeXInstance.prototype._call = async function (method, args) {
		let dir = this.dir;
		switch (method) {
			case 'read':
				return IOUtils.readUTF8(_resolve(dir, args.path));
			case 'write': {
				let path = _resolve(dir, args.path);
				await IOUtils.writeUTF8(path, args.text, { tmpPath: path + '.tmp' });
				return true;
			}
			case 'tree':
				return Ahafrog.LaTeX.tree(dir);
			case 'newFile': {
				let rel = String(args.name || '').trim();
				if (!/\.\w+$/.test(rel)) {
					rel += '.tex';
				}
				let path = _resolve(dir, rel);
				if (await IOUtils.exists(path)) {
					throw new Error(Zotero.ftl.formatValueSync('tab-rename-exists', { name: rel }));
				}
				await IOUtils.makeDirectory(PathUtils.parent(path), { createAncestors: true, ignoreExisting: true });
				await IOUtils.writeUTF8(path, rel.endsWith('.tex') ? `% ${rel}\n% \\input{${rel.replace(/\.tex$/, '')}} from main.tex\n\n` : '');
				return { path: rel, tree: await Ahafrog.LaTeX.tree(dir) };
			}
			case 'pickFigure':
				return this._pickFigure();
			case 'addStyle': {
				// The venue's style file, from a copy the user already has.
				// The files land beside main.tex, where TeX looks first; the
				// preamble is repointed in the editor's own document, so the
				// change goes to disk through the normal save and can be
				// undone like anything the user typed
				let paths = await this._pickStyles();
				if (!paths) {
					return null;
				}
				// A zip also carries the venue's supporting packages, which its
				// own style loads. The paper's template says which names are the
				// venue's; without that, a zip is copied and the preamble left
				let { latex } = await Ahafrog.LaTeX.templates();
				let settings = await Ahafrog.LaTeX.loadSettings(dir);
				let spec = latex.find(t => t.id == settings.template)?.fetch;
				let zipped = paths.some(path => /\.zip$/i.test(path));
				let names = await Ahafrog.LaTeX.copyStyles(dir, paths, { take: zipped ? spec?.take : null });
				let text = String(args.text || '');
				let changed = [];
				if (!zipped || spec?.family) {
					({ text, changed } = Ahafrog.LaTeX.adaptPreamble(text, names, zipped ? spec.family : undefined));
				}
				return { names, changed, text, tree: await Ahafrog.LaTeX.tree(dir) };
			}
			case 'compile':
				return this.compile();
			case 'synctex':
				return Ahafrog.LaTeX.synctexEdit(dir, args.page, args.x, args.y);
			case 'synctexView':
				return Ahafrog.LaTeX.synctexView(dir, args.path, args.line);
			case 'refreshBib':
				return this._refreshBib({ announce: true });
			case 'ai':
				return Ahafrog.LaTeX.propose(args);
			case 'history':
				return Ahafrog.LaTeX.logHistory(dir, args);
			case 'settings':
				return Ahafrog.LaTeX.saveSettings(dir, {
					autoCompile: !!args.autoCompile,
					...('autoFix' in args ? { autoFix: !!args.autoFix } : {}),
					...(args.engine ? { engine: args.engine } : {}),
				});
			case 'log':
				return this.lastCompile?.log || '';
			case 'upload': {
				let paths = await this._pickUpload();
				if (!paths) {
					return null;
				}
				let result = await Ahafrog.LaTeX.importFiles(dir, paths);
				return { ...result, tree: await Ahafrog.LaTeX.tree(dir) };
			}
			case 'createFromTemplate':
				return this._fromGallery(args);
			case 'createFromUpload':
				return this._fromUpload(args);
			case 'createWord':
				await Ahafrog.LaTeX.createWord(this.collection, args.id, args.title, this._window);
				return true;
			case 'launch': {
				let { latex, word } = await Ahafrog.LaTeX.templates();
				let known = new Set([...latex, ...word].flatMap(t => [t.official, t.source]).filter(Boolean));
				if (!known.has(args.url)) {
					throw new Error('LaTeX: not a template link');
				}
				Zotero.launchURL(args.url);
				return true;
			}
			case 'reveal':
				Zotero.File.reveal(args.path ? _resolve(dir, args.path) : dir);
				return true;
			case 'openExternal':
				Zotero.launchFile(_resolve(dir, args.path));
				return true;
		}
		throw new Error('LaTeX: unknown call ' + method);
	};

	LaTeXInstance.prototype._fromGallery = async function ({ id, title, styles }) {
		let picked = styles;
		if (styles == 'pick') {
			picked = await this._pickStyles();
			if (!picked) {
				return false;
			}
		}
		this.dir = await Ahafrog.LaTeX.createProject(this.collection, id, title, { styles: picked });
		return this._becomeEditor();
	};

	LaTeXInstance.prototype._fromUpload = async function ({ title }) {
		let paths = await this._pickUpload();
		if (!paths) {
			return false;
		}
		let { dir, skipped } = await Ahafrog.LaTeX.createFromUpload(this.collection, paths, title);
		this.dir = dir;
		if (skipped.length) {
			Zotero.debug('LaTeX: not imported -- ' + skipped.join(', '), 2);
		}
		return this._becomeEditor();
	};

	/** The gallery tab turns into the editor of the paper in this.dir */
	LaTeXInstance.prototype._becomeEditor = async function () {
		let name = PathUtils.filename(this.dir);
		this._window.Zotero_Tabs.rename(this.tabID, name);
		this._window.Zotero_Tabs.setTabData(this.tabID, { dir: this.dir });
		this._nameLabel.setAttribute('value', name);
		this._observe();
		await this._sendInit();
		// Let the editor lay out and report where its preview is, so the
		// frog can walk there while the first PDF is made
		await Zotero.Promise.delay(300);
		this.compile().catch(e => Zotero.logError(e));
		return true;
	};

	/**
	 * Style, class and bibliography-style files the user downloaded from the
	 * venue themselves.
	 *
	 * @return {Promise<String[]|null>} absolute paths, or null if cancelled
	 */
	LaTeXInstance.prototype._pickStyles = async function () {
		let { FilePicker } = ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');
		let fp = new FilePicker();
		fp.init(this._window, Zotero.ftl.formatValueSync('latex-style-pick'), fp.modeOpenMultiple);
		fp.appendFilter(Zotero.ftl.formatValueSync('latex-style-filter'),
			'*.sty; *.cls; *.bst; *.bbx; *.cbx; *.clo; *.def; *.ldf; *.tex; *.zip');
		if (await fp.show() !== fp.returnOK) {
			return null;
		}
		let files = fp.files.filter(p => STYLE_EXT.test(p) || /\.zip$/i.test(p));
		return files.length ? files : null;
	};

	/**
	 * Anything a paper is made of, or a zip of it.
	 *
	 * @return {Promise<String[]|null>} absolute paths, or null if cancelled
	 */
	LaTeXInstance.prototype._pickUpload = async function () {
		let { FilePicker } = ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');
		let fp = new FilePicker();
		fp.init(this._window, Zotero.ftl.formatValueSync('latex-upload-pick'), fp.modeOpenMultiple);
		fp.appendFilter(Zotero.ftl.formatValueSync('latex-upload-filter'),
			'*.zip; *.tex; *.bib; *.sty; *.cls; *.bst; *.bbl; *.bbx; *.cbx; *.pdf; *.png; *.jpg; *.jpeg; *.eps; *.svg; *.csv; *.txt; *.md');
		fp.appendFilters(fp.filterAll);
		if (await fp.show() !== fp.returnOK) {
			return null;
		}
		return fp.files.length ? fp.files : null;
	};

	LaTeXInstance.prototype._pickFigure = async function () {
		let { FilePicker } = ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');
		let fp = new FilePicker();
		fp.init(this._window, Zotero.ftl.formatValueSync('latex-add-figure'), fp.modeOpen);
		fp.appendFilter('Images', '*.pdf; *.png; *.jpg; *.jpeg; *.eps; *.svg');
		if (await fp.show() !== fp.returnOK) {
			return null;
		}
		let figures = PathUtils.join(this.dir, 'figures');
		await IOUtils.makeDirectory(figures, { ignoreExisting: true });
		let name = PathUtils.filename(fp.file).replace(/\s+/g, '-');
		let target = PathUtils.join(figures, name);
		let n = 2;
		while (await IOUtils.exists(target)) {
			target = PathUtils.join(figures, name.replace(/(\.\w+)$/, `-${n++}$1`));
		}
		await IOUtils.copy(fp.file, target);
		return { path: 'figures/' + PathUtils.filename(target), tree: await Ahafrog.LaTeX.tree(this.dir) };
	};

	LaTeXInstance.prototype._refreshBib = async function ({ announce = false } = {}) {
		if (!this.collection || !this.dir) {
			return { entries: [] };
		}
		let { changed, via } = await Ahafrog.LaTeX.writeBib(this.collection, this.dir);
		let entries = await Ahafrog.LaTeX.bibEntries(this.dir);
		if (changed || announce) {
			this._post('latex:bib', { entries, changed });
		}
		return { entries, changed, via };
	};

	/**
	 * refs.bib follows the collection: re-made a moment after its items
	 * change, while the paper is open.
	 */
	LaTeXInstance.prototype._observe = function () {
		if (this._observerID || !this.collection) {
			return;
		}
		this._observerID = Zotero.Notifier.registerObserver({
			notify: async (event, type, ids) => {
				let collectionID = this.collection.id;
				let relevant = false;
				if (type == 'collection-item') {
					relevant = ids.some(id => String(id).split('-')[0] == collectionID);
				}
				else if (type == 'item' && event == 'modify') {
					relevant = ids.some((id) => {
						let item = Zotero.Items.get(id);
						return item?.isRegularItem() && item.inCollection(collectionID);
					});
				}
				if (!relevant) {
					return;
				}
				clearTimeout(this._bibTimer);
				this._bibTimer = setTimeout(() => {
					this._refreshBib().catch(e => Zotero.logError(e));
				}, 1500);
			},
		}, ['collection-item', 'item'], 'latex');
	};

	/**
	 * Compile, with the frog: walking over the preview when there is no PDF
	 * to look at yet, walking in the bar otherwise; crying on a failure; a
	 * happy note the first time a paper compiles.
	 */
	LaTeXInstance.prototype.compile = async function () {
		if (this._compiling) {
			return this._compiling;
		}
		this._compiling = (async () => {
			let hadPDF = !!(this.dir && await IOUtils.exists(PathUtils.join(this.dir, 'build')));
			let loading = null;
			if (!hadPDF && Ahafrog.AF?.Mascot && this._previewRect) {
				this._overlay.hidden = false;
				loading = Ahafrog.AF.Mascot.loading(this._overlay, {
					message: Zotero.ftl.formatValueSync('latex-compiling'),
					max: COMPILE_TIMEOUT,
				});
			}
			this._setStatus('walk_right', Zotero.ftl.formatValueSync('latex-compiling'));
			this._post('latex:compiling', {});
			let result;
			try {
				result = await Ahafrog.LaTeX.compile(this.dir);
			}
			catch (e) {
				result = { ok: false, issues: [{ type: 'error', file: null, line: null, message: String(e.message || e) }] };
			}
			finally {
				loading?.done();
				this._window.setTimeout(() => {
					this._overlay.hidden = true;
				}, 300);
			}
			this.lastCompile = result;
			let errors = result.issues.filter(i => i.type == 'error').length;
			if (result.noTeX) {
				this._setStatus('sad', Zotero.ftl.formatValueSync('latex-no-tex'));
			}
			else if (result.ok) {
				this._setStatus(null, Zotero.ftl.formatValueSync('latex-compile-ok'));
				if (!this._succeededOnce && !hadPDF && Ahafrog.AF?.Mascot) {
					Ahafrog.AF.Mascot.toast(this._window, {
						mood: 'happy',
						message: Zotero.ftl.formatValueSync('latex-first-compile-toast'),
					});
				}
				this._succeededOnce = true;
			}
			else {
				this._setStatus('crying', Zotero.ftl.formatValueSync(
					result.timedOut ? 'latex-compile-timeout' : 'latex-compile-failed') + (errors ? ` · ${errors}` : ''), 'sad');
			}
			let pdf = result.pdfPath ? (await IOUtils.read(result.pdfPath)).buffer : null;
			let reply = {
				ok: result.ok,
				noTeX: !!result.noTeX,
				timedOut: !!result.timedOut,
				issues: result.issues,
				pdf,
				ms: result.ms,
			};
			this._post('latex:compiled', reply);
			return { ok: result.ok, issues: result.issues, noTeX: !!result.noTeX };
		})();
		try {
			return await this._compiling;
		}
		finally {
			this._compiling = null;
		}
	};

	LaTeXInstance.prototype._setStatus = function (mood, text, then) {
		let doc = this._window.document;
		this._status.replaceChildren();
		if (mood && Ahafrog.AF?.Mascot) {
			let frog = Ahafrog.AF.Mascot.create(doc, mood, { scale: 0.5, ...(then ? { once: true, then } : {}) });
			frog.classList.add('latex-status-frog');
			this._status.append(frog);
		}
		let label = doc.createElementNS('http://www.w3.org/1999/xhtml', 'span');
		label.textContent = text || '';
		this._status.append(label);
		this._status.dataset.mood = mood || '';
	};

	LaTeXInstance.prototype._placeOverlay = function () {
		let r = this._previewRect;
		if (!r) {
			return;
		}
		Object.assign(this._overlay.style, {
			left: r.x + 'px', top: r.y + 'px', width: r.width + 'px', height: r.height + 'px',
		});
	};

	/**
	 * Write what the editor has not saved yet.
	 */
	LaTeXInstance.prototype.flush = async function () {
		if (!this._iframe?.contentWindow) {
			return;
		}
		await new Promise((resolve) => {
			this._flushResolve = resolve;
			this._post('latex:flush', {});
			this._window.setTimeout(resolve, 5000);
		});
	};

	/**
	 * The host's debugging and test handle (window.afLatex), unwrapped.
	 */
	LaTeXInstance.prototype.host = function () {
		return this._iframe?.contentWindow?.wrappedJSObject?.afLatex || null;
	};

	LaTeXInstance.prototype._teardown = function () {
		if (this._observerID) {
			Zotero.Notifier.unregisterObserver(this._observerID);
			this._observerID = null;
		}
		clearTimeout(this._bibTimer);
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
