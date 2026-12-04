'use strict';

import { schema } from '../schema';
import { UNCHECKED } from '../block-decorations/task-list';

// 插入任务项 = 建一个无序列表，再在行首放一个复选框字符 --
// 没有新节点类型，所以官方 Zotero 打开时看到的是一个普通列表
function insertTaskItem(editorCore) {
	editorCore.pluginState.menu.bulletList.run();
	// run() 之后 state 已经换了一份，必须重新读 --
	// 用旧 state 里的 selection 会插错位置
	let view = editorCore.view;
	view.dispatch(view.state.tr.insertText(UNCHECKED + ' ', view.state.selection.from));
	return true;
}

// Callout = 一个 blockquote + 首行的约定 emoji。
// 没有新节点类型，官方 Zotero 里降级为一条以 emoji 开头的引用。
function insertCallout(editorCore, marker) {
	editorCore.pluginState.menu.blockquote.run();
	let view = editorCore.view;
	view.dispatch(view.state.tr.insertText(marker + ' ', view.state.selection.from));
	return true;
}

// 派发器不能放进 menu.js：表格、公式、图片三个插入命令根本不在 Menu 类里，
// 它们分别挂在 editorCore.pluginState.table、editorCore 本身、
// editorCore.pluginState.image 上（见 src/ui/editor.js:36-49）。
// 派发器需要拿到整个 editorCore 才够得着全部命令，所以单独成文件。

/**
 * 把斜杠菜单选中的条目落到已有命令上。
 * 这里刻意不重新实现任何插入逻辑，只做一层转发 --
 * 每个分支都对应工具栏上早已存在的入口。
 *
 * @param {EditorCore} editorCore
 * @param {object} item items.js 里的一条
 * @returns {boolean}
 */
export function runSlashCommand(editorCore, item) {
	let menu = editorCore.pluginState.menu;
	switch (item.command) {
		case 'heading':
			// menu 上是 heading1 / heading2 / heading3 三个独立命令
			menu['heading' + item.attrs.level].run();
			return true;
		case 'bulletList':
			menu.bulletList.run();
			return true;
		case 'orderedList':
			menu.orderedList.run();
			return true;
		case 'blockquote':
			menu.blockquote.run();
			return true;
		case 'codeBlock':
			menu.codeBlock.run();
			return true;
		case 'math':
			editorCore.insertMath();
			return true;
		case 'table':
			editorCore.pluginState.table.insertTable(2, 2);
			return true;
		case 'image':
			editorCore.pluginState.image.openFilePicker();
			return true;
		case 'horizontalRule': {
			// 分隔线在 menu 上没有对应命令，只有一条 "---" 输入规则 --
			// 这里直接插节点，与 input-rules.js:76 的做法一致
			let { state, dispatch } = editorCore.view;
			dispatch(state.tr.replaceSelectionWith(schema.nodes.horizontalRule.create()));
			return true;
		}
		case 'taskList':
			return insertTaskItem(editorCore);
		case 'callout':
			return insertCallout(editorCore, item.attrs.marker);
		default:
			return false;
	}
}
