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
  // XULElementBase is a global from elements/base.js, which customElements.js
  // loads as a subscript before any element definition -- not an ES module
  const { renderMessage, openCitation } = ChromeUtils.importESModule(
    "chrome://zotero/content/elements/utils/aiConversation.mjs",
    { global: "current" }
  );
  const {
    createPendingBubble,
    setPendingStage,
    appendPendingStream
  } = ChromeUtils.importESModule(
    "chrome://zotero/content/elements/utils/aiPending.mjs",
    { global: "current" }
  );
  const {
    DRAFT_KEY,
    createThreadBar,
    renderThreadBar,
    setThreadListOpen,
    entriesFromNotes,
    createEmptyState,
    renderSuggestions,
    fillComposer,
    renderFailure,
    clearFailure
  } = ChromeUtils.importESModule(
    "chrome://zotero/content/elements/utils/aiThreads.mjs",
    { global: "current" }
  );

  let _notebookCount = 0;

  /**
   * The notebook workspace: sources and conversations on the left, the
   * conversation in the middle, the composer under it.
   *
   * Citations are turned into links by walking the rendered answer's text
   * nodes rather than by rewriting the HTML string. The answer is model output,
   * so a string replace could drop a link into an attribute it happens to
   * match; walking text nodes can only ever touch text.
   */
  class AINotebook extends XULElementBase {
    content = MozXULElement.parseXULToFragment(`
			<hbox class="ai-notebook" flex="1">
				<vbox class="ai-notebook-sources">
					<html:div class="ai-notebook-side-head">
						<html:div class="ai-notebook-pane-title"
							data-l10n-id="ai-notebook-sources"></html:div>
						<html:span class="ai-notebook-source-count"></html:span>
						<html:button type="button" class="ai-notebook-source-all"></html:button>
					</html:div>
					<html:div class="ai-notebook-source-list"></html:div>
					<html:div class="ai-notebook-side-head">
						<html:div class="ai-notebook-pane-title"
							data-l10n-id="ai-thread-notebook-conversations"></html:div>
					</html:div>
					<html:div class="ai-notebook-threads-host"></html:div>
					<html:div class="ai-notebook-pane-title ai-notebook-figures-title"
						data-l10n-id="ai-notebook-figures"></html:div>
					<html:div class="ai-notebook-figure-grid"></html:div>
					<html:div class="ai-notebook-figures-empty" hidden="hidden"></html:div>
					<!-- A Coding session opens on the same collection this notebook
					     is grounded in, and RunImport lands its results back here,
					     so the two are already looking at one body of work -->
					<html:div class="ai-notebook-pane-title ai-notebook-runs-title"
						data-l10n-id="ai-notebook-runs" hidden="hidden"></html:div>
					<html:div class="ai-notebook-run-list"></html:div>
					<!-- Studio's workspace is not per-collection, so this is
					     "what design is working on", not "this notebook's designs" -->
					<html:div class="ai-notebook-pane-title ai-notebook-designs-title"
						data-l10n-id="ai-notebook-designs" hidden="hidden"></html:div>
					<html:div class="ai-notebook-design-list"></html:div>
				</vbox>
				<vbox class="ai-notebook-main" flex="1">
					<html:div class="ai-notebook-header">
						<html:div class="ai-notebook-heading">
							<html:div class="ai-notebook-name"></html:div>
							<html:div class="ai-notebook-scope-line"></html:div>
						</html:div>
						<html:div class="ai-notebook-menu-wrap">
							<html:button type="button" class="ai-notebook-menu-button"
								aria-haspopup="true" aria-expanded="false"
								data-l10n-id="ai-thread-notebook-more"></html:button>
							<html:div class="ai-notebook-menu" role="menu" hidden="hidden">
								<html:button type="button" role="menuitem"
									class="ai-notebook-open-coding"
									data-l10n-id="ai-notebook-open-coding"></html:button>
								<html:button type="button" role="menuitem"
									class="ai-notebook-open-studio"
									data-l10n-id="ai-notebook-open-studio"></html:button>
							</html:div>
						</html:div>
					</html:div>
					<html:div class="ai-notebook-messages"></html:div>
					<html:div class="ai-suggest ai-notebook-suggest" hidden="hidden"></html:div>
					<html:div class="ai-notebook-status" hidden="hidden"></html:div>
					<html:div class="ai-notebook-composer-card">
						<!-- Read vs Search: two strategies with a real trade-off,
						     so each says what it costs in one line under the switch -->
						<html:div class="ai-notebook-mode">
							<html:div class="ai-notebook-segmented" role="radiogroup">
								<html:label class="ai-notebook-seg"><html:input type="radio"
									class="ai-notebook-mode-chat" checked="checked"/>
									<html:span data-l10n-id="ai-thread-notebook-mode-read"></html:span></html:label>
								<html:label class="ai-notebook-seg"><html:input type="radio"
									class="ai-notebook-mode-ask"/>
									<html:span data-l10n-id="ai-thread-notebook-mode-search"></html:span></html:label>
							</html:div>
							<html:span class="ai-notebook-mode-hint"
								data-l10n-id="ai-thread-notebook-mode-read-hint"></html:span>
						</html:div>
						<html:div class="ai-notebook-composer ai-composer">
							<html:textarea class="ai-notebook-input" rows="3"
								data-l10n-id="ai-notebook-input"
								data-l10n-attrs="placeholder"></html:textarea>
							<html:div class="ai-notebook-composer-buttons">
								<html:button type="button"
									class="ai-notebook-send ai-composer-send"
									data-l10n-id="ai-notebook-send"></html:button>
								<html:button type="button"
									class="ai-notebook-cancel ai-composer-cancel"
									hidden="hidden"
									data-l10n-id="ai-notebook-cancel"></html:button>
							</html:div>
						</html:div>
						<!-- Synthesis runs once over the whole collection and
						     writes a note, so it is an action, not a conversation mode -->
						<html:div class="ai-notebook-actions">
							<html:div class="ai-notebook-synthesis">
								<html:span class="ai-notebook-synthesis-label"
									data-l10n-id="ai-thread-notebook-synthesis-label"></html:span>
								<html:select class="ai-notebook-synthesis-pick"></html:select>
								<html:button type="button" class="ai-notebook-synthesis-run"
									data-l10n-id="ai-notebook-synthesise"></html:button>
							</html:div>
						</html:div>
					</html:div>
				</vbox>
			</hbox>
		`);

    tabID = null;

    collectionID = null;

    _session = null;

    _suggestToken = 0;

    init() {
      this._sourceList = this.querySelector('.ai-notebook-source-list');
      this._figureGrid = this.querySelector('.ai-notebook-figure-grid');
      this._runList = this.querySelector('.ai-notebook-run-list');
      this._designList = this.querySelector('.ai-notebook-design-list');
      this._openStudio = this.querySelector('.ai-notebook-open-studio');
      this._openStudio.addEventListener('click', () => {
        Zotero.AI.Notebook.openStudio({ win: this.ownerGlobal }).
        then(() => this._renderDesigns()).
        catch((e) => Zotero.logError(e));
      });
      this._openCoding = this.querySelector('.ai-notebook-open-coding');
      this._openCoding.addEventListener('click', () => {
        Zotero.AI.Notebook.openCoding(this.collectionID, { win: this.ownerGlobal }).
        catch((e) => Zotero.logError(e));
      });
      this._synthesisPick = this.querySelector('.ai-notebook-synthesis-pick');
      this._synthesisRun = this.querySelector('.ai-notebook-synthesis-run');
      this._synthesisRun.addEventListener('click', () => this._runSynthesis());
      this._fillSynthesisOptions();
      this._messages = this.querySelector('.ai-notebook-messages');
      // A paper-agent call ran (or was declined) from its card
      this._messages.addEventListener('ai-conversation-changed', () => this._renderMessages());
      this._suggest = this.querySelector('.ai-notebook-suggest');
      this._threadBar = createThreadBar(document, {
        pinned: true,
        onNew: () => this.newConversation(),
        onSelect: (key) => this.openConversation(key).
        catch((e) => Zotero.logError(e)),
        onRename: (key, title) => this.renameConversation(key, title).
        catch((e) => Zotero.logError(e)),
        onDelete: (key) => this.deleteConversation(key).
        catch((e) => Zotero.logError(e))
      });
      this.querySelector('.ai-notebook-threads-host').append(this._threadBar);
      this._status = this.querySelector('.ai-notebook-status');
      this._input = this.querySelector('.ai-notebook-input');
      this._sendButton = this.querySelector('.ai-notebook-send');
      this._cancelButton = this.querySelector('.ai-notebook-cancel');

      this._askMode = this.querySelector('.ai-notebook-mode-ask');
      this._chatMode = this.querySelector('.ai-notebook-mode-chat');
      // One radio group per notebook: every open notebook is in the same
      // document, and a shared name made switching one switch the others
      let groupName = 'ai-notebook-mode-' + ++_notebookCount;
      this._askMode.name = groupName;
      this._chatMode.name = groupName;
      this._modeHint = this.querySelector('.ai-notebook-mode-hint');
      for (let radio of [this._askMode, this._chatMode]) {
        radio.addEventListener('change', () => this._syncMode());
      }
      this._syncMode();

      this._sourceCount = this.querySelector('.ai-notebook-source-count');
      this._sourceAll = this.querySelector('.ai-notebook-source-all');
      this._sourceAll.addEventListener('click', () => this._toggleAllSources());

      this._menuButton = this.querySelector('.ai-notebook-menu-button');
      this._menu = this.querySelector('.ai-notebook-menu');
      this._menuButton.addEventListener('click', () => this._setMenuOpen(this._menu.hidden));
      this._menu.addEventListener('click', () => this._setMenuOpen(false));
      this._onOutsideClick = (event) => {
        if (!this._menu.hidden && !event.composedTarget?.closest?.('.ai-notebook-menu-wrap') &&
        !event.target.closest?.('.ai-notebook-menu-wrap')) {
          this._setMenuOpen(false);
        }
      };
      document.addEventListener('mousedown', this._onOutsideClick, true);
      this._sendButton.addEventListener('click', () => this._send());
      this._cancelButton.addEventListener('click', () => this._session?.cancel());
      this._input.addEventListener('keydown', this._handleKeyDown);

      // The scope is a collection's contents, so it changes when items are
      // added to or removed from it
      this._notifierID = Zotero.Notifier.registerObserver(
        this, ['collection-item'], 'aiNotebook'
      );
    }

    destroy() {
      this._session?.cancel();
      document.removeEventListener('mousedown', this._onOutsideClick, true);
      this._input?.removeEventListener('keydown', this._handleKeyDown);
      Zotero.Notifier.unregisterObserver(this._notifierID);
    }

    notify(action, type, ids) {
      if (ids.some((id) => String(id).startsWith(`${this.collectionID}-`))) {
        this._refreshScope();
      }
    }

    /**
     * Resolve the scope and restore the most recent conversation.
     */
    async load() {
      this._allItemIDs = await Zotero.AI.Notebook.getScopeItemIDs(this.collectionID);
      let note = await Zotero.AI.Notebook.findConversationNote(this.collectionID);
      this._session = this._sessionFor(note, this._includedItemIDs());

      this._renderHeader();
      this._renderSources();
      await this._renderConversation();
      this._ensureMainFigures();
    }

    get activeSession() {
      return this._session;
    }

    get activeKey() {
      return this._session?.note ? String(this._session.note.id) : DRAFT_KEY;
    }

    /**
     * @param {Zotero.Item|null} note
     * @param {Integer[]} [itemIDs] - defaults to the current scope
     */
    /**
     * The sources the user has left switched on.
     *
     * @return {Integer[]}
     */
    _includedItemIDs() {
      let excluded = new Set(Zotero.AI.Notebook.getExcluded(this.collectionID));
      return (this._allItemIDs || []).filter((id) => !excluded.has(id));
    }

    async _setIncluded(itemID, included) {
      let excluded = new Set(Zotero.AI.Notebook.getExcluded(this.collectionID));
      if (included) {
        excluded.delete(itemID);
      } else
      {
        excluded.add(itemID);
      }
      Zotero.AI.Notebook.setExcluded(this.collectionID, [...excluded]);
      this._applyScope();
    }

    _toggleAllSources() {
      let all = this._allItemIDs || [];
      let anyOff = this._includedItemIDs().length < all.length;
      Zotero.AI.Notebook.setExcluded(this.collectionID, anyOff ? [] : all);
      this._applyScope();
    }

    // The active conversation answers from what is switched on, from its
    // next turn -- an answer already given keeps what it was based on
    _applyScope() {
      if (this._session) {
        this._session.itemIDs = this._includedItemIDs();
      }
      this._renderSources();
      this._renderHeader();
    }

    _renderHeader() {
      let collection = Zotero.Collections.get(this.collectionID);
      this.querySelector('.ai-notebook-name').textContent = collection?.name || '';
      let total = (this._allItemIDs || []).length;
      let included = this._includedItemIDs().length;
      document.l10n.setAttributes(
        this.querySelector('.ai-notebook-scope-line'),
        'ai-thread-notebook-scope',
        { included, total }
      );
      this._sourceCount.textContent = total ? `${included}/${total}` : '';
      document.l10n.setAttributes(this._sourceAll, included < total ?
      'ai-thread-notebook-select-all' :
      'ai-thread-notebook-select-none');
      this._sourceAll.hidden = !total;
    }

    _syncMode() {
      let search = this._askMode.checked;
      document.l10n.setAttributes(this._modeHint, search ?
      'ai-thread-notebook-mode-search-hint' :
      'ai-thread-notebook-mode-read-hint');
      for (let seg of this.querySelectorAll('.ai-notebook-seg')) {
        seg.classList.toggle('on', seg.querySelector('input').checked);
      }
    }

    _setMenuOpen(open) {
      this._menu.hidden = !open;
      this._menuButton.setAttribute('aria-expanded', String(!!open));
    }

    _sessionFor(note, itemIDs) {
      let collection = Zotero.Collections.get(this.collectionID);
      let scope = {
        libraryID: collection.libraryID,
        itemIDs: itemIDs || this._includedItemIDs(),
        scopeName: collection.name,
        collectionID: this.collectionID
      };
      let session = note ?
      Zotero.AI.Chat.fromNote(note, scope) :
      new Zotero.AI.Chat.Session(scope);
      // The scope is the collection as it is now, not as it was when the
      // conversation started -- same as the single-conversation notebook
      // always did on reopening
      session.itemIDs = scope.itemIDs;
      return session;
    }

    /**
     * Start a fresh conversation over this collection. Saved on its first
     * question, not before.
     */
    newConversation() {
      if (this._session?.running) {
        return;
      }
      if (this._session && !this._session.note && !this._session.messages.length) {
        this._input.focus();
        return;
      }
      this._session = this._sessionFor(null);
      setThreadListOpen(this._threadBar, false);
      this._renderConversation().catch((e) => Zotero.logError(e));
      this._input.focus();
    }

    /**
     * @param {String|Integer} key - a note ID, or DRAFT_KEY
     */
    async openConversation(key) {
      if (this._session?.running) {
        return;
      }
      key = String(key);
      setThreadListOpen(this._threadBar, false);
      if (key === this.activeKey) {
        return;
      }
      let note = key === DRAFT_KEY ? null : Zotero.Items.get(parseInt(key));
      if (key !== DRAFT_KEY && !note) {
        return;
      }
      this._session = this._sessionFor(note);
      await this._renderConversation();
    }

    async renameConversation(key, title) {
      let noteID = parseInt(key);
      if (!noteID) {
        return;
      }
      if (this._session?.note?.id === noteID) {
        this._session.title = (title || '').trim();
      }
      await Zotero.AI.Sessions.rename(noteID, title);
      await this._renderThreads();
    }

    /**
     * @param {String|Integer} key
     * @param {Object} [options]
     * @param {Boolean} [options.confirm=true]
     * @return {Promise<Boolean>}
     */
    async deleteConversation(key, { confirm = true } = {}) {
      key = String(key);
      let isActive = key === this.activeKey;
      if (isActive && this._session?.running) {
        return false;
      }
      if (key !== DRAFT_KEY) {
        let note = Zotero.Items.get(parseInt(key));
        if (!note) {
          return false;
        }
        if (confirm) {
          let name = Zotero.AI.Chat.threadInfo(note).threadTitle || (
          await document.l10n.formatValue('ai-thread-untitled'));
          let [title, message, accept] = await document.l10n.formatValues([
          'ai-thread-delete-title',
          { id: 'ai-thread-delete-message', args: { title: name } },
          'ai-thread-delete-accept']
          );
          if (!(await Zotero.AF.Dialog.confirm(window, {
            title, message, accept, danger: true
          }))) {
            return false;
          }
        }
        await Zotero.AI.Sessions.remove(note.id);
      }
      if (isActive) {
        let next = await Zotero.AI.Notebook.findConversationNote(this.collectionID);
        this._session = this._sessionFor(next);
        await this._renderConversation();
      } else
      {
        await this._renderThreads();
      }
      return true;
    }

    /**
     * What this notebook can do, said once, where the conversation will
     * be -- the two ways of answering are a real choice, and the place to
     * explain a choice is before it is made.
     */
    _renderEmptyState() {
      let box = createEmptyState(document, 'ai-thread-empty-hint-project');
      let list = document.createElement('div');
      list.className = 'ai-notebook-capabilities';
      for (let [kicker, text] of [
      ['ai-thread-notebook-mode-read', 'ai-thread-notebook-cap-read'],
      ['ai-thread-notebook-mode-search', 'ai-thread-notebook-cap-search'],
      ['ai-notebook-synthesise', 'ai-thread-notebook-cap-synthesis']])
      {
        let card = document.createElement('div');
        card.className = 'ai-notebook-capability';
        let head = document.createElement('div');
        head.className = 'ai-notebook-capability-name';
        document.l10n.setAttributes(head, kicker);
        let body = document.createElement('div');
        body.className = 'ai-notebook-capability-text';
        document.l10n.setAttributes(body, text);
        card.append(head, body);
        list.append(card);
      }
      box.append(list);
      return box;
    }

    async _renderConversation() {
      this._renderMessages();
      this._renderSuggestions();
      await this._renderThreads();
    }

    async _renderThreads() {
      let notes = await Zotero.AI.Sessions.notesForCollection(this.collectionID);
      let entries = entriesFromNotes(notes);
      if (!this._session.note) {
        entries.unshift({
          key: DRAFT_KEY,
          title: this._session.threadTitle,
          updated: null
        });
      }
      renderThreadBar(this._threadBar, { entries, activeKey: this.activeKey });
    }

    /**
     * Starters for an empty conversation, follow-ups after an answer; see
     * <ai-chat-box> for why this is never awaited.
     */
    _renderSuggestions() {
      let token = ++this._suggestToken;
      let session = this._session;
      let onPick = (question) => fillComposer(this._input, question);
      let last = session?.messages[session.messages.length - 1];
      let kind = null;
      if (session && !session.running) {
        if (!session.messages.length) {
          kind = 'starters';
        } else
        if (last.role === 'assistant') {
          kind = 'followups';
        }
      }
      if (!kind) {
        renderSuggestions(this._suggest, { kind: null });
        return;
      }
      if (kind === 'followups' && Array.isArray(last.suggestions)) {
        renderSuggestions(this._suggest, { kind, questions: last.suggestions, onPick });
        return;
      }
      (async () => {
        if (!(await Zotero.AI.Provider.isConfigured())) {
          if (token === this._suggestToken) {
            renderSuggestions(this._suggest, {
              kind: kind === 'starters' ? kind : null,
              onPick
            });
          }
          return;
        }
        if (token !== this._suggestToken) {
          return;
        }
        renderSuggestions(this._suggest, { kind, loading: true, onPick });
        let questions = kind === 'starters' ?
        await Zotero.AI.Chat.starterQuestions(session.itemIDs) :
        await session.followUps();
        if (token !== this._suggestToken || session !== this._session) {
          return;
        }
        renderSuggestions(this._suggest, { kind, questions, onPick });
      })().catch((e) => {
        Zotero.logError(e);
        if (token === this._suggestToken) {
          renderSuggestions(this._suggest, { kind: null });
        }
      });
    }

    /**
     * Lazily extract main figures for items in scope. Non-blocking: chat
     * still works as text-only until crops are ready.
     */
    async _ensureMainFigures() {
      if (!this._allItemIDs?.length) {
        return;
      }
      this._figuresState = 'extracting';
      this._showStatus(await document.l10n.formatValue('ai-main-figures-extracting'));
      try {
        await Zotero.AI.MainFigures.ensureForItems(
          Zotero.Items.get(this._allItemIDs),
          {
            // Without a count, a long extraction is indistinguishable
            // from a hang -- and it can run for minutes per paper
            onProgress: (report) => {
              if (!report?.total) {
                return;
              }
              document.l10n.formatValue('ai-main-figures-progress', {
                done: report.done,
                total: report.total
              }).then((text) => {
                if (this._figuresState === 'extracting') {
                  this._showStatus(text);
                }
              });
            }
          }
        );
        this._figuresState = 'done';
        this._showStatus(null);
        // Extraction just produced what the panes are meant to show
        await this._renderFigures();
      }
      catch (e) {
        Zotero.debug('aiNotebook: main-figure ensure failed: ' + e);
        this._figuresState = 'failed';
        this._showStatus(null);
        await this._renderFigures();
      }
    }

    /**
     * Only cross-document templates belong here; a per-item one would be
     * refused by the engine anyway
     */
    _fillSynthesisOptions() {
      let libraryID = Zotero.Libraries.userLibraryID;
      let collection = this.collectionID && Zotero.Collections.get(this.collectionID);
      if (collection) {
        libraryID = collection.libraryID;
      }
      let options = Zotero.AI.Transformations.getAll(libraryID).
      filter((t) => t.scope === 'collection');
      this._synthesisPick.replaceChildren(...options.map((t) => {
        let opt = document.createElement('option');
        opt.value = t.name;
        // Built-in templates carry English titles; the UI language wins
        // unless the user renamed one
        opt.textContent = t.builtIn && !t.edited &&
        Zotero.ftl?.formatValueSync('ai-synthesis-' + t.name) || t.title;
        return opt;
      }));
      // Nothing to run means the control is noise
      let box = this.querySelector('.ai-notebook-synthesis');
      box.hidden = !options.length;
      this.querySelector('.ai-notebook-actions').hidden = !options.length;
    }

    async _runSynthesis() {
      if (this._synthesisBusy) {
        return;
      }
      let name = this._synthesisPick.value;
      if (!name) {
        return;
      }
      this._synthesisBusy = true;
      this._synthesisRun.disabled = true;
      this._showStatus(
        await document.l10n.formatValue('ai-notebook-synthesising')
      );
      try {
        let note = await Zotero.AI.Transformations.runOverCollection(
          this.collectionID, name
        );
        this._showStatus(null);
        // The note is the deliverable, so put the user in front of it
        ZoteroPane.selectItem(note.id);
      }
      catch (e) {
        this._showStatus(String(e.message || e));
        Zotero.logError(e);
      } finally
      {
        this._synthesisBusy = false;
        this._synthesisRun.disabled = false;
      }
    }

    onShown() {
      this._refreshScope();
    }

    async _refreshScope() {
      if (!this._session) {
        return;
      }
      this._allItemIDs = await Zotero.AI.Notebook.getScopeItemIDs(this.collectionID);
      this._applyScope();
    }

    _renderSources() {
      let items = Zotero.Items.get(this._allItemIDs || []);
      let included = new Set(this._includedItemIDs());
      if (!items.length) {
        let empty = document.createElement('div');
        empty.className = 'ai-notebook-sources-empty';
        document.l10n.setAttributes(empty, 'ai-thread-notebook-no-sources');
        this._sourceList.replaceChildren(empty);
      }
      let rows = items.map((item) => {
        let row = document.createElement('div');
        row.className = 'ai-notebook-source';
        row.classList.toggle('excluded', !included.has(item.id));
        row.title = item.getDisplayTitle();

        // The checkbox is the row's one control: it decides whether the
        // paper is read for the next answer
        let check = document.createElement('input');
        check.type = 'checkbox';
        check.className = 'ai-notebook-source-include';
        check.checked = included.has(item.id);
        check.addEventListener('change', () => {
          this._setIncluded(item.id, check.checked).catch((e) => Zotero.logError(e));
        });
        document.l10n.setAttributes(check, 'ai-thread-notebook-include');
        row.append(check);

        // The thumb slot exists from the start so rows don't reflow as
        // figures arrive -- extraction is slow and staggered
        let thumb = document.createElement('div');
        thumb.className = 'ai-notebook-source-thumb';
        thumb.dataset.itemKey = item.key;
        // Until a figure arrives (or when there is none): what kind of
        // source it is, not an empty grey box
        let typeIcon = document.createElement('span');
        typeIcon.className = 'icon icon-css icon-item-type';
        typeIcon.dataset.itemType = item.getItemTypeIconName ? item.getItemTypeIconName(true) : item.itemType;
        thumb.append(typeIcon);
        row.append(thumb);

        let label = document.createElement('span');
        label.className = 'ai-notebook-source-title';
        label.textContent = item.getDisplayTitle();
        row.append(label);

        row.addEventListener('dblclick', () => ZoteroPane.selectItem(item.id));
        return row;
      });
      if (rows.length) {
        this._sourceList.replaceChildren(...rows);
      }
      this._renderFigures().catch((e) => Zotero.debug('aiNotebook: figures render: ' + e));
      this._renderRuns().catch((e) => Zotero.debug('aiNotebook: runs render: ' + e));
      this._renderDesigns().catch((e) => Zotero.debug('aiNotebook: designs render: ' + e));
    }

    /**
     * Put a figure on the collection's canvas.
     *
     * The canvas hangs off the notebook's collection rather than off the
     * paper: a notebook is a set of sources read together, and a figure
     * dragged out of one is being compared with the others, not annotated in
     * place. Sending it to the paper's own canvas would scatter one line of
     * thinking across as many canvases as there are papers.
     *
     * @param {Zotero.Item} item - the paper the figure came from
     * @param {Object} fig - a Zotero.AI.MainFigures entry
     */
    async _sendFigureToCanvas(item, fig) {
      let collection = Zotero.Collections.get(this.collectionID);
      if (!collection) {
        this._showStatus(
          await document.l10n.formatValue('ai-notebook-canvas-unavailable'));
        return;
      }
      let attachment = await item.getBestAttachment();
      if (!attachment) {
        return;
      }
      // The src is the figure's address, in the shape the note adapter
      // already parses -- see imageRequestFrom
      let src = `figures/${attachment.key}-${fig.id}.png`;
      let caption = `${item.getDisplayTitle()} — Fig. ${fig.number}`;
      // The project's canvas file, the one its workbench opens -- not an
      // anchor item, which was a second board nobody else could find
      let canvas = await Zotero.Canvas.Files.openLatest(collection, this.ownerGlobal);
      await canvas.insertFromArtifact({
        mode: 'edgeless',
        artifactId: `figure-${attachment.key}-${fig.id}`,
        title: caption,
        kind: 'figure',
        // An image paragraph and a caption paragraph -- the shapes the
        // note adapter turns into an image block. A <figure> is kept as
        // raw HTML, which on a canvas card read as a bare "⧉ figure"
        html: Zotero.AI.Notebook.figureCardHTML(src, caption),
        window: this.ownerGlobal
      });
    }

    /**
     * Show what the design workspace is working on.
     *
     * Silent when Studio is not running -- an empty "Designs" heading on a
     * workspace nobody has opened reads as "you have none", which is not
     * what the absence means.
     */
    async _renderDesigns() {
      if (!this._designList) {
        return;
      }
      let all = await Zotero.AI.Notebook.designProjects();
      // This notebook's designs only. The daemon holds every project on
      // the machine -- other collections', test runs -- and listing them
      // all filled the sidebar with names that had nothing to do with
      // the papers on the left. One row per name: re-runs share it.
      let collection = this.collectionID && Zotero.Collections.get(this.collectionID);
      let seen = new Set();
      let projects = (all || []).filter((p) => {
        let key = p.metadata?.zoteroCollectionKey;
        let mine = collection && (key == collection.key || p.name == collection.name);
        if (!mine || seen.has(p.name)) {
          return false;
        }
        seen.add(p.name);
        return true;
      });
      let title = this.querySelector('.ai-notebook-designs-title');
      title.hidden = !projects.length;
      this._designList.replaceChildren(...projects.slice(0, 5).map((p) => {
        let row = document.createElement('div');
        row.className = 'ai-notebook-design';
        let name = document.createElement('span');
        name.className = 'ai-notebook-design-name';
        name.textContent = p.name || p.id;
        row.append(name);
        row.setAttribute('tabindex', '0');
        row.addEventListener('click', () => Zotero.AI.Notebook.openStudio({ win: window }).
        catch((e) => Zotero.logError(e)));
        row.title = p.status?.value ? `${p.name} — ${p.status.value}` : p.name || '';
        // Only a finished project has a file worth keeping; offering the
        // action on a failed one would be an invitation to a dead end
        if (p.status?.value === 'succeeded') {
          let keep = document.createElement('button');
          keep.type = 'button';
          keep.className = 'ai-notebook-design-keep';
          keep.setAttribute('data-l10n-id', 'ai-notebook-keep-design');
          keep.addEventListener('click', (ev) => {
            ev.stopPropagation();
            keep.disabled = true;
            Zotero.AI.Notebook.keepDesign(this.collectionID, p.id).
            then((item) => this._showStatus(item ?
            '' :
            'ai-notebook-keep-design-failed')).
            catch((e) => Zotero.logError(e));
          });
          row.append(keep);
        }
        return row;
      }));
    }

    /**
     * List the agent runs sitting in this notebook's collection.
     *
     * Read-only and cheap: the notebook shows what Coding produced without
     * knowing how Coding works, which keeps the dependency one-directional.
     */
    async _renderRuns() {
      if (!this._runList) {
        return;
      }
      let runs = await Zotero.AI.Notebook.codingRuns(this.collectionID);
      let title = this.querySelector('.ai-notebook-runs-title');
      title.hidden = !runs.length;
      this._runList.replaceChildren(...runs.map((run) => {
        let row = document.createElement('div');
        row.className = 'ai-notebook-run';
        row.textContent = run.getField('title') || run.key;
        row.setAttribute('tabindex', '0');
        row.addEventListener('dblclick', () => ZoteroPane.selectItem(run.id));
        return row;
      }));
    }

    /**
     * Fill the thumbnails and the figures pane from whatever is already
     * cached. Never triggers extraction: this runs on every scope change,
     * and detection is minutes of work per paper.
     */
    async _renderFigures() {
      // No early return on an empty scope: bailing here left the panes
      // showing whatever the previous collection had
      let items = this._allItemIDs?.length ?
      Zotero.Items.get(this._allItemIDs) :
      [];
      let figures = [];
      for (let item of items) {
        if (!item.isRegularItem()) {
          continue;
        }
        let attachment = await item.getBestAttachment();
        if (!attachment?.isPDFAttachment?.()) {
          continue;
        }
        let top = await Zotero.AI.MainFigures.getTop(attachment, 1);
        if (top.length) {
          figures.push({ item, fig: top[0] });
        }
      }

      for (let { item, fig } of figures) {
        let slot = this._sourceList.querySelector(
          `.ai-notebook-source-thumb[data-item-key="${item.key}"]`
        );
        // The type icon holds the slot until then; the figure goes in
        // beside it (CSS hides the icon once there is an img)
        if (slot && !slot.querySelector('img')) {
          let img = document.createElement('img');
          img.src = fig.dataURL;
          img.alt = '';
          slot.append(img);
        }
      }

      this._figureGrid.replaceChildren(...figures.map(({ item, fig }) => {
        let cell = document.createElement('div');
        cell.className = 'ai-notebook-figure';
        cell.title = `${item.getDisplayTitle()} — Fig. ${fig.number}`;
        cell.setAttribute('tabindex', '0');
        let img = document.createElement('img');
        img.src = fig.dataURL;
        img.alt = cell.title;
        cell.append(img);
        // Opening the paper is the useful action on a figure here
        cell.addEventListener('dblclick', () => ZoteroPane.selectItem(item.id));
        // ...and taking it somewhere you can draw around it is the other.
        // The figure travels as its addressable id, not as bytes: the
        // canvas resolves it through the same NoteImages path a note
        // uses, so it survives a reload instead of arriving as a data
        // URL that lives only in this session's blob store.
        let send = document.createElement('button');
        send.type = 'button';
        send.className = 'ai-notebook-figure-send';
        send.setAttribute('data-l10n-id', 'ai-notebook-figure-to-canvas');
        send.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this._sendFigureToCanvas(item, fig).
          catch((e) => Zotero.logError(e));
        });
        cell.append(send);
        return cell;
      }));
      // Three states look identical if the pane just hides: not extracted
      // yet, extracted and found nothing, and broken. Say which.
      let title = this.querySelector('.ai-notebook-figures-title');
      let empty = this.querySelector('.ai-notebook-figures-empty');
      if (figures.length) {
        this._figureGrid.hidden = false;
        title.hidden = false;
        empty.hidden = true;
        return;
      }
      this._figureGrid.hidden = true;
      if (this._figuresState === 'done' || this._figuresState === 'failed') {
        title.hidden = false;
        empty.hidden = false;
        empty.setAttribute(
          'data-l10n-id',
          this._figuresState === 'failed' ?
          'ai-notebook-figures-failed' :
          'ai-notebook-figures-none'
        );
      } else
      {
        // Extraction hasn't finished; an empty pane with no claim is
        // honest here, the status line is carrying the progress
        title.hidden = true;
        empty.hidden = true;
      }
    }

    _renderMessages() {
      if (!this._session.messages.length) {
        this._messages.replaceChildren(this._renderEmptyState());
        this._messages.classList.add('empty');
        return;
      }
      this._messages.classList.remove('empty');
      this._messages.replaceChildren(
        ...this._session.messages.map((message, i) => this._renderMessage(message, i))
      );
      this._scrollToEnd();
    }

    _renderMessage(message, messageIndex) {
      return renderMessage(document, message, messageIndex, this._session, openCitation);
    }

    _handleKeyDown = (event) => {
      // Enter sends, Shift+Enter breaks the line -- a question is usually
      // one line, and reaching for a button every time would be worse than
      // the occasional need for a modifier
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        this._send();
      }
    };

    async _send() {
      let question = this._input.value.trim();
      if (!question || this._session.running) {
        return;
      }

      if (!(await Zotero.AI.Provider.isConfigured())) {
        this._showStatus(await document.l10n.formatValue('ai-notebook-not-configured'));
        return;
      }
      // Every source switched off would answer from nothing and read as
      // a confident answer about this project
      if (this._allItemIDs?.length && !this._session.itemIDs.length) {
        this._showStatus(
          await document.l10n.formatValue('ai-thread-notebook-none-selected')
        );
        return;
      }

      this._input.value = '';
      this._setBusy(true);
      this._suggestToken++;
      renderSuggestions(this._suggest, { kind: null });
      if (this._messages.classList.contains('empty')) {
        this._messages.replaceChildren();
        this._messages.classList.remove('empty');
      }
      let session = this._session;

      // The question and a placeholder for the answer go in before the
      // request, so the stream has somewhere to land
      this._messages.append(this._renderMessage({ role: 'user', content: question }, -1));
      let pending = createPendingBubble(document, {
        stageLabel: await document.l10n.formatValue('ai-chat-generating')
      });
      this._messages.append(pending);
      this._scrollToEnd();

      let onToken = (delta) => {
        appendPendingStream(pending, delta);
        this._scrollToEnd();
      };

      try {
        if (this._askMode.checked) {
          await this._runAsk(question, pending, onToken);
        } else
        {
          await this._session.ask(question, {
            onContext: (report) => {
              this._showStatus(report.truncated ?
              document.l10n.formatValue('ai-notebook-context-truncated') :
              null);
            },
            onToken
          });
        }
      }
      catch (e) {
        pending.remove();
        if (e.name !== 'AbortError' && !(e instanceof Zotero.HTTP.CancelledException)) {
          Zotero.logError(e);
          this._showFailure(e.message, question);
        }
      } finally
      {
        this._setBusy(false);
      }
      // Re-render from the session so the finished answer gets its
      // Markdown rendered and its citations linked -- and the switcher
      // picks up a draft that just became a note, and the follow-ups
      // are asked for the answer just given
      if (session === this._session) {
        await this._renderConversation();
      }
    }

    /**
     * Answer by retrieval rather than by reading everything.
     *
     * The result is pushed onto the same session so the thread reads as one
     * conversation, but the citation index comes from what retrieval returned
     * rather than from the assembled context -- Ask never sent the documents,
     * so the context index would describe something the answer wasn't based on.
     */
    async _runAsk(question, pending, onToken) {
      this._session.messages.push({ role: 'user', content: question });

      let result = await Zotero.AI.Ask.run(this._session.itemIDs, question, {
        onPhase: async (phase, detail) => {
          let label = await document.l10n.formatValue(
            `ai-notebook-ask-${phase}`,
            detail || {}
          );
          setPendingStage(pending, label);
          this._scrollToEnd();
        },
        onToken
      });

      this._showStatus(null);
      let turn = {
        role: 'assistant',
        content: result.answer,
        index: result.index
      };
      let evidence = Zotero.AI.Evidence.citedPassages(result.answer, result.index);
      if (evidence) {
        turn.evidence = evidence;
      }
      this._session.messages.push(turn);
      await this._session.persist();
    }

    _setBusy(busy) {
      this._sendButton.hidden = busy;
      this._cancelButton.hidden = !busy;
      this._input.disabled = busy;
      if (!busy) {
        this._input.focus();
      }
    }

    async _showStatus(message) {
      let text = await message;
      clearFailure(this._status);
      this._status.textContent = text || '';
      this._status.hidden = !text;
    }

    // See <ai-chat-box>: the sad frog, the reason, and the same question
    _showFailure(message, question) {
      renderFailure(this._status, {
        message,
        onRetry: () => {
          this._showStatus(null);
          this._input.value = question;
          this._send();
        }
      });
    }

    _scrollToEnd() {
      this._messages.scrollTop = this._messages.scrollHeight;
    }
  }

  customElements.define("ai-notebook", AINotebook);
}
