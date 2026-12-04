/*
	局部补丁:把编辑请求路由到"只重写受影响 slide",在宿主本地合并回文档。
	设计:docs/superpowers/specs/2026-07-21-ahafrog-studio-optimization-design.md Wave 2。

	能这么做的前提是 Round-1 的两个决定:artifact 100% 由模型生成、
	元素带稳定 data-od-id -- 所以"补丁"不需要 diff,整段 section 换掉即可。
*/

Zotero.AI = Zotero.AI || {};
Zotero.AI.Studio = Zotero.AI.Studio || {};

Zotero.AI.Studio.Patch = new function () {
  const SECTION_RE = /<section\b[^>]*\bclass\s*=\s*["'][^"']*\bslide\b[^"']*["'][^>]*>[\s\S]*?<\/section>/gi;

  /**
   * 列出文档里的 slide section 及其字符串偏移。
   *
   * @return {Object[]} [{ index, html, start }]
   */
  this.listSlides = function (html) {
    let out = [];
    let re = new RegExp(SECTION_RE.source, 'gi');
    let m;
    while ((m = re.exec(String(html || ''))) !== null) {
      out.push({ index: out.length, html: m[0], start: m.index });
    }
    return out;
  };

  /**
   * 每页标题大纲,喂给路由调用。
   *
   * @return {Object[]} [{ index, title }]
   */
  this.outline = function (html) {
    return this.listSlides(html).map((s, i) => {
      let m = s.html.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
      let title = m ?
      m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() :
      '';
      return { index: i, title: title.slice(0, 60) };
    });
  };

  /**
   * section 里第一个 data-od-id -- 给体检约束当锚点。没有则空串。
   */
  this.slideElementId = function (html, index) {
    let s = this.listSlides(html)[index];
    if (!s) {
      return '';
    }
    let m = s.html.match(/\sdata-od-id\s*=\s*"([^"]*)"/);
    return m ? m[1] : '';
  };

  /**
   * 解析路由回复。任何不合法输入都降级 full -- 路由失败不能阻塞编辑。
   */
  this.parseRoute = function (text) {
    try {
      let m = String(text).match(/\{[\s\S]*\}/);
      let parsed = JSON.parse(m ? m[0] : String(text));
      if (parsed.mode === 'patch' &&
      Array.isArray(parsed.slides) &&
      parsed.slides.length &&
      parsed.slides.every((n) => Number.isInteger(n) && n >= 0)) {
        return {
          mode: 'patch',
          slides: [...new Set(parsed.slides)].sort((a, b) => a - b)
        };
      }
      if (parsed.mode === 'full') {
        return { mode: 'full' };
      }
    }
    catch {

      // 落到 full
    }return { mode: 'full' };
  };

  /**
   * 替换 section 写回文档。倒序替换,靠前的偏移量不失效。
   * indices 与 sections 一一对应;长度不符或下标越界抛错,由调用方降级。
   */
  this.applySections = function (html, indices, sections) {
    if (indices.length !== sections.length) {
      throw new Error('applySections: indices/sections length mismatch');
    }
    let slides = this.listSlides(html);
    let out = String(html);
    let pairs = indices.
    map((slideIndex, i) => ({ slideIndex, replacement: sections[i] })).
    sort((a, b) => b.slideIndex - a.slideIndex);
    for (let { slideIndex, replacement } of pairs) {
      let s = slides[slideIndex];
      if (!s) {
        throw new Error('applySections: no slide at index ' + slideIndex);
      }
      out = out.slice(0, s.start) + replacement +
      out.slice(s.start + s.html.length);
    }
    return out;
  };

  /**
   * <head> 里的样式上下文。桥脚本对模型是噪音,剥掉。
   */
  this.headContext = function (html) {
    let m = String(html || '').match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
    if (!m) {
      return '';
    }
    return m[1].replace(/<script\b[\s\S]*?<\/script>/gi, '').trim();
  };

  const ROUTE_MAX_TOKENS = 200;
  const PATCH_MAX_TOKENS = 8000;

  const HARD_SCOPE = 'Hard scope: rewrite ONLY the slides marked editable. ' +
  'Do NOT change global CSS, context slides, or framework chrome. Keep ' +
  'every data-od-id you keep unchanged, and keep each section\'s ' +
  'class="slide" (including its active state) intact.';

  /**
   * 路由调用:这条消息是 patch 还是 full。解析失败由 parseRoute 兜底 full。
   */
  this.route = async function ({ message, outline, activeSlide, signal }) {
    let system = 'You route an edit request for an HTML slide deck. Decide ' +
    'whether the request can be satisfied by rewriting a small set of ' +
    'slides (patch) or needs the whole deck regenerated (full). ' +
    'Global style/theme/tone changes are full; content or layout ' +
    'changes that name specific slides or "this slide" are patch ' +
    '("this slide" means the activeSlide index). Respond with ONLY ' +
    'one JSON object, no prose: ' +
    '{"mode":"patch","slides":[<0-based indices>]} or {"mode":"full"}.';
    let user = JSON.stringify({ message, activeSlide, slides: outline }, null, '\t');
    let text = await Zotero.AI.Provider.chat({
      messages: [
      { role: 'system', content: system },
      { role: 'user', content: user }],

      maxTokens: ROUTE_MAX_TOKENS,
      signal
    });
    return this.parseRoute(text);
  };

  this.buildPrompt = function ({ headContext, targets, neighbors, instruction, constraints, figureAssets }) {
    let system = 'You rewrite individual slides of an existing HTML deck. ' +
    HARD_SCOPE +
    ' Output ONLY the replacement <section class="slide">…</section> ' +
    'blocks -- one per editable slide, in the same order, with no ' +
    'other text, no <html> wrapper and no code fences.';
    if (figureAssets && String(figureAssets).trim()) {
      system += '\n\n' + String(figureAssets).trim();
    }
    let parts = [];
    if (headContext) {
      parts.push('<document-css>\n' + headContext + '\n</document-css>');
    }
    for (let n of neighbors || []) {
      parts.push(`<context-slide index="${n.index}" editable="false">\n` +
      n.html + '\n</context-slide>');
    }
    for (let t of targets) {
      parts.push(`<slide index="${t.index}" editable="true">\n` +
      t.html + '\n</slide>');
    }
    if (constraints && constraints.length) {
      parts.push('<constraints>\n' +
      constraints.map((c) => '- ' + c.text).join('\n') +
      '\n</constraints>');
    }
    parts.push('<instruction>\n' + (instruction || '') + '\n</instruction>');
    return [
    { role: 'system', content: system },
    { role: 'user', content: parts.join('\n\n') }];

  };

  /**
   * 执行一次补丁:目标页 + 前后各一页只读上下文 → 替换 section → 本地合并。
   * section 数与目标数不符抛错,由 Session 降级全量。
   */
  this.run = async function ({ html, indices, instruction, constraints, figureAssets, signal, onToken }) {
    let slides = this.listSlides(html);
    let targets = indices.map((i) => slides[i]);
    if (!targets.length || targets.some((t) => !t)) {
      throw new Error('patch targets out of range: ' + indices.join(','));
    }
    let wanted = new Set(indices);
    let neighborIdx = new Set();
    for (let i of indices) {
      if (i - 1 >= 0 && !wanted.has(i - 1)) {
        neighborIdx.add(i - 1);
      }
      if (i + 1 < slides.length && !wanted.has(i + 1)) {
        neighborIdx.add(i + 1);
      }
    }
    let neighbors = [...neighborIdx].sort((a, b) => a - b).map((i) => slides[i]);
    let text = await Zotero.AI.Provider.chat({
      messages: this.buildPrompt({
        headContext: this.headContext(html),
        targets,
        neighbors,
        instruction,
        constraints,
        figureAssets
      }),
      maxTokens: PATCH_MAX_TOKENS,
      signal,
      onToken
    });
    let sections = this.listSlides(
      Zotero.AI.Studio.Generate.stripFence(text)).map((s) => s.html);
    if (sections.length !== targets.length) {
      throw new Error('patch returned ' + sections.length +
      ' sections for ' + targets.length + ' targets');
    }
    return this.applySections(html, indices, sections);
  };
}();
