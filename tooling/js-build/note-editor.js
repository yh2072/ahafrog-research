'use strict';

const fs = require('fs-extra');
const path = require('path');
const {
	execInModule, getModuleSignature, getSignatures, installModuleDeps, writeSignatures,
	onSuccess, onError
} = require('./utils');
const { NOTE_EDITOR_DIR, BUILD_DIR } = require('./paths');

// This checkout has no git metadata, so the upstream flow -- resolve the submodule's
// commit hash, then fetch a matching prebuilt bundle from Zotero's CI -- can't run. We
// build from source instead, which is what we want anyway: a downloaded bundle would
// overwrite local changes to the editor.
async function getZoteroNoteEditor(signatures) {
	const t1 = Date.now();

	const modulePath = NOTE_EDITOR_DIR;
	const signature = await getModuleSignature(modulePath);

	if (!('note-editor' in signatures) || signatures['note-editor'].signature !== signature) {
		const targetDir = path.join(BUILD_DIR, 'resource', 'note-editor');

		const lockSignature = await installModuleDeps(
			modulePath, signatures['note-editor']?.lockSignature
		);
		await execInModule('npm run build', modulePath);

		await fs.remove(targetDir);
		await fs.copy(path.join(modulePath, 'build', 'zotero'), targetDir);

		signatures['note-editor'] = { signature, lockSignature };
	}

	const t2 = Date.now();

	return {
		action: 'note-editor',
		count: 1,
		totalCount: 1,
		processingTime: t2 - t1
	};
}

module.exports = getZoteroNoteEditor;

if (require.main === module) {
	(async () => {
		try {
			const signatures = await getSignatures();
			onSuccess(await getZoteroNoteEditor(signatures));
			await writeSignatures(signatures);
		}
		catch (err) {
			process.exitCode = 1;
			global.isError = true;
			onError(err);
		}
	})();
}
