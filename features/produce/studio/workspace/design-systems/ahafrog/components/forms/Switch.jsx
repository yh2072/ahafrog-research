import React from 'react';
const css=(id,s)=>{if(typeof document!=='undefined'&&!document.getElementById(id)){const t=document.createElement('style');t.id=id;t.textContent=s;document.head.appendChild(t);}};
css('af-switch-css',`
.af-switch{display:inline-flex;align-items:center;gap:10px;cursor:pointer;font-family:var(--font-body);font-size:var(--text-body-md);color:var(--text-body)}
.af-switch--disabled{opacity:.5;cursor:not-allowed}
.af-switch input{position:absolute;opacity:0;width:0;height:0}
.af-switch__track{width:42px;height:24px;border-radius:var(--radius-pill);background:var(--sand-100);padding:3px;box-sizing:border-box;transition:background var(--duration-normal) var(--ease-soft);display:inline-flex}
.af-switch__thumb{width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(65,75,54,.25);transition:transform var(--duration-normal) var(--ease-bounce)}
.af-switch input:checked+.af-switch__track{background:var(--accent-primary)}
.af-switch input:checked+.af-switch__track .af-switch__thumb{transform:translateX(18px)}
.af-switch input:focus-visible+.af-switch__track{box-shadow:var(--ring-focus)}`);
export function Switch({label,checked,onChange,disabled,...rest}){
  return <label className={`af-switch${disabled?' af-switch--disabled':''}`}>
    <input type="checkbox" role="switch" checked={checked} onChange={onChange} disabled={disabled} {...rest}/>
    <span className="af-switch__track" aria-hidden="true"><span className="af-switch__thumb"></span></span>
    {label&&<span>{label}</span>}
  </label>;
}
