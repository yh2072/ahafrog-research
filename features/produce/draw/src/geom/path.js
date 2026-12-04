// A shape as segments, and segments as points.
//
// Boolean operations need two things that are at odds: straight edges, to
// find where shapes cross and which side of a line is inside; and curves, to
// come back out again. A Venn diagram whose lens is 200 line segments is not
// a figure anyone would put in a paper.
//
// So a shape becomes a list of segments -- a line, or a cubic Bézier -- and
// each segment flattens into edges that remember where they came from: which
// segment, and which slice of its parameter. The clipper works on the edges;
// the result is cut back out of the original curves at those parameters.
//
// Nothing here touches the DOM beyond reading attributes, so it runs in node.

const TAU = Math.PI * 2;
// A quarter circle's control arm: 4/3 * tan(pi/8)
const KAPPA = 0.5522847498307933;

export function pt(x, y) {
	return { x, y };
}

/** A straight segment from a to b. */
export function line(a, b) {
	return { a, b, c1: null, c2: null };
}

/** A cubic from a to b, pulled by c1 and c2. */
export function cubic(a, c1, c2, b) {
	return { a, b, c1, c2 };
}

export function isCurve(seg) {
	return !!seg.c1;
}

// -- the matrix a transform attribute makes ------------------------------

export const IDENTITY = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

export function apply(m, p) {
	return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f };
}

export function multiply(m, n) {
	return {
		a: m.a * n.a + m.c * n.b,
		b: m.b * n.a + m.d * n.b,
		c: m.a * n.c + m.c * n.d,
		d: m.b * n.c + m.d * n.d,
		e: m.a * n.e + m.c * n.f + m.e,
		f: m.b * n.e + m.d * n.f + m.f,
	};
}

/** How much the matrix stretches, at most -- the flattening tolerance divides by it. */
export function matrixScale(m) {
	return Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d), 1e-9);
}

export function transformSegments(subpaths, m) {
	if (!m || (m.a == 1 && m.b == 0 && m.c == 0 && m.d == 1 && m.e == 0 && m.f == 0)) {
		return subpaths;
	}
	return subpaths.map(sub => sub.map(seg => ({
		a: apply(m, seg.a),
		b: apply(m, seg.b),
		c1: seg.c1 ? apply(m, seg.c1) : null,
		c2: seg.c2 ? apply(m, seg.c2) : null,
	})));
}

// -- cubics --------------------------------------------------------------

export function evalCubic(seg, t) {
	if (!seg.c1) {
		return { x: seg.a.x + (seg.b.x - seg.a.x) * t, y: seg.a.y + (seg.b.y - seg.a.y) * t };
	}
	let u = 1 - t;
	let w0 = u * u * u;
	let w1 = 3 * u * u * t;
	let w2 = 3 * u * t * t;
	let w3 = t * t * t;
	return {
		x: w0 * seg.a.x + w1 * seg.c1.x + w2 * seg.c2.x + w3 * seg.b.x,
		y: w0 * seg.a.y + w1 * seg.c1.y + w2 * seg.c2.y + w3 * seg.b.y,
	};
}

function mid(p, q, t) {
	return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
}

/** de Casteljau: the cubic split in two at t. */
export function splitCubic(seg, t) {
	let p01 = mid(seg.a, seg.c1, t);
	let p12 = mid(seg.c1, seg.c2, t);
	let p23 = mid(seg.c2, seg.b, t);
	let p012 = mid(p01, p12, t);
	let p123 = mid(p12, p23, t);
	let p = mid(p012, p123, t);
	return [cubic(seg.a, p01, p012, p), cubic(p, p123, p23, seg.b)];
}

/** The piece of a cubic between t0 and t1, exactly -- not a re-fit. */
export function cubicOver(seg, t0, t1) {
	if (t1 < t0) {
		let flipped = cubicOver(seg, t1, t0);
		return cubic(flipped.b, flipped.c2, flipped.c1, flipped.a);
	}
	if (!seg.c1) {
		return line(evalCubic(seg, t0), evalCubic(seg, t1));
	}
	let right = t0 > 1e-12 ? splitCubic(seg, t0)[1] : seg;
	if (t1 > 1 - 1e-12) {
		return right;
	}
	let u = t0 > 1e-12 ? (t1 - t0) / (1 - t0) : t1;
	return splitCubic(right, Math.min(1, Math.max(0, u)))[0];
}

/**
 * The parameter on `seg` closest to `target`, refined from a first guess.
 *
 * Splitting a flattened edge gives t to within the flattening tolerance,
 * which would leave a visible-at-high-zoom kink where a curve piece meets
 * the line it was cut by. Three Newton steps take it to machine precision.
 */
export function refineT(seg, target, guess) {
	if (!seg.c1) {
		return guess;
	}
	let t = Math.min(1, Math.max(0, guess));
	for (let i = 0; i < 6; i++) {
		let p = evalCubic(seg, t);
		let d = derivative(seg, t);
		let dd = secondDerivative(seg, t);
		let dx = p.x - target.x;
		let dy = p.y - target.y;
		// Minimising |p(t) - target|^2: f' = 2(p-target)·p', f'' = 2(p'·p' + (p-target)·p'')
		let f1 = dx * d.x + dy * d.y;
		let f2 = d.x * d.x + d.y * d.y + dx * dd.x + dy * dd.y;
		if (Math.abs(f2) < 1e-18) {
			break;
		}
		let next = t - f1 / f2;
		if (!isFinite(next)) {
			break;
		}
		next = Math.min(1, Math.max(0, next));
		if (Math.abs(next - t) < 1e-12) {
			t = next;
			break;
		}
		t = next;
	}
	return t;
}

function derivative(seg, t) {
	let u = 1 - t;
	return {
		x: 3 * (u * u * (seg.c1.x - seg.a.x) + 2 * u * t * (seg.c2.x - seg.c1.x) + t * t * (seg.b.x - seg.c2.x)),
		y: 3 * (u * u * (seg.c1.y - seg.a.y) + 2 * u * t * (seg.c2.y - seg.c1.y) + t * t * (seg.b.y - seg.c2.y)),
	};
}

function secondDerivative(seg, t) {
	let u = 1 - t;
	return {
		x: 6 * (u * (seg.c2.x - 2 * seg.c1.x + seg.a.x) + t * (seg.b.x - 2 * seg.c2.x + seg.c1.x)),
		y: 6 * (u * (seg.c2.y - 2 * seg.c1.y + seg.a.y) + t * (seg.b.y - 2 * seg.c2.y + seg.c1.y)),
	};
}

/** How far the control points stray from the chord. */
function bow(seg) {
	let dx = seg.b.x - seg.a.x;
	let dy = seg.b.y - seg.a.y;
	let len = Math.hypot(dx, dy);
	if (len < 1e-12) {
		return Math.max(Math.hypot(seg.c1.x - seg.a.x, seg.c1.y - seg.a.y),
			Math.hypot(seg.c2.x - seg.a.x, seg.c2.y - seg.a.y));
	}
	let off = (p) => Math.abs((p.x - seg.a.x) * dy - (p.y - seg.a.y) * dx) / len;
	return Math.max(off(seg.c1), off(seg.c2));
}

/**
 * A segment as edges straight enough to stand in for it.
 *
 * @param {Object} seg
 * @param {Number} tol how far an edge may sit from the curve, in user units
 * @param {Array} out edges pushed here: { a, b, seg, t0, t1 }
 */
export function flattenSegment(seg, tol, out) {
	if (!seg.c1) {
		out.push({ a: seg.a, b: seg.b, seg, t0: 0, t1: 1 });
		return;
	}
	subdivide(seg, seg, 0, 1, tol, 0, out);
}

function subdivide(piece, seg, t0, t1, tol, depth, out) {
	if (depth >= 20 || bow(piece) <= tol) {
		out.push({ a: piece.a, b: piece.b, seg, t0, t1 });
		return;
	}
	let [left, right] = splitCubic(piece, 0.5);
	let tm = (t0 + t1) / 2;
	subdivide(left, seg, t0, tm, tol, depth + 1, out);
	subdivide(right, seg, tm, t1, tol, depth + 1, out);
}

// -- path data -----------------------------------------------------------

function scanner(d) {
	let s = String(d == null ? '' : d);
	let i = 0;
	let skip = () => {
		while (i < s.length && (s[i] == ' ' || s[i] == ',' || s[i] == '\n' || s[i] == '\r' || s[i] == '\t')) {
			i++;
		}
	};
	let digits = () => {
		while (i < s.length && s[i] >= '0' && s[i] <= '9') {
			i++;
		}
	};
	let num = () => {
		skip();
		let start = i;
		if (s[i] == '+' || s[i] == '-') {
			i++;
		}
		digits();
		if (s[i] == '.') {
			i++;
			digits();
		}
		if (s[i] == 'e' || s[i] == 'E') {
			i++;
			if (s[i] == '+' || s[i] == '-') {
				i++;
			}
			digits();
		}
		return i == start ? NaN : Number(s.slice(start, i));
	};
	// "a5 5 0 1150 50" is legal: the two flags are single digits that need no
	// separator, so they cannot be read as ordinary numbers
	let flag = () => {
		skip();
		if (s[i] == '0' || s[i] == '1') {
			let v = s[i] == '1';
			i++;
			return v;
		}
		return num() != 0;
	};
	let letter = () => {
		skip();
		if (i < s.length && /[A-Za-z]/.test(s[i])) {
			return s[i++];
		}
		return null;
	};
	let more = () => {
		skip();
		return i < s.length && !/[A-Za-z]/.test(s[i]);
	};
	return { num, flag, letter, more };
}

/**
 * Path data as closed and open subpaths of segments.
 *
 * @param {String} d
 * @return {Array} subpaths; each is { segs, closed }
 */
export function parsePath(d) {
	let sc = scanner(d);
	let subpaths = [];
	let segs = null;
	let closed = false;
	let cur = pt(0, 0);
	let start = pt(0, 0);
	// The reflected control point S and T need
	let lastC2 = null;
	let lastQ = null;
	let cmd = null;

	let finish = () => {
		if (segs && segs.length) {
			subpaths.push({ segs, closed });
		}
		segs = null;
	};
	let push = (seg) => {
		if (!segs) {
			segs = [];
		}
		if (Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y) > 1e-12 || seg.c1) {
			segs.push(seg);
		}
	};

	for (;;) {
		let next = sc.letter();
		if (next) {
			cmd = next;
		}
		else if (!sc.more()) {
			break;
		}
		else if (!cmd) {
			break;
		}
		else if (cmd == 'M') {
			cmd = 'L';
		}
		else if (cmd == 'm') {
			cmd = 'l';
		}
		let rel = cmd >= 'a' && cmd <= 'z';
		let up = cmd.toUpperCase();
		let ox = rel ? cur.x : 0;
		let oy = rel ? cur.y : 0;

		if (up == 'Z') {
			if (segs && segs.length) {
				if (Math.hypot(start.x - cur.x, start.y - cur.y) > 1e-12) {
					push(line(cur, start));
				}
				closed = true;
				finish();
			}
			cur = pt(start.x, start.y);
			lastC2 = lastQ = null;
			continue;
		}
		if (up == 'M') {
			finish();
			closed = false;
			cur = pt(sc.num() + ox, sc.num() + oy);
			start = pt(cur.x, cur.y);
			lastC2 = lastQ = null;
			continue;
		}
		if (up == 'L' || up == 'H' || up == 'V') {
			let to;
			if (up == 'L') {
				to = pt(sc.num() + ox, sc.num() + oy);
			}
			else if (up == 'H') {
				to = pt(sc.num() + ox, cur.y);
			}
			else {
				to = pt(cur.x, sc.num() + oy);
			}
			push(line(cur, to));
			cur = to;
			lastC2 = lastQ = null;
			continue;
		}
		if (up == 'C' || up == 'S') {
			let c1 = up == 'C' ? pt(sc.num() + ox, sc.num() + oy)
				: lastC2 ? pt(2 * cur.x - lastC2.x, 2 * cur.y - lastC2.y) : pt(cur.x, cur.y);
			let c2 = pt(sc.num() + ox, sc.num() + oy);
			let to = pt(sc.num() + ox, sc.num() + oy);
			push(cubic(cur, c1, c2, to));
			cur = to;
			lastC2 = c2;
			lastQ = null;
			continue;
		}
		if (up == 'Q' || up == 'T') {
			let q = up == 'Q' ? pt(sc.num() + ox, sc.num() + oy)
				: lastQ ? pt(2 * cur.x - lastQ.x, 2 * cur.y - lastQ.y) : pt(cur.x, cur.y);
			let to = pt(sc.num() + ox, sc.num() + oy);
			// A quadratic is the cubic whose arms are two thirds of the way out
			push(cubic(cur,
				pt(cur.x + 2 / 3 * (q.x - cur.x), cur.y + 2 / 3 * (q.y - cur.y)),
				pt(to.x + 2 / 3 * (q.x - to.x), to.y + 2 / 3 * (q.y - to.y)), to));
			cur = to;
			lastQ = q;
			lastC2 = null;
			continue;
		}
		if (up == 'A') {
			let rx = sc.num();
			let ry = sc.num();
			let rot = sc.num();
			let large = sc.flag();
			let sweep = sc.flag();
			let to = pt(sc.num() + ox, sc.num() + oy);
			for (let seg of arcToCubics(cur, rx, ry, rot, large, sweep, to)) {
				push(seg);
			}
			cur = to;
			lastC2 = lastQ = null;
			continue;
		}
		// An unknown letter: nothing sane to do but stop
		break;
	}
	finish();
	return subpaths;
}

/**
 * An endpoint arc as cubics, by the note in the SVG spec: to the centre
 * parametrisation, then a cubic per quarter turn or less.
 */
export function arcToCubics(from, rx, ry, rotDeg, large, sweep, to) {
	rx = Math.abs(rx);
	ry = Math.abs(ry);
	if (!rx || !ry || (from.x == to.x && from.y == to.y)) {
		return rx && ry ? [] : [line(from, to)];
	}
	let phi = rotDeg * Math.PI / 180;
	let cos = Math.cos(phi);
	let sin = Math.sin(phi);
	let dx2 = (from.x - to.x) / 2;
	let dy2 = (from.y - to.y) / 2;
	let x1 = cos * dx2 + sin * dy2;
	let y1 = -sin * dx2 + cos * dy2;
	// Radii too small for the chord are scaled up until they just fit
	let lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
	if (lambda > 1) {
		let k = Math.sqrt(lambda);
		rx *= k;
		ry *= k;
	}
	let sign = large == sweep ? -1 : 1;
	let num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
	let den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
	let co = sign * Math.sqrt(Math.max(0, num / den));
	let cx1 = co * (rx * y1) / ry;
	let cy1 = co * -(ry * x1) / rx;
	let cx = cos * cx1 - sin * cy1 + (from.x + to.x) / 2;
	let cy = sin * cx1 + cos * cy1 + (from.y + to.y) / 2;
	let angle = (ux, uy, vx, vy) => {
		let dot = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
		let a = Math.acos(Math.min(1, Math.max(-1, dot)));
		return ux * vy - uy * vx < 0 ? -a : a;
	};
	let theta = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
	let delta = angle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
	if (!sweep && delta > 0) {
		delta -= TAU;
	}
	else if (sweep && delta < 0) {
		delta += TAU;
	}
	let pieces = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2)));
	let step = delta / pieces;
	let k = 4 / 3 * Math.tan(step / 4);
	let out = [];
	let at = (t) => {
		let c = Math.cos(t);
		let s = Math.sin(t);
		return {
			p: pt(cx + rx * cos * c - ry * sin * s, cy + rx * sin * c + ry * cos * s),
			d: pt(-rx * cos * Math.sin(t) - ry * sin * Math.cos(t), -rx * sin * Math.sin(t) + ry * cos * Math.cos(t)),
		};
	};
	for (let i = 0; i < pieces; i++) {
		let t0 = theta + i * step;
		let t1 = t0 + step;
		let p0 = at(t0);
		let p1 = at(t1);
		out.push(cubic(p0.p,
			pt(p0.p.x + k * p0.d.x, p0.p.y + k * p0.d.y),
			pt(p1.p.x - k * p1.d.x, p1.p.y - k * p1.d.y), p1.p));
	}
	return out;
}

// -- shapes --------------------------------------------------------------

function ellipseSubpath(cx, cy, rx, ry) {
	let ax = rx * KAPPA;
	let ay = ry * KAPPA;
	let right = pt(cx + rx, cy);
	let bottom = pt(cx, cy + ry);
	let left = pt(cx - rx, cy);
	let top = pt(cx, cy - ry);
	return [
		cubic(right, pt(right.x, cy + ay), pt(cx + ax, bottom.y), bottom),
		cubic(bottom, pt(cx - ax, bottom.y), pt(left.x, cy + ay), left),
		cubic(left, pt(left.x, cy - ay), pt(cx - ax, top.y), top),
		cubic(top, pt(cx + ax, top.y), pt(right.x, cy - ay), right),
	];
}

function roundedRect(x, y, w, h, rx, ry) {
	rx = Math.min(rx, w / 2);
	ry = Math.min(ry, h / 2);
	if (rx <= 0 || ry <= 0) {
		return [
			line(pt(x, y), pt(x + w, y)),
			line(pt(x + w, y), pt(x + w, y + h)),
			line(pt(x + w, y + h), pt(x, y + h)),
			line(pt(x, y + h), pt(x, y)),
		];
	}
	let ax = rx * KAPPA;
	let ay = ry * KAPPA;
	let x1 = x + rx;
	let x2 = x + w - rx;
	let y1 = y + ry;
	let y2 = y + h - ry;
	return [
		line(pt(x1, y), pt(x2, y)),
		cubic(pt(x2, y), pt(x2 + ax, y), pt(x + w, y1 - ay), pt(x + w, y1)),
		line(pt(x + w, y1), pt(x + w, y2)),
		cubic(pt(x + w, y2), pt(x + w, y2 + ay), pt(x2 + ax, y + h), pt(x2, y + h)),
		line(pt(x2, y + h), pt(x1, y + h)),
		cubic(pt(x1, y + h), pt(x1 - ax, y + h), pt(x, y2 + ay), pt(x, y2)),
		line(pt(x, y2), pt(x, y1)),
		cubic(pt(x, y1), pt(x, y1 - ay), pt(x1 - ax, y), pt(x1, y)),
	];
}

function points(value) {
	let nums = String(value || '').trim().split(/[\s,]+/).map(Number).filter(v => !isNaN(v));
	let out = [];
	for (let i = 0; i + 1 < nums.length; i += 2) {
		out.push(pt(nums[i], nums[i + 1]));
	}
	return out;
}

function chain(list, close) {
	let segs = [];
	for (let i = 0; i + 1 < list.length; i++) {
		segs.push(line(list[i], list[i + 1]));
	}
	if (close && list.length > 2) {
		segs.push(line(list[list.length - 1], list[0]));
	}
	return segs.length ? [{ segs, closed: !!close }] : [];
}

/**
 * Any shape SVG can fill, as subpaths. Reads attributes only -- give it
 * anything with getAttribute, which in a test is a plain object wrapper.
 *
 * @param {String} tag the element's local name
 * @param {Function} attr (name) -> string|null
 * @return {Array} subpaths
 */
export function shapeSubpaths(tag, attr) {
	let n = name => Number(attr(name) || 0);
	switch (tag) {
		case 'rect': {
			let w = n('width');
			let h = n('height');
			if (w <= 0 || h <= 0) {
				return [];
			}
			let rx = attr('rx') != null ? n('rx') : (attr('ry') != null ? n('ry') : 0);
			let ry = attr('ry') != null ? n('ry') : rx;
			return [{ segs: roundedRect(n('x'), n('y'), w, h, rx, ry), closed: true }];
		}
		case 'circle': {
			let r = n('r');
			return r > 0 ? [{ segs: ellipseSubpath(n('cx'), n('cy'), r, r), closed: true }] : [];
		}
		case 'ellipse': {
			let rx = n('rx');
			let ry = n('ry');
			return rx > 0 && ry > 0 ? [{ segs: ellipseSubpath(n('cx'), n('cy'), rx, ry), closed: true }] : [];
		}
		case 'line':
			return chain([pt(n('x1'), n('y1')), pt(n('x2'), n('y2'))], false);
		case 'polyline':
			return chain(points(attr('points')), false);
		case 'polygon':
			return chain(points(attr('points')), true);
		case 'path':
			return parsePath(attr('d'));
		default:
			return [];
	}
}

// -- out again -----------------------------------------------------------

export function round(v, places = 3) {
	let k = Math.pow(10, places);
	let r = Math.round(v * k) / k;
	return Object.is(r, -0) ? 0 : r;
}

/**
 * Closed rings of segments as path data.
 *
 * @param {Array} rings each an array of segments, end meeting start
 * @param {Number} places decimals to keep
 */
export function toPathData(rings, places = 3) {
	let out = [];
	for (let ring of rings) {
		if (!ring.length) {
			continue;
		}
		let r = v => round(v, places);
		let d = [`M ${r(ring[0].a.x)} ${r(ring[0].a.y)}`];
		for (let i = 0; i < ring.length; i++) {
			let seg = ring[i];
			let last = i == ring.length - 1;
			if (seg.c1) {
				d.push(`C ${r(seg.c1.x)} ${r(seg.c1.y)} ${r(seg.c2.x)} ${r(seg.c2.y)} ${r(seg.b.x)} ${r(seg.b.y)}`);
			}
			else if (!last) {
				d.push(`L ${r(seg.b.x)} ${r(seg.b.y)}`);
			}
		}
		d.push('Z');
		out.push(d.join(' '));
	}
	return out.join(' ');
}

// Three-point Gauss-Legendre is exact for the degree-5 integrand a cubic
// makes, so this is a closed form rather than an approximation
const GAUSS = [
	[0.5 - 0.5 * Math.sqrt(3 / 5), 5 / 18],
	[0.5, 8 / 18],
	[0.5 + 0.5 * Math.sqrt(3 / 5), 5 / 18],
];

/**
 * The area a closed ring encloses, signed: positive one way round, negative
 * the other, by Green's theorem over x dy - y dx.
 */
export function ringArea(ring) {
	let sum = 0;
	for (let seg of ring) {
		if (!seg.c1) {
			sum += (seg.a.x * seg.b.y - seg.b.x * seg.a.y) / 2;
			continue;
		}
		for (let [t, w] of GAUSS) {
			let p = evalCubic(seg, t);
			let d = derivative(seg, t);
			sum += w * (p.x * d.y - p.y * d.x) / 2;
		}
	}
	return sum;
}

/** How far p sits off the line through a and b. */
export function offLine(a, b, p) {
	let dx = b.x - a.x;
	let dy = b.y - a.y;
	let len = Math.hypot(dx, dy);
	if (len < 1e-12) {
		return Math.hypot(p.x - a.x, p.y - a.y);
	}
	return Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / len;
}
