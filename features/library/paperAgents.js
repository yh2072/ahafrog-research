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
 * Paper agents: a paper turned into tools you can call, checked against the
 * numbers the paper itself reports. (After Miao et al. 2026, "Paper2Agent".)
 *
 * One paper's agent lives in that paper's own folder in its project,
 * `<project>/papers/<Author-Year-Title>/agents/` (agents built before papers
 * had folders are in `<project>/code/.ahafrog/agents/<itemKey>/` until the
 * project is migrated):
 *
 *   manifest.json   what the agent is: paper, code/data links, the paper's
 *                   reported results (the answer key), environment, tools,
 *                   reproduction tests, the status of each, timestamps, and
 *                   which local agent built it
 *   log.jsonl       every step, one JSON object a line: who did it (user,
 *                   app, agent), when, and what
 *   TASK.md         the exact instructions the local agent was given
 *   paper.txt       the paper's text, for the agent to read
 *   repo/           the cloned code
 *   env/            the isolated environment, and env/README.md on how it
 *                   was made
 *   tools/          small CLI programs, one per tool
 *   runs/<id>.json  every tool call: inputs, output, timing -- what a
 *                   hypothesis cites as evidence
 *
 * The pipeline is five steps and each one waits for the researcher's click:
 * find the code and data links, extract the reported results, build (a local
 * coding agent clones, installs into an isolated env, wraps the analyses as
 * tools and writes tests), verify (run the tests and compare with the
 * paper), and expose (choose which passing tools others may call). Nothing
 * here clones, installs or runs code on its own.
 *
 * The tool contract is deliberately plain: a tool's `entry` is an argv
 * relative to the agent folder; it gets its arguments as one JSON object on
 * stdin (also in $AHAFROG_TOOL_ARGS) and prints one JSON object on stdout.
 * That makes every tool testable and callable the same way, from the item
 * pane, from chat, from a cross-paper analysis, and over MCP.
 *
 * @namespace
 */

Zotero.PaperAgents = new function () {
  const VERSION = 1;
  const MANIFEST = 'manifest.json';
  const LOG = 'log.jsonl';
  const ANALYSES = '_analyses';
  const MCP_PATH = '/mcp/paper-agents';
  const SERVER_NAME = 'ahafrog-paper-agents';
  const TEST_TIMEOUT = 10 * 60 * 1000;
  const CALL_TIMEOUT = 5 * 60 * 1000;
  const OUTPUT_KEEP = 20000;
  const TEXT_FOR_MODEL = 60000;
  const MAX_RESULTS = 16;
  this.VERSION = VERSION;
  this.MCP_PATH = MCP_PATH;
  this.SERVER_NAME = SERVER_NAME;
  this.STAGES = ['new', 'links', 'results', 'built', 'tested'];

  // -- Places -------------------------------------------------------------

  function _top(item) {
    if (!item) {
      return null;
    }
    return item.parentItemID ? Zotero.Items.get(item.parentItemID) : item;
  }

  function _item(itemOrID) {
    if (!itemOrID) {
      return null;
    }
    if (typeof itemOrID == 'object') {
      return _top(itemOrID);
    }
    return _top(Zotero.Items.get(itemOrID));
  }

  /**
   * The project a paper's agent belongs to: the current project when the
   * paper is in it, else the first project that holds the paper.
   *
   * @param {Zotero.Item} item
   * @return {Zotero.Collection|null}
   */
  this.projectForItem = function (item) {
    item = _item(item);
    if (!item || !Zotero.Projects) {
      return null;
    }
    let projects = [];
    for (let id of item.getCollections()) {
      let project = Zotero.Projects.projectFor(Zotero.Collections.get(id));
      if (project && !projects.some((p) => p.id == project.id)) {
        projects.push(project);
      }
    }
    let current = Zotero.Projects.getCurrent();
    return projects.find((p) => current && p.id == current.id) || projects[0] || null;
  };

  /**
   * `<project>/code/.ahafrog/agents`, made if missing.
   *
   * @param {Zotero.Collection} collection
   * @return {Promise<String>}
   */
  this.agentsRoot = async function (collection) {
    let folder = await Zotero.Projects.ensure(collection);
    let root = PathUtils.join(folder, 'code', '.ahafrog', 'agents');
    await IOUtils.makeDirectory(root, { createAncestors: true, ignoreExisting: true });
    return root;
  };

  /**
   * @param {Zotero.Item} item
   * @param {Zotero.Collection} [collection]
   * @return {Promise<String|null>} the agent folder (made if missing), or
   *     null when the paper is in no project
   */
  this.dirFor = async function (item, collection) {
    item = _item(item);
    collection = collection || this.projectForItem(item);
    if (!item || !collection) {
      return null;
    }
    // In the paper's own folder, papers/<Author-Year-Title>/agents/, beside
    // its PDF -- a build from before that layout is still found by
    // existingDirFor() until the project's migration moves it
    let old = await this.existingDirFor(item, collection);
    if (old) {
      return old;
    }
    let dir = PathUtils.join(await Zotero.Projects.ensureItemFolder(item, collection), 'agents');
    await IOUtils.makeDirectory(dir, { ignoreExisting: true });
    return dir;
  };

  /**
   * The agent folder if one exists already, without making anything.
   */
  this.existingDirFor = async function (item, collection) {
    item = _item(item);
    collection = collection || this.projectForItem(item);
    let folder = collection && Zotero.Projects.folderFor(collection);
    if (!item || !folder) {
      return null;
    }
    let itemFolder = await Zotero.Projects.itemFolderFor(item, collection);
    let candidates = [
    itemFolder && PathUtils.join(itemFolder, 'agents'),
    // Built before papers had folders of their own
    PathUtils.join(folder, 'code', '.ahafrog', 'agents', item.key)].
    filter(Boolean);
    for (let dir of candidates) {
      if (await IOUtils.exists(PathUtils.join(dir, MANIFEST))) {
        return dir;
      }
    }
    return null;
  };

  // -- Manifest and log ---------------------------------------------------

  let _chains = new Map();
  function _serial(key, fn) {
    let run = (_chains.get(key) || Promise.resolve()).then(fn);
    _chains.set(key, run.catch(() => {}));
    return run;
  }

  function _now() {
    return new Date().toISOString();
  }

  function _newID() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  this.emptyManifest = function (item, collection) {
    let creators = item.getCreators().map((c) => c.lastName || c.name).filter(Boolean);
    return {
      version: VERSION,
      paper: {
        key: item.key,
        libraryID: item.libraryID,
        title: item.getDisplayTitle(),
        creators,
        year: String(item.getField('date', true, true) || '').slice(0, 4) || null,
        doi: item.getField('DOI') || null
      },
      project: collection ? { key: collection.key, name: collection.name } : null,
      stage: 'new',
      links: { proposed: [], confirmed: null },
      results: { proposed: [], confirmed: null },
      env: null,
      tools: [],
      tests: [],
      status: { tests: {}, tools: {}, verifiedAt: null },
      exposed: [],
      builtBy: null,
      created: _now(),
      updated: _now()
    };
  };

  /**
   * @param {String} dir
   * @return {Promise<Object|null>}
   */
  this.readManifest = async function (dir) {
    try {
      return await IOUtils.readJSON(PathUtils.join(dir, MANIFEST));
    }
    catch {
      return null;
    }
  };

  this.writeManifest = function (dir, manifest) {
    return _serial(dir, async () => {
      manifest.updated = _now();
      let path = PathUtils.join(dir, MANIFEST);
      await IOUtils.writeUTF8(path, JSON.stringify(manifest, null, '\t'), { tmpPath: path + '.tmp' });
      return manifest;
    });
  };

  /**
   * A paper's manifest, or null when it has no agent yet.
   */
  this.load = async function (item, collection) {
    let dir = await this.existingDirFor(item, collection);
    return dir ? this.readManifest(dir) : null;
  };

  /**
   * Read, change and write a paper's manifest, making it if needed.
   *
   * @return {Promise<{ dir, manifest }>}
   */
  this.change = async function (item, change, collection) {
    item = _item(item);
    collection = collection || this.projectForItem(item);
    let dir = await this.dirFor(item, collection);
    if (!dir) {
      throw new Error('PaperAgents: this paper is not in a project');
    }
    let manifest = (await this.readManifest(dir)) || this.emptyManifest(item, collection);
    await change(manifest, dir);
    await this.writeManifest(dir, manifest);
    return { dir, manifest };
  };

  /**
   * Append one step to the agent's log.
   *
   * @param {String} dir
   * @param {String} step - e.g. links-found, build-start, test, tool-call
   * @param {Object} [data]
   * @param {String} [actor] - user (the researcher), ai (a model call),
   *     agent (the local coding agent, or an MCP client), app (the app's
   *     own deterministic code: link finding, running tests)
   */
  this.log = function (dir, step, data = {}, actor = 'app') {
    let line = JSON.stringify({ ts: _now(), actor, step, ...data }) + '\n';
    return _serial(dir + '#log', () => IOUtils.writeUTF8(PathUtils.join(dir, LOG), line,
    { mode: 'appendOrCreate' }));
  };

  // Bumped when a prompt changes in a way a reader of the ledger should be
  // able to tell apart
  const PROMPT_VERSIONS = {
    results: 'paper2agent-results-2',
    build: 'paper2agent-task-2',
    plan: 'paper2agent-plan-2',
    summary: 'paper2agent-summary-2'
  };
  this.PROMPT_VERSIONS = PROMPT_VERSIONS;

  function _model() {
    try {
      return Zotero.AI.Routing?.modelFor('paper2agent') || Zotero.Prefs.get('ai.model') || '';
    }
    catch {
      return '';
    }
  }

  /**
   * The same step in the app's provenance ledger (Zotero.AI.Ledger), which
   * tells a person, a model and a data source apart: log.jsonl is the
   * agent folder's own account, the ledger is what "where did this come
   * from" reads across features. Never throws, never waits on the caller.
   *
   * @param {Object} event
   * @param {String} event.who - human | ai | agent | source
   * @param {String} [event.name] - the model, agent or source
   * @param {String} [event.version] - the prompt version, for ai and agent
   * @return {Promise<String|null>} the event ID
   */
  this.ledger = async function ({ who, name, version, action, item, inputs = [], outputs = [], decision, data, libraryID }) {
    let Ledger = Zotero.AI?.Ledger;
    if (!Ledger) {
      return null;
    }
    try {
      let actor = who == 'human' ?
      Ledger.actors.human() :
      who == 'source' ?
      Ledger.actors.source(name)
      // A local coding agent is a model too, named by the agent
      : Ledger.actors.ai(name || _model(), version);
      return await Ledger.record({
        actor,
        action,
        inputs: [...(item ? [`item:${item.key}`] : []), ...inputs],
        outputs,
        decision,
        data: { surface: 'paper2agent', ...data },
        libraryID: libraryID ?? item?.libraryID
      });
    }
    catch (e) {
      Zotero.debug('PaperAgents: not in the ledger: ' + e, 2);
      return null;
    }
  };

  // The ledger's name for one paper agent as built: the paper and when
  function _agentRef(manifest) {
    let stamp = String(manifest.builtAt || manifest.created || '').replace(/[^\dTZ]/g, '');
    return `artifact:paper-agent/${manifest.paper.key}@${stamp || 'new'}`;
  }

  this.readLog = async function (dir) {
    try {
      let text = await IOUtils.readUTF8(PathUtils.join(dir, LOG));
      return text.split('\n').filter(Boolean).map((l) => {
        try {
          return JSON.parse(l);
        }
        catch {
          return { raw: l };
        }
      });
    }
    catch {
      return [];
    }
  };

  /**
   * The project's paper agents, each with its paper.
   *
   * @param {Zotero.Collection} collection
   * @return {Promise<Object[]>} [{ item, manifest, dir, badge }]
   */
  this.listForProject = async function (collection) {
    let folder = Zotero.Projects.folderFor(collection);
    if (!folder) {
      return [];
    }
    // itemKey -> agent folder: each paper's own folder, then any left in
    // the old code/.ahafrog/agents/<KEY>/ by a project not yet migrated
    let dirs = new Map();
    for (let [key, itemFolder] of await Zotero.Projects.itemFolders(collection)) {
      dirs.set(key, PathUtils.join(itemFolder, 'agents'));
    }
    let root = PathUtils.join(folder, 'code', '.ahafrog', 'agents');
    try {
      for (let dir of await IOUtils.getChildren(root)) {
        let name = PathUtils.filename(dir);
        if (!name.startsWith('_') && !(await IOUtils.exists(PathUtils.join(dirs.get(name) || '', MANIFEST)))) {
          dirs.set(name, dir);
        }
      }
    }
    catch {

      // No old agents folder
    }let out = [];
    for (let [name, dir] of dirs) {
      let manifest = await this.readManifest(dir);
      if (!manifest) {
        continue;
      }
      let item = await Zotero.Items.getByLibraryAndKeyAsync(collection.libraryID, name);
      if (!item || item.deleted) {
        continue;
      }
      out.push({ item, manifest, dir, badge: this.badge(manifest) });
    }
    return out.sort((a, b) => a.item.getDisplayTitle().localeCompare(b.item.getDisplayTitle()));
  };

  // -- Step 1: code and data links ----------------------------------------

  const HOSTS = [
  [/(^|\.)github\.com$/, 'code'],
  [/(^|\.)gitlab\.com$/, 'code'],
  [/(^|\.)bitbucket\.org$/, 'code'],
  [/(^|\.)codeocean\.com$/, 'code'],
  [/(^|\.)sourceforge\.net$/, 'code'],
  [/(^|\.)huggingface\.co$/, 'code'],
  [/(^|\.)pypi\.org$/, 'code'],
  [/(^|\.)cran\.r-project\.org$/, 'code'],
  [/(^|\.)bioconductor\.org$/, 'code'],
  [/(^|\.)zenodo\.org$/, 'data'],
  [/(^|\.)osf\.io$/, 'data'],
  [/(^|\.)figshare\.com$/, 'data'],
  [/(^|\.)datadryad\.org$/, 'data'],
  [/(^|\.)kaggle\.com$/, 'data'],
  [/(^|\.)dataverse\./, 'data'],
  [/(^|\.)physionet\.org$/, 'data'],
  [/(^|\.)openneuro\.org$/, 'data'],
  [/(^|\.)ncbi\.nlm\.nih\.gov$/, 'data'],
  [/(^|\.)ebi\.ac\.uk$/, 'data'],
  [/(^|\.)synapse\.org$/, 'data'],
  [/(^|\.)mendeley\.com$/, 'data']];

  // DOIs of data/software repositories, reached through doi.org
  const DOI_PREFIXES = [
  [/^10\.5281\/zenodo/i, 'data'],
  [/^10\.6084\/m9\.figshare/i, 'data'],
  [/^10\.5061\/dryad/i, 'data'],
  [/^10\.17605\/osf\.io/i, 'data'],
  [/^10\.24433\/co\./i, 'code'],
  [/^10\.7910\/dvn/i, 'data']];

  const SECTION_HEADS = /(code\s+(and\s+data\s+)?availability|data\s+(and\s+code\s+)?availability|software\s+availability|availability\s+of\s+(data|code)(\s+and\s+(materials|code|data))?|data\s+access(ibility)?|code\s+access|(代码|数据)(与(代码|数据))?(可用性|获取|可得性))/gi;
  const SECTION_SPAN = 1500;
  const SECTION_ENDS = /\n\s*(references|bibliography|acknowledg|author\s+contributions|competing\s+interests|conflicts?\s+of\s+interest|funding|ethics|supplementary|参考文献|致谢|作者贡献)/i;
  const GITHUB_NOT_REPOS = new Set(['features',
  'about',
  'orgs',
  'sponsors',
  'topics',
  'marketplace',
  'pricing',
  'login',
  'join',
  'settings',
  'site',
  'collections']);

  function _kindFor(url) {
    let host = url.hostname.toLowerCase();
    if (host == 'doi.org' || host == 'dx.doi.org') {
      let doi = decodeURIComponent(url.pathname.slice(1));
      let hit = DOI_PREFIXES.find(([re]) => re.test(doi));
      return hit ? hit[1] : null;
    }
    let hit = HOSTS.find(([re]) => re.test(host));
    return hit ? hit[1] : null;
  }

  function _normalize(url) {
    let host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (host == 'github.com' || host == 'gitlab.com' || host == 'bitbucket.org') {
      let parts = url.pathname.split('/').filter(Boolean);
      if (parts.length < 2 || host == 'github.com' && GITHUB_NOT_REPOS.has(parts[0].toLowerCase())) {
        return null;
      }
      let repo = parts[1].replace(/\.git$/i, '');
      return `https://${host}/${parts[0]}/${repo}`;
    }
    return `https://${host}${url.pathname.replace(/\/+$/, '')}${url.search}`;
  }

  /**
   * Code and data links in a paper's text, with the ones under a
   * "Code/Data availability" heading first.
   *
   * Pure: text in, links out. PDF text breaks long URLs across lines, so a
   * URL ending in "/" or "-" at a line end is joined with the next line.
   *
   * @param {String} text
   * @param {Object} [extra] - { urls: [] } other places to look (the item's URL field)
   * @return {Object[]} [{ url, kind: 'code'|'data', host, inSection, context }]
   */
  this.findLinks = function (text, { urls = [] } = {}) {
    text = String(text || '').
    replace(/(https?:\/\/\S*[/\-_.])[ \t]*\r?\n[ \t]*(?=[A-Za-z0-9])/g, '$1').
    replace(/­/g, '');
    // A section runs to the next heading that is not about availability
    // (References, Acknowledgements, ...) or SECTION_SPAN characters
    let sections = [];
    for (let m of text.matchAll(SECTION_HEADS)) {
      let start = m.index + m[0].length;
      let rest = text.slice(start, start + SECTION_SPAN);
      let next = rest.search(SECTION_ENDS);
      sections.push([m.index, start + (next < 0 ? rest.length : next)]);
    }
    let inSection = (i) => sections.some(([a, b]) => i >= a && i < b);
    let found = new Map();
    let consider = (raw, index) => {
      let candidate = raw.replace(/[.,;:!?)\]}>'"’”]+$/, '');
      // An opening bracket inside the URL keeps its closing one
      if (/\(/.test(candidate) && raw.slice(candidate.length).startsWith(')')) {
        candidate += ')';
      }
      if (!/^https?:\/\//i.test(candidate)) {
        candidate = 'https://' + candidate.replace(/^\/+/, '');
      }
      let url;
      try {
        url = new URL(candidate);
      }
      catch {
        return;
      }
      let kind = _kindFor(url);
      if (!kind) {
        return;
      }
      let normal = _normalize(url);
      if (!normal) {
        return;
      }
      let section = index >= 0 && inSection(index);
      let prev = found.get(normal);
      if (prev) {
        prev.inSection = prev.inSection || section;
        return;
      }
      let context = index >= 0 ?
      text.slice(Math.max(0, index - 100), index + raw.length + 60).replace(/\s+/g, ' ').trim() :
      '';
      found.set(normal, {
        url: normal,
        kind,
        host: url.hostname.toLowerCase().replace(/^www\./, ''),
        inSection: section,
        context
      });
    };
    let re = /\b(?:https?:\/\/|www\.)[^\s<>"'{}[\]]+|\b(?:github\.com|gitlab\.com|zenodo\.org|osf\.io|figshare\.com|doi\.org)\/[^\s<>"'{}[\]]+/gi;
    for (let m of text.matchAll(re)) {
      consider(m[0], m.index);
    }
    for (let u of urls) {
      if (u) {
        consider(String(u), -1);
      }
    }
    let rank = (l) => (l.inSection ? 0 : 2) + (l.kind == 'code' ? 0 : 1);
    return [...found.values()].sort((a, b) => rank(a) - rank(b));
  };

  /**
   * The paper's text: its attachment's indexed text, else what a Coding
   * workspace already wrote for it.
   *
   * @param {Zotero.Item} item
   * @return {Promise<String>}
   */
  this.paperText = async function (item, collection) {
    item = _item(item);
    let text = '';
    try {
      let attachment = await item.getBestAttachment();
      if (attachment) {
        text = (await attachment.attachmentText) || '';
      }
    }
    catch (e) {
      Zotero.debug('PaperAgents: attachmentText failed: ' + e, 2);
    }
    if (!text) {
      collection = collection || this.projectForItem(item);
      let folder = collection && Zotero.Projects.folderFor(collection);
      if (folder) {
        let path = await Zotero.Projects.paperTextPath(folder, item.key);
        if (path) {
          text = await IOUtils.readUTF8(path);
        }
      }
    }
    return text;
  };

  /**
   * Step 1: propose links from the paper. Nothing is fetched.
   *
   * @return {Promise<Object>} the manifest
   */
  this.detectLinks = async function (item, { collection, text } = {}) {
    item = _item(item);
    text = text ?? (await this.paperText(item, collection));
    let urls = [item.getField('url')].filter(Boolean);
    let links = this.findLinks(text, { urls });
    let { manifest } = await this.change(item, async (m, dir) => {
      m.links.proposed = links;
      if (m.stage == 'new') {
        m.stage = 'links';
      }
      if (text) {
        await IOUtils.writeUTF8(PathUtils.join(dir, 'paper.txt'), text);
      }
      await this.log(dir, 'links-found', { count: links.length, textChars: text.length });
    }, collection);
    this.ledger({ who: 'source', name: 'paper-text', action: 'extract', item, data: { step: 'links', count: links.length } });
    return manifest;
  };

  /**
   * The researcher's choice of links.
   *
   * @param {Object[]} links - [{ url, kind }]; may include ones they typed
   */
  this.confirmLinks = async function (item, links, { collection } = {}) {
    let clean = (links || []).map((l) => ({
      url: String(l.url || '').trim(),
      kind: l.kind == 'data' ? 'data' : 'code'
    })).filter((l) => /^https?:\/\//i.test(l.url));
    let { manifest } = await this.change(item, async (m, dir) => {
      m.links.confirmed = clean;
      m.links.confirmedAt = _now();
      await this.log(dir, 'links-confirmed', { links: clean }, 'user');
    }, collection);
    this.ledger({ who: 'human', action: 'decide', decision: 'accept', item: _item(item), data: { step: 'links', links: clean } });
    return manifest;
  };

  // -- Step 2: the paper's reported results -------------------------------

  /**
   * The first JSON value in a model's reply, fenced or not.
   */
  this.parseJSON = function (text) {
    text = String(text || '').trim();
    let fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) {
      text = fence[1].trim();
    }
    try {
      return JSON.parse(text);
    }
    catch {}
    let start = text.search(/[[{]/);
    if (start < 0) {
      return null;
    }
    let open = text[start];
    let close = open == '{' ? '}' : ']';
    let end = text.lastIndexOf(close);
    while (end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      }
      catch {
        end = text.lastIndexOf(close, end - 1);
      }
    }
    return null;
  };

  function _num(v) {
    if (typeof v == 'number') {
      // NaN from a tolerance field typed as "abc" is not a number to
      // compare against: it would fail every test without saying why
      return Number.isFinite(v) ? v : null;
    }
    if (typeof v == 'string' && /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*%?\s*$/.test(v)) {
      return parseFloat(v);
    }
    return null;
  }

  function _tolerance(t, value) {
    if (typeof t == 'number') {
      return { rel: t };
    }
    if (t && typeof t == 'object') {
      let out = {};
      if (_num(t.abs) !== null) {
        out.abs = Math.abs(_num(t.abs));
      }
      if (_num(t.rel) !== null) {
        out.rel = Math.abs(_num(t.rel));
      }
      if (Object.keys(out).length) {
        return out;
      }
    }
    return typeof value == 'number' ? { rel: 0.05 } : null;
  }

  this.normalizeResults = function (list) {
    if (list && !Array.isArray(list) && Array.isArray(list.results)) {
      list = list.results;
    }
    if (!Array.isArray(list)) {
      return [];
    }
    let seen = new Set();
    let out = [];
    for (let [i, r] of list.entries()) {
      if (!r || typeof r != 'object') {
        continue;
      }
      let value = _num(r.value) ?? (r.value === undefined || r.value === null ? null : String(r.value));
      if (value === null || value === '') {
        continue;
      }
      let id = String(r.id || `r${i + 1}`).replace(/[^\w-]/g, '_');
      while (seen.has(id)) {
        id += '_';
      }
      seen.add(id);
      let where = r.where && typeof r.where == 'object' ? r.where : {};
      out.push({
        id,
        claim: String(r.claim || r.description || '').trim(),
        value,
        unit: r.unit ? String(r.unit) : '',
        tolerance: _tolerance(r.tolerance, value),
        where: {
          page: where.page ?? r.page ?? null,
          figure: where.figure ?? r.figure ?? null,
          table: where.table ?? r.table ?? null,
          section: where.section ?? r.section ?? null
        },
        quote: r.quote ? String(r.quote).slice(0, 400) : '',
        ...(r.check && typeof r.check == 'object' ? { check: r.check } : {})
      });
    }
    return out.slice(0, MAX_RESULTS);
  };

  // Text compared for "is this in the paper": no spaces, no soft hyphens,
  // one kind of dash and quote, case-folded. PDF text breaks lines and
  // hyphenates where the model's copy does not.
  function _squash(text, { spaces = false } = {}) {
    return String(text || '').
    normalize('NFKC').
    replace(/[\u00ad\u200b]/g, '').
    replace(/-\s*\n\s*/g, '').
    replace(/[\u2010-\u2015\u2212]/g, '-').
    replace(/[\u2018\u2019\u201c\u201d]/g, '\'')
    // Numbers are compared with one space kept, or "F1 0.80" would
    // read as "f10.80"
    .replace(/\s+/g, spaces ? ' ' : '').
    toLowerCase();
  }

  // The ways a reported number may be printed: 0.912 as "0.912" or ".912",
  // 91.2 also as "91.2%"
  function _numberForms(value) {
    let n = _num(value);
    if (n === null) {
      return [_squash(value, { spaces: true })].filter(Boolean);
    }
    let s = String(value).trim().replace(/%$/, '');
    let forms = new Set([s, String(n)]);
    for (let f of [...forms]) {
      if (/^-?0\./.test(f)) {
        forms.add(f.replace(/^(-?)0\./, '$1.'));
      }
    }
    return [...forms].map((f) => _squash(f)).filter(Boolean);
  }

  /**
   * Whether each result can be found in the paper: its quote in the text
   * (ignoring spaces and line-break hyphens), and its value in the quote
   * (else anywhere in the text). The page a model names cannot be checked
   * against flat text, so it is never marked as checked.
   *
   * Pure: results and text in, results with `check` out.
   *
   * @param {Object[]} results - normalizeResults() output
   * @param {String} text - the paper's text
   * @return {Object[]} each with check: { quote: 'found'|'missing'|'none',
   *     value: 'in-quote'|'in-text'|'missing' }
   */
  this.checkResults = function (results, text) {
    let paper = _squash(text);
    // A word hyphenated at a line end ("sleep-\ninsight") loses its
    // hyphen above; compare without hyphens too
    let bare = paper.replace(/-/g, '');
    let spaced = _squash(text, { spaces: true });
    return (results || []).map((r) => {
      let quote = _squash(r.quote);
      let quoteState = !quote ?
      'none' :
      paper.includes(quote) || bare.includes(quote.replace(/-/g, '')) ? 'found' : 'missing';
      let forms = _numberForms(r.value);
      // A number counts only as a whole number: 0.91 is not in 0.912,
      // but 0.8 is in "0.80" and 91 in "91.0" -- trailing zeros only
      let has = (hay, f) => {
        let at = hay.indexOf(f);
        while (at >= 0) {
          let before = hay[at - 1] || '';
          let rest = hay.slice(at + f.length).replace(f.includes('.') ? /^0+/ : /^(\.0+)(?!\d)/, '');
          if (!/[\d.]/.test(before) && !/^\d/.test(rest) && !/^\.\d/.test(rest)) {
            return true;
          }
          at = hay.indexOf(f, at + 1);
        }
        return false;
      };
      // A quote the paper does not contain vouches for nothing
      let quoteSpaced = _squash(r.quote, { spaces: true });
      let valueState = quoteState == 'found' && forms.some((f) => has(quoteSpaced, f)) ?
      'in-quote' :
      forms.some((f) => has(spaced, f)) ? 'in-text' : 'missing';
      return { ...r, check: { quote: quoteState, value: valueState } };
    });
  };

  /**
   * Results whose quote or value could not be found in the paper.
   */
  this.uncheckedResults = function (results) {
    return (results || []).filter((r) => r.check && (r.check.quote != 'found' || r.check.value == 'missing'));
  };

  // The language claims, plans and summaries are written in: the app's
  // (Settings), not whatever the paper or the question happens to be in
  function _language() {
    let zh = Zotero.AF?.I18n?.isChinese ?
    Zotero.AF.I18n.isChinese() :
    /^zh/i.test(Zotero.locale || '');
    return zh ? 'Simplified Chinese' : 'English';
  }
  this.outputLanguage = _language;

  this.resultsPrompt = function (title, text, figures) {
    let figs = figures.length ?
    'Figures detected in the PDF: ' + figures.map((f) => `Figure ${f.number || f.id} (page ${f.page ?? '?'})`).join('; ') + '\n\n' :
    '';
    let truncated = text.length > TEXT_FOR_MODEL;
    return [
    {
      role: 'system',
      content: 'You extract the key quantitative results a paper reports, to be used as the answer key ' +
      'for reproducing the paper\'s analyses with its released code. A wrong number here makes a ' +
      'correct reproduction fail, or a wrong one pass, so be exact:\n' +
      '- Only report numbers that are printed in the text below, as printed (same digits, same ' +
      'precision). Never compute, convert, round or guess a number.\n' +
      '- Only the paper\'s own results: not numbers it cites from other work, not numbers from ' +
      'the abstract that the body does not report.\n' +
      '- "quote" is copied character for character from the text, a single sentence or table row ' +
      'that contains the value. It is checked against the text; a quote that is not there marks ' +
      'the result as unverified.\n' +
      '- "page" only when the text itself shows the page (a page marker or header); otherwise ' +
      'null. Never estimate a page from position in the text.\n' +
      '- A value given with a comparison or range ("p < 0.001", "0.8-0.9") is a string, as printed.\n' +
      '- When you are not sure a number is a reported result of this paper, leave it out. ' +
      'Fewer, certain results are better than many.\n' +
      'Answer with JSON only.'
    },
    {
      role: 'user',
      content: `Paper: ${title}\n\n${figs}` +
      'List up to 12 key reported results that running the paper\'s main analyses should reproduce ' +
      '(headline metrics, effect sizes, accuracies, counts, p-values). Return ' +
      '{"results":[{"id":"r1","claim":"what is measured, on which data, under which setting",' +
      '"value":0.912,"unit":"","tolerance":{"rel":0.05},' +
      '"where":{"page":null,"figure":"3b","table":null,"section":"Results"},' +
      '"quote":"the sentence it comes from, copied exactly"}]}. ' +
      `Write each "claim" in ${_language()}; keep "quote" in the paper's own language. ` +
      'Use a tolerance that reflects the reported precision and run-to-run noise (abs or rel).' + (
      truncated ?
      ` Only the first ${TEXT_FOR_MODEL} characters of the paper are below; do not report results you cannot see.` :
      '') +
      '\n\n--- PAPER TEXT ---\n' + text.slice(0, TEXT_FOR_MODEL)
    }];

  };

  /**
   * Step 2: ask the model for the reported numbers. Nothing is run.
   *
   * @return {Promise<Object>} the manifest
   */
  this.extractResults = async function (item, { collection, text, signal } = {}) {
    item = _item(item);
    text = text ?? (await this.paperText(item, collection));
    if (!text) {
      throw new Error('PaperAgents: no text for this paper yet');
    }
    let figures = [];
    try {
      let attachment = await item.getBestAttachment();
      if (attachment && Zotero.AI?.MainFigures) {
        figures = await Zotero.AI.MainFigures.rankedManifestFigures(attachment, 20);
      }
    }
    catch (e) {
      Zotero.debug('PaperAgents: no figures: ' + e, 2);
    }
    let reply = await Zotero.AI.Provider.chat({
      messages: this.resultsPrompt(item.getDisplayTitle(), text, figures),
      surface: 'paper2agent',
      temperature: 0,
      signal
    });
    // What Provider.chat() used for this surface (Routing.modelFor)
    let model = _model();
    let results = this.checkResults(this.normalizeResults(this.parseJSON(reply)), text);
    let unchecked = this.uncheckedResults(results).map((r) => r.id);
    let { manifest } = await this.change(item, async (m, dir) => {
      m.results.proposed = results;
      m.results.extractedBy = { model, prompt: PROMPT_VERSIONS.results, at: _now() };
      if (this.STAGES.indexOf(m.stage) < this.STAGES.indexOf('results')) {
        m.stage = 'results';
      }
      await this.log(dir, 'results-extracted', { count: results.length, unchecked, model }, 'ai');
    }, collection);
    this.ledger({
      who: 'ai',
      name: model,
      version: PROMPT_VERSIONS.results,
      action: 'extract',
      item,
      data: { step: 'results', count: results.length, unchecked }
    });
    return manifest;
  };

  /**
   * The researcher's answer key. Checked again against the paper's text,
   * since a value they edited may no longer be the one the quote holds.
   */
  this.confirmResults = async function (item, results, { collection } = {}) {
    item = _item(item);
    let clean = this.normalizeResults(results);
    let proposed = null;
    let { manifest } = await this.change(item, async (m, dir) => {
      let text = '';
      try {
        text = await IOUtils.readUTF8(PathUtils.join(dir, 'paper.txt'));
      }
      catch {}
      if (!text) {
        text = await this.paperText(item, collection);
      }
      if (text) {
        clean = this.checkResults(clean, text);
      }
      proposed = m.results.proposed || [];
      m.results.confirmed = clean;
      m.results.confirmedAt = _now();
      await this.log(dir, 'results-confirmed', {
        count: clean.length,
        ids: clean.map((r) => r.id),
        unchecked: this.uncheckedResults(clean).map((r) => r.id)
      }, 'user');
    }, collection);
    let same = (r) => proposed.some((p) => p.id == r.id && p.value === r.value && p.claim == r.claim &&
    JSON.stringify(p.tolerance) == JSON.stringify(r.tolerance));
    this.ledger({
      who: 'human',
      action: 'decide',
      decision: clean.length == proposed.length && clean.every(same) ? 'accept' : 'modify',
      item,
      data: { step: 'results', ids: clean.map((r) => r.id) }
    });
    return manifest;
  };

  // -- Step 3: the local agent builds it ----------------------------------

  /**
   * The local agent for this surface: the user's pick for Paper2Agent in
   * Settings, else Coding's preferred agent.
   */
  this.resolveAgent = async function () {
    let agent = null;
    try {
      agent = await Zotero.AI.Routing?.agentFor?.('paper2agent');
    }
    catch (e) {
      Zotero.debug('PaperAgents: routing: ' + e, 2);
    }
    // "No agent" in Settings means none, not Coding's
    if (!agent && Zotero.AI.Routing?.agentPref?.('paper2agent') != 'none') {
      agent = await Zotero.AI.Coding?.Agents?.preferred?.();
    }
    return agent && agent.kind != 'app' ? agent : null;
  };

  this.agentPrompt = function (manifest) {
    let p = manifest.paper;
    let links = (manifest.links.confirmed || []).map((l) => `- ${l.kind}: ${l.url}`).join('\n') || '- (none confirmed: look for the code in paper.txt, and say so in notes if there is none)';
    let results = JSON.stringify(manifest.results.confirmed || [], null, 2);
    return `# Build a paper agent for "${p.title}"${p.year ? ` (${p.year})` : ''}

You are working for a researcher inside AhaFrog-Research. Your job: turn this paper's released code into a small set of tested, callable tools. The researcher approved this run. Work ONLY inside the current folder (this is the \`agents/\` folder of the paper \`${p.key}\`, inside its folder under the project's \`papers/\`).

## Inputs
- \`paper.txt\`: the paper's full text (if present).
- Code and data links the researcher confirmed:
${links}
- The paper's reported results (the answer key), as confirmed by the researcher:
\`\`\`json
${results}
\`\`\`

## Steps
1. Clone the code into \`repo/\` (\`git clone --depth 1 <url> repo\`; a second repo goes in \`repo-2/\`). Download only the data the main analyses need, into \`data/\`; if data is too large (> 2 GB) or needs a login, stop that part and say so in \`notes\`.
2. Create an isolated environment in \`env/\` -- prefer \`uv venv env\` then \`uv pip install --python env/bin/python ...\`; else \`python3 -m venv env\`; for conda use \`conda create -p ./env/conda\`. NEVER install anything system-wide: no sudo, no \`pip install --user\`, no global npm/brew installs, nothing outside this folder. Write \`env/README.md\` saying exactly how the environment was made.
3. Wrap each of the paper's main analyses (at most 6) as a tool: a small program in \`tools/\` that reads ONE JSON object of arguments from stdin and prints ONE JSON object of results to stdout (logs go to stderr). Defaults must reproduce the paper's setting; arguments let a user run it on their own data (e.g. an input file path).
   A tool must compute its output by running the paper's code on the data. NEVER write a reported number, or anything from the answer key, into a tool, a config it reads, or a cached result it prints: a tool that prints the expected number is a fake reproduction, and the researcher will treat it as misconduct. If the analysis cannot be run (missing data, missing weights), the tool fails with an error saying so.
4. For each tool, write at least one reproduction test. Every expected value MUST name a result id from the answer key above (\`"result": "r1"\`); the app takes the value and the tolerance from the answer key and ignores any you write, and drops expectations without a result id. Do NOT change anything to make a test pass: if a number does not reproduce, keep the test as it is (it will fail) and explain why in \`notes\`. Keep each test under 10 minutes; if the full analysis is longer, say so in \`notes\`.
5. Update \`manifest.json\` in place. Fill ONLY these keys and leave every other key exactly as it is:
\`\`\`json
{
  "env": { "kind": "uv|venv|conda|none", "python": "env/bin/python", "setup": "env/README.md" },
  "tools": [
    { "name": "snake_case_name", "description": "what it computes, on what, in the paper's terms",
      "inputSchema": { "type": "object", "properties": { "input_csv": { "type": "string", "description": "..." } } },
      "entry": ["env/bin/python", "tools/snake_case_name.py"],
      "source": "repo/path/to/the/original/script.py" }
  ],
  "tests": [
    { "id": "t1", "tool": "snake_case_name", "inputs": {},
      "expect": [ { "result": "r1", "path": "accuracy", "value": 0.912, "tolerance": { "rel": 0.05 } } ] }
  ],
  "notes": "what worked, what did not, what you skipped and why"
}
\`\`\`
\`path\` is where the value sits in the tool's JSON output (dot notation, e.g. \`metrics.auc\` or \`rows[0].p\`). \`entry\` is an argv relative to this folder.
6. Run each test's command once yourself to check it works, then finish with a short summary of the tools and which tests you expect to pass. The app runs the tests itself afterwards and shows the researcher the comparison with the paper. In \`notes\` and the summary, report only what you ran and saw; say plainly what you did not run, could not check, or are unsure of. Write \`notes\` in ${_language()}.
`;
  };

  /**
   * How to run an agent CLI non-interactively with a task.
   *
   * @return {String[]} arguments
   */
  this.agentArguments = function (agent, prompt) {
    switch (agent.id) {
      case 'claude':
        return ['-p',
        prompt,
        '--output-format',
        'stream-json',
        '--verbose',
        '--permission-mode',
        'acceptEdits',
        '--allowedTools',
        'Bash,Read,Write,Edit,Glob,Grep,WebFetch'];
      case 'codex':
        return ['exec',
        '--json',
        '--skip-git-repo-check',
        '--sandbox',
        'workspace-write',
        '-c',
        'sandbox_workspace_write.network_access=true',
        prompt];
      case 'opencode':
        return ['run', prompt];
      case 'gemini':
      case 'qwen':
      case 'codebuddy':
        return ['-p', prompt];
      default:
        return [prompt];
    }
  };

  /**
   * One stdout line of an agent CLI as something to show: Claude Code's
   * stream-json, Codex's --json events, or plain text.
   *
   * @return {Object|null} { kind: 'text'|'tool'|'result'|'raw', text }
   */
  this.parseAgentLine = function (line) {
    line = String(line || '').trim();
    if (!line) {
      return null;
    }
    let ev;
    try {
      ev = JSON.parse(line);
    }
    catch {
      return { kind: 'raw', text: line };
    }
    if (!ev || typeof ev != 'object') {
      return { kind: 'raw', text: line };
    }
    // Claude Code
    if (ev.type == 'assistant' && ev.message?.content) {
      let parts = [];
      for (let c of ev.message.content) {
        if (c.type == 'text' && c.text) {
          parts.push({ kind: 'text', text: c.text });
        } else
        if (c.type == 'tool_use') {
          let input = c.input || {};
          let what = input.command || input.file_path || input.pattern || input.url || '';
          parts.push({ kind: 'tool', text: `${c.name}${what ? ': ' + what : ''}` });
        }
      }
      if (!parts.length) {
        return null;
      }
      return parts.length == 1 ? parts[0] : { kind: parts[0].kind, text: parts.map((p) => p.text).join('\n') };
    }
    if (ev.type == 'result') {
      return { kind: 'result', text: String(ev.result || ev.subtype || ''), error: !!ev.is_error };
    }
    if (ev.type == 'system' || ev.type == 'user') {
      return null;
    }
    // Codex
    let item = ev.item || ev.msg;
    if (item) {
      if (item.type == 'agent_message') {
        return { kind: 'text', text: String(item.text || item.message || '') };
      }
      if (item.type == 'command_execution' || item.type == 'exec_command_begin') {
        let cmd = Array.isArray(item.command) ? item.command.join(' ') : item.command;
        return { kind: 'tool', text: 'Bash: ' + (cmd || '') };
      }
      if (item.type == 'file_change' || item.type == 'patch_apply_begin') {
        return { kind: 'tool', text: 'Edit' };
      }
      return null;
    }
    if (ev.type == 'turn.completed') {
      return { kind: 'result', text: '' };
    }
    if (typeof ev.text == 'string') {
      return { kind: 'text', text: ev.text };
    }
    return null;
  };

  function _subprocess() {
    return ChromeUtils.importESModule('resource://gre/modules/Subprocess.sys.mjs').Subprocess;
  }

  async function _pathEnv(dir) {
    let dirs = [];
    if (dir) {
      dirs.push(PathUtils.join(dir, 'env', 'bin'), PathUtils.join(dir, '.venv', 'bin'));
    }
    try {
      dirs.push(...(await Zotero.AI.Coding.Agents.searchDirs()));
    }
    catch {
      dirs.push(...(Services.env.get('PATH') || '').split(':'),
      '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin');
    }
    return [...new Set(dirs.filter(Boolean))].join(':');
  }

  /**
   * Read a pipe to its end, line by line. A dedicated loop with no timer
   * racing it: a Promise.race against readString() drops the chunk that
   * arrives after the timer wins.
   */
  async function _readLines(pipe, onLine, sofar = {}) {
    let buffer = '';
    let all = '';
    let chunk;
    while (chunk = await pipe.readString()) {
      all += chunk;
      if (all.length > 4 * OUTPUT_KEEP) {
        all = all.slice(-2 * OUTPUT_KEEP);
      }
      // What has arrived so far, for a caller that stops waiting for
      // the end (_settle)
      sofar.text = all;
      buffer += chunk;
      let lines = buffer.split('\n');
      buffer = lines.pop();
      for (let l of lines) {
        onLine?.(l);
      }
    }
    if (buffer) {
      onLine?.(buffer);
    }
    return all;
  }

  // After a process exits: what its pipes still hold, but no longer than
  // `ms` -- the rest of the output is lost rather than the caller stuck
  const SETTLE_MS = 5000;
  function _settle(reading, ms = SETTLE_MS) {
    let timer;
    return Promise.race([
    reading.catch(() => null),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), ms);
    })]
    ).finally(() => clearTimeout(timer));
  }

  // Subprocess learns that a process exited when a pipe the process holds
  // closes -- and every process it starts (a background python, a dev
  // server, multiprocessing workers) holds that pipe too, so wait() would
  // not resolve until the last of them is gone, even after kill(). So also
  // ask ps every few seconds; once the process itself is gone (or a
  // zombie), kill() it, which makes Subprocess reap it and read its real
  // exit status -- a signal to a zombie does nothing.
  const EXIT_POLL_MS = 2000;
  async function _alive(pid) {
    try {
      let ps = await _subprocess().call({
        command: '/bin/ps',
        arguments: ['-o', 'stat=', '-p', String(pid)],
        stdout: 'pipe',
        stderr: 'pipe'
      });
      let [out] = await Promise.all([_readLines(ps.stdout), _readLines(ps.stderr), ps.wait()]);
      out = out.trim();
      return !!out && !out.startsWith('Z');
    }
    catch (e) {
      Zotero.debug('PaperAgents: ps failed: ' + e, 2);
      return true;
    }
  }

  function _waitExit(proc) {
    let exited = false;
    let exit = proc.wait().finally(() => {
      exited = true;
    });
    (async () => {
      for (;;) {
        await Zotero.Promise.delay(EXIT_POLL_MS);
        if (exited) {
          return;
        }
        if (proc.pid && !(await _alive(proc.pid))) {
          proc.kill(0).catch(() => {});
          return;
        }
      }
    })();
    return exit;
  }
  this._waitExit = _waitExit;

  /**
   * Step 3: run the local agent in the paper's folder.
   *
   * @param {Zotero.Item} item
   * @param {Object} [options]
   * @param {Object} [options.agent] - { id, name, path } (default: resolveAgent())
   * @param {Function} [options.onEvent] - ({ kind, text })
   * @return {Promise<Object>} { stop(), done: Promise<manifest> }
   */
  this.build = async function (item, { collection, agent, onEvent } = {}) {
    item = _item(item);
    collection = collection || this.projectForItem(item);
    let dir = await this.dirFor(item, collection);
    if (!dir) {
      throw new Error('PaperAgents: this paper is not in a project');
    }
    let before = await this.readManifest(dir);
    if (!before?.links?.confirmed || !before?.results?.confirmed) {
      throw new Error('PaperAgents: confirm the links and the results first');
    }
    agent = agent || (await this.resolveAgent());
    if (!agent) {
      throw new Error('PaperAgents: no local coding agent found');
    }
    let prompt = this.agentPrompt(before);
    await IOUtils.writeUTF8(PathUtils.join(dir, 'TASK.md'), prompt);
    for (let sub of ['tools', 'runs']) {
      await IOUtils.makeDirectory(PathUtils.join(dir, sub), { ignoreExisting: true });
    }
    let args = this.agentArguments(agent, prompt);
    await this.log(dir, 'build-start', {
      agent: { id: agent.id, name: agent.name, version: agent.version || '' },
      command: [agent.path, ...args.map((a) => a === prompt ? '<TASK.md>' : a)]
    }, 'user');
    let approval = await this.ledger({
      who: 'human',
      action: 'decide',
      decision: 'accept',
      item,
      data: { step: 'build', agent: agent.id }
    });

    let proc = await _subprocess().call({
      command: agent.path,
      arguments: args,
      workdir: dir,
      environment: { PATH: await _pathEnv(dir), AHAFROG_AGENT_DIR: dir },
      environmentAppend: true,
      stdout: 'pipe',
      stderr: 'pipe'
    });
    // The prompt is in argv; nothing is read from stdin
    try {
      await proc.stdin.close();
    }
    catch {}
    let stopped = false;
    let emit = (ev, actor = 'agent') => {
      if (!ev) {
        return;
      }
      this.log(dir, 'agent', { kind: ev.kind, text: String(ev.text).slice(0, 4000) }, actor);
      try {
        onEvent?.(ev);
      }
      catch (e) {
        Zotero.logError(e);
      }
    };
    let reading = Promise.all([
    _readLines(proc.stdout, (l) => emit(this.parseAgentLine(l))),
    _readLines(proc.stderr, (l) => {
      if (l.trim()) {
        emit({ kind: 'stderr', text: l });
      }
    })]
    );
    let done = (async () => {
      let { exitCode } = await _waitExit(proc);
      // A process the agent started (a git, a python) can keep the
      // pipes open after the agent itself exits or is stopped; waiting
      // for their end would leave the build "running" for ever
      await _settle(reading);
      let after = await this.readManifest(dir);
      let manifest = this.mergeBuilt(before, after, { agent, exitCode, stopped });
      await this.writeManifest(dir, manifest);
      await this.log(dir, stopped ? 'build-stopped' : 'build-finished', {
        exitCode,
        tools: manifest.tools.length,
        tests: manifest.tests.length,
        dropped: manifest.build.dropped,
        manifestReadable: !!after
      }, stopped ? 'user' : 'agent');
      this.ledger({
        who: 'agent',
        name: `${agent.id}${agent.version ? ' ' + agent.version : ''}`,
        version: PROMPT_VERSIONS.build,
        action: 'run',
        item,
        inputs: approval ? [`event:${approval}`] : [],
        outputs: [_agentRef(manifest)],
        data: { step: 'build', exitCode, stopped, tools: manifest.tools.length, tests: manifest.tests.length }
      });
      return manifest;
    })();
    return {
      done,
      dir,
      agent,
      stop: () => {
        stopped = true;
        try {
          proc.kill();
        }
        catch {}
      }
    };
  };

  function _toolName(name) {
    return String(name || '').trim().replace(/[^A-Za-z0-9_-]+/g, '_').
    replace(/^_+|_+$/g, '').
    slice(0, 48);
  }

  /**
   * What the agent wrote, folded into what we keep: the agent may add env,
   * tools, tests and notes; the paper, links, answer key, status and
   * exposure stay ours whatever it did to the file.
   */
  this.mergeBuilt = function (before, after, { agent, exitCode, stopped } = {}) {
    let m = JSON.parse(JSON.stringify(before));
    after = after && typeof after == 'object' ? after : {};
    let tools = [];
    for (let t of Array.isArray(after.tools) ? after.tools : []) {
      let name = _toolName(t?.name);
      let entry = Array.isArray(t?.entry) ? t.entry.map(String) : null;
      if (!name || !entry?.length || tools.some((x) => x.name == name)) {
        continue;
      }
      tools.push({
        name,
        description: String(t.description || '').slice(0, 1000),
        inputSchema: t.inputSchema && typeof t.inputSchema == 'object' ?
        { type: 'object', properties: {}, ...t.inputSchema } :
        { type: 'object', properties: {} },
        entry,
        source: t.source ? String(t.source) : null
      });
    }
    let resultIDs = new Map((m.results.confirmed || []).map((r) => [r.id, r]));
    let tests = [];
    let dropped = 0;
    for (let [i, t] of (Array.isArray(after.tests) ? after.tests : []).entries()) {
      let tool = _toolName(t?.tool);
      if (!tools.some((x) => x.name == tool)) {
        continue;
      }
      let expect = [];
      for (let e of Array.isArray(t.expect) ? t.expect : []) {
        // An expected value is the paper's, not the agent's: only an
        // expectation that names a confirmed result counts, and it
        // takes the value and the tolerance the researcher confirmed
        // -- an agent that widened the tolerance or wrote its own
        // number would otherwise make "reproduced" mean nothing
        let result = e?.result && resultIDs.get(String(e.result));
        if (!result) {
          dropped++;
          continue;
        }
        expect.push({
          result: result.id,
          path: String(e?.path || ''),
          value: result.value,
          tolerance: result.tolerance || _tolerance(null, result.value),
          ref: _ref(result)
        });
      }
      if (!expect.length) {
        continue;
      }
      tests.push({
        id: String(t.id || `t${i + 1}`).replace(/[^\w-]/g, '_'),
        tool,
        inputs: t.inputs && typeof t.inputs == 'object' ? t.inputs : {},
        expect
      });
    }
    m.env = after.env && typeof after.env == 'object' ? after.env : m.env;
    m.notes = after.notes ? String(after.notes).slice(0, 8000) : m.notes || '';
    m.tools = tools;
    m.tests = tests;
    // A rebuild invalidates what was verified and exposed before
    m.status = { tests: {}, tools: {}, verifiedAt: null };
    m.exposed = [];
    m.stage = 'built';
    m.builtAt = _now();
    m.builtBy = agent ? { id: agent.id, name: agent.name, version: agent.version || '' } : null;
    m.build = { exitCode: exitCode ?? null, stopped: !!stopped, dropped };
    return m;
  };

  function _ref(result) {
    let w = result.where || {};
    return [
    w.figure ? `Fig. ${w.figure}` : '',
    w.table ? `Table ${w.table}` : '',
    w.page ? `p. ${w.page}` : '',
    !w.figure && !w.table && w.section ? w.section : ''].
    filter(Boolean).join(', ');
  }
  this.refFor = _ref;

  /**
   * "Fig. 3b, Table 2, p. 6" back into { figure, table, page, section }.
   */
  this.parseWhere = function (text) {
    text = String(text || '');
    let pick = (re) => (text.match(re) || [])[1] || null;
    let figure = pick(/fig(?:ure|\.)?\s*([\w.-]+)/i) || pick(/图\s*([\w.-]+)/);
    let table = pick(/tab(?:le|\.)?\s*([\w.-]+)/i) || pick(/表\s*([\w.-]+)/);
    let page = pick(/(?:p\.|pp\.|page|第)\s*(\d+)/i);
    let rest = text.replace(/fig(?:ure|\.)?\s*[\w.-]+|tab(?:le|\.)?\s*[\w.-]+|(?:p\.|pp\.|page)\s*\d+|[,，;]/gi, '').trim();
    return {
      figure,
      table,
      page: page ? parseInt(page) : null,
      section: !figure && !table && rest ? rest : null
    };
  };

  // -- Running tools ------------------------------------------------------

  async function _resolveCommand(dir, argv0, pathEnv) {
    if (argv0.includes('/')) {
      return argv0.startsWith('/') ? argv0 : PathUtils.join(dir, ...argv0.split('/').filter(Boolean));
    }
    return _subprocess().pathSearch(argv0, { PATH: pathEnv });
  }

  this.parseToolOutput = function (stdout) {
    let text = String(stdout || '').trim();
    if (!text) {
      return null;
    }
    try {
      return JSON.parse(text);
    }
    catch {}
    let lines = text.split('\n').map((l) => l.trim()).filter(Boolean).
    reverse();
    for (let l of lines) {
      if (/^[{[]/.test(l)) {
        try {
          return JSON.parse(l);
        }
        catch {}
      }
    }
    return null;
  };

  /**
   * Run one tool process.
   *
   * @param {String} dir - the agent folder
   * @param {Object} tool - from the manifest
   * @param {Object} args
   * @return {Promise<Object>} { ok, exitCode, output, stdout, stderr, durationMs, timedOut, error }
   */
  this.runTool = async function (dir, tool, args = {}, { timeout = CALL_TIMEOUT } = {}) {
    let started = Date.now();
    let pathEnv = await _pathEnv(dir);
    let json = JSON.stringify(args || {});
    let command;
    try {
      command = await _resolveCommand(dir, tool.entry[0], pathEnv);
    }
    catch {
      return { ok: false, error: `Cannot find ${tool.entry[0]}`, durationMs: 0 };
    }
    let proc;
    try {
      proc = await _subprocess().call({
        command,
        arguments: tool.entry.slice(1),
        workdir: dir,
        environment: { PATH: pathEnv, AHAFROG_TOOL_ARGS: json, AHAFROG_AGENT_DIR: dir },
        environmentAppend: true,
        stdout: 'pipe',
        stderr: 'pipe'
      });
    }
    catch (e) {
      return { ok: false, error: String(e.message || e), durationMs: Date.now() - started };
    }
    let timedOut = false;
    let timer = setTimeout(() => {
      timedOut = true;
      try {
        proc.kill();
      }
      catch {}
    }, timeout);
    let out = {};
    let err = {};
    let reading = Promise.all([_readLines(proc.stdout, null, out), _readLines(proc.stderr, null, err)]);
    try {
      await proc.stdin.write(json);
      await proc.stdin.close();
    }
    catch {

      // A tool that never reads stdin closes it early; fine
    }let { exitCode } = await _waitExit(proc);
    clearTimeout(timer);
    // A child the tool started (multiprocessing workers, a shell
    // pipeline) can hold the pipes open after a timeout's kill
    let [stdout, stderr] = (await _settle(reading)) || [out.text || '', err.text || ''];
    let output = this.parseToolOutput(stdout);
    let ok = exitCode === 0 && !timedOut && output !== null;
    return {
      ok,
      exitCode,
      timedOut,
      output,
      stdout: stdout.slice(-OUTPUT_KEEP),
      stderr: stderr.slice(-OUTPUT_KEEP),
      durationMs: Date.now() - started,
      error: ok ? null : timedOut ? 'timed out' : output === null ? 'no JSON on stdout' : `exit code ${exitCode}`
    };
  };

  /**
   * The value at a dot/bracket path: "metrics.auc", "rows[0].p".
   */
  this.valueAt = function (obj, path) {
    if (!path) {
      return obj;
    }
    let parts = String(path).replace(/\[(\d+)\]/g, '.$1').split('.').
    filter(Boolean);
    let v = obj;
    for (let p of parts) {
      if (v === null || v === undefined) {
        return undefined;
      }
      v = v[p];
    }
    return v;
  };

  /**
   * One expected value against a tool's output.
   *
   * @return {Object} { path, expected, actual, pass, diff, relDiff, ref }
   */
  this.compare = function (expect, output) {
    let actual = this.valueAt(output, expect.path);
    let expected = expect.value;
    let out = { path: expect.path, expected, actual: actual === undefined ? null : actual, ref: expect.ref || '', result: expect.result || null };
    let e = _num(expected);
    let a = _num(actual);
    if (e !== null) {
      if (a === null) {
        return { ...out, pass: false, diff: null, relDiff: null };
      }
      let tol = expect.tolerance || { rel: 0.05 };
      let allowed = Math.max(tol.abs ?? 0, (tol.rel ?? 0) * Math.abs(e));
      let diff = a - e;
      return {
        ...out,
        pass: Math.abs(diff) <= allowed + 1e-12,
        diff,
        relDiff: e === 0 ? null : diff / Math.abs(e),
        allowed
      };
    }
    let pass = typeof expected == 'boolean' ?
    actual === expected :
    String(actual ?? '').trim().toLowerCase() == String(expected).trim().toLowerCase();
    return { ...out, pass, diff: null, relDiff: null };
  };

  /**
   * Tools pass when every test of theirs passes (and they have one).
   */
  this.toolStatuses = function (manifest) {
    let out = {};
    for (let tool of manifest.tools || []) {
      let tests = (manifest.tests || []).filter((t) => t.tool == tool.name);
      let states = tests.map((t) => manifest.status?.tests?.[t.id]?.state);
      if (!tests.length || states.some((s) => !s)) {
        out[tool.name] = states.some((s) => s == 'fail' || s == 'error') ? 'fail' : 'untested';
      } else
      {
        out[tool.name] = states.every((s) => s == 'pass') ? 'pass' : 'fail';
      }
    }
    return out;
  };

  /**
   * "可复现 n/m": tools whose reproduction tests all pass, of all tools.
   *
   * @return {Object} { passed, total, verified }
   */
  this.badge = function (manifest) {
    let statuses = this.toolStatuses(manifest || {});
    let names = Object.keys(statuses);
    return {
      passed: names.filter((n) => statuses[n] == 'pass').length,
      total: names.length,
      verified: !!manifest?.status?.verifiedAt
    };
  };

  /**
   * Step 4: run every reproduction test and compare with the paper.
   *
   * @return {Promise<Object>} the manifest
   */
  this.runTests = async function (item, { collection, onProgress, timeout = TEST_TIMEOUT } = {}) {
    item = _item(item);
    let dir = await this.existingDirFor(item, collection);
    let manifest = dir && (await this.readManifest(dir));
    if (!manifest?.tests?.length) {
      throw new Error('PaperAgents: no tests to run');
    }
    await this.log(dir, 'verify-start', { tests: manifest.tests.length }, 'user');
    let status = { tests: {}, tools: {}, verifiedAt: null };
    for (let [i, test] of manifest.tests.entries()) {
      let tool = manifest.tools.find((t) => t.name == test.tool);
      onProgress?.({ index: i, total: manifest.tests.length, test });
      let run = tool ?
      await this.runTool(dir, tool, test.inputs, { timeout }) :
      { ok: false, error: 'no such tool', durationMs: 0 };
      let comparisons = run.ok ? test.expect.map((e) => this.compare(e, run.output)) : [];
      let state = !run.ok ? 'error' : comparisons.every((c) => c.pass) ? 'pass' : 'fail';
      status.tests[test.id] = {
        state,
        comparisons,
        error: run.error || null,
        stderr: run.ok ? '' : (run.stderr || '').slice(-2000),
        durationMs: run.durationMs,
        ranAt: _now()
      };
      await this.log(dir, 'test', { test: test.id, tool: test.tool, state, comparisons, error: run.error || null });
    }
    manifest.status = status;
    status.tools = this.toolStatuses(manifest);
    status.verifiedAt = _now();
    // Exposure follows verification: a tool that stopped passing stops
    // being callable
    manifest.exposed = (manifest.exposed || []).filter((n) => status.tools[n] == 'pass');
    manifest.stage = 'tested';
    await this.writeManifest(dir, manifest);
    let badge = this.badge(manifest);
    await this.log(dir, 'verify-finished', { passed: badge.passed, total: badge.total });
    // The numbers come from running the paper's code: a data source, not
    // a model and not the researcher
    this.ledger({
      who: 'source',
      name: `paper-code/${manifest.paper.key}`,
      action: 'verify',
      item,
      inputs: [_agentRef(manifest)],
      data: { passed: badge.passed, total: badge.total, tests: Object.fromEntries(Object.entries(status.tests).map(([id, t]) => [id, t.state])) }
    });
    return manifest;
  };

  /**
   * Step 5: the researcher's choice of tools others may call. Only passing
   * tools can be exposed.
   */
  this.expose = async function (item, names, { collection } = {}) {
    let { manifest } = await this.change(item, async (m, dir) => {
      let statuses = this.toolStatuses(m);
      let refused = (names || []).filter((n) => statuses[n] != 'pass');
      if (refused.length) {
        throw new Error('PaperAgents: only passing tools can be exposed: ' + refused.join(', '));
      }
      m.exposed = [...new Set(names || [])];
      m.exposedAt = _now();
      await this.log(dir, 'exposed', { tools: m.exposed }, 'user');
    }, collection);
    this.ledger({
      who: 'human',
      action: 'decide',
      decision: 'accept',
      item: _item(item),
      inputs: [_agentRef(manifest)],
      data: { step: 'expose', tools: manifest.exposed }
    });
    return manifest;
  };

  /**
   * Tools that are both exposed and currently passing.
   */
  this.exposedTools = function (manifest) {
    if (!manifest) {
      return [];
    }
    let statuses = this.toolStatuses(manifest);
    let exposed = new Set(manifest.exposed || []);
    return (manifest.tools || []).filter((t) => exposed.has(t.name) && statuses[t.name] == 'pass');
  };

  function _describe(manifest, tool) {
    let p = manifest.paper;
    let badge = Zotero.PaperAgents.badge(manifest);
    return `${tool.description || tool.name} -- from the paper "${p.title}"${p.year ? ` (${p.year})` : ''}; ` +
    `reproduced ${badge.passed}/${badge.total} of its tools against the paper's reported numbers.`;
  }

  /**
   * The exposed tools of one paper in OpenAI tool-calling format, for the
   * "追问本文" chat.
   *
   * @param {Number|Zotero.Item} itemID
   * @return {Promise<Object[]>} [{ type: 'function', function: { name, description, parameters } }]
   */
  this.toolsFor = async function (itemID) {
    let manifest = await this.load(_item(itemID));
    return this.exposedTools(manifest).map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: _describe(manifest, t),
        parameters: t.inputSchema || { type: 'object', properties: {} }
      }
    }));
  };

  /**
   * Call an exposed, passing tool of a paper. Each call is kept in
   * runs/<id>.json and logged, so whatever cites it can be checked.
   *
   * @param {Number|Zotero.Item} itemID
   * @param {String} name - the tool name, or "<itemKey>__<tool>"
   * @param {Object} args
   * @param {Object} [options]
   * @param {String} [options.source] - chat | item-pane | cross-paper | mcp
   * @param {Boolean} [options.allowUnexposed] - the item pane's "try" form,
   *     for a passing tool the researcher has not exposed yet
   * @return {Promise<Object>} { ok, output, error, runId, runFile, durationMs, tool, paper }
   */
  this.callTool = async function (itemID, name, args = {}, { collection, source = 'chat', allowUnexposed = false, analysis = null } = {}) {
    let item = _item(itemID);
    if (!item) {
      throw new Error('PaperAgents: no such item');
    }
    let dir = await this.existingDirFor(item, collection);
    let manifest = dir && (await this.readManifest(dir));
    if (!manifest) {
      throw new Error('PaperAgents: this paper has no agent');
    }
    name = String(name || '').replace(new RegExp('^' + item.key + '__'), '');
    let pool = allowUnexposed ?
    manifest.tools.filter((t) => this.toolStatuses(manifest)[t.name] == 'pass') :
    this.exposedTools(manifest);
    let tool = pool.find((t) => t.name == name);
    if (!tool) {
      throw new Error(`PaperAgents: ${name} is not ${allowUnexposed ? 'a passing' : 'an exposed'} tool of this paper`);
    }
    let runId = _newID();
    await this.log(dir, 'tool-call', { runId, tool: name, args, source, analysis }, source == 'mcp' ? 'agent' : 'user');
    // Who asked for the run: the researcher (chat after their click, the
    // item pane, an approved plan) or an outside agent over MCP
    let request = await this.ledger({
      who: source == 'mcp' ? 'agent' : 'human',
      name: source == 'mcp' ? 'mcp-client' : undefined,
      version: source == 'mcp' ? 'mcp' : undefined,
      action: 'ask',
      item,
      data: { tool: name, args, source, runId }
    });
    let run = await this.runTool(dir, tool, args);
    let record = {
      runId,
      paper: manifest.paper,
      tool: name,
      args,
      source,
      analysis,
      at: _now(),
      ok: run.ok,
      output: run.output,
      error: run.error,
      stderr: run.ok ? '' : (run.stderr || '').slice(-4000),
      durationMs: run.durationMs
    };
    await IOUtils.makeDirectory(PathUtils.join(dir, 'runs'), { ignoreExisting: true });
    let runFile = PathUtils.join(dir, 'runs', runId + '.json');
    await IOUtils.writeJSON(runFile, record);
    await this.log(dir, 'tool-result', { runId, ok: run.ok, error: run.error, durationMs: run.durationMs });
    this.ledger({
      who: 'source',
      name: `paper-code/${item.key}`,
      action: 'run',
      item,
      inputs: [_agentRef(manifest), ...(request ? [`event:${request}`] : [])],
      outputs: [`artifact:paper-agent-run/${item.key}__${name}@${runId}`],
      data: { tool: name, ok: run.ok, error: run.error || null }
    });
    return { ...record, runFile };
  };

  // -- Several papers at once ---------------------------------------------

  /**
   * Exposed tools of several papers in a project, named "<itemKey>__<tool>"
   * so they cannot collide, in OpenAI format.
   *
   * @param {Zotero.Collection} collection
   * @param {Number[]} [itemIDs] - default every paper agent in the project
   * @return {Promise<Object[]>}
   */
  this.projectTools = async function (collection, itemIDs) {
    let agents = await this.listForProject(collection);
    if (itemIDs) {
      let ids = new Set(itemIDs.map(Number));
      agents = agents.filter((a) => ids.has(a.item.id));
    }
    let out = [];
    for (let a of agents) {
      for (let t of this.exposedTools(a.manifest)) {
        out.push({
          type: 'function',
          function: {
            name: `${a.item.key}__${t.name}`,
            description: _describe(a.manifest, t),
            parameters: t.inputSchema || { type: 'object', properties: {} }
          },
          _paper: { itemID: a.item.id, key: a.item.key, title: a.manifest.paper.title, year: a.manifest.paper.year }
        });
      }
    }
    return out;
  };

  /**
   * Planning step of a cross-paper analysis: which tools to call with which
   * arguments. Proposed only -- the researcher reviews and approves the plan
   * before anything runs.
   *
   * @return {Promise<Object>} { question, calls: [{ id, tool, itemID, key, args, why }] }
   */
  this.planCrossPaper = async function (collection, itemIDs, question, { signal } = {}) {
    let tools = await this.projectTools(collection, itemIDs);
    if (!tools.length) {
      throw new Error('PaperAgents: none of these papers has an exposed tool');
    }
    let catalog = tools.map((t) => ({
      name: t.function.name,
      paper: `${t._paper.title}${t._paper.year ? ` (${t._paper.year})` : ''}`,
      description: t.function.description,
      parameters: t.function.parameters
    }));
    let reply = await Zotero.AI.Provider.chat({
      messages: [
      {
        role: 'system',
        content: 'You plan analyses across several papers\' verified tools for a researcher. ' +
        'Choose the tool calls that would test the researcher\'s question or hypothesis, ' +
        'with concrete arguments matching each tool\'s JSON schema. Prefer few calls. ' +
        'Use only the tools listed, and only arguments their schema has; never invent a file ' +
        'path or a dataset the researcher did not mention -- leave such an argument out so the ' +
        'tool runs the paper\'s own setting. If no tool bears on the question, return no calls ' +
        'rather than a call that would only look relevant. ' +
        `Write each "why" in ${_language()}, saying what the result could show and what it could not. ` +
        'Answer with JSON only: {"calls":[{"tool":"<name>","args":{},"why":"one sentence"}]}'
      },
      {
        role: 'user',
        content: `Question / hypothesis:\n${question}\n\nTools:\n${JSON.stringify(catalog, null, 2)}`
      }],

      surface: 'paper2agent',
      temperature: 0,
      signal
    });
    let parsed = this.parseJSON(reply);
    let calls = Array.isArray(parsed) ? parsed : parsed?.calls || [];
    this.ledger({
      who: 'ai',
      version: PROMPT_VERSIONS.plan,
      action: 'plan',
      inputs: [`collection:${collection.key}`],
      libraryID: collection.libraryID,
      data: { question: String(question).slice(0, 2000), calls: calls.length }
    });
    let byName = new Map(tools.map((t) => [t.function.name, t]));
    let plan = [];
    for (let c of calls) {
      let t = byName.get(String(c?.tool || c?.name || ''));
      if (!t) {
        continue;
      }
      plan.push({
        id: 'c' + (plan.length + 1),
        tool: t.function.name,
        itemID: t._paper.itemID,
        key: t._paper.key,
        args: c.args && typeof c.args == 'object' ? c.args : {},
        why: String(c.why || '').slice(0, 300)
      });
    }
    return { question: String(question), calls: plan };
  };

  /**
   * Run an approved plan, then summarise with citations.
   *
   * @param {Zotero.Collection} collection
   * @param {Object} plan - from planCrossPaper(), as the researcher edited it
   * @return {Promise<Object>} the analysis record (also saved under _analyses/)
   */
  this.runPlan = async function (collection, plan, { onStep, signal, summarize = true } = {}) {
    let id = _newID();
    let root = await this.agentsRoot(collection);
    let analysisDir = PathUtils.join(root, ANALYSES);
    await IOUtils.makeDirectory(analysisDir, { ignoreExisting: true });
    let analysis = {
      id,
      question: plan.question,
      created: _now(),
      approvedBy: 'user',
      calls: [],
      summary: '',
      papers: []
    };
    let papers = new Map();
    let approval = await this.ledger({
      who: 'human',
      action: 'decide',
      decision: 'accept',
      inputs: [`collection:${collection.key}`],
      libraryID: collection.libraryID,
      data: { step: 'cross-paper-plan', analysis: id, calls: plan.calls.map((c) => ({ tool: c.tool, args: c.args })) }
    });
    analysis.approval = approval;
    for (let [i, call] of plan.calls.entries()) {
      // Closing the dialog stops what has not started; a run already
      // going finishes (its record is written either way)
      if (signal?.aborted) {
        throw new DOMException('Analysis stopped', 'AbortError');
      }
      onStep?.({ index: i, total: plan.calls.length, call });
      let result;
      try {
        result = await this.callTool(call.itemID, call.tool, call.args,
        { collection, source: 'cross-paper', analysis: id });
      }
      catch (e) {
        result = { ok: false, error: String(e.message || e) };
      }
      let item = Zotero.Items.get(call.itemID);
      if (item && !papers.has(item.key)) {
        papers.set(item.key, { key: item.key, itemID: item.id, title: item.getDisplayTitle(), n: papers.size + 1 });
      }
      analysis.calls.push({
        ...call,
        ok: !!result.ok,
        output: result.output ?? null,
        error: result.error || null,
        runId: result.runId || null,
        // Relative to the project folder, so the record travels with it
        runFile: result.runFile ? _relative(collection, result.runFile) : null
      });
    }
    analysis.papers = [...papers.values()];
    if (summarize && !analysis.calls.some((c) => c.ok)) {
      // Nothing ran: there is nothing a summary could rest on, and a
      // model asked anyway answers from what it already believes
      analysis.summary = '';
      analysis.summaryError = 'no-runs';
    } else
    if (summarize) {
      try {
        analysis.summary = await this.summarize(analysis, { signal });
        analysis.citationCheck = { unknown: this.unknownCitations(analysis.summary, analysis.papers) };
        this.ledger({
          who: 'ai',
          version: PROMPT_VERSIONS.summary,
          action: 'answer',
          inputs: [
          `collection:${collection.key}`,
          ...analysis.calls.filter((c) => c.ok && c.runId).
          map((c) => `artifact:paper-agent-run/${c.tool}@${c.runId}`)],

          libraryID: collection.libraryID,
          data: { analysis: id, unknownCitations: analysis.citationCheck.unknown }
        });
      }
      catch (e) {
        if (e?.name == 'AbortError') {
          throw e;
        }
        Zotero.logError(e);
        analysis.summary = '';
        analysis.summaryError = String(e.message || e);
      }
    }
    analysis.file = PathUtils.join(analysisDir, id + '.json');
    await IOUtils.writeJSON(analysis.file, analysis);
    return analysis;
  };

  function _relative(collection, path) {
    let folder = Zotero.Projects.folderFor(collection);
    if (!folder || !path.startsWith(folder)) {
      return path;
    }
    return path.slice(folder.length + 1).split(/[\\/]/).join('/');
  }

  /**
   * The [Pn] tags in a summary that name no paper of the analysis -- a
   * citation the model made up.
   *
   * @return {String[]} e.g. ['[P4]']
   */
  this.unknownCitations = function (summary, papers) {
    let known = new Set((papers || []).map((p) => p.n));
    let unknown = new Set();
    for (let m of String(summary || '').matchAll(/\[P(\d+)\]/g)) {
      if (!known.has(parseInt(m[1]))) {
        unknown.add(m[0]);
      }
    }
    return [...unknown];
  };

  this.summarize = async function (analysis, { signal } = {}) {
    let refs = analysis.papers.map((p) => `[P${p.n}] ${p.title}`).join('\n');
    let runs = analysis.calls.map((c) => {
      let p = analysis.papers.find((x) => x.key == c.key);
      return `- ${c.tool} [P${p?.n ?? '?'}] args=${JSON.stringify(c.args)} -> ` + (
      c.ok ? JSON.stringify(c.output).slice(0, 3000) : `failed: ${c.error}`);
    }).join('\n');
    return Zotero.AI.Provider.chat({
      messages: [
      {
        role: 'system',
        content: 'You summarise the results of tool runs from several papers for a researcher. ' +
        'Each tool reproduced a number its paper reports in the paper\'s own setting; a run ' +
        'with other arguments is a new computation with that code, not a finding of the paper.\n' +
        '- Say what the results support, contradict or leave open about the question.\n' +
        '- Cite each claim with the tag ([P1], [P2], ...) of the run it rests on; use only the tags ' +
        'listed. Quote the numbers exactly as the runs printed them.\n' +
        '- Do not claim anything the runs do not show: no numbers, papers or findings from memory. ' +
        'A failed run shows nothing; say it failed.\n' +
        '- Say how sure the evidence lets you be (one run, one dataset, different measures across ' +
        'papers are weak evidence), and say "unclear" where it is.\n' +
        `Write in ${_language()}. ` +
        'End with a one-sentence hypothesis, worded as a hypothesis to test, not a conclusion, on a ' +
        'line starting "Hypothesis:" (or "假设：" in Chinese).'
      },
      {
        role: 'user',
        content: `Question:\n${analysis.question}\n\nPapers:\n${refs}\n\nTool runs:\n${runs}`
      }],

      surface: 'paper2agent',
      signal
    });
  };

  /**
   * The hypothesis line of a summary, else the question.
   */
  this.hypothesisOf = function (analysis) {
    let m = String(analysis.summary || '').match(/^\s*(?:Hypothesis|假设)\s*[:：]\s*(.+)$/im);
    return (m ? m[1] : analysis.question).trim().slice(0, 200);
  };

  /**
   * Evidence for an analysis: each tool run, each paper, and the figures
   * and tables of the paper results those tools were verified against.
   */
  this.evidenceFor = async function (collection, analysis) {
    let evidence = [];
    let byKey = new Map((await this.listForProject(collection)).map((a) => [a.item.key, a]));
    for (let c of analysis.calls) {
      if (c.ok) {
        evidence.push({ type: 'tool-run', paper: c.key, tool: c.tool.split('__').pop(), runId: c.runId, file: c.runFile });
      }
    }
    for (let p of analysis.papers) {
      evidence.push({ type: 'paper', paper: p.key, itemID: p.itemID, title: p.title });
      let agent = byKey.get(p.key);
      if (!agent) {
        continue;
      }
      let used = new Set(analysis.calls.filter((c) => c.key == p.key).map((c) => c.tool.split('__').pop()));
      let resultIDs = new Set(agent.manifest.tests.filter((t) => used.has(t.tool)).
      flatMap((t) => t.expect.map((e) => e.result).filter(Boolean)));
      for (let r of agent.manifest.results.confirmed || []) {
        if (resultIDs.has(r.id) && (r.where?.figure || r.where?.table)) {
          evidence.push({ type: r.where.figure ? 'figure' : 'table', paper: p.key, result: r.id, ref: _ref(r), claim: r.claim });
        }
      }
    }
    return evidence;
  };

  /**
   * "保存为假设": a Planner task linked to its evidence.
   *
   * @return {Promise<Object>} the task
   */
  this.saveHypothesis = async function (collection, analysis, { title } = {}) {
    let evidence = await this.evidenceFor(collection, analysis);
    let task = await Zotero.Planner.addTask(collection, { title: title || this.hypothesisOf(analysis) });
    let fields = {
      kind: 'hypothesis',
      source: 'paper-agents',
      question: analysis.question,
      summary: analysis.summary,
      analysis: analysis.file ? _relative(collection, analysis.file) : null,
      evidence
    };
    await Zotero.Planner.updateTask(collection, task.id, fields);
    if (analysis.file) {
      analysis.task = task.id;
      await IOUtils.writeJSON(analysis.file, analysis);
    }
    for (let p of analysis.papers) {
      let dir = await this.existingDirFor(Zotero.Items.get(p.itemID), collection);
      if (dir) {
        await this.log(dir, 'hypothesis-saved', { task: task.id, analysis: analysis.id }, 'user');
      }
    }
    this.ledger({
      who: 'human',
      action: 'decide',
      decision: 'accept',
      inputs: [`collection:${collection.key}`, ...analysis.papers.map((p) => `item:${p.key}`)],
      libraryID: collection.libraryID,
      data: { step: 'hypothesis', task: task.id, analysis: analysis.id, title: task.title }
    });
    return { ...task, ...fields };
  };

  function _escape(s) {
    return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  }

  /**
   * The cards "在画布中展示" puts on a canvas: the hypothesis, and one per
   * paper agent saying which of its runs bear on it.
   */
  this.canvasCards = async function (collection, analysis) {
    let agents = new Map((await this.listForProject(collection)).map((a) => [a.item.key, a]));
    let hypothesis = this.hypothesisOf(analysis);
    let cards = [{
      artifactId: 'paper-agents-hypothesis-' + analysis.id,
      title: hypothesis,
      kind: 'hypothesis',
      html: `<h2>${_escape(hypothesis)}</h2><p>${_escape(analysis.question)}</p>` + (
      analysis.summary ? `<p>${_escape(analysis.summary).replace(/\n+/g, '</p><p>')}</p>` : '') +
      '<ul>' + analysis.papers.map((p) => `<li>[P${p.n}] ${_escape(p.title)}</li>`).join('') + '</ul>'
    }];
    for (let p of analysis.papers) {
      let a = agents.get(p.key);
      let badge = a ? this.badge(a.manifest) : { passed: 0, total: 0 };
      let runs = analysis.calls.filter((c) => c.key == p.key);
      cards.push({
        artifactId: `paper-agents-${p.key}-${analysis.id}`,
        title: p.title,
        kind: 'paper-agent',
        html: `<h3>[P${p.n}] ${_escape(p.title)}</h3>` +
        `<p>${_escape(Zotero.ftl?.formatValueSync?.('paper-agent-badge', { passed: badge.passed, total: badge.total }) || `${badge.passed}/${badge.total}`)}</p>` +
        '<ul>' + runs.map((c) => `<li>${_escape(c.tool.split('__').pop())}: ${c.ok ? _escape(JSON.stringify(c.output).slice(0, 200)) : '✗ ' + _escape(c.error)} (run ${_escape(c.runId || '-')})</li>`).join('') + '</ul>' +
        `<p>→ ${_escape(hypothesis)}</p>`
      });
    }
    return cards;
  };

  /**
   * "在画布中展示": a new project canvas with the hypothesis and its paper
   * agents as cards.
   *
   * @return {Promise<Object>} { file, instance }
   */
  this.showOnCanvas = async function (collection, analysis, win) {
    await Zotero.Projects.ensure(collection);
    let cards = await this.canvasCards(collection, analysis);
    let file = await Zotero.Canvas.Files.create(collection, cards[0].title.slice(0, 60));
    let instance = await Zotero.Canvas.open({ file, collection, window: win });
    for (let card of cards) {
      await instance.insertFromArtifact({ mode: 'edgeless', ...card });
    }
    if (analysis.file) {
      analysis.canvas = file;
      await IOUtils.writeJSON(analysis.file, analysis);
    }
    return { file, instance, cards };
  };

  // -- MCP: the exposed tools of every paper agent -------------------------

  /**
   * Every exposed, passing tool across projects (or one project), as MCP
   * tool definitions.
   */
  this.mcpTools = async function ({ projectKey } = {}) {
    let projects = Zotero.Projects ? Zotero.Projects.list() : [];
    if (projectKey) {
      projects = projects.filter((p) => p.collection.key == projectKey);
    }
    let tools = [];
    let seen = new Set();
    for (let p of projects) {
      for (let t of await this.projectTools(p.collection)) {
        if (seen.has(t.function.name)) {
          continue;
        }
        seen.add(t.function.name);
        tools.push({
          name: t.function.name,
          title: `${t._paper.title.slice(0, 60)} · ${t.function.name.split('__').pop()}`,
          description: t.function.description,
          inputSchema: t.function.parameters,
          annotations: { readOnlyHint: false, openWorldHint: false },
          _itemID: t._paper.itemID,
          _collection: p.collection
        });
      }
    }
    return tools;
  };

  const MCP_ERRORS = { INVALID_REQUEST: -32600, METHOD_NOT_FOUND: -32601, INVALID_PARAMS: -32602, INTERNAL_ERROR: -32603, PARSE_ERROR: -32700 };

  function _rpcError(id, code, message) {
    return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
  }

  this.mcpHandleMessage = async function (message, { projectKey } = {}) {
    if (!message || typeof message != 'object' || Array.isArray(message) || message.jsonrpc !== '2.0') {
      return _rpcError(message?.id, MCP_ERRORS.INVALID_REQUEST, 'Not a JSON-RPC 2.0 message');
    }
    let { id, method, params } = message;
    if (typeof method != 'string' || id === undefined) {
      return null;
    }
    let versions = Zotero.LibraryMCP?.PROTOCOL_VERSIONS || ['2025-06-18'];
    try {
      switch (method) {
        case 'initialize':
          return {
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion: versions.includes(params?.protocolVersion) ? params.protocolVersion : versions[0],
              capabilities: { tools: { listChanged: false } },
              serverInfo: { name: SERVER_NAME, title: 'AhaFrog paper agents', version: Zotero.version },
              instructions: 'Verified tools from research papers in the researcher\'s AhaFrog-Research projects. ' +
              'Each tool reproduces an analysis of one paper and passed reproduction tests against the ' +
              'numbers that paper reports. Tool names are <paperKey>__<tool>. Every call is logged. ' +
              'Cite the paper a result came from.'
            }
          };
        case 'ping':
          return { jsonrpc: '2.0', id, result: {} };
        case 'tools/list':{
            let tools = (await this.mcpTools({ projectKey })).map(({ _itemID, _collection, ...t }) => t);
            return { jsonrpc: '2.0', id, result: { tools } };
          }
        case 'tools/call':{
            if (!params || typeof params.name != 'string') {
              return _rpcError(id, MCP_ERRORS.INVALID_PARAMS, 'params.name is required');
            }
            let tool = (await this.mcpTools({ projectKey })).find((t) => t.name == params.name);
            if (!tool) {
              return _rpcError(id, MCP_ERRORS.INVALID_PARAMS, `Unknown tool: ${params.name}`);
            }
            let r = await this.callTool(tool._itemID, params.name, params.arguments || {},
            { collection: tool._collection, source: 'mcp' });
            let value = { ok: r.ok, output: r.output, error: r.error, runId: r.runId, paper: r.paper.title };
            return {
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
                structuredContent: value,
                isError: !r.ok
              }
            };
          }
        case 'resources/list':
          return { jsonrpc: '2.0', id, result: { resources: [] } };
        case 'prompts/list':
          return { jsonrpc: '2.0', id, result: { prompts: [] } };
        default:
          return _rpcError(id, MCP_ERRORS.METHOD_NOT_FOUND, `Method not found: ${method}`);
      }
    }
    catch (e) {
      Zotero.logError(e);
      return _rpcError(id, MCP_ERRORS.INTERNAL_ERROR, String(e.message || e));
    }
  };

  /**
   * Same rules as the library server (Zotero.LibraryMCP): local only, the
   * profile's token, no Origin. Optional ?project=<collectionKey> scopes
   * the tool list to one project.
   */
  this.mcpHandleHTTP = async function ({ method, headers, data, searchParams }) {
    let json = { 'Content-Type': 'application/json' };
    let fail = (status, code, message, extra = {}) => [status,
    { ...json, ...extra },
    JSON.stringify(_rpcError(null, code, message))];
    if (headers.origin) {
      return fail(403, MCP_ERRORS.INVALID_REQUEST, 'Requests from web pages are not allowed');
    }
    let given = String(headers.authorization || '').replace(/^Bearer\s+/i, '').trim() ||
    String(headers['x-ahafrog-token'] || '').trim();
    if (!given || !Zotero.LibraryMCP || given !== Zotero.LibraryMCP.getToken()) {
      return fail(401, MCP_ERRORS.INVALID_REQUEST, 'Missing or wrong token',
      { 'WWW-Authenticate': 'Bearer realm="ahafrog-paper-agents"' });
    }
    if (method == 'GET') {
      return [405, { Allow: 'POST' }, ''];
    }
    if (data === null || data === undefined || typeof data == 'string') {
      return fail(400, MCP_ERRORS.PARSE_ERROR, 'Expected a JSON body (Content-Type: application/json)');
    }
    let projectKey = searchParams?.get?.('project') || null;
    let messages = Array.isArray(data) ? data : [data];
    let replies = (await Promise.all(messages.map((m) => this.mcpHandleMessage(m, { projectKey })))).filter(Boolean);
    if (!replies.length) {
      return [202, null, ''];
    }
    return [200, json, JSON.stringify(Array.isArray(data) ? replies : replies[0])];
  };

  this.mcpEndpointURL = function (projectKey) {
    return `http://127.0.0.1:${Zotero.Server.port}${MCP_PATH}` + (projectKey ? `?project=${projectKey}` : '');
  };

  /**
   * An .mcp.json entry for a project's paper agents (Claude Code shape).
   */
  this.mcpClientConfig = function (projectKey) {
    return {
      type: 'http',
      url: this.mcpEndpointURL(projectKey),
      headers: { Authorization: 'Bearer ' + Zotero.LibraryMCP.getToken() }
    };
  };

  if (Zotero.Server) {
    let Endpoint = function () {};
    Endpoint.prototype = {
      supportedMethods: ['GET', 'POST'],
      supportedDataTypes: ['application/json'],
      allowRequestsFromUnsafeWebContent: true,
      permitBookmarklet: false,
      init: async function (request) {
        return Zotero.PaperAgents.mcpHandleHTTP(request);
      }
    };
    Zotero.Server.Endpoints[MCP_PATH] = Endpoint;
  }
}();
