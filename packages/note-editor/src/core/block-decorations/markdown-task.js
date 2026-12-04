'use strict';

import { UNCHECKED, CHECKED } from './task-list';

// 匹配列表项前缀：可选缩进 + 列表符号 + 空格。
// 只有出现在列表项前缀之后的复选框字符才该被替换 --
// 正文里提到一个 ☐ 符号不该被改写成 markdown 任务语法。
const UNCHECKED_RE = new RegExp(`^(\\s*[-*+] )${UNCHECKED} `, 'gm');
const CHECKED_RE = new RegExp(`^(\\s*[-*+] )${CHECKED} `, 'gm');

/**
 * 把复选框字符约定还原成标准 Markdown 任务语法。
 * 只作用于导出的字符串，文档模型不变。
 *
 * @param {string} markdown
 * @returns {string}
 */
export function mapTaskMarkers(markdown) {
	if (typeof markdown !== 'string') {
		return markdown;
	}
	return markdown
		.replace(UNCHECKED_RE, '$1[ ] ')
		.replace(CHECKED_RE, '$1[x] ');
}
