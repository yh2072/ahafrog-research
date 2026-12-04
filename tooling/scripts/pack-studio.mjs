// Assemble the Studio runtime that ships with the app.
//
// Studio is the design workspace in features/produce/studio/workspace (built by
// `npm run build`, tooling/js-build/studio.js). What ships is built from it:
// the daemon, the static web app it serves, and the resource folders it reads.
//
// The layout below is not a choice. The daemon resolves everything from
// PROJECT_ROOT, which it derives from its own __dirname (server.ts), so the
// output has to mirror the source layout:
//
//   <out>/apps/daemon/dist/cli.js     what we spawn
//   <out>/apps/daemon/node_modules    its runtime deps (pnpm deploy --legacy)
//   <out>/apps/web/out                the UI it serves as a static SPA
//   <out>/skills, design-systems, …   resource folders it reads by name
//
// Source maps are dropped: 64MB of the web build is .map files that only a
// developer with the sources can use.
//
//   node tooling/scripts/pack-studio.mjs [--out dist/app/studio]

import { existsSync, mkdirSync, rmSync, cpSync, readdirSync, lstatSync, chmodSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, extname } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const SRC = join(repo, 'features', 'produce', 'studio', 'workspace');

const args = process.argv.slice(2);
const outArg = (() => {
	let i = args.indexOf('--out');
	return i >= 0 ? args[i + 1] : null;
})();
const OUT = outArg
	? (outArg.startsWith('/') ? outArg : join(repo, outArg))
	: join(repo, 'dist', 'app', 'studio');

if (!existsSync(SRC)) {
	console.error('The Studio workspace is not present -- nothing to pack.');
	console.error('This is expected on a checkout without it; Studio simply ships absent.');
	process.exit(2);
}

// Resource directories the daemon reads by name off PROJECT_ROOT
const RESOURCE_DIRS = ['skills', 'design-systems', 'design-templates', 'craft', 'plugins', 'prompt-templates', 'assets'];

function must(path, what) {
	if (!existsSync(path)) {
		throw new Error(`${what} is missing (${relative(repo, path)}). `
			+ 'Build it first -- packing an unbuilt tree produces a Studio that '
			+ 'starts and then serves 404, which is worse than one that is absent.');
	}
}

must(join(SRC, 'apps', 'daemon', 'dist', 'cli.js'), 'the daemon build');
must(join(SRC, 'apps', 'web', 'out'), 'the web build');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// 1. The daemon, with a flat node_modules. pnpm deploy is what produces one
// that resolves without the workspace store; --legacy because this workspace
// does not use injected dependencies.
console.log('packing daemon…');
execFileSync('pnpm',
	['--filter', '@open-design/daemon', 'deploy', '--prod', '--legacy',
		join(OUT, 'apps', 'daemon')],
	{ cwd: SRC, stdio: 'inherit' });

// 2. The web app, minus the source maps
console.log('packing web…');
let webOut = join(OUT, 'apps', 'web', 'out');
cpSync(join(SRC, 'apps', 'web', 'out'), webOut, {
	recursive: true,
	filter: src => extname(src) !== '.map'
});

// 3. Resource folders, when present
for (let dir of RESOURCE_DIRS) {
	let from = join(SRC, dir);
	if (!existsSync(from)) {
		continue;
	}
	console.log(`packing ${dir}…`);
	cpSync(from, join(OUT, dir), {
		recursive: true,
		filter: src => !src.includes('/node_modules/') && extname(src) !== '.map'
	});
}

// 4. The node runtime, copied from the one running this script.
//
// Copied rather than downloaded on purpose: pnpm deploy just built nine native
// modules against *this* node's ABI, so this is the only binary guaranteed to
// load them. Fetching a fresh one would reintroduce the mismatch the bundling
// exists to remove -- and an ABI mismatch does not fail at install, it starts
// and then crashes.
let nodeDir = join(OUT, 'node', `${process.platform}-${process.arch}`);
mkdirSync(nodeDir, { recursive: true });
let nodeName = process.platform === 'win32' ? 'node.exe' : 'node';
cpSync(process.execPath, join(nodeDir, nodeName));
if (process.platform !== 'win32') {
	chmodSync(join(nodeDir, nodeName), 0o755);
}
console.log(`packed node ${process.version} for ${process.platform}-${process.arch}`);

// 5. Attribution travels with the code. Apache-2.0 §4 requires it, and this is
// the copy that reaches users -- the working tree it came from does not.
for (let f of ['LICENSE', 'NOTICE']) {
	let from = join(SRC, f);
	if (existsSync(from)) {
		cpSync(from, join(OUT, f));
	}
}

// lstat, not stat: pnpm's node_modules is 528 symlinks into a local .pnpm
// store, and following them counts the same bytes four times over -- the first
// version of this reported 1.3GB for a 367MB directory.
function sizeOf(dir) {
	let total = 0;
	for (let name of readdirSync(dir)) {
		let full = join(dir, name);
		let st = lstatSync(full);
		if (st.isSymbolicLink()) {
			continue;
		}
		total += st.isDirectory() ? sizeOf(full) : st.size;
	}
	return total;
}

console.log(`\npacked to ${relative(repo, OUT)} -- `
	+ `${(sizeOf(OUT) / 1024 / 1024).toFixed(0)}MB`);
console.log(`this pack runs on its own node ${process.version}; `
	+ 'a pack built on one platform only serves that platform.');
