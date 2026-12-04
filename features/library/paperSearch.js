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
 * Finding papers for a project, with the researcher deciding what comes in.
 *
 * Five steps, each its own function so the dialog can show and let the user
 * change what each one produced before the next runs:
 *
 *   need (their words) -> queries (model, editable) -> search (OpenAlex,
 *   Semantic Scholar, Crossref; no keys) -> mark what is already in the
 *   library -> rank with a one-line "why" (model) -> import only what they
 *   ticked, into the folder they picked.
 *
 * The model is optional at every step. Without one the description itself is
 * the query and the results come back in citation order -- worse, but still a
 * search, which is better than a dialog that refuses to open.
 *
 * Nothing here writes to the library except importPapers().
 *
 * @namespace
 */
Zotero.PaperSearch = new function () {
  const TIMEOUT = 12000;
  const PER_QUERY = 12;
  const MAX_QUERIES = 5;
  // How many results the model is asked to judge; the rest keep their order
  // after the judged ones
  const RANK_LIMIT = 40;
  // One polite retry after a 429, and never a long one: the dialog is open
  // and someone is watching the frog walk
  const RETRY_DELAY = 1500;

  this.SOURCES = ['openalex', 'semanticscholar', 'crossref'];

  // How many citing / related works one drill-down shows
  const DRILL_LIMIT = 25;
  // OpenAlex takes at most 50 IDs in one openalex_id filter
  const ID_BATCH = 50;

  function _userAgent() {
    return `AhaFrog-Research/${Zotero.version} (https://ahafrog.com)`;
  }

  // -- Source API keys ------------------------------------------------------
  //
  // Optional, one per source (Settings > AI > Find papers). Without one each
  // source is used anonymously, in the pool every keyless client shares --
  // which for Semantic Scholar means a 429 more often than not. Stored the
  // way the AI provider's key is (Zotero.AI.Provider.setAPIKey): encrypted
  // through the OS keystore, the ciphertext in the login manager, never in
  // prefs.

  const KEY_HOST = 'chrome://zotero';
  const KEY_REALM = 'Ahafrog Paper Search (encrypted)';
  // Where each key goes on the request: OpenAlex takes api_key in the
  // query (Zotero.HTTP's debug output already hides "key=..."), Semantic
  // Scholar an x-api-key header, Crossref Metadata Plus a bearer token
  const KEY_HOSTS = {
    'api.openalex.org': 'openalex',
    'api.semanticscholar.org': 'semanticscholar',
    'api.crossref.org': 'crossref'
  };

  // Where each source hands out keys, for Settings' "Get a key"
  this.KEY_URLS = Object.freeze({
    openalex: 'https://openalex.org/settings/api-key',
    semanticscholar: 'https://www.semanticscholar.org/product/api#api-key-form',
    crossref: 'https://www.crossref.org/services/metadata-retrieval/metadata-plus/'
  });

  // Decrypting asks the OS keystore, so a key is read once per session
  // and the cache dropped whenever a key is saved or cleared
  let _keys = new Map();

  function _keyLogin(source) {
    try {
      return Services.logins.findLogins(KEY_HOST, null, KEY_REALM).
      find((l) => l.username === 'API Key:' + source) || null;
    }
    catch (e) {
      Zotero.logError(e);
      return null;
    }
  }

  /**
   * @param {String} source - one of SOURCES
   * @return {Promise<String>} '' when none is saved
   */
  this.getSourceKey = async function (source) {
    if (_keys.has(source)) {
      return _keys.get(source);
    }
    let login = _keyLogin(source);
    let key = '';
    if (login) {
      try {
        key = await Zotero.OSKeyStore.decrypt(login.password);
      }
      catch (e) {
        // Unrecoverable ciphertext is no key: ask again, don't fail
        Zotero.logError(e);
      }
    }
    _keys.set(source, key);
    return key;
  };

  /**
   * @param {String} source - one of SOURCES
   * @param {String} key - '' or null clears it
   * @return {Promise}
   */
  this.setSourceKey = async function (source, key) {
    if (!this.SOURCES.includes(source)) {
      throw new Error('PaperSearch: no such source: ' + source);
    }
    key = String(key || '').trim();
    _keys.delete(source);
    let old = _keyLogin(source);
    if (!key) {
      if (old) {
        Services.logins.removeLogin(old);
      }
      return;
    }
    let stored;
    try {
      stored = await Zotero.OSKeyStore.encrypt(key);
    }
    catch (e) {
      Zotero.OSKeyStore.alertSaveFailed();
      throw e;
    }
    let LoginInfo = new Components.Constructor('@mozilla.org/login-manager/loginInfo;1',
    Ci.nsILoginInfo, 'init');
    let login = new LoginInfo(KEY_HOST, null, KEY_REALM, 'API Key:' + source, stored, '', '');
    if (old) {
      Services.logins.modifyLogin(old, login);
    } else
    {
      await Services.logins.addLoginAsync(login);
    }
  };

  /**
   * A request to a source, with its key on it when one is saved.
   *
   * @return {Promise<{ url: String, headers: Object, keyed: Boolean }>}
   */
  async function _withKey(url) {
    let headers = { 'User-Agent': _userAgent(), Accept: 'application/json' };
    let source = KEY_HOSTS[new URL(url).host];
    let key = source ? await Zotero.PaperSearch.getSourceKey(source) : '';
    if (key) {
      if (source == 'openalex') {
        url += (url.includes('?') ? '&' : '?') + 'api_key=' + encodeURIComponent(key);
      } else
      if (source == 'semanticscholar') {
        headers['x-api-key'] = key;
      } else
      {
        headers['Crossref-Plus-API-Token'] = 'Bearer ' + key;
      }
    }
    return { url, headers, keyed: !!key };
  }

  function _bareDOI(doi) {
    return String(doi || '').
    replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').
    replace(/^doi:\s*/i, '').
    trim().
    toLowerCase();
  }

  /**
   * A title reduced to letters and digits, for "is this the same paper"
   * when one side has no DOI.
   */
  this.titleKey = function (title) {
    return String(title || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  };

  /**
   * Pull the first JSON value out of a model reply. Models wrap JSON in
   * fences and prose however often they are told not to.
   */
  this.parseJSON = function (text) {
    let s = String(text || '');
    if (Zotero.AI?.Chat?.stripThinking) {
      s = Zotero.AI.Chat.stripThinking(s);
    }
    s = s.replace(/```(?:json)?/gi, '');
    let start = s.search(/[[{]/);
    if (start < 0) {
      return null;
    }
    let open = s[start];
    let close = open == '[' ? ']' : '}';
    let end = s.lastIndexOf(close);
    if (end <= start) {
      return null;
    }
    try {
      return JSON.parse(s.slice(start, end + 1));
    }
    catch (e) {
      Zotero.debug('PaperSearch: model reply was not JSON: ' + e, 4);
      return null;
    }
  };

  async function _modelReady() {
    try {
      return !!(Zotero.AI?.Provider && (await Zotero.AI.Provider.isConfigured()));
    }
    catch (e) {
      Zotero.debug('PaperSearch: no model: ' + e, 4);
      return false;
    }
  }

  /**
   * Turn a description into a few database queries.
   *
   * @param {String} need - in the user's own words, any language; may be
   *     empty when `context` says what the project is about
   * @param {Object} [options] - { signal, context }
   * @param {String} [options.context] - the project (Projects.projectContext):
   *     its papers, notes, data and drafts, so the searches look for what the
   *     project is missing rather than only for the words typed
   * @return {Promise<{ queries: String[], model: Boolean }>} model is false
   *     when the description had to stand in for the queries
   */
  this.generateQueries = async function (need, { signal, context = '' } = {}) {
    need = String(need || '').trim();
    if (!need && !context) {
      return { queries: [], model: false };
    }
    if (!(await _modelReady())) {
      return { queries: need ? [need] : [], model: false };
    }
    try {
      let text = await Zotero.AI.Provider.chat({
        messages: [
        {
          role: 'system',
          content: 'You help a researcher search academic databases ' +
          '(OpenAlex, Semantic Scholar, Crossref). Turn their ' +
          'description into 2 to 4 short English keyword queries ' +
          'that together cover what they need: the core topic, ' +
          'synonyms, and any method or population they name. ' +
          'Three to seven words each, no boolean operators, no ' +
          'quotes, no years. Reply with a JSON array of strings ' +
          'and nothing else.' + (
          context ?
          '\n\nTheir research project follows: the papers they ' +
          'already have, their notes, data and drafts. Search ' +
          'for what it needs next, not for what it already holds.' +
          '\n\n' + context :
          '')
        },
        { role: 'user', content: need || 'Find papers this project needs.' }],

        maxTokens: 300,
        temperature: 0.2,
        signal
      });
      let parsed = this.parseJSON(text);
      let queries = (Array.isArray(parsed) ? parsed : []).
      map((q) => String(q || '').replace(/\s+/g, ' ').trim()).
      filter(Boolean);
      queries = [...new Set(queries)].slice(0, MAX_QUERIES);
      if (queries.length) {
        return { queries, model: true };
      }
    }
    catch (e) {
      if (signal?.aborted) {
        throw e;
      }
      Zotero.debug('PaperSearch: query generation failed: ' + e, 2);
    }
    return { queries: need ? [need] : [], model: false };
  };

  // -- Filters ------------------------------------------------------------
  //
  // A filter is one plain object (see FILTER_DEFAULTS). The defaults live
  // in prefs (Settings > AI > Find papers); the dialog copies them and may
  // change the copy for one search. Each condition is, per source, either
  // sent with the query (plan().applied), checked here against the record
  // (_check), or neither -- and then the paper says so (`unchecked`)
  // rather than passing as if it had been checked.

  this.FILTER_DEFAULTS = Object.freeze({
    // any | last2 | last5 | last10 | custom (yearFrom/yearTo, 0 = open)
    years: 'any',
    yearFrom: 0,
    yearTo: 0,
    // relevance | date
    sort: 'relevance',
    // any | review
    type: 'any',
    // 0 = any, n = Qn or better (estimated, see QUARTILE_CUTOFFS)
    journalRank: 0,
    minCitations: 0,
    excludePreprints: false,
    openAccessOnly: false,
    includePatents: false,
    includeCitations: true,
    // Methodology: judged by the model when it ranks, never a hard filter
    // -- OpenAlex tags study designs on a small share of works, so
    // filtering on its tag would drop most of the right papers
    studyDesigns: [],
    minSampleSize: 0,
    minDuration: '',
    journals: [],
    publishers: [],
    // OpenAlex field names, in English ("Psychology", "Neuroscience")
    fields: [],
    // ISO 3166-1 alpha-2, upper case
    countries: []
  });

  // OpenAlex's own study-design vocabulary, so a tag on a work can be shown
  // next to what the user asked for
  this.STUDY_DESIGNS = ['randomized-controlled-trial', 'clinical-trial', 'meta-analysis', 'systematic-review', 'observational-study', 'case-report', 'study-protocol'];

  // Journal quartile, estimated from the source's two-year mean citedness
  // (an impact-factor-like number OpenAlex publishes). The cut-offs are
  // the quartiles of that number over OpenAlex's core journals (is_core,
  // 32,888 journals, measured 2026-10-30): Q1 >= 2.5, Q2 >= 1.0, Q3 >= 0.1.
  // Real JCR/SJR quartiles are per subject category; this is one scale for
  // every field, which is why the UI calls it an estimate.
  this.QUARTILE_CUTOFFS = Object.freeze([2.5, 1.0, 0.1]);

  const LIST_PREFS = ['studyDesigns', 'journals', 'publishers', 'fields', 'countries'];
  const LIST_SPLIT = {
    // Journal names have commas in them ("Brain, Behavior, and Immunity")
    journals: /[;；\n]+/,
    publishers: /[;；\n]+/,
    fields: /[;；,，\n]+/,
    countries: /[^A-Za-z]+/,
    studyDesigns: /[\s,;]+/
  };

  /**
   * A list typed into a field, as the filter keeps it.
   *
   * @param {String} key - a list filter
   * @param {String|String[]} value
   * @return {String[]}
   */
  this.parseList = function (key, value) {
    let list = Array.isArray(value) ? value : String(value || '').split(LIST_SPLIT[key] || /[;\n]+/);
    list = list.map((s) => String(s || '').trim()).filter(Boolean);
    if (key == 'countries') {
      list = list.map((s) => s.toUpperCase()).filter((s) => /^[A-Z]{2}$/.test(s));
    }
    if (key == 'studyDesigns') {
      list = list.filter((s) => this.STUDY_DESIGNS.includes(s));
    }
    return [...new Set(list)];
  };

  /**
   * A complete filter: the defaults, overlaid with what was given.
   *
   * @param {Object} [filters]
   * @return {Object}
   */
  this.normalizeFilters = function (filters = {}) {
    let out = {};
    for (let [key, def] of Object.entries(this.FILTER_DEFAULTS)) {
      let value = filters[key];
      if (value === undefined || value === null) {
        value = def;
      }
      if (Array.isArray(def)) {
        out[key] = this.parseList(key, value);
      } else
      if (typeof def == 'number') {
        let n = parseInt(value);
        out[key] = Number.isFinite(n) && n > 0 ? n : 0;
      } else
      if (typeof def == 'boolean') {
        out[key] = value === true || value === 'true';
      } else
      {
        out[key] = String(value).trim();
      }
    }
    if (!['any', 'last2', 'last5', 'last10', 'custom'].includes(out.years)) {
      out.years = 'any';
    }
    if (!['relevance', 'date'].includes(out.sort)) {
      out.sort = 'relevance';
    }
    if (!['any', 'review'].includes(out.type)) {
      out.type = 'any';
    }
    out.journalRank = Math.min(out.journalRank, 3);
    return out;
  };

  /**
   * The defaults from Settings.
   *
   * @return {Object}
   */
  this.defaultFilters = function () {
    let raw = {};
    for (let key of Object.keys(this.FILTER_DEFAULTS)) {
      raw[key] = Zotero.Prefs.get('paperSearch.' + key);
    }
    return this.normalizeFilters(raw);
  };

  /**
   * @param {Object} filters
   */
  this.saveDefaults = function (filters) {
    filters = this.normalizeFilters(filters);
    for (let [key, value] of Object.entries(filters)) {
      Zotero.Prefs.set('paperSearch.' + key,
      LIST_PREFS.includes(key) ? value.join(key == 'journals' || key == 'publishers' ? '; ' : ', ') : value);
    }
  };

  this.resetDefaults = function () {
    for (let key of Object.keys(this.FILTER_DEFAULTS)) {
      Zotero.Prefs.clear('paperSearch.' + key);
    }
  };

  /**
   * The publication years a filter allows.
   *
   * @param {Object} filters
   * @param {Integer} [now] - the current year
   * @return {{ from: Integer|null, to: Integer|null }|null} null for any year
   */
  this.yearRange = function (filters, now = new Date().getFullYear()) {
    let back = { last2: 2, last5: 5, last10: 10 }[filters.years];
    if (back) {
      // "The last 2 years" is this year and last, as Consensus counts it
      return { from: now - back + 1, to: null };
    }
    if (filters.years == 'custom' && (filters.yearFrom || filters.yearTo)) {
      let from = filters.yearFrom || null;
      let to = filters.yearTo || null;
      if (from && to && from > to) {
        [from, to] = [to, from];
      }
      return { from, to };
    }
    return null;
  };

  /**
   * The conditions a filter actually sets, in display order. `sort` is
   * not a condition but is shown with them.
   *
   * @param {Object} filters
   * @return {String[]}
   */
  this.activeFilters = function (filters) {
    filters = this.normalizeFilters(filters);
    let active = [];
    if (this.yearRange(filters)) {
      active.push('years');
    }
    if (filters.sort == 'date') {
      active.push('sort');
    }
    if (filters.type == 'review') {
      active.push('type');
    }
    if (filters.journalRank) {
      active.push('journalRank');
    }
    if (filters.minCitations) {
      active.push('minCitations');
    }
    for (let key of ['excludePreprints', 'openAccessOnly', 'includePatents']) {
      if (filters[key]) {
        active.push(key);
      }
    }
    if (!filters.includeCitations) {
      active.push('includeCitations');
    }
    if (filters.studyDesigns.length || filters.minSampleSize || filters.minDuration) {
      active.push('methods');
    }
    for (let key of ['journals', 'publishers', 'fields', 'countries']) {
      if (filters[key].length) {
        active.push(key);
      }
    }
    return active;
  };

  /**
   * The estimated quartile for a two-year mean citedness.
   *
   * @param {Number} citedness
   * @return {Integer|null} 1-4
   */
  this.quartileOf = function (citedness) {
    if (typeof citedness != 'number' || !Number.isFinite(citedness)) {
      return null;
    }
    let i = this.QUARTILE_CUTOFFS.findIndex((cut) => citedness >= cut);
    return i < 0 ? 4 : i + 1;
  };

  // Semantic Scholar's fixed field-of-study names; a field filter reaches it
  // only where the name is one of these
  const S2_FIELDS = ['Computer Science', 'Medicine', 'Chemistry', 'Biology', 'Materials Science', 'Physics', 'Geology', 'Psychology', 'Art', 'History', 'Geography', 'Sociology', 'Business', 'Political Science', 'Economics', 'Philosophy', 'Mathematics', 'Engineering', 'Environmental Science', 'Agricultural and Food Sciences', 'Education', 'Law', 'Linguistics'];

  let _resolved = new Map();

  /**
   * Look a journal, publisher or field name up in OpenAlex.
   *
   * Only a name that matches is taken: "Nature" must not quietly become
   * "Nature Neuroscience". Cached for the session, misses included.
   *
   * @return {Promise<{ id: String, name: String }|null>}
   */
  async function _resolveName(kind, name, signal) {
    let cacheKey = kind + ':' + name.toLowerCase();
    if (_resolved.has(cacheKey)) {
      return _resolved.get(cacheKey);
    }
    let endpoint = { journals: 'sources', publishers: 'publishers', fields: 'fields' }[kind];
    let data = await _getJSON(`https://api.openalex.org/${endpoint}?search=` +
    encodeURIComponent(name) + '&per-page=5&select=id,display_name', signal);
    let key = Zotero.PaperSearch.titleKey(name);
    let results = data.results || [];
    // A publisher is usually named without its suffix ("Elsevier" for
    // "Elsevier BV"); a journal or field must match whole
    let hit = results.find((r) => Zotero.PaperSearch.titleKey(r.display_name) == key) ||
    kind == 'publishers' &&
    results.find((r) => Zotero.PaperSearch.titleKey(r.display_name).startsWith(key));
    let value = hit ? { id: _shortID(hit.id), name: hit.display_name } : null;
    _resolved.set(cacheKey, value);
    return value;
  }

  function _shortID(id) {
    return String(id || '').replace(/^https?:\/\/openalex\.org\//, '');
  }

  /**
   * Work out what each source is sent and what is left to check here.
   *
   * Journal, publisher and field names are looked up in OpenAlex; a name
   * it does not know is still checked by name on the records, and listed
   * in `unresolved` so the dialog can say so.
   *
   * @param {Object} filters
   * @param {Object} [options] - { signal, now }
   * @return {Promise<Object>} { filters, years, openalex: { filter, sort },
   *     semanticscholar: { params }, crossref: { params }, applied:
   *     { <source>: String[] }, names: { journals, publishers, fields },
   *     unresolved: [{ kind, name }] }
   */
  this.plan = async function (filters, { signal, now } = {}) {
    filters = this.normalizeFilters(filters);
    let years = this.yearRange(filters, now);
    let plan = {
      filters,
      years,
      openalex: { filter: [], sort: '' },
      semanticscholar: { params: [] },
      crossref: { params: [] },
      applied: { openalex: [], semanticscholar: [], crossref: [] },
      names: { journals: [], publishers: [], fields: [] },
      unresolved: []
    };
    let oa = plan.openalex;
    let s2 = plan.semanticscholar.params;
    let cr = plan.crossref.params;
    let applied = plan.applied;

    if (years) {
      oa.filter.push(years.from && years.to ?
      `publication_year:${years.from}-${years.to}` :
      years.from ? `publication_year:>${years.from - 1}` : `publication_year:<${years.to + 1}`);
      s2.push('year=' + (years.from || '') + '-' + (years.to || ''));
      let crFilter = [];
      if (years.from) {
        crFilter.push('from-pub-date:' + years.from);
      }
      if (years.to) {
        crFilter.push('until-pub-date:' + years.to);
      }
      cr.push('filter=' + crFilter.join(','));
      for (let s of this.SOURCES) {
        applied[s].push('years');
      }
    }
    if (filters.type == 'review') {
      oa.filter.push('type:review');
      s2.push('publicationTypes=Review');
      applied.openalex.push('type');
      applied.semanticscholar.push('type');
    } else
    if (filters.excludePreprints) {
      // type:review already leaves preprints out
      oa.filter.push('type:!preprint');
    }
    if (filters.excludePreprints) {
      applied.openalex.push('excludePreprints');
    }
    if (filters.minCitations) {
      oa.filter.push('cited_by_count:>' + (filters.minCitations - 1));
      s2.push('minCitationCount=' + filters.minCitations);
      applied.openalex.push('minCitations');
      applied.semanticscholar.push('minCitations');
    }
    if (filters.openAccessOnly) {
      oa.filter.push('is_oa:true');
      s2.push('openAccessPdf');
      applied.openalex.push('openAccessOnly');
      applied.semanticscholar.push('openAccessOnly');
    }
    if (filters.countries.length) {
      oa.filter.push('authorships.institutions.country_code:' +
      filters.countries.map((c) => c.toLowerCase()).join('|'));
      applied.openalex.push('countries');
    }

    // Names: each must resolve for OpenAlex to filter on it; if any of a
    // kind does not, OpenAlex is not sent that kind at all, because
    // filtering on the ones that did would drop papers in the others
    // Every name at once: one after another, five journals cost five
    // round trips before the search itself starts
    let lookups = new Map();
    for (let kind of ['journals', 'publishers', 'fields']) {
      for (let name of filters[kind]) {
        lookups.set(kind + ':' + name, _resolveName(kind, name, signal).catch((e) => {
          if (signal?.aborted) {
            throw e;
          }
          Zotero.debug(`PaperSearch: could not look up ${kind} "${name}": ${e}`, 2);
          return null;
        }));
      }
    }
    await Promise.allSettled(lookups.values());
    if (signal?.aborted) {
      throw _aborted();
    }
    for (let kind of ['journals', 'publishers', 'fields']) {
      if (!filters[kind].length) {
        continue;
      }
      let ids = [];
      for (let name of filters[kind]) {
        let hit = await lookups.get(kind + ':' + name);
        if (hit) {
          ids.push(hit.id);
          plan.names[kind].push(hit.name);
        } else
        {
          plan.unresolved.push({ kind, name });
        }
      }
      if (ids.length == filters[kind].length) {
        let field = {
          journals: 'primary_location.source.id',
          publishers: 'primary_location.source.publisher_lineage',
          fields: 'topics.field.id'
        }[kind];
        oa.filter.push(field + ':' + ids.join('|'));
        applied.openalex.push(kind);
      }
    }
    if (filters.fields.length) {
      let s2Names = filters.fields.
      map((f) => S2_FIELDS.find((n) => n.toLowerCase() == f.toLowerCase())).
      filter(Boolean);
      if (s2Names.length == filters.fields.length) {
        s2.push('fieldsOfStudy=' + encodeURIComponent(s2Names.join(',')));
        applied.semanticscholar.push('fields');
      }
    }

    if (filters.sort == 'date') {
      oa.sort = 'publication_date:desc';
      cr.push('sort=published', 'order=desc');
    }
    oa.filter = oa.filter.join(',');
    return plan;
  };

  /**
   * Whether one record meets one condition, as far as the record says.
   *
   * @return {Boolean|null} null when the record does not say
   */
  this._check = function (paper, key, plan) {
    let f = plan.filters;
    let norm = (s) => this.titleKey(s);
    switch (key) {
      case 'years':{
          if (!paper.year) {
            return null;
          }
          return (!plan.years.from || paper.year >= plan.years.from) && (
          !plan.years.to || paper.year <= plan.years.to);
        }
      case 'type':
        return paper.isReview ?? null;
      case 'minCitations':
        return typeof paper.citations == 'number' ? paper.citations >= f.minCitations : null;
      case 'excludePreprints':
        return typeof paper.isPreprint == 'boolean' ? !paper.isPreprint : null;
      case 'openAccessOnly':
        if (paper.pdfURL) {
          return true;
        }
        return paper.oa ?? null;
      case 'includeCitations':
        // A bare citation: a title someone cited, with nothing to read
        // and nothing to resolve it by
        return !!(paper.abstract || paper.doi || paper.pdfURL);
      case 'journalRank':
        return paper.quartile ? paper.quartile <= f.journalRank : null;
      case 'journals':{
          if (!paper.venue) {
            return null;
          }
          let venue = norm(paper.venue);
          return [...f.journals, ...plan.names.journals].some((j) => norm(j) == venue);
        }
      case 'publishers':{
          let names = (paper.publishers || []).map(norm);
          if (!names.length) {
            return null;
          }
          let wanted = [...f.publishers, ...plan.names.publishers].map(norm);
          return names.some((n) => wanted.some((w) => n.startsWith(w) || w.startsWith(n)));
        }
      case 'fields':{
          let names = (paper.fields || []).map((s) => s.toLowerCase());
          if (!names.length) {
            return null;
          }
          let wanted = [...f.fields, ...plan.names.fields].map((s) => s.toLowerCase());
          return names.some((n) => wanted.includes(n));
        }
      case 'countries':{
          if (!paper.countries?.length) {
            return null;
          }
          return paper.countries.some((c) => f.countries.includes(c));
        }
    }
    return null;
  };

  // Conditions a record can be checked against; the rest (sort, patents,
  // methodology) are reported, not checked
  const CHECKED = ['years', 'type', 'minCitations', 'excludePreprints', 'openAccessOnly', 'includeCitations', 'journalRank', 'journals', 'publishers', 'fields', 'countries'];

  /**
   * Drop what fails the filter; mark what could not be checked.
   *
   * A condition the paper's source applied to the query is met by
   * construction. Otherwise the record is checked; a paper whose record
   * does not say stays, with the condition in `unchecked`.
   *
   * @param {Object[]} papers
   * @param {Object} plan - from plan()
   * @return {{ papers: Object[], dropped: Integer, unchecked: Integer }}
   */
  this.applyFilters = function (papers, plan) {
    let active = this.activeFilters(plan.filters).filter((k) => CHECKED.includes(k));
    let kept = [];
    let dropped = 0;
    let unchecked = 0;
    for (let paper of papers) {
      paper.unchecked = [];
      let fails = false;
      for (let key of active) {
        if ((paper.sources || []).some((s) => plan.applied[s]?.includes(key))) {
          continue;
        }
        let ok = this._check(paper, key, plan);
        if (ok === false) {
          fails = true;
          break;
        }
        if (ok === null) {
          paper.unchecked.push(key);
        }
      }
      if (fails) {
        dropped++;
        continue;
      }
      if (paper.unchecked.length) {
        unchecked++;
      }
      kept.push(paper);
    }
    return { papers: kept, dropped, unchecked };
  };

  /**
   * Give each paper with an OpenAlex source its estimated quartile.
   *
   * @param {Object[]} papers - each with a sourceID gets `quartile` (1-4)
   *     and `citedness`
   * @param {Object} [options] - { signal }
   * @return {Promise<Object[]>} the same array
   */
  this.estimateQuartiles = async function (papers, { signal } = {}) {
    let ids = [...new Set(papers.map((p) => p.sourceID).filter(Boolean))];
    let stats = new Map();
    for (let i = 0; i < ids.length; i += ID_BATCH) {
      let batch = ids.slice(i, i + ID_BATCH);
      try {
        let data = await _getJSON('https://api.openalex.org/sources?filter=openalex_id:' +
        batch.join('|') + '&per-page=' + ID_BATCH + '&select=id,summary_stats', signal);
        for (let source of data.results || []) {
          stats.set(_shortID(source.id), source.summary_stats?.['2yr_mean_citedness']);
        }
      }
      catch (e) {
        if (signal?.aborted) {
          throw e;
        }
        // Unknown, not failed: those papers end up `unchecked`
        Zotero.debug('PaperSearch: no journal stats: ' + e, 2);
      }
    }
    for (let paper of papers) {
      let citedness = stats.get(paper.sourceID);
      paper.citedness = typeof citedness == 'number' ? citedness : null;
      paper.quartile = this.quartileOf(paper.citedness);
    }
    return papers;
  };

  // -- Sources ------------------------------------------------------------

  function _aborted() {
    return new DOMException('Search cancelled', 'AbortError');
  }

  async function _getJSON(url, signal) {
    let request = await _withKey(url);
    let attempt = async () => {
      if (signal?.aborted) {
        throw _aborted();
      }
      // Zotero.HTTP has no AbortSignal; its canceller is the same thing,
      // and without it a cancelled search waits out every request in
      // flight (up to TIMEOUT each) before the dialog is free again
      let cancel = null;
      let onAbort = () => cancel?.();
      signal?.addEventListener('abort', onAbort, { once: true });
      try {
        return await Zotero.HTTP.request('GET', request.url, {
          timeout: TIMEOUT,
          responseType: 'text',
          headers: request.headers,
          // Zotero.HTTP throws on anything but 2xx unless told
          // otherwise, and then retries 429/5xx for up to an hour;
          // the status is read here so it is retried once, briefly
          successCodes: false,
          cancellerReceiver: (fn) => {
            cancel = fn;
          }
        });
      }
      catch (e) {
        if (signal?.aborted) {
          throw _aborted();
        }
        throw e;
      } finally
      {
        signal?.removeEventListener('abort', onAbort);
      }
    };
    let response = await attempt();
    // Too many requests, or a gateway having a bad second (Crossref's
    // 502/503 come and go): once more, after a short wait
    if ([429, 502, 503, 504].includes(response.status)) {
      let wait = Math.min(RETRY_DELAY * 2,
      (parseInt(response.getResponseHeader?.('Retry-After')) || 0) * 1000) || RETRY_DELAY;
      await Zotero.Promise.delay(wait);
      response = await attempt();
    }
    if (response.status < 200 || response.status >= 300) {
      // Status 0 is no answer at all: offline, DNS, a refused connection
      let error = new Error(response.status ? `HTTP ${response.status}` : 'no connection');
      error.status = response.status;
      error.rateLimited = response.status == 429;
      // Refused with a key on: the key, not the source, is what to fix
      error.badKey = request.keyed && [401, 403].includes(response.status);
      throw error;
    }
    try {
      return JSON.parse(response.responseText);
    }
    catch (e) {
      // A captive portal or a proxy's error page, not the API
      throw new Error(`not a JSON answer from ${new URL(url).host} (${e.message})`);
    }
  }

  const PREPRINT_VENUE = /arxiv|biorxiv|medrxiv|ssrn|research ?square|\bpreprints?\b|chemrxiv|psyarxiv|\bosf\b/i;

  // DOI prefixes of preprint servers: arXiv, bioRxiv/medRxiv, SSRN,
  // Research Square, Preprints.org, OSF and its PsyArXiv/SocArXiv,
  // ChemRxiv, TechRxiv, Authorea. A paper's preprint carries one of these
  // and its article another, and the two are still one paper
  const PREPRINT_DOI = /^10\.(48550|1101|2139|21203|20944|31219|31234|31235|26434|36227|22541)\//;

  this.isPreprintDOI = function (doi) {
    return PREPRINT_DOI.test(_bareDOI(doi));
  };

  // What the databases index that is not a paper: Crossref registers
  // supplementary files, grants, peer-review reports and whole journal
  // issues; OpenAlex keeps front matter (paratext) and errata
  const NOT_PAPER_TYPES = ['component', 'grant', 'peer-review', 'journal', 'journal-issue', 'journal-volume', 'proceedings-series', 'book-series', 'report-series', 'book-set', 'paratext', 'erratum'];
  // A book's back matter registered as chapters, each with its own DOI
  const NOT_PAPER_TITLE = /^(notes?|bibliography|references|index|(table of )?contents|front ?matter|back ?matter|title page|copyright( page)?|acknowledge?ments?|preface|foreword|about the (authors?|editors?|contributors?)|list of (figures|tables|contributors|abbreviations)|cover|frontispiece|editorial board|masthead|issue information)$/i;

  /**
   * Whether a record is a paper someone would cite, rather than a
   * supplementary file, a grant, a referee report or a book's index.
   */
  this.isPaper = function (paper) {
    let title = String(paper.title || '').trim();
    return !!title && !NOT_PAPER_TYPES.includes(paper.type) && !NOT_PAPER_TITLE.test(title);
  };

  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

  /**
   * Markup out of a title or abstract: OpenAlex and Crossref keep the
   * publisher's <i>, <sub> and JATS tags, and their entities.
   */
  function _plain(text) {
    return String(text || '').
    replace(/<[^>]+>/g, ' ').
    replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] == '#') {
        let code = e[1] == 'x' || e[1] == 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1));
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    }).
    replace(/\s+/g, ' ').
    replace(/\s+([,.;:)])/g, '$1').
    trim();
  }

  /**
   * An OpenAlex work as a search record.
   *
   * @param {Object} work
   * @return {Object}
   */
  this.fromOpenAlex = function (work) {
    let source = work.primary_location?.source;
    let type = work.type || '';
    return {
      title: _plain(work.title || work.display_name),
      authors: (work.authorships || []).
      map((a) => a.author && a.author.display_name).
      filter(Boolean),
      year: work.publication_year || null,
      venue: source?.display_name || '',
      doi: _bareDOI(work.doi),
      url: work.doi || work.primary_location?.landing_page_url || '',
      abstract: Zotero.AI?.ScholarSearch ?
      Zotero.AI.ScholarSearch.abstractFromInvertedIndex(work.abstract_inverted_index) :
      '',
      citations: work.cited_by_count || 0,
      // The PDF itself where OpenAlex knows it; oa_url is as often a
      // landing page, which is still where the paper can be read
      pdfURL: work.best_oa_location?.pdf_url || work.primary_location?.pdf_url ||
      work.open_access?.oa_url || '',
      retracted: work.is_retracted === true,
      type,
      openalex: _shortID(work.id),
      sourceID: _shortID(source?.id) || '',
      publishers: source?.host_organization_lineage_names || (
      source?.host_organization_name ? [source.host_organization_name] : []),
      fields: [...new Set((work.topics || []).map((t) => t.field?.display_name).filter(Boolean))],
      countries: [...new Set((work.authorships || []).flatMap((a) => a.countries || []))],
      studyDesigns: (work.study_designs || []).map((d) => _shortID(d.id).replace(/^study-designs\//, '')),
      isReview: type == 'review',
      isPreprint: type == 'preprint' || source?.type == 'repository' &&
      work.primary_location?.version == 'submittedVersion',
      oa: typeof work.open_access?.is_oa == 'boolean' ? work.open_access.is_oa : null,
      relatedCount: (work.related_works || []).length,
      versionCount: work.locations_count || (work.locations || []).length || 0,
      sources: ['openalex']
    };
  };

  const S2_RECORD_FIELDS = 'paperId,title,authors,year,venue,externalIds,abstract,citationCount,url,' +
  'openAccessPdf,isOpenAccess,publicationTypes,fieldsOfStudy';
  const CROSSREF_SELECT = 'DOI,title,author,issued,container-title,abstract,is-referenced-by-count,URL,type,publisher';

  function _fromS2(paper) {
    let types = paper.publicationTypes;
    let venue = paper.venue || '';
    let doi = _bareDOI(paper.externalIds?.DOI);
    let arxiv = paper.externalIds?.ArXiv || '';
    return {
      title: _plain(paper.title),
      authors: (paper.authors || []).map((a) => a.name).filter(Boolean),
      year: paper.year || null,
      venue,
      doi,
      arxiv,
      url: paper.url || '',
      abstract: paper.abstract || '',
      citations: paper.citationCount || 0,
      pdfURL: paper.openAccessPdf?.url || '',
      type: (types || [])[0] || '',
      s2: paper.paperId || '',
      fields: paper.fieldsOfStudy || [],
      // Semantic Scholar leaves publicationTypes out more often
      // than not; only a list that is there says "not a review"
      isReview: Array.isArray(types) ? types.includes('Review') : null,
      isPreprint: PREPRINT_VENUE.test(venue) || arxiv && !doi ?
      true :
      venue ? false : null,
      oa: typeof paper.isOpenAccess == 'boolean' ? paper.isOpenAccess : null,
      sources: ['semanticscholar']
    };
  }

  function _fromCrossref(work) {
    return {
      title: _plain(work.title && work.title[0]),
      authors: (work.author || []).
      map((a) => [a.given, a.family].filter(Boolean).join(' ') || a.name).
      filter(Boolean),
      year: work.issued?.['date-parts']?.[0]?.[0] || null,
      venue: work['container-title'] && work['container-title'][0] || '',
      doi: _bareDOI(work.DOI),
      url: work.URL || '',
      // JATS: <jats:title>Abstract</jats:title> heads most of them
      abstract: _plain(work.abstract).replace(/^abstract\s*/i, ''),
      citations: work['is-referenced-by-count'] || 0,
      pdfURL: '',
      type: work.type || '',
      publishers: work.publisher ? [work.publisher] : [],
      isPreprint: work.type ? work.type == 'posted-content' : null,
      sources: ['crossref']
    };
  }

  let _fetchers = {
    async openalex(query, limit, signal, plan) {
      let url = 'https://api.openalex.org/works?search=' +
      encodeURIComponent(query) + '&per-page=' + limit;
      if (plan?.openalex.filter) {
        url += '&filter=' + plan.openalex.filter;
      }
      if (plan?.openalex.sort) {
        url += '&sort=' + plan.openalex.sort;
      }
      let data = await _getJSON(url, signal);
      return (data.results || []).map((work) => Zotero.PaperSearch.fromOpenAlex(work));
    },

    async semanticscholar(query, limit, signal, plan) {
      let url = 'https://api.semanticscholar.org/graph/v1/paper/search?query=' +
      encodeURIComponent(query) + '&limit=' + limit +
      '&fields=' + S2_RECORD_FIELDS;
      for (let param of plan?.semanticscholar.params || []) {
        url += '&' + param;
      }
      let data = await _getJSON(url, signal);
      return (data.data || []).map(_fromS2);
    },

    async crossref(query, limit, signal, plan) {
      let url = 'https://api.crossref.org/works?query=' +
      encodeURIComponent(query) + '&rows=' + limit +
      '&select=' + CROSSREF_SELECT;
      for (let param of plan?.crossref.params || []) {
        url += '&' + param;
      }
      let data = await _getJSON(url, signal);
      return (data.message?.items || []).map(_fromCrossref);
    }
  };

  // -- By title -----------------------------------------------------------
  //
  // A keyword search ranks a paper's own title below papers that merely
  // share its words, and the query model rewrites the title into keywords
  // before any source sees it. So a need that reads like a title is also
  // looked up as a title, in each source's title search, and only the
  // records whose title is that title are kept: they go first, marked.

  // "Find me papers on..." is a description, whatever its length
  const REQUEST = /^(find|search|look(ing)? for|show me|get me|give me|i need|i want|i'm looking|we need|papers?|articles?|studies|literature|recent|any)\b|帮我|我想|我要|我需要|请找|请帮|找一些|找几篇|找些|有没有|最好是|相关的?(论文|文献|研究)/i;
  const CJK = /[぀-ヿ㐀-鿿가-힯]/g;

  /**
   * The title a need names, if it reads as one: a single line of a title's
   * length, not phrased as a request. Quotes ("..." or 《...》) say so
   * outright. A wrong guess costs one request per source -- a record is
   * only kept when its title is the one asked for.
   *
   * @param {String} text
   * @return {String} the title, or '' when the text is not one
   */
  this.titleOf = function (text) {
    let s = String(text || '').trim();
    let quoted = s.match(/^(?:"(.+)"|“(.+)”|《(.+)》|「(.+)」|'(.+)')$/s);
    if (quoted) {
      s = (quoted[1] || quoted[2] || quoted[3] || quoted[4] || quoted[5]).trim();
      return /\n/.test(s) || s.length > 400 ? '' : s;
    }
    if (/\n/.test(s) || s.length < 12 || s.length > 300 || REQUEST.test(s)) {
      return '';
    }
    let cjk = (s.match(CJK) || []).length;
    if (cjk) {
      return cjk >= 6 && cjk <= 80 ? s : '';
    }
    let words = s.split(/\s+/).length;
    return words >= 3 && words <= 40 ? s : '';
  };

  /**
   * A title as compared for "is this the one asked for": no case, no
   * accents, no punctuation, no spacing ("Pre-training" == "pretraining").
   */
  function _titleForm(title) {
    return String(title || '').normalize('NFKD').
    replace(/\p{M}+/gu, '').
    toLowerCase().
    replace(/[^\p{L}\p{N}]+/gu, '');
  }

  function _distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let diagonal = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        let above = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] == b[j - 1] ? 0 : 1));
        diagonal = above;
      }
    }
    return row[b.length];
  }

  /**
   * How a record's title matches the one asked for.
   *
   * Exact: the same once case, accents and punctuation are set aside.
   * Near: the same main title with or without the subtitle, or a typo or
   * two apart (at most one character in twenty-five, so "Deep learning"
   * is never near "Deep leaning" by accident of length: short titles must
   * be exact).
   *
   * @return {'exact'|'near'|null}
   */
  this.titleMatch = function (asked, title) {
    let a = _titleForm(asked);
    let b = _titleForm(title);
    if (!a || !b) {
      return null;
    }
    if (a == b) {
      return 'exact';
    }
    // "Attention is all you need" for "Attention Is All You Need: ..."
    let main = (t) => _titleForm(String(t || '').split(/\s*[:：?？]\s+|\s+[-–—]\s+/)[0]);
    let shorter = Math.min(a.length, b.length);
    if (shorter >= 12 && (main(title) == a || main(asked) == b)) {
      return 'near';
    }
    if (shorter >= 25 && Math.abs(a.length - b.length) <= shorter / 25 &&
    _distance(a, b) <= Math.floor(shorter / 25)) {
      return 'near';
    }
    return null;
  };

  const TITLE_LIMIT = 5;

  // The title search of each source, without the filters: the user named
  // this paper, and a filter that hid it would only look like it was not
  // found
  let _titleFetchers = {
    async openalex(title, signal) {
      // A comma or a bar would end the filter value
      let data = await _getJSON('https://api.openalex.org/works?filter=title.search:' +
      encodeURIComponent(title.replace(/[,|:]/g, ' ')) + '&per-page=' + TITLE_LIMIT, signal);
      return (data.results || []).map((work) => Zotero.PaperSearch.fromOpenAlex(work));
    },

    async semanticscholar(title, signal) {
      try {
        // Its one best match for a title, or a 404 for none
        let data = await _getJSON('https://api.semanticscholar.org/graph/v1/paper/search/match?query=' +
        encodeURIComponent(title) + '&fields=' + S2_RECORD_FIELDS, signal);
        return (data.data || []).map(_fromS2);
      }
      catch (e) {
        if (e.status == 404) {
          return [];
        }
        throw e;
      }
    },

    async crossref(title, signal) {
      // query.bibliographic weighs the title above everything else in
      // the record; query.title is gone from the API
      let data = await _getJSON('https://api.crossref.org/works?query.bibliographic=' +
      encodeURIComponent(title) + '&rows=' + TITLE_LIMIT + '&select=' + CROSSREF_SELECT, signal);
      return (data.message?.items || []).map(_fromCrossref);
    }
  };

  /**
   * Run every query against every source.
   *
   * One source being down or rate-limited is the normal case for keyless
   * APIs, not an error: what failed is reported next to what was found.
   *
   * @param {String[]} queries
   * @param {Object} [options]
   * @param {Integer} [options.limit] - per query per source
   * @param {String[]} [options.sources]
   * @param {Object} [options.plan] - from plan(); none means unfiltered
   * @param {String} [options.title] - also look this title up (titleOf());
   *     the records it finds carry `titleMatch`
   * @param {AbortSignal} [options.signal]
   * @param {Function} [options.onProgress] - ({ done, total })
   * @return {Promise<{ papers: Object[], failed: Object[] }>} failed is
   *     [{ source, query, error, rateLimited }]
   */
  this.search = async function (queries, {
    limit = PER_QUERY,
    sources = this.SOURCES,
    plan,
    title = '',
    signal,
    onProgress
  } = {}) {
    queries = [...new Set((queries || []).map((q) => String(q || '').trim()).filter(Boolean))].
    slice(0, MAX_QUERIES);
    let jobs = [];
    // First in each source's line: the paper named outright is the one
    // result that must not be lost to a rate limit
    if (title) {
      for (let source of sources) {
        jobs.push({ query: title, source, title: true });
      }
    }
    for (let query of queries) {
      for (let source of sources) {
        jobs.push({ query, source });
      }
    }
    let done = 0;
    let papers = [];
    let failed = [];
    // Per source, the queries run one after another: these APIs share one
    // anonymous rate-limit pool per client, and firing every query at once
    // is how a keyless client earns a 429
    await Promise.all(sources.map(async (source) => {
      // Still rate-limited after the retry: the next query would only
      // wait out another retry to be refused the same way
      let limited = false;
      for (let job of jobs.filter((j) => j.source == source)) {
        if (signal?.aborted) {
          return;
        }
        if (limited) {
          failed.push({ source, query: job.query, error: 'HTTP 429', rateLimited: true });
          done++;
          onProgress?.({ done, total: jobs.length });
          continue;
        }
        try {
          if (job.title) {
            // What a title search finds beyond the title itself,
            // the keyword search finds too, and ranks better
            for (let paper of await _titleFetchers[source](job.query, signal)) {
              paper.titleMatch = this.titleMatch(job.query, paper.title);
              if (paper.titleMatch) {
                paper.queries = [];
                paper.position = 0;
                papers.push(paper);
              }
            }
            done++;
            onProgress?.({ done, total: jobs.length });
            continue;
          }
          let found = await _fetchers[source](job.query, limit, signal, plan);
          // Where in the result list a paper appeared is the
          // fallback order when there is no model to rank with
          found.forEach((paper, i) => {
            paper.queries = [job.query];
            paper.position = i;
          });
          papers.push(...found);
        }
        catch (e) {
          if (signal?.aborted) {
            return;
          }
          Zotero.debug(`PaperSearch: ${source} failed for "${job.query}": ${e}`, 2);
          limited = !!e.rateLimited;
          if (job.title) {
            // Not a failure of the search the user sees: the
            // keyword queries still run, and say so if they fail
            done++;
            onProgress?.({ done, total: jobs.length });
            continue;
          }
          failed.push({
            source,
            query: job.query,
            error: String(e.message || e),
            rateLimited: !!e.rateLimited,
            badKey: !!e.badKey
          });
        }
        done++;
        onProgress?.({ done, total: jobs.length });
      }
    }));
    if (signal?.aborted) {
      throw _aborted();
    }
    // Merged in a fixed order, whichever source answered first: the
    // first record of a paper gives the fields the others only fill in
    let order = (s) => ['openalex', 'crossref', 'semanticscholar'].indexOf(s);
    papers = papers.filter((p) => this.isPaper(p)).
    map((p, i) => [p, i]).
    sort(([a, i], [b, j]) => order(a.sources[0]) - order(b.sources[0]) || i - j).
    map(([p]) => p);
    return { papers: this.dedupe(papers), failed };
  };

  function _surname(name) {
    let s = String(name || '').trim();
    // "Hinton, Geoffrey" (Crossref sometimes) as well as "Geoffrey Hinton"
    s = s.includes(',') ? s.split(',')[0] : s.split(/\s+/).pop();
    return Zotero.PaperSearch.titleKey(s);
  }

  /**
   * Whether two records with the same title are the same paper.
   *
   * A title alone is not enough: "Deep learning" is a Nature review, a
   * book and a dozen editorials, and "Introduction" is thousands of
   * chapters. Nothing may contradict (another DOI, a year apart, another
   * first author), and a short title must also have the same first author.
   * A preprint DOI and an article DOI do not contradict: that pair is the
   * one merge worth making.
   */
  function _samePaper(a, b, tkey) {
    let doiA = _bareDOI(a.doi);
    let doiB = _bareDOI(b.doi);
    let preprintPair = false;
    if (doiA && doiB && doiA != doiB) {
      preprintPair = Zotero.PaperSearch.isPreprintDOI(doiA) != Zotero.PaperSearch.isPreprintDOI(doiB);
      if (!preprintPair) {
        return false;
      }
    }
    // A preprint often comes out a year or two before the article
    if (a.year && b.year && Math.abs(a.year - b.year) > (preprintPair ? 2 : 1)) {
      return false;
    }
    let authorA = _surname(a.authors?.[0]);
    let authorB = _surname(b.authors?.[0]);
    if (authorA && authorB) {
      return authorA == authorB;
    }
    return tkey.length >= 25;
  }

  /**
   * Merge records for the same paper from different sources and queries,
   * field by field: OpenAlex tends to have the citations, Semantic Scholar
   * the abstract, Crossref the clean venue.
   *
   * @param {Object[]} papers
   * @return {Object[]}
   */
  this.dedupe = function (papers) {
    let byDOI = new Map();
    // Title -> every distinct paper with that title
    let byTitle = new Map();
    let out = [];
    for (let paper of papers) {
      let doi = _bareDOI(paper.doi);
      let tkey = this.titleKey(paper.title);
      if (!doi && !tkey) {
        continue;
      }
      let existing = doi && byDOI.get(doi) ||
      tkey && (byTitle.get(tkey) || []).find((e) => _samePaper(e, paper, tkey));
      if (!existing) {
        let copy = {
          ...paper,
          doi,
          sources: [...(paper.sources || [])],
          queries: [...(paper.queries || [])]
        };
        out.push(copy);
        if (doi) {
          byDOI.set(doi, copy);
        }
        if (tkey) {
          byTitle.set(tkey, [...(byTitle.get(tkey) || []), copy]);
        }
        continue;
      }
      // The article's DOI and year over its preprint's: the citable
      // version is the one a reference list should point to
      if (doi && existing.doi && doi != existing.doi &&
      this.isPreprintDOI(existing.doi) && !this.isPreprintDOI(doi)) {
        existing.preprintDOI = existing.doi;
        existing.doi = doi;
        existing.url = paper.url || existing.url;
        existing.year = paper.year || existing.year;
        existing.venue = paper.venue || existing.venue;
        existing.isPreprint = paper.isPreprint ?? false;
      } else
      if (doi && existing.doi && doi != existing.doi) {
        existing.preprintDOI = existing.preprintDOI || doi;
      }
      if ((paper.abstract || '').length > (existing.abstract || '').length) {
        existing.abstract = paper.abstract;
      }
      if ((paper.citations || 0) > (existing.citations || 0)) {
        existing.citations = paper.citations;
      }
      if ((paper.authors || []).length > (existing.authors || []).length) {
        existing.authors = paper.authors;
      }
      for (let field of ['doi', 'url', 'venue', 'year', 'pdfURL', 'arxiv', 'type', 'openalex', 's2', 'sourceID', 'relatedCount', 'versionCount']) {
        if (!existing[field] && paper[field]) {
          existing[field] = field == 'doi' ? doi : paper[field];
        }
      }
      for (let field of ['publishers', 'fields', 'countries', 'studyDesigns']) {
        if (paper[field]?.length) {
          existing[field] = [...new Set([...(existing[field] || []), ...paper[field]])];
        }
      }
      // Yes/no facts: OpenAlex's word wins (it has merged the
      // versions, so its "not a preprint" outranks an arXiv copy);
      // otherwise the first source that says anything
      let fromOpenAlex = (paper.sources || []).includes('openalex');
      for (let field of ['isReview', 'isPreprint', 'oa']) {
        if (typeof paper[field] == 'boolean' && (
        fromOpenAlex || typeof existing[field] != 'boolean')) {
          existing[field] = paper[field];
        }
      }
      // One source knowing of a retraction is enough to say so
      existing.retracted = !!(existing.retracted || paper.retracted);
      if (paper.titleMatch && existing.titleMatch != 'exact') {
        existing.titleMatch = paper.titleMatch;
      }
      if (doi && !byDOI.has(doi)) {
        byDOI.set(doi, existing);
      }
      existing.position = Math.min(existing.position ?? Infinity, paper.position ?? Infinity);
      for (let s of paper.sources || []) {
        if (!existing.sources.includes(s)) {
          existing.sources.push(s);
        }
      }
      for (let q of paper.queries || []) {
        if (!existing.queries.includes(q)) {
          existing.queries.push(q);
        }
      }
    }
    return out;
  };

  /**
   * Note which results are already in the library, by DOI and then title.
   *
   * In SQL rather than through Zotero.Items: on a large library the items
   * may not be loaded, and two indexed lookups answer this without loading
   * any of them.
   *
   * @param {Object[]} papers - each gets `inLibrary` (an itemID) or null
   * @param {Integer} [libraryID]
   * @return {Promise<Object[]>} the same array
   */
  this.markInLibrary = async function (papers, libraryID = Zotero.Libraries.userLibraryID) {
    let read = async (field) => {
      let fieldID = Zotero.ItemFields.getID(field);
      // Regular items only: an attachment is often titled after its
      // paper, and "linking" one would put a child item in a collection
      let rows = await Zotero.DB.queryAsync(
        "SELECT itemID, value FROM itemData JOIN itemDataValues USING (valueID) " +
        "JOIN items USING (itemID) WHERE fieldID=? AND libraryID=? " +
        "AND itemTypeID NOT IN (?, ?) " +
        "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
        [fieldID, libraryID, Zotero.ItemTypes.getID('attachment'), Zotero.ItemTypes.getID('note')]
      );
      return rows || [];
    };
    let dois = new Map();
    let doiOf = new Map();
    for (let row of await read('DOI')) {
      let doi = _bareDOI(row.value);
      dois.set(doi, row.itemID);
      doiOf.set(row.itemID, doi);
    }
    let titles = new Map();
    for (let row of await read('title')) {
      let key = this.titleKey(row.value);
      // Very short titles ("Introduction") match too much to mean anything
      if (key.length >= 12) {
        titles.set(key, row.itemID);
      }
    }
    for (let paper of papers) {
      let doi = _bareDOI(paper.doi);
      let byTitle = titles.get(this.titleKey(paper.title));
      // The same title under another DOI is another paper -- unless
      // one of the two is the other's preprint
      if (byTitle && doi && doiOf.has(byTitle) && doiOf.get(byTitle) != doi &&
      this.isPreprintDOI(doiOf.get(byTitle)) == this.isPreprintDOI(doi)) {
        byTitle = null;
      }
      paper.inLibrary = doi && dois.get(doi) ||
      paper.preprintDOI && dois.get(_bareDOI(paper.preprintDOI)) ||
      byTitle ||
      null;
    }
    return papers;
  };

  /**
   * Order by relevance to the need, with a one-line reason per paper.
   *
   * The methodology part of a filter (study designs, sample size,
   * duration) is judged here, from the abstract: a database cannot filter
   * on it, and the model can say how sure it is.
   *
   * @param {String} need
   * @param {Object[]} papers
   * @param {Object} [options] - { signal, filters }
   * @return {Promise<{ papers: Object[], model: Boolean }>} each paper gets
   *     `score` (0-10, or null), `why` ('' when unranked) and, when the
   *     filter asks about methods, `method` ('yes' | 'no' | 'unclear' | null)
   */
  this.rank = async function (need, papers, { signal, filters } = {}) {
    // Before the model, and the order it falls back to: earliest position
    // in any result list, then citations
    let ordered = papers.slice().sort((a, b) => (a.position ?? 99) - (b.position ?? 99) ||
    (b.citations || 0) - (a.citations || 0));
    for (let paper of ordered) {
      paper.score = null;
      paper.why = '';
      paper.method = null;
    }
    if (!ordered.length || !(await _modelReady())) {
      return { papers: ordered, model: false };
    }
    let methods = filters ? this.methodCriteria(filters) : '';
    let judged = ordered.slice(0, RANK_LIMIT);
    let listing = judged.map((p, i) => `[${i + 1}] ${p.title} (${p.year || 'n.d.'}` +
    `${p.venue ? ', ' + p.venue : ''}; cited ${p.citations || 0}` +
    `${p.studyDesigns?.length ? '; tagged ' + p.studyDesigns.join(', ') : ''})\n` +
    `${(p.abstract || '(no abstract)').slice(0, 400)}`).join('\n\n');
    try {
      let text = await Zotero.AI.Provider.chat({
        messages: [
        {
          role: 'system',
          content: 'A researcher described what they need. Judge each ' +
          'numbered paper for how well it serves that need. Reply ' +
          'with a JSON array, one object per paper you were given: ' +
          '{"n": <number>, "score": <0-10>, "why": "<one short ' +
          'sentence, in the language of the description, saying ' +
          'what in this paper is relevant>"' + (
          methods ? ', "method": "yes" | "no" | "unclear"' : '') +
          '}. Be strict: off-topic papers score 0-2.' + (
          methods ?
          ' The researcher also requires this methodology: ' +
          'judge "method" from the abstract and tag only, "unclear" ' +
          'when it does not say; a paper that clearly fails it ' +
          'scores at most 4.' :
          '') +
          ' JSON only.'
        },
        {
          role: 'user',
          content: `Need: ${need}\n\n` + (
          methods ? `Methodology: ${methods}\n\n` : '') +
          `Papers:\n\n${listing}`
        }],

        maxTokens: 4000,
        temperature: 0.2,
        signal
      });
      let parsed = this.parseJSON(text);
      if (!Array.isArray(parsed)) {
        // Cut off at maxTokens, the array never closes; the entries
        // that did finish are still judgments worth keeping
        parsed = [];
        for (let [object] of String(text || '').matchAll(/\{[^{}]*\}/g)) {
          try {
            parsed.push(JSON.parse(object));
          }
          catch (e) {
            Zotero.debug('PaperSearch: skipped a broken ranking entry: ' + e, 5);
          }
        }
      }
      if (!parsed.length) {
        throw new Error('ranking reply was not a JSON array');
      }
      for (let entry of parsed) {
        let paper = judged[parseInt(entry?.n) - 1];
        if (!paper) {
          continue;
        }
        let score = Number(entry.score);
        paper.score = Number.isFinite(score) ? Math.max(0, Math.min(10, score)) : null;
        paper.why = String(entry.why || '').trim();
        if (methods && ['yes', 'no', 'unclear'].includes(entry.method)) {
          paper.method = entry.method;
        }
      }
      let rest = ordered.slice(RANK_LIMIT);
      // Stable on ties, so the database's own relevance order survives
      // among papers the model scored the same
      let scored = judged.map((p, i) => [p, i]).
      sort(([a, i], [b, j]) => (b.score ?? -1) - (a.score ?? -1) || i - j).
      map(([p]) => p);
      return { papers: [...scored, ...rest], model: true };
    }
    catch (e) {
      if (signal?.aborted) {
        throw e;
      }
      Zotero.debug('PaperSearch: ranking failed, keeping search order: ' + e, 2);
      return { papers: ordered, model: false };
    }
  };

  /**
   * The methodology a filter asks for, in words the model reads.
   *
   * @param {Object} filters
   * @return {String} '' when it asks for none
   */
  this.methodCriteria = function (filters) {
    filters = this.normalizeFilters(filters);
    let parts = [];
    if (filters.studyDesigns.length) {
      parts.push('study design is one of: ' + filters.studyDesigns.map((d) => d.replace(/-/g, ' ')).join(', '));
    }
    if (filters.minSampleSize) {
      parts.push(`sample size at least ${filters.minSampleSize}`);
    }
    if (filters.minDuration) {
      parts.push(`study duration: ${filters.minDuration}`);
    }
    return parts.join('; ');
  };

  /**
   * What became of each condition, for the dialog to say.
   *
   * @return {Object} { active, applied, dropped, unchecked, retracted, unresolved,
   *     estimated, methods: 'ai' | 'no-model' | null, patents }
   */
  function _report(plan, filtered, ranked) {
    let active = Zotero.PaperSearch.activeFilters(plan.filters);
    return {
      active,
      applied: plan.applied,
      dropped: filtered.dropped,
      unchecked: filtered.unchecked,
      retracted: filtered.retracted || 0,
      unresolved: plan.unresolved,
      estimated: active.includes('journalRank'),
      methods: active.includes('methods') ? ranked ? 'ai' : 'no-model' : null,
      // No source indexes patents, so asking for them changes nothing
      patents: active.includes('includePatents')
    };
  }

  /**
   * Put papers in date order, newest first, keeping the given order
   * among papers of the same year.
   */
  function _byDate(papers) {
    return papers.map((p, i) => [p, i]).
    sort(([a, i], [b, j]) => (b.year || 0) - (a.year || 0) || i - j).
    map(([p]) => p);
  }

  /**
   * Search, filter, mark and rank in one go -- what the dialog runs once
   * the queries are settled.
   *
   * @param {String} need
   * @param {String[]} queries
   * @param {Object} [options] - { libraryID, signal, onStage(stage),
   *     filters (the defaults from Settings when not given) }
   * @return {Promise<{ papers, failed, ranked, report }>}
   */
  this.find = async function (need, queries, { libraryID, signal, onStage, filters } = {}) {
    onStage?.('searching');
    let plan = await this.plan(filters || this.defaultFilters(), { signal });
    let title = this.titleOf(need);
    let { papers, failed } = await this.search(queries, { signal, plan, title });
    let { filtered, ranked } = await _finish.call(this, need, papers, plan, { libraryID, signal, onStage });
    return {
      papers: ranked.papers,
      failed,
      ranked: ranked.model,
      report: { ..._report(plan, filtered, ranked.model), title, titleMatches: filtered.titleMatches }
    };
  };

  async function _finish(need, papers, plan, { libraryID, signal, onStage, rank = true } = {}) {
    // A retracted paper is never what someone searching wants to cite:
    // left out, and counted so the dialog can say how many
    let retracted = papers.filter((p) => p.retracted).length;
    papers = papers.filter((p) => !p.retracted);
    // The paper asked for by its title: past the filters (they are for
    // the papers around it) and the ranking, ahead of everything else
    // A famous title is reused as many a paper's main title ("Attention
    // is all you need: ... in drug discovery"): with the paper itself
    // found, those are ordinary results
    if (papers.some((p) => p.titleMatch == 'exact')) {
      for (let paper of papers) {
        if (paper.titleMatch == 'near') {
          delete paper.titleMatch;
        }
      }
    }
    let matched = papers.filter((p) => p.titleMatch).
    map((p, i) => [p, i])
    // Two papers with the very same title: the one cited is the one
    // people mean
    .sort(([a, i], [b, j]) => (b.citations || 0) - (a.citations || 0) || i - j).
    map(([p]) => p);
    for (let paper of matched) {
      paper.score = null;
      paper.why = '';
      paper.method = null;
    }
    papers = papers.filter((p) => !p.titleMatch);
    if (plan.filters.journalRank) {
      await this.estimateQuartiles([...matched, ...papers], { signal });
    }
    let filtered = this.applyFilters(papers, plan);
    await this.markInLibrary([...matched, ...filtered.papers], libraryID);
    onStage?.('ranking');
    let ranked = rank ?
    await this.rank(need, filtered.papers, { signal, filters: plan.filters }) :
    { papers: filtered.papers, model: false };
    if (plan.filters.sort == 'date') {
      ranked.papers = _byDate(ranked.papers);
    }
    ranked.papers = [...matched, ...ranked.papers];
    filtered.retracted = retracted;
    filtered.titleMatches = matched.length;
    return { filtered, ranked };
  }

  // -- Cited by, related, versions --------------------------------------
  //
  // Google Scholar's three links under a result, from OpenAlex: the works
  // that cite it (filter cites:), its related_works, and its versions --
  // the locations OpenAlex has merged into the work, plus any other work
  // with the same title (a preprint with its own DOI). Each returns
  // records in the same shape as search(), so the dialog shows them in
  // the same list and imports them the same way.

  /**
   * The OpenAlex work behind a record: by its ID, then its DOI, then its
   * exact title.
   *
   * @param {Object} paper
   * @param {Object} [options] - { signal }
   * @return {Promise<Object|null>} the OpenAlex work
   */
  this.openAlexWork = async function (paper, { signal } = {}) {
    if (paper.openalex) {
      return _getJSON('https://api.openalex.org/works/' + paper.openalex, signal);
    }
    if (paper.doi) {
      try {
        return await _getJSON('https://api.openalex.org/works/doi:' +
        encodeURIComponent(_bareDOI(paper.doi)), signal);
      }
      catch (e) {
        if (e.status != 404) {
          throw e;
        }
      }
    }
    let key = this.titleKey(paper.title);
    if (!key) {
      return null;
    }
    let data = await _getJSON('https://api.openalex.org/works?filter=title.search:' +
    encodeURIComponent(String(paper.title).replace(/[,|:]/g, ' ')) + '&per-page=5', signal);
    return (data.results || []).find((w) => this.titleKey(w.title) == key) || null;
  };

  async function _drill(paper, { kind, filters, libraryID, signal }) {
    let work = await Zotero.PaperSearch.openAlexWork(paper, { signal });
    if (!work) {
      let error = new Error('PaperSearch: not in OpenAlex: ' + paper.title);
      error.notFound = true;
      throw error;
    }
    let id = _shortID(work.id);
    paper.openalex = paper.openalex || id;
    // Versions are the same paper; a filter that dropped some of them
    // would only hide where else it can be read
    let plan = await Zotero.PaperSearch.plan(kind == 'versions' ? {} : filters || {}, { signal });
    let records = [];
    let total = 0;
    if (kind == 'citedBy') {
      let url = 'https://api.openalex.org/works?filter=cites:' + id + (
      plan.openalex.filter ? ',' + plan.openalex.filter : '') +
      '&sort=' + (plan.openalex.sort || 'cited_by_count:desc') +
      '&per-page=' + DRILL_LIMIT;
      let data = await _getJSON(url, signal);
      total = data.meta?.count ?? (data.results || []).length;
      records = (data.results || []).map((w) => Zotero.PaperSearch.fromOpenAlex(w));
    } else
    if (kind == 'related') {
      let ids = (work.related_works || []).map(_shortID).slice(0, ID_BATCH);
      if (ids.length) {
        let url = 'https://api.openalex.org/works?filter=openalex_id:' + ids.join('|') + (
        plan.openalex.filter ? ',' + plan.openalex.filter : '') +
        '&per-page=' + ID_BATCH;
        let data = await _getJSON(url, signal);
        records = (data.results || []).map((w) => Zotero.PaperSearch.fromOpenAlex(w));
        // OpenAlex's own order: most related first
        records.sort((a, b) => ids.indexOf(a.openalex) - ids.indexOf(b.openalex));
      }
      total = records.length;
    } else
    {
      records = await _versions(work, signal);
      total = records.length;
    }
    records.forEach((r, i) => {
      r.position = i;
      r.via = kind;
      r.viaWork = id;
    });
    // The OpenAlex filter has done its part; what it could not do (a
    // journal it could not find, the estimated quartile) is done here,
    // and nothing is ranked: the order is the database's
    let { filtered, ranked } = await _finish.call(Zotero.PaperSearch, '', records, plan,
    { libraryID, signal, rank: false });
    return {
      papers: ranked.papers,
      total,
      work: Zotero.PaperSearch.fromOpenAlex(work),
      report: _report(plan, filtered, false)
    };
  }

  async function _versions(work, signal) {
    let base = Zotero.PaperSearch.fromOpenAlex(work);
    let seen = new Set();
    let out = [];
    for (let location of work.locations || []) {
      let url = location.landing_page_url || location.pdf_url || '';
      if (!url || seen.has(url)) {
        continue;
      }
      seen.add(url);
      let doi = /doi\.org\//i.test(url) ? _bareDOI(url) : '';
      let source = location.source;
      out.push({
        ...base,
        venue: source?.display_name || '',
        sourceID: _shortID(source?.id) || '',
        // A copy keeps only a DOI of its own, so importing a
        // repository copy does not resolve to the publisher's record
        doi,
        url,
        pdfURL: location.pdf_url || '',
        oa: typeof location.is_oa == 'boolean' ? location.is_oa : null,
        isPreprint: location.version == 'submittedVersion',
        version: location.version || '',
        sources: ['openalex']
      });
    }
    // Other works with the same title: OpenAlex keeps a preprint with
    // its own DOI apart from the article. Same title and same first
    // author -- "Deep learning" alone is the title of a book, a review
    // and a dozen editorials
    let key = Zotero.PaperSearch.titleKey(work.title);
    let surname = (name) => (String(name || '').trim().
    split(/\s+/).
    pop() || '').toLowerCase();
    let firstAuthor = surname(base.authors[0]);
    if (key.length >= 12 && firstAuthor) {
      try {
        let data = await _getJSON('https://api.openalex.org/works?filter=title.search:' +
        encodeURIComponent(String(work.title).replace(/[,|:]/g, ' ')) + '&per-page=10', signal);
        for (let other of data.results || []) {
          if (_shortID(other.id) == base.openalex || Zotero.PaperSearch.titleKey(other.title) != key) {
            continue;
          }
          let record = Zotero.PaperSearch.fromOpenAlex(other);
          if (surname(record.authors[0]) != firstAuthor) {
            continue;
          }
          if (record.url && seen.has(record.url)) {
            continue;
          }
          seen.add(record.url);
          record.version = record.isPreprint ? 'submittedVersion' : '';
          out.push(record);
        }
      }
      catch (e) {
        if (signal?.aborted) {
          throw e;
        }
        Zotero.debug('PaperSearch: no same-title works: ' + e, 2);
      }
    }
    return out;
  }

  /**
   * Works that cite a paper, most cited first (or newest, when the filter
   * sorts by date), through the filter.
   *
   * @param {Object} paper - a search record
   * @param {Object} [options] - { filters, libraryID, signal }
   * @return {Promise<{ papers, total, work, report }>} total is how many
   *     cite it in all, of which the first DRILL_LIMIT are in papers
   */
  this.citedBy = function (paper, options = {}) {
    return _drill(paper, { ...options, kind: 'citedBy' });
  };

  /**
   * OpenAlex's related works for a paper, through the filter.
   *
   * @param {Object} paper
   * @param {Object} [options] - { filters, libraryID, signal }
   * @return {Promise<{ papers, total, work, report }>}
   */
  this.related = function (paper, options = {}) {
    return _drill(paper, { ...options, kind: 'related' });
  };

  /**
   * Every copy of a paper OpenAlex knows: publisher, repositories,
   * PubMed, preprint servers. Not filtered.
   *
   * @param {Object} paper
   * @param {Object} [options] - { libraryID, signal }
   * @return {Promise<{ papers, total, work, report }>} each record has
   *     `version` (publishedVersion, acceptedVersion, submittedVersion, '')
   */
  this.versions = function (paper, options = {}) {
    return _drill(paper, { ...options, kind: 'versions' });
  };

  // -- Where papers go ----------------------------------------------------

  /**
   * The folders a search started from `collection` can import into: its
   * project and every subproject under it, depth-first, so the picker reads
   * like the tree.
   *
   * @param {Zotero.Collection} collection
   * @return {Object[]} [{ collection, depth }]
   */
  this.targetsFor = function (collection) {
    if (!collection) {
      return [];
    }
    let root = Zotero.Projects?.projectFor(collection);
    // The top of the project, not the subproject: someone searching from
    // a chapter may still want the paper in the thesis as a whole
    while (root?.parentID) {
      let parent = Zotero.Collections.get(root.parentID);
      if (!parent || !Zotero.Projects.isProject(parent)) {
        break;
      }
      root = parent;
    }
    root = root || collection;
    let out = [];
    let walk = (c, depth) => {
      out.push({ collection: c, depth });
      for (let child of c.getChildCollections(false).
      sort((a, b) => a.name.localeCompare(b.name))) {
        walk(child, depth + 1);
      }
    };
    walk(root, 0);
    return out;
  };

  /**
   * @param {Zotero.Collection} parent
   * @param {String} name
   * @return {Promise<Zotero.Collection>}
   */
  this.createSubproject = async function (parent, name) {
    let collection = new Zotero.Collection();
    collection.libraryID = parent.libraryID;
    collection.name = name;
    collection.parentID = parent.id;
    await collection.saveTx();
    // A subcollection of a project is its subproject; give it its folder
    // now, the way Home does, so the picker and Home agree
    if (Zotero.Projects?.projectFor(parent)) {
      try {
        await Zotero.Projects.ensure(collection);
      }
      catch (e) {
        Zotero.logError(e);
      }
    }
    return collection;
  };

  /**
   * Bring the chosen papers into a collection.
   *
   * A paper already in the library is added to the collection rather than
   * imported again. A new one goes through the DOI translators (full
   * metadata) and falls back to the search record. Then, if asked, the
   * open-access PDF is fetched the way "Find Available PDF" does.
   *
   * Cancelling stops before the next paper; what is already in stays in.
   *
   * @param {Object[]} papers
   * @param {Object} options
   * @param {Zotero.Collection} options.collection
   * @param {Boolean} [options.attachPDFs=true]
   * @param {Object} [options.provenance] - { need, queries, filters }: when
   *     given, the ledger records where each paper was found and that the
   *     person chose it (Zotero.AI.Ledger.Hooks.recordPaperChoices)
   * @param {AbortSignal} [options.signal]
   * @param {Function} [options.onProgress] - ({ done, total, paper })
   * @return {Promise<{ items: Zotero.Item[], added: Integer, linked: Integer,
   *     pdfs: Integer, failed: Object[] }>}
   */
  this.importPapers = async function (papers, {
    collection,
    attachPDFs = true,
    provenance,
    signal,
    onProgress
  } = {}) {
    if (!collection) {
      throw new Error('PaperSearch: no collection to import into');
    }
    let result = { items: [], added: 0, linked: 0, pdfs: 0, failed: [] };
    let chosen = [];
    // The library may have changed since the search (an import from
    // this dialog a minute ago, a sync), and `inLibrary` with it
    await this.markInLibrary(papers, collection.libraryID);
    // The same paper ticked twice -- in the results and again under
    // another paper's Cited by -- is two objects but one import
    let seen = new Map();
    let keysOf = (p) => [
    p.doi && 'doi:' + _bareDOI(p.doi),
    p.openalex && 'openalex:' + p.openalex,
    p.s2 && 's2:' + p.s2,
    !p.doi && this.titleKey(p.title).length >= 12 && 'title:' + this.titleKey(p.title)].
    filter(Boolean);
    let total = papers.length;
    let done = 0;
    for (let paper of papers) {
      if (signal?.aborted) {
        break;
      }
      onProgress?.({ done, total, paper });
      let keys = keysOf(paper);
      let twin = keys.map((k) => seen.get(k)).find(Boolean);
      if (twin) {
        paper.inLibrary = twin.id;
        done++;
        continue;
      }
      try {
        let item;
        if (paper.inLibrary) {
          item = await Zotero.Items.getAsync(paper.inLibrary);
        }
        let linked = !!item;
        if (item) {
          result.linked++;
        } else
        {
          // save() looks the DOI up again and hands back an existing
          // item rather than duplicating it; the collection check
          // below covers that case too
          item = await Zotero.AI.SaveFromSearch.save(paper, {
            libraryID: collection.libraryID,
            collectionID: collection.id
          });
          result.added++;
        }
        if (!item) {
          throw new Error('no item');
        }
        let dirty = false;
        if (!item.inCollection(collection.id)) {
          item.addToCollection(collection.id);
          dirty = true;
        }
        // Crossref, and so the DOI translator, has no abstract for
        // most papers; the search found one, and a new item without
        // it is worse for every later step (ranking, asking, review).
        // An item that was already there is the person's: left alone
        if (!linked && paper.abstract && !item.getField('abstractNote') &&
        Zotero.ItemFields.isValidForType(Zotero.ItemFields.getID('abstractNote'), item.itemTypeID)) {
          item.setField('abstractNote', paper.abstract);
          dirty = true;
        }
        if (dirty) {
          await item.saveTx();
        }
        paper.inLibrary = item.id;
        for (let k of keys) {
          seen.set(k, item);
        }
        result.items.push(item);
        chosen.push({ paper, item, linked });
        if (attachPDFs && !signal?.aborted && item.isRegularItem() &&
        !item.numAttachments()) {
          try {
            let attachment = await Zotero.Attachments.addAvailableFile(item);
            // The resolvers work from the DOI; an arXiv-only paper
            // has none, but the search often named its PDF
            if (!attachment && paper.pdfURL) {
              attachment = await Zotero.Attachments.addFileFromURLs(item,
              [{ url: paper.pdfURL }]);
            }
            if (attachment) {
              result.pdfs++;
            }
          }
          catch (e) {
            Zotero.debug('PaperSearch: no PDF for ' + paper.title + ': ' + e, 2);
          }
        }
      }
      catch (e) {
        Zotero.logError(e);
        result.failed.push({ paper, error: String(e.message || e) });
      }
      done++;
      onProgress?.({ done, total, paper });
    }
    if (provenance && chosen.length) {
      await Zotero.AI?.Ledger?.Hooks?.recordPaperChoices?.({
        ...provenance,
        chosen,
        collection
      });
    }
    return result;
  };
}();