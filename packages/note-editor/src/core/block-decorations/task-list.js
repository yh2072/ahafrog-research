'use strict';

export const UNCHECKED = '☐';
export const CHECKED = '☑';

/**
 * 找出所有以复选框字符开头的 listItem。
 * 纯函数：只读 doc，可在 Node 里直接测。
 *
 * 语义存在文本约定里而不是节点类型里 -- 这样文档模型不变，
 * 官方 Zotero 打开时看到的是一个普通列表，仍可编辑。
 *
 * @param {Node} doc
 * @returns {Array<{ markerFrom, markerTo, itemFrom, itemTo, checked }>}
 */
export function findTaskRanges(doc) {
	let ranges = [];
	doc.descendants((node, pos) => {
		if (node.type.name !== 'listItem') {
			return;
		}
		let first = node.firstChild;
		if (!first || !first.isTextblock) {
			return;
		}
		let marker = first.textContent.charAt(0);
		if (marker !== UNCHECKED && marker !== CHECKED) {
			return;
		}
		// listItem 起点 pos，进入 listItem +1，进入其首个 textblock 再 +1
		let markerFrom = pos + 2;
		ranges.push({
			markerFrom,
			markerTo: markerFrom + 1,
			itemFrom: pos,
			itemTo: pos + node.nodeSize,
			checked: marker === CHECKED
		});
	});
	return ranges;
}

/**
 * 切换某个复选框字符。返回同一个 transaction 以便链式调用。
 *
 * 切换就是一次普通文本替换 -- 撤销/重做因此天然正确，
 * 不需要任何自定义的历史处理。
 *
 * @param {Transaction} tr
 * @param {number} markerFrom
 * @param {boolean} checked 当前是否已勾选
 * @returns {Transaction}
 */
export function toggleAt(tr, markerFrom, checked) {
	return tr.insertText(checked ? UNCHECKED : CHECKED, markerFrom, markerFrom + 1);
}
