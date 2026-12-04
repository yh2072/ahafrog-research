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
 * 论文智能体 surfaces (Zotero.PaperAgents holds the logic):
 *
 *  - the item pane's "论文智能体" section, registered through the item pane
 *    API so it needs no slot in itemDetails.js: badge "可复现 n/m", tools,
 *    last verification, build / re-verify / open folder, and a "试用工具"
 *    form that runs one tool when the researcher clicks Run;
 *  - the builder, one card with the five steps, each started by its own
 *    button: links, reported results, build with the local agent (streamed,
 *    stoppable), verify, expose;
 *  - the project view: the project's paper agents and "跨论文分析" -- a
 *    question, a proposed plan of tool calls the researcher approves, the
 *    runs, a cited summary, "保存为假设" (Planner task with evidence) and
 *    "在画布中展示".
 *
 * Every <dialog> carries `_pa`, the controller its buttons call, so tests
 * drive the same paths a click does. Styles: platform/scss/elements/_paperAgents.scss.
 *
 * @namespace
 */
Zotero.PaperAgents.UI = new function () {
  const HTML = 'http://www.w3.org/1999/xhtml';
  const PANE_ID = 'paper-agent';
  const PLUGIN_ID = 'paper-agents@ahafrog.org';
  this.PANE_ID = PANE_ID;

  function maker(doc) {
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
    return { make, button };
  }

  function badgeState(badge) {
    if (!badge.verified || !badge.total) {
      return 'unverified';
    }
    if (badge.passed == badge.total) {
      return 'pass';
    }
    return badge.passed ? 'partial' : 'none';
  }

  this.badgeElement = function (doc, manifest) {
    let { make } = maker(doc);
    let badge = Zotero.PaperAgents.badge(manifest);
    let state = badgeState(badge);
    let el = make('span', 'af-pa-badge',
    state == 'unverified' ? 'paper-agent-badge-unverified' : 'paper-agent-badge',
    { passed: badge.passed, total: badge.total });
    el.dataset.state = state;
    return el;
  };

  function guard(win, fn, onError) {
    return async (...args) => {
      try {
        return await fn(...args);
      }
      catch (e) {
        // Closing a dialog aborts what it started; that is not an error
        if (e?.name == 'AbortError') {
          return null;
        }
        Zotero.logError(e);
        onError?.(e);
        Zotero.AF.Mascot?.toast(win, { mood: 'sad', message: String(e.message || e) });
        return null;
      }
    };
  }

  /**
   * One at a time: a second click while the first is still running (a
   * model call, a test run) is ignored rather than started twice.
   */
  function exclusive() {
    let busy = false;
    let wrap = (fn) => async (...args) => {
      if (busy) {
        return null;
      }
      busy = true;
      try {
        return await fn(...args);
      } finally
      {
        busy = false;
      }
    };
    Object.defineProperty(wrap, 'busy', { get: () => busy });
    return wrap;
  }

  /**
   * "15%" -> { rel: 0.15 }, "±0.02" -> { abs: 0.02 }, "" or junk -> null
   * (the default for the value applies).
   */
  this.parseTolerance = function (text) {
    text = String(text || '').trim().replace(/%$/, '');
    if (!text) {
      return null;
    }
    let abs = text.match(/^(?:±|\+-|\+\/-)\s*(.+)$/);
    let n = parseFloat(abs ? abs[1] : text);
    if (!Number.isFinite(n) || n < 0) {
      return null;
    }
    return abs ? { abs: n } : { rel: n / 100 };
  };

  async function confirm(win, l10nID, args) {
    let doc = win.document;
    let [title, message, accept] = await doc.l10n.formatValues([
    { id: l10nID + '-title', args },
    { id: l10nID + '-message', args },
    { id: l10nID + '-accept', args }]
    );
    return Zotero.AF.Dialog.confirm(win, { title, message, accept });
  }

  function time(iso) {
    if (!iso) {
      return '';
    }
    try {
      return new Date(iso).toLocaleString();
    }
    catch {
      return iso;
    }
  }

  // -- Item pane section --------------------------------------------------

  /**
   * Fill the item pane section for a paper.
   *
   * @param {Element} body
   * @param {Zotero.Item} item
   * @param {Object} [hooks] - { setSectionSummary }
   */
  this.renderSection = async function (body, item, { setSectionSummary } = {}) {
    let doc = body.ownerDocument;
    let win = doc.defaultView;
    let { make, button } = maker(doc);
    let pane = make('div', 'af-pa-pane');
    pane.dataset.itemId = item.id;
    let rerender = () => this.renderSection(body, item, { setSectionSummary });
    body._afPaRerender = rerender;

    let collection = Zotero.PaperAgents.projectForItem(item);
    if (!collection) {
      pane.append(make('p', 'af-pa-muted', 'paper-agent-no-project'));
      body.replaceChildren(pane);
      setSectionSummary?.('');
      return pane;
    }
    let manifest = await Zotero.PaperAgents.load(item, collection);
    if (!manifest) {
      pane.append(make('p', 'af-pa-muted', 'paper-agent-empty'));
      let actions = make('div', 'af-pa-actions');
      let build = button('af-dialog-accept af-pa-open-builder', 'paper-agent-build');
      build.addEventListener('click', () => this.openBuilder(win, item, { onChange: rerender }));
      actions.append(build);
      pane.append(actions);
      body.replaceChildren(pane);
      setSectionSummary?.('');
      return pane;
    }

    let head = make('div', 'af-pa-head');
    head.append(this.badgeElement(doc, manifest),
    make('span', 'af-pa-stage', 'paper-agent-stage-' + manifest.stage));
    pane.append(head);
    let meta = make('div', 'af-pa-meta');
    if (manifest.status?.verifiedAt) {
      meta.append(make('span', null, 'paper-agent-last-verified', { time: time(manifest.status.verifiedAt) }));
    }
    if (manifest.builtBy) {
      meta.append(make('span', null, 'paper-agent-built-by', { agent: manifest.builtBy.name }));
    }
    pane.append(meta);

    let statuses = Zotero.PaperAgents.toolStatuses(manifest);
    let exposed = new Set(manifest.exposed || []);
    if (manifest.tools.length) {
      let list = make('ul', 'af-pa-tools');
      for (let tool of manifest.tools) {
        let li = make('li', 'af-pa-tool');
        li.dataset.tool = tool.name;
        li.dataset.state = statuses[tool.name];
        let top = make('div', 'af-pa-tool-top');
        let name = make('code', 'af-pa-tool-name');
        name.textContent = tool.name;
        top.append(name, make('span', 'af-pa-chip', 'paper-agent-tool-' + statuses[tool.name]));
        if (exposed.has(tool.name) && statuses[tool.name] == 'pass') {
          let chip = make('span', 'af-pa-chip af-pa-chip-exposed', 'paper-agent-tool-exposed');
          top.append(chip);
        }
        let desc = make('div', 'af-pa-tool-desc');
        desc.textContent = tool.description || '';
        li.append(top, desc);
        list.append(li);
      }
      pane.append(list);
    }

    let actions = make('div', 'af-pa-actions');
    let open = button('af-dialog-accept af-pa-open-builder',
    manifest.tools.length ? 'paper-agent-open-builder' : 'paper-agent-continue');
    open.addEventListener('click', () => this.openBuilder(win, item, { onChange: rerender }));
    let reverify = button('af-dialog-cancel af-pa-reverify', 'paper-agent-reverify');
    reverify.disabled = !manifest.tests.length;
    reverify.addEventListener('click', guard(win, async () => {
      if (!(await confirm(win, 'paper-agent-confirm-verify', { count: manifest.tests.length }))) {
        return;
      }
      reverify.disabled = true;
      let m = await Zotero.PaperAgents.runTests(item, { collection });
      let b = Zotero.PaperAgents.badge(m);
      Zotero.AF.Mascot?.toast(win, {
        mood: b.passed == b.total ? 'excited' : b.passed ? 'happy' : 'sad',
        message: await doc.l10n.formatValue('paper-agent-badge', { passed: b.passed, total: b.total })
      });
      await rerender();
    }, () => {
      reverify.disabled = false;
    }));
    let reveal = button('af-dialog-cancel af-pa-reveal', 'paper-agent-open-folder');
    reveal.addEventListener('click', guard(win, async () => {
      let dir = await Zotero.PaperAgents.existingDirFor(item, collection);
      await Zotero.File.reveal(dir);
    }));
    actions.append(open, reverify, reveal);
    pane.append(actions);

    let passing = manifest.tools.filter((t) => statuses[t.name] == 'pass');
    if (passing.length) {
      pane.append(this.tryForm(doc, item, collection, passing));
    }
    body.replaceChildren(pane);
    let b = Zotero.PaperAgents.badge(manifest);
    setSectionSummary?.(b.verified ?
    await doc.l10n.formatValue('paper-agent-badge', { passed: b.passed, total: b.total }) :
    '');
    return pane;
  };

  /**
   * Fields for a tool's input schema: one input per property, values
   * parsed as JSON when they look like it (numbers, arrays, booleans).
   */
  this.argsFields = function (doc, schema) {
    let { make } = maker(doc);
    let wrap = make('div', 'af-pa-args');
    let props = Object.entries(schema?.properties || {});
    let inputs = [];
    for (let [name, spec] of props) {
      let label = make('label', 'af-dialog-field');
      let caption = make('span', 'af-dialog-label');
      caption.textContent = name + (spec?.description ? ' -- ' + spec.description : '');
      let input = make('input', 'af-dialog-input');
      input.dataset.arg = name;
      input.dataset.type = spec?.type || '';
      if (spec?.default !== undefined) {
        input.value = typeof spec.default == 'string' ? spec.default : JSON.stringify(spec.default);
      }
      label.append(caption, input);
      wrap.append(label);
      inputs.push(input);
    }
    wrap._collect = () => {
      let args = {};
      for (let input of inputs) {
        let v = input.value.trim();
        if (!v) {
          continue;
        }
        if (input.dataset.type == 'string') {
          args[input.dataset.arg] = v;
          continue;
        }
        try {
          args[input.dataset.arg] = JSON.parse(v);
        }
        catch {
          args[input.dataset.arg] = v;
        }
      }
      return args;
    };
    return wrap;
  };

  this.tryForm = function (doc, item, collection, tools) {
    let win = doc.defaultView;
    let { make, button } = maker(doc);
    let box = make('div', 'af-pa-try');
    box.append(make('div', 'af-pa-subhead', 'paper-agent-try'));
    let select = make('select', 'af-dialog-input af-pa-try-tool');
    for (let t of tools) {
      let o = make('option');
      o.value = t.name;
      o.textContent = t.name;
      select.append(o);
    }
    let fieldsSlot = make('div');
    let fields;
    let showFields = () => {
      let tool = tools.find((t) => t.name == select.value);
      fields = this.argsFields(doc, tool.inputSchema);
      fieldsSlot.replaceChildren(fields);
    };
    select.addEventListener('change', showFields);
    showFields();
    let run = button('af-dialog-accept af-pa-try-run', 'paper-agent-try-run');
    let out = make('pre', 'af-pa-output');
    out.hidden = true;
    run.addEventListener('click', guard(win, async () => {
      run.disabled = true;
      out.hidden = false;
      out.textContent = '…';
      try {
        let r = await Zotero.PaperAgents.callTool(item, select.value, fields._collect(),
        { collection, source: 'item-pane', allowUnexposed: true });
        out.dataset.ok = r.ok;
        out.textContent = r.ok ?
        JSON.stringify(r.output, null, 2) :
        `${r.error}\n${r.stderr || ''}`.trim();
      } finally
      {
        run.disabled = false;
      }
    }));
    box.append(select, fieldsSlot, run, out);
    box._run = () => run.click();
    return box;
  };

  this.registerSection = function () {
    if (!Zotero.ItemPaneManager || this._paneKey) {
      return this._paneKey;
    }
    this._paneKey = Zotero.ItemPaneManager.registerSection({
      paneID: PANE_ID,
      pluginID: PLUGIN_ID,
      header: {
        l10nID: 'paper-agent-section',
        icon: 'chrome://zotero/skin/16/universal/paper-agent.svg'
      },
      sidenav: {
        l10nID: 'paper-agent-sidenav',
        icon: 'chrome://zotero/skin/20/universal/paper-agent.svg'
      },
      onItemChange: ({ item, setEnabled }) => {
        setEnabled(!!item && item.isRegularItem() && !item.isFeedItem);
      },
      onRender: () => {},
      onAsyncRender: async ({ body, item, setSectionSummary }) => {
        if (item?.isRegularItem()) {
          await this.renderSection(body, item, { setSectionSummary });
        }
      }
    });
    return this._paneKey;
  };

  // -- The builder ---------------------------------------------------------

  /**
   * The five-step builder for one paper.
   *
   * @param {Window} win
   * @param {Zotero.Item} item
   * @param {Object} [options] - { onChange } called after every step
   * @return {Element} the dialog (dialog._pa is its controller)
   */
  this.openBuilder = function (win, item, { onChange } = {}) {
    let doc = win.document;
    let { make, button } = maker(doc);
    doc.querySelector('dialog.af-pa-builder')?._pa?.close();
    let collection = Zotero.PaperAgents.projectForItem(item);
    if (!collection) {
      throw new Error('PaperAgents: this paper is not in a project');
    }

    let dialog = make('dialog', 'af-dialog af-pa af-pa-builder');
    let card = make('div', 'af-dialog-card af-pa-card');
    dialog.append(card);
    let head = make('div', 'af-pa-dhead');
    let titles = make('div', 'af-pa-titles');
    let sub = make('div', 'af-pa-sub');
    sub.textContent = item.getDisplayTitle();
    titles.append(make('h2', 'af-dialog-title', 'paper-agent-builder-title'), sub);
    let badgeSlot = make('div', 'af-pa-badge-slot');
    let closeBtn = make('button', 'af-pa-close');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    doc.l10n.setAttributes(closeBtn, 'paper-agent-close');
    head.append(titles, badgeSlot, closeBtn);
    card.append(head);

    let status = make('div', 'af-pa-status');
    status.hidden = true;
    status.setAttribute('role', 'status');
    let frog = Zotero.AF.Mascot?.create(doc, 'idle');
    let statusText = make('span', 'af-pa-status-text');
    if (frog) {
      status.append(frog);
    }
    status.append(statusText);

    let body = make('div', 'af-pa-body');
    card.append(status, body);

    let step = (n, key) => {
      let s = make('section', 'af-pa-step');
      s.dataset.step = key;
      let h = make('div', 'af-pa-step-head');
      let num = make('span', 'af-pa-step-num');
      num.textContent = n;
      h.append(num, make('span', 'af-pa-step-title', 'paper-agent-step-' + key));
      let state = make('span', 'af-pa-step-state');
      h.append(state);
      let content = make('div', 'af-pa-step-body');
      s.append(h, content);
      s._state = state;
      s._content = content;
      body.append(s);
      return s;
    };
    let steps = {
      links: step(1, 'links'),
      results: step(2, 'results'),
      build: step(3, 'build'),
      verify: step(4, 'verify'),
      expose: step(5, 'expose')
    };

    doc.documentElement.append(dialog);

    let manifest = null;
    let handle = null;
    let finished = false;
    // Closing the builder cancels the model call it is waiting on
    let aborter = new AbortController();
    let once = exclusive();
    let say = (mood, l10nID, args) => {
      if (!l10nID) {
        status.hidden = true;
        return;
      }
      status.hidden = false;
      status.dataset.mood = mood;
      if (frog) {
        Zotero.AF.Mascot.setMood(frog, mood);
      }
      doc.l10n.setAttributes(statusText, l10nID, args);
    };
    let changed = async () => {
      try {
        await onChange?.();
      }
      catch (e) {
        Zotero.logError(e);
      }
    };
    let fail = (e) => {
      say('crying', 'paper-agent-error', { message: String(e.message || e) });
    };

    let pa = {
      dialog,
      item,
      collection,
      get manifest() {
        return manifest;
      },
      close() {
        if (finished) {
          return;
        }
        finished = true;
        aborter.abort();
        handle?.stop();
        doc.querySelector('.af-pa-return')?.remove();
        if (dialog.open) {
          dialog.close();
        }
        dialog.remove();
      },

      async refresh() {
        manifest = await Zotero.PaperAgents.load(item, collection);
        render();
      },

      findLinks: once(guard(win, async () => {
        say('aha', 'paper-agent-finding-links');
        manifest = await Zotero.PaperAgents.detectLinks(item, { collection });
        say(null);
        render();
        await changed();
      }, fail)),

      confirmLinks: once(guard(win, async () => {
        let rows = [...steps.links._content.querySelectorAll('.af-pa-link')];
        let links = rows.filter((r) => r.querySelector('input[type=checkbox]').checked).map((r) => ({
          url: r.querySelector('.af-pa-link-url').value,
          kind: r.querySelector('select').value
        }));
        manifest = await Zotero.PaperAgents.confirmLinks(item, links, { collection });
        render();
        await changed();
      }, fail)),

      extractResults: once(guard(win, async () => {
        say('aha', 'paper-agent-extracting');
        manifest = await Zotero.PaperAgents.extractResults(item, { collection, signal: aborter.signal });
        let unchecked = Zotero.PaperAgents.uncheckedResults(manifest.results.proposed);
        if (unchecked.length) {
          say('sad', 'paper-agent-results-unchecked', { count: unchecked.length });
        } else
        {
          say(null);
        }
        render();
        await changed();
      }, fail)),

      collectResults() {
        return [...steps.results._content.querySelectorAll('.af-pa-result')].map((row) => {
          let get = (k) => row.querySelector(`[data-field="${k}"]`).value.trim();
          return {
            id: row.dataset.id,
            claim: get('claim'),
            value: get('value'),
            unit: get('unit'),
            tolerance: Zotero.PaperAgents.UI.parseTolerance(get('tolerance')),
            where: Zotero.PaperAgents.parseWhere(get('where')),
            // The paper's own sentence travels with the result, so
            // confirming checks it again and the evidence keeps it
            quote: row._quote || ''
          };
        });
      },

      confirmResults: once(guard(win, async () => {
        manifest = await Zotero.PaperAgents.confirmResults(item, pa.collectResults(), { collection });
        let unchecked = Zotero.PaperAgents.uncheckedResults(manifest.results.confirmed);
        if (unchecked.length) {
          say('sad', 'paper-agent-results-unchecked', { count: unchecked.length });
        }
        render();
        await changed();
      }, fail)),

      build: once(guard(win, async () => {
        let agent = await Zotero.PaperAgents.resolveAgent();
        if (!agent) {
          say('sad', 'paper-agent-no-agent');
          return;
        }
        if (!(await confirm(win, 'paper-agent-confirm-build', { agent: agent.name }))) {
          return;
        }
        let log = steps.build._content.querySelector('.af-pa-log');
        log.hidden = false;
        log.textContent = '';
        say('walk_right', 'paper-agent-building', { agent: agent.name });
        handle = await Zotero.PaperAgents.build(item, {
          collection,
          agent,
          onEvent: (ev) => {
            let line = make('div', 'af-pa-log-line');
            line.dataset.kind = ev.kind;
            line.textContent = ev.text;
            log.append(line);
            log.scrollTop = log.scrollHeight;
          }
        });
        render();
        try {
          manifest = await handle.done;
        } finally
        {
          handle = null;
        }
        say(manifest.tools.length ? 'happy' : 'sad',
        manifest.build?.stopped ?
        'paper-agent-build-stopped' :
        manifest.build?.dropped ? 'paper-agent-built-dropped' : 'paper-agent-built',
        { tools: manifest.tools.length, tests: manifest.tests.length, dropped: manifest.build?.dropped || 0 });
        render();
        await changed();
      }, fail)),

      stop() {
        handle?.stop();
      },

      /**
       * "定位原文": the paper's sentence for one result, lit in the
       * PDF, so the researcher checks the number (and the page) against
       * the paper itself before confirming it. The builder steps aside
       * -- closed, not removed, so edits not yet confirmed stay -- and
       * a button brings it back.
       */
      locate: once(guard(win, async (row) => {
        let get = (k) => row.querySelector(`[data-field="${k}"]`)?.value.trim() || '';
        let where = Zotero.PaperAgents.parseWhere(get('where'));
        pa.stepAside();
        return Zotero.AI.Evidence.open(item, {
          quote: row._quote || '',
          claim: row._quote ? '' : get('claim'),
          pageLabel: where.page ? String(where.page) : '',
          win
        });
      }, fail)),

      stepAside() {
        if (finished || !dialog.open) {
          return;
        }
        dialog.close();
        let back = doc.querySelector('.af-pa-return') || button('af-dialog-accept af-pa-return', 'paper-agent-return');
        back.onclick = () => pa.comeBack();
        doc.documentElement.append(back);
      },

      comeBack() {
        doc.querySelector('.af-pa-return')?.remove();
        if (!finished && !dialog.open) {
          dialog.showModal();
        }
      },

      verify: once(guard(win, async () => {
        if (!(await confirm(win, 'paper-agent-confirm-verify', { count: manifest.tests.length }))) {
          return;
        }
        say('walk_right', 'paper-agent-verifying');
        manifest = await Zotero.PaperAgents.runTests(item, {
          collection,
          onProgress: ({ index, total }) => say('walk_right', 'paper-agent-verifying-n', { n: index + 1, total })
        });
        let b = Zotero.PaperAgents.badge(manifest);
        say(b.passed == b.total ? 'excited' : b.passed ? 'happy' : 'crying',
        'paper-agent-badge', { passed: b.passed, total: b.total });
        render();
        await changed();
      }, fail)),

      expose: once(guard(win, async () => {
        let names = [...steps.expose._content.querySelectorAll('input[type=checkbox]:checked')].
        map((b) => b.value);
        manifest = await Zotero.PaperAgents.expose(item, names, { collection });
        say('happy', 'paper-agent-exposed-n', { count: names.length });
        render();
        await changed();
      }, fail))
    };
    dialog._pa = pa;

    let mark = (s, state) => {
      s.dataset.state = state;
      doc.l10n.setAttributes(s._state, 'paper-agent-state-' + state);
    };

    let renderLinks = () => {
      let c = steps.links._content;
      c.replaceChildren();
      let links = manifest?.links;
      mark(steps.links, links?.confirmed ? 'done' : 'todo');
      c.append(make('p', 'af-pa-hint', 'paper-agent-links-hint'));
      let list = make('div', 'af-pa-links');
      let confirmed = new Set((links?.confirmed || []).map((l) => l.url));
      let proposed = links?.proposed || [];
      let rows = [...proposed, ...(links?.confirmed || []).filter((l) => !proposed.some((p) => p.url == l.url))];
      let addRow = (l, checked) => {
        let row = make('div', 'af-pa-link');
        let box = make('input');
        box.type = 'checkbox';
        box.checked = checked;
        let kind = make('select', 'af-dialog-input af-pa-link-kind');
        for (let k of ['code', 'data']) {
          let o = make('option', null, 'paper-agent-kind-' + k);
          o.value = k;
          kind.append(o);
        }
        kind.value = l.kind || 'code';
        let url = make('input', 'af-dialog-input af-pa-link-url');
        url.value = l.url || '';
        row.append(box, kind, url);
        if (l.inSection) {
          row.append(make('span', 'af-pa-chip', 'paper-agent-link-in-section'));
        }
        if (l.context) {
          row.title = l.context;
        }
        list.append(row);
      };
      for (let l of rows) {
        addRow(l, links.confirmed ? confirmed.has(l.url) : true);
      }
      if (manifest && !rows.length && manifest.stage != 'new') {
        list.append(make('p', 'af-pa-muted', 'paper-agent-no-links'));
      }
      c.append(list);
      let buttons = make('div', 'af-dialog-buttons');
      let find = button('af-dialog-cancel af-pa-find-links', manifest ? 'paper-agent-find-links-again' : 'paper-agent-find-links');
      find.addEventListener('click', pa.findLinks);
      let add = button('af-dialog-cancel af-pa-add-link', 'paper-agent-add-link');
      add.addEventListener('click', () => addRow({ url: 'https://', kind: 'code' }, true));
      let ok = button('af-dialog-accept af-pa-confirm-links', 'paper-agent-confirm-links');
      ok.disabled = !manifest;
      ok.addEventListener('click', pa.confirmLinks);
      buttons.append(find, add, ok);
      c.append(buttons);
    };

    let renderResults = () => {
      let c = steps.results._content;
      c.replaceChildren();
      let results = manifest?.results;
      mark(steps.results, results?.confirmed ? 'done' : 'todo');
      c.append(make('p', 'af-pa-hint', 'paper-agent-results-hint'));
      let table = make('div', 'af-pa-results');
      let rows = results?.confirmed || results?.proposed || [];
      let addRow = (r) => {
        let row = make('div', 'af-pa-result');
        row.dataset.id = r.id || 'r' + (table.children.length + 1);
        let field = (k, value, cls, l10n) => {
          let input = make('input', 'af-dialog-input af-pa-result-' + cls);
          input.dataset.field = k;
          input.value = value ?? '';
          if (l10n) {
            doc.l10n.setAttributes(input, l10n);
          }
          return input;
        };
        let tol = r.tolerance?.abs !== undefined ?
        '±' + r.tolerance.abs :
        r.tolerance?.rel !== undefined ? String(+(r.tolerance.rel * 100).toFixed(3)) : '';
        let del = make('button', 'af-pa-x');
        del.type = 'button';
        del.textContent = '×';
        del.addEventListener('click', () => row.remove());
        let locate = button('af-dialog-cancel af-pa-locate', 'paper-agent-locate');
        locate.addEventListener('click', () => pa.locate(row));
        row.append(
          field('claim', r.claim, 'claim', 'paper-agent-result-claim'),
          field('value', r.value, 'value', 'paper-agent-result-value'),
          field('unit', r.unit, 'unit', 'paper-agent-result-unit'),
          field('tolerance', tol, 'tol', 'paper-agent-result-tolerance'),
          field('where', Zotero.PaperAgents.refFor(r), 'where', 'paper-agent-result-where'),
          locate,
          del
        );
        row._quote = r.quote || '';
        if (r.quote) {
          row.title = r.quote;
        }
        // What could not be found in the paper's text, for the
        // researcher to check against the PDF before confirming
        let warnings = [];
        if (r.check?.quote == 'missing') {
          warnings.push('paper-agent-check-quote-missing');
        } else
        if (r.check?.quote == 'none') {
          warnings.push('paper-agent-check-quote-none');
        }
        if (r.check?.value == 'missing') {
          warnings.push('paper-agent-check-value-missing');
        }
        if (warnings.length) {
          row.dataset.unchecked = 'true';
          let notes = make('div', 'af-pa-result-checks');
          for (let id of warnings) {
            notes.append(make('span', 'af-pa-chip af-pa-chip-warn', id));
          }
          row.append(notes);
        }
        table.append(row);
      };
      rows.forEach(addRow);
      c.append(table);
      let buttons = make('div', 'af-dialog-buttons');
      let extract = button('af-dialog-cancel af-pa-extract', rows.length ? 'paper-agent-extract-again' : 'paper-agent-extract');
      extract.disabled = !manifest?.links?.confirmed;
      extract.addEventListener('click', pa.extractResults);
      let add = button('af-dialog-cancel af-pa-add-result', 'paper-agent-add-result');
      add.disabled = !manifest?.links?.confirmed;
      add.addEventListener('click', () => addRow({}));
      let ok = button('af-dialog-accept af-pa-confirm-results', 'paper-agent-confirm-results');
      ok.disabled = !manifest?.links?.confirmed;
      ok.addEventListener('click', pa.confirmResults);
      buttons.append(extract, add, ok);
      c.append(buttons);
    };

    let renderBuild = () => {
      let c = steps.build._content;
      let log = c.querySelector('.af-pa-log');
      c.replaceChildren();
      let ready = !!(manifest?.links?.confirmed && manifest?.results?.confirmed);
      mark(steps.build, handle ? 'running' : manifest?.builtAt ? 'done' : 'todo');
      c.append(make('p', 'af-pa-hint', 'paper-agent-build-hint'));
      if (manifest?.builtAt) {
        c.append(make('p', 'af-pa-muted', 'paper-agent-built-summary', {
          tools: manifest.tools.length,
          tests: manifest.tests.length,
          agent: manifest.builtBy?.name || '?',
          time: time(manifest.builtAt)
        }));
      }
      if (manifest?.notes) {
        let notes = make('div', 'af-pa-notes');
        notes.textContent = manifest.notes;
        c.append(notes);
      }
      if (!log) {
        log = make('div', 'af-pa-log');
        log.hidden = true;
      }
      c.append(log);
      let buttons = make('div', 'af-dialog-buttons');
      let stop = button('af-dialog-cancel af-dialog-danger af-pa-stop', 'paper-agent-stop');
      stop.hidden = !handle;
      stop.addEventListener('click', () => pa.stop());
      let go = button('af-dialog-accept af-pa-build', manifest?.builtAt ? 'paper-agent-rebuild' : 'paper-agent-start-build');
      go.disabled = !ready || !!handle;
      go.addEventListener('click', pa.build);
      buttons.append(stop, go);
      c.append(buttons);
    };

    let renderVerify = () => {
      let c = steps.verify._content;
      c.replaceChildren();
      let tests = manifest?.tests || [];
      mark(steps.verify, manifest?.status?.verifiedAt ? 'done' : 'todo');
      c.append(make('p', 'af-pa-hint', 'paper-agent-verify-hint'));
      if (tests.length) {
        let list = make('div', 'af-pa-tests');
        for (let t of tests) {
          let st = manifest.status?.tests?.[t.id];
          let row = make('div', 'af-pa-test');
          row.dataset.state = st?.state || 'untested';
          let top = make('div', 'af-pa-test-top');
          let name = make('code');
          name.textContent = `${t.id} · ${t.tool}`;
          top.append(name, make('span', 'af-pa-chip', 'paper-agent-test-' + (st?.state || 'untested')));
          row.append(top);
          for (let e of st?.comparisons?.length ? st.comparisons : t.expect) {
            let line = make('div', 'af-pa-cmp');
            line.dataset.pass = e.pass ?? '';
            let actual = st?.comparisons ? e.actual : null;
            let diff = e.relDiff !== null && e.relDiff !== undefined ?
            ` (${e.relDiff >= 0 ? '+' : ''}${(e.relDiff * 100).toFixed(1)}%)` :
            '';
            line.textContent = `${e.path || '·'}: ` +
            `${JSON.stringify(e.expected ?? e.value)}` + (
            st?.comparisons ? ` → ${JSON.stringify(actual)}${diff}` : '') + (
            e.ref ? `  [${e.ref}]` : '');
            row.append(line);
          }
          if (st?.error) {
            let err = make('div', 'af-pa-cmp');
            err.dataset.pass = 'false';
            err.textContent = st.error + (st.stderr ? '\n' + st.stderr.slice(-400) : '');
            row.append(err);
          }
          list.append(row);
        }
        c.append(list);
      }
      let buttons = make('div', 'af-dialog-buttons');
      let go = button('af-dialog-accept af-pa-verify', manifest?.status?.verifiedAt ? 'paper-agent-reverify' : 'paper-agent-verify');
      go.disabled = !tests.length || !!handle;
      go.addEventListener('click', pa.verify);
      buttons.append(go);
      c.append(buttons);
    };

    let renderExpose = () => {
      let c = steps.expose._content;
      c.replaceChildren();
      let statuses = manifest ? Zotero.PaperAgents.toolStatuses(manifest) : {};
      mark(steps.expose, manifest?.exposed?.length ? 'done' : 'todo');
      c.append(make('p', 'af-pa-hint', 'paper-agent-expose-hint'));
      let list = make('div', 'af-pa-expose');
      let exposed = new Set(manifest?.exposed || []);
      for (let t of manifest?.tools || []) {
        let row = make('label', 'af-pa-expose-row');
        let box = make('input');
        box.type = 'checkbox';
        box.value = t.name;
        box.checked = exposed.has(t.name);
        box.disabled = statuses[t.name] != 'pass';
        let name = make('code');
        name.textContent = t.name;
        row.append(box, name, make('span', 'af-pa-chip', 'paper-agent-tool-' + statuses[t.name]));
        list.append(row);
      }
      c.append(list);
      let buttons = make('div', 'af-dialog-buttons');
      let go = button('af-dialog-accept af-pa-expose-btn', 'paper-agent-expose');
      go.disabled = !Object.values(statuses).includes('pass');
      go.addEventListener('click', pa.expose);
      buttons.append(go);
      c.append(buttons);
    };

    let render = () => {
      badgeSlot.replaceChildren();
      if (manifest?.tools?.length) {
        badgeSlot.append(this.badgeElement(doc, manifest));
      }
      renderLinks();
      renderResults();
      renderBuild();
      renderVerify();
      renderExpose();
    };

    closeBtn.addEventListener('click', () => pa.close());
    dialog.addEventListener('cancel', (e) => {
      // Esc while the agent is running would kill it silently; make
      // stopping a deliberate click
      if (handle) {
        e.preventDefault();
        return;
      }
      pa.close();
    });
    render();
    dialog.showModal();
    pa.ready = pa.refresh();
    return dialog;
  };

  // -- Project view: several paper agents ---------------------------------

  /**
   * The project's paper agents and cross-paper analysis. Home can link
   * here: `Zotero.PaperAgents.UI.openProject(win, collection)`.
   *
   * @param {Window} win
   * @param {Zotero.Collection} collection
   * @return {Element} the dialog (dialog._pa is its controller)
   */
  this.openProject = function (win, collection) {
    let doc = win.document;
    let { make, button } = maker(doc);
    doc.querySelector('dialog.af-pa-project')?._pa?.close();

    let dialog = make('dialog', 'af-dialog af-pa af-pa-project');
    let card = make('div', 'af-dialog-card af-pa-card');
    dialog.append(card);
    let head = make('div', 'af-pa-dhead');
    let titles = make('div', 'af-pa-titles');
    titles.append(make('h2', 'af-dialog-title', 'paper-agent-project-title'),
    make('div', 'af-pa-sub', 'paper-agent-project-sub', { project: collection.name }));
    let closeBtn = make('button', 'af-pa-close');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    doc.l10n.setAttributes(closeBtn, 'paper-agent-close');
    head.append(titles, closeBtn);
    card.append(head);

    let status = make('div', 'af-pa-status');
    status.hidden = true;
    status.setAttribute('role', 'status');
    let frog = Zotero.AF.Mascot?.create(doc, 'idle');
    let statusText = make('span', 'af-pa-status-text');
    if (frog) {
      status.append(frog);
    }
    status.append(statusText);

    let body = make('div', 'af-pa-body');
    let agentsList = make('div', 'af-pa-agents');
    agentsList.setAttribute('role', 'list');
    let ask = make('section', 'af-pa-step af-pa-ask');
    let askLabel = make('label', 'af-dialog-field');
    askLabel.append(make('span', 'af-dialog-label', 'paper-agent-question-label'));
    let question = make('textarea', 'af-dialog-input af-pa-question');
    question.rows = 3;
    doc.l10n.setAttributes(question, 'paper-agent-question-placeholder');
    askLabel.append(question);
    let askButtons = make('div', 'af-dialog-buttons');
    let planBtn = button('af-dialog-accept af-pa-plan', 'paper-agent-plan');
    askButtons.append(planBtn);
    ask.append(make('div', 'af-pa-subhead', 'paper-agent-cross'), askLabel, askButtons);
    let planSection = make('section', 'af-pa-step af-pa-plan-step');
    planSection.hidden = true;
    let planList = make('div', 'af-pa-calls');
    let planButtons = make('div', 'af-dialog-buttons');
    let runBtn = button('af-dialog-accept af-pa-run', 'paper-agent-run-plan');
    planButtons.append(runBtn);
    planSection.append(make('div', 'af-pa-subhead', 'paper-agent-plan-head'),
    make('p', 'af-pa-hint', 'paper-agent-plan-hint'), planList, planButtons);
    let resultSection = make('section', 'af-pa-step af-pa-result-step');
    resultSection.hidden = true;
    let summary = make('div', 'af-pa-summary');
    let runs = make('div', 'af-pa-runs');
    let resultButtons = make('div', 'af-dialog-buttons');
    let saveBtn = button('af-dialog-cancel af-pa-save-hypothesis', 'paper-agent-save-hypothesis');
    let canvasBtn = button('af-dialog-accept af-pa-show-canvas', 'paper-agent-show-canvas');
    resultButtons.append(saveBtn, canvasBtn);
    resultSection.append(make('div', 'af-pa-subhead', 'paper-agent-result-head'), summary, runs, resultButtons);
    body.append(agentsList, ask, planSection, resultSection);
    card.append(status, body);
    doc.documentElement.append(dialog);

    let agents = [];
    let selected = new Set();
    let plan = null;
    let analysis = null;
    let finished = false;
    let aborter = new AbortController();
    let once = exclusive();
    let say = (mood, l10nID, args) => {
      if (!l10nID) {
        status.hidden = true;
        return;
      }
      status.hidden = false;
      status.dataset.mood = mood;
      if (frog) {
        Zotero.AF.Mascot.setMood(frog, mood);
      }
      doc.l10n.setAttributes(statusText, l10nID, args);
    };
    let fail = (e) => say('crying', 'paper-agent-error', { message: String(e.message || e) });

    let renderAgents = () => {
      agentsList.replaceChildren();
      if (!agents.length) {
        agentsList.append(make('p', 'af-pa-muted', 'paper-agent-project-empty'));
        return;
      }
      for (let a of agents) {
        let row = make('label', 'af-pa-agent');
        row.setAttribute('role', 'listitem');
        row.dataset.itemId = a.item.id;
        let box = make('input');
        box.type = 'checkbox';
        let exposed = Zotero.PaperAgents.exposedTools(a.manifest);
        box.disabled = !exposed.length;
        box.checked = selected.has(a.item.id);
        box.addEventListener('change', () => {
          if (box.checked) {
            selected.add(a.item.id);
          } else
          {
            selected.delete(a.item.id);
          }
          planBtn.disabled = !selected.size;
        });
        let title = make('span', 'af-pa-agent-title');
        title.textContent = a.item.getDisplayTitle();
        let open = make('button', 'af-pa-link-btn', 'paper-agent-open-builder');
        open.type = 'button';
        open.addEventListener('click', (e) => {
          e.preventDefault();
          this.openBuilder(win, a.item, { onChange: () => pa.refresh() });
        });
        row.append(box, title, this.badgeElement(doc, a.manifest),
        make('span', 'af-pa-muted', 'paper-agent-exposed-count', { count: exposed.length }), open);
        agentsList.append(row);
      }
      planBtn.disabled = !selected.size;
    };

    let renderPlan = () => {
      planList.replaceChildren();
      planSection.hidden = !plan;
      if (!plan) {
        return;
      }
      if (!plan.calls.length) {
        planList.append(make('p', 'af-pa-muted', 'paper-agent-plan-empty'));
      }
      for (let call of plan.calls) {
        let row = make('div', 'af-pa-call');
        row.dataset.id = call.id;
        let top = make('label', 'af-pa-call-top');
        let box = make('input');
        box.type = 'checkbox';
        box.checked = true;
        let name = make('code');
        name.textContent = call.tool;
        let paper = make('span', 'af-pa-muted');
        paper.textContent = Zotero.Items.get(call.itemID)?.getDisplayTitle() || '';
        top.append(box, name, paper);
        let why = make('div', 'af-pa-why');
        why.textContent = call.why;
        let args = make('textarea', 'af-dialog-input af-pa-call-args');
        args.rows = 2;
        args.value = JSON.stringify(call.args);
        row.append(top, why, args);
        planList.append(row);
      }
      runBtn.disabled = !plan.calls.length;
    };

    let renderResult = () => {
      resultSection.hidden = !analysis;
      if (!analysis) {
        return;
      }
      if (analysis.summaryError == 'no-runs') {
        doc.l10n.setAttributes(summary, 'paper-agent-summary-no-runs');
      } else
      {
        summary.removeAttribute('data-l10n-id');
        summary.textContent = analysis.summary || analysis.summaryError || '';
      }
      resultSection.querySelector('.af-pa-summary-check')?.remove();
      let unknown = analysis.citationCheck?.unknown || [];
      if (unknown.length) {
        summary.after(make('p', 'af-pa-chip af-pa-chip-warn af-pa-summary-check',
        'paper-agent-summary-unknown-citations', { tags: unknown.join(' ') }));
      }
      runs.replaceChildren();
      for (let c of analysis.calls) {
        let row = make('div', 'af-pa-run');
        row.dataset.ok = c.ok;
        let p = analysis.papers.find((x) => x.key == c.key);
        let top = make('div', 'af-pa-test-top');
        let name = make('code');
        name.textContent = `[P${p?.n ?? '?'}] ${c.tool}`;
        top.append(name, make('span', 'af-pa-muted', 'paper-agent-run-id', { id: c.runId || '-' }));
        let out = make('pre', 'af-pa-output');
        out.textContent = c.ok ? JSON.stringify(c.output, null, 2) : String(c.error);
        row.append(top, out);
        runs.append(row);
      }
    };

    let pa = {
      dialog,
      collection,
      get agents() {
        return agents;
      },
      get plan() {
        return plan;
      },
      get analysis() {
        return analysis;
      },
      select(itemIDs) {
        selected = new Set(itemIDs);
        renderAgents();
      },
      close() {
        if (finished) {
          return;
        }
        finished = true;
        aborter.abort();
        if (dialog.open) {
          dialog.close();
        }
        dialog.remove();
      },
      async refresh() {
        agents = await Zotero.PaperAgents.listForProject(collection);
        renderAgents();
      },
      makePlan: once(guard(win, async () => {
        let q = question.value.trim();
        if (!q || !selected.size) {
          return;
        }
        say('aha', 'paper-agent-planning');
        plan = await Zotero.PaperAgents.planCrossPaper(collection, [...selected], q, { signal: aborter.signal });
        analysis = null;
        say(null);
        renderPlan();
        renderResult();
      }, fail)),
      collectPlan() {
        let calls = [];
        for (let row of planList.querySelectorAll('.af-pa-call')) {
          if (!row.querySelector('input[type=checkbox]').checked) {
            continue;
          }
          let call = plan.calls.find((c) => c.id == row.dataset.id);
          let args = JSON.parse(row.querySelector('.af-pa-call-args').value || '{}');
          calls.push({ ...call, args });
        }
        return { question: plan.question, calls };
      },
      runPlan: once(guard(win, async () => {
        let approved = pa.collectPlan();
        if (!approved.calls.length) {
          return;
        }
        if (!(await confirm(win, 'paper-agent-confirm-run', { count: approved.calls.length }))) {
          return;
        }
        runBtn.disabled = true;
        say('walk_right', 'paper-agent-running');
        try {
          analysis = await Zotero.PaperAgents.runPlan(collection, approved, {
            signal: aborter.signal,
            onStep: ({ index, total }) => say('walk_right', 'paper-agent-running-n', { n: index + 1, total })
          });
        } finally
        {
          runBtn.disabled = false;
        }
        let ok = analysis.calls.filter((c) => c.ok).length;
        say(ok == analysis.calls.length ? 'happy' : 'sad', 'paper-agent-ran', { ok, total: analysis.calls.length });
        renderResult();
      }, fail)),
      saveHypothesis: once(guard(win, async () => {
        let task = await Zotero.PaperAgents.saveHypothesis(collection, analysis);
        say('excited', 'paper-agent-hypothesis-saved', { title: task.title });
        saveBtn.disabled = true;
        return task;
      }, fail)),
      showOnCanvas: guard(win, async () => {
        let result = await Zotero.PaperAgents.showOnCanvas(collection, analysis, win);
        pa.close();
        return result;
      }, fail)
    };
    dialog._pa = pa;
    planBtn.addEventListener('click', pa.makePlan);
    runBtn.addEventListener('click', pa.runPlan);
    saveBtn.addEventListener('click', pa.saveHypothesis);
    canvasBtn.addEventListener('click', pa.showOnCanvas);
    closeBtn.addEventListener('click', () => pa.close());
    dialog.addEventListener('cancel', () => pa.close());
    renderAgents();
    dialog.showModal();
    pa.ready = pa.refresh();
    return dialog;
  };

  // Not at load: the plugin API's module is still being evaluated while
  // the xpcom files load, and registering then throws ("module record has
  // unexpected status: Evaluating"). Once the UI is ready, exactly once.
  let register = () => {
    try {
      this.registerSection();
    }
    catch (e) {
      Zotero.logError(e);
    }
  };
  // The xpcom files load before Zotero.init() makes uiReadyPromise, so
  // wait for init's own "zotero-loaded" (fired once the modules, and the
  // module graph they import from, are done)
  if (Zotero.initialized) {
    register();
  } else
  {
    let observer = {
      observe: () => {
        Services.obs.removeObserver(observer, 'zotero-loaded');
        register();
      }
    };
    Services.obs.addObserver(observer, 'zotero-loaded');
  }
}();
