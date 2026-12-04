"use strict";

describe("AI.Math helpers", function () {
	var renderMathInElement;
	var win, doc;

	before(async function () {
		({ renderMathInElement } = ChromeUtils.importESModule(
			"chrome://zotero/content/elements/utils/aiMath.mjs"
		));
		win = await loadZoteroPane();
		doc = win.document;
	});

	after(function () {
		win.close();
	});

	it("should render display and inline math", function () {
		let root = doc.createElement('div');
		root.innerHTML = '<p>Value $v$ and $$E=mc^2$$</p>';
		renderMathInElement(root);
		assert.ok(root.querySelector('.katex'), 'expected katex output');
		assert.notInclude(root.textContent, '$$');
	});

	it("should not rewrite math inside code/pre", function () {
		let root = doc.createElement('div');
		root.innerHTML = '<pre>$v$</pre><code>$x$</code>';
		renderMathInElement(root);
		assert.equal(root.querySelector('pre').textContent, '$v$');
		assert.equal(root.querySelector('code').textContent, '$x$');
	});

	it("should leave broken latex readable", function () {
		let root = doc.createElement('div');
		root.innerHTML = '<p>$\\notacommand$</p>';
		renderMathInElement(root);
		assert.ok(root.textContent.length);
	});

	it("should still linkify citations after math render", function () {
		let { renderMessage } = ChromeUtils.importESModule(
			"chrome://zotero/content/elements/utils/aiConversation.mjs"
		);
		let session = {
			resolveCitation: (id) => {
				if (id === 'item:ABCD1234') {
					return {
						item: {
							isNote: () => false,
							getField: (f) => (f === 'firstCreator' ? 'Doe' : '2020-01-01'),
							getDisplayTitle: () => 'A Paper'
						}
					};
				}
				return null;
			}
		};
		let bubble = renderMessage(
			doc,
			{ role: 'assistant', content: 'See $a$ and [item:ABCD1234].' },
			0,
			session,
			() => {}
		);
		assert.ok(bubble.querySelector('.katex'), 'math should render');
		assert.ok(bubble.querySelector('a.ai-citation'), 'citation should linkify');
	});
});
