#!/usr/bin/env node
/**
 * Fetch the three corpora this mirror serves into ./data.
 *
 * Shallow clones, then pulls on later runs, so a nightly cron costs one
 * fetch of whatever changed rather than the whole history. The repositories
 * are public and openly licensed -- the point of mirroring them is that the
 * traffic lands on a host we pay for instead of Zotero's.
 *
 * Dictionaries are the odd one out: there is no repository to clone, only
 * an index that upstream publishes and the .xpi files it points at. Those
 * are fetched as files, once each, and skipped when already present -- a
 * dictionary release is immutable, so a version that is on disk is current
 * by definition.
 */

import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile, access, readdir } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, 'data');

const REPOS = [
	{
		dir: 'translators',
		url: 'https://github.com/zotero/translators.git',
		what: '760+ site translators, AGPL-3.0'
	},
	{
		dir: 'styles',
		url: 'https://github.com/citation-style-language/styles.git',
		what: 'CSL citation styles, CC BY-SA 3.0'
	}
];

// Upstream's own index, and the files it names. Fetched rather than mirrored
// from a repository because Mozilla publishes dictionaries as built add-ons
const DICTIONARIES_INDEX = 'https://download.zotero.org/dictionaries/dictionaries.json';
const DICTIONARIES_BASE = 'https://download.zotero.org/dictionaries/';

function run(cmd, args, cwd) {
	return new Promise((resolve, reject) => {
		let child = spawn(cmd, args, { cwd, stdio: 'inherit' });
		child.on('error', reject);
		child.on('exit', code => code === 0
			? resolve()
			: reject(new Error(`${cmd} ${args.join(' ')} exited ${code}`)));
	});
}

async function exists(p) {
	try {
		await access(p);
		return true;
	}
	catch {
		return false;
	}
}

async function syncRepo({ dir, url, what }) {
	let target = path.join(DATA, dir);
	if (await exists(path.join(target, '.git'))) {
		console.log(`${dir}: pulling (${what})`);
		// --ff-only: this is a mirror, so a history that diverged means
		// something wrote here by hand and should be looked at rather than
		// merged over
		await run('git', ['pull', '--ff-only'], target);
	}
	else {
		console.log(`${dir}: cloning (${what})`);
		await mkdir(DATA, { recursive: true });
		await run('git', ['clone', '--depth', '1', url, target]);
	}
}

async function syncDictionaries() {
	let target = path.join(DATA, 'dictionaries');
	await mkdir(target, { recursive: true });

	console.log('dictionaries: fetching the index');
	let res = await fetch(DICTIONARIES_INDEX);
	if (!res.ok) {
		throw new Error(`dictionaries.json: HTTP ${res.status}`);
	}
	let index = await res.json();
	await writeFile(path.join(target, 'dictionaries.json'), JSON.stringify(index, null, '\t'));

	let entries = Array.isArray(index) ? index : (index.dictionaries || []);
	let fetched = 0;
	let have = 0;
	for (let entry of entries) {
		let { id, version } = entry;
		if (!id || !version) {
			continue;
		}
		let name = `${id}-${version}.xpi`;
		let file = path.join(target, name);
		// A released version never changes, so one that is here is current
		if (await exists(file)) {
			have++;
			continue;
		}
		let r = await fetch(DICTIONARIES_BASE + name);
		if (!r.ok) {
			console.warn(`  ${name}: HTTP ${r.status}, skipped`);
			continue;
		}
		await pipeline(r.body, createWriteStream(file));
		fetched++;
	}
	console.log(`dictionaries: ${fetched} fetched, ${have} already here`);
}

async function main() {
	await mkdir(DATA, { recursive: true });
	for (let repo of REPOS) {
		await syncRepo(repo);
	}
	await syncDictionaries();

	// A count, so a cron log says whether this run actually has a corpus
	// rather than only that it exited zero
	for (let dir of ['translators', 'styles', 'dictionaries']) {
		let p = path.join(DATA, dir);
		if (!await exists(p)) {
			continue;
		}
		let names = await readdir(p);
		console.log(`${dir}: ${names.length} entries`);
	}
	console.log(`\nData in ${DATA}`);
}

main().catch((e) => {
	console.error(e.message);
	process.exitCode = 1;
});
