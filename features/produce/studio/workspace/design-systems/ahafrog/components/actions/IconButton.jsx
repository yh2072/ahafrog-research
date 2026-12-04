import React from 'react';
const css=(id,s)=>{if(typeof document!=='undefined'&&!document.getElementById(id)){const t=document.createElement('style');t.id=id;t.textContent=s;document.head.appendChild(t);}};
css('af-iconbtn-css',`
.af-iconbtn{display:inline-flex;align-items:center;justify-content:center;border-radius:var(--radius-pill);border:1.5px solid transparent;cursor:pointer;color:var(--text-body);background:var(--surface-card);transition:background var(--duration-quick) var(--ease-soft),transform var(--duration-quick) var(--ease-bounce)}
.af-iconbtn:hover:not(:disabled){transform:translateY(-1px)}
.af-iconbtn:active:not(:disabled){transform:none;box-shadow:var(--shadow-press)}
.af-iconbtn:focus-visible{outline:none;box-shadow:var(--ring-focus)}
.af-iconbtn:disabled{opacity:.45;cursor:not-allowed}
.af-iconbtn--sm{width:var(--control-h-sm);height:var(--control-h-sm)}
.af-iconbtn--md{width:var(--control-h-md);height:var(--control-h-md)}
.af-iconbtn--lg{width:var(--control-h-lg);height:var(--control-h-lg)}
.af-iconbtn--primary{background:var(--accent-primary)}
.af-iconbtn--primary:hover:not(:disabled){background:var(--accent-primary-hover)}
.af-iconbtn--secondary{background:var(--accent-secondary)}
.af-iconbtn--secondary:hover:not(:disabled){background:var(--pink-100)}
.af-iconbtn--outline{border-color:var(--sand-100)}
.af-iconbtn--outline:hover:not(:disabled){background:var(--surface-cream)}
.af-iconbtn--ghost{background:transparent}
.af-iconbtn--ghost:hover:not(:disabled){background:var(--surface-mint)}`);
export function IconButton({variant='outline',size='md',label,children,disabled,...rest}){
  return <button type="button" aria-label={label} title={label} className={`af-iconbtn af-iconbtn--${variant} af-iconbtn--${size}`} disabled={disabled} {...rest}>{children}</button>;
}
