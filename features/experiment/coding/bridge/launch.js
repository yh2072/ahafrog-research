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
 * Launch Ahafrog Coding with a workspace folder.
 *
 * Pref `ahafrog.codingBinary` may point at:
 * - `features/experiment/coding/shell/scripts/code.sh` / `code.bat` (dev launcher), or
 * - a packaged Electron binary that accepts a folder path.
 *
 * Dev note: `code.sh` needs `node` on PATH and runs preLaunch. Zotero's
 * Subprocess environment usually has a minimal PATH (no nvm), so when the
 * pref points at `code.sh` we prefer launching `.build/electron/…/Electron`
 * directly with `VSCODE_SKIP_PRELAUNCH=1`.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};
Ahafrog.AI.Coding = Ahafrog.AI.Coding || {};

Ahafrog.AI.Coding.Launch = new function () {
	const PREF = 'ahafrog.codingBinary';

	/**
	 * Resolve Ahafrog Coding launcher (code.sh / code.bat / binary).
	 *
	 * Order: pref → sibling coding/scripts next to the profile when the
	 * profile lives in the monorepo (`.ahafrog-dev-profile`).
	 *
	 * @return {String|null}
	 */
	this.getBinaryPath = function () {
		let configured = null;
		try {
			if (Zotero.Prefs.prefHasUserValue(PREF)) {
				configured = Zotero.Prefs.get(PREF);
			}
		}
		catch (e) {}
		if (configured) {
			return configured;
		}
		return this.shellScript(Zotero.isWin ? 'code.bat' : 'code.sh');
	};

	/**
	 * A script in this repo's Coding shell, found from where the app is
	 * rather than configured by hand.
	 *
	 * The shell is not inside the packaged app -- nothing in dist/app/scripts
	 * copies it -- so a build has to find the checkout it came from. This
	 * used to look in one place only, beside the profile, which works for the
	 * dev profile in the repo (<repo>/.ahafrog-dev-profile) and for nothing
	 * else. The app a person actually runs keeps its profile under
	 * Application Support, so the lookup failed there and Coding would not
	 * start until someone set ahafrog.codingBinary by hand -- once per
	 * profile, and again whenever the checkout moved.
	 *
	 * So walk up from the application directory too. A dev build runs from
	 * <repo>/dist/app/staging/AhaFrog-Research.app/Contents/Resources, and
	 * some ancestor of that is the repo. Server.getServerScriptPath has done
	 * this since it was written, for its own script, with the same reasoning
	 * in its own comment; this is that walk, shared rather than copied.
	 *
	 * An app installed somewhere else has no such ancestor and gets null,
	 * which is the honest answer: its shell has to be pointed at.
	 *
	 * @param {String} name - e.g. 'code.sh', 'code-server.sh'
	 * @return {String|null}
	 */
	this.shellScript = function (name) {
		for (let base of shellBases()) {
			try {
				let candidate = PathUtils.join(
					base, 'features', 'experiment', 'coding', 'shell', 'scripts', name);
				if (Zotero.File.pathToFile(candidate).exists()) {
					return candidate;
				}
			}
			catch {}
		}
		// Last, the copy a packaged build carries (dist/app/scripts/stage_coding):
		// a checkout, when there is one, is what the developer is changing
		try {
			let bundled = PathUtils.join(this.bundledShell(), 'scripts', name);
			if (Zotero.File.pathToFile(bundled).exists()) {
				return bundled;
			}
		}
		catch {}
		return null;
	};

	/**
	 * Where a packaged build keeps its Coding shell: <app>/Contents/Resources/
	 * coding/shell, beside Studio (GreD is Contents/Resources).
	 *
	 * @return {String}
	 */
	this.bundledShell = function () {
		return PathUtils.join(Services.dirsvc.get('GreD', Ci.nsIFile).path, 'coding', 'shell');
	};

	/** Where a shell checkout might be, nearest first. */
	function shellBases() {
		let bases = [];
		// The checkout this build was made from, recorded by dist/app/build.sh:
		// the only way a copy installed in /Applications finds its shell
		try {
			let checkout = Zotero.Prefs.get('ahafrog.coding.checkout');
			if (checkout) {
				bases.push(checkout);
			}
		}
		catch {}
		try {
			bases.push(PathUtils.parent(Zotero.Profile.dir));
		}
		catch {}
		try {
			let dir = Services.dirsvc.get('GreD', Ci.nsIFile).path;
			while (dir) {
				bases.push(dir);
				let parent = PathUtils.parent(dir);
				if (!parent || parent == dir) {
					break;
				}
				dir = parent;
			}
		}
		catch {}
		return bases;
	}

	/**
	 * If `bin` is features/experiment/coding/shell/scripts/code.sh|bat, return paths for a direct
	 * Electron launch that does not require node on PATH.
	 *
	 * @param {String} bin
	 * @return {{ codingRoot: String, electron: String }|null}
	 */
	this.resolveDevElectron = function (bin) {
		if (!bin) {
			return null;
		}
		let base = PathUtils.filename(bin).toLowerCase();
		if (base !== 'code.sh' && base !== 'code.bat') {
			return null;
		}
		let scriptsDir = PathUtils.parent(bin);
		let codingRoot = PathUtils.parent(scriptsDir);
		if (PathUtils.filename(scriptsDir) !== 'scripts') {
			return null;
		}
		let electron = this.devElectronPath(codingRoot);
		try {
			if (!electron || !Zotero.File.pathToFile(electron).exists()) {
				return null;
			}
		}
		catch (e) {
			return null;
		}
		return { codingRoot, electron };
	};

	/**
	 * Where code.sh / code.bat put Electron, for a shell checkout.
	 *
	 * The name is the shell's own, out of its product.json, and each
	 * platform's launcher takes a different field of it: code.sh reads
	 * nameLong on macOS and applicationName elsewhere, code.bat reads
	 * nameShort. This used to guess "Ahafrog" for all three, which matched
	 * none of them -- the shell is branded "AhaFrog Research" -- so Electron
	 * was never found, resolveDevElectron always returned null, and every
	 * launch went through code.sh. That is the path this exists to avoid,
	 * for the reason in this file's own header: it needs node on PATH, and
	 * a Subprocess environment often has none.
	 *
	 * @param {String} codingRoot - the shell checkout
	 * @return {String|null} null when product.json cannot be read, because
	 *     guessing the name is what was wrong before
	 */
	this.devElectronPath = function (codingRoot) {
		let product;
		try {
			product = JSON.parse(
				Zotero.File.getContents(PathUtils.join(codingRoot, 'product.json')));
		}
		catch {
			return null;
		}
		let dir = PathUtils.join(codingRoot, '.build', 'electron');
		if (Zotero.isWin) {
			return product.nameShort
				? PathUtils.join(dir, product.nameShort + '.exe')
				: null;
		}
		if (Zotero.isMac) {
			return product.nameLong
				? PathUtils.join(dir, product.nameLong + '.app', 'Contents', 'MacOS', 'Electron')
				: null;
		}
		return product.applicationName
			? PathUtils.join(dir, product.applicationName)
			: null;
	};

	/**
	 * The environment the Coding shell is started with, as a Subprocess
	 * `environment` patch (environmentAppend: true -- null removes).
	 *
	 * Its own function so a test can read it without starting anything.
	 *
	 * @return {Object}
	 */
	this.childEnvironment = function () {
		return {
			// What this starts is Claude Code, which refuses to run when it
			// can see another session's CLAUDECODE. Environment.scrub() has
			// already emptied those at startup, but emptying is all
			// nsIEnvironment can do -- the name stays. Here it can go: null
			// is removal, and removal is what that check asks for. Nothing
			// to remove when the app was not started from a session
			...Ahafrog.Environment.removals(),
			NODE_ENV: 'development',
			VSCODE_DEV: '1',
			VSCODE_CLI: '1',
			VSCODE_SKIP_PRELAUNCH: '1',
			ELECTRON_ENABLE_LOGGING: '1',
			// Parent shells (e.g. Cursor) often set this; it makes Electron
			// run as Node and the GUI never appears. null removes the var
			// when environmentAppend is true (Subprocess API).
			ELECTRON_RUN_AS_NODE: null,
		};
	};

	/**
	 * @param {String} workspacePath
	 * @return {Promise<void>}
	 */
	this.openFolder = async function (workspacePath) {
		let bin = this.getBinaryPath();
		if (!bin) {
			throw new Error('Ahafrog coding binary not configured (pref ahafrog.codingBinary)');
		}
		if (!(await IOUtils.exists(bin))) {
			throw new Error('Ahafrog coding binary not found: ' + bin);
		}

		let { Subprocess } = ChromeUtils.importESModule('resource://gre/modules/Subprocess.sys.mjs');
		let dev = this.resolveDevElectron(bin);
		let command;
		let args;
		let environment = this.childEnvironment();

		if (dev) {
			// App root first (VSCODE_DEV), then workspace folder to open.
			// Use env -u so ELECTRON_RUN_AS_NODE from the parent process
			// (common under Cursor / CI) cannot force Electron into Node mode.
			command = '/usr/bin/env';
			args = [
				'-u', 'ELECTRON_RUN_AS_NODE',
				dev.electron,
				dev.codingRoot,
				'--disable-extension=vscode.vscode-api-tests',
				workspacePath,
			];
			Zotero.debug('Ahafrog Coding: launching Electron directly: '
				+ dev.electron + ' ' + workspacePath);
		}
		else if (!Zotero.isWin && bin.toLowerCase().endsWith('.sh')) {
			// Shell script without a resolvable Electron -- run via bash so
			// shebang / exec bit quirks do not matter.
			command = '/bin/bash';
			args = [bin, workspacePath];
			Zotero.debug('Ahafrog Coding: launching via bash: ' + bin);
		}
		else {
			command = bin;
			args = [workspacePath];
			Zotero.debug('Ahafrog Coding: launching binary: ' + bin);
		}

		try {
			await Subprocess.call({
				command,
				arguments: args,
				environment,
				environmentAppend: true,
				// Long-lived GUI -- do not block on pipe buffers
				stdout: 'ignore',
				stderr: 'ignore',
			});
		}
		catch (e) {
			Zotero.logError(e);
			throw new Error('Failed to launch Ahafrog Coding: ' + (e.message || e));
		}
	};
};
