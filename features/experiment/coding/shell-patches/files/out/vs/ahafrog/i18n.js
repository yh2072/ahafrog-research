/*---------------------------------------------------------------------------------------------
 *  AhaFrog Research: the app's interface language for the Coding workbench's own copy.
 *
 *  VS Code's strings go through nls.js (see ahafrogLookup there). Void's do not: its
 *  React panels and a few contrib files render English literals. This module is the
 *  one place their Chinese lives, keyed by the exact English the UI renders, so a
 *  string nobody translated stays English rather than turning into a key.
 *
 *  The language is the app's (codingInstance.js -> ?afLocale= -> webClientServer.js
 *  -> globalThis._VSCODE_NLS_LANGUAGE); the workbench never chooses its own.
 *--------------------------------------------------------------------------------------------*/
const ZH = {
	// Empty-editor watermark
	'Chat': '聊天',
	'Quick Edit': '快速编辑',
	'Open Folder': '打开文件夹',
	'Open SSH': '打开 SSH',
	// Actions (command palette, sidebar title bar)
	'New Chat': '新建聊天',
	'View Past Chats': '查看历史聊天',
	'AhaFrog Research Settings': 'AhaFrog Research 设置',
	'Open AhaFrog Research Sidebar': '打开 AhaFrog Research 侧栏',
	'Jump to Chat': '跳到聊天',
	'AhaFrog Research Agent': 'AhaFrog Research 智能体',
	// Chat panel
	'Thinking': '思考中',
	'Thinking disabled': '已关闭思考',
	'Reasoning': '推理',
	'Previous Threads': '历史对话',
	'Show less': '收起',
	'Edit your message...': '编辑你的消息…',
	'Enter instructions...': '输入指令…',
	'Needs Approval': '需要批准',
	'Open settings': '打开设置',
	'Lint errors': 'Lint 错误',
	'Fix lint errors': '修复 Lint 错误',
	'No lint errors found.': '没有发现 Lint 错误。',
	'Agent': '智能体',
	'Normal chat': '普通聊天',
	'Gather': '收集',
	'Edits files and uses tools': '可编辑文件并使用工具',
	"Reads files, but can't edit": '只读文件，不能编辑',
	'Stop': '停止',
	'Copy': '复制',
	'Copied!': '已复制！',
	'Could not copy': '复制失败',
	'Copy Code': '复制代码',
	'Apply': '应用',
	'Apply Code': '应用代码',
	'Applying': '正在应用',
	'Stop Apply': '停止应用',
	'Accept': '接受',
	'Reject': '拒绝',
	'Accept All': '全部接受',
	'Accept all': '全部接受',
	'Reject All': '全部拒绝',
	'Reject all': '全部拒绝',
	'Accept File': '接受此文件',
	'Accept file': '接受此文件',
	'Reject File': '拒绝此文件',
	'Reject file': '拒绝此文件',
	'Approve': '批准',
	'Cancel': '取消',
	'Canceled': '已取消',
	'Confirm': '确认',
	'Done': '完成',
	'Delete thread': '删除对话',
	'Duplicate thread': '复制对话',
	'Today': '今天',
	'Yesterday': '昨天',
	'Checkpoint': '检查点',
	'No changes': '没有更改',
	'No changes yet': '还没有更改',
	'No files with changes': '没有已更改的文件',
	'Error': '错误',
	'Full Error: ': '完整错误：',
	'Error accessing chat history.': '读取聊天记录时出错。',
	'Error running tool': '运行工具出错',
	'Results truncated.': '结果已截断。',
	'Tool Request Accepted': '已接受工具请求',
	'Tool Request Rejected': '已拒绝工具请求',
	'Invalid parameters': '参数无效',
	'MCP tool not found': '找不到 MCP 工具',
	'Add to Chat': '添加到聊天',
	'Edit Inline': '行内编辑',
	'Disable Suggestions?': '关闭建议？',
	// Tool activity
	'Read file': '读取文件',
	'Reading file': '正在读取文件',
	'Edit file': '编辑文件',
	'Editing file': '正在编辑文件',
	'Edited file': '已编辑文件',
	'Write file': '写入文件',
	'Writing file': '正在写入文件',
	'Wrote file': '已写入文件',
	'Create': '创建',
	'Creating': '正在创建',
	'Created': '已创建',
	'Delete': '删除',
	'Deleting': '正在删除',
	'Deleted': '已删除',
	'Search': '搜索',
	'Searching': '正在搜索',
	'Searched': '已搜索',
	'Search by file name': '按文件名搜索',
	'Searching by file name': '正在按文件名搜索',
	'Searched by file name': '已按文件名搜索',
	'Search in file': '在文件中搜索',
	'Searching in file': '正在文件中搜索',
	'Searched in file': '已在文件中搜索',
	'Inspect folder': '查看文件夹',
	'Inspecting folder': '正在查看文件夹',
	'Inspected folder': '已查看文件夹',
	'Inspect folder tree': '查看目录树',
	'Inspecting folder tree': '正在查看目录树',
	'Inspected folder tree': '已查看目录树',
	'Read lint errors': '读取 Lint 错误',
	'Reading lint errors': '正在读取 Lint 错误',
	'Run terminal': '运行终端命令',
	'Running terminal': '正在运行终端命令',
	'Ran terminal': '已运行终端命令',
	'Open terminal': '打开终端',
	'Opening terminal': '正在打开终端',
	'Opened terminal': '已打开终端',
	'Kill terminal': '结束终端',
	'Killing terminal': '正在结束终端',
	'Killed terminal': '已结束终端',
	'Running': '运行中',
	'Generating': '正在生成',
	'Calling': '正在调用',
	'Called': '已调用',
	'Call': '调用',
	'Go to file': '转到文件',
	'Uses regex search': '使用正则搜索',
	// Settings
	'Settings': '设置',
	'All Settings': '全部设置',
	'General': '常规',
	'General Settings': '常规设置',
	'Advanced Settings': '高级设置',
	'Models': '模型',
	'Model Name': '模型名称',
	'Provider Name': '服务商名称',
	'Add a model': '添加模型',
	'Add a Provider': '添加服务商',
	'Custom model': '自定义模型',
	'Enable a model': '启用模型',
	'Enabled': '已启用',
	'Disabled': '已停用',
	'Detected locally': '本地检测到',
	'Show in Dropdown': '在下拉列表中显示',
	'Hide from Dropdown': '从下拉列表中隐藏',
	'Refresh Models': '刷新模型',
	'No models available': '没有可用模型',
	'Override model defaults': '覆盖模型默认值',
	'Local Providers': '本地服务商',
	'Main Providers': '主要服务商',
	'Local': '本地',
	'Cloud/Other': '云端/其他',
	'Free': '免费',
	'Paid': '付费',
	'Local models should be detected automatically. You can add custom models below.': '本地模型会被自动检测。你也可以在下方添加自定义模型。',
	'Feature Options': '功能选项',
	'Autocomplete': '自动补全',
	'Fast Apply': '快速应用',
	'Slow Apply': '慢速应用',
	'Rewrite whole files': '整文件重写',
	'Output Search/Replace blocks': '输出查找/替换块',
	'Settings that control the behavior of the Apply button.': '控制“应用”按钮行为的设置。',
	'Settings that control the behavior of the commit message generator.': '控制提交信息生成器行为的设置。',
	'Auto-accept LLM changes': '自动接受模型的更改',
	'Show suggestions on select': '选中时显示建议',
	'Same as Chat model': '与聊天模型相同',
	'Different model': '另选模型',
	'Source Control': '源代码管理',
	'Tools': '工具',
	'Tools are functions that LLMs can call. Some tools require user approval.': '工具是模型可以调用的函数，部分工具需要你批准。',
	'Tool Auto-Accept Toggle': '工具自动接受开关',
	'Autorefresh Toggle': '自动刷新开关',
	'No tools available': '没有可用工具',
	'No servers found': '没有找到服务器',
	'Add MCP Server': '添加 MCP 服务器',
	'MCP tools': 'MCP 工具',
	'Command:': '命令：',
	'Editor': '编辑器',
	'One-Click Switch': '一键迁移',
	'Transfer your editor settings into AhaFrog Research.': '把你的编辑器设置迁移到 AhaFrog Research。',
	'Transfer your settings from an existing editor?': '要从现有编辑器迁移设置吗？',
	'Transferring': '正在迁移',
	'Settings Transferred': '设置已迁移',
	'Import/Export': '导入/导出',
	"Transfer AhaFrog Research's settings and chats in and out.": '导入或导出 AhaFrog Research 的设置和聊天。',
	'Import Settings': '导入设置',
	'Export Settings': '导出设置',
	'Reset Settings': '重置设置',
	'Import Chats': '导入聊天',
	'Export Chats': '导出聊天',
	'Reset Chats': '重置聊天',
	'Confirm Reset': '确认重置',
	'Built-in Settings': '内置设置',
	'IDE settings, keyboard settings, and theme customization.': 'IDE 设置、键盘设置和主题定制。',
	'Keyboard Settings': '键盘设置',
	'Theme Settings': '主题设置',
	'Settings and Themes': '设置与主题',
	'Metrics': '使用统计',
	'Very basic anonymous usage tracking helps us keep AhaFrog Research running smoothly. You may opt out below. Regardless of this setting, AhaFrog Research never sees your code, messages, or API keys.': '非常基础的匿名使用统计帮助我们让 AhaFrog Research 运行顺畅，你可以在下方关闭。无论如何设置，AhaFrog Research 都不会看到你的代码、消息或 API 密钥。',
	'Opt-out (requires restart)': '退出统计（需要重启）',
	'Open Logs': '打开日志',
	'AI Instructions': 'AI 指令',
	'Disable system message': '关闭系统消息',
	'See onboarding screen?': '查看引导页？',
	'Experimental.': '实验功能。',
	'Save': '保存',
	'Remove': '移除',
	'Add': '添加',
	'Added': '已添加',
	'Keep': '保留',
	'Invalid JSON': 'JSON 无效',
	'Please enter a model name.': '请输入模型名称。',
	'Please select a provider.': '请选择服务商。',
	'Provider required': '需要选择服务商',
	'This model already exists.': '这个模型已存在。',
	'Model not recognized by AhaFrog Research.': 'AhaFrog Research 不认识这个模型。',
	// Onboarding
	'Welcome to AhaFrog Research': '欢迎使用 AhaFrog Research',
	'Get Started': '开始使用',
	'Next': '下一步',
	'Back': '返回',
	'Good starter models': '适合入门的模型',
	'Use the largest version of these you can!': '尽量使用其中你能运行的最大版本！',
	'AhaFrog Research automatically detects locally running models and enables them.': 'AhaFrog Research 会自动检测并启用本地运行的模型。',
	'AhaFrog Research can access models from Anthropic, OpenAI, OpenRouter, and more.': 'AhaFrog Research 可以使用 Anthropic、OpenAI、OpenRouter 等服务商的模型。',
	'Connect directly with any provider (bring your own key).': '直接连接任意服务商（使用你自己的密钥）。',
	'Please set up at least one Chat model before moving on.': '继续之前请至少设置一个聊天模型。',
	'Please enter all required fields or choose another provider': '请填写所有必填项，或选择其他服务商',
	"Please install an Ollama model. We'll auto-detect it.": '请安装一个 Ollama 模型，我们会自动检测。',
	'Ollama Setup Instructions': 'Ollama 安装说明',
	'Completed Onboarding': '引导完成',
	// The chat running a picked agent CLI (agentChat.js)
	'Open {0} in a terminal': '在终端中打开 {0}',
	'Runs in the chat': '在聊天中运行',
	'Open the project folder first.': '请先打开项目文件夹。',
	'{0} could not be started.': '{0} 没能启动。',
	'{0} works in this folder: it reads files, changes them and runs commands.': '{0} 会在这个文件夹里工作：读取和修改文件，运行命令。',
	'Trust this folder to let {0} work in it.': '信任这个文件夹，{0} 才能在里面工作。',
	'The agent stopped: {0}': '智能体停止了：{0}',
	'Declined in the chat.': '已在聊天中拒绝。',
	'Stopped.': '已停止。',
	'Call {0}': '调用 {0}',
	'Tool': '工具',
	'Read file': '读取文件',
	'Read notebook': '读取笔记本',
	'Write file': '写入文件',
	'Edit file': '修改文件',
	'Edit notebook': '修改笔记本',
	'Run command': '运行命令',
	'Read command output': '读取命令输出',
	'Stop command': '停止命令',
	'Search text': '搜索文本',
	'Find files': '查找文件',
	'List folder': '查看文件夹',
	'Fetch page': '读取网页',
	'Search the web': '搜索网页',
	'Subagent': '子任务',
	'Update to-dos': '更新待办',
};

/** Whether the workbench was served in Chinese (webClientServer.js). */
export function afIsChinese() {
	return /^zh/i.test(globalThis._VSCODE_NLS_LANGUAGE || '');
}

/** The app-language copy for an English UI string. */
export function afT(english) {
	if (!afIsChinese() || typeof english !== 'string') {
		return english;
	}
	const trimmed = english.trim();
	const zh = ZH[trimmed];
	if (zh === undefined) {
		return english;
	}
	// Keep the spacing the layout relied on
	return english.slice(0, english.indexOf(trimmed)) + zh + english.slice(english.indexOf(trimmed) + trimmed.length);
}

// Chat answers, code and anything the user typed are content, not chrome
const SKIP = 'pre, code, textarea, input, [contenteditable], .void-prose, .monaco-editor, [data-af-no-translate]';
const ATTRS = ['placeholder', 'title', 'aria-label'];

function translateNode(node) {
	if (node.nodeType === 3) {
		const parent = node.parentElement;
		if (!parent || parent.closest(SKIP)) {
			return;
		}
		const value = node.nodeValue;
		const next = afT(value);
		if (next !== value) {
			node.nodeValue = next;
		}
		return;
	}
	if (node.nodeType !== 1) {
		return;
	}
	const el = node;
	const skipped = !!el.closest(SKIP);
	for (const attr of ATTRS) {
		const value = el.getAttribute(attr);
		if (value && (!skipped || attr !== 'title')) {
			const next = afT(value);
			if (next !== value) {
				el.setAttribute(attr, next);
			}
		}
	}
	if (skipped) {
		return;
	}
	for (const child of el.childNodes) {
		translateNode(child);
	}
}

/**
 * Keep a React root in the app's language: Void's panels render English
 * literals, so their text nodes and placeholder/title/aria-label are swapped
 * for the Chinese as React writes them. A no-op in an English app. Each
 * rewrite is a different string, so the observer settles after one pass.
 */
export function afTranslateTree(root) {
	if (!afIsChinese() || !root || typeof MutationObserver === 'undefined') {
		return;
	}
	translateNode(root);
	const observer = new MutationObserver((records) => {
		for (const record of records) {
			if (record.type === 'childList') {
				for (const added of record.addedNodes) {
					translateNode(added);
				}
			}
			else if (record.type === 'characterData') {
				translateNode(record.target);
			}
			else if (record.type === 'attributes') {
				translateNode(record.target);
			}
		}
	});
	observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
	return observer;
}
