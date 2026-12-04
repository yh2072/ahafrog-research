/*
	***** BEGIN LICENSE BLOCK *****
	
	Copyright © 2024 Corporation for Digital Scholarship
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

{
	class ItemMessagePane extends XULElementBase {
		content = MozXULElement.parseXULToFragment(`
			<html:div class="custom-head empty"></html:div>
			<groupbox id="zotero-item-pane-groupbox" pack="center" align="center">
				<vbox id="zotero-item-pane-message-box"/>
			</groupbox>
		`);

		init() {
			this._messageBox = this.querySelector('#zotero-item-pane-message-box');
		}

		render(content) {
			if (typeof content == 'string') {
				this._messageBox.replaceChildren();
				let contentParts = content.split("\n\n");
				for (let part of contentParts) {
					let desc = document.createXULElement('description');
					desc.appendChild(document.createTextNode(part));
					this._messageBox.appendChild(desc);
				}
			}
			else if (typeof content === 'object' && 'l10nId' in content) {
				let { l10nId, l10nArgs } = content;
				if (this._messageBox.firstElementChild?.localName === 'description') {
					this._messageBox.replaceChildren(this._messageBox.firstElementChild);
				}
				else {
					this._messageBox.replaceChildren(document.createXULElement('description'));
				}
				document.l10n.setAttributes(this._messageBox.firstElementChild, l10nId, l10nArgs);
			}
			else {
				this._messageBox.replaceChildren(content);
			}
		}

		/**
		 * AhaFrog: what you can do with the whole collection, under the count.
		 *
		 * The pane used to be a dead end whenever no single paper was selected:
		 * one line of text, and every side-nav button disabled. A collection is
		 * a project, and everything here acts on all of it -- the first action
		 * also gives it a project folder if it does not have one yet.
		 *
		 * @param {Zotero.Collection} collection
		 */
		renderProject(collection) {
			let html = 'http://www.w3.org/1999/xhtml';
			let panel = document.createElementNS(html, 'div');
			panel.className = 'af-project-panel';
			let title = document.createElementNS(html, 'div');
			title.className = 'af-project-panel-title';
			title.textContent = collection.name;
			let sub = document.createElementNS(html, 'div');
			sub.className = 'af-project-panel-sub';
			document.l10n.setAttributes(sub, Ahafrog.Projects?.isProject(collection)
				? 'project-panel-is-project' : 'project-panel-not-yet');
			panel.append(title, sub);
			// The frog peeks over the panel's edge: this is where work starts
			let frog = Ahafrog.AF.Mascot?.create(document, 'idle');
			if (frog) {
				frog.classList.add('af-project-panel-frog');
				panel.prepend(frog);
			}

			let win = window;
			// The panel's buttons make something new; the side-nav's open the
			// latest -- both through Ahafrog.Projects.runAction.
			//
			// Which buttons, in what order, with which label and colour is
			// Ahafrog.Works' call (features/library/works.js), the same list
			// the Workbench row reads. This used to be a table of its own, and
			// it had drifted: Find papers was matcha here and sky there, Code
			// matcha here and lavender there, and Design was called 学术设计
			// here but 设计 one pane over.
			let actions = Ahafrog.Works.entries().map(entry => ({
				id: entry.entry || entry.id,
				hue: entry.hue,
				l10n: entry.newLabel,
				run: () => Ahafrog.Projects.runAction(entry.action, collection, win),
			}));
			let grid = document.createElementNS(html, 'div');
			grid.className = 'af-project-panel-actions';
			for (let { id, hue, l10n, run } of actions) {
				let btn = document.createElementNS(html, 'button');
				btn.type = 'button';
				btn.className = 'af-project-action';
				btn.dataset.create = id;
				// No hue is deliberate for a button that makes no work of its
				// own -- see the colour rule in works.js
				if (hue) {
					btn.dataset.hue = hue;
				}
				document.l10n.setAttributes(btn, l10n);
				btn.addEventListener('click', () => {
					btn.disabled = true;
					Promise.resolve().then(run)
						.catch((e) => {
							Zotero.logError(e);
							Zotero.alert(win, collection.name, String(e.message || e));
						})
						.finally(() => {
							btn.disabled = false;
						});
				});
				grid.append(btn);
			}
			panel.append(grid);
			this._messageBox.append(panel);
		}

		renderCustomHead(callback) {
			let customHead = this.querySelector(".custom-head");
			customHead.replaceChildren();
			let append = (...args) => {
				customHead.append(...args);
			};
			if (callback) callback({
				doc: document,
				append,
			});
		}
	}

	customElements.define("item-message-pane", ItemMessagePane);
}
