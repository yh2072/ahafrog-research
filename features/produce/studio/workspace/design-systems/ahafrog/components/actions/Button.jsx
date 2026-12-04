import React from 'react';
const css=(id,s)=>{if(typeof document!=='undefined'&&!document.getElementById(id)){const t=document.createElement('style');t.id=id;t.textContent=s;document.head.appendChild(t);}};
css('af-btn-css',`
.af-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;font-family:var(--font-body);font-weight:var(--weight-bold);border-radius:var(--radius-pill);border:1.5px solid transparent;cursor:pointer;color:var(--text-body);transition:background var(--duration-quick) var(--ease-soft),transform var(--duration-quick) var(--ease-bounce),box-shadow var(--duration-quick) var(--ease-soft)}
.af-btn:hover:not(:disabled){transform:translateY(-1px)}
.af-btn:active:not(:disabled){transform:translateY(0);box-shadow:var(--shadow-press)}
.af-btn:focus-visible{outline:none;box-shadow:var(--ring-focus)}
.af-btn:disabled{opacity:.45;cursor:not-allowed}
.af-btn--sm{height:var(--control-h-sm);padding:0 14px;font-size:var(--text-body-sm)}
.af-btn--md{height:var(--control-h-md);padding:0 20px;font-size:var(--text-body-md)}
.af-btn--lg{height:var(--control-h-lg);padding:0 26px;font-size:16px}
.af-btn--primary{background:var(--accent-primary)}
.af-btn--primary:hover:not(:disabled){background:var(--accent-primary-hover)}
.af-btn--secondary{background:var(--accent-secondary)}
.af-btn--secondary:hover:not(:disabled){background:var(--pink-100)}
.af-btn--outline{background:var(--surface-card);border-color:var(--sand-100)}
.af-btn--outline:hover:not(:disabled){background:var(--surface-cream)}
.af-btn--ghost{background:transparent}
.af-btn--ghost:hover:not(:disabled){background:var(--surface-mint)}
.af-btn--danger{background:var(--status-danger);color:var(--text-on-accent)}
.af-btn--danger:hover:not(:disabled){background:var(--coral-400)}`);
export function Button({variant='primary',size='md',iconLeft,iconRight,disabled,children,...rest}){
  return <button type="button" className={`af-btn af-btn--${variant} af-btn--${size}`} disabled={disabled} {...rest}>{iconLeft}{children}{iconRight}</button>;
}
