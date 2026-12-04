'use strict';

const fs = require('fs-extra');
const path = require('path');
const {
	execInModule, getModuleSignature, getSignatures, installModuleDeps, lockFileSignature,
	writeSignatures, onSuccess, onError
} = require('./utils');
const { CANVAS_HOST_DIR, CAPTURE_DIR, BUILD_DIR } = require('./paths');

async function getZoteroCanvas(signatures) {
	const t1 = Date.now();

	const modulePath = CANVAS_HOST_DIR;
	// features/capture's lockfile, not this host's: the dependencies live in the
	// workspace root (see CAPTURE_DIR). Folded into the signature so that
	// changing it rebuilds -- getModuleSignature only looks inside this host.
	const signature = await getModuleSignature(modulePath)
		+ ':' + await lockFileSignature(CAPTURE_DIR);

	if (!('canvas' in signatures) || signatures['canvas'].signature !== signature) {
		const targetDir = path.join(BUILD_DIR, 'resource', 'canvas');

		// scripts/build.js requires esbuild and @vanilla-extract/esbuild-plugin,
		// which are devDependencies of features/capture. This used to say "no npm
		// deps yet -- skip npm ci" and was simply left behind when the host grew
		// a bundler: the build then worked only where someone had once run npm
		// install in features/capture by hand, and a clean clone died on
		// `Cannot find module 'esbuild'` -- taking the whole build with it, since
		// build.js runs the module tasks in one Promise.all.
		const lockSignature = await installModuleDeps(
			CAPTURE_DIR, signatures.canvas?.lockSignature
		);
		await execInModule('npm run build', modulePath);

		await fs.remove(targetDir);
		await fs.copy(path.join(modulePath, 'build', 'zotero'), targetDir);

		signatures.canvas = { signature, lockSignature };
	}

	const t2 = Date.now();

	return {
		action: 'canvas',
		count: 1,
		totalCount: 1,
		processingTime: t2 - t1
	};
}

module.exports = getZoteroCanvas;

if (require.main === module) {
	(async () => {
		try {
			const signatures = await getSignatures();
			onSuccess(await getZoteroCanvas(signatures));
			await writeSignatures(signatures);
		}
		catch (err) {
			process.exitCode = 1;
			global.isError = true;
			onError(err);
		}
	})();
}
