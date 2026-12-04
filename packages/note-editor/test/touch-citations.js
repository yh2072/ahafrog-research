import { expect } from 'chai';
import { JSDOM } from 'jsdom';

let schema, EditorState;
let touchCitations;

before(async () => {
	let dom = new JSDOM('<!doctype html><html><body></body></html>');
	global.window = dom.window;
	global.document = dom.window.document;
	global.__BUILD__ = 'zotero';
	({ schema } = await import('../src/core/schema/index.js'));
	({ EditorState } = await import('prosemirror-state'));
	({ touchCitations } = await import('../src/core/commands.js'));
});

describe('touchCitations', () => {
	it('bumps a citation node version to the next integer without mutating the original attrs', () => {
		let citationNode = schema.nodes.citation.create({
			nodeID: 'abc',
			version: 1,
			citation: { citationItems: [], properties: {} }
		});
		let paragraph = schema.nodes.paragraph.create(null, [citationNode]);
		let doc = schema.nodes.doc.create(null, [paragraph]);
		let state = EditorState.create({ doc, schema });

		// 抓住执行前的 attrs 引用,确认命令没有原地改写它
		let originalAttrs = citationNode.attrs;

		let dispatchedTr = null;
		touchCitations()(state, tr => { dispatchedTr = tr; });

		expect(dispatchedTr).to.not.equal(null);
		let newState = state.apply(dispatchedTr);

		let updatedNode;
		newState.doc.descendants(node => {
			if (node.type === schema.nodes.citation) {
				updatedNode = node;
			}
		});

		expect(updatedNode.attrs.version).to.equal(2);
		expect(originalAttrs.version).to.equal(1);
	});
});
