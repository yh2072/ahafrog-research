'use strict';

import { liftListItem, splitListItem } from 'prosemirror-schema-list';
import { schema } from '../schema';
import { UNCHECKED, CHECKED } from '../block-decorations/task-list';

/**
 * True when this listItem is a decoration-layer task (starts with ☐/☑).
 * Pure helper for keymap tests -- no view required.
 *
 * @param {import('prosemirror-model').Node} listItem
 * @returns {boolean}
 */
export function isTaskListItem(listItem) {
	if (!listItem || listItem.type !== schema.nodes.listItem) {
		return false;
	}
	let first = listItem.firstChild;
	if (!first || !first.isTextblock) {
		return false;
	}
	let marker = first.textContent.charAt(0);
	return marker === UNCHECKED || marker === CHECKED;
}

/**
 * Task item whose body is empty aside from the marker (+ optional space).
 * Enter on these should leave the list, matching Notion / AFFiNE todo UX.
 *
 * @param {import('prosemirror-model').Node} listItem
 * @returns {boolean}
 */
export function isEmptyTaskListItem(listItem) {
	if (!isTaskListItem(listItem) || listItem.childCount !== 1) {
		return false;
	}
	let text = listItem.firstChild.textContent;
	return text === UNCHECKED
		|| text === CHECKED
		|| text === UNCHECKED + ' '
		|| text === CHECKED + ' ';
}

/**
 * Enter inside a task item:
 * - empty task → lift out of the list
 * - otherwise → split and seed the new item with ☐
 *
 * Must run *before* the stock splitListItem in the Enter chain, otherwise
 * the new row is a plain bullet with no checkbox convention.
 *
 * @type {import('prosemirror-state').Command}
 */
export function continueTaskListItem(state, dispatch) {
	let { $from, $to } = state.selection;
	if ((state.selection.node && state.selection.node.isBlock)
		|| $from.depth < 2
		|| !$from.sameParent($to)) {
		return false;
	}
	let listItem = $from.node(-1);
	if (!isTaskListItem(listItem)) {
		return false;
	}

	if (isEmptyTaskListItem(listItem)) {
		return liftListItem(schema.nodes.listItem)(state, dispatch);
	}

	let split = splitListItem(schema.nodes.listItem);
	if (!split(state, null)) {
		return false;
	}
	if (!dispatch) {
		return true;
	}
	return split(state, (tr) => {
		// After the split, selection sits at the start of the new empty paragraph.
		tr.insertText(UNCHECKED + ' ', tr.selection.from);
		dispatch(tr.scrollIntoView());
	});
}
