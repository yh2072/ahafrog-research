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
 * A PDF reflowed into one column: Markdown in reading order, its main figures
 * where the text first points at them, and an outline that is the paper's own.
 *
 * This replaces translating over the page. Drawing a translation on top of
 * the original fought the layout at every step -- a paragraph's box holds the
 * source, not a translation half as long again -- and a two-column paper had
 * to be read in two columns whatever language it was in. One column of text
 * reads the same in either language, so the translation lives here, as an
 * option of the reading view, and the PDF stays what it is.
 *
 * The conversion is cached beside the attachment, keyed to the file's size
 * and mtime, together with any translations made from it -- the expensive
 * parts are extraction and the model, and neither should run twice for the
 * same file. Figures are looked up fresh each time: they are prepared in the
 * background and may only exist on the second visit.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.Reflow = new function () {
  const CACHE_FILE = '.zotero-ai-reflow.json';
  // 1: blocks + outline from Zotero.PDFStructure, translations by text hash
  // 2: blocks carry their SDT refs, so Reading Mode can find them
  const CACHE_VERSION = 2;

  /**
   * The language translations go into: the interface's, which is the one
   * the reader reads in.
   */
  this.targetLanguage = function () {
    return Zotero.locale || 'en-US';
  };
  const PROMPT_VERSION = 'reflow-translate-1';

  // What gets translated. Equations, tables, code and the bibliography stay
  // as they are -- a mistranslated variable name or reference is worse than
  // an untranslated one.
  const TRANSLATABLE = new Set(['heading', 'para', 'list', 'caption', 'footnote']);

  var _building = new Map();

  /**
   * The reflowed document, from the cache when it is still this file's.
   *
   * @param {Zotero.Item} attachment
   * @param {Object} [options]
   * @param {Boolean} [options.force] - ignore the cache
   * @param {Object} [options.pdfDocument] - the open reader's pdf.js
   *     document, used when the file has no structured pack
   * @return {Promise<Object>} { version, source, pages, outline, blocks,
   *     figures, translations, cached }
   */
  this.get = async function (attachment, { force, pdfDocument } = {}) {
    let key = attachment.id;
    if (!force && _building.has(key)) {
      return _building.get(key);
    }
    let promise = (async () => {
      let stat = await _sourceStat(attachment);
      let doc = force ? null : await _readCache(attachment, stat);
      let cached = !!doc;
      if (!doc) {
        let structure = await this.convert(attachment, { pdfDocument });
        // Translations of unchanged blocks survive a rebuild: they are
        // keyed by the block's text, not its position
        let previous = await _readCache(attachment, null);
        doc = {
          version: CACHE_VERSION,
          sourceStat: stat,
          source: structure.source,
          pages: structure.pages,
          outline: structure.outline,
          blocks: structure.blocks,
          translations: previous?.translations || {}
        };
        await _writeCache(attachment, doc);
      }
      if (pdfDocument && doc.outlineSource !== 'pdf' && (await _adoptPdfOutline(doc, pdfDocument))) {
        await _writeCache(attachment, doc);
      }
      doc.figures = await this.figuresFor(attachment, doc.blocks);
      doc.cached = cached;
      return doc;
    })();
    _building.set(key, promise);
    try {
      return await promise;
    } finally
    {
      if (_building.get(key) === promise) {
        _building.delete(key);
      }
    }
  };

  /**
   * Use the PDF's bookmarks as the outline, when it has any. A conversion
   * made without the reader (a restored tab) gets them the next time the
   * view is opened from the reader.
   *
   * @return {Promise<Boolean>} whether the outline changed
   */
  async function _adoptPdfOutline(doc, pdfDocument) {
    let outline = [];
    try {
      outline = await Zotero.PDFStructure.outlineFromPdfDocument(pdfDocument, doc.blocks);
    }
    catch (e) {
      Zotero.debug('AI.Reflow: PDF outline unreadable: ' + e, 2);
    }
    if (!outline.length) {
      return false;
    }
    Zotero.PDFStructure.applyOutline(doc, outline);
    doc.outlineSource = 'pdf';
    return true;
  }

  /**
   * Convert without caching: the structured pack when there is one, the
   * reader's own pdf.js text layer when there is not.
   */
  this.convert = async function (attachment, { pdfDocument } = {}) {
    let structure = null;
    let sdt = await Zotero.AI.Context.getAttachmentStructure(attachment);
    if (sdt) {
      structure = Zotero.PDFStructure.fromSDT(sdt);
    }
    if ((!structure || !structure.blocks.length) && pdfDocument) {
      structure = await Zotero.PDFStructure.fromPdfDocument(pdfDocument);
    }
    if (!structure || !structure.blocks.length) {
      // A scanned PDF with no text layer. Saying so beats an empty view
      throw new Error('No text could be extracted from this document.');
    }
    return structure;
  };

  /**
   * The whole document as Markdown, figures included where they are placed.
   *
   * @param {Object} doc - from get()
   * @param {Object} [options]
   * @param {Map} [options.translations] - blockId -> text, to export the
   *     translated reading instead of the source
   */
  this.toMarkdown = function (doc, { translations } = {}) {
    let after = new Map();
    for (let fig of doc.figures || []) {
      if (!after.has(fig.afterBlockId)) {
        after.set(fig.afterBlockId, []);
      }
      after.get(fig.afterBlockId).push(fig);
    }
    let hidden = new Set((doc.figures || []).map((f) => f.captionBlockId).filter((id) => id !== null));
    let parts = [];
    let emitFigures = (id) => {
      for (let fig of after.get(id) || []) {
        let alt = fig.number ? `Figure ${fig.number}` : 'Figure';
        parts.push(`![${alt}](${fig.url || fig.file})` + (fig.caption ? `\n\n*${fig.caption}*` : ''));
      }
    };
    emitFigures(-1);
    for (let block of doc.blocks) {
      if (!hidden.has(block.id)) {
        let translated = translations?.get(block.id);
        if (translated && block.kind === 'heading') {
          parts.push('#'.repeat(block.level || 1) + ' ' + translated);
        } else
        if (translated) {
          parts.push(translated);
        } else
        if (block.markdown) {
          parts.push(block.markdown);
        }
      }
      emitFigures(block.id);
    }
    return parts.join('\n\n') + '\n';
  };

  // -- Figures ---------------------------------------------------------------

  /**
   * Main figures already prepared for this attachment, placed in the text.
   * Reads the cache only -- opening the view never starts the detector.
   */
  this.figuresFor = async function (attachment, blocks) {
    let entries = [];
    let dir = null;
    try {
      entries = await Zotero.AI.MainFigures.rankedManifestFigures(attachment, 12);
      dir = await Zotero.AI.MainFigures.cacheDirForAttachment(attachment);
    }
    catch (e) {
      Zotero.debug('AI.Reflow: no figures: ' + e, 2);
    }
    if (!entries.length || !dir) {
      return [];
    }
    let figures = [];
    for (let entry of entries) {
      let path = Zotero.AI.MainFigures.figurePath(dir, entry.file);
      if (!(await IOUtils.exists(path))) {
        continue;
      }
      figures.push({
        id: entry.id,
        number: entry.number || Zotero.AI.MainFigures.figureNumber(entry.id) || null,
        // The manifest counts pages from 1
        pageIndex: Number.isInteger(entry.page) ? entry.page - 1 : null,
        file: path,
        url: Zotero.File.pathToFileURI(path)
      });
    }
    figures.sort((a, b) => (a.number || 999) - (b.number || 999) || (a.pageIndex || 0) - (b.pageIndex || 0));
    return this.placeFigures(blocks, figures);
  };

  /**
   * Where each figure goes: after the first paragraph that mentions it, as
   * a reader of the paper would want to see it. Failing that, beside its own
   * caption; failing that, after the first paragraph on its page.
   *
   * @param {Object[]} blocks
   * @param {Object[]} figures - [{ number, pageIndex, ... }]
   * @return {Object[]} figures with afterBlockId (-1 = before everything),
   *     captionBlockId and caption
   */
  this.placeFigures = function (blocks, figures) {
    return figures.map((fig) => {
      let caption = fig.number ?
      blocks.find((b) => b.kind === 'caption' &&
      b.figure?.type === 'figure' && b.figure.number === fig.number) :
      null;
      let mention = fig.number ?
      blocks.find((b) => (b.kind === 'para' || b.kind === 'list') &&
      _mentions(b.text, fig.number)) :
      null;
      let anchor = mention;
      if (!anchor && caption) {
        // Before the caption, so the caption still reads as its caption
        let index = blocks.indexOf(caption);
        anchor = index > 0 ? blocks[index - 1] : null;
        if (!anchor) {
          return { ...fig, afterBlockId: -1, captionBlockId: caption.id, caption: caption.text };
        }
      }
      if (!anchor && fig.pageIndex !== null) {
        anchor = blocks.find((b) => b.pageIndex === fig.pageIndex && b.kind === 'para') ||
        blocks.find((b) => b.pageIndex === fig.pageIndex);
      }
      if (!anchor) {
        anchor = blocks[blocks.length - 1];
      }
      return {
        ...fig,
        afterBlockId: anchor ? anchor.id : -1,
        captionBlockId: caption ? caption.id : null,
        caption: caption ? caption.text : null
      };
    });
  };

  this.mentions = function (text, number) {
    return _mentions(text, number);
  };

  function _mentions(text, number) {
    // "Figure 3", "Fig. 3a", "Figs. 2 and 3" (the last number is caught by
    // the list form), never "Figure 31"
    let re = new RegExp(`\\bfig(?:ure)?s?\\.?\\s*(?:\\d+[a-z]?\\s*(?:,|and|&|–|-)\\s*)*${number}(?![\\d.]\\d)(?!\\d)`, 'i');
    return re.test(String(text || ''));
  }

  // -- Translation -----------------------------------------------------------

  /**
   * Saved translations for this document, by block.
   *
   * @return {Map<Integer, String>}
   */
  this.translationsFor = function (doc, language = this.targetLanguage()) {
    let saved = doc.translations?.[language] || {};
    let out = new Map();
    for (let block of doc.blocks) {
      let text = saved[_hash(block.text)];
      if (text) {
        out.set(block.id, text);
      }
    }
    return out;
  };

  this.isTranslatable = function (block) {
    return TRANSLATABLE.has(block.kind) && !!block.text?.trim();
  };

  /**
   * Translate blocks that have no saved translation yet.
   *
   * Only what is missing goes to the model; a block whose text has not
   * changed keeps the translation it already has, across rebuilds too.
   *
   * @param {Zotero.Item} attachment
   * @param {Object} doc - from get(); its translations are updated in place
   * @param {Object} [options]
   * @param {Integer[]} [options.blockIds] - only these (one paragraph)
   * @param {String} [options.to]
   * @param {Function} [options.onProgress] - ({ done, total, translated })
   *     where translated is a Map of blockId -> { text, error } just finished
   * @param {AbortSignal} [options.signal]
   * @return {Promise<Map>} blockId -> text, for every translated block
   */
  this.translate = async function (attachment, doc, { blockIds, to, onProgress, signal, priority } = {}) {
    let language = to || this.targetLanguage();
    doc.translations = doc.translations || {};
    let saved = doc.translations[language] = doc.translations[language] || {};
    let wanted = blockIds ? new Set(blockIds) : null;

    let pending = [];
    let seen = new Set();
    for (let block of doc.blocks) {
      if (wanted && !wanted.has(block.id) || !this.isTranslatable(block)) {
        continue;
      }
      let hash = _hash(block.text);
      if (saved[hash] || seen.has(hash)) {
        continue;
      }
      seen.add(hash);
      pending.push({ hash, block, source: block.text, text: null, error: null });
    }

    if (pending.length) {
      // Saved batch by batch: a long paper takes minutes, and closing the
      // reader, quitting or a failure part-way must not lose what is done
      let writing = Promise.resolve();
      let save = () => {
        writing = writing.then(() => _writeCache(attachment, _withoutRuntime(doc)));
      };
      let run = Zotero.AI.Translate.translateSegments(pending, {
        to: language,
        signal,
        // Each pending segment carries its block, so a caller that can see
        // the page can say which block it wants next
        priority,
        onProgress: (report) => {
          let translated = new Map();
          for (let seg of report.segments || []) {
            if (seg.text) {
              saved[seg.hash] = seg.text;
            }
            translated.set(seg.block.id, { text: seg.text, error: seg.error });
          }
          if (report.segments?.some((seg) => seg.text)) {
            save();
          }
          onProgress?.({ done: report.done, total: report.total, translated });
        }
      });
      try {
        await run;
      }
      finally {
        await writing;
        _record(attachment, pending.filter((s) => s.text), language);
      }
    }
    return this.translationsFor(doc, language);
  };

  function _record(attachment, segments, language) {
    if (!segments.length || !Zotero.AI.Ledger?.record) {
      return;
    }
    let pages = [...new Set(segments.
    map((s) => s.block.pageIndex).
    filter(Number.isInteger))].sort((a, b) => a - b);
    let model = '';
    try {
      model = Zotero.Prefs.get('ai.model') || '';
    }
    catch (e) {
      Zotero.debug('AI.Reflow: no model name: ' + e, 2);
    }
    Zotero.AI.Ledger.record({
      actor: Zotero.AI.Ledger.actors.ai(model, PROMPT_VERSION),
      action: 'translate',
      inputs: pages.length ?
      pages.map((i) => `item:${attachment.key}#p${i + 1}`) :
      [`item:${attachment.key}`],
      data: { language, blocks: segments.length, view: 'reflow' },
      libraryID: attachment.libraryID
    });
  }

  function _hash(text) {
    return Zotero.Utilities.Internal.md5(String(text || ''), false);
  }

  // -- Cache -----------------------------------------------------------------

  /**
   * Forget the conversion and its translations.
   */
  this.clearCache = async function (attachment) {
    try {
      await IOUtils.remove(_cachePath(attachment));
    }
    catch (e) {
      if (e.name !== 'NotFoundError') {
        Zotero.logError(e);
      }
    }
  };

  function _cachePath(attachment) {
    return PathUtils.join(Zotero.Attachments.getStorageDirectory(attachment).path, CACHE_FILE);
  }

  async function _sourceStat(attachment) {
    let path = await attachment.getFilePathAsync();
    if (!path || !(await IOUtils.exists(path))) {
      return null;
    }
    let stat = await IOUtils.stat(path);
    return { mtime: stat.lastModified, size: stat.size };
  }

  /**
   * @param {Object|null} stat - null to read regardless of the file (for
   *     carrying translations over a rebuild)
   */
  async function _readCache(attachment, stat) {
    try {
      let path = _cachePath(attachment);
      if (!(await IOUtils.exists(path))) {
        return null;
      }
      let data = JSON.parse(await IOUtils.readUTF8(path));
      if (data?.version !== CACHE_VERSION || !Array.isArray(data.blocks)) {
        return null;
      }
      if (stat && (data.sourceStat?.mtime !== stat.mtime || data.sourceStat?.size !== stat.size)) {
        return null;
      }
      return data;
    }
    catch (e) {
      Zotero.debug('AI.Reflow: unreadable cache, rebuilding: ' + e);
      return null;
    }
  }

  function _withoutRuntime(doc) {
    let { figures: _figures, cached: _cached, ...rest } = doc;
    return rest;
  }

  async function _writeCache(attachment, doc) {
    try {
      let path = _cachePath(attachment);
      await Zotero.File.createDirectoryIfMissingAsync(PathUtils.parent(path));
      // Through a temporary file: this is now written mid-translation, and a
      // quit half way through a write must not take the earlier ones with it
      await IOUtils.writeUTF8(path, JSON.stringify(_withoutRuntime(doc)), { tmpPath: path + '.tmp' });
    }
    catch (e) {
      // Losing the cache costs time later, not correctness now
      Zotero.logError(e);
    }
  }
}();
