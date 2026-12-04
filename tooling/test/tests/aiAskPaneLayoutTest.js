"use strict";

describe("AI Ask pane layout", function () {
	var win, doc;

	before(async function () {
		win = await loadZoteroPane();
		doc = win.document;
	});

	after(function () {
		win.close();
	});

	// The whole point of this task. A pane inside tabs-deck belongs to one tab;
	// a sibling of it is on screen in every tab. If this ever regresses, the
	// conversation silently disappears when the user opens a reader.
	it("sits outside tabs-deck, so it survives a tab switch", function () {
		let pane = doc.getElementById('zotero-ai-pane');
		let deck = doc.getElementById('tabs-deck');

		assert.isNotNull(pane, "the pane exists");
		assert.isNotNull(deck);
		assert.isFalse(deck.contains(pane),
			"the pane must not be inside the per-tab deck");
		assert.equal(pane.parentElement, deck.parentElement,
			"the pane is a sibling of the deck, like zotero-context-pane");
	});

	it("starts collapsed, so an upgrade does not rearrange the window", function () {
		let pane = doc.getElementById('zotero-ai-pane');
		assert.equal(pane.getAttribute('collapsed'), 'true');
	});

	it("toggles both the pane and its splitter", function () {
		let pane = doc.getElementById('zotero-ai-pane');
		let splitter = doc.getElementById('zotero-ai-splitter');
		assert.isNotNull(splitter);

		win.ZoteroPane.toggleAskPane();
		assert.equal(pane.getAttribute('collapsed'), 'false');
		assert.equal(splitter.getAttribute('hidden'), 'false');

		win.ZoteroPane.toggleAskPane();
		assert.equal(pane.getAttribute('collapsed'), 'true');
		assert.equal(splitter.getAttribute('hidden'), 'true');
	});

	it("persists its width and open state across a restart", function () {
		let pane = doc.getElementById('zotero-ai-pane');
		let persist = pane.getAttribute('zotero-persist') || '';
		assert.include(persist, 'width');
		assert.include(persist, 'collapsed');
	});
});
