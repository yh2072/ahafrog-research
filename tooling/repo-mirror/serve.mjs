#!/usr/bin/env node
/**
 * Serve /repo/updated and /dictionaries/ out of ./data.
 *
 *   node serve.mjs [port]        default 8080
 *
 * The corpus is read once into memory at startup, so a request is a
 * timestamp comparison and a string join. Re-run sync.mjs and restart to
 * pick up changes; a mirror that reloaded per request would be doing disk
 * work on every client's hourly check for no benefit.
 *
 * What the client expects is in README.md, taken out of schema.js rather
 * than from documentation. Two details are easy to miss and both are
 * handled here:
 *
 *  - `lastUpdated` is compared as a SQL datetime string, not a unix time.
 *    The client sends `?last=` as unix seconds and stores back whatever
 *    <currentTime> says, so the two scales have to be converted in one
 *    place -- here.
 *  - A translator whose <priority> is 0, and a style with no text, each
 *    mean "delete the local copy". This mirror never emits either, but a
 *    server that got the empty case wrong by accident would silently wipe
 *    a client's translators.
 */

import { readFile, readdir, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, 'data');
const PORT = Number(process.argv[2]) || 8080;

/** Escape for XML text. CDATA holds the code, so this is for attributes. */
function attr(value) {
	return String(value === null || value === undefined ? '' : value)
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

/** Wrap in CDATA, splitting any literal ]]> so the section cannot end early. */
function cdata(text) {
	return '<![CDATA[' + String(text).replace(/]]>/g, ']]]]><![CDATA[>') + ']]>';
}

/** "2021-07-12 18:01:40" -> seconds. Returns 0 for anything unparseable. */
function sqlToUnix(s) {
	if (!s) {
		return 0;
	}
	let m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(s);
	if (!m) {
		return 0;
	}
	return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000);
}

var translators = [];
var styles = [];
var dictionariesIndex = null;

async function loadTranslators() {
	let dir = path.join(DATA, 'translators');
	let names;
	try {
		names = await readdir(dir);
	}
	catch {
		console.warn('No translators in data/ -- run sync.mjs');
		return;
	}
	let out = [];
	for (let name of names) {
		if (!name.endsWith('.js')) {
			continue;
		}
		let text = await readFile(path.join(dir, name), 'utf8');
		// A translator file is a JSON header, then its code. Find the end of
		// the header by balancing braces rather than by regex: targets and
		// test cases contain both braces and newlines
		if (text[0] !== '{') {
			continue;
		}
		let depth = 0;
		let end = -1;
		let inString = false;
		let escaped = false;
		for (let i = 0; i < text.length; i++) {
			let c = text[i];
			if (escaped) {
				escaped = false;
				continue;
			}
			if (c === '\\') {
				escaped = true;
				continue;
			}
			if (c === '"') {
				inString = !inString;
				continue;
			}
			if (inString) {
				continue;
			}
			if (c === '{') {
				depth++;
			}
			else if (c === '}') {
				depth--;
				if (depth === 0) {
					end = i + 1;
					break;
				}
			}
		}
		if (end === -1) {
			console.warn(`${name}: no JSON header, skipped`);
			continue;
		}
		let meta;
		try {
			meta = JSON.parse(text.slice(0, end));
		}
		catch {
			console.warn(`${name}: unparseable header, skipped`);
			continue;
		}
		if (!meta.translatorID) {
			continue;
		}
		out.push({
			meta,
			code: text.slice(end).replace(/^\s*\n/, ''),
			updated: sqlToUnix(meta.lastUpdated)
		});
	}
	translators = out;
	console.log(`translators: ${translators.length}`);
}

async function loadStyles() {
	let dir = path.join(DATA, 'styles');
	let names;
	try {
		names = await readdir(dir);
	}
	catch {
		console.warn('No styles in data/ -- run sync.mjs');
		return;
	}
	let out = [];
	for (let name of names) {
		if (!name.endsWith('.csl')) {
			continue;
		}
		let file = path.join(dir, name);
		let text = await readFile(file, 'utf8');
		// The style's own id, which is what the client keys on. Fall back to
		// the filename, which is what upstream's URIs are built from anyway
		let m = /<id>([^<]+)<\/id>/.exec(text);
		let id = m ? m[1].trim() : 'http://www.zotero.org/styles/' + name.replace(/\.csl$/, '');
		// <updated> is the style's own, and more honest than the file mtime,
		// which a fresh clone sets to checkout time for everything at once
		let u = /<updated>([^<]+)<\/updated>/.exec(text);
		let updated = u ? Math.floor(Date.parse(u[1].trim()) / 1000) || 0 : 0;
		out.push({ id, text, updated });
	}
	styles = out;
	console.log(`styles: ${styles.length}`);
}

async function loadDictionaries() {
	try {
		dictionariesIndex = await readFile(
			path.join(DATA, 'dictionaries', 'dictionaries.json'), 'utf8');
		console.log('dictionaries: index loaded');
	}
	catch {
		console.warn('No dictionaries index in data/ -- run sync.mjs');
	}
}

function translatorXML(t) {
	let m = t.meta;
	let parts = [
		`<translator id=${JSON.stringify(attr(m.translatorID))}`,
		` type="${attr(m.translatorType)}"`,
		` minVersion="${attr(m.minVersion)}"`,
		` maxVersion="${attr(m.maxVersion)}"`,
		m.browserSupport ? ` browserSupport="${attr(m.browserSupport)}"` : '',
		` lastUpdated="${attr(m.lastUpdated)}">`,
		`<label>${cdata(m.label)}</label>`,
		`<creator>${cdata(m.creator || '')}</creator>`,
		m.target ? `<target>${cdata(m.target)}</target>` : '<target/>',
		// Never 0 from here: 0 is upstream's delete instruction
		`<priority>${Number(m.priority) || 100}</priority>`
	];
	for (let key of ['configOptions', 'displayOptions', 'hiddenPrefs']) {
		if (m[key]) {
			parts.push(`<${key}>${cdata(JSON.stringify(m[key]))}</${key}>`);
		}
	}
	parts.push(`<code>${cdata(t.code)}</code>`, '</translator>');
	return parts.join('');
}

function styleXML(s) {
	return `<style id="${attr(s.id)}">${cdata(s.text)}</style>`;
}

function handleUpdated(req, res, url) {
	let last = Number(url.searchParams.get('last')) || 0;
	let now = Math.floor(Date.now() / 1000);

	let t = translators.filter(x => x.updated > last);
	let s = styles.filter(x => x.updated > last);

	let body = '<?xml version="1.0" encoding="UTF-8"?>\n<xml>'
		+ `<currentTime>${now}</currentTime>`
		+ t.map(translatorXML).join('')
		+ s.map(styleXML).join('')
		+ '</xml>';

	res.writeHead(200, {
		'Content-Type': 'application/xml; charset=utf-8',
		'Content-Length': Buffer.byteLength(body)
	});
	res.end(body);
	console.log(`${req.method} ${url.pathname} last=${last} -> ${t.length} translators, ${s.length} styles`);
}

async function handleDictionary(req, res, url) {
	let name = path.posix.basename(url.pathname);
	if (name === 'dictionaries.json') {
		if (!dictionariesIndex) {
			res.writeHead(404).end('no index');
			return;
		}
		res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
		res.end(dictionariesIndex);
		return;
	}
	// Only ever a plain .xpi filename from this directory: the name comes off
	// the request, so anything with a path separator in it is refused rather
	// than joined
	if (!/^[A-Za-z0-9@._-]+\.xpi$/.test(name)) {
		res.writeHead(400).end('bad name');
		return;
	}
	let file = path.join(DATA, 'dictionaries', name);
	try {
		let info = await stat(file);
		res.writeHead(200, {
			'Content-Type': 'application/x-xpinstall',
			'Content-Length': info.size
		});
		createReadStream(file).pipe(res);
	}
	catch {
		res.writeHead(404).end('not found');
	}
}

const server = http.createServer((req, res) => {
	let url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
	if (url.pathname === '/repo/updated') {
		// The client POSTs its installed styles; this mirror does not need
		// them (it answers by timestamp), but the body still has to be read
		// or the socket stalls
		req.resume();
		req.on('end', () => handleUpdated(req, res, url));
		return;
	}
	if (url.pathname.startsWith('/dictionaries/')) {
		handleDictionary(req, res, url);
		return;
	}
	if (url.pathname === '/health') {
		res.writeHead(200, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({
			ok: true,
			translators: translators.length,
			styles: styles.length,
			dictionaries: !!dictionariesIndex
		}));
		return;
	}
	res.writeHead(404).end('not found');
});

async function main() {
	await loadTranslators();
	await loadStyles();
	await loadDictionaries();
	server.listen(PORT, '127.0.0.1', () => {
		console.log(`\nlistening on http://127.0.0.1:${PORT}`);
		console.log('  extensions.zotero.repositoryURL     '
			+ `http://127.0.0.1:${PORT}/repo/`);
		console.log('  extensions.zotero.dictionaries.url  '
			+ `http://127.0.0.1:${PORT}/dictionaries/`);
	});
}

main().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
