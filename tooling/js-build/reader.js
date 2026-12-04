'use strict';

const fs = require('fs-extra');
const path = require('path');
const {
	execInModule, findEmptySubmodules, getModuleSignature, getSignatures, installModuleDeps,
	writeSignatures, onSuccess, onError
} = require('./utils');
const { READER_DIR, BUILD_DIR } = require('./paths');

const submodules = ['pdfjs/pdf.js', 'epubjs/epub.js', 'structured-document-text'];

// Built from source rather than fetched from Zotero's CI -- see the note in note-editor.js
async function getReader(signatures) {
	const t1 = Date.now();

	const modulePath = READER_DIR;
	const targetDir = path.join(BUILD_DIR, 'resource', 'reader');
	const prebuiltDir = path.join(modulePath, 'build', 'zotero');

	// pdf.js and friends are nested submodules, so a checkout assembled from zip
	// downloads can't compile the reader. Ship whatever is already in reader/build
	// instead: without this the app still starts, but the item pane's attachment
	// preview points at a reader.html that doesn't exist and renders a file-not-found
	// page. Only give up entirely when there's no prebuilt output either.
	let emptySubmodules = await findEmptySubmodules(modulePath, submodules);
	if (emptySubmodules.length) {
		if (!(await fs.pathExists(path.join(prebuiltDir, 'reader.html')))) {
			console.log(`[reader] skipped -- not checked out: ${emptySubmodules.join(', ')}`);
			return { action: 'reader', count: 0, totalCount: 0, processingTime: Date.now() - t1 };
		}
		console.log(`[reader] using prebuilt output -- can't build from source without `
			+ emptySubmodules.join(', '));
		await fs.remove(targetDir);
		await fs.copy(prebuiltDir, targetDir);
		let count = (await fs.readdir(targetDir)).length;
		return { action: 'reader', count, totalCount: count, processingTime: Date.now() - t1 };
	}

	const signature = await getModuleSignature(modulePath);

	if (!('reader' in signatures) || signatures.reader.signature !== signature) {
		const lockSignature = await installModuleDeps(
			modulePath, signatures.reader?.lockSignature
		);
		await execInModule('npm run build:zotero', modulePath);

		if (!(await fs.pathExists(path.join(modulePath, 'build', 'zotero', 'pdf', 'build', 'pdf.mjs')))) {
			throw new Error('pdf.js build failed to produce output');
		}

		await fs.remove(targetDir);
		await fs.copy(path.join(modulePath, 'build', 'zotero'), targetDir);

		signatures.reader = { signature, lockSignature };
	}

	const t2 = Date.now();

	return {
		action: 'reader',
		count: 1,
		totalCount: 1,
		processingTime: t2 - t1
	};
}

module.exports = getReader;

if (require.main === module) {
	(async () => {
		try {
			const signatures = await getSignatures();
			onSuccess(await getReader(signatures));
			await writeSignatures(signatures);
		}
		catch (err) {
			process.exitCode = 1;
			global.isError = true;
			onError(err);
		}
	})();
}
