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
 * 找论文: the paper-search agent's window.
 *
 * One modal card, three steps on it -- say what you need, check the searches
 * the model made of it, tick the papers worth having -- and nothing reaches
 * the library until the Import button. Closing it at any point before that
 * leaves the library exactly as it was.
 *
 * A <dialog> in the main window's top layer (like Zotero.AF.Dialog) rather
 * than a Home view, because it is started from two places -- Home and the
 * item pane's project panel -- and should look the same from both.
 * Styles: platform/scss/elements/_afPaperSearch.scss.
 *
 * @namespace
 */
/**
 * The filter form: the same controls in Settings (the defaults) and in the
 * dialog (this search only), so the two cannot drift apart.
 *
 * Consensus's groups -- General, Methodology, Sources, Fields of study,
 * Countries -- with Google Scholar's sort, type, patents and citations
 * folded into General.
 *
 * @namespace
 */
Zotero.PaperSearch.FilterForm = new function () {
  const HTML = 'http://www.w3.org/1999/xhtml';

  /**
   * @param {Document} doc
   * @param {Object} filters
   * @param {Object} [options]
   * @param {Function} [options.onChange] - (filters), after every edit
   * @return {Element} the form; its `_psf` has `value` (the filters as
   *     shown) and `set(filters)`
   */
  this.build = function (doc, filters, { onChange } = {}) {
    let PS = Zotero.PaperSearch;
    let make = (tag, className, l10nID, args) => {
      let node = doc.createElementNS(HTML, tag);
      if (className) {
        node.className = className;
      }
      if (l10nID) {
        doc.l10n.setAttributes(node, l10nID, args);
      }
      return node;
    };
    let form = make('div', 'af-psf');
    let controls = {};

    let group = (l10nID, noteID) => {
      let section = make('section', 'af-psf-group');
      section.append(make('h3', 'af-psf-heading', l10nID));
      if (noteID) {
        section.append(make('div', 'af-psf-note', noteID));
      }
      let grid = make('div', 'af-psf-grid');
      section.append(grid);
      form.append(section);
      return grid;
    };
    let row = (grid, key, l10nID, control) => {
      let label = make('label', 'af-psf-label', l10nID);
      let id = 'af-psf-' + key + '-' + Math.random().toString(36).slice(2, 8);
      control.id = id;
      label.htmlFor = id;
      control.dataset.key = key;
      controls[key] = control;
      grid.append(label, control);
      return control;
    };
    let select = (options) => {
      let node = make('select', 'af-psf-input');
      for (let [value, l10nID] of options) {
        let option = make('option', null, l10nID);
        option.value = value;
        node.append(option);
      }
      return node;
    };
    let input = (type, placeholderID) => {
      let node = make('input', 'af-psf-input');
      node.type = type;
      if (type == 'number') {
        node.min = '0';
      }
      if (placeholderID) {
        doc.l10n.setAttributes(node, placeholderID);
      }
      return node;
    };
    let checkbox = (grid, key, l10nID) => {
      let label = make('label', 'af-psf-check');
      let box = make('input');
      box.type = 'checkbox';
      box.dataset.key = key;
      controls[key] = box;
      label.append(box, make('span', null, l10nID));
      grid.append(label);
      return box;
    };

    // -- General
    let general = group('paper-search-filter-general');
    let years = row(general, 'years', 'paper-search-filter-years', select([
    ['any', 'paper-search-filter-years-any'],
    ['last2', 'paper-search-filter-years-last2'],
    ['last5', 'paper-search-filter-years-last5'],
    ['last10', 'paper-search-filter-years-last10'],
    ['custom', 'paper-search-filter-years-custom']]
    ));
    // The range shares the select's cell: a hidden grid cell of its own
    // would shift every row after it
    let yearsCell = make('div', 'af-psf-inline');
    years.replaceWith(yearsCell);
    let rangeRow = make('div', 'af-psf-range');
    let yearFrom = input('number', 'paper-search-filter-year-from');
    let yearTo = input('number', 'paper-search-filter-year-to');
    yearFrom.dataset.key = 'yearFrom';
    yearTo.dataset.key = 'yearTo';
    controls.yearFrom = yearFrom;
    controls.yearTo = yearTo;
    rangeRow.append(yearFrom, make('span', null, 'paper-search-filter-year-dash'), yearTo);
    yearsCell.append(years, rangeRow);
    row(general, 'sort', 'paper-search-filter-sort', select([
    ['relevance', 'paper-search-filter-sort-relevance'],
    ['date', 'paper-search-filter-sort-date']]
    ));
    row(general, 'type', 'paper-search-filter-type', select([
    ['any', 'paper-search-filter-type-any'],
    ['review', 'paper-search-filter-type-review']]
    ));
    row(general, 'journalRank', 'paper-search-filter-rank', select([
    ['0', 'paper-search-filter-rank-any'],
    ['1', 'paper-search-filter-rank-1'],
    ['2', 'paper-search-filter-rank-2'],
    ['3', 'paper-search-filter-rank-3']]
    ));
    general.append(make('span'), make('div', 'af-psf-note', 'paper-search-filter-rank-note'));
    row(general, 'minCitations', 'paper-search-filter-min-citations', input('number'));
    let checks = make('div', 'af-psf-checks');
    checkbox(checks, 'excludePreprints', 'paper-search-filter-exclude-preprints');
    checkbox(checks, 'openAccessOnly', 'paper-search-filter-open-access');
    checkbox(checks, 'includeCitations', 'paper-search-filter-citations');
    checkbox(checks, 'includePatents', 'paper-search-filter-patents');
    general.append(make('span'), checks);

    // -- Methodology
    let methods = group('paper-search-filter-methods', 'paper-search-filter-methods-note');
    let designs = make('div', 'af-psf-checks af-psf-designs');
    designs.dataset.key = 'studyDesigns';
    controls.studyDesigns = designs;
    for (let design of PS.STUDY_DESIGNS) {
      let label = make('label', 'af-psf-check');
      let box = make('input');
      box.type = 'checkbox';
      box.value = design;
      label.append(box, make('span', null, 'paper-search-design-' + design));
      designs.append(label);
    }
    methods.append(make('span', 'af-psf-label', 'paper-search-filter-design'), designs);
    row(methods, 'minSampleSize', 'paper-search-filter-sample', input('number'));
    row(methods, 'minDuration', 'paper-search-filter-duration',
    input('text', 'paper-search-filter-duration-placeholder'));

    // -- Sources, fields, countries
    let sources = group('paper-search-filter-sources');
    row(sources, 'journals', 'paper-search-filter-journals',
    input('text', 'paper-search-filter-journals-placeholder'));
    row(sources, 'publishers', 'paper-search-filter-publishers',
    input('text', 'paper-search-filter-journals-placeholder'));
    let fields = group('paper-search-filter-fields');
    row(fields, 'fields', 'paper-search-filter-fields',
    input('text', 'paper-search-filter-fields-placeholder'));
    let countries = group('paper-search-filter-countries');
    row(countries, 'countries', 'paper-search-filter-countries',
    input('text', 'paper-search-filter-countries-placeholder'));

    let read = () => {
      let raw = {};
      for (let [key, control] of Object.entries(controls)) {
        if (key == 'studyDesigns') {
          raw[key] = [...control.querySelectorAll('input:checked')].map((b) => b.value);
        } else
        if (control.type == 'checkbox') {
          raw[key] = control.checked;
        } else
        {
          raw[key] = control.value;
        }
      }
      return PS.normalizeFilters(raw);
    };
    let write = (value) => {
      value = PS.normalizeFilters(value);
      for (let [key, control] of Object.entries(controls)) {
        let v = value[key];
        if (key == 'studyDesigns') {
          for (let box of control.querySelectorAll('input')) {
            box.checked = v.includes(box.value);
          }
        } else
        if (control.type == 'checkbox') {
          control.checked = v;
        } else
        if (Array.isArray(v)) {
          control.value = v.join(key == 'journals' || key == 'publishers' ? '; ' : ', ');
        } else
        if (typeof v == 'number') {
          control.value = v ? String(v) : control.localName == 'select' ? '0' : '';
        } else
        {
          control.value = v;
        }
      }
      rangeRow.hidden = value.years != 'custom';
    };
    write(filters);

    let changed = (event) => {
      // Text fields report when the person is done with them, not on
      // every keystroke: a half-typed journal name is not a filter
      if (event.type == 'input' && event.target.type == 'text') {
        return;
      }
      let value = read();
      rangeRow.hidden = value.years != 'custom';
      onChange?.(value);
    };
    form.addEventListener('change', changed);
    form.addEventListener('input', changed);

    form._psf = {
      get value() {
        return read();
      },
      set: write,
      controls
    };
    return form;
  };

  /**
   * Short labels for the conditions a filter sets, for chips.
   *
   * @param {Object} filters
   * @return {Object[]} [{ key, l10nID, args }]
   */
  this.describe = function (filters) {
    let PS = Zotero.PaperSearch;
    filters = PS.normalizeFilters(filters);
    let names = (list) => list.join(', ');
    return PS.activeFilters(filters).map((key) => {
      switch (key) {
        case 'years':{
            let { from, to } = PS.yearRange(filters);
            if (from && to) {
              return { key, l10nID: 'paper-search-chip-range', args: { from: String(from), to: String(to) } };
            }
            return from ?
            { key, l10nID: 'paper-search-chip-since', args: { year: String(from) } } :
            { key, l10nID: 'paper-search-chip-until', args: { year: String(to) } };
          }
        case 'journalRank':
          return { key, l10nID: 'paper-search-chip-rank', args: { rank: filters.journalRank } };
        case 'minCitations':
          return { key, l10nID: 'paper-search-chip-citations', args: { count: filters.minCitations } };
        case 'journals':
        case 'publishers':
        case 'fields':
        case 'countries':
          return { key, l10nID: 'paper-search-chip-list', args: { names: names(filters[key]) } };
        default:
          return { key, l10nID: 'paper-search-chip-' + key };
      }
    });
  };

  /**
   * The filter with one condition taken off.
   *
   * @param {Object} filters
   * @param {String} key - from activeFilters()
   * @return {Object}
   */
  this.without = function (filters, key) {
    let PS = Zotero.PaperSearch;
    let off = key == 'methods' ?
    { studyDesigns: [], minSampleSize: 0, minDuration: '' } :
    key == 'years' ?
    { years: 'any', yearFrom: 0, yearTo: 0 } :
    { [key]: PS.FILTER_DEFAULTS[key] };
    return PS.normalizeFilters({ ...filters, ...off });
  };
}();

Zotero.PaperSearch.Dialog = new function () {
  const HTML = 'http://www.w3.org/1999/xhtml';
  const AUTO_COUNT = 5;
  const SHOW_MAX = 40;
  const NEW_SUB = '__new';

  /**
   * @param {Window} win - a main window
   * @param {Object} options
   * @param {Zotero.Collection} options.collection - where the search starts;
   *     the default import target
   * @param {String} [options.need] - prefill the description
   * @return {Promise<Object|null>} the import result, or null when closed
   *     without importing. The dialog element carries `_ps`, the controller
   *     the buttons call, so tests can drive the same paths.
   */
  this.open = function (win, { collection, need = '' } = {}) {
    if (!collection) {
      throw new Error('PaperSearch.Dialog: a collection is required');
    }
    let doc = win.document;
    doc.querySelector('dialog.af-ps')?._ps?.close();
    let make = (tag, className, l10nID, args) => {
      let node = doc.createElementNS(HTML, tag);
      if (className) {
        node.className = className;
      }
      if (l10nID) {
        doc.l10n.setAttributes(node, l10nID, args);
      }
      return node;
    };
    let button = (className, l10nID, args) => {
      let b = make('button', 'af-dialog-btn ' + className, l10nID, args);
      b.type = 'button';
      return b;
    };

    // This search's filters: a copy of the defaults
    let filters = Zotero.PaperSearch.defaultFilters();
    let dialog = make('dialog', 'af-dialog af-ps');
    let card = make('div', 'af-dialog-card af-ps-card');
    dialog.append(card);

    // -- Head
    let head = make('div', 'af-ps-head');
    let titles = make('div', 'af-ps-titles');
    titles.append(make('h2', 'af-dialog-title', 'paper-search-title'),
    make('div', 'af-ps-sub', 'paper-search-for', { project: collection.name }));
    let closeBtn = make('button', 'af-ps-close');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    doc.l10n.setAttributes(closeBtn, 'paper-search-close');
    head.append(titles, closeBtn);
    card.append(head);

    // -- Filters: the defaults from Settings, as chips; changing them
    // here changes this search only
    let filterBar = make('div', 'af-ps-filterbar');
    let chips = make('div', 'af-ps-chips');
    let filterBtn = button('af-dialog-cancel af-ps-filter-toggle', 'paper-search-filters-button');
    filterBtn.setAttribute('aria-expanded', 'false');
    filterBar.append(chips, filterBtn);
    let filterPanel = make('div', 'af-ps-filterpanel');
    filterPanel.hidden = true;
    let filterForm = Zotero.PaperSearch.FilterForm.build(doc, filters, {
      onChange: (value) => {
        filters = value;
        renderChips();
      }
    });
    let panelFoot = make('div', 'af-ps-filterfoot');
    let resetFiltersBtn = button('af-dialog-cancel af-ps-filter-reset', 'paper-search-filters-reset');
    let applyFiltersBtn = button('af-dialog-accept af-ps-filter-apply', 'paper-search-filters-done');
    panelFoot.append(make('span', 'af-ps-filter-scope', 'paper-search-filters-scope'),
    make('span', 'af-ps-spacer'), resetFiltersBtn, applyFiltersBtn);
    filterPanel.append(filterForm, panelFoot);
    card.append(filterBar, filterPanel);

    // -- Step 1: the need
    let needStep = make('section', 'af-ps-step af-ps-need');
    let needLabel = make('label', 'af-dialog-field');
    needLabel.append(make('span', 'af-dialog-label', 'paper-search-need-label'));
    let needInput = make('textarea', 'af-dialog-input af-ps-need-input');
    needInput.rows = 3;
    needInput.value = need;
    doc.l10n.setAttributes(needInput, 'paper-search-need-placeholder');
    needLabel.append(needInput);
    let autoRow = make('label', 'af-ps-auto');
    let autoBox = make('input');
    autoBox.type = 'checkbox';
    autoRow.append(autoBox, make('span', null, 'paper-search-auto', { count: AUTO_COUNT }));
    let needButtons = make('div', 'af-dialog-buttons');
    let toQueriesBtn = button('af-dialog-accept af-ps-to-queries', 'paper-search-next');
    needButtons.append(toQueriesBtn);
    needStep.append(needLabel, autoRow, needButtons);
    card.append(needStep);

    // -- Step 2: the searches
    let queryStep = make('section', 'af-ps-step af-ps-queries');
    queryStep.hidden = true;
    let queryHead = make('div', 'af-ps-step-head');
    queryHead.append(make('span', 'af-dialog-label', 'paper-search-queries-label'));
    let queryList = make('div', 'af-ps-query-list');
    let addQueryBtn = button('af-dialog-cancel af-ps-add-query', 'paper-search-add-query');
    let queryButtons = make('div', 'af-dialog-buttons');
    let backBtn = button('af-dialog-cancel af-ps-back', 'paper-search-back');
    let searchBtn = button('af-dialog-accept af-ps-search', 'paper-search-run');
    queryButtons.append(addQueryBtn, make('span', 'af-ps-spacer'), backBtn, searchBtn);
    queryStep.append(queryHead, queryList, queryButtons);
    card.append(queryStep);

    // -- Status: the frog and what it is doing
    let status = make('div', 'af-ps-status');
    status.hidden = true;
    status.setAttribute('role', 'status');
    let frog = Zotero.AF.Mascot?.create(doc, 'walk_right');
    let statusText = make('span', 'af-ps-status-text');
    if (frog) {
      status.append(frog);
    }
    status.append(statusText);
    card.append(status);

    // -- Step 3: the results
    let resultStep = make('section', 'af-ps-step af-ps-results');
    resultStep.hidden = true;
    let resultHead = make('div', 'af-ps-step-head');
    let drillBack = button('af-dialog-cancel af-ps-drill-back', 'paper-search-back-to-results');
    drillBack.hidden = true;
    let resultCount = make('span', 'af-ps-count');
    let notices = make('div', 'af-ps-notices');
    resultHead.append(drillBack, resultCount);
    let resultList = make('div', 'af-ps-list');
    resultList.setAttribute('role', 'list');
    resultStep.append(resultHead, notices, resultList);
    card.append(resultStep);

    let foot = make('div', 'af-ps-foot');
    foot.hidden = true;
    let targetLabel = make('label', 'af-ps-target');
    targetLabel.append(make('span', 'af-dialog-label', 'paper-search-target'));
    let targetSelect = make('select', 'af-dialog-input af-ps-target-select');
    targetLabel.append(targetSelect);
    let pdfRow = make('label', 'af-ps-auto af-ps-pdf');
    let pdfBox = make('input');
    pdfBox.type = 'checkbox';
    pdfBox.checked = true;
    pdfRow.append(pdfBox, make('span', null, 'paper-search-pdf'));
    let footButtons = make('div', 'af-dialog-buttons');
    let reviseBtn = button('af-dialog-cancel af-ps-revise', 'paper-search-back');
    let importBtn = button('af-dialog-accept af-ps-import', 'paper-search-import', { count: 0 });
    footButtons.append(reviseBtn, importBtn);
    foot.append(targetLabel, pdfRow, make('span', 'af-ps-spacer'), footButtons);
    card.append(foot);

    doc.documentElement.append(dialog);

    // -- State
    let papers = [];
    // The search's last answer, to come back to from a drill-down
    let lastSearch = null;
    // A drill-down (Cited by, Related, Versions) when one is open:
    // { kind, paper, papers, total, report }
    let view = null;
    // What the results on screen were searched with, to tell whether
    // an edit in the filter panel needs a new search
    let searchedWith = null;
    let checked = new Set();
    let abort = null;
    let busy = false;
    let resolveOpen;
    let finished = false;
    let promise = new Promise((resolve) => {
      resolveOpen = resolve;
    });

    let finish = (result) => {
      if (finished) {
        return;
      }
      finished = true;
      abort?.abort();
      if (dialog.open) {
        dialog.close();
      }
      dialog.remove();
      resolveOpen(result);
    };

    let say = (mood, l10nID, args) => {
      if (!l10nID) {
        status.hidden = true;
        return;
      }
      status.hidden = false;
      status.classList.toggle('af-ps-status-error', mood == 'sad');
      if (frog) {
        Zotero.AF.Mascot.setMood(frog, mood);
      }
      doc.l10n.setAttributes(statusText, l10nID, args);
    };
    let sayRaw = (mood, text) => {
      status.hidden = false;
      status.classList.toggle('af-ps-status-error', mood == 'sad');
      if (frog) {
        Zotero.AF.Mascot.setMood(frog, mood);
      }
      statusText.removeAttribute('data-l10n-id');
      statusText.textContent = text;
    };

    let show = (step) => {
      needStep.hidden = step != 'need';
      queryStep.hidden = step != 'queries';
      resultStep.hidden = step != 'results';
      foot.hidden = step != 'results';
      dialog.dataset.step = step;
    };

    let addQueryRow = (value = '') => {
      let row = make('div', 'af-ps-query');
      let input = make('input', 'af-dialog-input af-ps-query-input');
      input.type = 'text';
      input.value = value;
      input.addEventListener('keydown', (event) => {
        if (event.key == 'Enter') {
          event.preventDefault();
          controller.runSearch();
        }
      });
      let remove = make('button', 'af-ps-x');
      remove.type = 'button';
      remove.textContent = '×';
      doc.l10n.setAttributes(remove, 'paper-search-remove-query');
      remove.addEventListener('click', () => {
        row.remove();
      });
      row.append(input, remove);
      queryList.append(row);
      return input;
    };

    let queries = () => [...queryList.querySelectorAll('.af-ps-query-input')].
    map((input) => input.value.trim()).
    filter(Boolean);

    let targets = [];
    let fillTargets = (selectID) => {
      targets = Zotero.PaperSearch.targetsFor(collection);
      targetSelect.replaceChildren();
      for (let { collection: c, depth } of targets) {
        let option = make('option');
        option.value = String(c.id);
        // Indented like the tree; a select cannot hold real nesting
        option.textContent = ' '.repeat(depth) + c.name;
        targetSelect.append(option);
      }
      let newOption = make('option', null, 'paper-search-new-sub');
      newOption.value = NEW_SUB;
      targetSelect.append(newOption);
      targetSelect.value = String(selectID);
      targetSelect.dataset.last = targetSelect.value;
    };
    fillTargets(collection.id);
    targetSelect.addEventListener('change', () => {
      if (targetSelect.value != NEW_SUB) {
        targetSelect.dataset.last = targetSelect.value;
        return;
      }
      controller.newSubproject().catch((e) => Zotero.logError(e));
    });

    let updateImportButton = () => {
      doc.l10n.setAttributes(importBtn, 'paper-search-import', { count: checked.size });
      importBtn.disabled = !checked.size || busy;
    };

    let authorsText = (authors) => {
      authors = authors || [];
      if (authors.length <= 3) {
        return authors.join(', ');
      }
      return authors.slice(0, 3).join(', ') + ' et al.';
    };

    let renderChips = () => {
      chips.replaceChildren();
      let described = Zotero.PaperSearch.FilterForm.describe(filters);
      if (!described.length) {
        chips.append(make('span', 'af-ps-chip-none', 'paper-search-filters-none'));
      }
      for (let item of described) {
        chips.append(chipFor(item));
      }
      let stale = dialog.dataset.step == 'results' && searchedWith &&
      JSON.stringify(searchedWith) != JSON.stringify(filters);
      doc.l10n.setAttributes(applyFiltersBtn,
      stale ? 'paper-search-filters-apply' : 'paper-search-filters-done');
    };

    let chipFor = ({ key, l10nID, args }) => {
      let chip = make('span', 'af-ps-chip');
      chip.dataset.key = key;
      if (key == 'journalRank') {
        chip.classList.add('af-ps-chip-estimate');
      }
      let label = make('button', 'af-ps-chip-label', l10nID, args);
      label.type = 'button';
      label.addEventListener('click', () => toggleFilters(true));
      let remove = make('button', 'af-ps-chip-x');
      remove.type = 'button';
      remove.textContent = '×';
      doc.l10n.setAttributes(remove, 'paper-search-chip-remove');
      remove.addEventListener('click', () => {
        controller.setFilters(Zotero.PaperSearch.FilterForm.without(filters, key));
      });
      chip.append(label, remove);
      return chip;
    };

    let toggleFilters = (open = filterPanel.hidden) => {
      filterPanel.hidden = !open;
      filterBtn.setAttribute('aria-expanded', String(open));
      filterBar.classList.toggle('af-ps-filterbar-open', open);
    };

    let SOURCE_NAMES = { openalex: 'OpenAlex', semanticscholar: 'Semantic Scholar', crossref: 'Crossref' };

    // The frog goes beside the text, never inside it: Fluent replaces
    // a localized element's children
    let notice = (mood, l10nID, args) => {
      let wrap = make('div', 'af-ps-notice-row');
      wrap.dataset.notice = l10nID;
      let small = Zotero.AF.Mascot?.create(doc, mood, { once: mood == 'sad', then: 'idle' });
      if (small) {
        small.classList.add('af-ps-notice-frog');
        wrap.append(small);
      }
      wrap.append(make('div', 'af-ps-notice', l10nID, args));
      notices.append(wrap);
    };

    // What the filter did, said plainly: what was left out, what could
    // not be checked, what is only an estimate or a judgment
    let filterNotices = (report) => {
      if (!report) {
        return;
      }
      if (report.title && !report.titleMatches) {
        notice('idle', 'paper-search-title-none', { title: report.title });
      }
      if (report.retracted) {
        notice('idle', 'paper-search-retracted-hidden', { count: report.retracted });
      }
      if (report.dropped) {
        notice('idle', 'paper-search-filtered-out', { count: report.dropped });
      }
      if (report.unchecked) {
        notice('idle', 'paper-search-unchecked', { count: report.unchecked });
      }
      if (report.estimated) {
        notice('idle', 'paper-search-rank-estimated');
      }
      if (report.methods) {
        notice('idle', report.methods == 'ai' ? 'paper-search-methods-ai' : 'paper-search-methods-no-model');
      }
      if (report.patents) {
        notice('idle', 'paper-search-patents-unsupported');
      }
      if (report.unresolved?.length) {
        notice('idle', 'paper-search-unresolved',
        { names: report.unresolved.map((u) => u.name).join(', ') });
      }
    };

    let FILTER_LABELS = {
      years: 'paper-search-filter-years',
      type: 'paper-search-filter-type',
      journalRank: 'paper-search-filter-rank',
      minCitations: 'paper-search-filter-min-citations',
      excludePreprints: 'paper-search-filter-exclude-preprints',
      openAccessOnly: 'paper-search-filter-open-access',
      includeCitations: 'paper-search-filter-citations',
      journals: 'paper-search-filter-journals',
      publishers: 'paper-search-filter-publishers',
      fields: 'paper-search-filter-fields',
      countries: 'paper-search-filter-countries'
    };

    let renderList = (list) => {
      resultList.replaceChildren();
      if (!list.length) {
        let empty = make('div', 'af-ps-empty-wrap');
        let idle = Zotero.AF.Mascot?.create(doc, 'idle', { scale: 2 });
        if (idle) {
          empty.append(idle);
        }
        empty.append(make('div', 'af-empty af-ps-empty', view ? 'paper-search-drill-none' : 'paper-search-none'));
        resultList.append(empty);
      }
      list.slice(0, SHOW_MAX).forEach((paper, index) => {
        let row = make('div', 'af-ps-row');
        row.setAttribute('role', 'listitem');
        row.dataset.index = index;
        if (paper.inLibrary) {
          row.classList.add('af-ps-owned');
        }
        let box = make('input', 'af-ps-check');
        box.type = 'checkbox';
        box.checked = checked.has(paper);
        box.addEventListener('change', () => {
          if (box.checked) {
            checked.add(paper);
          } else
          {
            checked.delete(paper);
          }
          row.classList.toggle('af-ps-checked', box.checked);
          updateImportButton();
        });
        row.classList.toggle('af-ps-checked', box.checked);
        let main = make('div', 'af-ps-main');
        let titleLine = make('div', 'af-ps-titleline');
        let title = make('span', 'af-ps-title');
        title.textContent = paper.title;
        title.addEventListener('click', () => box.click());
        titleLine.append(title);
        if (paper.titleMatch) {
          titleLine.append(make('span', 'af-ps-badge af-ps-badge-title', 'paper-search-title-match',
          { kind: paper.titleMatch }));
        }
        if (paper.inLibrary) {
          titleLine.append(make('span', 'af-ps-badge af-ps-badge-owned', 'paper-search-in-library'));
        }
        if (paper.isPreprint) {
          titleLine.append(make('span', 'af-ps-badge af-ps-badge-preprint', 'paper-search-preprint'));
        }
        if (paper.pdfURL || paper.oa === true) {
          titleLine.append(make('span', 'af-ps-badge af-ps-badge-oa', 'paper-search-open-access'));
        }
        if (view?.kind == 'versions') {
          titleLine.append(make('span', 'af-ps-badge af-ps-badge-version', 'paper-search-version-label',
          { version: paper.version || 'other' }));
        }
        if (paper.quartile) {
          titleLine.append(make('span', 'af-ps-badge af-ps-badge-rank', 'paper-search-quartile-badge',
          { quartile: paper.quartile }));
        }
        if (paper.method) {
          titleLine.append(make('span', 'af-ps-badge af-ps-badge-method af-ps-method-' + paper.method,
          'paper-search-method-' + paper.method));
        }
        if (paper.unchecked?.length) {
          let badge = make('span', 'af-ps-badge af-ps-badge-unchecked');
          badge.dataset.unchecked = paper.unchecked.join(' ');
          titleLine.append(badge);
          doc.l10n.formatValues(paper.unchecked.map((key) => ({ id: FILTER_LABELS[key] }))).
          then((labels) => {
            doc.l10n.setAttributes(badge, 'paper-search-unchecked-badge',
            { what: labels.map((l) => String(l || '').replace(/[:：]\s*$/, '')).join(', ') });
          }).
          catch((e) => Zotero.logError(e));
        }
        let meta = make('div', 'af-ps-meta');
        let bits = [authorsText(paper.authors), paper.year, paper.venue].filter(Boolean);
        let metaText = make('span');
        metaText.textContent = bits.join(' · ');
        meta.append(metaText);
        main.append(titleLine, meta);
        if (paper.why) {
          let why = make('div', 'af-ps-why');
          why.textContent = paper.why;
          main.append(why);
        }
        let abs = make('details', 'af-ps-abstract');
        let summary = make('summary', null,
        paper.abstract ? 'paper-search-abstract' : 'paper-search-no-abstract');
        abs.append(summary);
        if (paper.abstract) {
          let p = make('p');
          p.textContent = paper.abstract;
          abs.append(p);
        } else
        {
          abs.classList.add('af-ps-abstract-empty');
        }
        main.append(abs);
        // Google Scholar's links under a result; each opens in this
        // same list, so what is found there is ticked and imported
        // the same way
        let actions = make('div', 'af-ps-actions');
        let action = (kind, l10nID, args) => {
          let link = make('button', 'af-ps-action af-ps-action-' + kind, l10nID, args);
          link.type = 'button';
          link.addEventListener('click', () => controller.openDrill(index, kind));
          actions.append(link);
        };
        let findable = paper.openalex || paper.doi || paper.title;
        if (findable && paper.citations) {
          action('citedBy', 'paper-search-cited-by', { count: paper.citations });
        }
        if (findable && view?.kind != 'versions') {
          action('related', 'paper-search-related');
          action('versions', 'paper-search-versions', { count: paper.versionCount || 0 });
        }
        main.append(actions);
        row.append(box, main);
        resultList.append(row);
      });
      updateImportButton();
    };

    let renderResults = (failed, ranked, report) => {
      view = null;
      drillBack.hidden = true;
      notices.replaceChildren();
      doc.l10n.setAttributes(resultCount, 'paper-search-results', { count: papers.length });
      // Rate-limited is not down: waiting a minute fixes it, and the
      // person should know that rather than give up on the source
      let sourceNames = (list) => [...new Set(list.map((f) => SOURCE_NAMES[f.source] || f.source))].join(', ');
      let limited = failed.filter((f) => f.rateLimited);
      let badKey = failed.filter((f) => f.badKey);
      let broken = failed.filter((f) => !f.rateLimited && !f.badKey);
      if (badKey.length) {
        notice('sad', 'paper-search-sources-bad-key', { sources: sourceNames(badKey) });
      }
      if (limited.length) {
        notice('sad', 'paper-search-sources-rate-limited', { sources: sourceNames(limited) });
      }
      if (broken.length) {
        notice('sad', 'paper-search-sources-failed', { sources: sourceNames(broken) });
      }
      if (!ranked && papers.length) {
        notice('idle', 'paper-search-unranked');
      }
      filterNotices(report);
      renderList(papers);
    };

    let renderDrill = () => {
      drillBack.hidden = false;
      notices.replaceChildren();
      doc.l10n.setAttributes(resultCount, 'paper-search-drill-' + view.kind, {
        title: view.paper.title,
        total: view.total,
        shown: Math.min(view.papers.length, SHOW_MAX)
      });
      filterNotices(view.report);
      renderList(view.papers);
    };

    let shown = () => view ? view.papers : papers;

    let guard = async (fn) => {
      if (busy) {
        return null;
      }
      busy = true;
      abort = new AbortController();
      for (let b of [toQueriesBtn, searchBtn, importBtn, applyFiltersBtn]) {
        b.disabled = true;
      }
      let signal = abort.signal;
      try {
        return await fn(signal);
      }
      catch (e) {
        // Cancelled by Back or a new search: whatever the request
        // threw on its way out is not something to show
        if (finished || signal.aborted || e?.name == 'AbortError') {
          return null;
        }
        Zotero.logError(e);
        sayRaw('sad', String(e.message || e));
        return null;
      } finally
      {
        busy = false;
        toQueriesBtn.disabled = false;
        searchBtn.disabled = false;
        applyFiltersBtn.disabled = false;
        updateImportButton();
      }
    };

    let controller = {
      dialog,
      get papers() {
        return papers;
      },
      get checked() {
        return [...checked];
      },

      /** What the list shows now: the results, or a drill-down's */
      get shown() {
        return shown();
      },
      get view() {
        return view;
      },

      /** This search's filters (a copy of the defaults until changed) */
      get filters() {
        return filters;
      },
      filterForm,
      queries,
      targets: () => targets,

      /** Step 1 -> 2 */
      toQueries: () => guard(async (signal) => {
        let text = needInput.value.trim();
        // The whole project, so the searches look for what it is
        // missing; with it, an empty description searches from the
        // project alone
        let home = collection && (Zotero.Projects.isProject(collection) ?
        collection :
        Zotero.Projects.projectFor(collection));
        let context = home ?
        await Zotero.Projects.projectContext(home, { budget: 12000 }).catch(() => '') :
        '';
        if (!text && !context) {
          needInput.focus();
          return null;
        }
        say('aha', 'paper-search-thinking');
        let { queries: made, model } = await Zotero.PaperSearch.generateQueries(text, { signal, context });
        if (!made.length) {
          say('idle', 'paper-search-no-model');
          needInput.focus();
          return null;
        }
        queryList.replaceChildren();
        for (let q of made) {
          addQueryRow(q);
        }
        show('queries');
        if (model) {
          say(null);
        } else
        {
          say('idle', 'paper-search-no-model');
        }
        return made;
      }),

      /** Step 2 -> 3 */
      runSearch: () => guard(async (signal) => {
        let list = queries();
        if (!list.length) {
          return null;
        }
        say('walk_right', 'paper-search-searching');
        toggleFilters(false);
        let searchFilters = filters;
        let found = await Zotero.PaperSearch.find(needInput.value.trim() || list.join('; '), list, {
          libraryID: collection.libraryID,
          filters: searchFilters,
          signal,
          onStage: (stage) => {
            if (stage == 'ranking') {
              say('aha', 'paper-search-ranking');
            }
          }
        });
        papers = found.papers;
        searchedWith = searchFilters;
        lastSearch = found;
        checked = new Set();
        if (autoBox.checked) {
          // The ones the model rated, not merely the first few, and
          // never one the library already has
          let candidates = papers.filter((p) => !p.inLibrary && (
          p.score === null || p.score >= 5));
          for (let p of candidates.slice(0, AUTO_COUNT)) {
            checked.add(p);
          }
        }
        say(null);
        show('results');
        renderResults(found.failed, found.ranked, found.report);
        renderChips();
        return papers;
      }),

      /**
       * Change this search's filters (never the defaults), and search
       * again if there are results on screen.
       */
      setFilters(value) {
        filters = Zotero.PaperSearch.normalizeFilters(value);
        filterForm._psf.set(filters);
        renderChips();
        if (dialog.dataset.step == 'results') {
          return view ? controller.openDrill(null, view.kind, view.paper) : controller.runSearch();
        }
        return null;
      },

      /** Back to the defaults from Settings, for this search */
      resetFilters() {
        return controller.setFilters(Zotero.PaperSearch.defaultFilters());
      },

      toggleFilters,

      /**
       * Cited by / Related / Versions for the paper at `index` in the
       * list on screen (or `paper` itself), in the same list.
       */
      openDrill: (index, kind, paper) => guard(async (signal) => {
        paper = paper || shown()[index];
        if (!paper) {
          return null;
        }
        say('walk_right', 'paper-search-drill-loading');
        toggleFilters(false);
        let result;
        try {
          result = await Zotero.PaperSearch[kind](paper, {
            filters,
            libraryID: collection.libraryID,
            signal
          });
        }
        catch (e) {
          if (e.notFound) {
            say('sad', 'paper-search-drill-not-found');
            return null;
          }
          throw e;
        }
        view = { kind, paper, ...result };
        searchedWith = filters;
        say(null);
        show('results');
        renderDrill();
        renderChips();
        return view;
      }),

      /** From a drill-down back to the search's results */
      backToResults() {
        abort?.abort();
        say(null);
        if (lastSearch) {
          renderResults(lastSearch.failed, lastSearch.ranked, lastSearch.report);
        }
      },

      /** Tick or untick a result by its position on screen */
      setChecked(index, on = true) {
        let paper = shown()[index];
        if (!paper) {
          return;
        }
        let box = resultList.querySelector(`.af-ps-row[data-index="${index}"] .af-ps-check`);
        if (box && box.checked != on) {
          box.click();
        } else
        if (!box) {
          if (on) {
            checked.add(paper);
          } else
          {
            checked.delete(paper);
          }
          updateImportButton();
        }
      },

      target() {
        return targets.find((t) => String(t.collection.id) == targetSelect.value)?.collection ||
        collection;
      },

      setTarget(target) {
        targetSelect.value = String(target.id);
        targetSelect.dataset.last = targetSelect.value;
      },

      async newSubproject(name) {
        let parent = targets.find((t) => String(t.collection.id) == targetSelect.dataset.last)?.
        collection || collection;
        if (name === undefined) {
          name = await Zotero.AF.Dialog.prompt(win, {
            title: await doc.l10n.formatValue('paper-search-new-sub-title'),
            message: await doc.l10n.formatValue('paper-search-new-sub-prompt',
            { parent: parent.name }),
            value: ''
          });
        }
        name = String(name || '').trim();
        if (!name) {
          targetSelect.value = targetSelect.dataset.last;
          return null;
        }
        let sub = await Zotero.PaperSearch.createSubproject(parent, name);
        fillTargets(sub.id);
        return sub;
      },

      /** Step 3: bring the ticked papers in */
      importChecked: () => guard(async (signal) => {
        // Ticked in the results or in any drill-down, in the order
        // they were ticked
        let chosen = [...checked];
        if (!chosen.length) {
          return null;
        }
        let target = controller.target();
        say('walk_right', 'paper-search-importing', { done: 0, total: chosen.length });
        let result = await Zotero.PaperSearch.importPapers(chosen, {
          collection: target,
          attachPDFs: pdfBox.checked,
          provenance: { need: needInput.value.trim(), queries: queries(), filters },
          signal,
          onProgress: ({ done, total }) => {
            say('walk_right', 'paper-search-importing', { done, total });
          }
        });
        if (finished) {
          return result;
        }
        let count = result.items.length;
        if (count) {
          Zotero.AF.Mascot?.toast(win, {
            // A real haul gets a bigger reaction than one paper
            mood: count >= 5 ? 'excited' : 'happy',
            message: await doc.l10n.formatValue('paper-search-imported',
            { count, target: target.name, pdfs: result.pdfs })
          });
        }
        if (result.failed.length && !count) {
          say('sad', 'paper-search-import-failed', { count: result.failed.length });
          return result;
        }
        // Some in, some not: closing would hide which. The ones that
        // failed stay ticked, so Import again retries just those
        if (result.failed.length || signal.aborted) {
          let failedPapers = new Set(result.failed.map((f) => f.paper));
          for (let p of [...checked]) {
            if (!failedPapers.has(p) && p.inLibrary) {
              checked.delete(p);
            }
          }
          say('sad', 'paper-search-import-partial', { count, failed: checked.size });
          renderList(shown());
          return result;
        }
        finish({ ...result, collection: target });
        return result;
      }),

      back() {
        abort?.abort();
        say(null);
        if (view) {
          controller.backToResults();
          return;
        }
        show(dialog.dataset.step == 'results' ? 'queries' : 'need');
      },

      close() {
        finish(null);
      },

      promise
    };
    dialog._ps = controller;

    toQueriesBtn.addEventListener('click', () => controller.toQueries());
    searchBtn.addEventListener('click', () => controller.runSearch());
    importBtn.addEventListener('click', () => controller.importChecked());
    addQueryBtn.addEventListener('click', () => addQueryRow('').focus());
    backBtn.addEventListener('click', () => controller.back());
    reviseBtn.addEventListener('click', () => controller.back());
    closeBtn.addEventListener('click', () => controller.close());
    filterBtn.addEventListener('click', () => toggleFilters());
    drillBack.addEventListener('click', () => controller.backToResults());
    resetFiltersBtn.addEventListener('click', () => controller.resetFilters());
    applyFiltersBtn.addEventListener('click', () => {
      toggleFilters(false);
      let stale = dialog.dataset.step == 'results' && searchedWith &&
      JSON.stringify(searchedWith) != JSON.stringify(filters);
      if (stale) {
        controller.setFilters(filters);
      }
    });
    needInput.addEventListener('keydown', (event) => {
      if (event.key == 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        controller.toQueries();
      }
    });
    // Esc closes, but not halfway through writing to the library: the
    // import finishes the paper it is on and stops
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      controller.close();
    });

    show('need');
    renderChips();
    updateImportButton();
    dialog.showModal();
    needInput.focus();
    return promise;
  };
}();
