// Give every package that ships its native part as per-platform packages
// both Mac ones.
//
//   node fetch_platform_packages.mjs <node_modules>...
//
// @vscode/ripgrep and @parcel/watcher keep their binaries in optional
// dependencies named for a platform (@vscode/ripgrep-darwin-arm64, ...). npm
// installs only the one for the machine it runs on -- and remote's
// @parcel/watcher was installed with neither, so the server's file watcher had
// nothing to load. A universal app needs darwin-arm64 and darwin-x64.
//
// For each package found in the given folders (scoped and nested ones too)
// whose optionalDependencies name a darwin-arm64 or darwin-x64 package that is
// not installed beside it, `npm pack` fetches that package at the version
// asked for -- npm checks it against the registry's integrity hash -- and it
// is unpacked where Node will look for it: the same node_modules folder.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const roots = process.argv.slice(2).filter(r => fs.existsSync(r));
const PLATFORM = /-darwin-(arm64|x64)$/;
const readJSON = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };

// [packageDir, nodeModulesDirItSitsIn]
function* packages(nm) {
	for (let entry of fs.readdirSync(nm)) {
		if (entry.startsWith('.')) {
			continue;
		}
		let dir = path.join(nm, entry);
		let st = fs.lstatSync(dir);
		if (!st.isDirectory()) {
			continue;
		}
		let dirs = entry.startsWith('@')
			? fs.readdirSync(dir).map(sub => path.join(dir, sub))
			: [dir];
		for (let pkg of dirs) {
			yield [pkg, nm];
			let nested = path.join(pkg, 'node_modules');
			if (fs.existsSync(nested) && !fs.lstatSync(nested).isSymbolicLink()) {
				yield* packages(nested);
			}
		}
	}
}

let fetched = 0;
for (let root of roots) {
	for (let [pkg, nm] of packages(root)) {
		let pj = readJSON(path.join(pkg, 'package.json'));
		for (let [name, spec] of Object.entries(pj?.optionalDependencies || {})) {
			if (!PLATFORM.test(name)) {
				continue;
			}
			let target = path.join(nm, name);
			let nestedTarget = path.join(pkg, 'node_modules', name);
			if (fs.existsSync(path.join(target, 'package.json')) || fs.existsSync(path.join(nestedTarget, 'package.json'))) {
				continue;
			}
			let tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-pkg-'));
			try {
				let tgz = execFileSync('npm', ['pack', `${name}@${spec}`, '--silent'], { cwd: tmp, encoding: 'utf8' }).trim().split('\n').pop();
				fs.mkdirSync(target, { recursive: true });
				execFileSync('tar', ['-xzf', path.join(tmp, tgz), '-C', target, '--strip-components', '1']);
				// npm's tarballs keep the mode, but make sure the binaries can run
				for (let f of execFileSync('find', [target, '-type', 'f', '(', '-path', '*/bin/*', '-o', '-name', '*.node', ')'], { encoding: 'utf8' }).split('\n').filter(Boolean)) {
					fs.chmodSync(f, 0o755);
				}
				fetched++;
				console.log(`fetch_platform_packages: ${name}@${readJSON(path.join(target, 'package.json'))?.version} for ${path.relative(root, pkg) || pkg}`);
			}
			finally {
				fs.rmSync(tmp, { recursive: true, force: true });
			}
		}
	}
}
console.log(`fetch_platform_packages: ${fetched} fetched`);
