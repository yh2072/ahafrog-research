'use strict';

/**
 * ahafrog-note host build -- bundle packages/block-engine from OUR source:
 * block/editor layer from packages/block-engine/ahafrog-note, core framework
 * from packages/block-engine/framework. npm supplies only third-party deps and
 * @blocksuite/icons. Never sync-load app.bundle.js from index.html -- it
 * white-screens XUL iframes.
 */

const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');
// The engine styles some packages with vanilla-extract (.css.ts) -- without
// build-time compilation those throw at runtime and blank the host
const { vanillaExtractPlugin } = require('@vanilla-extract/esbuild-plugin');

const root = path.join(__dirname, '..');
const captureRoot = path.join(root, '..');
const srcDir = path.join(root, 'src');
const outDir = path.join(root, 'build', 'zotero');
const HOST_LABEL = 'ahafrog-note';

// Resolve packages/block-engine from repo root (depth-independent)
function findRepoRoot(start) {
	let dir = start;
	while (dir !== path.dirname(dir)) {
		if (fs.existsSync(path.join(dir, 'tooling', 'js-build', 'paths.js'))) {
			return dir;
		}
		dir = path.dirname(dir);
	}
	throw new Error('repo root not found from ' + start);
}
const PORT_SRC = path.join(findRepoRoot(root), 'packages', 'block-engine');

// Prefer features/capture/node_modules (npm workspaces), then host-local
function resolveNodeModules() {
	let candidates = [
		path.join(captureRoot, 'node_modules'),
		path.join(root, 'node_modules')
	];
	for (let c of candidates) {
		if (fs.existsSync(c)) {
			return c;
		}
	}
	return candidates[0];
}
const nodeModulesDir = resolveNodeModules();

// vanilla-extract evals compiled .css.ts with the SOURCE path as module
// filename, so its require() walks up from packages/block-engine and can miss
// host deps -- NODE_PATH fallback fixes that for this build process only
process.env.NODE_PATH = nodeModulesDir
	+ (process.env.NODE_PATH ? path.delimiter + process.env.NODE_PATH : '');
require('module').Module._initPaths();

// Core framework (std/store/global/sync) must come from our source too; the
// npm core is incompatible. Only @blocksuite/icons stays on npm (icon assets).
// Keys are the upstream package specifiers the vendored source imports; values
// are directories under packages/block-engine.
const PKG_DIRS = {
	'@blocksuite/std': 'framework/std',
	'@blocksuite/store': 'framework/store',
	'@blocksuite/global': 'framework/global',
	'@blocksuite/sync': 'framework/sync',
	'@blocksuite/affine': 'ahafrog-note/all',
	'@blocksuite/affine-components': 'ahafrog-note/components',
	'@blocksuite/affine-model': 'ahafrog-note/model',
	'@blocksuite/affine-shared': 'ahafrog-note/shared',
	'@blocksuite/affine-rich-text': 'ahafrog-note/rich-text',
	'@blocksuite/affine-ext-loader': 'ahafrog-note/ext-loader',
	'@blocksuite/affine-foundation': 'ahafrog-note/foundation',
	'@blocksuite/data-view': 'ahafrog-note/data-view'
};

function sourceDirFor(pkg) {
	if (PKG_DIRS[pkg]) {
		return PKG_DIRS[pkg];
	}
	let m;
	if ((m = pkg.match(/^@blocksuite\/affine-block-(.+)$/))) {
		return `ahafrog-note/blocks/${m[1]}`;
	}
	if ((m = pkg.match(/^@blocksuite\/affine-fragment-(.+)$/))) {
		return `ahafrog-note/fragments/${m[1]}`;
	}
	if ((m = pkg.match(/^@blocksuite\/affine-gfx-(.+)$/))) {
		return `ahafrog-note/gfx/${m[1]}`;
	}
	if ((m = pkg.match(/^@blocksuite\/affine-inline-(.+)$/))) {
		return `ahafrog-note/inlines/${m[1]}`;
	}
	if ((m = pkg.match(/^@blocksuite\/affine-widget-(.+)$/))) {
		return `ahafrog-note/widgets/${m[1]}`;
	}
	return null;
}

function exportTarget(entry) {
	if (typeof entry === 'string') {
		return entry;
	}
	if (entry && typeof entry === 'object') {
		return entry.import || entry.default || null;
	}
	return null;
}

// Redirect all @blocksuite imports to packages/block-engine sources.
// Only @blocksuite/icons (and third-party deps) stay on node_modules.
const ahafrogNoteSourcePlugin = {
	name: 'ahafrog-note-source',
	setup(build) {
		build.onResolve({ filter: /^@blocksuite\// }, (args) => {
			let m = args.path.match(/^(@blocksuite\/[^/]+)(?:\/(.*))?$/);
			if (!m) {
				return null;
			}
			let pkg = m[1];
			let sub = m[2] || '';
			let dir = sourceDirFor(pkg);
			if (!dir) {
				return null;
			}
			let pkgRoot = path.join(PORT_SRC, dir);
			let candidates = [];
			try {
				let pkgJson = JSON.parse(
					fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8')
				);
				let key = sub ? `./${sub}` : '.';
				let target = pkgJson.exports && exportTarget(pkgJson.exports[key]);
				if (target) {
					candidates.push(path.join(pkgRoot, target));
				}
			}
			catch (e) {}
			candidates.push(
				path.join(pkgRoot, 'src', sub ? `${sub}.ts` : 'index.ts'),
				path.join(pkgRoot, 'src', sub || '.', 'index.ts')
			);
			for (let c of candidates) {
				if (fs.existsSync(c)) {
					return { path: c };
				}
			}
			throw new Error(`ahafrog-note-source: cannot resolve ${args.path}`);
		});

		// Bare imports from block-engine sources must resolve against the
		// capture workspace node_modules -- the default walk-up would hit the
		// repo-root node_modules first and pick wrong versions (e.g. @emotion/css)
		build.onResolve({ filter: /^[^./]/ }, async (args) => {
			if (args.pluginData === 'host-fallback') {
				return null;
			}
			if (!args.importer || !args.importer.startsWith(PORT_SRC)) {
				return null;
			}
			let resolved = await build.resolve(args.path, {
				resolveDir: path.dirname(nodeModulesDir),
				kind: args.kind,
				pluginData: 'host-fallback'
			});
			if (resolved.errors.length) {
				return null;
			}
			return resolved;
		});
	}
};

function copyFile(from, to) {
	fs.mkdirSync(path.dirname(to), { recursive: true });
	fs.copyFileSync(from, to);
}

function copyDir(from, to) {
	fs.mkdirSync(to, { recursive: true });
	for (let name of fs.readdirSync(from)) {
		let src = path.join(from, name);
		let dest = path.join(to, name);
		if (fs.statSync(src).isDirectory()) {
			copyDir(src, dest);
		}
		else {
			fs.copyFileSync(src, dest);
		}
	}
}

// shared/styles/base.css + host chrome → single styles.css for the resource tree
function writeHostStyles() {
	let base = fs.readFileSync(
		path.join(captureRoot, 'shared', 'styles', 'base.css'),
		'utf8'
	);
	let chrome = fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf8');
	fs.writeFileSync(path.join(outDir, 'styles.css'), `${base}\n${chrome}\n`);
}

if (fs.existsSync(outDir)) {
	fs.rmSync(outDir, { recursive: true, force: true });
}
fs.mkdirSync(outDir, { recursive: true });

copyFile(path.join(srcDir, 'index.html'), path.join(outDir, 'index.html'));
writeHostStyles();
copyFile(path.join(srcDir, 'loader.js'), path.join(outDir, 'loader.js'));
copyDir(path.join(srcDir, 'theme'), path.join(outDir, 'theme'));
// The walking frog on the loading skeleton: the chrome's own sprite strip
// (platform/chrome/skin/default/zotero/mascot), not a copy that could drift
copyFile(path.join(captureRoot, '..', '..', 'platform', 'chrome', 'skin', 'default', 'zotero', 'mascot', 'walk_right.png'),
	path.join(outDir, 'mascot', 'walk_right.png'));

async function main() {
	// Plugins require the async esbuild API
	let result = await esbuild.build({
	entryPoints: [path.join(srcDir, 'boot.ts')],
	bundle: true,
	minify: true,
	metafile: true,
	outfile: path.join(outDir, 'app.bundle.js'),
	format: 'iife',
	platform: 'browser',
	target: ['firefox115'],
	sourcemap: true,
	logLevel: 'info',
	// Engine sources live under packages/block-engine -- resolve deps from capture
	nodePaths: [nodeModulesDir],
	plugins: [
		ahafrogNoteSourcePlugin,
		// The child compilation runs from the .css.ts file's directory -- hand it
		// our node_modules and resolver so fork imports still resolve
		vanillaExtractPlugin({
			esbuildOptions: {
				nodePaths: [nodeModulesDir],
				plugins: [ahafrogNoteSourcePlugin]
			}
		})
	],
	loader: {
		'.ts': 'ts',
		'.css': 'css',
		'.woff': 'file',
		'.woff2': 'file',
		'.svg': 'dataurl',
		'.png': 'file'
	},
	// Mirror packages/block-engine/tsconfig.json: stage-3 decorators +
	// useDefineForClassFields FALSE. `true` breaks the DI layer --
	// ServiceResolver's `container = this.provider.container` field must see
	// TS parameter properties assigned first.
	tsconfigRaw: {
		compilerOptions: {
			experimentalDecorators: false,
			useDefineForClassFields: false
		}
	},
	define: {
		'process.env.NODE_ENV': '"production"'
	}
	});

	fs.writeFileSync(
		path.join(outDir, 'meta.json'),
		JSON.stringify(result.metafile)
	);

	let bad = Object.keys(result.metafile.inputs)
		.filter(p => p.includes('node_modules/@blocksuite/')
			&& !p.includes('node_modules/@blocksuite/icons'));
	if (bad.length) {
		console.error('FATAL: bundle pulled engine code from npm instead of packages/block-engine:');
		for (let p of bad.slice(0, 20)) {
			console.error('  ' + p);
		}
		process.exit(1);
	}

	let size = fs.statSync(path.join(outDir, 'app.bundle.js')).size;
	console.log(`${HOST_LABEL}: app.bundle.js ${(size / 1024 / 1024).toFixed(1)}MB (source: packages/block-engine)`);
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
