/*
	***** BEGIN LICENSE BLOCK *****

	Copyright © 2026 Ahafrog

	This file is part of Zotero.

	Zotero is free software: you can redistribute it and/or modify
	it under the terms of the GNU Affero General Public License as published by
	the Free Software Foundation, either version 3 of the License, or
	(at your option) any later version.

	Zotero is distributed in the hope that it will be useful,
	but WITHOUT ANY WARRANTY; without even the implied warranty of
	MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
	GNU Affero General Public License for more details.

	You should have received a copy of the GNU Affero General Public License
	along with Zotero.  If not, see <http://www.gnu.org/licenses/>.

	***** END LICENSE BLOCK *****
*/

/**
 * The user's choice of primary colour, visual style and typeface, applied
 * everywhere.
 *
 * The CSS half lives in features/capture/shared/theme/af-tokens.css: blocks
 * keyed on `data-af-accent` and `data-af-style` on the document root point the
 * semantic tokens at a hue and a structure. This half puts those two attributes
 * on every document that loads the tokens -- the main window, preferences,
 * dialogs, and the note/canvas/reader iframes, which are separate documents
 * and would otherwise stay on the default.
 *
 * Light/dark is not here: that is Zotero's own Appearance setting, which Gecko
 * already turns into prefers-color-scheme for every document.
 *
 * @namespace
 */
Ahafrog.AF = Ahafrog.AF || {};

Ahafrog.AF.Appearance = new function () {
	const ACCENT_PREF = 'ahafrog.theme.accent';
	const STYLE_PREF = 'ahafrog.theme.style';
	// The one face the whole interface is set in (Settings -> General ->
	// 界面字体). 文楷 by default: calmer for reading than the system sans.
	//
	// What it means lives in ONE place -- features/capture/shared/theme/
	// af-tokens.css, search for data-af-font -- which the generator copies into
	// chrome. This file only decides which value is current and puts it on every
	// document root.
	const FONT_PREF = 'ahafrog.font.ui';
	// It used to be ahafrog.font.zh and chose only the Chinese half of the type,
	// leaving Latin on the system face whatever was picked. Migrated once in
	// init(), because the values carried over unchanged -- the setting grew a
	// scope, not a new vocabulary.
	const LEGACY_FONT_PREF = 'ahafrog.font.zh';
	this.FONTS = ['wenkai', 'system', 'rounded', 'kaiti', 'songti'];

	/** @return {String} one of FONTS */
	this.uiFont = function () {
		let value = String(Zotero.Prefs.get(FONT_PREF) || 'wenkai');
		return this.FONTS.includes(value) ? value : 'wenkai';
	};

	// For pages outside the app's chrome -- the 学术设计 workspace and the
	// Coding workbench, which run in a content process whose origin cannot load
	// resource:// or chrome:// at all. They get the chosen face from the
	// *system* instead, so these are full or PostScript names: local() does not
	// match a family name. The bundled 文楷 is unreachable there, so wenkai asks
	// for an installed copy and then the system kai; 圆体 cannot have Quicksand
	// or Nunito either, so its Latin stays the system's and only the Chinese
	// turns round.
	const LOCAL_CJK = {
		wenkai: ['LXGW WenKai Regular', 'LXGWWenKai-Regular', 'Kaiti SC Regular', 'STKaitiSC-Regular', 'STKaiti'],
		system: ['PingFang SC Regular', 'PingFangSC-Regular'],
		rounded: ['Yuanti SC Regular', 'YuantiSC-Regular', 'STYuanti-SC-Regular', 'PingFang SC Regular'],
		kaiti: ['Kaiti SC Regular', 'STKaitiSC-Regular', 'STKaiti'],
		songti: ['Songti SC Regular', 'STSongti-SC-Regular', 'STSong'],
	};
	const CJK_RANGE = 'U+2E80-2EFF, U+3000-303F, U+3400-4DBF, U+4E00-9FFF, U+F900-FAFF, '
		+ 'U+FE30-FE4F, U+FF00-FFEF, U+2018-201F, U+2026';
	// Each stack ends on PingFang, so a face that is not installed falls back to
	// the system's own rather than to whatever Gecko picks
	const SYSTEM_LATIN = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", system-ui, sans-serif';

	/**
	 * An @font-face for pages outside the app's chrome: the chosen Chinese face
	 * from the system under one CJK-only name, to put first in a stack.
	 *
	 * CJK-only on purpose. Every one of these families carries Latin glyphs too,
	 * and naming the family directly would set the page's English in Kaiti as
	 * well.
	 *
	 * @param {String} name - the family name to declare
	 * @return {String} CSS
	 */
	this.cjkFontFace = function (name) {
		let src = LOCAL_CJK[this.uiFont()].map(n => `local("${n}")`).join(', ');
		return `@font-face { font-family: "${name}"; src: ${src}; unicode-range: ${CJK_RANGE}; }`;
	};

	/**
	 * The font-family list for those same pages, given the name they declared
	 * with cjkFontFace(). CJK face first: on macOS -apple-system already
	 * cascades to PingFang, so anything listed after it is never reached.
	 *
	 * @param {String} [name] - the declared CJK family name, if any
	 * @return {String} a CSS font-family list
	 */
	this.fontStack = function (name) {
		return (name ? `"${name}", ` : '') + SYSTEM_LATIN;
	};

	this.ACCENTS = ['sky', 'butter', 'pink', 'lavender', 'matcha', 'tangerine'];
	this.STYLES = ['pastel', 'poster', 'plain'];

	// The grounds a custom accent's text shade has to read on -- the page and
	// card surfaces of each theme (af-tokens.css --af-surface / -raised).
	const LIGHT_GROUNDS = ['#f7f9fc', '#ffffff'];
	const DARK_GROUNDS = ['#15171c', '#1e2128'];
	const DEEP_INK = '#13202e';

	// WeakRefs, because a closed dialog's document should not be kept alive
	// just so a later pref change can repaint it
	let _docs = new Set();
	let _observerAdded = false;

	/**
	 * The current choice, normalised.
	 *
	 * @return {{ accent: String, custom: String|null, style: String }}
	 */
	this.get = function () {
		let accent = String(Zotero.Prefs.get(ACCENT_PREF) || 'sky').trim().toLowerCase();
		let style = String(Zotero.Prefs.get(STYLE_PREF) || 'pastel');
		let custom = null;
		if (/^#[0-9a-f]{6}$/.test(accent)) {
			custom = accent;
			accent = 'custom';
		}
		else if (!this.ACCENTS.includes(accent)) {
			accent = 'sky';
		}
		if (!this.STYLES.includes(style)) {
			style = 'pastel';
		}
		return { accent, custom, style };
	};

	/**
	 * @param {String} accent - one of ACCENTS, or a #rrggbb colour
	 */
	this.setAccent = function (accent) {
		Zotero.Prefs.set(ACCENT_PREF, accent);
	};

	/**
	 * @param {String} style - one of STYLES
	 */
	this.setStyle = function (style) {
		Zotero.Prefs.set(STYLE_PREF, style);
	};

	/**
	 * Paint the current choice onto one document, and keep it painted.
	 *
	 * @param {Document} doc
	 */
	let _fontReported = false;

	// One face per option worth checking, with a character it has to carry:
	// 圆体 is the only one whose Latin is bundled, so that is what we probe
	// there, and the others stand or fall on their Chinese.
	const PROBE_FACE = {
		wenkai: { family: 'AF WenKai', sample: '中' },
		system: { family: 'AF PingFang', sample: '中' },
		rounded: { family: 'AF Quicksand', sample: 'A' },
		kaiti: { family: 'AF Kaiti', sample: '中' },
		songti: { family: 'AF Songti', sample: '中' },
	};

	this.applyTo = function (doc) {
		let root = doc?.documentElement;
		if (!root) {
			return;
		}
		let { accent, custom, style } = this.get();
		root.setAttribute('data-af-accent', accent);
		root.setAttribute('data-af-style', style);
		root.setAttribute('data-af-font', this.uiFont());
		// Once, from the main window: whether the chosen face actually loaded,
		// which nothing else would tell -- a font that fails falls back silently
		if (!_fontReported && root.id == 'main-window') {
			_fontReported = true;
			let win = doc.defaultView;
			let face = PROBE_FACE[this.uiFont()];
			win?.setTimeout(() => {
				doc.fonts.load(`16px "${face.family}"`, face.sample).then((faces) => {
					Zotero.debug('Appearance: face ' + this.uiFont()
						+ ', ' + face.family + ' loaded: ' + faces.length
						+ ', root font-family: ' + win.getComputedStyle(root).fontFamily, 3);
				}, e => Zotero.debug('Appearance: ' + face.family + ' did not load -- ' + e, 1));
			}, 3000);
		}
		// A plain XML document's root is an Element with no style of its own.
		// The data-af-* attributes above still land, which is all such a
		// document could use anyway
		if (root.style) {
			let parts = custom ? this.customParts(custom) : null;
			for (let [name, value] of Object.entries(CUSTOM_PROPS)) {
				if (parts) {
					root.style.setProperty(name, parts[value]);
				}
				else {
					root.style.removeProperty(name);
				}
			}
		}
		_docs.add(new WeakRef(doc));
	};

	const CUSTOM_PROPS = {
		'--af-custom': 'fill',
		'--af-custom-hover': 'hover',
		'--af-custom-text-light': 'textLight',
		'--af-custom-text-dark': 'textDark',
		'--af-custom-on': 'on',
	};

	/**
	 * Everything CSS cannot derive from one typed colour.
	 *
	 * The six presets ship hand-checked shades; a typed colour has to earn the
	 * same guarantees here. The text shade is walked darker (on light paper) or
	 * lighter (on dark) until it clears 4.5:1 on *both* grounds of that theme,
	 * so a pale custom colour still produces readable links and labels.
	 *
	 * @param {String} hex - #rrggbb
	 * @return {{ fill, hover, textLight, textDark, on }}
	 */
	this.customParts = function (hex) {
		let rgb = parseHex(hex);
		let onDeep = contrast(rgb, parseHex(DEEP_INK));
		let onWhite = contrast(rgb, [255, 255, 255]);
		return {
			fill: hex,
			hover: toHex(mix(rgb, [0, 0, 0], 0.1)),
			textLight: toHex(readableOn(rgb, LIGHT_GROUNDS.map(parseHex), [0, 0, 0])),
			textDark: toHex(readableOn(rgb, DARK_GROUNDS.map(parseHex), [255, 255, 255])),
			on: onDeep >= onWhite ? DEEP_INK : '#ffffff',
		};
	};

	// The presets' parts as literal colours, for surfaces that cannot read our
	// CSS variables -- the remote Studio and Coding workbenches, which run in a
	// content process and get a generated user sheet instead. Mirrors the hue
	// tokens in features/capture/shared/theme/af-tokens.css; change both.
	const PRESETS = {
		sky: { fill: '#7fb9e6', hover: '#6aa9db', hoverDark: '#96c7ec', softLight: '#e5f0fa', softDark: '#1b2a39', textLight: '#2b6a9b', textDark: '#7fb9e6' },
		butter: { fill: '#f4d77a', hover: '#ebc95c', hoverDark: '#f6df93', softLight: '#fcf4d9', softDark: '#2d2818', textLight: '#7f5f00', textDark: '#f4d77a' },
		pink: { fill: '#f98ba9', hover: '#ef7396', hoverDark: '#fba3bb', softLight: '#fee5ec', softDark: '#33202a', textLight: '#b8325c', textDark: '#f98ba9' },
		lavender: { fill: '#d6beea', hover: '#c7a9e0', hoverDark: '#e0cdef', softLight: '#f3ecfa', softDark: '#29233a', textLight: '#6e4a9e', textDark: '#d6beea' },
		matcha: { fill: '#b7c96a', hover: '#a3b656', hoverDark: '#c6d583', softLight: '#eef3da', softDark: '#232a18', textLight: '#556a12', textDark: '#b7c96a' },
		tangerine: { fill: '#ff8f45', hover: '#f47b2c', hoverDark: '#ffa466', softLight: '#ffeadb', softDark: '#34241a', textLight: '#a84a08', textDark: '#ff8f45' },
	};

	/**
	 * The current accent as literal colours for both themes.
	 *
	 * @return {{ fill, hover, hoverDark, softLight, softDark, textLight, textDark, on }}
	 */
	this.resolved = function () {
		let { accent, custom } = this.get();
		if (!custom) {
			return { ...PRESETS[accent], on: DEEP_INK };
		}
		let parts = this.customParts(custom);
		let rgb = parseHex(custom);
		return {
			fill: parts.fill,
			hover: parts.hover,
			hoverDark: toHex(mix(rgb, [255, 255, 255], 0.15)),
			softLight: toHex(mix(rgb, parseHex(LIGHT_GROUNDS[0]), 0.84)),
			softDark: toHex(mix(rgb, parseHex(DARK_GROUNDS[0]), 0.84)),
			textLight: parts.textLight,
			textDark: parts.textDark,
			on: parts.on,
		};
	};

	/**
	 * Run `fn` now and whenever the accent or style changes.
	 *
	 * For surfaces that have to rebuild something (a user sheet) rather than
	 * merely re-read a variable.
	 *
	 * @param {Function} fn
	 * @return {Function} unsubscribe
	 */
	this.subscribe = function (fn) {
		let symbols = [ACCENT_PREF, STYLE_PREF, FONT_PREF].map(
			pref => Zotero.Prefs.registerObserver(pref, () => fn(this.get())));
		return () => symbols.forEach(s => Zotero.Prefs.unregisterObserver(s));
	};

	/**
	 * The font pref's default, and the one-time move off the old pref name.
	 *
	 * Separate from init() because init() is idempotent -- it returns on its
	 * second call -- so a migration living inside it could not be exercised,
	 * and a migration nobody can run is a migration nobody knows is broken.
	 */
	this.prepareFontPref = function () {
		try {
			// A default for the preferences pane to bind to. Set here, not in
			// the defaults file: that file only reaches a staged build through a
			// full rebuild
			let defaults = Services.prefs.getDefaultBranch('extensions.zotero.');
			if (defaults.getPrefType(FONT_PREF) == Services.prefs.PREF_INVALID) {
				defaults.setStringPref(FONT_PREF, 'wenkai');
			}
			// Carry over a choice made while the setting was Chinese-only. The
			// legacy values are all still faces, so it is a straight move;
			// clearing the old one afterwards keeps it from fighting a later
			// change
			if (Zotero.Prefs.prefHasUserValue(LEGACY_FONT_PREF)) {
				if (!Zotero.Prefs.prefHasUserValue(FONT_PREF)) {
					Zotero.Prefs.set(FONT_PREF, String(Zotero.Prefs.get(LEGACY_FONT_PREF)));
				}
				Zotero.Prefs.clear(LEGACY_FONT_PREF);
			}
		}
		catch (e) {
			Zotero.logError(e);
		}
	};

	/**
	 * Start following the prefs. Idempotent.
	 *
	 * One observer for the whole app rather than one per window: a document
	 * element being inserted is the single moment every chrome document,
	 * dialog and in-process iframe passes through, so nothing has to remember
	 * to call applyTo() -- including surfaces written after this.
	 */
	this.init = function () {
		if (_observerAdded) {
			return;
		}
		_observerAdded = true;
		Services.obs.addObserver(this, 'document-element-inserted');
		Zotero.Prefs.registerObserver(ACCENT_PREF, () => this.refresh());
		Zotero.Prefs.registerObserver(STYLE_PREF, () => this.refresh());
		this.prepareFontPref();
		Zotero.Prefs.registerObserver(FONT_PREF, () => this.refresh());
		let windows = Services.wm.getEnumerator(null);
		while (windows.hasMoreElements()) {
			this.applyTo(windows.getNext().document);
		}
	};

	/**
	 * nsIObserver for document-element-inserted.
	 */
	this.observe = function (doc, topic) {
		if (topic != 'document-element-inserted' || !doc?.documentElement) {
			return;
		}
		// Only our own documents. Web pages, snapshots and the reader's PDF text
		// layer belong to someone else, and an attribute on their root is a
		// fingerprint at best and a style collision at worst.
		let url = doc.documentURI || '';
		if (!url.startsWith('chrome://') && !url.startsWith('resource://zotero/')) {
			return;
		}
		this.applyTo(doc);
		Ahafrog.AF.Dialog?.dressCommonDialog(doc);
	};

	/**
	 * Repaint every live document after a pref change.
	 */
	this.refresh = function () {
		for (let ref of [..._docs]) {
			let doc = ref.deref();
			if (!doc || !doc.documentElement) {
				_docs.delete(ref);
				continue;
			}
			_docs.delete(ref);
			this.applyTo(doc);
		}
	};

	function parseHex(hex) {
		let h = hex.replace('#', '');
		return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
	}

	function toHex(rgb) {
		return '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v)))
			.toString(16).padStart(2, '0')).join('');
	}

	function mix(a, b, t) {
		return a.map((v, i) => v + (b[i] - v) * t);
	}

	function luminance(rgb) {
		let [r, g, b] = rgb.map((v) => {
			v /= 255;
			return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	}

	function contrast(a, b) {
		let [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
		return (hi + 0.05) / (lo + 0.05);
	}

	/**
	 * The first step from `rgb` toward `target` that reads at 4.5:1 on every
	 * ground. Steps of 5% keep the result as close to the chosen hue as the
	 * contrast rule allows; reaching the target (black or white) always passes.
	 */
	function readableOn(rgb, grounds, target) {
		for (let t = 0; t <= 1; t += 0.05) {
			let shade = mix(rgb, target, t);
			if (grounds.every(g => contrast(shade, g) >= 4.5)) {
				return shade;
			}
		}
		return target;
	}
};
