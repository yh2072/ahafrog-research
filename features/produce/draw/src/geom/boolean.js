// Path boolean operations: union, intersect, difference, exclude.
//
// Not a sweep line. The shapes a figure is made of are tens to a few hundred
// segments, so the plain arrangement is both faster to be sure of and easier
// to read:
//
//   1. flatten every shape to edges, each remembering the curve and the
//      slice of its parameter it stands for
//   2. cut every edge wherever another crosses it, and weld the endpoints
//      that land on the same spot into one vertex -- this is what makes two
//      rectangles sharing an edge, or two circles meeting at a tangent,
//      behave like one piece of geometry rather than two near misses
//   3. throw away the edges that are not on the answer's boundary: sample a
//      hair to either side of an edge and ask the operation whether that
//      point is in or out. An edge survives only when the two sides disagree
//   4. walk the survivors into closed rings, and where a run of them came
//      from one curve, put that curve back by cutting it at the parameters
//      the run spans. A lens from two circles comes out as two cubics, not
//      three hundred lines
//
// Degenerate input -- coincident edges, shapes touching at a point, a shape
// inside a hole -- falls out of step 3 rather than needing a case of its own.

import {
	cubic, cubicOver, flattenSegment, isCurve, line, offLine, refineT, ringArea,
} from './path.js';

export const OPS = ['union', 'intersect', 'difference', 'exclude'];

/**
 * @param {String} op one of OPS
 * @param {Array} flags whether the point is in each operand, bottom first
 * @return {Boolean} whether it is in the answer
 */
function wanted(op, flags) {
	switch (op) {
		case 'union':
			return flags.some(Boolean);
		case 'intersect':
			return flags.every(Boolean);
		case 'difference':
			// The bottom shape, less everything stacked on it -- Inkscape's
			// sense of the word, and the one the buttons are labelled for
			return flags[0] && !flags.slice(1).some(Boolean);
		case 'exclude':
			return flags.reduce((acc, f) => acc !== !!f, false);
		default:
			throw new Error('unknown operation: ' + op);
	}
}

/** Closed rings of flat points, for the in-or-out question. */
function ringsOf(subpaths, tol) {
	let rings = [];
	for (let sub of subpaths) {
		let segs = closeUp(sub);
		if (segs.length < 2) {
			continue;
		}
		let edges = [];
		for (let seg of segs) {
			flattenSegment(seg, tol, edges);
		}
		let pts = edges.map(e => e.a);
		if (pts.length > 2) {
			rings.push(pts);
		}
	}
	return rings;
}

/** SVG fills an open subpath as though it closed, so close it. */
function closeUp(sub) {
	let segs = sub.segs || sub;
	if (!segs.length) {
		return [];
	}
	let first = segs[0].a;
	let last = segs[segs.length - 1].b;
	if (Math.hypot(first.x - last.x, first.y - last.y) > 1e-12) {
		return segs.concat([line(last, first)]);
	}
	return segs;
}

/** Whether any of an operand's parts covers the point, under its own rule. */
function covers(parts, p) {
	for (let part of parts) {
		if (inside(part.rings, p, part.evenOdd)) {
			return true;
		}
	}
	return false;
}

/**
 * Whether a point is inside a set of rings.
 *
 * Counts crossings and winding in one pass, so either fill rule can answer.
 */
function inside(rings, p, evenOdd) {
	let winding = 0;
	let crossings = 0;
	for (let ring of rings) {
		for (let i = 0; i < ring.length; i++) {
			let a = ring[i];
			let b = ring[(i + 1) % ring.length];
			if (a.y <= p.y) {
				if (b.y > p.y) {
					let side = (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y);
					if (side > 0) {
						winding++;
						crossings++;
					}
				}
			}
			else if (b.y <= p.y) {
				let side = (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y);
				if (side < 0) {
					winding--;
					crossings++;
				}
			}
		}
	}
	return evenOdd ? (crossings & 1) != 0 : winding != 0;
}

// -- welding points together ---------------------------------------------

/**
 * Points within `q` of each other become one vertex.
 *
 * Rounding to a grid alone is not enough: two points a hair apart can land
 * either side of a grid line. The neighbouring cells are searched too, so
 * whichever of the two arrives first speaks for both.
 */
function welder(q) {
	let cells = new Map();
	let all = [];
	let get = (p) => {
		let ix = Math.round(p.x / q);
		let iy = Math.round(p.y / q);
		for (let dx = -1; dx <= 1; dx++) {
			for (let dy = -1; dy <= 1; dy++) {
				let cell = cells.get((ix + dx) + ',' + (iy + dy));
				if (!cell) {
					continue;
				}
				for (let v of cell) {
					if (Math.abs(v.p.x - p.x) <= q && Math.abs(v.p.y - p.y) <= q) {
						return v;
					}
				}
			}
		}
		let v = { id: all.length, p: { x: p.x, y: p.y }, out: [] };
		all.push(v);
		let key = ix + ',' + iy;
		let cell = cells.get(key);
		if (cell) {
			cell.push(v);
		}
		else {
			cells.set(key, [v]);
		}
		return v;
	};
	return { get, all };
}

// -- where edges meet ----------------------------------------------------

const TINY = 1e-12;

/**
 * Where two flat edges meet, as parameters along each.
 *
 * Collinear overlap reports the ends of the shared stretch, so a shape laid
 * along another's edge splits it in the right places.
 */
function meetings(p0, p1, q0, q1, outT, outU, near) {
	let rx = p1.x - p0.x;
	let ry = p1.y - p0.y;
	let sx = q1.x - q0.x;
	let sy = q1.y - q0.y;
	let denom = rx * sy - ry * sx;
	let dx = q0.x - p0.x;
	let dy = q0.y - p0.y;
	let scale = Math.max(Math.hypot(rx, ry), Math.hypot(sx, sy), 1e-12);
	if (Math.abs(denom) <= TINY * scale * scale) {
		// Parallel. Only a collinear pair can share anything, and "collinear"
		// means the same distance apart that the welder calls one point --
		// any looser and a thin sliver would be swallowed, any tighter and
		// two shapes drawn along one line would miss each other
		if (Math.abs(dx * ry - dy * rx) > near * Math.hypot(rx, ry)) {
			return;
		}
		let rr = rx * rx + ry * ry;
		let ss = sx * sx + sy * sy;
		if (rr > TINY) {
			let t0 = (dx * rx + dy * ry) / rr;
			let t1 = t0 + (sx * rx + sy * ry) / rr;
			for (let t of [t0, t1]) {
				if (t > 1e-9 && t < 1 - 1e-9) {
					outT.push(t);
				}
			}
		}
		if (ss > TINY) {
			let ex = p0.x - q0.x;
			let ey = p0.y - q0.y;
			let u0 = (ex * sx + ey * sy) / ss;
			let u1 = u0 + (rx * sx + ry * sy) / ss;
			for (let u of [u0, u1]) {
				if (u > 1e-9 && u < 1 - 1e-9) {
					outU.push(u);
				}
			}
		}
		return;
	}
	let t = (dx * sy - dy * sx) / denom;
	let u = (dx * ry - dy * rx) / denom;
	if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) {
		return;
	}
	if (t > 1e-9 && t < 1 - 1e-9) {
		outT.push(t);
	}
	if (u > 1e-9 && u < 1 - 1e-9) {
		outU.push(u);
	}
}

function angleOf(dx, dy) {
	let a = Math.atan2(dy, dx);
	return a < 0 ? a + Math.PI * 2 : a;
}

// -- the operation -------------------------------------------------------

/**
 * @typedef {Object} Part
 * @property {Array} subpaths from shapeSubpaths or parsePath, already in the
 *     space the answer is wanted in
 * @property {Boolean} [evenOdd] this shape's own fill-rule
 */

/**
 * One thing the user selected. A plain shape is one part; a group or a
 * placed icon is one part per shape in it.
 *
 * Parts matter because fill-rule belongs to a shape, not to a selection: an
 * icon of a cell with a hole in it has `fill-rule="evenodd"` on that one
 * path, and the shapes beside it do not. Folding them into one winding
 * region fills the hole, or cancels two shapes wound opposite ways. So an
 * operand covers a point when ANY of its parts does, each under its own
 * rule -- which is also what a group looks like on screen.
 *
 * @typedef {Object} Operand
 * @property {Array<Part>} [parts]
 * @property {Array} [subpaths] shorthand for a single part
 * @property {Boolean} [evenOdd] that part's fill-rule
 */

function partsOf(operand) {
	if (operand.parts) {
		return operand.parts;
	}
	return [{ subpaths: operand.subpaths || [], evenOdd: !!operand.evenOdd }];
}

/**
 * @param {String} op one of OPS
 * @param {Array<Operand>} operands bottom of the stack first
 * @return {Object} { rings, empty } -- rings of segments, ready for
 *     toPathData; empty when the answer covers nothing
 */
export function pathBoolean(op, operands) {
	if (!OPS.includes(op)) {
		throw new Error('unknown operation: ' + op);
	}
	if (operands.length < 2) {
		throw new Error('two shapes at least');
	}
	let span = spanOf(operands);
	let tol = Math.max(span * 2e-5, 1e-9);
	let q = Math.max(span * 1e-6, 1e-12);

	// 1. flatten, keeping the curve each edge came from
	let edges = [];
	let shapes = operands.map(operand => partsOf(operand).map((part) => {
		for (let sub of part.subpaths) {
			for (let seg of closeUp(sub)) {
				let flat = [];
				flattenSegment(seg, tol, flat);
				for (let e of flat) {
					edges.push({ a: e.a, b: e.b, seg, t0: e.t0, t1: e.t1, cuts: [] });
				}
			}
		}
		return { rings: ringsOf(part.subpaths, tol), evenOdd: !!part.evenOdd };
	}));
	if (!edges.length) {
		return { rings: [], empty: true };
	}

	// 2. cut where edges meet. Sorting by left end lets the scan stop early,
	// which is what keeps a few hundred edges from being a few hundred
	// thousand pointless tests
	let order = edges.map((e, i) => i).sort((i, j) =>
		Math.min(edges[i].a.x, edges[i].b.x) - Math.min(edges[j].a.x, edges[j].b.x));
	for (let oi = 0; oi < order.length; oi++) {
		let e = edges[order[oi]];
		let eMax = Math.max(e.a.x, e.b.x);
		let eLoY = Math.min(e.a.y, e.b.y);
		let eHiY = Math.max(e.a.y, e.b.y);
		for (let oj = oi + 1; oj < order.length; oj++) {
			let f = edges[order[oj]];
			if (Math.min(f.a.x, f.b.x) > eMax + q) {
				break;
			}
			if (Math.min(f.a.y, f.b.y) > eHiY + q || Math.max(f.a.y, f.b.y) < eLoY - q) {
				continue;
			}
			meetings(e.a, e.b, f.a, f.b, e.cuts, f.cuts, q);
		}
	}

	// 3. split, weld, and drop the duplicates coincident edges leave behind
	let weld = welder(q);
	let pieces = new Map();
	for (let e of edges) {
		let stops = [0, ...e.cuts.filter(t => t > 1e-9 && t < 1 - 1e-9).sort((x, y) => x - y), 1];
		for (let i = 0; i + 1 < stops.length; i++) {
			let s0 = stops[i];
			let s1 = stops[i + 1];
			if (s1 - s0 < 1e-12) {
				continue;
			}
			let v0 = weld.get(at(e, s0));
			let v1 = weld.get(at(e, s1));
			if (v0 === v1) {
				continue;
			}
			let key = v0.id < v1.id ? v0.id + ':' + v1.id : v1.id + ':' + v0.id;
			if (pieces.has(key)) {
				continue;
			}
			pieces.set(key, {
				v0, v1, seg: e.seg,
				t0: e.t0 + (e.t1 - e.t0) * s0,
				t1: e.t0 + (e.t1 - e.t0) * s1,
			});
		}
	}

	// 4. keep only the edges the two sides of which disagree
	let off = Math.max(span * 5e-6, q * 3);
	let kept = [];
	for (let piece of pieces.values()) {
		let ax = piece.v0.p.x;
		let ay = piece.v0.p.y;
		let bx = piece.v1.p.x;
		let by = piece.v1.p.y;
		let len = Math.hypot(bx - ax, by - ay);
		if (len < 1e-12) {
			continue;
		}
		let step = Math.min(len * 0.25, off);
		let nx = -(by - ay) / len * step;
		let ny = (bx - ax) / len * step;
		let mx = (ax + bx) / 2;
		let my = (ay + by) / 2;
		let left = { x: mx + nx, y: my + ny };
		let right = { x: mx - nx, y: my - ny };
		let inLeft = wanted(op, shapes.map(parts => covers(parts, left)));
		let inRight = wanted(op, shapes.map(parts => covers(parts, right)));
		if (inLeft === inRight) {
			continue;
		}
		// Point it so the answer is always on the same hand, which makes the
		// outer rings wind one way and the holes the other
		let edge = inLeft
			? { from: piece.v0, to: piece.v1, seg: piece.seg, ta: piece.t0, tb: piece.t1 }
			: { from: piece.v1, to: piece.v0, seg: piece.seg, ta: piece.t1, tb: piece.t0 };
		edge.used = false;
		edge.dir = angleOf(edge.to.p.x - edge.from.p.x, edge.to.p.y - edge.from.p.y);
		kept.push(edge);
		edge.from.out.push(edge);
	}
	if (!kept.length) {
		return { rings: [], empty: true };
	}

	// 5. walk them into rings
	let out = [];
	for (let seed of kept) {
		if (seed.used) {
			continue;
		}
		let chain = [];
		let edge = seed;
		let closed = false;
		while (edge && !edge.used) {
			edge.used = true;
			chain.push(edge);
			let v = edge.to;
			if (v === seed.from) {
				closed = true;
				break;
			}
			edge = nextAround(v, edge);
		}
		// A walk that runs out of edges before coming back is not a ring.
		// Drawing it anyway would close it with a straight line nobody
		// asked for, so it is dropped and the answer comes back short --
		// which the caller reports rather than papering over
		if (!closed || chain.length < 2) {
			continue;
		}
		let ring = rebuild(chain, q);
		if (ring.length && Math.abs(ringArea(ring)) > tol * tol) {
			out.push(ring);
		}
	}
	return { rings: out, empty: !out.length };
}

function at(e, s) {
	return { x: e.a.x + (e.b.x - e.a.x) * s, y: e.a.y + (e.b.y - e.a.y) * s };
}

function spanOf(operands) {
	let lo = Infinity;
	let hi = -Infinity;
	let loY = Infinity;
	let hiY = -Infinity;
	for (let operand of operands) {
		for (let sub of partsOf(operand).flatMap(part => part.subpaths)) {
			for (let seg of (sub.segs || sub)) {
				for (let p of [seg.a, seg.b, seg.c1, seg.c2]) {
					if (!p) {
						continue;
					}
					lo = Math.min(lo, p.x);
					hi = Math.max(hi, p.x);
					loY = Math.min(loY, p.y);
					hiY = Math.max(hiY, p.y);
				}
			}
		}
	}
	let span = Math.max(hi - lo, hiY - loY);
	return isFinite(span) && span > 0 ? span : 1;
}

/**
 * The edge to leave a vertex by, arriving along `edge`.
 *
 * Turning back the way we came and then taking the first edge clockwise
 * keeps the answer on the same hand of the walk. At a vertex where two rings
 * only touch, this is what sends the walk around each of them in turn
 * instead of cutting across from one to the other.
 */
function nextAround(v, edge) {
	let back = angleOf(edge.from.p.x - v.p.x, edge.from.p.y - v.p.y);
	let best = null;
	let bestTurn = Infinity;
	for (let candidate of v.out) {
		if (candidate.used) {
			continue;
		}
		let turn = back - candidate.dir;
		while (turn <= 0) {
			turn += Math.PI * 2;
		}
		while (turn > Math.PI * 2) {
			turn -= Math.PI * 2;
		}
		if (turn < bestTurn) {
			bestTurn = turn;
			best = candidate;
		}
	}
	return best;
}

/**
 * A walked chain as segments, with every curve put back.
 *
 * Consecutive edges off the same curve, covering a continuous stretch of its
 * parameter, become one cubic cut out of that curve -- so an arc comes back
 * as an arc. Its ends are then pinned to the welded vertices, which moves
 * them by less than the flattening tolerance and leaves no gap.
 */
function rebuild(chain, q) {
	// Start where one curve ends and the next begins, so a run is not split
	// across the seam
	let startAt = 0;
	for (let i = 0; i < chain.length; i++) {
		let prev = chain[(i - 1 + chain.length) % chain.length];
		if (!continues(prev, chain[i])) {
			startAt = i;
			break;
		}
	}
	let ordered = chain.slice(startAt).concat(chain.slice(0, startAt));
	let runs = [];
	for (let edge of ordered) {
		let run = runs[runs.length - 1];
		if (run && continues(run[run.length - 1], edge)) {
			run.push(edge);
		}
		else {
			runs.push([edge]);
		}
	}
	let out = [];
	for (let run of runs) {
		let first = run[0];
		let last = run[run.length - 1];
		let from = first.from.p;
		let to = last.to.p;
		if (!isCurve(first.seg)) {
			out.push(line(from, to));
			continue;
		}
		let ta = refineT(first.seg, from, first.ta);
		let tb = refineT(first.seg, to, last.tb);
		let piece = cubicOver(first.seg, ta, tb);
		out.push(piece.c1 ? cubic(from, piece.c1, piece.c2, to) : line(from, to));
	}
	return fuse(out, q);
}

/**
 * Straight runs back into single lines.
 *
 * Two rectangles sharing an edge leave the ends of that edge as vertices in
 * the middle of the answer's top and bottom, so the merged rectangle would
 * come out with six corners. Nothing downstream is wrong about that, but a
 * figure's path data should say what the shape is.
 */
function fuse(ring, tol) {
	let out = [];
	for (let seg of ring) {
		let prev = out[out.length - 1];
		if (prev && !prev.c1 && !seg.c1 && offLine(prev.a, seg.b, prev.b) <= tol) {
			out[out.length - 1] = line(prev.a, seg.b);
		}
		else {
			out.push(seg);
		}
	}
	// And across the seam, where the ring closes
	while (out.length > 3) {
		let first = out[0];
		let last = out[out.length - 1];
		if (first.c1 || last.c1 || offLine(last.a, first.b, first.a) > tol) {
			break;
		}
		out[0] = line(last.a, first.b);
		out.pop();
	}
	return out;
}

function continues(a, b) {
	return a && b && a.seg === b.seg && Math.abs(a.tb - b.ta) < 1e-9
		&& Math.sign(a.tb - a.ta) === Math.sign(b.tb - b.ta);
}
