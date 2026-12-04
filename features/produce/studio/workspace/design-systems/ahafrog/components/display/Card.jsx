import React from 'react';
const css=(id,s)=>{if(typeof document!=='undefined'&&!document.getElementById(id)){const t=document.createElement('style');t.id=id;t.textContent=s;document.head.appendChild(t);}};
css('af-card-css',`
.af-card{background:var(--surface-card);border:var(--border-card);border-radius:var(--radius-lg);box-shadow:var(--shadow-card);overflow:hidden;font-family:var(--font-body);color:var(--text-body)}
.af-card__strip{height:12px}
.af-card__illo{width:100%;display:block;object-fit:cover}
.af-card__body{padding:var(--space-5)}
.af-card__title{font-family:var(--font-display);font-weight:var(--weight-heading);font-size:var(--text-h4);margin:0}
.af-card__subtitle{font-size:var(--text-body-sm);color:var(--text-soft);margin:4px 0 0}
.af-card__children{margin-top:var(--space-3);font-size:var(--text-body-md);line-height:var(--leading-body)}
.af-card__children:first-child{margin-top:0}
.af-card__footer{padding:var(--space-3) var(--space-5);border-top:1.5px solid var(--border-soft);background:var(--cream-000);display:flex;gap:var(--space-2);align-items:center}`);
export function Card({title,subtitle,pattern='none',illustration,footer,children,style}){
  return <div className="af-card" style={style}>
    {pattern!=='none'&&<div className={`af-card__strip pattern-${pattern}`} style={{'--gingham-size':'16px'}}></div>}
    {illustration&&<img className="af-card__illo" src={illustration} alt=""/>}
    <div className="af-card__body">
      {title&&<h3 className="af-card__title">{title}</h3>}
      {subtitle&&<p className="af-card__subtitle">{subtitle}</p>}
      {children&&<div className="af-card__children">{children}</div>}
    </div>
    {footer&&<div className="af-card__footer">{footer}</div>}
  </div>;
}
