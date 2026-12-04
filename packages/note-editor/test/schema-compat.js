import { expect } from 'chai';
import { JSDOM } from 'jsdom';

// Schema 模块在导入时就会用到全局 document，所以必须先装 DOM 再动态导入 --
// 普通的静态 import 会被提升到 before() 之前执行
let schema, toHTML, fromHTML, Metadata;

before(async () => {
	let dom = new JSDOM('<!doctype html><html><body></body></html>');
	global.window = dom.window;
	global.document = dom.window.document;
	// webpack DefinePlugin 在构建时注入（webpack.config.js:130），Node 里要自己给
	global.__BUILD__ = 'zotero';
	({ schema, toHTML, fromHTML } = await import('../src/core/schema/index.js'));
	Metadata = (await import('../src/core/schema/metadata.js')).default;
});

// toHTML 接的是 Fragment 加一个 Metadata 实例（见 editor-core.js:479），
// 输出会被包进 <div data-schema-version="N">
function serialize(html) {
	return toHTML(fromHTML(html).content, new Metadata({}));
}

function versionOf(serialized) {
	let match = /data-schema-version="(\d+)"/.exec(serialized);
	return match ? parseInt(match[1]) : null;
}

describe('schema compatibility', () => {
	it('schema version constant must stay at 10', () => {
		// 本轮全部功能都以 Decoration 实现，不应触碰这个数字。
		// 这条断言让任何提升都必须是刻意的，而不是顺手改出来的。
		expect(schema.version).to.equal(10);
	});

	it('serializes at the lowest version the document actually needs', () => {
		// schema/utils.js:58-68 会按笔记实际用到的特性下调版本号。
		// 这就是为什么升版本只影响用到新构造的笔记，而不是全部 --
		// 本轮成本模型的依据，锁在这里防止它被无意改掉。
		let plain = serialize('<p>Hello</p>');
		expect(versionOf(plain)).to.equal(9);
	});

	it('never serializes above the schema version', () => {
		let samples = [
			'<p>Hello</p>',
			'<ul><li>☐ a</li></ul>',
			'<blockquote><p>⚠️ x</p></blockquote>',
			'<pre>let x = 1;</pre>'
		];
		for (let sample of samples) {
			expect(versionOf(serialize(sample))).to.be.at.most(schema.version);
		}
	});

	it('preserves the task list convention verbatim', () => {
		let out = serialize('<ul><li>☐ Write the intro</li><li>☑ Read the paper</li></ul>');
		expect(out).to.contain('☐ Write the intro');
		expect(out).to.contain('☑ Read the paper');
	});

	it('preserves the callout convention verbatim', () => {
		let out = serialize('<blockquote><p>⚠️ Check the sample size</p></blockquote>');
		expect(out).to.contain('<blockquote>');
		expect(out).to.contain('⚠️ Check the sample size');
	});

	it('preserves code block content verbatim', () => {
		let out = serialize('<pre>let x = 1;</pre>');
		expect(out).to.contain('<pre>let x = 1;</pre>');
	});

	it('is stable -- a second round-trip changes nothing', () => {
		// 真正要锁的是"往返稳定"，而不是"等于我手写的 HTML"。
		// 装饰层方案的全部承诺压在这条上：插件只画不改，文档必须原样往返。
		let samples = [
			'<p>Hello</p>',
			'<ul><li>☐ Write the intro</li><li>☑ Read the paper</li></ul>',
			'<blockquote><p>⚠️ Check the sample size</p></blockquote>',
			'<pre>let x = 1;</pre>',
			'<h1>Title</h1><p>Body with <strong>bold</strong> and <a href="https://example.com">a link</a>.</p>'
		];
		for (let sample of samples) {
			let once = serialize(sample);
			expect(serialize(once)).to.equal(once);
		}
	});
});
