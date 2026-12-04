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

    Portions adapted from AIPOCH Open-Science (Apache-2.0),
    packages/pdf-structure/resources/literature-pdf-reading-order.mjs @ b0e6516.

    ***** END LICENSE BLOCK *****
*/

/**
 * A PDF as blocks in the order a person reads them.
 *
 * Two sources, one shape. The structured-document-text pack (Ahafrog.SDT) is
 * the good one: the document worker has already decided where a paragraph
 * starts and ends across a column break, which lines are running heads, what
 * is a table and what is an equation. fromSDT() only translates that into
 * blocks. fromPdfDocument() is for when there is no pack -- it works from the
 * open reader's own pdf.js text layer, and puts the lines in reading order
 * with the column split borrowed from upstream (orderLines()). It reads less
 * well than the pack and is only there so a reader never gets nothing.
 *
 * Every block keeps where it came from (page index and PDF-space rects), so a
 * reflowed paragraph can always be taken back to the page it was on.
 *
 * Block: { id, kind, level?, pageIndex, pageLabel, rects, text, markdown,
 *          refs?, ordered?, items?, rows?, figure? }
 * refs (SDT only): the top-level content indexes the block came from
 * kind: heading | para | list | math | table | figure | caption | footnote |
 *       reference | code
 *
 * @namespace
 */
Ahafrog.PDFStructure = new function () {
	// -- Reading order (upstream algorithm) -----------------------------------
	//
	// Lines are { x, y, width, height } with y growing downwards. Only the
	// order of the array changes; the objects are returned as they came.

	function _finiteLine(line) {
		return line
			&& [line.x, line.y, line.width, line.height].every(Number.isFinite)
			&& line.width > 0
			&& line.height > 0;
	}

	function _byReadingPosition(a, b) {
		return a.y - b.y || a.x - b.x;
	}

	function _splitColumns(page, lines) {
		if (!(page?.width > 0) || lines.length < 8) {
			return null;
		}
		let candidates = lines.filter(line => _finiteLine(line)
			&& line.x >= 0
			&& line.x + line.width <= page.width + 0.5
			&& line.width <= page.width * 0.55);
		if (candidates.length < 6) {
			return null;
		}
		// Not upstream: only starts that repeat count as column starts. One
		// centred line (an author list, a narrow title, "Abstract") is a start
		// of its own, and upstream let it swallow the split or the band.
		let counts = new Map();
		for (let line of candidates) {
			let x = Math.round(line.x);
			counts.set(x, (counts.get(x) || 0) + 1);
		}
		let repeated = [...counts].filter(([, n]) => n >= 2).map(([x]) => x);
		let starts = (repeated.length >= 2 ? repeated : [...counts.keys()]).sort((a, b) => a - b);
		if (starts.length < 2) {
			return null;
		}
		let minimumGap = Math.max(32, page.width * 0.1);
		let split = null;
		for (let i = 0; i < starts.length - 1; i++) {
			let gap = starts[i + 1] - starts[i];
			if (!split || gap > split.gap) {
				split = { gap, threshold: (starts[i] + starts[i + 1]) / 2 };
			}
		}
		if (!split || split.gap < minimumGap) {
			return null;
		}
		// Membership by left edge: a column line that runs close to the gutter
		// can be wider than the midpoint and is still a column line
		let near = (line, side) => Math.abs(line.x - side) <= page.width * 0.08;
		let leftStart = starts.find(x => x <= split.threshold - 4);
		let rightStart = starts.find(x => x >= split.threshold + 4);
		let left = candidates.filter(line => line.x <= split.threshold - 4 && near(line, leftStart));
		let right = candidates.filter(line => line.x >= split.threshold + 4 && near(line, rightStart));
		if (left.length < 3 || right.length < 3) {
			return null;
		}
		if (Math.min(left.length, right.length) < candidates.length * 0.2) {
			return null;
		}
		let band = (group) => {
			let xs = group.map(line => line.x);
			let widths = group.map(line => line.width).sort((a, b) => a - b);
			return {
				left: Math.min(...xs),
				right: Math.max(...group.map(line => line.x + line.width)),
				startSpread: Math.max(...xs) - Math.min(...xs),
				medianWidth: widths[Math.floor(group.length / 2)],
				top: Math.min(...group.map(line => line.y)),
				bottom: Math.max(...group.map(line => line.y + line.height))
			};
		};
		let leftBand = band(left);
		let rightBand = band(right);
		let gutter = rightBand.left - leftBand.right;
		let verticalOverlap = Math.min(leftBand.bottom, rightBand.bottom)
			- Math.max(leftBand.top, rightBand.top);
		let shorterRun = Math.min(leftBand.bottom - leftBand.top, rightBand.bottom - rightBand.top);
		// Hanging paragraphs and indented lists make two x-start clusters inside
		// one band of text. Only stable, non-overlapping bands with a real
		// gutter and comparable height are columns.
		if (gutter < Math.max(12, page.width * 0.04)
				|| leftBand.startSpread > page.width * 0.08
				|| rightBand.startSpread > page.width * 0.08
				|| leftBand.medianWidth < page.width * 0.08
				|| rightBand.medianWidth < page.width * 0.08
				|| verticalOverlap < shorterRun * 0.35) {
			return null;
		}
		return { threshold: split.threshold, gutter: (leftBand.right + rightBand.left) / 2 };
	}

	function _reorderBand(band, layout) {
		let left = [];
		let right = [];
		let other = [];
		for (let line of band) {
			if (line.x <= layout.threshold - 4) {
				left.push(line);
			}
			else if (line.x >= layout.threshold + 4) {
				right.push(line);
			}
			else {
				other.push(line);
			}
		}
		if (!left.length || !right.length) {
			return [...band].sort(_byReadingPosition);
		}
		// Unassigned fragments go after both columns, so nothing disappears
		return [
			...left.sort(_byReadingPosition),
			...right.sort(_byReadingPosition),
			...other.sort(_byReadingPosition)
		];
	}

	/**
	 * Put one page's lines in reading order.
	 *
	 * Pages without a clear two-column layout come back untouched. On a
	 * two-column page, full-width lines (a title, a wide figure caption) cut
	 * the page into bands, and each band is read left column then right.
	 *
	 * @param {Object} page - { width, lines: [{ x, y, width, height }] }
	 * @return {Object[]} the same lines, reordered
	 */
	this.orderLines = function (page) {
		let lines = Array.isArray(page?.lines) ? page.lines : [];
		if (lines.length < 8) {
			return lines;
		}
		let layout = _splitColumns(page, lines);
		if (!layout) {
			return lines;
		}
		// A line across the gutter cannot belong to either column, however
		// narrow it is (not upstream, which only cut at wide lines)
		let wide = lines
			.filter(line => _finiteLine(line) && (line.width > page.width * 0.55
				|| (line.x < layout.gutter - 4 && line.x + line.width > layout.gutter + 4)))
			.sort(_byReadingPosition);
		if (!wide.length) {
			return _reorderBand(lines, layout);
		}
		let bands = [];
		let cursor = 0;
		for (let boundary of wide) {
			let from = cursor;
			let next = lines.filter(line => line !== boundary && line.y >= from && line.y < boundary.y);
			if (next.length) {
				bands.push(_reorderBand(next, layout));
			}
			bands.push([boundary]);
			cursor = boundary.y + boundary.height;
		}
		let tail = lines.filter(line => line.y >= cursor && !wide.includes(line));
		if (tail.length) {
			bands.push(_reorderBand(tail, layout));
		}
		let result = bands.flat();
		return result.length === lines.length ? result : lines;
	};

	this.hasTwoColumns = function (page) {
		return !!_splitColumns(page, Array.isArray(page?.lines) ? page.lines : []);
	};

	// -- Shared helpers --------------------------------------------------------

	const CAPTION = /^\s*(fig(?:ure)?s?\.?|table|tab\.)\s*(\d+)/i;

	/**
	 * Heading level from its numbering: "2" -> 1, "2.1" -> 2, "IV." -> 1.
	 *
	 * @return {Integer|null} null when the heading is not numbered
	 */
	this.numberingLevel = function (text) {
		let s = String(text || '').trim();
		let m = s.match(/^(\d{1,2}(?:\.\d{1,2}){0,4})\.?\s+\S/);
		if (m) {
			return m[1].split('.').length;
		}
		if (/^[IVX]{1,5}\.\s+\S/.test(s)) {
			return 1;
		}
		m = s.match(/^[A-Z]((?:\.\d{1,2}){1,3})\.?\s+\S/);
		if (m) {
			return 1 + m[1].split('.').length - 1;
		}
		return null;
	};

	/**
	 * Which figure or table a caption is for.
	 *
	 * @return {Object|null} { type: 'figure'|'table', number }
	 */
	this.captionTarget = function (text) {
		let m = String(text || '').match(CAPTION);
		if (!m) {
			return null;
		}
		return { type: /^tab/i.test(m[1]) ? 'table' : 'figure', number: Number(m[2]) };
	};

	function _normalizeTitle(s) {
		return String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
	}

	function _pageLabel(pages, pageIndex) {
		if (pageIndex === null || pageIndex === undefined) {
			return null;
		}
		return pages[pageIndex]?.label || String(pageIndex + 1);
	}

	function _escapeInline(text) {
		// Only what would otherwise turn into markup when re-read as Markdown
		return String(text).replace(/([\\`*_[\]<>])/g, '\\$1');
	}

	// -- From the structured-document-text pack --------------------------------

	/**
	 * Translate a materialized SDT pack into blocks.
	 *
	 * @param {Object} structure - Ahafrog.AI.Context.getAttachmentStructure()
	 * @return {Object} { source: 'sdt', pages, outline, blocks }
	 */
	this.fromSDT = function (structure) {
		let pages = structure?.catalog?.pages || [];
		let blocks = [];
		// Top-level content index -> block, so a continuation can find the
		// block it continues and an outline ref can find its heading
		let byIndex = new Map();

		(structure?.content || []).forEach((node, index) => {
			if (!node || typeof node !== 'object' || node.flowClass === 'excluded') {
				return;
			}
			let previous = Array.isArray(node.previousPart) ? byIndex.get(node.previousPart[0]) : null;
			let made = _blockFromNode(node, pages, node.flowClass === 'auxiliary');
			if (!made) {
				return;
			}
			if (previous && previous.kind === made.kind && (made.kind === 'para' || made.kind === 'footnote')) {
				// The same paragraph, continued in the next column or on the
				// next page. One paragraph to the reader; both halves keep
				// their place on the page.
				previous.text = _joinParts(previous.text, made.text);
				previous.markdown = _joinParts(previous.markdown, made.markdown);
				previous.rects.push(...made.rects);
				previous.refs.push(index);
				byIndex.set(index, previous);
				return;
			}
			made.id = blocks.length;
			// Top-level content indexes this block came from: the reader's
			// Reading Mode renders each as #sdt-<index>
			made.refs = [index];
			blocks.push(made);
			byIndex.set(index, made);
		});

		let outline = _outlineFromSDT(structure?.catalog?.outline, byIndex, blocks);
		_assignHeadingLevels(blocks, outline);
		if (!outline.length) {
			outline = _outlineFromHeadings(blocks);
		}
		return {
			source: 'sdt',
			pages: pages.map((p, i) => ({ label: p.label || String(i + 1) })),
			outline,
			blocks
		};
	};

	function _joinParts(a, b) {
		// A word hyphenated across the break rejoins; anything else is a space
		if (/[\p{L}]-$/u.test(a)) {
			return a.slice(0, -1) + b;
		}
		return `${a} ${b}`;
	}

	function _blockFromNode(node, pages, auxiliary) {
		let rects = Array.isArray(node.anchor?.pageRects) ? node.anchor.pageRects.map(r => r.slice()) : [];
		let pageIndex = rects.length ? rects[0][0] : null;
		let base = { pageIndex, pageLabel: _pageLabel(pages, pageIndex), rects };
		switch (node.type) {
			case 'heading': {
				let text = _inlineText(node.content);
				return text ? { ...base, kind: 'heading', level: null, text, markdown: _inlineMarkdown(node.content) } : null;
			}
			case 'paragraph':
			case 'note': {
				let text = _inlineText(node.content);
				if (!text) {
					return null;
				}
				let kind = node.reference ? 'reference' : (node.type === 'note' || auxiliary ? 'footnote' : 'para');
				return { ...base, kind, text, markdown: _inlineMarkdown(node.content) };
			}
			case 'caption': {
				let text = _inlineText(node.content);
				return text
					? { ...base, kind: 'caption', text, markdown: _inlineMarkdown(node.content), figure: Ahafrog.PDFStructure.captionTarget(text) }
					: null;
			}
			case 'math': {
				let text = _inlineText(node.content);
				return text ? { ...base, kind: 'math', text, markdown: `$$\n${text}\n$$` } : null;
			}
			case 'preformatted': {
				let text = (node.content || []).map(n => n?.text || '').join('');
				return text.trim() ? { ...base, kind: 'code', text, markdown: '```\n' + text + '\n```' } : null;
			}
			case 'image':
				return { ...base, kind: 'figure', text: _inlineText(node.content), markdown: '' };
			case 'list': {
				let items = (node.content || []).map(item => _nodeText(item)).filter(Boolean);
				if (!items.length) {
					return null;
				}
				let start = Number.isInteger(node.startIndex) ? node.startIndex : 1;
				let markdown = items.map((t, i) => (node.ordered ? `${start + i}. ` : '- ') + _escapeInline(t)).join('\n');
				return { ...base, kind: 'list', ordered: !!node.ordered, start, items, text: items.join('\n'), markdown };
			}
			case 'table': {
				let rows = _tableRows(node);
				if (!rows.length) {
					let text = _inlineText(node.content);
					return text ? { ...base, kind: 'code', text, markdown: '```\n' + text + '\n```' } : null;
				}
				return { ...base, kind: 'table', rows, text: rows.map(r => r.join('\t')).join('\n'), markdown: _tableMarkdown(rows) };
			}
			case 'blockquote': {
				let text = _nodeText(node);
				return text ? { ...base, kind: 'para', quote: true, text, markdown: '> ' + _escapeInline(text) } : null;
			}
		}
		return null;
	}

	function _isTextNode(n) {
		return n && typeof n.text === 'string' && typeof n.type !== 'string';
	}

	/**
	 * Inline nodes as one line. Extraction keeps the page's line breaks, and a
	 * line break mid-sentence is a fact about the layout, not the sentence.
	 */
	function _inlineText(content) {
		if (!Array.isArray(content)) {
			return '';
		}
		return content.filter(_isTextNode).map(n => n.text).join('')
.replace(/\s+/g, ' ')
.trim();
	}

	function _inlineMarkdown(content) {
		if (!Array.isArray(content)) {
			return '';
		}
		let out = '';
		for (let n of content.filter(_isTextNode)) {
			let text = _escapeInline(n.text.replace(/\s+/g, ' '));
			if (!text.trim()) {
				out += text;
				continue;
			}
			let style = n.style || {};
			if (style.sup) {
				text = `<sup>${text}</sup>`;
			}
			else if (style.sub) {
				text = `<sub>${text}</sub>`;
			}
			if (style.monospace) {
				text = '`' + text + '`';
			}
			// Markers hug the text; the surrounding spaces stay outside them
			let lead = text.match(/^\s*/)[0];
			let trail = text.match(/\s*$/)[0];
			let core = text.trim();
			if (style.bold) {
				core = `**${core}**`;
			}
			if (style.italic) {
				core = `*${core}*`;
			}
			out += lead + core + trail;
		}
		return out.replace(/\s+/g, ' ').trim();
	}

	// Any node to plain text, walking into containers
	function _nodeText(node) {
		if (!node || !Array.isArray(node.content)) {
			return '';
		}
		if (node.content.some(c => c && typeof c.type === 'string')) {
			return node.content.map(_nodeText).filter(Boolean).join(' ')
.replace(/\s+/g, ' ')
.trim();
		}
		return _inlineText(node.content);
	}

	function _tableRows(node) {
		let rows = (node.content || []).filter(r => r?.type === 'tablerow');
		return rows.map(row => (row.content || []).map(cell => _nodeText(cell)));
	}

	function _tableMarkdown(rows) {
		let width = Math.max(...rows.map(r => r.length));
		let cell = s => _escapeInline(s || '').replace(/\|/g, '\\|');
		let line = r => '| ' + Array.from({ length: width }, (_, i) => cell(r[i])).join(' | ') + ' |';
		return [line(rows[0]), '|' + ' --- |'.repeat(width), ...rows.slice(1).map(line)].join('\n');
	}

	/**
	 * The document's own outline, each entry resolved to the block it names.
	 *
	 * One entry per outline item, in outline order -- the sidebar has to be
	 * the paper's table of contents, not something that resembles it. An
	 * entry that cannot be resolved is kept (blockId null) rather than
	 * dropped, so the two stay the same list.
	 */
	function _outlineFromSDT(items, byIndex, blocks) {
		let out = [];
		let walk = (list, level) => {
			for (let item of list || []) {
				if (!item?.title) {
					continue;
				}
				let block = Array.isArray(item.ref) ? byIndex.get(item.ref[0]) : null;
				if (!block) {
					let pageIndex = item.target?.position?.pageIndex;
					block = _findHeading(blocks, item.title, pageIndex);
				}
				out.push({ title: String(item.title).trim(), level, blockId: block ? block.id : null });
				walk(item.children, level + 1);
			}
		};
		walk(items, 1);
		return out;
	}

	function _findHeading(blocks, title, pageIndex) {
		let want = _normalizeTitle(title);
		let onPage = b => pageIndex === undefined || pageIndex === null || b.pageIndex === pageIndex;
		return blocks.find(b => b.kind === 'heading' && onPage(b) && _normalizeTitle(b.text) === want)
			|| blocks.find(b => b.kind === 'heading' && _normalizeTitle(b.text) === want)
			|| blocks.find(b => b.kind === 'heading' && onPage(b)
				&& want.length > 3 && _normalizeTitle(b.text).includes(want))
			|| (Number.isInteger(pageIndex) ? blocks.find(b => b.pageIndex === pageIndex) : null)
			|| null;
	}

	/**
	 * Levels for headings: from the outline when it names them, from their
	 * numbering when it does not, and 1 when there is neither.
	 */
	function _assignHeadingLevels(blocks, outline) {
		let fromOutline = new Map();
		for (let entry of outline) {
			if (entry.blockId !== null && !fromOutline.has(entry.blockId)) {
				fromOutline.set(entry.blockId, entry.level);
			}
		}
		for (let block of blocks) {
			if (block.kind !== 'heading') {
				continue;
			}
			block.level = Math.min(6, fromOutline.get(block.id)
				|| Ahafrog.PDFStructure.numberingLevel(block.text)
				|| 1);
			block.markdown = '#'.repeat(block.level) + ' ' + block.markdown.replace(/^#+ /, '');
		}
	}

	function _outlineFromHeadings(blocks) {
		return blocks
			.filter(b => b.kind === 'heading')
			.map(b => ({ title: b.text, level: b.level || 1, blockId: b.id }));
	}

	// -- From pdf.js (no pack) -------------------------------------------------

	/**
	 * Blocks from a pdf.js document's text layer.
	 *
	 * @param {Object} pdfDocument - a PDFDocumentProxy (the reader's own)
	 * @param {Object} [options]
	 * @param {AbortSignal} [options.signal]
	 * @return {Promise<Object>} { source: 'pdfjs', pages, outline, blocks }
	 */
	this.fromPdfDocument = async function (pdfDocument, { signal } = {}) {
		let pages = [];
		for (let i = 0; i < pdfDocument.numPages; i++) {
			if (signal?.aborted) {
				throw new DOMException('Aborted', 'AbortError');
			}
			let page = await pdfDocument.getPage(i + 1);
			let viewport = page.getViewport({ scale: 1 });
			let content = await page.getTextContent();
			pages.push({
				view: page.view,
				width: viewport.width,
				height: viewport.height,
				items: content.items
			});
		}
		let structure = this.fromTextPages(pages);
		let outline = [];
		try {
			outline = await _pdfOutline(pdfDocument, structure.blocks);
		}
		catch (e) {
			Zotero.debug('PDFStructure: outline unreadable: ' + e, 2);
		}
		structure.outline = outline.length ? outline : _outlineFromHeadings(structure.blocks);
		_assignHeadingLevels(structure.blocks, structure.outline);
		return structure;
	};

	/**
	 * Blocks from pages of pdf.js text items. Separate from fromPdfDocument()
	 * so it can be exercised without a document.
	 *
	 * @param {Object[]} pages - [{ view: [x1, y1, x2, y2], width, height,
	 *     items: [{ str, transform, width, height }] }]
	 */
	this.fromTextPages = function (pages) {
		let lineSets = pages.map(page => _linesFromItems(page));
		let bodySize = _median(lineSets.flat().map(l => l.size)) || 10;
		let furniture = _furniture(lineSets, pages);
		let blocks = [];
		pages.forEach((page, pageIndex) => {
			let lines = lineSets[pageIndex].filter(l => !furniture.has(l));
			let ordered = this.orderLines({ width: page.width, lines });
			for (let block of _blocksFromLines(ordered, page, pageIndex, bodySize)) {
				block.id = blocks.length;
				blocks.push(block);
			}
		});
		return {
			source: 'pdfjs',
			pages: pages.map((p, i) => ({ label: String(i + 1) })),
			outline: [],
			blocks
		};
	};

	function _median(values) {
		let sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
		return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
	}

	/**
	 * Items to lines. Items on one baseline but across a gutter are two lines
	 * -- that gap is the whole difference between a column and a row.
	 */
	function _linesFromItems(page) {
		let top = page.view ? page.view[3] : page.height;
		let left = page.view ? page.view[0] : 0;
		let items = (page.items || [])
			.filter(it => typeof it?.str === 'string' && it.str.trim() && Array.isArray(it.transform))
			.map((it) => {
				let size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10;
				let x = it.transform[4] - left;
				let baseline = top - it.transform[5];
				return { str: it.str, x, baseline, size, width: it.width || it.str.length * size * 0.5 };
			})
			.sort((a, b) => a.baseline - b.baseline || a.x - b.x);

		let rows = [];
		for (let item of items) {
			let row = rows[rows.length - 1];
			if (row && Math.abs(row.baseline - item.baseline) <= Math.max(1.5, item.size * 0.35)) {
				row.items.push(item);
			}
			else {
				rows.push({ baseline: item.baseline, items: [item] });
			}
		}

		let lines = [];
		for (let row of rows) {
			row.items.sort((a, b) => a.x - b.x);
			let current = null;
			for (let item of row.items) {
				let gap = current ? item.x - (current.x + current.width) : 0;
				if (current && gap < Math.max(item.size, current.size) * 1.5) {
					current.text += (gap > item.size * 0.15 && !/\s$/.test(current.text) ? ' ' : '') + item.str;
					current.width = item.x + item.width - current.x;
					current.size = Math.max(current.size, item.size);
					continue;
				}
				current = { text: item.str, x: item.x, baseline: row.baseline, width: item.width, size: item.size };
				lines.push(current);
			}
		}
		for (let line of lines) {
			line.height = line.size;
			line.y = line.baseline - line.size * 0.8;
			line.text = line.text.replace(/\s+/g, ' ').trim();
		}
		return lines.filter(l => l.text);
	}

	/**
	 * Running heads, running feet and folios: lines at a page's edges that
	 * repeat across pages once their digits are ignored.
	 */
	function _furniture(lineSets, pages) {
		let out = new Set();
		let counts = new Map();
		let edge = (line, page) => line.y < page.height * 0.08 || line.y + line.height > page.height * 0.92;
		let key = line => line.text.replace(/\d+/g, '#').toLowerCase();
		lineSets.forEach((lines, i) => {
			for (let line of lines) {
				if (edge(line, pages[i])) {
					counts.set(key(line), (counts.get(key(line)) || 0) + 1);
				}
			}
		});
		let repeated = Math.max(2, Math.ceil(pages.length * 0.5));
		lineSets.forEach((lines, i) => {
			for (let line of lines) {
				if (!edge(line, pages[i])) {
					continue;
				}
				if (/^\s*[-–]?\s*\d{1,4}\s*[-–]?\s*$/.test(line.text)
						|| (pages.length > 1 && counts.get(key(line)) >= repeated)) {
					out.add(line);
				}
			}
		});
		return out;
	}

	const BULLET = /^\s*([•●▪◦‣∙·–-]|\(?\d{1,2}[.)]|\(?[a-z][.)])\s+/;

	function _blocksFromLines(lines, page, pageIndex, bodySize) {
		let blocks = [];
		let current = null;
		let close = () => {
			if (current) {
				blocks.push(_finishBlock(current, page, pageIndex, bodySize));
				current = null;
			}
		};
		for (let line of lines) {
			let isHeading = _looksLikeHeading(line, bodySize);
			let startsItem = BULLET.test(line.text);
			let continues = current
				&& !isHeading
				&& !current.heading
				&& !startsItem
				&& Math.abs(line.size - current.size) < 1
				// Same column: the next line starts near this block's left edge
				&& Math.abs(line.x - current.x) < Math.max(40, current.width * 0.3)
				&& line.y - current.bottom < line.height * 1.1
				&& line.y >= current.bottom - line.height;
			if (continues) {
				current.lines.push(line);
				current.bottom = line.y + line.height;
				current.width = Math.max(current.width, line.x + line.width - current.x);
				continue;
			}
			close();
			current = {
				lines: [line],
				x: line.x,
				width: line.width,
				size: line.size,
				bottom: line.y + line.height,
				heading: isHeading,
				item: startsItem
			};
		}
		close();
		return blocks;
	}

	function _looksLikeHeading(line, bodySize) {
		let text = line.text;
		if (text.length > 120 || /[.:;,]$/.test(text)) {
			return false;
		}
		if (line.size >= bodySize * 1.15) {
			return true;
		}
		return Ahafrog.PDFStructure.numberingLevel(text) !== null
			&& /^[\d.IVXA-Z]+\.?\s+\p{Lu}/u.test(text)
			&& text.split(/\s+/).length <= 12;
	}

	function _finishBlock(group, page, pageIndex, bodySize) {
		let text = '';
		for (let line of group.lines) {
			text = text ? _joinParts(text, line.text) : line.text;
		}
		let x1 = Math.min(...group.lines.map(l => l.x));
		let x2 = Math.max(...group.lines.map(l => l.x + l.width));
		let yTop = Math.min(...group.lines.map(l => l.y));
		let yBottom = Math.max(...group.lines.map(l => l.y + l.height));
		let viewTop = page.view ? page.view[3] : page.height;
		let viewLeft = page.view ? page.view[0] : 0;
		let rects = [[pageIndex, viewLeft + x1, viewTop - yBottom, viewLeft + x2, viewTop - yTop]];
		let base = { pageIndex, pageLabel: String(pageIndex + 1), rects, text };
		if (group.heading) {
			return { ...base, kind: 'heading', level: null, markdown: _escapeInline(text) };
		}
		let caption = Ahafrog.PDFStructure.captionTarget(text);
		if (caption && group.lines[0].text.length < 200) {
			return { ...base, kind: 'caption', figure: caption, markdown: _escapeInline(text) };
		}
		if (group.item) {
			let item = text.replace(BULLET, '');
			return { ...base, kind: 'list', ordered: /\d/.test(text.match(BULLET)[1]), start: 1, items: [item], markdown: '- ' + _escapeInline(item) };
		}
		if (group.size < bodySize * 0.85 && yTop > page.height * 0.75) {
			return { ...base, kind: 'footnote', markdown: _escapeInline(text) };
		}
		if (/\(\d{1,3}\)$/.test(text) && text.length < 160 && /[=+−∑∫]/.test(text)) {
			return { ...base, kind: 'math', markdown: `$$\n${text}\n$$` };
		}
		return { ...base, kind: 'para', markdown: _escapeInline(text) };
	}

	/**
	 * The PDF's own bookmarks, each resolved to the block it names.
	 *
	 * The pack's outline is inferred from headings (with the bookmarks as one
	 * hint among several), so it can disagree with the document's table of
	 * contents or be empty. When the reader's pdf.js document is at hand, its
	 * bookmarks are the outline, entry for entry.
	 *
	 * @return {Promise<Object[]>} [] when the PDF has no bookmarks
	 */
	this.outlineFromPdfDocument = function (pdfDocument, blocks) {
		return _pdfOutline(pdfDocument, blocks);
	};

	/**
	 * Make an outline the structure's own, re-levelling its headings to match.
	 */
	this.applyOutline = function (structure, outline) {
		structure.outline = outline;
		for (let block of structure.blocks) {
			if (block.kind === 'heading') {
				block.level = null;
			}
		}
		_assignHeadingLevels(structure.blocks, outline);
		return structure;
	};

	async function _pdfOutline(pdfDocument, blocks) {
		let items = await pdfDocument.getOutline();
		let out = [];
		let walk = async (list, level) => {
			for (let item of list || []) {
				let pageIndex = null;
				try {
					let dest = typeof item.dest === 'string'
						? await pdfDocument.getDestination(item.dest)
						: item.dest;
					if (Array.isArray(dest) && dest[0]) {
						pageIndex = Number.isInteger(dest[0])
							? dest[0]
							: await pdfDocument.getPageIndex(dest[0]);
					}
				}
				catch (e) {
					Zotero.debug('PDFStructure: outline destination unreadable: ' + e, 3);
				}
				let block = _findHeading(blocks, item.title, pageIndex);
				out.push({ title: String(item.title || '').trim(), level, blockId: block ? block.id : null });
				await walk(item.items, level + 1);
			}
		};
		await walk(items, 1);
		return out;
	}

	/**
	 * The whole document as Markdown, in reading order.
	 *
	 * @param {Object} structure - from fromSDT() or fromPdfDocument()
	 * @return {String}
	 */
	this.toMarkdown = function (structure) {
		let parts = [];
		for (let block of structure?.blocks || []) {
			if (block.markdown) {
				parts.push(block.markdown);
			}
		}
		return parts.join('\n\n') + '\n';
	};
};
