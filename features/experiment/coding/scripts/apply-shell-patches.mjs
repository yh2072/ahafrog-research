// Put AhaFrog's changes back into the Coding shell's out/.
//
// shell/out/ is the workbench the app serves, and it is ignored by git: a
// rebuild of the shell writes it afresh from Void's sources and takes our
// changes with it. They are kept in features/experiment/coding/shell-patches/
// (patches.json and files/), in three kinds:
//
//   owned      files that are ours outright (out/vs/ahafrog/**): copied in
//   edits      our changes to Void's and VS Code's files, each as the exact
//              text it replaces ("find") and the text it becomes ("replace"):
//              applied to a freshly built file as well as to this one
//   snapshots  files other changes were made to before this record existed,
//              whose original text is not at hand to cut edits against: the
//              whole file is copied in. A rebuild that changed one of these
//              upstream would be overwritten -- the run says which it copied
//
//   node features/experiment/coding/scripts/apply-shell-patches.mjs           apply
//   node features/experiment/coding/scripts/apply-shell-patches.mjs --check   report, change nothing
//   node features/experiment/coding/scripts/apply-shell-patches.mjs --record  copy owned and snapshot files from out/
//
// --check exits 1 when out/ is missing anything. After changing a patched
// file in out/, record it (shell-patches/README.md says how for an edit).

import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const CODING = join(here, '..');
const SHELL = join(CODING, 'shell');
const PATCHES = join(CODING, 'shell-patches');
const check = process.argv.includes('--check');
const record = process.argv.includes('--record');

const manifest = JSON.parse(readFileSync(join(PATCHES, 'patches.json'), 'utf8'));
let problems = 0;
let changed = 0;

function same(a, b) {
	return existsSync(a) && existsSync(b) && readFileSync(a).equals(readFileSync(b));
}

for (const [kind, list] of [['owned', manifest.owned], ['snapshot', manifest.snapshots]]) {
	for (const rel of list) {
		const from = join(PATCHES, 'files', rel);
		const to = join(SHELL, rel);
		if (same(from, to)) {
			continue;
		}
		if (record) {
			mkdirSync(dirname(from), { recursive: true });
			copyFileSync(to, from);
			console.log(`${kind} recorded: ${rel}`);
			changed++;
			continue;
		}
		if (check) {
			console.log(`${kind} differs: ${rel}`);
			problems++;
			continue;
		}
		mkdirSync(dirname(to), { recursive: true });
		copyFileSync(from, to);
		console.log(`${kind} copied: ${rel}`);
		changed++;
	}
}

const byFile = new Map();
for (const edit of manifest.edits) {
	if (!byFile.has(edit.file)) {
		byFile.set(edit.file, []);
	}
	byFile.get(edit.file).push(edit);
}
for (const [rel, edits] of record ? [] : byFile) {
	const path = join(SHELL, rel);
	if (!existsSync(path)) {
		console.log(`missing file: ${rel}`);
		problems++;
		continue;
	}
	let text = readFileSync(path, 'utf8');
	let touched = false;
	for (const edit of edits) {
		if (text.includes(edit.replace)) {
			continue;
		}
		const at = text.indexOf(edit.find);
		if (at < 0 || text.indexOf(edit.find, at + 1) >= 0) {
			console.log(`cannot place: ${rel} -- ${edit.why}\n  (its original text is ${at < 0 ? 'not there' : 'there more than once'})`);
			problems++;
			continue;
		}
		if (check) {
			console.log(`not applied: ${rel} -- ${edit.why}`);
			problems++;
			continue;
		}
		text = text.slice(0, at) + edit.replace + text.slice(at + edit.find.length);
		touched = true;
	}
	if (touched) {
		writeFileSync(path, text);
		console.log(`edited: ${rel}`);
		changed++;
	}
}

if (check) {
	console.log(problems ? `${problems} thing(s) missing from shell/out` : 'shell/out has every AhaFrog patch');
	process.exit(problems ? 1 : 0);
}
console.log(`${changed} file(s) changed${problems ? `, ${problems} problem(s) above` : ''}`);
process.exit(problems ? 1 : 0);
