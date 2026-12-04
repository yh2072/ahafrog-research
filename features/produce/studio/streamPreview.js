/*
	Skeleton HTML + slide-boundary merge for Studio live preview.
	Host keeps a legal attachment document at all times; incomplete
	model tokens never go into the iframe.
*/

Zotero.AI = Zotero.AI || {};
Zotero.AI.Studio = Zotero.AI.Studio || {};

Zotero.AI.Studio.StreamPreview = new function () {
  const RELOAD_THROTTLE_MS = 400;
  const SLIDE_RE = /<section\b[^>]*\bclass\s*=\s*["'][^"']*\bslide\b[^"']*["'][^>]*>[\s\S]*?<\/section>/gi;

  /**
   * Build a previewable stub. Prefer the HTML framework body; otherwise a
   * minimal document. Empty slides get a generating placeholder.
   */
  this.buildSkeleton = function ({ frameworkBody, title, outputKind }) {
    let html = frameworkBody && String(frameworkBody).trim() ?
    String(frameworkBody).trim() :
    minimalStub(title, outputKind);
    html = ensureTitle(html, title);
    return fillEmptySlides(html);
  };

  /**
   * Extract outerHTML of every complete <section class="…slide…"> in buffer.
   */
  this.extractCompleteSlides = function (buffer) {
    if (!buffer) {
      return [];
    }
    let slides = [];
    let re = new RegExp(SLIDE_RE.source, 'gi');
    let m;
    while ((m = re.exec(buffer)) !== null) {
      slides.push(m[0]);
    }
    return slides;
  };

  /**
   * Replace #deck-stage (or body) slides with the given complete sections.
   * First slide gets class active; others lose active.
   */
  this.mergeSlides = function (skeletonHtml, slides) {
    if (!slides.length) {
      return skeletonHtml;
    }
    let normalized = slides.map((s, i) => setSlideActive(s, i === 0));
    let joined = normalized.join('\n\n');
    let stageRe = /(<div\b[^>]*(?:id\s*=\s*["']deck-stage["']|class\s*=\s*["'][^"']*\bdeck-stage\b[^"']*["'])[^>]*>)([\s\S]*?)(<\/div>\s*(?:<!--[\s\S]*?-->\s*)*(?:<nav\b|<div\b[^>]*class\s*=\s*["'][^"']*\bdeck-hint))/i;
    if (stageRe.test(skeletonHtml)) {
      return skeletonHtml.replace(
        stageRe,
        (_, open, _inner, close) => open + '\n' + joined + '\n  ' + close
      );
    }
    // Fallback: replace the first slide cluster with the joined set
    if (/<section\b[^>]*\bslide\b/i.test(skeletonHtml)) {
      let once = true;
      return skeletonHtml.replace(SLIDE_RE, () => {
        if (!once) {
          return '';
        }
        once = false;
        return joined;
      });
    }
    return skeletonHtml.replace(
      /<\/body>/i,
      joined + '\n</body>'
    );
  };

  /**
   * Stateful helper: accumulate tokens, merge when slide count grows,
   * throttle reload callbacks.
   */
  this.createSession = function ({ skeletonHtml, onUpdate, throttleMs }) {
    let buffer = '';
    let appliedCount = 0;
    let currentHtml = skeletonHtml;
    let lastFlush = 0;
    let pending = null;
    let chain = Promise.resolve();
    let ms = throttleMs == null ? RELOAD_THROTTLE_MS : throttleMs;

    function enqueue(html, meta) {
      chain = chain.then(() => onUpdate(html, meta)).catch((e) => Zotero.logError(e));
      return chain;
    }

    return {
      onToken(delta) {
        buffer += delta || '';
        let slides = Zotero.AI.Studio.StreamPreview.extractCompleteSlides(buffer);
        if (slides.length <= appliedCount) {
          return;
        }
        appliedCount = slides.length;
        currentHtml = Zotero.AI.Studio.StreamPreview.mergeSlides(
          skeletonHtml, slides);
        let meta = { partial: true, slideCount: appliedCount, slides };
        let now = Date.now();
        if (now - lastFlush < ms) {
          pending = { html: currentHtml, meta };
          return;
        }
        lastFlush = now;
        pending = null;
        enqueue(currentHtml, meta);
      },
      async flush() {
        if (pending) {
          let { html, meta } = pending;
          pending = null;
          lastFlush = Date.now();
          await enqueue(html, meta);
        }
        await chain;
      },
      getBuffer() {
        return buffer;
      },
      getCurrentHtml() {
        return currentHtml;
      }
    };
  };

  this.gallerySnippet = function (html) {
    if (!html) {
      return '';
    }
    let m = html.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i) ||
    html.match(/data-screen-label\s*=\s*["']([^"']+)["']/i);
    if (!m) {
      return '';
    }
    return String(m[1]).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().
    slice(0, 80);
  };

  function minimalStub(title, outputKind) {
    let t = escapeHtml(title || 'Studio artifact');
    let kind = escapeHtml(outputKind || 'artifact');
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>${t}</title>
<style>
html,body{margin:0;height:100%;background:#fffdf8;color:#414b36;
font:16px/1.5 system-ui,sans-serif}
.studio-skeleton{display:flex;align-items:center;justify-content:center;
height:100%;padding:24px;text-align:center}
.studio-skeleton p{opacity:.7}
</style>
</head>
<body>
<main class="studio-skeleton" data-od-id="studio-root">
<p data-od-id="studio-placeholder">Generating ${kind}…</p>
</main>
</body>
</html>`;
  }

  function ensureTitle(html, title) {
    if (!title) {
      return html;
    }
    if (/<!--\s*SLOT:\s*deck title\s*-->/i.test(html)) {
      return html.replace(/<!--\s*SLOT:\s*deck title\s*-->/i, escapeHtml(title));
    }
    return html.replace(/<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtml(title)}</title>`);
  }

  function fillEmptySlides(html) {
    return html.replace(
      /(<section\b[^>]*\bclass\s*=\s*["'][^"']*\bslide\b[^"']*["'][^>]*>)(\s*(?:<!--[\s\S]*?-->\s*)*)(<\/section>)/gi,
      (full, open, mid, close) => {
        let inner = mid.replace(/<!--[\s\S]*?-->/g, '').trim();
        if (inner) {
          return full;
        }
        return open +
        '<div style="display:flex;flex:1;align-items:center;justify-content:center;' +
        'padding:48px;color:#6b6964;font:18px/1.4 system-ui,sans-serif">' +
        '<span data-od-id="studio-slide-placeholder">Generating…</span></div>' +
        close;
      }
    );
  }

  function setSlideActive(sectionHtml, active) {
    return sectionHtml.replace(
      /<section\b([^>]*)>/i,
      (_, attrs) => {
        let next = attrs;
        if (/\bclass\s*=\s*["']([^"']*)["']/i.test(next)) {
          next = next.replace(/\bclass\s*=\s*["']([^"']*)["']/i, (_m, cls) => {
            let parts = cls.split(/\s+/).filter(Boolean).
            filter((c) => c !== 'active' && c !== 'is-active' && c !== 'current');
            if (active) {
              parts.push('active');
            }
            return `class="${parts.join(' ')}"`;
          });
        } else
        if (active) {
          next += ' class="slide active"';
        }
        return `<section${next}>`;
      }
    );
  }

  function escapeHtml(s) {
    return String(s).
    replace(/&/g, '&amp;').
    replace(/</g, '&lt;').
    replace(/>/g, '&gt;').
    replace(/"/g, '&quot;');
  }
}();
