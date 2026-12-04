'use strict';

// emoji 不隐藏 -- 它就是图标本身。
// 官方 Zotero 打开时看到的是一条以警告符号开头的普通引用，可读且可编辑：
// 降级形态本身就是语义载体，而不是一条莫名其妙的引用。
export const CALLOUT_MARKERS = {
	'⚠️': 'warning',
	'💡': 'tip',
	'📌': 'pin',
	'❗': 'important'
};

/**
 * 找出首段以约定 emoji 开头的 blockquote。
 *
 * @param {Node} doc
 * @returns {Array<{ from, to, markerFrom, markerTo, kind }>}
 */
export function findCalloutRanges(doc) {
	let ranges = [];
	doc.descendants((node, pos) => {
		if (node.type.name !== 'blockquote') {
			return;
		}
		let first = node.firstChild;
		if (!first || !first.isTextblock) {
			return;
		}
		let text = first.textContent;
		let kind = null;
		let marker = null;
		for (let candidate of Object.keys(CALLOUT_MARKERS)) {
			if (text.startsWith(candidate + ' ')) {
				kind = CALLOUT_MARKERS[candidate];
				marker = candidate;
				break;
			}
		}
		if (!kind) {
			return;
		}
		// blockquote 起点 pos，进入 blockquote +1，进入其首个 textblock 再 +1。
		// marker.length 用的是 UTF-16 码元数，与 ProseMirror 的位置口径一致
		// （⚠️ 是 U+26A0 U+FE0F 两个码元，❗ 只有一个）。
		let markerFrom = pos + 2;
		ranges.push({
			from: pos,
			to: pos + node.nodeSize,
			markerFrom,
			markerTo: markerFrom + marker.length,
			kind
		});
		// 第一轮不支持嵌套 -- 命中后不再向下钻
		return false;
	});
	return ranges;
}
