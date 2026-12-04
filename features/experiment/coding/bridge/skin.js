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
 * The few colours the coding workbench's theme cannot reach.
 *
 * Nearly all of its colour comes from
 * `features/experiment/coding/shell/ahafrog-brand-theme.json`, which the shell's
 * own server injects as `workbench.colorCustomizations` -- the sanctioned path,
 * and the only one that also reaches the editor and the terminal. Prefer adding
 * a colour id there. This sheet exists for the handful of values Void hardcodes
 * in its own CSS, where there is no theme id to override.
 *
 * **This sheet carries no structure.** It used to: 3px ink edges on every part,
 * hard offset shadows, 800-weight headings, pill buttons. That was removed by
 * decision after the same design language, applied blind to the Studio web app,
 * turned its project tiles into ellipses -- a `[role="button"]` selector had
 * landed on the cards themselves. Colour degrades gracefully when a selector is
 * wider than expected; borders, radii and shadows change shape and layout.
 *
 * Structure may come back, but only aimed at named elements that have been
 * measured and looked at -- not written against guessed class names.
 *
 * Delivered the same way as Studio's skin (see studio/bridge/skin.js): the
 * workbench is served by a local daemon into a *remote* <browser>, so chrome
 * CSS cannot reach it, but a user sheet registered with nsIStyleSheetService is
 * applied inside the content process. Scoped with @-moz-document to the
 * daemon's origin so it cannot land on any other localhost page.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};
Ahafrog.AI.Coding = Ahafrog.AI.Coding || {};

Ahafrog.AI.Coding.Skin = new function () {
	var _origin = null;
	var _uri = null;

	/**
	 * Colour only. The palette values are inlined because
	 * features/capture/shared/theme/af-tokens.css is served from resource://,
	 * which the daemon's origin cannot load, and a user sheet has no import path
	 * of its own -- so these mirror that file and must change with it.
	 */
	const CSS = `
.monaco-workbench {
	--cm-sky: #7fb9e6;
	--cm-on-pastel: #13202e;
	--cm-paper: #ffffff;
	--cm-ink: #1e2430;

	/*
		Colour only, and only what the theme cannot reach.

		The workbench's colours come from ahafrog-brand-theme.json, which the
		shell's own server injects as workbench.colorCustomizations -- the
		sanctioned path, and the one that also reaches the editor and the
		terminal. What is left here is the handful of values Void hardcodes in
		its own CSS, where no theme id exists to override.

		This sheet used to carry structure as well: 3px ink edges on every part,
		hard offset shadows, 800-weight headings, pill buttons. That is gone by
		decision -- the same design language, applied blind to the Studio app,
		turned its project tiles into ellipses, and structure is the part that
		cannot fail gracefully. A colour that lands on the wrong element is
		merely wrong; a border, a radius or a shadow changes the shape and the
		layout of something we never measured.

		If structure comes back it should be aimed at named elements and looked
		at, not written against guessed classes -- see the note in
		studio/bridge/skin.js.
	*/
	--void-link-color: #2b6a9b !important;
	--void-ring-color: #7fb9e6 !important;
}

/* The ink and paper flip with the theme; Sky and the ink that sits on it do
   not, because a pastel is the same fill in both. */
@media (prefers-color-scheme: dark) {
	.monaco-workbench {
		--cm-paper: #1e2128;
		--cm-ink: #e8ecf2;
		--void-link-color: #7fb9e6 !important;
	}
}

/* Hardcoded in Void's own stylesheet rather than taken from the theme, so the
   welcome screen's two actions stayed stock blue and stock grey under a cream
   workbench. Primary carries the accent; secondary is paper, which is how the
   rest of the app spells the same pair. */
.monaco-workbench .void-openfolder-button,
.monaco-workbench [class*="void-bg-blue"] {
	background: var(--cm-sky) !important;
	color: var(--cm-on-pastel) !important;
}

.monaco-workbench .void-openssh-button {
	background: var(--cm-paper) !important;
	color: var(--cm-ink) !important;
}
`;

	/**
	 * The chat composer, drawn as Studio's: a soft card holding a white
	 * input, then a row of bordered chips and a filled send button in the
	 * app's accent. The same box in both surfaces, so an agent you talk to
	 * in Coding looks like the one you talk to in Studio
	 * (open-design/apps/web/src/styles/chat.css, .composer-shell and on).
	 *
	 * Structure, which the note above keeps out of this sheet unless it is
	 * aimed at measured elements: every selector here is under Void's
	 * `.void-input` and was read off the live workbench -- the input's
	 * wrapper is its first child, the controls row its second; the send and
	 * stop buttons are told apart by their icons' stroke class
	 * (sidebar-tsx ButtonSubmit / ButtonStop).
	 *
	 * Type is the app's: the Chinese half of the chosen face (Settings ->
	 * General -> 界面字体, 文楷 by default), the system's for the rest -- as in
	 * Studio.
	 */
	function composerCSS() {
		let a = Ahafrog.AF?.Appearance?.resolved?.()
			|| { fill: '#7fb9e6', hover: '#6aa9db' };
		// The workbench cannot load the app's bundled face, so the chosen one
		// comes from the system under one CJK-only name, first in the stack
		let zhFace = Ahafrog.AF?.Appearance?.cjkFontFace?.('AF Workspace Zh') || '';
		let zh = zhFace ? '"AF Workspace Zh", ' : '';
		let send = String(Zotero.locale || '').startsWith('zh') ? '发送' : 'Send';
		// A paper plane, as on Studio's send button
		let plane = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="white"><path d="M3.4 20.4l17.45-7.48a1 1 0 000-1.84L3.4 3.6a.99.99 0 00-1.39.91L2 9.12c0 .5.37.93.87.99L17 12 2.87 13.88c-.5.07-.87.5-.87 1l.01 4.61c0 .71.73 1.2 1.39.91z"/></svg>');
		return `
${zhFace}

.monaco-workbench {
	--af-composer-shell: rgba(30, 36, 48, .04);
	--af-composer-shell-line: rgba(30, 36, 48, .07);
	--af-composer-line: #dde3ec;
	--af-composer-line-strong: #c3ccd9;
	--af-composer-panel: #ffffff;
	--af-composer-subtle: #eef2f7;
	--af-composer-ink: #1e2430;
	--af-composer-faint: #636c7c;
	--af-composer-accent: ${a.fill};
	--af-composer-accent-hover: ${a.hover};
	--af-composer-font: ${zh}-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", system-ui, sans-serif;
}

/* The workbench's own type, menus included, in the app's: VS Code sets
   PingFang only under :lang(zh-Hans), and the page is lang="zh-cn", so the
   Chinese in its menus fell to a serif beside English in the system face.
   The app's Chinese face first (it covers CJK only), as in the composer */
.monaco-workbench {
	font-family: ${zh}-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", sans-serif !important;
}

@media (prefers-color-scheme: dark) {
	.monaco-workbench {
		--af-composer-shell: rgba(232, 236, 242, .06);
		--af-composer-shell-line: rgba(232, 236, 242, .10);
		--af-composer-line: #2e333d;
		--af-composer-line-strong: #3d4350;
		--af-composer-panel: #1e2128;
		--af-composer-subtle: #111317;
		--af-composer-ink: #e8ecf2;
		--af-composer-faint: #8a93a3;
	}
}

/* The app's accent and its library look, where the brand theme cannot
   follow: the theme is a fixed file the server injects, but the workbench
   reads every theme colour through a --vscode-* variable, and those can be
   re-pointed here. Selection is the library tree's -- a filled pill in the
   accent, no focus ring -- and buttons, badges, links and the focus edge
   carry the accent, as they do in Studio */
.monaco-workbench {
	--vscode-list-activeSelectionBackground: ${a.fill} !important;
	--vscode-list-activeSelectionForeground: ${a.on || '#13202e'} !important;
	--vscode-list-activeSelectionIconForeground: ${a.on || '#13202e'} !important;
	--vscode-list-inactiveSelectionBackground: ${a.softLight || 'rgba(30, 36, 48, .07)'} !important;
	--vscode-list-focusOutline: transparent !important;
	--vscode-list-focusAndSelectionOutline: transparent !important;
	--vscode-list-inactiveFocusOutline: transparent !important;
	--vscode-list-hoverBackground: rgba(30, 36, 48, .05) !important;
	--vscode-list-dropBackground: ${a.softLight || 'rgba(30, 36, 48, .07)'} !important;
	--vscode-focusBorder: ${a.fill} !important;
	--vscode-tab-activeBorderTop: transparent !important;
	--vscode-tab-activeBorder: transparent !important;
	--vscode-button-background: ${a.fill} !important;
	--vscode-button-hoverBackground: ${a.hover} !important;
	--vscode-button-foreground: ${a.on || '#13202e'} !important;
	--vscode-badge-background: ${a.fill} !important;
	--vscode-badge-foreground: ${a.on || '#13202e'} !important;
	--vscode-activityBarBadge-background: ${a.fill} !important;
	--vscode-activityBarBadge-foreground: ${a.on || '#13202e'} !important;
	--vscode-activityBar-activeBorder: ${a.fill} !important;
	--vscode-panelTitle-activeBorder: ${a.fill} !important;
	--vscode-progressBar-background: ${a.fill} !important;
	--vscode-textLink-foreground: ${a.textLight || a.fill} !important;
	--vscode-textLink-activeForeground: ${a.textLight || a.fill} !important;
	--vscode-inputOption-activeBorder: ${a.fill} !important;
	--vscode-checkbox-selectBorder: ${a.fill} !important;
}

@media (prefers-color-scheme: dark) {
	.monaco-workbench {
		--vscode-list-inactiveSelectionBackground: ${a.softDark || 'rgba(232, 236, 242, .10)'} !important;
		--vscode-list-hoverBackground: rgba(232, 236, 242, .06) !important;
		--vscode-list-dropBackground: ${a.softDark || 'rgba(232, 236, 242, .10)'} !important;
		--vscode-textLink-foreground: ${a.textDark || a.fill} !important;
		--vscode-textLink-activeForeground: ${a.textDark || a.fill} !important;
	}
}

/* Rows as the library's pills, not edge-to-edge bars */
.monaco-workbench .monaco-list-row {
	border-radius: 8px !important;
}

/* Editor tabs as Studio's: a rounded tab, the active one raised on the
   paper rather than marked by a coloured top edge */
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab {
	border-radius: 8px 8px 0 0 !important;
}

/* The whole workbench's own text, by inheritance only: the editor and the
   terminal set their faces on themselves (editor.fontFamily), and the icon
   font sits on its own elements, so neither is touched */
.monaco-workbench,
.monaco-workbench .void-scope {
	font-family: var(--af-composer-font) !important;
}

/* The card */
.monaco-workbench .void-input {
	background: var(--af-composer-shell) !important;
	border: 1px solid var(--af-composer-shell-line) !important;
	border-radius: 16px !important;
	padding: 8px 10px 6px !important;
	gap: 6px !important;
	box-shadow: none !important;
}

.monaco-workbench .void-input:focus-within {
	border-color: color-mix(in srgb, var(--af-composer-accent) 22%, var(--af-composer-line-strong)) !important;
	box-shadow: 0 1px 2px rgba(30, 36, 48, .06), 0 0 0 1px color-mix(in srgb, var(--af-composer-accent) 6%, transparent) !important;
}

/* The input inside it */
.monaco-workbench .void-input > .void-relative.void-w-full:first-child {
	background: var(--af-composer-panel) !important;
	border: 1px solid var(--af-composer-line) !important;
	border-radius: 12px !important;
	padding: 8px 9px !important;
	box-sizing: border-box !important;
}

.monaco-workbench .void-input > .void-relative.void-w-full:first-child:focus-within {
	border-color: color-mix(in srgb, var(--af-composer-accent) 28%, var(--af-composer-line)) !important;
}

.monaco-workbench .void-input textarea {
	background: transparent !important;
	color: var(--af-composer-ink) !important;
	font-family: var(--af-composer-font) !important;
	font-size: 13.5px !important;
	line-height: 1.6 !important;
	min-height: 72px !important;
	padding: 0 !important;
	caret-color: var(--af-composer-accent) !important;
}

.monaco-workbench .void-input textarea::placeholder {
	color: var(--af-composer-faint) !important;
}

/* The controls row: one line, chips then send, as in Studio */
.monaco-workbench .void-input > .void-flex-row {
	align-items: center !important;
	padding-top: 6px !important;
}

.monaco-workbench .void-input > .void-flex-row > .void-flex-col {
	flex-direction: row !important;
	flex-wrap: wrap !important;
	align-items: center !important;
	gap: 6px !important;
	min-width: 0 !important;
}

.monaco-workbench .void-input > .void-flex-row > .void-flex-col > div {
	gap: 6px !important;
}

.monaco-workbench .void-input > .void-flex-row .void-text-xs {
	font-size: 12px !important;
	color: var(--af-composer-faint) !important;
}

/* "Thinking" has a fixed 2.5rem in Void, which a translated label overruns
   into its own switch */
.monaco-workbench .void-input > .void-flex-row > .void-flex-col > div:first-child > span {
	width: auto !important;
	padding-right: 0 !important;
}

/* The thinking switch, on: the accent rather than near-black */
.monaco-workbench .void-input label [class*="void-bg-zinc-900"] {
	background: var(--af-composer-accent) !important;
}

/* Mode and model pickers: Studio's chips */
.monaco-workbench .void-input .void-inline-block.void-relative.void-text-xs {
	display: inline-flex !important;
	align-items: center !important;
	height: 32px !important;
	padding: 0 10px !important;
	border: 1px solid var(--af-composer-line) !important;
	border-radius: 10px !important;
	background: var(--af-composer-panel) !important;
	color: var(--af-composer-ink) !important;
	box-shadow: 0 1px 1px rgba(22, 34, 56, .05) !important;
}

.monaco-workbench .void-input .void-inline-block.void-relative.void-text-xs:hover {
	background: var(--af-composer-subtle) !important;
	border-color: var(--af-composer-line-strong) !important;
}

.monaco-workbench .void-input .void-inline-block.void-relative.void-text-xs > button {
	height: auto !important;
	color: inherit !important;
	font-size: 12px !important;
}

/* Send: a filled button with its word, not a grey circle */
.monaco-workbench .void-input > .void-flex-row button:has(> svg.void-stroke-\\[2\\]) {
	width: auto !important;
	height: 32px !important;
	padding: 0 11px !important;
	gap: 5px !important;
	border: 1px solid var(--af-composer-accent) !important;
	border-radius: 8px !important;
	background: var(--af-composer-accent) !important;
	color: #fff !important;
	font-family: var(--af-composer-font) !important;
	font-size: 12.5px !important;
	font-weight: 650 !important;
	white-space: nowrap !important;
	box-shadow: 0 1px 1px rgba(22, 34, 56, .05) !important;
}

.monaco-workbench .void-input > .void-flex-row button:has(> svg.void-stroke-\\[2\\]):hover {
	background: var(--af-composer-accent-hover) !important;
	border-color: var(--af-composer-accent-hover) !important;
}

.monaco-workbench .void-input > .void-flex-row button.void-cursor-default:has(> svg.void-stroke-\\[2\\]) {
	opacity: .5 !important;
	box-shadow: none !important;
}

.monaco-workbench .void-input > .void-flex-row button:has(> svg.void-stroke-\\[2\\]) > svg {
	display: none !important;
}

.monaco-workbench .void-input > .void-flex-row button:has(> svg.void-stroke-\\[2\\])::before {
	content: "";
	width: 14px;
	height: 14px;
	background: url("${plane}") center / contain no-repeat;
}

.monaco-workbench .void-input > .void-flex-row button:has(> svg.void-stroke-\\[2\\])::after {
	content: "${send}";
}

/* Stop, while the agent works: Studio's ink-filled stop */
.monaco-workbench .void-input > .void-flex-row button:has(> svg.void-stroke-\\[3\\]) {
	width: 32px !important;
	height: 32px !important;
	border-radius: 8px !important;
	background: var(--af-composer-ink) !important;
	color: var(--af-composer-panel) !important;
}

/* Narrow, as the sidebar usually is: send keeps its plane and drops its
   word, the way Studio's does under 430px. The container is send's own
   wrapper, given the row's spare width, and never .void-input: the mode and
   model menus are fixed-position boxes inside .void-input, and floating-ui
   counts a container-type ancestor as their containing block when the
   browser does not -- so it placed them by .void-input's corner and they
   opened at the window's top left */
.monaco-workbench .void-input > .void-flex-row > div:last-child {
	flex: 1 1 0 !important;
	min-width: 32px !important;
	justify-content: flex-end !important;
	container-type: inline-size;
}

@container (max-width: 84px) {
	.monaco-workbench .void-input > .void-flex-row button:has(> svg.void-stroke-\\[2\\]) {
		width: 32px !important;
		padding: 0 !important;
		justify-content: center !important;
	}

	.monaco-workbench .void-input > .void-flex-row button:has(> svg.void-stroke-\\[2\\])::after {
		content: none;
	}
}
`;
	}

	var _unsubscribe = null;

	/**
	 * The sheet currently handed to the style sheet service, or null.
	 *
	 * Exists because every failure on this path is silent, and the useful
	 * question is not "did apply() run" but "does the style system still hold a
	 * registration for this exact sheet". Both the tests and anyone debugging a
	 * workbench that lost its borders ask it the same way:
	 *
	 *   sss.sheetRegistered(Ahafrog.AI.Coding.Skin.sheetURI(), sss.USER_SHEET)
	 *
	 * @return {nsIURI|null}
	 */
	this.sheetURI = function () {
		return _uri;
	};

	/**
	 * The origin the sheet is currently scoped to, or null.
	 *
	 * @return {String|null}
	 */
	this.scopedOrigin = function () {
		return _origin;
	};

	/**
	 * Apply the skin to one daemon origin.
	 *
	 * The port is not stable across restarts, so a sheet scoped to the old one
	 * would silently stop applying -- re-register whenever the origin changes.
	 *
	 * @param {String} url - the coding server's base URL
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
		if (!_unsubscribe && Ahafrog.AF?.Appearance?.subscribe) {
			// The composer carries the accent, so a new accent re-registers
			_unsubscribe = Ahafrog.AF.Appearance.subscribe(() => {
				let current = _origin;
				if (current) {
					this.remove();
					this.apply(current);
				}
			});
		}
		let scoped = `@-moz-document url-prefix("${origin}") {\n${CSS}\n${composerCSS()}\n}`;
		try {
			let sss = Cc['@mozilla.org/content/style-sheet-service;1']
				.getService(Ci.nsIStyleSheetService);
			let uri = Services.io.newURI(
				'data:text/css;charset=utf-8,' + encodeURIComponent(scoped));
			// USER_SHEET, not AGENT_SHEET: an agent sheet outranks the
			// workbench's own layout rules, and the workbench lays itself out in
			// CSS that must keep winning where we have not deliberately
			// overridden it.
			sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
			_origin = origin;
			_uri = uri;
			Zotero.debug('Coding.Skin: applied to ' + origin);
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
