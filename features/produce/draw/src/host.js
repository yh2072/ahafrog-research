// Draw host: SVG-Edit, plus a drawer of templates and open asset packs,
// driven by chrome over postMessage.
//
// Protocol (all messages carry instanceID):
//   host -> chrome  draw:ready
//   chrome -> host  draw:load     { svg|null, title }
//   host -> chrome  draw:save     { svg }                debounced after each change
//   chrome -> host  draw:flush    { token } -> draw:flushed { token }
//   chrome -> host  draw:export   { token, format: 'png'|'svg' } -> draw:exported { token, bytes|null, error }
//   chrome -> host  draw:call     { token, method, args } -> draw:result { token, value, error }
//                   the AI panel's methods (aiMethods below): describe the
//                   drawing and the selection, show a proposal as a preview
//                   layer, insert an accepted one as a group, replace the
//                   selection, add a caption. Chrome sanitizes every SVG
//                   before it gets here (Ahafrog.AF.SVG).
//
// The file on disk is the drawing's plain SVG, which Illustrator, Inkscape,
// Figma and every browser open as-is -- no conversion, nothing to lose.

import Editor from './editor/Editor.js';
import { boxInLayer, createPathOps } from './pathops.js';

const params = new URLSearchParams(location.search);
const instanceID = params.get('instanceID');

// The app's interface language (Ahafrog.AF.I18n.surfaceLocale(), passed by
// xpcom/draw/draw.js as ?lang=). Chinese or English, nothing in between:
// every string this page shows comes through t().
const LANG = /^zh/i.test(params.get('lang') || '') ? 'zh-CN' : 'en';
const ZH = LANG == 'zh-CN';
const STRINGS = {
	drawer: ['模版与素材', 'Templates and assets'],
	templates: ['模版', 'Templates'],
	assets: ['素材', 'Assets'],
	collapse: ['收起', 'Collapse'],
	collapseDrawer: ['收起侧栏', 'Collapse sidebar'],
	expandDrawer: ['展开侧栏', 'Expand sidebar'],
	search: ['搜索图标，例如 细胞、箭头、brain', 'Search icons, e.g. cell, arrow, brain'],
	needsCredit: ['本图需要署名', 'This drawing needs attribution'],
	copyCredit: ['复制署名', 'Copy attribution'],
	copyCreditPrompt: ['复制以下署名：', 'Copy this attribution:'],
	fileMenu: ['文件', 'File'],
	loading: ['正在打开绘图…', 'Opening the drawing…'],
	replaceConfirm: ['用「{0}」替换当前画面？可以用撤销恢复。', 'Replace the current drawing with “{0}”? Undo brings it back.'],
	source: ['来源：', 'Source: '],
	noBio: ['这个版本没有打包科研插图库（见 scripts/fetch-bioicons.py）。', 'This build does not include the science illustrations (see scripts/fetch-bioicons.py).'],
	noBioMatch: ['没有匹配的插图，换个关键词试试（例如 细胞、mouse、antibody）。', 'No matching illustrations -- try another word (e.g. cell, mouse, antibody).'],
	noIconMatch: ['没有匹配的图标，换个英文关键词试试。', 'No matching icons -- try another word.'],
	setGeneral: ['通用图标', 'General icons'],
	setMedical: ['医学 / 科学', 'Medicine / science'],
	setEmoji: ['彩色插画', 'Colour illustrations'],
	setBio: ['科研插图', 'Science illustrations'],
	bioCredit: ['Bioicons · 每个图标单独许可（CC0 / CC BY / MIT），CC BY 需署名', 'Bioicons · licensed per icon (CC0 / CC BY / MIT); CC BY needs attribution'],
	pathops: ['路径运算', 'Path operations'],
	opUnion: ['合并', 'Union'],
	opUnionHint: ['把选中的形状并成一个轮廓', 'One outline around the selected shapes'],
	opIntersect: ['相交', 'Intersect'],
	opIntersectHint: ['只留下所有形状重叠的部分', 'Only where every shape overlaps'],
	opDifference: ['相减', 'Difference'],
	opDifferenceHint: ['最底下的形状减去压在上面的', 'The bottom shape, less the ones on top of it'],
	opExclude: ['排除', 'Exclude'],
	opExcludeHint: ['去掉重叠的部分', 'Everything but the overlap'],
	opEmpty: ['这几个形状没有重叠的部分，没什么可留下的。', 'These shapes do not overlap, so there is nothing left.'],
	opUnsupported: ['文字没有可以运算的轮廓，先转成路径。', 'Text has no outline to work on -- turn it into a path first.'],
	opOneLayer: ['选中的形状要在同一个图层上。', 'The shapes have to be on one layer.'],
	opFailed: ['这组形状算不出结果。', 'This set of shapes gave no answer.'],
	saved: ['已保存', 'Saved'],
	keysTitle: ['快捷键', 'Keyboard shortcuts'],
	keysHint: ['再按 ? 收起', 'Press ? again to close'],
	keysOpen: ['快捷键（?）', 'Keyboard shortcuts (?)'],
	groupTools: ['工具', 'Tools'],
	groupEdit: ['编辑', 'Editing'],
	groupArrange: ['排列', 'Arranging'],
	groupPathops: ['路径运算', 'Path operations'],
	groupView: ['视图与文件', 'View and file'],
	keySelect: ['选择', 'Select'],
	keyPencil: ['铅笔', 'Pencil'],
	keyLine: ['直线', 'Line'],
	keyPath: ['钢笔', 'Path'],
	keyRect: ['矩形', 'Rectangle'],
	keyEllipse: ['椭圆', 'Ellipse'],
	keyText: ['文字', 'Text'],
	keyZoomTool: ['缩放工具', 'Zoom tool'],
	keyUndo: ['撤销', 'Undo'],
	keyRedo: ['重做', 'Redo'],
	keyDuplicate: ['复制一份', 'Duplicate'],
	keyDelete: ['删除', 'Delete'],
	keyGroup: ['编组 / 解组', 'Group / ungroup'],
	keySelectAll: ['全选本图层', 'Select everything in the layer'],
	keyCut: ['剪切', 'Cut'],
	keyCopy: ['复制', 'Copy'],
	keyPaste: ['粘贴到中间', 'Paste in the middle'],
	keyCancel: ['取消 / 取消选择', 'Cancel, or deselect'],
	keyNudge: ['挪动 1 像素', 'Move by 1'],
	keyNudgeFar: ['挪动 10 像素', 'Move by 10'],
	keyCloneNudge: ['复制一份挪开', 'Duplicate, offset by 1'],
	keyRotate: ['旋转 1°', 'Rotate by 1°'],
	keyRotateFar: ['旋转 5°', 'Rotate by 5°'],
	keyRaise: ['上移 / 下移一层', 'Raise / lower'],
	keyFront: ['移到最前 / 最后', 'Bring to front / send to back'],
	keyCycle: ['在元素间轮换', 'Step through the elements'],
	keyZoomIn: ['放大', 'Zoom in'],
	keyZoomOut: ['缩小', 'Zoom out'],
	keySource: ['看 SVG 源码', 'Show the SVG source'],
	keyWireframe: ['线框模式', 'Wireframe'],
	keySave: ['立刻保存', 'Save now'],
	keyHelp: ['这张表', 'This list'],
};
function t(id, ...args) {
	let s = STRINGS[id][ZH ? 0 : 1];
	return s.replace(/\{(\d)\}/g, (m, i) => args[i] ?? m);
}
document.documentElement.lang = ZH ? 'zh-CN' : 'en';
for (let el of document.querySelectorAll('[data-t]')) {
	el.textContent = t(el.dataset.t);
}
for (let attr of ['title', 'aria-label', 'placeholder']) {
	for (let el of document.querySelectorAll(`[data-t-${attr}]`)) {
		el.setAttribute(attr, t(el.getAttribute(`data-t-${attr}`)));
	}
}

// The type of a figure: Helvetica/Arial for Latin, then a CJK sans on each
// system (macOS, Windows, Linux). Unquoted, so it survives as an attribute
const FIGURE_FONT = 'Helvetica, Arial, PingFang SC, Hiragino Sans GB, Microsoft YaHei, Noto Sans CJK SC, sans-serif';

function post(type, payload = {}) {
	// A XUL type=content iframe's parent is itself; chrome listens on our window
	window.postMessage({ type, instanceID, ...payload }, '*');
}

let editor = null;
let pathOps = null;
let noteTimer = null;
let saveTimer = null;
let loaded = false;
// Only an edit makes the file worth writing. Opening a drawing made in
// Inkscape, Illustrator or matplotlib and closing it again must leave the
// file as it was, not SVG-Edit's re-serialization of it.
let dirty = false;

function svgString() {
	return editor?.svgCanvas?.getSvgString() || null;
}

function save() {
	saveTimer = null;
	if (!dirty || !loaded) {
		return;
	}
	let svg = svgString();
	if (svg) {
		dirty = false;
		collectCredits();
		post('draw:save', { svg });
	}
}

function scheduleSave() {
	dirty = true;
	if (saveTimer) {
		clearTimeout(saveTimer);
	}
	saveTimer = setTimeout(save, 700);
}

/**
 * The edit still waiting for its debounce, taken now: chrome calls this as
 * the tab closes, when a message posted from pagehide may never arrive.
 *
 * @return {String|null} the drawing's SVG, or null when nothing is unsaved
 */
window.afDrawTakePending = () => {
	if (saveTimer) {
		clearTimeout(saveTimer);
		saveTimer = null;
	}
	if (!dirty || !loaded) {
		return null;
	}
	dirty = false;
	return svgString();
};

// Icons recoloured per theme at build time (scripts/build.js brandEditor)
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const iconPath = () => './editor/images-' + (darkQuery.matches ? 'dark' : 'light');

/** Every element matching `selector`, inside shadow roots too. */
function deepQueryAll(root, selector, out = []) {
	for (let el of root.querySelectorAll('*')) {
		if (el.matches(selector)) out.push(el);
		if (el.shadowRoot) deepQueryAll(el.shadowRoot, selector, out);
	}
	return out;
}

/**
 * Follow a theme change without reloading the drawing: new icons come from
 * the new path, and the ones already drawn are re-pointed.
 */
function retheme() {
	let set = 'images-' + (darkQuery.matches ? 'dark' : 'light');
	if (editor?.configObj?.curConfig) {
		editor.configObj.curConfig.imgPath = iconPath();
	}
	for (let img of deepQueryAll(document, 'img')) {
		let src = img.getAttribute('src') || '';
		if (/images-(light|dark)\//.test(src)) {
			img.setAttribute('src', src.replace(/images-(light|dark)\//, set + '/'));
		}
	}
}
darkQuery.addEventListener('change', retheme);

function start() {
	editor = new Editor(document.getElementById('container'));
	editor.setConfig({
		lang: LANG,
		// Our page sits one level above SVG-Edit's dist. imgPath becomes <img>
		// src, which resolves against the page; extPath goes to a dynamic
		// import(), which resolves against Editor.js itself -- so it has to be
		// absolute, or every extension loads from editor/editor/extensions
		imgPath: iconPath(),
		extPath: new URL('./editor/extensions', location.href).href,
		// The drawing lives in a project file; SVG-Edit's own localStorage
		// copy would restore a stale drawing over it and ask the user a
		// privacy question about a store we do not use
		noStorageOnLoad: true,
		noDefaultExtensions: true,
		extensions: [
			'ext-connector', 'ext-eyedropper', 'ext-grid', 'ext-markers',
			'ext-panning', 'ext-shapes', 'ext-polystar', 'ext-layer_view',
		],
		dimensions: [1200, 800],
		initFill: { color: 'B7C96A', opacity: 1 },
		initStroke: { color: '1E2430', opacity: 1, width: 2 },
		// Upstream types in "Serif": Songti for Chinese, Times for Latin.
		// Figures are set in a sans, and the stack names a CJK face for
		// every system so a label keeps its glyphs in the exported file
		text: { stroke_width: 0, font_size: 24, font_family: FIGURE_FONT },
		showRulers: true,
		gridSnapping: false,
	});
	editor.init();
	editor.ready(() => {
		// bind() replaces the previous handler, and the editor has its own --
		// chain onto it rather than knock it out
		let canvas = editor.svgCanvas;
		for (let event of ['changed', 'elementRenamed']) {
			let previous = canvas.bind(event, (...args) => {
				previous?.(...args);
				scheduleSave();
			});
		}
		pathOps = createPathOps({ canvas, window, onChange: scheduleSave });
		setupPathOps();
		relabelFileMenu();
		setupKeys();
		document.getElementById('af-loading')?.remove();
		post('draw:ready');
	});
}

/**
 * scripts/build.js renames upstream's "SVG-Edit" main menu to 文件; in
 * English it is File. se-menu prepends its label as a text node and has no
 * way to replace it, so the text node is rewritten in place.
 */
function relabelFileMenu() {
	for (let menu of deepQueryAll(document, 'se-menu#main_button')) {
		for (let node of menu.$label?.childNodes || []) {
			if (node.nodeType == Node.TEXT_NODE && node.nodeValue.trim() == '文件') {
				node.nodeValue = t('fileMenu');
			}
		}
	}
}

async function onLoad(data) {
	if (data.svg && data.svg.trim()) {
		await editor.loadFromString(data.svg, { noAlert: true });
		// setSvgString puts the load itself on the undo stack: one Ctrl+Z
		// too many emptied the page, and autosave wrote the empty page over
		// the drawing. Opening is not an edit to undo.
		editor.svgCanvas.undoMgr?.resetUndoStack();
	}
	loaded = true;
	collectCredits();
	if (saveTimer) {
		clearTimeout(saveTimer);
		saveTimer = null;
	}
	// Whatever the load itself reported changing is not the user's edit
	dirty = false;
	// A brand-new file is written straight away, so the placeholder on disk
	// becomes a real SVG even if the user never draws
	if (!data.svg) {
		dirty = true;
		save();
	}
}

// Raster export for print: 300 dpi at the drawing's own size, where one
// SVG px is 1/96 in (CSS). Journals ask for at least 300 dpi; the PNG says
// so in its pHYs chunk, so Word and InDesign place it at its real size
// instead of reading 3750 px as 39 inches at 96 dpi.
const PNG_DPI = 300;
// Firefox refuses canvases past 32767 px a side or about 16k x 16k in area;
// a poster at 300 dpi is past that, and is drawn at the most that fits
const MAX_CANVAS_SIDE = 16384;
const MAX_CANVAS_AREA = 16384 * 16384 / 2;

function rasterScale(w, h, dpi = PNG_DPI) {
	let scale = dpi / 96;
	scale = Math.min(scale, MAX_CANVAS_SIDE / w, MAX_CANVAS_SIDE / h, Math.sqrt(MAX_CANVAS_AREA / (w * h)));
	return Math.max(scale, 0.01);
}

const CRC_TABLE = (() => {
	let table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) {
			c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
		}
		table[n] = c >>> 0;
	}
	return table;
})();

function crc32(bytes) {
	let c = 0xFFFFFFFF;
	for (let b of bytes) {
		c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
	}
	return (c ^ 0xFFFFFFFF) >>> 0;
}

/**
 * The PNG with a pHYs chunk (pixels per metre) right after IHDR.
 */
function withDPI(png, dpi) {
	let ppm = Math.round(dpi / 0.0254);
	let chunk = new Uint8Array(4 + 4 + 9 + 4);
	let view = new DataView(chunk.buffer);
	view.setUint32(0, 9);
	chunk.set([0x70, 0x48, 0x59, 0x73], 4); // pHYs
	view.setUint32(8, ppm);
	view.setUint32(12, ppm);
	chunk[16] = 1; // unit: metre
	view.setUint32(17, crc32(chunk.subarray(4, 17)));
	// Signature (8) + IHDR (4 length + 4 type + 13 data + 4 CRC)
	let at = 8 + 25;
	let out = new Uint8Array(png.length + chunk.length);
	out.set(png.subarray(0, at), 0);
	out.set(chunk, at);
	out.set(png.subarray(at), at + chunk.length);
	return out;
}

async function rasterize(svg, dpi = PNG_DPI) {
	let doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
	let root = doc.documentElement;
	let w = parseFloat(root.getAttribute('width')) || 1200;
	let h = parseFloat(root.getAttribute('height')) || 800;
	let scale = rasterScale(w, h, dpi);
	let url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
	try {
		let img = new Image();
		img.src = url;
		await img.decode();
		let canvas = document.createElement('canvas');
		canvas.width = Math.round(w * scale);
		canvas.height = Math.round(h * scale);
		let ctx = canvas.getContext('2d');
		// The page is white in the editor; a transparent PNG put the ink
		// lines on whatever a slide or a dark viewer had behind them
		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.scale(scale, scale);
		ctx.drawImage(img, 0, 0, w, h);
		let blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
		if (!blob) {
			throw new Error(`the drawing is too large to rasterize (${canvas.width} x ${canvas.height})`);
		}
		return withDPI(new Uint8Array(await blob.arrayBuffer()), Math.round(96 * scale));
	}
	finally {
		URL.revokeObjectURL(url);
	}
}

/**
 * A frame holding the drawing alone at its own size, for chrome to print
 * to PDF (xpcom/draw/draw.js exportToFile): Gecko prints SVG as vectors,
 * with the text kept as text in its embedded fonts.
 *
 * @return {Promise<Object>} { width, height } in CSS px
 */
async function printFrame() {
	let svg = svgString();
	let root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
	let width = parseFloat(root.getAttribute('width')) || 1200;
	let height = parseFloat(root.getAttribute('height')) || 800;
	document.getElementById('af-print-frame')?.remove();
	let frame = document.createElement('iframe');
	frame.id = 'af-print-frame';
	frame.setAttribute('aria-hidden', 'true');
	frame.tabIndex = -1;
	// Laid out, so it can be printed, but off the page
	frame.style.cssText = `position: fixed; left: -${width + 100}px; top: 0; border: 0;`
		+ `width: ${width}px; height: ${height}px; visibility: hidden;`;
	let html = '<!DOCTYPE html><html><head><meta charset="utf-8">'
		+ `<style>@page { size: ${width}px ${height}px; margin: 0; }`
		+ 'html, body { margin: 0; padding: 0; background: #fff; }'
		+ 'svg { display: block; }</style></head><body>'
		+ svg.replace(/^<\?xml[^>]*>\s*/, '')
		+ '</body></html>';
	await new Promise((resolve) => {
		frame.addEventListener('load', resolve, { once: true });
		frame.srcdoc = html;
		document.body.append(frame);
	});
	return { width, height };
}

async function onExport(data) {
	try {
		let svg = svgString();
		let bytes = data.format == 'png'
			? await rasterize(svg)
			: new TextEncoder().encode(svg);
		post('draw:exported', { token: data.token, bytes });
	}
	catch (e) {
		post('draw:exported', { token: data.token, bytes: null, error: String(e?.message || e) });
	}
}

window.addEventListener('message', (e) => {
	let data = e.data;
	if (!data || String(data.instanceID) !== String(instanceID)) {
		return;
	}
	if (data.type == 'draw:load') {
		onLoad(data).catch(err => post('draw:error', { message: String(err?.message || err) }));
	}
	else if (data.type == 'draw:flush') {
		if (saveTimer) {
			clearTimeout(saveTimer);
		}
		save();
		post('draw:flushed', { token: data.token });
	}
	else if (data.type == 'draw:export') {
		onExport(data);
	}
	else if (data.type == 'draw:call') {
		onCall(data);
	}
});

// -- AI proposals ------------------------------------------------------------
//
// A proposal is drawn as a ghost over the page -- a separate <svg> beside
// the drawing's own, so it is never saved, never selectable, and gone the
// moment it is accepted or rejected. Only an accepted proposal enters the
// drawing, as one group, on the undo stack.

const SVG_NS = 'http://www.w3.org/2000/svg';
let ghost = null;
let ghostTimer = null;

function parseSVG(svg) {
	let root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
	if (!root || root.localName != 'svg') {
		throw new Error('not an SVG');
	}
	let vb = (root.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
	if (vb.length != 4 || vb.some(n => !Number.isFinite(n)) || !vb[2] || !vb[3]) {
		let w = parseFloat(root.getAttribute('width')) || 800;
		let h = parseFloat(root.getAttribute('height')) || 500;
		vb = [0, 0, w, h];
	}
	return { root, vb };
}

/**
 * Where a new figure goes: centred, at most 85% of the page, not enlarged
 * past 1.5x.
 */
function placement(vb) {
	let res = editor.svgCanvas.getResolution();
	let k = Math.min(res.w * 0.85 / vb[2], res.h * 0.85 / vb[3], 1.5);
	let x = (res.w - vb[2] * k) / 2;
	let y = (res.h - vb[3] * k) / 2;
	return `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${k.toFixed(4)}) translate(${-vb[0]} ${-vb[1]})`;
}

function syncGhost() {
	if (!ghost) {
		return;
	}
	let content = editor.svgCanvas.getSvgContent();
	for (let attr of ['x', 'y', 'width', 'height', 'viewBox']) {
		let v = content.getAttribute(attr);
		if (v !== null && ghost.getAttribute(attr) !== v) {
			ghost.setAttribute(attr, v);
		}
	}
}

function clearPreview() {
	ghost?.remove();
	ghost = null;
	clearInterval(ghostTimer);
	ghostTimer = null;
	return true;
}

function elementByID(id) {
	return id ? editor.svgCanvas.getSvgContent().querySelector('#' + CSS.escape(id)) : null;
}

/**
 * Show a proposal over the page.
 *
 * @param {Object} args - { svg, targetId? }: with a target, the proposal
 *     replaces it and is drawn in its coordinates; without, it is placed new
 */
async function preview({ svg, targetId }) {
	clearPreview();
	let { root, vb } = parseSVG(svg);
	await resolveIcons(root);
	let content = editor.svgCanvas.getSvgContent();
	ghost = document.createElementNS(SVG_NS, 'svg');
	ghost.id = 'af-ai-preview';
	ghost.setAttribute('pointer-events', 'none');
	ghost.setAttribute('overflow', 'visible');
	let g = document.createElementNS(SVG_NS, 'g');
	g.setAttribute('opacity', '0.6');
	let target = elementByID(targetId);
	if (target) {
		// The old one dims under the new
		g.setAttribute('transform', target.parentNode?.getAttribute?.('transform') || '');
	}
	else {
		g.setAttribute('transform', placement(vb));
	}
	for (let child of [...root.childNodes]) {
		g.append(document.importNode(child, true));
	}
	// The outline says "not yet in the drawing"
	let frame = document.createElementNS(SVG_NS, 'rect');
	let box = target ? target.getBBox() : null;
	ghost.append(g);
	// In the document first: an unrendered element has no box
	content.after(ghost);
	syncGhost();
	if (!target) {
		let bb = g.getBBox?.();
		if (bb) {
			frame.setAttribute('x', bb.x);
			frame.setAttribute('y', bb.y);
			frame.setAttribute('width', bb.width);
			frame.setAttribute('height', bb.height);
		}
		frame.setAttribute('transform', g.getAttribute('transform'));
	}
	else if (box) {
		frame.setAttribute('x', box.x - 6);
		frame.setAttribute('y', box.y - 6);
		frame.setAttribute('width', box.width + 12);
		frame.setAttribute('height', box.height + 12);
	}
	frame.setAttribute('fill', 'none');
	frame.setAttribute('stroke', '#7FB9E6');
	frame.setAttribute('stroke-width', '2');
	frame.setAttribute('stroke-dasharray', '8 6');
	frame.setAttribute('vector-effect', 'non-scaling-stroke');
	ghost.append(frame);
	// Zoom and scroll move the drawing's own <svg>; the ghost follows
	ghostTimer = setInterval(syncGhost, 250);
	return true;
}

/**
 * The model asks for an icon as <use href="#icon:mouse" x y width height/>;
 * it is drawn from the bundled packs (science illustrations first, then the
 * general and medical sets). Nothing is fetched from outside the app.
 */
async function findIcon(keyword) {
	let query = String(keyword || '').toLowerCase().trim();
	if (!query) {
		return null;
	}
	let index = await getBioIndex();
	for (let cat of index) {
		let name = cat.names.find(n => matchesQuery(n.toLowerCase().replace(/_/g, '-'), query));
		if (name) {
			let icon = (await getBioCategory(cat.id)).find(i => i.name == name);
			if (icon) {
				return { svg: icon.svg, credit: icon.license.startsWith('CC BY') ? icon : null };
			}
		}
	}
	for (let id of ['healthicons', 'tabler']) {
		let set = await getSet(id).catch(() => null);
		let name = set && Object.keys(set.icons).find(n => matchesQuery(n, query));
		if (name) {
			return { svg: iconSVG(set, name, 96), credit: null };
		}
	}
	return null;
}

async function resolveIcons(root) {
	let credits_ = [];
	for (let use of [...root.querySelectorAll('use')]) {
		let href = use.getAttribute('href') || use.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '';
		if (!href.startsWith('#icon:')) {
			continue;
		}
		let found = await findIcon(href.slice(6));
		if (!found) {
			use.remove();
			continue;
		}
		let { root: icon, vb } = parseSVG(found.svg);
		let nested = document.createElementNS(SVG_NS, 'svg');
		for (let attr of ['x', 'y', 'width', 'height']) {
			nested.setAttribute(attr, use.getAttribute(attr) || (attr == 'width' || attr == 'height' ? '64' : '0'));
		}
		nested.setAttribute('viewBox', vb.join(' '));
		for (let child of [...icon.childNodes]) {
			if (child.nodeType == 1 && child.localName != 'script' && child.localName != 'foreignObject') {
				nested.append(document.importNode(child, true));
			}
		}
		if (found.credit) {
			// The attribution travels with the illustration (collectCredits)
			let title = document.createElementNS(SVG_NS, 'title');
			title.textContent = creditText(found.credit);
			nested.prepend(title);
			credits_.push(found.credit);
		}
		use.replaceWith(nested);
	}
	return credits_;
}

function finishInsert(g, removed) {
	let canvas = editor.svgCanvas;
	let { BatchCommand, InsertElementCommand, RemoveElementCommand } = canvas.history;
	let batch = new BatchCommand('AI proposal');
	if (removed) {
		batch.addSubCommand(new RemoveElementCommand(removed.elem, removed.next, removed.parent));
	}
	batch.addSubCommand(new InsertElementCommand(g));
	canvas.addCommandToHistory(batch);
	canvas.clearSelection?.();
	canvas.addToSelection?.([g]);
	scheduleSave();
}

/**
 * Put an accepted proposal into the drawing as one group.
 *
 * @param {Object} args - { svg, targetId?, before? }: with a target, it
 *     replaces that element -- unless the element is gone or no longer what
 *     the proposal was made from (before), which is a conflict
 * @return { ok, id?, reason? }
 */
async function insert({ svg, targetId, before }) {
	clearPreview();
	let canvas = editor.svgCanvas;
	let { root, vb } = parseSVG(svg);
	await resolveIcons(root);
	let removed = null;
	let layer = canvas.getCurrentDrawing().getCurrentLayer();
	let g = document.createElementNS(SVG_NS, 'g');
	if (targetId) {
		let target = elementByID(targetId);
		if (!target) {
			return { ok: false, reason: 'gone' };
		}
		if (before && new XMLSerializer().serializeToString(target) !== before) {
			return { ok: false, reason: 'changed' };
		}
		removed = { elem: target, next: target.nextSibling, parent: target.parentNode };
		layer = target.parentNode;
		layer.insertBefore(g, target);
		target.remove();
	}
	else {
		g.setAttribute('transform', placement(vb));
		layer.append(g);
	}
	for (let child of [...root.childNodes]) {
		g.append(document.importNode(child, true));
	}
	// Ids from the model would collide with the drawing's
	canvas.uniquifyElems?.(g);
	g.id = canvas.getNextId();
	finishInsert(g, removed);
	return { ok: true, id: g.id };
}

/**
 * What the drawing holds, for the model: size, the text on it, how many of
 * each shape, and the selection's markup.
 */
function describe() {
	let canvas = editor.svgCanvas;
	let content = canvas.getSvgContent();
	let res = canvas.getResolution();
	let texts = [...content.querySelectorAll('text')].map(t => t.textContent.trim()).filter(Boolean).slice(0, 80);
	let counts = {};
	for (let el of content.querySelectorAll('g.layer *')) {
		counts[el.localName] = (counts[el.localName] || 0) + 1;
	}
	let selected = (canvas.getSelectedElements?.() || []).filter(Boolean);
	let first = selected[0] || null;
	let selection = null;
	if (first) {
		let markup = new XMLSerializer().serializeToString(first);
		// A placed icon is a <use> of a symbol: the model needs the symbol
		let href = first.getAttribute('href') || first.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
		let symbol = first.localName == 'use' && href?.startsWith('#') ? content.querySelector('#' + CSS.escape(href.slice(1))) : null;
		let bb = first.getBBox?.();
		selection = {
			id: first.id,
			tag: first.localName,
			markup,
			context: symbol ? new XMLSerializer().serializeToString(symbol).slice(0, 8000) : '',
			box: bb ? { x: bb.x, y: bb.y, width: bb.width, height: bb.height } : null,
			count: selected.length,
		};
	}
	return { width: res.w, height: res.h, texts, counts, selection, title: document.title };
}

/**
 * A caption as a text line under the drawing's content.
 */
function addCaption({ text }) {
	let canvas = editor.svgCanvas;
	let res = canvas.getResolution();
	let layer = canvas.getCurrentDrawing().getCurrentLayer();
	let bb = null;
	try {
		bb = layer.getBBox();
	}
	catch (e) {
		// An empty layer has no box
	}
	let y = bb && bb.height ? Math.min(res.h - 16, bb.y + bb.height + 36) : res.h - 40;
	let el = document.createElementNS(SVG_NS, 'text');
	el.id = canvas.getNextId();
	el.setAttribute('x', String(bb && bb.width ? bb.x : 40));
	el.setAttribute('y', String(Math.round(y)));
	el.setAttribute('font-family', FIGURE_FONT);
	el.setAttribute('font-size', '18');
	el.setAttribute('fill', '#1E2430');
	el.textContent = String(text || '');
	layer.append(el);
	let { InsertElementCommand } = canvas.history;
	canvas.addCommandToHistory(new InsertElementCommand(el));
	scheduleSave();
	return { ok: true, id: el.id };
}

/**
 * The boolean bar: four buttons over the canvas, up only while a selection
 * has something for them to do.
 *
 * SVG-Edit's own top row is already full and its context panel is built per
 * shape kind, so these live on our page rather than inside the editor --
 * which also means they keep the app's type and colours.
 */
function setupPathOps() {
	let bar = document.getElementById('af-pathops');
	if (!bar) {
		return;
	}
	let labels = {
		union: ['opUnion', 'opUnionHint'],
		intersect: ['opIntersect', 'opIntersectHint'],
		difference: ['opDifference', 'opDifferenceHint'],
		exclude: ['opExclude', 'opExcludeHint'],
	};
	for (let op of pathOps.kinds) {
		let [label, hint] = labels[op];
		let button = document.createElement('button');
		button.type = 'button';
		button.dataset.op = op;
		button.textContent = t(label);
		button.title = t(hint);
		button.addEventListener('click', () => runPathOp(op));
		bar.append(button);
	}
	let canvas = editor.svgCanvas;
	let sync = () => {
		bar.hidden = !pathOps.available();
	};
	let previous = canvas.bind('selected', (...args) => {
		previous?.(...args);
		sync();
	});
	// A boolean operation changes the selection itself, and so does an undo
	for (let event of ['changed', 'cleared']) {
		let before = canvas.bind(event, (...args) => {
			before?.(...args);
			sync();
		});
	}
	sync();
}

const WHY = {
	empty: 'opEmpty',
	unsupported: 'opUnsupported',
	'one-layer': 'opOneLayer',
	// Nothing to say: the bar is not even up when fewer than two are selected
	'needs-two': null,
};

function runPathOp(op) {
	let bar = document.getElementById('af-pathops');
	let result = pathOps.run(op);
	if (!result.ok) {
		let id = result.reason in WHY ? WHY[result.reason] : 'opFailed';
		if (id) {
			sayOnBar(bar, t(id));
		}
	}
	bar.hidden = !pathOps.available();
	return result;
}

/**
 * A line above the bar for a moment. Not a dialog: "these two do not
 * overlap" is something to read and carry on from, not to dismiss.
 */
function sayOnBar(bar, text) {
	let note = document.getElementById('af-pathops-note');
	if (!note) {
		note = document.createElement('div');
		note.id = 'af-pathops-note';
		note.setAttribute('role', 'status');
		bar.parentNode.append(note);
	}
	note.textContent = text;
	note.hidden = false;
	clearTimeout(noteTimer);
	noteTimer = setTimeout(() => {
		note.hidden = true;
	}, 4000);
}

/** sayOnBar for the lines that have nothing to do with the path-ops bar. */
function say(text) {
	let bar = document.getElementById('af-pathops');
	if (bar) {
		sayOnBar(bar, text);
	}
}

// ---- Keyboard ------------------------------------------------------------
//
// SVG-Edit's buttons advertise their keys in the tooltip -- Q for the
// pencil, R for a rectangle, ctrl+Z for undo -- and 7.4.2 does bind them,
// in two places, both guarded by
//
//     if (event.target.nodeName !== 'BODY') return;
//
// so a key is a shortcut only while nothing at all is focused. The editor
// puts the focus back after its own toolbars -- EditorStartup watches every
// button inside its root and blurs it on the next click in the workarea --
// but it has never heard of ours, which sit outside it in #shell. One click
// on a template, or in the asset search box, and the keyboard went quiet for
// the rest of the session.
//
// Upstream also spells the combo `${meta?}${ctrl?}${key.toUpperCase()}` and
// compares it to the attribute as written, so `shortcut="ctrl+Z"` can only
// ever match Ctrl+Z. On a Mac, Cmd+Z arrives as meta+Z: undo has never once
// fired from the keyboard, whatever its tooltip says.
//
// So: one table, ours, with the rule the editor should have had -- a key is
// a shortcut unless you are typing. It holds every key the editor had, so
// nothing is left depending on where the focus happens to be, and `?` puts
// the list on screen, because a shortcut nobody can find is not a shortcut.

const MAC = /Mac|iP/i.test(navigator.platform || '');
const ACCEL = MAC ? '⌘' : 'Ctrl+';
const ALT = MAC ? '⌥' : 'Alt+';
const SHIFT = MAC ? '⇧' : 'Shift+';
const ARROWS = '←↑↓→';

// Where the keyboard belongs to something else: a field, or a widget that
// navigates itself (a menu, a list, the source dialog). A plain tool button
// is not one of these -- clicking the pencil must not cost you the keys.
const FIELDS = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const WIDGETS = 'se-menu, se-list, se-select, se-flyingbutton, se-spin-input, se-svg-editor-dialog, dialog[open]';

function keyboardIsBusy() {
	// A label being typed on the canvas parks the caret in the editor's
	// hidden #text, which the field test below catches as well -- the mode
	// says it without having to find the focus
	if (editor?.svgCanvas?.getMode() == 'textedit') {
		return true;
	}
	let el = document.activeElement;
	while (el) {
		if (el.matches?.(FIELDS) || el.closest?.(WIDGETS)) {
			return true;
		}
		el = el.shadowRoot?.activeElement || null;
	}
	return false;
}

/**
 * The combo this event is, spelled the way the table spells it:
 * alt, shift, accel (Cmd on a Mac, Ctrl everywhere else), then the key.
 */
function combo(event) {
	return (event.altKey ? 'alt+' : '')
		+ (event.shiftKey ? 'shift+' : '')
		+ (event.metaKey || event.ctrlKey ? 'accel+' : '')
		+ (event.key == ' ' ? 'space' : event.key.toLowerCase());
}

/**
 * The whole keymap, by group, as [label, what it reads as, the combos that
 * run it, what it does]. One table: the handler and the `?` sheet are the
 * same list, so neither can drift from the other.
 */
function keyTable() {
	let canvas = editor.svgCanvas;
	let left = editor.leftPanel;
	let top = editor.topPanel;
	let nudge = (x, y) => () => editor.moveSelected(x, y);
	let clone = (x, y) => () => canvas.cloneSelectedElements(x, y);
	let turn = (dir, step) => () => editor.rotateSelected(dir, step);
	let zoom = factor => () => editor.zoomImage(factor);
	let dirs = ['arrowleft', 'arrowup', 'arrowdown', 'arrowright'];
	let each = prefix => dirs.map(d => prefix + d);
	return [
		['groupTools', [
			['keySelect', 'V', ['v', 's'], () => left.clickSelect()],
			['keyPencil', 'Q', ['q'], () => left.clickFHPath()],
			['keyLine', 'L', ['l'], () => left.clickLine()],
			['keyPath', 'P', ['p'], () => left.clickPath()],
			['keyRect', 'R', ['r'], () => left.clickRect()],
			['keyEllipse', 'E', ['e'], () => left.clickEllipse()],
			['keyText', 'T', ['t'], () => left.clickText()],
			['keyZoomTool', 'Z', ['z'], () => left.clickZoom()],
		]],
		['groupEdit', [
			['keyUndo', ACCEL + 'Z', ['accel+z'], () => top.clickUndo()],
			['keyRedo', SHIFT + ACCEL + 'Z', ['shift+accel+z', 'accel+y'], () => top.clickRedo()],
			['keyDuplicate', 'D', ['d', 'accel+d'], () => top.clickClone()],
			['keyDelete', MAC ? '⌫' : 'Delete', ['delete', 'backspace'], () => top.deleteSelected()],
			['keyGroup', 'G', ['g', 'accel+g', 'shift+accel+g'], () => top.clickGroup()],
			['keySelectAll', ACCEL + 'A', ['a', 'accel+a'], () => canvas.selectAllInCurrentLayer()],
			['keyCut', ACCEL + 'X', ['accel+x'], () => editor.cutSelected()],
			['keyCopy', ACCEL + 'C', ['accel+c'], () => editor.copySelected()],
			['keyPaste', ACCEL + 'V', ['accel+v'], () => editor.pasteInCenter()],
			['keyCancel', 'Esc', ['escape'], () => cancelKey()],
		]],
		['groupArrange', [
			['keyNudge', ARROWS, dirs, null, [nudge(-1, 0), nudge(0, -1), nudge(0, 1), nudge(1, 0)]],
			['keyNudgeFar', SHIFT + ARROWS, each('shift+'), null,
				[nudge(-10, 0), nudge(0, -10), nudge(0, 10), nudge(10, 0)]],
			['keyCloneNudge', ALT + ARROWS, each('alt+'), null,
				[clone(-1, 0), clone(0, -1), clone(0, 1), clone(1, 0)]],
			['keyRotate', ACCEL + '←→', ['accel+arrowleft', 'accel+arrowright'], null,
				[turn(0, 1), turn(1, 1)]],
			['keyRotateFar', SHIFT + ACCEL + '←→',
				['shift+accel+arrowleft', 'shift+accel+arrowright'], null, [turn(0, 5), turn(1, 5)]],
			['keyRaise', ACCEL + '[ ]', ['accel+[', 'accel+]'], null,
				[() => editor.moveUpDownSelected('Down'), () => editor.moveUpDownSelected('Up')]],
			['keyFront', SHIFT + ACCEL + '[ ]', ['shift+accel+[', 'shift+accel+]'], null,
				[() => top.moveToBottomSelected(), () => top.moveToTopSelected()]],
			['keyCycle', SHIFT + 'O / ' + SHIFT + 'P', ['shift+o', 'shift+p'], null,
				[() => canvas.cycleElement(0), () => canvas.cycleElement(1)]],
		]],
		['groupPathops', [
			['opUnion', ALT + ACCEL + 'U', ['alt+accel+u'], () => runPathOp('union')],
			['opIntersect', ALT + ACCEL + 'I', ['alt+accel+i'], () => runPathOp('intersect')],
			['opDifference', ALT + ACCEL + 'D', ['alt+accel+d'], () => runPathOp('difference')],
			['opExclude', ALT + ACCEL + 'X', ['alt+accel+x'], () => runPathOp('exclude')],
		]],
		['groupView', [
			['keyZoomIn', ACCEL + '+', ['accel+arrowup', 'accel+=', 'shift+accel+=', 'accel++'], zoom(2)],
			['keyZoomOut', ACCEL + '−', ['accel+arrowdown', 'accel+-'], zoom(0.5)],
			['keySource', 'U', ['u'], () => top.showSourceEditor()],
			['keyWireframe', 'F', ['f'], () => top.clickWireframe()],
			['keySave', ACCEL + 'S', ['accel+s'], () => saveNow()],
			['keyHelp', '?', ['shift+?', '?', 'shift+/'], () => toggleKeys()],
		]],
	];
}

let keys = null;

function setupKeys() {
	keys = new Map();
	for (let [, rows] of keyTable()) {
		for (let [, , combos, fn, fns] of rows) {
			combos.forEach((c, i) => keys.set(c, fns ? fns[i] : fn));
		}
	}
	// Capture, and on the window: the two handlers the editor hung on
	// `document` never see a key this table owns, so nothing fires twice
	window.addEventListener('keydown', onKey, true);
	document.getElementById('shell')?.append(keysButton());
	relabelShortcuts();
}

/**
 * The tooltips say what is bound now. Upstream's say [ctrl+Z] for undo on
 * every platform and nothing at all for the select tool, and a tooltip that
 * names a key which does nothing is worse than no tooltip.
 *
 * se-button composes "<label> [<shortcut>]" in its title's
 * attributeChangedCallback, so the shortcut lands in the tooltip only when
 * the title changes after it -- hence the write and the write back. The
 * value is upstream's i18n key, translated on the way into the tooltip.
 */
function relabelShortcuts() {
	let reads = {
		tool_select: 'V',
		tool_fhpath: 'Q',
		tool_line: 'L',
		tool_path: 'P',
		tool_rect: 'R',
		tool_ellipse: 'E',
		tool_text: 'T',
		tool_zoom: 'Z',
		tool_undo: ACCEL + 'Z',
		tool_redo: SHIFT + ACCEL + 'Z',
		tool_clone: 'D',
		tool_clone_multi: 'D',
		tool_delete: MAC ? '\u232b' : 'Delete',
		tool_delete_multi: MAC ? '\u232b' : 'Delete',
		tool_group_elements: 'G',
		tool_ungroup: 'G',
		tool_move_top: SHIFT + ACCEL + ']',
		tool_move_bottom: SHIFT + ACCEL + '[',
		tool_source: 'U',
		tool_wireframe: 'F',
	};
	for (let [id, key] of Object.entries(reads)) {
		for (let button of deepQueryAll(document, '#' + id)) {
			let title = button.getAttribute('title');
			if (!title) {
				continue;
			}
			button.setAttribute('shortcut', key);
			button.setAttribute('title', title + ' ');
			button.setAttribute('title', title);
		}
	}
}

function onKey(event) {
	if (event.isComposing || keyboardIsBusy()) {
		return;
	}
	let run = keys.get(combo(event));
	if (!run) {
		return;
	}
	event.preventDefault();
	event.stopPropagation();
	try {
		run();
	}
	catch (e) {
		console.error(e);
	}
}

/** Esc: the sheet first, then whatever is half-drawn, then the selection. */
function cancelKey() {
	let sheet = document.getElementById('af-keys');
	if (sheet && !sheet.hidden) {
		toggleKeys();
		return;
	}
	if (editor.enableToolCancel) {
		editor.cancelTool();
		return;
	}
	editor.svgCanvas.clearSelection();
}

/**
 * Cmd+S. The drawing saves itself 700ms after every change, so this has
 * nothing left to do most of the time -- but the hand presses it anyway,
 * and a line saying "saved" is the answer to that.
 */
function saveNow() {
	if (saveTimer) {
		clearTimeout(saveTimer);
	}
	save();
	say(t('saved'));
}

function keysButton() {
	let button = document.createElement('button');
	button.type = 'button';
	button.id = 'keys-open';
	button.textContent = '?';
	button.title = t('keysOpen');
	button.setAttribute('aria-label', t('keysOpen'));
	button.addEventListener('click', () => {
		toggleKeys();
		button.blur();
	});
	return button;
}

function toggleKeys() {
	let sheet = document.getElementById('af-keys');
	if (sheet) {
		sheet.hidden = !sheet.hidden;
		return;
	}
	sheet = document.createElement('div');
	sheet.id = 'af-keys';
	sheet.setAttribute('role', 'dialog');
	sheet.setAttribute('aria-label', t('keysTitle'));
	let head = document.createElement('div');
	head.className = 'keys-head';
	head.innerHTML = '<strong></strong><span></span>';
	head.querySelector('strong').textContent = t('keysTitle');
	head.querySelector('span').textContent = t('keysHint');
	sheet.append(head);
	let columns = document.createElement('div');
	columns.className = 'keys-columns';
	for (let [group, rows] of keyTable()) {
		let section = document.createElement('section');
		let title = document.createElement('h3');
		title.textContent = t(group);
		section.append(title);
		for (let [label, reads] of rows) {
			let row = document.createElement('div');
			row.className = 'keys-row';
			let kbd = document.createElement('kbd');
			kbd.textContent = reads;
			let name = document.createElement('span');
			name.textContent = t(label);
			row.append(kbd, name);
			section.append(row);
		}
		columns.append(section);
	}
	sheet.append(columns);
	sheet.addEventListener('click', () => {
		sheet.hidden = true;
	});
	document.getElementById('shell').append(sheet);
}

// What counts as something drawn, as opposed to a layer, a group or a title.
// A file made elsewhere arrives with its own <g>, which the editor puts
// inside a layer <g> of its own -- so these are looked for at any depth,
// never as direct children of the layer
const DRAWN = ['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line', 'text', 'image', 'use']
	.map(tag => 'g.layer ' + tag).join(', ');

const aiMethods = {
	describe,
	preview,
	clearPreview,
	insert,
	addCaption,
	printFrame,
	clearPrintFrame: () => {
		document.getElementById('af-print-frame')?.remove();
		return true;
	},
	// For tests: how many elements the drawing holds, and its markup
	count: () => editor.svgCanvas.getSvgContent().querySelectorAll('g.layer > *:not(title)').length,
	svg: () => svgString(),
	// Boolean operations. The bar calls run() directly; this is the same
	// thing by name, for the AI panel and for tests
	pathOp: ({ op }) => pathOps.run(op),
	canPathOp: () => pathOps.available(),
	// What a shape is and where it sits. The editor's canvas is inside a
	// shadow root, so chrome cannot reach it with a selector -- this is the
	// way in for tests and for the AI panel
	shape: ({ id, selector }) => {
		let canvas = editor.svgCanvas;
		let layer = canvas.getCurrentDrawing().getCurrentLayer();
		// Without an id: the first drawn thing under the layer, however deep
		// the editor chose to nest it
		let el = id ? elementByID(id) : canvas.getSvgContent().querySelector(selector || DRAWN);
		if (!el) {
			return null;
		}
		let box = null;
		try {
			box = boxInLayer(el, layer);
		}
		catch (e) {
			// A shape with nothing drawn has no box
		}
		return { tag: el.localName, id: el.id, d: el.getAttribute('d'), box };
	},
	// Everything drawn, by id where it has one. count() above answers for
	// the layer's own children, which is what the AI panel's group proposals
	// are about; this answers "what is in the drawing"
	shapes: ({ selector } = {}) => [...editor.svgCanvas.getSvgContent()
		.querySelectorAll(selector || DRAWN)].map(el => el.id || el.localName),
	select: ({ id, ids }) => {
		let wanted = ids || (id ? [id] : []);
		let els = wanted.map(elementByID).filter(Boolean);
		if (els.length != wanted.length || !els.length) {
			return false;
		}
		editor.svgCanvas.selectOnly(els);
		return true;
	},
};

async function onCall(data) {
	try {
		let fn = aiMethods[data.method];
		if (!fn) {
			throw new Error('no such method: ' + data.method);
		}
		post('draw:result', { token: data.token, value: await fn(data.args || {}) });
	}
	catch (e) {
		post('draw:result', { token: data.token, error: String(e?.message || e) });
	}
}

window.addEventListener('pagehide', () => {
	if (saveTimer) {
		clearTimeout(saveTimer);
		save();
	}
});

// -- Templates ------------------------------------------------------------

async function renderTemplates() {
	let panel = document.getElementById('panel-templates');
	let list = await (await fetch('templates/templates.json')).json();
	let groups = new Map();
	for (let tpl of list) {
		if (!groups.has(tpl.group)) groups.set(tpl.group, []);
		groups.get(tpl.group).push(tpl);
	}
	for (let [group, items] of groups) {
		let label = document.createElement('div');
		label.className = 'tpl-group';
		label.textContent = ZH ? group : (items[0].groupEn || group);
		let grid = document.createElement('div');
		grid.className = 'tpl-grid';
		for (let tpl of items) {
			let btn = document.createElement('button');
			btn.type = 'button';
			btn.className = 'tpl';
			let img = document.createElement('img');
			img.src = 'templates/' + tpl.file;
			img.alt = '';
			let name = document.createElement('span');
			name.textContent = ZH ? tpl.title : (tpl.titleEn || tpl.title);
			btn.append(img, name);
			btn.addEventListener('click', () => useTemplate(tpl));
			grid.append(btn);
		}
		panel.append(label, grid);
	}
}

async function useTemplate(tpl) {
	let svg = await (await fetch('templates/' + tpl.file)).text();
	// A template replaces the drawing, so ask first unless the page is empty
	let current = editor.svgCanvas.getSvgContent?.();
	let hasContent = current && current.querySelectorAll('g.layer > *:not(title)').length > 0;
	if (hasContent && !confirm(t('replaceConfirm', ZH ? tpl.title : (tpl.titleEn || tpl.title)))) {
		return;
	}
	await editor.loadFromString(svg, { noAlert: true });
	scheduleSave();
}

// -- Assets -----------------------------------------------------------------

// Open-licence sets, shipped as Iconify JSON and loaded on first use
const SETS = [
	{ id: 'tabler', label: t('setGeneral'), mono: true, credit: 'Tabler Icons · MIT' },
	{ id: 'healthicons', label: t('setMedical'), mono: true, credit: 'Health Icons · MIT' },
	{ id: 'fluent-emoji-flat', label: t('setEmoji'), mono: false, credit: 'Fluent Emoji (Microsoft) · MIT' },
	{ id: 'bio', label: t('setBio'), bio: true, credit: t('bioCredit') },
];

// -- Science illustrations (Bioicons) -----------------------------------------

let bioIndex = null;
let bioCategory = null;
const bioLoaded = new Map();
const MAX_BIO_SHOWN = 120;
// Attribution owed by this drawing, collected as CC BY icons are inserted
const credits = new Map();

async function getBioIndex() {
	if (bioIndex === null) {
		try {
			bioIndex = await (await fetch('assets/bio/index.json')).json();
		}
		catch (e) {
			// Built without the vendored set
			bioIndex = [];
		}
	}
	return bioIndex;
}

function getBioCategory(id) {
	if (!bioLoaded.has(id)) {
		bioLoaded.set(id, fetch(`assets/bio/${id}.json`).then(r => r.json()));
	}
	return bioLoaded.get(id);
}

async function renderBioCategories() {
	let box = document.getElementById('bio-cats');
	let index = await getBioIndex();
	box.replaceChildren();
	bioCategory ||= index[0]?.id || null;
	for (let cat of index) {
		let chip = document.createElement('button');
		chip.type = 'button';
		chip.textContent = `${ZH ? cat.label : (cat.labelEn || cat.label)} ${cat.count}`;
		chip.setAttribute('aria-pressed', cat.id == bioCategory);
		chip.addEventListener('click', () => {
			bioCategory = cat.id;
			document.getElementById('asset-search').value = '';
			for (let c of box.children) c.setAttribute('aria-pressed', c === chip);
			renderAssets();
		});
		box.append(chip);
	}
}

async function renderBio(grid, query) {
	let index = await getBioIndex();
	if (!index.length) {
		let empty = document.createElement('div');
		empty.className = 'asset-empty';
		empty.textContent = t('noBio');
		grid.append(empty);
		return;
	}
	// With a query, search every category's names, then fetch only the
	// categories that matched; without one, show the chosen category
	let picks = [];
	if (query) {
		for (let cat of index) {
			let names = cat.names.filter(n => matchesQuery(n.toLowerCase().replace(/_/g, '-'), query));
			if (names.length) picks.push([cat.id, new Set(names)]);
			if (picks.length >= 8) break;
		}
	}
	else if (bioCategory) {
		picks.push([bioCategory, null]);
	}
	let shown = 0;
	for (let [catID, names] of picks) {
		let icons = await getBioCategory(catID);
		for (let icon of icons) {
			if (names && !names.has(icon.name)) continue;
			if (shown++ >= MAX_BIO_SHOWN) break;
			let btn = document.createElement('button');
			btn.type = 'button';
			btn.className = 'asset';
			btn.title = `${icon.name.replace(/_/g, ' ')} — ${icon.author} · ${icon.license}`;
			// <img>, not inline SVG: these files reuse gradient and clip ids, and
			// inlined side by side they would paint each other's fills
			let img = document.createElement('img');
			img.loading = 'lazy';
			img.alt = '';
			img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(icon.svg);
			btn.append(img);
			btn.addEventListener('click', () => insertBio(icon));
			grid.append(btn);
		}
	}
	if (!shown) {
		let empty = document.createElement('div');
		empty.className = 'asset-empty';
		empty.textContent = t('noBioMatch');
		grid.append(empty);
	}
}

/**
 * Give an imported illustration an explicit size, longest side 240px.
 *
 * Many of these files carry only a viewBox; SVG-Edit's "scale to a third of
 * the canvas" step reads width/height, finds none, and imports at the raw
 * viewBox size -- often larger than the whole page.
 */
function sized(svgText, longest = 240) {
	let doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
	let root = doc.documentElement;
	let vb = (root.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
	let w = parseFloat(root.getAttribute('width')) || vb[2];
	let h = parseFloat(root.getAttribute('height')) || vb[3];
	if (!w || !h) {
		return svgText;
	}
	if (!root.getAttribute('viewBox')) {
		root.setAttribute('viewBox', `0 0 ${w} ${h}`);
	}
	let k = longest / Math.max(w, h);
	root.setAttribute('width', String(Math.round(w * k)));
	root.setAttribute('height', String(Math.round(h * k)));
	return new XMLSerializer().serializeToString(root);
}

function insertBio(icon) {
	let canvas = editor.svgCanvas;
	// preserveDimension: we sized it ourselves just above
	let use = canvas.importSvgString(sized(icon.svg), true);
	if (use) {
		canvas.clearSelection?.();
		canvas.addToSelection?.([use]);
		centerSelection(use);
		// The attribution goes into the drawing, on the illustration's
		// symbol: it is there when the file is reopened, and it leaves with
		// the illustration (an unused symbol is dropped on save)
		let href = canvas.getHref?.(use) || use.getAttribute('href') || '';
		let symbol = href.startsWith('#') ? elementByID(href.slice(1)) : null;
		if (symbol && icon.license.startsWith('CC BY') && !symbol.querySelector(':scope > title')) {
			let title = document.createElementNS(SVG_NS, 'title');
			title.textContent = creditText(icon);
			symbol.prepend(title);
		}
	}
	scheduleSave();
	collectCredits();
}

function creditText(icon) {
	return `“${icon.name.replace(/_/g, ' ')}” by ${icon.author}, ${icon.license}, via Bioicons`;
}

const CREDIT_TITLE = /, CC BY [^,]+, via Bioicons$/;

/**
 * The attribution this drawing owes, read from the drawing itself: every
 * CC BY illustration in it carries its credit as a <title>.
 */
function collectCredits() {
	let content = editor?.svgCanvas?.getSvgContent?.();
	if (!content) {
		return;
	}
	credits.clear();
	for (let title of content.querySelectorAll('title')) {
		let text = title.textContent.trim();
		if (CREDIT_TITLE.test(text)) {
			credits.set(text, text);
		}
	}
	renderCredits();
}

function renderCredits() {
	let box = document.getElementById('attribution');
	let list = document.getElementById('attribution-list');
	box.hidden = !credits.size;
	list.replaceChildren(...[...credits.values()].map((text) => {
		let li = document.createElement('li');
		li.textContent = text;
		return li;
	}));
}
// Icon names are English. A researcher types 细胞, not "cell" -- so common
// Chinese terms expand to the English stems the sets actually use.
const ZH_TERMS = {
	'脑': ['brain', 'neuro', 'head'], '大脑': ['brain', 'neuro'], '神经': ['neuro', 'brain'],
	'心': ['heart'], '心脏': ['heart', 'cardio'], '细胞': ['cell'], '基因': ['dna', 'gene'],
	'病毒': ['virus', 'bacteria'], '细菌': ['bacteria', 'virus'], '药': ['pill', 'medicine', 'drug'],
	'显微镜': ['microscope'], '实验': ['flask', 'test-tube', 'lab', 'microscope'], '烧瓶': ['flask'],
	'人': ['user', 'person', 'people'], '人群': ['users', 'people', 'group'], '医生': ['doctor', 'stethoscope'],
	'箭头': ['arrow'], '图表': ['chart'], '柱状图': ['chart-bar'], '折线': ['chart-line'], '饼图': ['chart-pie'],
	'数据': ['database', 'chart', 'table'], '电脑': ['device-desktop', 'computer'], '代码': ['code'],
	'书': ['book'], '论文': ['file-text', 'article', 'book'], '文件': ['file'], '想法': ['bulb'], '灯泡': ['bulb'],
	'时间': ['clock', 'hourglass'], '日历': ['calendar'], '地图': ['map'], '地球': ['world', 'globe'],
	'星': ['star'], '对': ['check'], '错': ['x'], '问题': ['question', 'help'], '警告': ['alert'],
	'眼': ['eye'], '手': ['hand'], '睡眠': ['sleep', 'moon', 'zzz', 'bed'], '眼睛': ['eye'],
	'动物': ['paw', 'animal', 'mouse', 'rat'], '小鼠': ['mouse', 'rat'], '植物': ['plant', 'leaf'],
	'抗体': ['antibod'], '蛋白': ['protein'], '酶': ['enzyme'], '线粒体': ['mitochond'], '细胞核': ['nucle'],
	'膜': ['membrane'], '受体': ['receptor'], '通道': ['channel'], '神经元': ['neuron'], '血': ['blood'],
	'肝': ['liver'], '肺': ['lung'], '肾': ['kidney'], '肠': ['gut', 'intestin'], '胃': ['stomach'],
	'骨': ['bone'], '肌肉': ['muscle'], '皮肤': ['skin'], '肿瘤': ['tumor', 'tumour', 'cancer'],
	'癌': ['cancer', 'tumor'], '大鼠': ['rat'], '斑马鱼': ['zebrafish'], '果蝇': ['drosophila', 'fly'],
	'线虫': ['elegans', 'worm'], '酵母': ['yeast'], '移液': ['pipet'], '离心': ['centrifug'],
	'试管': ['tube'], '培养皿': ['petri', 'dish'], '孔板': ['plate', 'well'], '电泳': ['gel', 'electrophor'],
	'测序': ['sequenc'], '质粒': ['plasmid'], '染色体': ['chromosom'], 'RNA': ['rna'], 'DNA': ['dna'],
	'学生': ['school', 'student'], '学校': ['school'], '奖': ['trophy', 'award'], '笑': ['smil', 'grin', 'laugh', 'happy', 'joy'],
};

let lastTerms = { query: null, terms: null };

/** The English stems a query stands for, worked out once per query. */
function termsFor(query) {
	if (lastTerms.query !== query) {
		let terms = ZH_TERMS[query] || (/[\u4e00-\u9fff]/.test(query)
			? Object.entries(ZH_TERMS).filter(([zh]) => zh.includes(query) || query.includes(zh)).flatMap(([, en]) => en)
			: [query]);
		lastTerms = { query, terms };
	}
	return lastTerms.terms;
}

function matchesQuery(name, query) {
	// Called once per icon name (5000 for Tabler) on every keystroke: the
	// Chinese expansion scanned the whole term table each time
	let terms = termsFor(query);
	// Match at the start of a word, not anywhere: "rat" must find rat and
	// rats, not respiration -- which is how 小鼠 opened on a ribcage
	let words = name.toLowerCase().split(/[-_\s]+/);
	return terms.some(t => t.includes('-') ? name.includes(t) : words.some(w => w.startsWith(t)));
}

/** Move what was just inserted to the middle of the page. */
function centerSelection(elem) {
	let canvas = editor.svgCanvas;
	let box = elem?.getBBox?.();
	let res = canvas.getResolution?.();
	if (!box || !res) return;
	let dx = (res.w - box.width) / 2 - box.x;
	let dy = (res.h - box.height) / 2 - box.y;
	// It takes screen pixels (see svgcanvas core/undo.js), so scale by zoom
	let zoom = canvas.getZoom?.() || 1;
	canvas.moveSelectedElements?.(dx * zoom, dy * zoom, true);
}

const loadedSets = new Map();
let activeSet = SETS[0].id;
const MAX_SHOWN = 300;

async function getSet(id) {
	if (!loadedSets.has(id)) {
		loadedSets.set(id, fetch(`assets/${id}.json`).then(r => r.json()));
	}
	return loadedSets.get(id);
}

function iconSVG(set, name, size = 96) {
	let icon = set.icons[name] || set.icons[set.aliases?.[name]?.parent];
	if (!icon) return null;
	let w = icon.width || set.width || 24;
	let h = icon.height || set.height || 24;
	// Monochrome sets draw in currentColor; give them the ink so an inserted
	// icon is visible and editable rather than an invisible group
	let body = icon.body.replace(/currentColor/g, '#1e2430');
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${Math.round(size * h / w)}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
}

async function renderAssets() {
	let grid = document.getElementById('asset-grid');
	let query = document.getElementById('asset-search').value.trim().toLowerCase();
	let meta = SETS.find(s => s.id == activeSet);
	document.getElementById('asset-credit').textContent = t('source') + meta.credit;
	document.getElementById('bio-cats').hidden = !meta.bio;
	grid.classList.toggle('is-bio', !!meta.bio);
	if (meta.bio) {
		grid.replaceChildren();
		if (!document.getElementById('bio-cats').childElementCount) {
			await renderBioCategories();
		}
		await renderBio(grid, query);
		return;
	}
	let set = await getSet(activeSet);
	let names = Object.keys(set.icons);
	if (query) {
		names = names.filter(n => matchesQuery(n, query));
	}
	grid.replaceChildren();
	if (!names.length) {
		let empty = document.createElement('div');
		empty.className = 'asset-empty';
		empty.textContent = t('noIconMatch');
		grid.append(empty);
		return;
	}
	for (let name of names.slice(0, MAX_SHOWN)) {
		let btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'asset';
		btn.title = name;
		// Preview in the UI colour, insert in ink
		btn.innerHTML = iconSVG(set, name, 32).replace(/#1e2430/g, 'currentColor');
		btn.addEventListener('click', () => insertAsset(set, name));
		grid.append(btn);
	}
}

function insertAsset(set, name) {
	let svg = iconSVG(set, name, 120);
	if (!svg) return;
	let canvas = editor.svgCanvas;
	let use = canvas.importSvgString(svg, true);
	if (use) {
		canvas.clearSelection?.();
		canvas.addToSelection?.([use]);
		centerSelection(use);
	}
	scheduleSave();
}

function setupDrawer() {
	let tabs = { templates: document.getElementById('tab-templates'), assets: document.getElementById('tab-assets') };
	let panels = { templates: document.getElementById('panel-templates'), assets: document.getElementById('panel-assets') };
	let show = (which) => {
		for (let k of Object.keys(tabs)) {
			tabs[k].setAttribute('aria-selected', k == which);
			panels[k].hidden = k != which;
		}
		if (which == 'assets' && !document.getElementById('asset-grid').childElementCount) {
			renderAssets();
		}
	};
	tabs.templates.addEventListener('click', () => show('templates'));
	tabs.assets.addEventListener('click', () => show('assets'));

	let chips = document.getElementById('asset-sets');
	for (let s of SETS) {
		let chip = document.createElement('button');
		chip.type = 'button';
		chip.textContent = s.label;
		chip.setAttribute('aria-pressed', s.id == activeSet);
		chip.addEventListener('click', () => {
			activeSet = s.id;
			for (let c of chips.children) c.setAttribute('aria-pressed', c === chip);
			renderAssets();
		});
		chips.append(chip);
	}
	document.getElementById('copy-attribution').addEventListener('click', async () => {
		let text = [...credits.values()].join('\n');
		try {
			await navigator.clipboard.writeText(text);
		}
		catch (e) {
			// Clipboard can be refused in a content iframe; show it to copy by hand
			prompt(t('copyCreditPrompt'), text);
		}
	});
	let timer = null;
	document.getElementById('asset-search').addEventListener('input', () => {
		clearTimeout(timer);
		timer = setTimeout(renderAssets, 150);
	});

	let drawer = document.getElementById('drawer');
	let opener = document.getElementById('drawer-open');
	document.getElementById('drawer-toggle').addEventListener('click', () => {
		drawer.hidden = true;
		opener.hidden = false;
	});
	opener.addEventListener('click', () => {
		drawer.hidden = false;
		opener.hidden = true;
	});
}

setupDrawer();
renderTemplates();
// setTimeout, never requestAnimationFrame: an unpainted XUL iframe never
// fires rAF (see the loader-rAF note)
setTimeout(start, 0);
