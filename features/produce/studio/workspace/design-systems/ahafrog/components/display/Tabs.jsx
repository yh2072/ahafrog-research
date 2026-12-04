import React from 'react';
const css=(id,s)=>{if(typeof document!=='undefined'&&!document.getElementById(id)){const t=document.createElement('style');t.id=id;t.textContent=s;document.head.appendChild(t);}};
css('af-tabs-css',`
.af-tabs{display:inline-flex;gap:4px;background:var(--surface-cream);border-radius:var(--radius-pill);padding:4px;font-family:var(--font-body)}
.af-tabs__tab{border:none;cursor:pointer;background:transparent;height:32px;padding:0 16px;border-radius:var(--radius-pill);font:inherit;font-size:var(--text-body-sm);font-weight:var(--weight-bold);color:var(--text-soft);transition:background var(--duration-quick) var(--ease-soft),color var(--duration-quick) var(--ease-soft)}
.af-tabs__tab:hover{color:var(--text-body)}
.af-tabs__tab:focus-visible{outline:none;box-shadow:var(--ring-focus)}
.af-tabs__tab--active{background:var(--surface-card);color:var(--text-body);box-shadow:var(--shadow-card)}`);
export function Tabs({items=[],activeId,onChange}){
  return <div className="af-tabs" role="tablist">
    {items.map(it=><button key={it.id} type="button" role="tab" aria-selected={it.id===activeId} className={`af-tabs__tab${it.id===activeId?' af-tabs__tab--active':''}`} onClick={()=>onChange&&onChange(it.id)}>{it.label}</button>)}
  </div>;
}
