/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import React, { useEffect, useMemo, useRef } from 'react';
import { WalkthroughViz } from '../../../../common/walkthroughTypes.js';

function buildSrcDoc(): string {
  // Self-contained sandbox: no tone.js; minimal canvas for animate presets + simple SVG flow.
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
html,body{margin:0;padding:0;background:#1a1a1a;color:#f5f0e6;font:12px/1.4 system-ui,sans-serif;overflow:hidden}
#root{width:100%;height:100%;min-height:180px}
svg{width:100%;height:180px}
canvas{display:block;width:100%;height:180px}
.note{padding:12px;opacity:.8}
</style></head><body><div id="root"></div><script>
const root=document.getElementById('root');
function clear(){root.innerHTML='';}
function renderFlow(spec){
  clear();
  const nodes=spec.nodes||[], edges=spec.edges||[];
  const w=320,h=180;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 '+w+' '+h);
  const pos={};
  nodes.forEach((n,i)=>{
    const a=(i/Math.max(nodes.length,1))*Math.PI*2 - Math.PI/2;
    pos[n.id]={x:w/2+Math.cos(a)*70,y:h/2+Math.sin(a)*55,label:n.label};
  });
  edges.forEach(e=>{
    const a=pos[e.from],b=pos[e.to]; if(!a||!b) return;
    const line=document.createElementNS('http://www.w3.org/2000/svg','line');
    line.setAttribute('x1',a.x); line.setAttribute('y1',a.y);
    line.setAttribute('x2',b.x); line.setAttribute('y2',b.y);
    line.setAttribute('stroke','#c9b896'); line.setAttribute('stroke-width','1.5');
    svg.appendChild(line);
  });
  nodes.forEach(n=>{
    const p=pos[n.id]; if(!p) return;
    const c=document.createElementNS('http://www.w3.org/2000/svg','circle');
    c.setAttribute('cx',p.x); c.setAttribute('cy',p.y); c.setAttribute('r','14');
    c.setAttribute('fill','#2a2a2a'); c.setAttribute('stroke','#ffe566');
    svg.appendChild(c);
    const t=document.createElementNS('http://www.w3.org/2000/svg','text');
    t.setAttribute('x',p.x); t.setAttribute('y',p.y+4); t.setAttribute('text-anchor','middle');
    t.setAttribute('fill','#f5f0e6'); t.setAttribute('font-size','9');
    t.textContent=(n.label||n.id).slice(0,10);
    svg.appendChild(t);
  });
  root.appendChild(svg);
}
let animTimer=null;
function renderAnimate(spec){
  clear();
  if(animTimer){cancelAnimationFrame(animTimer); animTimer=null;}
  const scene=(spec.scenes&&spec.scenes[0])||null;
  if(!scene){root.innerHTML='<div class="note">No scenes</div>'; return;}
  const canvas=document.createElement('canvas'); canvas.width=320; canvas.height=180;
  root.appendChild(canvas);
  const ctx=canvas.getContext('2d');
  let t=0;
  const draw=scene.draw;
  const label=scene.label||draw;
  function frame(){
    t+=1;
    ctx.fillStyle='#1a1a1a'; ctx.fillRect(0,0,320,180);
    ctx.fillStyle='#f5f0e6'; ctx.fillText(label,12,18);
    if(draw==='pointer-scan'){
      const x=20+((t*3)%280);
      ctx.fillStyle='#ffe566'; ctx.fillRect(x,80,8,40);
      ctx.strokeStyle='#c9b896'; ctx.strokeRect(20,70,280,60);
    } else if(draw==='stack-push'){
      const n=1+Math.floor((t/20)%5);
      for(let i=0;i<n;i++){
        ctx.fillStyle='#2a2a2a'; ctx.strokeStyle='#ffe566';
        ctx.fillRect(120,140-i*22,80,18); ctx.strokeRect(120,140-i*22,80,18);
      }
    } else if(draw==='tensor-batch'){
      const cols=4, rows=3;
      for(let r=0;r<rows;r++) for(let c=0;c<cols;c++){
        const on=((t/10)+c+r)%6<3;
        ctx.fillStyle=on?'#ffe566':'#333';
        ctx.fillRect(60+c*50,50+r*35,36,28);
      }
    } else {
      ctx.fillText('Unknown preset',12,40);
    }
    animTimer=requestAnimationFrame(frame);
  }
  frame();
}
window.addEventListener('message',(ev)=>{
  const data=ev.data||{};
  if(data.type!=='ahafrog-walkthrough-viz') return;
  try{
    if(data.kind==='flow') renderFlow(data.spec||{});
    else if(data.kind==='animate') renderAnimate(data.spec||{});
    else { clear(); root.innerHTML='<div class="note">Unsupported viz</div>'; }
  }catch(e){ clear(); root.innerHTML='<div class="note">Viz error</div>'; }
});
</script></body></html>`;
}

export const VizHost = ({ viz }: {viz: WalkthroughViz | undefined;}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const srcDoc = useMemo(() => buildSrcDoc(), []);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !viz) return;
    const post = () => {
      iframe.contentWindow?.postMessage({
        type: 'ahafrog-walkthrough-viz',
        kind: viz.kind,
        spec: viz.spec
      }, '*');
    };
    iframe.addEventListener('load', post);
    post();
    return () => iframe.removeEventListener('load', post);
  }, [viz]);

  if (!viz) {
    return <div className="ahafrog-text-xs ahafrog-opacity-70 ahafrog-p-2">No visualization for this step.</div>;
  }

  return (
    <iframe
      ref={iframeRef}
      title="Walkthrough visualization"
      sandbox="allow-scripts"
      srcDoc={srcDoc}
      className="ahafrog-w-full ahafrog-border ahafrog-border-ahafrog-border-2 ahafrog-rounded"
      style={{ height: 180, background: '#1a1a1a' }} />);


};