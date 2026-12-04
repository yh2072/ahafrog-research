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

/**
 * 像素小灵蛙 -- the AhaFrog mascot, acting out how a moment feels.
 *
 * The sprites come from the aha-ip kit (chrome://zotero/skin/mascot/, one
 * strip of 64 × 80 frames per animation) and play with a CSS steps()
 * animation: no player library, and pixel-crisp at whole-number scales
 * (platform/scss/elements/_afMascot.scss).
 *
 * The frog is for moments, not decoration: an empty place says "start here",
 * finishing something is a small celebration, a failure is met with
 * sympathy. Kept small, kept quiet, and still for anyone who asks the system
 * for reduced motion.
 *
 * @namespace
 */
Ahafrog.AF = Ahafrog.AF || {};

Ahafrog.AF.Mascot = new function () {
	const HTML = 'http://www.w3.org/1999/xhtml';
	const FRAME_W = 64;
	const FRAME_H = 80;

	// From the kit's sprite JSON (frames at 30 fps)
	this.MOODS = {
		idle: { frames: 120 },
		aha: { frames: 138 },
		excited: { frames: 50 },
		happy: { frames: 40 },
		crying: { frames: 60 },
		sad: { frames: 120 },
		walk_left: { frames: 20 },
		walk_right: { frames: 20 },
	};
	const FPS = 30;

	/**
	 * Point an element at a mood.
	 *
	 * @param {Element} el - from create()
	 * @param {String} mood
	 * @param {Object} [options]
	 * @param {Boolean} [options.once] - play through and hold the last frame
	 * @param {String} [options.then] - mood to settle into after playing once
	 */
	this.setMood = function (el, mood, { once = false, then = null } = {}) {
		let spec = this.MOODS[mood] || this.MOODS.idle;
		let scale = Number(el.dataset.scale) || 1;
		el.dataset.mood = mood;
		el.style.setProperty('--af-frog-sheet', `url("chrome://zotero/skin/mascot/${mood in this.MOODS ? mood : 'idle'}.png")`);
		el.style.setProperty('--af-frog-frames', spec.frames);
		el.style.setProperty('--af-frog-strip', `${-spec.frames * FRAME_W * scale}px`);
		el.style.setProperty('--af-frog-duration', `${spec.frames / FPS}s`);
		el.style.setProperty('--af-frog-iterations', once ? '1' : 'infinite');
		// Restart the animation from frame 0 for the new strip
		el.classList.remove('af-frog-play');
		void el.offsetWidth;
		el.classList.add('af-frog-play');
		if (el._afThen) {
			el.removeEventListener('animationend', el._afThen);
			el._afThen = null;
		}
		if (once && then) {
			el._afThen = () => this.setMood(el, then);
			el.addEventListener('animationend', el._afThen, { once: true });
		}
	};

	/**
	 * @param {Document} doc
	 * @param {String} [mood='idle']
	 * @param {Object} [options]
	 * @param {Number} [options.scale=1] - whole numbers keep the pixels square
	 * @param {Boolean} [options.once]
	 * @param {String} [options.then]
	 * @return {Element} a decorative element (aria-hidden)
	 */
	this.create = function (doc, mood = 'idle', { scale = 1, once = false, then = null } = {}) {
		let el = doc.createElementNS(HTML, 'div');
		el.className = 'af-frog';
		el.setAttribute('aria-hidden', 'true');
		el.dataset.scale = scale;
		el.style.setProperty('--af-frog-w', `${FRAME_W * scale}px`);
		el.style.setProperty('--af-frog-h', `${FRAME_H * scale}px`);
		this.setMood(el, mood, { once, then });
		return el;
	};

	/**
	 * The frog walks while a surface gets ready: an overlay filling `host`
	 * until the caller says it is done (or `max` passes, so a missed signal
	 * never leaves it covering a working editor).
	 *
	 * @param {Element} host - gets position: relative if it has none
	 * @param {Object} [options]
	 * @param {String} [options.message]
	 * @param {Number} [options.max=20000] - ms
	 * @return {{ done: Function }} done() fades it out; safe to call twice
	 */
	this.loading = function (host, { message = '', max = 20000 } = {}) {
		let doc = host.ownerDocument;
		let win = doc.defaultView;
		if (win.getComputedStyle(host).position == 'static') {
			host.style.position = 'relative';
		}
		let overlay = doc.createElementNS(HTML, 'div');
		overlay.className = 'af-frog-loading';
		overlay.setAttribute('role', 'status');
		overlay.append(this.create(doc, 'walk_right', { scale: 2 }));
		if (message) {
			let text = doc.createElementNS(HTML, 'div');
			text.className = 'af-frog-loading-text';
			text.textContent = message;
			overlay.append(text);
		}
		host.append(overlay);
		let finished = false;
		let done = () => {
			if (finished) {
				return;
			}
			finished = true;
			overlay.classList.add('af-frog-loading-leaving');
			win.setTimeout(() => overlay.remove(), 250);
		};
		win.setTimeout(done, max);
		return { done };
	};

	/**
	 * A small note from the frog in the corner of the window: what just
	 * happened, felt. It goes away on its own and never takes focus.
	 *
	 * @param {Window} win
	 * @param {Object} options
	 * @param {String} options.mood - played once, then the frog idles
	 * @param {String} options.message
	 * @param {Number} [options.duration=3200] - ms
	 * @return {Element}
	 */
	this.toast = function (win, { mood = 'happy', message = '', duration = 3200 }) {
		let doc = win.document;
		// One at a time: a newer feeling replaces the older one
		doc.querySelector('.af-frog-toast')?.remove();
		let toast = doc.createElementNS(HTML, 'div');
		toast.className = 'af-frog-toast';
		toast.setAttribute('role', 'status');
		let frog = this.create(doc, mood, { once: true, then: 'idle' });
		let text = doc.createElementNS(HTML, 'span');
		text.className = 'af-frog-toast-text';
		text.textContent = message;
		toast.append(frog, text);
		doc.documentElement.append(toast);
		// The top layer, so it sits above tabs, iframes and dialogs alike
		toast.setAttribute('popover', 'manual');
		try {
			toast.showPopover();
		}
		catch (e) {
			// No popover support: it is still positioned fixed in the corner
		}
		win.setTimeout(() => {
			toast.classList.add('af-frog-toast-leaving');
			win.setTimeout(() => toast.remove(), 300);
		}, duration);
		return toast;
	};
};
