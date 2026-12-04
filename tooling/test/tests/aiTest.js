"use strict";

describe("Ahafrog.AI", function () {
	var libraryID;

	before(function () {
		libraryID = Zotero.Libraries.userLibraryID;
	});

	describe("Markdown note rendering", function () {
		// A saved answer went through toHTML() alone, so the citations and
		// formulas the chat panel renders live stayed as literal
		// "[item:G2AFSL68#f1]" and "$V$" once the answer became a note
		var toNoteHTML = (md, index) => Ahafrog.AI.Markdown.toNoteHTML(md, {
			index: index || new Map(),
			libraryID: Zotero.Libraries.userLibraryID
		});

		it("should wrap inline math in the span the note editor renders", function () {
			let html = toNoteHTML('The value $V$ and $RU$ differ.');
			assert.include(html, '<span class="math">$V$</span>');
			assert.include(html, '<span class="math">$RU$</span>');
			assert.notInclude(html, '>$V$<' + '/p>');
		});

		it("should keep a lone dollar amount out of math", function () {
			let html = toNoteHTML('It cost $5 to run.');
			assert.notInclude(html, 'class="math"');
			assert.include(html, '$5');
		});

		it("should render display math as its own block", function () {
			let html = toNoteHTML('Before\n\n$$a^2 + b^2$$\n\nAfter');
			assert.include(html, '<pre class="math">$$a^2 + b^2$$</pre>');
		});

		it("should turn a resolvable citation into a zotero link", async function () {
			let item = await createDataObject('item', { title: 'Cited Paper' });
			let index = new Map([
				[`item:${item.key}`, { type: 'item', key: item.key, itemID: item.id }]
			]);
			let html = toNoteHTML(`As shown [item:${item.key}].`, index);
			assert.include(html, `href="zotero://select/library/items/${item.key}"`);
			assert.notInclude(html, `[item:${item.key}]`);
			await item.eraseTx();
		});

		it("should leave a fabricated citation as plain text", function () {
			// Same rule the chat panel enforces: an invented key must never
			// become a link that points somewhere real
			let html = toNoteHTML('As shown [item:NOTREAL9].');
			assert.notInclude(html, 'href=');
			assert.include(html, '[item:NOTREAL9]');
		});

		it("should not linkify a citation inside a code span", function () {
			let html = toNoteHTML('Use `[item:ABCD1234]` as the format.');
			assert.notInclude(html, 'href=');
		});

		it("should still render ordinary markdown", function () {
			assert.include(toNoteHTML('# Heading'), '<h2>Heading</h2>');
			assert.include(toNoteHTML('**bold**'), '<strong>bold</strong>');
		});
	});

	describe("Markdown", function () {
		var toHTML = md => Ahafrog.AI.Markdown.toHTML(md);

		it("should make an image and the caption after it a figure, which is what the block editor shows", function () {
			let html = toHTML('![图1：研究概览](https://example.org/fig1.png) *图1 | 研究概览。*');
			assert.match(html, /^<figure><img src="https:\/\/example\.org\/fig1\.png"[^>]*\/><figcaption>图1 \| 研究概览。<\/figcaption><\/figure>$/);
			// The caption on the line under the image is the same figure
			assert.match(toHTML('![x](https://example.org/a.png)\n图注'), /^<figure><img [^>]*\/><figcaption>图注<\/figcaption><\/figure>$/);
			// Alone, it is an image in a paragraph; mid-sentence, it stays there
			assert.match(toHTML('![x](https://example.org/a.png)'), /^<p><img [^>]*\/><\/p>$/);
			assert.match(toHTML('见 ![x](https://example.org/a.png) 所示'), /^<p>见 <img [^>]*\/> 所示<\/p>$/);
		});

		it("should render figures as images rather than exclamation marks and links", function () {
			let html = toHTML('![图2：神经预测性结果](https://example.org/figure_2.png) 图2说明');
			assert.include(html, '<img src="https://example.org/figure_2.png" alt="图2：神经预测性结果"');
			assert.notInclude(html, '<a ');
			assert.include(html, '图2说明');
		});

		it("should preserve parentheses, query strings and image titles", function () {
			let html = toHTML('![](https://example.org/fig(2).png?a=1&b=2 "Figure 2")');
			assert.include(html, 'src="https://example.org/fig(2).png?a=1&amp;b=2"');
			assert.include(html, 'alt="" title="Figure 2"');
			assert.include(toHTML('![x](<https://example.org/a b.png>)'), 'src="https://example.org/a b.png"');
		});

		it("should keep image markup in code literal and reject unsafe image schemes", function () {
			assert.equal(toHTML('`![x](https://example.org/a.png)`'), '<p><code>![x](https://example.org/a.png)</code></p>');
			for (let url of ['javascript:alert(1)', 'data:image/svg+xml;base64,AAAA', 'file:///etc/passwd']) {
				assert.notInclude(toHTML(`![x](${url})`), '<img');
			}
			let html = toHTML('![x" onerror="bad](https://example.org/a.png)');
			assert.include(html, 'alt="x&quot; onerror=&quot;bad"');
		});

		it("should support embedded raster images and preserve ordinary links", function () {
			assert.include(toHTML('![figure](data:image/png;base64,AAAA)'), '<img src="data:image/png;base64,AAAA"');
			assert.equal(toHTML('[paper](https://example.org)'), '<p><a href="https://example.org">paper</a></p>');
		});

		it("should wrap loose lines in paragraphs", function () {
			assert.equal(toHTML("Hello there."), "<p>Hello there.</p>");
		});

		it("should join a wrapped paragraph into one", function () {
			assert.equal(toHTML("One line\nand its continuation."),
				"<p>One line and its continuation.</p>");
		});

		it("should shift headings down so the note's own title stays the h1", function () {
			assert.equal(toHTML("# Findings"), "<h2>Findings</h2>");
			assert.equal(toHTML("## Methods"), "<h3>Methods</h3>");
		});

		it("should keep a list together across blank lines between items", function () {
			// Models routinely separate list items with blank lines; treating
			// those as terminators would produce a run of one-item lists
			let html = toHTML("- first\n\n- second");
			assert.equal(html.match(/<ul>/g).length, 1);
			assert.equal(html.match(/<li>/g).length, 2);
		});

		it("should nest an indented item inside the item above it", function () {
			// Flattened, an outline's evidence read as claims of its own
			assert.equal(toHTML("- claim\n  - evidence\n- next"),
				"<ul>\n<li>claim\n<ul>\n<li>evidence</li>\n</ul></li>\n<li>next</li>\n</ul>");
			assert.equal(toHTML("1. step\n   - detail\n2. step"),
				"<ol>\n<li>step\n<ul>\n<li>detail</li>\n</ul></li>\n<li>step</li>\n</ol>");
		});

		it("should number-agnostically handle ordered lists", function () {
			let html = toHTML("1. first\n2. second");
			assert.include(html, "<ol>");
			assert.equal(html.match(/<li>/g).length, 2);
		});

		it("should render bold before italic", function () {
			assert.equal(toHTML("**strong** and *emphasis*"),
				"<p><strong>strong</strong> and <em>emphasis</em></p>");
		});

		it("should leave snake_case identifiers alone", function () {
			assert.equal(toHTML("the max_output_tokens setting"),
				"<p>the max_output_tokens setting</p>");
		});

		it("should escape HTML in the model's output", function () {
			// Output is derived from document text, which can contain anything
			let html = toHTML("Consider <script>alert(1)</script> here.");
			assert.notInclude(html, "<script>");
			assert.include(html, "&lt;script&gt;");
		});

		it("should not treat a year in prose as a code-span placeholder", function () {
			// The placeholder for an extracted code span is delimited by NUL for
			// exactly this reason
			assert.equal(toHTML("Published in 2023 and cited since."),
				"<p>Published in 2023 and cited since.</p>");
		});

		it("should keep emphasis syntax inside a code span literal", function () {
			assert.equal(toHTML("Use `a_b_c` verbatim."),
				"<p>Use <code>a_b_c</code> verbatim.</p>");
		});

		it("should render fenced code without interpreting it", function () {
			let html = toHTML("```\nif (a < b) { **x** }\n```");
			assert.include(html, "<pre>");
			assert.include(html, "&lt; b");
			assert.notInclude(html, "<strong>");
		});
	});

	describe("Context", function () {
		var item;

		before(async function () {
			// createDataObject() honours only a whitelist of params, and
			// abstractNote isn't on it, so the field is set separately
			item = await createDataObject('item', { title: 'A Paper About Things' });
			item.setField('abstractNote', 'The abstract.');
			await item.saveTx();
		});

		it("should head each block with the key the model must cite", async function () {
			let context = await Ahafrog.AI.Context.build([item], { includeFullText: false });
			assert.include(context.text, `[item:${item.key}]`);
			assert.include(context.text, 'The abstract.');
		});

		it("should index every ID it emitted", async function () {
			let context = await Ahafrog.AI.Context.build([item], { includeFullText: false });
			assert.isTrue(context.index.has(`item:${item.key}`));
		});

		it("should resolve a cited ID to a zotero:// URI", async function () {
			let context = await Ahafrog.AI.Context.build([item], { includeFullText: false });
			let resolved = Ahafrog.AI.Context.resolveCitation(
				`item:${item.key}`, context.index, libraryID
			);
			assert.equal(resolved.uri, `zotero://select/library/items/${item.key}`);
			assert.equal(resolved.item.id, item.id);
		});

		it("should report an ID the model invented as unresolvable", async function () {
			let context = await Ahafrog.AI.Context.build([item], { includeFullText: false });
			assert.isNull(Ahafrog.AI.Context.resolveCitation(
				'item:MADEUPXX', context.index, libraryID
			));
		});

		it("should stand an attachment in for its parent", async function () {
			let attachment = await importFileAttachment('test.pdf', { parentID: item.id });
			let context = await Ahafrog.AI.Context.build([attachment], { includeFullText: false });
			assert.include(context.text, `[item:${item.key}]`);
			await attachment.eraseTx();
		});

		it("should pull the text out of a PDF attachment", async function () {
			// The path that actually feeds the model: Ahafrog.SDT for structured,
			// page-split text, falling back to attachmentText. Everything else
			// here runs with includeFullText off, so without this the extraction
			// is never exercised at all
			let paper = await createDataObject('item', { title: 'A Paper With A PDF' });
			let attachment = await importFileAttachment('test.pdf', { parentID: paper.id });

			let context = await Ahafrog.AI.Context.build([paper]);
			assert.isNotEmpty(context.text, "some text should have been extracted");
			assert.include(context.text, '### Full text');
			// Deliberately not asserting page markers. Structured text reports
			// 'failed' for this fixture under the test runner, so the fallback is
			// what runs here; asserting either path would make this test a
			// statement about the harness rather than about extraction
			assert.include(context.text, 'Zotero');

			await paper.eraseTx();
		});

		it("should mark the context truncated when the budget can't hold it", async function () {
			let context = await Ahafrog.AI.Context.build([item], {
				includeFullText: false,
				budget: 1
			});
			assert.isTrue(context.truncated);
			assert.isEmpty(context.text);
		});

		it("should keep every item's dense layer before spending on full text", async function () {
			// Breadth before depth: an answer over a selection should mention
			// all of it, even when it can't read all of it
			let items = [];
			for (let i = 0; i < 3; i++) {
				let each = await createDataObject('item', { title: `Paper ${i}` });
				each.setField('abstractNote', 'x'.repeat(400));
				await each.saveTx();
				items.push(each);
			}
			let context = await Ahafrog.AI.Context.build(items, {
				includeFullText: false,
				budget: 1000
			});
			for (let each of items) {
				assert.include(context.text, `[item:${each.key}]`);
			}
			for (let each of items) {
				await each.eraseTx();
			}
		});
	});

	describe("Transformations", function () {
		afterEach(async function () {
			await Ahafrog.AI.Transformations.resetToDefaults(libraryID);
		});

		it("should ship built-ins with no configuration", function () {
			let all = Ahafrog.AI.Transformations.getAll(libraryID);
			assert.isNotEmpty(all);
			assert.isTrue(all.every(t => t.builtIn));
			assert.include(all.map(t => t.name), 'summary');
		});

		it("should let an edit replace a built-in in place", async function () {
			await Ahafrog.AI.Transformations.save(libraryID, {
				name: 'summary',
				title: 'Summary',
				prompt: 'My own instructions.'
			});
			let summary = Ahafrog.AI.Transformations.get(libraryID, 'summary');
			assert.equal(summary.prompt, 'My own instructions.');
			assert.isTrue(summary.builtIn);
			assert.isTrue(summary.edited);
			// Still one entry, not a built-in plus a custom one beside it
			assert.lengthOf(
				Ahafrog.AI.Transformations.getAll(libraryID).filter(t => t.name === 'summary'),
				1
			);
		});

		it("should keep a removed built-in removed", async function () {
			await Ahafrog.AI.Transformations.remove(libraryID, 'summary');
			assert.isNull(Ahafrog.AI.Transformations.get(libraryID, 'summary'));
			// A tombstone, not just an absent entry -- absence is what a
			// newly shipped built-in also looks like
			assert.isNotNull(Ahafrog.AI.Transformations.getBuiltIn('summary'));
		});

		it("should restore the shipped set on reset", async function () {
			await Ahafrog.AI.Transformations.remove(libraryID, 'summary');
			await Ahafrog.AI.Transformations.resetToDefaults(libraryID);
			assert.isNotNull(Ahafrog.AI.Transformations.get(libraryID, 'summary'));
		});

		it("should accept a new transformation whose prompt is still empty", async function () {
			// Adding one and writing its instructions are two separate actions in
			// the UI, so a new transformation necessarily starts blank
			await Ahafrog.AI.Transformations.save(libraryID, {
				name: 'draft', title: 'Draft', prompt: ''
			});
			assert.isNotNull(Ahafrog.AI.Transformations.get(libraryID, 'draft'));
		});

		it("should still require a name and a title", async function () {
			let error;
			try {
				await Ahafrog.AI.Transformations.save(libraryID, { prompt: 'Do a thing.' });
			}
			catch (e) {
				error = e;
			}
			assert.ok(error, "save() should have rejected");
		});

		it("should refuse to run a transformation with no instructions", async function () {
			await Ahafrog.AI.Transformations.save(libraryID, {
				name: 'draft', title: 'Draft', prompt: '   '
			});
			let item = await createDataObject('item', { title: 'Something' });

			let error;
			try {
				await Ahafrog.AI.Transformations.run(item, 'draft');
			}
			catch (e) {
				error = e;
			}
			assert.ok(error, "run() should have rejected");
			assert.include(error.message, 'no instructions');
			await item.eraseTx();
		});
	});

	describe("Chat", function () {
		var strip = t => Ahafrog.AI.Chat.stripThinking(t);

		it("should drop a reasoning model's chain of thought", function () {
			assert.equal(strip('<think>weighing it up</think>The answer.'), 'The answer.');
		});

		it("should drop an unterminated thinking block to the end", function () {
			// A stream cut off mid-reasoning leaves the tag open. Keeping the
			// remainder would show deliberation and no answer
			assert.equal(strip('Fine.<think>still going'), 'Fine.');
		});

		it("should leave ordinary text alone", function () {
			assert.equal(strip('I think this is right.'), 'I think this is right.');
		});

		it("should serialize a conversation as note HTML", async function () {
			let item = await createDataObject('item', { title: 'Grounding' });
			let session = new Ahafrog.AI.Chat.Session({
				libraryID,
				itemIDs: [item.id],
				scopeName: 'A Collection'
			});
			session.messages = [
				{ role: 'user', content: 'What is it about?' },
				{ role: 'assistant', content: '# Heading\n\nIt is about **things**.' }
			];

			let html = session.toHTML();
			assert.include(html, 'AI: A Collection');
			assert.include(html, 'What is it about?');
			// The answer is Markdown and must arrive as rendered HTML
			assert.include(html, '<strong>things</strong>');
			await item.eraseTx();
		});

		it("should link citations and render math in the saved note", async function () {
			// End-to-end for the whole persistence path: a citation the turn's
			// index resolves must arrive as a link, and a formula as a math
			// span. Testing Markdown.toNoteHTML alone missed whether the
			// session actually hands its per-turn index down
			let item = await createDataObject('item', {
				title: 'Attention paper',
				creators: [{ creatorType: 'author', lastName: 'Krajbich', firstName: 'I' }],
				date: '2019'
			});
			let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [item.id] });
			session.messages = [
				{ role: 'user', content: 'Summarise' },
				{
					role: 'assistant',
					content: `The value $V$ matters [item:${item.key}].`,
					index: new Map([
						[`item:${item.key}`, { type: 'item', key: item.key, itemID: item.id }]
					])
				}
			];

			let html = session.toHTML();
			assert.include(html, `href="zotero://select/library/items/${item.key}"`,
				'the citation should be a link in the saved note');
			assert.include(html, '>Krajbich', 'the link should read as the source, not the key');
			assert.notInclude(html, `[item:${item.key}]`);
			assert.include(html, '<span class="math">$V$</span>');
			await item.eraseTx();
		});

		it("should leave a citation plain when the turn has no index", async function () {
			// An answer restored from a saved note has no index; it must not
			// invent links
			let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
			session.messages = [
				{ role: 'assistant', content: 'See [item:ABCD1234].' }
			];
			let html = session.toHTML();
			assert.notInclude(html, 'href=');
			assert.include(html, '[item:ABCD1234]');
		});

		it("should escape a question that contains markup", async function () {
			let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
			session.messages = [{ role: 'user', content: '<script>alert(1)</script>' }];
			assert.notInclude(session.toHTML(), '<script>');
		});

		it("should refuse to resolve a citation from a turn that has no index", function () {
			let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [] });
			session.messages = [{ role: 'assistant', content: 'See [item:ABCD1234].' }];
			assert.isNull(session.resolveCitation('item:ABCD1234', 0));
		});
	});

	describe("Embeddings", function () {
		var chunk = (text, pages) => Ahafrog.AI.Embeddings.chunk(text, pages);

		it("should leave short text as one chunk", function () {
			let chunks = chunk('A single short paragraph.');
			assert.lengthOf(chunks, 1);
			assert.equal(chunks[0].text, 'A single short paragraph.');
		});

		it("should split long text into overlapping chunks", function () {
			let text = ('Sentence about a thing. '.repeat(200)).trim();
			let chunks = chunk(text);
			assert.isAbove(chunks.length, 1);
			// Overlap is what keeps a claim spanning a boundary retrievable
			let joined = chunks.map(c => c.text).join(' ');
			assert.isAbove(joined.length, text.length);
		});

		it("should break Chinese text at sentence marks", function () {
			// Splitting on ASCII punctuation alone would never find a boundary in
			// Chinese and would cut mid-sentence every time
			let text = '这是一个关于方法的句子。'.repeat(200);
			let chunks = chunk(text);
			assert.isAbove(chunks.length, 1);
			let interior = chunks.slice(0, -1);
			assert.isTrue(interior.every(c => c.text.endsWith('。')),
				'every chunk but the last should end at a sentence mark');
		});

		it("should carry the page a chunk came from", function () {
			let chunks = chunk('', [
				{ number: 3, text: 'Text from page three.' },
				{ number: 4, text: 'Text from page four.' }
			]);
			assert.deepEqual(chunks.map(c => c.page), [3, 4]);
		});

		it("should round-trip an index through its cache file", async function () {
			// The pack is hand-rolled binary, so the write and read paths have to
			// agree on layout and endianness
			let item = await createDataObject('item');
			let attachment = await importFileAttachment('test.pdf', { parentID: item.id });

			let stub = sinon.stub(Ahafrog.AI.Provider, 'embed').callsFake(
				async texts => texts.map((t, i) => Float32Array.from([i + 1, 2, 3, 4]))
			);
			try {
				let first = await Ahafrog.AI.Embeddings.ensure(attachment.id);
				assert.isTrue(first.ok);
				assert.isNotEmpty(first.chunks);

				// A second call must come from the cache, not the provider
				let callsAfterFirst = stub.callCount;
				let second = await Ahafrog.AI.Embeddings.ensure(attachment.id);
				assert.isTrue(second.ok);
				assert.equal(stub.callCount, callsAfterFirst,
					'the cached index should be reused');
				assert.equal(second.chunks.length, first.chunks.length);
				assert.equal(second.chunks[0].text, first.chunks[0].text);
				// Vectors are normalized on write, so they survive as unit vectors
				let magnitude = Math.hypot(...second.chunks[0].vector);
				assert.closeTo(magnitude, 1, 0.001);
			}
			finally {
				stub.restore();
				await item.eraseTx();
			}
		});

		it("should rank chunks by similarity to the question", async function () {
			let item = await createDataObject('item');
			let attachment = await importFileAttachment('test.pdf', { parentID: item.id });

			// Orthogonal vectors: the query matches the first chunk exactly and
			// the others not at all
			let stub = sinon.stub(Ahafrog.AI.Provider, 'embed').callsFake(
				async texts => texts.map(() => Float32Array.from([1, 0, 0, 0]))
			);
			try {
				let hits = await Ahafrog.AI.Embeddings.search([item.id], 'anything', { limit: 5 });
				assert.isNotEmpty(hits);
				assert.equal(hits[0].itemID, item.id);
				assert.closeTo(hits[0].score, 1, 0.001);
			}
			finally {
				stub.restore();
				await item.eraseTx();
			}
		});
	});

	describe("Retrieval", function () {
		it("should stuff when the items fit the budget", async function () {
			let item = await createDataObject('item', { title: 'Small Item' });
			item.setField('abstractNote', 'A short abstract.');
			await item.saveTx();

			let mode = await Ahafrog.AI.Retrieval.decideMode([item.id], 100000);
			assert.equal(mode, 'stuff');
			await item.eraseTx();
		});

		it("should retrieve when the text exceeds the budget and can be searched", async function () {
			let item = await createDataObject('item');
			let attachment = await importFileAttachment('test.pdf', { parentID: item.id });

			// Whatever the PDF extracts to, a one-token budget is over budget
			let mode = await Ahafrog.AI.Retrieval.decideMode([item.id], 1);
			assert.equal(mode, 'retrieve');
			await item.eraseTx();
		});

		it("should stay on stuffing when nothing is searchable", async function () {
			// Over budget but attachment-less: retrieval would come back empty,
			// while Context.build at least truncates to the budget
			let item = await createDataObject('item', { title: 'No Attachment' });
			item.setField('abstractNote', 'word '.repeat(50));
			await item.saveTx();

			let mode = await Ahafrog.AI.Retrieval.decideMode([item.id], 1);
			assert.equal(mode, 'stuff');
			await item.eraseTx();
		});

		it("should turn search hits into passages and a citable index", async function () {
			let item = await createDataObject('item', { title: 'Retrieved Paper' });
			let stub = sinon.stub(Ahafrog.AI.Embeddings, 'search').resolves([
				{ itemID: item.id, text: 'Passage on page seven.', page: 7, score: 0.9 },
				{ itemID: item.id, text: 'A pageless passage.', page: null, score: 0.5 }
			]);
			try {
				let result = await Ahafrog.AI.Retrieval.retrieve('question', [item.id], { limit: 5 });
				assert.lengthOf(result.passages, 2);
				assert.equal(result.passages[0].key, item.key);
				assert.equal(result.passages[0].page, 7);
				// The index carries both the document and the page form, in the
				// same scheme Context.build emits, so resolveCitation() works
				// unchanged on a retrieved turn
				assert.isTrue(result.index.has(`item:${item.key}`));
				assert.isTrue(result.index.has(`item:${item.key}#p7`));
				assert.equal(result.index.get(`item:${item.key}#p7`).page, 7);
			}
			finally {
				stub.restore();
				await item.eraseTx();
			}
		});

		it("should ensure indexes for the items' attachments", async function () {
			let item = await createDataObject('item');
			let attachment = await importFileAttachment('test.pdf', { parentID: item.id });
			let stub = sinon.stub(Ahafrog.AI.Embeddings, 'ensure').resolves({ ok: true, chunks: [] });
			try {
				await Ahafrog.AI.Retrieval.ensure([item.id]);
				assert.isTrue(stub.calledWith(attachment.id));
			}
			finally {
				stub.restore();
				await item.eraseTx();
			}
		});

		it("should render passages with page markers the citation rules expect", async function () {
			let item = await createDataObject('item', { title: 'Formatted Paper' });
			let passages = [
				{ itemID: item.id, key: item.key, title: 'Formatted Paper', text: 'From page 3.', page: 3, score: 1 },
				{ itemID: item.id, key: item.key, title: 'Formatted Paper', text: 'No page here.', page: null, score: 0.5 }
			];
			let text = Ahafrog.AI.Retrieval.formatPassages(passages);
			assert.include(text, `## [item:${item.key}] Formatted Paper`);
			assert.include(text, '[page 3]');
			assert.include(text, 'From page 3.');
			assert.include(text, 'No page here.');
			// One block per document, not one per passage
			assert.equal(text.match(/## \[item:/g).length, 1);
			await item.eraseTx();
		});

		it("should format nothing as an empty string", function () {
			assert.equal(Ahafrog.AI.Retrieval.formatPassages([]), '');
		});
	});

	describe("Ask", function () {
		var item, chatStub, searchStub;

		before(async function () {
			item = await createDataObject('item', { title: 'A Paper On Methods' });
		});

		after(async function () {
			await item.eraseTx();
		});

		afterEach(function () {
			chatStub?.restore();
			searchStub?.restore();
			chatStub = searchStub = null;
		});

		function stubChat(planText, partial = 'Partial.', final = 'Final answer.') {
			let calls = 0;
			chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async () => {
				calls++;
				if (calls === 1) return planText;
				return calls === 2 ? partial : final;
			});
		}

		function stubSearch(hits) {
			searchStub = sinon.stub(Ahafrog.AI.Embeddings, 'search').resolves(hits);
		}

		it("should read a plan that arrives wrapped in a code fence", async function () {
			// Models add fences and preambles regardless of instructions
			stubChat('Sure!\n```json\n{"reasoning":"r","searches":[{"term":"methods","instructions":"i"}]}\n```');
			stubSearch([{ itemID: item.id, text: 'Some passage.', page: null, score: 0.9 }]);

			let result = await Ahafrog.AI.Ask.run([item.id], 'What methods?');
			assert.equal(result.reasoning, 'r');
			assert.lengthOf(result.searches, 1);
			assert.equal(result.searches[0].term, 'methods');
		});

		it("should fall back to searching the question when the plan is unreadable", async function () {
			stubChat('I am not going to give you JSON today.');
			stubSearch([{ itemID: item.id, text: 'Some passage.', page: null, score: 0.9 }]);

			let result = await Ahafrog.AI.Ask.run([item.id], 'What methods?');
			assert.equal(result.searches[0].term, 'What methods?');
			assert.equal(result.answer, 'Final answer.');
		});

		it("should index only what retrieval actually returned", async function () {
			// A citation to a real item that no search surfaced must not resolve --
			// the answer could not have been based on it
			let other = await createDataObject('item', { title: 'Never Retrieved' });
			stubChat('{"reasoning":"r","searches":[{"term":"t","instructions":"i"}]}');
			stubSearch([{ itemID: item.id, text: 'Passage.', page: 7, score: 0.9 }]);

			let result = await Ahafrog.AI.Ask.run([item.id], 'q');
			assert.isTrue(result.index.has(`item:${item.key}#p7`));
			assert.isNull(Ahafrog.AI.Ask.resolveCitation(
				`item:${other.key}`, result.index, libraryID
			));
			await other.eraseTx();
		});

		it("should refuse to answer when nothing was retrieved", async function () {
			// Better than answering from the model's own memory and citing nothing
			stubChat('{"reasoning":"r","searches":[{"term":"t","instructions":"i"}]}');
			stubSearch([]);

			let error;
			try {
				await Ahafrog.AI.Ask.run([item.id], 'q');
			}
			catch (e) {
				error = e;
			}
			assert.ok(error, 'run() should have rejected');
			assert.include(error.message, 'matched the question');
		});

		it("should cap how many searches a plan can request", async function () {
			let many = Array.from({ length: 9 }, (_, i) => ({ term: `t${i}`, instructions: 'i' }));
			stubChat(JSON.stringify({ reasoning: 'r', searches: many }));
			stubSearch([{ itemID: item.id, text: 'Passage.', page: null, score: 0.9 }]);

			let result = await Ahafrog.AI.Ask.run([item.id], 'q');
			assert.isAtMost(result.searches.length, 4);
		});
	});

	describe("Notebook", function () {
		it("should ground a notebook in the collection and its subcollections", async function () {
			// A collection used as a notebook is usually the top of a small tree;
			// answering from only the top level would silently ignore the rest
			let parent = await createDataObject('collection');
			let child = await createDataObject('collection', { parentID: parent.id });
			let a = await createDataObject('item', { collections: [parent.id] });
			let b = await createDataObject('item', { collections: [child.id] });

			let scope = await Ahafrog.AI.Notebook.getScopeItemIDs(parent.id);
			assert.include(scope, a.id);
			assert.include(scope, b.id);
		});

		it("should leave notes and attachments out of the scope", async function () {
			// Context pulls an item's own notes in itself, and an attachment is
			// reached through its parent -- listing them would double-count
			let collection = await createDataObject('collection');
			let item = await createDataObject('item', { collections: [collection.id] });
			let note = new Zotero.Item('note');
			note.libraryID = item.libraryID;
			note.setNote('<p>Loose note.</p>');
			note.addToCollection(collection.id);
			await note.saveTx();

			let scope = await Ahafrog.AI.Notebook.getScopeItemIDs(collection.id);
			assert.include(scope, item.id);
			assert.notInclude(scope, note.id);
		});

		it("should restore a conversation from its note", async function () {
			let item = await createDataObject('item');
			let session = new Ahafrog.AI.Chat.Session({
				libraryID, itemIDs: [item.id], scopeName: 'Reading'
			});
			session.messages = [
				{ role: 'user', content: 'Why?' },
				{ role: 'assistant', content: 'Because **so**.' }
			];
			let note = await session.persist();

			let restored = Ahafrog.AI.Chat.fromNote(note, { libraryID, itemIDs: [item.id] });
			assert.lengthOf(restored.messages, 2);
			assert.equal(restored.messages[0].content, 'Why?');
			assert.equal(restored.messages[1].content, 'Because **so**.');
		});

		it("should resolve a restored answer's citations only within its scope", async function () {
			// A restored turn has no citation index (it is never saved), so it
			// falls back to the conversation's scope: its own papers still link,
			// anything else -- another real item, an invented key -- stays text
			let item = await createDataObject('item');
			let other = await createDataObject('item');
			let session = new Ahafrog.AI.Chat.Session({ libraryID, itemIDs: [item.id] });
			session.messages = [{ role: 'assistant', content: `See [item:${item.key}].` }];
			let note = await session.persist();

			let restored = Ahafrog.AI.Chat.fromNote(note, { libraryID, itemIDs: [item.id] });
			assert.equal(restored.resolveCitation(`item:${item.key}`, 0).item.id, item.id);
			assert.isNull(restored.resolveCitation(`item:${other.key}`, 0));
		});

		it("should start fresh rather than fail on an unreadable conversation", async function () {
			let note = new Zotero.Item('note');
			note.libraryID = libraryID;
			note.setNote('<div data-ai-conversation="not%20json">edited by hand</div>');
			await note.saveTx();

			let restored = Ahafrog.AI.Chat.fromNote(note, { libraryID, itemIDs: [] });
			assert.isEmpty(restored.messages);
		});
	});

	describe("Prompts", function () {
		it("should pass a transformation's instructions through as data", function () {
			// The instructions are user-editable, so they must never be
			// interpreted as template source (cf. GHSA-f35w-wx37-26q7)
			let prompt = Ahafrog.AI.Prompts.transformationSystem('{{ 7 * 7 }}');
			assert.include(prompt, '{{ 7 * 7 }}');
			assert.notInclude(prompt, '49');
		});

		it("should add a prose figure rule when figures are present", function () {
			let s = Ahafrog.AI.Prompts.transformationSystem('SUMMARIZE', { hasFigures: true });
			assert.include(s, 'SUMMARIZE');
			assert.match(s, /Fig(ure)?\.?\s/i);
			assert.notInclude(s, '[item:');
		});

		it("should omit the figure rule with no figures", function () {
			let s = Ahafrog.AI.Prompts.transformationSystem('SUMMARIZE');
			assert.include(s, 'SUMMARIZE');
			assert.notInclude(s, '# FIGURES');
		});

		it("should omit the context section when there is nothing in scope", function () {
			let prompt = Ahafrog.AI.Prompts.chatSystem({ context: '' });
			assert.notInclude(prompt, '# CONTEXT');
		});

		it("should only promise page citations when pages are actually there", function () {
			// The page rule is withheld unless the context carries page markers.
			// Structured text is unavailable in this checkout, so offering the
			// syntax anyway would invite citations that resolve to nothing
			let without = Ahafrog.AI.Prompts.chatSystem({ context: '## [item:ABCD1234] A' });
			assert.notInclude(without, '#p12');

			let with_ = Ahafrog.AI.Prompts.chatSystem({
				context: '## [item:ABCD1234] A', hasPageMarkers: true
			});
			assert.include(with_, '#p12');
		});

		it("should carry the citation rules whenever there is context", function () {
			let prompt = Ahafrog.AI.Prompts.chatSystem({ context: '## [item:ABCD1234] A Paper' });
			assert.include(prompt, '# CITING INSTRUCTIONS');
			assert.include(prompt, '[item:ABCD1234]');
		});
	});

	// Rendering: Insights/Chat live in <ai-item-rail> inside the item pane
	// (same right sidebar), switched via sidenav — not mixed into item-details.
	describe("AI item rail", function () {
		var win, ZoteroPane, item;

		before(async function () {
			win = await loadZoteroPane();
			ZoteroPane = win.ZoteroPane;
			item = await createDataObject('item', { title: 'A Paper With Insights' });
			await ZoteroPane.selectItem(item.id);
		});

		after(async function () {
			await item.eraseTx();
			await Zotero.Promise.delay(100);
			win.close();
		});

		it("should host insights and chat inside the item pane", function () {
			let rail = ZoteroPane.itemPane.querySelector('ai-item-rail');
			assert.ok(rail, "the AI item rail should exist inside item-pane");
			assert.ok(rail.querySelector('ai-insights-box'));
			assert.ok(rail.querySelector('ai-chat-box'));
			assert.isNotOk(ZoteroPane.itemPane._itemDetails.getPane('ai-insights'));
			assert.isNotOk(ZoteroPane.itemPane._itemDetails.getPane('ai-chat'));
		});

		it("should show the rail when sidenav AI is activated", async function () {
			await ZoteroPane.selectItem(item.id);
			assert.isTrue(ZoteroPane.itemPane.aiRailAvailable);
			ZoteroPane.itemPane.showAIRail('ai-insights');
			let rail = ZoteroPane.itemPane.querySelector('ai-item-rail');
			assert.isFalse(rail.hidden);
			assert.isTrue(ZoteroPane.itemPane.aiRailVisible);
			assert.isTrue(ZoteroPane.itemPane._deck.hidden);
		});

		it("should hide the rail for non-regular items", async function () {
			let note = new Zotero.Item('note');
			note.libraryID = item.libraryID;
			note.setNote('<p>Just a note.</p>');
			await note.saveTx();

			ZoteroPane.itemPane._syncAIRail(note);
			assert.isFalse(ZoteroPane.itemPane.aiRailAvailable);
			assert.isTrue(ZoteroPane.itemPane.querySelector('ai-item-rail').hidden);

			ZoteroPane.itemPane._syncAIRail(item);
			assert.isTrue(ZoteroPane.itemPane.aiRailAvailable);

			await note.eraseTx();
		});

		it("should offer a button that opens the transformations menu", function () {
			ZoteroPane.itemPane.showAIRail('ai-insights');
			let section = ZoteroPane.itemPane.querySelector('ai-insights-box');
			assert.ok(section.querySelector('.ai-transformations-popup'));
			assert.ok(section.querySelector('collapsible-section .add'));
		});

		it("should have sidenav buttons that switch to the AI rail", function () {
			let sidenav = ZoteroPane.itemPane._itemDetails.sidenav;
			assert.include(sidenav._builtInPanes, 'ai-insights');
			assert.include(sidenav._builtInPanes, 'ai-chat');
			assert.ok(sidenav.querySelector('[data-pane="ai-insights"]'));
			assert.ok(sidenav.querySelector('[data-pane="ai-chat"]'));
			assert.equal(sidenav.itemPaneHost, ZoteroPane.itemPane);
		});
	});

	describe("source chat section", function () {
		var win, ZoteroPane, item;

		before(async function () {
			win = await loadZoteroPane();
			ZoteroPane = win.ZoteroPane;
			item = await createDataObject('item', { title: 'A Paper To Ask About' });
			await ZoteroPane.selectItem(item.id);
		});

		after(async function () {
			await item.eraseTx();
			await Zotero.Promise.delay(100);
			win.close();
		});

		it("should be present in the AI rail for a regular item", function () {
			ZoteroPane.itemPane.showAIRail('ai-chat');
			let section = ZoteroPane.itemPane.querySelector('ai-chat-box');
			assert.ok(section);
			assert.isFalse(section.hidden);
		});

		it("should let the answer text be selected and copied", async function () {
			// XUL chrome defaults to user-select: none, so an AI answer was
			// unselectable -- the text was on screen and could not be copied
			// out of it. Panels that show text must opt in explicitly.
			ZoteroPane.itemPane.showAIRail('ai-chat');
			let section = ZoteroPane.itemPane.querySelector('ai-chat-box');
			let log = section.querySelector('.ai-conversation') || section;
			let bubble = win.document.createElement('div');
			bubble.className = 'ai-message assistant';
			bubble.textContent = 'Selectable answer text.';
			log.append(bubble);
			try {
				// Selecting is the real test, not the computed value: XUL chrome
				// reports user-select: auto while refusing to build a selection,
				// so only an explicit `user-select: text` actually works
				let sel = win.getSelection();
				let range = win.document.createRange();
				range.selectNodeContents(bubble);
				sel.removeAllRanges();
				sel.addRange(range);
				assert.isAbove(String(sel).length, 0,
					'answer text cannot be selected, so it cannot be copied');
				sel.removeAllRanges();
			}
			finally {
				bubble.remove();
			}
		});

		it("should show a non-empty send button label", async function () {
			ZoteroPane.itemPane.showAIRail('ai-chat');
			let section = ZoteroPane.itemPane.querySelector('ai-chat-box');
			let send = section.querySelector('.ai-chat-send');
			await win.document.l10n.translateElements([send]);
			assert.ok(send.textContent.trim().length, "send button must not be blank");
		});

		it("should focus chat when insight follow-up is clicked", async function () {
			let note = new Zotero.Item('note');
			note.libraryID = item.libraryID;
			note.parentID = item.id;
			note.setNote('<h1>Summary</h1><p>The main claim is X.</p>');
			note.addTag(Ahafrog.AI.Context.INSIGHT_TAG_PREFIX + 'Summary', 1);
			await note.saveTx();

			await ZoteroPane.selectItem(item.id);
			ZoteroPane.itemPane.showAIRail('ai-insights');
			let box = ZoteroPane.itemPane.querySelector('ai-insights-box');
			await box._forceRenderAll();
			let btn = box.querySelector('.ai-insights-follow-up');
			assert.ok(btn, "each insight row should expose a follow-up control");
			await win.document.l10n.translateElements([btn]);
			assert.ok(btn.textContent.trim().length, "follow-up button must not be blank");

			btn.click();
			let chat = ZoteroPane.itemPane.querySelector('ai-chat-box');
			let rail = chat.closest('ai-item-rail');
			assert.isFalse(rail.hidden);
			assert.isFalse(chat.querySelector('.ai-chat-context-chip').hidden);
			assert.isTrue(chat._section.open);

			await note.eraseTx();
		});

		it("should have a sidenav button", function () {
			let sidenav = ZoteroPane.itemPane._itemDetails.sidenav;
			assert.include(sidenav._builtInPanes, 'ai-chat');
			assert.ok(sidenav.querySelector('[data-pane="ai-chat"]'));
		});

		it("should file a new conversation as a child note of the item", async function () {
			let session = new Ahafrog.AI.Chat.Session({
				libraryID: item.libraryID,
				itemIDs: [item.id],
				scopeName: item.getDisplayTitle()
			});
			session.parentItemID = item.id;
			session.messages = [{ role: 'user', content: 'What is the claim?' }];
			let note = await session.persist();

			assert.equal(note.parentItemID, item.id);
			assert.include(
				note.getTags().map(t => t.tag),
				Ahafrog.AI.Chat.CONVERSATION_TAG
			);
		});
	});

	describe("collection context menu", function () {
		var win, ZoteroPane;

		before(async function () {
			win = await loadZoteroPane();
			ZoteroPane = win.ZoteroPane;
		});

		after(async function () {
			await Zotero.Promise.delay(100);
			win.close();
		});

		it("should offer Open AI Notebook on a collection", async function () {
			// The menu maps its options array onto the popup's children by
			// position, so an entry added to one and not the other silently
			// shifts every item after it
			let collection = await createDataObject('collection');
			await selectCollection(win, collection.id);
			await ZoteroPane.buildCollectionContextMenu();

			let menuitem = win.document.getElementById('openAINotebook');
			assert.ok(menuitem, "the menuitem should exist");
			assert.equal(menuitem.getAttribute('hidden'), 'false',
				"it should be visible for a collection");
			assert.equal(menuitem.getAttribute('data-l10n-id'),
				'collections-menu-open-ai-notebook');

			// A menuitem with no resolved label renders as a blank strip, which
			// is indistinguishable from not being there at all
			await win.document.l10n.translateFragment(menuitem);
			assert.isNotEmpty(menuitem.getAttribute('label') || '',
				"the menuitem should have a visible label");
		});

		it("should keep the rest of the menu aligned", async function () {
			// If the positional mapping slipped, a neighbouring item would have
			// picked up the wrong element
			let collection = await createDataObject('collection');
			await selectCollection(win, collection.id);
			await ZoteroPane.buildCollectionContextMenu();

			let removeLibrary = win.document.getElementById('removeLibrary');
			assert.include(removeLibrary.className, 'zotero-menuitem-removeLibrary');
			let newSubcollection = win.document.getElementById('newSubcollection');
			assert.include(newSubcollection.className, 'zotero-menuitem-new-collection');
		});
	});

	describe("preferences pane", function () {
		it("should be registered", function () {
			let pane = Zotero.PreferencePanes.builtInPanes
				.find(p => p.id === 'zotero-prefpane-ai');
			assert.ok(pane, "the AI pane should be registered");
			assert.include(pane.src, 'preferences_ai.xhtml');
		});
	});
});
