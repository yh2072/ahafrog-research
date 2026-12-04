/*
	桥事件 → 约束的翻译层。这是唯一同时理解桥载荷与约束模型的模块。

	"提炼"在本轮用规则映射而非过模型 -- 便宜、可测，且设计文档第 1 节要求的
	"当场可见、当场可改"已经兜住了提炼不准的风险。
*/

Zotero.AI = Zotero.AI || {};
Zotero.AI.Studio = Zotero.AI.Studio || {};

Zotero.AI.Studio.Collectors = new function () {
  // 属性名 → 中文说法。未收录的属性直接回落到属性名本身
  const PROP_LABELS = {
    color: '文字颜色',
    backgroundColor: '背景色',
    fontSize: '字号',
    fontWeight: '字重',
    lineHeight: '行高',
    textAlign: '对齐',
    fontFamily: '字体',
    borderColor: '边框颜色',
    letterSpacing: '字距'
  };

  /**
   * 从桥载荷里只取会被持久化的四个字段。
   *
   * position / style / htmlHint / text 是一次性的上下文，不进约束 --
   * 它们描述的是这一版 artifact 的当下状态，下次生成后必然过期。
   */
  this.anchorFromTarget = function (target) {
    return {
      elementId: target.elementId,
      selector: target.selector,
      label: target.label,
      slideIndex: target.slideIndex === undefined ? null : target.slideIndex
    };
  };

  this.fromComment = function (target, note) {
    return Zotero.AI.Studio.Constraints.create({
      kind: 'note',
      text: note,
      anchor: this.anchorFromTarget(target),
      origin: 'comment'
    });
  };

  /**
   * 手改一处样式 → 一条可读的约束。
   *
   * 文件不被写入：预览层的内联样式只活到下次重新生成为止，届时由这条约束
   * 驱动模型复现。这是本设计相对 Open Design 最大的简化，见设计文档第 5 节。
   */
  this.fromStyleEdit = function (target, prop, value) {
    let name = PROP_LABELS[prop] || prop;
    return Zotero.AI.Studio.Constraints.create({
      kind: 'style',
      text: `${target.label} 的${name}为 ${value}`,
      anchor: this.anchorFromTarget(target),
      origin: 'promoted'
    });
  };

  /**
   * 手改文本 → 一条 note 约束。预览层的 DOM 改动是易失的，文件不被写入。
   */
  this.fromTextEdit = function (target, newText) {
    return Zotero.AI.Studio.Constraints.create({
      kind: 'note',
      text: `${target.label} 改为 “${newText}”`,
      anchor: this.anchorFromTarget(target),
      origin: 'promoted'
    });
  };

  /**
   * 重新生成之后，把锚点已经指不到东西的约束降级。
   *
   * 不丢弃 -- 用户的原话必须保住。降为无锚点的 brief 并打标，由 UI 提示
   * "原指向的元素已不存在"。四级元素身份里只有 data-od-id 能跨代存活，
   * 其余三级随结构变化必然失配，所以这条路径是常态而非异常。
   *
   * @param {Object[]} constraints
   * @param {String[]} liveElementIds -- 新 artifact 里实际存在的 elementId
   * @return {Object[]}
   */
  this.reanchor = function (constraints, liveElementIds) {
    let live = new Set(liveElementIds);
    return constraints.map((c) => {
      if (!c.anchor || live.has(c.anchor.elementId)) {
        return c;
      }
      return Zotero.AI.Studio.Constraints.orphan(c);
    });
  };
}();
