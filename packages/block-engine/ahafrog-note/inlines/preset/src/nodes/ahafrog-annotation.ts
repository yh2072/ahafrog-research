import { t } from '@blocksuite/affine-shared/i18n';
import { ShadowlessElement } from '@blocksuite/std';
import { css, html } from 'lit';
import { property } from 'lit/decorators.js';

// A Zotero annotation quoted into a note: text carrying `annotation` (the
// Zotero-owned, URL-encoded JSON -- attachmentURI, annotationKey, position,
// pageLabel, color) and `annotationClass` ("highlight" / "underline"). Drawn in
// the annotation's own colour, the way the PDF shows it, around whatever marks
// the text has. Cmd/Ctrl-click emits `ahafrog-annotation-activate` so the host
// can open the PDF at the passage; a plain click stays a click into the text,
// since a quote is something the user edits too.

const DEFAULT_COLOR = '#ffd400';

export function annotationColor(raw: string): string {
  try {
    let color = JSON.parse(decodeURIComponent(raw))?.color;
    return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)
      ? color
      : DEFAULT_COLOR;
  } catch {
    return DEFAULT_COLOR;
  }
}

export class AhafrogAnnotation extends ShadowlessElement {
  static override styles = css`
    ahafrog-annotation {
      display: inline;
      border-radius: 2px;
    }
  `;

  private readonly _onClick = (e: MouseEvent) => {
    if (!this.annotation || !(e.metaKey || e.ctrlKey)) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    this.dispatchEvent(
      new CustomEvent('ahafrog-annotation-activate', {
        detail: { annotation: this.annotation },
        bubbles: true,
        composed: true,
      })
    );
  };

  override connectedCallback() {
    super.connectedCallback();
    this.addEventListener('click', this._onClick);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onClick);
  }

  override willUpdate() {
    let color = annotationColor(this.annotation);
    let underline = this.annotationClass === 'underline';
    this.classList.toggle('underline', underline);
    this.classList.toggle('highlight', !underline);
    this.title = t('Cmd/Ctrl-click to show it in the PDF');
    if (underline) {
      this.style.backgroundColor = '';
      this.style.textDecoration = 'underline';
      this.style.textDecorationColor = color;
      this.style.textDecorationThickness = '2px';
      this.style.textUnderlineOffset = '2px';
    } else {
      // Translucent, so the text stays readable in both themes
      this.style.textDecoration = '';
      this.style.backgroundColor = color + '59';
    }
  }

  override render() {
    return html`<slot></slot>`;
  }

  @property({ attribute: false })
  accessor annotation = '';

  @property({ attribute: false })
  accessor annotationClass = '';
}
