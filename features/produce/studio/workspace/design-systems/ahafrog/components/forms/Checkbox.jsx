import React from 'react';
const css=(id,s)=>{if(typeof document!=='undefined'&&!document.getElementById(id)){const t=document.createElement('style');t.id=id;t.textContent=s;document.head.appendChild(t);}};
css('af-check-css',`
.af-check{display:inline-flex;align-items:center;gap:10px;cursor:pointer;font-family:var(--font-body);font-size:var(--text-body-md);color:var(--text-body)}
.af-check--disabled{opacity:.5;cursor:not-allowed}
.af-check input{position:absolute;opacity:0;width:0;height:0}
.af-check__box{width:20px;height:20px;border-radius:7px;border:1.5px solid var(--sand-100);background:var(--surface-card);display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;color:transparent;transition:background var(--duration-quick) var(--ease-bounce),border-color var(--duration-quick) var(--ease-soft)}
.af-check:hover:not(.af-check--disabled) .af-check__box{border-color:var(--green-300)}
.af-check input:checked+.af-check__box{background:var(--accent-primary);border-color:var(--accent-primary);color:var(--ink-900)}
.af-check input:focus-visible+.af-check__box{box-shadow:var(--ring-focus)}`);
export function Checkbox({label,checked,onChange,disabled,...rest}){
  return <label className={`af-check${disabled?' af-check--disabled':''}`}>
    <input type="checkbox" checked={checked} onChange={onChange} disabled={disabled} {...rest}/>
    <span className="af-check__box" aria-hidden="true">✓</span>
    {label&&<span>{label}</span>}
  </label>;
}
