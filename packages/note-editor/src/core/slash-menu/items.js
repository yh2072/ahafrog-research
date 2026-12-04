'use strict';

// 斜杠菜单的候选清单。顺序即展示顺序；同组行必须连续（groupItems 按遭遇序切段）。
// `command` 对应 run-command.js 里的分发分支；`attrs` 传给该命令。
// `aliases` 是检索词 -- 中英文都放这里，匹配只看这个字段，不看标题。
// `group` 仿 BlockSuite：`${groupIndex}_${Name}@${itemIndex}`，Name 用于 Fluent
// `note-editor-slash-group-${name.toLowerCase()}`；数字前缀不参与运行时排序。
//
// 之所以不匹配标题：标题是本地化字符串，纯函数一旦依赖 l10n 就没法在 Node 里测。
// 把中文检索词直接放进 aliases，匹配保持纯粹，而"敲什么能出什么"完全由这张表控制。
export const SLASH_MENU_ITEMS = [
	{ id: 'heading1', titleKey: 'note-editor-heading-1', aliases: ['h1', 'heading1', '标题1', '标题'], command: 'heading', attrs: { level: 1 }, group: '1_Style@0' },
	{ id: 'heading2', titleKey: 'note-editor-heading-2', aliases: ['h2', 'heading2', '标题2'], command: 'heading', attrs: { level: 2 }, group: '1_Style@1' },
	{ id: 'heading3', titleKey: 'note-editor-heading-3', aliases: ['h3', 'heading3', '标题3'], command: 'heading', attrs: { level: 3 }, group: '1_Style@2' },
	{ id: 'bulletList', titleKey: 'note-editor-bullet-list', aliases: ['ul', 'list', 'bullet', '列表', '无序列表'], command: 'bulletList', group: '2_List@0' },
	{ id: 'orderedList', titleKey: 'note-editor-ordered-list', aliases: ['ol', 'number', 'ordered', '编号', '有序列表'], command: 'orderedList', group: '2_List@1' },
	{ id: 'taskList', titleKey: 'note-editor-task-list', aliases: ['todo', 'task', 'check', '任务', '待办'], command: 'taskList', group: '2_List@2' },
	{ id: 'table', titleKey: 'note-editor-table', aliases: ['table', '表', '表格'], command: 'table', group: '3_Insert@0' },
	// codeBlock 与 blockquote 复用工具栏已有的叫法，不另造一套词汇
	{ id: 'codeBlock', titleKey: 'note-editor-monospaced', aliases: ['code', 'pre', '代码'], command: 'codeBlock', group: '3_Insert@1' },
	{ id: 'blockquote', titleKey: 'note-editor-block-quote', aliases: ['quote', '引用'], command: 'blockquote', group: '3_Insert@2' },
	{ id: 'math', titleKey: 'note-editor-math', aliases: ['math', 'latex', 'formula', '公式'], command: 'math', group: '3_Insert@3' },
	{ id: 'image', titleKey: 'note-editor-image', aliases: ['image', 'img', 'picture', '图', '图片'], command: 'image', group: '3_Insert@4' },
	{ id: 'horizontalRule', titleKey: 'note-editor-horizontal-rule', aliases: ['hr', 'divider', 'rule', '分隔', '分隔线'], command: 'horizontalRule', group: '3_Insert@5' },
	// Callout 单独成组：信息架构上它不是"插入附件"，而是一种块样式入口
	{ id: 'calloutWarning', titleKey: 'note-editor-callout-warning', aliases: ['warn', 'warning', 'callout', '警告'], command: 'callout', attrs: { marker: '⚠️' }, group: '4_Callout@0' },
	{ id: 'calloutTip', titleKey: 'note-editor-callout-tip', aliases: ['tip', 'note', 'info', '提示'], command: 'callout', attrs: { marker: '💡' }, group: '4_Callout@1' }
];
