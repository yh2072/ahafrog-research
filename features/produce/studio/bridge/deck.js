/*
	Forked from Open Design (Apache-2.0).
	Source: apps/web/src/runtime/srcdoc.ts:2025-2570 (injectDeckBridge)
	License text: chrome/content/zotero/studio/assets/LICENSE-open-design
	Pristine upstream copy: references/open-design-content/bridge-src/srcdoc.ts

	Delta from upstream:
	1. parent shim -- postMessage onto window (Zotero host listens on contentWindow).
	2. initialSlideIndex hardcoded to 0 (host can od:slide go later).
	3. isFrameworkDeck detected at runtime via #deck-stage (was inject-time).
	4. styleFix always injected; harmless on framework decks.
*/

Ahafrog.Studio = Ahafrog.Studio || {};
Ahafrog.Studio.Bridge = Ahafrog.Studio.Bridge || {};

Ahafrog.Studio.Bridge.deck = {
	placement: 'body-end',

	style: `<style data-od-deck-fix>
.stage, .deck-stage, .deck-shell { place-content: center !important; }
</style>`,

	script: `<script data-od-deck-bridge>(function(){
  var parent = { postMessage: function (m, o) { window.postMessage(m, o || '*'); } };

  // ==== forked from upstream injectDeckBridge IIFE ====

  var initialSlideIndex = 0;
  var didRestoreInitialSlide = initialSlideIndex <= 0;
  var isFrameworkDeck = !!document.getElementById('deck-stage');
  if (isFrameworkDeck) {
    window.addEventListener('keydown', function(ev){
      var key = ev && ev.key;
      if (
        key !== 'ArrowRight' &&
        key !== 'PageDown' &&
        key !== ' ' &&
        key !== 'ArrowLeft' &&
        key !== 'PageUp' &&
        key !== 'Home' &&
        key !== 'End'
      ) return;
      var t = ev.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      ev.stopPropagation();
    }, true);
  }
  function slides(){
    // Structured selectors first so decorative .slide markup in non-deck
    // pages (icons, badges, code samples) is not counted as deck slides;
    // fall back to all .slide only when nothing structured matched, so
    // freeform decks that nest slides under an extra wrapper still report
    // the real count instead of leaving the host counter at 1 / 0.
    var structured = document.querySelectorAll('.deck > .slide, .deck-stage > .slide, .deck-shell > .slide, body > .slide');
    if (structured.length) return structured;
    return document.querySelectorAll('.slide');
  }
  function scrollOverflow(el){
    if (!el) return 0;
    return Math.max(0, (el.scrollWidth || 0) - (el.clientWidth || 0));
  }
  function overflowMode(el){
    if (!el || !window.getComputedStyle) return '';
    try {
      return String(window.getComputedStyle(el).overflowX || '').toLowerCase();
    } catch (_) {
      return '';
    }
  }
  function isScrollableOverflowMode(mode){
    return mode === 'auto' || mode === 'scroll' || mode === 'overlay';
  }
  function isClippedOverflowMode(mode){
    return mode === 'hidden' || mode === 'clip';
  }
  function isRootScrollContainer(el){
    return !!el && (
      el === document.scrollingElement ||
      el === document.documentElement ||
      el === document.body
    );
  }
  function rootScrollerClipped(){
    return isClippedOverflowMode(overflowMode(document.documentElement)) ||
      isClippedOverflowMode(overflowMode(document.body));
  }
  function scrollLeftOf(el){
    if (!el) return 0;
    try {
      return Number(el.scrollLeft) || 0;
    } catch (_) {
      return 0;
    }
  }
  function scrollTargets(){
    var targets = [];
    function add(node){
      if (!node) return;
      for (var i=0; i<targets.length; i++) if (targets[i] === node) return;
      targets.push(node);
    }
    add(document.scrollingElement);
    add(document.documentElement);
    add(document.body);
    return targets;
  }
  function maxScrollLeft(){
    var targets = scrollTargets();
    var value = 0;
    for (var i=0; i<targets.length; i++) {
      value = Math.max(value, Number(targets[i].scrollLeft || 0));
    }
    return value;
  }
  function hasHorizontalScroll(){
    var targets = scrollTargets();
    for (var i=0; i<targets.length; i++) {
      if (targets[i].scrollWidth > targets[i].clientWidth + 1) return true;
    }
    return false;
  }
  function isScrollDeck(){
    var targets = scrollTargets();
    for (var i=0; i<targets.length; i++) {
      var candidate = targets[i];
      if (scrollOverflow(candidate) <= 1) continue;
      var mode = overflowMode(candidate);
      if (isScrollableOverflowMode(mode)) return true;
      if (isRootScrollContainer(candidate) && !isClippedOverflowMode(mode) && !rootScrollerClipped()) return true;
    }
    return false;
  }
  function findActiveByClass(list){
    for (var i=0; i<list.length; i++) {
      var cl = list[i].classList;
      if (cl && (cl.contains('is-active') || cl.contains('active') || cl.contains('current'))) return i;
    }
    return -1;
  }
  function findActiveByVisibility(list){
    for (var i=0; i<list.length; i++) {
      try {
        var cs = window.getComputedStyle(list[i]);
        if (cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0') return i;
      } catch (_) {}
    }
    return -1;
  }
  function activeIndex(list){
    if (!list || !list.length) return 0;
    if (isScrollDeck()) {
      var w = Math.max(1, window.innerWidth);
      return Math.max(0, Math.min(list.length - 1, Math.round(maxScrollLeft() / w)));
    }
    var byTransform = activeIndexFromTransform(list);
    if (byTransform >= 0) return byTransform;
    var byClass = findActiveByClass(list);
    if (byClass >= 0) return byClass;
    var byVis = findActiveByVisibility(list);
    if (byVis >= 0) return byVis;
    return 0;
  }
  function dispatchKey(key){
    // Try window first: many deck frameworks listen on both window and
    // document in capture phase for iframe focus resilience. Dispatching a
    // bubbling event at document hits the document listener and then the
    // window listener, turning one host "next" request into two slide moves.
    var init = { key: key, code: key, bubbles: true, cancelable: true, composed: true };
    var before = activeIndex(slides());
    try {
      window.dispatchEvent(new KeyboardEvent('keydown', init));
      window.dispatchEvent(new KeyboardEvent('keyup', init));
    } catch (_) {}
    if (activeIndex(slides()) !== before) return;
    try {
      document.dispatchEvent(new KeyboardEvent('keydown', init));
      document.dispatchEvent(new KeyboardEvent('keyup', init));
    } catch (_) {}
  }
  function pad2(n){ return (n < 10 ? '0' : '') + n; }
  function activeClassName(list){
    var names = ['active', 'is-active', 'current'];
    for (var n=0; n<names.length; n++) {
      for (var i=0; i<list.length; i++) {
        if (list[i].classList && list[i].classList.contains(names[n])) return names[n];
      }
    }
    return 'active';
  }
  function hasComputedHiddenSibling(list, active){
    if (active < 0) return false;
    for (var i=0; i<list.length; i++) {
      if (i === active) continue;
      try {
        var cs = window.getComputedStyle(list[i]);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return true;
      } catch (_) {}
    }
    return false;
  }
  function canSetActive(list){
    // A bare active-class marker is not enough to prove the host can drive the
    // deck by class mutation alone. Many generated decks keep that marker in
    // sync for counters / dots but move the visible slide via a translated
    // stage or track, so flipping classes in the host bridge updates the
    // reported slide index while leaving the canvas on the old page. Only
    // treat class-driven decks as directly mutable when inactive siblings are
    // actually hidden by computed visibility rules.
    var active = findActiveByClass(list);
    if (active >= 0 && hasComputedHiddenSibling(list, active)) return true;
    for (var i=0; i<list.length; i++) {
      if (list[i].style.display === 'none') return true;
      if (list[i].style.visibility === 'hidden') return true;
      if (list[i].hasAttribute('hidden')) return true;
    }
    return false;
  }
  function transformTrack(list){
    if (!list || !list.length) return null;
    var first = list[0];
    var node = first && first.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      try {
        var directSlides = 0;
        for (var i=0; i<node.children.length; i++) {
          if (node.children[i].classList && node.children[i].classList.contains('slide')) directSlides += 1;
        }
        var style = window.getComputedStyle(node);
        if (
          directSlides >= list.length &&
          (
            node.style.transform ||
            style.transform !== 'none' ||
            /\\b(?:flex|grid)\\b/i.test(style.display)
          )
        ) {
          return node;
        }
      } catch (_) {}
      node = node.parentElement;
    }
    return null;
  }
  function activeIndexFromTransform(list){
    var track = transformTrack(list);
    if (!track) return -1;
    var raw = track.style.transform || '';
    var match = raw.match(/translateX\\(\\s*(-?[0-9.]+)\\s*(vw|%)\\s*\\)/i);
    if (!match) return -1;
    var value = parseFloat(match[1]);
    if (!Number.isFinite(value)) return -1;
    return Math.max(0, Math.min(list.length - 1, Math.round(Math.abs(value) / 100)));
  }
  function transformGo(i){
    var list = slides();
    var track = transformTrack(list);
    if (!track) return false;
    var target = Math.max(0, Math.min(list.length - 1, i));
    var unit = /translateX\\(\\s*-?[0-9.]+\\s*%\\s*\\)/i.test(track.style.transform || '') ? '%' : 'vw';
    track.style.transform = 'translateX(' + (-target * 100) + unit + ')';
    updateDeckChrome(target, list.length);
    report();
    return true;
  }
  function updateDeckChrome(i, count){
    var cur = document.getElementById('deck-cur');
    var total = document.getElementById('deck-total');
    var prev = document.getElementById('deck-prev');
    var next = document.getElementById('deck-next');
    if (cur) cur.textContent = pad2(i + 1);
    if (total) total.textContent = pad2(count);
    if (prev) prev.toggleAttribute('disabled', i <= 0);
    if (next) next.toggleAttribute('disabled', i >= count - 1);
  }
  function setActive(i){
    var list = slides();
    if (!list.length) return false;
    var target = Math.max(0, Math.min(list.length - 1, i));
    var activeClass = activeClassName(list);
    var usesInlineDisplay = false;
    var usesInlineVisibility = false;
    var usesHidden = false;
    // Many reveal-animation decks (the frontend-slides family) gate their
    // staggered entrances on a SEPARATE \`.visible\` class — \`.slide.visible
    // .reveal { opacity: 1 }\` — that the deck's own show() adds alongside
    // \`.active\`. Driving navigation by flipping only the active class shows
    // the slide chrome but leaves every .reveal child stuck at opacity:0, so
    // the body renders blank. Mirror \`.visible\` in lock-step with the active
    // slide (only for decks that actually use it, so it is a no-op elsewhere).
    var usesVisibleClass = false;
    for (var j=0; j<list.length; j++) {
      usesInlineDisplay = usesInlineDisplay || list[j].style.display === 'none';
      usesInlineVisibility = usesInlineVisibility || list[j].style.visibility === 'hidden';
      usesHidden = usesHidden || list[j].hasAttribute('hidden');
      usesVisibleClass = usesVisibleClass || (list[j].classList && list[j].classList.contains('visible'));
    }
    for (var k=0; k<list.length; k++) {
      if (list[k].classList) {
        list[k].classList.remove('active', 'is-active', 'current');
        if (k === target) list[k].classList.add(activeClass);
        if (usesVisibleClass) list[k].classList.toggle('visible', k === target);
      }
      if (usesHidden) {
        if (k === target) list[k].removeAttribute('hidden');
        else list[k].setAttribute('hidden', '');
      }
      if (usesInlineDisplay && list[k].style) {
        list[k].style.display = k === target ? '' : 'none';
      }
      if (usesInlineVisibility && list[k].style) {
        list[k].style.visibility = k === target ? '' : 'hidden';
      }
    }
    updateDeckChrome(target, list.length);
    report();
    return true;
  }
  function scrollGo(i){
    var list = slides();
    var next = Math.max(0, Math.min(list.length - 1, i));
    var left = next * window.innerWidth;
    var targets = scrollTargets();
    for (var t=0; t<targets.length; t++) {
      try {
        targets[t].scrollTo({ left: left, behavior: 'smooth' });
      } catch (_) {
        try { targets[t].scrollLeft = left; } catch (__) {}
      }
    }
    setTimeout(report, 380);
  }
  function targetFor(action, list){
    var i = activeIndex(list);
    if (action === 'next') return i + 1;
    if (action === 'prev') return i - 1;
    if (action === 'first') return 0;
    if (action === 'last') return list.length - 1;
    return i;
  }
  function go(action){
    var list = slides();
    if (!list.length) return;
    var target = Math.max(0, Math.min(list.length - 1, targetFor(action, list)));
    if (isScrollDeck()) {
      scrollGo(target);
      return;
    }
    if (canSetActive(list) && setActive(target)) return;
    if (transformGo(target)) return;
    if (action === 'next') dispatchKey('ArrowRight');
    else if (action === 'prev') dispatchKey('ArrowLeft');
    else if (action === 'first') dispatchKey('Home');
    else if (action === 'last') dispatchKey('End');
    setTimeout(report, 280);
  }
  function gotoIndex(i){
    var list = slides();
    if (!list.length) return;
    var target = Math.max(0, Math.min(list.length - 1, i));
    if (isScrollDeck()) { scrollGo(target); return; }
    if (canSetActive(list) && setActive(target)) return;
    if (transformGo(target)) return;
    var current = activeIndex(list);
    var diff = target - current;
    if (!diff) { report(); return; }
    var key = diff > 0 ? 'ArrowRight' : 'ArrowLeft';
    var n = Math.abs(diff);
    for (var k = 0; k < n; k++) dispatchKey(key);
    setTimeout(report, 320);
  }
  var lastCommentTargetSlideIndex = -1;
  function report(){
    try {
      var list = slides();
      var i = activeIndex(list);
      var count = list.length;
      var progressWidth = count ? ((i + 1) / count * 100) + '%' : '0';
      updateDeckChrome(i, count);
      parent.postMessage({
        type: 'od:slide-state',
        active: i,
        count: count,
      }, '*');
      document.querySelectorAll('.slide-number').forEach(function(el){
        el.setAttribute('data-current',i+1); el.setAttribute('data-total',count);
      });
      document.querySelectorAll('.progress-bar>span,.deck-progress>span,.deck-progress .bar').forEach(function(el){
        el.style.width=progressWidth;
      });
      document.querySelectorAll('.deck-progress').forEach(function(el){
        if (el.querySelector('span,.bar')) return;
        el.style.width=progressWidth;
      });
      if (i !== lastCommentTargetSlideIndex) {
        lastCommentTargetSlideIndex = i;
        try {
          if (typeof window.__odScheduleCommentTargets === 'function') window.__odScheduleCommentTargets();
        } catch (_) {}
      }
    } catch (e) {}
  }
  window.__odDeckSlideState = function(){
    var list = slides();
    return { active: activeIndex(list), count: list.length };
  };
  function restoreInitialSlide(){
    if (didRestoreInitialSlide) { report(); return; }
    var list = slides();
    if (!list.length) return;
    didRestoreInitialSlide = true;
    gotoIndex(initialSlideIndex);
  }
  var odSlideMessageBeforeIndex = -1;
  var odDeckBridgeInstallingMessageListener = false;
  var odHasExternalSlideMessageListener = false;
  function odMaybeHandlesSlideMessages(listener) {
    try {
      var source = '';
      if (typeof listener === 'function') source = String(listener);
      else if (listener && typeof listener.handleEvent === 'function') source = String(listener.handleEvent);
      if (/\\bod:slide\\b/.test(source)) return true;
      return /slide/i.test(source) && /message/i.test(source);
    } catch (_) {
      return false;
    }
  }
  try {
    var odOriginalAddEventListener = window.addEventListener;
    window.addEventListener = function(type, listener, options) {
      if (
        type === 'message' &&
        !odDeckBridgeInstallingMessageListener &&
        odMaybeHandlesSlideMessages(listener)
      ) {
        odHasExternalSlideMessageListener = true;
      }
      return odOriginalAddEventListener.call(this, type, listener, options);
    };
  } catch (_) {}
  function addOdSlideMessageListener(listener, options) {
    odDeckBridgeInstallingMessageListener = true;
    try { window.addEventListener('message', listener, options); }
    finally { odDeckBridgeInstallingMessageListener = false; }
  }
  addOdSlideMessageListener(function(ev){
    var data = ev && ev.data;
    if (!data || data.type !== 'od:slide') return;
    var before = activeIndex(slides());
    odSlideMessageBeforeIndex = before;
    setTimeout(function(){
      if (activeIndex(slides()) !== before) report();
    }, 0);
  }, true);
  addOdSlideMessageListener(function(ev){
    var data = ev && ev.data;
    if (!data || data.type !== 'od:slide') return;
    var before = odSlideMessageBeforeIndex;
    odSlideMessageBeforeIndex = -1;
    function applyBridgeFallback() {
      var current = activeIndex(slides());
      if (data.action === 'go' && typeof data.index === 'number') {
        if (current === data.index) {
          report();
          return;
        }
        gotoIndex(data.index);
        return;
      }
      // Some generated decks ship their own od:slide listener. Let every
      // listener for this message event settle first; then, if the artifact
      // already moved from the captured index, report instead of applying the
      // same command again.
      if (before >= 0 && current !== before) {
        report();
        return;
      }
      go(data.action);
    }
    if (before >= 0 && activeIndex(slides()) !== before) {
      report();
      return;
    }
    if (odHasExternalSlideMessageListener) {
      setTimeout(applyBridgeFallback, 0);
      return;
    }
    applyBridgeFallback();
  });
  function ownDeckButton(id, action){
    var btn = document.getElementById(id);
    if (!btn || btn.__odDeckOwned) return;
    btn.__odDeckOwned = true;
    btn.addEventListener('click', function(e){
      e.preventDefault();
      e.stopImmediatePropagation();
      go(action);
    }, true);
  }
  ownDeckButton('deck-prev', 'prev');
  ownDeckButton('deck-next', 'next');
  // Report once on load and on every scroll-end so the host stays in sync.
  window.addEventListener('load', function(){ setTimeout(restoreInitialSlide, 200); });
  document.addEventListener('scroll', function(){
    clearTimeout(window.__odReportT);
    window.__odReportT = setTimeout(report, 120);
  }, { passive: true, capture: true });
  // Nudge the deck's own fit/resize listener after layout settles. Fixed-canvas
  // decks (e.g. ".canvas { width: 1920px }" + "transform: scale(...)") compute
  // their scale on first run, which fires when the iframe is still 0x0 in
  // sandboxed previews — the deck's fit() then resolves to scale(0) / scale(1)
  // and never recovers. Re-firing 'resize' lets the deck recompute, and a
  // ResizeObserver picks up later layout settles (zoom toggle, sidebar drag).
  function nudgeResize(){
    try { window.dispatchEvent(new Event('resize')); }
    catch (_) {}
  }
  // Aggressively nudge during the first second so the deck catches the
  // iframe's first non-zero size; bail out early once the iframe reports a
  // real width. Without this loop, fixed-canvas decks render at scale(0).
  function chaseFirstLayout(){
    var attempts = 0;
    function tick(){
      attempts += 1;
      var w = window.innerWidth;
      nudgeResize();
      if (w > 0 && attempts >= 2) return; // one extra nudge after first non-zero
      if (attempts < 30) setTimeout(tick, 50);
    }
    tick();
  }
  if (document.readyState === 'complete') chaseFirstLayout();
  else window.addEventListener('load', chaseFirstLayout);
  // Re-nudge whenever the iframe itself is resized by the host (e.g.
  // user toggles zoom, resizes the chat sidebar, exits Present).
  if (typeof ResizeObserver !== 'undefined') {
    try {
      var ro = new ResizeObserver(function(){ nudgeResize(); });
      ro.observe(document.documentElement);
    } catch (_) {}
  }
  // For class-toggle decks the deck's own keyboard handler updates classes
  // on the slide elements; an attribute observer translates that into the
  // host counter without depending on scroll events.
  function observeSlides(){
    var list = slides();
    if (!list.length) { setTimeout(observeSlides, 150); return; }
    try {
      var mo = new MutationObserver(function(){
        clearTimeout(window.__odReportT2);
        window.__odReportT2 = setTimeout(report, 60);
      });
      for (var i = 0; i < list.length; i++) {
        mo.observe(list[i], { attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden'] });
      }
    } catch (e) {}
    setTimeout(restoreInitialSlide, 100);
  }
  addOdSlideMessageListener(function(ev){
    var data = ev && ev.data;
    if (!data || data.type !== 'od:audit') return;
    var list = slides();
    var results = [];
    var host = document.createElement('div');
    // 克隆到带 deck-stage class 的隐藏容器里量,让 .deck-stage > .slide 规则仍命中
    host.className = 'deck-stage';
    host.style.cssText = 'position:absolute;left:-99999px;top:0;width:1920px;height:1080px;overflow:visible;visibility:hidden;pointer-events:none;';
    document.body.appendChild(host);
    for (var i = 0; i < list.length; i++) {
      var clone = list[i].cloneNode(true);
      if (clone.classList) clone.classList.add('active');
      clone.style.display = 'block';
      clone.removeAttribute('hidden');
      host.appendChild(clone);
      var collisions = [];
      try {
        var heads = clone.querySelectorAll(
          'h1, h2, h3, [class*="title"], [class*="heading"]');
        for (var h = 0; h < heads.length; h++) {
          var el = heads[h];
          var ox = Math.max(0, (el.scrollWidth || 0) - (el.clientWidth || 0));
          if (ox > 8) {
            var label = (el.tagName || '').toLowerCase();
            if (el.className) {
              label += '.' + String(el.className).trim().split(/\s+/)[0];
            }
            var text = (el.textContent || '').trim().slice(0, 40);
            collisions.push({
              label: label + (text ? ':' + text : ''),
              overflowX: ox
            });
          }
        }
      } catch (_) {}
      results.push({
        index: i,
        overflowY: Math.max(0, clone.scrollHeight - 1080),
        overflowX: Math.max(0, clone.scrollWidth - 1920),
        collisions: collisions
      });
      host.removeChild(clone);
    }
    document.body.removeChild(host);
    parent.postMessage({ type: 'od:audit-result', slides: results }, '*');
  });

  observeSlides();

})();</script>`
};
