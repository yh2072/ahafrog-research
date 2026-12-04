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
 * Back to the source: open a paper and light up the sentence that backs a
 * claim -- for a citation in a document, a citation in an AI answer, or
 * anything else that says "this paper says so".
 *
 * What a caller knows varies, so open() takes the most exact of it:
 *   a reader annotation (key) -- already drawn;
 *   a position on a page (copied from the reader);
 *   a quote -- the paper's own words, matched against the page's text;
 *   passages -- the retrieved text an AI answer was written from: the one
 *     of their sentences the claim rests on is looked for as a quote, then,
 *     failing that, the whole passage, so the paragraph is lit at least;
 *   a claim -- the citing sentence in the writer's (or the model's) words,
 *     matched to the page sentence sharing most content words, on the cited
 *     page and the pages around it; failing that -- an answer in Chinese
 *     about an English paper shares no words with it -- the model picks the
 *     sentence from that page's own, numbered;
 *   a page.
 *
 * The sentence stays lit until the reader is clicked.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.Evidence = new function () {
	let t = (id) => {
		try {
			return Zotero.ftl.formatValueSync(id) || id;
		}
		catch {
			return id;
		}
	};

	/**
	 * @param {Zotero.Item} itemOrAttachment - a paper, or the file to open
	 * @param {Object} where
	 * @param {String} [where.annotationKey]
	 * @param {Object} [where.position] - { pageIndex, rects }
	 * @param {String} [where.quote]
	 * @param {String[]} [where.passages] - retrieved text the claim was written from
	 * @param {String} [where.claim]
	 * @param {String} [where.pageLabel] - as printed ("45")
	 * @param {Integer} [where.pageIndex] - 0-based, when that is what is known
	 * @param {Window} [where.win] - for the toast when nothing is found
	 * @return {Promise<Object|null>} the reader
	 */
	this.open = async function (itemOrAttachment, { annotationKey, position, quote = '', passages = null, claim = '', pageLabel = '', pageIndex = null, win } = {}) {
		win ||= Zotero.getMainWindow();
		let item = itemOrAttachment?.isAttachment?.() && itemOrAttachment.parentItem || itemOrAttachment;
		let attachment = itemOrAttachment?.isAttachment?.()
			? itemOrAttachment
			: await itemOrAttachment?.getBestAttachment?.();
		if (!attachment || !attachment.isPDFAttachment() || !await attachment.fileExists()) {
			// Not a PDF: open it as it is, or show the paper
			if (attachment && await attachment.fileExists()
					&& (attachment.isEPUBAttachment?.() || attachment.isSnapshotAttachment?.())) {
				return Zotero.Reader.open(attachment.id);
			}
			if (item) {
				win?.ZoteroPane?.selectItem(item.id);
				win?.focus();
			}
			return null;
		}
		if (annotationKey && Zotero.Items.getByLibraryAndKey(attachment.libraryID, annotationKey)) {
			return Zotero.Reader.open(attachment.id, { annotationID: annotationKey });
		}
		// To the page straight away; the sentence follows once it is found
		let first = Number.isInteger(pageIndex)
			? { pageIndex }
			: (pageLabel ? { pageLabel: String(pageLabel) } : undefined);
		let reader = await Zotero.Reader.open(attachment.id, first);
		if (!reader) {
			return null;
		}
		let found = position?.rects?.length ? position : null;
		let how = position ? 'copied position' : '';
		if (!found && !quote && passages?.length) {
			// The answer's own source text first: one of its sentences, else
			// the passage whole
			for (let text of await this.quotesFor(claim, passages)) {
				found = await locateSentence(reader, { quote: text, pageLabel, pageIndex });
				if (found) {
					how = `passage "${text.slice(0, 80)}"`;
					break;
				}
			}
		}
		if (!found) {
			found = await locateSentence(reader, { quote, claim, pageLabel, pageIndex });
			how ||= quote ? 'quote' : claim ? 'claim "' + claim.slice(0, 80) + '"' : 'nothing to match';
		}
		Zotero.debug(`AI.Evidence: ${attachment.key} p.${pageLabel || (Number.isInteger(pageIndex) ? pageIndex + 1 : '?')}, `
			+ `${how} -> ${found ? 'page index ' + found.pageIndex + ', ' + found.rects.length + ' lines' : 'not found'}`);
		if (found) {
			await showEvidence(reader, found);
		}
		else if (quote || claim || passages?.length) {
			// Say so: a page with nothing lit looks like a feature that broke
			Ahafrog.AF?.Mascot?.toast(win, { mood: 'sad', message: t('office-cite-sentence-missing') });
		}
		return reader;
	};

	// Curly quotes, dashes, ligatures and case differ between a PDF's text and
	// the same words elsewhere; neither side is compared before this
	function normChar(c) {
		return c.normalize('NFKC')
			.toLowerCase()
			.replace(/[\u2018\u2019\u201b\u2032]/g, "'")
			.replace(/[\u201c\u201d\u201f\u2033]/g, '"')
			.replace(/[\u2010-\u2015\u2212]/g, '-')
			.replace(/\u00ad/g, '');
	}
	
	function normText(text) {
		return Array.from(String(text || '').replace(/-\s+/g, ''), normChar).join('')
			.replace(/\s+/g, ' ')
			.trim();
	}
	
	/**
	 * A page's text as the reader extracted it, and for each character of
	 * that text the index of the char it came from -- so a match in the text
	 * is a run of chars, and chars carry their rectangles. A hyphen that ends
	 * a line is dropped: the word goes on on the next line.
	 */
	function pageText(chars) {
		let text = '';
		let map = [];
		for (let k = 0; k < chars.length; k++) {
			let ch = chars[k];
			if (ch.ignorable) {
				continue;
			}
			if (ch.lineBreakAfter && /^[-\u2010\u00ad]$/.test(ch.c)) {
				continue;
			}
			for (let c of normChar(ch.c)) {
				text += c;
				map.push(k);
			}
			if ((ch.spaceAfter || ch.lineBreakAfter || ch.paragraphBreakAfter) && !text.endsWith(' ')) {
				text += ' ';
				map.push(k);
			}
		}
		return { text, map };
	}
	
	// One rectangle per line, the way the reader draws a selection
	function rectsFor(chars) {
		let rects = [];
		let line = null;
		for (let ch of chars) {
			let r = ch.inlineRect || ch.rect;
			if (ch.ignorable || !r) {
				continue;
			}
			line = line
				? [Math.min(line[0], r[0]), Math.min(line[1], r[1]), Math.max(line[2], r[2]), Math.max(line[3], r[3])]
				: r.slice();
			if (ch.lineBreakAfter) {
				rects.push(line);
				line = null;
			}
		}
		if (line) {
			rects.push(line);
		}
		return rects;
	}
	
	// Content words, for telling which sentence of a page a claim is about
	function claimWords(text) {
		return new Set((normText(text).match(/[a-z][a-z0-9-]{2,}|[\u4e00-\u9fff]/g) || [])
			.filter(w => !STOP.has(w)));
	}
	const STOP = new Set(('the and for that this with from are was were been have has had not but can '
		+ 'its their they them these those which who whom than then also such into onto over under '
		+ 'between both each other more most less may might will would could should our your his her '
		+ 'one two all any some there here when where while what how why use used using').split(' '));
	
	/**
	 * Where on which page the sentence is, as a reader position.
	 *
	 * A quote is looked for word for word (it was checked against the
	 * paper's text when it was made); failing that, its first and last few
	 * words, and the stretch between them. A claim -- the citing sentence,
	 * in the writer's own words -- is matched to the page sentence sharing
	 * most of its content words, on the cited page and the pages around it;
	 * when none shares enough (another language, a loose paraphrase), the
	 * model picks one of that page's sentences.
	 *
	 * @return {Promise<Object|null>} { pageIndex, rects }
	 */
	async function locateSentence(reader, { quote, claim, pageLabel, pageIndex }) {
		let view;
		try {
			await reader._initPromise;
			view = reader._internalReader?._primaryView;
			await view?.initializedPromise;
		}
		catch {
			return null;
		}
		if (!view?._ensureBasicPageData || (!quote && !claim)) {
			return null;
		}
		let count = view._iframeWindow?.PDFViewerApplication?.pdfDocument?.numPages || 0;
		let hint = Number.isInteger(pageIndex) && pageIndex < count ? pageIndex : -1;
		if (hint < 0 && pageLabel) {
			try {
				await view._pageLabelsPromise;
			}
			catch {
				// Page numbers then
			}
			hint = (view._pageLabels || []).indexOf(String(pageLabel));
			if (hint < 0 && /^\d+$/.test(pageLabel) && +pageLabel <= count) {
				hint = +pageLabel - 1;
			}
		}
		let order = [];
		for (let p = 0; p < count; p++) {
			order.push(p);
		}
		if (hint >= 0) {
			order.sort((a, b) => Math.abs(a - hint) - Math.abs(b - hint) || a - b);
		}
		// A claim is only matched near its page: across a whole paper, a
		// similar sentence elsewhere is not the one the writer cited
		let pages = quote ? order.slice(0, 80) : order.slice(0, hint >= 0 ? 5 : 40);
		let needle = normText(quote);
		let want = claim ? claimWords(claim) : null;
		let best = null;
		// The cited page's sentences and the one either side, for the model
		let candidates = [];
		for (let p of pages) {
			try {
				await view._ensureBasicPageData(p);
			}
			catch {
				continue;
			}
			let chars = view._pdfPages?.[p]?.chars;
			if (!chars?.length) {
				continue;
			}
			let { text, map } = pageText(chars);
			if (needle) {
				let span = findSpan(text, needle);
				if (span) {
					return { pageIndex: p, rects: rectsFor(chars.slice(map[span[0]], map[span[1] - 1] + 1)) };
				}
				continue;
			}
			// Sentences of the page, with where each is in the text
			let re = /[^.!?\u3002\uff01\uff1f]+[.!?\u3002\uff01\uff1f]*/g;
			let m;
			while ((m = re.exec(text))) {
				let sentence = m[0];
				let lead = sentence.length - sentence.trimStart().length;
				let have = claimWords(sentence);
				if (have.size < 3) {
					continue;
				}
				let start = m.index + lead;
				let end = m.index + sentence.trimEnd().length;
				if (hint >= 0 && Math.abs(p - hint) <= 1 && candidates.length < 120) {
					candidates.push({ text: sentence.trim(), pageIndex: p, chars, from: map[start], to: map[end - 1] });
				}
				let shared = 0;
				for (let w of want) {
					if (have.has(w)) {
						shared++;
					}
				}
				// Dice overlap: a long sentence does not win by length alone
				let score = 2 * shared / (want.size + have.size);
				if (!best || score > best.score) {
					best = { score, pageIndex: p, chars, from: map[start], to: map[end - 1] };
				}
			}
		}
		if (!best || best.score < 0.3) {
			best = await askModel(claim, candidates) || best;
		}
		if (best && (best.score >= 0.3 || best.byModel)) {
			return { pageIndex: best.pageIndex, rects: rectsFor(best.chars.slice(best.from, best.to + 1)) };
		}
		return null;
	}

	/**
	 * Which of a page's sentences a claim rests on, by the model -- for a
	 * claim that shares too few words with the paper to match: an answer in
	 * Chinese about an English paper, or a loose paraphrase. Only ever one of
	 * the page's own sentences, so what gets lit is still the paper's text.
	 */
	async function askModel(claim, candidates) {
		if (!claim || !candidates.length || !await Ahafrog.AI.Provider?.isConfigured?.()) {
			return null;
		}
		try {
			let list = candidates.map((c, n) => `[${n + 1}] ${c.text.slice(0, 400)}`).join('\n');
			let reply = await Ahafrog.AI.Provider.chat({
				messages: [
					{
						role: 'system',
						content: 'You find where a paper says what a claim cites it for. Given the claim and '
							+ 'numbered sentences from the cited page, reply with only the number of the one '
							+ 'sentence that most directly states or supports the claim, or 0 if none does.',
					},
					{ role: 'user', content: `Claim: ${claim}\n\nSentences:\n${list}` },
				],
				maxTokens: 20,
				temperature: 0,
				surface: 'chat',
			});
			let text = Ahafrog.AI.Chat?.stripThinking ? Ahafrog.AI.Chat.stripThinking(reply) : String(reply || '');
			let n = parseInt((String(text).match(/\d+/) || ['0'])[0]);
			let pick = candidates[n - 1];
			return pick ? Object.assign({ byModel: true, score: 0 }, pick) : null;
		}
		catch (e) {
			Zotero.debug('AI.Evidence: model pick failed: ' + e);
			return null;
		}
	}
	
	// The sentences of a stretch of text, with at least a few content words
	function sentencesOf(text) {
		return (String(text || '').match(/[^.!?。！？]+[.!?。！？]*/g) || [])
			// A quote closed after the full stop belongs to the sentence before
			.map(s => s.replace(/\s+/g, ' ').trim().replace(/^["'”’)\]]+\s*/, ''))
			.filter(s => claimWords(s).size >= 3);
	}

	// Dice overlap of content words: a long sentence does not win by length alone
	function overlap(want, text) {
		let have = claimWords(text);
		if (!want.size || !have.size) {
			return 0;
		}
		let shared = 0;
		for (let w of want) {
			if (have.has(w)) {
				shared++;
			}
		}
		return 2 * shared / (want.size + have.size);
	}

	// How much of a claim a passage covers: a passage is a paragraph or two,
	// so its length says nothing against it
	function coverage(want, text) {
		if (!want.size) {
			return 0;
		}
		let have = claimWords(text);
		let shared = 0;
		for (let w of want) {
			if (have.has(w)) {
				shared++;
			}
		}
		return shared / want.size;
	}

	/**
	 * What to look for in the paper for a claim, given the passages the
	 * answer was written from, most exact first: the passage sentence the
	 * claim rests on (by shared words, else picked by the model -- an answer
	 * in Chinese about an English paper shares none), then the passage it is
	 * in, then the other passages. Every one is the paper's own text.
	 *
	 * @param {String} claim
	 * @param {String[]} passages
	 * @return {Promise<String[]>}
	 */
	this.quotesFor = async function (claim, passages) {
		passages = (passages || []).filter(p => typeof p == 'string' && p.trim());
		if (!passages.length) {
			return [];
		}
		let want = claimWords(claim);
		let sentences = [];
		for (let passage of passages) {
			for (let text of sentencesOf(passage)) {
				sentences.push({ text, passage, score: overlap(want, text) });
			}
		}
		let best = sentences.reduce((a, b) => (b.score > (a?.score ?? -1) ? b : a), null);
		if (!best || best.score < 0.3) {
			best = await askModel(claim, sentences.slice(0, 120));
		}
		let quotes = best ? [best.text, best.passage] : [];
		for (let passage of passages.slice().sort((a, b) => coverage(want, b) - coverage(want, a))) {
			if (!quotes.includes(passage)) {
				quotes.push(passage);
			}
		}
		return quotes;
	};

	// Citations as Context and Retrieval write them
	const CITATION = /\[((?:item|note):[A-Z0-9]{8}(?:#(?:p\d+|f\d+))?)\]/g;
	// What one citation keeps of the passages it was written from
	const PASSAGES_PER_CITATION = 3;

	/**
	 * The sentence of a Markdown answer that the citation at `at` closes:
	 * its paragraph up to there, citations and Markdown marks taken out,
	 * last sentence kept -- the same as the rendered answer's claimBefore().
	 *
	 * @param {String} answer
	 * @param {Integer} at
	 * @return {String}
	 */
	this.claimAt = function (answer, at) {
		let text = String(answer || '').slice(0, at);
		text = text.slice(text.lastIndexOf('\n') + 1)
			.replace(/\[(?:item|note):[A-Z0-9]{8}(?:#[pf]\d+)?\]|\[record:\d{1,2}\]/g, ' ')
			.replace(/^\s*(?:[-*+>]|\d+[.)]|#+)\s+/, '')
			.replace(/[*_`]+/g, '')
			.replace(/[[(（【]\s*[\])）】]/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();
		let sentences = text.match(/[^.!?。！？]+[.!?。！？]*/g) || [];
		let claim = sentences.pop() || '';
		if (claim.trim().length < 15 && sentences.length) {
			claim = sentences.pop() + claim;
		}
		return claim.trim();
	};

	/**
	 * Which retrieved passages each citation in an answer was written from,
	 * to keep with the answer: for every citation, the passage sharing most
	 * words with the sentence it closes; when none shares enough (another
	 * language), the first few the turn was given for that citation, for
	 * open() to choose among. Citations without passages (a whole paper in
	 * the prompt, a key the model made up) are left out.
	 *
	 * @param {String} answer - Markdown, as the model wrote it
	 * @param {Map|Object} index - the turn's citation index
	 * @return {Object|null} { "item:KEY#p3": [passage, ...] }, or null for none
	 */
	this.citedPassages = function (answer, index) {
		let get = id => (typeof index?.get == 'function' ? index.get(id) : index?.[id]);
		let out = {};
		let any = false;
		for (let match of String(answer || '').matchAll(CITATION)) {
			let passages = get(match[1])?.passages;
			if (!passages?.length) {
				continue;
			}
			let want = claimWords(this.claimAt(answer, match.index));
			let scored = passages.map(text => ({ text, score: coverage(want, text) }))
				.sort((a, b) => b.score - a.score);
			let chosen = scored[0].score >= 0.5
				? [scored[0].text]
				: passages.slice(0, PASSAGES_PER_CITATION);
			let kept = out[match[1]] ||= [];
			for (let text of chosen) {
				if (!kept.includes(text) && kept.length < PASSAGES_PER_CITATION) {
					kept.push(text);
				}
			}
			any = true;
		}
		return any ? out : null;
	};

	/**
	 * A page's text with its spaces taken out, and for each char left where
	 * it was: what the PDF puts a space between and what an extraction does
	 * differ (a line break, a gap in a table, CJK), and neither is the text.
	 */
	function squeeze(text) {
		let s = '';
		let at = [];
		for (let i = 0; i < text.length; i++) {
			if (text[i] != ' ') {
				s += text[i];
				at.push(i);
			}
		}
		return { s, at };
	}

	/**
	 * [start, end) of the quote in a page's text: whole, else from its
	 * opening to its closing words when both are there in order -- a
	 * passage's middle can differ from the page's (a footnote, a figure
	 * caption, two columns read in another order). Spaces do not count.
	 */
	function findSpan(text, needle) {
		let page = squeeze(text);
		let want = squeeze(needle).s;
		if (want.length < 12) {
			return null;
		}
		let span = (a, b) => [page.at[a], page.at[b - 1] + 1];
		let at = page.s.indexOf(want);
		if (at >= 0) {
			return span(at, at + want.length);
		}
		if (want.length < 60) {
			return null;
		}
		let size = Math.min(40, Math.floor(want.length / 4));
		let head = want.slice(0, size);
		let tail = want.slice(-size);
		let a = page.s.indexOf(head);
		let b = a >= 0 ? page.s.indexOf(tail, a + size) : -1;
		if (a >= 0 && b >= 0 && b + size - a < want.length * 1.6) {
			return span(a, b + size);
		}
		return null;
	}
	
	/**
	 * Scroll to the sentence and keep it lit until the reader is clicked.
	 * The reader's own navigate() lights a position for two seconds -- gone
	 * before the eye has found it on a full page of text.
	 */
	async function showEvidence(reader, position) {
		let view = reader._internalReader?._primaryView;
		let content = view?._iframeWindow;
		if (!view?.navigateToPosition || !content) {
			reader.navigate({ position });
			return;
		}
		let pos = Components.utils.cloneInto(position, content);
		view.navigateToPosition(pos, { block: 'center' });
		view._highlightedPosition = pos;
		view._render();
		let clear = () => {
			if (view._highlightedPosition === pos) {
				view._highlightedPosition = null;
				view._render();
			}
		};
		content.addEventListener('pointerdown', clear, { once: true, capture: true });
	}
};
