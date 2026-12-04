'use strict';

/**
 * LaTeX host build: bundle host.js (CodeMirror 6 + jsdiff) with esbuild, copy
 * the page, the shared palette and the templates, and generate the Word
 * starters. pdf.js is not bundled: the host imports the reader's copy at
 * resource://zotero/reader/pdf/ at runtime.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'build', 'zotero');
const tokens = path.join(root, '..', '..', 'capture', 'shared', 'theme', 'af-tokens.css');

function copyDir(from, to) {
	fs.mkdirSync(to, { recursive: true });
	for (let entry of fs.readdirSync(from, { withFileTypes: true })) {
		let src = path.join(from, entry.name);
		let dest = path.join(to, entry.name);
		if (entry.isDirectory()) copyDir(src, dest);
		else fs.copyFileSync(src, dest);
	}
}

(async () => {
	fs.rmSync(outDir, { recursive: true, force: true });
	fs.mkdirSync(path.join(outDir, 'theme'), { recursive: true });

	await esbuild.build({
		entryPoints: [path.join(root, 'src', 'host.js')],
		outfile: path.join(outDir, 'host.js'),
		bundle: true,
		format: 'esm',
		target: 'firefox128',
		minify: true,
		legalComments: 'linked',
		// The reader's pdf.js, imported at runtime
		external: ['resource://*'],
		logLevel: 'warning',
	});

	fs.copyFileSync(path.join(root, 'src', 'index.html'), path.join(outDir, 'index.html'));
	fs.copyFileSync(path.join(root, 'src', 'host.css'), path.join(outDir, 'host.css'));
	fs.copyFileSync(tokens, path.join(outDir, 'theme', 'af-tokens.css'));
	copyDir(path.join(root, 'templates'), path.join(outDir, 'templates'));
	// The mascot's sprite strips: chrome://zotero/skin is not reachable from a
	// resource:// page, so the host gets its own copy
	let mascot = path.join(root, '..', '..', '..', 'platform', 'chrome', 'skin', 'default', 'zotero', 'mascot');
	fs.mkdirSync(path.join(outDir, 'mascot'), { recursive: true });
	for (let name of fs.readdirSync(mascot).filter(n => n.endsWith('.png'))) {
		fs.copyFileSync(path.join(mascot, name), path.join(outDir, 'mascot', name));
	}

	// Word starters, from the office host's docx package
	execFileSync(process.execPath, [path.join(root, 'scripts', 'gen-word.mjs'), path.join(outDir, 'templates', 'word')],
		{ stdio: 'inherit' });

	console.log('latex host built ->', outDir);
})().catch((e) => {
	console.error(e);
	process.exit(1);
});
