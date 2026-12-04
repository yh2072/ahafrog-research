import { Plugin, PluginKey, TextSelection, Selection } from 'prosemirror-state';

import {
	addColumnAfter,
	addColumnBefore,
	deleteColumn,
	addRowAfter,
	addRowBefore,
	deleteRow,
	mergeCells,
	splitCell,
	setCellAttr,
	toggleHeaderRow,
	toggleHeaderColumn,
	toggleHeaderCell,
	goToNextCell,
	deleteTable,
	TableMap
} from "prosemirror-tables";

import { schema } from '../schema';
import { removeMarkRangeAtCursor, updateMarkRangeAtCursor } from '../commands';
import { getMarkRangeAtCursor } from '../helpers';
import { refocusEditor } from '../utils';
import { Fragment } from 'prosemirror-model';


class Table {
	constructor(state, options) {
		this.popup = { active: false };
		this.state = { };
		this.options = options;
	}

	update(state, oldState) {
		if (!this.view) {
			return;
		}

		let { $from } = this.view.state.selection;
		this.node = null;
		for (let i = $from.depth; i >= 0; i--) {
			let node = $from.node(i);
			if (node.type === this.view.state.schema.nodes.table) {
				this.node = node;
				break;
			}
		}

		if (this.node) {
			let dom = this.view.nodeDOM(this.tablePos());
			this.popup = {
				active: true,
				node: dom,
			};
			this.syncAddControls(dom);
		}
		else {
			this.popup = { active: false };
			this.clearAddControls();
		}

		if (oldState && oldState.doc.eq(state.doc) && oldState.selection.eq(state.selection)) {
			return;
		}

		this.state = {};
	}

	/**
	 * View-only 「+」 controls. Mounted on .relative-container (not inside the
	 * nodeView DOM) so ProseMirror's MutationObserver does not fight us.
	 * Shown while the caret is in the table; CSS fades them in on hover.
	 */
	syncAddControls(tableDom) {
		if (!this.view.editable) {
			this.clearAddControls();
			return;
		}
		let wrapper = tableDom;
		if (wrapper && !wrapper.classList?.contains('tableWrapper')) {
			wrapper = wrapper.closest?.('.tableWrapper') || wrapper.parentElement;
		}
		if (!wrapper || !wrapper.classList?.contains('tableWrapper')) {
			this.clearAddControls();
			return;
		}

		let container = document.querySelector('.relative-container');
		if (!container) {
			return;
		}

		if (!this._addRowBtn) {
			this._addRowBtn = document.createElement('button');
			this._addRowBtn.type = 'button';
			this._addRowBtn.className = 'table-add-row';
			this._addRowBtn.setAttribute('aria-label', 'Insert row below');
			this._addRowBtn.textContent = '+';
			this._addRowBtn.addEventListener('mousedown', (event) => {
				event.preventDefault();
				event.stopPropagation();
				this.insertRowAfter();
			});

			this._addColBtn = document.createElement('button');
			this._addColBtn.type = 'button';
			this._addColBtn.className = 'table-add-column';
			this._addColBtn.setAttribute('aria-label', 'Insert column right');
			this._addColBtn.textContent = '+';
			this._addColBtn.addEventListener('mousedown', (event) => {
				event.preventDefault();
				event.stopPropagation();
				this.insertColumnAfter();
			});

			container.append(this._addRowBtn, this._addColBtn);
		}

		this._addTarget = wrapper;
		this.positionAddControls();
	}

	positionAddControls() {
		if (!this._addRowBtn || !this._addColBtn || !this._addTarget) {
			return;
		}
		let container = this._addRowBtn.parentElement;
		if (!container) {
			return;
		}
		let cRect = container.getBoundingClientRect();
		let tRect = this._addTarget.getBoundingClientRect();
		let top = tRect.top - cRect.top;
		let left = tRect.left - cRect.left;
		let width = tRect.width;
		let height = tRect.height;

		this._addRowBtn.style.display = 'flex';
		this._addRowBtn.style.top = (top + height + 2) + 'px';
		this._addRowBtn.style.left = left + 'px';
		this._addRowBtn.style.width = Math.max(24, width - 18) + 'px';

		this._addColBtn.style.display = 'flex';
		this._addColBtn.style.top = top + 'px';
		this._addColBtn.style.left = (left + width + 2) + 'px';
		this._addColBtn.style.height = Math.max(24, height - 4) + 'px';
	}

	clearAddControls() {
		this._addRowBtn?.remove();
		this._addColBtn?.remove();
		this._addRowBtn = null;
		this._addColBtn = null;
		this._addTarget = null;
	}

	insertColumnBefore(pos) {
		let { state, dispatch } = this.view;
		addColumnBefore(state, dispatch);
	}

	insertColumnAfter(pos) {
		let { state, dispatch } = this.view;
		addColumnAfter(state, dispatch);
	}

	deleteColumn(pos) {
		let { state, dispatch } = this.view;
		deleteColumn(state, dispatch);
	}

	insertRowBefore(pos) {
		let { state, dispatch } = this.view;
		addRowBefore(state, dispatch);
	}

	insertRowAfter(pos) {
		let { state, dispatch } = this.view;
		addRowAfter(state, dispatch);
	}

	deleteRow(pos) {
		let { state, dispatch } = this.view;
		deleteRow(state, dispatch);
	}

	mergeCells(pos) {
		let { state, dispatch } = this.view;
		mergeCells(state, dispatch);
	}

	splitCell(pos) {
		let { state, dispatch } = this.view;
		splitCell(state, dispatch);
	}

	toggleHeader(pos) {
		let { state, dispatch } = this.view;
		toggleHeaderCell(state, dispatch);
	}

	deleteTable(pos) {
		let { state, dispatch } = this.view;
		deleteTable(state, dispatch);
	}

	insertTable(rows, columns) {
		let { state, dispatch } = this.view;
		let { selection } = state;
		let { from } = selection;
		let { table, table_row, table_cell } = schema.nodes;
		let rowNodes = [];
		for (let i = 0; i < rows; i++) {
			let cellNodes = [];
			for (let j = 0; j < columns; j++) {
				cellNodes.push(table_cell.createAndFill());
			}
			rowNodes.push(table_row.create(null, Fragment.from(cellNodes)));
		}
		let node = table.create(null, Fragment.from(rowNodes));
		let tr = state.tr.replaceSelectionWith(node);
		// Put cursor into table->tr->td->p
		tr.setSelection(new TextSelection(tr.doc.resolve(from + 3)));
		dispatch(tr);
	}

	isTableSelected() {
		let { $from } = this.view.state.selection;
		for (let i = $from.depth; i > 0; i--) {
			let node = $from.node(i);
			if(node.type === schema.nodes.table) {
				return true;
			}
		}
		return false;
	}

	moveCursorTo (pos) {
		let { state, dispatch } = this.view;
		let offset = this.tablePos();
		if (offset) {
			let { tr } = state;
			tr.setSelection(Selection.near(tr.doc.resolve(pos + offset)));
			dispatch(tr);
		}
	}

	tablePos() {
		let { $from } = this.view.state.selection;
		for (let i = $from.depth; i > 0; i--) {
			let node = $from.node(i);
			if (node.type === this.view.state.schema.nodes.table) {
				return $from.start(i);
			}
		}
	}

	getCurrentCellPos() {
		let { $from } = this.view.state.selection;
		let { table_cell, table_header } = this.view.state.schema.nodes;
		for (let i = $from.depth; i >= 0; i--) {
			let node = $from.node(i);
			if (node.type === table_cell || node.type === table_header) {
				return $from.start(i);
			}
		}
	}

	goToNextCell(direction) {
		let { state, dispatch } = this.view;
		if (!this.node) {
			return false;
		}
		let offset = this.tablePos();
		if (!offset) {
			return false;
		}
		let map = TableMap.get(this.node);
		let cellPos = this.getCurrentCellPos();
		let firstCellPos = map.positionAt(0, 0, this.node) + offset + 1;
		let lastCellPos = map.positionAt(map.height - 1, map.width - 1, this.node) + offset + 1;

		if (cellPos === firstCellPos && direction === -1) {
			let pos = map.positionAt(0, 0, this.node);
			this.moveCursorTo(pos);
			addRowBefore(this.view.state, dispatch);
			this.moveCursorTo(pos);
			return true;
		}
		else if (cellPos === lastCellPos && direction === 1) {
			let prevRowPos = map.positionAt(map.height - 1, 0, this.node);
			this.moveCursorTo(prevRowPos);
			addRowAfter(this.view.state, dispatch);
			let nextPos = TableMap.get(this.node).positionAt(map.height, 0, this.node);
			this.moveCursorTo(nextPos);
			return true;
		}
		if (!this.view.hasFocus()) {
			this.view.focus();
		}
		let result = goToNextCell(direction)(state, dispatch);
		if (result) {
			let { state } = this.view;
			dispatch(state.tr.setSelection(Selection.near(state.selection.$from)));
		}
		return result;
	};

	destroy() {
		this.clearAddControls();
		this.popup = { active: false };
	}
}

export let tableKey = new PluginKey('table');

export function table(options) {
	return new Plugin({
		key: tableKey,
		state: {
			init(config, state) {
				return new Table(state, options);
			},
			apply(tr, pluginState, oldState, newState) {
				return pluginState;
			}
		},
		view: (view) => {
			let pluginState = tableKey.getState(view.state);
			pluginState.view = view;
			return {
				update(view, lastState) {
					pluginState.update(view.state, lastState);
				},
				destroy() {
					pluginState.destroy();
				}
			};
		}
	});
}
