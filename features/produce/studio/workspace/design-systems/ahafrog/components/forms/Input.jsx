import React from 'react';
const css=(id,s)=>{if(typeof document!=='undefined'&&!document.getElementById(id)){const t=document.createElement('style');t.id=id;t.textContent=s;document.head.appendChild(t);}};
css('af-field-css',`
.af-field{display:flex;flex-direction:column;gap:6px;font-family:var(--font-body)}
.af-field__label{font-size:var(--text-body-sm);font-weight:var(--weight-bold);color:var(--text-body)}
.af-field__hint{font-size:var(--text-caption);color:var(--text-faint)}
.af-field__hint--error{color:var(--coral-400);font-weight:var(--weight-bold)}
.af-input{display:flex;align-items:center;gap:8px;background:var(--surface-card);border:var(--border-control);border-radius:var(--radius-pill);padding:0 16px;transition:border-color var(--duration-quick) var(--ease-soft),box-shadow var(--duration-quick) var(--ease-soft)}
.af-input:focus-within{border-color:var(--focus-ring);box-shadow:var(--ring-focus)}
.af-input--error{border-color:var(--coral-300)}
.af-input--disabled{background:var(--surface-cream);opacity:.6}
.af-input--sm{height:var(--control-h-sm)}.af-input--md{height:var(--control-h-md)}.af-input--lg{height:var(--control-h-lg)}
.af-input input{flex:1;min-width:0;border:none;outline:none;background:transparent;font:inherit;font-size:var(--text-body-md);color:var(--text-body)}
.af-input input::placeholder{color:var(--ink-300)}
.af-input__affix{color:var(--text-faint);font-size:var(--text-body-sm);display:inline-flex}`);
export function Input({label,hint,error,size='md',prefix,suffix,disabled,id,...rest}){
  const uid=React.useId(),inputId=id||uid;
  return <label className="af-field" htmlFor={inputId}>
    {label&&<span className="af-field__label">{label}</span>}
    <span className={`af-input af-input--${size}${error?' af-input--error':''}${disabled?' af-input--disabled':''}`}>
      {prefix&&<span className="af-input__affix">{prefix}</span>}
      <input id={inputId} disabled={disabled} {...rest}/>
      {suffix&&<span className="af-input__affix">{suffix}</span>}
    </span>
    {(error||hint)&&<span className={`af-field__hint${error?' af-field__hint--error':''}`}>{error||hint}</span>}
  </label>;
}
