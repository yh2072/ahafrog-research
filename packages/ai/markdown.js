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
 * Just enough Markdown to render what a language model writes.
 *
 * Zotero converts notes to Markdown on export, but has nothing going the other
 * way outside the note editor, where the parser is a ProseMirror plugin and not
 * reachable from here. Models answer in Markdown, and notes are stored as HTML,
 * so something has to bridge them.
 *
 * This is deliberately not a Markdown implementation. It covers headings,
 * emphasis, code, lists, blockquotes, links and paragraphs -- what these prompts
 * actually produce, GFM tables and task items, and lists nested by indenting
 * -- and leaves footnotes, reference links and setext headings alone.
 * Anything unrecognized survives as text rather
 * than being mangled, so the worst case for an unsupported construct is that it
 * reads as literal Markdown.
 *
 * Everything is escaped before any markup is inserted. Model output is
 * untrusted: it is derived from document text, which can contain anything,
 * including HTML that would otherwise end up live in a note.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.Markdown = new function () {
	// The note's own title occupies h1, so a model's headings start below it
	const MAX_HEADING_LEVEL = 6;

	/**
	 * @param {String} markdown
	 * @param {Object} [options]
	 * @param {Boolean} [options.shiftHeadings=true] - false keeps "#" as h1:
	 *     for a Markdown file that is a note in its own right (a project's
	 *     notes/ folder), whose first heading is the note's title
	 * @return {String} HTML suitable for Zotero.Item#setNote()
	 */
	this.toHTML = function (markdown, { shiftHeadings = true } = {}) {
		let lines = (markdown || '').replace(/\r\n?/g, '\n').split('\n');
		let html = [];
		// Open lists, innermost last, each with its last <li> still open so a
		// more indented item can nest inside it
		let lists = [];
		let paragraph = [];
		let inCodeBlock = false;
		let codeLines = [];

		function flushParagraph() {
			if (paragraph.length) {
				let inline = _inline(paragraph.join(' '));
				// An image with its caption after it is a figure. Left in one
				// paragraph, the block editor reads the paragraph as text and
				// the image is gone: it takes an image alone in a <p>, or a
				// <figure>, and nothing in between
				let figure = inline.match(/^(<img\b[^>]*\/>)\s*(\S[\s\S]*)$/);
				html.push(figure && !figure[2].includes('<img')
					? _figureHTML(figure[1], figure[2])
					: `<p>${inline}</p>`);
				paragraph = [];
			}
		}

		// Onto the last line, so a flat list still reads <li>a</li> line by line
		function closeItem() {
			html[html.length - 1] += '</li>';
		}

		function closeInnermost() {
			closeItem();
			html.push(`</${lists.pop().type}>`);
		}

		function closeList() {
			while (lists.length) {
				closeInnermost();
			}
		}

		/**
		 * One list item, at the depth its indent says. Indented under the
		 * item above, it nests inside it: an agent's outline -- a claim, then
		 * its evidence indented under it -- was flattened into one list of
		 * equals, which reads as a different argument.
		 *
		 * start: the number the model wrote on the first item. A numbered
		 * section with a paragraph under each heading closes and reopens the
		 * list every time, and without it every section read "1."
		 */
		function openItem(type, indent, content, start = 1) {
			while (lists.length && indent < lists[lists.length - 1].indent) {
				closeInnermost();
			}
			let top = lists[lists.length - 1];
			if (top && indent <= top.indent && top.type != type) {
				closeInnermost();
				top = lists[lists.length - 1];
			}
			if (top && indent <= top.indent) {
				closeItem();
			}
			else {
				html.push(type == 'ol' && start > 1 ? `<ol start="${start}">` : `<${type}>`);
				lists.push({ type, indent });
			}
			html.push(`<li>${content}`);
		}

		let indentOf = text => text.replace(/\t/g, '    ').length;

		let skip = 0;
		for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
			let line = lines[lineIndex];
			if (skip) {
				skip--;
				continue;
			}
			let fence = line.match(/^\s*```/);
			if (fence) {
				if (inCodeBlock) {
					html.push(`<pre>${_escape(codeLines.join('\n'))}</pre>`);
					codeLines = [];
					inCodeBlock = false;
				}
				else {
					flushParagraph();
					closeList();
					inCodeBlock = true;
				}
				continue;
			}
			if (inCodeBlock) {
				codeLines.push(line);
				continue;
			}

			// A blank line ends a paragraph but not a list -- models routinely
			// put blank lines between list items, and treating those as list
			// terminators would produce a series of one-item lists
			if (!line.trim()) {
				flushParagraph();
				continue;
			}

			let heading = line.match(/^(#{1,6})\s+(.*)$/);
			if (heading) {
				flushParagraph();
				closeList();
				// Shifted down one, so a model's top-level heading is a section
				// within the note rather than a peer of the note's title
				let level = Math.min(heading[1].length + (shiftHeadings ? 1 : 0), MAX_HEADING_LEVEL);
				html.push(`<h${level}>${_inline(heading[2])}</h${level}>`);
				continue;
			}

			// A table: a header row, a |---| rule under it, then its rows.
			// Notes have tables, and dropping one silently lost a whole
			// section of a note an agent wrote
			if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{2,}/.test(lines[lineIndex + 1] || '')) {
				flushParagraph();
				closeList();
				let cells = row => row.trim()
					.replace(/^\||\|$/g, '')
					.split(/(?<!\\)\|/)
					.map(c => _inline(c.trim()));
				let rows = [`<tr>${cells(line).map(c => `<th>${c}</th>`).join('')}</tr>`];
				skip = 1;
				for (let next = lineIndex + 2; next < lines.length && /^\s*\|.*\|\s*$/.test(lines[next]); next++) {
					rows.push(`<tr>${cells(lines[next]).map(c => `<td>${c}</td>`).join('')}</tr>`);
					skip++;
				}
				html.push(`<table>${rows.join('')}</table>`);
				continue;
			}

			// A task: the note editor has no checkbox, so its state is a
			// character the reader sees and a later export keeps
			let task = line.match(/^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)$/);
			if (task) {
				flushParagraph();
				openItem('ul', indentOf(task[1]), `${task[2] == ' ' ? '☐' : '☑'} ${_inline(task[3])}`);
				continue;
			}

			let bullet = line.match(/^(\s*)[-*+]\s+(.*)$/);
			if (bullet) {
				flushParagraph();
				openItem('ul', indentOf(bullet[1]), _inline(bullet[2]));
				continue;
			}

			let ordered = line.match(/^(\s*)(\d+)[.)]\s+(.*)$/);
			if (ordered) {
				flushParagraph();
				openItem('ol', indentOf(ordered[1]), _inline(ordered[3]), parseInt(ordered[2]));
				continue;
			}

			let quote = line.match(/^\s*>\s?(.*)$/);
			if (quote) {
				flushParagraph();
				closeList();
				html.push(`<blockquote><p>${_inline(quote[1])}</p></blockquote>`);
				continue;
			}

			if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
				flushParagraph();
				closeList();
				html.push('<hr/>');
				continue;
			}

			closeList();
			paragraph.push(line.trim());
		}

		if (inCodeBlock && codeLines.length) {
			html.push(`<pre>${_escape(codeLines.join('\n'))}</pre>`);
		}
		flushParagraph();
		closeList();

		return html.join('\n');
	};

	/**
	 * An image and the caption under it, in the one shape every note view
	 * shows: <figure><img/><figcaption>, or the image alone in a <p> when
	 * there is nothing to say about it. A caption is plain text -- that is all
	 * the editor keeps of one.
	 *
	 * @param {String} img - an <img/> tag
	 * @param {String} [caption] - HTML; its markup is dropped
	 * @return {String}
	 */
	function _figureHTML(img, caption = '') {
		let text = caption.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
		return text
			? `<figure>${img}<figcaption>${text}</figcaption></figure>`
			: `<p>${img}</p>`;
	}
	this.figureHTML = _figureHTML;

	function _escape(text) {
		return text
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;');
	}

	/**
	 * Inline markup within one line's text.
	 *
	 * Code spans are pulled out first and put back last, so that emphasis and
	 * link syntax inside `like_this` stays literal.
	 */
	function _inline(text) {
		let codeSpans = [];
		let images = [];
		// NUL as the placeholder delimiter: it can't appear in the source text,
		// whereas any printable stand-in risks colliding with the prose -- a bare
		// number between spaces would match an ordinary year
		let out = _escape(text).replace(/`([^`]+)`/g, (match, code) => {
			codeSpans.push(code);
			return `\u0000${codeSpans.length - 1}\u0000`;
		});

		// Images must be consumed before links and emphasis. Otherwise ![alt](url)
		// becomes !<a>alt</a>, and underscores in a URL can corrupt its address.
		out = out.replace(/!\[((?:\\.|[^\]\\])*)\]\(\s*(&lt;[^\n]*?&gt;|(?:\\.|[^\s()\\]|\((?:\\.|[^()\\])*\))*)(?:\s+"([^"\n]*)")?\s*\)/g,
			(match, alt, destination, title) => {
				let src = destination.replace(/^&lt;|&gt;$/g, '')
					.replace(/\\([\\()[\]])/g, '$1');
				// Do not activate arbitrary schemes or SVG/HTML data supplied by a model.
				if (!/^(?:https?:\/\/|zotero:\/\/attachment\/|data:image\/(?:png|jpeg|gif|webp);base64,)/i.test(src)) {
					// Protect unsupported images too: leave the original Markdown readable.
					images.push(match);
				}
				else {
					let attr = value => value.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
					images.push(`<img src="${attr(src)}" alt="${attr(alt)}"${title === undefined ? '' : ` title="${attr(title)}"`} style="max-width:100%;height:auto;"/>`);
				}
				return `\u0001${images.length - 1}\u0001`;
			});

		out = out
			// Bold before italic: otherwise the single-asterisk rule eats the
			// first two characters of ** and leaves a stray marker
			.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
			.replace(/__([^_]+)__/g, '<strong>$1</strong>')
			.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
			// Underscore emphasis only at word boundaries, so snake_case_names
			// come through intact
			.replace(/(^|\s)_([^_]+)_(?=\s|$|[.,;:!?])/g, '$1<em>$2</em>')
			.replace(
				/\[([^\]]+)\]\((https?:\/\/[^)\s]+|zotero:\/\/[^)\s]+)\)/g,
				'<a href="$2">$1</a>'
			);

		return out.replace(/\u0001(\d+)\u0001/g, (match, i) => images[i])
			.replace(/\u0000(\d+)\u0000/g, (match, i) => `<code>${codeSpans[i]}</code>`);
	}

	// item:ABCD1234, note:ABCD1234, item:ABCD1234#p12, item:ABCD1234#f0,
	// record:2 -- the same shape the chat panel accepts
	const CITATION_RE = /\[((?:item|note):[A-Z0-9]{8}|record:\d{1,2})((?:#[pf]\d+)?)\]/g;
	// Inline TeX. A non-space start and a non-numeric body keep "$5 to run"
	// and "$10 to $20" as prose rather than formulas
	const INLINE_MATH_RE = /\$(?!\s)(?![\d.,]+(?:\s|$))([^$\n]+?)(?<!\s)\$/g;

	/**
	 * Markdown to note HTML, with the citations and formulas the chat panel
	 * renders live baked in.
	 *
	 * toHTML() alone leaves "[item:KEY]" and "$V$" as literal text, which is
	 * what a saved answer used to look like: fine in the chat bubble, raw in the
	 * note and on the canvas. A citation is linked only when the turn's index
	 * resolves it -- an ID the model invented stays plain text, the same defence
	 * the live renderer applies.
	 *
	 * @param {String} markdown
	 * @param {Object} [options]
	 * @param {Map} [options.index] - the turn's citation index
	 * @param {Object[]} [options.records] - the turn's database records
	 * @param {Integer} [options.libraryID]
	 * @return {String}
	 */
	this.toNoteHTML = function (markdown, { index, records, libraryID } = {}) {
		// Math before citations: both rules walk the same text, and a formula
		// must not be split by a citation label (nor a key eaten as $tex$)
		let html = this.mathToHTML(this.toHTML(markdown));
		return _mapTextOutsideMarkup(html, (text) => {
			return text.replace(CITATION_RE, (match, id, suffix) => {
				let resolved;
				if (id.startsWith('record:')) {
					resolved = suffix ? null : Ahafrog.AI.Context.resolveRecord(id, records);
				}
				else {
					resolved = index
						? Ahafrog.AI.Context.resolveCitation(id + suffix, index, libraryID)
						: null;
				}
				if (!resolved || !resolved.uri) {
					return match;
				}
				let label = _citationLabel(resolved) || id;
				return `<a href="${resolved.uri}" class="ai-citation">${_escape(label)}</a>`;
			});
		});
	};

	/**
	 * TeX in toHTML()'s output as the note's math: $$..$$ on its own as a
	 * display formula, $..$ inline. Left as text, a formula is prose to every
	 * later step -- a Markdown export escapes its underscores, and x_i comes
	 * back as x\_i.
	 *
	 * @param {String} html - from toHTML()
	 * @return {String}
	 */
	this.mathToHTML = function (html) {
		// Display math first and at the paragraph level: toHTML() has already
		// wrapped a lone $$..$$ line in a <p>, and the inline rule would
		// otherwise eat its inner delimiters and leave stray dollars
		html = html.replace(
			/<p>\s*\$\$([^$]+?)\$\$\s*<\/p>/g,
			(match, tex) => `<pre class="math">$$${tex}$$</pre>`
		);
		return _mapTextOutsideMarkup(html, text => text.replace(INLINE_MATH_RE,
			(match, tex) => `<span class="math">$${tex}$</span>`));
	};

	/**
	 * Apply fn to the text between tags, never inside a tag or a code span.
	 *
	 * A plain string replace over the whole document would rewrite an href or a
	 * class it happened to match, and would turn the contents of <code> into live
	 * markup -- both are why the chat panel walks text nodes instead.
	 */
	function _mapTextOutsideMarkup(html, fn) {
		let out = '';
		let i = 0;
		// Skipped wholesale: their text is meant to read literally
		let literal = /<(code|pre)\b[^>]*>[\s\S]*?<\/\1>/gi;
		let skips = [];
		let match;
		while ((match = literal.exec(html))) {
			skips.push([match.index, match.index + match[0].length]);
		}
		let inSkip = pos => skips.some(([start, end]) => pos >= start && pos < end);

		while (i < html.length) {
			let lt = html.indexOf('<', i);
			if (lt === -1) {
				out += inSkip(i) ? html.slice(i) : fn(html.slice(i));
				break;
			}
			let text = html.slice(i, lt);
			out += (text && !inSkip(i)) ? fn(text) : text;
			let gt = html.indexOf('>', lt);
			if (gt === -1) {
				out += html.slice(lt);
				break;
			}
			out += html.slice(lt, gt + 1);
			i = gt + 1;
		}
		return out;
	}

	/**
	 * What a citation reads as -- the key means nothing to a person. Mirrors the
	 * chat panel's citationLabel().
	 */
	function _citationLabel(resolved) {
		if (resolved.record) {
			return `${resolved.record.source} ${resolved.record.id}`;
		}
		let item = resolved.item;
		if (!item) {
			return null;
		}
		let label;
		if (item.isNote()) {
			label = item.getNoteTitle();
		}
		else {
			let creator = item.getField('firstCreator');
			let year = item.getField('date', true, true).substr(0, 4);
			label = [creator, year].filter(Boolean).join(' ');
		}
		label = label || item.getDisplayTitle();
		if (resolved.figureId || resolved.figureNumber) {
			let n = resolved.figureNumber
				|| (Ahafrog.AI.MainFigures && Ahafrog.AI.MainFigures.figureNumber
					? Ahafrog.AI.MainFigures.figureNumber(resolved.figureId)
					: '');
			return `${label}, Fig. ${n}${resolved.page ? ` (p. ${resolved.page})` : ''}`;
		}
		return resolved.page ? `${label}, p. ${resolved.page}` : label;
	}
};
