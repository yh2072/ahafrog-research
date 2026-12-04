/*
	***** BEGIN LICENSE BLOCK *****

	Copyright © 2026 Ahafrog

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

{
  /**
   * AI Insights + Ask This Paper surface hosted inside the item pane
   * (same right sidebar as metadata). Switched via sidenav; not mixed into
   * the item-details section scroll stack.
   */
  class AIItemRail extends XULElementBase {
    content = MozXULElement.parseXULToFragment(`
			<html:div class="ai-item-rail-inner">
				<html:div class="ai-item-rail-header" data-l10n-id="pane-ai-rail"></html:div>
				<html:div class="ai-item-rail-body">
					<ai-insights-box id="ai-item-rail-insights" data-pane="ai-insights"/>
					<ai-chat-box id="ai-item-rail-chat" data-pane="ai-chat"/>
					<ai-figures-box id="ai-item-rail-figures" data-pane="ai-figures"/>
					<ai-provenance-box id="ai-item-rail-provenance" data-pane="ai-provenance"/>
				</html:div>
			</html:div>
		`);

    init() {
      this._insights = this.querySelector('#ai-item-rail-insights');
      this._chat = this.querySelector('#ai-item-rail-chat');
      this._figures = this.querySelector('#ai-item-rail-figures');
      // No sidenav entry for figures yet: that id is hardcoded in five
      // places in itemPaneSidenav.js, and the section is reachable by
      // scrolling the rail without touching any of them
      this._provenance = this.querySelector('#ai-item-rail-provenance');
      this._sections = [this._insights, this._chat, this._figures, this._provenance];
    }

    get item() {
      return this._item;
    }

    set item(item) {
      this._item = item;
      this.render();
    }

    /**
     * The part of the item being looked at, if it is a part (a chapter of a
     * book): set before item, which renders
     */
    get attachment() {
      return this._attachment || null;
    }

    set attachment(attachment) {
      this._attachment = attachment || null;
    }

    get editable() {
      return this._editable;
    }

    set editable(editable) {
      this._editable = editable;
      this.toggleAttribute('readonly', !editable);
      this.render();
    }

    get tabType() {
      return this._tabType || 'library';
    }

    set tabType(tabType) {
      this._tabType = tabType;
    }

    get tabID() {
      return this._tabID;
    }

    set tabID(tabID) {
      this._tabID = tabID;
    }

    get collectionTreeRows() {
      return this._collectionTreeRows;
    }

    set collectionTreeRows(val) {
      this._collectionTreeRows = val;
    }

    render() {
      if (!this.initialized) {
        return;
      }
      let item = this._item;
      for (let box of this._sections) {
        if (!box) {
          continue;
        }
        box.editable = this.editable;
        box.tabID = this.tabID;
        box.tabType = this.tabType;
        box.collectionTreeRows = this.collectionTreeRows;
        box.item = item;
        if ('attachment' in box) {
          box.attachment = this.attachment;
        }
        if (!box.hidden && box.render) {
          box.render();
        }
      }
    }

    /**
     * Open / scroll to the rail section matching a sidenav pane id.
     * @param {'ai-insights'|'ai-chat'} [paneID]
     */
    focusPane(paneID) {
      let box = paneID === 'ai-chat' ?
      this._chat :
      paneID === 'ai-insights' ?
      this._insights :
      null;
      if (!box) {
        return;
      }
      if (box._section) {
        box._section.open = true;
      }
      box.scrollIntoView({ block: 'nearest' });
    }
  }

  customElements.define('ai-item-rail', AIItemRail);
}
