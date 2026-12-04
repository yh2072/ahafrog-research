import { affineTextStyles } from '@blocksuite/affine-shared/styles';
import type { AffineTextAttributes } from '@blocksuite/affine-shared/types';
import { ShadowlessElement } from '@blocksuite/std';
import { ZERO_WIDTH_FOR_EMPTY_LINE } from '@blocksuite/std/inline';
import type { DeltaInsert } from '@blocksuite/store';
import { css, html } from 'lit';
import { property } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';

// Renders a Zotero citation (an inline run carrying a `citation` attribute) as a
// distinct, clickable span. Clicking emits `ahafrog-citation-activate` (a bubbling
// DOM event) so the surrounding host can locate the cited item -- the node itself
// stays host-agnostic.
export class AhafrogCitation extends ShadowlessElement {
  static override styles = css`
    ahafrog-citation .citation:hover {
      text-decoration: underline;
    }
  `;

  private readonly _onClick = (e: MouseEvent) => {
    const citation = (this.delta.attributes as Record<string, unknown> | undefined)
      ?.citation;
    if (!citation) {
      return;
    }
    e.preventDefault();
    this.dispatchEvent(
      new CustomEvent('ahafrog-citation-activate', {
        detail: { citation },
        bubbles: true,
        composed: true,
      })
    );
  };

  override render() {
    const base = this.delta.attributes
      ? affineTextStyles(this.delta.attributes)
      : {};
    const style = {
      ...base,
      color: 'var(--affine-link-color, #1565c0)',
      cursor: 'pointer',
    };
    const citation =
      (this.delta.attributes as Record<string, unknown> | undefined)?.citation ??
      '';
    return html`<span
      class="citation"
      data-citation=${String(citation)}
      style=${styleMap(style)}
      @click=${this._onClick}
      ><v-text .str=${this.delta.insert}></v-text
    ></span>`;
  }

  @property({ type: Object })
  accessor delta: DeltaInsert<AffineTextAttributes> = {
    insert: ZERO_WIDTH_FOR_EMPTY_LINE,
  };
}
