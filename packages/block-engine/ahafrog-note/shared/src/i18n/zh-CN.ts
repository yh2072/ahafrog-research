// Simplified Chinese for the block engine's own UI copy.
//
// Keyed by the English source string exactly as the engine writes it -- a key
// that no longer matches simply falls through to English, which is the failure
// mode we want: an untranslated label, never a blank one or a raw key.
//
// Terminology notes, so later additions stay consistent:
//   block  -> 块        surface/edgeless -> 画布
//   doc    -> 文档      frame            -> 画框
//   note   -> 笔记      embed            -> 嵌入

import type { LocaleTable } from './index';

export const zhCN: LocaleTable = {
  // -- slash menu groups ----------------------------------------------------
  Basic: '基础',
  'Content & Media': '内容与媒体',
  Database: '数据库',
  Date: '日期',
  Actions: '操作',
  Page: '页面',

  // -- paragraph and heading conversions ------------------------------------
  Text: '正文',
  'Start typing with plain text.': '从纯文本开始输入。',
  'Heading 1': '一级标题',
  'Headings in the largest font.': '最大字号的标题。',
  'Heading 2': '二级标题',
  'Headings in the 2nd font size.': '第二级字号的标题。',
  'Heading 3': '三级标题',
  'Headings in the 3rd font size.': '第三级字号的标题。',
  'Heading 4': '四级标题',
  'Headings in the 4th font size.': '第四级字号的标题。',
  'Heading 5': '五级标题',
  'Headings in the 5th font size.': '第五级字号的标题。',
  'Heading 6': '六级标题',
  'Headings in the 6th font size.': '第六级字号的标题。',
  'Other Headings': '更多标题',
  'Bulleted List': '无序列表',
  'Create a bulleted list.': '创建一个无序列表。',
  'Numbered List': '有序列表',
  'Create a numbered list.': '创建一个有序列表。',
  'To-do List': '待办列表',
  'Add tasks to a to-do list.': '添加待办事项。',
  'Code Block': '代码块',
  'Code snippet with formatting.': '带语法高亮的代码片段。',
  Quote: '引用',
  'Add a blockquote for emphasis.': '插入引用块以示强调。',
  Divider: '分隔线',
  'Visually separate content.': '在视觉上分隔内容。',
  Callout: '标注',
  'Let your words stand out.': '让这段文字更醒目。',

  // -- equations ------------------------------------------------------------
  Equation: '公式',
  'Formula block with LaTeX rendering.': '使用 LaTeX 渲染的公式块。',
  'Create a equation block.': '创建一个公式块。',
  'Inline equation': '行内公式',
  'Create a inline equation.': '创建一个行内公式。',

  // -- content and media ----------------------------------------------------
  Image: '图片',
  'Insert an image.': '插入一张图片。',
  Attachment: '附件',
  'Attach a file to document.': '向文档添加一个附件。',
  PDF: 'PDF',
  'Upload a PDF to document.': '向文档上传一个 PDF。',
  Link: '链接',
  'Add a bookmark for reference.': '添加一个书签以供参考。',
  Embed: '嵌入',
  'For Google Drive, and more.': '支持 Google Drive 等。',
  GitHub: 'GitHub',
  'Link to a GitHub repository.': '链接到一个 GitHub 仓库。',
  YouTube: 'YouTube',
  'Embed a YouTube video.': '嵌入一个 YouTube 视频。',
  Figma: 'Figma',
  'Embed a Figma document.': '嵌入一个 Figma 文档。',
  Loom: 'Loom',
  'Embed a Loom video.': '嵌入一个 Loom 视频。',

  // -- documents and canvas -------------------------------------------------
  'New Doc': '新建文档',
  'Start a new document.': '新建一个文档。',
  'Linked Doc': '链接文档',
  'Link to another document.': '链接到另一个文档。',
  Frame: '画框',
  'Insert a blank frame': '插入一个空白画框',
  'Mind Map': '思维导图',
  'Insert a mind map': '插入一张思维导图',
  'Frame: ': '画框：',
  'Group: ': '分组：',

  // -- tables and views -----------------------------------------------------
  Table: '表格',
  'Create a simple table.': '创建一个简单表格。',
  'Table View': '表格视图',
  'Display items in a table format.': '以表格形式展示条目。',
  'Kanban View': '看板视图',
  'Visualize data in a dashboard.': '以看板形式可视化数据。',
  'Calendar View': '日历视图',
  'Display items by date in a calendar.': '按日期在日历中展示条目。',

  // -- dates ----------------------------------------------------------------
  Today: '今天',
  Tomorrow: '明天',
  Yesterday: '昨天',
  Now: '此刻',
  Todo: '待办',

  // -- line actions ---------------------------------------------------------
  'Move Up': '上移',
  'Shift this line up.': '将该行上移。',
  'Move Down': '下移',
  'Shift this line down.': '将该行下移。',
  Copy: '复制',
  'Copy this line to clipboard.': '复制该行到剪贴板。',
  Duplicate: '创建副本',
  'Create a duplicate of this line.': '创建该行的一个副本。',
  Delete: '删除',
  'Remove this line permanently.': '永久删除该行。',

  // -- toolbar actions ------------------------------------------------------
  // Translated centrally in widgets/toolbar/src/utils.ts, where an action's
  // copy becomes DOM, so these cover every configs/toolbar.ts at once.
  Delete: '删除',
  Copy: '复制',
  Duplicate: '创建副本',
  Rename: '重命名',
  Reload: '重新加载',
  Download: '下载',
  Caption: '题注',
  Size: '尺寸',
  Original: '原始尺寸',
  Slicer: '切分',
  Ungroup: '取消编组',
  'Copy link': '复制链接',
  'Remove link': '移除链接',
  'Edit Description': '编辑描述',
  'Card view': '卡片视图',
  'Embed view': '嵌入视图',
  'Inline view': '行内视图',
  'Turn into card view': '转为卡片视图',
  'Open this doc': '打开此文档',
  'Create Linked Doc': '创建关联文档',
  'Insert to page': '插入到页面',
  'Insert into Page': '插入到页面',
  'Duplicate as note': '复制为笔记',
  'View in Toc': '在目录中查看',
  'Replace attachment': '替换附件',
  'Auto height': '自动高度',
  'Customized height': '自定义高度',
  'Horizontal style': '横向样式',
  'Vertical style': '纵向样式',
  'Large horizontal style': '大号横向样式',
  'Small horizontal style': '小号横向样式',
  'Large vertical style': '大号纵向样式',
  'Small vertical style': '小号纵向样式',
  'Align left': '左对齐',
  'Align center': '居中对齐',
  'Align right': '右对齐',

  // -- inline text formatting (slash menu's Style group) --------------------
  // The group label comes from the '2_Style@N' group key, the item names from
  // textFormatConfigs. Code and Link are filtered out of that group upstream,
  // so they are not listed here.
  Style: '样式',
  Bold: '加粗',
  Italic: '斜体',
  Underline: '下划线',
  Strikethrough: '删除线',
  'Background Color': '背景色',
  'Change background color': '更改背景色',
  'Icon Picker': '图标选择器',
  'Change icon': '更改图标',
  'Inline Equation': '行内公式',
  'Create Table': '创建表格',

  // -- edgeless toolbar ------------------------------------------------------
  // Translated centrally in widgets/edgeless-toolbar/src/button/tool-icon-button.ts,
  // where every tool button's tooltip becomes DOM.
  Group: '编组',
  Lock: '锁定',
  Color: '颜色',
  Font: '字体',
  Square: '正方形',
  Ellipse: '椭圆',
  Diamond: '菱形',
  Triangle: '三角形',
  'Add text': '添加文本',
  'A visual divider': '视觉分隔',
  'Align objects': '对齐对象',
  'Box shadow': '方框阴影',
  'No shadow': '无阴影',
  'Paper shadow': '纸质阴影',
  'Film shadow': '胶片阴影',
  'Sticker shadow': '贴纸阴影',
  'Floating shadow': '浮动阴影',
  // Upstream ships this typo; keyed as written so it still resolves
  'Floation shadow': '浮动阴影',
  'Border style': '边框样式',
  'Font style': '字体样式',
  'Display mode': '显示模式',
  'Connector shape': '连接线形状',
  'Draw connector': '绘制连接线',
  'Flip direction': '翻转方向',
  'Rounded rectangle': '圆角矩形',
  'Release from group': '移出编组',
  '(Coming soon)': '（即将推出）',
  'Drag/Click to insert Text block': '拖动或点击插入文本块',
  'Drag/Click to insert Heading 1': '拖动或点击插入一级标题',
  'Drag/Click to insert Heading 2': '拖动或点击插入二级标题',
  'Drag/Click to insert Heading 3': '拖动或点击插入三级标题',
  'Drag/Click to insert Heading 4': '拖动或点击插入四级标题',
  'Drag/Click to insert Heading 5': '拖动或点击插入五级标题',
  'Drag/Click to insert Heading 6': '拖动或点击插入六级标题',
  'Drag/Click to insert Bulleted List': '拖动或点击插入无序列表',
  'Drag/Click to insert Numbered List': '拖动或点击插入有序列表',
  'Drag/Click to insert To-do List': '拖动或点击插入待办列表',
  'Drag/Click to insert Code Block': '拖动或点击插入代码块',
  'Drag/Click to insert Quote': '拖动或点击插入引用',

  // -- presentation ----------------------------------------------------------
  // The toolbar shown while presenting frames. Rendered by the same
  // edgeless-tool-icon-button, so these need no extra wiring.
  Next: '下一页',
  Previous: '上一页',
  'Enter Full Screen': '进入全屏',
  'Exit Full Screen': '退出全屏',
  // Our own slash command (features/capture/shared/editor/ask-slash.ts)
  // The same words as the dialog it opens (note-ask-title in zotero.ftl)
  'Ask your library': '问问文库',
  'Answer from the papers in this project, with citations.': '根据本项目的论文回答，并附引用。',
  // Import dialog (widgets/linked-doc import-doc.ts)
  'Import': '导入',
  'Import a Markdown or HTML file into this note.': '把 Markdown 或 HTML 文件导入这条笔记。',
  'Importing the file may take some time. It depends on document size and complexity.':
    '导入可能需要一点时间，取决于文件的大小和复杂程度。',
};
