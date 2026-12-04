"use strict";

/* eslint-disable camelcase -- the APIs' and MCP's own wire names */

describe("Ahafrog.PaperSearch", function () {
	this.timeout(60000);
	var PS;

	// -- Fake scholarly APIs: no test may touch the network --------------------

	function invertedIndex(text) {
		let index = {};
		text.split(' ').forEach((word, i) => {
			(index[word] = index[word] || []).push(i);
		});
		return index;
	}

	const OPENALEX = {
		results: [
			{
				title: 'Sleep spindles and creative insight',
				doi: 'https://doi.org/10.5555/sleep.1',
				publication_year: 2021,
				primary_location: { source: { display_name: 'Sleep' } },
				authorships: [{ author: { display_name: 'Ada Lovelace' } }],
				abstract_inverted_index: invertedIndex('Short abstract.'),
				cited_by_count: 120
			},
			{
				title: 'REM sleep and associative networks',
				doi: 'https://doi.org/10.5555/rem.2',
				publication_year: 2023,
				primary_location: { source: { display_name: 'PNAS' } },
				authorships: [{ author: { display_name: 'Grace Hopper' } }],
				abstract_inverted_index: invertedIndex('REM sleep primes remote associations.'),
				cited_by_count: 50,
				open_access: { oa_url: 'https://example.org/rem.pdf' }
			}
		]
	};

	const CROSSREF = {
		message: {
			items: [
				{
					DOI: '10.5555/SLEEP.1',
					title: ['Sleep Spindles and Creative Insight'],
					author: [{ given: 'Ada', family: 'Lovelace' }],
					issued: { 'date-parts': [[2021]] },
					'container-title': ['Sleep'],
					abstract: '<jats:p>A much longer abstract that Crossref had and OpenAlex did not.</jats:p>',
					'is-referenced-by-count': 80
				},
				{
					DOI: '10.5555/owned.3',
					title: ['Incubation effects in problem solving, revisited'],
					author: [{ given: 'Alan', family: 'Turing' }],
					issued: { 'date-parts': [[2019]] },
					'container-title': ['Psychological Bulletin'],
					'is-referenced-by-count': 300
				}
			]
		}
	};

	var httpCalls;

	function reply(status, body) {
		return {
			status,
			responseText: body === undefined ? '' : JSON.stringify(body),
			getResponseHeader: () => null
		};
	}

	// routes: [[RegExp, body or (url) => body or reply()]], tried before
	// the defaults
	function stubHTTP({ routes = [], crossref = CROSSREF } = {}) {
		httpCalls = [];
		return sinon.stub(Zotero.HTTP, 'request').callsFake(async (method, url) => {
			httpCalls.push(url);
			for (let [pattern, body] of routes) {
				if (pattern.test(url)) {
					let answer = typeof body == 'function' ? body(url) : body;
					return answer?.responseText === undefined ? reply(200, answer) : answer;
				}
			}
			if (url.startsWith('https://api.openalex.org/')) {
				// Honours the one filter the tests lean on, as the real API would
				let min = url.match(/cited_by_count:>(\d+)/);
				return reply(200, min
					? { results: OPENALEX.results.filter(w => w.cited_by_count > +min[1]) }
					: OPENALEX);
			}
			if (url.startsWith('https://api.crossref.org/')) {
				return reply(200, crossref);
			}
			if (url.startsWith('https://api.semanticscholar.org/')) {
				// The keyless pool is often exhausted; that must not cost the
				// user the other two sources
				return reply(429, { message: 'Too Many Requests' });
			}
			throw new Error('Unexpected request in test: ' + url);
		});
	}

	// The model: queries for the query prompt, scores for the ranking prompt
	function stubModel() {
		sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true);
		return sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ messages }) => {
			let system = messages[0].content;
			let user = messages[1].content;
			if (/keyword queries/.test(system)) {
				return '```json\n["sleep creativity", "REM incubation"]\n```';
			}
			let scores = [];
			for (let [, n, title] of user.matchAll(/^\[(\d+)\] (.+?) \(/gm)) {
				if (/REM/.test(title)) {
					scores.push({ n: +n, score: 9, why: '讨论 REM 睡眠如何促进远距离联想' });
				}
				else if (/spindles/i.test(title)) {
					scores.push({ n: +n, score: 7, why: '纺锤波与顿悟' });
				}
				else {
					scores.push({ n: +n, score: 3, why: '相关性一般' });
				}
			}
			return 'Here you go:\n' + JSON.stringify(scores);
		});
	}

	before(function () {
		PS = Ahafrog.PaperSearch;
	});

	afterEach(function () {
		sinon.restore();
	});

	describe("steps", function () {
		it("should turn a description into the model's queries, fences and all", async function () {
			stubModel();
			let { queries, model } = await PS.generateQueries('睡眠怎么影响创造力');
			assert.isTrue(model);
			assert.deepEqual(queries, ['sleep creativity', 'REM incubation']);
		});

		it("should search the description itself when there is no model", async function () {
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(false);
			let chat = sinon.stub(Ahafrog.AI.Provider, 'chat');
			let { queries, model } = await PS.generateQueries('sleep and creativity');
			assert.isFalse(model);
			assert.deepEqual(queries, ['sleep and creativity']);
			assert.isFalse(chat.called);
		});

		it("should merge results across sources and queries, and report a rate-limited source", async function () {
			stubHTTP();
			let { papers, failed } = await PS.search(['sleep creativity', 'REM incubation']);
			assert.lengthOf(papers, 3, 'one per DOI, whatever the case');
			let spindles = papers.find(p => p.doi == '10.5555/sleep.1');
			assert.sameMembers(spindles.sources, ['openalex', 'crossref']);
			assert.sameMembers(spindles.queries, ['sleep creativity', 'REM incubation']);
			assert.include(spindles.abstract, 'much longer', 'the longer abstract wins');
			assert.equal(spindles.citations, 120);
			let rem = papers.find(p => p.doi == '10.5555/rem.2');
			assert.equal(rem.pdfURL, 'https://example.org/rem.pdf');

			assert.lengthOf(failed, 2);
			assert.isTrue(failed.every(f => f.source == 'semanticscholar' && f.rateLimited));
			// Retried once, then not asked again for the second query
			assert.lengthOf(httpCalls.filter(u => u.includes('semanticscholar')), 2);
		});

		it("should mark papers already in the library, by DOI and by title", async function () {
			let byDOI = await createDataObject('item', { title: 'Something else entirely' });
			byDOI.setField('DOI', '10.5555/OWNED.3');
			await byDOI.saveTx();
			let byTitle = await createDataObject('item', { title: 'REM Sleep and Associative Networks' });
			let papers = [
				{ title: 'Incubation effects', doi: '10.5555/owned.3' },
				{ title: 'REM sleep and associative networks!', doi: '' },
				{ title: 'Brand new paper on sleep', doi: '10.5555/new.9' }
			];
			await PS.markInLibrary(papers);
			assert.equal(papers[0].inLibrary, byDOI.id);
			assert.equal(papers[1].inLibrary, byTitle.id);
			assert.isNull(papers[2].inLibrary);
			await byDOI.eraseTx();
			await byTitle.eraseTx();
		});

		it("should rank with a reason per paper, and keep search order without a model", async function () {
			let papers = [
				{ title: 'Sleep spindles and creative insight', position: 0, citations: 120 },
				{ title: 'REM sleep and associative networks', position: 1, citations: 50 }
			];
			stubModel();
			let ranked = await PS.rank('睡眠与创造力', papers);
			assert.isTrue(ranked.model);
			assert.equal(ranked.papers[0].title, 'REM sleep and associative networks');
			assert.equal(ranked.papers[0].score, 9);
			assert.include(ranked.papers[0].why, 'REM');

			sinon.restore();
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(false);
			let plain = await PS.rank('x', papers);
			assert.isFalse(plain.model);
			assert.equal(plain.papers[0].title, 'Sleep spindles and creative insight');
			assert.equal(plain.papers[0].why, '');
		});
	});

	describe("accuracy", function () {
		it("should not merge different papers that share a title", function () {
			let papers = PS.dedupe([
				// LeCun's review and Goodfellow's book: one title, two papers
				{ title: 'Deep learning', doi: '10.1038/nature14539', year: 2015, authors: ['Yann LeCun'], citations: 60000, sources: ['openalex'] },
				{ title: 'Deep Learning', doi: '10.7551/mitpress/11171.001.0001', year: 2016, authors: ['Ian Goodfellow'], citations: 30000, sources: ['crossref'] },
				// Thousands of chapters are called this
				{ title: 'Introduction', year: 2002, sources: ['crossref'] },
				{ title: 'Introduction', year: 2002, sources: ['semanticscholar'] },
				// No DOI on one side, but another first author
				{ title: 'Sleep and the consolidation of declarative memory', year: 2010, authors: ['A. Smith'], sources: ['openalex'] },
				{ title: 'Sleep and the consolidation of declarative memory', year: 2010, authors: ['B. Jones'], sources: ['semanticscholar'] },
				// Same title, decades apart
				{ title: 'A theory of human motivation and its measurement', year: 1943, sources: ['openalex'] },
				{ title: 'A theory of human motivation and its measurement', year: 2019, sources: ['crossref'] }
			]);
			assert.lengthOf(papers, 8);
			let lecun = papers.find(p => p.doi == '10.1038/nature14539');
			assert.equal(lecun.year, 2015);
			assert.equal(lecun.citations, 60000);
			assert.deepEqual(lecun.authors, ['Yann LeCun']);
		});

		it("should merge a preprint into its article, keeping the article's DOI and year", function () {
			let papers = PS.dedupe([
				{ title: 'Immune correlates analysis of the mRNA-1273 COVID-19 vaccine efficacy trial', doi: '10.1101/2021.08.09.21261290', year: 2021, authors: ['Peter B. Gilbert'], venue: 'medRxiv', isPreprint: true, sources: ['semanticscholar'] },
				{ title: 'Immune Correlates Analysis of the mRNA-1273 COVID-19 Vaccine Efficacy Trial', doi: '10.1126/science.abm3425', year: 2022, authors: ['Gilbert, Peter B.'], venue: 'Science', isPreprint: false, sources: ['crossref'] },
				// Same author, same title, no DOI on one side: one paper
				{ title: 'Sleep and the consolidation of declarative memory', year: 2010, authors: ['A. Smith'], sources: ['openalex'] },
				{ title: 'Sleep and the Consolidation of Declarative Memory.', year: 2011, authors: ['Alice Smith'], abstract: 'From S2.', sources: ['semanticscholar'] }
			]);
			assert.lengthOf(papers, 2);
			let article = papers.find(p => p.venue == 'Science');
			assert.equal(article.doi, '10.1126/science.abm3425');
			assert.equal(article.preprintDOI, '10.1101/2021.08.09.21261290');
			assert.equal(article.year, 2022);
			assert.isFalse(article.isPreprint);
			assert.sameMembers(article.sources, ['semanticscholar', 'crossref']);
			assert.equal(papers.find(p => p.year == 2010).abstract, 'From S2.');
		});

		it("should drop what is not a paper, strip markup, and flag retractions", async function () {
			stubHTTP({
				routes: [[/api\.openalex\.org\/works\?search/, {
					results: [
						{ title: 'Gene drive in <i>Drosophila</i> &amp; mosquitoes', doi: 'https://doi.org/10.5555/gd.1', publication_year: 2020, is_retracted: true, type: 'article' },
						{ title: 'Front Matter', doi: 'https://doi.org/10.5555/fm.1', publication_year: 2020, type: 'paratext' }
					]
				}]],
				crossref: { message: { items: [
					{ DOI: '10.5555/supp.1', title: ['Supplementary file 2'], type: 'component' },
					{ DOI: '10.5555/grant.1', title: ['Sleep and memory'], type: 'grant' },
					{ DOI: '10.5555/review.1', title: ['Review of: "Gene drive"'], type: 'peer-review' },
					{ DOI: '10.5555/book.14', title: ['Bibliography'], type: 'book-chapter' },
					{ DOI: '10.5555/notitle', title: [], type: 'journal-article' },
					{ DOI: '10.5555/GD.1', title: ['Gene drive in <i>Drosophila</i> and mosquitoes'], type: 'journal-article', abstract: '<jats:title>Abstract</jats:title><jats:p>Drives &lt;spread&gt; fast.</jats:p>' }
				] } }
			});
			let { papers } = await PS.search(['gene drive']);
			assert.lengthOf(papers, 1);
			assert.equal(papers[0].title, 'Gene drive in Drosophila & mosquitoes');
			assert.equal(papers[0].abstract, 'Drives <spread> fast.');
			assert.isTrue(papers[0].retracted);
		});

		it("should prefer OpenAlex's PDF link over its landing page", function () {
			let record = PS.fromOpenAlex({
				title: 'x',
				open_access: { is_oa: true, oa_url: 'https://repo.example.org/handle/1' },
				best_oa_location: { pdf_url: 'https://repo.example.org/bitstream/1.pdf' }
			});
			assert.equal(record.pdfURL, 'https://repo.example.org/bitstream/1.pdf');
		});

		it("should not take an attachment, or another DOI's paper, as already in the library", async function () {
			let parent = await createDataObject('item', { title: 'Unrelated parent' });
			let attachment = await importFileAttachment('test.pdf', { parentItemID: parent.id });
			attachment.setField('title', 'Attention is all you need in transformers');
			await attachment.saveTx();
			let other = await createDataObject('item', { title: 'Deep learning for the working scientist' });
			other.setField('DOI', '10.7551/other.1');
			await other.saveTx();
			let papers = [
				{ title: 'Attention is all you need in transformers', doi: '' },
				{ title: 'Deep Learning for the Working Scientist', doi: '10.1038/different.2' },
				{ title: 'Deep learning for the working scientist', doi: '10.48550/arxiv.1234.5678' }
			];
			await PS.markInLibrary(papers);
			assert.isNull(papers[0].inLibrary, 'an attachment is not the paper');
			assert.isNull(papers[1].inLibrary, 'same title, another DOI');
			assert.equal(papers[2].inLibrary, other.id, 'its preprint is the same paper');
			await parent.eraseTx();
			await other.eraseTx();
		});

		it("should keep the judgments a cut-off ranking reply did finish", async function () {
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true);
			sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(
				'[{"n": 2, "score": 9, "why": "best"}, {"n": 1, "score": 4, "why": "ok"}, {"n": 3, "sco'
			);
			let ranked = await PS.rank('x', [
				{ title: 'A', position: 0 },
				{ title: 'B', position: 1 },
				{ title: 'C', position: 2 }
			]);
			assert.isTrue(ranked.model);
			assert.deepEqual(ranked.papers.map(p => p.title), ['B', 'A', 'C']);
			assert.isNull(ranked.papers[2].score);
		});
	});

	describe("network", function () {
		it("should retry a gateway error once, and say 'no connection' for no answer", async function () {
			let calls = 0;
			sinon.stub(Zotero.Promise, 'delay').resolves();
			sinon.stub(Zotero.HTTP, 'request').callsFake(async (method, url) => {
				if (url.includes('openalex')) {
					calls++;
					return calls == 1 ? reply(503) : reply(200, OPENALEX);
				}
				return reply(0);
			});
			let { papers, failed } = await PS.search(['sleep'], { sources: ['openalex', 'crossref'] });
			assert.equal(calls, 2);
			assert.lengthOf(papers, 2);
			assert.lengthOf(failed, 1);
			assert.equal(failed[0].error, 'no connection');
			assert.isFalse(failed[0].rateLimited);
		});

		it("should abort requests in flight when the search is cancelled", async function () {
			let cancelled = 0;
			sinon.stub(Zotero.HTTP, 'request').callsFake((method, url, { cancellerReceiver }) => new Promise((resolve, reject) => {
				// Never answers on its own, like a server that has gone quiet
				cancellerReceiver(() => {
					cancelled++;
					reject(new Zotero.HTTP.CancelledException());
				});
			}));
			let controller = new AbortController();
			let started = Date.now();
			let search = PS.search(['sleep'], { signal: controller.signal });
			setTimeout(() => controller.abort(), 50);
			let error = await search.catch(e => e);
			assert.equal(error.name, 'AbortError');
			assert.equal(cancelled, 3, 'one request per source was in flight');
			assert.isBelow(Date.now() - started, 2000);
		});

		it("should hide retracted papers and count them", async function () {
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(false);
			stubHTTP({ routes: [[/api\.openalex\.org\/works\?search/, {
				results: [{ ...OPENALEX.results[0], is_retracted: true }, OPENALEX.results[1]]
			}]] });
			let found = await PS.find('sleep', ['sleep'], { filters: {} });
			// Crossref's copy of the retracted paper says nothing of it; one
			// source knowing is enough
			assert.notInclude(found.papers.map(p => p.doi), '10.5555/sleep.1');
			assert.include(found.papers.map(p => p.doi), '10.5555/rem.2');
			assert.equal(found.report.retracted, 1);
		});
	});

	describe("source API keys", function () {
		afterEach(async function () {
			for (let source of PS.SOURCES) {
				await PS.setSourceKey(source, '');
			}
		});

		it("should keep a key per source, encrypted, and clear it", async function () {
			assert.equal(await PS.getSourceKey('openalex'), '');
			await PS.setSourceKey('openalex', '  oa-key-1  ');
			await PS.setSourceKey('semanticscholar', 's2-key');
			assert.equal(await PS.getSourceKey('openalex'), 'oa-key-1');
			assert.equal(await PS.getSourceKey('semanticscholar'), 's2-key');
			let login = Services.logins.findLogins('chrome://zotero', null, 'Ahafrog Paper Search (encrypted)')
				.find(l => l.username == 'API Key:openalex');
			assert.notInclude(login.password, 'oa-key-1', 'not stored in the clear');
			await PS.setSourceKey('openalex', 'oa-key-2');
			assert.equal(await PS.getSourceKey('openalex'), 'oa-key-2');
			await PS.setSourceKey('openalex', '');
			assert.equal(await PS.getSourceKey('openalex'), '');
		});

		it("should send each source its key the way it asks for it", async function () {
			await PS.setSourceKey('openalex', 'oa key');
			await PS.setSourceKey('semanticscholar', 's2-key');
			await PS.setSourceKey('crossref', 'plus-token');
			let seen = {};
			sinon.stub(Zotero.HTTP, 'request').callsFake(async (method, url, { headers }) => {
				let source = PS.SOURCES.find(s => url.includes(s == 'semanticscholar' ? 'semanticscholar' : s));
				seen[source] = { url, headers };
				return reply(200, source == 'crossref' ? CROSSREF : source == 'openalex' ? OPENALEX : { data: [] });
			});
			let { failed } = await PS.search(['sleep']);
			assert.lengthOf(failed, 0);
			assert.include(seen.openalex.url, '&api_key=oa%20key');
			assert.notProperty(seen.openalex.headers, 'x-api-key');
			assert.equal(seen.semanticscholar.headers['x-api-key'], 's2-key');
			assert.notInclude(seen.semanticscholar.url, 'api_key');
			assert.equal(seen.crossref.headers['Crossref-Plus-API-Token'], 'Bearer plus-token');
		});

		it("should say a refused key is the key's fault, and send nothing without one", async function () {
			await PS.setSourceKey('semanticscholar', 'wrong');
			let urls = [];
			sinon.stub(Zotero.HTTP, 'request').callsFake(async (method, url, { headers }) => {
				urls.push([url, headers]);
				return url.includes('semanticscholar') ? reply(403, { message: 'Forbidden' }) : reply(200, OPENALEX);
			});
			let { failed } = await PS.search(['sleep'], { sources: ['openalex', 'semanticscholar'] });
			assert.lengthOf(failed, 1);
			assert.isTrue(failed[0].badKey);
			let [oaURL, oaHeaders] = urls.find(([u]) => u.includes('openalex'));
			assert.notInclude(oaURL, 'api_key');
			assert.notProperty(oaHeaders, 'x-api-key');
		});
	});

	describe("by title", function () {
		const TITLE = 'Attention is all you need';

		// Each source's title search: one record with the title asked for,
		// the rest only sharing its words
		function titleRoutes({ match = true } = {}) {
			let named = {
				id: 'https://openalex.org/W2963403868',
				title: 'Attention Is All You Need',
				doi: 'https://doi.org/10.48550/arxiv.1706.03762',
				type: 'preprint',
				publication_year: 2017,
				authorships: [{ author: { display_name: 'Ashish Vaswani' } }],
				cited_by_count: 100000
			};
			return [
				[/api\.openalex\.org\/works\?filter=title\.search:/, { results: [
					...(match ? [named] : []),
					// The same main title, another paper: not marked once
					// the paper itself is found
					{
						id: 'https://openalex.org/W4',
						title: 'Attention is all you need: utilizing attention in AI-enabled drug discovery',
						doi: 'https://doi.org/10.5555/drugs',
						publication_year: 2023,
						authorships: [{ author: { display_name: 'Yang Zhang' } }],
						cited_by_count: 385
					},
					{
						id: 'https://openalex.org/W3',
						title: 'Attention is not all you need: pure attention loses rank doubly exponentially',
						doi: 'https://doi.org/10.5555/notall',
						publication_year: 2021,
						authorships: [{ author: { display_name: 'Yihe Dong' } }],
						cited_by_count: 300
					}
				] }],
				// Semantic Scholar's answer to "no paper has this title"
				[/\/paper\/search\/match\?/, () => reply(404, { error: 'Title match not found' })],
				[/api\.crossref\.org\/works\?query\.bibliographic=/, { message: { items: [{
					DOI: '10.5555/we-need',
					title: ['Is attention all we need?'],
					issued: { 'date-parts': [[2020]] }
				}] } }]
			];
		}

		function stubTitleHTTP(options) {
			return stubHTTP({ routes: titleRoutes(options) });
		}

		it("should tell a title from a description", function () {
			assert.equal(PS.titleOf(TITLE), TITLE);
			assert.equal(PS.titleOf('  Sleep spindles and creative insight  '), 'Sleep spindles and creative insight');
			assert.equal(PS.titleOf('"Deep learning"'), 'Deep learning', 'quotes say so outright');
			assert.equal(PS.titleOf('《睡眠与创造力》'), '睡眠与创造力');
			assert.equal(PS.titleOf('睡眠剥夺对创造性问题解决的影响'), '睡眠剥夺对创造性问题解决的影响');
			assert.equal(PS.titleOf('sleep'), '', 'one word is a keyword');
			assert.equal(PS.titleOf('find papers about sleep and creativity'), '');
			assert.equal(PS.titleOf('睡眠如何影响创造力，最好是实验研究'), '');
			assert.equal(PS.titleOf('帮我找睡眠与创造力的论文'), '');
			assert.equal(PS.titleOf('Sleep and creativity\nand also memory consolidation'), '');
		});

		it("should match a title past case, accents, punctuation and a subtitle", function () {
			assert.equal(PS.titleMatch(TITLE, 'Attention Is All You Need'), 'exact');
			assert.equal(PS.titleMatch('Étude sur la mémoire épisodique', 'etude sur la memoire episodique'), 'exact');
			assert.equal(PS.titleMatch('Pre-training of deep bidirectional transformers', 'Pretraining of Deep Bidirectional Transformers.'), 'exact');
			assert.equal(PS.titleMatch('睡眠与创造力的关系研究', '睡眠与创造力的关系研究。'), 'exact');
			assert.equal(PS.titleMatch('BERT: Pre-training of deep bidirectional transformers', 'BERT'), null, 'too short a main title to stand for it');
			assert.equal(PS.titleMatch(TITLE, 'Attention is all you need: a tutorial'), 'near', 'with a subtitle');
			assert.equal(PS.titleMatch('Sleep spindles and creative insight in older adults', 'Sleep spindles and creative insight in older adult'), 'near', 'a typo apart');
			assert.equal(PS.titleMatch('Deep learning', 'Deep leaning'), null, 'a short title must be exact');
			assert.equal(PS.titleMatch(TITLE, 'Attention is not all you need: pure attention loses rank'), null);
			assert.equal(PS.titleMatch(TITLE, 'Is attention all we need?'), null);
		});

		it("should put the paper with that title first, past the filters, and keep the keyword results", async function () {
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(false);
			sinon.stub(Zotero.Promise, 'delay').resolves();
			stubTitleHTTP();
			let found = await PS.find(TITLE, ['sleep creativity'], { filters: { excludePreprints: true } });

			assert.include(httpCalls.find(u => u.includes('title.search:')), 'Attention%20is%20all%20you%20need');
			assert.ok(httpCalls.find(u => u.includes('/paper/search/match?query=Attention')));
			assert.ok(httpCalls.find(u => u.includes('query.bibliographic=Attention')));

			let first = found.papers[0];
			assert.equal(first.title, 'Attention Is All You Need');
			assert.equal(first.titleMatch, 'exact');
			assert.isTrue(first.isPreprint, 'a preprint, shown though preprints are filtered out');
			assert.equal(found.report.titleMatches, 1);
			assert.equal(found.report.title, TITLE);
			let titles = found.papers.map(p => p.title);
			assert.notInclude(titles, 'Is attention all we need?', 'only sharing words is not the title');
			assert.notInclude(titles, 'Attention is not all you need: pure attention loses rank doubly exponentially');
			assert.include(titles, 'REM sleep and associative networks', 'the keyword results follow');
			assert.isTrue(found.papers.slice(1).every(p => !p.titleMatch), 'a reused main title is not marked');
			assert.isFalse(found.failed.some(f => f.query == TITLE), 'no such title on Semantic Scholar is not a failure');
		});

		it("should fall back to a near title, then to none, and not look a description up", async function () {
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(false);
			sinon.stub(Zotero.Promise, 'delay').resolves();
			stubTitleHTTP({ match: false });
			let found = await PS.find(TITLE, ['sleep creativity'], { filters: {} });
			assert.equal(found.report.titleMatches, 1, 'without the paper itself, a near title is the best there is');
			assert.equal(found.papers[0].titleMatch, 'near');
			assert.match(found.papers[0].title, /^Attention is all you need: utilizing/);

			found = await PS.find('A theory of sleep that nobody has written', ['sleep creativity'], { filters: {} });
			assert.equal(found.report.title, 'A theory of sleep that nobody has written');
			assert.equal(found.report.titleMatches, 0, 'the dialog says so');
			assert.isTrue(found.papers.every(p => !p.titleMatch));
			assert.isAbove(found.papers.length, 0, 'the keyword results are still there');

			httpCalls.length = 0;
			found = await PS.find('find papers about sleep and creativity', ['sleep creativity'], { filters: {} });
			assert.equal(found.report.title, '');
			assert.isFalse(httpCalls.some(u => /title\.search:|search\/match|query\.bibliographic/.test(u)));
		});
	});

	describe("import", function () {
		it("should import a paper ticked twice once, fill its abstract, and know it is in the library", async function () {
			let collection = await createDataObject('collection');
			sinon.stub(Ahafrog.AI.SaveFromSearch, 'translateDOI').rejects(new Error('offline'));
			let fromResults = { title: 'A brand new paper about sleep spindles', doi: '10.5555/twice.1', authors: ['Ada Lovelace'], year: 2024, abstract: 'Spindles matter.', openalex: 'W77' };
			// The same paper again, found under another paper's Cited by
			let fromDrill = { ...fromResults, abstract: '' };
			let result = await PS.importPapers([fromResults, fromDrill], { collection, attachPDFs: false });
			assert.lengthOf(result.items, 1);
			assert.equal(result.added, 1);
			let item = result.items[0];
			assert.equal(item.getField('abstractNote'), 'Spindles matter.');
			assert.isTrue(item.inCollection(collection.id));
			assert.equal(fromResults.inLibrary, item.id);
			assert.equal(fromDrill.inLibrary, item.id);

			// Imported again later from the same dialog: linked, not duplicated
			let again = await PS.importPapers([{ ...fromResults, inLibrary: null }], { collection, attachPDFs: false });
			assert.equal(again.added, 0);
			assert.equal(again.linked, 1);
			assert.equal(again.items[0].id, item.id);
			await item.eraseTx();
			await collection.eraseTx();
		});
	});

	describe("filters", function () {
		it("should read the defaults from prefs and save them back", function () {
			Zotero.Prefs.set('paperSearch.years', 'custom');
			Zotero.Prefs.set('paperSearch.yearFrom', 2015);
			Zotero.Prefs.set('paperSearch.journals', 'Brain, Behavior, and Immunity; Sleep');
			Zotero.Prefs.set('paperSearch.countries', 'cn, us, nonsense');
			let filters = PS.defaultFilters();
			assert.equal(filters.years, 'custom');
			assert.deepEqual(PS.yearRange(filters, 2026), { from: 2015, to: null });
			assert.deepEqual(filters.journals, ['Brain, Behavior, and Immunity', 'Sleep'],
				'a journal name may have commas in it');
			assert.deepEqual(filters.countries, ['CN', 'US']);
			assert.deepEqual(PS.activeFilters(filters), ['years', 'journals', 'countries']);

			PS.saveDefaults({ ...filters, minCitations: '50', openAccessOnly: true, countries: ['DE'] });
			assert.equal(Zotero.Prefs.get('paperSearch.minCitations'), 50);
			assert.isTrue(Zotero.Prefs.get('paperSearch.openAccessOnly'));
			assert.equal(Zotero.Prefs.get('paperSearch.countries'), 'DE');
			PS.resetDefaults();
			assert.deepEqual(PS.activeFilters(PS.defaultFilters()), []);
		});

		it("should count the last n years as Consensus does", function () {
			assert.deepEqual(PS.yearRange({ years: 'last2' }, 2026), { from: 2025, to: null });
			assert.deepEqual(PS.yearRange({ years: 'last10' }, 2026), { from: 2017, to: null });
			assert.deepEqual(PS.yearRange({ years: 'custom', yearFrom: 2020, yearTo: 2010 }, 2026),
				{ from: 2010, to: 2020 }, 'a reversed range is read the right way round');
			assert.isNull(PS.yearRange({ years: 'any' }, 2026));
		});

		it("should send each source what it can filter on, and nothing else", async function () {
			stubHTTP({
				routes: [
					[/\/sources\?search=Sleep&/, { results: [{ id: 'https://openalex.org/S10', display_name: 'SLEEP' }] }],
					[/\/sources\?search=Journal%20of%20Nowhere/, { results: [{ id: 'https://openalex.org/S77', display_name: 'Journal of Nowhere Else' }] }],
					[/\/fields\?search=psychology/, { results: [{ id: 'https://openalex.org/fields/32', display_name: 'Psychology' }] }],
					[/\/publishers\?search=Elsevier/, { results: [{ id: 'https://openalex.org/P5', display_name: 'Elsevier BV' }] }]
				]
			});
			let plan = await PS.plan({
				years: 'custom', yearFrom: 2018, yearTo: 2024,
				type: 'review', excludePreprints: true, minCitations: 10, openAccessOnly: true,
				countries: ['US', 'CN'], fields: ['psychology'], publishers: ['Elsevier'], journals: ['Sleep']
			});
			let filter = plan.openalex.filter.split(',');
			assert.includeMembers(filter, [
				'publication_year:2018-2024',
				'type:review',
				'cited_by_count:>9',
				'is_oa:true',
				'authorships.institutions.country_code:us|cn',
				'topics.field.id:fields/32',
				'primary_location.source.publisher_lineage:P5',
				'primary_location.source.id:S10'
			]);
			assert.notInclude(filter, 'type:!preprint', 'a review is never a preprint; one type filter is enough');
			assert.sameMembers(plan.semanticscholar.params, [
				'year=2018-2024',
				'publicationTypes=Review',
				'minCitationCount=10',
				'openAccessPdf',
				'fieldsOfStudy=Psychology'
			]);
			assert.deepEqual(plan.crossref.params, ['filter=from-pub-date:2018,until-pub-date:2024']);
			assert.sameMembers(plan.applied.crossref, ['years']);
			assert.notInclude(plan.applied.semanticscholar, 'countries');

			// A name OpenAlex has only something like: not taken, and OpenAlex
			// is not sent that kind at all
			let partial = await PS.plan({ journals: ['Sleep', 'Journal of Nowhere'] });
			assert.notInclude(partial.openalex.filter, 'primary_location.source.id');
			assert.notInclude(partial.applied.openalex, 'journals');
			assert.deepEqual(partial.unresolved, [{ kind: 'journals', name: 'Journal of Nowhere' }]);
		});

		it("should drop what fails, keep and mark what a source could not check", async function () {
			let plan = await PS.plan({ minCitations: 100, countries: ['US'], excludePreprints: true });
			let papers = [
				// OpenAlex applied all three: met by construction
				{ title: 'From OpenAlex', citations: 5, sources: ['openalex'] },
				// Crossref applied none; the record answers two of three
				{ title: 'Crossref, well cited', citations: 300, isPreprint: false, sources: ['crossref'] },
				{ title: 'Crossref, barely cited', citations: 3, isPreprint: false, sources: ['crossref'] },
				{ title: 'S2 preprint', citations: 500, isPreprint: true, countries: ['US'], sources: ['semanticscholar'] },
				{ title: 'S2, unknown venue', citations: 500, isPreprint: null, countries: ['US'], sources: ['semanticscholar'] }
			];
			let { papers: kept, dropped, unchecked } = PS.applyFilters(papers, plan);
			assert.deepEqual(kept.map(p => p.title), ['From OpenAlex', 'Crossref, well cited', 'S2, unknown venue']);
			assert.equal(dropped, 2);
			assert.equal(unchecked, 2);
			assert.deepEqual(kept[0].unchecked, []);
			assert.deepEqual(kept[1].unchecked, ['countries']);
			assert.deepEqual(kept[2].unchecked, ['excludePreprints']);
		});

		it("should estimate journal rank from OpenAlex's two-year mean citedness", async function () {
			assert.equal(PS.quartileOf(18.4), 1);
			assert.equal(PS.quartileOf(1.2), 2);
			assert.equal(PS.quartileOf(0.5), 3);
			assert.equal(PS.quartileOf(0), 4);
			assert.isNull(PS.quartileOf(undefined));
			stubHTTP({
				routes: [[/\/sources\?filter=openalex_id:/, {
					results: [
						{ id: 'https://openalex.org/S1', summary_stats: { '2yr_mean_citedness': 9.1 } },
						{ id: 'https://openalex.org/S2', summary_stats: { '2yr_mean_citedness': 0.4 } }
					]
				}]]
			});
			let papers = [
				{ title: 'In a top journal', sourceID: 'S1', sources: ['openalex'] },
				{ title: 'In a small journal', sourceID: 'S2', sources: ['openalex'] },
				{ title: 'Venue unknown to OpenAlex', sources: ['crossref'] }
			];
			await PS.estimateQuartiles(papers);
			assert.lengthOf(httpCalls, 1, 'one request for every journal on the page');
			assert.include(httpCalls[0], 'openalex_id:S1|S2');
			let plan = await PS.plan({ journalRank: 2 });
			let { papers: kept } = PS.applyFilters(papers, plan);
			assert.deepEqual(kept.map(p => [p.title, p.quartile, p.unchecked]), [
				['In a top journal', 1, []],
				['Venue unknown to OpenAlex', null, ['journalRank']]
			]);
		});

		it("should give the model the methodology to judge, and keep its verdict", async function () {
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true);
			let chat = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(JSON.stringify([
				{ n: 1, score: 8, why: '随机对照试验，n=240', method: 'yes' },
				{ n: 2, score: 4, why: '只是个案', method: 'no' }
			]));
			let papers = [
				{ title: 'A trial of sleep and insight', position: 0, studyDesigns: ['randomized-controlled-trial'] },
				{ title: 'A single case', position: 1 }
			];
			let ranked = await PS.rank('睡眠与顿悟', papers,
				{ filters: { studyDesigns: ['randomized-controlled-trial'], minSampleSize: 100 } });
			let { messages } = chat.firstCall.args[0];
			assert.include(messages[1].content, 'Methodology: study design is one of: randomized controlled trial; sample size at least 100');
			assert.include(messages[1].content, 'tagged randomized-controlled-trial');
			assert.include(messages[0].content, '"method"');
			assert.deepEqual(ranked.papers.map(p => p.method), ['yes', 'no']);
		});

		it("should apply the defaults from Settings when the dialog passes none, and sort by date", async function () {
			Zotero.Prefs.set('paperSearch.minCitations', 100);
			Zotero.Prefs.set('paperSearch.sort', 'date');
			stubHTTP();
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(false);
			let found = await PS.find('sleep', ['sleep creativity']);
			let openalex = httpCalls.find(u => u.startsWith('https://api.openalex.org/works?search='));
			assert.include(openalex, 'filter=cited_by_count:>99');
			assert.include(openalex, 'sort=publication_date:desc');
			assert.include(httpCalls.find(u => u.includes('crossref')), 'sort=published&order=desc');
			assert.include(httpCalls.find(u => u.includes('semanticscholar')), 'minCitationCount=100');
			let years = found.papers.map(p => p.year);
			assert.deepEqual(years, years.slice().sort((a, b) => b - a), 'newest first');
			assert.deepEqual(found.report.active, ['sort', 'minCitations']);
		});
	});

	// OpenAlex as the drill-downs see it: one paper (W1), a work citing it
	// (W2), its related works (W2, W3), and a preprint of it with its own DOI
	const WORKS = {
		W1: {
			id: 'https://openalex.org/W1',
			title: 'Sleep spindles and creative insight',
			doi: 'https://doi.org/10.5555/sleep.1',
			publication_year: 2021,
			type: 'article',
			primary_location: { source: { id: 'https://openalex.org/S10', display_name: 'Sleep' }, version: 'publishedVersion' },
			authorships: [{ author: { display_name: 'Ada Lovelace' }, countries: ['GB'] }],
			cited_by_count: 120,
			related_works: ['https://openalex.org/W3', 'https://openalex.org/W2'],
			locations_count: 2,
			locations: [
				{ landing_page_url: 'https://doi.org/10.5555/sleep.1', version: 'publishedVersion', is_oa: false,
					source: { id: 'https://openalex.org/S10', display_name: 'Sleep' } },
				{ landing_page_url: 'https://europepmc.org/abstract/MED/1', pdf_url: 'https://europepmc.org/1.pdf',
					version: 'acceptedVersion', is_oa: true, source: { display_name: 'Europe PMC' } }
			]
		},
		W2: {
			id: 'https://openalex.org/W2',
			title: 'Targeted dream incubation',
			doi: 'https://doi.org/10.5555/tdi.2',
			publication_year: 2023,
			type: 'article',
			primary_location: { source: { display_name: 'Consciousness and Cognition' } },
			authorships: [{ author: { display_name: 'Grace Hopper' }, countries: ['US'] }],
			cited_by_count: 32
		},
		W3: {
			id: 'https://openalex.org/W3',
			title: 'Dreams and problem solving',
			doi: 'https://doi.org/10.5555/dreams.3',
			publication_year: 2015,
			type: 'review',
			primary_location: { source: { display_name: 'Dreaming' } },
			authorships: [{ author: { display_name: 'Alan Turing' }, countries: ['GB'] }],
			cited_by_count: 12
		},
		W4: {
			id: 'https://openalex.org/W4',
			title: 'Sleep Spindles and Creative Insight',
			doi: 'https://doi.org/10.31234/osf.io/abcd',
			publication_year: 2020,
			type: 'preprint',
			primary_location: { source: { display_name: 'PsyArXiv', type: 'repository' }, version: 'submittedVersion' },
			authorships: [{ author: { display_name: 'A. Lovelace' } }],
			cited_by_count: 3
		}
	};

	function drillRoutes() {
		return [
			[/\/works\/W1$/, WORKS.W1],
			[/\/works\/doi:10\.5555%2Fsleep\.1$/, WORKS.W1],
			[/\/works\?filter=cites:W1/, url => ({
				meta: { count: 120 },
				results: url.includes('country_code:gb') ? [] : [WORKS.W2]
			})],
			[/\/works\?filter=openalex_id:W3\|W2/, { results: [WORKS.W2, WORKS.W3] }],
			[/\/works\?filter=title\.search:/, { results: [WORKS.W1, WORKS.W4, { ...WORKS.W2, title: 'Sleep spindles and creative insight' }] }]
		];
	}

	describe("cited by, related, versions", function () {
		it("should list the works citing a paper, through the filter", async function () {
			stubHTTP({ routes: drillRoutes() });
			let result = await PS.citedBy({ title: 'Sleep spindles and creative insight', doi: '10.5555/sleep.1' });
			assert.include(httpCalls[0], '/works/doi:10.5555%2Fsleep.1', 'found by DOI');
			assert.equal(result.work.openalex, 'W1');
			assert.equal(result.total, 120, 'how many cite it in all');
			assert.deepEqual(result.papers.map(p => [p.title, p.via, p.viaWork]),
				[['Targeted dream incubation', 'citedBy', 'W1']]);

			let filtered = await PS.citedBy({ openalex: 'W1', title: 'x' }, { filters: { countries: ['GB'] } });
			assert.include(httpCalls.at(-1), 'filter=cites:W1,authorships.institutions.country_code:gb');
			assert.lengthOf(filtered.papers, 0);
		});

		it("should list related works in OpenAlex's order", async function () {
			stubHTTP({ routes: drillRoutes() });
			let result = await PS.related({ openalex: 'W1', title: 'Sleep spindles and creative insight' });
			assert.deepEqual(result.papers.map(p => p.openalex), ['W3', 'W2']);
			assert.isTrue(result.papers[0].isReview);
		});

		it("should list every version: merged locations and same-title works by the same author", async function () {
			stubHTTP({ routes: drillRoutes() });
			let result = await PS.versions({ openalex: 'W1', title: 'Sleep spindles and creative insight' },
				{ filters: { minCitations: 1000 } });
			assert.deepEqual(result.papers.map(p => [p.version, p.venue, p.doi]), [
				['publishedVersion', 'Sleep', '10.5555/sleep.1'],
				['acceptedVersion', 'Europe PMC', ''],
				['submittedVersion', 'PsyArXiv', '10.31234/osf.io/abcd']
			], 'not the same-titled work by someone else; and versions ignore the filter');
			assert.equal(result.papers[1].pdfURL, 'https://europepmc.org/1.pdf');
		});

		it("should say a paper OpenAlex doesn't have was not found", async function () {
			stubHTTP({
				routes: [[/\/works\?filter=title\.search:/, { results: [] }]]
			});
			let error = await getPromiseError(PS.citedBy({ title: 'An unpublished thesis chapter' }));
			assert.ok(error);
			assert.isTrue(error.notFound);
		});
	});

	describe("dialog", function () {
		var win, project, chapter, owned, root;

		before(async function () {
			win = await loadZoteroPane();
			root = await getTempDirectory();
			await Ahafrog.Projects.setRoot(root);
			project = await createDataObject('collection', { name: '示例项目：睡眠研究' });
			await Ahafrog.Projects.ensure(project);
			chapter = await createDataObject('collection', { name: '第二章 文献综述', parentID: project.id });
			await Ahafrog.Projects.ensure(chapter);
			owned = await createDataObject('item', {
				itemType: 'journalArticle',
				title: 'Incubation effects in problem solving, revisited'
			});
			owned.setField('DOI', '10.5555/owned.3');
			await owned.saveTx();
		});

		// The workspace root is a pref, and the runner clears prefs after
		// every test
		beforeEach(async function () {
			await Ahafrog.Projects.setRoot(root);
		});

		after(function () {
			Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
			win.document.querySelector('dialog.af-ps')?._ps?.close();
			win.close();
		});

		// What a DOI translator would do, without the network
		function stubImport() {
			sinon.stub(Ahafrog.AI.SaveFromSearch, 'translateDOI').callsFake(async (doi, libraryID, collectionID) => {
				let paper = { '10.5555/rem.2': 'REM sleep and associative networks',
					'10.5555/sleep.1': 'Sleep spindles and creative insight' }[doi];
				if (!paper) {
					throw new Error('no translator');
				}
				let item = new Zotero.Item('journalArticle');
				item.libraryID = libraryID;
				item.setField('title', paper);
				item.setField('DOI', doi);
				item.addToCollection(collectionID);
				await item.saveTx();
				return item;
			});
			sinon.stub(Zotero.Attachments, 'addAvailableFile').resolves(false);
			sinon.stub(Zotero.Attachments, 'addFileFromURLs').resolves(false);
		}

		async function openDialog() {
			let done = Ahafrog.Projects.runAction('find-papers', project, win);
			let dialog = win.document.querySelector('dialog.af-ps');
			assert.ok(dialog, 'the dialog opens');
			assert.isTrue(dialog.open);
			let ps = dialog._ps;
			dialog.querySelector('.af-ps-need-input').value = '睡眠如何影响创造力，最好是实验研究';
			return { ps, done, dialog };
		}

		async function shoot(name, target = win) {
			let dir = Services.env.get('AF_SNAPSHOT_DIR');
			if (!dir) {
				return;
			}
			await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
			await Zotero.Promise.delay(700);
			let canvas = target.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
			canvas.width = target.innerWidth;
			canvas.height = target.innerHeight;
			canvas.getContext('2d').drawWindow(target, 0, 0, canvas.width, canvas.height,
				'rgb(255,255,255)', 0x04 | 0x02);
			let bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]),
				c => c.charCodeAt(0));
			await IOUtils.write(PathUtils.join(dir, name + '.png'), bytes);
		}

		it("should put a paper named by its title first, marked", async function () {
			sinon.stub(Zotero.Promise, 'delay').resolves();
			stubHTTP({ routes: [
				[/api\.openalex\.org\/works\?filter=title\.search:/, { results: [{
					id: 'https://openalex.org/W9',
					title: 'Sleep Spindles and Creative Insight in Older Adults',
					doi: 'https://doi.org/10.5555/spindles.9',
					publication_year: 2024,
					authorships: [{ author: { display_name: 'Ada Lovelace' } }],
					cited_by_count: 4
				}] }]
			] });
			stubModel();
			let { ps, dialog } = await openDialog();
			dialog.querySelector('.af-ps-need-input').value = 'Sleep spindles and creative insight in older adults';
			await ps.toQueries();
			await ps.runSearch();
			assert.equal(ps.papers[0].doi, '10.5555/spindles.9', 'ahead of better-ranked papers');
			let badge = dialog.querySelector('.af-ps-row .af-ps-badge-title');
			assert.ok(badge);
			assert.equal(badge.closest('.af-ps-row').dataset.index, '0');
			assert.equal(dialog.querySelector('.af-ps-row').querySelector('.af-ps-title').textContent,
				'Sleep Spindles and Creative Insight in Older Adults');
			assert.isNull(dialog.querySelector('.af-ps-notice[data-l10n-id="paper-search-title-none"]'));
			// shoot() waits for the paint with the real delay
			Zotero.Promise.delay.restore();
			await shoot('paper-search-title-match');
			ps.close();
		});

		it("should import only the ticked papers into the chosen subproject", async function () {
			stubHTTP();
			stubModel();
			stubImport();
			let { ps, done, dialog } = await openDialog();

			let queries = await ps.toQueries();
			assert.deepEqual(queries, ['sleep creativity', 'REM incubation']);
			assert.equal(dialog.dataset.step, 'queries');
			assert.deepEqual(ps.queries(), queries, 'shown as editable rows');

			await ps.runSearch();
			assert.equal(dialog.dataset.step, 'results');
			assert.equal(ps.papers[0].title, 'REM sleep and associative networks', 'ranked');
			let rows = dialog.querySelectorAll('.af-ps-row');
			assert.lengthOf(rows, 3);
			let ownedIndex = ps.papers.findIndex(p => p.doi == '10.5555/owned.3');
			assert.equal(ps.papers[ownedIndex].inLibrary, owned.id);
			assert.ok(rows[ownedIndex].querySelector('.af-ps-badge-owned'), 'marked as in the library');
			assert.include(rows[0].querySelector('.af-ps-why').textContent, 'REM');
			assert.lengthOf(ps.checked, 0, 'nothing is ticked unless asked');

			// The picker: the project, its subprojects, and "new subproject"
			let targets = ps.targets().map(t => t.collection.id);
			assert.deepEqual(targets, [project.id, chapter.id]);
			assert.equal(ps.target().id, project.id, 'defaults to where the search started');

			ps.setChecked(0);
			ps.setChecked(ownedIndex);
			ps.setTarget(chapter);
			let importBtn = dialog.querySelector('.af-ps-import');
			assert.isFalse(importBtn.disabled);
			await shoot('paper-search-light-results');

			let before = await Zotero.DB.valueQueryAsync('SELECT COUNT(*) FROM items');
			await ps.importChecked();
			let result = await done;
			assert.ok(result);
			assert.equal(result.added, 1);
			assert.equal(result.linked, 1);
			assert.isFalse(dialog.isConnected, 'closes when done');

			let after = await Zotero.DB.valueQueryAsync('SELECT COUNT(*) FROM items');
			assert.equal(after - before, 1, 'the owned paper is not imported again');
			let inChapter = chapter.getChildItems(false).map(i => i.getField('title'));
			assert.sameMembers(inChapter, ['REM sleep and associative networks',
				'Incubation effects in problem solving, revisited']);
			assert.notInclude(project.getChildItems(false).map(i => i.getField('title')),
				'REM sleep and associative networks', 'into the subproject, not its parent');
			assert.notInclude(inChapter, 'Sleep spindles and creative insight', 'unticked stays out');
			assert.ok(win.document.querySelector('.af-frog-toast'), 'a happy frog says so');
			assert.isTrue(Zotero.Attachments.addAvailableFile.called, 'looked for an open-access PDF');
		});

		it("should import nothing when closed, even with papers ticked", async function () {
			stubHTTP();
			stubModel();
			stubImport();
			let { ps, done, dialog } = await openDialog();
			dialog.querySelector('.af-ps-auto input').checked = true;
			await ps.toQueries();
			await ps.runSearch();
			assert.isAbove(ps.checked.length, 0, 'auto pre-ticks the top results');
			assert.isTrue(ps.checked.every(p => !p.inLibrary), 'but never one already owned');
			let before = await Zotero.DB.valueQueryAsync('SELECT COUNT(*) FROM items');

			dialog.querySelector('.af-ps-close').click();
			assert.isNull(await done);
			assert.isFalse(dialog.isConnected);
			assert.equal(await Zotero.DB.valueQueryAsync('SELECT COUNT(*) FROM items'), before);
			assert.isFalse(Ahafrog.AI.SaveFromSearch.translateDOI.called);
		});

		it("should make a new subproject from the picker and select it", async function () {
			stubHTTP();
			stubModel();
			let { ps, done } = await openDialog();
			await ps.toQueries();
			await ps.runSearch();
			let sub = await ps.newSubproject('第三章 实验一');
			assert.equal(sub.parentID, project.id);
			assert.isTrue(Ahafrog.Projects.isProject(sub), 'with its own folder');
			assert.equal(ps.target().id, sub.id);
			assert.include(ps.targets().map(t => t.collection.id), sub.id);
			ps.close();
			assert.isNull(await done);
		});

		it("should say which sources failed and still show the rest", async function () {
			stubHTTP();
			stubModel();
			let { ps, done, dialog } = await openDialog();
			await ps.toQueries();
			await ps.runSearch();
			let notice = dialog.querySelector('.af-ps-notice');
			assert.ok(notice);
			// A 429 is a pause, said as one, not "didn't answer"
			assert.equal(notice.getAttribute('data-l10n-id'), 'paper-search-sources-rate-limited');
			assert.include(notice.getAttribute('data-l10n-args'), 'Semantic Scholar');
			ps.close();
			await done;
		});

		it("should show the default filters, change them for this search only, and filter the results", async function () {
			Zotero.Prefs.set('paperSearch.minCitations', 100);
			Zotero.Prefs.set('paperSearch.excludePreprints', true);
			stubHTTP({
				crossref: {
					message: {
						items: [
							...CROSSREF.message.items,
							{ DOI: '10.5555/obscure.4', title: ['A barely cited note on naps'], 'is-referenced-by-count': 2 }
						]
					}
				}
			});
			stubModel();
			let { ps, done, dialog } = await openDialog();
			let chipKeys = () => [...dialog.querySelectorAll('.af-ps-chip')].map(c => c.dataset.key);
			assert.deepEqual(chipKeys(), ['minCitations', 'excludePreprints'], 'the defaults, shown');

			// Take one off by its chip and add one in the panel
			dialog.querySelector('.af-ps-chip[data-key="excludePreprints"] .af-ps-chip-x').click();
			dialog.querySelector('.af-ps-filter-toggle').click();
			assert.isFalse(dialog.querySelector('.af-ps-filterpanel').hidden);
			let countries = dialog.querySelector('.af-ps-filterpanel [data-key="countries"]');
			countries.value = 'us';
			countries.dispatchEvent(new win.Event('change', { bubbles: true }));
			assert.deepEqual(chipKeys(), ['minCitations', 'countries']);
			await shoot('paper-search-filters-panel');
			assert.isTrue(Zotero.Prefs.get('paperSearch.excludePreprints'), 'the default is untouched');
			assert.equal(Zotero.Prefs.get('paperSearch.countries'), '');

			await ps.toQueries();
			await ps.runSearch();
			let openalex = httpCalls.find(u => u.startsWith('https://api.openalex.org/works?search='));
			assert.include(openalex, 'cited_by_count:>99');
			assert.include(openalex, 'authorships.institutions.country_code:us');
			assert.notInclude(openalex, 'type:!preprint');

			// OpenAlex filtered REM out (50 citations); Crossref could not
			// filter, so the barely cited note is dropped here and the
			// well-cited one stays, marked: Crossref knows no countries
			let titles = ps.papers.map(p => p.title);
			assert.sameMembers(titles, ['Sleep spindles and creative insight',
				'Incubation effects in problem solving, revisited']);
			let crossrefOnly = ps.papers.findIndex(p => p.doi == '10.5555/owned.3');
			let badge = dialog.querySelectorAll('.af-ps-row')[crossrefOnly].querySelector('.af-ps-badge-unchecked');
			assert.ok(badge, 'what was not checked is marked');
			assert.equal(badge.dataset.unchecked, 'countries');
			let notices = [...dialog.querySelectorAll('.af-ps-notice-row')].map(n => n.dataset.notice);
			assert.include(notices, 'paper-search-filtered-out');
			assert.include(notices, 'paper-search-unchecked');
			await shoot('paper-search-filters-results');

			// Back to the defaults: searches again with them
			let calls = httpCalls.length;
			await ps.resetFilters();
			assert.deepEqual(chipKeys(), ['minCitations', 'excludePreprints']);
			assert.include(httpCalls.slice(calls).find(u => u.startsWith('https://api.openalex.org/works?search=')),
				'type:!preprint');
			ps.close();
			await done;
		});

		it("should open Cited by, Related and Versions in the same list, and record where an import came from", async function () {
			stubHTTP({
				routes: [
					...drillRoutes(),
					[/\/works\?search=/, { results: [WORKS.W1] }]
				],
				crossref: { message: { items: [] } }
			});
			stubModel();
			stubImport();
			sinon.stub(Ahafrog.AI.SaveFromSearch, 'save').callsFake(async (paper, { libraryID, collectionID }) => {
				let item = new Zotero.Item('journalArticle');
				item.libraryID = libraryID;
				item.setField('title', paper.title);
				item.setField('DOI', paper.doi);
				item.addToCollection(collectionID);
				await item.saveTx();
				return item;
			});
			let record = sinon.spy(Ahafrog.AI.Ledger, 'record');
			let { ps, done, dialog } = await openDialog();
			await ps.toQueries();
			await ps.runSearch();
			assert.equal(ps.papers[0].openalex, 'W1');
			let row = dialog.querySelector('.af-ps-row');
			assert.equal(row.querySelector('.af-ps-action-citedBy').getAttribute('data-l10n-id'), 'paper-search-cited-by');
			assert.ok(row.querySelector('.af-ps-action-related'));
			assert.ok(row.querySelector('.af-ps-action-versions'));

			ps.setChecked(0);
			await ps.openDrill(0, 'citedBy');
			assert.equal(ps.view.kind, 'citedBy');
			assert.equal(dialog.querySelector('.af-ps-count').getAttribute('data-l10n-id'), 'paper-search-drill-citedBy');
			assert.isFalse(dialog.querySelector('.af-ps-drill-back').hidden);
			assert.deepEqual(ps.shown.map(p => p.title), ['Targeted dream incubation']);
			ps.setChecked(0);
			ps.backToResults();
			assert.isNull(ps.view);
			assert.isTrue(dialog.querySelector('.af-ps-drill-back').hidden);

			await ps.openDrill(0, 'related');
			assert.deepEqual(ps.shown.map(p => p.openalex), ['W3', 'W2']);
			ps.backToResults();
			await ps.openDrill(0, 'versions');
			assert.lengthOf(dialog.querySelectorAll('.af-ps-badge-version'), 3);
			await shoot('paper-search-versions');
			ps.back();
			assert.isNull(ps.view, 'Back from a drill-down goes to the results, not the searches');
			assert.equal(dialog.dataset.step, 'results');

			assert.deepEqual(ps.checked.map(p => p.title),
				['Sleep spindles and creative insight', 'Targeted dream incubation'], 'ticks survive the views');
			await ps.importChecked();
			let result = await done;
			assert.equal(result.items.length, 2);

			let events = record.getCalls().map(c => c.args[0]);
			let lookup = events.find(e => e.action == 'lookup' && e.actor.id == 'openalex');
			assert.ok(lookup, 'OpenAlex is recorded as where they were found');
			assert.includeMembers(lookup.outputs, ['record:openalex/W1', 'record:openalex/W2']);
			assert.sameMembers(lookup.data.via, ['search', 'citedBy']);
			assert.ok(events.find(e => e.action == 'rank' && e.actor.kind == 'ai'), 'the ranking that helped choose');
			let decisions = events.filter(e => e.action == 'decide');
			assert.lengthOf(decisions, 2);
			assert.isTrue(decisions.every(e => e.actor.kind == 'human' && e.decision == 'accept'));
			let tdi = result.items.find(i => i.getField('title') == 'Targeted dream incubation');
			let tdiDecision = decisions.find(e => e.outputs.includes(`item:${tdi.key}`));
			assert.equal(tdiDecision.data.via, 'citedBy');
			assert.equal(tdiDecision.data.viaWork, 'W1');
			assert.include(tdiDecision.inputs, 'record:openalex/W2');
			assert.include(tdiDecision.outputs, `collection:${project.key}`);
			// And it is in the ledger, traceable back to OpenAlex
			let lineage = await Ahafrog.AI.Ledger.lineage(`item:${tdi.key}`);
			assert.ok(lineage.find(e => e.action == 'lookup' && e.actor == 'openalex'));
		});

		it("should keep the defaults in Settings, in the same form", async function () {
			sinon.stub(Ahafrog.AI.Coding.Agents, 'detect').resolves([]);
			let prefsWin = await loadPrefPane('ai');
			try {
				let doc = prefsWin.document;
				let form = doc.querySelector('#ai-paper-search-filters .af-psf');
				assert.ok(form, 'the filter form is in the AI pane');
				let years = form.querySelector('[data-key="years"]');
				years.value = 'last5';
				years.dispatchEvent(new prefsWin.Event('change', { bubbles: true }));
				let rank = form.querySelector('[data-key="journalRank"]');
				rank.value = '1';
				rank.dispatchEvent(new prefsWin.Event('change', { bubbles: true }));
				let rct = form.querySelector('[data-key="studyDesigns"] input[value="randomized-controlled-trial"]');
				rct.checked = true;
				rct.dispatchEvent(new prefsWin.Event('change', { bubbles: true }));
				assert.equal(Zotero.Prefs.get('paperSearch.years'), 'last5');
				assert.equal(Zotero.Prefs.get('paperSearch.journalRank'), 1);
				assert.equal(Zotero.Prefs.get('paperSearch.studyDesigns'), 'randomized-controlled-trial');

				// What Settings saved is what the dialog starts with
				let { ps, done, dialog } = await openDialog();
				assert.deepEqual([...dialog.querySelectorAll('.af-ps-chip')].map(c => c.dataset.key),
					['years', 'journalRank', 'methods']);
				assert.ok(dialog.querySelector('.af-ps-chip-estimate'), 'the rank chip says it is an estimate');
				assert.equal(ps.filters.years, 'last5');
				ps.close();
				await done;

				doc.getElementById('ai-paper-search-reset').dispatchEvent(new prefsWin.Event('command'));
				assert.equal(Zotero.Prefs.get('paperSearch.years'), 'any');
				assert.equal(form.querySelector('[data-key="years"]').value, 'any');

				// A key for each source, saved from its row and never shown again
				for (let source of PS.SOURCES) {
					assert.ok(doc.getElementById('ai-paper-search-key-' + source), source + ' has a key field');
				}
				let field = doc.getElementById('ai-paper-search-key-semanticscholar');
				doc.getElementById('ai-paper-search-keys').scrollIntoView({ block: 'center' });
				await shoot('paper-search-settings-keys', prefsWin);
				field.value = 'from-settings';
				doc.getElementById('ai-paper-search-key-semanticscholar-save').dispatchEvent(new prefsWin.Event('command'));
				await waitForCallback(() => field.value === '' && field.placeholder);
				assert.equal(await PS.getSourceKey('semanticscholar'), 'from-settings');
				doc.getElementById('ai-paper-search-key-semanticscholar-clear').dispatchEvent(new prefsWin.Event('command'));
				await waitForCallback(() => !field.placeholder);
				assert.equal(await PS.getSourceKey('semanticscholar'), '');
			}
			finally {
				await PS.setSourceKey('semanticscholar', '');
				prefsWin.close();
			}
		});

		it("should look right in both themes (snapshots, when AF_SNAPSHOT_DIR is set)", async function () {
			if (!Services.env.get('AF_SNAPSHOT_DIR')) {
				this.skip();
			}
			win.resizeTo(1440, 900);
			for (let [scheme, value] of [['light', 1], ['dark', 0]]) {
				Zotero.Prefs.set('browser.theme.toolbar-theme', value, true);
				// Every badge and notice on screen: a preprint, and one
				// retracted paper hidden
				stubHTTP({ routes: [[/api\.openalex\.org\/works\?search/, {
					results: [
						{ ...OPENALEX.results[0], is_retracted: true },
						{ ...OPENALEX.results[1], type: 'preprint' }
					]
				}]] });
				stubModel();
				let { ps, done } = await openDialog();
				await shoot(`paper-search-${scheme}-1-need`);
				await ps.toQueries();
				await shoot(`paper-search-${scheme}-2-queries`);
				await ps.runSearch();
				ps.setChecked(0);
				ps.dialog.querySelector('.af-ps-row details')?.setAttribute('open', '');
				await shoot(`paper-search-${scheme}-3-results`);
				ps.close();
				await done;
				sinon.restore();
			}
		});
	});
});
