/*
	artifact 与约束列表的持久化。

	不新增数据库表 -- artifact 走标准附件导入，约束列表作为 constraints.json 写在
	该附件的存储目录里，因此随附件一起搬迁、一起删除，不产生孤儿数据。

	artifact 存为真附件还有一个安全上的理由，见设计文档第 6 节第 5 条：渲染必须走
	zotero://attachment/... 而非往 chrome 页面 document.write，否则模型生成的脚本
	会继承 chrome 特权。持久化因此是渲染的前置条件，不只是收尾动作。
*/

Zotero.AI = Zotero.AI || {};
Zotero.AI.Studio = Zotero.AI.Studio || {};

Zotero.AI.Studio.Store = new function () {
  // 约束列表在附件存储目录下的文件名
  const CONSTRAINTS_FILE = 'constraints.json';
  const META_FILE = 'studio-meta.json';
  const CHAT_FILE = 'chat.json';

  /**
   * 把一份 artifact 存成附件，并写入它的约束列表。
   *
   * @param {Object} options
   * @param {String} options.html -- 完整 HTML 文档，桥脚本应已注入
   * @param {Object[]} [options.constraints]
   * @param {String} [options.title]
   * @param {Integer} [options.parentItemID] -- 给了就挂在该条目下，否则为顶层附件
   * @param {Integer} [options.libraryID]
   * @return {Promise<Zotero.Item>}
   */
  this.save = async function ({ html, constraints, title, parentItemID, libraryID }) {
    let tmpFile = PathUtils.join(Zotero.getTempDirectory().path, 'artifact.html');
    await IOUtils.writeUTF8(tmpFile, html);

    let options = {
      file: tmpFile,
      title: title || 'Studio artifact',
      contentType: 'text/html',
      charset: 'utf-8'
    };
    if (parentItemID) {
      options.parentItemID = parentItemID;
    } else
    {
      options.libraryID = libraryID || Zotero.Libraries.userLibraryID;
    }

    let item = await Zotero.Attachments.importFromFile(options);
    await IOUtils.remove(tmpFile, { ignoreAbsent: true });
    await this.saveConstraints(item, constraints || []);
    return item;
  };

  /**
   * 整体替换 artifact 文件。约束列表不受影响 --
   * artifact 100% 由模型生成，重新生成时整份替换是正常状态，不是数据丢失。
   */
  this.saveHTML = async function (item, html) {
    await IOUtils.writeUTF8(await item.getFilePathAsync(), html);
  };

  this.saveConstraints = async function (item, constraints) {
    let dir = Zotero.Attachments.getStorageDirectory(item).path;
    await IOUtils.makeDirectory(dir, { ignoreExisting: true });
    await IOUtils.writeUTF8(
      PathUtils.join(dir, CONSTRAINTS_FILE),
      Zotero.AI.Studio.Constraints.serialize(constraints)
    );
  };

  /**
   * Copy cached main-figure PNGs into the artifact's storage dir under
   * figures/, so relative `figures/KEY-fN.png` srcs in the HTML resolve
   * natively through zotero://attachment/ -- the same way an HTML snapshot
   * serves its images. Best-effort per file; a missing crop is skipped.
   *
   * @param {Zotero.Item} item - the artifact attachment
   * @param {Object[]} catalog - [{ src, path }] from MainFigures.assetCatalogFor
   * @return {Promise<Integer>} number of assets copied
   */
  this.saveFigureAssets = async function (item, catalog) {
    let list = (catalog || []).filter((a) => a.src && a.path);
    if (!list.length) {
      return 0;
    }
    let dir = Zotero.Attachments.getStorageDirectory(item).path;
    let copied = 0;
    for (let asset of list) {
      // src is a relative path like figures/KEY-fN.png
      let parts = String(asset.src).split(/[/\\]/).filter(Boolean);
      let dest = PathUtils.join(dir, ...parts);
      try {
        await IOUtils.makeDirectory(PathUtils.parent(dest), { ignoreExisting: true });
        await IOUtils.copy(asset.path, dest);
        copied++;
      }
      catch (e) {
        Zotero.debug('Studio: figure asset copy skipped ' + asset.src + ': ' + e);
      }
    }
    return copied;
  };

  this.load = async function (item) {
    let html = await Zotero.File.getContentsAsync(await item.getFilePathAsync());
    let dir = Zotero.Attachments.getStorageDirectory(item).path;
    let json;
    try {
      json = await IOUtils.readUTF8(PathUtils.join(dir, CONSTRAINTS_FILE));
    }
    catch {
      // 文件不存在是正常状态 -- 从未产生过约束的 artifact
      return { html, constraints: [], meta: await this.loadMeta(item) };
    }
    return {
      html,
      constraints: Zotero.AI.Studio.Constraints.deserialize(json),
      meta: await this.loadMeta(item)
    };
  };

  this.saveMeta = async function (item, meta) {
    if (!item || !meta) {
      return;
    }
    let dir = Zotero.Attachments.getStorageDirectory(item).path;
    await IOUtils.makeDirectory(dir, { ignoreExisting: true });
    await IOUtils.writeUTF8(
      PathUtils.join(dir, META_FILE),
      JSON.stringify(meta, null, '\t')
    );
  };

  this.loadMeta = async function (item) {
    if (!item) {
      return null;
    }
    try {
      let dir = Zotero.Attachments.getStorageDirectory(item).path;
      let raw = await IOUtils.readUTF8(PathUtils.join(dir, META_FILE));
      return JSON.parse(raw);
    }
    catch {
      return null;
    }
  };

  /**
   * 会话历史,与约束列表同目录同生命周期。约束管"要什么",
   * chat.json 管"聊过什么、结果如何"。
   */
  this.saveChat = async function (item, entries) {
    if (!item) {
      return;
    }
    let dir = Zotero.Attachments.getStorageDirectory(item).path;
    await IOUtils.makeDirectory(dir, { ignoreExisting: true });
    await IOUtils.writeUTF8(
      PathUtils.join(dir, CHAT_FILE),
      JSON.stringify(entries || [], null, '\t')
    );
  };

  this.loadChat = async function (item) {
    if (!item) {
      return [];
    }
    try {
      let dir = Zotero.Attachments.getStorageDirectory(item).path;
      let raw = await IOUtils.readUTF8(PathUtils.join(dir, CHAT_FILE));
      let parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
    catch {
      return [];
    }
  };

  /**
   * 渲染用的 URL。走这条路而非 document.write，artifact 才能拿到正常的内容
   * principal -- 与 Zotero 打开任何 HTML 快照附件同级。
   */
  this.getURL = function (item) {
    return 'zotero://attachment/' +
    Zotero.API.getLibraryPrefix(item.libraryID) +
    '/items/' + item.key + '/';
  };

  /**
   * Save an export file as an attachment. Prefer a regular parent item;
   * otherwise create a top-level attachment (Zotero forbids nesting under
   * another attachment).
   *
   * @param {Object} options
   * @param {Zotero.Item|null} [options.parentItem] -- must be a regular item
   * @param {Integer} [options.libraryID]
   * @param {String|Uint8Array} options.data
   * @param {String} options.title
   * @param {String} options.contentType
   * @param {String} options.fileName
   * @param {String} [options.charset]
   * @return {Promise<Zotero.Item>}
   */
  this.saveChildFile = async function ({
    parentItem,
    libraryID,
    data,
    title,
    contentType,
    fileName,
    charset
  }) {
    let tmpFile = PathUtils.join(Zotero.getTempDirectory().path, fileName);
    if (typeof data === 'string') {
      await IOUtils.writeUTF8(tmpFile, data);
    } else
    {
      await IOUtils.write(tmpFile, data);
    }
    try {
      let options = {
        file: tmpFile,
        title: title || fileName,
        contentType
      };
      if (charset) {
        options.charset = charset;
      }
      if (parentItem && parentItem.isRegularItem()) {
        options.parentItemID = parentItem.id;
      } else
      {
        options.libraryID = libraryID || Zotero.Libraries.userLibraryID;
      }
      return await Zotero.Attachments.importFromFile(options);
    } finally
    {
      await IOUtils.remove(tmpFile, { ignoreAbsent: true });
    }
  };
}();
