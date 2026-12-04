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
 * Translate a selected passage inside the reader, where it sits.
 *
 * This hangs off the reader's own extension point (the `renderTextSelectionPopup`
 * custom event) rather than editing the reader's source. The reader ships as a
 * prebuilt bundle here -- its build step says as much and falls back to the
 * prebuilt output -- so source edits to it are silently discarded. Going
 * through the documented extension point is not a workaround; it is the only
 * path that actually reaches the running UI.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.ReaderTranslate = new function () {
  var _registered = false;

  // The popup and the toolbar are built inside reader.html, which loads the
  // reader bundle's own stylesheet and nothing of ours -- so rules in
  // platform/scss/ never reach them. They travel with the code instead.
  const STYLE_ID = 'ai-translate-popup-style';
  const STYLE = `
		.ai-translate {
			display: flex;
			flex-direction: column;
			gap: 4px;
			max-width: 320px;
		}
		.ai-translate-passage {
			max-height: 240px;
			overflow-y: auto;
			padding: 8px 10px;
			border-radius: 8px;
			background: var(--af-surface-sunken, rgba(0, 0, 0, .04));
			font-size: 13px;
			line-height: 1.55;
			user-select: text;
		}
		.ai-translate-passage[hidden] { display: none; }
		.ai-translate-note {
			font-size: 11px;
			opacity: .75;
		}
		.ai-translate-note[hidden] { display: none; }
		.ai-translate-note.is-error { color: #c0392b; opacity: 1; }
	`;

  function _injectStyle(doc) {
    if (doc.getElementById(STYLE_ID)) {
      return;
    }
    let style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLE;
    (doc.head || doc.documentElement).append(style);
  }

  // Fluent is async and the popup renders synchronously, so the labels are
  // fetched once up front. New strings go in .ftl, not .properties.
  var _strings = null;

  async function _loadStrings() {
    if (_strings) {
      return _strings;
    }
    let l10n = Zotero.getMainWindow()?.document?.l10n;
    let want = [
    'ai-translate',
    'ai-translating',
    'ai-translation-truncated',
    'ai-translate-in-place',
    'ai-translate-in-place-off',
    'ai-translation-save-note',
    'ai-translation-saved-note'];

    let fallback = { 'ai-translate': 'Translate', 'ai-translating': 'Translating…',
      'ai-translation-truncated': 'Only the first part was translated.',
      'ai-translate-in-place': 'Translate in place',
      'ai-translate-in-place-off': 'Show original',
      'ai-translation-save-note': 'Save to note',
      'ai-translation-saved-note': 'Saved to note' };
    if (!l10n) {
      return _strings = fallback;
    }
    try {
      let values = await Promise.all(want.map((id) => l10n.formatValue(id)));
      _strings = {};
      want.forEach((id, i) => {
        _strings[id] = values[i] || fallback[id];
      });
    }
    catch (e) {
      Zotero.debug('AI.ReaderTranslate: label lookup failed: ' + e);
      _strings = fallback;
    }
    return _strings;
  }

  /**
   * Attach to the reader. Idempotent.
   */
  this.init = function () {
    if (_registered || !Zotero.Reader?.registerEventListener) {
      return;
    }
    Zotero.Reader.registerEventListener('renderTextSelectionPopup', _onRenderPopup);
    Zotero.Reader.registerEventListener('renderToolbar', _onRenderToolbar);
    _registered = true;
    _loadStrings();
  };

  this.destroy = function () {
    if (_registered) {
      Zotero.Reader.unregisterEventListener('renderTextSelectionPopup', _onRenderPopup);
      Zotero.Reader.unregisterEventListener('renderToolbar', _onRenderToolbar);
      _registered = false;
    }
  };

  // In-place translation (drawing the translation over the PDF) is retired in
  // favour of translating inside the reader's Reading Mode (see
  // readerReadingMode.js). The code stays behind this pref until that has
  // shipped a release; after that, readerTranslateOverlay.js and the branch
  // below can go.
  const IN_PLACE_PREF = 'ai.reader.inPlaceTranslation';

  this.isInPlaceEnabled = function () {
    return !!Zotero.Prefs.get(IN_PLACE_PREF);
  };

  /**
   * Rendered once per reader, which makes it the place to start watching
   * for Reading Mode -- and, only with the pref on, to add the retired
   * in-place translation.
   */
  function _onRenderToolbar(event) {
    let { doc, reader } = event;
    _injectStyle(doc);
    if (reader?._iframeWindow) {
      Zotero.AI.ReadingMode?.watch(reader);
    }
    if (!Zotero.AI.ReaderTranslate.isInPlaceEnabled()) {
      return;
    }
    _onRenderInPlace(event);
  }

  /**
   * In-place translation, from the reader's toolbar (retired; see
   * IN_PLACE_PREF).
   *
   * A toggle rather than a one-way action: the reader who turns it on is
   * going to want the original back, and hunting for a second control to get
   * it is the kind of thing that makes people not turn it on in the first
   * place.
   */
  function _onRenderInPlace(event) {
    let { doc, append, reader } = event;
    let button = doc.createElement('button');
    button.className = 'toolbar-button ai-translate-doc-button';
    let label = () => {
      let on = Zotero.AI.ReaderTranslateOverlay.isOn(reader);
      button.textContent = (_strings || {})[on ? 'ai-translate-in-place-off' : 'ai-translate-in-place'] || (
      on ? 'Show original' : 'Translate in place');
    };
    label();
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await Zotero.AI.ReaderTranslateOverlay.toggle(reader);
      }
      catch (e) {
        Zotero.logError(e);
      } finally
      {
        button.disabled = false;
        label();
      }
    });
    append(button);

    // Only does anything once there is a translation to keep -- but it is
    // present from the start, because a control that appears halfway
    // through is a control nobody finds
    let save = doc.createElement('button');
    save.className = 'toolbar-button ai-translate-save-button';
    save.textContent = (_strings || {})['ai-translation-save-note'] || 'Save to note';
    save.addEventListener('click', async () => {
      let translation = Zotero.AI.ReaderTranslateOverlay.current(reader);
      if (!translation) {
        return;
      }
      save.disabled = true;
      try {
        let attachment = Zotero.Items.get(reader.itemID);
        await Zotero.AI.TranslationNote.saveDocument(attachment, translation);
        save.textContent = (_strings || {})['ai-translation-saved-note'] || 'Saved to note';
      }
      catch (e) {
        Zotero.logError(e);
        save.disabled = false;
      }
    });
    append(save);
  }

  function _onRenderPopup(event) {
    let { doc, append, params } = event;
    let text = params?.annotation?.text;
    if (!text || !text.trim()) {
      return;
    }
    _injectStyle(doc);

    let container = doc.createElement('div');
    container.className = 'ai-translate';

    // Where the translation goes. Empty and hidden until there is one: the
    // original is already highlighted on the page, so repeating it here
    // only pushed the actions apart
    let passage = doc.createElement('div');
    passage.className = 'ai-translate-passage';
    passage.hidden = true;
    container.append(passage);

    let button = doc.createElement('button');
    button.className = 'ai-translate-button';
    button.textContent = (_strings || {})['ai-translate'] || 'Translate';
    container.append(button);

    // Appears once there is something worth keeping
    let save = doc.createElement('button');
    save.className = 'ai-translate-save-button';
    save.textContent = (_strings || {})['ai-translation-save-note'] || 'Save to note';
    save.hidden = true;
    container.append(save);

    save.addEventListener('click', async () => {
      save.disabled = true;
      try {
        let attachment = Zotero.Items.get(event.reader.itemID);
        await Zotero.AI.TranslationNote.savePassage(attachment, {
          source: passage.dataset.source,
          text: passage.dataset.translation,
          annotation: params.annotation
        });
        save.textContent = (_strings || {})['ai-translation-saved-note'] || 'Saved to note';
      }
      catch (e) {
        Zotero.logError(e);
        save.disabled = false;
      }
    });

    let note = doc.createElement('div');
    note.className = 'ai-translate-note';
    note.hidden = true;
    container.append(note);

    let busy = false;
    let showingSource = false;
    button.addEventListener('click', async () => {
      if (busy) {
        return;
      }
      if (passage.dataset.translation) {
        // Already translated: the button is now the way back and forth
        showingSource = !showingSource;
        passage.textContent = showingSource ?
        passage.dataset.source :
        passage.dataset.translation;
        button.textContent = (_strings || {})[showingSource ? 'ai-translate' : 'ai-translate-in-place-off'] || (
        showingSource ? 'Translate' : 'Show original');
        return;
      }

      busy = true;
      button.disabled = true;
      button.textContent = (_strings || {})['ai-translating'] || 'Translating…';
      try {
        let result = await Zotero.AI.Translate.translate(text);
        passage.dataset.source = text;
        passage.dataset.translation = result.text;
        passage.textContent = result.text;
        passage.hidden = false;
        button.textContent = (_strings || {})['ai-translate-in-place-off'] || 'Show original';
        save.hidden = false;
        if (result.truncated) {
          note.hidden = false;
          note.textContent = (_strings || {})['ai-translation-truncated'] || '';
        }
      }
      catch (e) {
        // A dead button is indistinguishable from a broken feature;
        // say what went wrong in the popup itself
        note.hidden = false;
        note.classList.add('is-error');
        note.textContent = String(e.message || e);
        button.textContent = (_strings || {})['ai-translate'] || 'Translate';
        Zotero.logError(e);
      } finally
      {
        busy = false;
        button.disabled = false;
      }
    });

    append(container);
  }
}();
