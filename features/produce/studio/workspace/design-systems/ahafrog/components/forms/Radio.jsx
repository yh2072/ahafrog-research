import React from 'react';
const css=(id,s)=>{if(typeof document!=='undefined'&&!document.getElementById(id)){const t=document.createElement('style');t.id=id;t.textContent=s;document.head.appendChild(t);}};
css('af-radio-css',`
.af-radio{display:inline-flex;align-items:center;gap:10px;cursor:pointer;font-family:var(--font-body);font-size:var(--text-body-md);color:var(--text-body)}
.af-radio--disabled{opacity:.5;cursor:not-allowed}
.af-radio input{position:absolute;opacity:0;width:0;height:0}
.af-radio__dot{width:20px;height:20px;border-radius:50%;border:1.5px solid var(--sand-100);background:var(--surface-card);display:inline-flex;align-items:center;justify-content:center;transition:border-color var(--duration-quick) var(--ease-soft)}
.af-radio__dot::after{content:'';width:10px;height:10px;border-radius:50%;background:var(--accent-primary);transform:scale(0);transition:transform var(--duration-quick) var(--ease-bounce)}
.af-radio:hover:not(.af-radio--disabled) .af-radio__dot{border-color:var(--green-300)}
.af-radio input:checked+.af-radio__dot{border-color:var(--accent-primary)}
.af-radio input:checked+.af-radio__dot::after{transform:scale(1)}
.af-radio input:focus-visible+.af-radio__dot{box-shadow:var(--ring-focus)}`);
export function Radio({label,checked,onChange,name,value,disabled,...rest}){
  return <label className={`af-radio${disabled?' af-radio--disabled':''}`}>
    <input type="radio" name={name} value={value} checked={checked} onChange={onChange} disabled={disabled} {...rest}/>
    <span className="af-radio__dot" aria-hidden="true"></span>
    {label&&<span>{label}</span>}
  </label>;
}
