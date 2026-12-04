import React from 'react';
const css=(id,s)=>{if(typeof document!=='undefined'&&!document.getElementById(id)){const t=document.createElement('style');t.id=id;t.textContent=s;document.head.appendChild(t);}};
css('af-badge-css',`
.af-badge{display:inline-flex;align-items:center;gap:6px;height:22px;padding:0 10px;border-radius:var(--radius-pill);font-family:var(--font-body);font-size:var(--text-caption);font-weight:var(--weight-bold)}
.af-badge__dot{width:6px;height:6px;border-radius:50%;background:currentColor}
.af-badge--success{background:var(--status-success-soft);color:var(--green-500)}
.af-badge--info{background:var(--status-info-soft);color:var(--aqua-400)}
.af-badge--warning{background:var(--status-warning-soft);color:#a8834b}
.af-badge--danger{background:var(--status-danger-soft);color:var(--coral-400)}
.af-badge--neutral{background:var(--surface-cream);color:var(--text-soft)}`);
export function Badge({tone='neutral',dot,children}){
  return <span className={`af-badge af-badge--${tone}`}>{dot&&<span className="af-badge__dot"></span>}{children}</span>;
}
