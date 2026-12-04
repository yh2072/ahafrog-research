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
 * Interactive reading: short exercises on what was just read, one at a time,
 * the way a language app drills vocabulary -- multiple choice, true/false,
 * fill-in-the-blank, putting steps in order, and flashcards.
 *
 * Two ways in, both off the reader's own extension points (the reader ships
 * prebuilt, so its source isn't where features go):
 * - Select a passage -> 练习 in the selection popup, beside 改写 and 翻译
 * - Right-click the page -> 练习整篇文献, for the whole paper
 *
 * The model writes the exercises as JSON; parse() keeps only well-formed
 * ones, so a sloppy reply loses an exercise rather than breaking the panel.
 * The panel is a popover in the chrome window like the paraphrase panel, so
 * clicking back into the page to look something up doesn't close it.
 *
 * A missed exercise comes back once at the end of the round; flashcards
 * marked "still learning" do too. Finished rounds can be saved to the
 * paper's notes as a study sheet.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.ReaderPractice = new function () {
  const HTML = 'http://www.w3.org/1999/xhtml';
  const PANEL_CLASS = 'af-practice';
  const NOTE_TAG = 'AI 练习';
  const TYPES = ['mcq', 'truefalse', 'cloze', 'order', 'flashcard'];
  // A passage longer than this is cut, and the panel says so
  const MAX_PASSAGE_CHARS = 6000;
  // The whole paper: enough for a long article's body without sending a
  // book; later sections are dropped rather than the request failing
  const MAX_PAPER_CHARS = 60000;
  const BLANK = /_{3,}/g;
  // A missed exercise comes back at most this many times in one round
  const MAX_RETRIES = 1;

  var _registered = false;

  this.init = function () {
    if (_registered || !Zotero.Reader?.registerEventListener) {
      return;
    }
    Zotero.Reader.registerEventListener('renderTextSelectionPopup', _onRenderPopup);
    Zotero.Reader.registerEventListener('createViewContextMenu', _onViewContextMenu);
    _registered = true;
  };

  this.destroy = function () {
    if (_registered) {
      Zotero.Reader.unregisterEventListener('renderTextSelectionPopup', _onRenderPopup);
      Zotero.Reader.unregisterEventListener('createViewContextMenu', _onViewContextMenu);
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
    button.className = 'af-reader-action af-practice-action';
    button.textContent = _t('reader-af-practice');
    // The popup's params belong to the reader's window; a plain copy is
    // what outlives the popup
    let annotation = JSON.parse(JSON.stringify(params.annotation));
    button.addEventListener('click', () => {
      Zotero.AI.ReaderPractice.open({ reader, scope: 'passage', annotation }).
      catch((e) => Zotero.logError(e));
    });
    row.append(button);
    append(row);
  }

  function _onViewContextMenu(event) {
    let reader = event.reader;
    if (!reader?.itemID) {
      return;
    }
    // An item object, not a XUL menuitem: the reader's own menu component
    // can draw objects, while one XUL element sends the whole menu back
    // to the unstyled platform menu (Zotero.AF.ReaderTheme.canDrawMenu)
    let paragraph = Zotero.AI.ReaderPractice.paragraphAt(reader,
    event.params?.pagePosition || event.params?.position);
    if (paragraph) {
      event.append({
        label: _t('reader-af-practice-paragraph'),
        onCommand: () => {
          Zotero.AI.ReaderPractice.open({ reader, scope: 'passage', annotation: paragraph }).
          catch((e) => Zotero.logError(e));
        }
      });
    }
    event.append({
      label: _t('reader-af-practice-paper'),
      onCommand: () => {
        Zotero.AI.ReaderPractice.open({ reader, scope: 'paper' }).
        catch((e) => Zotero.logError(e));
      }
    });
  }

  // -- Picking a paragraph -----------------------------------------------

  // Shorter than this (a heading, a caption line) and the paragraphs after it
  // come along too, so there is something to ask about
  const MIN_PARAGRAPH_CHARS = 160;
  // Farther than this from any text (PDF points) and the click was on a
  // figure or a margin, not on a paragraph
  const MAX_PARAGRAPH_DISTANCE = 24;

  /**
   * The paragraph under a point on a PDF page, from the reader's own text
   * extraction: each char carries paragraphBreakAfter, so the paragraph is
   * the run of chars between two breaks around the char nearest the point.
   *
   * @param {Zotero.ReaderInstance} reader
   * @param {Object} position - { pageIndex, rects: [[x1, y1, x2, y2]] } in PDF coordinates
   * @return {Object|null} an annotation-like { text, pageLabel, position }
   */
  this.paragraphAt = function (reader, position) {
    let view = reader?._internalReader?._primaryView;
    let pageIndex = position?.pageIndex;
    let chars = view?._pdfPages?.[pageIndex]?.chars;
    let point = position?.rects?.[0];
    if (!chars?.length || !point) {
      return null;
    }
    let px = (point[0] + point[2]) / 2;
    let py = (point[1] + point[3]) / 2;
    let nearest = -1;
    let nearestDistance = Infinity;
    for (let i = 0; i < chars.length; i++) {
      let rect = chars[i].inlineRect || chars[i].rect;
      if (chars[i].ignorable || !rect) {
        continue;
      }
      let dx = Math.max(rect[0] - px, 0, px - rect[2]);
      let dy = Math.max(rect[1] - py, 0, py - rect[3]);
      let distance = Math.hypot(dx, dy);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = i;
      }
    }
    if (nearest < 0 || nearestDistance > MAX_PARAGRAPH_DISTANCE) {
      return null;
    }
    let start = nearest;
    while (start > 0 && !chars[start - 1].paragraphBreakAfter) {
      start--;
    }
    let end = nearest;
    let text = '';
    while (true) {
      while (end < chars.length - 1 && !chars[end].paragraphBreakAfter) {
        end++;
      }
      text = _textFromChars(chars.slice(start, end + 1));
      if (text.length >= MIN_PARAGRAPH_CHARS || end >= chars.length - 1) {
        break;
      }
      end++;
    }
    if (!text) {
      return null;
    }
    let rects = chars.slice(start, end + 1).
    map((x) => x.inlineRect || x.rect).
    filter(Boolean);
    return {
      text,
      pageLabel: view._pageLabels?.[pageIndex] || String(pageIndex + 1),
      position: {
        pageIndex,
        rects: [[
        Math.min(...rects.map((r) => r[0])),
        Math.min(...rects.map((r) => r[1])),
        Math.max(...rects.map((r) => r[2])),
        Math.max(...rects.map((r) => r[3]))]]

      }
    };
  };

  // The reader's getTextFromChars (packages/reader/src/pdf/selection.js)
  function _textFromChars(chars) {
    let text = [];
    for (let char of chars) {
      if (char.ignorable) {
        continue;
      }
      text.push(char.c);
      if (char.spaceAfter || char.lineBreakAfter || char.paragraphBreakAfter) {
        text.push(' ');
      }
    }
    return text.join('').replace(/\s+/g, ' ').trim();
  }

  // -- Generating --------------------------------------------------------

  this.SYSTEM_PROMPT = `You write interactive reading exercises, in the style of a language-learning app, that help a researcher check and consolidate their understanding of an academic text.

Reply with JSON only -- no prose, no code fence -- in this shape:
{"title": string, "exercises": [exercise, ...]}

Exercise kinds:
- {"type": "mcq", "question": string, "options": [2 to 4 strings], "answer": index of the correct option (0-based), "explanation": string}
- {"type": "truefalse", "statement": string, "answer": true or false, "explanation": string}
- {"type": "cloze", "text": a key sentence from the text, restated in {LANGUAGE}, with each blank written as ____ (four underscores, 1 to 3 blanks), "answers": [the word or short phrase for each blank, in {LANGUAGE}, in order], "distractors": [2 to 4 plausible wrong words in {LANGUAGE}], "explanation": string}
- {"type": "order", "question": what to put in order, "items": [3 to 6 short steps, events or argument moves, IN THE CORRECT ORDER], "explanation": string}
- {"type": "flashcard", "front": a term, concept or question, "back": its definition or answer in one or two sentences}

Rules:
- Test what the text actually says: key claims, definitions, methods, results, numbers, causal links, the structure of the argument or procedure. Never test author names, citation numbers, page numbers or anything that needs outside knowledge.
- Every answer must be unambiguous from the text. Wrong options must be plausible but clearly wrong given the text.
- Use "order" only when the text really describes a sequence, and "cloze" only for key terms.
- Explanations: one sentence saying why, pointing to what the text says.
- Everything the reader sees is in {LANGUAGE}, whatever language the text is in: the title, questions, statements, options, cloze sentences and their answers and distractors, ordering items, explanations and both sides of flashcards. A technical term may add the text's own wording once in brackets in an explanation or on a flashcard's back -- e.g. 内部一致性 (internal consistency) -- never in an answer or an option, where it would give the answer away.`;

  /**
   * How many exercises a source is worth: a short passage can't carry ten
   * questions without padding them out.
   */
  this.countFor = function (text, scope) {
    if (scope == 'paper') {
      return 12;
    }
    return Math.max(3, Math.min(8, Math.round(String(text).length / 300)));
  };

  /**
   * Ask the model for a round of exercises.
   *
   * @param {String} text - the passage or paper
   * @param {Object} [options]
   * @param {String} [options.scope] - 'passage' or 'paper'
   * @param {AbortSignal} [options.signal]
   * @return {Promise<{ title: String, exercises: Object[] }>}
   */
  this.generate = async function (text, { scope = 'passage', signal } = {}) {
    let limit = scope == 'paper' ? MAX_PAPER_CHARS : MAX_PASSAGE_CHARS;
    let source = String(text).replace(/[ \t]+/g, ' ').
    trim().
    slice(0, limit);
    let count = this.countFor(source, scope);
    let language = Zotero.AF?.I18n?.isChinese?.() ? 'Simplified Chinese' : 'English';
    let answer = await Zotero.AI.Provider.chat({
      messages: [
      { role: 'system', content: this.SYSTEM_PROMPT.replaceAll('{LANGUAGE}', language) },
      {
        role: 'user',
        content: `Write ${count} exercises about the ${scope == 'paper' ? 'paper' : 'passage'} below. ` +
        'Mix the kinds, and include at least one flashcard. '
        // Said again beside the text: a long English paper pulls the
        // model back into English unless the language is restated here
        + `Write every exercise in ${language}.\n\n"""\n` + source + '\n"""'
      }],

      temperature: 0.5,
      maxTokens: scope == 'paper' ? 6000 : 3000,
      signal,
      surface: 'practice'
    });
    let round = this.parse(Zotero.AI.Chat?.stripThinking ? Zotero.AI.Chat.stripThinking(answer) : answer);
    if (!round.exercises.length) {
      throw new Error(_t('reader-af-practice-error-empty'));
    }
    return round;
  };

  /**
   * Turn the model's reply into exercises the panel can show. Anything
   * malformed is dropped, options are shuffled (models like to put the
   * right answer first) and cloze word banks are built.
   *
   * @param {String} reply
   * @return {{ title: String, exercises: Object[] }}
   */
  this.parse = function (reply) {
    let match = String(reply || '').match(/\{[\s\S]*\}/);
    if (!match) {
      return { title: '', exercises: [] };
    }
    let raw;
    try {
      raw = JSON.parse(match[0]);
    }
    catch (e) {
      Zotero.debug(`AI.ReaderPractice: unparseable reply (${e})`, 2);
      return { title: '', exercises: [] };
    }
    let list = Array.isArray(raw?.exercises) ? raw.exercises : [];
    let exercises = list.map(_normalize).filter(Boolean);
    return { title: _str(raw?.title), exercises };
  };

  function _str(value) {
    return typeof value == 'string' ? value.trim() : '';
  }

  function _strings(value) {
    if (!Array.isArray(value)) {
      return [];
    }
    return value.map(_str).filter(Boolean);
  }

  function _unique(list) {
    let seen = new Set();
    return list.filter((s) => {
      let key = s.toLowerCase();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  function _shuffle(list) {
    let out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      let j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function _normalize(ex) {
    if (!ex || !TYPES.includes(ex.type)) {
      return null;
    }
    let explanation = _str(ex.explanation);
    switch (ex.type) {
      case 'mcq':{
          let question = _str(ex.question);
          let options = _strings(ex.options);
          let answer = Number(ex.answer);
          if (!question || options.length < 2 || options.length > 6 ||
          !Number.isInteger(answer) || !options[answer] ||
          _unique(options).length != options.length) {
            return null;
          }
          let correct = options[answer];
          let shuffled = _shuffle(options);
          return { type: 'mcq', question, options: shuffled, answer: shuffled.indexOf(correct), explanation };
        }
      case 'truefalse':{
          let statement = _str(ex.statement);
          let answer = ex.answer === true || ex.answer === 'true' ?
          true :
          ex.answer === false || ex.answer === 'false' ? false : null;
          if (!statement || answer === null) {
            return null;
          }
          return { type: 'truefalse', statement, answer, explanation };
        }
      case 'cloze':{
          let text = _str(ex.text);
          let answers = _strings(ex.answers);
          let blanks = (text.match(BLANK) || []).length;
          if (!blanks || blanks > 3 || answers.length != blanks) {
            return null;
          }
          let distractors = _strings(ex.distractors).
          filter((d) => !answers.some((a) => a.toLowerCase() == d.toLowerCase()));
          let choices = _shuffle(_unique([...answers, ...distractors]).slice(0, answers.length + 4));
          return { type: 'cloze', text, answers, choices, explanation };
        }
      case 'order':{
          let question = _str(ex.question);
          let items = _strings(ex.items);
          if (!question || items.length < 3 || items.length > 7 || _unique(items).length != items.length) {
            return null;
          }
          let shuffled = _shuffle(items);
          // Already in order by chance: not much of an exercise
          if (shuffled.every((item, i) => item == items[i])) {
            shuffled.push(shuffled.shift());
          }
          return { type: 'order', question, items, shuffled, explanation };
        }
      case 'flashcard':{
          let front = _str(ex.front);
          let back = _str(ex.back);
          if (!front || !back) {
            return null;
          }
          return { type: 'flashcard', front, back };
        }
    }
    return null;
  }

  /**
   * Whether a response answers an exercise. Flashcards are self-graded and
   * never come here.
   *
   * @param {Object} exercise
   * @param {*} response - option index, boolean, or array of strings
   * @return {Boolean}
   */
  this.check = function (exercise, response) {
    let same = (a, b) => String(a).trim().toLowerCase() == String(b).trim().toLowerCase();
    switch (exercise.type) {
      case 'mcq':
        return response === exercise.answer;
      case 'truefalse':
        return response === exercise.answer;
      case 'cloze':
        return Array.isArray(response) &&
        response.length == exercise.answers.length &&
        response.every((word, i) => same(word, exercise.answers[i]));
      case 'order':
        return Array.isArray(response) &&
        response.length == exercise.items.length &&
        response.every((item, i) => item == exercise.items[i]);
    }
    return false;
  };

  /**
   * The text a round is made from: the selection, or the paper's full text.
   */
  this.sourceText = async function ({ scope, annotation, attachment }) {
    if (scope == 'passage') {
      return String(annotation?.text || '').trim();
    }
    let extracted = await Zotero.AI.Context.getAttachmentText(attachment);
    return String(extracted?.text || '').trim();
  };

  // -- Saving ------------------------------------------------------------

  /**
   * The round as a study sheet in the paper's notes: questions with their
   * answers, and the flashcards. One note per round, tagged "AI 练习".
   *
   * @return {Promise<Zotero.Item>}
   */
  this.saveToNote = async function (attachment, round, { scopeLabel = '' } = {}) {
    let esc = Zotero.Utilities.htmlSpecialChars;
    let parent = attachment?.parentID ? Zotero.Items.get(attachment.parentID) : null;
    let title = round.title || (parent || attachment)?.getDisplayTitle?.() || '';
    let html = `<h1>${esc(_t('reader-af-practice-note-title'))}: ${esc(title)}</h1>`;
    if (scopeLabel) {
      html += `<p><em>${esc(scopeLabel)}</em></p>`;
    }
    let questions = round.exercises.filter((ex) => ex.type != 'flashcard');
    if (questions.length) {
      html += '<ol>';
      for (let ex of questions) {
        html += `<li><p>${esc(_prompt(ex))}</p><p><strong>${esc(_t('reader-af-practice-answer'))}:</strong> ${esc(_answerText(ex))}</p>`;
        if (ex.explanation) {
          html += `<p>${esc(ex.explanation)}</p>`;
        }
        html += '</li>';
      }
      html += '</ol>';
    }
    let cards = round.exercises.filter((ex) => ex.type == 'flashcard');
    if (cards.length) {
      html += `<h2>${esc(_t('reader-af-practice-flashcards'))}</h2><ul>`;
      for (let card of cards) {
        html += `<li><p><strong>${esc(card.front)}</strong> -- ${esc(card.back)}</p></li>`;
      }
      html += '</ul>';
    }
    let note = new Zotero.Item('note');
    note.libraryID = attachment.libraryID;
    if (parent) {
      note.parentID = parent.id;
    }
    note.setNote(`<div data-schema-version="9">${html}</div>`);
    note.addTag(NOTE_TAG, 1);
    await note.saveTx({ notifierData: { autoSyncDelay: Zotero.Notes.AUTO_SYNC_DELAY } });
    return note;
  };

  function _prompt(ex) {
    switch (ex.type) {
      case 'mcq':
        return ex.question + ' ' + ex.options.map((o, i) => `(${String.fromCharCode(65 + i)}) ${o}`).join(' ');
      case 'truefalse':
        return ex.statement;
      case 'cloze':
        return ex.text;
      case 'order':
        return ex.question;
    }
    return '';
  }

  function _answerText(ex) {
    switch (ex.type) {
      case 'mcq':
        return ex.options[ex.answer];
      case 'truefalse':
        return _t(ex.answer ? 'reader-af-practice-true' : 'reader-af-practice-false');
      case 'cloze':
        return ex.answers.join(' / ');
      case 'order':
        return ex.items.map((item, i) => `${i + 1}. ${item}`).join('  ');
    }
    return '';
  }

  // -- The panel -----------------------------------------------------------

  /**
   * Open the practice panel and generate a round.
   *
   * @param {Object} options
   * @param {Object} options.reader - the ReaderInstance
   * @param {String} options.scope - 'passage' or 'paper'
   * @param {Object} [options.annotation] - the selection, for a passage
   * @return {Promise<Object>} the panel controller (for tests)
   */
  this.open = async function ({ reader, scope, annotation }) {
    let win = reader?._window || Zotero.getMainWindow();
    let attachment = Zotero.Items.get(reader.itemID);
    let panel = new Panel(win, { attachment, scope, annotation });
    panel.render();
    await panel.start();
    return panel;
  };

  this.panelIn = function (win) {
    return win?.document?.querySelector('.' + PANEL_CLASS)?._afPanel || null;
  };

  function Panel(win, { attachment, scope, annotation }) {
    this.win = win;
    this.doc = win.document;
    this.attachment = attachment;
    this.scope = scope;
    this.annotation = annotation || null;
    this.round = null;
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
    let button = this._el('button', 'af-practice-btn ' + className, label);
    button.type = 'button';
    button.addEventListener('click', () => {
      Promise.resolve(onClick()).catch((e) => {
        Zotero.logError(e);
        this._showError(String(e.message || e));
      });
    });
    return button;
  };

  Panel.prototype._scopeLabel = function () {
    if (this.scope == 'paper') {
      return _t('reader-af-practice-scope-paper');
    }
    let page = this.annotation?.pageLabel;
    return page ?
    _t('reader-af-practice-scope-passage-page', { page }) :
    _t('reader-af-practice-scope-passage');
  };

  Panel.prototype.render = function () {
    // One panel per window: a new round replaces the old one
    Zotero.AI.ReaderPractice.panelIn(this.win)?.close();

    let root = this._el('div', PANEL_CLASS);
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', _t('reader-af-practice-title'));
    root._afPanel = this;
    this.root = root;

    let head = this._el('div', 'af-practice-head');
    head.append(this._el('span', 'af-practice-kicker', _t('reader-af-practice-title')));
    this.scopeChip = this._el('span', 'af-practice-scope', this._scopeLabel());
    head.append(this.scopeChip);
    let close = this._button('af-practice-close', '×', () => this.close());
    close.setAttribute('aria-label', _t('reader-af-practice-close'));
    close.title = _t('reader-af-practice-close');
    head.append(close);
    root.append(head);
    this._makeDraggable(head);

    let progress = this._el('div', 'af-practice-progress');
    progress.setAttribute('role', 'progressbar');
    progress.setAttribute('aria-valuemin', '0');
    progress.setAttribute('aria-valuemax', '100');
    this.progressFill = this._el('div', 'af-practice-progress-fill');
    progress.append(this.progressFill);
    this.progress = progress;
    root.append(progress);

    this.body = this._el('div', 'af-practice-body');
    root.append(this.body);

    // The bar at the bottom: Check, then the verdict and Continue
    this.footer = this._el('div', 'af-practice-footer');
    root.append(this.footer);

    root.addEventListener('keydown', (event) => this._onKey(event));
    root.tabIndex = -1;

    this.doc.documentElement.append(root);
    // The top layer, so it floats over the reader iframe and the tab strip
    root.setAttribute('popover', 'manual');
    try {
      root.showPopover();
    }
    catch {

      // Without popover support it is still position: fixed
    }
    // Where the person left it last time, not where it starts
    if (_position) {
      this._place(_position.left, _position.top);
    }
    this._onResize = () => {
      if (_position) {
        this._place(_position.left, _position.top);
      }
    };
    this.win.addEventListener('resize', this._onResize);
    root.focus();
  };

  // -- Moving the panel -----------------------------------------------------

  // Where the person last dragged the panel to, kept for the next round and
  // the next panel; null until they move one
  let _position = null;
  // However far it is dragged, this much of the header stays on screen to
  // grab it back by
  const MIN_VISIBLE = 80;

  /**
   * Put the panel's top-left corner at (left, top), kept inside the window.
   * A panel dragged low scrolls within what is left of the window instead of
   * hanging off the bottom of it.
   */
  Panel.prototype._place = function (left, top) {
    let width = this.root.offsetWidth;
    left = Math.min(Math.max(left, MIN_VISIBLE - width), this.win.innerWidth - MIN_VISIBLE);
    top = Math.min(Math.max(top, 0), this.win.innerHeight - 40);
    let style = this.root.style;
    style.left = left + 'px';
    style.top = top + 'px';
    style.right = 'auto';
    style.bottom = 'auto';
    style.maxHeight = Math.max(160, this.win.innerHeight - top - 12) + 'px';
    _position = { left, top };
  };

  // Back to where it opens: the stylesheet's corner
  Panel.prototype._resetPosition = function () {
    _position = null;
    let style = this.root.style;
    for (let property of ['left', 'top', 'right', 'bottom', 'max-height']) {
      style.removeProperty(property);
    }
  };

  /**
   * Drag the panel by its header, anywhere in the window. Double-click the
   * header to put it back.
   *
   * The listeners for the drag itself sit on the document, with the pointer
   * captured by the header, so it keeps following over the reader's iframe,
   * which would otherwise take the events from under the cursor.
   */
  Panel.prototype._makeDraggable = function (handle) {
    handle.title = _t('reader-af-practice-drag-hint');
    handle.addEventListener('dblclick', (event) => {
      if (!event.target.closest?.('button')) {
        this._resetPosition();
      }
    });
    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || event.target.closest?.('button')) {
        return;
      }
      let box = this.root.getBoundingClientRect();
      let offsetX = event.clientX - box.left;
      let offsetY = event.clientY - box.top;
      let doc = this.doc;
      try {
        handle.setPointerCapture(event.pointerId);
      }
      catch {

        // Not an active pointer (a synthetic event); the document listeners
        // below still follow it
      }
      this.root.classList.add('is-dragging');
      let move = (e) => this._place(e.clientX - offsetX, e.clientY - offsetY);
      let end = () => {
        this.root.classList.remove('is-dragging');
        doc.removeEventListener('pointermove', move);
        doc.removeEventListener('pointerup', end);
        doc.removeEventListener('pointercancel', end);
        try {
          handle.releasePointerCapture(event.pointerId);
        }
        catch {

          // Already released
        }
      };
      doc.addEventListener('pointermove', move);
      doc.addEventListener('pointerup', end);
      doc.addEventListener('pointercancel', end);
      // No text selection starts under the drag
      event.preventDefault();
    });
  };

  Panel.prototype._showLoading = function () {
    this.body.replaceChildren();
    this.footer.replaceChildren();
    this.progress.hidden = true;
    let box = this._el('div', 'af-practice-pending');
    if (Zotero.AF?.Mascot) {
      box.append(Zotero.AF.Mascot.create(this.doc, 'aha'));
    }
    box.append(this._el('span', null, _t(this.scope == 'paper' ?
    'reader-af-practice-working-paper' :
    'reader-af-practice-working')));
    if (this.scope == 'passage' && String(this.annotation?.text || '').length > MAX_PASSAGE_CHARS) {
      box.append(this._el('span', 'af-practice-hint', _t('reader-af-practice-truncated')));
    }
    this.body.append(box);
  };

  Panel.prototype._showError = function (message) {
    this.body.replaceChildren();
    this.footer.replaceChildren();
    this.progress.hidden = true;
    let box = this._el('div', 'af-practice-pending is-error');
    if (Zotero.AF?.Mascot) {
      box.append(Zotero.AF.Mascot.create(this.doc, 'sad'));
    }
    box.append(this._el('span', null, _t('reader-af-practice-error', { message })));
    this.body.append(box);
    this.footer.append(this._button('is-primary', _t('reader-af-practice-retry'), () => this.start()));
  };

  /**
   * Generate a round for the current scope and begin it.
   */
  Panel.prototype.start = async function () {
    this._abort?.abort();
    let abort = new AbortController();
    this._abort = abort;
    this.scopeChip.textContent = this._scopeLabel();
    this._showLoading();
    try {
      let text = await Zotero.AI.ReaderPractice.sourceText({
        scope: this.scope,
        annotation: this.annotation,
        attachment: this.attachment
      });
      if (!text) {
        throw new Error(_t('reader-af-practice-error-no-text'));
      }
      let round = await Zotero.AI.ReaderPractice.generate(text, { scope: this.scope, signal: abort.signal });
      if (abort.signal.aborted) {
        return;
      }
      this.begin(round);
    }
    catch (e) {
      if (abort.signal.aborted) {
        return;
      }
      Zotero.logError(e);
      this._showError(String(e.message || e));
    }
  };

  /**
   * Run a round: a queue of exercises, with misses put back at the end.
   */
  Panel.prototype.begin = function (round) {
    this.round = round;
    this.queue = round.exercises.map((exercise) => ({ exercise, tries: 0 }));
    this.total = round.exercises.length;
    this.done = 0;
    this.firstTryRight = 0;
    this.graded = 0;
    this.progress.hidden = false;
    this._next();
  };

  Panel.prototype._setProgress = function () {
    let percent = this.total ? Math.round(this.done / this.total * 100) : 0;
    this.progressFill.style.width = percent + '%';
    this.progress.setAttribute('aria-valuenow', String(percent));
  };

  Panel.prototype._next = function () {
    this._setProgress();
    this.current = this.queue.shift() || null;
    this.response = null;
    this.answered = false;
    this.choiceButtons = null;
    this.checkButton = null;
    this.flipCard = null;
    this._lockInputs = null;
    this.body.replaceChildren();
    this.footer.replaceChildren();
    this.footer.className = 'af-practice-footer';
    if (!this.current) {
      this._showSummary();
      return;
    }
    let { exercise, tries } = this.current;
    if (tries) {
      this.body.append(this._el('div', 'af-practice-again', _t('reader-af-practice-again')));
    }
    this.body.append(this._el('div', 'af-practice-kind', _t('reader-af-practice-kind-' + exercise.type)));
    switch (exercise.type) {
      case 'mcq':
        this._renderChoices(exercise.question, exercise.options);
        break;
      case 'truefalse':
        this._renderChoices(exercise.statement, [_t('reader-af-practice-true'), _t('reader-af-practice-false')]);
        break;
      case 'cloze':
        this._renderCloze(exercise);
        break;
      case 'order':
        this._renderOrder(exercise);
        break;
      case 'flashcard':
        this._renderFlashcard(exercise);
        return;
    }
    this.checkButton = this._button('is-primary af-practice-check', _t('reader-af-practice-check'), () => this._check());
    this.checkButton.disabled = true;
    this.footer.append(this.checkButton);
    this.root.focus();
  };

  Panel.prototype._setResponse = function (response, ready = true) {
    this.response = response;
    if (this.checkButton) {
      this.checkButton.disabled = !ready;
    }
  };

  Panel.prototype._renderChoices = function (prompt, labels) {
    this.body.append(this._el('div', 'af-practice-prompt', prompt));
    let list = this._el('div', 'af-practice-choices');
    list.setAttribute('role', 'radiogroup');
    // A div with a radio role, not a <button>. A button is a layout special
    // case in Gecko -- its content box is sized by the UA, and a flex row in
    // it collapsed to the padding, so the number and the text spilled out
    // below their own box and over the next option. A div is just a box
    this.choiceButtons = labels.map((label, index) => {
      let button = this._el('div', 'af-practice-choice');
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', 'false');
      button.tabIndex = 0;
      button.append(this._el('span', 'af-practice-key', String(index + 1)), this._el('span', 'af-practice-choice-text', label));
      button.addEventListener('click', () => this._pickChoice(index));
      button.addEventListener('keydown', (event) => this._onChoiceKey(event, index));
      list.append(button);
      return button;
    });
    this.body.append(list);
  };

  // What a button gave for free: Space or Enter picks the focused option, and
  // the arrows move between them (a radio group's convention)
  Panel.prototype._onChoiceKey = function (event, index) {
    let last = this.choiceButtons.length - 1;
    let step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (step) {
      event.preventDefault();
      event.stopPropagation();
      this.choiceButtons[Math.min(last, Math.max(0, index + step))].focus();
    }
    else if (event.key == ' ' || event.key == 'Enter') {
      event.preventDefault();
      // The panel itself reads Enter as "check"; on an option it means pick
      event.stopPropagation();
      this._pickChoice(index);
    }
  };

  Panel.prototype._pickChoice = function (index) {
    if (this.answered || !this.choiceButtons?.[index]) {
      return;
    }
    this.choiceButtons.forEach((button, i) => {
      button.classList.toggle('is-selected', i == index);
      button.setAttribute('aria-checked', String(i == index));
    });
    let { exercise } = this.current;
    this._setResponse(exercise.type == 'truefalse' ? index == 0 : index);
  };

  Panel.prototype._renderCloze = function (exercise) {
    let filled = exercise.answers.map(() => null);
    let sentence = this._el('div', 'af-practice-prompt af-practice-cloze');
    let bank = this._el('div', 'af-practice-bank');
    let slots = [];
    let chips = [];

    let update = () => {
      slots.forEach((slot, i) => {
        slot.textContent = filled[i] === null ? '' : exercise.choices[filled[i]];
        slot.classList.toggle('is-filled', filled[i] !== null);
      });
      chips.forEach((chip, i) => {
        chip.disabled = this.answered || filled.includes(i);
      });
      this._setResponse(filled.map((i) => i === null ? '' : exercise.choices[i]), !filled.includes(null));
    };

    exercise.text.split(BLANK).forEach((part, i, parts) => {
      sentence.append(this.doc.createTextNode(part));
      if (i < parts.length - 1) {
        let slot = this._el('button', 'af-practice-slot');
        slot.type = 'button';
        slot.setAttribute('aria-label', _t('reader-af-practice-blank', { number: i + 1 }));
        slot.addEventListener('click', () => {
          if (!this.answered && filled[i] !== null) {
            filled[i] = null;
            update();
          }
        });
        slots.push(slot);
        sentence.append(slot);
      }
    });
    exercise.choices.forEach((word, index) => {
      let chip = this._el('button', 'af-practice-chip', word);
      chip.type = 'button';
      chip.addEventListener('click', () => {
        let free = filled.indexOf(null);
        if (this.answered || free == -1) {
          return;
        }
        filled[free] = index;
        update();
      });
      chips.push(chip);
      bank.append(chip);
    });
    this.body.append(sentence, bank);
    this._lockInputs = update;
    update();
  };

  Panel.prototype._renderOrder = function (exercise) {
    this.body.append(this._el('div', 'af-practice-prompt', exercise.question));
    let picked = [];
    let answer = this._el('ol', 'af-practice-answer-row');
    let pool = this._el('div', 'af-practice-pool');

    let update = () => {
      answer.replaceChildren();
      for (let item of picked) {
        let li = this._el('li');
        let chip = this._el('button', 'af-practice-chip is-placed', item);
        chip.type = 'button';
        chip.disabled = this.answered;
        chip.addEventListener('click', () => {
          if (!this.answered) {
            picked.splice(picked.indexOf(item), 1);
            update();
          }
        });
        li.append(chip);
        answer.append(li);
      }
      pool.replaceChildren();
      for (let item of exercise.shuffled) {
        let chip = this._el('button', 'af-practice-chip', item);
        chip.type = 'button';
        chip.disabled = this.answered || picked.includes(item);
        chip.addEventListener('click', () => {
          if (!this.answered && !picked.includes(item)) {
            picked.push(item);
            update();
          }
        });
        pool.append(chip);
      }
      answer.classList.toggle('is-empty', !picked.length);
      this._setResponse([...picked], picked.length == exercise.items.length);
    };

    answer.setAttribute('data-placeholder', _t('reader-af-practice-order-hint'));
    this.body.append(answer, pool);
    this._lockInputs = update;
    update();
  };

  Panel.prototype._renderFlashcard = function (card) {
    let flip = this._el('button', 'af-practice-card');
    flip.type = 'button';
    flip.setAttribute('aria-label', _t('reader-af-practice-flip'));
    let front = this._el('div', 'af-practice-card-front', card.front);
    let back = this._el('div', 'af-practice-card-back', card.back);
    back.hidden = true;
    let hint = this._el('div', 'af-practice-hint', _t('reader-af-practice-flip-hint'));
    flip.append(front, back);
    this.body.append(flip, hint);

    let knew = this._button('is-primary', _t('reader-af-practice-knew'), () => this._gradeCard(true));
    let learning = this._button('', _t('reader-af-practice-learning'), () => this._gradeCard(false));
    knew.hidden = learning.hidden = true;
    this.flipCard = () => {
      if (!back.hidden) {
        return;
      }
      back.hidden = false;
      flip.classList.add('is-flipped');
      hint.hidden = true;
      knew.hidden = learning.hidden = false;
      knew.focus();
    };
    flip.addEventListener('click', () => this.flipCard?.());
    this.footer.append(learning, knew);
  };

  Panel.prototype._gradeCard = function (knew) {
    this.flipCard = null;
    if (this.current.tries == 0) {
      this.graded++;
      if (knew) {
        this.firstTryRight++;
      }
    }
    if (knew || this.current.tries >= MAX_RETRIES) {
      this.done++;
    } else
    {
      this.current.tries++;
      this.queue.push(this.current);
    }
    this._next();
  };

  Panel.prototype._check = function () {
    if (this.answered || this.response === null) {
      return;
    }
    let { exercise } = this.current;
    let right = Zotero.AI.ReaderPractice.check(exercise, this.response);
    this.answered = true;
    this._lockInputs?.();
    this._lockInputs = null;

    if (exercise.type == 'mcq' || exercise.type == 'truefalse') {
      let correctIndex = exercise.type == 'mcq' ? exercise.answer : exercise.answer ? 0 : 1;
      this.choiceButtons.forEach((button, i) => {
        button.setAttribute('aria-disabled', 'true');
        button.tabIndex = -1;
        button.classList.toggle('is-correct', i == correctIndex);
        button.classList.toggle('is-wrong', !right && button.classList.contains('is-selected'));
      });
    }

    if (this.current.tries == 0) {
      this.graded++;
      if (right) {
        this.firstTryRight++;
      }
    }
    if (right || this.current.tries >= MAX_RETRIES) {
      this.done++;
    } else
    {
      this.current.tries++;
      this.queue.push(this.current);
    }

    this.footer.replaceChildren();
    this.footer.className = 'af-practice-footer ' + (right ? 'is-right' : 'is-wrong');
    let verdict = this._el('div', 'af-practice-verdict');
    verdict.setAttribute('role', 'status');
    verdict.append(this._el('strong', null, _t(right ? 'reader-af-practice-right' : 'reader-af-practice-wrong')));
    if (!right) {
      verdict.append(this._el('div', 'af-practice-solution',
      _t('reader-af-practice-solution', { answer: _answerText(exercise) })));
    }
    if (exercise.explanation) {
      verdict.append(this._el('div', 'af-practice-explanation', exercise.explanation));
    }
    this.footer.append(verdict);
    let next = this._button('is-primary af-practice-continue', _t('reader-af-practice-continue'), () => this._next());
    this.footer.append(next);
    next.focus();
  };

  Panel.prototype._showSummary = function () {
    this.progressFill.style.width = '100%';
    let box = this._el('div', 'af-practice-summary');
    let percent = this.graded ? Math.round(this.firstTryRight / this.graded * 100) : 0;
    if (Zotero.AF?.Mascot) {
      box.append(Zotero.AF.Mascot.create(this.doc, percent >= 70 ? 'excited' : 'happy'));
    }
    box.append(this._el('div', 'af-practice-summary-title', _t('reader-af-practice-done')));
    if (this.round.title) {
      box.append(this._el('div', 'af-practice-hint', this.round.title));
    }
    let stats = this._el('div', 'af-practice-stats');
    let stat = (value, label) => {
      let cell = this._el('div', 'af-practice-stat');
      cell.append(this._el('div', 'af-practice-stat-value', value), this._el('div', 'af-practice-stat-label', label));
      return cell;
    };
    stats.append(
      stat(percent + '%', _t('reader-af-practice-stat-accuracy')),
      stat(String(this.total), _t('reader-af-practice-stat-count'))
    );
    box.append(stats);
    this.status = this._el('div', 'af-practice-hint');
    this.status.setAttribute('role', 'status');
    box.append(this.status);
    this.body.append(box);

    let save = this._button('', _t('reader-af-practice-save'), async () => {
      save.disabled = true;
      await Zotero.AI.ReaderPractice.saveToNote(this.attachment, this.round, { scopeLabel: this._scopeLabel() });
      this.status.textContent = _t('reader-af-practice-saved');
      Zotero.AF?.Mascot?.toast(this.win, { mood: 'happy', message: _t('reader-af-practice-saved') });
    });
    this.footer.append(save);
    if (this.scope == 'passage') {
      this.footer.append(this._button('', _t('reader-af-practice-paper-button'), () => {
        this.scope = 'paper';
        return this.start();
      }));
    }
    this.footer.append(this._button('is-primary', _t('reader-af-practice-more'), () => this.start()));
  };

  Panel.prototype._onKey = function (event) {
    if (event.key == 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }
    if (event.target?.closest?.('textarea, input')) {
      return;
    }
    if (this.flipCard && (event.key == ' ' || event.key == 'Enter')) {
      event.preventDefault();
      this.flipCard();
      return;
    }
    if (/^[1-9]$/.test(event.key) && this.choiceButtons && !this.answered &&
    ['mcq', 'truefalse'].includes(this.current?.exercise.type)) {
      event.preventDefault();
      this._pickChoice(Number(event.key) - 1);
      return;
    }
    if (event.key == 'Enter' && !event.target?.closest?.('button')) {
      event.preventDefault();
      if (this.answered) {
        this._next();
      } else
      if (this.checkButton && !this.checkButton.disabled) {
        this._check();
      }
    }
  };

  Panel.prototype.close = function () {
    this._abort?.abort();
    if (this._onResize) {
      this.win.removeEventListener('resize', this._onResize);
    }
    try {
      this.root.hidePopover?.();
    }
    catch {

      // Not shown as a popover
    }this.root.remove();
  };
}();
