import { AhafrogAnnotation } from './nodes/ahafrog-annotation';
import { AhafrogCitation } from './nodes/ahafrog-citation';
import { AffineText } from './nodes/affine-text';

export function effects() {
  customElements.define('affine-text', AffineText);
  customElements.define('ahafrog-citation', AhafrogCitation);
  customElements.define('ahafrog-annotation', AhafrogAnnotation);
}

declare global {
  interface HTMLElementTagNameMap {
    'affine-text': AffineText;
    'ahafrog-citation': AhafrogCitation;
    'ahafrog-annotation': AhafrogAnnotation;
  }
}
