import { expect } from 'chai';
import { JSDOM } from 'jsdom';

let fromHTML;
let buildHeadings;

before(async () => {
	let dom = new JSDOM('<!doctype html><html><body></body></html>');
	global.window = dom.window;
	global.document = dom.window.document;
	global.__BUILD__ = 'zotero';
	({ fromHTML } = await import('../src/core/schema/index.js'));
	({ buildHeadings } = await import('../src/core/plugins/outline.js'));
});

describe('buildHeadings', () => {
	it('finds nothing in a note without headings', () => {
		expect(buildHeadings(fromHTML('<p>just prose</p>'))).to.have.length(0);
	});

	it('reads level and text', () => {
		let headings = buildHeadings(fromHTML('<h2>Methods</h2>'));
		expect(headings).to.have.length(1);
		expect(headings[0].level).to.equal(2);
		expect(headings[0].text).to.equal('Methods');
	});

	it('keeps document order across levels', () => {
		let doc = fromHTML('<h1>A</h1><p>x</p><h3>B</h3><h2>C</h2>');
		expect(buildHeadings(doc).map(h => h.text)).to.deep.equal(['A', 'B', 'C']);
		expect(buildHeadings(doc).map(h => h.level)).to.deep.equal([1, 3, 2]);
	});

	it('flattens inline marks into plain text', () => {
		let headings = buildHeadings(fromHTML('<h1>A <em>very</em> <strong>bold</strong> title</h1>'));
		expect(headings[0].text).to.equal('A very bold title');
	});

	// pos 要能被 view.nodeDOM 直接消费，所以必须是标题节点自身的位置。
	// 差一位就会滚到上一个块 —— 那种错在界面上看着"几乎对"，最难发现。
	it('reports a pos that resolves back to the heading node', () => {
		let doc = fromHTML('<p>intro</p><h2>Methods</h2><p>body</p>');
		let { pos } = buildHeadings(doc)[0];
		expect(doc.nodeAt(pos).type.name).to.equal('heading');
		expect(doc.nodeAt(pos).textContent).to.equal('Methods');
	});

	it('finds a heading nested inside a blockquote', () => {
		let headings = buildHeadings(fromHTML('<blockquote><h3>Aside</h3></blockquote>'));
		expect(headings).to.have.length(1);
		expect(headings[0].text).to.equal('Aside');
	});

	it('keeps empty headings so the outline stays aligned with the doc', () => {
		let headings = buildHeadings(fromHTML('<h1>A</h1><h2></h2><h2>C</h2>'));
		expect(headings.map(h => h.text)).to.deep.equal(['A', '', 'C']);
	});
});
