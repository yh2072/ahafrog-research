import React from 'react';
const css=(id,s)=>{if(typeof document!=='undefined'&&!document.getElementById(id)){const t=document.createElement('style');t.id=id;t.textContent=s;document.head.appendChild(t);}};
css('af-toast-css',`
.af-toast{display:flex;align-items:flex-start;gap:12px;background:var(--surface-card);border:var(--border-card);border-radius:var(--radius-lg);box-shadow:var(--shadow-float);padding:14px 16px;font-family:var(--font-body);color:var(--text-body);max-width:360px}
.af-toast__icon{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:800;flex:none}
.af-toast--success .af-toast__icon{background:var(--status-success-soft);color:var(--green-500)}
.af-toast--info .af-toast__icon{background:var(--status-info-soft);color:var(--aqua-400)}
.af-toast--warning .af-toast__icon{background:var(--status-warning-soft);color:#a8834b}
.af-toast--danger .af-toast__icon{background:var(--status-danger-soft);color:var(--coral-400)}
.af-toast__title{font-weight:var(--weight-bold);font-size:var(--text-body-md);margin:0}
.af-toast__desc{font-size:var(--text-body-sm);color:var(--text-soft);margin:2px 0 0}
.af-toast__x{border:none;background:none;cursor:pointer;color:var(--text-faint);font-size:16px;padding:2px;line-height:1;margin-left:auto}
.af-toast__x:hover{color:var(--text-body)}`);
const glyphs={success:'✓',info:'i',warning:'!',danger:'!'};
export function Toast({tone='info',title,description,onDismiss}){
  return <div className={`af-toast af-toast--${tone}`} role="status">
    <span className="af-toast__icon" aria-hidden="true">{glyphs[tone]}</span>
    <div><p className="af-toast__title">{title}</p>{description&&<p className="af-toast__desc">{description}</p>}</div>
    {onDismiss&&<button type="button" className="af-toast__x" aria-label="dismiss" onClick={onDismiss}>×</button>}
  </div>;
}
