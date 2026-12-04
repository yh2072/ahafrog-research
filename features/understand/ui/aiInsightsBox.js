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
  const { createPendingBubble, appendPendingStream } = ChromeUtils.importESModule(
    "chrome://zotero/content/elements/utils/aiPending.mjs",
    { global: "current" }
  );

  /**
   * The insights generated for an item, and the button that generates more.
   *
   * The rows are child notes, not a separate record of what this feature has
   * done -- deleting the note is how you delete the insight, and editing it is
   * how you correct one. Because of that the section rebuilds itself from the
   * item on every notify(), and holds no state of its own beyond the run
   * currently in flight.
   */
  class AIInsightsBox extends ItemPaneSectionElementBase {
    content = MozXULElement.parseXULToFragment(`
			<collapsible-section data-l10n-id="section-ai-insights" data-pane="ai-insights"
					extra-buttons="add">
				<html:div class="body">
					<html:div class="ai-insights-rows"></html:div>
					<html:div class="ai-insights-run" hidden="hidden">
						<html:div class="ai-insights-run-header">
							<html:span class="ai-insights-run-title"></html:span>
							<html:button type="button"
								class="ai-insights-cancel ai-composer-cancel"
								data-l10n-id="ai-insights-cancel"></html:button>
						</html:div>
						<html:div class="ai-insights-run-output"></html:div>
					</html:div>
					<html:div class="ai-insights-message" hidden="hidden"></html:div>
				</html:div>
			</collapsible-section>
			<popupset>
				<menupopup class="ai-transformations-popup"/>
			</popupset>
		`);

    // The generation in flight, if any. Only one at a time per section: the
    // output area shows a single stream, and letting two runs write into it
    // would interleave them
    _abortController = null;

    get item() {
      return this._item;
    }

    set item(item) {
      super.item = item;
      this.hidden = !item?.isRegularItem() || !!item?.isFeedItem;
    }

    /**
     * The part of the item the insights are about, when it is a part -- a
     * chapter cut from a book, selected or open in the reader. Its
     * insights are read from it alone and listed apart from the book's.
     */
    get attachment() {
      return this._attachment || null;
    }

    set attachment(attachment) {
      this._attachment = attachment?.parentItemID && attachment.parentItemID === this.item?.id ?
      attachment :
      null;
    }

    get _renderDependencies() {
      return [...super._renderDependencies, this.attachment?.id];
    }

    init() {
      this.initCollapsibleSection();

      this._rows = this.querySelector('.ai-insights-rows');
      this._run = this.querySelector('.ai-insights-run');
      this._runTitle = this.querySelector('.ai-insights-run-title');
      this._runOutput = this.querySelector('.ai-insights-run-output');
      this._message = this.querySelector('.ai-insights-message');
      this._popup = this.querySelector('.ai-transformations-popup');

      this._section.addEventListener('add', this._handleAdd);
      this._popup.addEventListener('popupshowing', this._handlePopupShowing);
      this.querySelector('.ai-insights-cancel').
      addEventListener('click', this._handleCancel);

      // 'item' covers a note being added, edited or trashed; 'item-tag'
      // covers the marker tag, which is what decides whether a note is an
      // insight at all
      this._notifierID = Zotero.Notifier.registerObserver(
        this, ['item', 'item-tag'], 'aiInsightsBox'
      );
      this.render();
    }

    destroy() {
      // A section is torn down whenever the selection changes, which would
      // otherwise leave a generation writing into a detached node
      this._abortController?.abort();
      this._section?.removeEventListener('add', this._handleAdd);
      this._popup?.removeEventListener('popupshowing', this._handlePopupShowing);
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

      let source = this.attachment?.key || null;
      let insights = Zotero.Items.get(this.item.getNotes()).
      filter((note) => Zotero.AI.Context.getInsightSource(note) === source).
      map((note) => ({ note, type: Zotero.AI.Context.getInsightType(note) }))
      // Conversations share the AI/ tag scheme but are not insights:
      // they are listed, switched and deleted in the chat below, and a
      // paper with several would otherwise fill this box with rows
      // all called "Conversation"
      .filter((entry) => entry.type &&
      `${Zotero.AI.Context.INSIGHT_TAG_PREFIX}${entry.type}` !==
      Zotero.AI.Chat.CONVERSATION_TAG);

      this._rows.replaceChildren(...insights.map((entry) => this._renderRow(entry)));
      this._section.empty = !insights.length && !this._abortController;
      this._section.setCount(insights.length);
    }

    _renderRow({ note, type }) {
      let row = document.createElement('div');
      row.className = 'ai-insights-row';
      row.setAttribute('tabindex', '0');

      let label = document.createElement('span');
      label.className = 'ai-insights-row-type';
      label.textContent = type;

      let preview = document.createElement('span');
      preview.className = 'ai-insights-row-preview';
      // getNoteTitle() returns the first line, which for these notes is
      // the transformation's own title and so would repeat the label
      preview.textContent = _firstBodyLine(note);

      let followUp = document.createElement('button');
      followUp.type = 'button';
      followUp.className = 'ai-insights-follow-up';
      followUp.setAttribute('data-l10n-id', 'ai-insights-follow-up');
      followUp.addEventListener('click', (event) => {
        event.stopPropagation();
        this._followUpInsight({ note, type });
      });

      let toCanvas = document.createElement('button');
      toCanvas.type = 'button';
      toCanvas.className = 'ai-insights-to-canvas';
      toCanvas.setAttribute('data-l10n-id', 'ai-artifacts-send-edgeless');
      toCanvas.addEventListener('click', (event) => {
        event.stopPropagation();
        this._sendToCanvas({ note });
      });

      row.append(label, preview, followUp, toCanvas);
      row.addEventListener('click', () => {
        ZoteroPane.selectItem(note.id);
      });
      row.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          ZoteroPane.selectItem(note.id);
        }
      });
      return row;
    }

    /**
     * Jump to Ask This Paper with this insight as the visible context chip.
     * ≤2 clicks from the insights list to a focused composer.
     */
    _followUpInsight({ note, type }) {
      let host = this.closest('item-pane') || this.closest('context-pane');
      host?.showAIRail?.('ai-chat');
      let chat = (host || this.closest('ai-item-rail') || document).
      querySelector('ai-chat-box');
      // Was `chat?.focusFollowUp(...)`: with no chat box in reach the
      // click did nothing at all -- no rail, no message, no clue. The
      // artifacts box already reported this case; the two panels
      // disagreeing about the same action is how "sometimes it just does
      // nothing" happens.
      if (!chat?.focusFollowUp) {
        // _showMessage, not a `?.` call on a method that does not exist
        // -- guarding an absent method with ?. is the same silent
        // failure wearing a different hat, which is what the first
        // attempt at this fix did
        this._showMessage('AI Chat unavailable');
        Zotero.debug('aiInsightsBox: no ai-chat-box in reach for follow-up');
        return;
      }
      chat.focusFollowUp({
        insightType: type,
        insightKey: note.key,
        seedText: ''
      });
    }

    async _sendToCanvas({ note }) {
      if (!this.item || !note) {
        return;
      }
      try {
        await Zotero.AI.Artifacts.Adapters.Canvas.sendNoteToEdgeless(
          this.item,
          note,
          { window: this.ownerGlobal }
        );
      }
      catch (e) {
        Zotero.logError(e);
      }
    }

    _handleAdd = (event) => {
      this._popup.openPopup(event.detail.button, 'after_start');
    };

    /**
     * Fill the menu each time it opens.
     *
     * Transformations are editable and synced, so a list built once at init
     * would go stale the moment the user changed one on this machine or
     * another.
     */
    _handlePopupShowing = async () => {
      this._popup.replaceChildren();

      if (!(await Zotero.AI.Provider.isConfigured())) {
        let configure = document.createXULElement('menuitem');
        configure.setAttribute('data-l10n-id', 'ai-insights-configure');
        configure.addEventListener('command', () => {
          Zotero.Utilities.Internal.openPreferences('zotero-prefpane-ai');
        });
        this._popup.append(configure);
        return;
      }

      let transformations = Zotero.AI.Transformations.getAll(this.item.libraryID);
      for (let transformation of transformations) {
        let menuitem = document.createXULElement('menuitem');
        menuitem.setAttribute('label', transformation.title);
        if (transformation.description) {
          menuitem.setAttribute('tooltiptext', transformation.description);
        }
        menuitem.addEventListener('command', () => this._runTransformation(transformation));
        this._popup.append(menuitem);
      }

      this._popup.append(document.createXULElement('menuseparator'));
      let manage = document.createXULElement('menuitem');
      manage.setAttribute('data-l10n-id', 'ai-insights-manage');
      manage.addEventListener('command', () => {
        Zotero.Utilities.Internal.openPreferences('zotero-prefpane-ai');
      });
      this._popup.append(manage);
    };

    _handleCancel = () => {
      this._abortController?.abort();
    };

    /**
     * Run one transformation, streaming the answer into the section.
     *
     * The item is captured up front: generation takes long enough that the
     * user can select something else before it finishes, and the note has to
     * land on the item they asked about.
     */
    async _runTransformation(transformation) {
      let item = this.item;
      let attachment = this.attachment;
      this._abortController = new AbortController();

      this._showMessage(null);
      this._run.hidden = false;
      this._section.empty = false;
      this._section.open = true;
      document.l10n.setAttributes(this._runTitle, 'ai-insights-generating', {
        title: transformation.title
      });
      let pending = createPendingBubble(document, {
        stageLabel: await document.l10n.formatValue('ai-chat-generating')
      });
      this._runOutput.replaceChildren(pending);

      try {
        await Zotero.AI.Transformations.run(item, transformation, {
          attachment,
          replaceExisting: true,
          signal: this._abortController.signal,
          onToken: (delta) => {
            appendPendingStream(pending, delta);
            // Keep the newest text in view without stealing focus
            this._runOutput.scrollTop = this._runOutput.scrollHeight;
          }
        });
      }
      catch (e) {
        if (e.name !== 'AbortError' && !(e instanceof Zotero.HTTP.CancelledException)) {
          Zotero.logError(e);
          this._showMessage(e.message);
        }
      } finally
      {
        this._abortController = null;
        this._run.hidden = true;
        this._runOutput.replaceChildren();
        // The saved note arrives through notify(), but a cancelled or
        // failed run produces no notification and would otherwise leave
        // a stale count on the header
        this._forceRenderAll();
      }
    }

    _showMessage(message) {
      this._message.textContent = message || '';
      this._message.hidden = !message;
    }
  }

  /**
   * The first line of a note's body, for use as a one-line preview.
   *
   * Skips the heading, which is the transformation's title and is already
   * shown next to it.
   */
  function _firstBodyLine(note) {
    let text = note.getNote().
    replace(/<h1[^>]*>.*?<\/h1>/is, '').
    replace(/<[^>]+>/g, ' ').
    replace(/&nbsp;/g, ' ').
    replace(/\s+/g, ' ').
    trim();
    return text.length > 200 ? text.slice(0, 200) + '…' : text;
  }

  customElements.define("ai-insights-box", AIInsightsBox);
}
