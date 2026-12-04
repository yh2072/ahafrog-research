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
   * Item-pane Artifacts directory: lists registered products under the
   * current item (Phase 0 read-only + sync badges).
   */
  class AIArtifactsBox extends ItemPaneSectionElementBase {
    content = MozXULElement.parseXULToFragment(`
			<collapsible-section data-l10n-id="section-ai-artifacts" data-pane="ai-artifacts">
				<html:div class="body">
					<html:div class="ai-artifacts-list"></html:div>
					<html:div class="ai-artifacts-empty" hidden="hidden" data-l10n-id="ai-artifacts-empty"></html:div>
					<html:div class="ai-artifacts-status" hidden="hidden"></html:div>
				</html:div>
			</collapsible-section>
		`);

    get item() {
      return this._item;
    }

    set item(item) {
      super.item = item;
      this.hidden = !item?.isRegularItem() || !!item?.isFeedItem;
    }

    init() {
      this.initCollapsibleSection();
      this._list = this.querySelector('.ai-artifacts-list');
      this._empty = this.querySelector('.ai-artifacts-empty');
      this._status = this.querySelector('.ai-artifacts-status');
      this._notifierID = Zotero.Notifier.registerObserver(
        this, ['item'], 'aiArtifactsBox'
      );
      this.render();
    }

    destroy() {
      if (this._notifierID) {
        Zotero.Notifier.unregisterObserver(this._notifierID);
      }
    }

    notify(action, type, ids) {
      if (type !== 'item' || !this._item) {
        return;
      }
      // getAttachments()/getNotes() throw on an attachment item, and the
      // item pane shows attachments all the time -- selecting a PDF row was
      // enough to make this handler throw, so render() never ran and the
      // box quietly stopped updating for the rest of the session.
      let watch = new Set([this._item.id]);
      if (this._item.isRegularItem()) {
        for (let id of this._item.getAttachments()) {
          watch.add(id);
        }
        for (let id of this._item.getNotes(false)) {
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
      if (!this._item || !Zotero.AI?.Artifacts?.ensureForItem) {
        return;
      }
      try {
        let arts = await Zotero.AI.Artifacts.ensureForItem(this._item);
        this._empty.hidden = arts.length > 0;
        for (let art of arts) {
          if (art.tombstone) {
            continue;
          }
          let row = document.createElement('div');
          row.className = 'ai-artifacts-row';
          row.dataset.artifactId = art.artifactId;

          let title = document.createElement('span');
          title.className = 'ai-artifacts-row-title';
          title.textContent = art.title || art.artifactId;
          row.appendChild(title);

          let kind = document.createElement('span');
          kind.className = 'ai-artifacts-row-kind';
          kind.textContent = art.kind || '';
          row.appendChild(kind);

          let badge = document.createElement('span');
          badge.className = 'ai-artifacts-sync-badge';
          badge.dataset.status = art.sync?.status || 'zotero-only';
          badge.textContent = art.sync?.status || 'zotero-only';
          row.appendChild(badge);

          let actions = document.createElement('div');
          actions.className = 'ai-artifacts-row-actions';

          if (art.sync?.status === 'conflict' && art.kind === 'note') {
            for (let [action, l10n] of [
            ['zotero', 'ai-artifacts-conflict-keep-zotero'],
            ['coding', 'ai-artifacts-conflict-keep-coding'],
            ['both', 'ai-artifacts-conflict-keep-both']])
            {
              let btn = document.createElement('button');
              btn.setAttribute('data-l10n-id', l10n);
              btn.addEventListener('click', () => this._resolveConflict(art, action));
              actions.appendChild(btn);
            }
          }

          let chatBtn = document.createElement('button');
          chatBtn.className = 'ai-artifacts-add-chat';
          chatBtn.setAttribute('data-l10n-id', 'ai-artifacts-add-to-chat');
          chatBtn.addEventListener('click', () => this._addToChat(art));
          actions.appendChild(chatBtn);

          if (art.kind === 'note') {
            let codingBtn = document.createElement('button');
            codingBtn.className = 'ai-artifacts-open-coding';
            codingBtn.setAttribute('data-l10n-id', 'ai-artifacts-open-in-coding');
            codingBtn.addEventListener('click', () => this._openInCoding(art));
            actions.appendChild(codingBtn);

            let syncBtn = document.createElement('button');
            syncBtn.className = 'ai-artifacts-sync-coding';
            syncBtn.setAttribute('data-l10n-id', 'ai-artifacts-sync-from-coding');
            syncBtn.addEventListener('click', () => this._syncFromCoding(art));
            actions.appendChild(syncBtn);

            let edgeBtn = document.createElement('button');
            edgeBtn.className = 'ai-artifacts-send-edgeless';
            edgeBtn.setAttribute('data-l10n-id', 'ai-artifacts-send-edgeless');
            edgeBtn.addEventListener('click', () => this._sendToCanvas(art, 'edgeless'));
            actions.appendChild(edgeBtn);
          }

          if (art.kind === 'studio-html') {
            let pageBtn = document.createElement('button');
            pageBtn.className = 'ai-artifacts-send-page';
            pageBtn.setAttribute('data-l10n-id', 'ai-artifacts-send-page');
            pageBtn.addEventListener('click', () => this._sendToCanvas(art, 'page'));
            actions.appendChild(pageBtn);
          }

          row.appendChild(actions);
          this._list.appendChild(row);
        }
        if (window.document.l10n) {
          window.document.l10n.translateFragment(this._list);
        }
        this._setStatus('');
      }
      catch (e) {
        Zotero.logError(e);
        this._empty.hidden = true;
        this._setStatus(String(e.message || e), true);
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

    _addToChat(art) {
      let host = this.closest('item-pane') || this.closest('context-pane');
      host?.showAIRail?.('ai-chat');
      let chat = (host || this.closest('ai-item-rail') || document).
      querySelector('ai-chat-box');
      if (!chat?.focusArtifact) {
        this._setStatus('AI Chat unavailable', true);
        return;
      }
      chat.focusArtifact({
        artifactId: art.artifactId,
        title: art.title || art.artifactId
      });
    }

    async _openInCoding(art) {
      try {
        let updated = await Zotero.AI.Artifacts.Adapters.Note.ensureCoding(
          art, art.parent.libraryID
        );
        let binding = await Zotero.AI.Artifacts.Adapters.Note.findWorkspace(updated);
        if (!binding) {
          this._setStatus(
            await document.l10n.formatValue('ai-artifacts-no-coding-binding'),
            true
          );
          return;
        }
        let collection = Zotero.Collections.getByLibraryAndKey(
          art.parent.libraryID, binding.bindingId
        );
        if (collection) {
          await Zotero.AI.Coding.Bridge.openCollection(collection, {
            window: this.ownerGlobal
          });
        }
        this._setStatus('');
        this.render();
      }
      catch (e) {
        Zotero.logError(e);
        this._setStatus(String(e.message || e), true);
      }
    }

    async _syncFromCoding(art) {
      try {
        let binding = await Zotero.AI.Artifacts.Adapters.Note.findWorkspace(art);
        if (!binding) {
          this._setStatus(
            await document.l10n.formatValue('ai-artifacts-no-coding-binding'),
            true
          );
          return;
        }
        await Zotero.AI.Artifacts.Adapters.Coding.handleCodingSave({
          libraryID: art.parent.libraryID,
          artifactId: art.artifactId,
          workspacePath: binding.workspacePath
        });
        this._setStatus('');
        this.render();
      }
      catch (e) {
        Zotero.logError(e);
        this._setStatus(String(e.message || e), true);
      }
    }

    async _sendToCanvas(art, mode) {
      if (!this._item || !art) {
        return;
      }
      try {
        await Zotero.AI.Artifacts.Adapters.Canvas.insertFromArtifact(
          this._item,
          art,
          { mode, window: this.ownerGlobal }
        );
        this._setStatus('');
        this.render();
      }
      catch (e) {
        Zotero.logError(e);
        this._setStatus(String(e.message || e), true);
      }
    }

    async _resolveConflict(art, choice) {
      try {
        let binding = await Zotero.AI.Artifacts.Adapters.Note.findWorkspace(art);
        if (!binding && choice !== 'zotero') {
          this._setStatus(
            await document.l10n.formatValue('ai-artifacts-no-coding-binding'),
            true
          );
          return;
        }
        let libraryID = art.parent.libraryID;
        if (choice === 'zotero') {
          if (binding) {
            await Zotero.AI.Artifacts.Adapters.Note.exportToCoding(art, {
              workspacePath: binding.workspacePath
            });
          } else
          {
            await Zotero.AI.Artifacts.Registry.setSync(libraryID, art.artifactId, {
              status: 'zotero-only',
              lastWriter: 'zotero'
            });
          }
        } else
        if (choice === 'coding') {
          await Zotero.AI.Artifacts.Registry.setSync(libraryID, art.artifactId, {
            status: 'in-sync',
            lastWriter: 'coding'
          });
          art = await Zotero.AI.Artifacts.Registry.get(libraryID, art.artifactId);
          await Zotero.AI.Artifacts.Adapters.Note.importFromCoding(art, {
            workspacePath: binding.workspacePath
          });
        } else
        if (choice === 'both') {
          let copy = await Zotero.AI.Artifacts.Registry.register(libraryID, {
            kind: art.kind,
            title: (art.title || art.artifactId) + ' (coding)',
            parent: art.parent,
            coding: art.coding,
            sync: { status: 'coding-only', lastWriter: 'coding' }
          });
          await Zotero.AI.Artifacts.Registry.link(
            libraryID, copy.artifactId, art.artifactId, 'derived-from'
          );
          if (binding) {
            await Zotero.AI.Artifacts.Adapters.Note.exportToCoding(art, {
              workspacePath: binding.workspacePath
            });
          } else
          {
            await Zotero.AI.Artifacts.Registry.setSync(libraryID, art.artifactId, {
              status: 'zotero-only',
              lastWriter: 'zotero'
            });
          }
        }
        this._setStatus('');
        this.render();
      }
      catch (e) {
        Zotero.logError(e);
        this._setStatus(String(e.message || e), true);
      }
    }
  }

  customElements.define('ai-artifacts-box', AIArtifactsBox);
}
