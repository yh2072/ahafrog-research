'use strict';

const fs = require('fs-extra');
const path = require('path');
const {
	execInModule, getModuleSignature, getSignatures, installModuleDeps,
	writeSignatures, onSuccess, onError
} = require('./utils');
const { DRAW_HOST_DIR, BUILD_DIR, ROOT } = require('./paths');

// The host copies the shared palette in, so a palette change rebuilds it
const TOKENS = path.join(ROOT, 'features', 'capture', 'shared', 'theme', 'af-tokens.css');

async function getDraw(signatures) {
	const t1 = Date.now();
	const modulePath = DRAW_HOST_DIR;
	const tokenStat = await fs.stat(TOKENS);
	const signature = await getModuleSignature(modulePath)
		+ ':' + tokenStat.mtimeMs + ':' + tokenStat.size;
	if (!('draw' in signatures) || signatures['draw'].signature !== signature) {
		const targetDir = path.join(BUILD_DIR, 'resource', 'draw');
		// This host has a dependency tree of its own and nothing else installs
		// it, so a clean clone used to fail here with a bare "Cannot find
		// module" -- and take the whole build down with it, since build.js runs
		// the module tasks in one Promise.all
		const lockSignature = await installModuleDeps(
			modulePath, signatures.draw?.lockSignature
		);
		await execInModule('npm run build', modulePath);
		await fs.remove(targetDir);
		await fs.copy(path.join(modulePath, 'build', 'zotero'), targetDir);
		signatures.draw = { signature, lockSignature };
	}
	return { action: 'draw', count: 1, totalCount: 1, processingTime: Date.now() - t1 };
}

module.exports = getDraw;

if (require.main === module) {
	(async () => {
		try {
			const signatures = await getSignatures();
			onSuccess(await getDraw(signatures));
			await writeSignatures(signatures);
		}
		catch (err) {
			process.exitCode = 1;
			global.isError = true;
			onError(err);
		}
	})();
}
