"use strict";

// Opening a saved conversation a second time: its answers' citations have to
// stay links. The per-turn index is never saved, so they used to fall back to
// raw "[item:KEY]" text.
describe("A reopened AI conversation", function () {
	var paper, outsider;

	before(async function () {
		paper = await createDataObject('item', { title: 'Paper2Agent' });
		outsider = await createDataObject('item', { title: 'Not in this chat' });
	});

	after(async function () {
		await paper.eraseTx();
		await outsider.eraseTx();
	});

	it("still links the papers it is about, and only those", async function () {
		let s = new Ahafrog.AI.Chat.Session({
			libraryID: paper.libraryID,
			itemIDs: [paper.id],
			scopeName: 'Paper2Agent'
		});
		s.messages = [
			{ role: 'user', content: 'How are tools locked?' },
			{ role: 'assistant', content: `Locked [item:${paper.key}], see p. 3 [item:${paper.key}#p3].`, index: new Map() }
		];
		await s.persist();

		let reopened = Ahafrog.AI.Chat.fromNote(s.note);
		let resolved = reopened.resolveCitation(`item:${paper.key}`, 1);
		assert.ok(resolved, 'a key of the paper in scope resolves');
		assert.equal(resolved.item.id, paper.id);
		assert.equal(reopened.resolveCitation(`item:${paper.key}#p3`, 1).page, 3);
		assert.isNull(reopened.resolveCitation(`item:${outsider.key}`, 1),
			'a real item outside the conversation is not linked');
		assert.isNull(reopened.resolveCitation('item:ZZZZ9999', 1), 'an invented key is not linked');
		await s.note.eraseTx();
	});

	it("keeps the model's numbering when a paragraph splits a numbered list", function () {
		let html = Ahafrog.AI.Markdown.toHTML('1. **First**\n\nText.\n\n2. **Second**\n\nMore.');
		assert.include(html, '<ol start="2">');
	});
});
