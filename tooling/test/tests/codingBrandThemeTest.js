"use strict";
// The coding workbench wears the app's palette.
//
// Every failure mode on this path is silent. The generated file can drift from
// af-tokens.css; the server patch sits in an ESM module where a require() would
// throw into a catch that logs and moves on; the path could resolve to nothing.
// None of that breaks the tab -- it just leaves a workbench in someone else's
// colours, which reads as "the theme did not take" rather than as a bug.

describe("coding brand theme", function () {
	const ROOT = 'features/experiment/coding';
	const THEME = ROOT + '/shell/ahafrog-brand-theme.json';
	const SERVER = ROOT + '/shell/out/vs/server/node/webClientServer.js';
	const TOKENS = 'features/capture/shared/theme/af-tokens.css';

	var read = async function (relPath) {
		let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
		let path = PathUtils.join(root, ...relPath.split('/'));
		return Zotero.File.getContentsAsync(path);
	};

	var theme = null;
	var tokenValue = null;

	before(async function () {
		theme = JSON.parse(await read(THEME));
		let tokens = await read(TOKENS);
		// The light block is first; taking the last value would give a dark
		// workbench inside a light app
		let light = tokens.slice(tokens.indexOf(':root'), tokens.indexOf('}', tokens.indexOf(':root')));
		// The primary is an indirection (--af-accent: var(--af-sky) under the
		// default data-af-accent block), so a name missing from the light
		// block is looked up there and followed back to a light literal
		let start = tokens.indexOf(':root,\n:root[data-af-accent="sky"]');
		let accentBlock = tokens.slice(start, tokens.indexOf('}', start));
		let semStart = tokens.indexOf('/* Everything that means "the primary"');
		let semantic = tokens.slice(semStart, tokens.indexOf('}', semStart));
		tokenValue = function (name, depth = 0) {
			let m = light.match(new RegExp(name + '\\s*:\\s*(.+?);'))
				|| accentBlock.match(new RegExp(name + '\\s*:\\s*(.+?);'))
				|| semantic.match(new RegExp(name + '\\s*:\\s*(.+?);'));
			if (!m) {
				return null;
			}
			let ref = m[1].trim().match(/^var\((--af-[a-z0-9-]+)\)$/i);
			if (ref && depth < 4) {
				return tokenValue(ref[1], depth + 1);
			}
			let fallback = m[1].match(/var\([^,]+,\s*(#[0-9a-f]{3,8})\s*\)/i);
			return (fallback ? fallback[1] : m[1].trim()).toLowerCase();
		};
	});

	it("derives its colours from the shared palette, not a second copy", async function () {
		assert.equal(theme.colors['editor.background'], tokenValue('--af-surface'),
			'editor background drifted from --af-surface');
		assert.equal(theme.colors['editor.foreground'], tokenValue('--af-ink'),
			'editor foreground drifted from --af-ink');
		assert.equal(theme.colors['sideBar.background'], tokenValue('--af-surface-sunken'),
			'side bar drifted from --af-surface-sunken');
		assert.equal(theme.colors['button.background'], tokenValue('--af-accent'),
			'button drifted from --af-accent');
		assert.equal(theme.colors.focusBorder, tokenValue('--af-focus'),
			'focus ring drifted from --af-focus');
	});

	it("takes the accent's own legible ink rather than white", function () {
		// This asserted the literal '#2f3826' -- the *old* palette's accent ink --
		// so it was a copy of an answer rather than a check of the rule, and it
		// went red the moment the palette changed while nothing was actually
		// wrong. The rule is: whatever ink the palette pairs with the accent,
		// and never white, which fails contrast on a pastel accent.
		assert.equal(theme.colors['button.foreground'], tokenValue('--af-accent-ink'));
		assert.notEqual(theme.colors['button.foreground'].toLowerCase(), '#ffffff');
	});

	it("gives every side bar row state its own colour", function () {
		// Hover and inactive-selection were both --af-surface-sunken, and so is
		// the side bar itself: under the old sand palette that collision was
		// invisible by luck, under this one hovering a file in the explorer
		// changed nothing at all.
		let sideBar = theme.colors['sideBar.background'];
		assert.notEqual(theme.colors['list.hoverBackground'], sideBar,
			'hover must be visible against the side bar it sits on');
		assert.notEqual(theme.colors['list.inactiveSelectionBackground'], sideBar,
			'a selected row must still read as selected when focus moves away');
		assert.notEqual(theme.colors['list.hoverBackground'],
			theme.colors['list.activeSelectionBackground'],
			'hover and selection are different states and must look different');
	});

	it("colours the title bar, which embed mode does not actually hide", function () {
		// 'window.customTitleBarVisibility': 'never' was read as "the title bar
		// is gone, so it needs no colours". The web workbench still draws the
		// strip with the command centre in it, and it was the one white
		// rectangle left in a cream app.
		assert.equal(theme.colors['titleBar.activeBackground'],
			tokenValue('--af-surface-sunken'));
		assert.equal(theme.colors['commandCenter.background'],
			tokenValue('--af-surface-raised'));
	});

	it("is loaded by the server in a way that actually runs", async function () {
		let js = await read(SERVER);
		let i = js.indexOf('ahafrog-brand-theme.json');
		assert.isAbove(i, -1, 'the server never reads the brand theme');
		let near = js.slice(Math.max(0, i - 400), i + 200);
		// This module is ESM: require() would throw ReferenceError straight into
		// the catch below it and log a warning nobody reads
		assert.notInclude(near, 'require(',
			'the brand theme must not be loaded with require() in an ESM module');
		assert.include(near, 'promises.readFile',
			'expected the same read the file already uses for product.overrides.json');
		assert.include(near, 'APP_ROOT',
			'the path must be anchored at APP_ROOT, not relative to the module');
	});

	describe("the colour sheet", function () {
		// The handful of colours Void hardcodes in its own CSS, where no theme id
		// exists to override. Delivered as a user sheet into the content process,
		// the way Studio's skin is. It carries no structure -- see below.
		it("is wired into the server's start path, both spawn and reuse", async function () {
			let js = await read(ROOT + '/bridge/server.js');
			assert.include(js, 'Coding.Skin?.apply(spawned.url)',
				'a fresh daemon gets a new port, so the sheet must be re-scoped');
			assert.include(js, 'Coding.Skin?.apply(existing.url)',
				'the sheet is registered for one origin at a time, so reusing a '
				+ 'session must claim it back');
		});

		it("carries no structure at all", async function () {
			let js = await read(ROOT + '/bridge/skin.js');
			// The colour sheet only; the composer below it is the one place
			// structure came back, and is held to its own rule next
			let start = js.indexOf('const CSS');
			let css = js.slice(start, js.indexOf('`;', start));
			// Removed by decision, not by accident. The same design language,
			// applied blind to the Studio web app, matched its project cards with
			// a [role="button"] rule and rendered them as ellipses. Colour that
			// lands on the wrong element is merely wrong; a border, a radius or a
			// shadow changes the shape and layout of something never measured.
			//
			// If structure returns it must be aimed at named elements that have
			// been looked at -- and this assertion should be the thing that makes
			// someone say so out loud.
			for (let property of ['border', 'box-shadow', 'border-radius', 'font-weight']) {
				assert.notInclude(css, property + ':',
					`the coding skin must not set ${property}`);
			}
		});

		it("puts structure only on the elements it measured", async function () {
			// The structure that came back (the composer drawn as Studio's,
			// list rows and tabs as the library's), said out loud: every rule
			// that changes a shape is aimed at a named element read off the
			// live workbench, never at a guessed class
			let js = await read(ROOT + '/bridge/skin.js');
			let start = js.indexOf('function composerCSS()');
			let css = js.slice(start, js.indexOf('var _unsubscribe', start))
				.replace(/\/\*[\s\S]*?\*\//g, '');
			let measured = [
				'.monaco-workbench .void-input',
				'.monaco-workbench .monaco-list-row',
				'.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab',
			];
			let rules = css.match(/[^{}]+\{[^{}]*\}/g) || [];
			let shaped = rules.filter(rule => /(^|[\s;])(border|border-radius|box-shadow|font-weight)\s*:/.test(rule.split('{')[1]));
			assert.isAbove(shaped.length, 0);
			for (let rule of shaped) {
				let selectors = rule.split('{')[0].split(',').map(sel => sel.trim()).filter(Boolean);
				for (let selector of selectors) {
					assert.isTrue(measured.some(m => selector.startsWith(m)),
						'structure on an element nobody measured: ' + selector);
				}
			}
		});

		it("only sets what the theme cannot reach", async function () {
			let js = await read(ROOT + '/bridge/skin.js');
			let css = js.slice(js.indexOf('const CSS'), js.indexOf('this.sheetURI'));
			// Every rule here is a colour Void hardcodes in its own stylesheet,
			// where no theme id exists. Anything a theme *can* name belongs in
			// ahafrog-brand-theme.json, which also reaches the editor and terminal.
			assert.include(css, '--void-link-color');
			assert.include(css, 'void-openfolder-button');
			// Never inside the editor: text and the cursor are laid out by
			// measurement there
			assert.notInclude(css, '.monaco-editor ');
		});

		it("does not reach into the editor", async function () {
			let js = await read(ROOT + '/bridge/skin.js');
			// Text rendering, the cursor and the minimap are laid out to the
			// pixel by measurement; even a colour override there is a place this
			// sheet has no business being, and the theme covers it properly.
			assert.notInclude(js, '.monaco-editor ');
		});

	});

	describe("the workbench's own branding", function () {
		it("does not auto-check for updates it cannot apply", async function () {
			let js = await read(ROOT
				+ '/shell/out/vs/workbench/contrib/void/browser/voidUpdateActions.js');
			// The updaters are all electron-main. Served over http the check can
			// only fail, and each failure raised a *sticky* notification telling
			// our users to reinstall a different editor -- five seconds after
			// every launch, then every three hours.
			assert.include(js, 'isWeb');
			assert.notInclude(js, 'voideditor.com');
		});

		it("does not claim a third party records our users' usage", async function () {
			let js = await read(ROOT
				+ '/shell/out/vs/platform/telemetry/common/telemetryService.js');
			// The setting description said so in the Settings UI, about a
			// metrics service that only exists in the Electron main process and
			// therefore never runs here. A false privacy disclosure is worse
			// than a missing one.
			assert.notInclude(js, 'records basic usage');
		});
	});

	it("applies as a configuration default, which survives the theme service", async function () {
		let js = await read(SERVER);
		// initialColorTheme only paints the first frame and is replaced once the
		// real theme loads; colorCustomizations is what persists
		assert.include(js, "'workbench.colorCustomizations'");
		assert.include(js, "'workbench.colorTheme'");
	});

	it("follows the app between light and dark without a reload", async function () {
		let js = await read(SERVER);
		// The page's prefers-color-scheme tracks the app's Appearance setting
		// live, so auto-detect can switch themes -- as long as each half of the
		// palette is scoped to its own base theme. Unscoped, the dark base
		// showed under the light colours, which is why auto-detect was off and
		// the workbench stayed in whichever half it was loaded with
		assert.include(js, "defaults['window.autoDetectColorScheme'] = true");
		assert.include(js, "'workbench.preferredLightColorTheme'");
		assert.include(js, "'workbench.preferredDarkColorTheme'");
		// The server's own template literals, matched as text
		/* eslint-disable no-template-curly-in-string */
		assert.include(js, '[`[${brand.base}]`]: brand.colors');
		assert.include(js, '[`[${brand.baseDark}]`]: brand.colorsDark');
		/* eslint-enable no-template-curly-in-string */
	});
});
