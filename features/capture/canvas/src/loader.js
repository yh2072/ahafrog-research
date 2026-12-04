/**
 * Paint the skeleton first, then inject the ahafrog-note engine bundle async --
 * sync-loading ~15MB IIFE white-screens the XUL content iframe.
 * Also syncs data-color-scheme for the --af-* dark tokens.
 */
(function () {
	'use strict';

	// Zotero's content-iframe user agent omits "Firefox", so the engine's
	// IS_FIREFOX check (navigator.userAgent) is wrong and it takes Blink-only
	// code paths that fail on Gecko -- e.g. document.caretRangeFromPoint (Gecko
	// only has caretPositionFromPoint), which throws on every click-to-place-
	// caret, plus Firefox-specific font enumeration/loading. This iframe runs
	// only the engine and we ARE on Gecko, so present the accurate UA here,
	// before the bundle evaluates its env module.
	// Gate on the actual capability gap, not the UA string: Gecko lacks
	// document.caretRangeFromPoint (it has caretPositionFromPoint), Blink has
	// it. Only spoof on Gecko so the Chromium preview keeps its correct path.
	try {
		let ua = navigator.userAgent;
		if (typeof document.caretRangeFromPoint !== 'function'
				&& ua.toLowerCase().indexOf('firefox') === -1) {
			let patched = ua + ' Firefox/115.0';
			Object.defineProperty(navigator, 'userAgent', {
				configurable: true,
				get: function () {
					return patched;
				}
			});
		}
	}
	catch (e) {}

	let mq = window.matchMedia('(prefers-color-scheme: dark)');
	function applyTheme() {
		let scheme = mq.matches ? 'dark' : 'light';
		// data-color-scheme drives the --af-* tokens; data-theme is what
		// the engine's ThemeService observes
		document.documentElement.dataset.colorScheme = scheme;
		document.documentElement.dataset.theme = scheme;
	}
	mq.addEventListener('change', applyTheme);
	applyTheme();

	function fail(message) {
		let banner = document.getElementById('banner');
		document.getElementById('banner-text').textContent = message;
		banner.classList.add('is-error');
		banner.hidden = false;
	}

	function start() {
		// vanilla-extract styles land in a separate bundle CSS
		let l = document.createElement('link');
		l.rel = 'stylesheet';
		l.href = 'app.bundle.css';
		document.head.appendChild(l);
		let s = document.createElement('script');
		s.src = 'app.bundle.js';
		s.onerror = function () {
			fail('Canvas failed to load app.bundle.js -- rebuild with node tooling/js-build/canvas.js');
		};
		document.body.appendChild(s);
	}

	// Inject after the current task so the inline skeleton paints first. Do NOT
	// gate on requestAnimationFrame -- rAF never fires while the tab is in the
	// background/unpainted, which would leave the bundle unloaded (white screen).
	setTimeout(start, 0);
})();
