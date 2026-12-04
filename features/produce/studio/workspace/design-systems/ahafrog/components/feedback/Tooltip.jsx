import React from 'react';
const css=(id,s)=>{if(typeof document!=='undefined'&&!document.getElementById(id)){const t=document.createElement('style');t.id=id;t.textContent=s;document.head.appendChild(t);}};
css('af-tooltip-css',`
.af-tooltip{position:relative;display:inline-flex}
.af-tooltip__bubble{position:absolute;bottom:calc(100% + 8px);left:50%;transform:translateX(-50%) translateY(4px);background:var(--ink-900);color:var(--cream-050);font-family:var(--font-body);font-size:var(--text-caption);font-weight:var(--weight-bold);padding:6px 10px;border-radius:var(--radius-sm);white-space:nowrap;opacity:0;pointer-events:none;transition:opacity var(--duration-quick) var(--ease-soft),transform var(--duration-quick) var(--ease-bounce);z-index:40}
.af-tooltip__bubble::after{content:'';position:absolute;top:100%;left:50%;transform:translateX(-50%);border:5px solid transparent;border-top-color:var(--ink-900)}
.af-tooltip:hover .af-tooltip__bubble,.af-tooltip:focus-within .af-tooltip__bubble{opacity:1;transform:translateX(-50%) translateY(0)}`);
export function Tooltip({label,children}){
  return <span className="af-tooltip">{children}<span className="af-tooltip__bubble" role="tooltip">{label}</span></span>;
}
