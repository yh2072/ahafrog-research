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
 * Lazy main-figure extraction and per-attachment cache for AI chat vision.
 *
 * PDF → page images → ONNX detect (conf ≥ threshold) → LLM assigns paper
 * Figure numbers from captions + relative page order → crops cached beside
 * the attachment. Chat/Ask send top-N by confidence with those numbers.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.MainFigures = new function () {
  const CACHE_DIR_NAME = 'ai-main-figures';
  const MANIFEST_NAME = 'manifest.json';
  // v3: LLM figure numbering from captions + relative order
  // v4: caption-first numbering (local hints beat the LLM); v3 caches are
  // renumbered in place without re-running detection
  const MANIFEST_VERSION = 4;
  const RENUMBERABLE_VERSION = 3;
  const CONF_THRESHOLD = 0.9;
  const DEFAULT_TOP_N = 2;
  const GLOBAL_IMAGE_CAP = 4;
  const CAPTION_HINT_MAX = 8;
  // Detection is the expensive one (a vision model per page); cache reads are
  // cheap but still shouldn't open a collection's worth of files at once
  const DETECT_CONCURRENCY = 2;
  const READ_CONCURRENCY = 6;

  // Sync lookup for chat thumbs: turn indexes are per-message Maps and can
  // miss figure assets after retrieve rebuilds; this stays warm for the session.
  var _citationCache = new Map();

  // attachmentID -> in-flight ensure() promise. Detection can take minutes on
  // a long PDF, and without this the chat context and the thumbnail rail each
  // ran their own detection -- with the second run's cache clear racing the
  // first run's freshly written crops
  var _ensuring = new Map();

  this.CACHE_DIR_NAME = CACHE_DIR_NAME;
  this.CONF_THRESHOLD = CONF_THRESHOLD;
  this.DEFAULT_TOP_N = DEFAULT_TOP_N;
  this.GLOBAL_IMAGE_CAP = GLOBAL_IMAGE_CAP;

  /**
   * Filter by conf, sort by appearance, assign temporary candidate ids c0..cN.
   *
   * @param {Object[]} detections - [{ page, box, conf, bytes? }]
   * @param {Number} [threshold]
   * @return {Object[]}
   */
  this.assignFigureIds = function (detections, threshold = CONF_THRESHOLD) {
    let list = (detections || []).
    filter((d) => d && typeof d.conf === 'number' && d.conf >= threshold).
    slice().
    sort(_compareAppearance);

    let onPage = new Map();
    return list.map((d, i) => {
      let page = d.page || 0;
      let orderOnPage = (onPage.get(page) || 0) + 1;
      onPage.set(page, orderOnPage);
      return {
        candId: `c${i}`,
        appearanceIndex: i,
        orderOnPage,
        page,
        box: d.box ? d.box.slice() : null,
        conf: d.conf,
        bytes: d.bytes || null
      };
    });
  };

  /**
   * Apply LLM (or fallback) figure numbers; produce final f{N-1} records.
   *
   * @param {Object[]} candidates - from assignFigureIds
   * @param {Map|Object} numberByCandId - candId → figureNumber (1-based)
   * @return {Object[]}
   */
  this.applyFigureNumbers = function (candidates, numberByCandId) {
    let map = _asNumberMap(numberByCandId);
    let used = new Set();
    let assigned = [];
    for (let c of candidates || []) {
      let n = map.get(c.candId);
      if (!Number.isInteger(n) || n < 1 || used.has(n)) {
        continue;
      }
      used.add(n);
      assigned.push({ ...c, number: n });
    }
    // Any candidate the model skipped / collided: fill remaining in appearance order
    let next = 1;
    for (let c of candidates || []) {
      if (assigned.some((a) => a.candId === c.candId)) {
        continue;
      }
      while (used.has(next)) {
        next++;
      }
      used.add(next);
      assigned.push({ ...c, number: next });
      next++;
    }
    assigned.sort((a, b) => a.number - b.number || _compareAppearance(a, b));
    return assigned.map((c) => {
      let id = `f${c.number - 1}`;
      return {
        id,
        number: c.number,
        page: c.page,
        box: c.box,
        conf: c.conf,
        file: `mains/${id}.png`,
        bytes: c.bytes || null,
        appearanceIndex: c.appearanceIndex,
        orderOnPage: c.orderOnPage
      };
    });
  };

  /**
   * Parse model JSON into a Map candId → figureNumber.
   *
   * @param {String} text
   * @param {String[]} candIds
   * @return {Map}
   */
  this.parseFigureNumberingResponse = function (text, candIds) {
    let map = new Map();
    let allowed = new Set(candIds || []);
    let raw = String(text || '');
    let start = raw.indexOf('{');
    let end = raw.lastIndexOf('}');
    if (start < 0 || end <= start) {
      return map;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw.slice(start, end + 1));
    }
    catch (e) {
      Zotero.debug('AI.MainFigures: numbering JSON parse failed: ' + e);
      return map;
    }
    let list = parsed?.assignments;
    if (!Array.isArray(list)) {
      return map;
    }
    let usedNumbers = new Set();
    for (let row of list) {
      let id = row?.id;
      let n = row?.figureNumber;
      if (!allowed.has(id) || map.has(id)) {
        continue;
      }
      if (typeof n === 'string' && /^\d+$/.test(n)) {
        n = parseInt(n, 10);
      }
      if (!Number.isInteger(n) || n < 1 || usedNumbers.has(n)) {
        continue;
      }
      usedNumbers.add(n);
      map.set(id, n);
    }
    return map;
  };

  /**
   * Pull caption-like lines from a page's text.
   *
   * @param {String} pageText
   * @return {String[]}
   */
  this.extractCaptionHints = function (pageText) {
    let text = String(pageText || '');
    if (!text) {
      return [];
    }
    let hints = [];
    let re = /(?:^|\n)\s*((?:Figure|Fig\.?|图)\s*\d+[^\n]{0,160})/gi;
    let match;
    while ((match = re.exec(text)) && hints.length < CAPTION_HINT_MAX) {
      let line = match[1].replace(/\s+/g, ' ').trim();
      if (line && !hints.includes(line)) {
        hints.push(line);
      }
    }
    return hints;
  };

  /**
   * Document order: earlier page first; on the same page, higher then lefter.
   */
  function _compareAppearance(a, b) {
    let pageDiff = (a.page || 0) - (b.page || 0);
    if (pageDiff) {
      return pageDiff;
    }
    let ay = Array.isArray(a.box) ? a.box[1] : 0;
    let by = Array.isArray(b.box) ? b.box[1] : 0;
    if (ay !== by) {
      return ay - by;
    }
    let ax = Array.isArray(a.box) ? a.box[0] : 0;
    let bx = Array.isArray(b.box) ? b.box[0] : 0;
    if (ax !== bx) {
      return ax - bx;
    }
    return (b.conf || 0) - (a.conf || 0);
  }

  this.figurePath = function (cacheDir, relativeFile) {
    let parts = String(relativeFile).split(/[/\\]/).filter(Boolean);
    return PathUtils.join(cacheDir, ...parts);
  };

  this.isCacheValid = function (manifest, sourceStat) {
    if (!manifest || manifest.version !== MANIFEST_VERSION) {
      return false;
    }
    if (!manifest.source || !sourceStat) {
      return false;
    }
    return manifest.source.mtime === sourceStat.mtime &&
    manifest.source.size === sourceStat.size &&
    Array.isArray(manifest.figures);
  };

  this.cacheDirForAttachment = async function (attachment) {
    let path = await attachment.getFilePathAsync();
    if (!path) {
      return null;
    }
    return PathUtils.join(PathUtils.parent(path), CACHE_DIR_NAME);
  };

  this.readManifest = async function (attachment) {
    let dir = await this.cacheDirForAttachment(attachment);
    if (!dir) {
      return null;
    }
    let manifestPath = PathUtils.join(dir, MANIFEST_NAME);
    try {
      if (!(await IOUtils.exists(manifestPath))) {
        return null;
      }
      let text = await IOUtils.readUTF8(manifestPath);
      return JSON.parse(text);
    }
    catch (e) {
      Zotero.debug('AI.MainFigures: failed to read manifest: ' + e);
      return null;
    }
  };

  this.writeManifest = async function (attachment, manifest) {
    let dir = await this.cacheDirForAttachment(attachment);
    if (!dir) {
      throw new Error('AI.MainFigures: attachment has no file path');
    }
    await IOUtils.makeDirectory(dir, { ignoreExisting: true, createAncestors: true });
    await IOUtils.makeDirectory(PathUtils.join(dir, 'mains'), {
      ignoreExisting: true,
      createAncestors: true
    });
    let manifestPath = PathUtils.join(dir, MANIFEST_NAME);
    await IOUtils.writeUTF8(manifestPath, JSON.stringify(manifest, null, '\t'));
  };

  this.getSourceStat = async function (attachment) {
    let path = await attachment.getFilePathAsync();
    if (!path || !(await IOUtils.exists(path))) {
      return null;
    }
    let stat = await IOUtils.stat(path);
    return { mtime: stat.lastModified, size: stat.size };
  };

  /**
   * Whether this file has been through a detection that finished -- the
   * difference between "no figures" and "nobody has looked".
   */
  this.isExtracted = async function (attachment) {
    let manifest = await this.readManifest(attachment);
    let sourceStat = await this.getSourceStat(attachment);
    return this.isCacheValid(manifest, sourceStat)
      && !!(manifest.figures.length || manifest.complete);
  };

  /**
   * Highest-confidence figures already on disk (paper numbers preserved).
   */
  this.getTop = async function (attachment, n = DEFAULT_TOP_N) {
    let entries = await this.rankedManifestFigures(attachment, n);
    let out = [];
    for (let entry of entries) {
      let fig = await this.loadFigure(attachment, entry);
      if (fig) {
        out.push(fig);
      }
    }
    return out;
  };

  /**
   * Ensure cache exists for a PDF attachment.
   *
   * @param {Zotero.Item} attachment
   * @param {Object} [options]
   * @param {AbortSignal} [options.signal]
   * @param {Function} [options.onProgress]
   * @param {Function} [options.detect]
   * @param {Function} [options.assignNumbers] - async (candidates, ctx) → Map
   */
  this.ensure = async function (attachment, options = {}) {
    let id = attachment?.id;
    if (!id) {
      return _ensureImpl(attachment, options);
    }
    if (_ensuring.has(id)) {
      // Joiners ride the first caller's run, including its abort signal --
      // the result is cached either way, so a re-call after an abort is cheap
      return _ensuring.get(id);
    }
    let promise = _ensureImpl(attachment, options).
    finally(() => _ensuring.delete(id));
    _ensuring.set(id, promise);
    return promise;
  };

  var _ensureImpl = async (attachment, {
    signal,
    onProgress,
    detect,
    assignNumbers
  } = {}) => {
    if (!attachment?.isPDFAttachment?.()) {
      return { version: MANIFEST_VERSION, source: null, figures: [] };
    }

    let sourceStat = await this.getSourceStat(attachment);
    if (!sourceStat) {
      return { version: MANIFEST_VERSION, source: null, figures: [] };
    }

    let existing = await this.readManifest(attachment);
    // "No figures" only counts when a detection actually finished. Caches
    // written before this was recorded include every run that crashed
    if (this.isCacheValid(existing, sourceStat)
        && (existing.figures.length || existing.complete)) {
      return existing;
    }

    // A v3 cache paid minutes of detection for crops that are still good;
    // only its numbers predate caption-first numbering. Renumber in place
    // rather than detecting again.
    if (_isRenumberable(existing, sourceStat)) {
      try {
        return await _renumberManifest(attachment, existing, { signal, assignNumbers, onProgress });
      }
      catch (e) {
        if (e?.name === 'AbortError') {
          throw e;
        }
        Zotero.debug('AI.MainFigures: renumbering stale cache failed, re-detecting: ' + e);
      }
    }

    let dir = await this.cacheDirForAttachment(attachment);
    if (dir && (await IOUtils.exists(dir))) {
      try {
        await IOUtils.remove(dir, { recursive: true });
      }
      catch (e) {
        Zotero.debug('AI.MainFigures: failed to clear stale cache: ' + e);
      }
    }

    if (signal?.aborted) {
      let err = new Error('Aborted');
      err.name = 'AbortError';
      throw err;
    }

    let detectFn = detect || _defaultDetect;
    // A failure goes to the caller and nothing is written: caching it as
    // "this paper has no figures" would be believed from then on
    let detections = (await detectFn(attachment, { signal, onProgress })) || [];

    let candidates = this.assignFigureIds(detections, CONF_THRESHOLD);
    let numberMap = new Map();
    if (candidates.length) {
      if (onProgress) {
        onProgress({ phase: 'numbering', count: candidates.length });
      }
      try {
        let numberFn = typeof assignNumbers === 'function' ?
        assignNumbers :
        _defaultNumberFigures.bind(this);
        numberMap = _asNumberMap(
          await numberFn(candidates, { attachment, signal })
        );
      }
      catch (e) {
        if (e?.name === 'AbortError') {
          throw e;
        }
        Zotero.debug('AI.MainFigures: numbering failed, using appearance order: ' + e);
        numberMap = new Map();
      }
    }

    let figures = this.applyFigureNumbers(candidates, numberMap);
    let manifest = {
      version: MANIFEST_VERSION,
      source: sourceStat,
      complete: true,
      figures: figures.map(({ id, number, page, box, conf, file, appearanceIndex, orderOnPage }) => ({
        id,
        number,
        page,
        box,
        conf,
        file,
        appearanceIndex,
        orderOnPage
      }))
    };

    await this.writeManifest(attachment, manifest);

    for (let fig of figures) {
      if (!fig.bytes) {
        continue;
      }
      let path = this.figurePath(dir, fig.file);
      await IOUtils.write(path, fig.bytes);
    }

    if (onProgress) {
      onProgress({ phase: 'done', count: manifest.figures.length });
    }
    return manifest;
  };

  function _isRenumberable(manifest, sourceStat) {
    return !!(manifest &&
    manifest.version === RENUMBERABLE_VERSION &&
    manifest.source && sourceStat &&
    manifest.source.mtime === sourceStat.mtime &&
    manifest.source.size === sourceStat.size &&
    Array.isArray(manifest.figures) &&
    manifest.figures.length);
  }

  var _renumberManifest = async (attachment, existing, { signal, assignNumbers, onProgress } = {}) => {
    let self = Zotero.AI.MainFigures;
    let dir = await self.cacheDirForAttachment(attachment);
    if (!dir) {
      throw new Error('attachment has no file path');
    }

    let sorted = existing.figures.slice().sort(
      (a, b) => (a.appearanceIndex ?? 0) - (b.appearanceIndex ?? 0)
    );
    let candidates = [];
    for (let [i, fig] of sorted.entries()) {
      let bytes = null;
      let path = self.figurePath(dir, fig.file);
      if (await IOUtils.exists(path)) {
        bytes = await IOUtils.read(path);
      }
      candidates.push({
        candId: `c${i}`,
        appearanceIndex: fig.appearanceIndex ?? i,
        orderOnPage: fig.orderOnPage ?? 1,
        page: fig.page,
        box: fig.box ? fig.box.slice() : null,
        conf: fig.conf,
        bytes
      });
    }

    if (onProgress) {
      onProgress({ phase: 'numbering', count: candidates.length });
    }
    let numberFn = typeof assignNumbers === 'function' ?
    assignNumbers :
    _defaultNumberFigures.bind(self);
    let numberMap = _asNumberMap(await numberFn(candidates, { attachment, signal }));

    let figures = self.applyFigureNumbers(candidates, numberMap);
    let manifest = {
      version: MANIFEST_VERSION,
      source: existing.source,
      figures: figures.map(({ id, number, page, box, conf, file, appearanceIndex, orderOnPage }) => ({
        id, number, page, box, conf, file, appearanceIndex, orderOnPage
      }))
    };

    // Crops are rewritten under their new ids from bytes already in memory,
    // so clearing the old dir cannot lose anything
    await IOUtils.remove(dir, { recursive: true });
    await self.writeManifest(attachment, manifest);
    for (let fig of figures) {
      if (!fig.bytes) {
        continue;
      }
      await IOUtils.write(self.figurePath(dir, fig.file), fig.bytes);
    }

    if (onProgress) {
      onProgress({ phase: 'done', count: manifest.figures.length });
    }
    return manifest;
  };

  /**
   * Pick the figures to send, spread across the papers in scope.
   *
   * Round-robin, not first-come: a notebook's scope is a whole collection,
   * and walking papers in order until the cap filled meant the first two
   * papers took every slot while the rest silently contributed nothing. Each
   * paper gets its best figure before any paper gets a second.
   *
   * @param {Zotero.Item[]} attachments
   * @param {Object} [options]
   * @param {Integer} [options.perItem] - ceiling per paper
   * @param {Integer} [options.globalCap] - ceiling overall; the cap exists
   *     because every image costs tokens, so it stays -- it just spreads now
   * @return {Promise<Object[]>}
   */
  this.getTopForAttachments = async function (attachments, {
    perItem = DEFAULT_TOP_N,
    globalCap = GLOBAL_IMAGE_CAP
  } = {}) {
    let list = attachments || [];
    if (!list.length || globalCap < 1) {
      return [];
    }

    // Manifests first: they are small JSON, while the crops are PNGs that
    // become base64 in memory. Reading every paper's images to then discard
    // most of them is what a 50-paper collection cannot afford
    let ranked = await _mapWithLimit(list, READ_CONCURRENCY, async (attachment) => {
      let entries = await this.rankedManifestFigures(attachment, perItem);
      if (!entries.length) {
        return null;
      }
      let parent = attachment.parentItemID ?
      Zotero.Items.get(attachment.parentItemID) :
      null;
      return {
        attachment,
        itemKey: parent?.key || attachment.key,
        entries
      };
    });
    let papers = ranked.filter(Boolean);

    // Round-robin down the ranks until the budget runs out
    let chosen = [];
    for (let rank = 0; rank < perItem && chosen.length < globalCap; rank++) {
      for (let paper of papers) {
        if (chosen.length >= globalCap) {
          break;
        }
        let entry = paper.entries[rank];
        if (entry) {
          chosen.push({ paper, entry });
        }
      }
    }

    // Only now pay for the pixels
    let loaded = await _mapWithLimit(chosen, READ_CONCURRENCY, async ({ paper, entry }) => {
      let fig = await this.loadFigure(paper.attachment, entry);
      return fig ?
      { ...fig, itemKey: paper.itemKey, attachmentID: paper.attachment.id } :
      null;
    });
    return loaded.filter(Boolean);
  };

  /**
   * A paper's best figures as manifest entries -- no pixels read.
   *
   * @param {Zotero.Item} attachment
   * @param {Integer} n
   * @return {Promise<Object[]>}
   */
  this.rankedManifestFigures = async function (attachment, n = DEFAULT_TOP_N) {
    let manifest = await this.readManifest(attachment);
    let sourceStat = await this.getSourceStat(attachment);
    if (!this.isCacheValid(manifest, sourceStat) || !manifest.figures.length) {
      return [];
    }
    return manifest.figures.
    slice().
    sort((a, b) => b.conf - a.conf || a.number - b.number || _compareAppearance(a, b)).
    slice(0, n);
  };

  /**
   * Read one manifest entry's crop into a data URL.
   *
   * @return {Promise<Object|null>} null when the crop is missing on disk
   */
  this.loadFigure = async function (attachment, entry) {
    let dir = await this.cacheDirForAttachment(attachment);
    if (!dir) {
      return null;
    }
    let path = this.figurePath(dir, entry.file);
    if (!(await IOUtils.exists(path))) {
      return null;
    }
    let bytes = await IOUtils.read(path);
    return {
      id: entry.id,
      number: entry.number || _figureNumber(entry.id),
      page: entry.page,
      box: entry.box,
      conf: entry.conf,
      path,
      dataURL: 'data:image/png;base64,' + _bytesToBase64(bytes)
    };
  };

  /**
   * Map with a ceiling on how many run at once, preserving input order.
   *
   * Promise.all over a collection starts everything at once. For figure
   * detection that means every PDF through the vision model simultaneously --
   * one long paper already takes minutes, and twenty in parallel wedge the
   * app.
   */
  async function _mapWithLimit(items, limit, fn) {
    let out = new Array(items.length);
    let next = 0;
    let workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (true) {
        let i = next++;
        if (i >= items.length) {
          return;
        }
        out[i] = await fn(items[i], i);
      }
    });
    await Promise.all(workers);
    return out;
  }

  this.ensureForItems = async function (items, { signal, onProgress, perItem, globalCap, attachment: chosen } = {}) {
    let attachments = [];
    for (let item of items || []) {
      if (!item?.isRegularItem?.()) {
        continue;
      }
      // One attachment of the item read in place of its best: a chapter
      let attachment = chosen && chosen.parentItemID === item.id ? chosen : await item.getBestAttachment();
      if (attachment?.isPDFAttachment?.()) {
        attachments.push(attachment);
      }
    }
    // Limited, not Promise.all: detection runs a vision model per page, so
    // a whole collection at once starves the app of everything else
    //
    // Progress carries a paper count as well as each paper's own phases:
    // "3 of 12" is the only number that tells someone watching a long
    // extraction whether anything is happening at all
    let done = 0;
    let total = attachments.length;
    if (onProgress && total) {
      onProgress({ phase: 'extracting', done, total });
    }
    await _mapWithLimit(attachments, DETECT_CONCURRENCY, async (attachment) => {
      try {
        await this.ensure(attachment, { signal, onProgress });
      }
      catch (e) {
        if (e?.name === 'AbortError') {
          throw e;
        }
        Zotero.debug('AI.MainFigures: ensureForItems skipped ' + attachment.key + ': ' + e);
      }
      done++;
      if (onProgress) {
        onProgress({ phase: 'extracting', done, total });
      }
    });
    return this.getTopForAttachments(attachments, { perItem, globalCap });
  };

  this.registerInIndex = function (index, figures) {
    for (let fig of figures || []) {
      if (!fig.itemKey || !fig.id) {
        continue;
      }
      let attachment = fig.attachmentID ?
      Zotero.Items.get(fig.attachmentID) :
      null;
      let item = null;
      if (attachment) {
        item = attachment.parentItemID ?
        Zotero.Items.get(attachment.parentItemID) :
        attachment;
        if (!item && fig.itemKey) {
          item = Zotero.Items.getByLibraryAndKey(
            attachment.libraryID, fig.itemKey
          );
        }
      }
      let citationId = `item:${fig.itemKey}#${fig.id}`;
      let entry = {
        key: fig.itemKey,
        itemID: item?.id || null,
        page: fig.page,
        figureId: fig.id,
        figureNumber: fig.number || _figureNumber(fig.id),
        figurePath: fig.path || null,
        figureDataURL: fig.dataURL || null
      };
      // Always warm the session cache so thumbs still resolve if the turn
      // index Map was rebuilt without figure fields
      this.rememberCitation(citationId, entry);
      if (!item || !index) {
        continue;
      }
      if (typeof index.set === 'function') {
        index.set(citationId, entry);
      } else
      {
        index[citationId] = entry;
      }
    }
  };

  /**
   * Stable, portable image src for an embedded figure. Persisted deck HTML
   * stores this relative placeholder; the render/export layers resolve it to
   * the cached PNG. Never a data URL -- keeps the Studio store small and the
   * HTML exportable.
   *
   * @param {String} itemKey
   * @param {String} figureId - e.g. 'f0'
   * @return {String}
   */
  this.figureSrc = function (itemKey, figureId) {
    return `figures/${itemKey}-${figureId}.png`;
  };

  /**
   * Catalog of embeddable figures for HTML surfaces (Studio).
   *
   * @param {Object[]} figures
   * @return {Object[]} [{ citationId, src, path, page, number }]
   */
  this.assetCatalogFor = function (figures) {
    let out = [];
    for (let fig of figures || []) {
      if (!fig.itemKey || !fig.id) {
        continue;
      }
      out.push({
        citationId: `item:${fig.itemKey}#${fig.id}`,
        src: this.figureSrc(fig.itemKey, fig.id),
        path: fig.path || null,
        page: fig.page,
        number: fig.number || _figureNumber(fig.id)
      });
    }
    return out;
  };

  /**
   * One entry point every AI surface uses to bring figures into an LLM turn.
   * Wraps ensure -> vision -> index registration, and adds an asset catalog
   * for surfaces that embed figures into HTML. Best-effort: callers degrade to
   * text-only when hasFigures is false.
   *
   * @param {Zotero.Item[]} items
   * @param {Object} [opts]
   * @param {Integer} [opts.topN] - per-item figures (default DEFAULT_TOP_N)
   * @param {Integer} [opts.cap] - global image cap (default GLOBAL_IMAGE_CAP)
   * @param {AbortSignal} [opts.signal]
   * @param {Function} [opts.onProgress]
   * @return {Promise<{figures:Object[], vision:Object, assetCatalog:Object[], registerIn:Function}>}
   */
  this.buildContext = async function (items, { topN, cap, signal, onProgress, attachment } = {}) {
    let figures = await this.ensureForItems(items, {
      attachment,
      signal,
      onProgress,
      perItem: topN,
      globalCap: cap
    });
    let self = this;
    return {
      figures,
      vision: this.toVisionParts(figures),
      assetCatalog: this.assetCatalogFor(figures),
      registerIn(index) {
        self.registerInIndex(index, figures);
        return index;
      }
    };
  };

  /**
   * @param {String} citationId - e.g. item:ABCD1234#f1
   * @param {Object} entry
   */
  this.rememberCitation = function (citationId, entry) {
    if (!citationId || !entry) {
      return;
    }
    _citationCache.set(citationId, entry);
  };

  /**
   * Sync lookup for linkify (no disk IO).
   * @param {String} citationId
   * @return {Object|null}
   */
  this.lookupCitation = function (citationId) {
    return _citationCache.get(citationId) || null;
  };

  /** @param {String} [citationId] clear one or all */
  this.clearCitationCache = function (citationId) {
    if (citationId) {
      _citationCache.delete(citationId);
    } else
    {
      _citationCache.clear();
    }
  };

  this.shouldAttachFigures = function (question) {
    void question;
    return true;
  };

  this.toVisionParts = function (figures) {
    let list = figures || [];
    if (!list.length) {
      return { parts: [], legend: '', hasFigures: false };
    }
    let lines = list.map((fig) => {
      let n = fig.number || _figureNumber(fig.id);
      return `- Figure ${n} → [item:${fig.itemKey}#${fig.id}] (page ${fig.page}, conf ${fig.conf.toFixed(2)})`;
    });
    let legend = `# MAIN FIGURES PROVIDED AS IMAGES\n\nFigure numbers follow the paper (captions + reading order). Cite with the ID shown.\n\n${lines.join('\n')}`;
    let parts = list.map((fig) => ({
      type: 'image_url',
      // eslint-disable-next-line camelcase -- wire format
      image_url: { url: fig.dataURL }
    }));
    return { parts, legend, hasFigures: true };
  };

  /**
   * Build the catalog string sent to the numbering LLM.
   *
   * @param {Object[]} candidates
   * @param {Map<number, String[]>} hintsByPage
   * @return {String}
   */
  this.buildNumberingCatalog = function (candidates, hintsByPage) {
    let lines = (candidates || []).map((c) => {
      let hints = hintsByPage?.get?.(c.page) || [];
      return [
      `- id: ${c.candId}`,
      `  page: ${c.page}`,
      `  orderOnPage: ${c.orderOnPage}`,
      `  appearanceIndex: ${c.appearanceIndex}`,
      `  conf: ${c.conf.toFixed(3)}`,
      `  captionHints: ${hints.length ? JSON.stringify(hints) : '[]'}`].
      join('\n');
    });
    return lines.join('\n');
  };

  async function _defaultDetect(attachment, { signal, onProgress } = {}) {
    if (!Zotero.PDFWorker?.detectMainFigures) {
      throw new Error('AI.MainFigures: PDFWorker.detectMainFigures not available');
    }
    return Zotero.PDFWorker.detectMainFigures(attachment.id, {
      conf: CONF_THRESHOLD,
      signal,
      onProgress
    });
  }

  async function _defaultNumberFigures(candidates, { attachment, signal } = {}) {
    if (!candidates.length) {
      return new Map();
    }

    let hintsByPage = await _captionHintsByPage(attachment);
    // Captions are the paper's own numbering; where they pair up cleanly
    // with the crops on a page, no model can improve on them. The LLM only
    // arbitrates the pages the captions leave ambiguous.
    let local = _numbersFromCaptions(candidates, hintsByPage);
    if (local.size === candidates.length) {
      return local;
    }
    // A lone unhinted crop has nothing for a model to reason from either --
    // let the appearance-order fill call it Figure 1
    if (candidates.length === 1) {
      return local;
    }
    if (!(await Zotero.AI.Provider.isConfigured())) {
      return local;
    }

    let catalog = this.buildNumberingCatalog(candidates, hintsByPage);
    let parsed = new Map();
    try {
      let answer = await Zotero.AI.Provider.chat({
        messages: [{
          role: 'system',
          content: Zotero.AI.Prompts.figureNumberingSystem(catalog)
        }, {
          role: 'user',
          content: 'Assign figureNumber for every candidate id. JSON only.'
        }],
        // Scaled to the candidate count: a fixed 1024 truncated the JSON
        // past ~40 candidates and silently degraded to appearance order
        maxTokens: Math.min(8192, 256 + candidates.length * 24),
        temperature: 0,
        signal
      });
      parsed = this.parseFigureNumberingResponse(
        answer,
        candidates.map((c) => c.candId)
      );
    }
    catch (e) {
      if (e?.name === 'AbortError') {
        throw e;
      }
      Zotero.debug('AI.MainFigures: numbering LLM failed, keeping caption numbers: ' + e);
    }

    // The model saw the captions too, so where it answered it wins; caption
    // numbers only fill the ids a truncated or partial reply left out
    let merged = new Map(parsed);
    let used = new Set(parsed.values());
    for (let [id, n] of local) {
      if (!merged.has(id) && !used.has(n)) {
        merged.set(id, n);
        used.add(n);
      }
    }
    return merged;
  }

  /**
   * Pair candidates with caption numbers page by page.
   *
   * Only unambiguous pages are assigned: the page's caption count must match
   * its crop count, and both are taken in reading order. A page with two
   * crops and one caption stays unassigned for the LLM to arbitrate.
   *
   * @param {Object[]} candidates - from assignFigureIds, appearance order
   * @param {Map<number, String[]>} hintsByPage
   * @return {Map} candId → figureNumber
   */
  function _numbersFromCaptions(candidates, hintsByPage) {
    let map = new Map();
    if (!hintsByPage?.size) {
      return map;
    }
    let byPage = new Map();
    for (let c of candidates || []) {
      if (!byPage.has(c.page)) {
        byPage.set(c.page, []);
      }
      byPage.get(c.page).push(c);
    }
    let used = new Set();
    for (let [page, cands] of byPage) {
      let numbers = _hintNumbers(hintsByPage.get(page));
      if (numbers.length !== cands.length) {
        continue;
      }
      if (numbers.some((n) => used.has(n))) {
        continue;
      }
      cands.forEach((c, i) => {
        map.set(c.candId, numbers[i]);
        used.add(numbers[i]);
      });
    }
    return map;
  }

  /** Distinct leading figure numbers from a page's caption hints, in order. */
  function _hintNumbers(hints) {
    let out = [];
    for (let hint of hints || []) {
      let match = /^(?:Figure|Fig\.?|图)\s*(\d+)/i.exec(String(hint));
      if (!match) {
        continue;
      }
      let n = parseInt(match[1]);
      if (Number.isInteger(n) && n >= 1 && !out.includes(n)) {
        out.push(n);
      }
    }
    return out;
  }

  async function _captionHintsByPage(attachment) {
    let byPage = new Map();
    if (!attachment || !Zotero.AI.Context?.getAttachmentText) {
      return byPage;
    }
    try {
      let extracted = await Zotero.AI.Context.getAttachmentText(attachment);
      let pages = extracted?.pages || [];
      for (let page of pages) {
        let num = page.number || page.page || page.index;
        let text = page.text || '';
        if (!num || !text) {
          continue;
        }
        // The whole page, not a prefix: captions usually sit under the
        // figure, well past any fixed head window
        let hints = Zotero.AI.MainFigures.extractCaptionHints(text);
        if (hints.length) {
          byPage.set(num, hints);
        }
      }
    }
    catch (e) {
      Zotero.debug('AI.MainFigures: caption hints failed: ' + e);
    }
    return byPage;
  }

  /**
   * Normalize a numbering result to a local Map.
   *
   * `instanceof Map` is unreliable across chrome/content compartments in
   * Firefox, so test-injected Maps from the unit-test global must be copied.
   */
  function _asNumberMap(value) {
    let map = new Map();
    if (!value) {
      return map;
    }
    if (typeof value.get === 'function' && typeof value.forEach === 'function') {
      value.forEach((n, id) => map.set(id, n));
      return map;
    }
    if (typeof value === 'object') {
      for (let [id, n] of Object.entries(value)) {
        map.set(id, n);
      }
    }
    return map;
  }

  function _bytesToBase64(bytes) {
    let binary = '';
    let chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  /** f0 → 1, f1 → 2, … or pass a figure object with .number */
  function _figureNumber(idOrFig) {
    if (idOrFig && typeof idOrFig === 'object') {
      if (Number.isInteger(idOrFig.number)) {
        return idOrFig.number;
      }
      return _figureNumber(idOrFig.id);
    }
    let m = /^f(\d+)$/.exec(idOrFig || '');
    return m ? parseInt(m[1], 10) + 1 : idOrFig;
  }

  this.figureNumber = _figureNumber;
}();
