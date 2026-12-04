// EditorCore 是整个 note-editor 里插件数量最多、构造过程最重的一个类 --
// 它在构造函数里就把全部插件拉起来（math、table、citation、drag、node views ...）。
// 这个 helper 集中放它在 jsdom 下能跑起来所需的全部桩，别的测试文件不需要这些桩，
// 也不该因为 import 这个 helper 而被污染。
//
// 探索过程发现（见 task-2 报告）：构造一个完整 EditorCore 实际上不需要
// requestAnimationFrame / getClientRects / ResizeObserver 之类的桩 --
// 用到 getBoundingClientRect 的地方（drag.js、table.js、link.js、search.js）
// 都只在鼠标事件触发的回调里才会跑，构造阶段和普通 dispatch 不会碰到它们。
// 真正必需的桩只有 window/document/Node/DOMParser 这几个 jsdom 全局，
// 和其它测试文件（schema-compat.js 等）用的是同一套。

import { JSDOM } from 'jsdom';

// 装好 EditorCore 依赖的 jsdom 全局。跟其它测试文件一样在 before() 里调用一次，
// 动态 import 必须在这之后进行，否则 schema/index.js 等模块的顶层代码会拿到 undefined 的 document
export function installEditorCoreDom() {
	let dom = new JSDOM('<!doctype html><html><body></body></html>');
	global.window = dom.window;
	global.document = dom.window.document;
	global.Node = dom.window.Node;
	global.DOMParser = dom.window.DOMParser;
	global.__BUILD__ = 'zotero';
	return dom;
}

// 用没有副作用的桩函数填满 EditorCore 构造函数要求的全部 options 回调，
// 同时把每次调用记录进 calls，方便测试断言"回调确实按预期被调用了"
export function createHarnessOptions(overrides = {}) {
	let calls = {
		onUpdate: [],
		onUpdateCitationItemsList: [],
		onSubscribe: [],
		onUnsubscribe: [],
		onInsertObject: [],
		onOpenURL: [],
		onOpenAnnotation: [],
		onImportImages: [],
		onShowCitationItem: [],
		onOpenCitationPage: [],
		onOpenCitationPopup: [],
		onOpenContextMenu: []
	};

	let record = (name) => (...args) => {
		calls[name].push(args);
	};

	let defaults = {
		value: '<p></p>',
		reloaded: false,
		readOnly: false,
		// 关掉 drag 插件不是因为它在 jsdom 下跑不起来（试过，能跑），
		// 而是它跟这批测试想锁定的行为无关，减少一个不必要的变量
		disableDrag: true,
		isAttachmentNote: false,
		unsaved: false,
		onSubscribe: record('onSubscribe'),
		onUnsubscribe: record('onUnsubscribe'),
		onInsertObject: record('onInsertObject'),
		onOpenURL: record('onOpenURL'),
		onOpenAnnotation: record('onOpenAnnotation'),
		onImportImages: record('onImportImages'),
		onShowCitationItem: record('onShowCitationItem'),
		onOpenCitationPage: record('onOpenCitationPage'),
		onOpenCitationPopup: record('onOpenCitationPopup'),
		onUpdate: record('onUpdate'),
		onUpdateCitationItemsList: record('onUpdateCitationItemsList'),
		onOpenContextMenu: record('onOpenContextMenu'),
		placeholder: '',
		smartQuotes: true,
		mode: 'test',
		viewMode: 'test'
	};

	let options = Object.assign({}, defaults, overrides);
	return { options, calls };
}

// 构造一个完整 EditorCore 实例。EditorCore 类本身在导入时才拿到（由调用方传入），
// 避免这个 helper 自己 import editor-core.js -- 每个测试文件各自动态 import 一次，
// 跟仓库里其它测试文件（schema-compat.js 等）的既有模式保持一致
export function createEditorCore(EditorCore, overrides = {}) {
	let { options, calls } = createHarnessOptions(overrides);
	let core = new EditorCore(options);
	return { core, calls, options };
}

// 触发一次同步的 update（走 dispatchTransaction 里 tr.getMeta('system') 为真的分支），
// 不必等 1000ms 的 debouncedUpdate，也不需要伪造计时器
export function dispatchSystemUpdate(core, mutate) {
	let { state, dispatch } = core.view;
	let tr = mutate ? mutate(state.tr) : state.tr.insertText(' ', 1);
	tr.setMeta('system', true);
	dispatch(tr);
}
