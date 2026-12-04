/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// @ts-check

const cp = require('child_process');
const path = require('path');
const open = require('open');
const minimist = require('minimist');

async function main() {

	const args = minimist(process.argv.slice(2), {
		boolean: [
			'help',
			'launch'
		]
	});

	if (args.help) {
		console.log(
			'./scripts/code-server.sh|bat [options]\n' +
			' --launch              Opens a browser'
		);
		startServer(['--help']);
		return;
	}

	process.env['VSCODE_SERVER_PORT'] = '9888';

	const serverArgs = process.argv.slice(2).filter(v => v !== '--launch');
	const addr = await startServer(serverArgs);
	if (args['launch']) {
		open(addr);
	}
}

function startServer(programArgs) {
	return new Promise((s, e) => {
		const env = { ...process.env };
		const entryPoint = path.join(__dirname, '..', 'out', 'server-main.js');

		console.log(`Starting server: ${entryPoint} ${programArgs.join(' ')}`);
		// AhaFrog: in a process group of its own, which its extension hosts,
		// pty host and file watcher join -- so stopping it stops all of them.
		// Signalled on its own, server-main died and left those behind, with
		// launchd for a parent, one more set every time the app restarted
		const proc = cp.spawn(process.execPath, [entryPoint, ...programArgs], { env, stdio: [process.stdin, null, process.stderr], detached: true });
		// For the app, which signals the group itself when it quits
		// (Zotero.AI.Coding.Server, SERVER_GROUP_RE)
		console.log(`AhaFrog server group: ${proc.pid}`);
		proc.stdout.on('data', e => {
			const data = e.toString();
			process.stdout.write(data);
			const m = data.match(/Web UI available at (.*)/);
			if (m) {
				s(m[1]);
			}
		});

		const signalGroup = (signal) => {
			try {
				process.kill(-proc.pid, signal);
			}
			catch (e) {
				// ESRCH: nobody left in it
			}
		};
		// TERM to everyone, KILL to whoever is still there two seconds on,
		// then go: whatever we were asked, we never wait longer than that
		let stopping = false;
		const stop = (code) => {
			if (stopping) {
				return;
			}
			stopping = true;
			signalGroup('SIGTERM');
			setTimeout(() => {
				signalGroup('SIGKILL');
				process.exit(code);
			}, 2000).unref();
			const check = setInterval(() => {
				try {
					process.kill(-proc.pid, 0);
				}
				catch (e) {
					clearInterval(check);
					process.exit(code);
				}
			}, 100);
		};

		// server-main gone of itself: what it started goes too
		proc.on('exit', (code) => stop(code ?? 1));

		// AhaFrog: leave with the app. The app stops us on a clean quit, but a
		// crash or a force-quit never runs that code, and the server (plus its
		// extension hosts) then lived on with nobody to talk to -- dozens of
		// them, in the test runs that found this. When we are re-parented
		// (to launchd, pid 1) the app is gone.
		const parentPid = process.ppid;
		setInterval(() => {
			if (process.ppid !== parentPid) {
				stop(0);
			}
		}, 1000);

		// Last resort, as we exit by any other road: nothing can wait here
		process.on('exit', () => signalGroup('SIGKILL'));
		process.on('SIGINT', () => stop(128 + 2)); // https://nodejs.org/docs/v14.16.0/api/process.html#process_signal_events
		process.on('SIGTERM', () => stop(128 + 15));
		process.on('SIGHUP', () => stop(128 + 1));
	});

}

main();
