'use strict';

// 学术设计 / Academic Design: the design workspace under
// features/produce/studio/workspace -- a pnpm workspace of its own (the
// daemon, the web app it serves, and the packages both use), built here so
// `npm run build` leaves a Studio that starts, rather than one that needs a
// separate setup nobody remembers to run.
//
// Signed like the other modules, so an unchanged workspace costs a hash and
// not a three-minute web build. The install is keyed off the lockfile alone,
// for the same reason installModuleDeps() is.
//
// The app does not read anything of this from build/, and this task copies
// nothing: in a checkout the daemon resolves its resources out of the
// workspace itself (findCLI in studio/bridge/daemon.js), so there is only
// something to build, in place.
//
// Packaged builds are a separate step, because none of this can go into
// omni.ja -- the daemon is a Node process reading its own files, and nothing
// reads out of a zip. dist/app/scripts/stage_studio assembles a trimmed copy
// as a real directory inside the bundle, and build.sh calls it. So this task
// is what makes Studio work in a checkout, and stage_studio is what makes it
// work for everyone else.

const colors = require('colors/safe');
const fs = require('fs-extra');
const path = require('path');
const crypto = require('crypto');
const {
	execInModule, getSignatures, writeSignatures, onSuccess, onError
} = require('./utils');
const { ROOT } = require('./paths');

const WORKSPACE_DIR = path.join(ROOT, 'features', 'produce', 'studio', 'workspace');
// What gets built; resource folders (skills, design-systems, ...) are read as
// they are and do not need to invalidate a build
const SOURCE_DIRS = ['apps/daemon', 'apps/web', 'packages'];
// Build output inside those -- getModuleSignature() would count it, and every
// build would then invalidate the next one
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'out', '.next', '.turbo', 'coverage']);

async function signDir(hash, root, dir = root) {
	let entries = (await fs.readdir(dir, { withFileTypes: true }))
		.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
	for (let entry of entries) {
		let full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			if (!IGNORED_DIRS.has(entry.name)) {
				await signDir(hash, root, full);
			}
		}
		else if (entry.isFile() && !entry.name.endsWith('.tsbuildinfo')) {
			let stats = await fs.stat(full);
			let key = path.relative(root, full).split(path.sep).join('/');
			hash.update(`${key}\0${stats.mtimeMs}\0${stats.size}\n`);
		}
	}
}

async function lockSignature() {
	let lock = await fs.readFile(path.join(WORKSPACE_DIR, 'pnpm-lock.yaml'));
	return crypto.createHash('sha256').update(lock).digest('hex');
}

async function getStudio(signatures) {
	const t1 = Date.now();
	if (!await fs.pathExists(path.join(WORKSPACE_DIR, 'package.json'))) {
		// A checkout without the workspace still builds an app -- without Studio
		return { action: 'studio', count: 0, totalCount: 0, processingTime: 0 };
	}
	let hash = crypto.createHash('sha256');
	for (let dir of SOURCE_DIRS) {
		await signDir(hash, WORKSPACE_DIR, path.join(WORKSPACE_DIR, dir));
	}
	const signature = hash.digest('hex');
	const previous = signatures.studio || {};
	const built = await fs.pathExists(path.join(WORKSPACE_DIR, 'apps', 'daemon', 'dist', 'cli.js'))
		&& await fs.pathExists(path.join(WORKSPACE_DIR, 'apps', 'web', 'out', 'index.html'));
	if (previous.signature === signature && built) {
		return { action: 'studio', count: 0, totalCount: 1, processingTime: Date.now() - t1 };
	}

	const lock = await lockSignature();
	try {
		if (previous.lockSignature !== lock
				|| !await fs.pathExists(path.join(WORKSPACE_DIR, 'node_modules'))) {
			// Its postinstall builds every package and the daemon
			await execInModule('pnpm install --frozen-lockfile --prefer-offline', WORKSPACE_DIR);
		}
		else {
			await execInModule('pnpm --filter "./packages/**" --filter @open-design/daemon -r run build', WORKSPACE_DIR);
		}
		await execInModule('pnpm --filter @open-design/web build', WORKSPACE_DIR);
	}
	catch (e) {
		// The rest of the app does not depend on Studio, and failing the whole
		// build over it (no pnpm, no network for a first install) would stop
		// every other surface too. Said loudly, not recorded as built, so the
		// next build tries again.
		let said = String(e.stderr || e.message || e).trim()
			.split('\n')
			.slice(-15)
			.join('\n');
		console.error(colors.red('Studio workspace was not built -- 学术设计 will be unavailable:\n' + said));
		return { action: 'studio', count: 0, totalCount: 1, processingTime: Date.now() - t1 };
	}
	// The web build writes source maps for upstream's crash reporting, which
	// this app does not use; they are most of out/'s size
	await removeSourceMaps(path.join(WORKSPACE_DIR, 'apps', 'web', 'out'));

	signatures.studio = { signature, lockSignature: lock };
	return { action: 'studio', count: 1, totalCount: 1, processingTime: Date.now() - t1 };
}

async function removeSourceMaps(dir) {
	for (let entry of await fs.readdir(dir, { withFileTypes: true })) {
		let full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			await removeSourceMaps(full);
		}
		else if (entry.name.endsWith('.map')) {
			await fs.remove(full);
		}
	}
}

module.exports = getStudio;

if (require.main === module) {
	(async () => {
		try {
			const signatures = await getSignatures();
			onSuccess(await getStudio(signatures));
			await writeSignatures(signatures);
		}
		catch (err) {
			process.exitCode = 1;
			global.isError = true;
			onError(err);
		}
	})();
}
