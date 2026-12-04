// Deferred load -- a sync <script src=app.bundle.js> white-screens the XUL
// content iframe. Import after the current task so the inline skeleton shows
// immediately.
// The app's interface language arrives as ?lang= (elements/noteEditor.js);
// the skeleton is up before the bundle, so its line is set here
var AF_ZH = /^zh/i.test(new URLSearchParams(location.search).get('lang') || '');
window.addEventListener('DOMContentLoaded', function () {
	var skeletonText = document.getElementById('skeleton-text');
	if (skeletonText) {
		skeletonText.textContent = AF_ZH ? '正在打开笔记…' : 'Loading note…';
	}
	document.documentElement.lang = AF_ZH ? 'zh-CN' : 'en';
	// Defer with setTimeout, NOT requestAnimationFrame -- rAF callbacks never
	// fire while the iframe is backgrounded/unpainted (e.g. an offscreen
	// context-pane note), which would leave the bundle unloaded and the host
	// waiting for a ahafrognote:ready that never comes (8s fallback to legacy).
	setTimeout(function () {
		var s = document.createElement('script');
		s.src = 'app.bundle.js';
		s.onerror = function () {
			var b = document.getElementById('banner');
			var t = document.getElementById('banner-text');
			if (b && t) {
				t.textContent = AF_ZH ? '笔记编辑器没能加载。' : 'The note editor failed to load.';
				b.hidden = false;
			}
			try {
				parent.postMessage({ type: 'ahafrognote:error', message: 'bundle load failed' }, '*');
			}
			catch (e) {}
		};
		document.body.appendChild(s);
	}, 0);
});
