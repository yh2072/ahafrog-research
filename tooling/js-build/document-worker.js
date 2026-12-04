'use strict';

const fs = require('fs-extra');
const path = require('path');
const {
	execInModule, findEmptySubmodules, getModuleSignature, getSignatures, installModuleDeps,
	writeSignatures, onSuccess, onError
} = require('./utils');
const { DOCUMENT_WORKER_DIR, BUILD_DIR } = require('./paths');

const sharedAssetDirs = ['cmaps', 'standard_fonts'];
const requiredFiles = ['worker.js', 'metadata.json', 'structured-document-text.js'];
const submodules = ['pdf.js', 'structured-document-text'];

// Built from source rather than fetched from Zotero's CI -- see the note in note-editor.js
async function getDocumentWorker(signatures) {
	const t1 = Date.now();

	const modulePath = DOCUMENT_WORKER_DIR;
	const targetDir = path.join(BUILD_DIR, 'resource', 'document-worker');
	const prebuiltDir = path.join(modulePath, 'build');

	// Same fallback as the reader: pdf.js is a nested submodule, so a checkout made from
	// zip downloads can't compile this. Without a worker, PDF text extraction is gone --
	// which takes metadata retrieval and full-text indexing with it -- so fall back to
	// whatever prebuilt output is on hand before giving up.
	let emptySubmodules = await findEmptySubmodules(modulePath, submodules);
	if (emptySubmodules.length) {
		if (!(await fs.pathExists(path.join(prebuiltDir, 'worker.js')))) {
			console.log(`[document-worker] skipped -- not checked out: ${emptySubmodules.join(', ')}`);
			return {
				action: 'document-worker',
				count: 0,
				totalCount: 0,
				processingTime: Date.now() - t1
			};
		}
		console.log('[document-worker] using prebuilt output -- can\'t build from source '
			+ `without ${emptySubmodules.join(', ')}`);
		await fs.remove(targetDir);
		await fs.copy(prebuiltDir, targetDir);
		let count = (await fs.readdir(targetDir)).length;
		return {
			action: 'document-worker',
			count,
			totalCount: count,
			processingTime: Date.now() - t1
		};
	}

	const signature = await getModuleSignature(modulePath);

	if (!('document-worker' in signatures)
			|| signatures['document-worker'].signature !== signature
			|| !(await isBuildReady(targetDir))) {
		const lockSignature = await installModuleDeps(
			modulePath, signatures['document-worker']?.lockSignature
		);
		await execInModule('npm run build', modulePath);

		await fs.remove(targetDir);
		await fs.copy(path.join(modulePath, 'build'), targetDir);

		let missingFiles = await getMissingFiles(targetDir);
		if (missingFiles.length) {
			throw new Error(`Local document-worker build is missing ${missingFiles.join(', ')}`);
		}
		signatures['document-worker'] = { signature, lockSignature };
	}

	for (let dir of sharedAssetDirs) {
		await fs.remove(path.join(targetDir, dir));
	}

	const t2 = Date.now();

	return {
		action: 'document-worker',
		count: 1,
		totalCount: 1,
		processingTime: t2 - t1
	};
}

async function isBuildReady(targetDir) {
	return !(await getMissingFiles(targetDir)).length;
}

async function getMissingFiles(targetDir) {
	let missingFiles = [];
	for (let file of requiredFiles) {
		if (!(await fs.pathExists(path.join(targetDir, file)))) {
			missingFiles.push(file);
		}
	}
	return missingFiles;
}

module.exports = getDocumentWorker;

if (require.main === module) {
	(async () => {
		try {
			const signatures = await getSignatures();
			onSuccess(await getDocumentWorker(signatures));
			await writeSignatures(signatures);
		}
		catch (err) {
			process.exitCode = 1;
			global.isError = true;
			onError(err);
		}
	})();
}
