import { expect } from 'chai';
import { JSDOM } from 'jsdom';

let schema, EditorState, EditorView;
let search, searchKey;

before(async () => {
	let dom = new JSDOM('<!doctype html><html><body></body></html>');
	global.window = dom.window;
	global.document = dom.window.document;
	global.__BUILD__ = 'zotero';
	({ schema } = await import('../src/core/schema/index.js'));
	({ EditorState } = await import('prosemirror-state'));
	({ EditorView } = await import('prosemirror-view'));
	({ search, searchKey } = await import('../src/core/plugins/search.js'));
});

describe('search plugin destroy', () => {
	it('removes the actual scroll listener and resets tracking state, without leaving a pending scroll timer', async () => {
		let doc = schema.nodes.doc.create(null, [
			schema.nodes.paragraph.create(null, schema.text('hello world'))
		]);
		let state = EditorState.create({
			doc,
			schema,
			plugins: [search()]
		});
		let view = new EditorView(document.body, { state });

		// 统计 document.body 上 scroll 监听器的注册/移除,校验二者用的是同一个函数引用
		let added = [];
		let removed = [];
		let originalAdd = document.body.addEventListener.bind(document.body);
		let originalRemove = document.body.removeEventListener.bind(document.body);
		document.body.addEventListener = (type, listener, options) => {
			if (type === 'scroll') added.push(listener);
			return originalAdd(type, listener, options);
		};
		document.body.removeEventListener = (type, listener, options) => {
			if (type === 'scroll') removed.push(listener);
			return originalRemove(type, listener, options);
		};

		let pluginState = searchKey.getState(view.state);
		pluginState.setActive(true);

		expect(added).to.have.length(1);

		// 手动填充搜索结果,绕过 debounce,让真实的 scroll 事件能进入 _handleScroll 的定时器分支
		pluginState.results = [{ from: 1, to: 2 }];
		pluginState.selectedResultIndex = 0;
		document.body.dispatchEvent(new window.Event('scroll'));
		expect(pluginState.scrollTimer).to.not.equal(null);

		view.destroy();

		expect(removed).to.have.length(1);
		expect(removed[0]).to.equal(added[0]);
		expect(pluginState.scrollListenerAttached).to.equal(false);
		expect(pluginState.scrollContainer).to.equal(null);
		expect(pluginState.scrollTimer).to.equal(null);

		document.body.addEventListener = originalAdd;
		document.body.removeEventListener = originalRemove;

		// 等过原定时器的触发时间,确认它没有对已销毁的 view 派发事务(否则会抛错)
		await new Promise(resolve => setTimeout(resolve, 150));
	});
});
