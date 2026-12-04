'use strict';

import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { createLowlight } from 'lowlight';

import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import sql from 'highlight.js/lib/languages/sql';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import markdown from 'highlight.js/lib/languages/markdown';
import java from 'highlight.js/lib/languages/java';
import cpp from 'highlight.js/lib/languages/cpp';
import rust from 'highlight.js/lib/languages/rust';
import r from 'highlight.js/lib/languages/r';
import latex from 'highlight.js/lib/languages/latex';

// 只注册常用语言 -- highlight.js 全量会给 bundle 加将近 1MB。
// r 和 latex 是为学术笔记加的。
const lowlight = createLowlight({
	javascript, typescript, python, json, bash, sql,
	xml, css, markdown, java, cpp, rust, r, latex
});

export const codeHighlightKey = new PluginKey('codeHighlight');

// 单个代码块超过这个长度就不高亮 -- highlightAuto 是全文扫描，
// 粘一份大文件进来会让每次按键都卡手
const MAX_BLOCK_LENGTH = 20000;

// 缓存条目上限，防止长会话里无限增长
const MAX_CACHE_ENTRIES = 50;

/**
 * 把 lowlight 的 hast 树摊平成 { from, to, classes } 区间。
 * 递归时累加文本偏移，元素节点在其子树处理完后才知道自己的终点。
 */
export function collectRanges(nodes, start, out) {
	let pos = start;
	for (let node of nodes) {
		if (node.type === 'text') {
			pos += node.value.length;
		}
		else if (node.type === 'element') {
			let from = pos;
			pos = collectRanges(node.children || [], pos, out);
			let classes = (node.properties && node.properties.className) || [];
			if (classes.length && pos > from) {
				out.push({ from, to: pos, classes: classes.join(' ') });
			}
		}
	}
	return pos;
}

function rangesFor(text, cache) {
	if (cache.has(text)) {
		return cache.get(text);
	}
	let ranges = [];
	if (text.length <= MAX_BLOCK_LENGTH) {
		// 自动检测语言 -- 持久化语言需要给 codeBlock 加 data-language 属性，
		// 而 schema/README.md 的迁移表把那件事判定为必须提升 schema 版本
		let result = lowlight.highlightAuto(text);
		collectRanges(result.children, 0, ranges);
	}
	if (cache.size >= MAX_CACHE_ENTRIES) {
		cache.clear();
	}
	cache.set(text, ranges);
	return ranges;
}

function buildDecorations(doc, cache) {
	let decorations = [];
	doc.descendants((node, pos) => {
		if (node.type.name !== 'codeBlock') {
			return;
		}
		let text = node.textContent;
		if (!text) {
			return;
		}
		// codeBlock 内容起点是 pos + 1
		let base = pos + 1;
		for (let range of rangesFor(text, cache)) {
			decorations.push(Decoration.inline(
				base + range.from,
				base + range.to,
				{ class: range.classes }
			));
		}
		// codeBlock 内容是 text*，不必再往下钻
		return false;
	});
	return DecorationSet.create(doc, decorations);
}

export function codeHighlight() {
	// 缓存跨 transaction 复用，只在内容真变了才重算
	let cache = new Map();
	return new Plugin({
		key: codeHighlightKey,
		state: {
			init(config, state) {
				return buildDecorations(state.doc, cache);
			},
			apply(tr, value, oldState, newState) {
				if (!tr.docChanged) {
					return value;
				}
				return buildDecorations(newState.doc, cache);
			}
		},
		props: {
			decorations(state) {
				return codeHighlightKey.getState(state);
			}
		}
	});
}
