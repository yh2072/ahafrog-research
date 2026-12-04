/*
    ***** BEGIN LICENSE BLOCK *****

    Copyright © 2026 Ahafrog

    This file is part of Zotero.

    Zotero is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    ***** END LICENSE BLOCK *****
*/

"use strict";

{
  // Its own file so the reader tab and this stay independent.
  /**
   * The reflowed paper: one column, in reading order, beside the PDF.
   *
   * The element keeps its old name because the tab it lives in is restored
   * by name, and a tab type nobody restores costs the rest of the session
   * (see the restore hooks in tabs.js). What it shows is the reflow
   * (Zotero.AI.Reflow): the outline on the left is the paper's own, the main
   * figures sit after the paragraph that first mentions them, every block
   * can be taken back to its page, and the translation -- optional, cached,
   * never drawn over the PDF -- is a mode of the reading rather than a
   * different document.
   */
  class AITranslationView extends XULElementBase {
    content = MozXULElement.parseXULToFragment(`
			<vbox class="ai-reflow-view" flex="1">
				<html:div class="ai-reflow-bar">
					<html:span class="ai-reflow-title"></html:span>
					<html:span class="ai-reflow-status" role="status"></html:span>
					<html:div class="ai-reflow-modes" role="radiogroup">
						<html:button class="ai-reflow-mode" data-mode="source" role="radio" data-l10n-id="ai-reflow-mode-source"></html:button>
						<html:button class="ai-reflow-mode" data-mode="translation" role="radio" data-l10n-id="ai-reflow-mode-translation"></html:button>
						<html:button class="ai-reflow-mode" data-mode="bilingual" role="radio" data-l10n-id="ai-reflow-mode-bilingual"></html:button>
					</html:div>
					<html:button class="ai-reflow-translate" data-l10n-id="ai-reflow-translate"></html:button>
					<html:button class="ai-reflow-copy" data-l10n-id="ai-reflow-copy-markdown"></html:button>
					<html:button class="ai-reflow-save" data-l10n-id="ai-translation-save-note"></html:button>
					<html:button class="ai-reflow-rebuild" data-l10n-id="ai-reflow-rebuild"></html:button>
				</html:div>
				<html:div class="ai-reflow-body">
					<html:nav class="ai-reflow-outline">
						<html:div class="ai-reflow-outline-title" data-l10n-id="ai-reflow-outline"></html:div>
						<html:ol class="ai-reflow-outline-list"></html:ol>
					</html:nav>
					<html:div class="ai-reflow-scroll">
						<html:article class="ai-reflow-article" data-mode="source"></html:article>
					</html:div>
				</html:div>
				<html:div class="ai-reflow-lightbox" hidden="true">
					<html:img class="ai-reflow-lightbox-img"/>
				</html:div>
			</vbox>
		`);

    get attachmentID() {
      return this._attachmentID;
    }

    set attachmentID(id) {
      this._attachmentID = id;
    }

    /** The open reader's pdf.js document, for files with no pack. */
    set pdfDocument(value) {
      this._pdfDocument = value;
    }

    init() {
      this._statusEl = this.querySelector('.ai-reflow-status');
      this._titleEl = this.querySelector('.ai-reflow-title');
      this._article = this.querySelector('.ai-reflow-article');
      this._scroller = this.querySelector('.ai-reflow-scroll');
      this._outlineList = this.querySelector('.ai-reflow-outline-list');
      this._lightbox = this.querySelector('.ai-reflow-lightbox');
      this._blockEls = new Map();
      this._objectURLs = [];
      this._translations = new Map();

      for (let button of this.querySelectorAll('.ai-reflow-mode')) {
        button.addEventListener('click', () => this.setMode(button.dataset.mode));
      }
      this._setModeButtons('source');

      this.querySelector('.ai-reflow-translate').addEventListener('click', () => this.translateAll());
      this.querySelector('.ai-reflow-copy').addEventListener('click', () => this._copyMarkdown());
      this.querySelector('.ai-reflow-save').addEventListener('click', () => this._saveNote());
      this.querySelector('.ai-reflow-rebuild').addEventListener('click', () => this.load({ force: true }));

      this._lightbox.addEventListener('click', () => {
        this._lightbox.hidden = true;
      });
      this._scroller.addEventListener('scroll', () => this._scheduleHighlight());
      this._article.addEventListener('click', (event) => this._onArticleClick(event));
    }

    destroy() {
      this._abort?.abort();
      for (let url of this._objectURLs) {
        URL.revokeObjectURL(url);
      }
    }

    get doc() {
      return this._doc;
    }

    async load({ force } = {}) {
      let attachment = Zotero.Items.get(this._attachmentID);
      if (!attachment) {
        return;
      }
      let parent = attachment.parentItem;
      this._titleEl.textContent = parent ? parent.getDisplayTitle() : attachment.getDisplayTitle();
      await this._setStatus('ai-reflow-converting');

      try {
        this._doc = await Zotero.AI.Reflow.get(attachment, { force, pdfDocument: this._pdfDocument });
        this._translations = Zotero.AI.Reflow.translationsFor(this._doc);
        this._render();
        this._statusEl.textContent = '';
        if (this._translations.size && this._mode === 'source') {
          // A translation already paid for is what this reader came
          // back for
          this.setMode('translation');
        }
      }
      catch (e) {
        // A blank tab with no explanation is the worst outcome here
        if (/No text could be extracted/i.test(String(e.message || ''))) {
          await this._setStatus('ai-translation-no-text');
        } else
        {
          this._statusEl.textContent = String(e.message || e);
        }
        Zotero.logError(e);
      }
    }

    async _setStatus(l10nID, args) {
      this._statusEl.textContent = (await document.l10n.formatValue(l10nID, args)) || '';
    }

    // -- Rendering ---------------------------------------------------------

    _render() {
      let doc = this._doc;
      this._article.replaceChildren();
      this._blockEls.clear();

      let after = new Map();
      for (let fig of doc.figures || []) {
        if (!after.has(fig.afterBlockId)) {
          after.set(fig.afterBlockId, []);
        }
        after.get(fig.afterBlockId).push(fig);
      }
      let attachedCaptions = new Set((doc.figures || []).
      map((f) => f.captionBlockId).
      filter((id) => id !== null));

      let appendFigures = (id) => {
        for (let fig of after.get(id) || []) {
          this._article.append(this._renderFigure(fig));
        }
      };
      appendFigures(-1);
      for (let block of doc.blocks) {
        if (!attachedCaptions.has(block.id)) {
          let el = this._renderBlock(block);
          this._blockEls.set(block.id, el);
          this._article.append(el);
        }
        appendFigures(block.id);
      }
      this._renderOutline();
      this._highlight();
    }

    _renderBlock(block) {
      let el = document.createElement('section');
      el.className = `ai-reflow-block is-${block.kind}`;
      el.dataset.blockId = block.id;

      let source = this._renderSource(block);
      source.classList.add('ai-reflow-source');
      el.append(source);

      if (Zotero.AI.Reflow.isTranslatable(block)) {
        let translated = document.createElement(block.kind === 'heading' ? `h${Math.min(6, (block.level || 1) + 1)}` : 'div');
        translated.className = 'ai-reflow-translation';
        el.append(translated);
        this._fillTranslation(block, el);

        let one = document.createElement('button');
        one.className = 'ai-reflow-translate-one';
        one.setAttribute('data-l10n-id', 'ai-reflow-translate-block');
        el.append(one);
      }

      if (Number.isInteger(block.pageIndex) && block.kind !== 'heading') {
        let anchor = document.createElement('button');
        anchor.className = 'ai-reflow-page';
        anchor.textContent = block.pageLabel || String(block.pageIndex + 1);
        document.l10n.setAttributes(anchor, 'ai-reflow-page-title', {
          page: block.pageLabel || String(block.pageIndex + 1)
        });
        el.append(anchor);
      }
      return el;
    }

    _renderSource(block) {
      switch (block.kind) {
        case 'heading':{
            let h = document.createElement(`h${Math.min(6, (block.level || 1) + 1)}`);
            this._appendInline(h, this._stripHeadingMarks(block.markdown));
            return h;
          }
        case 'list':{
            let list = document.createElement(block.ordered ? 'ol' : 'ul');
            if (block.ordered && block.start > 1) {
              list.start = block.start;
            }
            for (let item of block.items || []) {
              let li = document.createElement('li');
              li.textContent = item;
              list.append(li);
            }
            return list;
          }
        case 'table':{
            let table = document.createElement('table');
            (block.rows || []).forEach((row, i) => {
              let tr = document.createElement('tr');
              for (let cell of row) {
                let td = document.createElement(i === 0 ? 'th' : 'td');
                td.textContent = cell;
                tr.append(td);
              }
              table.append(tr);
            });
            let wrap = document.createElement('div');
            wrap.append(table);
            return wrap;
          }
        case 'math':
        case 'code':{
            let pre = document.createElement('pre');
            pre.textContent = block.text;
            return pre;
          }
        case 'figure':{
            // A figure the pack found but nobody cropped: say where it is
            let chip = document.createElement('div');
            document.l10n.setAttributes(chip, 'ai-reflow-figure-on-page', {
              page: block.pageLabel || String((block.pageIndex || 0) + 1)
            });
            return chip;
          }
        default:{
            let p = document.createElement('p');
            this._appendInline(p, block.markdown || block.text);
            return p;
          }
      }
    }

    _stripHeadingMarks(markdown) {
      return String(markdown || '').replace(/^#+\s*/, '');
    }

    /**
     * The Markdown subset blocks carry inline -- bold, italic, code,
     * superscript, subscript and backslash escapes -- as DOM, never as
     * markup: the text came out of a PDF and is not ours to trust.
     */
    _appendInline(parent, markdown) {
      let stack = [parent];
      let text = '';
      let flush = () => {
        if (text) {
          stack[stack.length - 1].append(text);
          text = '';
        }
      };
      let toggle = (tag) => {
        flush();
        let top = stack[stack.length - 1];
        if (stack.length > 1 && top.localName === tag) {
          stack.pop();
          return;
        }
        let el = document.createElement(tag);
        top.append(el);
        stack.push(el);
      };
      let s = String(markdown || '');
      for (let i = 0; i < s.length; i++) {
        let c = s[i];
        if (c === '\\' && i + 1 < s.length) {
          text += s[++i];
        } else
        if (s.startsWith('**', i)) {
          toggle('b');
          i++;
        } else
        if (c === '*') {
          toggle('i');
        } else
        if (c === '`') {
          toggle('code');
        } else
        if (/^<\/?su[pb]>/.test(s.slice(i, i + 6))) {
          let tag = s.slice(i).match(/^<\/?(su[pb])>/);
          toggle(tag[1]);
          i += tag[0].length - 1;
        } else
        {
          text += c;
        }
      }
      flush();
    }

    _renderFigure(fig) {
      let figure = document.createElement('figure');
      figure.className = 'ai-reflow-figure';
      let img = document.createElement('img');
      img.className = 'ai-reflow-figure-img';
      if (fig.number) {
        document.l10n.setAttributes(img, 'ai-reflow-figure', { number: fig.number });
      }
      figure.append(img);
      this._loadImage(img, fig.file);
      if (fig.caption) {
        let caption = document.createElement('figcaption');
        caption.textContent = fig.caption;
        figure.append(caption);
      }
      return figure;
    }

    async _loadImage(img, path) {
      try {
        let bytes = await IOUtils.read(path);
        let url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
        this._objectURLs.push(url);
        img.src = url;
      }
      catch (e) {
        Zotero.debug('AI.Reflow view: figure unreadable: ' + e, 2);
        img.closest('figure')?.remove();
      }
    }

    // -- Outline -----------------------------------------------------------

    _renderOutline() {
      this._outlineList.replaceChildren();
      this._outlineEntries = [];
      let outline = this._doc.outline || [];
      this.querySelector('.ai-reflow-outline').hidden = !outline.length;
      outline.forEach((entry, index) => {
        let li = document.createElement('li');
        li.className = 'ai-reflow-outline-entry';
        li.style.setProperty('--level', Math.min(entry.level || 1, 6));
        let button = document.createElement('button');
        button.textContent = entry.title;
        button.disabled = entry.blockId === null || !this._blockEls.has(entry.blockId);
        button.addEventListener('click', () => this.scrollToEntry(index));
        li.append(button);
        this._outlineList.append(li);
        this._outlineEntries.push({ entry, li });
      });
    }

    scrollToEntry(index) {
      let { entry } = this._outlineEntries[index] || {};
      let el = entry && this._blockEls.get(entry.blockId);
      if (!el) {
        return;
      }
      el.scrollIntoView({ block: 'start' });
      this._highlight(index);
    }

    _scheduleHighlight() {
      if (this._highlightPending) {
        return;
      }
      this._highlightPending = true;
      window.requestAnimationFrame(() => {
        this._highlightPending = false;
        this._highlight();
      });
    }

    /**
     * Mark the section being read: the last outline entry whose heading
     * has scrolled to (or above) the top of the view.
     */
    _highlight(forced) {
      let entries = this._outlineEntries || [];
      let current = forced;
      if (current === undefined) {
        let top = this._scroller.getBoundingClientRect().top + 48;
        current = -1;
        entries.forEach(({ entry }, index) => {
          let el = this._blockEls.get(entry.blockId);
          if (el && el.getBoundingClientRect().top <= top) {
            current = index;
          }
        });
        if (current === -1 && entries.length) {
          current = entries.findIndex(({ entry }) => this._blockEls.has(entry.blockId));
        }
      }
      entries.forEach(({ li }, index) => {
        li.classList.toggle('is-current', index === current);
      });
      this._currentEntry = current;
    }

    get currentOutlineIndex() {
      return this._currentEntry;
    }

    // -- Interaction -------------------------------------------------------

    _onArticleClick(event) {
      let target = event.target;
      if (target.closest('.ai-reflow-figure-img')) {
        let img = this._lightbox.querySelector('img');
        img.src = target.src;
        this._lightbox.hidden = false;
        return;
      }
      let section = target.closest('.ai-reflow-block');
      if (!section) {
        return;
      }
      let block = this._doc.blocks[Number(section.dataset.blockId)];
      if (target.closest('.ai-reflow-page')) {
        this.goToSource(block);
      } else
      if (target.closest('.ai-reflow-translate-one')) {
        this.translateBlocks([block.id]);
      }
    }

    /**
     * Back to where this block is in the PDF.
     */
    async goToSource(block) {
      if (!block || !Number.isInteger(block.pageIndex)) {
        return;
      }
      let rect = block.rects?.find((r) => r[0] === block.pageIndex);
      let location = rect ?
      { position: { pageIndex: block.pageIndex, rects: [rect.slice(1)] } } :
      { pageIndex: block.pageIndex };
      try {
        await Zotero.Reader.open(this._attachmentID, location);
      }
      catch (e) {
        Zotero.logError(e);
      }
    }

    setMode(mode) {
      this._mode = mode;
      this._article.dataset.mode = mode;
      this._setModeButtons(mode);
      if (mode !== 'source' && this._doc && !this._translations.size && !this._translating) {
        // Asking to read the translation is asking for one
        this.translateAll();
      }
    }

    _setModeButtons(mode) {
      this._mode = mode;
      for (let button of this.querySelectorAll('.ai-reflow-mode')) {
        button.setAttribute('aria-checked', button.dataset.mode === mode);
      }
    }

    async translateAll() {
      if (this._mode === 'source') {
        this._setModeButtons('translation');
        this._article.dataset.mode = 'translation';
      }
      return this.translateBlocks(null);
    }

    /**
     * @param {Integer[]|null} blockIds - null for the whole document
     */
    async translateBlocks(blockIds) {
      if (!this._doc || this._translating) {
        return;
      }
      let attachment = Zotero.Items.get(this._attachmentID);
      this._translating = true;
      this._abort = new AbortController();
      let button = this.querySelector('.ai-reflow-translate');
      button.disabled = true;
      for (let id of blockIds || []) {
        this._blockEls.get(id)?.classList.add('is-translating');
      }
      try {
        this._translations = await Zotero.AI.Reflow.translate(attachment, this._doc, {
          blockIds,
          signal: this._abort.signal,
          onProgress: (report) => {
            this._setStatus('ai-translation-progress', { done: report.done, total: report.total });
            for (let [id, result] of report.translated) {
              if (result.text) {
                this._translations.set(id, result.text);
              }
              this._fillTranslation(this._doc.blocks[id], this._blockEls.get(id), result.error);
            }
          }
        });
        for (let block of this._doc.blocks) {
          this._fillTranslation(block, this._blockEls.get(block.id));
        }
        this._statusEl.textContent = '';
      }
      catch (e) {
        if (e?.name !== 'AbortError') {
          this._statusEl.textContent = String(e.message || e);
          Zotero.logError(e);
        }
      } finally
      {
        this._translating = false;
        button.disabled = false;
        for (let el of this._blockEls.values()) {
          el.classList.remove('is-translating');
        }
      }
    }

    _fillTranslation(block, el, error) {
      let target = el?.querySelector('.ai-reflow-translation');
      if (!target) {
        return;
      }
      let text = this._translations.get(block.id);
      el.classList.toggle('has-translation', !!text);
      if (text) {
        target.classList.remove('is-error');
        target.removeAttribute('data-l10n-id');
        target.textContent = text;
      } else
      if (error) {
        target.classList.add('is-error');
        target.setAttribute('data-l10n-id', 'ai-translation-segment-failed');
      }
    }

    async _copyMarkdown() {
      if (!this._doc) {
        return;
      }
      let translations = this._mode === 'translation' ? this._translations : null;
      let markdown = Zotero.AI.Reflow.toMarkdown(this._doc, { translations });
      Zotero.Utilities.Internal.copyTextToClipboard(markdown);
      await this._setStatus('ai-reflow-copied');
    }

    async _saveNote() {
      if (!this._doc || !this._translations.size) {
        return;
      }
      let save = this.querySelector('.ai-reflow-save');
      save.disabled = true;
      try {
        let attachment = Zotero.Items.get(this._attachmentID);
        await Zotero.AI.TranslationNote.saveDocument(attachment, {
          language: Zotero.AI.Reflow.targetLanguage(),
          segments: this._doc.blocks.
          filter((b) => this._translations.has(b.id)).
          map((b) => ({
            kind: b.kind === 'heading' ? 'heading' : 'paragraph',
            source: b.text,
            text: this._translations.get(b.id),
            pageLabel: b.pageLabel
          }))
        });
        save.setAttribute('data-l10n-id', 'ai-translation-saved-note');
      }
      catch (e) {
        Zotero.logError(e);
        save.disabled = false;
      }
    }
  }

  customElements.define('ai-translation-view', AITranslationView);
}