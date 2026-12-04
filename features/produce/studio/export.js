/*
	Studio export -- distributable HTML + PPTX (raster slides).
*/

Zotero.AI = Zotero.AI || {};
Zotero.AI.Studio = Zotero.AI.Studio || {};

Zotero.AI.Studio.Export = new function () {
  const STRIP_ATTRS = [
  'data-od-selection-bridge-style',
  'data-od-selection-bridge',
  'data-od-inspect-overrides',
  'data-od-snapshot-bridge',
  'data-od-export-capture-bridge'];


  const EXPORT_WIDTH = 1920;
  const EXPORT_HEIGHT = 1080;
  const CAPTURE_TIMEOUT_MS = 120000;

  let _PptxGenJS = null;

  /**
   * Copy of artifact HTML safe for opening in a normal browser.
   * Does not mutate the source library file.
   *
   * @param {String} html
   * @return {String}
   */
  this.stripForDistribution = function (html) {
    if (!html) {
      return '';
    }
    let out = String(html);
    for (let attr of STRIP_ATTRS) {
      out = stripTaggedElements(out, attr);
    }
    out = out.replace(
      /<script\b[^>]*\bdata-od-edit[\w-]*\b[^>]*>[\s\S]*?<\/script\s*>/gi,
      ''
    );
    out = out.replace(
      /<style\b[^>]*\bdata-od-edit[\w-]*\b[^>]*>[\s\S]*?<\/style\s*>/gi,
      ''
    );
    return out;
  };

  /**
   * Which cached figure PNGs an export must carry, based on what the HTML
   * actually embeds. Pure: html + catalog -> [{ path, dest }]. A missing path
   * is skipped (the render layer already strips unresolved placeholders).
   *
   * @param {String} html
   * @param {Object[]} catalog - [{ citationId, src, path }]
   * @return {Object[]}
   */
  this.figureCopyList = function (html, catalog) {
    if (!html || !catalog?.length) {
      return [];
    }
    let used = new Set();
    let re = /<img\b[^>]*\bdata-figure="([^"]+)"[^>]*>/gi;
    let m;
    while (m = re.exec(html)) {
      used.add(m[1]);
    }
    let out = [];
    for (let entry of catalog) {
      if (used.has(entry.citationId) && entry.path) {
        out.push({ path: entry.path, dest: entry.src });
      }
    }
    return out;
  };

  /**
   * @param {Object} opts
   * @param {Window} opts.window
   * @param {String} opts.artifactURL
   * @param {Boolean} opts.deck
   * @param {Function} [opts.onProgress]
   * @param {Number} [opts.width]
   * @param {Number} [opts.height]
   * @param {Number} [opts.timeoutMs]
   * @return {Promise<Object[]>}
   */
  this.captureSlides = async function ({
    window,
    artifactURL,
    deck,
    onProgress,
    width,
    height,
    timeoutMs
  }) {
    let w = width || EXPORT_WIDTH;
    let h = height || EXPORT_HEIGHT;
    let iframe = window.document.createXULElement('iframe');
    iframe.setAttribute('type', 'content');
    iframe.setAttribute('flex', '0');
    iframe.style.cssText = `position:fixed;left:-10000px;top:0;width:${w}px;height:${h}px;border:0;`;
    window.document.documentElement.appendChild(iframe);

    try {
      await loadIframeURL(iframe, artifactURL);
      let cw = iframe.contentWindow;
      if (!cw || typeof cw.__odCaptureSnapshot !== 'function') {
        throw new Error(
          'PPTX export requires capture bridges — regenerate this artifact in Studio'
        );
      }

      let id = 'export-' + Zotero.Utilities.randomString(8);
      let slides = [];
      await new Promise((resolve, reject) => {
        let settled = false;
        let timer = window.setTimeout(() => {
          cleanup();
          reject(new Error('export capture timeout'));
        }, timeoutMs || CAPTURE_TIMEOUT_MS);

        function cleanup() {
          if (settled) {
            return;
          }
          settled = true;
          window.clearTimeout(timer);
          cw.removeEventListener('message', onMsg);
        }

        function onMsg(e) {
          if (e.source !== cw || !e.data || e.data.id !== id) {
            return;
          }
          if (e.data.type === 'od:export-capture:slide') {
            slides.push(e.data);
            if (onProgress) {
              onProgress(e.data);
            }
          } else
          if (e.data.type === 'od:export-capture:done') {
            cleanup();
            resolve();
          } else
          if (e.data.type === 'od:export-capture:error') {
            cleanup();
            reject(new Error(e.data.error || 'export capture failed'));
          }
        }

        cw.addEventListener('message', onMsg);
        cw.postMessage({
          type: 'od:export-capture',
          id,
          mode: 'image',
          deck: !!deck,
          delay: 350
        }, '*');
      });

      return slides.sort((a, b) => a.index - b.index);
    } finally
    {
      iframe.remove();
    }
  };

  /**
   * @param {Object} opts
   * @param {Object} opts.session
   * @param {Window} opts.window
   * @param {String} [opts.saveAsPath] -- tests: skip FilePicker
   * @param {Boolean} [opts.skipSaveAs]
   */
  this.exportHTML = async function ({ session, window, saveAsPath, skipSaveAs }) {
    if (!session?.item) {
      throw new Error('No Studio artifact to export');
    }
    let loaded = await Zotero.AI.Studio.Store.load(session.item);
    let html = this.stripForDistribution(loaded.html);
    if (!html || !/<html[\s>]/i.test(html)) {
      throw new Error('Export HTML produced empty or invalid document');
    }

    let base = safeFileBase(session.title || session.item.getField('title') || 'studio');
    let fileName = base + '.html';
    let item = await Zotero.AI.Studio.Store.saveChildFile({
      parentItem: resolveExportParent(session),
      libraryID: session.item.libraryID,
      data: html,
      title: fileName,
      contentType: 'text/html',
      fileName,
      charset: 'utf-8'
    });

    // Carry embedded figures beside the exported file so relative figures/
    // srcs resolve in-app and offline
    let copies = this.figureCopyList(html, session?._figCtx?.assetCatalog || []);
    let itemPath = await item.getFilePathAsync();
    await copyFigures(copies, PathUtils.parent(itemPath));

    if (!skipSaveAs) {
      let saved = await offerSaveAs({
        window,
        defaultName: fileName,
        extension: 'html',
        filterLabel: 'HTML',
        saveAsPath,
        sourcePath: itemPath
      });
      if (saved) {
        await copyFigures(copies, PathUtils.parent(saved));
      }
    }

    // Mirror into the project's studio/ folder, the way notes, canvases and
    // reports already do. Without this the folder the user was promised had
    // an empty studio/ in it no matter how much design work they did -- the
    // one produced document that never reached the disk they chose.
    //
    // Best-effort: the attachment above is the deliverable, and a project
    // that has since been unmapped must not turn a successful export into a
    // failed one.
    try {
      let collection = this.projectForExport(session);
      if (collection && Zotero.Projects.isProject(collection)) {
        // A design made from one paper goes in that paper's folder;
        // one made from the project, in studio/
        let paper = resolveExportParent(session);
        await Zotero.Projects.writeArtifact(
          collection, 'studio', fileName, html,
          { item: paper?.isRegularItem?.() && paper.inCollection(collection.id) ? paper : null });
      }
    }
    catch (e) {
      Zotero.logError(e);
    }

    return { item, path: itemPath };
  };

  /**
   * Which project an exported design belongs to.
   *
   * The parent item's own collections come first: a design made from a paper
   * belongs with that paper, whatever the app happens to be showing. Only
   * when the export has no parent in a project does it fall back to the
   * project the user is working in.
   *
   * @param {Object} session
   * @return {Zotero.Collection|null}
   */
  this.projectForExport = function (session) {
    // In order of how strongly each says "this design belongs here": the
    // paper it was made from, then the artifact's own filing, then the
    // project the user happens to be working in. The middle one matters --
    // a standalone design filed straight into a project has no parent
    // paper, and without it every such export landed under whatever was
    // current instead of where the user put it.
    for (let candidate of [resolveExportParent(session), session?.item]) {
      try {
        for (let id of candidate?.getCollections?.() || []) {
          let collection = Zotero.Collections.get(id);
          if (collection && Zotero.Projects.isProject(collection)) {
            return collection;
          }
        }
      }
      catch (e) {
        Zotero.debug('Studio export: could not read collections -- ' + e);
      }
    }
    return Zotero.Projects.contextFor() || null;
  };

  /**
   * Copy a figureCopyList into <baseDir>/figures/. Best-effort per file.
   *
   * @param {Object[]} copies - [{ path, dest }] from figureCopyList
   * @param {String} baseDir
   */
  async function copyFigures(copies, baseDir) {
    if (!copies?.length || !baseDir) {
      return;
    }
    for (let c of copies) {
      let parts = String(c.dest).split(/[/\\]/).filter(Boolean);
      let dest = PathUtils.join(baseDir, ...parts);
      try {
        await IOUtils.makeDirectory(PathUtils.parent(dest), { ignoreExisting: true });
        await IOUtils.copy(c.path, dest);
      }
      catch (e) {
        Zotero.debug('Studio export: figure copy skipped ' + c.dest + ': ' + e);
      }
    }
  }

  /**
   * @param {Object} opts
   * @param {Object} opts.session
   * @param {Window} opts.window
   * @param {Function} [opts.onProgress]
   * @param {String} [opts.saveAsPath]
   * @param {Boolean} [opts.skipSaveAs]
   * @param {Function} [opts.captureSlides] -- test seam
   */
  this.exportPPTX = async function ({
    session,
    window,
    onProgress,
    saveAsPath,
    skipSaveAs,
    captureSlides
  }) {
    if (!session?.item) {
      throw new Error('No Studio artifact to export');
    }
    let capture = captureSlides || this.captureSlides.bind(this);
    let deck = Zotero.AI.Studio.Catalog.usesDeckBridge(
      session.outputKind, session.skill);
    let slides = await capture({
      window,
      artifactURL: Zotero.AI.Studio.Store.getURL(session.item),
      deck,
      onProgress
    });
    if (!slides.length) {
      throw new Error('Export captured zero slides');
    }

    let bytes = await assemblePPTX(slides, session.title || 'Studio');
    let base = safeFileBase(session.title || session.item.getField('title') || 'studio');
    let fileName = base + '.pptx';
    let item = await Zotero.AI.Studio.Store.saveChildFile({
      parentItem: resolveExportParent(session),
      libraryID: session.item.libraryID,
      data: bytes,
      title: fileName,
      contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      fileName
    });

    if (!skipSaveAs) {
      await offerSaveAs({
        window,
        defaultName: fileName,
        extension: 'pptx',
        filterLabel: 'PowerPoint',
        saveAsPath,
        sourcePath: await item.getFilePathAsync()
      });
    }
    return { item, path: await item.getFilePathAsync() };
  };

  /**
   * Zotero forbids attachment-under-attachment. Prefer the session's regular
   * parent item, else the artifact's parent, else top-level in the library.
   */
  function resolveExportParent(session) {
    if (session.parentItemID) {
      let parent = Zotero.Items.get(session.parentItemID);
      if (parent && parent.isRegularItem()) {
        return parent;
      }
    }
    let artifact = session.item;
    if (artifact.parentItemID) {
      let parent = Zotero.Items.get(artifact.parentItemID);
      if (parent && parent.isRegularItem()) {
        return parent;
      }
    }
    return null;
  }

  function stripTaggedElements(html, attr) {
    let esc = attr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let scriptRe = new RegExp(
      `<script\\b[^>]*\\b${esc}\\b[^>]*>[\\s\\S]*?<\\/script\\s*>`,
      'gi'
    );
    let styleRe = new RegExp(
      `<style\\b[^>]*\\b${esc}\\b[^>]*>[\\s\\S]*?<\\/style\\s*>`,
      'gi'
    );
    return html.replace(scriptRe, '').replace(styleRe, '');
  }

  function loadIframeURL(iframe, url) {
    let win = iframe.ownerGlobal;
    return new Promise((resolve, reject) => {
      let done = false;
      let timer = win.setTimeout(
        () => finish(new Error('export iframe load timeout')),
        30000
      );
      function finish(err) {
        if (done) {
          return;
        }
        done = true;
        win.clearTimeout(timer);
        iframe.removeEventListener('load', onLoad, true);
        if (err) {
          reject(err);
        } else
        {
          resolve();
        }
      }
      function onLoad() {
        let href = '';
        try {
          href = iframe.contentWindow?.location?.href || '';
        }
        catch (e) {
          finish(e);
          return;
        }
        if (!href || href === 'about:blank') {
          return;
        }
        finish();
      }
      iframe.addEventListener('load', onLoad, true);
      iframe.setAttribute('src', 'about:blank');
      iframe.setAttribute('src', url);
    });
  }

  function getPptxGenJS() {
    if (_PptxGenJS) {
      return _PptxGenJS;
    }
    // pptxgen.bundle.js polyfills Object.prototype; load into an isolated
    // sandbox so chrome globals are not redefined. JSZip needs real timers
    // and typed-array constructors from the host.
    let host = Services.wm.getMostRecentWindow(null) ||
    Cu.getGlobalForObject(Zotero);
    let sandbox = Cu.Sandbox(
      Services.scriptSecurityManager.getSystemPrincipal(),
      {
        wantGlobalProperties: [
        'XMLHttpRequest',
        'TextEncoder',
        'TextDecoder',
        'atob',
        'btoa',
        'crypto',
        'fetch'],

        sandboxName: 'Zotero.AI.Studio.PptxGenJS'
      }
    );
    sandbox.console = {
      log: (...a) => Zotero.debug(a.join(' ')),
      warn: (...a) => Zotero.debug(a.join(' ')),
      error: (...a) => Zotero.logError(a.join(' ')),
      info: (...a) => Zotero.debug(a.join(' '))
    };
    sandbox.setTimeout = host.setTimeout.bind(host);
    sandbox.clearTimeout = host.clearTimeout.bind(host);
    sandbox.setInterval = host.setInterval.bind(host);
    sandbox.clearInterval = host.clearInterval.bind(host);
    sandbox.Promise = Promise;
    // Do not inject host Uint8Array/ArrayBuffer -- the bundle extends their
    // prototypes and Firefox chrome typed arrays are non-extensible.
    Services.scriptloader.loadSubScript('resource://zotero/pptxgenjs.js', sandbox);
    _PptxGenJS = sandbox.PptxGenJS ||
    sandbox.module && sandbox.module.exports ||
    null;
    if (!_PptxGenJS) {
      throw new Error('PptxGenJS failed to load from resource://zotero/pptxgenjs.js');
    }
    return _PptxGenJS;
  }

  async function assemblePPTX(slides, title) {
    let PptxGenJS = getPptxGenJS();
    let pptx = new PptxGenJS();
    pptx.author = 'Ahafrog Studio';
    pptx.title = title || 'Studio';
    pptx.defineLayout({ name: 'STUDIO_EXPORT', width: 13.333, height: 7.5 });
    pptx.layout = 'STUDIO_EXPORT';

    for (let slide of slides) {
      let s = pptx.addSlide();
      s.addImage({
        data: slide.dataUrl,
        x: 0,
        y: 0,
        w: '100%',
        h: '100%'
      });
      if (slide.notes) {
        s.addNotes(String(slide.notes));
      }
    }

    let out = await pptx.write({ outputType: 'arraybuffer' });
    return new Uint8Array(out);
  }

  function safeFileBase(title) {
    return String(title || 'studio').
    replace(/[\\/:*?"<>|]+/g, '-').
    replace(/\s+/g, ' ').
    trim().
    slice(0, 80) || 'studio';
  }

  async function offerSaveAs({
    window,
    defaultName,
    extension,
    filterLabel,
    saveAsPath,
    sourcePath
  }) {
    if (saveAsPath) {
      await IOUtils.copy(sourcePath, saveAsPath);
      return saveAsPath;
    }
    let { FilePicker } = ChromeUtils.importESModule(
      'chrome://zotero/content/modules/filePicker.mjs'
    );
    let fp = new FilePicker();
    fp.init(window, defaultName, fp.modeSave);
    fp.defaultString = defaultName;
    fp.defaultExtension = extension;
    fp.appendFilter(filterLabel, '*.' + extension);
    fp.appendFilters(fp.filterAll);
    let rv = await fp.show();
    if (rv != fp.returnOK && rv != fp.returnReplace) {
      return null;
    }
    await IOUtils.copy(sourcePath, fp.file);
    return fp.file;
  }

  // -- Editable slides --
  //
  // The PPTX above is a picture per slide: nothing in it can be edited. This
  // reads the rendered page instead, box by box, into the plain deck the
  // office slides editor builds from (office/src/convert/deck.ts): text as
  // text, run by run, with its size, weight, colour, font and alignment;
  // backgrounds and borders as shapes; and as pictures only what has no
  // editable form -- photos and figures, SVG and canvas charts, equations,
  // gradients. The deck opens in the project's slides editor as a .pptx,
  // so it can be edited there or in PowerPoint.

  const HTML_NS = 'http://www.w3.org/1999/xhtml';
  const PAGE_WIDTH = 960;
  // Kept whole, as a picture: what it shows is not text and boxes
  const PICTURE_TAGS = new Set(['IMG', 'SVG', 'CANVAS', 'VIDEO', 'IFRAME', 'OBJECT', 'EMBED', 'MATH']);
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'HEAD', 'META', 'LINK', 'TITLE']);
  const GENERIC_FONTS = new Set(('serif sans-serif monospace cursive fantasy system-ui ui-sans-serif ' +
  'ui-serif ui-monospace -apple-system blinkmacsystemfont emoji math').split(' '));

  function parseColor(value) {
    let m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)/.exec(String(value || ''));
    if (!m) {
      return null;
    }
    let a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { r: +m[1], g: +m[2], b: +m[3], a };
  }

  // A colour as it looks over the page: a translucent tint becomes the
  // solid colour it shows as, which is what a slide can hold
  function solid(c, over) {
    let base = over || { r: 255, g: 255, b: 255 };
    let mix = (x, y) => Math.round(x * c.a + y * (1 - c.a));
    return '#' + [mix(c.r, base.r), mix(c.g, base.g), mix(c.b, base.b)].
    map((n) => n.toString(16).padStart(2, '0')).join('');
  }

  function fontName(family) {
    for (let raw of String(family || '').split(',')) {
      let name = raw.trim().replace(/^["']|["']$/g, '');
      if (name && !GENERIC_FONTS.has(name.toLowerCase())) {
        return name;
      }
    }
    return undefined;
  }

  function transformText(text, mode) {
    if (mode == 'uppercase') {
      return text.toUpperCase();
    }
    if (mode == 'lowercase') {
      return text.toLowerCase();
    }
    if (mode == 'capitalize') {
      return text.replace(/(^|\s)(\S)/g, (m, s, c) => s + c.toUpperCase());
    }
    return text;
  }

  function pseudoText(cw, el, which) {
    let content = cw.getComputedStyle(el, which)?.content || '';
    let m = /^"((?:[^"\\]|\\.)*)"$/.exec(content);
    return m ? m[1].replace(/\\(.)/g, '$1') : '';
  }

  /**
   * One rendered page (what the window shows) as a deck page.
   *
   * @param {Window} host - a chrome window, for the canvas pictures are cut with
   * @param {Window} cw - the page's window
   * @param {Object} view - { width, height }: the part of the page that is the slide
   * @return {Promise<Object>} { background, elements }
   */
  this.readPage = async function (host, cw, view) {
    let doc = cw.document;
    let s = PAGE_WIDTH / view.width;
    let elements = [];
    let rootStyle = cw.getComputedStyle(doc.body);
    let pageColor = parseColor(rootStyle.backgroundColor);
    if (!pageColor || pageColor.a < 0.05) {
      pageColor = parseColor(cw.getComputedStyle(doc.documentElement).backgroundColor);
    }
    let ground = pageColor && pageColor.a >= 0.05 ? pageColor : { r: 255, g: 255, b: 255, a: 1 };
    let background = solid(ground);
    let toBox = (r) => ({
      left: r.left * s, top: r.top * s, width: r.width * s, height: r.height * s
    });
    let inView = (r) => r.width > 0.5 && r.height > 0.5 &&
    r.right > 0 && r.bottom > 0 && r.left < view.width && r.top < view.height;

    // Pictures are cut from the rendered page at twice its size
    let cut = (r, prepare) => {
      let k = 2;
      let canvas = host.document.createElementNS(HTML_NS, 'canvas');
      canvas.width = Math.max(1, Math.ceil(r.width * k));
      canvas.height = Math.max(1, Math.ceil(r.height * k));
      let ctx = canvas.getContext('2d');
      ctx.scale(k, k);
      let restore = prepare ? prepare() : null;
      try {
        ctx.drawWindow(cw, r.left + cw.scrollX, r.top + cw.scrollY, r.width, r.height, 'rgba(0,0,0,0)');
      } finally
      {
        restore?.();
      }
      return canvas.toDataURL('image/png');
    };
    let imageOf = (img, r, cs) => {
      // The image itself, not the page under it: a caption laid over a
      // photo stays text
      try {
        if (!img.complete || !img.naturalWidth) {
          return cut(r);
        }
        let k = 2;
        let canvas = host.document.createElementNS(HTML_NS, 'canvas');
        canvas.width = Math.max(1, Math.ceil(r.width * k));
        canvas.height = Math.max(1, Math.ceil(r.height * k));
        let ctx = canvas.getContext('2d');
        let nw = img.naturalWidth;
        let nh = img.naturalHeight;
        let fit = cs.objectFit;
        let sx = 0;
        let sy = 0;
        let sw = nw;
        let sh = nh;
        let dx = 0;
        let dy = 0;
        let dw = canvas.width;
        let dh = canvas.height;
        if (fit == 'cover') {
          let f = Math.max(dw / nw, dh / nh);
          sw = dw / f;
          sh = dh / f;
          sx = (nw - sw) / 2;
          sy = (nh - sh) / 2;
        } else
        if (fit == 'contain' || fit == 'scale-down') {
          let f = Math.min(dw / nw, dh / nh);
          dw = nw * f;
          dh = nh * f;
          dx = (canvas.width - dw) / 2;
          dy = (canvas.height - dh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
        return canvas.toDataURL('image/png');
      }
      catch (e) {
        Zotero.debug('Studio: image cut from the page instead -- ' + e);
        return cut(r);
      }
    };

    // The look of a run: the style of the element holding the text
    let runStyle = (cs) => {
      let color = parseColor(cs.color) || { r: 30, g: 36, b: 48, a: 1 };
      let deco = cs.textDecorationLine || '';
      return {
        fs: Math.round(parseFloat(cs.fontSize) * s * 0.75 * 2) / 2,
        bold: parseInt(cs.fontWeight) >= 600,
        italic: cs.fontStyle == 'italic' || cs.fontStyle.startsWith('oblique'),
        underline: deco.includes('underline') || undefined,
        strike: deco.includes('line-through') || undefined,
        color: solid(color, ground),
        font: fontName(cs.fontFamily)
      };
    };

    /**
     * A block's own text: its text nodes and those of its inline
     * descendants, in paragraphs at <br>. Block descendants are read on
     * their own.
     */
    let readText = (el, cs) => {
      let paragraphs = [];
      let runs = [];
      let rects = [];
      let preserve = /^pre/.test(cs.whiteSpace);
      let push = (text, style) => {
        if (!text) {
          return;
        }
        let last = runs[runs.length - 1];
        if (last && JSON.stringify({ ...last, text: '' }) == JSON.stringify({ ...style, text: '' })) {
          last.text += text;
        } else
        {
          runs.push({ ...style, text });
        }
      };
      let brk = () => {
        paragraphs.push(runs);
        runs = [];
      };
      let walk = (node, ncs) => {
        let before = pseudoText(cw, node, '::before');
        if (before) {
          push(transformText(before, ncs.textTransform), runStyle(cw.getComputedStyle(node, '::before')));
        }
        for (let child of node.childNodes) {
          if (child.nodeType == 3) {
            let raw = child.textContent;
            let text = preserve ? raw : raw.replace(/\s+/g, ' ');
            if (!text.trim() && !preserve) {
              if (runs.length && text) {
                push(' ', runStyle(ncs));
              }
              continue;
            }
            let range = doc.createRange();
            range.selectNodeContents(child);
            for (let r of range.getClientRects()) {
              if (inView(r)) {
                rects.push(r);
              }
            }
            if (preserve) {
              let lines = transformText(text, ncs.textTransform).split('\n');
              lines.forEach((line, i) => {
                if (i) {
                  brk();
                }
                push(line, runStyle(ncs));
              });
            } else
            {
              push(transformText(text, ncs.textTransform), runStyle(ncs));
            }
          } else
          if (child.nodeType == 1) {
            if (child.tagName == 'BR') {
              brk();
              continue;
            }
            if (SKIP_TAGS.has(child.tagName.toUpperCase())) {
              continue;
            }
            let ccs = cw.getComputedStyle(child);
            if (ccs.display == 'inline' && !PICTURE_TAGS.has(child.tagName.toUpperCase()) &&
            !child.classList?.contains('katex') && ccs.visibility != 'hidden') {
              walk(child, ccs);
            }
          }
        }
        let after = pseudoText(cw, node, '::after');
        if (after) {
          push(transformText(after, ncs.textTransform), runStyle(cw.getComputedStyle(node, '::after')));
        }
      };
      walk(el, cs);
      brk();
      // Trim each paragraph's ends; drop empty ones at the ends
      for (let p of paragraphs) {
        if (p.length && !preserve) {
          p[0].text = p[0].text.replace(/^\s+/, '');
          p[p.length - 1].text = p[p.length - 1].text.replace(/\s+$/, '');
        }
      }
      while (paragraphs.length && !paragraphs[0].some((r) => r.text)) {
        paragraphs.shift();
      }
      while (paragraphs.length && !paragraphs[paragraphs.length - 1].some((r) => r.text)) {
        paragraphs.pop();
      }
      if (!paragraphs.length || !rects.length) {
        return null;
      }
      let align = { left: 'left', start: 'left', center: 'center', right: 'right', end: 'right', justify: 'justify' }[cs.textAlign] || 'left';
      let fsPx = parseFloat(cs.fontSize);
      let lh = parseFloat(cs.lineHeight);
      // PowerPoint's single spacing is about 1.2 times the font size
      let lineSpacing = lh > 0 && fsPx > 0 ? Math.min(3, Math.max(0.8, lh / fsPx / 1.2)) : undefined;
      if (cs.display == 'list-item' && cs.listStyleType != 'none' && paragraphs[0].length) {
        let marker = /decimal/.test(cs.listStyleType) ?
        Array.from(el.parentNode?.children || []).filter((c) => c.tagName == el.tagName).indexOf(el) + 1 + '. ' :
        '• ';
        paragraphs[0].unshift({ ...paragraphs[0][0], text: marker, bold: false, underline: undefined });
      }
      // The box the text takes, a little wider: the slide's font may
      // set it a touch wider than the page's, and a box that wraps one
      // word onto a new line reads as broken
      let left = Math.min(...rects.map((r) => r.left));
      let top = Math.min(...rects.map((r) => r.top));
      let right = Math.max(...rects.map((r) => r.right));
      let bottom = Math.max(...rects.map((r) => r.bottom));
      let width = right - left;
      let oneLine = bottom - top < (lh > 0 ? lh : fsPx * 1.2) * 1.5;
      let extra = Math.max(4, width * (oneLine ? 0.12 : 0.05));
      let content = el.getBoundingClientRect();
      if (!oneLine) {
        // Wrapped text keeps its column: the width it wraps in
        let padL = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
        let padR = parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth);
        left = Math.min(left, content.left + padL);
        right = Math.max(right, content.right - padR);
        width = right - left;
      }
      if (align == 'center') {
        left -= extra / 2;
      } else
      if (align == 'right') {
        left -= extra;
      }
      return {
        kind: 'text',
        box: toBox({ left, top, width: width + extra, height: bottom - top + fsPx * 0.2 }),
        paragraphs: paragraphs.map((runs) => ({ align, lineSpacing, runs }))
      };
    };

    let visit = (el, inheritedOpacity) => {
      let tag = el.tagName.toUpperCase();
      if (SKIP_TAGS.has(tag) || el.id == 'speaker-notes') {
        return;
      }
      let cs = cw.getComputedStyle(el);
      if (!cs || cs.display == 'none') {
        return;
      }
      let opacity = inheritedOpacity * (parseFloat(cs.opacity) || 0);
      if (opacity < 0.05) {
        return;
      }
      let r = el.getBoundingClientRect();
      let visible = cs.visibility != 'hidden' && inView(r);
      if (visible && (PICTURE_TAGS.has(tag) || el.classList?.contains('katex') || el.classList?.contains('MathJax'))) {
        let data = tag == 'IMG' ? imageOf(el, r, cs) : cut(r);
        elements.push({ kind: 'image', box: toBox(r), data, role: 'picture' });
        return;
      }
      if (visible) {
        let bgImage = cs.backgroundImage && cs.backgroundImage != 'none';
        if (bgImage) {
          // Its own picture, cut without what is drawn on top of it
          el.setAttribute('data-af-cut', '');
          let sheet = doc.createElementNS(HTML_NS, 'style');
          sheet.textContent = '[data-af-cut] * { visibility: hidden !important; }' +
          '[data-af-cut] { color: transparent !important; text-shadow: none !important; }';
          let data = cut(r, () => {
            (doc.head || doc.documentElement).append(sheet);
            return () => sheet.remove();
          });
          el.removeAttribute('data-af-cut');
          elements.push({ kind: 'image', box: toBox(r), data, role: 'background' });
        }
        let fill = parseColor(cs.backgroundColor);
        let sides = ['Top', 'Right', 'Bottom', 'Left'].map((side) => {
          let w = cs[`border${side}Style`] == 'none' || cs[`border${side}Style`] == 'hidden' ? 0 : parseFloat(cs[`border${side}Width`]);
          let c = parseColor(cs[`border${side}Color`]);
          return { side, w, c: c && c.a > 0.05 ? c : null };
        }).filter((b) => b.w > 0 && b.c);
        let even = sides.length == 4 && sides.every((b) => b.w == sides[0].w && solid(b.c, ground) == solid(sides[0].c, ground));
        let hasFill = !bgImage && fill && fill.a * opacity >= 0.05;
        if (hasFill || even) {
          let radius = parseFloat(cs.borderTopLeftRadius) || 0;
          let round = radius >= Math.min(r.width, r.height) / 2 - 0.5 && Math.abs(r.width - r.height) < 2;
          elements.push({
            kind: 'shape',
            box: toBox(r),
            shape: round ? 'ellipse' : radius > 0 ? 'roundRect' : 'rect',
            fill: hasFill ? solid({ ...fill, a: fill.a * opacity }, ground) : 'transparent',
            radius: !round && radius > 0 ? radius * s : undefined,
            outline: even ? { color: solid(sides[0].c, ground), weight: Math.max(0.5, sides[0].w * s) } : undefined
          });
        }
        if (!even) {
          // An accent on one side: a bar of its colour
          for (let b of sides) {
            let w = b.w;
            let bars = {
              Top: { left: r.left, top: r.top, width: r.width, height: w },
              Bottom: { left: r.left, top: r.bottom - w, width: r.width, height: w },
              Left: { left: r.left, top: r.top, width: w, height: r.height },
              Right: { left: r.right - w, top: r.top, width: w, height: r.height }
            };
            let bar = bars[b.side];
            elements.push({ kind: 'shape', box: toBox(bar), fill: solid(b.c, ground) });
          }
        }
      }
      if (cs.display != 'inline' && cs.visibility != 'hidden') {
        let text = readText(el, cs);
        if (text) {
          elements.push(text);
        }
      }
      for (let child of el.children) {
        let ccs = cw.getComputedStyle(child);
        // Inline children were read with their block's text
        if (ccs && ccs.display == 'inline' && !PICTURE_TAGS.has(child.tagName.toUpperCase()) &&
        !child.classList?.contains('katex')) {
          visitInline(child, opacity);
          continue;
        }
        visit(child, opacity);
      }
    };
    // Inside inline elements only pictures and blocks need a box of their own
    let visitInline = (el, opacity) => {
      for (let child of el.children) {
        let ccs = cw.getComputedStyle(child);
        if (ccs && ccs.display == 'inline' && !PICTURE_TAGS.has(child.tagName.toUpperCase()) &&
        !child.classList?.contains('katex')) {
          visitInline(child, opacity);
        } else
        {
          visit(child, opacity);
        }
      }
    };
    visit(doc.body, 1);
    return { background, elements };
  };

  function speakerNotes(doc) {
    let el = doc.getElementById('speaker-notes');
    if (!el) {
      return null;
    }
    let text = el.textContent || '';
    try {
      let list = JSON.parse(text);
      if (Array.isArray(list)) {
        return list.map((n) => String(n || ''));
      }
    }
    catch (e) {
      Zotero.debug('Studio: speaker notes are plain text -- ' + e, 5);
    }
    return [text.replace(/\s+/g, ' ').trim()];
  }

  async function settle(cw, delay) {
    try {
      await cw.document.fonts?.ready;
    }
    catch (e) {
      Zotero.debug('Studio: fonts did not settle -- ' + e, 5);
    }
    let images = Array.from(cw.document.images || []).filter((img) => !img.complete);
    await Promise.all(images.map((img) => new Promise((resolve) => {
      img.addEventListener('load', resolve, { once: true });
      img.addEventListener('error', resolve, { once: true });
      cw.setTimeout(resolve, 3000);
    })));
    await Zotero.Promise.delay(delay);
  }

  /**
   * A design page as a deck: each slide of a deck, or the whole page as
   * one slide of its own proportions (a poster stays a poster).
   *
   * @param {Object} opts
   * @param {Window} opts.window
   * @param {String} opts.artifactURL
   * @param {String} [opts.title]
   * @param {Function} [opts.onProgress] - ({ index, total })
   * @return {Promise<Object>} the deck (office/src/convert/deck.ts)
   */
  this.captureEditable = async function ({ window, artifactURL, title, onProgress, width, height }) {
    let w = width || EXPORT_WIDTH;
    let h = height || EXPORT_HEIGHT;
    let iframe = window.document.createXULElement('iframe');
    iframe.setAttribute('type', 'content');
    iframe.style.cssText = `position:fixed;left:-10000px;top:0;width:${w}px;height:${h}px;border:0;`;
    window.document.documentElement.appendChild(iframe);
    try {
      await loadIframeURL(iframe, artifactURL);
      let cw = iframe.contentWindow;
      await settle(cw, 350);
      let state = () => {
        try {
          return cw.wrappedJSObject.__odDeckSlideState?.() || null;
        }
        catch (e) {
          Zotero.debug('Studio: no deck state -- ' + e, 5);
          return null;
        }
      };
      let notes = speakerNotes(cw.document) || [];
      let first = state();
      let pages = [];
      if (first && first.count > 1) {
        for (let i = 0; i < first.count; i++) {
          cw.postMessage({ type: 'od:slide', action: 'go', index: i }, '*');
          for (let tries = 0; tries < 30 && state()?.active !== i; tries++) {
            await Zotero.Promise.delay(80);
          }
          await settle(cw, 350);
          let page = await this.readPage(window, cw, { width: w, height: h });
          page.notes = notes[i] || '';
          pages.push(page);
          onProgress?.({ index: i, total: first.count });
        }
        return { title, pageSize: { width: PAGE_WIDTH, height: Math.round(PAGE_WIDTH * h / w) }, pages };
      }
      // One page: as tall as it is
      let full = Math.max(h, Math.ceil(cw.document.documentElement.scrollHeight));
      if (full > h) {
        iframe.style.height = full + 'px';
        await settle(cw, 200);
      }
      let page = await this.readPage(window, cw, { width: w, height: full });
      page.notes = notes[0] || '';
      onProgress?.({ index: 0, total: 1 });
      return { title, pageSize: { width: PAGE_WIDTH, height: Math.round(PAGE_WIDTH * full / w) }, pages: [page] };
    } finally
    {
      iframe.remove();
    }
  };

  /**
   * The design as an editable deck in its project's slides editor (a .pptx
   * in the project's office folder).
   *
   * @return {Promise<Object>} { instance, path }
   */
  this.exportEditable = async function ({ session, window, onProgress }) {
    if (!session?.item) {
      throw new Error('No Studio artifact to export');
    }
    let collection = this.projectForExport(session);
    if (!collection) {
      let e = new Error('no project');
      e.userMessage = Zotero.ftl?.formatValueSync('studio-edit-slides-no-project') || e.message;
      throw e;
    }
    let title = String(session.title || session.item.getField('title') || 'Studio').trim();
    let deck = await this.captureEditable({
      window,
      artifactURL: Zotero.AI.Studio.Store.getURL(session.item),
      title,
      onProgress
    });
    let path = await Zotero.Office._freePath(collection, title, '.pptx');
    await IOUtils.writeUTF8(path, '');
    let instance = await Zotero.Office.open({
      file: path,
      collection,
      window,
      importData: { format: 'deck', bytes: new TextEncoder().encode(JSON.stringify(deck)) }
    });
    return { instance, path };
  };
}();
