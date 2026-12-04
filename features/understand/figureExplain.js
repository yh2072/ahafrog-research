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
 * Step-by-step walkthroughs of one figure.
 *
 * Zotero.AI.MainFigures already finds figures, crops them and records where
 * they came from. This adds the reading: what to look at, in what order, and
 * -- where it can be proved -- the sentence in the paper that says so.
 *
 * The anchor is the part worth being strict about. The model is asked to quote
 * a sentence verbatim, and the quote is then checked against the paper's own
 * text; one that is not there is dropped while its step survives. An
 * explanation that cannot be traced back is still useful. A quotation that is
 * not in the paper is not.
 *
 * Coordinates are percentages of the CROP, never of the page. The manifest's
 * box is in page coordinates and the two are not interchangeable.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.FigureExplain = new function () {
  const CACHE_NAME = 'figure-explains.json';
  const MAX_STEPS = 8;

  // Shorter than this proves nothing -- "the" appears in every paper
  const MIN_ANCHOR = 12;

  const SYSTEM = 'You are walking a reader through one figure from a paper. ' +
  'Return JSON only: {"summary":"one sentence","steps":[{"title":"short",' +
  '"detail":"1-2 sentences","x":0-100,"y":0-100,"bbox":[x,y,w,h],' +
  '"anchor":"verbatim English sentence from the paper"}]}. ' +
  'x/y and bbox are percentages of the IMAGE you were given, not of the ' +
  'page. Order the steps the way a reader should look at the figure. ' +
  'The anchor must be copied word for word from the text supplied; omit ' +
  'it rather than paraphrasing or inventing one.';

  function _norm(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  /**
   * Is this sentence really in the paper?
   *
   * Normalised to lowercase alphanumerics before comparing, so punctuation,
   * hyphenation and the line breaks a PDF text layer is full of cannot cause
   * a false negative.
   *
   * @param {String} sentence
   * @param {String} sourceText
   * @return {Boolean}
   */
  this.verifyAnchor = function (sentence, sourceText) {
    let needle = _norm(sentence);
    if (needle.length < MIN_ANCHOR) {
      return false;
    }
    return _norm(sourceText).includes(needle);
  };

  /**
   * @param {String} text - the model's reply
   * @return {Object|null} { summary, steps } or null for anything else
   */
  this.parseResponse = function (text) {
    let match = String(text || '').match(/\{[\s\S]*\}/);
    if (!match) {
      return null;
    }
    let raw;
    try {
      raw = JSON.parse(match[0]);
    }
    catch (e) {
      Zotero.debug(`AI.FigureExplain: unparseable reply (${e})`, 2);
      return null;
    }
    if (!raw || typeof raw.summary !== 'string' || !Array.isArray(raw.steps)) {
      return null;
    }
    let clamp = (n) => Math.max(0, Math.min(100, Number(n) || 0));
    let steps = raw.steps.
    filter((step) => step && (step.title || step.detail)).
    slice(0, MAX_STEPS).
    map((step) => ({
      title: String(step.title || ''),
      detail: String(step.detail || ''),
      x: clamp(step.x),
      y: clamp(step.y),
      bbox: Array.isArray(step.bbox) && step.bbox.length === 4 ?
      step.bbox.map(clamp) :
      null,
      anchor: typeof step.anchor === 'string' && step.anchor.trim() ?
      { en: step.anchor.trim() } :
      null
    }));
    return { summary: raw.summary, steps };
  };

  async function _cachePath(attachment) {
    let dir = await Zotero.AI.MainFigures.cacheDirForAttachment(attachment);
    return dir ? PathUtils.join(dir, CACHE_NAME) : null;
  }

  /**
   * Cached walkthroughs, keyed by figure ID. Never generates.
   *
   * @param {Zotero.Item} attachment
   * @return {Promise<Object>} {} when there is nothing cached
   */
  this.read = async function (attachment) {
    let path = await _cachePath(attachment);
    if (!path) {
      return {};
    }
    try {
      if (!(await IOUtils.exists(path))) {
        return {};
      }
      let cache = JSON.parse(await IOUtils.readUTF8(path));
      return cache && cache.figures || {};
    }
    catch (e) {
      Zotero.debug(`AI.FigureExplain: unreadable cache (${e})`, 2);
      return {};
    }
  };

  async function _readRaw(attachment) {
    let path = await _cachePath(attachment);
    if (!path) {
      return { source: null, figures: {} };
    }
    try {
      if (!(await IOUtils.exists(path))) {
        return { source: null, figures: {} };
      }
      let cache = JSON.parse(await IOUtils.readUTF8(path));
      return {
        source: cache && cache.source || null,
        figures: cache && cache.figures || {}
      };
    }
    catch (e) {
      Zotero.debug(`AI.FigureExplain: unreadable cache (${e})`, 2);
      return { source: null, figures: {} };
    }
  }

  /**
   * The text a walkthrough's anchors are checked against.
   *
   * The page the figure sits on, plus its neighbours, because a caption is
   * often discussed on the page before or after. A missing pack is not fatal
   * -- it means every anchor is dropped and every step kept.
   */
  async function _pageText(attachment, page) {
    try {
      let pack = await Zotero.SDT.getPack(attachment.id, { isPriority: true });
      if (!pack.ok) {
        return '';
      }
      let reader = await Zotero.SDT.getReader(attachment.id);
      if (!reader) {
        return '';
      }
      let structure = await reader.materialize();
      let pageCount = structure.catalog?.pages?.length || 0;
      if (!pageCount) {
        return '';
      }
      let sdt = require('resource://zotero/document-worker/structured-document-text.js');
      let indexes = [];
      for (let i = page - 2; i <= page; i++) {
        if (i >= 0 && i < pageCount) {
          indexes.push(i);
        }
      }
      return indexes.length ?
      sdt.getFulltextFromStructuredText(structure, indexes) :
      '';
    }
    catch (e) {
      Zotero.debug(`AI.FigureExplain: no text to verify anchors against (${e})`, 2);
      return '';
    }
  }

  /**
   * A walkthrough for one figure, generated once and reused.
   *
   * @param {Zotero.Item} attachment
   * @param {String} figureId
   * @param {Object} [options] - { refresh, signal }
   * @return {Promise<Object>} { summary, steps }
   */
  this.ensure = async function (attachment, figureId, { refresh, signal } = {}) {
    // The walkthrough is read in the app's language; a cached one in the
    // other language is stale, not reusable (older entries have no lang
    // and were written in English)
    let lang = /^zh/i.test(Zotero.AF?.I18n?.surfaceLocale?.() || Zotero.locale || '') ? 'zh' : 'en';
    let sourceStat = await Zotero.AI.MainFigures.getSourceStat(attachment);
    let cache = await _readRaw(attachment);
    let fresh = sourceStat &&
    cache.source &&
    cache.source.mtime === sourceStat.mtime &&
    cache.source.size === sourceStat.size;
    let cached = cache.figures?.[figureId];
    if (!refresh && fresh && cached && (cached.lang || 'en') == lang) {
      return cached;
    }

    let manifest = await Zotero.AI.MainFigures.readManifest(attachment);
    let entry = (manifest && manifest.figures || []).
    find((fig) => fig.id === figureId);
    if (!entry) {
      throw new Error(`No figure ${figureId} in the manifest`);
    }
    let figure = await Zotero.AI.MainFigures.loadFigure(attachment, entry);
    if (!figure) {
      throw new Error(`No crop cached for figure ${figureId}`);
    }

    let sourceText = await _pageText(attachment, figure.page);
    let { parts } = Zotero.AI.MainFigures.toVisionParts([{
      ...figure,
      itemKey: attachment.key
    }]);

    let reply = await Zotero.AI.Provider.chat({
      messages: [
      {
        role: 'system',
        content: SYSTEM + (lang == 'zh' ?
        ' Write the summary, every title and every detail in Simplified Chinese; ' +
        'keep technical terms and panel letters as in the figure. The anchor ' +
        'stays in the paper\'s own words.' :
        ' Write the summary, titles and details in English.')
      },
      {
        role: 'user',
        content: [
        {
          type: 'text',
          text: `Figure ${figure.number} from the paper.\n\n` +
          `Text near it, for anchors:\n${sourceText.slice(0, 6000)}`
        },
        ...parts]

      }],

      signal
    });

    let walkthrough = this.parseResponse(Zotero.AI.Chat.stripThinking(reply));
    if (!walkthrough) {
      throw new Error('The model did not return a walkthrough');
    }
    walkthrough.lang = lang;
    for (let step of walkthrough.steps) {
      if (step.anchor && !this.verifyAnchor(step.anchor.en, sourceText)) {
        // The step survives; only the unprovable quotation goes
        step.anchor = null;
      }
    }

    // Written only on success, so a failed generation leaves nothing behind
    // and a retry is a real retry
    let figures = fresh ? cache.figures : {};
    figures[figureId] = walkthrough;
    let path = await _cachePath(attachment);
    if (path) {
      await IOUtils.writeUTF8(
        path,
        JSON.stringify({ source: sourceStat, figures }, null, '\t')
      );
    }
    return walkthrough;
  };
}();
