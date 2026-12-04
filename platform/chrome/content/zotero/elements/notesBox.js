/*
    ***** BEGIN LICENSE BLOCK *****
    
    Copyright © 2021 Corporation for Digital Scholarship
                     Vienna, Virginia, USA
                     https://www.zotero.org
    
    This file is part of Zotero.
    
    Zotero is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.
    
    Zotero is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.
    
    You should have received a copy of the GNU Affero General Public License
    along with Zotero.  If not, see <http://www.gnu.org/licenses/>.
    
    ***** END LICENSE BLOCK *****
*/

"use strict";

import { getCSSItemTypeIcon } from 'components/icons';
import { getDragTargetOrient } from 'components/utils';

{
	const { ItemPaneSectionElementBase } = ChromeUtils.importESModule(
		"chrome://zotero/content/elements/itemPaneSectionElementBase.mjs",
		{ global: "current" }
	);

	class NotesBox extends ItemPaneSectionElementBase {
		content = MozXULElement.parseXULToFragment(`
			<collapsible-section data-l10n-id="section-notes" data-pane="notes" extra-buttons="add">
				<html:div class="body"/>
			</collapsible-section>
		`);
		
		init() {
			this._noteIDs = [];
			this.initCollapsibleSection();
			this._section.addEventListener('add', this._handleAdd);
			this._notifierID = Zotero.Notifier.registerObserver(this, ['item'], 'notesBox');
		}
		
		destroy() {
			this._section?.removeEventListener('add', this._handleAdd);
			Zotero.Notifier.unregisterObserver(this._notifierID);
		}
		
		get item() {
			return this._item;
		}

		set item(val) {
			if (this.tabType !== "library") {
				this.hidden = true;
				return;
			}
			if (val?.isRegularItem() && !val?.isFeedItem) {
				this.hidden = false;
			}
			else {
				this.hidden = true;
				return;
			}
			this._item = val;
		}

		notify(event, type, ids, _extraData) {
			if (['modify', 'delete'].includes(event)
					&& ids.some(id => this._item?.id === id || this._noteIDs.includes(id))) {
				this._forceRenderAll();
			}
		}

		render() {
			if (!this._item) {
				return;
			}
			if (this._isAlreadyRendered()) return;

			this._noteIDs = this._item.getNotes();

			let body = this.querySelector('.body');
			body.replaceChildren();

			let notes = Zotero.Items.get(this._noteIDs);
			let byKey = new Map(notes.map(note => [note.key, note]));
			let libraryID = this._item.libraryID;

			// A note starts a tree here unless the branch structure puts it under
			// another of this item's notes. Notes mounted elsewhere in the library still
			// show at the top level of this item, since this is that item's list.
			let roots = notes.filter(note => !Zotero.NoteTree
				.getParents(libraryID, note.key)
				.some(parentKey => byKey.has(parentKey)));

			// Branches come from a synced setting and could in principle arrive with a
			// cycle in them, which would otherwise recurse forever
			let rendered = new Set();
			for (let note of roots) {
				this._renderNode(body, note, byKey, null, 0, rendered);
			}

			this._section.setCount(this._noteIDs.length);
		}

		_renderNode(container, item, byKey, parentKey, depth, rendered) {
			if (rendered.has(item.key)) {
				return;
			}
			rendered.add(item.key);

			container.append(this._buildRow(item, parentKey, depth));

			for (let child of Zotero.NoteTree.getChildren(item.libraryID, item.key)) {
				let childItem = byKey.get(child.noteKey);
				if (childItem) {
					this._renderNode(container, childItem, byKey, item.key, depth + 1, rendered);
				}
			}
		}

		_buildRow(item, parentKey, depth) {
			let id = item.id;

			let row = document.createElement('div');
			row.className = 'row';
			row.style.setProperty('--note-depth', depth);
			row.dataset.noteKey = item.key;
			row.dataset.parentKey = parentKey ?? '';

			let icon = getCSSItemTypeIcon('note');

			let label = document.createElement("span");
			label.className = 'label';
			label.append(this._TODO_EXTRACT_noteToTitle(item.getNote(), {
				maxLength: 0
			}));

			let box = document.createElement('div');
			box.addEventListener('click', () => this._handleShowItem(id));
			box.className = 'box keyboard-clickable';
			box.setAttribute("tabindex", 0);
			box.setAttribute("aria-label", label.textContent);
			box.setAttribute("role", "button");
			box.append(icon, label);

			row.append(box);

			if (this.editable) {
				let remove = document.createXULElement("toolbarbutton");
				remove.addEventListener('command', () => this._handleRemove(id));
				remove.className = 'zotero-clicky zotero-clicky-minus';
				remove.setAttribute("tabindex", "0");
				remove.setAttribute("data-l10n-id", 'section-button-remove');
				row.append(remove);
			}

			row.addEventListener('dragstart', (event) => {
				Zotero.Utilities.Internal.onDragItems(event, [id]);
				// Which mount point is moving. A note can hang in several places, and
				// dragging one of them must not disturb the others.
				event.dataTransfer.setData('zotero/note-branch', parentKey ?? '');
			});

			if (this.editable) {
				row.addEventListener('dragover', this._handleDragOver);
				row.addEventListener('dragleave', this._handleDragLeave);
				row.addEventListener('drop', this._handleDrop);
			}

			return row;
		}

		_handleDragOver = (event) => {
			if (!event.dataTransfer.types.includes('zotero/note-branch')) {
				return;
			}
			event.preventDefault();

			let row = event.currentTarget;
			let orientation = getDragTargetOrient(event, row);
			Zotero.DragDrop.currentOrientation = orientation;
			row.classList.toggle('drop-before', orientation < 0);
			row.classList.toggle('drop-after', orientation > 0);
			row.classList.toggle('drop-into', orientation === 0);
		};

		_handleDragLeave = (event) => {
			event.currentTarget.classList.remove('drop-before', 'drop-after', 'drop-into');
		};

		_handleDrop = async (event) => {
			let row = event.currentTarget;
			row.classList.remove('drop-before', 'drop-after', 'drop-into');

			if (!event.dataTransfer.types.includes('zotero/note-branch')) {
				return;
			}
			event.preventDefault();

			let ids = event.dataTransfer.getData('zotero/item').split(',').map(id => parseInt(id));
			let dragged = Zotero.Items.get(ids[0]);
			if (!dragged || dragged.key === row.dataset.noteKey) {
				return;
			}

			let fromParentKey = event.dataTransfer.getData('zotero/note-branch') || null;
			// Matches the modifier used for collection drops (collectionTree.jsx): a
			// plain drag clones the note into a second place, the modifier moves it
			let move = (Zotero.isMac && event.metaKey) || (!Zotero.isMac && event.shiftKey);

			let libraryID = this._item.libraryID;
			try {
				let plan = Zotero.NoteTree.planDrop(libraryID, {
					noteKey: dragged.key,
					targetKey: row.dataset.noteKey,
					targetParentKey: row.dataset.parentKey || null,
					orientation: Zotero.DragDrop.currentOrientation
				});
				await Zotero.NoteTree.applyDrop(libraryID, {
					noteKey: dragged.key,
					fromParentKey,
					plan,
					clone: !move
				});
			}
			catch (e) {
				// Rejected drops -- a note dropped onto its own descendant, say -- are
				// expected, so log rather than surfacing an error dialog
				Zotero.debug(`notesBox: drop rejected -- ${e.message}`);
				return;
			}

			this._forceRenderAll();
		};

		_handleAdd = (event) => {
			ZoteroPane_Local.newNote(event.shiftKey, this._item.key);
		};

		_handleRemove(id) {
			var ps = Services.prompt;
			if (ps.confirm(null, '', Zotero.getString('pane.item.notes.delete.confirm'))) {
				Zotero.Items.trashTx(id);
			}
		}

		_handleShowItem(id) {
			ZoteroPane_Local.selectItem(id);
		}

		_id(id) {
			return this.querySelector(`#${id}`);
		}

		/**
		 * TODO: Extract this back to utilities_item.js when merging
		 * Return first line (or first maxLength characters) of note content
		 *
		 * @param {String} text
		 * @param {Object} [options]
		 * @param {Boolean} [options.stopAtLineBreak] - Stop at <br/> instead of converting to space
		 * @param {Number} [options.maxLength] - Defaults to 120. If set to 0, no limit is applied.
		 * @return {String}
		 */
		_TODO_EXTRACT_noteToTitle(text, options = {}) {
			var maxLength = options.maxLength;
			if (maxLength === undefined) {
				maxLength = 120;
			}
			else if (maxLength === 0) {
				maxLength = Infinity;
			}
			
			var origText = text;
			text = text.trim();
			// Add line breaks after block elements
			text = text.replace(/(<\/(h\d|p|div)+>)/g, '$1\n');
			if (options.stopAtLineBreak) {
				text = text.replace(/<br\s*\/?>/g, '\n');
			}
			else {
				text = text.replace(/<br\s*\/?>/g, ' ');
			}
			text = Zotero.Utilities.unescapeHTML(text);

			// If first line is just an opening HTML tag, remove it
			//
			// Example:
			//
			// <blockquote>
			// <p>Foo</p>
			// </blockquote>
			if (/^<[^>\n]+[^\/]>\n/.test(origText)) {
				text = text.trim();
			}

			var t = text.substring(0, maxLength);
			var ln = t.indexOf("\n");
			if (ln > -1 && ln < maxLength) {
				t = t.substring(0, ln);
			}
			return t;
		}
	}
	customElements.define("notes-box", NotesBox);
}
