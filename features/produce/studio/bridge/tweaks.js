/*
	Forked from Open Design (Apache-2.0).
	Source: apps/web/src/runtime/srcdoc.ts:2578-2678 (injectTweaksBridge)
	License text: chrome/content/zotero/studio/assets/LICENSE-open-design
	Pristine upstream copy: references/open-design-content/bridge-src/srcdoc.ts

	Delta from upstream: the one-line `parent` shim at the top of the IIFE, which
	redirects parent.postMessage onto window.postMessage -- Zotero's host listens
	directly on the content window (editorInstance.js:178), so the content side
	posts to itself. The body below is unmodified.

	tweaks 没有参数协议。artifact 自带的 tw-panel 用它自己的内联脚本把控件绑到
	:root 上的 CSS 变量并存 localStorage；调参不经过宿主、不重新生成、不写文件。
	这座桥只做三件事：首屏同步隐藏防闪烁、上报可用与可见、接受宿主的显隐指令。
*/

Ahafrog.Studio = Ahafrog.Studio || {};
Ahafrog.Studio.Bridge = Ahafrog.Studio.Bridge || {};

Ahafrog.Studio.Bridge.tweaks = {
	// 隐藏态样式镜像 artifact 自己的 .tw-hidden（transform + opacity），
	// 好让 CSS 过渡两个方向都能播。.tw-restore 永久隐藏 -- 宿主工具栏是唯一入口。
	style: `<style data-od-tweaks-bridge-style>
[data-od-tweaks-hidden] .tw-panel {
  transform: translateX(calc(100% + 32px)) !important;
  opacity: 0 !important;
  pointer-events: none !important;
}
.tw-restore { display: none !important; }
</style>`,

	script: `<script data-od-tweaks-bridge>(function(){
  var parent = { postMessage: function (m, o) { window.postMessage(m, o || '*'); } };

  // ==== 以下逐字取自上游 srcdoc.ts:2594-2677，勿改 ====

  // Synchronously hide BEFORE the artifact body parses so the panel never
  // flashes on initial paint. The host removes the attribute via postMessage
  // once it knows the desired state.
  document.documentElement.setAttribute('data-od-tweaks-hidden', '');

  var suppressEcho = false;
  var observer = null;

  function panelEl(){ return document.querySelector('.tw-panel'); }

  function applyClassesToPanel(visible){
    var panel = panelEl();
    if (panel) panel.classList.toggle('tw-hidden', !visible);
  }

  function setPanelVisible(visible){
    suppressEcho = true;
    document.documentElement.toggleAttribute('data-od-tweaks-hidden', !visible);
    applyClassesToPanel(visible);
    // Clear flag after the MutationObserver has had a chance to fire for this
    // change so we don't echo our own host-driven toggles back to the host.
    Promise.resolve().then(function(){ suppressEcho = false; });
  }

  function postState(){
    var panel = panelEl();
    if (!panel) return;
    try {
      parent.postMessage({
        type: 'od:tweaks-panel-state',
        visible: !panel.classList.contains('tw-hidden'),
      }, '*');
    } catch (e) {}
  }

  function postAvailability(){
    try {
      parent.postMessage({
        type: 'od:tweaks-available',
        available: !!panelEl(),
      }, '*');
    } catch (e) {}
  }

  function attachObserver(){
    var panel = panelEl();
    if (!panel || observer) return;
    observer = new MutationObserver(function(){
      if (suppressEcho) return;
      postState();
    });
    observer.observe(panel, { attributes: true, attributeFilter: ['class'] });
  }

  function onReady(){
    // Capture the panel authored visibility BEFORE we apply the host hidden
    // attribute. The bridge sets data-od-tweaks-hidden synchronously in head
    // (before the body parses), so on entry to onReady the attribute is
    // always present even though the artifact may have authored the panel
    // as default-visible. Reading the panel class first is the only place
    // we can still observe the author intent.
    var panel = panelEl();
    var initialVisible = !!panel && !panel.classList.contains('tw-hidden');
    document.documentElement.toggleAttribute('data-od-tweaks-hidden', !initialVisible);
    applyClassesToPanel(initialVisible);
    attachObserver();
    postAvailability();
    postState();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady);
  } else {
    onReady();
  }

  window.addEventListener('message', function(ev){
    if (!ev.data || ev.data.type !== 'od:tweaks-panel-visible') return;
    setPanelVisible(!!ev.data.visible);
  });
})();</script>`
};
