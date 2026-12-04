"use strict";
// One palette, two hosts.
//
// The note and canvas hosts each used to carry their own copy of theme/, and the
// copies had already drifted: canvas was missing the v2 token mappings, which is
// why its popovers rendered with no background. They are one directory now, and
// this is what stops them becoming two again -- a drift is only visible in the
// built output, which is the last place anyone looks.

describe("ahafrog shared theme", function () {
	const HOSTS = ['ahafrog-note', 'canvas'];
	const FILES = [
		'af-tokens.css',
		'colors.css',
		'affine-v2-defaults.css',
		'ahafrog-note-bridge.css',
		'text-highlight.css'
	];

	var read = async function (host, file) {
		let uri = `resource://zotero/${host}/theme/${file}`;
		let xhr = await Zotero.HTTP.request('GET', uri, { responseType: 'text' });
		return xhr.responseText;
	};

	it("serves byte-identical theme files to both hosts", async function () {
		this.timeout(20000);
		for (let file of FILES) {
			let [note, canvas] = await Promise.all(HOSTS.map(h => read(h, file)));
			assert.equal(canvas, note,
				`${file} differs between the note and canvas hosts -- theme/ is a `
				+ 'single shared directory, so a difference means a stray copy');
		}
	});

	it("maps the engine's v2 token namespace onto the Ahafrog palette", async function () {
		this.timeout(20000);
		// The drift that actually shipped: without these the engine's own popovers
		// resolve to unset and render transparent, showing the document through
		// the menu. Assert on the real thing rather than on file equality alone.
		for (let host of HOSTS) {
			let css = await read(host, 'ahafrog-note-bridge.css');
			assert.include(css, '--affine-v2-text-primary',
				`${host} is missing the v2 text mapping`);
			assert.include(css, '--affine-v2-layer-background-primary',
				`${host} is missing the v2 surface mapping`);
		}
	});

	it("defines the palette in terms of the --af-* tokens, not raw hex", async function () {
		this.timeout(20000);
		// A bridge that hardcodes colour cannot follow a theme change; the whole
		// point of the token layer is that the engine reads our semantics
		let css = await read('ahafrog-note', 'ahafrog-note-bridge.css');
		let v2 = css.split('\n').filter(l => /--affine-v2-[a-z-]+\s*:/.test(l));
		assert.isAbove(v2.length, 0, 'no v2 mappings found at all');
		let hardcoded = v2.filter(l => /:\s*#[0-9a-f]{3,8}/i.test(l));
		assert.lengthOf(hardcoded, 0,
			'these map to raw hex instead of an --af-* token: ' + hardcoded.join(' | '));
	});
});

// Chrome and the iframes are one design system or they are not.
//
// Before this they were not: the hosts had --af-surface/-ink/-accent/-border,
// chrome had its own --af-cream/-aqua/-card vocabulary, and the tokens they did
// share had drifted -- --af-ease-soft was a different curve on each side, and
// chrome's copy won because it was declared later.
describe("the palette reaches chrome, not just the iframes", function () {
	var chromeCSS = null;
	var tokens = null;

	before(async function () {
		let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
		chromeCSS = await Zotero.File.getContentsAsync(PathUtils.join(root,
			'dist', 'build', 'chrome', 'content', 'zotero-platform', 'mac', 'zotero.css'));
		tokens = await Zotero.File.getContentsAsync(PathUtils.join(root,
			'features', 'capture', 'shared', 'theme', 'af-tokens.css'));
	});

	var lightValue = function (name) {
		let light = tokens.slice(tokens.indexOf(':root'),
			tokens.indexOf('}', tokens.indexOf(':root')));
		let m = new RegExp(name + '\\s*:\\s*(.+?);').exec(light);
		if (!m) {
			return null;
		}
		let fb = /var\([^,]+,\s*(.+?)\s*\)$/.exec(m[1].trim());
		return (fb ? fb[1] : m[1]).trim();
	};

	it("carries the shared colour tokens into the compiled chrome CSS", function () {
		for (let name of ['--af-surface', '--af-ink', '--af-accent', '--af-border',
			'--af-focus', '--af-surface-sunken']) {
			assert.include(chromeCSS, name + ':',
				`${name} never reached chrome -- the notebook cannot use it`);
		}
	});

	it("declares each shared token once, so neither side shadows the other", function () {
		// The failure this catches is silent: an import that is overridden later
		// compiles fine and simply has no effect
		//
		// A token may have a light and a dark value -- both come from
		// af-tokens.css, the one source. Anything else declared in chrome is
		// a second source quietly overriding it.
		let declared = (css, name) => new Set(
			(css.match(new RegExp(name + ':[^;]*', 'g')) || [])
				.map(v => v.replace(/\s+/g, ' ').trim()));
		for (let name of ['--af-ease-soft', '--af-ink', '--af-radius-md']) {
			let source = declared(tokens, name);
			let values = declared(chromeCSS, name);
			assert.isAbove(source.size, 0, `${name} is not in af-tokens.css`);
			let stray = [...values].filter(v => !source.has(v));
			assert.deepEqual(stray, [],
				`${name} has a value in chrome that af-tokens.css never declared: ${stray.join(' | ')}`);
		}
	});

	it("uses the same value chrome and iframe side", function () {
		for (let name of ['--af-ease-soft', '--af-radius-md', '--af-space-3']) {
			let want = lightValue(name);
			assert.isOk(want, `${name} missing from af-tokens.css`);
			assert.include(chromeCSS.replace(/\s+/g, ' '), `${name}: ${want}`,
				`${name} drifted between chrome and the hosts`);
		}
	});

	it("leaves the notebook on the shared palette, not stock Zotero variables", async function () {
		let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
		let scss = await Zotero.File.getContentsAsync(PathUtils.join(root,
			'platform', 'scss', 'elements', '_aiNotebook.scss'));
		for (let stock of ['--accent-blue', '--fill-secondary', '--material-background']) {
			assert.notInclude(scss, stock,
				`the notebook still reaches for ${stock} instead of an --af-* token`);
		}
	});
});
