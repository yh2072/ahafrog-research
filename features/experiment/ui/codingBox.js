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
   * Item-pane control panel for Ahafrog Coding: resolve the project
   * Collection, show folder binding, and launch the external editor.
   */
  class CodingBox extends ItemPaneSectionElementBase {
    content = MozXULElement.parseXULToFragment(`
			<collapsible-section data-l10n-id="section-ai-coding" data-pane="ai-coding"
					extra-buttons="open">
				<html:div class="body">
					<html:div class="ai-coding-project">
						<html:label class="ai-coding-label" data-l10n-id="ai-coding-project-label"></html:label>
						<html:div class="ai-coding-project-value"></html:div>
						<html:select class="ai-coding-pick" hidden="hidden"></html:select>
					</html:div>
					<html:div class="ai-coding-binding">
						<html:label class="ai-coding-label" data-l10n-id="ai-coding-binding-label"></html:label>
						<html:div class="ai-coding-binding-value"></html:div>
					</html:div>
					<html:div class="ai-coding-actions">
						<html:button class="ai-coding-open-external"
							data-l10n-id="ai-coding-open-external"></html:button>
						<html:button class="ai-coding-rebind"
							data-l10n-id="ai-coding-rebind"></html:button>
						<html:button class="ai-coding-reset"
							data-l10n-id="ai-coding-reset"></html:button>
					</html:div>
					<html:div class="ai-coding-status" hidden="hidden"></html:div>
				</html:div>
			</collapsible-section>
		`);

    _busy = false;
    /** @type {Map<string, string>} itemKey → picked collectionKey */
    _picks = new Map();

    get item() {
      return this._item;
    }

    set item(item) {
      super.item = item;
      this._updateHidden();
    }

    get _renderDependencies() {
      let treeIds = (this.collectionTreeRows || []).map((r) => r.id).join(',');
      return [...super._renderDependencies, treeIds];
    }

    init() {
      this.initCollapsibleSection();
      this._projectValue = this.querySelector('.ai-coding-project-value');
      this._pick = this.querySelector('.ai-coding-pick');
      this._bindingValue = this.querySelector('.ai-coding-binding-value');
      this._status = this.querySelector('.ai-coding-status');
      this._openExternalBtn = this.querySelector('.ai-coding-open-external');
      this._rebindBtn = this.querySelector('.ai-coding-rebind');
      this._resetBtn = this.querySelector('.ai-coding-reset');

      this._section.addEventListener('open', this._handleOpen);
      this._openExternalBtn.addEventListener('click', () => this._open({ external: true }));
      this._rebindBtn.addEventListener('click', () => this._rebind());
      this._resetBtn.addEventListener('click', () => this._reset());
      this._pick.addEventListener('change', () => this._onPickChange());

      this._notifierID = Zotero.Notifier.registerObserver(
        this, ['item', 'collection'], 'codingBox'
      );
      this.render();
    }

    destroy() {
      this._section?.removeEventListener('open', this._handleOpen);
      if (this._notifierID) {
        Zotero.Notifier.unregisterObserver(this._notifierID);
      }
    }

    notify(action, type) {
      if (type === 'collection' || type === 'item') {
        this.render();
      }
    }

    _updateHidden() {
      let treeCols = this._treeCollections();
      if (treeCols.length) {
        this.hidden = false;
        return;
      }
      let item = this._item;
      if (!item || item.isFeedItem) {
        this.hidden = true;
        return;
      }
      this.hidden = !item.isRegularItem();
    }

    _treeCollections() {
      let rows = this.collectionTreeRows || [];
      return rows.
      filter((r) => r && typeof r.isCollection === 'function' && r.isCollection()).
      map((r) => r.ref).
      filter(Boolean);
    }

    _pickedKey() {
      if (!this._item) {
        return null;
      }
      return this._picks.get(this._item.key) || null;
    }

    _resolve() {
      return Zotero.AI.Coding.ResolveContext.resolve({
        selectedCollections: this._treeCollections(),
        item: this._item,
        pickedCollectionKey: this._pickedKey()
      });
    }

    render() {
      this._updateHidden();
      if (this.hidden) {
        return;
      }
      this._renderAsync();
    }

    async _renderAsync() {
      let ctx = this._resolve();
      // Tree wins -- drop stale item picks when tree provides a collection
      if (ctx.source === 'tree' && this._item) {
        this._picks.delete(this._item.key);
      }

      this._pick.hidden = !ctx.needsPick && !(ctx.candidates.length > 1 && ctx.source !== 'tree');
      if (ctx.candidates.length > 1 && ctx.source !== 'tree') {
        this._pick.hidden = false;
        this._projectValue.hidden = true;
        this._fillPick(ctx.candidates, ctx.collection?.key);
      } else
      {
        this._pick.hidden = true;
        this._projectValue.hidden = false;
        this._projectValue.textContent = ctx.collection ?
        ctx.collection.name :
        '';
        if (!ctx.collection) {
          try {
            this._projectValue.textContent = await document.l10n.formatValue(
              'ai-coding-no-collection'
            );
          }
          catch (e) {
            this._projectValue.textContent = 'Select a collection';
          }
        }
      }

      let path = null;
      if (ctx.collection) {
        path = await Zotero.AI.Coding.Bindings.get(ctx.collection.key);
      }
      if (path) {
        this._bindingValue.textContent = path;
      } else
      {
        try {
          this._bindingValue.textContent = await document.l10n.formatValue(
            'ai-coding-unbound'
          );
        }
        catch (e) {
          this._bindingValue.textContent = 'Not bound';
        }
      }

      let canAct = !!ctx.collection && !ctx.needsPick && !this._busy;
      let openBtn = this._section?.querySelector('.section-custom-button.open');
      if (openBtn) {
        openBtn.disabled = !canAct;
      }
      if (this._openExternalBtn) {
        this._openExternalBtn.disabled = !canAct;
      }
      this._rebindBtn.disabled = !canAct;
      this._resetBtn.disabled = !canAct || !path;

      if (window.document.l10n) {
        window.document.l10n.translateFragment(this);
      }
    }

    _fillPick(candidates, selectedKey) {
      this._pick.replaceChildren();
      let blank = document.createElement('option');
      blank.value = '';
      blank.setAttribute('data-l10n-id', 'ai-coding-pick-placeholder');
      this._pick.appendChild(blank);
      for (let c of candidates) {
        let opt = document.createElement('option');
        opt.value = c.key;
        opt.textContent = c.name;
        if (selectedKey && c.key === selectedKey) {
          opt.selected = true;
        }
        this._pick.appendChild(opt);
      }
      if (window.document.l10n) {
        window.document.l10n.translateFragment(this._pick);
      }
    }

    _onPickChange() {
      if (!this._item) {
        return;
      }
      let key = this._pick.value || null;
      if (key) {
        this._picks.set(this._item.key, key);
      } else
      {
        this._picks.delete(this._item.key);
      }
      this.render();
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
      this._open();
    };

    async _open({ external = false } = {}) {
      let ctx = this._resolve();
      if (!ctx.collection || ctx.needsPick || this._busy) {
        return;
      }
      this._busy = true;
      let openBtn = this._section?.querySelector('.section-custom-button.open');
      if (openBtn) {
        openBtn.disabled = true;
      }
      if (this._openExternalBtn) {
        this._openExternalBtn.disabled = true;
      }
      try {
        await Zotero.AI.Coding.Bridge.openCollection(ctx.collection, {
          window: this.ownerGlobal,
          external
        });
        try {
          this._setStatus(await document.l10n.formatValue('ai-coding-opened'));
        }
        catch (e) {
          this._setStatus('Opened Coding tab');
        }
      }
      catch (e) {
        Zotero.logError(e);
        let msg = String(e.message || e);
        try {
          msg = await document.l10n.formatValue('coding-bridge-launch-failed');
        }
        catch (e2) {}
        this._setStatus(msg, true);
      } finally
      {
        this._busy = false;
        await this._renderAsync();
      }
    }

    async _rebind() {
      let ctx = this._resolve();
      if (!ctx.collection || ctx.needsPick || this._busy) {
        return;
      }
      this._busy = true;
      try {
        await Zotero.AI.Coding.Bridge.resetBinding(ctx.collection.key);
        await Zotero.AI.Coding.Bridge.openCollection(ctx.collection, {
          window: this.ownerGlobal,
          pick: true
        });
        try {
          this._setStatus(await document.l10n.formatValue('ai-coding-opened'));
        }
        catch (e) {
          this._setStatus('Opened in Coding');
        }
      }
      catch (e) {
        Zotero.logError(e);
        this._setStatus(String(e.message || e), true);
      } finally
      {
        this._busy = false;
        await this._renderAsync();
      }
    }

    async _reset() {
      let ctx = this._resolve();
      if (!ctx.collection || this._busy) {
        return;
      }
      this._busy = true;
      try {
        await Zotero.AI.Coding.Bridge.resetBinding(ctx.collection.key);
        this._setStatus('');
      }
      catch (e) {
        Zotero.logError(e);
        this._setStatus(String(e.message || e), true);
      } finally
      {
        this._busy = false;
        await this._renderAsync();
      }
    }
  }

  customElements.define('coding-box', CodingBox);
}
