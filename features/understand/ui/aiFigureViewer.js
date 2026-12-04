/*
    ***** BEGIN LICENSE BLOCK *****

    Copyright © 2026 Ahafrog

    This file is part of Zotero.

    Zotero is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    Zotero is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.

    You should have received a copy of the GNU Affero General Public License
    along with Zotero.  If not, see <http://www.gnu.org/licenses/>.

    ***** END LICENSE BLOCK *****
*/

"use strict";

{
  // XULElementBase is a global from elements/base.js, which customElements.js
  // loads as a subscript before any element definition -- not an ES module

  // What the popover keeps clear of along the bottom of the stage: the
  // floating zoom bar and its margin
  const ZOOMBAR_CLEARANCE = 52;

  // How far one click on the figure zooms in, as a multiple of the fitted
  // scale
  const CLICK_ZOOM = 2.5;

  /**
   * A figure, read to you one step at a time.
   *
   * A modal rather than a pane: a walkthrough is read once and dismissed, and
   * does not earn standing screen space beside the Ask pane.
   *
   * Every coordinate here is a percentage of the CROP. The manifest's box is
   * in page coordinates; the two are not interchangeable, and nothing in this
   * file should ever mix them. Pins are drawn on the cropped image, so the
   * percentages are used directly.
   *
   * A pin opens its step in a popover beside it. The list of every step is
   * a toggle, off by default: reading the figure happens on the figure, and
   * the list is for reading straight through or copying a quote.
   */
  class AIFigureViewer extends XULElementBase {
    content = MozXULElement.parseXULToFragment(`
			<html:div class="ai-figure-backdrop">
				<html:div class="ai-figure-modal">
					<html:div class="ai-figure-head">
						<html:div class="ai-figure-heading">
							<html:div class="ai-figure-title"></html:div>
							<html:div class="ai-figure-summary"></html:div>
						</html:div>
						<html:button type="button" class="ai-figure-steps-toggle"
							aria-pressed="false" hidden="true"
							data-l10n-id="ai-figure-steps-toggle"></html:button>
						<html:button type="button" class="ai-figure-close"
							data-l10n-id="ai-figure-close"></html:button>
					</html:div>
					<html:div class="ai-figure-body">
						<html:div class="ai-figure-stage" tabindex="0">
							<html:div class="ai-figure-canvas">
								<html:img class="ai-figure-image"/>
							</html:div>
							<html:div class="ai-figure-status"><html:div class="ai-figure-status-frog"></html:div><html:div class="ai-figure-status-text"></html:div></html:div>
							<!-- One step's explanation, beside its pin. In the stage, not
								the canvas, so it is not scaled with the picture -->
							<html:div class="ai-figure-popover" role="dialog" hidden="true">
								<html:div class="ai-figure-popover-head">
									<html:span class="ai-figure-popover-number"></html:span>
									<html:div class="ai-figure-popover-title"></html:div>
									<html:button type="button" class="ai-figure-popover-prev"
										data-l10n-id="ai-figure-step-prev">‹</html:button>
									<html:button type="button" class="ai-figure-popover-next"
										data-l10n-id="ai-figure-step-next">›</html:button>
								</html:div>
								<html:div class="ai-figure-popover-detail"></html:div>
								<html:blockquote class="ai-figure-anchor ai-figure-popover-anchor"/>
							</html:div>
							<!-- Zoom: out, the level (click to fit), in, fit; then the
								switch that takes the pins off the figure -->
							<html:div class="ai-figure-zoombar" role="toolbar">
								<html:button type="button" class="ai-figure-zoom-out"
									data-l10n-id="ai-figure-zoom-out">−</html:button>
								<html:button type="button" class="ai-figure-zoom-level"
									data-l10n-id="ai-figure-zoom-fit-tip"></html:button>
								<html:button type="button" class="ai-figure-zoom-in"
									data-l10n-id="ai-figure-zoom-in">+</html:button>
								<html:button type="button" class="ai-figure-zoom-fit"
									data-l10n-id="ai-figure-zoom-fit"></html:button>
								<html:div class="ai-figure-zoombar-sep"/>
								<html:button type="button" class="ai-figure-pins-toggle"
									aria-pressed="true"
									data-l10n-id="ai-figure-pins-toggle"></html:button>
							</html:div>
						</html:div>
						<!-- Every step as a list, for reading straight through. Off
							by default: the popover is the main way in, and the
							figure deserves the width -->
						<html:div class="ai-figure-side" hidden="true">
							<html:div class="ai-figure-steps"></html:div>
						</html:div>
					</html:div>
				</html:div>
			</html:div>
		`);

    _walkthrough = null;

    _active = -1;

    init() {
      this.hidden = true;
      this._title = this.querySelector('.ai-figure-title');
      this._canvas = this.querySelector('.ai-figure-canvas');
      this._image = this.querySelector('.ai-figure-image');
      this._summary = this.querySelector('.ai-figure-summary');
      this._steps = this.querySelector('.ai-figure-steps');
      this._status = this.querySelector('.ai-figure-status');
      this._statusText = this.querySelector('.ai-figure-status-text');
      this._statusFrog = this.querySelector('.ai-figure-status-frog');
      this._side = this.querySelector('.ai-figure-side');
      this._stepsToggle = this.querySelector('.ai-figure-steps-toggle');
      this._popover = this.querySelector('.ai-figure-popover');

      this._stage = this.querySelector('.ai-figure-stage');
      this._zoomLevel = this.querySelector('.ai-figure-zoom-level');
      this._view = { s: 1, x: 0, y: 0 };
      this._initZoom();

      this.querySelector('.ai-figure-close').
      addEventListener('click', () => this.close());
      this._stepsToggle.addEventListener('click', () => {
        this.toggleStepList(this._side.hidden);
      });
      this.querySelector('.ai-figure-popover-prev').
      addEventListener('click', () => this._stepBy(-1));
      this.querySelector('.ai-figure-popover-next').
      addEventListener('click', () => this._stepBy(1));
      this._pinsToggle = this.querySelector('.ai-figure-pins-toggle');
      this._pinsToggle.addEventListener('click', () => {
        this.togglePins(this._canvas.classList.contains('pins-hidden'));
      });
      // Anywhere in the modal that is not the popover, a pin, a row of
      // the list, or a control closes the popover; with no popover open,
      // a click on the figure zooms in or back out. One click does one
      // of the two, never both. A drag to pan ends in a click too, and
      // must do neither
      this.querySelector('.ai-figure-modal').addEventListener('click', (event) => {
        if (this._panned) {
          this._panned = false;
          return;
        }
        if (event.target.closest('.ai-figure-popover, .ai-figure-pin, .ai-figure-step, .ai-figure-zoombar, .ai-figure-steps-toggle')) {
          return;
        }
        if (this._active >= 0) {
          this.hideStep();
        } else
        if (event.target.closest('.ai-figure-stage')) {
          this.toggleZoomAt(this._point(event));
        }
      });
      this.querySelector('.ai-figure-backdrop').
      addEventListener('click', (event) => {
        // Only the backdrop itself, or every click inside the modal
        // would dismiss it
        if (event.target === event.currentTarget) {
          this.close();
        }
      });
      this._onKeyDown = (event) => {
        if (this.hidden) {
          return;
        }
        // Esc takes away one layer at a time: the popover, then the modal
        if (event.key === 'Escape') {
          if (this._active >= 0) {
            this.hideStep();
          } else
          {
            this.close();
          }
        } else
        if (event.key === 'h' || event.key === 'H') {
          this.togglePins(this._canvas.classList.contains('pins-hidden'));
        } else
        if (this._active >= 0 && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
          this._stepBy(event.key === 'ArrowRight' ? 1 : -1);
        } else
        if (event.key === '+' || event.key === '=') {
          this.zoomBy(1.25);
        } else
        if (event.key === '-') {
          this.zoomBy(0.8);
        } else
        if (event.key === '0') {
          this.fit(true);
        }
      };
      this.ownerDocument.addEventListener('keydown', this._onKeyDown);
    }

    destroy() {
      this.ownerDocument.removeEventListener('keydown', this._onKeyDown);
    }

    get activeStep() {
      return this._active;
    }

    /**
     * Show the crop straight away, then the walkthrough when it arrives.
     *
     * The picture is worth showing before the reading of it: generation is
     * a vision round-trip, and an empty modal for that long reads as broken.
     *
     * @param {Zotero.Item} attachment
     * @param {String} figureId
     * @param {Object} [options] - { refresh }
     * @return {Promise<void>}
     */
    async open(attachment, figureId, { refresh } = {}) {
      this.hidden = false;
      this._walkthrough = null;
      this._active = -1;
      this._popover.hidden = true;
      this._stepsToggle.hidden = true;
      this._steps.replaceChildren();
      this._summary.textContent = '';
      this._canvas.querySelectorAll('.ai-figure-pin').
      forEach((pin) => pin.remove());
      this._setStatus('ai-figure-generating');

      let manifest = await Zotero.AI.MainFigures.readManifest(attachment);
      let entry = (manifest && manifest.figures || []).
      find((fig) => fig.id === figureId);
      if (entry) {
        let figure = await Zotero.AI.MainFigures.loadFigure(attachment, entry);
        if (figure) {
          this._image.addEventListener('load', () => this.fit(false), { once: true });
          this._image.src = figure.dataURL;
          this.ownerDocument.l10n.setAttributes(this._title, 'ai-figure-title', {
            number: figure.number
          });
        }
      }

      try {
        this._walkthrough = await Zotero.AI.FigureExplain.ensure(
          attachment, figureId, { refresh }
        );
      }
      catch (e) {
        Zotero.logError(e);
        this._setStatus('ai-figure-failed', 'ai-figure-error', 'sad');
        return;
      }
      this._setStatus(null);
      this._render();
    }

    close() {
      this.hideStep();
      this.hidden = true;
    }

    /**
     * Show or hide the list of every step beside the figure.
     *
     * @param {Boolean} show
     */
    toggleStepList(show) {
      this._side.hidden = !show;
      this._stepsToggle.setAttribute('aria-pressed', String(show));
      // The stage just changed width: keep a fitted figure fitted, and
      // the popover beside its pin either way
      if (this._fitted) {
        this.fit(false);
      } else
      {
        this._placePopover();
      }
    }

    /**
     * @param {String|null} l10nId
     * @param {String} [extraClass]
     * @param {String} [mood='walk_right'] - the frog walks while the
     *     figure is being read, and is sad when it could not be
     */
    _setStatus(l10nId, extraClass, mood = 'walk_right') {
      this._status.className = 'ai-figure-status' + (
      extraClass ? ` ${extraClass}` : '');
      this._statusFrog.replaceChildren();
      if (!l10nId) {
        this._statusText.textContent = '';
        this._status.hidden = true;
        return;
      }
      this._status.hidden = false;
      // Beside the text, not inside it: Fluent replaces the children of
      // the element it localizes
      let Mascot = Zotero.AF?.Mascot;
      if (Mascot) {
        this._statusFrog.append(Mascot.create(this.ownerDocument, mood, { scale: 2 }));
      }
      this.ownerDocument.l10n.setAttributes(this._statusText, l10nId);
    }

    _render() {
      let doc = this.ownerDocument;
      this._summary.textContent = this._walkthrough.summary;

      this._walkthrough.steps.forEach((step, i) => {
        let pin = doc.createElement('button');
        pin.type = 'button';
        pin.className = 'ai-figure-pin';
        pin.textContent = String(i + 1);
        pin.title = step.title;
        pin.setAttribute('aria-haspopup', 'dialog');
        pin.style.left = `${step.x}%`;
        pin.style.top = `${step.y}%`;
        // A second click on the open pin puts it away
        pin.addEventListener('click', () => {
          if (this._active === i) {
            this.hideStep();
          } else
          {
            this.showStep(i);
          }
        });
        this._canvas.append(pin);

        let row = doc.createElement('div');
        row.className = 'ai-figure-step';

        let title = doc.createElement('div');
        title.className = 'ai-figure-step-title';
        title.textContent = `${i + 1}. ${step.title}`;
        row.append(title);

        let detail = doc.createElement('div');
        detail.className = 'ai-figure-step-detail';
        detail.textContent = step.detail;
        row.append(detail);

        // Only when the quote survived verification. An empty quote box
        // would read as a sentence that failed to load
        if (step.anchor && step.anchor.en) {
          let anchor = doc.createElement('blockquote');
          anchor.className = 'ai-figure-anchor';
          anchor.textContent = step.anchor.en;
          row.append(anchor);
        }

        row.addEventListener('click', () => {
          if (this._active === i) {
            this.hideStep();
            this.fit(true);
          } else
          {
            this.showStep(i);
          }
        });
        this._steps.append(row);
      });
      this._stepsToggle.hidden = !this._walkthrough.steps.length;
    }

    /**
     * Select a step: frame it and open its popover beside the pin.
     *
     * @param {Integer} index
     */
    showStep(index) {
      let step = this._walkthrough && this._walkthrough.steps[index];
      if (!step) {
        return;
      }
      this._active = index;
      this.togglePins(true);
      this._markSelected();

      let count = this._walkthrough.steps.length;
      this._popover.querySelector('.ai-figure-popover-number').textContent = String(index + 1);
      this._popover.querySelector('.ai-figure-popover-title').textContent = step.title;
      this._popover.querySelector('.ai-figure-popover-detail').textContent = step.detail;
      let anchor = this._popover.querySelector('.ai-figure-popover-anchor');
      // Only when the quote survived verification, as in the list
      anchor.textContent = step.anchor && step.anchor.en || '';
      anchor.hidden = !anchor.textContent;
      this._popover.querySelector('.ai-figure-popover-prev').hidden = count < 2;
      this._popover.querySelector('.ai-figure-popover-next').hidden = count < 2;
      this._popover.hidden = false;
      this._popover.scrollTop = 0;

      // Frame the step's box where the model gave one. No box is not a
      // failure -- plenty of steps are about the figure as a whole.
      // Either way _set places the popover once the view is settled
      if (step.bbox) {
        this.frame(step.bbox);
      } else
      {
        this.fit(true);
      }
    }

    /**
     * Close the popover and deselect, leaving the view where it is: the
     * reader may have zoomed in on purpose.
     */
    hideStep() {
      this._active = -1;
      this._popover.hidden = true;
      this._markSelected();
    }

    _markSelected() {
      this.querySelectorAll('.ai-figure-step').forEach((row, i) => {
        row.classList.toggle('selected', i === this._active);
      });
      this.querySelectorAll('.ai-figure-pin').forEach((pin, i) => {
        pin.classList.toggle('selected', i === this._active);
        pin.classList.toggle('dimmed', this._active >= 0 && i !== this._active);
        pin.setAttribute('aria-expanded', String(i === this._active));
      });
    }

    /**
     * The next or previous step, wrapping round.
     *
     * @param {Integer} delta
     */
    _stepBy(delta) {
      let count = this._walkthrough ? this._walkthrough.steps.length : 0;
      if (!count) {
        return;
      }
      this.showStep((Math.max(this._active, 0) + delta + count) % count);
    }

    /**
     * Put the popover beside the active pin, inside the stage.
     *
     * The pin's place is worked out from the view rather than measured:
     * while the canvas animates, a measurement would be of where the pin
     * is now, not where it is going. Tries right, left, below, above, and
     * takes the first side where the popover fits whole; if none does,
     * the roomier of right and left, clamped to the stage.
     */
    _placePopover() {
      let step = this._active >= 0 && this._walkthrough &&
      this._walkthrough.steps[this._active];
      if (!step || this._popover.hidden) {
        return;
      }
      let { w, h } = this._size();
      let { s, x, y } = this._view;
      let px = x + step.x / 100 * w * s;
      let py = y + step.y / 100 * h * s;

      let r = this._stage.getBoundingClientRect();
      let pw = this._popover.offsetWidth;
      let ph = this._popover.offsetHeight;
      // Clear of the pin and its halo; clear of the edges, and of the
      // zoom bar along the bottom
      let gap = 18;
      let edge = 12;
      let maxX = r.width - edge - pw;
      let maxY = r.height - ZOOMBAR_CLEARANCE - ph;
      let fits = (left, top) => left >= edge && left <= maxX && top >= edge && top <= maxY;
      let candidates = [
      ['right', px + gap, py - ph / 2],
      ['left', px - gap - pw, py - ph / 2],
      ['below', px - pw / 2, py + gap],
      ['above', px - pw / 2, py - gap - ph]];

      let [side, left, top] = candidates.find(([, l, t]) => fits(l, t)) || (
      px < r.width / 2 ? candidates[0] : candidates[1]);
      left = Math.min(Math.max(left, edge), Math.max(maxX, edge));
      top = Math.min(Math.max(top, edge), Math.max(maxY, edge));

      this._popover.dataset.side = side;
      this._popover.style.left = `${Math.round(left)}px`;
      this._popover.style.top = `${Math.round(top)}px`;
    }

    // -- Zoom and pan ------------------------------------------------------
    //
    // The stage is the viewport; the canvas (image + pins) is placed in it
    // by one transform, translate then scale from its top-left corner. The
    // old code scaled around a transform-origin and could only be undone
    // by picking a step without a box: no way to zoom by hand, no way to
    // pan to what the zoom cut off, and pins that grew with the picture.

    _initZoom() {
      let stage = this._stage;
      stage.addEventListener('wheel', (event) => {
        // A long explanation scrolls inside its popover, not the figure
        if (this.hidden || event.target.closest('.ai-figure-popover')) {
          return;
        }
        event.preventDefault();
        // A trackpad pinch arrives as a wheel with Ctrl held
        if (event.ctrlKey || event.metaKey) {
          let factor = Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0025));
          this.zoomBy(factor, this._point(event));
        } else
        {
          this._set({ s: this._view.s, x: this._view.x - event.deltaX, y: this._view.y - event.deltaY }, false);
        }
      }, { passive: false });

      let drag = null;
      stage.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || event.target.closest('.ai-figure-pin, .ai-figure-zoombar, .ai-figure-popover')) {
          return;
        }
        this._panned = false;
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, vx: this._view.x, vy: this._view.y };
        stage.setPointerCapture(event.pointerId);
        stage.classList.add('dragging');
      });
      stage.addEventListener('pointermove', (event) => {
        if (!drag || drag.id !== event.pointerId) {
          return;
        }
        if (!this._panned && Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) > 3) {
          this._panned = true;
          stage.classList.add('panning');
        }
        this._set({
          s: this._view.s,
          x: drag.vx + event.clientX - drag.x,
          y: drag.vy + event.clientY - drag.y
        }, false);
      });
      let end = () => {
        drag = null;
        stage.classList.remove('dragging', 'panning');
      };
      stage.addEventListener('pointerup', end);
      stage.addEventListener('pointercancel', end);
      this.querySelector('.ai-figure-zoom-in').addEventListener('click', () => this.zoomBy(1.25, null, true));
      this.querySelector('.ai-figure-zoom-out').addEventListener('click', () => this.zoomBy(0.8, null, true));
      this.querySelector('.ai-figure-zoom-fit').addEventListener('click', () => this.fit(true));
      this._zoomLevel.addEventListener('click', () => this.fit(true));
      this.ownerGlobal.addEventListener('resize', () => {
        if (!this.hidden && this._fitted) {
          this.fit(false);
        }
      });
    }

    _size() {
      let img = this._image;
      return { w: img.naturalWidth || 1, h: img.naturalHeight || 1 };
    }

    _fitScale() {
      let { w, h } = this._size();
      let r = this._stage.getBoundingClientRect();
      return Math.min((r.width - 48) / w, (r.height - 72) / h) || 1;
    }

    _point(event) {
      let r = this._stage.getBoundingClientRect();
      return { x: event.clientX - r.left, y: event.clientY - r.top };
    }

    /**
     * @param {Object} view - { s, x, y }: scale, and the canvas's top-left
     *     corner in stage pixels
     * @param {Boolean} animate
     */
    _set(view, animate) {
      let min = this._fitScale() * 0.5;
      let s = Math.min(Math.max(view.s, min), 8);
      this._view = { s, x: view.x, y: view.y };
      this._fitted = false;
      this._canvas.classList.toggle('animate', !!animate);
      this._popover.classList.toggle('animate', !!animate);
      this._canvas.style.transform = `translate(${view.x}px, ${view.y}px) scale(${s})`;
      // Pins keep their size whatever the zoom
      this._canvas.style.setProperty('--ai-figure-inverse', String(1 / s));
      this._zoomLevel.textContent = Math.round(s * 100) + '%';
      // What a click on the figure will do next, for the cursor
      this._stage.classList.toggle('zoomed', this.isZoomed());
      this._placePopover();
    }

    /**
     * Whether the figure is zoomed in past fitting the stage -- the state
     * a click on it toggles. Read from the view, so the zoom bar, the
     * wheel and a click all agree on it.
     *
     * @return {Boolean}
     */
    isZoomed() {
      return this._view.s > this._fitScale() * 1.05;
    }

    /**
     * One click on the figure: zoom in centred on the point clicked, or,
     * when already zoomed in, back out to the whole figure.
     *
     * @param {Object} at - { x, y } in stage pixels
     */
    toggleZoomAt(at) {
      if (this.isZoomed()) {
        this.fit(true);
        return;
      }
      let { w, h } = this._size();
      let { s, x, y } = this._view;
      // The point on the crop, in its own pixels. A click beside the
      // figure has nothing to zoom on
      let cx = (at.x - x) / s;
      let cy = (at.y - y) / s;
      if (cx < 0 || cy < 0 || cx > w || cy > h) {
        return;
      }
      let r = this._stage.getBoundingClientRect();
      let next = Math.min(this._fitScale() * CLICK_ZOOM, 8);
      this._set({ s: next, x: r.width / 2 - cx * next, y: (r.height - 24) / 2 - cy * next }, true);
    }

    /**
     * Show or hide the pins, for a clear look at what they sit on.
     *
     * @param {Boolean} show
     */
    togglePins(show) {
      if (!show) {
        this.hideStep();
      }
      this._canvas.classList.toggle('pins-hidden', !show);
      this._pinsToggle.setAttribute('aria-pressed', String(show));
    }

    /**
     * Zoom by a factor, keeping the point under the cursor (or the stage's
     * centre) where it is.
     */
    zoomBy(factor, at, animate = false) {
      let r = this._stage.getBoundingClientRect();
      at = at || { x: r.width / 2, y: r.height / 2 };
      let { s, x, y } = this._view;
      let next = Math.min(Math.max(s * factor, this._fitScale() * 0.5), 8);
      let k = next / s;
      this._set({ s: next, x: at.x - (at.x - x) * k, y: at.y - (at.y - y) * k }, animate);
    }

    /** The whole figure, centred. */
    fit(animate) {
      let { w, h } = this._size();
      let r = this._stage.getBoundingClientRect();
      let s = this._fitScale();
      // Above the zoom bar, which sits over the bottom of the stage
      this._set({ s, x: (r.width - w * s) / 2, y: (r.height - 24 - h * s) / 2 }, animate);
      this._fitted = true;
    }

    /**
     * Frame a box given in percentages of the crop, with a margin.
     *
     * @param {Number[]} bbox - [x, y, w, h]
     */
    frame([bx, by, bw, bh]) {
      let { w, h } = this._size();
      let r = this._stage.getBoundingClientRect();
      let boxW = Math.max(bw, 5) / 100 * w;
      let boxH = Math.max(bh, 5) / 100 * h;
      let s = Math.min((r.width - 48) / (boxW * 1.2), (r.height - 72) / (boxH * 1.2), 6);
      s = Math.max(s, this._fitScale());
      let cx = (bx + bw / 2) / 100 * w;
      let cy = (by + bh / 2) / 100 * h;
      this._set({ s, x: r.width / 2 - cx * s, y: (r.height - 24) / 2 - cy * s }, true);
    }
  }

  customElements.define("ai-figure-viewer", AIFigureViewer);
}
