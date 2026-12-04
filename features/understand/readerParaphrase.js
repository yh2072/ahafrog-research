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

    ***** END LICENSE BLOCK *****
*/

/**
 * Paraphrase a passage while reading, for use in one's own writing.
 *
 * Select text in the reader -> 改写 in the selection popup -> a panel shows
 * the original beside the AI rewrite, with the citation (paper, page) that
 * travels with it. Nothing goes anywhere until the user clicks: copy puts the
 * rewrite and its citation on the clipboard (rich and plain, so Word keeps
 * it), "insert into document" proposes it in a project document for the
 * user to accept, "add to note" appends quote + rewrite to the paper's paraphrase note.
 *
 * Like the translate action, this hangs off the reader's own extension point
 * (renderTextSelectionPopup) -- the reader ships prebuilt, so its source
 * cannot be changed. The panel itself lives in the chrome window, not in the
 * popup: the popup closes on the next click on the page, and a rewrite the
 * user is checking against the original should not vanish with it.
 *
 * Inserting into a document goes through Zotero.Office.insertAsRevision: the
 * rewrite and its citation arrive as a pending AI revision in the document's
 * review panel, and the text changes only when the user accepts it there.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.ReaderParaphrase = new function () {
  const HTML = 'http://www.w3.org/1999/xhtml';
  const NOTE_TAG = 'AI 改写';
  const PANEL_CLASS = 'af-paraphrase';
  // Long selections are cut rather than refused; the panel says so
  const MAX_CHARS = 4000;

  var _registered = false;

  /**
   * Attach to the reader. Idempotent.
   */
  this.init = function () {
    if (_registered || !Zotero.Reader?.registerEventListener) {
      return;
    }
    Zotero.Reader.registerEventListener('renderTextSelectionPopup', _onRenderPopup);
    _registered = true;
  };

  this.destroy = function () {
    if (_registered) {
      Zotero.Reader.unregisterEventListener('renderTextSelectionPopup', _onRenderPopup);
      _registered = false;
    }
  };

  function _t(id, args) {
    try {
      return Zotero.ftl.formatValueSync(id, args) || id;
    }
    catch {
      return id;
    }
  }

  function _onRenderPopup(event) {
    let { doc, append, params, reader } = event;
    let text = params?.annotation?.text;
    if (!text || !text.trim()) {
      return;
    }
    let row = doc.createElement('div');
    row.className = 'af-reader-actions';
    let button = doc.createElement('button');
    button.className = 'af-reader-action af-paraphrase-action';
    button.textContent = _t('reader-af-paraphrase');
    // The popup's params belong to the reader's window; a plain copy is
    // what outlives the popup
    let annotation = JSON.parse(JSON.stringify(params.annotation));
    button.addEventListener('click', () => {
      Zotero.AI.ReaderParaphrase.open({ reader, annotation }).
      catch((e) => Zotero.logError(e));
    });
    row.append(button);
    append(row);
  }

  /**
   * Ask the model for a paraphrase.
   *
   * @param {String} text
   * @param {Object} [options]
   * @param {Function} [options.onToken]
   * @param {AbortSignal} [options.signal]
   * @return {Promise<String>}
   */
  this.paraphrase = async function (text, { onToken, signal } = {}) {
    let passage = String(text).replace(/\s+/g, ' ').
    trim().
    slice(0, MAX_CHARS);
    let answer = await Zotero.AI.Provider.chat({
      messages: [
      { role: 'system', content: this.SYSTEM_PROMPT },
      { role: 'user', content: passage }],

      temperature: 0.4,
      maxTokens: 1500,
      onToken,
      signal
    });
    return _clean(answer);
  };

  this.SYSTEM_PROMPT = `You paraphrase passages from academic papers for a researcher who will use the paraphrase in their own writing and cite the source.

Rewrite the passage the user sends:
- Keep every claim, number, condition and hedge exactly as strong as in the original. Add nothing, drop nothing that matters.
- Change the wording and sentence structure substantially, so the result is not a near-copy of the original.
- Keep technical terms that have no real synonym.
- Write in the same language as the passage.
- Reply with the paraphrase only: no preamble, no quotation marks, no citation, no notes.`;

  function _clean(answer) {
    let text = Zotero.AI.Chat?.stripThinking ? Zotero.AI.Chat.stripThinking(answer) : String(answer || '');
    return text.trim().replace(/^["“”]+|["“”]+$/g, '').trim();
  }

  /**
   * The citation for a passage: what makes pasted text attributable.
   *
   * @param {Zotero.Item} attachment
   * @param {Object} annotation - the reader's selection ({ pageLabel, position, ... })
   * @return {Object} { inText, html, citationItem, storedAnnotation, reference, title }
   */
  this.citationFor = function (attachment, annotation = {}) {
    let parent = attachment?.parentID ? Zotero.Items.get(attachment.parentID) : null;
    let source = parent || attachment;
    let pageLabel = annotation.pageLabel || (
    Number.isInteger(annotation.position?.pageIndex) ? String(annotation.position.pageIndex + 1) : '');
    let title = source?.getDisplayTitle?.() || '';

    let itemData = source && source.isRegularItem() ? Zotero.Utilities.Item.itemToCSLJSON(source) : null;
    let inText = '';
    let html = '';
    let citationItem = null;
    if (itemData) {
      let uris = [Zotero.URI.getItemURI(source)];
      citationItem = { uris, locator: pageLabel || undefined };
      let formatted = Zotero.EditorInstanceUtilities.formatCitation({
        citationItems: [{ ...citationItem, itemData }],
        properties: {}
      });
      inText = _stripTags(formatted);
      html = `<span class="citation" data-citation="${encodeURIComponent(JSON.stringify({ citationItems: [citationItem], properties: {} }))}">${formatted}</span>`;
    } else
    {
      // A standalone PDF: no creators to cite, so name the file and page
      inText = '(' + [title && `“${title}”`, pageLabel && `p. ${pageLabel}`].filter(Boolean).join(', ') + ')';
      html = Zotero.Utilities.htmlSpecialChars(inText);
    }

    return {
      inText,
      html,
      citationItem,
      itemData,
      title,
      pageLabel,
      reference: _reference(source, itemData),
      storedAnnotation: attachment ?
      {
        attachmentURI: Zotero.URI.getItemURI(attachment),
        pageLabel,
        position: annotation.position,
        citationItem: citationItem || undefined
      } :
      null
    };
  };

  /**
   * One reference line, in the user's Quick Copy style when it formats, or
   * a plain "Authors (Year). Title." otherwise -- shown under the rewrite so
   * the user can see which paper the citation means.
   */
  function _reference(item, itemData) {
    if (!item) {
      return '';
    }
    try {
      let format = Zotero.QuickCopy.unserializeSetting(Zotero.Prefs.get('export.quickCopy.setting'));
      if (format.mode == 'bibliography' && Zotero.Styles.get(format.id)) {
        let out = Zotero.QuickCopy.getContentFromItems([item], format);
        let text = String(out?.text || '').trim();
        if (text) {
          return text;
        }
      }
    }
    catch (e) {
      Zotero.debug('AI.ReaderParaphrase: reference formatting fell back: ' + e);
    }
    let authors = (itemData?.author || []).
    map((a) => a.family || a.literal).filter(Boolean);
    let who = authors.length > 2 ? authors[0] + ' et al.' : authors.join(' & ');
    let year = itemData?.issued?.['date-parts']?.[0]?.[0];
    let title = item.getDisplayTitle();
    return [who && (year ? `${who} (${year}).` : who + '.'), title && title + '.'].
    filter(Boolean).join(' ');
  }

  function _stripTags(html) {
    let doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
    return doc.body.textContent;
  }

  /**
   * The citation as a document citation: the parent item's key, so the
   * document's bibliography and "locate" follow it like any other.
   *
   * @return {Object|null} { text, itemKeys?, libraryID? }
   */
  this.officeCitation = function (attachment, citation) {
    if (!citation?.inText) {
      return null;
    }
    let parent = attachment?.parentID ? Zotero.Items.get(attachment.parentID) : null;
    if (parent?.isRegularItem()) {
      return { text: citation.inText, itemKeys: [parent.key], libraryID: parent.libraryID };
    }
    return { text: citation.inText };
  };

  /**
   * What goes on the clipboard: the rewrite with its in-text citation.
   *
   * @return {{ text: String, html: String }}
   */
  this.clipboardContent = function (rewrite, citation) {
    let body = String(rewrite || '').trim();
    let text = citation?.inText ? `${body} ${citation.inText}` : body;
    let html = `<p>${Zotero.Utilities.htmlSpecialChars(body)}` + (
    citation?.inText ? ` ${Zotero.Utilities.htmlSpecialChars(citation.inText)}` : '') +
    '</p>';
    return { text, html };
  };

  /**
   * Rich + plain text on the system clipboard, so Word takes the formatting
   * and plain-text targets still get the citation.
   */
  this.copyToClipboard = function ({ text, html }) {
    let transferable = Cc['@mozilla.org/widget/transferable;1'].createInstance(Ci.nsITransferable);
    transferable.init(null);
    for (let [flavor, data] of [['text/html', html], ['text/plain', text]]) {
      if (!data) {
        continue;
      }
      let str = Cc['@mozilla.org/supports-string;1'].createInstance(Ci.nsISupportsString);
      str.data = data;
      transferable.addDataFlavor(flavor);
      transferable.setTransferData(flavor, str);
    }
    Services.clipboard.setData(transferable, null, Services.clipboard.kGlobalClipboard);
  };

  /**
   * Append quote + rewrite to the paper's paraphrase note (a child note
   * tagged "AI 改写"), creating it on first use. The quote keeps the
   * selection, so it clicks back to the page like an annotation would.
   *
   * @return {Promise<Zotero.Item>}
   */
  this.saveToNote = async function (attachment, { original, rewrite, annotation }) {
    let citation = this.citationFor(attachment, annotation);
    let parent = attachment.parentID ? Zotero.Items.get(attachment.parentID) : null;
    let note = null;
    if (parent) {
      note = Zotero.Items.get(parent.getNotes()).
      find((n) => n.hasTag(NOTE_TAG)) || null;
    }
    let existing = note ? note.getNote() : '';
    if (!note) {
      note = new Zotero.Item('note');
      note.libraryID = attachment.libraryID;
      if (parent) {
        note.parentID = parent.id;
      }
    }

    let esc = Zotero.Utilities.htmlSpecialChars;
    let stored = encodeURIComponent(JSON.stringify(citation.storedAnnotation || {}));
    let block = `<blockquote><p><span class="highlight" data-annotation="${stored}">“${esc(String(original).trim())}”</span> ${citation.html}</p></blockquote>` +
    `<p>${esc(String(rewrite).trim())} ${citation.html}</p>`;

    // The citation index the note editor reads lives on the wrapper div;
    // an existing note's index is merged, not replaced
    let wrapper = existing.match(/^\s*<div([^>]*)>([\s\S]*)<\/div>\s*$/);
    let inner = wrapper ? wrapper[2] : existing;
    let items = [];
    let attr = wrapper && wrapper[1].match(/data-citation-items="([^"]*)"/);
    if (attr) {
      try {
        items = JSON.parse(decodeURIComponent(attr[1]));
      }
      catch {
        items = [];
      }
    }
    if (citation.citationItem && citation.itemData &&
    !items.some((i) => i.uris?.some((u) => citation.citationItem.uris.includes(u)))) {
      items.push({ uris: citation.citationItem.uris, itemData: citation.itemData });
    }
    if (!inner.trim()) {
      inner = `<h1>${esc(_t('reader-af-paraphrase-note-title'))}: ${esc(citation.title)}</h1>`;
    }
    let itemsAttr = items.length ?
    ` data-citation-items="${encodeURIComponent(JSON.stringify(items))}"` :
    '';
    note.setNote(`<div data-schema-version="9"${itemsAttr}>${inner}${block}</div>`);
    note.addTag(NOTE_TAG, 1);
    await note.saveTx({ notifierData: { autoSyncDelay: Zotero.Notes.AUTO_SYNC_DELAY } });
    return note;
  };

  /**
   * The project a paper belongs to, for "insert into document": the current
   * project if the paper is in it, else the first project among the paper's
   * collections, else the current project anyway.
   */
  this.projectFor = function (attachment, win) {
    if (!Zotero.Projects) {
      return null;
    }
    let item = attachment?.parentID ? Zotero.Items.get(attachment.parentID) : attachment;
    let projects = [];
    for (let id of item?.getCollections?.() || []) {
      let project = Zotero.Projects.projectFor(Zotero.Collections.get(id));
      if (project && !projects.includes(project)) {
        projects.push(project);
      }
    }
    let current = Zotero.Projects.getCurrent?.();
    if (current && projects.includes(current)) {
      return current;
    }
    return projects[0] || Zotero.Projects.contextFor?.(win) || null;
  };

  // -- The panel ----------------------------------------------------------

  /**
   * Open the panel for a selection and start the rewrite.
   *
   * @param {Object} options
   * @param {Object} options.reader - the ReaderInstance
   * @param {Object} options.annotation - the selection ({ text, pageLabel, position })
   * @return {Promise<Object>} the panel controller (for tests)
   */
  this.open = async function ({ reader, annotation }) {
    let win = reader?._window || Zotero.getMainWindow();
    let attachment = Zotero.Items.get(reader.itemID);
    let original = String(annotation.text || '').trim();
    let panel = new Panel(win, { attachment, annotation, original });
    panel.render();
    await panel.run();
    return panel;
  };

  /**
   * The panel currently open in a window, if any.
   */
  this.panelIn = function (win) {
    return win?.document?.querySelector('.' + PANEL_CLASS)?._afPanel || null;
  };

  function Panel(win, { attachment, annotation, original }) {
    this.win = win;
    this.doc = win.document;
    this.attachment = attachment;
    this.annotation = annotation;
    this.original = original;
    this.citation = Zotero.AI.ReaderParaphrase.citationFor(attachment, annotation);
    this._abort = null;
  }

  Panel.prototype._el = function (tag, className, text) {
    let node = this.doc.createElementNS(HTML, tag);
    if (className) {
      node.className = className;
    }
    if (text) {
      node.textContent = text;
    }
    return node;
  };

  Panel.prototype._button = function (className, label, onClick) {
    let button = this._el('button', 'af-paraphrase-btn ' + className, label);
    button.type = 'button';
    button.addEventListener('click', () => {
      Promise.resolve(onClick()).catch((e) => {
        Zotero.logError(e);
        this.setStatus(String(e.message || e), true);
      });
    });
    return button;
  };

  Panel.prototype.render = function () {
    // One panel per window: a new selection replaces the old one
    Zotero.AI.ReaderParaphrase.panelIn(this.win)?.close();

    let root = this._el('div', PANEL_CLASS);
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', _t('reader-af-paraphrase-title'));
    root._afPanel = this;
    this.root = root;

    let head = this._el('div', 'af-paraphrase-head');
    head.append(this._el('span', 'af-paraphrase-kicker', _t('reader-af-paraphrase-title')));
    let cite = this._el('span', 'af-paraphrase-cite', this.citation.inText);
    cite.title = this.citation.reference;
    head.append(cite);
    let close = this._button('af-paraphrase-close', '×', () => this.close());
    close.setAttribute('aria-label', _t('reader-af-paraphrase-close'));
    close.title = _t('reader-af-paraphrase-close');
    head.append(close);
    root.append(head);

    let columns = this._el('div', 'af-paraphrase-columns');
    let left = this._el('section', 'af-paraphrase-col af-paraphrase-original');
    left.append(this._el('div', 'af-paraphrase-label', _t('reader-af-paraphrase-original')));
    let originalText = this._el('div', 'af-paraphrase-text', this.original);
    left.append(originalText);
    if (this.original.length > MAX_CHARS) {
      left.append(this._el('div', 'af-paraphrase-hint', _t('reader-af-paraphrase-truncated')));
    }

    let right = this._el('section', 'af-paraphrase-col af-paraphrase-rewrite');
    right.append(this._el('div', 'af-paraphrase-label', _t('reader-af-paraphrase-rewrite')));
    this.pending = this._el('div', 'af-paraphrase-pending');
    if (Zotero.AF?.Mascot) {
      this.pending.append(Zotero.AF.Mascot.create(this.doc, 'aha'));
    }
    this.pending.append(this._el('span', null, _t('reader-af-paraphrase-working')));
    right.append(this.pending);
    // Editable: the user may tighten a word before it goes anywhere
    this.output = this._el('textarea', 'af-paraphrase-output');
    this.output.hidden = true;
    this.output.setAttribute('aria-label', _t('reader-af-paraphrase-rewrite'));
    right.append(this.output);
    columns.append(left, right);
    root.append(columns);

    root.append(this._el('div', 'af-paraphrase-reference', this.citation.reference));

    this.status = this._el('div', 'af-paraphrase-status', _t('reader-af-paraphrase-review'));
    this.status.setAttribute('role', 'status');
    root.append(this.status);

    let actions = this._el('div', 'af-paraphrase-actions');
    this.copyButton = this._button('af-paraphrase-copy is-primary', _t('reader-af-paraphrase-copy'), () => this.copy());
    this.insertButton = this._button('af-paraphrase-insert', _t('reader-af-paraphrase-insert'), () => this.chooseDocument());
    this.noteButton = this._button('af-paraphrase-note', _t('reader-af-paraphrase-note'), () => this.addToNote());
    this.retryButton = this._button('af-paraphrase-retry', _t('reader-af-paraphrase-retry'), () => this.run());
    actions.append(this.copyButton, this.insertButton, this.noteButton, this.retryButton);
    root.append(actions);

    this.chooser = this._el('div', 'af-paraphrase-chooser');
    this.chooser.hidden = true;
    root.append(this.chooser);

    root.addEventListener('keydown', (event) => {
      if (event.key == 'Escape') {
        event.preventDefault();
        this.close();
      }
    });

    this.doc.documentElement.append(root);
    // The top layer, so it floats over the reader iframe and the tab strip
    root.setAttribute('popover', 'manual');
    try {
      root.showPopover();
    }
    catch {

      // Without popover support it is still position: fixed
    }this._setBusy(true);
  };

  Panel.prototype._setBusy = function (busy) {
    this.busy = busy;
    for (let button of [this.copyButton, this.insertButton, this.noteButton, this.retryButton]) {
      button.disabled = busy;
    }
    this.pending.hidden = !busy;
    this.output.hidden = busy && !this.output.value;
  };

  Panel.prototype.setStatus = function (text, isError = false) {
    this.status.textContent = text;
    this.status.classList.toggle('is-error', isError);
  };

  Panel.prototype.run = async function () {
    this._abort?.abort();
    let abort = new AbortController();
    this._abort = abort;
    this.output.value = '';
    this.chooser.hidden = true;
    this._setBusy(true);
    this.setStatus(_t('reader-af-paraphrase-review'));
    try {
      let streamed = '';
      let text = await Zotero.AI.ReaderParaphrase.paraphrase(this.original, {
        signal: abort.signal,
        onToken: (delta) => {
          if (abort.signal.aborted) {
            return;
          }
          streamed += delta;
          this.pending.hidden = true;
          this.output.hidden = false;
          this.output.value = streamed;
        }
      });
      if (abort.signal.aborted) {
        return;
      }
      this.output.value = text;
      this._setBusy(false);
      this.output.hidden = false;
    }
    catch (e) {
      if (abort.signal.aborted) {
        return;
      }
      Zotero.logError(e);
      this._setBusy(false);
      this.copyButton.disabled = this.insertButton.disabled = this.noteButton.disabled = true;
      this.setStatus(_t('reader-af-paraphrase-error', { message: String(e.message || e) }), true);
      this._frog('sad', _t('reader-af-paraphrase-error', { message: String(e.message || e) }));
    }
  };

  // A small feeling in the corner: never blocking, and never the only
  // place the outcome is said (the status line says it too)
  Panel.prototype._frog = function (mood, message, duration = 3200) {
    try {
      Zotero.AF?.Mascot?.toast(this.win, { mood, message, duration });
    }
    catch (e) {
      Zotero.debug('AI.ReaderParaphrase: no toast: ' + e);
    }
  };

  Panel.prototype.rewrite = function () {
    return this.output.value.trim();
  };

  Panel.prototype.copy = function () {
    let rewrite = this.rewrite();
    if (!rewrite) {
      return false;
    }
    Zotero.AI.ReaderParaphrase.copyToClipboard(
      Zotero.AI.ReaderParaphrase.clipboardContent(rewrite, this.citation));
    this.setStatus(_t('reader-af-paraphrase-copied'));
    this._frog('happy', _t('reader-af-paraphrase-copied'));
    return true;
  };

  /**
   * List the project's documents to insert into. Nothing is proposed or
   * opened until one is picked.
   */
  Panel.prototype.chooseDocument = async function () {
    if (!this.chooser.hidden) {
      this.chooser.hidden = true;
      return;
    }
    this.chooser.replaceChildren();
    let project = Zotero.AI.ReaderParaphrase.projectFor(this.attachment, this.win);
    if (!project || !Zotero.Office) {
      // Still useful: the clipboard is where any document takes it from
      this.copy();
      this.setStatus(_t('reader-af-paraphrase-no-project'));
      return;
    }
    let docs = (await Zotero.Office.list(project)).filter((d) => d.kind == 'doc');
    this.chooser.append(this._el('div', 'af-paraphrase-label',
    _t('proposal-insert-pick-doc', { project: project.name })));
    let list = this._el('div', 'af-paraphrase-doclist');
    for (let entry of docs.slice(0, 8)) {
      list.append(this._button('af-paraphrase-doc', entry.title,
      () => this.insertInto({ project, file: entry.path })));
    }
    list.append(this._button('af-paraphrase-doc af-paraphrase-new-doc', '+ ' + _t('reader-af-paraphrase-new-doc'),
    () => this.insertInto({ project, create: true })));
    this.chooser.append(list);
    this.chooser.hidden = false;
  };

  Panel.prototype.insertInto = async function ({ project, file, create }) {
    let rewrite = this.rewrite();
    if (!rewrite) {
      return null;
    }
    this.chooser.hidden = true;
    let instance = null;
    if (create) {
      instance = await Zotero.Office.create(project, 'doc', _t('reader-af-paraphrase-doc-title'), this.win);
    }
    let revision = await Zotero.Office.insertAsRevision({
      file: instance ? undefined : file,
      instance: instance || undefined,
      collection: project,
      text: rewrite,
      citation: Zotero.AI.ReaderParaphrase.officeCitation(this.attachment, this.citation),
      where: 'cursor',
      kind: 'paraphrase',
      window: this.win
    });
    let message = _t('proposal-insert-proposed');
    this.setStatus(message);
    this._frog('happy', message, 4000);
    return revision;
  };

  Panel.prototype.addToNote = async function () {
    let rewrite = this.rewrite();
    if (!rewrite) {
      return null;
    }
    this.noteButton.disabled = true;
    try {
      let note = await Zotero.AI.ReaderParaphrase.saveToNote(this.attachment, {
        original: this.original,
        rewrite,
        annotation: this.annotation
      });
      this.setStatus(_t('reader-af-paraphrase-noted'));
      this._frog('happy', _t('reader-af-paraphrase-noted'));
      return note;
    } finally
    {
      this.noteButton.disabled = false;
    }
  };

  Panel.prototype.close = function () {
    this._abort?.abort();
    try {
      this.root.hidePopover?.();
    }
    catch {

      // Not shown as a popover
    }this.root.remove();
  };
}();
