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
 * Convert: turn papers (a selection, or a whole collection) into a deliverable.
 *
 * The right-click way into what Studio and Office already do. Nothing here
 * renders a slide or writes a .docx: a presentation is a Studio deck grounded
 * in the papers (exported to .pptx from Studio), and a document is AI-written
 * HTML handed to Office, which converts it to .docx in the project's office/
 * folder and opens it for editing.
 *
 * @namespace
 */
Zotero.Convert = new function () {
  // The model sees each paper's text up to this much, and all of them up to
  // the total -- enough for methods and results, not enough to blow a
  // context window on a twenty-paper collection
  const MAX_CHARS_PER_PAPER = 12000;
  const MAX_CHARS_TOTAL = 60000;

  /**
   * The papers a conversion works from.
   *
   * @param {Zotero.Item[]} items - selection; empty means the whole collection
   * @param {Zotero.Collection} [collection]
   * @return {Zotero.Item[]}
   */
  this.papersFor = function (items, collection) {
    let papers = (items || []).filter((item) => item.isRegularItem() && !item.isFeedItem);
    if (!papers.length && collection) {
      papers = collection.getChildItems(false, false).
      filter((item) => item.isRegularItem());
    }
    return papers;
  };

  /**
   * Where a document lands: the collection in view, else the first one the
   * papers share. A document belongs to a project, and a project is a folder.
   *
   * @param {Zotero.Item[]} items
   * @param {Zotero.Collection} [collection]
   * @return {Zotero.Collection|null}
   */
  this.collectionFor = function (items, collection) {
    if (collection) {
      return collection;
    }
    for (let item of items) {
      let ids = item.getCollections();
      if (ids.length) {
        return Zotero.Collections.get(ids[0]);
      }
    }
    return null;
  };

  /**
   * A Studio deck grounded in the papers. Studio exports it as .pptx.
   */
  this.toPresentation = async function ({ items, collection, window: win }) {
    win = win || Zotero.getMainWindow();
    // No daemon guard: openStudioDeckFor opens Studio proper when the daemon
    // is up and falls back to the native workspace when it is not, so there is
    // nothing to refuse here. This used to answer "Studio is unavailable" on a
    // path that would have worked
    let papers = (items || []).filter((item) => item.isRegularItem());
    if (!papers.length && !collection) {
      throw new Error(await win.document.l10n.formatValue('ai-convert-no-papers'));
    }
    // The papers' project goes along with them, so the deck is made in the
    // project -- its notes, canvases and data -- not from the papers alone
    return win.ZoteroPane.openStudioDeckFor(papers, this.collectionFor(papers, collection));
  };

  /**
   * A document from the papers, written by the local agent.
   *
   * Opens a new .docx in the project's office/ folder with its AI panel
   * open and the request written out, so the user sees -- and can change --
   * what is asked before anything runs. The agent works from the papers'
   * text and main figures and writes into that file. Without the agent
   * runtime, falls back to one model call (_toDocumentOneShot).
   *
   * @param {Object} options
   * @param {Zotero.Item[]} options.items
   * @param {Zotero.Collection} [options.collection]
   * @param {'report'|'review'} [options.style]
   * @param {Window} [options.window]
   */
  this.toDocument = async function ({ items, collection, style = 'report', window: win }) {
    win = win || Zotero.getMainWindow();
    let papers = this.papersFor(items, collection);
    if (!papers.length) {
      throw new Error(await win.document.l10n.formatValue('ai-convert-no-papers'));
    }
    let target = this.collectionFor(papers, collection);
    if (!target) {
      throw new Error(await win.document.l10n.formatValue('ai-convert-no-collection'));
    }
    if (!Zotero.Studio?.Daemon?.isAvailable?.() || !Zotero.AF?.AgentPanel) {
      return this._toDocumentOneShot({ papers, collection, target, style, win });
    }
    let l10n = win.document.l10n;
    let title = papers.length == 1 && !collection ? papers[0].getDisplayTitle() : target.name;
    title = (await l10n.formatValue(style == 'review' ? 'agent-suggest-doc-review' : 'agent-suggest-doc-report')) +
    ' -- ' + title;
    let instance = await Zotero.Office.create(target, 'doc', title.slice(0, 80), win);
    let prompt = await l10n.formatValue(style == 'review' ?
    'agent-suggest-doc-review-prompt' :
    'agent-suggest-doc-report-prompt');
    // A chosen subset, named, so the agent does not write about the whole
    // project when the user picked three papers
    let all = collection ? this.papersFor([], collection) : [];
    if (!collection || papers.length < all.length) {
      prompt += '\n\n' + (await l10n.formatValue('agent-convert-papers')) +
      '\n' + papers.map((p) => '- ' + p.getDisplayTitle()).join('\n');
    }
    instance.toggleAgent?.(true);
    instance.agent?.prefill(prompt, { writeIntoFile: true });
    return instance;
  };

  this._toDocumentOneShot = async function ({ papers, collection, target, style, win }) {
    let progress = new Zotero.ProgressWindow({ closeOnClick: false });
    progress.changeHeadline(await win.document.l10n.formatValue('ai-convert-writing'));
    progress.addDescription(papers.length == 1 ?
    papers[0].getDisplayTitle() :
    collection ? collection.name : papers.length + ' papers');
    progress.show();
    try {
      let sources = await this._sources(papers);
      let html = await this._write(sources, style);
      let title = papers.length == 1 ?
      papers[0].getDisplayTitle() :
      collection?.name || target.name;
      title = (style == 'review' ? 'Review -- ' : 'Report -- ') + title;
      let path = await Zotero.Office._freePath(target, title.slice(0, 80),
      Zotero.Office.KINDS.doc.ext);
      await IOUtils.writeUTF8(path, '');
      let bytes = new TextEncoder().encode(html);
      return await Zotero.Office.open({
        file: path,
        collection: target,
        window: win,
        importData: { format: 'html', bytes }
      });
    } finally
    {
      progress.close();
    }
  };

  /**
   * Each paper as the model will see it: citation line, abstract and as much
   * indexed full text as the budget allows.
   */
  this._sources = async function (papers) {
    await Zotero.Items.loadDataTypes(papers);
    let budget = MAX_CHARS_TOTAL;
    let perPaper = Math.min(MAX_CHARS_PER_PAPER, Math.floor(MAX_CHARS_TOTAL / papers.length));
    let out = [];
    for (let item of papers) {
      let creators = item.getCreators();
      let author = creators.length ?
      creators[0].lastName + (creators.length > 1 ? ' et al.' : '') :
      '';
      let year = (item.getField('date', true, true) || '').slice(0, 4);
      let text = '';
      try {
        let attachment = await item.getBestAttachment();
        if (attachment) {
          let cache = Zotero.Fulltext.getItemCacheFile(attachment).path;
          if (await IOUtils.exists(cache)) {
            text = await IOUtils.readUTF8(cache);
          }
        }
      }
      catch (e) {
        Zotero.debug('Convert: no full text for ' + item.key + ' -- ' + e);
      }
      text = text.replace(/\s+/g, ' ').trim().slice(0, Math.min(perPaper, budget));
      budget -= text.length;
      out.push({
        title: item.getDisplayTitle(),
        cite: [author, year].filter(Boolean).join(', '),
        abstract: item.getField('abstractNote') || '',
        text
      });
    }
    return out;
  };

  /**
   * What the model is asked to write. The shape of the document is decided
   * here, so this is the place to tune it.
   *
   * @param {'report'|'review'} style
   * @param {Boolean} zh - write in Simplified Chinese
   * @return {String}
   */
  this._brief = function (style, zh) {
    let lang = zh ? 'Simplified Chinese' : 'English';
    let shape = style == 'review' ?
    'a literature review: an introduction framing the shared question, ' +
    'thematic sections that compare the papers (not one section per paper), ' +
    'a section on gaps and open questions, and a conclusion' :
    'a structured report: a short overview, then for each paper its question, ' +
    'method, key results (with numbers where the text gives them) and ' +
    'limitations, then a synthesis of what the papers say together';
    return `Write ${shape}, in ${lang}, from the papers below.\n` +
    'Work only from the text given; do not invent results, numbers or references.\n' +
    'Cite in-text as (Author, Year) using the citation given for each paper, ' +
    'and end with a References list of those papers.\n' +
    'Return only the document body as HTML using <h1>, <h2>, <h3>, <p>, <ul>, ' +
    '<ol>, <li>, <strong>, <em>, <blockquote> and <table>. ' +
    'No <html>, <head>, <body>, <style>, scripts or Markdown.';
  };

  this._write = async function (sources, style) {
    let zh = /^zh/i.test(Zotero.AF?.I18n?.surfaceLocale?.() || Zotero.locale || '');
    let user = this._brief(style, zh) + '\n';
    for (let [i, s] of sources.entries()) {
      user += `\n=== Paper ${i + 1}: ${s.title}` + (
      s.cite ? ` (${s.cite})` : '') + ' ===\n';
      if (s.abstract) {
        user += 'Abstract: ' + s.abstract + '\n';
      }
      user += s.text ? 'Text: ' + s.text + '\n' : 'Text: not indexed -- use the abstract only.\n';
    }
    let reply = await Zotero.AI.Provider.chat({
      messages: [
      { role: 'system', content: 'You are a careful research writer. ' +
        'You write documents that are faithful to their sources.' },
      { role: 'user', content: user }],

      temperature: 0.3,
      surface: 'office'
    });
    return this._cleanHTML(String(reply || ''));
  };

  // Models wrap HTML in code fences and sometimes a full page; Office's
  // importer wants a body fragment
  this._cleanHTML = function (reply) {
    let html = reply.trim().
    replace(/^```(?:html)?\s*/i, '').
    replace(/```\s*$/, '').
    trim();
    let body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
    if (body) {
      html = body[1];
    }
    html = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '');
    if (!html) {
      throw new Error('Convert: empty AI reply');
    }
    return '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>' +
    html + '</body></html>';
  };
}();
