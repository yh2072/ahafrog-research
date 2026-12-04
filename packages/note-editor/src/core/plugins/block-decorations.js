'use strict';

import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { findTaskRanges, toggleAt } from '../block-decorations/task-list';
import { findCalloutRanges } from '../block-decorations/callout';

export const blockDecorationsKey = new PluginKey('blockDecorations');

function build(doc) {
	let decorations = [];

	for (let range of findTaskRanges(doc)) {
		// 让字符本身就是复选框 -- 不插 widget、不藏字符。
		// 代价是它看起来朴素，回报是撤销/重做、光标移动、选区全都是原生行为。
		decorations.push(Decoration.inline(range.markerFrom, range.markerTo, {
			class: 'task-marker'
		}));
		decorations.push(Decoration.node(range.itemFrom, range.itemTo, {
			class: range.checked ? 'task-item task-item-done' : 'task-item'
		}));
	}

	for (let range of findCalloutRanges(doc)) {
		decorations.push(Decoration.node(range.from, range.to, {
			class: `callout callout-${range.kind}`
		}));
		// emoji 单独标出来，好给它 AFFiNE 那样的图标列宽度。
		// 仍然是真实文本，删得掉、选得中，官方 Zotero 也照样看得见。
		decorations.push(Decoration.inline(range.markerFrom, range.markerTo, {
			class: 'callout-emoji'
		}));
	}

	return DecorationSet.create(doc, decorations);
}

export function blockDecorations() {
	return new Plugin({
		key: blockDecorationsKey,
		state: {
			init(config, state) {
				return build(state.doc);
			},
			apply(tr, value, oldState, newState) {
				return tr.docChanged ? build(newState.doc) : value;
			}
		},
		props: {
			decorations(state) {
				return blockDecorationsKey.getState(state);
			},
			handleClick(view, pos, event) {
				if (!view.editable) {
					return false;
				}
				let target = event.target;
				if (!target || !target.classList || !target.classList.contains('task-marker')) {
					return false;
				}
				let range = findTaskRanges(view.state.doc)
					.find(r => pos >= r.markerFrom && pos <= r.markerTo);
				if (!range) {
					return false;
				}
				view.dispatch(toggleAt(view.state.tr, range.markerFrom, range.checked));
				return true;
			}
		}
	});
}
