'use strict';

const fs = require('fs-extra');
const path = require('path');
const {
	execInModule, getModuleSignature, getSignatures, installModuleDeps, lockFileSignature,
	writeSignatures, onSuccess, onError
} = require('./utils');
const { LATEX_HOST_DIR, OFFICE_HOST_DIR, BUILD_DIR, ROOT } = require('./paths');

// The LaTeX host (features/produce/latex): CodeMirror + templates. It copies
// the shared palette in, so a palette change rebuilds it
const TOKENS = path.join(ROOT, 'features', 'capture', 'shared', 'theme', 'af-tokens.css');

async function getLaTeX(signatures) {
	const t1 = Date.now();
	const modulePath = LATEX_HOST_DIR;
	const tokenStat = await fs.stat(TOKENS);
	const signature = await getModuleSignature(modulePath)
		+ ':' + tokenStat.mtimeMs + ':' + tokenStat.size
		// The Word templates are generated with the office host's copy of docx,
		// so its version is part of what this host's output depends on
		+ ':' + await lockFileSignature(OFFICE_HOST_DIR);
	if (!('latex' in signatures) || signatures['latex'].signature !== signature) {
		const targetDir = path.join(BUILD_DIR, 'resource', 'latex');
		// This host has a dependency tree of its own and nothing else installs
		// it, so a clean clone used to fail here with a bare "Cannot find
		// module" -- and take the whole build down with it, since build.js runs
		// the module tasks in one Promise.all
		const lockSignature = await installModuleDeps(
			modulePath, signatures.latex?.lockSignature
		);
		// scripts/gen-word.mjs builds the .docx starter templates with the
		// office host's `docx` (createRequire pointed at office/package.json) --
		// a deliberate choice, to avoid a second copy of a 9 MB package. But
		// that makes office's node_modules an input to THIS build, and the two
		// tasks run concurrently: ask for office's install too, and the dedupe
		// in installModuleDeps() means we wait on the one office's own task is
		// already doing rather than starting a second `npm ci` in that
		// directory. Without this, latex reached gen-word.mjs while office was
		// still installing and died on `Cannot find module 'docx'` -- whichever
		// of the two happened to be slower that run.
		await installModuleDeps(OFFICE_HOST_DIR, signatures.office?.lockSignature);
		await execInModule('npm run build', modulePath);
		await fs.remove(targetDir);
		await fs.copy(path.join(modulePath, 'build', 'zotero'), targetDir);
		signatures.latex = { signature, lockSignature };
	}
	return { action: 'latex', count: 1, totalCount: 1, processingTime: Date.now() - t1 };
}

module.exports = getLaTeX;

if (require.main === module) {
	(async () => {
		try {
			const signatures = await getSignatures();
			onSuccess(await getLaTeX(signatures));
			await writeSignatures(signatures);
		}
		catch (err) {
			process.exitCode = 1;
			global.isError = true;
			onError(err);
		}
	})();
}
