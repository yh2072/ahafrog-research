/*
	Studio content catalog -- skills, design systems, HTML frameworks,
	craft rules, prompt-templates.
*/

Zotero.AI = Zotero.AI || {};
Zotero.AI.Studio = Zotero.AI.Studio || {};

Zotero.AI.Studio.Catalog = new function () {
  const ASSETS = 'chrome://zotero/content/studio/assets/';
  const MANIFEST_URL = ASSETS + 'manifest.json';
  const DS_BASE = ASSETS + 'design-systems/';
  const TEMPLATES_BASE = ASSETS + 'templates/';
  const CRAFT_BASE = ASSETS + 'craft/';
  const PROMPTS_BASE = ASSETS + 'prompt-templates/';

  let _manifest = null;

  async function loadManifest() {
    if (_manifest) {
      return _manifest;
    }
    let json = await Zotero.File.getResourceAsync(MANIFEST_URL);
    _manifest = JSON.parse(json);
    return _manifest;
  }

  this._reset = function () {
    _manifest = null;
  };

  this.listModes = async function () {
    let m = await loadManifest();
    return (m.modes || []).slice();
  };

  this.listSkills = async function ({ mode } = {}) {
    let m = await loadManifest();
    let skills = (m.skills || []).slice();
    if (mode) {
      skills = skills.filter((s) => s.mode === mode);
    }
    return skills;
  };

  this.listDesignSystems = async function () {
    let m = await loadManifest();
    return (m.designSystems || []).slice();
  };

  this.listTemplates = async function ({ mode } = {}) {
    let m = await loadManifest();
    let templates = (m.templates || []).filter((t) => t.kind === 'html');
    if (mode) {
      templates = templates.filter((t) => !t.modes || t.modes.includes(mode));
    }
    return templates;
  };

  this.listCraft = async function () {
    let m = await loadManifest();
    return (m.craft || []).slice();
  };

  this.craftCoreIds = async function () {
    let m = await loadManifest();
    return (m.craftCore || []).slice();
  };

  this.listPromptTemplates = async function ({ kind } = {}) {
    let m = await loadManifest();
    let list = (m.promptTemplates || []).slice();
    if (kind) {
      list = list.filter((p) => p.kind === kind);
    }
    return list;
  };

  this.getSkill = async function (id) {
    let skills = await this.listSkills();
    return skills.find((s) => s.id === id) || null;
  };

  /**
   * Human label for a catalog entry. Manifest fields are sometimes objects
   * (empty `{}`) rather than strings -- never stringify those into the UI.
   *
   * @param {Object} entry
   * @return {String}
   */
  this.labelFor = function (entry) {
    if (!entry) {
      return '';
    }
    for (let key of ['enName', 'name', 'zhName', 'title']) {
      let v = entry[key];
      if (typeof v === 'string' && v.trim()) {
        return v.trim();
      }
    }
    return entry.id ? String(entry.id) : '';
  };

  this.readSkill = function (id) {
    return Zotero.AI.Studio.Generate.readSkill(id);
  };

  this.readDesignSystem = async function (id) {
    if (!id || !/^[a-z0-9][a-z0-9_-]*$/i.test(id)) {
      throw new Error(`Invalid design system id: ${id}`);
    }
    try {
      return await Zotero.File.getResourceAsync(DS_BASE + id + '/DESIGN.md');
    }
    catch (e) {
      Zotero.debug('Studio Catalog: no DESIGN.md for ' + id);
      return '';
    }
  };

  this.readTemplate = async function (id) {
    if (!id || !/^[a-z0-9][a-z0-9_-]*$/i.test(id)) {
      throw new Error(`Invalid template id: ${id}`);
    }
    let m = await loadManifest();
    let entry = (m.templates || []).find((t) => t.id === id);
    if (!entry || entry.kind !== 'html') {
      throw new Error(`Unknown HTML template: ${id}`);
    }
    return Zotero.File.getResourceAsync(TEMPLATES_BASE + entry.path);
  };

  this.readCraft = async function (id) {
    if (!id || !/^[a-z0-9][a-z0-9_-]*$/i.test(id)) {
      throw new Error(`Invalid craft id: ${id}`);
    }
    return Zotero.File.getResourceAsync(CRAFT_BASE + id + '.md');
  };

  /**
   * @param {String[]} ids
   * @return {Promise<String>} concatenated craft bodies
   */
  this.readCraftBundle = async function (ids) {
    let parts = [];
    for (let id of ids || []) {
      try {
        parts.push(await this.readCraft(id));
      }
      catch (e) {
        Zotero.debug('Studio Catalog: missing craft ' + id);
      }
    }
    return parts.join('\n\n');
  };

  /**
   * @return {Promise<String>} the template's `prompt` field (not raw JSON)
   */
  this.readPromptTemplate = async function (id) {
    if (!id || !/^[a-z0-9][a-z0-9_-]*$/i.test(id)) {
      throw new Error(`Invalid prompt template id: ${id}`);
    }
    let m = await loadManifest();
    let entry = (m.promptTemplates || []).find((p) => p.id === id);
    if (!entry) {
      throw new Error(`Unknown prompt template: ${id}`);
    }
    let raw = await Zotero.File.getResourceAsync(PROMPTS_BASE + entry.path);
    let data = JSON.parse(raw);
    if (!data.prompt) {
      throw new Error(`Prompt template missing prompt field: ${id}`);
    }
    return String(data.prompt);
  };

  /**
   * Resolve craft pack preset to ordered craft ids.
   * @param {'none'|'core'|'all'|String[]} pack
   */
  this.resolveCraftIds = async function (pack) {
    if (!pack || pack === 'none') {
      return [];
    }
    if (Array.isArray(pack)) {
      return pack.slice();
    }
    if (pack === 'core') {
      return this.craftCoreIds();
    }
    if (pack === 'all') {
      return (await this.listCraft()).map((c) => c.id);
    }
    throw new Error(`Unknown craft pack: ${pack}`);
  };

  this.defaultTemplateId = function (outputKind) {
    if (outputKind === 'deck') {
      return 'deck-framework';
    }
    return null;
  };

  this.usesDeckBridge = function (outputKind, skillId) {
    if (outputKind === 'deck') {
      return true;
    }
    return !!(skillId && /deck|slides|pptx/i.test(skillId));
  };

  /** image/video kinds get the prompt-template picker */
  this.usesPromptTemplates = function (outputKind) {
    return outputKind === 'image' || outputKind === 'video';
  };
}();
