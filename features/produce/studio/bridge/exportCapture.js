/*
	Forked from Open Design (Apache-2.0).
	Source: references/open-design-content/bridge-src/srcdoc.ts injectExportCaptureBridge (~603-683)
	License text: chrome/content/zotero/studio/assets/LICENSE-open-design

	Delta from upstream:
	1. parent shim -- postMessage onto window (Zotero host listens on contentWindow).
*/

Ahafrog.Studio = Ahafrog.Studio || {};
Ahafrog.Studio.Bridge = Ahafrog.Studio.Bridge || {};

Ahafrog.Studio.Bridge.exportCapture = {
	placement: 'body-end',
	script: `<script data-od-export-capture-bridge>(function(){
  var parent = { postMessage: function (m, o) { window.postMessage(m, o || '*'); } };
  function raf(){ return new Promise(function(r){ requestAnimationFrame(function(){ r(); }); }); }
  function settle(){
    var fonts = (document.fonts && document.fonts.ready) ? document.fonts.ready.catch(function(){}) : Promise.resolve();
    var imgs = Promise.all(Array.prototype.slice.call(document.images||[]).map(function(img){
      if (img.complete) return Promise.resolve();
      return new Promise(function(r){ img.addEventListener('load', r, {once:true}); img.addEventListener('error', r, {once:true}); });
    }));
    return Promise.all([fonts, imgs]).then(raf).then(raf);
  }
  function deckState(){
    try { if (typeof window.__odDeckSlideState === 'function') return window.__odDeckSlideState(); } catch(_){}
    return { active: 0, count: 1 };
  }
  function navTo(index, delay){
    return new Promise(function(resolve){
      try { window.postMessage({ type:'od:slide', action:'go', index: index }, '*'); } catch(_){}
      var tries = 0;
      function check(){
        tries++;
        if (deckState().active === index || tries > 14) { resolve(); return; }
        setTimeout(check, 80);
      }
      setTimeout(check, Math.max(60, delay||0));
    });
  }
  function captureImage(deck){
    // Reuse the shared SVG-foreignObject renderer (injectSnapshotBridge). For a
    // deck the active slide fills the viewport, so a viewport capture IS the
    // slide; a non-deck page captures the full document.
    if (typeof window.__odCaptureSnapshot !== 'function') {
      return Promise.reject(new Error('snapshot renderer unavailable'));
    }
    return window.__odCaptureSnapshot({ full: !deck });
  }
  function notes(){
    var el = document.getElementById('speaker-notes');
    if (!el) return '';
    var t = el.textContent || '';
    try { var j = JSON.parse(t); if (Array.isArray(j)) return j; } catch(_){}
    return t.replace(/\\s+/g,' ').trim();
  }
  function send(msg){ try { parent.postMessage(msg, '*'); } catch(_){} }
  function run(req){
    var id = req.id;
    var deck = !!req.deck;
    var single = !!req.single;
    var delay = req.delay || 350;
    Promise.resolve().then(function(){
      var st = deckState();
      var total = (!single && deck && st.count > 1) ? st.count : 1;
      var notesAll = notes();
      function noteFor(i){ return Array.isArray(notesAll) ? (notesAll[i]||'') : (i===0 ? notesAll : ''); }
      var idx = 0;
      function step(){
        if (idx >= total){ send({ type:'od:export-capture:done', id:id, total: total }); return; }
        var i = idx;
        var navP = (!single && deck && total > 1) ? navTo(i, delay) : Promise.resolve();
        navP.then(settle).then(function(){
          try {
            captureImage(deck).then(function(img){
              send({ type:'od:export-capture:slide', id:id, index:i, total:total, dataUrl: img.dataUrl, w: img.w, h: img.h, notes: noteFor(i) });
              idx++; setTimeout(step, 0);
            }).catch(function(err){ send({ type:'od:export-capture:error', id:id, error: String(err && err.message || err) }); });
          } catch(err){ send({ type:'od:export-capture:error', id:id, error: String(err && err.message || err) }); }
        });
      }
      step();
    }).catch(function(err){
      send({ type:'od:export-capture:error', id:id, error: String(err && err.message || err) });
    });
  }
  window.addEventListener('message', function(ev){
    var data = ev && ev.data;
    if (!data || data.type !== 'od:export-capture' || !data.id) return;
    run(data);
  });
})();</script>`
};
