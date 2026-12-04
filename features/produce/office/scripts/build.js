'use strict';

/**
 * Office host build -- bundles src/boot.ts (Univer + the format converters)
 * into build/zotero/, which js-build copies to resource://zotero/office/.
 *
 * One bundle for all three kinds: the host picks docs, sheets or slides from
 * its ?kind= parameter, and a tab only ever loads one.
 */

const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const srcDir = path.join(root, 'src');
const outDir = path.join(root, 'build', 'zotero');
const tokens = path.join(root, '..', '..', 'capture', 'shared', 'theme', 'af-tokens.css');

(async () => {
	fs.rmSync(outDir, { recursive: true, force: true });
	fs.mkdirSync(path.join(outDir, 'theme'), { recursive: true });
	await esbuild.build({
		entryPoints: [path.join(srcDir, 'boot.ts')],
		bundle: true,
		format: 'iife',
		target: 'firefox115',
		outfile: path.join(outDir, 'app.bundle.js'),
		minify: true,
		sourcemap: false,
		legalComments: 'external',
		loader: { '.woff': 'file', '.woff2': 'file', '.ttf': 'file', '.svg': 'dataurl', '.png': 'dataurl' },
		define: {
			'process.env.NODE_ENV': '"production"',
			global: 'globalThis',
		},
		// exceljs and mammoth reach for Node built-ins they never call in the
		// browser paths we use
		external: [],
		logLevel: 'warning',
	});
	for (let file of ['index.html', 'styles.css']) {
		fs.copyFileSync(path.join(srcDir, file), path.join(outDir, file));
	}
	fs.copyFileSync(tokens, path.join(outDir, 'theme', 'af-tokens.css'));
	let size = fs.statSync(path.join(outDir, 'app.bundle.js')).size;
	console.log(`office host built: ${(size / 1048576).toFixed(1)} MB`);
})().catch((e) => {
	console.error(e);
	process.exit(1);
});
