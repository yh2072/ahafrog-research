/*
	Pre-save HTML checks for Studio artifacts.
	Rejects obvious contract breaks so a bad model finish does not wipe a
	working skeleton / previous preview.
*/

Zotero.AI = Zotero.AI || {};
Zotero.AI.Studio = Zotero.AI.Studio || {};

Zotero.AI.Studio.Validate = new function () {
  /**
   * @param {String} html
   * @param {Object} [options]
   * @param {String} [options.outputKind]
   * @return {{ ok: boolean, errors: string[] }}
   */
  this.check = function (html, { outputKind } = {}) {
    let errors = [];
    let text = String(html || '');
    if (!text.trim()) {
      return { ok: false, errors: ['empty HTML'] };
    }
    if (!/<html[\s>]/i.test(text) || !/<\/html>/i.test(text)) {
      errors.push('not a complete HTML document');
    }
    if (/cdn\.tailwindcss/i.test(text) || /tailwindcss\.com/i.test(text)) {
      errors.push('Tailwind CDN is not allowed');
    }
    if (outputKind === 'deck' || /deck-stage/i.test(text)) {
      if (!/id\s*=\s*["']deck-stage["']/i.test(text) &&
      !/class\s*=\s*["'][^"']*\bdeck-stage\b/i.test(text)) {
        errors.push('missing #deck-stage');
      }
      let slides = text.match(/<section\b[^>]*\bclass\s*=\s*["'][^"']*\bslide\b/gi) || [];
      if (!slides.length) {
        errors.push('missing section.slide');
      } else
      if (!/\bslide\s+active\b|\bactive\s+[^"']*\bslide\b|\bslide\b[^"']*\bactive\b/i.test(text)) {
        errors.push('first slide must be active');
      }
      // Agent must not replace the framework stage geometry
      if (/\.deck-stage\s*\{[^}]*\bwidth\s*:\s*(?!1920px)/i.test(text) &&
      /\.deck-stage\s*\{[^}]*\bwidth\s*:\s*\d/i.test(text)) {
        // Soft: only flag obvious non-1920 widths in a redefinition block
        let badWidth = text.match(/\.deck-stage\s*\{[^}]*\}/gi) || [];
        for (let block of badWidth) {
          if (/width\s*:\s*/i.test(block) && !/width\s*:\s*1920px/i.test(block)) {
            errors.push('must not redefine .deck-stage width');
            break;
          }
        }
      }
      if (/max-width\s*:\s*1280px/i.test(text)) {
        errors.push('second stage (max-width:1280) is not allowed');
      }
    }
    return { ok: errors.length === 0, errors };
  };

  /**
   * Drop embedded figure imgs the model invented -- an id not in the catalog
   * cannot resolve to a real crop, so it would render as a broken image. Same
   * anti-hallucination stance as citation resolution: unknown id -> removed.
   * The alt text is kept as a plain-text fallback. Pure: html + catalog -> html.
   *
   * @param {String} html
   * @param {Object[]} catalog - [{ citationId }]
   * @return {String}
   */
  this.stripUncataloguedFigures = function (html, catalog) {
    if (!html) {
      return html;
    }
    let known = new Set((catalog || []).map((e) => e.citationId));
    return html.replace(
      /<img\b[^>]*\bdata-figure="([^"]+)"[^>]*>/gi,
      (tag, id) => {
        if (known.has(id)) {
          return tag;
        }
        let alt = /\balt="([^"]*)"/i.exec(tag);
        return alt ? alt[1] : '';
      }
    );
  };
}();
