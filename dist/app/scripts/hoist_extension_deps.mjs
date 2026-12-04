// Share the built-in extensions' identical dependencies instead of shipping
// one copy per extension.
//
//   node hoist_extension_deps.mjs <staged shell>/extensions
//
// Each built-in extension of the Coding shell has its own node_modules, and
// most of them carry the same telemetry stack (@vscode/extension-telemetry
// and the @microsoft/1ds-* / applicationinsights packages under it): about
// 100 MB each, a gigabyte in all. Upstream's release build bundles every
// extension into one file and never ships these folders; the app runs the
// shell's development layout, so they are here.
//
// Node looks for a module in the requiring file's node_modules and then in
// each parent's. A package moved from extensions/<ext>/node_modules to
// extensions/node_modules is therefore still found by that extension, with
// no change to any code. It is moved only when that is guaranteed to give
// the same package:
//   - every extension that has it at its top level has the same version,
//     and extensions/node_modules does not already hold another version;
//   - every dependency it found at its extension's top level moves too --
//     otherwise, moved, it would no longer find that dependency. (What it
//     found anywhere else it still finds the same way: the lookup from the
//     new place is the old one minus that one level.)
// Anything else stays where it is. Nested node_modules move with their
// package, untouched.

import fs from 'node:fs';
import path from 'node:path';

const extRoot = process.argv[2];
if (!extRoot || !fs.existsSync(extRoot)) {
	console.error('usage: hoist_extension_deps.mjs <extensions dir>');
	process.exit(1);
}
const shared = path.join(extRoot, 'node_modules');

const readJSON = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };

// Top-level packages of a node_modules folder: name -> dir
function topLevel(nm) {
	let out = new Map();
	if (!fs.existsSync(nm)) {
		return out;
	}
	for (let entry of fs.readdirSync(nm)) {
		if (entry.startsWith('.')) {
			continue;
		}
		let dir = path.join(nm, entry);
		if (entry.startsWith('@')) {
			for (let sub of fs.readdirSync(dir)) {
				out.set(`${entry}/${sub}`, path.join(dir, sub));
			}
		}
		else {
			out.set(entry, dir);
		}
	}
	return out;
}

const exts = fs.readdirSync(extRoot)
	.filter(e => e !== 'node_modules' && fs.existsSync(path.join(extRoot, e, 'node_modules')));

// name -> { version -> [ext] }, and per extension name -> { dir, version, deps }
let versions = new Map();
let pkgs = new Map();
for (let ext of exts) {
	let mine = new Map();
	for (let [name, dir] of topLevel(path.join(extRoot, ext, 'node_modules'))) {
		let pj = readJSON(path.join(dir, 'package.json'));
		if (!pj) {
			continue;
		}
		let deps = Object.keys({ ...(pj.dependencies || {}), ...(pj.optionalDependencies || {}), ...(pj.peerDependencies || {}) });
		mine.set(name, { dir, version: pj.version, deps });
		if (!versions.has(name)) {
			versions.set(name, new Map());
		}
		let byVersion = versions.get(name);
		byVersion.set(pj.version, [...(byVersion.get(pj.version) || []), ext]);
	}
	pkgs.set(ext, mine);
}

let alreadyShared = topLevel(shared);
let hoistable = new Set();
for (let [name, byVersion] of versions) {
	if (byVersion.size !== 1) {
		continue;
	}
	let [version] = byVersion.keys();
	if (alreadyShared.has(name)) {
		let pj = readJSON(path.join(alreadyShared.get(name), 'package.json'));
		if (!pj || pj.version !== version) {
			continue;
		}
	}
	hoistable.add(name);
}

// A package stays if any dependency it finds at its extension's top level
// stays. Dependencies nested inside it travel with it.
let changed = true;
while (changed) {
	changed = false;
	for (let [, mine] of pkgs) {
		for (let [name, info] of mine) {
			if (!hoistable.has(name)) {
				continue;
			}
			for (let dep of info.deps) {
				let nested = fs.existsSync(path.join(info.dir, 'node_modules', dep));
				if (nested) {
					continue;
				}
				// Moving up one level changes only what the package finds at its
				// extension's top level: anything else (the shared folder, the
				// shell's own node_modules, or nowhere -- an optional peer like
				// tslib) is looked up the same way from both places
				if (mine.has(dep) && !hoistable.has(dep)) {
					hoistable.delete(name);
					changed = true;
					break;
				}
			}
		}
	}
}

let moved = 0;
let freed = 0;
const sizeOf = (dir) => {
	let total = 0;
	for (let entry of fs.readdirSync(dir, { withFileTypes: true })) {
		let p = path.join(dir, entry.name);
		total += entry.isDirectory() ? sizeOf(p) : (entry.isFile() ? fs.statSync(p).size : 0);
	}
	return total;
};
fs.mkdirSync(shared, { recursive: true });
for (let name of hoistable) {
	let target = path.join(shared, name);
	for (let [, mine] of pkgs) {
		let info = mine.get(name);
		if (!info) {
			continue;
		}
		if (!fs.existsSync(target)) {
			fs.mkdirSync(path.dirname(target), { recursive: true });
			fs.renameSync(info.dir, target);
			moved++;
		}
		else {
			freed += sizeOf(info.dir);
			fs.rmSync(info.dir, { recursive: true, force: true });
		}
	}
}
// Empty scope folders and node_modules left behind
for (let ext of exts) {
	let nm = path.join(extRoot, ext, 'node_modules');
	for (let entry of fs.existsSync(nm) ? fs.readdirSync(nm) : []) {
		let dir = path.join(nm, entry);
		if (entry.startsWith('@') && fs.readdirSync(dir).length === 0) {
			fs.rmdirSync(dir);
		}
	}
	if (fs.existsSync(nm) && fs.readdirSync(nm).filter(e => !e.startsWith('.')).length === 0) {
		fs.rmSync(nm, { recursive: true, force: true });
	}
}
console.log(`hoist_extension_deps: ${moved} packages shared, ${(freed / 1048576).toFixed(0)} MB of duplicates removed, `
	+ `${[...versions.keys()].length - hoistable.size} kept per extension`);
