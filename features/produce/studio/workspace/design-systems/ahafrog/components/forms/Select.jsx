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
css('af-select-css',`
.af-select{position:relative;display:flex;align-items:center;background:var(--surface-card);border:var(--border-control);border-radius:var(--radius-pill);transition:border-color var(--duration-quick) var(--ease-soft),box-shadow var(--duration-quick) var(--ease-soft)}
.af-select:focus-within{border-color:var(--focus-ring);box-shadow:var(--ring-focus)}
.af-select--disabled{background:var(--surface-cream);opacity:.6}
.af-select--sm{height:var(--control-h-sm)}.af-select--md{height:var(--control-h-md)}.af-select--lg{height:var(--control-h-lg)}
.af-select select{appearance:none;-webkit-appearance:none;width:100%;height:100%;border:none;outline:none;background:transparent;font-family:var(--font-body);font-size:var(--text-body-md);color:var(--text-body);padding:0 36px 0 16px;cursor:pointer}
.af-select__chev{position:absolute;right:14px;pointer-events:none;color:var(--text-faint);font-size:12px}`);
export function Select({label,hint,error,size='md',options=[],disabled,id,...rest}){
  const uid=React.useId(),selId=id||uid;
  return <label className="af-field" htmlFor={selId}>
    {label&&<span className="af-field__label">{label}</span>}
    <span className={`af-select af-select--${size}${disabled?' af-select--disabled':''}`}>
      <select id={selId} disabled={disabled} {...rest}>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>
      <span className="af-select__chev">▼</span>
    </span>
    {(error||hint)&&<span className={`af-field__hint${error?' af-field__hint--error':''}`}>{error||hint}</span>}
  </label>;
}
