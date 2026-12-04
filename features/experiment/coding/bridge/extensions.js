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
 * Python and Jupyter for the Coding workbench's notebooks.
 *
 * The shell ships no language extensions of its own, so a notebook's kernel
 * picker is empty until ms-python.python and ms-toolsai.jupyter are in the
 * server's extensions folder. They come from Open VSX -- the same builds
 * Microsoft publishes there -- pinned to the newest releases the shell's
 * engine (VS Code 1.99) still runs, and checked against Open VSX's sha256.
 *
 * Installed by the server's own CLI (`server-main.js --install-extension`),
 * after the server is up: a running server picks up what another process puts
 * in its extensions folder, so the first download (~29 MB) never holds up the
 * tab. What happened is written to a status file the built-in ahafrog-python
 * extension reads, so a notebook says why there are no kernels instead of
 * offering the marketplace.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};
Ahafrog.AI.Coding = Ahafrog.AI.Coding || {};

Ahafrog.AI.Coding.Extensions = new function () {
	const MARKER = 'ahafrog-managed';
	const GALLERY = 'https://open-vsx.org/api';
	const STATUS_FILE = 'ahafrog-python-setup.json';
	const INSTALL_TIMEOUT_MS = 2 * 60 * 1000;

	// Pack members of the two are included; Pylance is not on Open VSX, and
	// vscode-python-envs and debugpy are optional (envs needs VS Code 1.110)
	const PYTHON_EXTENSIONS = [
		{
			id: 'ms-python.python',
			version: '2026.4.0',
			sha256: '232aeafb01f069824fdd92d3e628c1c442bbcfa1d3cc945ff97076340bb2b4a6',
		},
		{
			id: 'ms-toolsai.jupyter',
			version: '2025.3.0',
			sha256: 'f9c1bc5a9cdc28c1696655cba7bc2906782c7f995124b170eb974303a826a356',
		},
		{
			id: 'ms-toolsai.jupyter-renderers',
			version: '1.3.0',
			sha256: 'd09f6c517a8090a932bb4e2c31bcb2de34ddb2a71133477f6c47f28f36eb76ae',
		},
		{
			id: 'ms-toolsai.jupyter-keymap',
			version: '1.1.2',
			sha256: '3d2998929bb43156f3b428116aee290543c437875df616ec755692219b4afa17',
		},
		{
			id: 'ms-toolsai.vscode-jupyter-cell-tags',
			version: '0.1.9',
			sha256: '7cd43af55cf562a001dc475e92d9f3fd4b7173011adca0c02da22fbf891c274b',
		},
		{
			id: 'ms-toolsai.vscode-jupyter-slideshow',
			version: '0.1.6',
			sha256: '5b8dee0d569b7e0990bb4847c34748cdc0102078779351ed415d9d71cfa3e945',
		},
	];

	// Where conda usually lives on a Mac or Linux box. The Python extension
	// also reads ~/.conda/environments.txt, but a GUI app's PATH has no conda
	// on it, so naming the binary is what makes envs created later show up
	const CONDA_ROOTS = [
		'/opt/anaconda3',
		'/opt/miniconda3',
		'/opt/miniforge3',
		'/opt/homebrew/anaconda3',
		'/opt/homebrew/Caskroom/miniforge/base',
		'/opt/homebrew/Caskroom/miniconda/base',
		'/usr/local/anaconda3',
		'/usr/local/miniconda3',
		'~/anaconda3',
		'~/miniconda3',
		'~/miniforge3',
		'~/mambaforge',
		'~/opt/anaconda3',
		'~/opt/miniconda3',
	];

	/** @type {Promise<Boolean>|null} */
	let pending = null;

	this.PYTHON_EXTENSIONS = PYTHON_EXTENSIONS;

	/**
	 * The folder the server keeps its extensions and machine settings in.
	 *
	 * Mirrors the shell's own rule (product.ts): serverDataFolderName from
	 * product.json, with "-dev" when running out of sources, as we always do.
	 *
	 * @param {String} codingRoot - features/experiment/coding/shell
	 * @return {Promise<String>}
	 */
	this.serverDataDir = async function (codingRoot) {
		let name = '.vscode-remote';
		try {
			let product = await IOUtils.readJSON(PathUtils.join(codingRoot, 'product.json'));
			if (product.serverDataFolderName) {
				name = product.serverDataFolderName + '-dev';
			}
		}
		catch (e) {
			Zotero.debug('Coding.Extensions: no product.json: ' + e, 2);
		}
		return PathUtils.join(this._home(), name);
	};

	/**
	 * @param {String} serverDir
	 * @return {String}
	 */
	this.statusPath = function (serverDir) {
		return PathUtils.join(serverDir, STATUS_FILE);
	};

	/**
	 * Make sure the notebook extensions are installed. One run at a time;
	 * callers during a run share it.
	 *
	 * @param {Object} opts
	 * @param {String} opts.nodeBin
	 * @param {String} opts.serverMain - <shell>/out/server-main.js
	 * @param {String} opts.serverDir - from serverDataDir()
	 * @return {Promise<Boolean>} true when everything is in place
	 */
	this.ensure = function (opts) {
		if (!pending) {
			pending = this._ensure(opts).finally(() => {
				pending = null;
			});
		}
		return pending;
	};

	this._ensure = async function ({ nodeBin, serverMain, serverDir }) {
		try {
			await this.writeMachineSettings(serverDir);
		}
		catch (e) {
			Zotero.logError(e);
		}

		let missing = await this.missing(serverDir);
		if (!missing.length) {
			await this._writeStatus(serverDir, { state: 'ready' });
			return true;
		}
		await this._writeStatus(serverDir, {
			state: 'installing',
			extensions: missing.map(e => e.id),
		});
		try {
			let cacheDir = PathUtils.join(serverDir, 'ahafrog-vsix');
			await IOUtils.makeDirectory(cacheDir, { ignoreExisting: true });
			let files = [];
			for (let ext of missing) {
				files.push(await this._fetch(ext, cacheDir));
			}
			await this._install({ nodeBin, serverMain, serverDir, files });
			let still = await this.missing(serverDir);
			if (still.length) {
				throw new Error('not installed: ' + still.map(e => e.id).join(', '));
			}
			await this._writeStatus(serverDir, { state: 'ready' });
			return true;
		}
		catch (e) {
			Zotero.debug('Coding.Extensions: install failed: ' + e, 1);
			await this._writeStatus(serverDir, {
				state: 'failed',
				error: this._describeError(e),
			});
			return false;
		}
	};

	/**
	 * The pinned extensions not in the server's extensions folder. Any
	 * installed version counts: one the researcher updated is theirs.
	 *
	 * @param {String} serverDir
	 * @return {Promise<Object[]>}
	 */
	this.missing = async function (serverDir) {
		let installed = new Set();
		try {
			let list = await IOUtils.readJSON(PathUtils.join(serverDir, 'extensions', 'extensions.json'));
			for (let entry of list) {
				if (entry?.identifier?.id) {
					installed.add(entry.identifier.id.toLowerCase());
				}
			}
		}
		catch (e) {
			// No extensions folder yet: the server makes it on first start
		}
		return PYTHON_EXTENSIONS.filter(e => !installed.has(e.id));
	};

	/**
	 * Name conda in the server's machine settings.
	 *
	 * python.condaPath is a machine-scoped setting, so the workspace's
	 * .vscode/settings.json cannot carry it. Like the agent files
	 * (agents.js), the file is written only when absent or ours; when ours,
	 * only our keys change, so remote settings changed in the workbench stay.
	 *
	 * @param {String} serverDir
	 * @return {Promise<Boolean>} false when the file is the researcher's or
	 *     there is no conda
	 */
	this.writeMachineSettings = async function (serverDir) {
		let conda = await this.findConda();
		if (!conda) {
			return false;
		}
		let dir = PathUtils.join(serverDir, 'data', 'Machine');
		let path = PathUtils.join(dir, 'settings.json');
		let settings = {};
		try {
			let existing = await IOUtils.readUTF8(path);
			if (!existing.includes(MARKER)) {
				return false;
			}
			settings = JSON.parse(existing);
		}
		catch (e) {
			if (!DOMException.isInstance(e) || e.name != 'NotFoundError') {
				// Ours but not plain JSON any more (comments added by hand):
				// leave it alone
				Zotero.debug('Coding.Extensions: machine settings unreadable: ' + e, 2);
				return false;
			}
		}
		settings[MARKER] = 'written by AhaFrog-Research; delete this key to keep your own edits';
		settings['python.condaPath'] = conda;
		await IOUtils.makeDirectory(dir, { ignoreExisting: true });
		await IOUtils.writeJSON(path, settings);
		return true;
	};

	/**
	 * @return {Promise<String|null>} the conda binary, if any
	 */
	this.findConda = async function () {
		let candidates = [];
		try {
			let fromEnv = Services.env.get('CONDA_EXE');
			if (fromEnv) {
				candidates.push(fromEnv);
			}
		}
		catch (e) {}
		let home = this._home();
		for (let root of CONDA_ROOTS) {
			if (root.startsWith('~/')) {
				root = PathUtils.join(home, root.slice(2));
			}
			candidates.push(PathUtils.join(root, Zotero.isWin ? 'Scripts' : 'bin', Zotero.isWin ? 'conda.exe' : 'conda'));
		}
		for (let candidate of candidates) {
			try {
				if (await IOUtils.exists(candidate)) {
					return candidate;
				}
			}
			catch (e) {}
		}
		return null;
	};

	/**
	 * A cached VSIX if it checks out, else a fresh one from Open VSX.
	 *
	 * @param {Object} ext - one of PYTHON_EXTENSIONS
	 * @param {String} cacheDir
	 * @return {Promise<String>} path to the verified .vsix
	 */
	this._fetch = async function (ext, cacheDir) {
		let file = ext.id + '-' + ext.version + '.vsix';
		let path = PathUtils.join(cacheDir, file);
		if ((await IOUtils.exists(path)) && this._sha256(path) == ext.sha256) {
			return path;
		}
		let [namespace, name] = ext.id.split('.');
		let url = `${GALLERY}/${namespace}/${name}/${ext.version}/file/${file}`;
		let partial = path + '.part';
		await Zotero.HTTP.download(url, partial, { timeout: 60 * 1000 });
		let hash = this._sha256(partial);
		if (hash != ext.sha256) {
			await IOUtils.remove(partial, { ignoreAbsent: true });
			throw new Error(file + ' does not match its checksum');
		}
		await IOUtils.move(partial, path);
		return path;
	};

	/**
	 * Run the server's CLI install.
	 *
	 * Into the same --server-data-dir the server is started with. Pack
	 * dependencies are skipped: the gallery in product.json is not where
	 * these came from, and the pinned list already names the pack members.
	 */
	this._install = async function ({ nodeBin, serverMain, serverDir, files }) {
		let { Subprocess } = ChromeUtils.importESModule(
			'resource://gre/modules/Subprocess.sys.mjs'
		);
		let args = [serverMain, '--server-data-dir', serverDir, '--do-not-include-pack-dependencies'];
		for (let file of files) {
			args.push('--install-extension', file);
		}
		let proc = await Subprocess.call({
			command: nodeBin,
			arguments: args,
			environment: {
				NODE_ENV: 'development',
				VSCODE_DEV: '1',
				ELECTRON_RUN_AS_NODE: null,
			},
			environmentAppend: true,
			stderr: 'stdout',
		});
		let output = '';
		let drain = (async () => {
			let chunk;
			while ((chunk = await proc.stdout.readString())) {
				output += chunk;
			}
		})();
		let timer;
		let timeout = new Promise((resolve, reject) => {
			timer = setTimeout(() => {
				proc.kill();
				reject(new Error('extension install timed out'));
			}, INSTALL_TIMEOUT_MS);
		});
		try {
			let { exitCode } = await Promise.race([proc.wait(), timeout]);
			await drain;
			Zotero.debug('Coding.Extensions: ' + output.trim());
			if (exitCode) {
				let failed = output.split('\n').filter(l => /fail|error/i.test(l)).join(' ');
				throw new Error(failed || ('extension install exited with ' + exitCode));
			}
		}
		finally {
			clearTimeout(timer);
		}
	};

	/**
	 * @param {Error} e
	 * @return {String}
	 */
	this._describeError = function (e) {
		// fetch() rejects with a bare TypeError ("NetworkError when
		// attempting to fetch resource") when there is no route at all
		if (e instanceof Zotero.HTTP.BrowserOfflineException
				|| e instanceof Zotero.HTTP.TimeoutException
				|| /NetworkError|NS_ERROR_(UNKNOWN_HOST|NET_|CONNECTION|OFFLINE)/.test(String(e))) {
			return 'offline';
		}
		return e.message || String(e);
	};

	this._writeStatus = async function (serverDir, status) {
		try {
			await IOUtils.makeDirectory(serverDir, { ignoreExisting: true });
			await IOUtils.writeJSON(this.statusPath(serverDir), Object.assign(status, { at: Date.now() }));
		}
		catch (e) {
			Zotero.logError(e);
		}
	};

	/**
	 * @param {String} path
	 * @return {String} lowercase hex
	 */
	this._sha256 = function (path) {
		let ch = Cc['@mozilla.org/security/hash;1'].createInstance(Ci.nsICryptoHash);
		ch.init(ch.SHA256);
		let stream = Cc['@mozilla.org/network/file-input-stream;1']
			.createInstance(Ci.nsIFileInputStream);
		stream.init(Zotero.File.pathToFile(path), -1, -1, Ci.nsIFileInputStream.CLOSE_ON_EOF);
		try {
			ch.updateFromStream(stream, -1);
		}
		finally {
			stream.close();
		}
		let bytes = ch.finish(false);
		return Array.from(bytes, c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
	};

	this._home = function () {
		return Services.dirsvc.get('Home', Ci.nsIFile).path;
	};
};
