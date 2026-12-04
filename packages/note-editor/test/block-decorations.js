import { expect } from 'chai';
import { JSDOM } from 'jsdom';

let schema, fromHTML, toHTML, Metadata, EditorState;
let findTaskRanges, toggleAt, UNCHECKED;
let findCalloutRanges;

before(async () => {
	let dom = new JSDOM('<!doctype html><html><body></body></html>');
	global.window = dom.window;
	global.document = dom.window.document;
	global.__BUILD__ = 'zotero';
	({ schema, fromHTML, toHTML } = await import('../src/core/schema/index.js'));
	Metadata = (await import('../src/core/schema/metadata.js')).default;
	({ EditorState } = await import('prosemirror-state'));
	({ findTaskRanges, toggleAt, UNCHECKED } = await import('../src/core/block-decorations/task-list.js'));
	({ findCalloutRanges } = await import('../src/core/block-decorations/callout.js'));
});

function serialize(doc) {
	return toHTML(doc.content, new Metadata({}));
}

describe('findTaskRanges', () => {
	it('finds nothing in a plain list', () => {
		expect(findTaskRanges(fromHTML('<ul><li>plain</li></ul>'))).to.have.length(0);
	});

	it('finds an unchecked task', () => {
		let ranges = findTaskRanges(fromHTML('<ul><li>☐ write intro</li></ul>'));
		expect(ranges).to.have.length(1);
		expect(ranges[0].checked).to.equal(false);
	});

	it('finds a checked task', () => {
		expect(findTaskRanges(fromHTML('<ul><li>☑ done</li></ul>'))[0].checked).to.equal(true);
	});

	it('finds multiple tasks', () => {
		expect(findTaskRanges(fromHTML('<ul><li>☐ a</li><li>☑ b</li></ul>'))).to.have.length(2);
	});

	it('points markerFrom at the marker character', () => {
		// 位置算错是这类装饰最典型的 bug，且症状是"高亮偏一格"这种容易被忽略的形态
		let doc = fromHTML('<ul><li>☐ write intro</li></ul>');
		let { markerFrom, markerTo } = findTaskRanges(doc)[0];
		expect(doc.textBetween(markerFrom, markerTo)).to.equal(UNCHECKED);
	});

	it('points markerFrom correctly on the second item too', () => {
		let doc = fromHTML('<ul><li>☐ first</li><li>☑ second</li></ul>');
		let ranges = findTaskRanges(doc);
		expect(doc.textBetween(ranges[1].markerFrom, ranges[1].markerTo)).to.equal('☑');
	});

	it('covers the whole item with itemFrom/itemTo', () => {
		let doc = fromHTML('<ul><li>☐ write intro</li></ul>');
		let { itemFrom, itemTo } = findTaskRanges(doc)[0];
		expect(doc.textBetween(itemFrom, itemTo, ' ', ' ')).to.contain('write intro');
	});

	it('ignores a checkbox character that is not first', () => {
		expect(findTaskRanges(fromHTML('<ul><li>see ☐ here</li></ul>'))).to.have.length(0);
	});
});

describe('toggleAt', () => {
	it('flips unchecked to checked', () => {
		let doc = fromHTML('<ul><li>☐ write intro</li></ul>');
		let state = EditorState.create({ doc, schema });
		let { markerFrom, checked } = findTaskRanges(doc)[0];
		let next = state.apply(toggleAt(state.tr, markerFrom, checked));
		expect(findTaskRanges(next.doc)[0].checked).to.equal(true);
	});

	it('flips checked back to unchecked', () => {
		let doc = fromHTML('<ul><li>☑ done</li></ul>');
		let state = EditorState.create({ doc, schema });
		let { markerFrom, checked } = findTaskRanges(doc)[0];
		let next = state.apply(toggleAt(state.tr, markerFrom, checked));
		expect(findTaskRanges(next.doc)[0].checked).to.equal(false);
	});

	it('keeps the rest of the item text intact', () => {
		let doc = fromHTML('<ul><li>☐ write intro</li></ul>');
		let state = EditorState.create({ doc, schema });
		let { markerFrom, checked } = findTaskRanges(doc)[0];
		let next = state.apply(toggleAt(state.tr, markerFrom, checked));
		expect(serialize(next.doc)).to.contain('write intro');
	});

	it('toggles only the targeted item', () => {
		let doc = fromHTML('<ul><li>☐ a</li><li>☐ b</li></ul>');
		let state = EditorState.create({ doc, schema });
		let ranges = findTaskRanges(doc);
		let next = state.apply(toggleAt(state.tr, ranges[1].markerFrom, ranges[1].checked));
		let after = findTaskRanges(next.doc);
		expect(after[0].checked).to.equal(false);
		expect(after[1].checked).to.equal(true);
	});
});

describe('findCalloutRanges', () => {
	it('ignores a plain blockquote', () => {
		expect(findCalloutRanges(fromHTML('<blockquote><p>just a quote</p></blockquote>'))).to.have.length(0);
	});

	it('recognises a warning callout', () => {
		let ranges = findCalloutRanges(fromHTML('<blockquote><p>⚠️ check the sample size</p></blockquote>'));
		expect(ranges).to.have.length(1);
		expect(ranges[0].kind).to.equal('warning');
	});

	it('recognises a tip callout', () => {
		expect(findCalloutRanges(fromHTML('<blockquote><p>💡 try a smaller step</p></blockquote>'))[0].kind).to.equal('tip');
	});

	it('recognises pin and important', () => {
		expect(findCalloutRanges(fromHTML('<blockquote><p>📌 remember</p></blockquote>'))[0].kind).to.equal('pin');
		expect(findCalloutRanges(fromHTML('<blockquote><p>❗ urgent</p></blockquote>'))[0].kind).to.equal('important');
	});

	it('requires a space after the marker', () => {
		expect(findCalloutRanges(fromHTML('<blockquote><p>⚠️no space</p></blockquote>'))).to.have.length(0);
	});

	it('only looks at the first paragraph', () => {
		expect(findCalloutRanges(fromHTML('<blockquote><p>plain</p><p>⚠️ later</p></blockquote>'))).to.have.length(0);
	});

	it('does not descend into nested callouts', () => {
		let doc = fromHTML('<blockquote><p>⚠️ outer</p><blockquote><p>💡 inner</p></blockquote></blockquote>');
		let ranges = findCalloutRanges(doc);
		expect(ranges).to.have.length(1);
		expect(ranges[0].kind).to.equal('warning');
	});

	it('covers the whole blockquote with from/to', () => {
		let doc = fromHTML('<blockquote><p>⚠️ check this</p></blockquote>');
		let { from, to } = findCalloutRanges(doc)[0];
		expect(doc.textBetween(from, to, ' ', ' ')).to.contain('check this');
	});

	// markerFrom/markerTo 喂给 Decoration.inline 画 emoji 列。
	// 位置口径是 UTF-16 码元，⚠️ 占两个而 ❗ 只占一个 --
	// 用 textBetween 反查，算错一位这里就会红。
	it('covers exactly the marker with markerFrom/markerTo', () => {
		let doc = fromHTML('<blockquote><p>⚠️ check this</p></blockquote>');
		let { markerFrom, markerTo } = findCalloutRanges(doc)[0];
		expect(doc.textBetween(markerFrom, markerTo)).to.equal('⚠️');
	});

	it('handles a single-code-unit marker', () => {
		let doc = fromHTML('<blockquote><p>❗ urgent</p></blockquote>');
		let { markerFrom, markerTo } = findCalloutRanges(doc)[0];
		expect(doc.textBetween(markerFrom, markerTo)).to.equal('❗');
	});

	it('handles a surrogate-pair marker', () => {
		let doc = fromHTML('<blockquote><p>💡 try this</p></blockquote>');
		let { markerFrom, markerTo } = findCalloutRanges(doc)[0];
		expect(doc.textBetween(markerFrom, markerTo)).to.equal('💡');
	});
});

describe('conventions survive serialization', () => {
	it('task markers round-trip unchanged', () => {
		let html = '<ul><li>☐ a</li><li>☑ b</li></ul>';
		let out = serialize(fromHTML(html));
		expect(out).to.contain('☐ a');
		expect(out).to.contain('☑ b');
	});

	it('callout markers round-trip unchanged', () => {
		let out = serialize(fromHTML('<blockquote><p>⚠️ careful</p></blockquote>'));
		expect(out).to.contain('⚠️ careful');
	});
});
