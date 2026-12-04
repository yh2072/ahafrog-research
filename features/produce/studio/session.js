/*
	把生成、渲染、约束、持久化串成一次会话。
	Wave live-preview: skeleton attachment opens first; stream fills slides.
*/

Zotero.AI = Zotero.AI || {};
Zotero.AI.Studio = Zotero.AI.Studio || {};

Zotero.AI.Studio.Session = new function () {
  const BASE_BRIDGES = ['tweaks', 'selection', 'edit', 'preview'];
  const DEFAULT_CRAFT_PACK = 'core';
  const AUDIT_TOLERANCE_PX = 8;
  const AUDIT_TIMEOUT_MS = 3000;

  this.start = async function ({
    items,
    title,
    parentItemID,
    skill,
    designSystem,
    outputKind,
    framework,
    craftPack,
    promptTemplate,
    brief,
    window,
    onProgress,
    onToken,
    attachWorkspace
  }) {
    let session = new Session({
      title,
      parentItemID,
      skill,
      designSystem,
      outputKind,
      framework,
      craftPack,
      promptTemplate,
      brief,
      window
    });
    await session._init(items, onProgress, { attachWorkspace, onToken });
    return session;
  };

  this.resume = async function ({ item, window, attachWorkspace }) {
    let loaded = await Zotero.AI.Studio.Store.load(item);
    let meta = loaded.meta || {};
    let session = new Session({
      title: item.getField('title') || meta.title || 'Studio artifact',
      skill: meta.skill,
      designSystem: meta.designSystem,
      outputKind: meta.outputKind,
      framework: meta.framework,
      craftPack: meta.craftPack,
      promptTemplate: meta.promptTemplate,
      window
    });
    session.item = item;
    session.constraints = loaded.constraints || [];
    session.chatLog = await Zotero.AI.Studio.Store.loadChat(item);
    if (meta.skill || meta.framework || meta.outputKind) {
      await session._loadBodies();
    }
    session.instance = await session._openInstance({ attachWorkspace });
    return session;
  };

  function Session({
    title,
    parentItemID,
    skill,
    designSystem,
    outputKind,
    framework,
    craftPack,
    promptTemplate,
    brief,
    window
  }) {
    this.title = title || 'Studio artifact';
    this.parentItemID = parentItemID;
    this.skill = skill || Zotero.AI.Studio.Generate.DEFAULT_SKILL;
    this.designSystem = designSystem || null;
    this.outputKind = outputKind || Zotero.AI.Studio.Generate.DEFAULT_OUTPUT_KIND;
    this.framework = framework || null;
    this.craftPack = craftPack || DEFAULT_CRAFT_PACK;
    this.promptTemplate = promptTemplate || null;
    this.window = window;
    // What the person typed before pressing Send. It travels as an ordinary
    // brief constraint, so the first generation and every later full
    // regeneration both see it -- the same channel chat edits already use.
    this.constraints = brief && brief.trim() ?
    [Zotero.AI.Studio.Constraints.create({
      kind: 'brief',
      text: brief.trim(),
      origin: 'typed'
    })] :
    [];
    this.pack = null;
    this.item = null;
    this.instance = null;
    this._skillBody = null;
    this._designSystemBody = null;
    this._frameworkBody = null;
    this._craftBody = null;
    this._promptTemplateBody = null;
    this._skeletonHtml = null;
    this._lastGoodHtml = null;
    this._figCtx = null;
    this._abortController = null;
    this.activeSlideIndex = 0;
    this.chatLog = [];
    this.onSlideProgress = null;
  }

  Session.prototype._newRun = function () {
    if (this._abortController) {
      this._abortController.abort();
    }
    this._abortController = new AbortController();
    return this._abortController.signal;
  };

  Session.prototype.abort = function () {
    if (this._abortController) {
      this._abortController.abort();
    }
  };

  Session.prototype._bridges = function () {
    let bridges = BASE_BRIDGES.slice();
    // snapshot before exportCapture -- capture reuses window.__odCaptureSnapshot
    bridges.push('snapshot', 'exportCapture');
    if (Zotero.AI.Studio.Catalog.usesDeckBridge(this.outputKind, this.skill)) {
      bridges.push('deck');
    }
    return bridges;
  };

  Session.prototype._meta = function () {
    return {
      skill: this.skill,
      designSystem: this.designSystem,
      outputKind: this.outputKind,
      framework: this.framework,
      craftPack: this.craftPack,
      promptTemplate: this.promptTemplate,
      title: this.title,
      snippet: Zotero.AI.Studio.StreamPreview.gallerySnippet(this._lastGoodHtml || '')
    };
  };

  Session.prototype._persistMeta = async function () {
    if (this.item) {
      await Zotero.AI.Studio.Store.saveMeta(this.item, this._meta());
    }
  };

  Session.prototype._loadBodies = async function () {
    this._skillBody = await Zotero.AI.Studio.Generate.readSkill(this.skill);
    this._designSystemBody = this.designSystem ?
    await Zotero.AI.Studio.Catalog.readDesignSystem(this.designSystem) :
    null;

    let frameworkId = this.framework ||
    Zotero.AI.Studio.Catalog.defaultTemplateId(this.outputKind);
    this.framework = frameworkId;
    this._frameworkBody = frameworkId ?
    await Zotero.AI.Studio.Catalog.readTemplate(frameworkId) :
    null;

    let craftIds = await Zotero.AI.Studio.Catalog.resolveCraftIds(this.craftPack);
    this._craftBody = craftIds.length ?
    await Zotero.AI.Studio.Catalog.readCraftBundle(craftIds) :
    null;

    this._promptTemplateBody = this.promptTemplate ?
    await Zotero.AI.Studio.Catalog.readPromptTemplate(this.promptTemplate) :
    null;
  };

  Session.prototype._openInstance = async function ({ attachWorkspace } = {}) {
    if (attachWorkspace) {
      return attachWorkspace.enterSession(this);
    }
    return Zotero.Studio.open({
      item: this.item,
      title: this.title,
      window: this.window,
      session: this
    });
  };

  Session.prototype._applyPreviewHtml = async function (html, { partial, slides } = {}) {
    // Drop figure imgs whose id the model invented -- they cannot resolve to a
    // real crop, so they would persist as broken images
    let catalog = this._figCtx?.assetCatalog;
    if (catalog?.length) {
      html = Zotero.AI.Studio.Validate.stripUncataloguedFigures(html, catalog);
    }
    // Stream merges keep an already-injected skeleton; final model HTML does not
    let injected = /data-od-tweaks-bridge/i.test(html) ?
    html :
    Zotero.Studio.Bridge.inject(html, this._bridges());
    this._lastGoodHtml = injected;
    await Zotero.AI.Studio.Store.saveHTML(this.item, injected);
    if (partial && Array.isArray(slides) && slides.length &&
    this.instance && this.instance._iframeWindow) {
      if (typeof this.onSlideProgress === 'function') {
        this.onSlideProgress(slides.length);
      }
      try {
        // 免刷新:直接把 section 注入活预览;失败静默落回 reload
        this.instance.postToArtifact({
          type: 'od:preview-slides',
          slides
        });
        return injected;
      }
      catch (e) {
        Zotero.debug('Studio: preview injection failed, reloading: ' + e);
      }
    }
    if (this.instance) {
      await this.instance.reload();
      if (this.instance._pane) {
        this.instance._pane.bindInstance(this.instance);
      }
    }
    return injected;
  };

  Session.prototype._init = async function (items, onProgress, { attachWorkspace, onToken } = {}) {
    let report = onProgress || (() => {});
    let tokenSink = typeof onToken === 'function' ? onToken : () => {};

    report('skill');
    // Align kind with skill metadata when caller only set skill
    let meta = await Zotero.AI.Studio.Catalog.getSkill(this.skill);
    if (meta && meta.mode) {
      this.outputKind = meta.mode;
    }
    await this._loadBodies();

    report('context');
    this.pack = await Zotero.AI.Context.build(items);
    this._sourceItemIDs = (items || []).map((i) => i.id).filter(Boolean);

    report('figures');
    // Best-effort: a slow figure pass only delays first paint. No run token
    // exists yet (generate mints it below), so there is no signal to thread.
    try {
      this._figCtx = await Zotero.AI.MainFigures.buildContext(items, {
        topN: 2,
        cap: 8,
        onProgress
      });
    }
    catch (e) {
      if (e.name === 'AbortError') {
        throw e;
      }
      Zotero.debug('Studio: main-figure buildContext failed: ' + e);
      this._figCtx = null;
    }

    // Persist skeleton + open stage before the model finishes
    report('open');
    let skeleton = Zotero.AI.Studio.StreamPreview.buildSkeleton({
      frameworkBody: this._frameworkBody,
      title: this.title,
      outputKind: this.outputKind
    });
    this._skeletonHtml = Zotero.Studio.Bridge.inject(skeleton, this._bridges());
    this._lastGoodHtml = this._skeletonHtml;
    this.item = await Zotero.AI.Studio.Store.save({
      html: this._skeletonHtml,
      constraints: this.constraints,
      title: this.title,
      parentItemID: this.parentItemID
    });
    // Copy figure crops into the artifact dir so relative figures/ srcs the
    // model embeds resolve natively through zotero://attachment/
    if (this._figCtx?.assetCatalog?.length) {
      try {
        await Zotero.AI.Studio.Store.saveFigureAssets(
          this.item, this._figCtx.assetCatalog
        );
      }
      catch (e) {
        Zotero.debug('Studio: figure asset persist failed: ' + e);
      }
    }
    await this._persistMeta();
    this.instance = await this._openInstance({ attachWorkspace });

    report('generate');
    let signal = this._newRun();
    // Failures propagate; the skeleton / last good preview stays in place
    let html = await this._generateChecked(tokenSink, signal);

    report('save');
    await this._applyPreviewHtml(html);
    this.constraints = Zotero.AI.Studio.Collectors.reanchor(
      this.constraints,
      Zotero.AI.Studio.Generate.liveElementIds(this._lastGoodHtml)
    );
    await Zotero.AI.Studio.Store.saveConstraints(this.item, this.constraints);
    await this._persistMeta();
    if (this.instance && this.instance._pane) {
      this.instance._pane.setConstraints(this.constraints);
    }
    try {
      await this.auditAndRepair();
    }
    catch (e) {
      Zotero.debug('Studio: audit skipped: ' + e);
    }
  };

  Session.prototype._generate = async function (onToken, signal) {
    let html = await Zotero.AI.Studio.Generate.run({
      skillBody: this._skillBody,
      designSystemBody: this._designSystemBody,
      frameworkBody: this._frameworkBody,
      craftBody: this._craftBody,
      promptTemplateBody: this._promptTemplateBody,
      outputKind: this.outputKind,
      pack: this.pack,
      constraints: this.constraints,
      figCtx: this._figCtx,
      signal,
      onToken
    });
    return html;
  };

  /**
   * 一次生成尝试:自己的流式预览会话 + token 双路(状态回调 / slide 合并)。
   * 修复重试各自新开 stream,避免两份文档的 token 混进同一个缓冲。
   */
  Session.prototype._streamRun = async function (runFn, tokenSink) {
    let stream = Zotero.AI.Studio.StreamPreview.createSession({
      skeletonHtml: this._lastGoodHtml || this._skeletonHtml,
      onUpdate: async (html, meta) => {
        await this._applyPreviewHtml(html, meta || {});
      }
    });
    let html = await runFn((delta) => {
      tokenSink(delta);
      stream.onToken(delta);
    });
    await stream.flush();
    return html;
  };

  Session.prototype._withRetry = async function (fn) {
    try {
      return await fn();
    }
    catch (e) {
      // 用户取消与 4xx 是终态;其余(网络、5xx、空流)重试一次
      if (e.name === 'AbortError' || e.status && e.status < 500) {
        throw e;
      }
      Zotero.debug('Studio: generation failed, retrying once: ' + e);
      return fn();
    }
  };

  Session.prototype._checkFinal = function (html) {
    if (Zotero.AI.Studio.Generate.isTruncated(html)) {
      return ['document is truncated -- it does not end with </html>'];
    }
    let check = Zotero.AI.Studio.Validate.check(html, {
      outputKind: this.outputKind
    });
    return check.ok ? null : check.errors;
  };

	Session.prototype._generateImage = function (onToken, signal) {
		return Zotero.AI.Studio.Generate.runImage({
			skillBody: this._skillBody,
			promptTemplateBody: this._promptTemplateBody,
			craftBody: this._craftBody,
			pack: this.pack,
			constraints: this.constraints,
			title: this.title,
			signal,
			onToken
		});
	};

  Session.prototype._generateChecked = async function (tokenSink, signal) {
		// An image arrives whole. There is no HTML stream to preview on the way
		// in, and nothing in the document to repair -- the wrapper around the
		// picture is ours, not the model's. The prompt does stream, so the user
		// watches that being written instead
		if (this.outputKind === 'image') {
			return this._withRetry(() => this._generateImage(tokenSink, signal));
		}
    let html = await this._withRetry(
      () => this._streamRun((ot) => this._generate(ot, signal), tokenSink));
    let errors = this._checkFinal(html);
    if (!errors) {
      return html;
    }
    Zotero.debug('Studio: repairing rejected output: ' + errors.join('; '));
    let repaired = await this._withRetry(
      () => this._streamRun(
        (ot) => Zotero.AI.Studio.Generate.repair({
          html,
          errors,
          outputKind: this.outputKind,
          signal,
          onToken: ot
        }),
        tokenSink
      ));
    let stillBroken = this._checkFinal(repaired);
    if (stillBroken) {
      let err = new Error(
        'Generated HTML failed validation: ' + stillBroken.join('; '));
      err.studioValidation = { ok: false, errors: stillBroken };
      throw err;
    }
    return repaired;
  };

  Session.prototype.setSkill = async function (skillId) {
    this.skill = skillId || Zotero.AI.Studio.Generate.DEFAULT_SKILL;
    let meta = await Zotero.AI.Studio.Catalog.getSkill(this.skill);
    if (meta && meta.mode) {
      this.outputKind = meta.mode;
    }
    await this._loadBodies();
    await this._persistMeta();
  };

  Session.prototype.setOutputKind = async function (kind) {
    this.outputKind = kind || Zotero.AI.Studio.Generate.DEFAULT_OUTPUT_KIND;
    // Pick a default skill for the kind if current skill doesn't match
    let skills = await Zotero.AI.Studio.Catalog.listSkills({ mode: this.outputKind });
    let current = await Zotero.AI.Studio.Catalog.getSkill(this.skill);
    if (!current || current.mode !== this.outputKind) {
      let pick = skills.find((s) => s.featured) || skills[0];
      if (pick) {
        this.skill = pick.id;
      }
    }
    this.framework = Zotero.AI.Studio.Catalog.defaultTemplateId(this.outputKind);
    // Prompt templates are kind-scoped; clear when leaving image/video
    if (!Zotero.AI.Studio.Catalog.usesPromptTemplates(this.outputKind)) {
      this.promptTemplate = null;
    }
    await this._loadBodies();
    await this._persistMeta();
  };

  Session.prototype.setDesignSystem = async function (designSystemId) {
    this.designSystem = designSystemId || null;
    this._designSystemBody = this.designSystem ?
    await Zotero.AI.Studio.Catalog.readDesignSystem(this.designSystem) :
    null;
    await this._persistMeta();
  };

  Session.prototype.setFramework = async function (frameworkId) {
    this.framework = frameworkId || null;
    this._frameworkBody = this.framework ?
    await Zotero.AI.Studio.Catalog.readTemplate(this.framework) :
    null;
    await this._persistMeta();
  };

  Session.prototype.setCraftPack = async function (pack) {
    this.craftPack = pack || 'none';
    let craftIds = await Zotero.AI.Studio.Catalog.resolveCraftIds(this.craftPack);
    this._craftBody = craftIds.length ?
    await Zotero.AI.Studio.Catalog.readCraftBundle(craftIds) :
    null;
    await this._persistMeta();
  };

  Session.prototype.setPromptTemplate = async function (templateId) {
    this.promptTemplate = templateId || null;
    this._promptTemplateBody = this.promptTemplate ?
    await Zotero.AI.Studio.Catalog.readPromptTemplate(this.promptTemplate) :
    null;
    await this._persistMeta();
  };

  Session.prototype.addConstraint = async function (constraint) {
    this.constraints = Zotero.AI.Studio.Constraints.upsert(
      this.constraints, constraint);
    await Zotero.AI.Studio.Store.saveConstraints(this.item, this.constraints);
    if (this.instance && this.instance._pane) {
      this.instance._pane.setConstraints(this.constraints);
    }
    return this.constraints;
  };

  Session.prototype.removeConstraint = async function (id) {
    this.constraints = Zotero.AI.Studio.Constraints.remove(this.constraints, id);
    await Zotero.AI.Studio.Store.saveConstraints(this.item, this.constraints);
    if (this.instance && this.instance._pane) {
      this.instance._pane.setConstraints(this.constraints);
    }
    return this.constraints;
  };

  Session.prototype.updateConstraintText = async function (id, text) {
    let next = this.constraints.map((c) => {
      if (c.id !== id) {
        return c;
      }
      return Object.assign({}, c, { text });
    });
    this.constraints = next;
    await Zotero.AI.Studio.Store.saveConstraints(this.item, this.constraints);
    if (this.instance && this.instance._pane) {
      this.instance._pane.setConstraints(this.constraints);
    }
    return this.constraints;
  };

  /**
   * 会话历史:约束列表管"要什么",chat.json 管"聊过什么、结果如何"。
   */
  Session.prototype.logChat = async function (entry) {
    this.chatLog.push(Object.assign({ at: Date.now() }, entry));
    if (this.item) {
      await Zotero.AI.Studio.Store.saveChat(this.item, this.chatLog);
    }
    if (this.instance && this.instance._pane &&
    typeof this.instance._pane.renderChat === 'function') {
      this.instance._pane.renderChat(this.chatLog);
    }
  };

  /**
   * 聊天编辑入口:消息先进约束列表(全量重生时回放),再路由 patch/full。
   * 路由失败、补丁失败一律降级全量。
   */
  Session.prototype.edit = async function ({ text, onToken, onProgress } = {}) {
    let constraint = Zotero.AI.Studio.Constraints.create({
      kind: 'brief',
      text,
      origin: 'typed'
    });
    await this.addConstraint(constraint);
    await this.logChat({ role: 'user', text });

    try {
      await this._applyRetrievalContext(text);
    }
    catch (e) {
      if (e.name === 'AbortError') {
        throw e;
      }
      Zotero.debug('Studio: retrieval context skipped: ' + e);
    }

    let route = { mode: 'full' };
    if (this.outputKind === 'deck' && this._lastGoodHtml &&
    Zotero.AI.Studio.Patch.listSlides(this._lastGoodHtml).length) {
      try {
        let signal = this._newRun();
        route = await Zotero.AI.Studio.Patch.route({
          message: text,
          outline: Zotero.AI.Studio.Patch.outline(this._lastGoodHtml),
          activeSlide: this.activeSlideIndex || 0,
          signal
        });
      }
      catch (e) {
        if (e.name === 'AbortError') {
          throw e;
        }
        Zotero.debug('Studio: route failed, using full regenerate: ' + e);
      }
    }

    if (route.mode === 'patch') {
      try {
        await this.patchSlides(route.slides, { instruction: text, onToken });
        await this.logChat({ role: 'system', event: 'patched', slides: route.slides });
        try {
          await this.auditAndRepair();
        }
        catch (auditErr) {
          Zotero.debug('Studio: audit skipped: ' + auditErr);
        }
        return { mode: 'patch', slides: route.slides };
      }
      catch (e) {
        if (e.name === 'AbortError') {
          await this.logChat({ role: 'system', event: 'cancelled' });
          throw e;
        }
        Zotero.debug('Studio: patch failed, falling back to full: ' + e);
      }
    }

    await this.regenerate({ onToken, onProgress });
    await this.logChat({ role: 'system', event: 'regenerated' });
    return { mode: 'full' };
  };

  /**
   * When the literature pack is too large, replace pack.text with HippoRAG
   * passages for this edit turn. Initial generate stays on stuffed context.
   *
   * @param {String} query
   */
  Session.prototype._applyRetrievalContext = async function (query) {
    let ids = this._sourceItemIDs || [];
    if (!ids.length || !this.pack) {
      return;
    }
    let budget = Zotero.Prefs.get('ai.contextBudget') || 100000;
    let mode = await Zotero.AI.Retrieval.decideMode(ids, Math.floor(budget * 0.7));
    if (mode === 'stuff') {
      return;
    }
    let signal = this._aborter?.signal;
    await Zotero.AI.Retrieval.ensure(ids, { signal });
    let retrieved = await Zotero.AI.Retrieval.retrieve(query, ids, {
      limit: 16,
      signal
    });
    let text = Zotero.AI.Retrieval.formatPassages(retrieved.passages);
    this.pack = Object.assign({}, this.pack, {
      text,
      index: retrieved.index,
      truncated: true,
      hasPageMarkers: retrieved.passages.some((p) => p.page),
      tokens: Zotero.AI.Context.estimateTokens(text),
      mode: 'retrieve',
      retrievalMode: retrieved.mode
    });
  };

  /**
   * 锚定约束(评论 / 手改样式)入口:知道 slideIndex 就直接补丁,
   * 不经路由;补丁失败按 spec 降级全量。没有 slideIndex 只记录。
   */
  Session.prototype.applyAnchored = async function (constraint) {
    await this.addConstraint(constraint);
    await this.logChat({ role: 'system', event: 'recorded', text: constraint.text });
    let idx = constraint.anchor ? constraint.anchor.slideIndex : null;
    if (this.outputKind !== 'deck' || idx === null || idx === undefined ||
    !this._lastGoodHtml) {
      return { mode: 'recorded' };
    }
    try {
      await this.patchSlides([idx], { instruction: constraint.text });
      await this.logChat({ role: 'system', event: 'patched', slides: [idx] });
      return { mode: 'patch', slides: [idx] };
    }
    catch (e) {
      if (e.name === 'AbortError') {
        await this.logChat({ role: 'system', event: 'cancelled' });
        throw e;
      }
      Zotero.debug('Studio: anchored patch failed, falling back to full: ' + e);
    }
    await this.regenerate();
    await this.logChat({ role: 'system', event: 'regenerated' });
    return { mode: 'full' };
  };

  /**
   * 补丁执行:Patch.run → 校验 → 落盘刷新 → reanchor。
   * 校验失败抛错给调用方降级;last-good 不被污染。
   */
  Session.prototype.patchSlides = async function (indices, { instruction, onToken } = {}) {
    if (!this._lastGoodHtml) {
      throw new Error('nothing to patch yet');
    }
    let signal = this._newRun();
    let tokenSink = typeof onToken === 'function' ? onToken : () => {};
    let anchored = this.constraints.filter((c) => c.anchor && !c.orphaned &&
    indices.includes(c.anchor.slideIndex));
    let figureAssets = this._figCtx?.assetCatalog?.length ?
    Zotero.AI.Prompts.figureAssetsSection(this._figCtx.assetCatalog) :
    '';
    let html = await Zotero.AI.Studio.Patch.run({
      html: this._lastGoodHtml,
      indices,
      instruction,
      constraints: anchored,
      figureAssets,
      signal,
      onToken: tokenSink
    });
    let check = Zotero.AI.Studio.Validate.check(html, {
      outputKind: this.outputKind
    });
    if (!check.ok) {
      let err = new Error(
        'patched HTML failed validation: ' + check.errors.join('; '));
      err.studioValidation = check;
      throw err;
    }
    await this._applyPreviewHtml(html);
    this.constraints = Zotero.AI.Studio.Collectors.reanchor(
      this.constraints,
      Zotero.AI.Studio.Generate.liveElementIds(this._lastGoodHtml)
    );
    await Zotero.AI.Studio.Store.saveConstraints(this.item, this.constraints);
    await this._persistMeta();
    if (this.instance && this.instance._pane) {
      this.instance._pane.setConstraints(this.constraints);
    }
    return html;
  };

  /**
   * 让 deck 桥量每页溢出。拿不到实例或桥不应答(超时)都返回空 --
   * 体检永远不能把生成流程搞挂。
   */
  Session.prototype.audit = function ({ timeoutMs } = {}) {
    let ms = timeoutMs || AUDIT_TIMEOUT_MS;
    return new Promise((resolve) => {
      if (!this.instance || !this.instance._iframeWindow) {
        resolve([]);
        return;
      }
      let done = false;
      let timer = setTimeout(() => {
        if (!done) {
          done = true;
          resolve([]);
        }
      }, ms);
      this.instance.onMessage('od:audit-result', (msg) => {
        if (done) {
          return;
        }
        done = true;
        clearTimeout(timer);
        resolve(Array.isArray(msg.slides) ? msg.slides : []);
      });
      try {
        this.instance.postToArtifact({ type: 'od:audit' });
      }
      catch {
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve([]);
        }
      }
    });
  };

  /**
   * 生成 → 体检 → 自动补丁闭环。修好即撤掉体检约束,免得它们在后续
   * 全量重生的提示词里堆积;修不动的留在列表由用户处置(spec Wave 3)。
   */
  Session.prototype.auditAndRepair = async function () {
    if (this.outputKind !== 'deck') {
      return { issues: 0, repaired: false };
    }
    let results = await this.audit();
    let issues = results.filter((r) => (r.overflowY || 0) > AUDIT_TOLERANCE_PX ||
    (r.overflowX || 0) > AUDIT_TOLERANCE_PX ||
    Array.isArray(r.collisions) && r.collisions.length);
    if (!issues.length) {
      return { issues: 0, repaired: false };
    }
    let created = [];
    let hasCollision = false;
    let hasOverflow = false;
    for (let issue of issues) {
      let collisions = Array.isArray(issue.collisions) ? issue.collisions : [];
      let overflow = Math.max(issue.overflowY || 0, issue.overflowX || 0);
      let text;
      if (collisions.length) {
        hasCollision = true;
        let labels = collisions.slice(0, 3).map((c) => c.label).join('、');
        text = `第 ${issue.index + 1} 页列标题装不下（${labels}）：` +
        '缩短或换行冲突的列标题，保持 gutter；' +
        '禁止靠增大 letter-spacing 修复';
      } else
      {
        hasOverflow = true;
        text = `第 ${issue.index + 1} 页内容溢出画布约 ${Math.round(overflow)}px，` +
        '压缩或删减内容，使其完整放入 1920×1080 的舞台';
      }
      let c = Zotero.AI.Studio.Constraints.create({
        kind: 'note',
        text,
        anchor: {
          elementId: Zotero.AI.Studio.Patch.slideElementId(
            this._lastGoodHtml, issue.index),
          selector: '',
          label: `第 ${issue.index + 1} 页`,
          slideIndex: issue.index
        },
        origin: 'audit'
      });
      created.push(c);
      this.constraints = Zotero.AI.Studio.Constraints.upsert(this.constraints, c);
    }
    await Zotero.AI.Studio.Store.saveConstraints(this.item, this.constraints);
    if (this.instance && this.instance._pane) {
      this.instance._pane.setConstraints(this.constraints);
    }
    let instruction = hasCollision && !hasOverflow ?
    '修复列标题碰撞：缩短或换行冲突标题，保持 gutter，禁止加大 letter-spacing；内容须完整放入 1920×1080' :
    hasCollision ?
    '修复溢出与列标题碰撞：完整放入 1920×1080；缩短/换行冲突列标题，禁止加大 letter-spacing' :
    '修复溢出：让每页内容完整放入 1920×1080 舞台，不得裁切或滚动';
    try {
      await this.patchSlides(issues.map((i) => i.index), { instruction });
      for (let c of created) {
        this.constraints = Zotero.AI.Studio.Constraints.remove(
          this.constraints, c.id);
      }
      await Zotero.AI.Studio.Store.saveConstraints(this.item, this.constraints);
      if (this.instance && this.instance._pane) {
        this.instance._pane.setConstraints(this.constraints);
      }
      return { issues: issues.length, repaired: true };
    }
    catch (e) {
      if (e.name === 'AbortError') {
        throw e;
      }
      Zotero.debug('Studio: audit repair failed, keeping audit constraints: ' + e);
      return { issues: issues.length, repaired: false };
    }
  };

  Session.prototype.regenerate = async function ({ onToken, onProgress } = {}) {
    let report = onProgress || (() => {});
    let tokenSink = typeof onToken === 'function' ? onToken : () => {};
    if (!this._skillBody) {
      await this._loadBodies();
    }
    if (!this.pack) {
      this.pack = { items: [] };
    }
    if (!this._skeletonHtml) {
      let skeleton = Zotero.AI.Studio.StreamPreview.buildSkeleton({
        frameworkBody: this._frameworkBody,
        title: this.title,
        outputKind: this.outputKind
      });
      this._skeletonHtml = Zotero.Studio.Bridge.inject(skeleton, this._bridges());
    }

    report('generate');
    let signal = this._newRun();
    let html = await this._generateChecked(tokenSink, signal);

    report('save');
    await this._applyPreviewHtml(html);

    this.constraints = Zotero.AI.Studio.Collectors.reanchor(
      this.constraints,
      Zotero.AI.Studio.Generate.liveElementIds(this._lastGoodHtml)
    );
    await Zotero.AI.Studio.Store.saveConstraints(this.item, this.constraints);
    await this._persistMeta();

    if (this.instance && this.instance._pane) {
      this.instance._pane.setConstraints(this.constraints);
      this.instance._pane.bindInstance(this.instance);
    }
    try {
      await this.auditAndRepair();
    }
    catch (e) {
      Zotero.debug('Studio: audit skipped: ' + e);
    }
    return this.constraints;
  };

  Session.prototype.close = function () {
    this.abort();
    if (this.instance) {
      this.instance.close();
      this.instance = null;
    }
  };
}();
