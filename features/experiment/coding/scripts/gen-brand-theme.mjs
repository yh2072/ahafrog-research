// Derive the coding workbench's colours from the shared Ahafrog palette.
//
// The workbench is a VS Code fork: its colours are named colour ids, not our
// --af-* tokens, so something has to translate. Hand-copying the hex values is
// what created the theme drift this repo already had once (note and canvas each
// carried their own copy of theme/ and they stopped matching). So the mapping
// lives here and the values are read out of af-tokens.css every time.
//
//   node features/experiment/coding/scripts/gen-brand-theme.mjs
//
// Re-run after changing the palette. The output is committed, because the shell
// is not part of our build -- see the coding-shell-src-not-built note.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..', '..');
const TOKENS = join(repo, 'features', 'capture', 'shared', 'theme', 'af-tokens.css');
const OUT = join(here, '..', 'shell', 'ahafrog-brand-theme.json');

/**
 * Resolved --af-* colours for one theme.
 *
 * The source has three kinds of block: the light :root, the dark override
 * (written once for an explicit attribute and once under the media query --
 * the explicit one is read), and the accent indirections (--af-accent:
 * var(--af-sky) and friends) that hold for both. Raw values are merged in
 * that order and only then resolved, so a dark --af-sky-soft flows through
 * --af-accent-soft into --af-surface-accent instead of the light one being
 * baked in first.
 *
 * @param {'light'|'dark'} theme
 */
function readTokens(theme) {
	let css = readFileSync(TOKENS, 'utf8');
	let block = (marker) => {
		let at = css.indexOf(marker);
		if (at == -1) return '';
		let open = css.indexOf('{', at);
		return css.slice(open + 1, css.indexOf('}', open));
	};
	let raw = {};
	let take = (text) => {
		for (let line of text.split('\n')) {
			let m = line.match(/^\s*(--af-[a-z0-9-]+)\s*:\s*(.+?);/i);
			if (m) raw[m[1]] = m[2].trim();
		}
	};
	take(block(':root {'));
	if (theme == 'dark') take(block(':root.theme-dark'));
	take(block(':root,\n:root[data-af-accent="sky"]'));
	let sem = css.indexOf('/* Everything that means "the primary"');
	take(css.slice(css.indexOf('{', sem) + 1, css.indexOf('}', sem)));

	let resolve = (value, depth = 0) => {
		let m = value.match(/^var\((--[a-z0-9-]+)(?:,\s*(.+?))?\)$/i);
		if (!m) return value;
		if (raw[m[1]] && depth < 6) return resolve(raw[m[1]], depth + 1);
		return m[2] ? resolve(m[2], depth + 1) : value;
	};
	let out = {};
	for (let [name, value] of Object.entries(raw)) {
		let v = resolve(value);
		if (/^#[0-9a-f]{3,8}$/i.test(v)) out[name] = v;
	}
	return out;
}

const tLight = readTokens('light');
const tDark = readTokens('dark');
const need = ['--af-surface', '--af-surface-raised', '--af-surface-sunken',
	'--af-surface-accent', '--af-ink', '--af-ink-soft', '--af-ink-faint',
	'--af-border', '--af-border-strong', '--af-accent', '--af-accent-hover',
	'--af-accent-ink', '--af-focus', '--af-link', '--af-warning', '--af-danger',
	'--af-acc-yellow-dark'];
let missing = need.filter(k => !tLight[k] || !tDark[k]);
if (missing.length) {
	// Failing loudly beats emitting a half-branded theme that looks like the
	// mapping "mostly works"
	throw new Error('af-tokens.css is missing: ' + missing.join(', '));
}

// Colour ids chosen for what the embedded workbench actually shows: no title
// bar, no status bar (both hidden in embed mode), so the weight is on the
// editor, tabs, side bar and the widgets that float over them.
function colorsFor(t) {
	return {
	'editor.background': t['--af-surface'],
	'editor.foreground': t['--af-ink'],
	'editorLineNumber.foreground': t['--af-ink-faint'],
	'editorLineNumber.activeForeground': t['--af-ink'],
	'editorCursor.foreground': t['--af-ink'],
	'editor.selectionBackground': t['--af-surface-accent'],
	'editor.lineHighlightBackground': t['--af-surface-sunken'],

	'sideBar.background': t['--af-surface-sunken'],
	'sideBar.foreground': t['--af-ink'],
	'sideBar.border': t['--af-border'],
	'sideBarSectionHeader.background': t['--af-surface-sunken'],
	'sideBarSectionHeader.foreground': t['--af-ink-soft'],

	'activityBar.background': t['--af-surface-sunken'],
	'activityBar.foreground': t['--af-ink'],
	'activityBar.inactiveForeground': t['--af-ink-faint'],
	'activityBar.border': t['--af-border'],
	'activityBarBadge.background': t['--af-accent'],
	'activityBarBadge.foreground': t['--af-accent-ink'],

	// The title bar was left out on the assumption that embed mode hides it
	// ('window.customTitleBarVisibility': 'never'). It does not: the web
	// workbench still draws the strip with the command centre in it, and it was
	// the one white rectangle left in a cream app. Colour it even if a future
	// layout does hide it -- the cost of theming a hidden part is nothing.
	'titleBar.activeBackground': t['--af-surface-sunken'],
	'titleBar.activeForeground': t['--af-ink'],
	'titleBar.inactiveBackground': t['--af-surface-sunken'],
	'titleBar.inactiveForeground': t['--af-ink-faint'],
	'titleBar.border': t['--af-border'],
	'commandCenter.background': t['--af-surface-raised'],
	'commandCenter.foreground': t['--af-ink'],
	'commandCenter.border': t['--af-border'],
	'commandCenter.activeBackground': t['--af-surface'],
	'commandCenter.activeForeground': t['--af-ink'],

	'editorGroupHeader.tabsBackground': t['--af-surface-sunken'],
	'tab.activeBackground': t['--af-surface'],
	'tab.activeForeground': t['--af-ink'],
	'tab.inactiveBackground': t['--af-surface-sunken'],
	'tab.inactiveForeground': t['--af-ink-faint'],
	'tab.border': t['--af-border'],
	'tab.activeBorderTop': t['--af-accent'],

	'panel.background': t['--af-surface'],
	'panel.border': t['--af-border'],
	'panelTitle.activeForeground': t['--af-ink'],
	'panelTitle.inactiveForeground': t['--af-ink-faint'],

	'button.background': t['--af-accent'],
	// pastel green with white text fails contrast -- ink on green, as in the app
	'button.foreground': t['--af-accent-ink'],
	'button.hoverBackground': t['--af-accent-hover'],

	'input.background': t['--af-surface-raised'],
	'input.foreground': t['--af-ink'],
	'input.border': t['--af-border'],
	'dropdown.background': t['--af-surface-raised'],
	'dropdown.foreground': t['--af-ink'],
	'dropdown.border': t['--af-border'],

	// These three sit *on* the side bar, so none of them may reuse the side
	// bar's own colour. They did: hover was --af-surface-sunken and so was the
	// side bar, which was invisible under the old sand palette by luck and
	// exactly invisible under this one, where sunken is the side bar. Each row
	// state gets its own step of the paper stack instead.
	'list.activeSelectionBackground': t['--af-surface-accent'],
	'list.activeSelectionForeground': t['--af-ink'],
	'list.inactiveSelectionBackground': t['--af-surface'],
	'list.hoverBackground': t['--af-surface-raised'],

	'quickInput.background': t['--af-surface-raised'],
	'editorWidget.background': t['--af-surface-raised'],
	'editorWidget.border': t['--af-border'],
	'menu.background': t['--af-surface-raised'],
	'menu.foreground': t['--af-ink'],
	'menu.selectionBackground': t['--af-surface-accent'],
	'menu.selectionForeground': t['--af-ink'],

	// The terminal is half of what a coding shell is, and it was left wearing
	// the base theme -- a white rectangle in the middle of a cream app.
	'terminal.background': t['--af-surface-raised'],
	'terminal.foreground': t['--af-ink'],
	'terminalCursor.foreground': t['--af-ink'],
	'terminal.selectionBackground': t['--af-surface-accent'],

	'badge.background': t['--af-accent'],
	'badge.foreground': t['--af-accent-ink'],
	'progressBar.background': t['--af-accent'],
	'textLink.foreground': t['--af-link'],
	'textLink.activeForeground': t['--af-accent-hover'],

	'notifications.background': t['--af-surface-raised'],
	'notifications.foreground': t['--af-ink'],
	'notifications.border': t['--af-border'],
	// The info toast's icon was the last stock blue left on screen. It is a
	// colour id, so it belongs here rather than in the stylesheet -- the sheet
	// is for what the theme system cannot reach, and this it can.
	'notificationsInfoIcon.foreground': t['--af-link'],
	'notificationsWarningIcon.foreground': t['--af-warning'],
	'notificationsErrorIcon.foreground': t['--af-danger'],
	// Void's React layer reads --void-warning from charts.yellow
	'charts.yellow': t['--af-acc-yellow-dark'],
	'charts.green': t['--af-accent'],
	'charts.red': t['--af-danger'],

	'focusBorder': t['--af-focus'],
	'editorGroup.border': t['--af-border'],
	'scrollbarSlider.background': t['--af-border'],
	// Both border tokens are the same ink now, so the old pair gave the slider
	// no hover state at all. The accent is the only thing that reads against it.
	'scrollbarSlider.hoverBackground': t['--af-accent'],
	};
}

const colors = colorsFor(tLight);
const colorsDark = colorsFor(tDark);

writeFileSync(OUT, JSON.stringify({
	_generated: 'features/experiment/coding/scripts/gen-brand-theme.mjs',
	_source: 'features/capture/shared/theme/af-tokens.css',
	base: 'Default Light Modern',
	baseDark: 'Default Dark Modern',
	colors,
	colorsDark
}, null, '\t') + '\n');

console.log(`wrote ${Object.keys(colors).length} light + ${Object.keys(colorsDark).length} dark colours to ${OUT}`);

