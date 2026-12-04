import { expect } from 'chai';
import { JSDOM } from 'jsdom';

let schema, EditorState, EditorView;
let readOnly;

before(async () => {
	let dom = new JSDOM('<!doctype html><html><body></body></html>');
	global.window = dom.window;
	global.document = dom.window.document;
	global.__BUILD__ = 'zotero';
	({ schema } = await import('../src/core/schema/index.js'));
	({ EditorState } = await import('prosemirror-state'));
	({ EditorView } = await import('prosemirror-view'));
	({ readOnly } = await import('../src/core/plugins/read-only.js'));
});

describe('readOnly plugin', () => {
	it('blocks doc changes when enable is a live getter returning true', () => {
		let locked = { value: true };
		let doc = schema.nodes.doc.create(null, [
			schema.nodes.paragraph.create(null, schema.text('hello'))
		]);
		let state = EditorState.create({
			doc,
			schema,
			plugins: [readOnly({ enable: () => locked.value })]
		});
		let view = new EditorView(document.body, {
			state,
			editable: () => !locked.value
		});
		let before = view.state.doc.textContent;
		view.dispatch(view.state.tr.insertText('x', 1));
		expect(view.state.doc.textContent).to.equal(before);
		view.destroy();
	});

	it('allows doc changes after enable getter flips to false', () => {
		let locked = { value: true };
		let doc = schema.nodes.doc.create(null, [
			schema.nodes.paragraph.create(null, schema.text('hello'))
		]);
		let state = EditorState.create({
			doc,
			schema,
			plugins: [readOnly({ enable: () => locked.value })]
		});
		let view = new EditorView(document.body, {
			state,
			editable: () => !locked.value
		});
		locked.value = false;
		view.setProps({ editable: () => !locked.value });
		view.dispatch(view.state.tr.insertText('x', 1));
		expect(view.state.doc.textContent).to.equal('xhello');
		view.destroy();
	});
});
