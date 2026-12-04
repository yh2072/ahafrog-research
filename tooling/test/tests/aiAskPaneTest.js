"use strict";

describe("ai-ask-pane", function () {
	var win, pane, libraryID;

	before(async function () {
		win = await loadZoteroPane();
		libraryID = Zotero.Libraries.userLibraryID;
		pane = win.document.getElementById('zotero-ai-pane-inner');
	});

	after(function () {
		win.close();
	});

	it("is a registered element, not an unknown tag", function () {
		assert.isNotNull(pane);
		assert.isFunction(pane.newSession,
			"ai-ask-pane must be defined by the time the window loads");
	});

	it("pins the selection at creation", async function () {
		let item = await createDataObject('item', { title: 'Pinned' });
		await win.ZoteroPane.selectItem(item.id);
		await pane.newSession({ kind: 'items' });

		assert.deepEqual(pane.activeSession.itemIDs, [item.id]);
	});

	// The behaviour the whole design turns on. A session that followed the
	// selection would silently change what an answer already on screen was
	// grounded in, and the user would have no way to tell.
	it("does not follow the selection afterwards", async function () {
		let first = await createDataObject('item', { title: 'First' });
		let second = await createDataObject('item', { title: 'Second' });
		await win.ZoteroPane.selectItem(first.id);
		await pane.newSession({ kind: 'items' });

		await win.ZoteroPane.selectItem(second.id);
		await Zotero.Promise.delay(50);

		assert.deepEqual(pane.activeSession.itemIDs, [first.id],
			"the pinned scope survives a selection change");
	});

	it("says what the active session is pinned to", async function () {
		let item = await createDataObject('item', { title: 'Named Paper' });
		await win.ZoteroPane.selectItem(item.id);
		await pane.newSession({ kind: 'items' });

		let header = pane.querySelector('.ai-ask-scope');
		assert.isNotNull(header);
		assert.include(header.textContent, 'Named Paper');
	});

	it("warns that a library session sees no full text", async function () {
		await pane.newSession({ kind: 'library' });
		assert.isFalse(pane.activeSession.includeFullText);
		assert.isNotNull(pane.querySelector('.ai-ask-scope-notice'));
	});

	it("an item session carries no such warning", async function () {
		let item = await createDataObject('item', { title: 'Full Text Fine' });
		await win.ZoteroPane.selectItem(item.id);
		await pane.newSession({ kind: 'items' });

		assert.isTrue(pane.activeSession.includeFullText);
		assert.isNull(pane.querySelector('.ai-ask-scope-notice'));
	});

	it("lists every session it has created in the switcher", async function () {
		let item = await createDataObject('item', { title: 'Switcher' });
		await win.ZoteroPane.selectItem(item.id);
		let a = await pane.newSession({ kind: 'items', name: 'Thread A' });
		let b = await pane.newSession({ kind: 'items', name: 'Thread B' });
		assert.notEqual(a.note.id, b.note.id);

		await pane.refreshSessions();
		let switcher = pane.querySelector('.ai-ask-sessions');
		assert.isNotNull(switcher);
		let titles = [...switcher.options].map(o => o.textContent);
		assert.includeMembers(titles, ['Thread A', 'Thread B']);
	});

	// Regression: two conversations on one item were both named after the item,
	// so the switcher showed two identical rows. The data layer was correct all
	// along -- distinct notes, both listed -- but a user cannot act on rows they
	// cannot tell apart, which reads as the feature not working at all.
	it("makes two conversations on one item distinguishable", async function () {
		let item = await createDataObject('item', { title: 'One Paper' });
		await win.ZoteroPane.selectItem(item.id);

		// No name argument, which is exactly what the New button passes
		await pane.newSession();
		await pane.newSession();

		let listed = await Ahafrog.AI.Sessions.list({ libraryID, itemID: item.id });
		let titles = listed.map(entry => entry.title);
		assert.lengthOf(titles, 2);
		assert.equal(new Set(titles).size, 2, `both were named ${titles[0]}`);
		assert.include(titles.join(' '), 'One Paper',
			"the disambiguated name still says what it is about");
	});

	// Regression: init() rendered the scope and the messages but never populated
	// the switcher, so opening the pane on a library full of conversations
	// showed an empty dropdown.
	it("lists conversations that already exist when the pane opens", async function () {
		let item = await createDataObject('item', { title: 'Pre-existing' });
		await Ahafrog.AI.Sessions.create({
			libraryID, kind: 'items', itemIDs: [item.id], name: 'Made earlier'
		});

		// createXULElement, not createElement: in a XUL document createElement
		// builds an HTML element, and the custom element never initializes
		let fresh = win.document.createXULElement('ai-ask-pane');
		win.document.getElementById('zotero-ai-pane').append(fresh);
		try {
			await waitForCallback(
				() => fresh.querySelector('.ai-ask-sessions')?.options.length > 0,
				50, 5
			);
			let titles = [...fresh.querySelector('.ai-ask-sessions').options]
				.map(o => o.textContent);
			assert.include(titles, 'Made earlier');
		}
		finally {
			fresh.remove();
		}
	});

	it("reopens a session from the switcher with its turns", async function () {
		let item = await createDataObject('item', { title: 'Reopened' });
		await win.ZoteroPane.selectItem(item.id);
		let session = await pane.newSession({ kind: 'items', name: 'Has turns' });
		session.messages = [
			{ role: 'user', content: 'why?' },
			{ role: 'assistant', content: 'because' }
		];
		await session.persist();

		await pane.newSession({ kind: 'items', name: 'Something else' });
		await pane.openSession(session.note.id);

		assert.equal(pane.activeSession.note.id, session.note.id);
		assert.lengthOf(pane.activeSession.messages, 2);
	});
});
