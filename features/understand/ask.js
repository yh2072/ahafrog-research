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
 * A question answered by searching, in three steps: plan, retrieve and answer
 * each search, then combine.
 *
 * Ported from Open Notebook's ask graph. The reason it isn't just a chat turn is
 * scale: chat sends the documents and lets the model read them, which stops
 * working somewhere around a dozen papers. Ask never sends a document -- it
 * sends passages that retrieval selected, so the size of the library stops
 * mattering and only the size of the answer does.
 *
 * The cost of that is a question the retrieval can't reach is simply not
 * answered, where chat would have found it by reading. The two are complements,
 * and the notebook offers both.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.Ask = new function () {
  // Passages retrieved per search. Enough to answer from, few enough that a
  // weak match can't crowd out a strong one in the same prompt
  const PASSAGES_PER_SEARCH = 8;

  const MAX_SEARCHES = 4;
  const MAX_OUTPUT_TOKENS = 4096;

  /**
   * The items an ask should search, for a surface that has a project.
   *
   * Read from the database rather than collection.getChildItems(): that call
   * reaches for every item object and throws when they are not loaded, which
   * is the trap that left the home screen blank at launch. run() wants IDs, so
   * there is no reason to materialise the items at all.
   *
   * @param {Zotero.Collection|null} collection
   * @return {Promise<Integer[]>}
   */
  this.scopeItemIDs = async function (collection) {
    if (!collection) {
      return [];
    }
    return Zotero.DB.columnQueryAsync(
      "SELECT itemID FROM collectionItems WHERE collectionID=? " +
      "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
      [collection.id]
    );
  };

  /**
   * Ask the project's literature a question and get it back as note HTML.
   *
   * One entry point, called from every surface that can hold the answer -- the
   * note editor and the canvas today. The alternative was for each surface to
   * wire up prompting, scoping, running and rendering for itself, which is how
   * an app ends up with two AI features that disagree about what "my project"
   * means and render citations differently.
   *
   * Returns null when the user cancels or there is nothing to read; the caller
   * decides how to say so, because a note says it in the document and a canvas
   * says it on the board.
   *
   * @param {Object} options
   * @param {Window} options.window - for the prompt and for context resolution
   * @param {Integer} options.libraryID - whose citations to resolve against
   * @param {Zotero.Collection} [options.collection] - explicit scope
   * @param {Function} [options.onStatus] - (stringID) as it proceeds
   * @return {Promise<Object|null>} { html, question }
   */
  this.runForSurface = async function ({ window: win, libraryID, collection, onStatus }) {
    win = win || Zotero.getMainWindow();
    let say = async (id) => {
      try {
        return await win.document.l10n.formatValue(id);
      }
      catch {
        // A missing string must not stop the ask; the id at least says
        // which string to add
        return id;
      }
    };

    // The app's own dialog, in this window -- not Services.prompt. That one
    // is a separate native window that spins a nested event loop while the
    // note's message handler waits on it; asked from the note, its field
    // showed a caret but took no typing. An HTML <dialog> in the window's top
    // layer takes the keyboard and the IME like any field in the app
    let title = await say('note-ask-title');
    let answer = await Zotero.AF.Dialog.show(win, {
      title,
      message: await say('note-ask-prompt'),
      fields: [{ id: 'question' }],
    });
    let question = String(answer?.question || '').trim();
    if (!question) {
      return null;
    }

    // The app's one resolver, so "my project" means here what it means on
    // the home screen and in the design workspace
    collection = collection || Zotero.Projects?.contextFor(win) || null;
    let itemIDs = await this.scopeItemIDs(collection);
    if (!itemIDs.length) {
      await Zotero.AF.Dialog.show(win, {
        title,
        message: await say('note-ask-no-scope'),
        cancel: false,
      });
      return null;
    }

    onStatus?.('note-ask-working');
    let result = await this.run(itemIDs, question);
    return {
      question,
      html: Zotero.AI.Markdown.toNoteHTML(result.answer, {
        index: result.index,
        libraryID
      })
    };
  };

  /**
   * @param {Integer[]} itemIDs - the library subset to search
   * @param {String} question
   * @param {Object} [options]
   * @param {Function} [options.onPhase] - (phase, detail) as the run proceeds,
   *     so the UI can say what it is doing during a long multi-step answer
   * @param {Function} [options.onToken] - streams the final answer only
   * @param {AbortSignal} [options.signal]
   * @return {Promise<Object>} { answer, index, reasoning, searches }
   */
  this.run = async function (itemIDs, question, options = {}) {
    let { onPhase = () => {}, onToken, signal } = options;

    onPhase('planning');
    let strategy = await _planStrategy(question, signal);

    onPhase('searching', { searches: strategy.searches.length });

    // The index every citation in the final answer resolves against. Built
    // from what retrieval actually returned, so an ID the model invents --
    // including one for a real item that no search surfaced -- resolves to
    // nothing and renders as text
    let index = new Map();

    // Searches run concurrently: each is an independent retrieval plus one
    // completion, and running them in series would multiply the wait by the
    // number of angles the question needed
    let partials = await Promise.all(strategy.searches.map(
      (search) => _runSearch({ question, search, itemIDs, index, signal })
    ));

    let answered = partials.filter((p) => p.answer);
    if (!answered.length) {
      throw new Error(
        "Nothing in these items matched the question closely enough to answer from."
      );
    }

    onPhase('answering');

    let vision = { parts: [], legend: '', hasFigures: false };
    try {
      onPhase('figures');
      let figCtx = await Zotero.AI.MainFigures.buildContext(
        Zotero.Items.get(itemIDs),
        { signal }
      );
      figCtx.registerIn(index);
      if (Zotero.AI.MainFigures.shouldAttachFigures(question)) {
        vision = figCtx.vision;
      }
    }
    catch (e) {
      if (e?.name === 'AbortError') {
        throw e;
      }
      Zotero.debug('AI.Ask: main-figure buildContext failed: ' + e);
    }
    let userContent = vision.hasFigures ?
    [
    { type: 'text', text: `${vision.legend}\n\n# QUESTION\n\n${question}` },
    ...vision.parts] :

    question;

    let systemContent = Zotero.AI.Prompts.askFinal({
      question,
      reasoning: strategy.reasoning,
      answers: answered.
      map((p) => `## Search: ${p.term}\n\n${p.answer}`).
      join('\n\n')
    });
    if (vision.hasFigures) {
      systemContent += `\n\n# FIGURE CITATIONS\n\n${Zotero.AI.Prompts.FIGURE_CITATION_RULE}`;
    }

    let answer = await Zotero.AI.Provider.chat({
      messages: [{
        role: 'system',
        content: systemContent
      }, { role: 'user', content: userContent }],
      maxTokens: MAX_OUTPUT_TOKENS,
      onToken,
      signal
    });

    return {
      answer: Zotero.AI.Chat.stripThinking(answer),
      index,
      reasoning: strategy.reasoning,
      searches: strategy.searches
    };
  };

  /**
   * Step one: ask for a search plan.
   *
   * A model asked for JSON will sometimes wrap it in a code fence or add a
   * sentence in front regardless of instructions, so the response is scanned
   * for an object rather than parsed whole. A plan that still can't be read
   * falls back to searching for the question itself, which is a worse plan but
   * a working one.
   */
  async function _planStrategy(question, signal) {
    let raw = await Zotero.AI.Provider.chat({
      messages: [
      { role: 'system', content: Zotero.AI.Prompts.askStrategy(question) },
      { role: 'user', content: question }],

      maxTokens: 1024,
      signal
    });

    let parsed = _parseStrategy(Zotero.AI.Chat.stripThinking(raw));
    if (!parsed) {
      Zotero.debug('AI: could not read a search plan; searching the question itself', 2);
      return {
        reasoning: 'Searched the question directly.',
        searches: [{ term: question, instructions: 'Answer the question.' }]
      };
    }
    return parsed;
  }

  function _parseStrategy(text) {
    let start = text.indexOf('{');
    let end = text.lastIndexOf('}');
    if (start === -1 || end <= start) {
      return null;
    }
    let parsed;
    try {
      parsed = JSON.parse(text.slice(start, end + 1));
    }
    catch {
      return null;
    }
    if (!Array.isArray(parsed.searches)) {
      return null;
    }
    let searches = parsed.searches.
    filter((s) => s && typeof s.term === 'string' && s.term.trim()).
    slice(0, MAX_SEARCHES).
    map((s) => ({
      term: s.term.trim(),
      instructions: (s.instructions || 'Answer from these passages.').trim()
    }));
    return searches.length ?
    { reasoning: String(parsed.reasoning || ''), searches } :
    null;
  }

  /**
   * Steps two: retrieve for one search, then answer from what came back.
   */
  async function _runSearch({ question, search, itemIDs, index, signal }) {
    let hits;
    try {
      let result = await Zotero.AI.Retrieval.retrieve(search.term, itemIDs, {
        limit: PASSAGES_PER_SEARCH,
        signal
      });
      hits = result.passages;
      for (let [id, meta] of result.index) {
        // Two searches can land on the same page; keep both passages
        let had = index.get(id);
        index.set(id, meta);
        for (let text of had?.passages || []) {
          Zotero.AI.Retrieval.addPassage(meta, text);
        }
      }
    }
    catch (e) {
      if (e.name === 'AbortError' || e instanceof Zotero.HTTP.CancelledException) {
        throw e;
      }
      // One search failing shouldn't lose the others' answers
      Zotero.logError(e);
      return { term: search.term, answer: null };
    }

    if (!hits.length) {
      return { term: search.term, answer: null };
    }

    let blocks = [];
    for (let hit of hits) {
      let item = Zotero.Items.get(hit.itemID);
      if (!item) {
        continue;
      }
      let id = hit.page ? `item:${item.key}#p${hit.page}` : `item:${item.key}`;
      if (!index.has(id)) {
        index.set(id, {
          type: 'item',
          key: item.key,
          itemID: item.id,
          page: hit.page || null
        });
      }
      blocks.push(
        `## [${id}] ${item.getDisplayTitle()}` + (
        hit.page ? ` (page ${hit.page})` : '') +
        `\n\n${hit.text}`
      );
    }

    let answer = await Zotero.AI.Provider.chat({
      messages: [
      {
        role: 'system',
        content: Zotero.AI.Prompts.askPartial({
          question,
          term: search.term,
          instructions: search.instructions,
          results: blocks.join('\n\n')
        })
      },
      { role: 'user', content: search.term }],

      maxTokens: 1500,
      signal
    });

    return {
      term: search.term,
      answer: Zotero.AI.Chat.stripThinking(answer)
    };
  }

  /**
   * Resolve a citation from an Ask answer.
   *
   * @param {String} id
   * @param {Map} index - from run()
   * @param {Integer} libraryID
   * @return {Object|null}
   */
  this.resolveCitation = function (id, index, libraryID) {
    return Zotero.AI.Context.resolveCitation(id, index, libraryID);
  };
}();
