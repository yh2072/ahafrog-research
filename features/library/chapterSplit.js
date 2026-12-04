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
 * A book's PDF or EPUB, one file per chapter.
 *
 * Where the chapters come from, in order of trust:
 *
 *   1. The book's own table of contents: a PDF's bookmarks, an EPUB's
 *      navigation document (or NCX). Someone typed them; the top level is the
 *      book's division into chapters (a lone bookmark wrapping everything is
 *      the book's title, not a chapter, and is looked through).
 *   2. Chapter openers: a "Chapter 3" / "第三章" line at the top of a page,
 *      set larger than the page's body text. The size check is what tells an
 *      opener from a running head that repeats the same words in body size on
 *      every page of the chapter. In an EPUB the unit is a section document
 *      of the spine rather than a page, and a heading element is "larger".
 *   3. Nothing. A book with neither is not cut at guessed places -- the user
 *      is told there is no chapter information instead.
 *
 * An EPUB is cut between section documents, never inside one: a chapter
 * whose contents entry points into the middle of a file starts with that
 * file. Each chapter is a smaller EPUB of the same book -- its stylesheets,
 * fonts, cover and the images it shows -- so it opens in the same reader,
 * with its annotations, as the whole book does.
 *
 * Each chapter becomes a child attachment of the book, not a bookSection
 * item. One click should not put twenty new top-level records into the
 * library and every collection the book is in, each a copy of the book's
 * metadata that then drifts from it; the chapters stay under the book they
 * are part of. A chapter that needs to be cited on its own can still be made
 * a bookSection with the existing "Duplicate as book section" command.
 *
 * Provenance travels with each chapter twice: in the attachment's note (a
 * sentence for the user, and the source key and page range as data, so it
 * syncs with the item) and as a "split" event in the ledger, whose input is
 * the source PDF at the chapter's first page.
 *
 * In a project the chapter files go next to the book's PDF, in
 * papers/<Author-Year-Title>/chapters/, linked like every other file in a
 * project; outside one they are stored like any imported file.
 *
 * @namespace
 */
Zotero.ChapterSplit = new function () {
  // Where a chapter attachment keeps its provenance as data
  const MARKER_ATTR = 'data-ahafrog-chapter';
  const MARKER_RE = /data-ahafrog-chapter="([^"]*)"/;
  // A chapter opener sets its heading at least this much larger than the body
  const HEADING_SCALE = 1.15;
  // An EPUB section's lines, sized by what they are: headings over body text
  const EPUB_HEADING_SIZES = { h1: 2, h2: 1.8, h3: 1.6, h4: 1.4, h5: 1.2, h6: 1.2 };
  const FORMATS = {
    pdf: { extension: 'pdf', contentType: 'application/pdf', icon: 'attachmentPDF' },
    epub: { extension: 'epub', contentType: 'application/epub+zip', icon: 'attachmentEPUB' }
  };

  const ENGLISH_NUMBERS = ('zero one two three four five six seven eight nine ten eleven twelve ' +
  'thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty').split(' ');
  const HEADING_PATTERNS = [
  new RegExp('^(?:chapter|chap\\.)\\s+([0-9]{1,3}|[ivxlc]{1,7}|' + ENGLISH_NUMBERS.join('|') +
  ')(?![\\w])[\\s.:\\u2014\\u2013-]*(.*)$', 'i'),
  /^第\s*([0-9０-９一二三四五六七八九十百零〇两]{1,6})\s*章[\s:：.、—–-]*(.*)$/];


  // Bookmark titles that name a group of chapters, and ones that name a chapter
  const PART_TITLE_PATTERNS = [
  /^(?:part|book)\s+([0-9]{1,3}|[ivxlc]{1,7}|one|two|three|four|five|six|seven|eight|nine|ten)(?![\w])/i,
  /^第\s*[0-9０-９一二三四五六七八九十百零〇两]{1,6}\s*(?:部分|部|篇|编|卷)/,
  /^[IVXLC]{1,6}[.:]?\s+\S/];

  const CHAPTER_TITLE_PATTERNS = [
  /^(?:chapter|chap\.)\s+\S/i,
  /^第\s*[0-9０-９一二三四五六七八九十百零〇两]{1,6}\s*章/,
  // "4 Cognitive Foundations", "4. Cognitive ..." -- but not "4.1 Memory"
  /^[0-9]{1,3}[.:]?\s+\D/];


  // The attachments being split right now: a second click on a book that is
  // still being cut would cut it again alongside
  const running = new Set();

  function l10n(id, args) {
    return Zotero.ftl.formatValueSync(id, args) || id;
  }

  // A PDF worker of the split's own. The shared one runs the background jobs
  // every new file starts -- full text, figure detection -- one at a time,
  // and a figure scan of a long book holds it for minutes; a cut the user is
  // watching must not wait behind that.
  async function withWorker(fn) {
    let worker = Zotero.PDFWorker.spawn();
    try {
      return await fn(worker);
    } finally
    {
      worker.terminate();
    }
  }

  // -- Deciding the chapters (pure) -------------------------------------------

  /**
   * Chapters from the bookmarks, or null when they do not divide the book.
   *
   * @param {Object} source - { pageCount, outline: [{ title, pageIndex, items }] }
   * @param {Object} [options]
   * @param {String} [options.frontMatterTitle] - for the pages before the first chapter
   * @return {Object[]|null} [{ title, start, end }], page indexes inclusive
   */
  this.chaptersFromOutline = function ({ pageCount, outline }, { frontMatterTitle } = {}) {
    let level = outline || [];
    // The book's title as the one bookmark everything hangs under
    while (level.length == 1 && level[0].items?.length) {
      level = level[0].items;
    }
    let starts = expandParts(level).
    map((entry, order) => ({ title: entry.title, start: entry.pageIndex, order })).
    filter((entry) => Number.isInteger(entry.start) && entry.start >= 0 && entry.start < pageCount).
    sort((a, b) => a.start - b.start || a.order - b.order)
    // Two bookmarks on one page are one place to cut; the first names it
    .filter((entry, i, all) => i == 0 || entry.start != all[i - 1].start);
    return finish(starts, pageCount, frontMatterTitle);
  };

  /**
   * A part ("Part I", "第一部分", "II Theoretical Foundations") is a group of
   * chapters, not a chapter: its children take its place. So does any entry
   * most of whose children are numbered like chapters. A chapter's own
   * sections ("1.1 ...", "Introduction") are neither, so a chapter is never
   * cut into its sections.
   *
   * The part's divider page has no chapter of its own; it goes with the
   * part's first chapter, so no page is left out.
   */
  function expandParts(entries) {
    let out = [];
    for (let entry of entries) {
      let children = entry.items || [];
      let chapterLike = children.filter((child) => CHAPTER_TITLE_PATTERNS.some((p) => p.test(cleanTitle(child.title))));
      let isPart = children.length && (
      PART_TITLE_PATTERNS.some((p) => p.test(cleanTitle(entry.title))) ||
      chapterLike.length >= 2 && chapterLike.length * 2 >= children.length);
      if (!isPart) {
        out.push(entry);
        continue;
      }
      let expanded = expandParts(children);
      let first = expanded.find((child) => Number.isInteger(child.pageIndex));
      if (first && Number.isInteger(entry.pageIndex) && entry.pageIndex < first.pageIndex) {
        expanded[expanded.indexOf(first)] = { ...first, pageIndex: entry.pageIndex };
      }
      out.push(...expanded);
    }
    return out;
  }

  /**
   * Chapters from their opening pages, or null when none can be told apart.
   *
   * @param {Object} source - { pageCount, pages: [{ lines: [{ text, fontSize }], bodyFontSize }] }
   * @param {Object} [options]
   * @param {String} [options.frontMatterTitle]
   * @return {Object[]|null}
   */
  this.chaptersFromHeadings = function ({ pageCount, pages }, { frontMatterTitle } = {}) {
    let starts = [];
    let last = 0;
    (pages || []).forEach((page, pageIndex) => {
      let heading = this.chapterHeading(page);
      // Numbers only go up: a later page that says "Chapter 2" again is a
      // running head or a cross-reference, not a second chapter 2
      if (heading && heading.number > last) {
        last = heading.number;
        starts.push({ title: heading.title, start: pageIndex });
      }
    });
    return finish(starts, pageCount, frontMatterTitle);
  };

  /**
   * The chapter a page opens, if it opens one.
   *
   * @param {Object} page - { lines: [{ text, fontSize }], bodyFontSize }
   * @return {Object|null} { number, title }
   */
  this.chapterHeading = function (page) {
    let lines = page?.lines || [];
    let body = page?.bodyFontSize || 0;
    let large = (line) => !!line && body > 0 && line.fontSize >= body * HEADING_SCALE;
    for (let i = 0; i < lines.length; i++) {
      let text = lines[i].text;
      for (let pattern of HEADING_PATTERNS) {
        let match = text.match(pattern);
        if (!match) {
          continue;
        }
        let number = parseNumber(match[1]);
        let next = lines[i + 1];
        // "CHAPTER 3" in small caps over a large title is an opener too
        if (!number || !(large(lines[i]) || large(next))) {
          continue;
        }
        let title = text;
        if (!match[2].trim() && large(next) && !HEADING_PATTERNS.some((p) => p.test(next.text))) {
          title += ' ' + next.text;
        }
        return { number, title };
      }
    }
    return null;
  };

  function finish(starts, pageCount, frontMatterTitle) {
    if (starts.length < 2) {
      return null;
    }
    let chapters = starts.map((entry, i) => ({
      title: cleanTitle(entry.title) || String(i + 1),
      start: entry.start,
      end: i + 1 < starts.length ? starts[i + 1].start - 1 : pageCount - 1
    }));
    // The pages before the first chapter (cover, contents, preface without
    // a bookmark) are part of the book too; dropping them would lose them
    if (chapters[0].start > 0) {
      chapters.unshift({
        title: frontMatterTitle || 'Front matter',
        start: 0,
        end: chapters[0].start - 1,
        frontMatter: true
      });
    }
    return chapters;
  }

  // An edited volume's bookmarks carry the authors after a bullet:
  // "4 Cognitive Foundations of Game-Based Learning • Richard E. Mayer"
  function cleanTitle(title) {
    return String(title || '').split(/\s+[•·]\s+/)[0].replace(/\s+/g, ' ').trim();
  }

  function parseNumber(raw) {
    let text = String(raw).trim().toLowerCase().
    replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xFEE0));
    if (/^[0-9]+$/.test(text)) {
      return parseInt(text);
    }
    let english = ENGLISH_NUMBERS.indexOf(text);
    if (english > 0) {
      return english;
    }
    if (/^[ivxlc]+$/.test(text)) {
      let values = { i: 1, v: 5, x: 10, l: 50, c: 100 };
      let total = 0;
      for (let i = 0; i < text.length; i++) {
        let value = values[text[i]];
        total += value < (values[text[i + 1]] || 0) ? -value : value;
      }
      return total > 0 ? total : null;
    }
    return parseChinese(text);
  }

  function parseChinese(text) {
    let digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
    let total = 0;
    let current = 0;
    for (let char of text) {
      if (char in digits) {
        current = digits[char];
      } else
      if (char == '十' || char == '百') {
        total += (current || 1) * (char == '十' ? 10 : 100);
        current = 0;
      } else
      {
        return null;
      }
    }
    total += current;
    return total > 0 ? total : null;
  }

  /**
   * "01-Title.pdf": numbered so the folder sorts in reading order.
   *
   * @param {Integer} index - 1-based
   * @param {String} title
   * @param {Integer} total
   * @param {String} [extension]
   * @return {String}
   */
  this.fileName = function (index, title, total, extension = 'pdf') {
    return Zotero.File.getValidFileName(`${this.baseName(index, title, total)}.${extension}`);
  };

  this.baseName = function (index, title, total) {
    let width = Math.max(2, String(total).length);
    let name = cleanTitle(title).
    replace(/[/\\:*?"<>|]/g, ' ').
    replace(/\s+/g, ' ').
    trim().
    slice(0, 80).
    replace(/[\s.]+$/, '');
    return `${String(index).padStart(width, '0')}-${name}`;
  };

  /**
   * A page as the book numbers it, falling back to its place in the file.
   */
  this.pageLabel = function (pageLabels, pageIndex) {
    let label = pageLabels?.[pageIndex];
    return label ? String(label) : String(pageIndex + 1);
  };

  // -- What can be split ------------------------------------------------------

  /**
   * The provenance a chapter attachment was made with, or null for any other item.
   *
   * @param {Zotero.Item} item
   * @return {Object|null} { source, libraryID, start, end, index, title }
   */
  this.provenance = function (item) {
    if (!item?.isAttachment?.()) {
      return null;
    }
    let match = (item.getNote() || '').match(MARKER_RE);
    if (!match) {
      return null;
    }
    try {
      return JSON.parse(match[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
    }
    catch {
      return null;
    }
  };

  /**
   * The book and the file to split for a selected item, or null.
   *
   * @param {Zotero.Item} item - a book, or a PDF or EPUB attachment
   * @return {Object|null} { book, attachment } -- book is null for a standalone file
   */
  this.resolve = function (item) {
    if (!item || item.deleted) {
      return null;
    }
    if (item.isRegularItem()) {
      if (item.itemType != 'book') {
        return null;
      }
      let files = Zotero.Items.get(item.getAttachments()).
      filter((a) => (a.isPDFAttachment() || a.isEPUBAttachment()) && !a.deleted && !this.provenance(a));
      // The stored or linked file, not a link to a web page; a PDF before an
      // EPUB, since its pages are the ones the book is cited by
      let file = files.find((a) => a.isPDFAttachment()) || files[0];
      return file ? { book: item, attachment: file } : null;
    }
    if (!(item.isPDFAttachment() || item.isEPUBAttachment()) || this.provenance(item)) {
      return null;
    }
    let parent = item.parentItem;
    if (parent && parent.itemType != 'book') {
      return null;
    }
    return { book: parent || null, attachment: item };
  };

  /**
   * Whether the item menu offers "Split into chapters" for an item.
   */
  this.canSplit = function (item) {
    return !!this.resolve(item);
  };

  // -- Reading the book ---------------------------------------------------------

  /**
   * The chapters of a book, before anything is written.
   *
   * @param {Zotero.Item} item - a book, or a PDF or EPUB attachment
   * @return {Promise<Object|null>} { book, attachment, path, format: 'pdf'|'epub',
   *     chapters, method: 'outline'|'headings', pageCount, pageLabels, sections }
   *     -- for an EPUB, "pages" are the spine's section documents and sections
   *     their paths; chapters is null when the book has no chapter information;
   *     the whole result is null when there is no file to read
   */
  this.plan = async function (item) {
    let resolved = this.resolve(item);
    if (!resolved) {
      return null;
    }
    let path = await resolved.attachment.getFilePathAsync();
    if (!path) {
      return null;
    }
    let options = { frontMatterTitle: l10n('chapter-split-front-matter') };
    if (resolved.attachment.isEPUBAttachment()) {
      return this.planEPUB(resolved, path, options);
    }
    return withWorker((worker) => this.planPDF(resolved, path, options, worker));
  };

  this.planPDF = async function (resolved, path, options, worker) {
    let outline = await worker.readChapterSource(path, 'getOutline');
    let result = {
      ...resolved,
      path,
      format: 'pdf',
      pageCount: outline.pageCount,
      pageLabels: outline.pageLabels,
      method: 'outline',
      chapters: this.chaptersFromOutline(outline, options)
    };
    if (!result.chapters) {
      let heads = await worker.readChapterSource(path, 'getPageHeads');
      result.method = 'headings';
      result.chapters = this.chaptersFromHeadings(heads, options);
    }
    if (!result.chapters) {
      result.method = null;
    }
    return result;
  };

  /**
   * plan() for an EPUB: its table of contents, then its sections' headings.
   */
  this.planEPUB = async function (resolved, path, options) {
    let epub = openEPUB(path);
    try {
      let spine = await epub.getSpine();
      let indexOf = new Map(spine.map((section, i) => [section.href, i]));
      let toOutline = (entries) => entries.map((entry) => ({
        title: entry.title,
        pageIndex: indexOf.has(entry.href) ? indexOf.get(entry.href) : null,
        items: toOutline(entry.items || [])
      }));
      let result = {
        ...resolved,
        path,
        format: 'epub',
        pageCount: spine.length,
        pageLabels: null,
        sections: spine.map((section) => section.href),
        method: 'outline',
        chapters: this.chaptersFromOutline({
          pageCount: spine.length,
          outline: toOutline(await epub.getTableOfContents())
        }, options)
      };
      if (!result.chapters) {
        let pages = [];
        for (let section of spine) {
          pages.push(this.sectionHead(await epub.getDocument(section.href)));
        }
        result.method = 'headings';
        result.chapters = this.chaptersFromHeadings({ pageCount: spine.length, pages }, options);
      }
      if (!result.chapters) {
        result.method = null;
      }
      return result;
    } finally
    {
      epub.close();
    }
  };

  /**
   * The first lines of an EPUB section, in the shape chapterHeading() reads:
   * a heading element counts as large type, a paragraph as body text.
   *
   * @param {Document} doc
   * @return {Object} { lines: [{ text, fontSize }], bodyFontSize }
   */
  this.sectionHead = function (doc) {
    let body = doc?.getElementsByTagName('body')[0] || doc?.documentElement;
    let lines = [];
    for (let elem of body?.querySelectorAll('h1, h2, h3, h4, h5, h6, p') || []) {
      let text = elem.textContent.replace(/\s+/g, ' ').trim();
      if (!text) {
        continue;
      }
      lines.push({ text, fontSize: EPUB_HEADING_SIZES[elem.localName] || 1 });
      if (lines.length == 4) {
        break;
      }
    }
    return { lines, bodyFontSize: 1 };
  };

  function openEPUB(path) {
    let { EPUB } = ChromeUtils.importESModule('chrome://zotero/content/EPUB.mjs');
    return new EPUB(path);
  }

  /**
   * The chapter attachments already made from this PDF, by page range.
   */
  function existingChapters(plan) {
    // Under the book; for a standalone PDF, related to it (split() relates
    // every chapter to its source both ways)
    let siblings = plan.book ?
    Zotero.Items.get(plan.book.getAttachments()) :
    plan.attachment.relatedItems.
    map((key) => Zotero.Items.getByLibraryAndKey(plan.attachment.libraryID, key)).
    filter(Boolean);
    let out = new Map();
    for (let item of siblings) {
      let p = Zotero.ChapterSplit.provenance(item);
      if (p && !item.deleted && p.source == plan.attachment.key) {
        out.set(`${p.start}-${p.end}`, item);
      }
    }
    return out;
  }

  // -- Writing the chapters -----------------------------------------------------

  /**
   * Where the chapter files go when the book is in a project, or null.
   *
   * The project that already holds the book's PDF if there is one, then the
   * one being looked at, then the first the book is in -- the same "a PDF
   * lives in one project" rule the project folders follow.
   */
  this.projectFor = async function (plan, { collection } = {}) {
    if (!Zotero.Projects?.getRoot?.()) {
      return null;
    }
    let owner = plan.book || plan.attachment;
    let projects = [];
    for (let id of owner.getCollections()) {
      let project = Zotero.Projects.projectFor(Zotero.Collections.get(id));
      if (project && !projects.includes(project)) {
        projects.push(project);
      }
    }
    if (!projects.length) {
      return null;
    }
    let holding = projects.find((project) => {
      let folder = Zotero.Projects.folderFor(project);
      return folder && plan.path.startsWith(folder + '/');
    });
    let current = collection && Zotero.Projects.projectFor(collection);
    return holding || projects.find((p) => p == current) || projects[0];
  };

  /**
   * Cut the book and add each chapter to the library.
   *
   * Chapters already cut from this PDF at the same pages are left as they
   * are, so running it again after a failure finishes the job instead of
   * doubling it.
   *
   * @param {Object} plan - from plan()
   * @param {Object} [options]
   * @param {Zotero.Collection} [options.collection] - the collection being viewed
   * @param {Function} [options.onProgress] - ({ done, total, title })
   * @return {Promise<Object>} { created: Zotero.Item[], skipped: Zotero.Item[], folder }
   */
  this.split = async function (plan, { collection, onProgress } = {}) {
    if (!plan?.chapters?.length) {
      throw new Error('ChapterSplit: no chapters to split');
    }
    let { book, attachment, chapters } = plan;
    let format = FORMATS[plan.format] || FORMATS.pdf;
    let existing = existingChapters(plan);
    let project = await this.projectFor(plan, { collection });
    let folder = null;
    if (project) {
      folder = PathUtils.join(await Zotero.Projects.ensureItemFolder(book || attachment, project), 'chapters');
      await IOUtils.makeDirectory(folder, { createAncestors: true, ignoreExisting: true });
    }
    let bookTitle = (book || attachment).getDisplayTitle();
    let created = [];
    let skipped = [];
    let epub = plan.format == 'epub' ? openEPUB(plan.path) : null;
    let worker = epub ? null : Zotero.PDFWorker.spawn();
    try {
      for (let i = 0; i < chapters.length; i++) {
        let chapter = chapters[i];
        let index = i + 1;
        onProgress?.({ done: i, total: chapters.length, title: chapter.title });
        let already = existing.get(`${chapter.start}-${chapter.end}`);
        if (already) {
          skipped.push(already);
          continue;
        }
        let pages = [];
        for (let p = chapter.start; p <= chapter.end; p++) {
          pages.push(p);
        }
        let name = this.fileName(index, chapter.title, chapters.length, format.extension);
        let title = this.baseName(index, chapter.title, chapters.length);
        let write = async (file) => {
          if (epub) {
            await epub.extractSections(pages, file, {
              title: `${chapter.title} — ${bookTitle}`,
              identifierSuffix: `#chapter-${index}`
            });
          } else
          {
            await IOUtils.write(file, await worker.extractPages(plan.path, pages));
          }
        };
        let item;
        if (folder) {
          let file = await uniquePath(folder, name);
          await write(file);
          item = await Zotero.Attachments.linkFromFile({
            file,
            parentItemID: book?.id,
            collections: book ? undefined : attachment.getCollections(),
            title,
            contentType: format.contentType,
            index: false
          });
        } else
        {
          let dir = await Zotero.Attachments.createTemporaryStorageDirectory();
          let file = PathUtils.join(dir.path, name);
          try {
            await write(file);
            item = await Zotero.Attachments.importFromFile({
              file,
              libraryID: attachment.libraryID,
              parentItemID: book?.id,
              collections: book ? undefined : attachment.getCollections(),
              title,
              contentType: format.contentType,
              index: false
            });
          } finally
          {
            await IOUtils.remove(dir.path, { recursive: true, ignoreAbsent: true });
          }
        }
        let provenance = {
          source: attachment.key,
          libraryID: attachment.libraryID,
          book: book?.key || null,
          index,
          title: chapter.title,
          start: chapter.start,
          end: chapter.end,
          method: plan.method
        };
        if (epub) {
          provenance.format = 'epub';
          provenance.firstSection = plan.sections[chapter.start];
          provenance.lastSection = plan.sections[chapter.end];
        } else
        {
          provenance.firstPage = this.pageLabel(plan.pageLabels, chapter.start);
          provenance.lastPage = this.pageLabel(plan.pageLabels, chapter.end);
        }
        item.setNote(provenanceNote(provenance, bookTitle));
        item.addRelatedItem(attachment);
        await item.saveTx();
        attachment.addRelatedItem(item);
        await attachment.saveTx();
        await Zotero.AI?.Ledger?.record({
          actor: Zotero.AI.Ledger.actors.human(),
          action: 'split',
          inputs: [epub ? `item:${attachment.key}` : `item:${attachment.key}#p${chapter.start + 1}`],
          outputs: [`item:${item.key}`],
          data: provenance,
          libraryID: attachment.libraryID
        });
        created.push(item);
      }
    } finally
    {
      epub?.close();
      worker?.terminate();
    }
    // Indexed after, not during: importing waits for indexing, and the index
    // queue is the shared worker's, behind whatever it is busy with
    if (created.length) {
      Zotero.Fulltext.indexItems(created.map((item) => item.id)).catch((e) => Zotero.logError(e));
    }
    onProgress?.({ done: chapters.length, total: chapters.length });
    return { created, skipped, folder };
  };

  function provenanceNote(provenance, bookTitle) {
    let escape = (s) => Zotero.Utilities.htmlSpecialChars(String(s));
    let data = escape(JSON.stringify(provenance));
    let sentence = l10n(provenance.format == 'epub' ? 'chapter-split-provenance-epub' : 'chapter-split-provenance', {
      book: bookTitle,
      first: provenance.firstPage,
      last: provenance.lastPage,
      start: provenance.start + 1,
      end: provenance.end + 1
    });
    return `<div ${MARKER_ATTR}="${data}"><p>${escape(sentence)}</p></div>`;
  }

  async function uniquePath(dir, name) {
    let path = PathUtils.join(dir, name);
    let dot = name.lastIndexOf('.');
    let n = 2;
    while (await IOUtils.exists(path)) {
      path = PathUtils.join(dir, `${name.slice(0, dot)}-${n++}${name.slice(dot)}`);
    }
    return path;
  }

  // -- The command ------------------------------------------------------------

  /**
   * Read the book, show the chapters, split on yes.
   *
   * @param {Window} win - the main window
   * @param {Zotero.Item} item
   * @return {Promise<Object|null>} split()'s result, or null when nothing was split
   */
  this.run = async function (win, item) {
    let key = this.resolve(item)?.attachment.id;
    if (running.has(key)) {
      await alert(win, l10n('chapter-split-title'), l10n('chapter-split-busy'));
      return null;
    }
    running.add(key);
    try {
      return await runSplit.call(this, win, item);
    } finally
    {
      running.delete(key);
    }
  };

  async function runSplit(win, item) {
    let plan;
    try {
      plan = await this.plan(item);
    }
    catch (e) {
      Zotero.logError(e);
      await alert(win, l10n('chapter-split-failed'), String(e.message || e));
      return null;
    }
    if (!plan) {
      await alert(win, l10n('chapter-split-title'), l10n('chapter-split-no-file'));
      return null;
    }
    let epub = plan.format == 'epub';
    if (!plan.chapters) {
      await alert(win, l10n('chapter-split-title'), l10n(epub ? 'chapter-split-no-chapters-epub' : 'chapter-split-no-chapters'));
      return null;
    }
    let existing = existingChapters(plan);
    let confirmed = await Zotero.AF.Dialog.show(win, {
      title: l10n('chapter-split-preview-title', {
        title: (plan.book || plan.attachment).getDisplayTitle()
      }),
      message: l10n(`chapter-split-${epub ? 'epub-' : ''}preview-from-${plan.method}`, { count: plan.chapters.length }),
      content: this.previewList(win.document, plan, existing),
      accept: l10n('chapter-split-accept')
    });
    if (!confirmed) {
      return null;
    }
    let progress = new Zotero.ProgressWindow({ window: win });
    progress.changeHeadline(l10n('chapter-split-title'));
    let line = new progress.ItemProgress((FORMATS[plan.format] || FORMATS.pdf).icon, '');
    progress.show();
    try {
      let collection = win.ZoteroPane?.getSelectedCollection?.() || null;
      let result = await this.split(plan, {
        collection,
        onProgress: ({ done, total, title }) => {
          line.setText(title || '');
          line.setProgress(Math.round(done / total * 100));
        }
      });
      line.setText(l10n('chapter-split-done', { count: result.created.length }));
      line.setProgress(100);
      progress.startCloseTimer(4000);
      if (plan.book && win.ZoteroPane) {
        await win.ZoteroPane.selectItem(plan.book.id);
        // The book is the selection now; the item tree opens selected rows, not rows by index
        win.ZoteroPane.itemsView?.expandSelectedRows();
      }
      return result;
    }
    catch (e) {
      Zotero.logError(e);
      progress.close();
      await alert(win, l10n('chapter-split-failed'), String(e.message || e));
      return null;
    }
  }

  /**
   * The preview: number, title and pages of every chapter.
   */
  this.previewList = function (doc, plan, existing = new Map()) {
    const HTML = 'http://www.w3.org/1999/xhtml';
    let list = doc.createElementNS(HTML, 'ol');
    list.className = 'af-chapter-preview';
    plan.chapters.forEach((chapter, i) => {
      let row = doc.createElementNS(HTML, 'li');
      row.className = 'af-chapter-preview-row';
      let number = doc.createElementNS(HTML, 'span');
      number.className = 'af-chapter-preview-number';
      number.textContent = String(i + 1).padStart(2, '0');
      let title = doc.createElementNS(HTML, 'span');
      title.className = 'af-chapter-preview-title';
      title.textContent = chapter.title;
      let pages = doc.createElementNS(HTML, 'span');
      pages.className = 'af-chapter-preview-pages';
      let first = this.pageLabel(plan.pageLabels, chapter.start);
      let last = this.pageLabel(plan.pageLabels, chapter.end);
      // An EPUB's sections have no numbers a reader would know; say how many
      let unit = plan.format == 'epub' ? 'sections' : 'pages';
      let done = existing.has(`${chapter.start}-${chapter.end}`) ? '-done' : '';
      pages.textContent = l10n(`chapter-split-preview-${unit}${done}`, { first, last, count: chapter.end - chapter.start + 1 });
      row.append(number, title, pages);
      list.append(row);
    });
    return list;
  };

  async function alert(win, title, message) {
    if (Zotero.AF?.Dialog && win?.document) {
      await Zotero.AF.Dialog.show(win, { title, message, cancel: false });
    } else
    {
      Services.prompt.alert(win, title, message);
    }
  }
}();
