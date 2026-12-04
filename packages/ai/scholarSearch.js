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
 * Recall from the scholarly record: OpenAlex, Crossref and arXiv.
 *
 * All three are free and need no key, which is what makes this usable without
 * asking the user to sign up for anything, and reachable from mainland China
 * without a proxy. Between them they cover most of the literature, and their
 * records carry DOIs -- which matters here beyond citation formatting, because
 * a DOI is what lets a search result become a real library item.
 *
 * This module only fetches and normalises. Ranking and answering live in
 * Ahafrog.AI.WebSearch, so a change to one source's response format breaks one
 * small, well-tested thing.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.ScholarSearch = new function () {
	// Long enough for a slow mirror, short enough that one stalled source does
	// not hold the answer hostage
	const TIMEOUT = 10000;

	/**
	 * OpenAlex and Crossref both ask for an identifying User-Agent and give a
	 * faster rate-limit pool in return.
	 */
	function _userAgent() {
		return `AhaFrog-Research/${Zotero.version} (https://github.com/zotero/zotero)`;
	}

	async function _getJSON(url, signal) {
		let response = await Zotero.HTTP.request('GET', url, {
			timeout: TIMEOUT,
			responseType: 'text',
			headers: { 'User-Agent': _userAgent() },
			signal
		});
		return JSON.parse(response.responseText);
	}

	function _bareDOI(doi) {
		return String(doi || '')
			.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
			.trim()
			.toLowerCase();
	}

	/**
	 * OpenAlex ships abstracts as {word: [positions]} rather than as text.
	 *
	 * @param {Object} index
	 * @return {String} '' for anything that is not that shape
	 */
	this.abstractFromInvertedIndex = function (index) {
		if (!index || typeof index !== 'object' || Array.isArray(index)) {
			return '';
		}
		let words = [];
		for (let [word, positions] of Object.entries(index)) {
			if (!Array.isArray(positions)) {
				continue;
			}
			for (let position of positions) {
				if (Number.isInteger(position)) {
					words[position] = word;
				}
			}
		}
		return words.filter(word => word !== undefined).join(' ');
	};

	async function _openalex(query, limit, signal) {
		let url = 'https://api.openalex.org/works?search='
			+ encodeURIComponent(query) + '&per-page=' + limit;
		let data = await _getJSON(url, signal);
		return (data.results || []).map(work => ({
			title: work.title || '',
			authors: (work.authorships || [])
				.map(a => a.author && a.author.display_name)
				.filter(name => name),
			year: work.publication_year || null,
			venue: (work.primary_location
				&& work.primary_location.source
				&& work.primary_location.source.display_name) || '',
			doi: _bareDOI(work.doi),
			url: work.doi || (work.primary_location && work.primary_location.landing_page_url) || '',
			abstract: this.abstractFromInvertedIndex(work.abstract_inverted_index),
			citations: work.cited_by_count || 0,
			source: 'openalex'
		}));
	}

	async function _crossref(query, limit, signal) {
		let url = 'https://api.crossref.org/works?query='
			+ encodeURIComponent(query) + '&rows=' + limit;
		let data = await _getJSON(url, signal);
		return ((data.message && data.message.items) || []).map(work => ({
			// title and container-title are arrays here, not strings
			title: (work.title && work.title[0]) || '',
			authors: (work.author || [])
				.map(a => [a.given, a.family].filter(part => part).join(' '))
				.filter(name => name),
			year: (work.issued
				&& work.issued['date-parts']
				&& work.issued['date-parts'][0]
				&& work.issued['date-parts'][0][0]) || null,
			venue: (work['container-title'] && work['container-title'][0]) || '',
			doi: _bareDOI(work.DOI),
			url: work.URL || '',
			abstract: String(work.abstract || '').replace(/<[^>]+>/g, '').trim(),
			citations: work['is-referenced-by-count'] || 0,
			source: 'crossref'
		}));
	}

	async function _arxiv(query, limit, signal) {
		let url = 'https://export.arxiv.org/api/query?search_query=all:'
			+ encodeURIComponent(query) + '&max_results=' + limit;
		let response = await Zotero.HTTP.request('GET', url, {
			timeout: TIMEOUT,
			responseType: 'text',
			headers: { 'User-Agent': _userAgent() },
			signal
		});
		// Parsed, not regexed: an Atom feed carries entities and nested tags
		// that a pattern would mangle
		let doc = new DOMParser().parseFromString(response.responseText, 'text/xml');
		let entries = [...doc.getElementsByTagName('entry')];
		let text = (entry, tag) => {
			let node = entry.getElementsByTagName(tag)[0];
			return node ? node.textContent.replace(/\s+/g, ' ').trim() : '';
		};
		return entries.map(entry => ({
			title: text(entry, 'title'),
			authors: [...entry.getElementsByTagName('author')]
				.map(author => text(author, 'name'))
				.filter(name => name),
			year: parseInt(text(entry, 'published').slice(0, 4)) || null,
			venue: 'arXiv',
			doi: _bareDOI(text(entry, 'arxiv:doi')),
			url: text(entry, 'id'),
			abstract: text(entry, 'summary'),
			citations: 0,
			source: 'arxiv'
		}));
	}

	/**
	 * @param {String} query
	 * @param {Object} [options] - { limit, signal }
	 * @return {Promise<Object[]>} deduped papers; [] if every source failed
	 */
	this.recall = async function (query, { limit = 20, signal } = {}) {
		// allSettled, not all: one dead source must not sink the others
		let settled = await Promise.allSettled([
			_openalex.call(this, query, limit, signal),
			_crossref(query, limit, signal),
			_arxiv(query, limit, signal)
		]);
		let papers = [];
		for (let result of settled) {
			if (result.status === 'fulfilled') {
				papers.push(...result.value);
			}
			else {
				Zotero.debug(`AI: a scholarly source failed: ${result.reason}`, 2);
			}
		}
		return this.dedupe(papers);
	};

	/**
	 * Merge records for the same paper, field by field.
	 *
	 * Field by field rather than keep-one-record: OpenAlex tends to have the
	 * citation count and Crossref the better abstract, so discarding either
	 * whole record loses something the other had.
	 *
	 * @param {Object[]} papers
	 * @return {Object[]}
	 */
	this.dedupe = function (papers) {
		let byKey = new Map();
		for (let paper of papers) {
			let key = paper.doi
				? paper.doi.toLowerCase()
				: String(paper.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
			if (!key) {
				continue;
			}
			let existing = byKey.get(key);
			if (!existing) {
				byKey.set(key, { ...paper });
				continue;
			}
			if ((paper.abstract || '').length > (existing.abstract || '').length) {
				existing.abstract = paper.abstract;
			}
			if ((paper.citations || 0) > (existing.citations || 0)) {
				existing.citations = paper.citations;
			}
			for (let field of ['doi', 'url', 'venue', 'year']) {
				if (!existing[field] && paper[field]) {
					existing[field] = paper[field];
				}
			}
		}
		return [...byKey.values()];
	};
};
