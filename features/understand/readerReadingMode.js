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

/**
 * Translation, Markdown and the paper's own outline, inside the reader's
 * Reading Mode.
 *
 * Reading Mode already reflows a PDF: it renders the same structured-document
 * pack (Zotero.SDT) that Zotero.AI.Reflow reads, one column, in the pack's
 * reading order, with equations, tables and figures as crops of the page. So
 * there is no second reflowed view; this adds to that one what it lacks:
 *
 * - translation into the interface language, shown instead of the source or
 *   paragraph by paragraph under it, cached with the reflow;
 * - the document as Markdown, to copy or keep as a note;
 * - the outline from the PDF's own bookmarks, entry for entry (Reading Mode
 *   otherwise shows the pack's inferred outline, which can be empty or differ);
 * - heading levels (Reading Mode renders every heading as one size);
 * - each numbered figure after the paragraph that first mentions it, rather
 *   than wherever the layout happened to put it.
 *
 * The reader ships prebuilt, and Reading Mode is drawn by it in an iframe of
 * its own, so this works on that iframe's DOM: it finds the document by its
 * #sdt-content article and the blocks by their #sdt-<index> ids, which are
 * the pack's own content indexes -- the same ones Zotero.PDFStructure keeps
 * on each block as `refs`. Nothing here is done to the reader's state other
 * than the outline, which the reader itself saves and restores around
 * Reading Mode.
 *
 * The controls are a slim bar at the top of the Reading Mode page rather than
 * a group in the appearance popup: that popup is a React component that
 * rebuilds itself and would drop anything put into it, and it is for type
 * settings -- translating and exporting are things to do, not settings.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.ReadingMode = new function () {
  const STYLE_ID = 'af-rm-style';
  const BAR_ID = 'af-rm-bar';
  const MODE_PREF = 'ai.reader.readingModeTranslation';
  const MODES = ['source', 'translation', 'bilingual'];
  this.MODES = MODES;

  // Reading Mode's own page loads the reader's stylesheet and nothing of
  // ours, so this travels with the code. Colours come from the variables
  // Reading Mode sets for its theme, so light, dark and sepia all follow.
  const STYLE = `
		body > #${BAR_ID} {
			zoom: 1;
			position: sticky;
			top: 0;
			z-index: 2;
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 6px;
			margin: 0 auto 12px;
			padding: 6px 0;
			background: var(--background-color, Canvas);
			border-bottom: 1px solid color-mix(in srgb, var(--text-color, CanvasText) 12%, transparent);
			font: 12px/1.4 system-ui, -apple-system, sans-serif;
			letter-spacing: normal;
			word-spacing: normal;
		}
		#${BAR_ID} button {
			appearance: none;
			margin: 0;
			padding: 3px 9px;
			border: 1px solid color-mix(in srgb, var(--text-color, CanvasText) 22%, transparent);
			border-radius: 5px;
			background: transparent;
			color: inherit;
			font: inherit;
			white-space: nowrap;
			cursor: pointer;
		}
		#${BAR_ID} button:hover:not(:disabled) {
			background: color-mix(in srgb, var(--text-color, CanvasText) 8%, transparent);
		}
		#${BAR_ID} button:focus-visible {
			outline: 2px solid color-mix(in srgb, var(--text-color, CanvasText) 50%, transparent);
			outline-offset: 1px;
		}
		#${BAR_ID} button:disabled {
			opacity: .5;
			cursor: default;
		}
		#${BAR_ID} .af-rm-modes {
			display: inline-flex;
		}
		#${BAR_ID} .af-rm-modes button {
			border-radius: 0;
			margin-inline-start: -1px;
		}
		#${BAR_ID} .af-rm-modes button:first-child {
			border-start-start-radius: 5px;
			border-end-start-radius: 5px;
			margin-inline-start: 0;
		}
		#${BAR_ID} .af-rm-modes button:last-child {
			border-start-end-radius: 5px;
			border-end-end-radius: 5px;
		}
		#${BAR_ID} .af-rm-modes button[aria-checked="true"] {
			position: relative;
			background: color-mix(in srgb, var(--text-color, CanvasText) 14%, transparent);
			font-weight: 600;
		}
		#${BAR_ID} .af-rm-status {
			opacity: .7;
		}
		#${BAR_ID} .af-rm-spacer {
			flex: 1;
		}
		#${BAR_ID} button.af-rm-quiet {
			border-color: transparent;
			opacity: .6;
		}
		#${BAR_ID} button.af-rm-quiet:hover {
			opacity: 1;
		}

		#sdt-content h2[data-af-level="2"] { font-size: 1.2em; }
		#sdt-content h2[data-af-level="3"],
		#sdt-content h2[data-af-level="4"],
		#sdt-content h2[data-af-level="5"],
		#sdt-content h2[data-af-level="6"] { font-size: 1.05em; }

		.af-rm-translation {
			display: none;
			white-space: pre-wrap;
		}
		.af-rm-translation.is-heading {
			font-weight: bold;
			font-size: 1.3em;
			margin-block: .8em .4em;
		}
		.af-rm-translation.is-error {
			opacity: .6;
			font-style: italic;
		}
		#sdt-content.af-rm-translation-mode .af-rm-translation,
		#sdt-content.af-rm-bilingual-mode .af-rm-translation {
			display: block;
		}
		/* Collapsed, not removed: an outline entry or a search still lands on
		   the source block, and the translation sits right under it */
		#sdt-content.af-rm-translation-mode [data-af-translated] {
			height: 0;
			margin: 0;
			padding: 0;
			overflow: hidden;
			border: 0;
		}
		#sdt-content.af-rm-bilingual-mode .af-rm-translation {
			margin-block: -.4em 1em;
			padding-inline-start: .8em;
			border-inline-start: 2px solid color-mix(in srgb, var(--text-color, CanvasText) 25%, transparent);
		}
		#sdt-content.af-rm-bilingual-mode [data-af-translated] {
			opacity: .75;
		}
	`;

  // Fluent is async and the bar is built in a document that has no l10n of
  // its own, so labels are looked up from the main window once
  const LABELS = {
    'ai-reflow-mode-source': 'Original',
    'ai-reflow-mode-translation': 'Translation',
    'ai-reflow-mode-bilingual': 'Side by side',
    'ai-reflow-translate': 'Translate',
    'ai-reflow-copy-markdown': 'Copy Markdown',
    'ai-reflow-copied': 'Markdown copied',
    'ai-translation-save-note': 'Save to note',
    'ai-translation-saved-note': 'Saved to note',
    'ai-reflow-rebuild': 'Reconvert',
    'ai-reflow-converting': 'Converting…',
    'ai-reflow-toolbar': 'Translation and export'
  };
  var _labels = null;

  async function _loadLabels() {
    if (_labels) {
      return _labels;
    }
    let l10n = Zotero.getMainWindow()?.document?.l10n;
    let ids = Object.keys(LABELS);
    let values = [];
    try {
      values = l10n ? await Promise.all(ids.map((id) => l10n.formatValue(id))) : [];
    }
    catch (e) {
      Zotero.debug('AI.ReadingMode: label lookup failed: ' + e, 2);
    }
    _labels = {};
    ids.forEach((id, i) => {
      _labels[id] = values[i] || LABELS[id];
    });
    return _labels;
  }

  async function _progressLabel(done, total) {
    let l10n = Zotero.getMainWindow()?.document?.l10n;
    try {
      return l10n && (await l10n.formatValue('ai-translation-progress', { done, total })) ||
      `${done}/${total}`;
    }
    catch (e) {
      Zotero.debug('AI.ReadingMode: progress label failed: ' + e, 3);
      return `${done}/${total}`;
    }
  }

  // sdtDoc -> state
  var _states = new WeakMap();

  // -- Finding Reading Mode --------------------------------------------------

  /**
   * Watch a reader for Reading Mode being switched on. Idempotent.
   *
   * Reading Mode is a new iframe each time it is switched on, so the reader
   * document is watched for iframes rather than checked once.
   */
  this.watch = function (reader) {
    let readerDoc = reader?._iframeWindow?.document;
    if (!readerDoc || readerDoc.__afReadingModeWatched) {
      return;
    }
    readerDoc.__afReadingModeWatched = true;
    let check = () => {
      for (let sdtDoc of this.documentsFor(reader)) {
        if (!_states.has(sdtDoc)) {
          this.enhance(reader, sdtDoc).catch((e) => Zotero.logError(e));
        }
      }
    };
    let win = readerDoc.defaultView;
    let pending = null;
    let observer = new win.MutationObserver(() => {
      // The page is filled a moment after its iframe appears; look again
      // shortly rather than on every mutation of a busy document
      if (pending) {
        return;
      }
      pending = win.setTimeout(() => {
        pending = null;
        check();
      }, 300);
    });
    observer.observe(readerDoc.documentElement, { childList: true, subtree: true });
    // Reading Mode's article is appended after the iframe has loaded, which
    // a mutation in the reader document does not announce: poll briefly
    // after each iframe load as well
    readerDoc.addEventListener('load', (event) => {
      if (event.target?.localName !== 'iframe') {
        return;
      }
      let tries = 0;
      let again = () => {
        check();
        if (++tries < 10 && !this.documentsFor(reader).every((d) => _states.has(d))) {
          win.setTimeout(again, 300);
        }
      };
      win.setTimeout(again, 100);
    }, true);
    check();
  };

  /**
   * Reading Mode documents currently open in a reader (one per split).
   */
  this.documentsFor = function (reader) {
    let readerDoc = reader?._iframeWindow?.document;
    if (!readerDoc) {
      return [];
    }
    let out = [];
    for (let frame of readerDoc.querySelectorAll('iframe')) {
      try {
        let doc = frame.contentDocument;
        if (doc?.getElementById('sdt-content')) {
          out.push(doc);
        }
      }
      catch (e) {
        Zotero.debug('AI.ReadingMode: unreadable frame: ' + e, 3);
      }
    }
    return out;
  };

  this.stateFor = function (sdtDoc) {
    return _states.get(sdtDoc) || null;
  };

  function _pdfDocument(reader) {
    try {
      let viewerDoc = Zotero.AI.ReaderPageGeometry.getViewerDocument(reader);
      return viewerDoc?.defaultView?.wrappedJSObject?.PDFViewerApplication?.pdfDocument || null;
    }
    catch (e) {
      Zotero.debug('AI.ReadingMode: no pdf.js document: ' + e, 3);
      return null;
    }
  }

  // -- Enhancing a Reading Mode page -----------------------------------------

  /**
   * Add the bar, the outline, heading levels, figure placement and any saved
   * translation to one Reading Mode page.
   *
   * @return {Promise<Object|null>} the page's state
   */
  this.enhance = async function (reader, sdtDoc) {
    if (_states.has(sdtDoc)) {
      return _states.get(sdtDoc);
    }
    let attachment = Zotero.Items.get(reader.itemID);
    if (!attachment) {
      return null;
    }
    let state = {
      reader,
      attachment,
      sdtDoc,
      doc: null,
      translations: new Map(),
      mode: MODES.includes(Zotero.Prefs.get(MODE_PREF)) ? Zotero.Prefs.get(MODE_PREF) : 'source',
      busy: false
    };
    _states.set(sdtDoc, state);
    _injectStyle(sdtDoc);
    let labels = await _loadLabels();
    _buildBar(state, labels);
    _setStatus(state, labels['ai-reflow-converting']);

    try {
      state.doc = await Zotero.AI.Reflow.get(attachment, { pdfDocument: _pdfDocument(reader) });
    }
    catch (e) {
      Zotero.logError(e);
      _setStatus(state, String(e.message || e));
      return state;
    }
    _apply(state);
    _setStatus(state, '');
    return state;
  };

  function _apply(state) {
    let { sdtDoc, doc } = state;
    _levelHeadings(sdtDoc, doc);
    _placeFigures(sdtDoc);
    _applyOutline(state);
    state.translations = Zotero.AI.Reflow.translationsFor(doc);
    for (let block of doc.blocks) {
      if (state.translations.has(block.id)) {
        _showTranslation(state, block, state.translations.get(block.id));
      }
    }
    Zotero.AI.ReadingMode.setMode(sdtDoc, state.mode);
  }

  function _injectStyle(sdtDoc) {
    if (sdtDoc.getElementById(STYLE_ID)) {
      return;
    }
    let style = sdtDoc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLE;
    sdtDoc.head.append(style);
  }

  function _buildBar(state, labels) {
    let doc = state.sdtDoc;
    let bar = doc.createElement('div');
    bar.id = BAR_ID;
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', labels['ai-reflow-toolbar']);

    let button = (cls, label, onClick) => {
      let b = doc.createElement('button');
      b.className = cls;
      b.textContent = label;
      b.addEventListener('click', () => onClick(b));
      return b;
    };

    let modes = doc.createElement('div');
    modes.className = 'af-rm-modes';
    modes.setAttribute('role', 'radiogroup');
    for (let mode of MODES) {
      let b = button('af-rm-mode', labels[`ai-reflow-mode-${mode}`], () => {
        Zotero.AI.ReadingMode.setMode(doc, mode, { remember: true });
        if (mode !== 'source' && !state.translations.size) {
          // Asking to read the translation is asking for one
          Zotero.AI.ReadingMode.translate(doc);
        }
      });
      b.dataset.mode = mode;
      b.setAttribute('role', 'radio');
      modes.append(b);
    }

    let status = doc.createElement('span');
    status.className = 'af-rm-status';
    status.setAttribute('role', 'status');

    let spacer = doc.createElement('span');
    spacer.className = 'af-rm-spacer';

    bar.append(
      modes,
      button('af-rm-translate', labels['ai-reflow-translate'], () => Zotero.AI.ReadingMode.translate(doc)),
      button('af-rm-copy', labels['ai-reflow-copy-markdown'], () => Zotero.AI.ReadingMode.copyMarkdown(doc)),
      button('af-rm-save', labels['ai-translation-save-note'], (b) => Zotero.AI.ReadingMode.saveNote(doc, b)),
      status,
      spacer,
      // Rarely wanted: quiet, at the far end
      button('af-rm-rebuild af-rm-quiet', labels['ai-reflow-rebuild'], () => Zotero.AI.ReadingMode.rebuild(doc))
    );
    doc.body.prepend(bar);
    state.bar = bar;
  }

  function _setStatus(state, text) {
    let status = state.bar?.querySelector('.af-rm-status');
    if (status) {
      status.textContent = text || '';
    }
  }

  // -- What Reading Mode lacks -------------------------------------------------

  function _blockElement(sdtDoc, ref) {
    let el = sdtDoc.getElementById('sdt-' + ref);
    // Only whole blocks: a continuation merged into its first part is a span
    return el && el.parentElement?.id === 'sdt-content' ? el : null;
  }

  function _levelHeadings(sdtDoc, doc) {
    for (let block of doc.blocks) {
      if (block.kind !== 'heading' || !block.refs) {
        continue;
      }
      let el = _blockElement(sdtDoc, block.refs[0]);
      if (el) {
        el.dataset.afLevel = block.level || 1;
      }
    }
  }

  /**
   * Each numbered figure (its crop and its caption) after the first
   * paragraph that mentions it. A figure nobody mentions stays where it is.
   */
  function _placeFigures(sdtDoc) {
    let content = sdtDoc.getElementById('sdt-content');
    let isImage = (el) => el?.localName === 'figure' && !el.classList.contains('sdt-math');
    for (let caption of [...content.querySelectorAll(':scope > figcaption[data-ref-path]')]) {
      let target = Zotero.PDFStructure.captionTarget(caption.textContent);
      if (!target || target.type !== 'figure') {
        continue;
      }
      let image = isImage(caption.previousElementSibling) ?
      caption.previousElementSibling :
      isImage(caption.nextElementSibling) ? caption.nextElementSibling : null;
      if (!image) {
        continue;
      }
      let mention = [...content.querySelectorAll(':scope > p[data-ref-path], :scope > ul[data-ref-path], :scope > ol[data-ref-path]')].
      find((el) => Zotero.AI.Reflow.mentions(el.textContent, target.number));
      if (!mention || mention.nextElementSibling === image || mention.nextElementSibling === caption) {
        continue;
      }
      let first = image.compareDocumentPosition(caption) & sdtDoc.defaultView.Node.DOCUMENT_POSITION_FOLLOWING ?
      [image, caption] :
      [caption, image];
      mention.after(...first);
    }
  }

  /**
   * The PDF's bookmarks as the reader's outline while Reading Mode is on.
   *
   * The reader keeps the base view's outline aside when Reading Mode starts
   * and puts it back when it ends, so replacing it here is undone by the
   * reader itself. Reading Mode sets its own outline as it starts, a moment
   * after its page appears -- hence the few retries.
   */
  function _applyOutline(state) {
    let { doc, reader } = state;
    if (doc.outlineSource !== 'pdf' || !doc.outline.length) {
      return;
    }
    let items = _outlineItems(doc);
    let internal = reader._internalReader;
    let win = reader._iframeWindow;
    if (!internal?._updateState || !win) {
      return;
    }
    let attempts = 0;
    let put = () => {
      // Reading Mode switched off in the meantime: its page is gone (a
      // dead wrapper throws rather than reads as null), and the reader
      // has already put its own outline back
      if (Components.utils.isDeadWrapper(state.sdtDoc) || !state.sdtDoc.defaultView) {
        return;
      }
      try {
        let current = internal._state?.outline;
        let first = current?.[0];
        if (!(first && first.__af)) {
          internal._updateState(Components.utils.cloneInto({ outline: items }, win));
        }
      }
      catch (e) {
        Zotero.debug('AI.ReadingMode: outline not set: ' + e, 2);
      }
      if (++attempts < 4) {
        win.setTimeout(put, 400 * attempts);
      }
    };
    put();
  }

  function _outlineItems(doc) {
    let root = { items: [] };
    let stack = [{ level: 0, node: root }];
    for (let entry of doc.outline) {
      let block = entry.blockId === null ? null : doc.blocks[entry.blockId];
      let node = {
        title: entry.title,
        location: block?.refs ? { href: '#sdt-' + block.refs[0] } : {},
        items: [],
        // Marks the outline as ours, so a retry does not redo it
        __af: true
      };
      while (stack.length > 1 && stack[stack.length - 1].level >= entry.level) {
        stack.pop();
      }
      stack[stack.length - 1].node.items.push(node);
      stack.push({ level: entry.level, node });
    }
    return root.items;
  }

  // -- Translation -----------------------------------------------------------

  /**
   * What to translate next: whatever the reader is looking at.
   *
   * A paper is translated block by block, and the blocks used to go in
   * reading order from the top -- so someone who opened a paper at its
   * results sat watching the introduction being translated first. This is
   * asked again before every batch, which is what makes it follow: scroll
   * while a long paper is working and the next batch comes from where you
   * scrolled to, not from where you started.
   *
   * A block below the fold beats one the same distance above it, because
   * that is the direction the page is read in.
   *
   * @param {Object} state
   * @return {Function} (segment) -> a number, lower is translated sooner
   */
  function _nearestFirst(state) {
    let { sdtDoc } = state;
    return (segment) => {
      let ref = segment?.block?.refs?.[0];
      let el = ref ? _blockElement(sdtDoc, ref) : null;
      if (!el) {
        return Number.MAX_SAFE_INTEGER;
      }
      let height = sdtDoc.defaultView?.innerHeight || 0;
      let box = el.getBoundingClientRect();
      if (box.bottom >= 0 && box.top <= height) {
        return 0;
      }
      return box.top > height ? box.top - height : -box.bottom * 2;
    };
  }

  function _showTranslation(state, block, text, error) {
    let { sdtDoc } = state;
    if (!block.refs) {
      return;
    }
    let parts = block.refs.map((ref) => _blockElement(sdtDoc, ref)).filter(Boolean);
    if (!parts.length) {
      return;
    }
    let last = parts[parts.length - 1];
    let node = sdtDoc.querySelector(`.af-rm-translation[data-af-for="${block.refs[0]}"]`);
    if (!node) {
      node = sdtDoc.createElement('div');
      node.className = 'af-rm-translation' + (block.kind === 'heading' ? ' is-heading' : '');
      node.dataset.afFor = block.refs[0];
      node.lang = Zotero.AI.Reflow.targetLanguage();
      last.after(node);
    }
    if (text) {
      node.textContent = text;
      node.classList.remove('is-error');
      for (let part of parts) {
        part.dataset.afTranslated = 'true';
      }
    } else
    if (error) {
      node.textContent = '—';
      node.title = error;
      node.classList.add('is-error');
    }
  }

  /**
   * @param {Document} sdtDoc
   * @param {String} mode - source | translation | bilingual
   * @param {Object} [options]
   * @param {Boolean} [options.remember] - keep it as the default
   */
  this.setMode = function (sdtDoc, mode, { remember } = {}) {
    let state = _states.get(sdtDoc);
    if (!state || !MODES.includes(mode)) {
      return;
    }
    state.mode = mode;
    let content = sdtDoc.getElementById('sdt-content');
    content.classList.toggle('af-rm-translation-mode', mode === 'translation');
    content.classList.toggle('af-rm-bilingual-mode', mode === 'bilingual');
    for (let b of state.bar?.querySelectorAll('.af-rm-mode') || []) {
      b.setAttribute('aria-checked', String(b.dataset.mode === mode));
    }
    if (remember) {
      Zotero.Prefs.set(MODE_PREF, mode);
    }
  };

  /**
   * Translate whatever has no translation yet, into the interface language.
   */
  this.translate = async function (sdtDoc) {
    let state = _states.get(sdtDoc);
    if (!state?.doc || state.busy) {
      return;
    }
    state.busy = true;
    let button = state.bar.querySelector('.af-rm-translate');
    button.disabled = true;
    if (state.mode === 'source') {
      this.setMode(sdtDoc, 'translation', { remember: true });
    }
    let failure = '';
    let finished = false;
    try {
      state.translations = await Zotero.AI.Reflow.translate(state.attachment, state.doc, {
        priority: _nearestFirst(state),
        onProgress: async (report) => {
          for (let [id, result] of report.translated) {
            failure = result.error || failure;
            _showTranslation(state, state.doc.blocks[id], result.text, result.error);
          }
          let label = await _progressLabel(report.done, report.total);
          // A label that arrives late must not cover the outcome
          if (!finished) {
            _setStatus(state, label);
          }
        }
      });
      for (let block of state.doc.blocks) {
        if (state.translations.has(block.id)) {
          _showTranslation(state, block, state.translations.get(block.id));
        }
      }
      finished = true;
      // A dash on the page says that something failed; this says what
      _setStatus(state, failure);
    }
    catch (e) {
      finished = true;
      Zotero.logError(e);
      state.translations = Zotero.AI.Reflow.translationsFor(state.doc);
      _setStatus(state, String(e.message || e));
    } finally
    {
      state.busy = false;
      button.disabled = false;
    }
  };

  // -- Export ----------------------------------------------------------------

  function _markdown(state) {
    let translations = state.mode === 'translation' ? state.translations : null;
    return Zotero.AI.Reflow.toMarkdown(state.doc, { translations });
  }

  this.markdown = function (sdtDoc) {
    let state = _states.get(sdtDoc);
    return state?.doc ? _markdown(state) : null;
  };

  this.copyMarkdown = async function (sdtDoc) {
    let markdown = this.markdown(sdtDoc);
    if (!markdown) {
      return;
    }
    Zotero.Utilities.Internal.copyTextToClipboard(markdown);
    let labels = await _loadLabels();
    _setStatus(_states.get(sdtDoc), labels['ai-reflow-copied']);
  };

  /**
   * Keep what is on screen as a note: the Markdown of the source or of the
   * translation, or -- side by side -- the translation note that pairs each
   * paragraph with its original.
   *
   * @return {Promise<Zotero.Item|null>}
   */
  this.saveNote = async function (sdtDoc, button) {
    let state = _states.get(sdtDoc);
    if (!state?.doc) {
      return null;
    }
    if (button) {
      button.disabled = true;
    }
    try {
      let note;
      if (state.mode === 'bilingual' && state.translations.size) {
        note = await Zotero.AI.TranslationNote.saveDocument(state.attachment, {
          language: Zotero.AI.Reflow.targetLanguage(),
          segments: state.doc.blocks.
          filter((b) => state.translations.has(b.id)).
          map((b) => ({
            kind: b.kind === 'heading' ? 'heading' : 'paragraph',
            source: b.text,
            text: state.translations.get(b.id),
            pageLabel: b.pageLabel
          }))
        });
      } else
      {
        note = new Zotero.Item('note');
        note.libraryID = state.attachment.libraryID;
        if (state.attachment.parentID) {
          note.parentID = state.attachment.parentID;
        }
        note.setNote(Zotero.AI.Markdown.toHTML(_markdown(state)));
        await note.saveTx();
      }
      let labels = await _loadLabels();
      _setStatus(state, labels['ai-translation-saved-note']);
      return note;
    }
    catch (e) {
      Zotero.logError(e);
      _setStatus(state, String(e.message || e));
      return null;
    } finally
    {
      if (button) {
        button.disabled = false;
      }
    }
  };

  /**
   * Convert again, keeping translations of paragraphs that did not change.
   */
  this.rebuild = async function (sdtDoc) {
    let state = _states.get(sdtDoc);
    if (!state || state.busy) {
      return;
    }
    let labels = await _loadLabels();
    _setStatus(state, labels['ai-reflow-converting']);
    try {
      state.doc = await Zotero.AI.Reflow.get(state.attachment, {
        force: true,
        pdfDocument: _pdfDocument(state.reader)
      });
      for (let node of sdtDoc.querySelectorAll('.af-rm-translation')) {
        node.remove();
      }
      for (let el of sdtDoc.querySelectorAll('[data-af-translated]')) {
        delete el.dataset.afTranslated;
      }
      _apply(state);
      _setStatus(state, '');
    }
    catch (e) {
      Zotero.logError(e);
      _setStatus(state, String(e.message || e));
    }
  };
}();
