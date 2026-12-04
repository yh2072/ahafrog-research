#!/usr/bin/env node

/**
 * Dev-time: download a conference template's style files into a folder, the
 * way the app does when it makes a paper.
 *
 *   node scripts/fetch-styles.mjs <template-id> <dest-dir>
 *
 * gen-thumbs.sh needs this because the repository ships none of these files:
 * NeurIPS, ICML, ICLR and *ACL each publish their .sty with no licence of any
 * kind, so none of them is ours to redistribute. The template entry in
 * templates/index.json says where the venue publishes them instead, newest
 * first, and the first source that answers wins.
 *
 * Exits 0 having done nothing when the template needs no style file, and 1
 * when it needs one and no source answered.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let here = path.dirname(fileURLToPath(import.meta.url));
let index = JSON.parse(fs.readFileSync(path.join(here, '..', 'templates', 'index.json'), 'utf8'));

let [id, dest] = process.argv.slice(2);
if (!id || !dest) {
	console.error('usage: fetch-styles.mjs <template-id> <dest-dir>');
	process.exit(2);
}

let template = index.latex.find(t => t.id === id);
if (!template) {
	console.error('no such template: ' + id);
	process.exit(2);
}
if (!template.fetch) {
	process.exit(0);
}

function globToRE(glob) {
	return new RegExp('^' + glob.replace(/[.+^${}()|[\]\\?]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
}

async function save(url, file) {
	let response = await fetch(url);
	if (!response.ok) {
		throw new Error(response.status + ' ' + url);
	}
	fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
}

let take = (template.fetch.take || ['*.sty', '*.bst']).map(globToRE);
let tmp = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'fetch-styles-'));
let written = [];
try {
	for (let source of template.fetch.sources) {
		try {
			if (source.zip) {
				let zip = path.join(tmp, 'styles.zip');
				await save(source.zip, zip);
				let out = path.join(tmp, 'out');
				fs.mkdirSync(out, { recursive: true });
				execFileSync('unzip', ['-o', '-q', zip, '-d', out]);
				// The venues wrap theirs in a folder; latexmk wants them
				// beside main.tex
				let walk = (dir) => {
					for (let entry of fs.readdirSync(dir, { withFileTypes: true })) {
						let from = path.join(dir, entry.name);
						if (entry.isDirectory()) {
							walk(from);
						}
						else if (take.some(re => re.test(entry.name))) {
							fs.copyFileSync(from, path.join(dest, entry.name));
							written.push(entry.name);
						}
					}
				};
				walk(out);
				if (!written.length) {
					throw new Error('no style file in ' + source.zip);
				}
			}
			else {
				for (let url of source.files) {
					let name = path.basename(new URL(url).pathname);
					await save(url, path.join(dest, name));
					written.push(name);
				}
			}
			console.log(id + ': ' + written.join(' ') + '  <- ' + (source.zip || source.files[0]));
			process.exit(0);
		}
		catch (e) {
			// Not published yet (next year's files), or offline: try the
			// source below before giving up
			console.error(id + ': ' + e.message);
			written = [];
		}
	}
}
finally {
	fs.rmSync(tmp, { recursive: true, force: true });
}
console.error(id + ': no style source answered');
process.exit(1);
