"use strict";

// A new collection is named where it lives: ZoteroPane.newCollection() makes
// it and hands its row to the same rename input that F2 and a slow double
// click have always used. It replaced a modal window that asked for the name
// and for "Create in", which the clicked row already answers.
describe("Naming a new collection", function () {
	var win, zp, cv;

	before(async function () {
		win = await loadZoteroPane();
		zp = win.ZoteroPane;
		cv = zp.collectionsView;
	});

	after(function () {
		win.close();
	});

	// renderItem fills the input and selects its text from a setTimeout, so
	// the row is not ready to type into the moment newCollection() returns.
	// (Whether the input also holds the keyboard focus is between Gecko and
	// the window manager, and a test window in the background is not the
	// place to ask -- the app answers that one.)
	async function editingInput() {
		let input;
		for (let i = 0; i < 40; i++) {
			input = win.document.querySelector('#collection-tree .row.editing input');
			// Setting an input's value leaves the caret at the end; the whole
			// name selected is select() having run
			if (input && input.value && input.selectionStart == 0
					&& input.selectionEnd == input.value.length) {
				return input;
			}
			await Zotero.Promise.delay(25);
		}
		assert.ok(input, 'the new row is not being renamed');
		throw new Error('the rename input never selected the name to type over');
	}

	function key(name) {
		return new win.KeyboardEvent('keydown', { key: name, code: name, bubbles: true });
	}

	it("takes a name typed into the row", async function () {
		await selectLibrary(win);
		let id = await zp.newCollection();
		let collection = Zotero.Collections.get(id);
		assert.isTrue(collection.name.startsWith(Zotero.getString('pane.collections.untitled')));
		assert.equal(cv.selectedTreeRow.ref.id, id);

		let input = await editingInput();
		// The whole name is selected, so the first keystroke replaces it
		assert.equal(input.value, collection.name);
		assert.equal(input.selectionStart, 0);
		assert.equal(input.selectionEnd, collection.name.length);

		// What typing leaves behind: the value, and the 'input' event the row
		// listens to. (Composing pinyin into it is Gecko's own affair -- this
		// is a plain <html:input>, as the dialog's field was.)
		input.value = 'ab语义';
		input.dispatchEvent(new win.Event('input', { bubbles: true }));
		assert.equal(cv._editing.editingName, 'ab语义');

		let saved = waitForNotifierEvent('modify', 'collection');
		input.dispatchEvent(key('Enter'));
		await saved;
		assert.equal(collection.name, 'ab语义');

		await collection.eraseTx();
	});

	it("drops the collection again on Escape, and puts you back", async function () {
		let parent = await createDataObject('collection', { name: 'Naming cancel' });
		await cv.selectCollection(parent.id);

		let id = await zp.newCollection(parent.key);
		let input = await editingInput();

		let erased = waitForNotifierEvent('delete', 'collection');
		input.dispatchEvent(key('Escape'));
		await erased;

		// Cancelling the name cancels the collection, rather than leaving an
		// "Untitled" behind for the user to delete
		assert.notOk(Zotero.Collections.get(id));
		assert.notOk(cv._editing);

		// And the user is left where they were working, not on whichever row
		// happened to fall into the deleted one's place -- and stays there,
		// rather than being moved on once the deletion settles
		assert.equal(cv.selectedTreeRow.id, 'C' + parent.id);
		await Zotero.Promise.delay(250);
		assert.equal(cv.selectedTreeRow.id, 'C' + parent.id);
		await parent.eraseTx();
	});

	it("puts a subcollection in the collection that asked for one", async function () {
		let parent = await createDataObject('collection', { name: 'Naming parent' });
		await cv.selectCollection(parent.id);

		let id = await zp.newCollection(parent.key);
		assert.equal(Zotero.Collections.get(id).parentID, parent.id);
		// The parent opened and the new row is the selected one, rather than
		// the name being typed somewhere the user cannot see
		await editingInput();
		assert.equal(cv.selectedTreeRow.ref.id, id);

		cv.stopEditing();
		await parent.eraseTx();
	});
});
