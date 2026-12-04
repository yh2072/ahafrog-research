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
  const { ItemPaneSectionElementBase } = ChromeUtils.importESModule(
    "chrome://zotero/content/elements/itemPaneSectionElementBase.mjs",
    { global: "current" }
  );

  /**
   * Item-pane entry for Studio: open the full-tab workspace, or jump into an
   * existing child artifact from there.
   */
  class AIStudioBox extends ItemPaneSectionElementBase {
    content = MozXULElement.parseXULToFragment(`
			<collapsible-section data-l10n-id="section-ai-studio" data-pane="ai-studio"
					extra-buttons="open">
				<html:div class="body">
					<html:div class="ai-studio-list"></html:div>
					<html:div class="ai-studio-status" hidden="hidden"></html:div>
				</html:div>
			</collapsible-section>
		`);

    _busy = false;

    get item() {
      return this._item;
    }

    set item(item) {
      super.item = item;
      this.hidden = !item?.isRegularItem() || !!item?.isFeedItem;
    }

    init() {
      this.initCollapsibleSection();
      this._list = this.querySelector('.ai-studio-list');
      this._status = this.querySelector('.ai-studio-status');
      this._section.addEventListener('open', this._handleOpen);
      this._notifierID = Zotero.Notifier.registerObserver(
        this, ['item'], 'aiStudioBox'
      );
      this.render();
    }

    destroy() {
      this._section?.removeEventListener('open', this._handleOpen);
      if (this._notifierID) {
        Zotero.Notifier.unregisterObserver(this._notifierID);
      }
    }

    notify(action, type, ids) {
      if (type !== 'item' || !this._item) {
        return;
      }
      // getAttachments() throws on an attachment item, and the item pane
      // shows attachments all the time -- selecting a PDF row was enough to
      // make this handler throw, so render() never ran and the box quietly
      // stopped updating for the rest of the session.
      let watch = new Set([this._item.id]);
      if (this._item.isRegularItem()) {
        for (let id of this._item.getAttachments()) {
          watch.add(id);
        }
      }
      if (ids.some((id) => watch.has(id))) {
        this.render();
      }
    }

    render() {
      if (!this._item || this.hidden) {
        return;
      }
      this._renderList();
    }

    async _renderList() {
      this._list.replaceChildren();
      if (!this._item) {
        return;
      }
      let attachments = this._item.getAttachments().
      map((id) => Zotero.Items.get(id)).
      filter(Boolean);
      for (let att of attachments) {
        if (!(await ZoteroPane.isStudioArtifact(att))) {
          continue;
        }
        let row = document.createElement('div');
        row.className = 'ai-studio-row';

        let title = document.createElement('span');
        title.className = 'ai-studio-row-title';
        title.textContent = att.getField('title') || att.key;
        row.appendChild(title);

        let openBtn = document.createElement('button');
        openBtn.className = 'ai-studio-open';
        openBtn.setAttribute('data-l10n-id', 'ai-studio-open');
        openBtn.addEventListener('click', () => this._open(att));
        row.appendChild(openBtn);

        this._list.appendChild(row);
      }
      if (window.document.l10n) {
        window.document.l10n.translateFragment(this._list);
      }
    }

    _setStatus(text, isError) {
      if (!text) {
        this._status.hidden = true;
        this._status.textContent = '';
        return;
      }
      this._status.hidden = false;
      this._status.textContent = text;
      this._status.classList.toggle('is-error', !!isError);
    }

    _handleOpen = () => {
      this._openWorkspace();
    };

    _openHeaderButton() {
      return this._section?.querySelector('.section-custom-button.open');
    }

    async _openWorkspace() {
      if (!this._item || this._busy) {
        return;
      }
      this._busy = true;
      let btn = this._openHeaderButton();
      if (btn) {
        btn.disabled = true;
      }
      try {
        await Zotero.Studio.openWorkspace({
          item: this._item,
          window: this.ownerGlobal
        });
        this._setStatus('');
      }
      catch (e) {
        Zotero.logError(e);
        this._setStatus(String(e.message || e), true);
      } finally
      {
        this._busy = false;
        if (btn) {
          btn.disabled = false;
        }
      }
    }

    async _open(item) {
      if (!this._item || this._busy) {
        return;
      }
      this._busy = true;
      try {
        let tabID = await Zotero.Studio.openWorkspace({
          item: this._item,
          window: this.ownerGlobal
        });
        let workspace = Zotero.Studio.getWorkspaceByTabID(tabID);
        if (workspace) {
          await workspace.openArtifact(item);
        } else
        {
          await Zotero.AI.Studio.Session.resume({
            item,
            window: this.ownerGlobal
          });
        }
        this._setStatus('');
      }
      catch (e) {
        Zotero.logError(e);
        this._setStatus(String(e.message || e), true);
      } finally
      {
        this._busy = false;
      }
    }
  }

  customElements.define('ai-studio-box', AIStudioBox);
}
