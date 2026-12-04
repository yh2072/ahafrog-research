"use strict";

describe("Ahafrog.AI.ScholarSearch", function () {
	describe("dedupe", function () {
		it("merges the same DOI from two sources, keeping the richer record", function () {
			let merged = Ahafrog.AI.ScholarSearch.dedupe([
				{ title: 'A Paper', doi: '10.1/abc', source: 'openalex',
					citations: 12, abstract: '' },
				{ title: 'A Paper', doi: '10.1/ABC', source: 'crossref',
					citations: 0, abstract: 'Long abstract' }
			]);
			assert.lengthOf(merged, 1);
			assert.equal(merged[0].citations, 12);
			assert.equal(merged[0].abstract, 'Long abstract');
		});

		it("fills a field only one source had", function () {
			let merged = Ahafrog.AI.ScholarSearch.dedupe([
				{ title: 'A Paper', doi: '10.1/abc', venue: '', year: 2024 },
				{ title: 'A Paper', doi: '10.1/abc', venue: 'A Journal', year: null }
			]);
			assert.lengthOf(merged, 1);
			assert.equal(merged[0].venue, 'A Journal');
			assert.equal(merged[0].year, 2024);
		});

		it("merges on normalised title when neither has a DOI", function () {
			let merged = Ahafrog.AI.ScholarSearch.dedupe([
				{ title: 'Attention Is All You Need', doi: '', source: 'arxiv' },
				{ title: 'attention is all you need!', doi: '', source: 'openalex' }
			]);
			assert.lengthOf(merged, 1);
		});

		it("keeps genuinely different papers apart", function () {
			let merged = Ahafrog.AI.ScholarSearch.dedupe([
				{ title: 'A Paper', doi: '10.1/abc', source: 'openalex' },
				{ title: 'Another Paper', doi: '10.1/def', source: 'openalex' }
			]);
			assert.lengthOf(merged, 2);
		});

		it("drops a record with neither DOI nor title", function () {
			let merged = Ahafrog.AI.ScholarSearch.dedupe([
				{ title: '', doi: '' },
				{ title: 'Real', doi: '' }
			]);
			assert.deepEqual(merged.map(p => p.title), ['Real']);
		});
	});

	describe("reconstructing an OpenAlex abstract", function () {
		it("puts each word back at its recorded position", function () {
			let text = Ahafrog.AI.ScholarSearch.abstractFromInvertedIndex({
				We: [0], train: [1], a: [2], sparse: [3, 5], model: [4]
			});
			assert.equal(text, 'We train a sparse model sparse');
		});

		it("returns empty for a shape it does not recognise", function () {
			assert.equal(Ahafrog.AI.ScholarSearch.abstractFromInvertedIndex(null), '');
			assert.equal(Ahafrog.AI.ScholarSearch.abstractFromInvertedIndex('nope'), '');
		});
	});

	describe("recall", function () {
		var stub;

		afterEach(function () {
			if (stub) {
				stub.restore();
				stub = null;
			}
		});

		it("returns results from the sources that answered", async function () {
			stub = sinon.stub(Zotero.HTTP, 'request');
			stub.withArgs('GET', sinon.match(/openalex/)).resolves({
				responseText: JSON.stringify({
					results: [{
						title: 'From OpenAlex',
						doi: 'https://doi.org/10.1/OA',
						publication_year: 2024,
						cited_by_count: 5,
						primary_location: { source: { display_name: 'A Journal' } },
						authorships: [{ author: { display_name: 'A Author' } }]
					}]
				})
			});
			stub.withArgs('GET', sinon.match(/crossref/)).rejects(new Error('503'));
			stub.withArgs('GET', sinon.match(/arxiv/)).rejects(new Error('timeout'));

			let papers = await Ahafrog.AI.ScholarSearch.recall('attention', { limit: 5 });
			assert.lengthOf(papers, 1);
			assert.equal(papers[0].title, 'From OpenAlex');
			assert.equal(papers[0].doi, '10.1/oa', "DOIs are bare and lowercased");
			assert.equal(papers[0].year, 2024);
			assert.equal(papers[0].venue, 'A Journal');
			assert.deepEqual(papers[0].authors, ['A Author']);
		});

		// One dead source must not sink the others. That is the whole reason
		// there are three.
		it("returns an empty array when every source fails", async function () {
			stub = sinon.stub(Zotero.HTTP, 'request').rejects(new Error('offline'));
			assert.deepEqual(await Ahafrog.AI.ScholarSearch.recall('x'), []);
		});

		it("asks every source", async function () {
			stub = sinon.stub(Zotero.HTTP, 'request').rejects(new Error('offline'));
			await Ahafrog.AI.ScholarSearch.recall('x');
			let urls = stub.getCalls().map(c => c.args[1]).join(' ');
			assert.match(urls, /openalex/);
			assert.match(urls, /crossref/);
			assert.match(urls, /arxiv/);
		});
	});
});
