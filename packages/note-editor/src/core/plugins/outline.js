'use strict';

import { Plugin, PluginKey } from 'prosemirror-state';

export const outlineKey = new PluginKey('outline');

// 一个标题撑不起大纲 —— 只有一条的目录纯属噪声，不如不出现。
const MIN_HEADINGS = 2;

/**
 * 按文档顺序抽出所有标题。纯函数：只读 doc，可以在 Node 里直接测。
 *
 * @param {Node} doc
 * @returns {Array<{ level: number, text: string, pos: number }>}
 */
export function buildHeadings(doc) {
	let headings = [];
	doc.descendants((node, pos) => {
		if (node.type.name !== 'heading') {
			return;
		}
		headings.push({
			level: node.attrs.level,
			text: node.textContent.trim(),
			pos
		});
		// 标题里不会再嵌标题，没必要往下钻
		return false;
	});
	return headings;
}

class Outline {
	constructor(state) {
		this.read(state.doc);
	}

	read(doc) {
		this.headings = buildHeadings(doc);
		this.active = this.headings.length >= MIN_HEADINGS;
	}

	update(state, oldState) {
		if (oldState && oldState.doc.eq(state.doc)) {
			return;
		}
		this.read(state.doc);
	}

	// 位置 → DOM 的换算留在插件里（这里才有 view），
	// React 那边只管量尺寸，不碰 ProseMirror 的坐标系。
	getDOM(pos) {
		if (!this.view) {
			return null;
		}
		try {
			return this.view.nodeDOM(pos);
		}
		catch (e) {
			// 文档刚变过而 React 还拿着上一帧的位置时会越界，忽略即可
			return null;
		}
	}

	scrollTo(pos) {
		let dom = this.getDOM(pos);
		if (dom && dom.scrollIntoView) {
			dom.scrollIntoView({ block: 'start', behavior: 'smooth' });
		}
	}
}

export function outline() {
	return new Plugin({
		key: outlineKey,
		state: {
			init(config, state) {
				return new Outline(state);
			},
			apply(tr, pluginState) {
				return pluginState;
			}
		},
		view: (view) => {
			let pluginState = outlineKey.getState(view.state);
			pluginState.view = view;
			return {
				update(view, lastState) {
					pluginState.update(view.state, lastState);
				},
				destroy() {
					pluginState.view = null;
				}
			};
		}
	});
}
