import { expect } from 'chai';
import { JSDOM } from 'jsdom';

let schema, fromHTML, EditorState, TextSelection;
let continueTaskListItem, isTaskListItem, isEmptyTaskListItem, UNCHECKED;

before(async () => {
	let dom = new JSDOM('<!doctype html><html><body></body></html>');
	global.window = dom.window;
	global.document = dom.window.document;
	global.__BUILD__ = 'zotero';
	({ schema, fromHTML } = await import('../src/core/schema/index.js'));
	({ EditorState, TextSelection } = await import('prosemirror-state'));
	({ continueTaskListItem, isTaskListItem, isEmptyTaskListItem }
		= await import('../src/core/commands/continue-task-list-item.js'));
	({ UNCHECKED } = await import('../src/core/block-decorations/task-list.js'));
});

function stateAtEndOf(html) {
	let doc = fromHTML(html);
	let state = EditorState.create({ doc, schema });
	// Cursor at end of first textblock content
	let pos = null;
	doc.descendants((node, p) => {
		if (pos !== null) {
			return false;
		}
		if (node.isTextblock) {
			pos = p + 1 + node.content.size;
			return false;
		}
	});
	return state.apply(state.tr.setSelection(TextSelection.create(state.doc, pos)));
}

describe('continueTaskListItem', () => {
	it('recognises task markers', () => {
		let doc = fromHTML('<ul><li>☐ a</li></ul>');
		let item = doc.firstChild.firstChild;
		expect(isTaskListItem(item)).to.equal(true);
		expect(isEmptyTaskListItem(item)).to.equal(false);
	});

	it('treats marker-only rows as empty', () => {
		let doc = fromHTML(`<ul><li>${UNCHECKED} </li></ul>`);
		expect(isEmptyTaskListItem(doc.firstChild.firstChild)).to.equal(true);
	});

	it('does nothing in a plain list', () => {
		let state = stateAtEndOf('<ul><li>plain</li></ul>');
		expect(continueTaskListItem(state, null)).to.equal(false);
	});

	it('splits a non-empty task and seeds ☐ on the new row', () => {
		let state = stateAtEndOf('<ul><li>☐ write intro</li></ul>');
		let next = null;
		expect(continueTaskListItem(state, (tr) => { next = state.apply(tr); })).to.equal(true);
		let html = '';
		next.doc.descendants((node) => {
			if (node.type.name === 'listItem') {
				html += node.textContent + '|';
			}
		});
		expect(html).to.include('☐ write intro');
		expect(html).to.match(new RegExp(`${UNCHECKED} \\|?$|${UNCHECKED} \\|`));
		let items = [];
		next.doc.descendants((node) => {
			if (node.type.name === 'listItem') {
				items.push(node.textContent);
			}
		});
		expect(items).to.have.length(2);
		expect(items[1].charAt(0)).to.equal(UNCHECKED);
	});

	it('lifts out of the list on an empty task', () => {
		let state = stateAtEndOf(`<ul><li>${UNCHECKED} </li></ul>`);
		let next = null;
		expect(continueTaskListItem(state, (tr) => { next = state.apply(tr); })).to.equal(true);
		let hasList = false;
		next.doc.descendants((node) => {
			if (node.type.name === 'bulletList') {
				hasList = true;
			}
		});
		expect(hasList).to.equal(false);
	});
});
