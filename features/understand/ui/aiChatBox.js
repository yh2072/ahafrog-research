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
  const { renderMessage, openCitation } = ChromeUtils.importESModule(
    "chrome://zotero/content/elements/utils/aiConversation.mjs",
    { global: "current" }
  );
  const { createPendingBubble, appendPendingStream, setPendingStage } = ChromeUtils.importESModule(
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

  /**
   * A conversation about one document, in the item-pane AI surface.
   *
   * The same Zotero.AI.Chat.Session as the notebook, with the scope narrowed to
   * a single item. Hosted in <ai-item-rail> inside the original right sidebar
   * (library item-pane / reader context-pane), switched via sidenav — not mixed
   * into the item-details section stack.
   *
   * Each conversation is stored as a child note of the item, so it sits with
   * the paper it is about. A paper can have several; the switcher above the
   * thread lists them, and the newest is the one shown by default.
   */
  class AIChatBox extends ItemPaneSectionElementBase {
    content = MozXULElement.parseXULToFragment(`
			<collapsible-section data-l10n-id="section-ai-chat" data-pane="ai-chat">
				<html:div class="body">
					<html:div class="ai-chat-threads-host"></html:div>
					<html:div class="ai-chat-messages"></html:div>
					<html:div class="ai-suggest ai-chat-suggest" hidden="hidden"></html:div>
					<html:div class="ai-chat-status" hidden="hidden"></html:div>
					<html:div class="ai-chat-context-chip" hidden="hidden">
						<html:span class="ai-chat-context-chip-label"></html:span>
						<html:button type="button" class="ai-chat-context-chip-dismiss"
							data-l10n-id="ai-chat-context-chip-dismiss">×</html:button>
					</html:div>
					<html:div class="ai-chat-composer ai-composer">
						<html:textarea class="ai-chat-input" rows="2"
							data-l10n-id="ai-chat-input"
							data-l10n-attrs="placeholder"></html:textarea>
						<html:button type="button" class="ai-chat-send ai-composer-send"
							data-l10n-id="ai-chat-send"></html:button>
						<html:button type="button" class="ai-chat-cancel ai-composer-cancel"
							hidden="hidden" data-l10n-id="ai-chat-cancel"></html:button>
					</html:div>
				</html:div>
			</collapsible-section>
		`);

    _session = null;

    _followUpInsightKey = null;

    // Bumped whenever what the suggestions are for changes, so a slow
    // model reply for the previous conversation lands nowhere
    _suggestToken = 0;

    get item() {
      return this._item;
    }

    set item(item) {
      // A new item means a different document, so the conversation about the
      // old one must not carry over
      if (item !== this._item) {
        this._session?.cancel();
        this._session = null;
        this._clearFollowUp();
        if (this._threadBar) {
          setThreadListOpen(this._threadBar, false);
        }
      }
      super.item = item;
      this.hidden = !item?.isRegularItem() || !!item?.isFeedItem;
    }

    /**
     * The part of the item the conversation is about, when it is a part --
     * a chapter cut from a book. Its questions are answered from it alone,
     * and its conversations are kept apart from the book's.
     */
    get attachment() {
      return this._attachment || null;
    }

    set attachment(attachment) {
      attachment = attachment?.parentItemID && attachment.parentItemID === this.item?.id ?
      attachment :
      null;
      // Another part is another document, as another item is
      if (attachment !== this.attachment) {
        this._session?.cancel();
        this._session = null;
        this._clearFollowUp();
        if (this._threadBar) {
          setThreadListOpen(this._threadBar, false);
        }
      }
      this._attachment = attachment;
    }

    get _renderDependencies() {
      return [...super._renderDependencies, this.attachment?.id];
    }

    init() {
      this.initCollapsibleSection();

      this._messages = this.querySelector('.ai-chat-messages');
      // A paper-agent call ran (or was declined) from its card
      this._messages.addEventListener('ai-conversation-changed', () => this._rerender());
      this._suggest = this.querySelector('.ai-chat-suggest');
      this._threadBar = createThreadBar(document, {
        onNew: () => this.newConversation(),
        onSelect: (key) => this.openConversation(key),
        onRename: (key, title) => this.renameConversation(key, title).
        catch((e) => Zotero.logError(e)),
        onDelete: (key) => this.deleteConversation(key).
        catch((e) => Zotero.logError(e))
      });
      this.querySelector('.ai-chat-threads-host').append(this._threadBar);
      this._status = this.querySelector('.ai-chat-status');
      this._contextChip = this.querySelector('.ai-chat-context-chip');
      this._contextChipLabel = this.querySelector('.ai-chat-context-chip-label');
      this._contextChipDismiss = this.querySelector('.ai-chat-context-chip-dismiss');
      this._input = this.querySelector('.ai-chat-input');
      this._sendButton = this.querySelector('.ai-chat-send');
      this._cancelButton = this.querySelector('.ai-chat-cancel');

      this._sendButton.addEventListener('click', () => this._send());
      this._cancelButton.addEventListener('click', () => this._session?.cancel());
      this._contextChipDismiss.addEventListener('click', () => this._clearFollowUp());
      this._input.addEventListener('keydown', this._handleKeyDown);

      this._notifierID = Zotero.Notifier.registerObserver(
        this, ['item', 'item-tag'], 'aiChatBox'
      );
      this.render();
    }

    destroy() {
      this._session?.cancel();
      this._input?.removeEventListener('keydown', this._handleKeyDown);
      Zotero.Notifier.unregisterObserver(this._notifierID);
    }

    notify(action, type, ids) {
      if (!this.item) {
        return;
      }
      let watched = [this.item.id, ...this.item.getNotes(true)];
      if (ids.some((id) => watched.includes(parseInt(id)))) {
        this._forceRenderAll();
      }
    }

    render() {
      if (!this.item || this._isAlreadyRendered()) {
        return;
      }
      if (!this._session) {
        this._session = this._buildSession();
        this._ensureMainFigures();
      }
      // The active conversation was trashed somewhere else (the notes
      // list, another window): fall back to the newest one left
      else if (this._session.note && this._session.note.deleted && !this._session.running) {
        this._session = this._buildSession();
      }
      this._renderThreads();
      this._renderMessages();
      this._renderSuggestions();
      let userTurns = this._session.messages.filter((m) => m.role === 'user');
      this._section.setCount(userTurns.length);
      // Never "empty": an empty collapsible-section refuses to open, and
      // an empty conversation is exactly where the starter questions are
      this._section.empty = false;
      // Collapsed header: last question, not citation keys / note titles
      let lastUser = userTurns[userTurns.length - 1];
      this._section.summary = lastUser ?
      _truncateOneLine(lastUser.content, 80) :
      '';
    }

    get activeSession() {
      return this._session;
    }

    /**
     * The key the switcher knows the active conversation by.
     */
    get activeKey() {
      return this._session?.note ? String(this._session.note.id) : DRAFT_KEY;
    }

    /**
     * Start a fresh conversation about this paper.
     *
     * Nothing is saved until the first question: an empty note per click
     * would litter the paper's notes with conversations nobody had.
     */
    newConversation() {
      if (!this.item || this._session?.running) {
        return;
      }
      if (this._session && !this._session.note && !this._session.messages.length) {
        this._input.focus();
        return;
      }
      this._session = this._newSession();
      this._clearFollowUp();
      setThreadListOpen(this._threadBar, false);
      this._rerender();
      this._input.focus();
    }

    /**
     * @param {String|Integer} key - a note ID, or DRAFT_KEY
     */
    openConversation(key) {
      if (!this.item || this._session?.running) {
        return;
      }
      key = String(key);
      if (key === this.activeKey) {
        setThreadListOpen(this._threadBar, false);
        return;
      }
      let note = key === DRAFT_KEY ?
      null :
      Zotero.Items.get(parseInt(key));
      if (key !== DRAFT_KEY && !note) {
        return;
      }
      this._session = note ? this._sessionFromNote(note) : this._newSession();
      this._clearFollowUp();
      setThreadListOpen(this._threadBar, false);
      this._rerender();
    }

    /**
     * @param {String|Integer} key - a note ID
     * @param {String} title - '' goes back to the first question
     */
    async renameConversation(key, title) {
      let noteID = parseInt(key);
      if (!noteID) {
        return;
      }
      if (this._session?.note?.id === noteID) {
        this._session.title = (title || '').trim();
      }
      await Zotero.AI.Sessions.rename(noteID, title);
      this._rerender();
    }

    /**
     * Ask, then move the conversation to the trash (where it can still be
     * restored from).
     *
     * @param {String|Integer} key
     * @param {Object} [options]
     * @param {Boolean} [options.confirm=true]
     * @return {Promise<Boolean>} whether it was deleted
     */
    async deleteConversation(key, { confirm = true } = {}) {
      key = String(key);
      let isActive = key === this.activeKey;
      if (isActive && this._session?.running) {
        return false;
      }
      if (key === DRAFT_KEY) {
        // Never saved, so there is nothing to lose and nothing to ask
        if (isActive) {
          this._session = this._buildSession();
          this._rerender();
        }
        return true;
      }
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
        let ok = await Zotero.AF.Dialog.confirm(window, {
          title, message, accept, danger: true
        });
        if (!ok) {
          return false;
        }
      }
      await Zotero.AI.Sessions.remove(note.id);
      if (isActive) {
        this._session = this._buildSession();
      }
      this._rerender();
      return true;
    }

    _rerender() {
      this._forceRenderAll();
    }

    _renderThreads() {
      let entries = entriesFromNotes(Zotero.AI.Sessions.notesForItem(this.item, { attachment: this.attachment }));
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
     * Starter questions in an empty conversation, follow-ups after an
     * answer. Never awaited by the caller: the conversation must be
     * readable, and the composer usable, before a model call comes back.
     */
    _renderSuggestions() {
      let token = ++this._suggestToken;
      let session = this._session;
      let onPick = (question) => fillComposer(this._input, question);
      if (!session || session.running) {
        renderSuggestions(this._suggest, { kind: null });
        return;
      }
      let last = session.messages[session.messages.length - 1];
      let kind;
      if (!session.messages.length) {
        kind = 'starters';
      } else
      if (last.role === 'assistant') {
        kind = 'followups';
      } else
      {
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
            // Nothing to generate with. The generic openers still
            // beat a blank; follow-ups have no generic form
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
     * Focus this chat after an insight "Ask about this" action.
     *
     * Context already includes insights for the model; the chip is the UI
     * affordance so the user sees which insight seeded the next turn.
     *
     * @param {Object} [options]
     * @param {String} [options.insightType]
     * @param {String} [options.insightKey]
     * @param {String} [options.seedText]
     */
    focusFollowUp({ insightType, insightKey, seedText } = {}) {
      // A section with no chat turns is marked empty, and an empty
      // collapsible-section refuses to open. Focusing the composer makes it
      // interactive, so clear empty before opening.
      this._section.empty = false;
      this._section.open = true;
      this._followUpInsightKey = insightKey || null;
      let title = (insightType || '').trim() || 'Insight';
      document.l10n.setAttributes(this._contextChipLabel, 'ai-chat-context-chip', { title });
      this._contextChip.hidden = false;
      if (typeof seedText === 'string' && seedText.length) {
        this._input.value = seedText;
      }
      this.scrollIntoView({ block: 'nearest' });
      this._input.focus();
    }

    /**
     * Pin a registered artifact into the next Chat turn (@artifact).
     *
     * @param {Object} opts
     * @param {String} opts.artifactId
     * @param {String} [opts.title]
     */
    focusArtifact({ artifactId, title } = {}) {
      if (!artifactId) {
        return;
      }
      // See focusFollowUp: an empty section can't open, so clear it first
      this._section.empty = false;
      this._section.open = true;
      this._pendingArtifactIds = this._pendingArtifactIds || [];
      if (!this._pendingArtifactIds.includes(artifactId)) {
        this._pendingArtifactIds.push(artifactId);
      }
      let label = (title || artifactId).trim();
      document.l10n.setAttributes(this._contextChipLabel, 'ai-chat-context-chip', {
        title: label
      });
      this._contextChip.hidden = false;
      this.scrollIntoView({ block: 'nearest' });
      this._input.focus();
    }

    _clearFollowUp() {
      this._followUpInsightKey = null;
      this._pendingArtifactIds = [];
      if (this._contextChip) {
        this._contextChip.hidden = true;
      }
      if (this._contextChipLabel) {
        this._contextChipLabel.removeAttribute('data-l10n-id');
        this._contextChipLabel.removeAttribute('data-l10n-args');
        this._contextChipLabel.textContent = '';
      }
    }

    async _ensureMainFigures() {
      if (!this.item) {
        return;
      }
      this._showStatus(await document.l10n.formatValue('ai-main-figures-extracting'));
      try {
        await Zotero.AI.MainFigures.ensureForItems([this.item]);
        this._showStatus(null);
      }
      catch (e) {
        Zotero.debug('aiChatBox: main-figure ensure failed: ' + e);
        this._showStatus(null);
      }
    }

    /**
     * Restore the conversation about this item, or start one.
     *
     * The note is found the same way an insight is -- by its automatic tag --
     * so a conversation is visible in the tag selector and survives in a
     * client that knows nothing about this feature.
     *
     * An item can hold several conversations; this opens the most recently
     * touched one, so the box still reads as "the" conversation about this
     * paper until the user asks for another. Sorting the item's own child
     * notes keeps this synchronous -- Zotero.AI.Sessions.list() would do
     * the same job, but it searches, and render() is not async.
     */
    _buildSession() {
      let note = Zotero.AI.Sessions.notesForItem(this.item, { attachment: this.attachment })[0];
      return note ? this._sessionFromNote(note) : this._newSession();
    }

    _scope() {
      let attachment = this.attachment;
      return {
        libraryID: this.item.libraryID,
        itemIDs: [this.item.id],
        attachmentID: attachment?.id,
        scopeName: attachment ?
        `${this.item.getDisplayTitle()} · ${attachment.getDisplayTitle()}` :
        this.item.getDisplayTitle()
      };
    }

    _sessionFromNote(note) {
      let session = Zotero.AI.Chat.fromNote(note, this._scope());
      session.parentItemID = this.item.id;
      return session;
    }

    _newSession() {
      let session = new Zotero.AI.Chat.Session(this._scope());
      session.parentItemID = this.item.id;
      return session;
    }

    _renderMessages() {
      if (!this._session.messages.length) {
        this._messages.replaceChildren(
          createEmptyState(document, 'ai-thread-empty-hint-paper')
        );
        this._messages.classList.add('empty');
        return;
      }
      this._messages.classList.remove('empty');
      this._messages.replaceChildren(...this._session.messages.map(
        (message, i) => renderMessage(document, message, i, this._session, openCitation)
      ));
      this._messages.scrollTop = this._messages.scrollHeight;
    }

    _handleKeyDown = (event) => {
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
        this._showStatus(await document.l10n.formatValue('ai-chat-not-configured'));
        return;
      }

      let artifactIds = (this._pendingArtifactIds || []).slice();
      this._input.value = '';
      // One-shot: the chip framed this turn; clear before streaming starts
      this._clearFollowUp();
      this._setBusy(true);
      this._section.open = true;
      this._showStatus(null);
      // Stale the moment a question is asked: they were for the last answer
      this._suggestToken++;
      renderSuggestions(this._suggest, { kind: null });
      if (this._messages.classList.contains('empty')) {
        this._messages.replaceChildren();
        this._messages.classList.remove('empty');
      }
      let session = this._session;

      this._messages.append(
        renderMessage(document, { role: 'user', content: question }, -1, this._session, openCitation)
      );
      let pending = createPendingBubble(document, {
        stageLabel: await document.l10n.formatValue('ai-chat-generating')
      });
      this._messages.append(pending);
      this._messages.scrollTop = this._messages.scrollHeight;

      try {
        await session.ask(question, {
          artifactIds,
          onToken: (delta) => {
            appendPendingStream(pending, delta);
            this._messages.scrollTop = this._messages.scrollHeight;
          },
          // The answer stopped to look something up: what streamed so far
          // was the request for it, not an answer, so it goes and the
          // waiting chrome comes back saying what is being looked up
          onStage: (label) => {
            setPendingStage(pending, label);
            this._messages.scrollTop = this._messages.scrollHeight;
          }
        });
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
      // The first answer is what turns a draft into a saved note, and
      // the follow-ups are for the answer just given -- both mean the
      // switcher and the chips are stale, so redraw the whole box
      if (session === this._session) {
        this._rerender();
      }
    }

    _setBusy(busy) {
      this._sendButton.hidden = busy;
      this._cancelButton.hidden = !busy;
      this._input.disabled = busy;
    }

    _showStatus(message) {
      clearFailure(this._status);
      this._status.textContent = message || '';
      this._status.hidden = !message;
    }

    /**
     * The answer failed: say so with sympathy, and offer the same
     * question again rather than making the user retype it.
     */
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
  }

  function _truncateOneLine(text, max) {
    let line = String(text || '').replace(/\s+/g, ' ').trim();
    return line.length > max ? line.slice(0, max) + '…' : line;
  }

  customElements.define("ai-chat-box", AIChatBox);
}
