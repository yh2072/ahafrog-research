/*
	流式预览免刷新桥:宿主把新合并出的 slide section 直接 post 进活预览,
	不再逐页整 iframe reload。文件照常落盘,最终态仍走 reload 校准。

	DOMParser 解析出的节点脚本惰性 -- 流式阶段不执行模型脚本,正合适;
	最终 reload 后框架脚本才正常跑一遍。
*/

Ahafrog.Studio = Ahafrog.Studio || {};
Ahafrog.Studio.Bridge = Ahafrog.Studio.Bridge || {};

Ahafrog.Studio.Bridge.preview = {
	placement: 'body-end',

	script: `<script data-od-preview-bridge>(function(){
  window.addEventListener('message', function(ev){
    var data = ev && ev.data;
    if (!data || data.type !== 'od:preview-slides' || !Array.isArray(data.slides)) return;
    var stage = document.getElementById('deck-stage') || document.querySelector('.deck-stage');
    if (!stage) return;
    try {
      // 不能给字符串加 body 收尾标签 -- 注入器按该字面量找落点,
      // 脚本里出现它会把后续桥插进本脚本中间。裸 section 一样会被
      // DOMParser 放进 doc.body。
      var doc = new DOMParser().parseFromString(
        data.slides.join(''), 'text/html');
      var incoming = doc.body ? doc.body.querySelectorAll('section') : [];
      if (!incoming.length) return;
      var current = stage.querySelectorAll(':scope > section.slide');
      for (var i = 0; i < incoming.length; i++) {
        var node = document.importNode(incoming[i], true);
        if (current[i]) stage.replaceChild(node, current[i]);
        else stage.appendChild(node);
      }
      var active = stage.querySelector(':scope > section.slide.active');
      if (!active) {
        var first = stage.querySelector(':scope > section.slide');
        if (first && first.classList) first.classList.add('active');
      }
      window.postMessage({ type: 'od:preview-applied', count: incoming.length }, '*');
    } catch (e) {}
  });
})();</script>`
};
