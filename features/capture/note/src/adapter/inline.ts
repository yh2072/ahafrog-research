// Inline HTML <-> delta mapping. A delta is { insert, attributes? } in the
// engine's inline representation. Pure (DOM in, plain objects out), so it is
// Node-testable via linkedom.

export interface Delta {
	insert: string;
	attributes?: Record<string, any>;
}

// Tag -> attribute. Canonical output tags are strong/em/u/s/code/a; <b>/<i>/
// <strike>/<del> normalize onto them.
const TAG_ATTR: Record<string, string> = {
	STRONG: 'bold', B: 'bold',
	EM: 'italic', I: 'italic',
	U: 'underline',
	S: 'strike', STRIKE: 'strike', DEL: 'strike',
	CODE: 'code',
};

// Outermost -> innermost wrap order, so round-trips are canonical and stable.
const WRAP_ORDER = ['link', 'bold', 'italic', 'underline', 'strike', 'code'];

export function htmlToDelta(root: Node): Delta[] {
	let out: Delta[] = [];
	walk(root, {}, out);
	return out;
}

function walk(node: Node, attrs: Record<string, any>, out: Delta[]): void {
	for (let child of Array.from(node.childNodes)) {
		if (child.nodeType === 3 /* text */) {
			let text = child.nodeValue || '';
			if (text.length) {
				out.push(makeDelta(text, attrs));
			}
			continue;
		}
		if (child.nodeType !== 1 /* element */) {
			continue;
		}
		let el = child as Element;
		let tag = el.tagName.toUpperCase();
		// Inline math: <span class="math">$..$</span>, atomic. textContent holds
		// the $-delimited LaTeX; re-escaped on output so entities round-trip.
		if (tag === 'SPAN' && el.classList.contains('math')) {
			out.push({
				insert: el.textContent || '',
				attributes: Object.assign({}, attrs, { math: true }),
			});
			continue;
		}
		// Citation: an opaque, atomic run. Capture data-citation verbatim (it is
		// Zotero-owned URL-encoded JSON) and do not recurse or re-encode it.
		if (tag === 'SPAN' && el.classList.contains('citation') && el.hasAttribute('data-citation')) {
			out.push({
				insert: el.textContent || '',
				attributes: Object.assign({}, attrs, { citation: el.getAttribute('data-citation') }),
			});
			continue;
		}
		let next = Object.assign({}, attrs);
		// Annotation highlight/underline: opaque data-annotation (Zotero-owned)
		// plus its style class. Unlike a citation it wraps real content, so keep
		// it as an outer attribute and recurse to preserve nested marks.
		if (tag === 'SPAN' && el.hasAttribute('data-annotation')) {
			next.annotation = el.getAttribute('data-annotation');
			next.annotationClass = el.getAttribute('class') || '';
			walk(el, next, out);
			continue;
		}
		if (tag === 'A') {
			next.link = el.getAttribute('href') || '';
		}
		else if (TAG_ATTR[tag]) {
			next[TAG_ATTR[tag]] = true;
		}
		// Unknown inline tags contribute their text but no attribute.
		walk(el, next, out);
	}
}

function makeDelta(text: string, attrs: Record<string, any>): Delta {
	let keys = Object.keys(attrs);
	if (!keys.length) {
		return { insert: text };
	}
	return { insert: text, attributes: Object.assign({}, attrs) };
}

export function deltaToHtml(deltas: Delta[]): string {
	let out = '';
	let i = 0;
	while (i < deltas.length) {
		let attrs = deltas[i].attributes || {};
		// Coalesce a run of adjacent deltas sharing the same annotation into a
		// single span, so nested marks stay inside one highlight/underline.
		if (attrs.annotation != null) {
			let ann = attrs.annotation;
			let cls = attrs.annotationClass || '';
			let inner = '';
			while (i < deltas.length) {
				let a = deltas[i].attributes || {};
				if (a.annotation !== ann || (a.annotationClass || '') !== cls) {
					break;
				}
				inner += wrapMarks(escapeHtml(deltas[i].insert || ''), a);
				i++;
			}
			out += `<span class="${cls}" data-annotation="${ann}">${inner}</span>`;
			continue;
		}
		out += wrapMarks(escapeHtml(deltas[i].insert || ''), attrs);
		i++;
	}
	return out;
}

// Wrap inline marks (everything except the annotation span, handled above).
function wrapMarks(inner: string, attrs: Record<string, any>): string {
	// Inline math is its own span, exclusive of mark wraps.
	if (attrs.math) {
		return `<span class="math">${inner}</span>`;
	}
	// Citation is emitted verbatim as its own span, outside the mark wraps.
	if (attrs.citation != null) {
		return `<span class="citation" data-citation="${attrs.citation}">${inner}</span>`;
	}
	let s = inner;
	// Innermost first: iterate wrap order in reverse.
	for (let i = WRAP_ORDER.length - 1; i >= 0; i--) {
		let key = WRAP_ORDER[i];
		if (!attrs[key]) {
			continue;
		}
		s = wrapOne(key, attrs[key], s);
	}
	return s;
}

function wrapOne(key: string, value: any, s: string): string {
	switch (key) {
		case 'link':
			return `<a href="${escapeAttr(String(value))}">${s}</a>`;
		case 'bold':
			return `<strong>${s}</strong>`;
		case 'italic':
			return `<em>${s}</em>`;
		case 'underline':
			return `<u>${s}</u>`;
		case 'strike':
			return `<s>${s}</s>`;
		case 'code':
			return `<code>${s}</code>`;
		default:
			return s;
	}
}

function escapeHtml(s: string): string {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(s: string): string {
	return escapeHtml(s).replace(/"/g, '&quot;');
}
