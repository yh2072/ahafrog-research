#!/usr/bin/env node
/**
 * Copy the Studio assets the app can actually ask for out of the reference
 * tree and into the chrome tree that ships.
 *
 * package.json has referred to this script for a while; it did not exist, and
 * the result was a manifest listing 150 design systems next to a directory
 * holding none of them. Nothing failed loudly -- catalog.js:113 swallows a
 * missing DESIGN.md and returns an empty string -- so the Studio simply
 * offered systems whose bodies were blank.
 *
 * The manifest is the contract, so this reads it rather than regenerating it,
 * and copies exactly the files catalog.js can construct a path to:
 *
 *   skills/<id>/SKILL.md            (readSkill)
 *   design-systems/<id>/DESIGN.md   (readDesignSystem)
 *   craft/<id>.md                   (readCraft, readCraftBundle)
 *   prompt-templates/<path>         (readPromptTemplate)
 *
 * Skills were missing from that list until now, which is the same bug this
 * script exists to stop, in the one kind it forgot: the manifest offered 162
 * skills and 21 of them were on disk. Unlike a blank DESIGN.md, a missing
 * SKILL.md is not swallowed -- readSkill throws, so picking one of the other
 * 141 failed with "File read operation failed" at the moment of generating.
 *
 * Anything the manifest promises and the source cannot supply is reported and
 * makes this exit non-zero. A promise the app cannot keep is the bug we are
 * here to stop repeating -- it should not be able to reach a build quietly.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = path.join(ROOT, 'docs/references/open-design-content');
// The real home of these files. chrome/content/zotero/studio/assets is a
// symlink to here, which is also why `git add` on the chrome path silently
// stages nothing -- git will not follow a symlink out of the tree.
const DST = path.join(ROOT, 'features/produce/studio/assets');

// Files Ahafrog has taken over, which also exist upstream. The "no source
// counts as authored here" rule below cannot protect these -- a source exists
// -- so without this list a sync quietly replaces them with upstream's, and
// the loss looks exactly like a successful run.
//
// Adding the skills kind did that on its first run: it reverted the default
// deck skill, dropping rules that were put there after watching decks come
// out wrong -- page-number chrome belongs to the HTML framework and must not
// be redrawn inside a slide, a multi-column heading has to wrap rather than
// be squeezed with nowrap or letter-spacing, and raw `vw` is forbidden
// because it measures the iframe viewport rather than the 1920x1080 stage
// (upstream's own copy says 9.6vw). Each of those is a bug someone had to
// see first.
const OWNED = new Set([
	'skills/deck-swiss-international/SKILL.md'
]);

function copy(from, to) {
	fs.mkdirSync(path.dirname(to), { recursive: true });
	fs.copyFileSync(from, to);
}

function main() {
	if (!fs.existsSync(SRC)) {
		console.error(`Studio source tree missing: ${SRC}`);
		process.exit(1);
	}
	let manifest = JSON.parse(fs.readFileSync(path.join(DST, 'manifest.json'), 'utf8'));

	// [manifest entry -> source path -> destination path] for each kind
	let wanted = [
		...(manifest.skills || [])
			.map(s => [`skills/${s.id}/SKILL.md`, `skill ${s.id}`]),
		...(manifest.designSystems || [])
			.filter(d => d.hasDesignMd)
			.map(d => [`design-systems/${d.id}/DESIGN.md`, `design system ${d.id}`]),
		...(manifest.craft || []).map(c => [`craft/${c.path}`, `craft ${c.id}`]),
		...(manifest.promptTemplates || [])
			.map(p => [`prompt-templates/${p.path}`, `prompt template ${p.id}`])
	];

	let copied = 0;
	let missing = [];
	let kept = 0;
	for (let [rel, label] of wanted) {
		if (OWNED.has(rel)) {
			kept++;
			continue;
		}
		let from = path.join(SRC, rel);
		if (!fs.existsSync(from)) {
			// Already in the chrome tree without a source counts as authored
			// here rather than vendored -- deck-layout.md is one of those
			if (fs.existsSync(path.join(DST, rel))) {
				continue;
			}
			missing.push(`${label} (${rel})`);
			continue;
		}
		copy(from, path.join(DST, rel));
		copied++;
	}

	console.log(`Studio assets: ${copied} copied from ${path.relative(ROOT, SRC)}`
		+ (kept ? `, ${kept} kept as ours` : ''));
	if (missing.length) {
		console.error(`\n${missing.length} asset(s) the manifest promises but nothing supplies:`);
		for (let m of missing) {
			console.error(`  ${m}`);
		}
		process.exit(1);
	}
}

main();
