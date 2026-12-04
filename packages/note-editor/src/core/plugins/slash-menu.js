'use strict';

import { Plugin, PluginKey } from 'prosemirror-state';
import { getSlashContext, filterItems } from '../slash-menu/utils';
import { SLASH_MENU_ITEMS } from '../slash-menu/items';

export const slashMenuKey = new PluginKey('slashMenu');

class SlashMenu {
	constructor(options) {
		this.options = options;
		this.view = null;
		this.popup = { active: false };
		this._context = null;
		this._items = [];
		this._index = 0;
	}

	update(state) {
		if (!this.view) {
			return;
		}
		// 输入法组合过程中不触发 -- 中文拼音会持续产生文本事件，
		// 不挡住的话打字打一半菜单就乱弹
		if (this.view.composing || !this.view.editable) {
			this.reset();
			return;
		}
		let context = getSlashContext(state);
		if (!context) {
			this.reset();
			return;
		}
		let items = filterItems(SLASH_MENU_ITEMS, context.query);
		// 无匹配时直接关闭，而不是留一个空面板挡在光标前
		if (!items.length) {
			this.reset();
			return;
		}
		// 查询变了就把高亮拉回第一项
		if (!this._context || this._context.query !== context.query) {
			this._index = 0;
		}
		this._context = context;
		this._items = items;

		// rect 必须惰性求值。update() 跑在 plugin state 的 apply() 阶段，
		// 此时 this.view 还持有旧文档，而 context.from 是新文档里的位置 --
		// 直接调 coordsAtPos 会在一次插入多个字符时抛 "Position N out of range"。
		// 做成 getter 就推迟到 Popup 的 useLayoutEffect 里读取，那时 DOM 已更新。
		let view = this.view;
		let from = context.from;
		this.popup = {
			active: true,
			get rect() {
				try {
					return view.coordsAtPos(from);
				}
				catch (e) {
					// 文档在读取之前又变了 -- 这一帧不定位，下一次 update 会重来
					return null;
				}
			},
			items,
			index: this._index,
			onSelect: this.select.bind(this)
		};
	}

	reset() {
		this._context = null;
		this._items = [];
		this._index = 0;
		this.popup = { active: false };
	}

	move(delta) {
		if (!this._items.length) {
			return false;
		}
		let count = this._items.length;
		this._index = (this._index + delta + count) % count;
		// 就地改而不是展开 -- 展开会把 rect 那个 getter 求值成定值，
		// 惰性就没了。派发一个空 transaction 触发 React 重渲染。
		this.popup.index = this._index;
		this.view.dispatch(this.view.state.tr);
		return true;
	}

	select(item) {
		if (!this._context || !item) {
			return false;
		}
		let { from, to } = this._context;
		let { state, dispatch } = this.view;
		// 先删掉 "/query" 再执行命令，否则命令会把斜杠一起带进新块
		dispatch(state.tr.delete(from, to));
		this.reset();
		this.options.onCommand(item);
		this.view.focus();
		return true;
	}

	handleKeyDown(event) {
		if (!this.popup.active) {
			return false;
		}
		switch (event.key) {
			case 'ArrowDown':
				return this.move(1);
			case 'ArrowUp':
				return this.move(-1);
			case 'Enter':
			case 'Tab':
				return this.select(this._items[this._index]);
			case 'Escape':
				this.reset();
				this.view.dispatch(this.view.state.tr);
				return true;
			default:
				return false;
		}
	}
}

export function slashMenu(options) {
	return new Plugin({
		key: slashMenuKey,
		state: {
			init() {
				return new SlashMenu(options);
			},
			apply(tr, pluginState, oldState, newState) {
				pluginState.update(newState);
				return pluginState;
			}
		},
		view: (view) => {
			let pluginState = slashMenuKey.getState(view.state);
			pluginState.view = view;
			return {};
		},
		props: {
			handleKeyDown(view, event) {
				return slashMenuKey.getState(view.state).handleKeyDown(event);
			}
		}
	});
}
