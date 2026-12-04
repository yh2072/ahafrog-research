// The boolean buttons: what the selection means, and what replaces it.
//
// The geometry is in geom/; this is the part that has to know about the
// editor -- which elements are selected, what space they are drawn in, what
// the answer should look like, and how to put it on the undo stack as one
// step.

import { pathBoolean, OPS } from './geom/boolean.js';
import { apply, IDENTITY, multiply, shapeSubpaths, toPathData, transformSegments } from './geom/path.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Shapes with an outline to work with. Text has glyphs, not a path. */
const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line']);

/** What the answer inherits from the shape it replaces. */
const CARRIED = [
	'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity',
	'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin',
	'stroke-miterlimit', 'opacity', 'filter', 'mask', 'clip-path', 'style',
	'marker-start', 'marker-mid', 'marker-end',
];

function toMatrix(m) {
	return m ? { a: m.a, b: m.b, c: m.c, d: m.d, e: m.e, f: m.f } : IDENTITY;
}

/**
 * An element's own transform, and its ancestors', down to the layer the
 * answer will be put in.
 */
function matrixTo(el, layer) {
	try {
		let base = layer.getCTM?.();
		let own = el.getCTM?.();
		if (!base || !own) {
			return IDENTITY;
		}
		return toMatrix(base.inverse().multiply(own));
	}
	catch (e) {
		// A hidden layer has no CTM; its own transform is the best we have
		return toMatrix(el.transform?.baseVal?.consolidate()?.matrix);
	}
}

/**
 * An element's box in the layer's own space, transforms included.
 *
 * getBBox() answers in the element's own space, so a shape that was moved by
 * a transform rather than by its x and y reports the box it had before the
 * move. Everything that compares two shapes' positions needs the other one.
 */
export function boxInLayer(el, layer) {
	let bb = el.getBBox();
	let m = matrixTo(el, layer);
	if (el.localName == 'svg') {
		// A nested svg reports its box in the units inside it, while its CTM
		// stops at where it is placed -- neither one carries its x, y and
		// viewBox, so the mapping between them has to go in by hand. (A use
		// needs none of this: the browser resolves the symbol it points at
		// and reports a box that already went through that viewport.)
		m = multiply(m, viewportMatrix(el, el));
	}
	let xs = [];
	let ys = [];
	for (let corner of [[bb.x, bb.y], [bb.x + bb.width, bb.y],
		[bb.x, bb.y + bb.height], [bb.x + bb.width, bb.y + bb.height]]) {
		let p = apply(m, { x: corner[0], y: corner[1] });
		xs.push(p.x);
		ys.push(p.y);
	}
	let x = Math.min(...xs);
	let y = Math.min(...ys);
	return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/**
 * The ancestor of `el` that is a child of `stop` -- the layer-level element
 * it belongs to, or el itself when it is already one.
 */
function underAncestor(el, stop) {
	let node = el;
	while (node && node.parentNode && node.parentNode !== stop) {
		node = node.parentNode;
	}
	return node && node.parentNode === stop ? node : null;
}

/** Likewise, but stopping under a layer rather than under the content. */
function underLayer(el, layer) {
	let node = el;
	while (node && node.parentNode && node.parentNode !== layer) {
		node = node.parentNode;
	}
	return node && node.parentNode === layer ? node : el;
}

function evenOddOf(el, win) {
	// The attribute first, then the style attribute: a shape inside a
	// <symbol> is never laid out, so getComputedStyle has nothing inherited
	// to tell us and only answers for what the element itself carries
	let rule = el.getAttribute('fill-rule') || el.style?.fillRule
		|| (win?.getComputedStyle ? win.getComputedStyle(el).fillRule : null);
	return rule == 'evenodd';
}

/**
 * One selected element as an operand.
 *
 * A group contributes every shape under it at once, which is what makes a
 * placed arrow or a drawn bracket usable without ungrouping first.
 *
 * @return {Object|null} { subpaths, evenOdd }, or null when there is no
 *     outline to be had
 */
function num(value, fallback = 0) {
	let n = parseFloat(value);
	return isFinite(n) ? n : fallback;
}

/** A viewBox as four numbers, or null when there is none to read. */
function viewBoxOf(el) {
	let parts = String(el.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
	return parts.length == 4 && parts.every(v => isFinite(v)) ? parts : null;
}

function aspectOf(value) {
	let parts = String(value || '').trim().split(/\s+/).filter(Boolean);
	return {
		align: parts.find(p => p == 'none' || p.startsWith('x')) || 'xMidYMid',
		slice: parts.includes('slice'),
	};
}

/**
 * The matrix a viewport puts between a container and its contents.
 *
 * Two things in a drawing set one up: a nested `<svg>`, and a `<use>` of a
 * `<symbol>` -- which is how both kinds of placed icon get here. The sidebar
 * inserts `<use>` of a `<symbol>` that carries the width, height and viewBox
 * (SVG-Edit's importSvgString copies the file's root attributes onto the
 * symbol); the AI panel inserts a nested `<svg>` with the same four. The
 * mapping is the one in the SVG spec, preserveAspectRatio included, so an
 * icon whose drawing is not the shape of its box lands where it is drawn and
 * not merely near it.
 *
 * It is the spec's algorithm and nothing of ours, so it is exported and
 * checked on its own as well as through a drawing.
 *
 * @param {Element} host the element carrying x, y and possibly width/height
 * @param {Element} box the element carrying viewBox (the same one, for a
 *     nested svg; the symbol, for a use)
 */
export function viewportMatrix(host, box) {
	let shift = { a: 1, b: 0, c: 0, d: 1, e: num(host.getAttribute('x')), f: num(host.getAttribute('y')) };
	let vb = viewBoxOf(box);
	if (!vb) {
		return shift;
	}
	// A use may give the viewport's size itself; otherwise the symbol's own
	// width and height do
	let w = num(host.getAttribute('width'), NaN);
	let h = num(host.getAttribute('height'), NaN);
	if (!isFinite(w)) {
		w = num(box.getAttribute('width'), NaN);
	}
	if (!isFinite(h)) {
		h = num(box.getAttribute('height'), NaN);
	}
	// Nothing says how big the viewport is (or it is a percentage of one we
	// are not measuring): the contents are drawn at their own size
	if (!(w > 0) || !(h > 0) || !(vb[2] > 0) || !(vb[3] > 0)) {
		return shift;
	}
	let { align, slice } = aspectOf(box.getAttribute('preserveAspectRatio'));
	let sx = w / vb[2];
	let sy = h / vb[3];
	if (align != 'none') {
		sx = sy = slice ? Math.max(sx, sy) : Math.min(sx, sy);
	}
	let tx = -vb[0] * sx;
	let ty = -vb[1] * sy;
	if (align.includes('xMid')) {
		tx += (w - vb[2] * sx) / 2;
	}
	else if (align.includes('xMax')) {
		tx += w - vb[2] * sx;
	}
	if (align.includes('YMid')) {
		ty += (h - vb[3] * sy) / 2;
	}
	else if (align.includes('YMax')) {
		ty += h - vb[3] * sy;
	}
	return multiply(shift, { a: sx, b: 0, c: 0, d: sy, e: tx, f: ty });
}

/**
 * An element's own transform attribute, read off the attribute rather than
 * from layout -- the contents of a `<symbol>` are never laid out, so they
 * have no CTM to ask.
 */
function ownMatrix(el) {
	return toMatrix(el.transform?.baseVal?.consolidate()?.matrix);
}

/** What a use points at, in the drawing it is part of. */
function referenced(use) {
	let href = use.getAttribute('href')
		|| use.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '';
	if (!href.startsWith('#') || href.length < 2) {
		return null;
	}
	let root = use.ownerSVGElement || use.ownerDocument;
	try {
		return root.querySelector('#' + CSS.escape(href.slice(1)));
	}
	catch (e) {
		return null;
	}
}

// A symbol that uses itself, or two that use each other, would otherwise
// draw forever
const MAX_USE_DEPTH = 8;

/**
 * Everything fillable under an element, in one space.
 *
 * @param {Element} el
 * @param {Object} toParent maps el's parent's space to the layer's
 * @param {Array} out subpaths pushed here
 * @param {Number} depth how many uses deep this already is
 */
function collect(el, toParent, out, depth, win) {
	let m = multiply(toParent, ownMatrix(el));
	if (SHAPES.has(el.localName)) {
		let subpaths = shapeSubpaths(el.localName, name => el.getAttribute(name))
			.map(sub => ({ segs: transformSegments([sub.segs], m)[0], closed: sub.closed }));
		if (subpaths.length) {
			// Its own fill rule travels with it: inside an icon, the one path
			// with a hole in it is usually the only even-odd one
			out.push({ subpaths, evenOdd: evenOddOf(el, win) });
		}
		return;
	}
	if (el.localName == 'use') {
		let target = depth < MAX_USE_DEPTH ? referenced(el) : null;
		if (!target) {
			return;
		}
		let inner = multiply(m, viewportMatrix(el, target));
		if (target.localName == 'symbol' || target.localName == 'svg' || target.localName == 'g') {
			for (let child of target.children) {
				collect(child, inner, out, depth + 1, win);
			}
		}
		else {
			collect(target, inner, out, depth + 1, win);
		}
		return;
	}
	if (el.localName == 'svg') {
		// A nested svg: its own x, y and viewBox apply to what is inside it
		let inner = multiply(m, viewportMatrix(el, el));
		for (let child of el.children) {
			collect(child, inner, out, depth, win);
		}
		return;
	}
	if (el.localName == 'g' || el.localName == 'a' || el.localName == 'switch') {
		for (let child of el.children) {
			collect(child, m, out, depth, win);
		}
	}
	// text has glyphs rather than a path, image has pixels, and defs is not
	// drawn: nothing here to work on
}

/**
 * One selected element as an operand.
 *
 * A group contributes every shape under it at once, and a placed icon
 * contributes the drawing it stands for -- which is what makes "cut a notch
 * out of this cell" a thing a figure can do.
 *
 * @return {Object|null} { subpaths, evenOdd }, or null when there is no
 *     outline to be had
 */
function operandOf(el, layer, win) {
	let parts = [];
	// Everything is wanted in the layer's space, so a shape nested in the
	// file's own group comes in with that group's transform already applied
	collect(el, matrixTo(el.parentNode, layer), parts, 0, win);
	return parts.length ? { parts } : null;
}

/**
 * What the buttons do.
 *
 * @param {Object} env - { canvas, window, onChange }
 * @return {Object} { kinds, run, available }
 */
export function createPathOps(env) {
	let { canvas, onChange } = env;
	let win = env.window || (typeof window != 'undefined' ? window : null);

	/**
	 * The selection, bottom of the stack first, with nothing selected twice.
	 *
	 * The shapes need not share a parent, only a layer. A drawing made
	 * elsewhere arrives with its own `<g>` around everything, and an icon
	 * from the sidebar is appended to the layer itself -- so requiring one
	 * parent would refuse exactly the thing the buttons are for. What is
	 * required is one layer, because that is the space the answer is
	 * computed in and the place it is put.
	 */
	function stack() {
		let selected = (canvas.getSelectedElements?.() || []).filter(Boolean);
		let unique = [...new Set(selected)];
		if (unique.length < 2) {
			return { error: 'needs-two' };
		}
		let content = canvas.getSvgContent();
		let layer = null;
		for (let el of unique) {
			// The layer itself, not its parent: the answer's path data is in
			// this space and the path is appended here
			let own = underAncestor(el, content);
			if (!own || (layer && layer !== own)) {
				return { error: 'one-layer' };
			}
			layer = own;
		}
		// Document order is the stacking order, whatever the nesting
		let sorted = unique.slice().sort((a, b) =>
			(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
		return { elements: sorted, layer };
	}

	/** Whether a boolean button should be live right now. */
	function available() {
		return !stack().error;
	}

	/**
	 * @param {String} op one of OPS
	 * @return {Object} { ok, id, op, rings } or { ok: false, reason }
	 */
	function run(op) {
		if (!OPS.includes(op)) {
			return { ok: false, reason: 'unknown-op' };
		}
		let { elements, layer, error } = stack();
		if (error) {
			return { ok: false, reason: error };
		}
		let operands = [];
		let skipped = [];
		for (let el of elements) {
			let operand = operandOf(el, layer, win);
			if (operand) {
				operands.push(operand);
			}
			else {
				skipped.push(el.localName);
			}
		}
		if (operands.length < 2) {
			return { ok: false, reason: 'unsupported', skipped };
		}
		let result;
		try {
			result = pathBoolean(op, operands);
		}
		catch (e) {
			return { ok: false, reason: 'failed', message: String(e?.message || e) };
		}
		let d = result.empty ? '' : toPathData(result.rings);
		if (!d) {
			// An empty answer would leave an invisible path behind, which is
			// worse than saying nothing happened
			return { ok: false, reason: 'empty' };
		}

		let bottom = elements[0];
		let path = (layer.ownerDocument || document).createElementNS(SVG_NS, 'path');
		for (let name of CARRIED) {
			let value = bottom.getAttribute(name);
			if (value != null) {
				path.setAttribute(name, value);
			}
		}
		// Every ring comes out wound so the answer is on the same hand, so
		// the holes are holes under the default rule whatever the input used
		path.setAttribute('fill-rule', 'nonzero');
		path.setAttribute('d', d);
		path.id = canvas.getNextId();

		let { BatchCommand, InsertElementCommand, RemoveElementCommand } = canvas.history;
		let batch = new BatchCommand('path ' + op);
		// Into the layer itself, since that is the space the path data is
		// in -- but at the bottom-most shape's place in the stack
		layer.insertBefore(path, underLayer(bottom, layer));
		for (let el of elements) {
			batch.addSubCommand(new RemoveElementCommand(el, el.nextSibling, el.parentNode));
			el.remove();
		}
		batch.addSubCommand(new InsertElementCommand(path));
		canvas.clearSelection?.();
		canvas.addCommandToHistory(batch);
		canvas.addToSelection?.([path]);
		onChange?.();
		return { ok: true, id: path.id, op, rings: result.rings.length, replaced: elements.length };
	}

	return { kinds: OPS, run, available };
}
