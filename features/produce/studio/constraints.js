/*
	约束列表 -- studio 三层编辑的统一沉淀物。

	设计依据 docs/superpowers/specs/2026-07-21-ahafrog-studio-design.md 第 1 节：
	artifact 文件 100% 由模型生成、可随时丢弃，用户的编辑意图全部落在这里。
	改提示词、手改样式、圈选评论是同一个数据结构的三个入口，不是三个子系统。
*/

Zotero.AI = Zotero.AI || {};
Zotero.AI.Studio = Zotero.AI.Studio || {};

Zotero.AI.Studio.Constraints = new function () {
  // anchor 是去重键：它决定一条新约束是追加还是覆盖，见 upsert()
  /**
   * 造一条约束。
   *
   * @param {Object} options
   * @param {String} options.kind -- 'brief' | 'style' | 'note'
   * @param {String} options.text -- 喂给模型的自然语言
   * @param {Object} [options.anchor] -- { elementId, selector, label, slideIndex }
   * @param {String} options.origin -- 'typed' | 'promoted' | 'comment'
   * @return {Object}
   */
  this.create = function ({ kind, text, anchor, origin }) {
    return {
      id: 'c_' + Math.random().toString(36).slice(2, 10),
      kind,
      text,
      anchor: anchor || null,
      origin,
      createdAt: Date.now()
    };
  };

  /**
   * 插入或覆盖。同一 (kind, elementId, slideIndex) 上的新约束覆盖旧的 --
   * 否则"改了又改"会在提示词里堆成一座互相矛盾的山。无锚点的约束一律追加。
   *
   * 这条去重规则取自 Open Design 评论表的主键设计
   * (project, conversation, file_path, element_id, slide_key)：对同一元素
   * 反复评论是 upsert 而非新增。
   *
   * @return {Object[]} 新数组，入参不被改动
   */
  this.upsert = function (list, constraint) {
    if (!constraint.anchor) {
      return list.concat([constraint]);
    }
    let out = list.slice();
    let i = out.findIndex((c) => c.anchor &&
    c.kind === constraint.kind &&
    c.anchor.elementId === constraint.anchor.elementId &&
    c.anchor.slideIndex === constraint.anchor.slideIndex);
    if (i === -1) {
      out.push(constraint);
    } else
    {
      out[i] = constraint;
    }
    return out;
  };

  /**
   * 锚点失配时的降级 -- 不丢弃约束，降为无锚点的 brief 并打标，
   * 由 UI 提示"原指向的元素已不存在"。id 保持不变以便原地更新。
   */
  this.orphan = function (constraint) {
    return Object.assign({}, constraint, {
      kind: 'brief',
      anchor: null,
      orphaned: true
    });
  };

  /**
   * 按 id 删除。返回新数组，入参不被改动。
   */
  this.remove = function (list, id) {
    return list.filter((c) => c.id !== id);
  };

  this.serialize = function (list) {
    return JSON.stringify(list, null, '\t');
  };

  this.deserialize = function (json) {
    let parsed;
    try {
      parsed = JSON.parse(json);
    }
    catch {
      return [];
    }
    return Array.isArray(parsed) ? parsed : [];
  };
}();
