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
  const { createPendingBubble, appendPendingStream } = ChromeUtils.importESModule(
    "chrome://zotero/content/elements/utils/aiPending.mjs",
    { global: "current" }
  );

  /**
   * The Ask pane: a docked column holding many conversations.
   *
   * Unlike <ai-chat-box>, this pane is deliberately NOT bound to the item
   * selection. A session's scope is read once, when the session is created,
   * and never again. A pane that followed the selection would silently change
   * what an answer already on screen was grounded in, and the reader would
   * have no way to tell -- so the header always names what the active session
   * is pinned to, and asking about something else means starting a session.
   *
   * There is no Zotero.Notifier observer here for that reason. The item pane
   * has one because it is selection-bound by design; this one is not.
   */
  class AIAskPane extends XULElementBase {
    content = MozXULElement.parseXULToFragment(`
			<html:div class="ai-ask-root">
				<html:div class="ai-ask-header">
					<html:select class="ai-ask-sessions"></html:select>
					<html:button type="button" class="ai-ask-new"
						data-l10n-id="ai-ask-pane-new"></html:button>
				</html:div>
				<html:div class="ai-ask-scope"></html:div>
				<html:div class="ai-ask-messages"></html:div>
				<html:div class="ai-ask-suggestions"></html:div>
				<html:div class="ai-ask-composer">
					<html:textarea class="ai-ask-input" rows="3"></html:textarea>
					<html:div class="ai-ask-composer-row">
						<html:label class="ai-ask-web-label">
							<html:input type="checkbox" class="ai-ask-web"/>
							<html:span data-l10n-id="ai-ask-web-mode"></html:span>
						</html:label>
						<html:button type="button" class="ai-ask-send"
							data-l10n-id="ai-ask-pane-send"></html:button>
					</html:div>
				</html:div>
			</html:div>
		`);

    _session = null;

    init() {
      this._sessions = this.querySelector('.ai-ask-sessions');
      this._new = this.querySelector('.ai-ask-new');
      this._scope = this.querySelector('.ai-ask-scope');
      this._messages = this.querySelector('.ai-ask-messages');
      // A paper-agent call ran (or was declined) from its card
      this._messages.addEventListener('ai-conversation-changed', () => this._renderMessages());
      this._suggestions = this.querySelector('.ai-ask-suggestions');
      this._input = this.querySelector('.ai-ask-input');
      this._send = this.querySelector('.ai-ask-send');
      this._web = this.querySelector('.ai-ask-web');

      this._new.addEventListener('command', () => this.newSession());
      this._new.addEventListener('click', () => this.newSession());
      this._send.addEventListener('click', () => this._onSend());
      this._sessions.addEventListener('change', () => {
        let noteID = parseInt(this._sessions.value);
        if (noteID) {
          this.openSession(noteID);
        }
      });
      this._input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          this._onSend();
        }
      });

      // Populating the switcher is async and init() is not, so this is
      // fire-and-forget. Without it the pane opens with an empty dropdown
      // however many conversations the library already holds, which reads
      // as "there are none"
      //
      // Gated on uiReadyPromise because this element connects long before
      // the collection tree exists -- ZoteroPane.collectionsView is
      // literally `false` until initCollectionsTree() resolves, so asking
      // it for the selected library threw on every startup and left the
      // switcher empty anyway. zoteroPane.js awaits the collection tree
      // before the item tree, and the item tree's load is what resolves
      // uiReadyPromise, so by then both are up.
      Zotero.uiReadyPromise.
      then(() => this.reload()).
      catch((e) => Zotero.logError(e));
    }

    destroy() {}

    /**
     * Fill the switcher and draw whatever session is active.
     *
     * @return {Promise<void>}
     */
    async reload() {
      await this.refreshSessions();
      await this.render();
    }

    get activeSession() {
      return this._session;
    }

    /**
     * Start a session pinned to the current selection.
     *
     * The scope is read once, here, and never again.
     *
     * @param {Object} [options]
     * @param {String} [options.kind] - 'items' | 'collection' | 'library'
     * @param {String} [options.name]
     * @return {Promise<Zotero.AI.Chat.Session>}
     */
    async newSession({ kind = 'items', name } = {}) {
      let win = this.ownerGlobal;
      let libraryID = win.ZoteroPane.getSelectedLibraryID();
      let itemIDs = [];
      let collectionID = null;

      if (kind === 'items') {
        itemIDs = win.ZoteroPane.getSelectedItems().
        map((item) => item.isRegularItem() || item.isNote() ?
        item.id :
        item.parentItemID).
        filter((id) => id);
      } else
      if (kind === 'collection') {
        // The project you are in, not whatever the sidebar shows -- Ask
        // over "the collection" meant the sidebar's collection, so
        // asking a question from inside a reader scoped it to something
        // you were not working on
        let collection = Zotero.Projects.contextFor(win);
        collectionID = collection ? collection.id : null;
        // Reuse the notebook's definition of what a collection's scope
        // means rather than re-walking subcollections here
        itemIDs = collectionID ?
        await Zotero.AI.Notebook.getScopeItemIDs(collectionID) :
        [];
      }

      this._session = await Zotero.AI.Sessions.create({
        libraryID, kind, itemIDs, collectionID, name
      });
      await this.refreshSessions();
      await this.render();
      return this._session;
    }

    /**
     * @param {Integer} noteID
     * @return {Promise<void>}
     */
    async openSession(noteID) {
      this._session = Zotero.AI.Sessions.open(noteID);
      await this.refreshSessions();
      await this.render();
    }

    /**
     * The library the pane should list against.
     *
     * Two things have to be absorbed here. The collection tree does not
     * exist when this element connects (ZoteroPane.collectionsView is
     * `false` until initCollectionsTree resolves), and even once it does,
     * getSelectedLibraryID() returns `false` rather than a number while no
     * row is focused -- which reaches Zotero.Search as "libraryID not
     * provided". Both mean "no selection to read", so both fall back to the
     * user library: an empty switcher reads as "you have no conversations".
     *
     * Only the switcher uses this. newSession() deliberately still reads the
     * selection directly, since a session's scope must be what is actually
     * selected or nothing at all.
     *
     * @return {Integer}
     */
    _selectedLibraryID() {
      let pane = this.ownerGlobal.ZoteroPane;
      let selected = pane && pane.collectionsView && pane.getSelectedLibraryID();
      return Number.isInteger(selected) ? selected : Zotero.Libraries.userLibraryID;
    }

    /**
     * Repopulate the switcher from the note store.
     *
     * @return {Promise<void>}
     */
    async refreshSessions() {
      let libraryID = this._session ?
      this._session.libraryID :
      this._selectedLibraryID();
      let listed = await Zotero.AI.Sessions.list({ libraryID });
      let doc = this.ownerDocument;
      let untitled = await doc.l10n.formatValue('ai-ask-scope-untitled');

      let options = listed.map((entry) => {
        let option = doc.createElement('option');
        option.value = String(entry.noteID);
        option.textContent = entry.title || untitled;
        return option;
      });

      // A <select> always shows its first option, so without a valueless
      // placeholder an inactive pane would name a conversation it is not
      // showing
      if (!this._session) {
        let placeholder = doc.createElement('option');
        placeholder.value = '';
        placeholder.textContent = await doc.l10n.
        formatValue('ai-ask-pane-pick');
        options.unshift(placeholder);
      }

      this._sessions.replaceChildren(...options);
      this._sessions.value = this._session && this._session.note ?
      String(this._session.note.id) :
      '';
    }

    /**
     * @return {Promise<void>}
     */
    async render() {
      await this._renderScope();
      this._renderMessages();
      // Not awaited: both openers and follow-ups are a model round-trip,
      // and the conversation must be readable before they arrive. An
      // empty list simply renders nothing, which is why neither needs an
      // error branch here
      this._renderSuggestions().catch((e) => Zotero.logError(e));
    }

    /**
     * Starter questions for an empty session, follow-ups after an answer.
     *
     * @return {Promise<void>}
     */
    async _renderSuggestions() {
      this._suggestions.replaceChildren();
      if (!this._session || this._session.running) {
        return;
      }
      // Which session asked, so a reply arriving after the user switched
      // away is dropped instead of being pinned under the wrong thread
      let asked = this._session;
      let questions = asked.messages.length ?
      await asked.followUps() :
      await Zotero.AI.Chat.starterQuestions(asked.itemIDs);
      if (asked !== this._session || !questions.length) {
        return;
      }
      this._suggestions.append(...questions.map((question) => {
        let button = this.ownerDocument.createElement('button');
        button.type = 'button';
        button.className = 'ai-ask-suggestion';
        button.textContent = question;
        button.addEventListener('click', () => {
          this._input.value = question;
          this._onSend();
        });
        return button;
      }));
    }

    async _renderScope() {
      let doc = this.ownerDocument;
      // Rebuilt rather than patched: the notice is present for a library
      // session and absent otherwise, and a stale one would be a lie about
      // what the answer is based on
      this._scope.replaceChildren();
      if (!this._session) {
        let empty = doc.createElement('div');
        empty.className = 'ai-ask-empty';
        doc.l10n.setAttributes(empty, 'ai-ask-pane-empty');
        this._scope.append(empty);
        return;
      }

      let label = doc.createElement('div');
      label.className = 'ai-ask-scope-label';
      label.textContent = this._session.scopeName || (
      await this._describeScope());
      this._scope.append(label);

      if (!this._session.includeFullText) {
        let notice = doc.createElement('div');
        notice.className = 'ai-ask-scope-notice';
        doc.l10n.setAttributes(notice, 'ai-ask-scope-notice');
        this._scope.append(notice);
      }
    }

    /**
     * The label for a scope Zotero.AI.Sessions could not name from data --
     * a whole library, or several items at once. Built here rather than in
     * the store because it is user-facing text and needs Fluent.
     */
    async _describeScope() {
      let doc = this.ownerDocument;
      if (this._session.scopeKind === 'library') {
        return doc.l10n.formatValue('ai-ask-scope-library');
      }
      let count = (this._session.itemIDs || []).length;
      if (count) {
        return doc.l10n.formatValue('ai-ask-scope-n-items', { items: count });
      }
      return doc.l10n.formatValue('ai-ask-scope-untitled');
    }

    _renderMessages() {
      if (!this._session) {
        this._messages.replaceChildren();
        return;
      }
      let rendered = [];
      this._session.messages.forEach((message, i) => {
        let bubble = renderMessage(
          this.ownerDocument, message, i, this._session, openCitation
        );
        if (message.role === 'assistant') {
          bubble.append(this._renderAnswerActions(message, i));
        }
        rendered.push(bubble);
        if (message.papers && message.papers.length ||
        message.records && message.records.length) {
          rendered.push(this._renderPapers(message));
        }
        if (message.asks && message.asks.length) {
          rendered.push(this._renderAsks(message));
        }
      });
      this._messages.replaceChildren(...rendered);
      this._scrollToEnd();
    }

    _scrollToEnd() {
      this._messages.scrollTop = this._messages.scrollHeight;
    }

    /**
     * Answer from the literature instead of from the library.
     *
     * The turn is pushed onto the same session and persisted like any
     * other, so a web-mode answer survives a restart and reads as part of
     * one conversation. The cited papers ride along on the turn, which is
     * what lets the rendered answer offer to save them.
     */
    async _askTheLiterature(question, onToken) {
      this._session.messages.push({ role: 'user', content: question });
      let { text, papers, records } = await Zotero.AI.WebSearch.answer(question, {
        onToken
      });
      let turn = {
        role: 'assistant',
        content: text,
        papers,
        records
      };
      this._session.messages.push(turn);
      await this._session.persist();
      await Zotero.AI.Ledger.Hooks.recordLookups(records, { libraryID: this._session.libraryID });
      await Zotero.AI.Ledger.Hooks.recordExchange({
        note: this._session.note,
        question,
        turn,
        turnIndex: this._session.messages.length - 1,
        kind: 'web'
      });
    }

    /**
     * Per-answer actions: keep this one, or ask about a bit of it.
     */
    _renderAnswerActions(message, index) {
      let doc = this.ownerDocument;
      let bar = doc.createElement('div');
      bar.className = 'ai-ask-answer-actions';

      let save = doc.createElement('button');
      save.type = 'button';
      save.className = 'ai-ask-save-answer';
      doc.l10n.setAttributes(save, 'ai-ask-save-answer');
      save.addEventListener('click', async () => {
        save.disabled = true;
        try {
          await Zotero.AI.Sessions.saveAnswer(this._session, index);
          doc.l10n.setAttributes(save, 'ai-ask-answer-saved');
        }
        catch (e) {
          Zotero.logError(e);
          save.disabled = false;
        }
      });
      bar.append(save);

      let ask = doc.createElement('button');
      ask.type = 'button';
      ask.className = 'ai-ask-subask';
      doc.l10n.setAttributes(ask, 'ai-ask-about-selection');
      ask.addEventListener('click', () => this._onSubAsk(index));
      bar.append(ask);

      return bar;
    }

    /**
     * Ask about the passage the user has selected inside an answer.
     *
     * The selection is read at click time rather than tracked, because the
     * only moment it is reliably what the user means is the moment they act
     * on it.
     */
    async _onSubAsk(index) {
      let selection = String(this.ownerGlobal.getSelection() || '').trim();
      if (!selection || !this._session) {
        return;
      }
      try {
        await this._session.subAsk(index, selection);
      }
      catch (e) {
        Zotero.logError(e);
        return;
      }
      this._renderMessages();
    }

    /**
     * Side questions, under the answer they are about -- collapsed, because
     * they are an aside and the thread should still read as a thread.
     */
    _renderAsks(message) {
      let doc = this.ownerDocument;
      let list = doc.createElement('div');
      list.className = 'ai-ask-subasks';
      for (let ask of message.asks) {
        let details = doc.createElement('details');
        details.className = 'ai-ask-subask-item';
        let summary = doc.createElement('summary');
        summary.textContent = ask.quote;
        details.append(summary);
        let answer = doc.createElement('div');
        answer.className = 'ai-ask-subask-answer';
        answer.innerHTML = Zotero.AI.Markdown.toHTML(ask.answer);
        details.append(answer);
        list.append(details);
      }
      return list;
    }

    /**
     * Render the sources behind an answer: papers from a web-mode answer,
     * each with a way into the library, then the database records any
     * answer was given.
     */
    _renderPapers(turn) {
      let doc = this.ownerDocument;
      let list = doc.createElement('div');
      list.className = 'ai-ask-papers';
      let papers = turn.papers || [];

      papers.forEach((paper, i) => {
        let row = doc.createElement('div');
        row.className = 'ai-ask-paper';

        let link = doc.createElement('a');
        link.className = 'ai-ask-paper-link';
        link.textContent = `[${i + 1}] ${paper.title}`;
        if (paper.url) {
          link.href = paper.url;
          link.addEventListener('click', (event) => {
            event.preventDefault();
            Zotero.launchURL(paper.url);
          });
        }
        row.append(link);

        let meta = doc.createElement('span');
        meta.className = 'ai-ask-paper-meta';
        meta.textContent = [paper.year, paper.venue].
        filter((part) => part).
        join(' · ');
        row.append(meta);

        let save = doc.createElement('button');
        save.type = 'button';
        save.className = 'ai-ask-paper-save';
        doc.l10n.setAttributes(save, 'ai-ask-save-to-library');
        save.addEventListener('click', async () => {
          save.disabled = true;
          try {
            let item = await Zotero.AI.SaveFromSearch.save(paper, {
              libraryID: this._session.libraryID
            });
            doc.l10n.setAttributes(save, 'ai-ask-saved-to-library');
            save.dataset.itemId = String(item.id);
          }
          catch (e) {
            Zotero.logError(e);
            save.disabled = false;
          }
        });
        row.append(save);

        list.append(row);
      });

      // No save button: a UniProt entry or a trial is not a library item.
      // The source name is a proper noun, so it is shown as is
      (turn.records || []).forEach((record) => {
        let row = doc.createElement('div');
        row.className = 'ai-ask-paper ai-ask-record';

        let link = doc.createElement('a');
        link.className = 'ai-ask-paper-link';
        // Labelled as the answer's [record:N] links read
        link.textContent = `${record.source} ${record.id}: ${record.title}`;
        if (record.url) {
          link.href = record.url;
          link.addEventListener('click', (event) => {
            event.preventDefault();
            Zotero.launchURL(record.url);
          });
        }
        row.append(link);

        let meta = doc.createElement('span');
        meta.className = 'ai-ask-paper-meta';
        meta.textContent = (record.summary || '').slice(0, 140);
        row.append(meta);

        list.append(row);
      });
      return list;
    }

    async _onSend() {
      let question = (this._input.value || '').trim();
      if (!question || !this._session || this._session.running) {
        return;
      }
      if (!(await Zotero.AI.Provider.isConfigured())) {
        return;
      }

      this._input.value = '';
      // Stale the moment the question is asked -- they were suggested
      // against the previous answer
      this._suggestions.replaceChildren();
      // The question and a placeholder go in before the request, so the
      // stream has somewhere to land
      this._messages.append(renderMessage(
        this.ownerDocument, { role: 'user', content: question }, -1,
        this._session, openCitation
      ));
      let pending = createPendingBubble(this.ownerDocument, {
        stageLabel: await this.ownerDocument.l10n.
        formatValue('ai-chat-generating')
      });
      this._messages.append(pending);
      this._scrollToEnd();

      let onToken = (delta) => {
        appendPendingStream(pending, delta);
        this._scrollToEnd();
      };

      try {
        if (this._web.checked) {
          await this._askTheLiterature(question, onToken);
        } else
        {
          await this._session.ask(question, { onToken });
        }
        // Re-render from the session so the finished answer gets its
        // Markdown rendered and its citations linked
        this._renderMessages();
        await this.refreshSessions();
        this._renderSuggestions().catch((e) => Zotero.logError(e));
      }
      catch (e) {
        pending.remove();
        if (e.name !== 'AbortError' &&
        !(e instanceof Zotero.HTTP.CancelledException)) {
          Zotero.logError(e);
        }
        this._renderMessages();
      }
    }
  }

  customElements.define("ai-ask-pane", AIAskPane);
}
