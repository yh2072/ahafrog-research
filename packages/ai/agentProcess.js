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
 * Running a local agent CLI and reading what it says.
 *
 * Three parts of the app want this: paper agents (run an agent in a paper's
 * folder), the design workspace, and the agent panel beside Draw, Documents
 * and Slides. The first grew its own copy, correct and hard-won -- the
 * comments below about zombie reaping and settle timeouts are all scar
 * tissue. The other two went through a Node daemon over HTTP instead, which
 * is the thing this app is not supposed to do.
 *
 * So the hard-won copy lives here, once, and all three call it.
 *
 * What is actually subtle, and why:
 *
 *   - **PATH.** The app is launched from the Dock with a minimal PATH, so an
 *     agent installed by nvm, Homebrew, bun, cargo or volta is simply not
 *     there. `pathEnv()` rebuilds it the way agent discovery already does.
 *   - **Reading pipes.** A `Promise.race` between `readString()` and a timer
 *     drops whatever chunk arrives after the timer wins, so the read loop
 *     owns the pipe and nothing races it.
 *   - **Knowing it exited.** Subprocess learns a process ended when a pipe it
 *     holds closes -- and every child it spawned (a background python, a dev
 *     server, multiprocessing workers) holds that pipe too. So `wait()` can
 *     hang long after the agent is gone, even after kill(). Asking `ps` and
 *     then kill()ing a dead-or-zombie pid makes Subprocess reap it and report
 *     the real exit status; a signal to a zombie does nothing.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.AgentProcess = new function () {
	// How much of an agent's output to keep in memory for a caller that
	// stops waiting for the end
	const OUTPUT_KEEP = 20000;
	// After a process exits: what its pipes still hold, but no longer than
	// this -- the rest of the output is lost rather than the caller stuck
	const SETTLE_MS = 5000;
	const EXIT_POLL_MS = 2000;

	this.OUTPUT_KEEP = OUTPUT_KEEP;
	this.SETTLE_MS = SETTLE_MS;

	function subprocess() {
		return ChromeUtils.importESModule('resource://gre/modules/Subprocess.sys.mjs').Subprocess;
	}

	this.Subprocess = subprocess;

	/**
	 * A PATH an agent can actually be found on.
	 *
	 * @param {String} [dir] - a working folder whose env/bin and .venv/bin
	 *     come first, for a project with its own Python
	 * @return {Promise<String>}
	 */
	this.pathEnv = async function (dir) {
		let dirs = [];
		if (dir) {
			dirs.push(PathUtils.join(dir, 'env', 'bin'), PathUtils.join(dir, '.venv', 'bin'));
		}
		try {
			dirs.push(...await Ahafrog.AI.Coding.Agents.searchDirs());
		}
		catch {
			dirs.push(...(Services.env.get('PATH') || '').split(':'),
				'/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin');
		}
		return [...new Set(dirs.filter(Boolean))].join(':');
	};

	/**
	 * Read a pipe to its end, line by line.
	 *
	 * @param {Object} pipe - proc.stdout / proc.stderr
	 * @param {Function} [onLine]
	 * @param {Object} [sofar] - filled with `.text`, what has arrived so far
	 * @return {Promise<String>} everything that was read (capped)
	 */
	this.readLines = async function (pipe, onLine, sofar = {}) {
		let buffer = '';
		let all = '';
		let chunk;
		while ((chunk = await pipe.readString())) {
			all += chunk;
			if (all.length > 4 * OUTPUT_KEEP) {
				all = all.slice(-2 * OUTPUT_KEEP);
			}
			sofar.text = all;
			buffer += chunk;
			let lines = buffer.split('\n');
			buffer = lines.pop();
			for (let l of lines) {
				onLine?.(l);
			}
		}
		if (buffer) {
			onLine?.(buffer);
		}
		return all;
	};

	/**
	 * Wait for the readers, but not forever.
	 *
	 * @param {Promise} reading
	 * @param {Number} [ms]
	 * @return {Promise}
	 */
	this.settle = function (reading, ms = SETTLE_MS) {
		let timer;
		return Promise.race([
			reading.catch(() => null),
			new Promise((resolve) => {
				timer = setTimeout(() => resolve(null), ms);
			})
		]).finally(() => clearTimeout(timer));
	};

	/**
	 * Is this pid still a running process (not gone, not a zombie)?
	 *
	 * @param {Number} pid
	 * @return {Promise<Boolean>}
	 */
	this.alive = async function (pid) {
		try {
			let ps = await subprocess().call({
				command: '/bin/ps',
				arguments: ['-o', 'stat=', '-p', String(pid)],
				stdout: 'pipe',
				stderr: 'pipe'
			});
			let [out] = await Promise.all([
				this.readLines(ps.stdout), this.readLines(ps.stderr), ps.wait()
			]);
			out = out.trim();
			return !!out && !out.startsWith('Z');
		}
		catch (e) {
			Zotero.debug('AgentProcess: ps failed: ' + e, 2);
			return true;
		}
	};

	/**
	 * proc.wait(), with the poll that stops a finished agent hanging on a
	 * pipe one of its own children still holds.
	 *
	 * @param {Object} proc
	 * @return {Promise<Object>} { exitCode }
	 */
	this.waitExit = function (proc) {
		let exited = false;
		let exit = proc.wait().finally(() => {
			exited = true;
		});
		(async () => {
			for (;;) {
				await Zotero.Promise.delay(EXIT_POLL_MS);
				if (exited) {
					return;
				}
				if (proc.pid && !await this.alive(proc.pid)) {
					proc.kill(0).catch(() => {});
					return;
				}
			}
		})();
		return exit;
	};

	/**
	 * Start an agent in a folder, with a PATH it can be found on.
	 *
	 * stdin is closed: every agent here takes its prompt in argv or in a file,
	 * and an open stdin is how a CLI ends up waiting for input nobody types.
	 *
	 * @param {Object} options
	 * @param {String} options.command - absolute path to the agent
	 * @param {String[]} [options.arguments]
	 * @param {String} options.workdir
	 * @param {Object} [options.environment] - added to the inherited one
	 * @return {Promise<Object>} the Subprocess process
	 */
	this.spawn = async function ({ command, arguments: args, workdir, environment }) {
		let proc = await subprocess().call({
			command,
			arguments: args || [],
			workdir,
			environment: Object.assign(
				{ PATH: await this.pathEnv(workdir) }, environment || {}
			),
			environmentAppend: true,
			stdout: 'pipe',
			stderr: 'pipe'
		});
		try {
			await proc.stdin.close();
		}
		catch {}
		return proc;
	};
};
