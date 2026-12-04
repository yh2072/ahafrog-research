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
 * KaTeX rendering for finished AI chat / notebook messages.
 *
 * Streaming stays plain text (see aiPending); this runs only after
 * Markdown.toHTML() so half-written `$` delimiters never flash.
 *
 * KaTeX is loaded from resource://zotero/katex/ (vendored dist + fonts).
 */

const KATEX_SCRIPT = 'resource://zotero/katex/katex.js';
const KATEX_CSS = 'resource://zotero/katex/katex.min.css';

let _katex = null;

function _getKatex() {
	if (_katex) {
		return _katex;
	}
	let principal = Services.scriptSecurityManager.getSystemPrincipal();
	let sandbox = Cu.Sandbox(principal, {
		sandboxName: 'Ahafrog.AI.Math.katex',
		wantXrays: false
	});
	sandbox.console = console;
	sandbox.module = { exports: {} };
	sandbox.exports = sandbox.module.exports;
	Services.scriptloader.loadSubScript(KATEX_SCRIPT, sandbox);
	_katex = sandbox.katex || sandbox.module.exports || null;
	if (!_katex || typeof _katex.renderToString !== 'function') {
		throw new Error('KaTeX failed to load from ' + KATEX_SCRIPT);
	}
	return _katex;
}

function _ensureCSS(doc) {
	if (doc.getElementById('ai-katex-css')) {
		return;
	}
	let link = doc.createElementNS('http://www.w3.org/1999/xhtml', 'link');
	link.id = 'ai-katex-css';
	link.rel = 'stylesheet';
	link.href = KATEX_CSS;
	link.type = 'text/css';
	(doc.head || doc.documentElement).appendChild(link);
}

function _isSkippedTextNode(node) {
	let el = node.parentElement;
	while (el) {
		let tag = el.localName;
		if (tag === 'pre' || tag === 'code' || tag === 'script' || tag === 'style'
				|| el.classList?.contains('katex')) {
			return true;
		}
		el = el.parentElement;
	}
	return false;
}

/**
 * Split text into literal / math segments. Display `$$` wins over inline `$`.
 *
 * @param {String} text
 * @return {Array<{ type: 'text'|'math', value: string, display?: boolean }>}
 */
function _segmentMath(text) {
	let segments = [];
	let displayRe = /\$\$([\s\S]+?)\$\$/g;
	let cursor = 0;
	let match;
	let displaySpans = [];
	while ((match = displayRe.exec(text))) {
		displaySpans.push({
			start: match.index,
			end: match.index + match[0].length,
			tex: match[1].trim()
		});
	}

	function pushText(slice) {
		if (!slice) {
			return;
		}
		let inlineRe = /\$([^\$\n]+?)\$/g;
		let last = 0;
		let m;
		while ((m = inlineRe.exec(slice))) {
			if (m.index > last) {
				segments.push({ type: 'text', value: slice.slice(last, m.index) });
			}
			let tex = m[1].trim();
			if (tex) {
				segments.push({ type: 'math', value: tex, display: false });
			}
			else {
				segments.push({ type: 'text', value: m[0] });
			}
			last = m.index + m[0].length;
		}
		if (last < slice.length) {
			segments.push({ type: 'text', value: slice.slice(last) });
		}
	}

	for (let span of displaySpans) {
		pushText(text.slice(cursor, span.start));
		if (span.tex) {
			segments.push({ type: 'math', value: span.tex, display: true });
		}
		else {
			segments.push({ type: 'text', value: text.slice(span.start, span.end) });
		}
		cursor = span.end;
	}
	pushText(text.slice(cursor));
	return segments;
}

/**
 * Replace $$...$$ / $...$ in one text node. Returns whether the node was replaced.
 */
function _renderTextNode(doc, katex, node) {
	let text = node.nodeValue;
	if (!text || text.indexOf('$') === -1) {
		return false;
	}

	let segments = _segmentMath(text);
	if (!segments.some(s => s.type === 'math')) {
		return false;
	}

	let fragment = doc.createDocumentFragment();
	for (let segment of segments) {
		if (segment.type === 'text') {
			fragment.append(segment.value);
			continue;
		}
		try {
			let html = katex.renderToString(segment.value, {
				displayMode: !!segment.display,
				throwOnError: false,
				strict: 'ignore'
			});
			let wrap = doc.createElementNS('http://www.w3.org/1999/xhtml', 'span');
			wrap.className = segment.display ? 'ai-math ai-math-display' : 'ai-math ai-math-inline';
			wrap.innerHTML = html;
			fragment.append(wrap);
		}
		catch (e) {
			fragment.append(segment.display
				? `$$${segment.value}$$`
				: `$${segment.value}$`);
		}
	}
	node.replaceWith(fragment);
	return true;
}

/**
 * Render `$...$` / `$$...$$` inside an element. Skips pre/code. Failures keep source.
 *
 * @param {Element} root
 */
export function renderMathInElement(root) {
	if (!root) {
		return;
	}
	let doc = root.ownerDocument;
	_ensureCSS(doc);
	let katex;
	try {
		katex = _getKatex();
	}
	catch (e) {
		Zotero.logError(e);
		return;
	}

	let walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	let nodes = [];
	while (walker.nextNode()) {
		nodes.push(walker.currentNode);
	}
	for (let node of nodes) {
		if (!node.parentNode || _isSkippedTextNode(node)) {
			continue;
		}
		_renderTextNode(doc, katex, node);
	}
}
