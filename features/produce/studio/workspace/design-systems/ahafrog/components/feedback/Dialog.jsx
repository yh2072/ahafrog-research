import React from 'react';
const css=(id,s)=>{if(typeof document!=='undefined'&&!document.getElementById(id)){const t=document.createElement('style');t.id=id;t.textContent=s;document.head.appendChild(t);}};
css('af-dialog-css',`
.af-dialog__scrim{position:fixed;inset:0;background:rgba(65,75,54,.35);display:flex;align-items:center;justify-content:center;padding:24px;z-index:50}
.af-dialog{background:var(--surface-card);border-radius:var(--radius-xl);box-shadow:var(--shadow-float);max-width:420px;width:100%;padding:var(--space-6);font-family:var(--font-body);color:var(--text-body);position:relative;animation:af-dialog-in var(--duration-normal) var(--ease-bounce)}
@keyframes af-dialog-in{from{transform:scale(.92);opacity:0}to{transform:scale(1);opacity:1}}
.af-dialog__title{font-family:var(--font-display);font-weight:var(--weight-heading);font-size:var(--text-h3);margin:0 24px 8px 0}
.af-dialog__body{font-size:var(--text-body-md);line-height:var(--leading-body);color:var(--text-soft)}
.af-dialog__footer{display:flex;justify-content:flex-end;gap:var(--space-2);margin-top:var(--space-6)}
.af-dialog__close{position:absolute;top:16px;right:16px;border:none;background:var(--surface-cream);width:28px;height:28px;border-radius:50%;cursor:pointer;font-size:15px;color:var(--text-soft);line-height:1}
.af-dialog__close:hover{background:var(--peach-050);color:var(--text-body)}`);
export function Dialog({open,onClose,title,footer,children}){
  if(!open)return null;
  return <div className="af-dialog__scrim" onClick={e=>{if(e.target===e.currentTarget&&onClose)onClose();}}>
    <div className="af-dialog" role="dialog" aria-modal="true" aria-label={title}>
      {onClose&&<button type="button" className="af-dialog__close" aria-label="close" onClick={onClose}>×</button>}
      {title&&<h3 className="af-dialog__title">{title}</h3>}
      <div className="af-dialog__body">{children}</div>
      {footer&&<div className="af-dialog__footer">{footer}</div>}
    </div>
  </div>;
}
