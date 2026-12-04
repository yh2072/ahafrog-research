// Run: npm test  (node --test --experimental-strip-types)
// The note and canvas editors are built from upstream's block engine
// (packages/block-engine). Its code may keep upstream's identifiers
// (BlockSuiteError, affine-paragraph, ...) and its license metadata, but no
// text a user reads may name the upstream product: the Import dialog once
// said "AFFiNE will gradually support more file formats" with a link to its
// Discord, and the slash menu's preview pictures said "What's AFFiNE?".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const engine = path.resolve(here, '../../../../packages/block-engine');

function* sources(dir) {
	for (let entry of fs.readdirSync(dir, { withFileTypes: true })) {
		let p = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			if (!['node_modules', 'dist', '__tests__'].includes(entry.name)) {
				yield* sources(p);
			}
		}
		else if (/\.ts$/.test(entry.name) && !/\.(spec|test|unit\.spec)\.ts$/.test(entry.name)) {
			yield p;
		}
	}
}

// The product's names and its feedback/marketing links. Not the CDN or
// cloud domains its code talks to -- those are not shown (see the report)
const BRAND = /AFFiNE|BlockSuite (?:occurs|team)|from BlockSuite|affine\.pro\/redirect|redirect\/discord/;
const COMMENT = /^\s*(?:\/\/|\*|\/\*|<!--)/;

test('no user-facing text in the block engine names the upstream product', () => {
	let leaks = [];
	for (let file of sources(engine)) {
		let lines = fs.readFileSync(file, 'utf8').split('\n');
		lines.forEach((line, i) => {
			if (BRAND.test(line) && !COMMENT.test(line)) {
				leaks.push(`${path.relative(engine, file)}:${i + 1}: ${line.trim().slice(0, 120)}`);
			}
		});
	}
	assert.deepEqual(leaks, [], 'upstream branding a user can see:\n' + leaks.join('\n'));
});

test('the Import dialog offers what it imports, in the app language', () => {
	let src = fs.readFileSync(
		path.join(engine, 'ahafrog-note/widgets/linked-doc/src/import-doc/import-doc.ts'), 'utf8');
	assert.doesNotMatch(src, /Coming soon/, 'no promise of formats that are not there');
	assert.doesNotMatch(src, /Provide feedback/);
	assert.match(src, /t\('Import a Markdown or HTML file into this note\.'\)/);
	let zh = fs.readFileSync(path.join(engine, 'ahafrog-note/shared/src/i18n/zh-CN.ts'), 'utf8');
	for (let key of ['Import', 'Import a Markdown or HTML file into this note.']) {
		assert.ok(zh.includes(`'${key}':`), `no Chinese for "${key}"`);
	}
});
