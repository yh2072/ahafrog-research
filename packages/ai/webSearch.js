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
 * Answer from the literature rather than from the user's library.
 *
 * Four stages: turn the question into an English search phrase, recall widely,
 * rank by similarity to that phrase, and synthesise an answer that cites the
 * shortlist by number. The papers come back in the order they were given to the
 * model, so the pane resolves [n] as papers[n - 1] with no lookup table.
 * Records from scientific databases (Ahafrog.AI.Connectors) are cited
 * [record:i], records[i - 1], as the library chat cites them.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.WebSearch = new function () {
	// Enough for the model to have real choice, few enough that the abstracts
	// fit alongside the question
	const SHORTLIST = 8;
	const RECALL = 24;

	/**
	 * @param {String} question
	 * @param {Object} [options] - { onToken, signal }
	 * @return {Promise<Object>} { text, papers, records } -- papers are cited
	 *     [1]..[p] and database records [record:1]..[record:r], in the order given
	 */
	this.answer = async function (question, { onToken, signal } = {}) {
		// The databases run beside the literature, not after it: they need the
		// question, not the topic phrase, and the slower of the two sets the
		// wait. A failed lookup is an empty list, never a failed answer
		let [papers, records] = await Promise.all([
			_recallPapers(question, signal),
			Ahafrog.AI.Connectors.consult(question, { signal }).catch((e) => {
				Zotero.debug(`AI: database lookups failed (${e})`, 2);
				return [];
			})
		]);

		let listing = [
			...papers.map((paper, i) => `[${i + 1}] ${paper.title} `
				+ `(${paper.year || 'n.d.'}, ${paper.venue || 'unknown venue'})\n`
				+ `${(paper.abstract || '').slice(0, 600)}`),
			// The same [record:N] the library chat cites, so one renderer
			// links both
			...(records.length ? [Ahafrog.AI.Prompts.recordListing(records)] : [])
		].join('\n\n');

		let text = await Ahafrog.AI.Provider.chat({
			messages: [
				{
					role: 'system',
					content: 'Answer the question from the sources below: '
						+ 'numbered papers, and records from scientific databases. '
						+ 'Cite a paper as [n] and a record as [record:n], using '
						+ 'exactly the numbering given. Never cite anything that '
						+ 'is not on the list. Prefer a database '
						+ 'record for a curated fact (a function, a mechanism, a '
						+ 'trial status, an association) and papers for findings '
						+ 'and interpretation. If the sources do not answer the '
						+ 'question, say so plainly. Answer in the '
						+ "question's language."
				},
				{
					role: 'user',
					content: listing
						? `${question}\n\n${listing}`
						: `${question}\n\n(No sources were found.)`
				}
			],
			onToken,
			signal
		});

		return { text: Ahafrog.AI.Chat.stripThinking(text), papers, records };
	};

	async function _recallPapers(question, signal) {
		let topic = await _topicPhrase(question, signal);
		let papers = await Ahafrog.AI.ScholarSearch.recall(topic, {
			limit: RECALL, signal
		});
		return _rank(topic, papers, signal);
	}

	/**
	 * A short English phrase to search on.
	 *
	 * Not the raw question: a question asked in Chinese still has to search
	 * English literature, and a conversational sentence makes a poor query.
	 */
	async function _topicPhrase(question, signal) {
		try {
			let text = await Ahafrog.AI.Provider.chat({
				messages: [
					{
						role: 'system',
						content: 'Rewrite the question as a short English search '
							+ 'phrase for an academic database. Five words or '
							+ 'fewer. Output the phrase alone, no quotes, no '
							+ 'punctuation, no preamble.'
					},
					{ role: 'user', content: question }
				],
				maxTokens: 60,
				signal
			});
			let phrase = Ahafrog.AI.Chat.stripThinking(text).split('\n')[0].trim();
			return phrase || question;
		}
		catch (e) {
			// Searching the raw question is worse than searching a good phrase,
			// and far better than not searching
			Zotero.debug(`AI: topic extraction failed (${e}); searching the question`, 2);
			return question;
		}
	}

	/**
	 * Order by similarity to the topic, keeping recall order if embedding is
	 * unavailable.
	 */
	async function _rank(topic, papers, signal) {
		if (papers.length <= 1) {
			return papers;
		}
		try {
			let texts = papers.map(
				paper => `${paper.title}\n${(paper.abstract || '').slice(0, 600)}`
			);
			let vectors = await Ahafrog.AI.Provider.embed([topic, ...texts], { signal });
			let [queryVector, ...paperVectors] = vectors;
			return papers
				.map((paper, i) => ({
					paper,
					score: _cosine(queryVector, paperVectors[i])
				}))
				.sort((a, b) => b.score - a.score)
				.slice(0, SHORTLIST)
				.map(scored => scored.paper);
		}
		catch (e) {
			Zotero.debug(`AI: ranking unavailable (${e}); keeping recall order`, 2);
			return papers.slice(0, SHORTLIST);
		}
	}

	function _cosine(a, b) {
		if (!a || !b || a.length !== b.length) {
			return 0;
		}
		let dot = 0;
		let na = 0;
		let nb = 0;
		for (let i = 0; i < a.length; i++) {
			dot += a[i] * b[i];
			na += a[i] * a[i];
			nb += b[i] * b[i];
		}
		return (na && nb) ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
	}
};
