"use strict";
// The English locale is English, and every string the app asks for exists.
//
// en-US had drifted: 321 of its entries had been translated into Chinese in
// place, so an English user saw a Chinese interface, and -- because Fluent
// falls back to en-US for anything a locale is missing -- so did every other
// language for those keys. Nothing failed loudly; the app just spoke the wrong
// language. A test is the only thing that notices.

describe("the shipped locales", function () {
	const CJK = /[一-鿿]/;
	var root;

	function localePath(locale, file) {
		return PathUtils.join(root, 'platform', 'chrome', 'locale', locale, 'zotero', file);
	}

	async function entries(locale, file = 'zotero.ftl') {
		let text = await Zotero.File.getContentsAsync(localePath(locale, file));
		let out = new Map();
		let key = null;
		for (let line of text.split('\n')) {
			let m = line.match(/^([a-zA-Z0-9_-]+)\s*=/);
			if (m) {
				key = m[1];
				out.set(key, [line]);
			}
			else if (key && /^\s+\S/.test(line)) {
				out.get(key).push(line);
			}
			else if (!line.trim()) {
				key = null;
			}
		}
		return out;
	}

	before(function () {
		root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
	});

	it("says everything in English in the English locale", async function () {
		let bad = [];
		for (let [key, lines] of await entries('en-US')) {
			// "Zotero RDF" and the like are names of things, not translations
			if (lines.some(l => CJK.test(l))) {
				bad.push(key);
			}
		}
		assert.deepEqual(bad, [],
			'these en-US entries are not in English, so English users see Chinese '
			+ 'and every other locale falls back to it');
	});

	it("can fall back to English for anything a locale is missing", async function () {
		let en = await entries('en-US');
		let zh = await entries('zh-CN');
		let orphans = [...zh.keys()].filter(k => !en.has(k));
		assert.deepEqual(orphans, [],
			'these keys exist only in zh-CN, so an English user gets nothing at all');
	});

	it("does not put the upstream name back on screen", async function () {
		// The sync account and the Zotero RDF format really are Zotero's; the
		// app talking about itself is not
		let allowed = new Set([
			'import-file-type-file',
			'import-mendeley-encrypted',
			'account-not-logged-in-text',
		]);
		for (let locale of ['en-US', 'zh-CN']) {
			for (let [key, lines] of await entries(locale)) {
				if (allowed.has(key)) {
					continue;
				}
				let text = lines.join(' ');
				if (/\bZotero\b/.test(text) && !/Zotero RDF|Zotero API/.test(text)) {
					assert.fail(`${locale}: ${key} names the upstream app: ${text.trim()}`);
				}
			}
		}
	});
});
