import React from 'react';
const css=(id,s)=>{if(typeof document!=='undefined'&&!document.getElementById(id)){const t=document.createElement('style');t.id=id;t.textContent=s;document.head.appendChild(t);}};
css('af-tag-css',`
.af-tag{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px;border-radius:var(--radius-pill);font-family:var(--font-body);font-size:var(--text-body-sm);font-weight:var(--weight-bold);color:var(--text-body)}
.af-tag--mint{background:var(--green-100)}.af-tag--blush{background:var(--pink-050)}.af-tag--sky{background:var(--aqua-200)}.af-tag--lilac{background:var(--lilac-050)}.af-tag--cream{background:var(--cream-100)}.af-tag--peach{background:var(--peach-050)}
.af-tag__x{border:none;background:none;cursor:pointer;font:inherit;color:var(--text-faint);padding:0;line-height:1;font-size:15px}
.af-tag__x:hover{color:var(--text-body)}`);
export function Tag({color='mint',onRemove,children}){
  return <span className={`af-tag af-tag--${color}`}>{children}{onRemove&&<button type="button" className="af-tag__x" aria-label="remove" onClick={onRemove}>×</button>}</span>;
}
