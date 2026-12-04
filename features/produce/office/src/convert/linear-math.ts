/*
 * Linear equation text to Office Math (OMML) -- the way back from ommlToText()
 * in docx-import.ts, and what Insert > Equation types: E = mc^2,
 * x = (-b ± √(b^2 - 4ac))/(2a), ∑_(i=1)^n x_i, [a, b; c, d].
 *
 * A subset of Word's own linear format (UnicodeMath), read the same way:
 *  - x^2, x_i, x_i^2: a script takes a bracket's content, or a run of letters
 *    and digits (x_ij), or one item; the base is the item just before it
 *    (mc^2 is m times c squared)
 *  - a/b: the operands are the runs back to and on to the nearest operator,
 *    (a+b)/c drops the brackets that only grouped
 *  - √x, √(x+1), ∛x, √(n&x); ∑_a^b body, ∫_0^1 f(x)dx: the body runs to the
 *    next + - = and the like (or ▒, Word's own end mark)
 *  - sin x, log_2 x, lim_(x→0) f(x): the argument runs to a space or operator
 *  - x̂, x̅: an accent or bar, a combining mark after its base
 *  - (..), [..], {..}, ⟨..⟩: delimiters; a bracket with ; inside is a matrix
 *    (rows by ;, cells by ,); ; outside any bracket stacks lines
 *  - \alpha, \sum, \sqrt, \le ...: the symbol, as Word's math autocorrect
 *
 * Anything else is kept as text, so nothing typed is ever lost.
 */

// The relations Word draws space around. A space in the linear format is a
// separator, not content, so "E = mc^2" is stored as "E=mc²" -- Word puts the
// space back when it draws it. We store the equation as text, so we have to
// put it back ourselves on the way in, or a document loses the spacing it was
// typed with every time it goes out to .docx and comes home.
//
// Relations only, not + or -: a reader typing "a+b" should get "a+b" back.
const RELATIONS = '=\u2260\u2248\u2261\u2264\u2265<>\u2192\u2190\u2194\u221d\u2245\u2208\u2209\u2282\u2286';

/** An equation's linear text, spaced around its relations as Word draws it. */
export function spaceRelations(text: string): string {
	let out = '';
	for (let i = 0; i < text.length; i++) {
		let c = text[i];
		if (!RELATIONS.includes(c)) {
			out += c;
			continue;
		}
		// <= written as two characters stays together
		let last = out[out.length - 1];
		if (out.length && last != ' ' && !RELATIONS.includes(last)) {
			out += ' ';
		}
		out += c;
		let next = text[i + 1];
		if (next !== undefined && next != ' ' && !RELATIONS.includes(next)) {
			out += ' ';
		}
	}
	return out;
}

export const MATH_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

type Node =
	| { t: 'r'; text: string; plain?: boolean; op?: boolean }
	| { t: 'f'; num: Node[]; den: Node[] }
	| { t: 'scr'; e: Node[]; sub?: Node[]; sup?: Node[]; pre?: boolean }
	| { t: 'rad'; deg: Node[]; e: Node[] }
	| { t: 'nary'; chr: string; sub: Node[]; sup: Node[]; e: Node[] }
	| { t: 'd'; beg: string; end: string; e: Node[] }
	| { t: 'm'; rows: Node[][][] }
	| { t: 'func'; name: Node[]; e: Node[] }
	| { t: 'lim'; upper: boolean; e: Node[]; lim: Node[] }
	| { t: 'acc'; chr: string; e: Node[] }
	| { t: 'bar'; top: boolean; e: Node[] }
	| { t: 'eqArr'; rows: Node[][] };

const OPEN: Record<string, string> = { '(': ')', '[': ']', '{': '}', '⟨': '⟩', '⌊': '⌋', '⌈': '⌉' };
const NARY = new Set(Array.from('∑∏∐∫∬∭∮∯∰⋃⋂⋁⋀⨁⨂⨀'));
// Sums and products put their limits above and below; integrals beside
const BESIDE = new Set(Array.from('∫∬∭∮∯∰'));
const RADICAL: Record<string, string> = { '√': '', '∛': '3', '∜': '4' };
// An operator ends an operand: a/b takes the runs between them
const OPERATORS = new Set(Array.from('+-−±∓×·÷*=≠<>≤≥≪≫≈≅≡∼∝→←↔⇒⇐⇔↦∈∉∋⊂⊃⊆⊇∪∩∧∨¬∀∃,;:'));
// ...and these (not × or ·) end the body of a sum or integral
const BODY_END = new Set(Array.from('+-−±∓=≠<>≤≥≪≫≈≅≡∼∝→←↔⇒⇐⇔,;:▒'));
const FUNCS = [
	'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'coth', 'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
	'argmax', 'argmin', 'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'sup', 'inf',
	'det', 'dim', 'ker', 'gcd', 'lcm', 'deg', 'arg', 'Pr', 'mod',
];
// lim_(x→0) puts its subscript below, as limLow
const LIMITS = new Set(['lim', 'max', 'min', 'sup', 'inf', 'argmax', 'argmin']);
const ACCENT = /[̀-ͯ⃐-⃿]/;
const WORD = /[\p{L}\p{N}′″‴∞]/u;
const LETTER = /\p{L}/u;

const NAMES: Record<string, string> = {
	alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η',
	theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π',
	rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
	Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
	sum: '∑', prod: '∏', int: '∫', iint: '∬', iiint: '∭', oint: '∮', sqrt: '√', cbrt: '∛',
	infty: '∞', partial: '∂', nabla: '∇', pm: '±', mp: '∓', times: '×', cdot: '·', div: '÷',
	le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', propto: '∝',
	to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', Leftrightarrow: '⇔', mapsto: '↦',
	in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩', forall: '∀', exists: '∃',
	degree: '°', prime: '′', langle: '⟨', rangle: '⟩', hat: '̂', bar: '̅', dot: '̇', vec: '⃗', tilde: '̃',
};

interface Cursor { cs: string[]; i: number }

/** The m:oMath element for a linear equation */
export function linearToOmml(text: string) {
	return `<m:oMath xmlns:m="${MATH_NS}" xmlns:w="${WORD_NS}">${xmlOf(parseLinear(text))}</m:oMath>`;
}

export function parseLinear(text: string): Node[] {
	let cs = Array.from(text.replace(/\\([A-Za-z]+) ?/g, (all, name) => NAMES[name] ?? all));
	// ; outside any bracket stacks lines, as Word's equation array
	let lines = splitTop(cs, ';');
	if (lines.length > 1) {
		return [{ t: 'eqArr', rows: lines.map(line => sequence({ cs: line, i: 0 }, () => false)) }];
	}
	return sequence({ cs, i: 0 }, () => false);
}

/** Where the bracket opened at `at` closes, or -1 */
function closing(cs: string[], at: number) {
	let stack: string[] = [];
	for (let i = at; i < cs.length; i++) {
		if (OPEN[cs[i]]) {
			stack.push(OPEN[cs[i]]);
		}
		else if (cs[i] == stack[stack.length - 1]) {
			stack.pop();
			if (!stack.length) return i;
		}
	}
	return -1;
}

/** cs cut at each `sep` that sits in no bracket */
function splitTop(cs: string[], sep: string) {
	let parts: string[][] = [[]];
	for (let i = 0; i < cs.length; i++) {
		let close = OPEN[cs[i]] ? closing(cs, i) : -1;
		if (close >= 0) {
			parts[parts.length - 1].push(...cs.slice(i, close + 1));
			i = close;
		}
		else if (cs[i] == sep) {
			parts.push([]);
		}
		else {
			parts[parts.length - 1].push(cs[i]);
		}
	}
	return parts;
}

const parse = (cs: string[]) => sequence({ cs, i: 0 }, () => false);
const isOp = (n: Node) => n.t == 'r' && !!n.op;

/** (x) as an operand or script is just x: the brackets only grouped it */
function unwrap(nodes: Node[]) {
	let only = nodes.length == 1 ? nodes[0] : null;
	return only?.t == 'd' && only.beg == '(' && only.end == ')' ? only.e : nodes;
}

/** Items up to where `end` says, with a/b built as it goes */
function sequence(p: Cursor, end: (c: string, p: Cursor) => boolean): Node[] {
	let out: Node[] = [];
	while (p.i < p.cs.length) {
		let c = p.cs[p.i];
		if (end(c, p)) break;
		if (c == ' ' || c == ' ' || c == '▒') {
			p.i++;
			continue;
		}
		if (c == '/') {
			p.i++;
			let k = out.length;
			while (k > 0 && !isOp(out[k - 1])) k--;
			let num = unwrap(out.splice(k));
			while (p.cs[p.i] == ' ') p.i++;
			// 1/n ∑ x_i, 1/2 sin x: a sum or function after it is not part of it
			let den = unwrap(sequence(p, (c, p) => c == ' ' || c == '/' || OPERATORS.has(c) || NARY.has(c) || !!funcAt(p)));
			out.push({ t: 'f', num, den });
			continue;
		}
		out.push(item(p));
	}
	return out;
}

/** The function name starting at p.i, if one does */
function funcAt(p: Cursor) {
	if (p.i > 0 && LETTER.test(p.cs[p.i - 1])) return null;
	for (let name of FUNCS) {
		let after = p.cs[p.i + name.length];
		if (p.cs.slice(p.i, p.i + name.length).join('') == name && !(after && LETTER.test(after))) {
			return name;
		}
	}
	return null;
}

/** One item: a symbol, bracket, root, sum or function, with its accents and scripts */
function item(p: Cursor): Node {
	let c = p.cs[p.i];
	// _a^b X: scripts before their base
	if (c == '_' || c == '^') {
		let { sub, sup } = scripts(p);
		while (p.cs[p.i] == ' ') p.i++;
		let base = p.i < p.cs.length ? [item(p)] : [];
		return { t: 'scr', e: base, sub: sub || [], sup: sup || [], pre: true };
	}
	if (OPERATORS.has(c)) {
		p.i++;
		return { t: 'r', text: c, op: true };
	}
	if (NARY.has(c)) {
		p.i++;
		let { sub, sup } = scripts(p);
		let e = sequence(p, c => BODY_END.has(c));
		if (p.cs[p.i] == '▒') p.i++;
		return { t: 'nary', chr: c, sub: sub || [], sup: sup || [], e };
	}
	let name = funcAt(p);
	if (name) {
		p.i += name.length;
		let run: Node = { t: 'r', text: name, plain: true };
		let fName: Node[] = [run];
		if (LIMITS.has(name) && (p.cs[p.i] == '_' || p.cs[p.i] == '^')) {
			let upper = p.cs[p.i++] == '^';
			fName = [{ t: 'lim', upper, e: [run], lim: argument(p) }];
		}
		else {
			fName = [withScripts(p, fName)];
		}
		while (p.cs[p.i] == ' ') p.i++;
		let e = sequence(p, c => c == ' ' || OPERATORS.has(c));
		return e.length ? { t: 'func', name: fName, e } : fName[0];
	}
	let base: Node[];
	if (c in RADICAL) {
		p.i++;
		let deg: Node[] = RADICAL[c] ? [{ t: 'r', text: RADICAL[c] }] : [];
		let e: Node[];
		let close = p.cs[p.i] == '(' ? closing(p.cs, p.i) : -1;
		if (close >= 0) {
			let inner = p.cs.slice(p.i + 1, close);
			let parts = splitTop(inner, '&');
			p.i = close + 1;
			if (parts.length > 1 && !deg.length) {
				deg = parse(parts[0]);
				e = parse(inner.slice(parts[0].length + 1));
			}
			else {
				e = parse(inner);
			}
		}
		else {
			e = argument(p);
		}
		base = [{ t: 'rad', deg, e }];
	}
	else if (OPEN[c] && closing(p.cs, p.i) >= 0) {
		let close = closing(p.cs, p.i);
		let inner = p.cs.slice(p.i + 1, close);
		let end = p.cs[close];
		p.i = close + 1;
		let rows = splitTop(inner, ';');
		if (rows.length > 1) {
			base = [{ t: 'd', beg: c, end, e: [{ t: 'm', rows: rows.map(row => splitTop(row, ',').map(parse)) }] }];
		}
		else {
			base = [{ t: 'd', beg: c, end, e: parse(inner) }];
		}
	}
	else if (/\p{N}/u.test(c)) {
		// A number is one base: 10^5
		let start = p.i;
		while (p.i < p.cs.length && /[\p{N}.]/u.test(p.cs[p.i])) p.i++;
		base = [{ t: 'r', text: p.cs.slice(start, p.i).join('') }];
	}
	else {
		p.i++;
		base = [{ t: 'r', text: c }];
	}
	while (p.i < p.cs.length && ACCENT.test(p.cs[p.i])) {
		let mark = p.cs[p.i++];
		let e = unwrap(base);
		base = [mark == '̅' || mark == '̲' ? { t: 'bar', top: mark == '̅', e } : { t: 'acc', chr: mark, e }];
	}
	return withScripts(p, base);
}

function scripts(p: Cursor) {
	let sub: Node[] | undefined;
	let sup: Node[] | undefined;
	for (;;) {
		let c = p.cs[p.i];
		if (c == '_' && !sub) {
			p.i++;
			sub = argument(p);
		}
		else if (c == '^' && !sup) {
			p.i++;
			sup = argument(p);
		}
		else {
			return { sub, sup };
		}
	}
}

function withScripts(p: Cursor, base: Node[]): Node {
	let { sub, sup } = scripts(p);
	if (!sub && !sup) {
		return base.length == 1 ? base[0] : { t: 'd', beg: '', end: '', e: base };
	}
	return { t: 'scr', e: unwrap(base), sub, sup };
}

/** What a script or root takes: (..)'s content, a run like ij or 12, -1, or one item */
function argument(p: Cursor): Node[] {
	let c = p.cs[p.i];
	if (c === undefined || c == ' ') return [];
	if (c == '(') {
		let close = closing(p.cs, p.i);
		if (close >= 0) {
			let inner = p.cs.slice(p.i + 1, close);
			p.i = close + 1;
			return parse(inner);
		}
	}
	let start = p.i;
	if (c == '-' || c == '−' || c == '+') p.i++;
	while (p.i < p.cs.length && WORD.test(p.cs[p.i])) p.i++;
	if (p.i > start && WORD.test(p.cs[p.i - 1])) {
		return [{ t: 'r', text: p.cs.slice(start, p.i).join('') }];
	}
	p.i = start;
	return [item(p)];
}

// -- OMML --

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const val = (name: string, v: string) => `<m:${name} m:val="${esc(v)}"/>`;
const wrap = (name: string, nodes: Node[]) => `<m:${name}>${xmlOf(nodes)}</m:${name}>`;

function run(text: string, plain?: boolean) {
	let props = plain ? '<m:rPr><m:sty m:val="p"/></m:rPr>' : '';
	return `<m:r>${props}<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t xml:space="preserve">${esc(text)}</m:t></m:r>`;
}

export function xmlOf(nodes: Node[]): string {
	let out = '';
	let text = '';
	// Neighbouring symbols are one run, as Word writes them
	let flush = () => {
		if (text) out += run(text);
		text = '';
	};
	for (let n of nodes) {
		if (n.t == 'r' && !n.plain) {
			text += n.text;
			continue;
		}
		flush();
		out += nodeXml(n);
	}
	flush();
	return out;
}

function nodeXml(n: Node): string {
	switch (n.t) {
		case 'r':
			return run(n.text, n.plain);
		case 'f':
			return `<m:f>${wrap('num', n.num)}${wrap('den', n.den)}</m:f>`;
		case 'scr':
			if (n.pre) {
				return `<m:sPre>${wrap('sub', n.sub || [])}${wrap('sup', n.sup || [])}${wrap('e', n.e)}</m:sPre>`;
			}
			if (n.sub && n.sup) {
				return `<m:sSubSup>${wrap('e', n.e)}${wrap('sub', n.sub)}${wrap('sup', n.sup)}</m:sSubSup>`;
			}
			return n.sub
				? `<m:sSub>${wrap('e', n.e)}${wrap('sub', n.sub)}</m:sSub>`
				: `<m:sSup>${wrap('e', n.e)}${wrap('sup', n.sup!)}</m:sSup>`;
		case 'rad':
			return n.deg.length
				? `<m:rad>${wrap('deg', n.deg)}${wrap('e', n.e)}</m:rad>`
				: `<m:rad><m:radPr>${val('degHide', '1')}</m:radPr><m:deg/>${wrap('e', n.e)}</m:rad>`;
		case 'nary': {
			let props = val('chr', n.chr) + val('limLoc', BESIDE.has(n.chr) ? 'subSup' : 'undOvr')
				+ (n.sub.length ? '' : val('subHide', '1')) + (n.sup.length ? '' : val('supHide', '1'));
			return `<m:nary><m:naryPr>${props}</m:naryPr>${wrap('sub', n.sub)}${wrap('sup', n.sup)}${wrap('e', n.e)}</m:nary>`;
		}
		case 'd': {
			let props = n.beg == '(' && n.end == ')' ? '' : `<m:dPr>${val('begChr', n.beg)}${val('endChr', n.end)}</m:dPr>`;
			return `<m:d>${props}${wrap('e', n.e)}</m:d>`;
		}
		case 'm': {
			let cols = Math.max(1, ...n.rows.map(r => r.length));
			let props = `<m:mPr><m:mcs><m:mc><m:mcPr>${val('count', String(cols))}${val('mcJc', 'center')}</m:mcPr></m:mc></m:mcs></m:mPr>`;
			// Short rows are padded: Word wants every row as wide
			let rows = n.rows.map(r => '<m:mr>' + Array.from({ length: cols }, (_, k) => wrap('e', r[k] || [])).join('') + '</m:mr>');
			return `<m:m>${props}${rows.join('')}</m:m>`;
		}
		case 'func':
			return `<m:func>${wrap('fName', n.name)}${wrap('e', n.e)}</m:func>`;
		case 'lim':
			return n.upper
				? `<m:limUpp>${wrap('e', n.e)}${wrap('lim', n.lim)}</m:limUpp>`
				: `<m:limLow>${wrap('e', n.e)}${wrap('lim', n.lim)}</m:limLow>`;
		case 'acc':
			return `<m:acc><m:accPr>${val('chr', n.chr)}</m:accPr>${wrap('e', n.e)}</m:acc>`;
		case 'bar':
			return `<m:bar><m:barPr>${val('pos', n.top ? 'top' : 'bot')}</m:barPr>${wrap('e', n.e)}</m:bar>`;
		case 'eqArr':
			return `<m:eqArr>${n.rows.map(r => wrap('e', r)).join('')}</m:eqArr>`;
	}
}
