'use strict';

/**
 * Draw host build -- no bundling: SVG-Edit ships native ES modules that load
 * their own locales and extensions relative to Editor.js, so its dist is
 * copied as-is beside our host page, templates and asset packs.
 */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'build', 'zotero');
const nm = path.join(root, 'node_modules');
const tokens = path.join(root, '..', '..', 'capture', 'shared', 'theme', 'af-tokens.css');
const REPO_NOTE = 'github.com/duerrsimon/bioicons';

// Source maps and the editor's own test pages are 40% of the dist and never
// loaded in the app
const skip = name => name.endsWith('.map') || name == 'tests' || name == 'browser-not-supported.html';

function copyDir(from, to) {
	fs.mkdirSync(to, { recursive: true });
	for (let entry of fs.readdirSync(from, { withFileTypes: true })) {
		if (skip(entry.name)) continue;
		let src = path.join(from, entry.name);
		let dest = path.join(to, entry.name);
		if (entry.isDirectory()) copyDir(src, dest);
		else fs.copyFileSync(src, dest);
	}
}

// -- SVG-Edit in the app's colours -----------------------------------------
//
// Its icons are drawn for its own dark chrome: white strokes, black grounds,
// an orange accent. On the light theme the white ones vanished. Each icon is
// rewritten twice, once per theme, by one rule rather than by hand:
//   - neutrals keep their place on the ink-to-ground axis of that theme
//     (white = ink, black = ground), so the drawing reads on either surface
//   - colours snap to the nearest brand hue (orange to Tangerine, pale
//     yellow to Butter, blue to Sky, ...), a light one to its pastel
// host.js points the editor at images-light/ or images-dark/ by scheme.

const BRAND = {
	sky: '#7fb9e6', butter: '#f4d77a', pink: '#f98ba9',
	lavender: '#d6beea', matcha: '#b7c96a', tangerine: '#ff8f45',
};
const NEUTRAL = {
	light: { ink: [0x1e, 0x24, 0x30], ground: [0xff, 0xff, 0xff] },
	dark: { ink: [0xe3, 0xe8, 0xef], ground: [0x1e, 0x21, 0x28] },
};
const NAMED = { white: '#ffffff', black: '#000000', red: '#ff0000', blue: '#0000ff' };

function hexToRGB(hex) {
	hex = hex.slice(1);
	if (hex.length == 3) hex = [...hex].map(c => c + c).join('');
	return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
}

function toHex(rgb) {
	return '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}

function brandColor(hex, scheme) {
	let [r, g, b] = hexToRGB(hex).map(v => v / 255);
	let max = Math.max(r, g, b);
	let min = Math.min(r, g, b);
	let l = (max + min) / 2;
	let sat = max == min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
	if (sat < 0.25) {
		// Neutral: lightness 1 is the ink, 0 the ground
		let { ink, ground } = NEUTRAL[scheme];
		return toHex(ground.map((g0, i) => g0 + (ink[i] - g0) * l));
	}
	let h = max == r ? ((g - b) / (max - min)) % 6 : max == g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
	h = (h * 60 + 360) % 360;
	let hue = h < 18 || h >= 330 ? 'pink'
		: h < 40 ? 'tangerine'
		: h < 62 ? (l > 0.72 ? 'butter' : 'tangerine')
		: h < 165 ? 'matcha'
		: h < 255 ? 'sky'
		: 'lavender';
	return BRAND[hue];
}

function recolorSVG(text, scheme) {
	text = text.replace(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g, m => brandColor(m.toLowerCase(), scheme));
	return text.replace(/((?:fill|stroke|stop-color)\s*[:=]\s*"?)(white|black|red|blue)\b/g,
		(m, pre, name) => pre + brandColor(NAMED[name], scheme));
}

// The main menu's button: three lines, drawn in the ink of each theme
const MENU_ICON = scheme => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" stroke="${toHex(NEUTRAL[scheme].ink)}" stroke-width="2" stroke-linecap="round" fill="none"/></svg>`;

// Brand palette for the swatch bar: neutrals, then each hue as fill, deep
// ink (for text and lines on white) and soft tint (for panels)
const PALETTE = [
	'none', '#1e2430', '#4a5363', '#8a93a3', '#c3ccd9', '#eef2f7', '#ffffff',
	'#7fb9e6', '#f4d77a', '#f98ba9', '#d6beea', '#b7c96a', '#ff8f45',
	'#2b6a9b', '#7f5f00', '#b8325c', '#6e4a9e', '#556a12', '#a84a08',
	'#e5f0fa', '#fcf4d9', '#fee5ec', '#f3ecfa', '#eef3da', '#ffeadb',
].join('.');
// The colour picker's quick picks: the swatch palette's colours, in its order
const PICKER_QUICK = PALETTE.split('.').filter(c => c != 'none').map(c => c.slice(1));
// jPicker / jGraduate restyled with the editor's own variables (defined from
// the app tokens in src/host.css); appended inside the component's <style>
const PICKER_CSS = `
/* AhaFrog */
table.jPicker { background: var(--main-bg-color) !important; border: 1px solid var(--border-color) !important;
  border-radius: 14px; font-family: inherit !important; color: var(--text-color); box-shadow: 0 16px 40px rgba(19,32,46,.18); }
.jPicker .Move { background: transparent !important; border: 0 !important; }
.jPicker div.Map, .jPicker div.Bar { border: 1px solid var(--border-color) !important; border-radius: 6px; }
.jPicker td.Text input, .jPicker .Hex input { background: var(--input-color) !important; color: var(--text-color) !important;
  border: 1px solid var(--border-color) !important; border-radius: 6px; height: 20px; padding: 0 4px; }
.jPicker td.Radio, .jPicker td.Text { color: var(--text-color); }
.jPicker .Preview { border: 1px solid var(--border-color) !important; border-radius: 6px; overflow: hidden; }
.jPicker .Button input { background: var(--input-color) !important; color: var(--text-color) !important;
  border: 1px solid var(--border-color) !important; border-radius: 999px !important; height: 30px; font-weight: 600; cursor: pointer; }
.jPicker .Button input[value]:first-child { background: var(--orange-color) !important; border-color: transparent !important; }
.jGraduate_Picker { background: var(--main-bg-color) !important; border: 1px solid var(--border-color) !important;
  border-radius: 16px !important; overflow: hidden; color: var(--text-color); }
ul.jGraduate_tabs { display: flex; gap: 4px; padding: 8px 10px 0 !important; margin: 0 !important; border: 0 !important; background: transparent !important; }
ul.jGraduate_tabs li { list-style: none; padding: 4px 12px !important; border-radius: 999px !important; border: 1px solid var(--border-color) !important;
  background: transparent !important; color: var(--text-color) !important; font-size: 12px; cursor: pointer; }
ul.jGraduate_tabs li.jGraduate_tab_current { background: var(--orange-color) !important; border-color: transparent !important; font-weight: 600; }
.jGraduate_colPick, .jGraduate_gradPick { border: 0 !important; background: transparent !important; }
.jPicker .Grid .QuickColor { border-radius: 5px; border: 1px solid var(--border-color) !important; margin: 2px !important; width: 22px !important; height: 22px !important; }
`;
const UPSTREAM_PALETTE = 'none.#000000.#3f3f3f.#7f7f7f.#bfbfbf.#ffffff.#ff0000.#ff7f00.#ffff00.#7fff00.#00ff00.#00ff7f.#00ffff.#007fff.#0000ff.#7f00ff.#ff00ff.#ff007f.#7f0000.#7f3f00.#7f7f00.#3f7f00.#007f00.#007f3f.#007f7f.#003f7f.#00007f.#3f007f.#7f007f.#7f003f.#ffaaaa.#ffd4aa.#ffffaa.#d4ffaa.#aaffaa.#aaffd4.#aaffff.#aad4ff.#aaaaff.#d4aaff.#ffaaff.#ffaad4';

function brandEditor(editorDir) {
	let images = path.join(editorDir, 'images');
	for (let scheme of ['light', 'dark']) {
		let out = path.join(editorDir, 'images-' + scheme);
		let walk = (from, to) => {
			fs.mkdirSync(to, { recursive: true });
			for (let entry of fs.readdirSync(from, { withFileTypes: true })) {
				let src = path.join(from, entry.name);
				let dest = path.join(to, entry.name);
				if (entry.isDirectory()) walk(src, dest);
				else if (entry.name.endsWith('.svg')) fs.writeFileSync(dest, recolorSVG(fs.readFileSync(src, 'utf8'), scheme));
				else fs.copyFileSync(src, dest);
			}
		};
		walk(images, out);
		fs.writeFileSync(path.join(out, 'af-menu.svg'), MENU_ICON(scheme));
	}
	// Same for the page stylesheet: the main menu, the side-panel handle and
	// the layers label were white text
	let cssPath = path.join(editorDir, 'svgedit.css');
	fs.writeFileSync(cssPath, fs.readFileSync(cssPath, 'utf8')
		.replace(/color:\s*(white|#fff|#ffffff)\s*;/gi, 'color: var(--text-color);'));
	for (let file of ['Editor.js', 'iife-Editor.js']) {
		let p = path.join(editorDir, file);
		let js = fs.readFileSync(p, 'utf8');
		// Fail the build rather than quietly ship the rainbow if upstream moves
		if (!js.includes(UPSTREAM_PALETTE)) {
			throw new Error(`draw: palette not found in ${file}; update UPSTREAM_PALETTE`);
		}
		js = js.replace(UPSTREAM_PALETTE, PALETTE)
			// Component labels were white for upstream's dark chrome, and
			// vanished on the light theme
			.replaceAll('color: #fff;', 'color: var(--text-color);')
			// The layers panel hard-codes its eye icon relative to upstream's
			// own page, which is not ours -- it never loaded here
			.replaceAll('"./images/eye.svg"', 'svgEditor.configObj.curConfig.imgPath + "/eye.svg"')
			// The colour picker's gradient maps resolve against upstream's page
			// too: without them its square is a flat red block
			.replaceAll('./components/jgraduate/images/', './editor/components/jgraduate/images/')
			// The zh-CN title kept its placeholder
			.replaceAll('change_xxx_color:`改变 xxx 颜色`', 'change_xxx_color:`选择颜色`')
			.replaceAll('change_xxx_color: "改变 xxx 颜色"', 'change_xxx_color: "选择颜色"')
			// Quick picks in the brand palette instead of 72 raw hues
			.replace(/quickList: \[[\s\S]*?\n\t\t\t\]/, 'quickList: [' + PICKER_QUICK.map(h => `new Q({ hex: "${h}" })`).join(', ') + ']')
			// The picker in the app's own look, appended to its stylesheet
			.replace(/(table\.jPicker \{[\s\S]*?)(<\/style>)/, (m, css, close) => css
				// Inside a quoted JS string: escape like its own lines are
				+ PICKER_CSS.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')
				+ close)
			// Our surfaces do not carry upstream names: the main menu is the
			// file menu, with a plain menu icon
			.replace('<se-menu id=\\"main_button\\" label=\\"SVG-Edit\\" src=\\"logo.svg\\"',
				'<se-menu id=\\"main_button\\" label=\\"文件\\" src=\\"af-menu.svg\\"');
		fs.writeFileSync(p, js);
	}
}

fs.rmSync(outDir, { recursive: true, force: true });
copyDir(path.join(nm, 'svgedit', 'dist', 'editor'), path.join(outDir, 'editor'));
brandEditor(path.join(outDir, 'editor'));
copyDir(path.join(root, 'src'), outDir);
copyDir(path.join(root, 'templates'), path.join(outDir, 'templates'));
// The walking frog on the loading overlay: the chrome's own sprite strip
fs.mkdirSync(path.join(outDir, 'mascot'), { recursive: true });
fs.copyFileSync(path.join(root, '..', '..', '..', 'platform', 'chrome', 'skin', 'default', 'zotero', 'mascot', 'walk_right.png'),
	path.join(outDir, 'mascot', 'walk_right.png'));
fs.mkdirSync(path.join(outDir, 'theme'), { recursive: true });
fs.copyFileSync(tokens, path.join(outDir, 'theme', 'af-tokens.css'));

// Asset packs: each Iconify set is one JSON file, fetched on first use
fs.mkdirSync(path.join(outDir, 'assets'), { recursive: true });
let notices = ['Asset packs bundled with AhaFrog-Research Draw:\n'];
for (let id of ['tabler', 'healthicons', 'fluent-emoji-flat']) {
	let pkg = path.join(nm, '@iconify-json', id);
	fs.copyFileSync(path.join(pkg, 'icons.json'), path.join(outDir, 'assets', id + '.json'));
	let info = JSON.parse(fs.readFileSync(path.join(pkg, 'info.json'), 'utf8'));
	notices.push(`${info.name} -- ${info.license?.title || info.license?.spdx} -- ${info.author?.name || ''} ${info.author?.url || ''}`);
}
// Bioicons: one JSON per category, fetched when that category is opened.
// Vendored by scripts/fetch-bioicons.py; skipped when absent so a checkout
// without it still builds (the drawer just does not show the science set).
const BIO_LABELS = {
	Human_physiology: '人体生理', Animals: '动物', Blood_Immunology: '血液与免疫', General_items: '通用物品',
	Lab_apparatus: '实验器材', Microbiology: '微生物', Intracellular_components: '细胞内结构',
	Nucleic_acids: '核酸', Plants_Algae: '植物与藻类', Chemistry: '化学', Cell_membrane: '细胞膜',
	Genetics: '遗传学', Parasites: '寄生虫', 'Amino-Acids': '氨基酸', Receptors_channels: '受体与通道',
	Scientific_graphs: '科研图表', Tissues: '组织', Cell_culture: '细胞培养', Safety_symbols: '安全标志',
	Oncology: '肿瘤', Machine_Learning: '机器学习', Procedures: '实验操作', 'People-Other': '人物',
	Cell_types: '细胞类型', 'Chemo-_and_Bioinformatics': '化学与生物信息', Viruses: '病毒',
	Molecular_modelling: '分子建模', Computer_hardware: '计算机硬件', Imaging: '成像', Cell_lines: '细胞系',
	Genomics: '基因组学', Nanotechnology: '纳米技术', Peptides: '多肽', Epigenetics: '表观遗传',
	Extracellular_matrix: '细胞外基质', Neuroscience: '神经科学', Molecular_Biology: '分子生物学',
};
const LICENSE_TITLES = {
	'cc-0': 'CC0', 'cc-by-3.0': 'CC BY 3.0', 'cc-by-4.0': 'CC BY 4.0', mit: 'MIT', bsd: 'BSD',
};
let bioDir = path.join(root, 'vendor', 'bioicons', 'svg');
if (fs.existsSync(bioDir)) {
	let byCat = {};
	for (let file of fs.readdirSync(bioDir)) {
		if (!file.endsWith('.svg')) continue;
		let [license, category, author, ...rest] = file.slice(0, -4).split('__');
		let name = rest.join('__');
		(byCat[category] ||= []).push({
			name, author, license,
			svg: fs.readFileSync(path.join(bioDir, file), 'utf8'),
		});
	}
	let out = path.join(outDir, 'assets', 'bio');
	fs.mkdirSync(out, { recursive: true });
	let index = [];
	for (let [category, icons] of Object.entries(byCat)) {
		icons.sort((a, b) => a.name.localeCompare(b.name));
		fs.writeFileSync(path.join(out, category + '.json'), JSON.stringify(icons.map(i => ({
			...i, license: LICENSE_TITLES[i.license] || i.license,
		}))));
		// Names travel in the index so a search can find icons across every
		// category without fetching all 80 MB of artwork first
		index.push({
			// label in Chinese, labelEn for an English app (host.js picks)
			id: category, label: BIO_LABELS[category] || category.replace(/_/g, ' '),
			labelEn: category.replace(/_/g, ' ').replace(/-\s*/g, ' ').replace(/\s+/g, ' ').trim(),
			count: icons.length, names: icons.map(i => i.name),
		});
	}
	index.sort((a, b) => b.count - a.count);
	fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index));
	let total = index.reduce((n, c) => n + c.count, 0);
	notices.push(`\nBioicons (https://bioicons.com, ${REPO_NOTE}) -- ${total} icons, each under its own licence`
		+ ' (CC0, CC BY 3.0/4.0, MIT or BSD; share-alike icons excluded). CC BY icons require'
		+ ' attribution to their author, which the drawer collects as you insert them.');
}
notices.push('\nSVG-Edit -- MIT and others, see editor/ and https://github.com/SVG-Edit/svgedit');
fs.writeFileSync(path.join(outDir, 'NOTICES.txt'), notices.join('\n') + '\n');

let size = 0;
(function walk(dir) {
	for (let e of fs.readdirSync(dir, { withFileTypes: true })) {
		let p = path.join(dir, e.name);
		if (e.isDirectory()) walk(p);
		else size += fs.statSync(p).size;
	}
})(outDir);
console.log(`draw host built: ${(size / 1048576).toFixed(1)} MB`);
