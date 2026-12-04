// Copy packages, with everything they depend on at run time, from one
// node_modules into another.
//
//   node copy_pkg_closure.mjs <from node_modules> <to node_modules> <pkg>...
//
// For stage_coding: Void's chat makes its model calls on the Coding server
// (vs/workbench/contrib/void/node/llmMessage), so the SDKs it imports there
// -- openai, @anthropic-ai/sdk, ... -- have to ship, and only those: the
// shell's node_modules they come from is 924 MB of build tooling around them.
//
// Each package goes in whole, with any node_modules nested inside it. A
// dependency is taken from the top level of <from>, where Node would have
// found it. When <to> already holds a different version under that name (the
// server's own dependencies are there first), the one this package needs is
// put inside the package's own node_modules instead, so each still finds its
// own version.

import fs from 'node:fs';
import path from 'node:path';

const [from, to, ...wanted] = process.argv.slice(2);
if (!from || !to || !wanted.length) {
	console.error('usage: copy_pkg_closure.mjs <from node_modules> <to node_modules> <pkg>...');
	process.exit(1);
}

const readJSON = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const versionAt = (dir) => readJSON(path.join(dir, 'package.json'))?.version;
const runtimeDeps = (pj) => Object.keys({ ...(pj.dependencies || {}), ...(pj.optionalDependencies || {}) });
const copyDir = (src, dest) => {
	fs.mkdirSync(path.dirname(dest), { recursive: true });
	fs.cpSync(src, dest, { recursive: true, verbatimSymlinks: true });
};

let copied = 0;
let nestedCount = 0;
// { name, parent }: parent is the copied package that requires it (null for
// the ones asked for), whose node_modules is where a conflicting version goes
let queue = wanted.map(name => ({ name, parent: null }));
let seen = new Set();
while (queue.length) {
	let { name, parent } = queue.shift();
	let src = path.join(from, name);
	let srcVersion = versionAt(src);
	if (!srcVersion) {
		// Not installed at the top level: an optional dependency for another
		// platform, or one npm nested -- nested ones come with their parent
		continue;
	}
	let top = path.join(to, name);
	let topVersion = versionAt(top);
	let dest;
	if (topVersion === undefined) {
		dest = top;
	}
	else if (topVersion === srcVersion) {
		continue;
	}
	else if (parent) {
		// The copy's top level has another version: keep this one beside
		// the package that needs it
		dest = path.join(parent, 'node_modules', name);
		if (versionAt(dest) !== undefined) {
			continue;
		}
		nestedCount++;
	}
	else {
		console.error(`copy_pkg_closure: ${name}: ${topVersion} is already there, ${srcVersion} asked for -- kept ${topVersion}`);
		continue;
	}
	if (seen.has(dest)) {
		continue;
	}
	seen.add(dest);
	copyDir(src, dest);
	copied++;
	let pj = readJSON(path.join(src, 'package.json'));
	for (let dep of runtimeDeps(pj)) {
		// Nested in the package already: travels with it
		if (fs.existsSync(path.join(src, 'node_modules', dep, 'package.json'))) {
			continue;
		}
		queue.push({ name: dep, parent: dest });
	}
}
console.log(`copy_pkg_closure: ${copied} packages copied (${nestedCount} nested beside a different version)`);
