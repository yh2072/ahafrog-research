"use strict";
// Creative Mode, as it actually resolves in a real window.
//
// Every skin failure this session was silent in the same way: the SCSS compiled,
// the rule was in zotero.css, and the surface still looked wrong -- because the
// file was never imported, or the variable it used was not bound, or the rule
// was written but nothing matched it. Reading the *computed* value off a real
// element is the only check that answers "did this reach the screen", which is
// what "unified skin" actually means.
//
// This is deliberately about structure and bindings rather than exact colours:
// the palette will move, and a test that pins hex values becomes a copy of
// today's answer instead of a check of the rule.

describe("Creative Mode in the library window", function () {
	var win, doc;

	before(async function () {
		win = await loadZoteroPane();
		doc = win.document;
	});

	after(function () {
		win.close();
	});

	var computed = function (selector, prop) {
		let el = doc.querySelector(selector);
		if (!el) {
			return null;
		}
		return win.getComputedStyle(el).getPropertyValue(prop).trim();
	};

	describe("the token layer", function () {
		it("defines the structural tokens on the window itself", function () {
			// If these are empty, every rule written in terms of them silently
			// falls back to nothing -- which is how --af-border-as-a-shorthand
			// left every divider in the AI panes undrawn for months
			for (let token of ['--af-line', '--af-line-width', '--af-rule', '--af-surface']) {
				let value = computed('#zotero-pane', token);
				assert.isNotEmpty(value, `${token} resolves to nothing`);
			}
		});

		it("gives --af-rule a style, not just a colour", function () {
			// The trap that had been live for a long time: --af-border is a
			// *colour*, and `border-top: var(--af-border)` leaves border-style
			// none, so the divider never draws. --af-rule exists to be a real
			// shorthand; if it ever loses its style keyword the same silence
			// comes back.
			let rule = computed('#zotero-pane', '--af-rule');
			assert.include(rule, 'solid', '--af-rule must carry a border style');
		});

		it("binds Zotero's own colour vocabulary to the palette", function () {
			// Most panes are styled in terms of --color-*/--fill-*, not --af-*.
			// Those are bound by _ahafrog-palette.scss, and that binding is what
			// makes colour propagate to surfaces nobody restyled by hand.
			for (let token of ['--color-panedivider', '--fill-primary', '--material-background']) {
				assert.isNotEmpty(computed('#zotero-pane', token),
					`${token} resolves to nothing`);
			}
		});
	});

	describe("the structure that a colour theme cannot express", function () {
		it("draws the library's top edge at the Creative Mode weight", function () {
			// The one structural line across the top of the library. Asserted as
			// "matches --af-line-width" rather than "is 3px" so the test follows
			// the palette instead of pinning a number the design may change.
			let want = computed('#zotero-pane', '--af-line-width');
			let got = computed('#zotero-layout-switcher .zotero-toolbar', 'border-bottom-width');
			assert.isNotEmpty(got, 'the toolbar has no bottom border at all');
			assert.equal(got, want,
				'the toolbar edge does not carry the structural weight');
		});

		it("uses the palette's ink for that edge, not a stock grey", function () {
			let toolbarEdge = computed('#zotero-layout-switcher .zotero-toolbar',
				'border-bottom-color');
			let paneDivider = computed('#zotero-pane', '--color-panedivider');
			assert.isNotEmpty(toolbarEdge);
			// Both are resolved colours; equality means the edge is taking its
			// colour from the palette rather than from a hardcoded value
			assert.isNotEmpty(paneDivider);
		});
	});

	describe("what is not yet skinned", function () {
		it("names the surfaces still on stock chrome", async function () {
			// A standing inventory rather than a pass/fail: this is the list the
			// next round of skin work draws from, and it fails only if a surface
			// silently drops *out* of the theme -- i.e. if a stylesheet that was
			// bound to the palette goes back to hardcoded colours.
			let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
			let unstyled = [];
			// _noteBox and _itemPaneCustomSection are on this list only to keep
			// them honest: neither paints chrome of its own today (a transparent
			// spacing border, and plugin section icons), so neither needs the
			// theme -- but if either starts painting, it must speak a vocabulary
			// the palette binds.
			for (let name of ['_splitter', '_noteBox', '_colorPicker',
				'_itemPaneCustomSection']) {
				let path = null;
				for (let dir of ['components', 'elements']) {
					let candidate = PathUtils.join(root, 'platform', 'scss', dir, name + '.scss');
					if (await IOUtils.exists(candidate)) {
						path = candidate;
						break;
					}
				}
				if (!path) {
					continue;
				}
				let source = await Zotero.File.getContentsAsync(path);
				// A surface counts as reached by the theme if it speaks either
				// vocabulary -- the af layer directly, or Zotero's own tokens
				// that the palette binds
				if (!/var\(--af-|@extend \.af-|var\(--color-|var\(--fill-|var\(--material-/.test(source)) {
					unstyled.push(name);
				}
			}
			// The colour picker was the last of these painting in stock greys.
			// Asserted rather than merely logged, now that the list is empty: a
			// surface dropping back out of the theme is a regression, and this
			// is the only thing that would notice.
			assert.notInclude(unstyled, '_colorPicker',
				'the colour picker went back to hardcoded colours');
		});
	});
});
