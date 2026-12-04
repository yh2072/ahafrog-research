import { expect } from 'chai';
import { JSDOM } from 'jsdom';

let collectRanges;

before(async () => {
	let dom = new JSDOM('<!doctype html><html><body></body></html>');
	global.window = dom.window;
	global.document = dom.window.document;
	global.__BUILD__ = 'zotero';
	({ collectRanges } = await import('../src/core/plugins/code-highlight.js'));
});

// 直接喂 hast 形状，不依赖 lowlight 对某段代码的具体判断 --
// 那样测的是 highlight.js 的行为，不是我们的偏移计算
function el(className, children) {
	return { type: 'element', tagName: 'span', properties: { className }, children };
}

function text(value) {
	return { type: 'text', value };
}

describe('collectRanges', () => {
	it('returns nothing for plain text', () => {
		let out = [];
		collectRanges([text('hello')], 0, out);
		expect(out).to.have.length(0);
	});

	it('maps a single span to its character range', () => {
		let out = [];
		collectRanges([el(['hljs-keyword'], [text('let')]), text(' x')], 0, out);
		expect(out).to.deep.equal([{ from: 0, to: 3, classes: 'hljs-keyword' }]);
	});

	it('offsets by preceding text', () => {
		let out = [];
		collectRanges([text('  '), el(['hljs-string'], [text('"hi"')])], 0, out);
		expect(out[0]).to.deep.equal({ from: 2, to: 6, classes: 'hljs-string' });
	});

	it('honours the start offset', () => {
		let out = [];
		collectRanges([el(['hljs-number'], [text('42')])], 10, out);
		expect(out[0]).to.deep.equal({ from: 10, to: 12, classes: 'hljs-number' });
	});

	it('joins multiple class names', () => {
		let out = [];
		collectRanges([el(['hljs-title', 'function_'], [text('f')])], 0, out);
		expect(out[0].classes).to.equal('hljs-title function_');
	});

	it('emits both outer and inner ranges when nested', () => {
		let out = [];
		collectRanges([el(['outer'], [text('a'), el(['inner'], [text('bc')])])], 0, out);
		// 内层先入队（递归在元素闭合前完成），两者范围都要对
		expect(out).to.deep.equal([
			{ from: 1, to: 3, classes: 'inner' },
			{ from: 0, to: 3, classes: 'outer' }
		]);
	});

	it('skips elements with no class', () => {
		let out = [];
		collectRanges([{ type: 'element', tagName: 'span', properties: {}, children: [text('x')] }], 0, out);
		expect(out).to.have.length(0);
	});

	it('skips zero-width elements', () => {
		let out = [];
		collectRanges([el(['hljs-keyword'], [])], 0, out);
		expect(out).to.have.length(0);
	});

	it('returns the total consumed length', () => {
		let end = collectRanges([text('ab'), el(['x'], [text('cde')])], 0, []);
		expect(end).to.equal(5);
	});
});
