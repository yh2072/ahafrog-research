// Build the Coding workbench's Chinese string table.
//
// The shell's out/ is a dev transpile: every localize()/localize2() call
// carries its key and English inline and there is no nls.messages table to
// swap. So the table is keyed by what the call has -- its English -- and
// out/vs/nls.js (ahafrogLookup) returns the Chinese when the app runs in
// Chinese (webClientServer.js loads the table only then).
//
// Source of the Chinese: Microsoft's official language pack
// MS-CEINTL.vscode-language-pack-zh-hans 1.99.0 (MIT), whose
// translations/main.i18n.json maps module id -> key -> Chinese. Pairing is
// done per module: scan out/<module>.js for localize(key, "English"), look up
// contents[module][key]. Only pairs the workbench actually has end up in the
// table.
//
//   node features/experiment/coding/scripts/build-nls-table.mjs <pack>
//   node features/experiment/coding/scripts/build-nls-table.mjs --seed-only
//
// nls-zh-seed.json (hand-checked, the most visible strings) is merged under
// the pack's entries; --seed-only writes it alone, for when the pack is not
// at hand.
//
// <pack> is the unzipped .vsix (its extension/ directory or the folder that
// contains it) or main.i18n.json itself. The pack is not kept in the repo;
// only the generated table is (out/vs/ahafrog/nls/zh-cn.js).

import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '..', 'shell', 'out');
const TARGET = join(OUT, 'vs', 'ahafrog', 'nls', 'zh-cn.js');

function findMainI18n(p) {
	if (!p) {
		throw new Error('usage: build-nls-table.mjs <unzipped language pack | main.i18n.json>');
	}
	for (let candidate of [
		p,
		join(p, 'translations', 'main.i18n.json'),
		join(p, 'extension', 'translations', 'main.i18n.json'),
	]) {
		if (existsSync(candidate) && statSync(candidate).isFile()) {
			return candidate;
		}
	}
	throw new Error('main.i18n.json not found under ' + p);
}

function* walk(dir) {
	for (let name of readdirSync(dir)) {
		let p = join(dir, name);
		let st = statSync(p);
		if (st.isDirectory()) {
			// Void's React bundles carry no localize() calls of their own
			// (vs/ahafrog/i18n.js covers them), and node_modules none of ours
			if (name == 'node_modules' || name == 'react') {
				continue;
			}
			yield* walk(p);
		}
		else if (name.endsWith('.js')) {
			yield p;
		}
	}
}

/** The value of a JS string literal body, quote given. */
function unquote(body, quote) {
	let out = '';
	for (let i = 0; i < body.length; i++) {
		let c = body[i];
		if (c != '\\') {
			out += c;
			continue;
		}
		let n = body[++i];
		if (n == 'n') out += '\n';
		else if (n == 't') out += '\t';
		else if (n == 'r') out += '\r';
		else if (n == 'u') {
			out += String.fromCharCode(parseInt(body.slice(i + 1, i + 5), 16));
			i += 4;
		}
		else if (n == 'x') {
			out += String.fromCharCode(parseInt(body.slice(i + 1, i + 3), 16));
			i += 2;
		}
		else out += n;
	}
	return out;
}

const STR = String.raw`(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|\x60((?:[^\x60\\$]|\\.)*)\x60)`;
const CALL = new RegExp(
	String.raw`\blocalize2?\(\s*(?:` + STR + String.raw`|\{[^{}]*?\bkey\s*:\s*` + STR + String.raw`[^{}]*\})\s*,\s*` + STR,
	'g'
);

function pick(m, from) {
	for (let i = from; i < from + 3; i++) {
		if (m[i] !== undefined) {
			return unquote(m[i], null);
		}
	}
	return undefined;
}

const SEED_ONLY = process.argv[2] == '--seed-only';
let mainI18n = SEED_ONLY
	? { version: '(seed only)', contents: {} }
	: JSON.parse(readFileSync(findMainI18n(process.argv[2]), 'utf8'));
let contents = mainI18n.contents || {};
let seed = JSON.parse(readFileSync(join(here, 'nls-zh-seed.json'), 'utf8'));
delete seed._comment;

// english -> Map(zh -> count), and key|english -> Map(zh -> count)
let byEnglish = new Map();
let byKey = new Map();
let calls = 0;
let paired = 0;
let modules = 0;
let bump = (map, k, zh) => {
	let counts = map.get(k) || new Map();
	counts.set(zh, (counts.get(zh) || 0) + 1);
	map.set(k, counts);
};
for (let file of walk(join(OUT, 'vs'))) {
	let moduleId = relative(OUT, file).split(sep).join('/').replace(/\.js$/, '');
	let table = contents[moduleId];
	let src = readFileSync(file, 'utf8');
	let found = false;
	for (let m of src.matchAll(CALL)) {
		calls++;
		let key = pick(m, 1) ?? pick(m, 4);
		let english = pick(m, 7);
		let zh = table?.[key];
		if (typeof zh != 'string' || !english || zh == english) {
			continue;
		}
		paired++;
		found = true;
		bump(byEnglish, english, zh);
		bump(byKey, key + '\u0001' + english, zh);
	}
	if (found) {
		modules++;
	}
}

let best = counts => [...counts].sort((a, b) => b[1] - a[1])[0][0];
let m = {};
let k = {};
for (let [english, zh] of Object.entries(seed)) {
	m[english] = zh;
}
for (let [english, counts] of byEnglish) {
	m[english] = best(counts);
}
// Where one English has several Chinese renderings, the per-key entry wins
for (let [kk, counts] of byKey) {
	let english = kk.slice(kk.indexOf('\u0001') + 1);
	if (byEnglish.get(english).size > 1) {
		let zh = best(counts);
		if (zh != m[english]) {
			k[kk] = zh;
		}
	}
}

mkdirSync(dirname(TARGET), { recursive: true });
let header = `/*---------------------------------------------------------------------------------------------
 *  Generated by features/experiment/coding/scripts/build-nls-table.mjs -- do not edit.
 *  Chinese (Simplified) strings from MS-CEINTL.vscode-language-pack-zh-hans ${mainI18n.version || ''}
 *  (Copyright (c) Microsoft Corporation, MIT License) and scripts/nls-zh-seed.json.
 *  Read by out/vs/nls.js (ahafrogLookup); loaded by webClientServer.js only when the app is in Chinese.
 *--------------------------------------------------------------------------------------------*/
`;
writeFileSync(TARGET, header + 'globalThis._AF_NLS = ' + JSON.stringify({ m, k }) + ';\n');
console.log(`${calls} localize calls, ${paired} paired in ${modules} modules -> `
	+ `${Object.keys(m).length} strings, ${Object.keys(k).length} per-key overrides`
	+ ` (${Math.round(statSync(TARGET).size / 1024)} KB) -> ${relative(process.cwd(), TARGET)}`);
