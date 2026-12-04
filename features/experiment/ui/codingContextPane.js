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
   * Zotero-owned interpretable rail for an immersive Coding tab.
   * Reads Bindings / project.json / .ahafrog/runs; does not talk to the agent.
   */
  class CodingContextPane extends XULElementBase {
    content = MozXULElement.parseXULToFragment(`
			<html:div class="coding-context-pane">
				<html:div class="coding-context-header">
					<html:div class="coding-context-title"></html:div>
					<html:button class="coding-context-collapse"
						data-l10n-id="coding-context-collapse"></html:button>
				</html:div>

				<html:section class="coding-context-section coding-context-project">
					<html:h3 data-l10n-id="coding-context-project"></html:h3>
					<html:div class="coding-context-collection"></html:div>
					<html:div class="coding-context-folder"></html:div>
					<html:div class="coding-context-server"></html:div>
					<html:div class="coding-ai-status"></html:div>
					<html:div class="coding-context-project-actions">
						<html:button class="coding-context-retry"
							data-l10n-id="coding-context-retry"></html:button>
						<html:button class="coding-context-rebind"
							data-l10n-id="coding-context-rebind"></html:button>
					</html:div>
				</html:section>

				<html:section class="coding-context-section coding-context-literature">
					<html:h3 data-l10n-id="coding-context-literature"></html:h3>
					<html:ul class="coding-context-lit-list"></html:ul>
				</html:section>

				<html:section class="coding-context-section coding-context-runs">
					<html:h3 data-l10n-id="coding-context-runs"></html:h3>
					<html:ul class="coding-context-run-list"></html:ul>
					<html:div class="coding-context-run-events" hidden="hidden"></html:div>
					<html:button class="coding-context-export"
						data-l10n-id="coding-context-export-run"></html:button>
					<html:div class="coding-context-export-hint" hidden="hidden"
						data-l10n-id="coding-context-export-disabled"></html:div>
				</html:section>

				<html:section class="coding-context-section coding-context-actions">
					<html:h3 data-l10n-id="coding-context-actions"></html:h3>
					<html:button class="coding-context-external"
						data-l10n-id="coding-context-open-external"></html:button>
					<html:button class="coding-context-reset"
						data-l10n-id="coding-context-reset-binding"></html:button>
				</html:section>
			</html:div>
		`);

    _instance = null;
    _opts = { serverOK: false };
    _selectedRunId = null;
    _pollTimer = null;
    _busy = false;

    init() {
      this._title = this.querySelector('.coding-context-title');
      this._collapseBtn = this.querySelector('.coding-context-collapse');
      this._collectionEl = this.querySelector('.coding-context-collection');
      this._folderEl = this.querySelector('.coding-context-folder');
      this._serverEl = this.querySelector('.coding-context-server');
      this._retryBtn = this.querySelector('.coding-context-retry');
      this._rebindBtn = this.querySelector('.coding-context-rebind');
      this._litList = this.querySelector('.coding-context-lit-list');
      this._runList = this.querySelector('.coding-context-run-list');
      this._runEvents = this.querySelector('.coding-context-run-events');
      this._exportBtn = this.querySelector('.coding-context-export');
      this._exportHint = this.querySelector('.coding-context-export-hint');
      this._externalBtn = this.querySelector('.coding-context-external');
      this._resetBtn = this.querySelector('.coding-context-reset');

      this._collapseBtn.addEventListener('click', () => {
        this._instance?.setPaneCollapsed(true);
      });
      this._retryBtn.addEventListener('click', () => this._retry());
      this._rebindBtn.addEventListener('click', () => this._rebind());
      this._exportBtn.addEventListener('click', () => this._export());
      this._externalBtn.addEventListener('click', () => this._openExternal());
      this._resetBtn.addEventListener('click', () => this._reset());
    }

    destroy() {
      this._stopPoll();
    }

    /**
     * @param {Object} instance -- CodingInstance
     * @param {Object} [opts]
     * @param {Boolean} [opts.serverOK]
     * @param {String} [opts.error]
     */
    bindInstance(instance, opts = {}) {
      this._instance = instance;
      this._opts = opts;
      this.refresh();
      this._startPoll();
    }

    refresh() {
      if (!this._instance) {
        return;
      }
      let inst = this._instance;
      this._title.textContent = inst.collection?.name ?
      `Coding · ${inst.collection.name}` :
      'Coding';
      this._collectionEl.textContent = inst.collection?.name || '';
      this._folderEl.textContent = inst.workspacePath || '';
      this._updateServerStatus();
      this._updateAIStatus();
      this._loadLiterature();
      this._loadRuns();
    }

    async _updateAIStatus() {
      let el = this.querySelector('.coding-ai-status');
      if (!el) {
        return;
      }
      try {
        let cfg = await Zotero.AI.Provider.getConfig();
        if (cfg.ready) {
          document.l10n.setAttributes(el, 'coding-context-ai-managed', {
            model: cfg.model || ''
          });
        } else
        {
          document.l10n.setAttributes(el, 'coding-context-ai-unconfigured');
        }
      }
      catch (e) {
        document.l10n.setAttributes(el, 'coding-context-ai-unconfigured');
      }
    }

    _updateServerStatus() {
      let status = Zotero.AI.Coding.Server.getStatus(this._instance.workspacePath);
      if (this._opts.serverOK && status.state === 'running') {
        document.l10n.setAttributes(
          this._serverEl,
          'coding-context-server-running',
          { port: status.port || 0 }
        );
        this._retryBtn.disabled = false;
      } else
      if (status.state === 'error' || this._opts.error) {
        document.l10n.setAttributes(this._serverEl, 'coding-context-server-error');
        this._retryBtn.disabled = false;
      } else
      if (status.state === 'starting') {
        this._serverEl.textContent = '…';
        this._retryBtn.disabled = true;
      } else
      {
        document.l10n.setAttributes(this._serverEl, 'coding-context-server-error');
        this._retryBtn.disabled = false;
      }
    }

    async _loadLiterature() {
      this._litList.replaceChildren();
      let items = [];
      try {
        let path = PathUtils.join(
          this._instance.workspacePath,
          '.ahafrog',
          'project.json'
        );
        if (await IOUtils.exists(path)) {
          let proj = JSON.parse(await IOUtils.readUTF8(path));
          items = proj.items || [];
        }
      }
      catch (e) {
        Zotero.debug('coding-context-pane literature: ' + e);
      }
      if (!items.length && this._instance.collection) {
        try {
          let proj = await Zotero.AI.Coding.Project.buildFromCollection(
            this._instance.collection
          );
          items = proj.items || [];
        }
        catch (e) {}
      }
      for (let it of items) {
        let li = document.createElement('li');
        li.className = 'coding-context-lit-item';
        let label = [it.creators, it.year, it.title].filter(Boolean).join(' — ');
        li.textContent = label || it.title || it.key;
        li.title = li.textContent;
        li.dataset.itemKey = it.key || '';
        li.addEventListener('click', () => this._selectLiterature(it.key));
        this._litList.appendChild(li);
      }
    }

    async _loadRuns() {
      let runs = [];
      try {
        runs = await Zotero.AI.Coding.Runs.list(this._instance.workspacePath);
      }
      catch (e) {
        Zotero.debug('coding-context-pane runs: ' + e);
      }
      this._runList.replaceChildren();
      if (!runs.length) {
        let empty = document.createElement('li');
        empty.className = 'coding-context-empty';
        document.l10n.setAttributes(empty, 'coding-context-no-runs');
        this._runList.appendChild(empty);
        this._selectedRunId = null;
        this._runEvents.hidden = true;
        this._updateExportEnabled(false);
        return;
      }
      for (let run of runs) {
        let li = document.createElement('li');
        li.className = 'coding-context-run-item';
        if (run.runId === this._selectedRunId) {
          li.classList.add('selected');
        }
        li.textContent = `${run.status} · ${run.goal || run.runId}`;
        li.title = `${run.runId}\n${run.startedAt || ''}`;
        li.dataset.runId = run.runId;
        li.addEventListener('click', () => this._selectRun(run.runId));
        this._runList.appendChild(li);
      }
      if (this._selectedRunId) {
        await this._selectRun(this._selectedRunId);
      } else
      {
        this._updateExportEnabled(false);
      }
    }

    async _selectRun(runId) {
      this._selectedRunId = runId;
      for (let li of this._runList.querySelectorAll('.coding-context-run-item')) {
        li.classList.toggle('selected', li.dataset.runId === runId);
      }
      let run = await Zotero.AI.Coding.Runs.read(
        this._instance.workspacePath,
        runId
      );
      this._runEvents.replaceChildren();
      if (!run) {
        this._runEvents.hidden = true;
        this._updateExportEnabled(false);
        return;
      }
      this._runEvents.hidden = false;
      for (let ev of run.events || []) {
        let row = document.createElement('div');
        row.className = 'coding-context-event';
        row.textContent = `${ev.type || '?'}: ${ev.summary || ''}`;
        this._runEvents.appendChild(row);
      }
      this._updateExportEnabled(run.status === 'done');
    }

    _updateExportEnabled(enabled) {
      this._exportBtn.disabled = !enabled;
      this._exportHint.hidden = enabled;
    }

    _startPoll() {
      this._stopPoll();
      this._pollTimer = setInterval(() => {
        if (this.hidden || !this._instance) {
          return;
        }
        this._loadRuns();
        this._updateServerStatus();
      }, 2000);
    }

    _stopPoll() {
      if (this._pollTimer) {
        clearInterval(this._pollTimer);
        this._pollTimer = null;
      }
    }

    async _retry() {
      if (!this._instance || this._busy) {
        return;
      }
      this._busy = true;
      try {
        await this._instance.reloadWorkbench();
        this._opts = { serverOK: true };
        this.refresh();
      }
      catch (e) {
        this._opts = { serverOK: false, error: String(e.message || e) };
        this._updateServerStatus();
        Zotero.logError(e);
      } finally
      {
        this._busy = false;
      }
    }

    async _rebind() {
      if (!this._instance?.collection || this._busy) {
        return;
      }
      this._busy = true;
      try {
        let win = this._instance._window;
        await Zotero.AI.Coding.Bridge.resetBinding(this._instance.collectionKey);
        await Zotero.AI.Coding.Bridge.openCollection(
          this._instance.collection,
          { window: win, pick: true }
        );
      }
      catch (e) {
        Zotero.logError(e);
      } finally
      {
        this._busy = false;
      }
    }

    async _export() {
      if (!this._selectedRunId || this._exportBtn.disabled || this._busy) {
        return;
      }
      this._busy = true;
      try {
        let run = await Zotero.AI.Coding.Runs.read(
          this._instance.workspacePath,
          this._selectedRunId
        );
        if (!run || run.status !== 'done') {
          return;
        }
        let parentItemID;
        if (Zotero.Prefs.get('ai.artifacts.autoImportRuns')) {
          let treeItem = ZoteroPane.getSelectedItems()?.[0];
          if (treeItem?.isRegularItem()) {
            parentItemID = treeItem.id;
          } else
          if (Zotero.Server.AhafrogCoding?._firstRegularItemID) {
            parentItemID = await Zotero.Server.AhafrogCoding._firstRegularItemID(
              this._instance.collectionKey
            );
          }
        }
        await Zotero.AI.Coding.RunImport.importRun({
          collectionKey: this._instance.collectionKey,
          run,
          parentItemID
        });
      }
      catch (e) {
        Zotero.logError(e);
      } finally
      {
        this._busy = false;
      }
    }

    async _openExternal() {
      if (!this._instance?.workspacePath) {
        return;
      }
      try {
        await Zotero.AI.Coding.Launch.openFolder(this._instance.workspacePath);
      }
      catch (e) {
        Zotero.logError(e);
      }
    }

    async _reset() {
      if (!this._instance || this._busy) {
        return;
      }
      this._busy = true;
      try {
        await Zotero.AI.Coding.Bridge.resetBinding(this._instance.collectionKey);
        this._instance.close();
      }
      catch (e) {
        Zotero.logError(e);
      } finally
      {
        this._busy = false;
      }
    }

    _selectLiterature(itemKey) {
      if (!itemKey || !this._instance?.collection) {
        return;
      }
      let item = Zotero.Items.getByLibraryAndKey(
        this._instance.collection.libraryID,
        itemKey
      );
      if (!item) {
        return;
      }
      let win = this._instance._window;
      win.Zotero_Tabs.select('zotero-pane');
      win.ZoteroPane.selectItem(item.id);
    }
  }

  customElements.define('coding-context-pane', CodingContextPane);
}
