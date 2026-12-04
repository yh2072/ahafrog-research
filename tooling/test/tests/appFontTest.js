"use strict";

// One face, everywhere, chosen once.
//
// The app used to be set in four faces at the same time: the item tree in the
// OS font, the AI panels in --af-font-body, the agent panel in its own
// -apple-system stack, the context pane in whatever `font: message-box` reset
// it to, and the code spans in three different monospaces -- two of which
// asked for an --af-mono that no file ever defined. Settings -> General ->
// 界面字体 governs all of it now (ui/theme/appearance.js writes data-af-font,
// features/capture/shared/theme/af-tokens.css turns it into three tokens).
//
// What this file is for: a stray `font-family: Helvetica` anywhere in the
// chrome is invisible in review and invisible in a screenshot taken on the
// default face. It only shows as "why is this one pane different", months
// later. So the check is on the computed value of the real window.
describe("app font", function () {
	this.timeout(60000);
	var win, doc;

	const FONT_PREF = 'ahafrog.font.ui';

	// The family each face puts at the head of its stack. The faces are
	// declared CJK-first, so this is the Chinese family -- which is also the
	// half that was silently never reached back when the stacks had the system
	// font in front of them.
	const HEADS = {
		wenkai: 'AF WenKai',
		system: 'AF PingFang',
		rounded: 'AF Yuanti',
		kaiti: 'AF Kaiti',
		songti: 'AF Songti'
	};

	before(async function () {
		win = await loadZoteroPane();
		doc = win.document;
	});

	after(async function () {
		Zotero.Prefs.clear(FONT_PREF);
		win.close();
	});

	/** The three families the app is allowed to use, as computed right now. */
	function tokens() {
		let root = win.getComputedStyle(doc.documentElement);
		return {
			body: root.fontFamily,
			display: style(doc.documentElement, '--af-font-display'),
			mono: style(doc.documentElement, '--af-font-mono')
		};
	}

	function style(el, prop) {
		return win.getComputedStyle(el).getPropertyValue(prop).trim();
	}

	it("puts the chosen face on the root of every window we own", function () {
		// Each option has to actually reach the root. The faces are declared
		// CJK-first, so the Chinese family is the head of the stack -- which is
		// also the half that was silently never reached when the stacks had the
		// system font in front of them.
		for (let [face, head] of Object.entries(HEADS)) {
			Zotero.Prefs.set(FONT_PREF, face);
			let { body, display } = tokens();
			assert.include(body, head, `${face}: body stack`);
			assert.include(display, head, `${face}: display stack`);
		}
		// 圆体 is the only option that changes the Latin too, and the only one
		// whose Latin is bundled rather than the system's. It has to come first
		// in its stack: the Chinese faces are confined to CJK by unicode-range
		// and so can sit in front of -apple-system safely, but a Latin face
		// behind a cascade font would never be reached.
		Zotero.Prefs.set(FONT_PREF, 'rounded');
		let { body, display } = tokens();
		assert.match(body, /^"?AF Yuanti"?,\s*"?AF PingFang"?,\s*"?AF Nunito"?/,
			'圆体 body: Chinese first, then the bundled Latin, then the system');
		assert.include(display, 'AF Quicksand', '圆体 display');
	});

	it("sets the Latin in the face's own type, not in the system's", async function () {
		// A Chinese face used to govern only the Chinese. The Latin was always
		// -apple-system, so "2026年发表在 PNAS 上" came out in two unrelated
		// typefaces inside one line -- the original complaint, surviving at the
		// width of a word. Each face names its own Latin now.
		//
		// Measured rather than read off the stack: naming "AF WenKai Text"
		// proves nothing if the ranged twin in front of it swallows the Latin
		// too, or if the @font-face never loaded. Same string, two faces, and
		// the widths have to disagree.
		let probe = (face) => {
			let el = doc.createElement('div');
			el.setAttribute('data-af-font', face);
			el.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;'
				+ 'font-size:40px;font-family:var(--af-font-body)';
			el.textContent = 'Handgloves 2026';
			doc.documentElement.append(el);
			let width = el.getBoundingClientRect().width;
			el.remove();
			return width;
		};
		// font-display: swap means an unloaded face measures as the fallback,
		// which is the very thing this test is trying to tell apart. Nothing
		// on screen uses the bundled Latin until a face asks for it, so ask
		// first and measure after.
		await Promise.all(['AF WenKai Text', 'AF Nunito', 'AF Quicksand']
			.map(family => doc.fonts.load(`40px "${family}"`)));

		let system = probe('system');
		assert.isAbove(system, 0, 'the probe rendered at all');
		for (let face of ['wenkai', 'kaiti', 'songti']) {
			assert.notEqual(probe(face), system,
				`${face}: Latin is still being drawn in the system face`);
		}
		// 圆体 already had its own Latin; it is here so the check covers every
		// face that claims one.
		assert.notEqual(probe('rounded'), system, 'rounded: Latin is the system face');
	});

	it("resolves a face on any element, not only on the root", function () {
		// What the setting's own menu stands on: each item is marked with the
		// face it offers and drawn in it, so the list shows five faces instead
		// of naming them (preferences_general.js, _initFontMenu). That needs the
		// blocks in af-tokens.css to be plain attribute selectors -- anchored to
		// :root they would match the document and nothing else.
		Zotero.Prefs.set(FONT_PREF, 'wenkai');
		let probe = doc.createElement('div');
		probe.setAttribute('data-af-font', 'songti');
		doc.documentElement.append(probe);
		try {
			assert.include(style(probe, '--af-font-display'), 'AF Songti');
			assert.include(tokens().display, 'AF WenKai', 'the root is untouched');
		}
		finally {
			probe.remove();
		}
	});

	it("falls back to 文楷 for a value no face answers to", function () {
		Zotero.Prefs.set(FONT_PREF, 'papyrus');
		assert.equal(Ahafrog.AF.Appearance.uiFont(), 'wenkai');
	});

	it("carries over a choice made when the setting was Chinese-only", function () {
		// The pref was ahafrog.font.zh and picked only the Chinese half. Its
		// values are all still faces, so the migration is a straight move --
		// but it has to happen, or every user who had chosen 宋体 silently went
		// back to 文楷 on upgrade.
		Zotero.Prefs.clear(FONT_PREF);
		Zotero.Prefs.set('ahafrog.font.zh', 'songti');
		Ahafrog.AF.Appearance.prepareFontPref();
		assert.equal(Zotero.Prefs.get(FONT_PREF), 'songti', 'moved to the new pref');
		assert.isFalse(Zotero.Prefs.prefHasUserValue('ahafrog.font.zh'),
			'the old pref is cleared, so it cannot fight a later change');
		Zotero.Prefs.clear(FONT_PREF);
	});

	// Surfaces whose face is deliberately not the app's, with the reason. A new
	// entry here is a decision; a surface that is NOT here and not on a token is
	// a bug.
	const OPT_OUT = [
		// A slide drawn small from its page JSON: the preview has to look like
		// what the deck exports as, not like the app around it
		'.af-slide-preview-el',
		// Math, and a citation rendered in the style's own type
		'.is-math pre',
		'#citation-dialog-preview',
		// The macOS menu bar is drawn by the OS from this element; its type is
		// the system's and setting ours there would look wrong next to every
		// other app's menus
		'#main-menubar',
		// Not a surface: a hidden scratch span that copies in the font of
		// whatever input is being measured (elements/editableText.js)
		'.text-measurement',
		// Menus. On macOS a <menupopup> is a real Cocoa menu: the OS draws it
		// and ignores a CSS family, so setting one would turn this check green
		// without changing a pixel. Left honest instead.
		'menupopup',
		// <popupset> is a bag of popups, and some of the ones in the main window
		// are the platform's rather than ours -- the form autocomplete panel.
		// Our own tooltips and panels sit beside the control they belong to,
		// not in here, and are still checked.
		'popupset'
	];

	it("sets every chrome surface from a token, not from a stack of its own", function () {
		Zotero.Prefs.set(FONT_PREF, 'songti');
		let { body, display, mono } = tokens();
		assert.ok(mono, '--af-font-mono is defined at all');
		let allowed = new Set([body, display, mono]);

		// Only this document. A <browser> or <iframe> is a document of its own
		// and gets data-af-font through the same observer, but its contents are
		// not ours to walk from here.
		let offenders = new Map();
		for (let el of doc.querySelectorAll('*')) {
			if (OPT_OUT.some(sel => el.closest(sel))) {
				continue;
			}
			let family = win.getComputedStyle(el).fontFamily;
			if (!family || allowed.has(family)) {
				continue;
			}
			let classes = el.className && typeof el.className == 'string'
				? '.' + el.className.trim().split(/\s+/).join('.')
				: '';
			let where = el.localName + (el.id ? '#' + el.id : '') + classes;
			// The chain and any inline style, because the selector that set the
			// family is what has to change and a tag name alone rarely finds it
			for (let p = el.parentElement; p; p = p.parentElement) {
				where = p.localName + (p.id ? '#' + p.id : '') + ' > ' + where;
			}
			if (el.style?.fontFamily) {
				where += ' [inline: ' + el.style.fontFamily + ']';
			}
			if (!offenders.has(family)) {
				offenders.set(family, where);
			}
		}
		assert.deepEqual([...offenders.entries()], [],
			'these surfaces are set in a face of their own, so they stop following '
			+ 'Settings -> 界面字体 -- put them on --af-font-body / -display / -mono, '
			+ 'or add them to OPT_OUT with a reason');
	});

	// The setting itself. The static walk above proves the app follows whatever
	// face is chosen; this proves the thing that does the choosing is actually
	// built. It is here because I could not watch it render: the Settings
	// window cannot be driven from the background on macOS, and a menulist is
	// a native popup that ignores a scripted click. So the menu I shipped was,
	// until this test, the one part of the change nobody had seen work.
	it("offers every face in Settings, each drawn in the face it offers", async function () {
		let prefWin = await loadWindow('chrome://zotero/content/preferences/preferences.xhtml', {
			pane: 'zotero-prefpane-general'
		});
		try {
			await prefWin.Zotero_Preferences.waitForFirstPaneLoad();
			let menulist = prefWin.document.getElementById('af-font');
			assert.ok(menulist, 'the font menu is in the General pane');
			assert.equal(menulist.getAttribute('preference'),
				'extensions.zotero.ahafrog.font.ui', 'bound to the pref the app reads');

			let items = [...menulist.querySelectorAll('menuitem')];
			assert.deepEqual(
				items.map(i => i.value).sort(),
				Ahafrog.AF.Appearance.FONTS.slice().sort(),
				'every face the app can be set to is offered, and nothing else');

			// _initFontMenu marks each item with its own face and points it at
			// the display token, so the list shows five faces instead of naming
			// them. If init() threw before reaching it the attribute is absent,
			// and every row would be drawn in the app's current face instead.
			for (let item of items) {
				assert.equal(item.getAttribute('data-af-font'), item.value,
					`${item.value} is marked with its own face`);
				let drawn = prefWin.getComputedStyle(item)
					.getPropertyValue('--af-font-display').trim();
				assert.include(drawn, HEADS[item.value],
					`${item.value} is drawn in its own face, not in the app's current one`);
			}
		}
		finally {
			// Closed in the same turn: a live app window left on screen during
			// a test run is indistinguishable from the real one.
			prefWin.close();
		}
	});
});
