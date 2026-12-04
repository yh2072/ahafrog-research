'use strict';

const fs = require('fs-extra');
const path = require('path');
const {
	execInModule, getModuleSignature, getSignatures, installModuleDeps, lockFileSignature,
	writeSignatures, onSuccess, onError
} = require('./utils');
const { AHAFROG_NOTE_HOST_DIR, CAPTURE_DIR, BUILD_DIR } = require('./paths');

async function getZoteroAhafrogNote(signatures) {
	const t1 = Date.now();

	const modulePath = AHAFROG_NOTE_HOST_DIR;
	// features/capture's lockfile, not this host's -- see canvas.js for why
	const signature = await getModuleSignature(modulePath)
		+ ':' + await lockFileSignature(CAPTURE_DIR);

	if (!('ahafrog-note' in signatures) || signatures['ahafrog-note'].signature !== signature) {
		const targetDir = path.join(BUILD_DIR, 'resource', 'ahafrog-note');

		// Shared with the canvas host, so both tasks ask for the same install;
		// installModuleDeps() dedupes it rather than letting two `npm ci` runs
		// collide in one directory
		const lockSignature = await installModuleDeps(
			CAPTURE_DIR, signatures['ahafrog-note']?.lockSignature
		);
		await execInModule('npm run build', modulePath);

		await fs.remove(targetDir);
		await fs.copy(path.join(modulePath, 'build', 'zotero'), targetDir);

		signatures['ahafrog-note'] = { signature, lockSignature };
	}

	const t2 = Date.now();

	return {
		action: 'ahafrog-note',
		count: 1,
		totalCount: 1,
		processingTime: t2 - t1
	};
}

module.exports = getZoteroAhafrogNote;

if (require.main === module) {
	(async () => {
		try {
			const signatures = await getSignatures();
			onSuccess(await getZoteroAhafrogNote(signatures));
			await writeSignatures(signatures);
		}
		catch (err) {
			process.exitCode = 1;
			global.isError = true;
			onError(err);
		}
	})();
}
