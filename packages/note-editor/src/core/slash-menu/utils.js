'use strict';

// 只在 "/" 前面是行首、空白、或标点时触发 -- 否则 https:// 和文件路径会不停弹菜单。
//
// 中文标点必须列进来：中文写作里 "……的方法。/表格" 是常见输入，而句号不是空白字符。
// 只认 \s 的正则在英文测试里永远绿，中文用户却天天唤不出菜单。
//
// 但 ASCII 冒号被刻意排除：URL 就是 "://"，用户敲到 "https:/" 这个中间状态时
// 菜单会闪出来。全角冒号 "：" 保留 -- 它不出现在 URL 里，而"注意：/表格"是合法中文输入。
const TRIGGER_RE = /(?:^|[\s([{'"`<>]|[.,!?;，。！？；：（）【】《》、])\/([^\s/]*)$/;

// 这些块里的 "/" 是正经字符，不该触发菜单
const BLOCKED_PARENTS = ['codeBlock', 'math_display', 'math_inline'];

/**
 * 判断当前光标是否处于斜杠菜单的触发上下文。
 * 纯函数：只读 state，不碰 view，可在 Node 里直接测。
 *
 * @param {EditorState} state
 * @returns {{ from: number, to: number, query: string } | null}
 */
export function getSlashContext(state) {
	let { selection } = state;
	if (!selection.empty) {
		return null;
	}
	let { $from } = selection;
	let parent = $from.parent;
	if (!parent.isTextblock || BLOCKED_PARENTS.includes(parent.type.name)) {
		return null;
	}
	// leaf node（图片、公式等）用 ￼ 占位，免得它们的位置被算漏
	let textBefore = parent.textBetween(0, $from.parentOffset, null, '￼');
	let match = TRIGGER_RE.exec(textBefore);
	if (!match) {
		return null;
	}
	let query = match[1];
	return {
		from: $from.pos - query.length - 1,
		to: $from.pos,
		query
	};
}

/**
 * 按查询串过滤候选，保持原表顺序。空查询返回全部。
 *
 * @param {Array} items
 * @param {string} query
 * @returns {Array}
 */
export function filterItems(items, query) {
	if (!query) {
		return items;
	}
	let q = query.toLowerCase();
	return items.filter(item => item.aliases.some(alias => alias.toLowerCase().startsWith(q)));
}

/**
 * Parse BlockSuite-style group keys: "1_Style@0" → { name: "Style", … }.
 * The numeric prefixes are identity only; display order follows encounter order.
 *
 * @param {string} group
 * @returns {{ groupIndex: number, name: string, itemIndex: number } | null}
 */
export function parseGroupKey(group) {
	if (!group) {
		return null;
	}
	let match = /^(\d+)_(.+)@(\d+)$/.exec(group);
	if (!match) {
		return null;
	}
	return {
		groupIndex: Number(match[1]),
		name: match[2],
		itemIndex: Number(match[3])
	};
}

/**
 * Partition filtered slash items into sections for UI headers.
 * Contiguous rows that share the same group name become one section.
 * Empty input → []; never invents empty sections.
 *
 * @param {Array<{ group?: string }>} items
 * @returns {Array<{ name: string, labelKey: string, items: Array }>}
 */
export function groupItems(items) {
	let sections = [];
	let current = null;
	for (let item of items) {
		let parsed = parseGroupKey(item.group);
		let name = parsed ? parsed.name : 'Other';
		if (!current || current.name !== name) {
			current = {
				name,
				labelKey: `note-editor-slash-group-${name.toLowerCase()}`,
				items: []
			};
			sections.push(current);
		}
		current.items.push(item);
	}
	return sections;
}
