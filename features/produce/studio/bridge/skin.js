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
 * Creative Mode, applied to the design workspace.
 *
 * Studio's UI is not ours: it is the vendored open-design web app, served by a
 * local daemon into a *remote* <browser>. Chrome cannot reach into it -- the
 * document lives in another process -- so none of the app's SCSS has ever
 * touched it. That is why the workspace still looked like a different product
 * while everything around it had been restyled.
 *
 * A user stylesheet registered with nsIStyleSheetService does reach it: the
 * style system applies it inside the content process. It is scoped with
 * @-moz-document to the daemon's own origin, so it cannot leak onto the Coding
 * shell or any other localhost page the app opens.
 *
 * Selectors lean on roles and element names rather than upstream's class names,
 * which are hashed and churn between versions. A selector that stops matching
 * costs a missed accent, not a broken page.
 *
 * @namespace
 */
Ahafrog.Studio = Ahafrog.Studio || {};

Ahafrog.Studio.Skin = new function () {
	var _origin = null;
	var _uri = null;

	/**
	 * The sheet, built from the user's current accent and style.
	 *
	 * af-tokens.css cannot be reused here: it is served from resource://, which
	 * the daemon's origin cannot load, and a user sheet has no import path of
	 * its own. So the values are literals -- the neutrals mirror af-tokens.css,
	 * the accent comes from Ahafrog.AF.Appearance.resolved().
	 *
	 * It overrides open-design's *own* design tokens (web/src/styles/tokens.css)
	 * rather than styling its elements. Every surface in that app is drawn from
	 * those ~60 variables, so re-pointing them repaints the whole workspace in
	 * our palette, with upstream's layout untouched -- which is what the old
	 * colour-only sheet was reaching for and could not get by selector.
	 *
	 * `!important` on custom properties because a user sheet loses to the
	 * page's own :root otherwise. Light and dark follow prefers-color-scheme,
	 * which Gecko feeds from Zotero's Appearance setting -- overriding the
	 * workspace's own theme toggle on purpose, so Studio cannot be the one
	 * light panel in a dark app.
	 */
	function buildCSS() {
		let a = Ahafrog.AF?.Appearance?.resolved?.()
			|| { fill: '#7fb9e6', hover: '#6aa9db', hoverDark: '#96c7ec', softLight: '#e5f0fa', softDark: '#1b2a39', textLight: '#2b6a9b', textDark: '#7fb9e6', on: '#13202e' };
		let style = Ahafrog.AF?.Appearance?.get?.().style || 'pastel';
		let radius = { pastel: [6, 8, 12, 16], poster: [6, 8, 10, 13], plain: [3, 4, 6, 8] }[style];
		let shadows = style == 'plain'
			? { sm: 'none', md: '0 1px 4px rgba(0,0,0,.12)', lg: '0 2px 8px rgba(0,0,0,.14)' }
			: { sm: '0 1px 2px rgba(22,34,56,.06)', md: '0 1px 2px rgba(22,34,56,.06), 0 4px 14px rgba(22,34,56,.07)', lg: '0 2px 6px rgba(22,34,56,.08), 0 14px 36px rgba(22,34,56,.12)' };
		let i = ' !important';
		// The app's face (Settings -> General -> 界面字体, 文楷 by default), as in
		// Coding (coding/bridge/skin.js), so the workspace reads in the same
		// type as the rest of the app. Only the Chinese half can follow here:
		// this origin cannot load the bundled files, so the face comes from the
		// system, CJK-only and first in the stack -- after -apple-system it
		// would never be reached, since the system font already cascades to
		// PingFang.
		let zhFace = Ahafrog.AF?.Appearance?.cjkFontFace?.('AF Workspace Zh') || '';
		let system = Ahafrog.AF?.Appearance?.fontStack?.(zhFace && 'AF Workspace Zh')
			|| '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", system-ui, sans-serif';
		let theme = (t) => `
	--bg: ${t.surface}${i};
	--bg-app: ${t.surface}${i};
	--bg-panel: ${t.raised}${i};
	--bg-elevated: ${t.raised}${i};
	--bg-subtle: ${t.sunken}${i};
	--bg-muted: ${t.sunken}${i};
	--bg-fill-tertiary: ${t.fill3}${i};
	--bg-fill-secondary: ${t.fill2}${i};
	--bg-fill: ${t.fill1}${i};
	--border: ${t.line}${i};
	--border-soft: ${t.line}${i};
	--border-strong: ${t.lineStrong}${i};
	--text: ${t.ink}${i};
	--text-strong: ${t.ink}${i};
	--text-muted: ${t.soft}${i};
	--text-soft: ${t.faint}${i};
	--text-faint: ${t.faint}${i};
	--accent: ${a.fill}${i};
	--accent-strong: ${t.accentText}${i};
	--accent-hover: ${t.accentHover}${i};
	--accent-soft: ${t.accentSoft}${i};
	--accent-tint: ${t.accentSoft}${i};
	--selected: ${a.fill}${i};
	--selected-soft: ${t.accentSoft}${i};
	--code-header-bg: ${t.sunken}${i};
	--code-body-bg: ${t.surface}${i};
	--shadow-sm: ${t.dark ? 'none' : shadows.sm}${i};
	--shadow-md: ${t.dark ? '0 4px 14px rgba(0,0,0,.3)' : shadows.md}${i};
	--shadow-lg: ${t.dark ? '0 14px 36px rgba(0,0,0,.4)' : shadows.lg}${i};`;
		let light = theme({
			surface: '#f7f9fc', raised: '#ffffff', sunken: '#eef2f7',
			fill1: 'rgba(30,36,48,.12)', fill2: 'rgba(30,36,48,.07)', fill3: 'rgba(30,36,48,.04)',
			line: '#dde3ec', lineStrong: '#c3ccd9',
			ink: '#1e2430', soft: '#4a5363', faint: '#636c7c',
			accentText: a.textLight, accentHover: a.hover, accentSoft: a.softLight,
		});
		let dark = theme({
			dark: true,
			surface: '#15171c', raised: '#1e2128', sunken: '#111317',
			fill1: 'rgba(232,236,242,.16)', fill2: 'rgba(232,236,242,.10)', fill3: 'rgba(232,236,242,.06)',
			line: '#2e333d', lineStrong: '#3d4350',
			ink: '#e8ecf2', soft: '#b3bbc8', faint: '#8a93a3',
			accentText: a.textDark, accentHover: a.hoverDark, accentSoft: a.softDark,
		});
		return `
${zhFace}

:root, html[data-theme] {
${light}
	--radius-xs: ${radius[0]}px${i};
	--radius-sm: ${radius[1]}px${i};
	--radius: ${radius[1]}px${i};
	--radius-md: ${radius[2]}px${i};
	--radius-lg: ${radius[3]}px${i};
	--sans: ${system}${i};
	--font-brand: ${system}${i};
	--serif: ${system}${i};
}

@media (prefers-color-scheme: dark) {
	:root, html[data-theme] {
${dark}
	}
}

/* Primary buttons: background AND label. Recolouring only the label left
   upstream's near-black fill in place, and the deep ink vanished into it --
   the empty black pill in the middle of an empty project. */
button[class*="primary"], [class*="btn-primary"], [class*="button-primary"] {
	background: ${a.fill} !important;
	border-color: ${a.fill} !important;
	color: ${a.on} !important;
}

button[class*="primary"]:hover, [class*="btn-primary"]:hover, [class*="button-primary"]:hover {
	background: ${a.hover} !important;
	border-color: ${a.hover} !important;
}

::selection {
	background: ${a.fill}66;
}

/* No lobby of its own. Studio's project list, its second row of tabs and the
   arrows back to them duplicated the app's tab bar and its project hub; a
   design is opened from its project (Home -> Planner), so inside the tab there
   is only the one project. */
.workspace-tabs-chrome,
.chat-project-back,
.app-chrome-back {
	display: none !important;
}

/* ...and give its grid row back. The shell is a two-row grid (tab bar, then
   1fr body); with the bar gone the body auto-places into the bar's 34px row,
   and the whole workspace -- chat log, design files -- collapsed into that
   strip while the rest of the tab stayed empty. */
.workspace-shell {
	grid-template-rows: minmax(0, 1fr) !important;
}

/* Not decoration: upstream's own marketing chrome -- a GitHub star count and an
   upsell for their paid tier -- sitting inside our product. It advertises
   someone else and offers something we do not sell. */
a[href*="github.com"],
a[href*="/pricing"],
a[href*="/team"] {
	display: none !important;
}
`;
	}

	// Rebuild when the user changes accent or style: the sheet is literal
	// colours, so it cannot follow a variable the way chrome does.
	var _unsubscribe = null;

	/**
	 * Apply the skin to one daemon origin.
	 *
	 * Re-registers when the daemon returns on a different port -- the port is
	 * not stable across restarts, and a sheet scoped to the old one would
	 * silently stop applying.
	 *
	 * @param {String} url - the daemon's base URL
	 */
	this.apply = function (url) {
		let origin;
		try {
			origin = new URL(url).origin;
		}
		catch (e) {
			return;
		}
		if (_origin === origin) {
			return;
		}
		this.remove();
		if (!_unsubscribe && Ahafrog.AF?.Appearance) {
			_unsubscribe = Ahafrog.AF.Appearance.subscribe(() => {
				// Same origin, new colours: drop and re-register
				let current = _origin;
				if (current) {
					this.remove();
					this.apply(current);
				}
			});
		}
		let scoped = `@-moz-document url-prefix("${origin}") {\n${buildCSS()}\n}`;
		try {
			let sss = Cc['@mozilla.org/content/style-sheet-service;1']
				.getService(Ci.nsIStyleSheetService);
			let uri = Services.io.newURI(
				'data:text/css;charset=utf-8,' + encodeURIComponent(scoped));
			// USER_SHEET, not AGENT_SHEET: the workspace's own rules should still
			// win where we have not deliberately overridden them; an agent sheet
			// would outrank even its layout.
			sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
			_origin = origin;
			_uri = uri;
			Zotero.debug('Studio.Skin: applied to ' + origin);
		}
		catch (e) {
			Zotero.logError(e);
		}
	};

	/**
	 * Unregister, so a restarted daemon does not accumulate sheets.
	 */
	this.remove = function () {
		if (!_uri) {
			return;
		}
		try {
			let sss = Cc['@mozilla.org/content/style-sheet-service;1']
				.getService(Ci.nsIStyleSheetService);
			if (sss.sheetRegistered(_uri, sss.USER_SHEET)) {
				sss.unregisterSheet(_uri, sss.USER_SHEET);
			}
		}
		catch (e) {
			Zotero.logError(e);
		}
		_origin = null;
		_uri = null;
	};
};
