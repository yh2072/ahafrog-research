/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import React, { useEffect, useState } from 'react';
import { useAccessor } from '../util/services.js';
import { VizHost } from './VizHost.js';

type Tab = 'code' | 'flow' | 'animate';

export const WalkthroughFocusCard = () => {
  const accessor = useAccessor();
  const wt = accessor.get('ICodeWalkthroughService');
  const learn = accessor.get('IRepoLearnService');
  const [tick, setTick] = useState(0);
  const [tab, setTab] = useState<Tab>('code');

  const active = wt.getActive();
  const activeStepId = active?.activeStepId ?? null;
  const walkthroughId = active?.walkthroughId ?? null;

  useEffect(() => {
    const d = wt.onDidChangeActive(() => setTick((t) => t + 1));
    return () => d.dispose();
  }, [wt]);

  useEffect(() => {
    setTab('code');
  }, [activeStepId, walkthroughId]);

  void tick;
  if (!active || active.dismissed || !active.hunks.length) return null;

  const idx = Math.max(0, active.hunks.findIndex((h) => h.id === active.activeStepId));
  const hunk = active.hunks[idx] || active.hunks[0];
  const n = active.hunks.length;
  const fileName = hunk.filePath?.split(/[/\\]/).pop();
  const pathLabel = fileName ?
  `${fileName}${hunk.startLine ? ` · L${hunk.startLine}${hunk.endLine && hunk.endLine !== hunk.startLine ? `–${hunk.endLine}` : ''}` : ''}` :
  hunk.language ? `${hunk.language} snippet` : 'untitled snippet';

  const hasFlow = hunk.viz?.kind === 'flow';
  const hasAnimate = hunk.viz?.kind === 'animate';
  const codePreview = (hunk.code || '').trim();
  const whyText = hunk.why || (
  hunk.enrichState === 'loading' ? 'Enriching…' : null) || (
  active.enrichError ? active.enrichError : null) ||
  '—';

  const openTab = (t: Tab) => {
    if (t === 'flow' && !hasFlow) return;
    if (t === 'animate' && !hasAnimate) return;
    setTab(t);
  };

  return (
    <div
      className="ahafrog-scope ahafrog-fixed ahafrog-z-[1000] ahafrog-text-ahafrog-fg-1"
      style={{
        right: 24,
        bottom: 24,
        width: 360,
        maxWidth: 'min(360px, calc(100vw - 48px))',
        pointerEvents: 'auto'
      }}>

			<div className="ahafrog-rounded-lg ahafrog-shadow-lg ahafrog-border ahafrog-border-ahafrog-border-1 ahafrog-bg-ahafrog-bg-2 ahafrog-p-3">
				<div className="ahafrog-flex ahafrog-items-start ahafrog-justify-between ahafrog-gap-2 ahafrog-mb-1">
					<strong className="ahafrog-text-sm ahafrog-leading-snug ahafrog-break-words">
						{idx + 1} / {n} · {hunk.title || 'Step'}
					</strong>
					<button type="button" className="ahafrog-opacity-70 hover:ahafrog-opacity-100 ahafrog-text-sm ahafrog-shrink-0" onClick={() => wt.dismiss()} aria-label="Dismiss">✕</button>
				</div>
				<div className="ahafrog-text-xs ahafrog-opacity-80 ahafrog-mb-2 ahafrog-min-h-[2.5em] ahafrog-leading-snug">
					{whyText}
				</div>
				{hunk.citations?.length ?
        <div className="ahafrog-flex ahafrog-gap-1 ahafrog-flex-wrap ahafrog-mb-2">
						{hunk.citations.map((c, i) =>
          <button
            key={i}
            type="button"
            className="ahafrog-text-[10px] ahafrog-px-1.5 ahafrog-py-0.5 ahafrog-rounded ahafrog-border ahafrog-border-ahafrog-border-2 ahafrog-opacity-90 hover:ahafrog-opacity-100"
            title={c.quote ?? c.label}
            onClick={() => learn.navigateCitation(c)}>
            📄 {c.label}</button>
          )}
					</div> :
        null}
				<div className="ahafrog-text-[10px] ahafrog-opacity-60 ahafrog-mb-2 ahafrog-flex ahafrog-justify-between ahafrog-gap-2">
					<span className="ahafrog-truncate">{pathLabel}</span>
					<span className="ahafrog-shrink-0">{hunk.status}</span>
				</div>
				<div className="ahafrog-flex ahafrog-gap-1 ahafrog-mb-2 ahafrog-text-xs">
					{(['code', 'flow', 'animate'] as Tab[]).map((t) => {
            const disabled = t === 'flow' && !hasFlow || t === 'animate' && !hasAnimate;
            return (
              <button
                key={t}
                type="button"
                disabled={disabled}
                title={disabled ? `No ${t} viz for this step` : undefined}
                className={`ahafrog-px-2 ahafrog-py-0.5 ahafrog-rounded ahafrog-border ${tab === t ? "ahafrog-border-ahafrog-border-1 ahafrog-bg-ahafrog-bg-1" : "ahafrog-border-transparent ahafrog-opacity-70"} ${disabled ? "ahafrog-opacity-35 ahafrog-cursor-not-allowed" : ""}`}
                onClick={() => openTab(t)}>

								{t === 'code' ? 'Code' : t === 'flow' ? 'Flow' : 'Animate'}
							</button>);

          })}
				</div>
				{tab === 'flow' && hasFlow && <VizHost viz={hunk.viz} />}
				{tab === 'animate' && hasAnimate && <VizHost viz={hunk.viz} />}
				{tab === 'code' &&
        <pre
          className="ahafrog-text-[11px] ahafrog-leading-snug ahafrog-font-mono ahafrog-whitespace-pre-wrap ahafrog-break-words ahafrog-rounded ahafrog-border ahafrog-border-ahafrog-border-2 ahafrog-bg-ahafrog-bg-1 ahafrog-p-2 ahafrog-max-h-[200px] ahafrog-overflow-auto"
          aria-label="Step code">

						{codePreview || '(empty)'}
					</pre>
        }
				<div className="ahafrog-flex ahafrog-gap-2 ahafrog-mt-2">
					<button type="button" className="ahafrog-px-2 ahafrog-py-1 ahafrog-text-xs ahafrog-rounded ahafrog-border ahafrog-border-ahafrog-border-2" onClick={() => wt.prev()} aria-label="Previous step">←</button>
					<button type="button" className="ahafrog-px-2 ahafrog-py-1 ahafrog-text-xs ahafrog-rounded ahafrog-border ahafrog-border-ahafrog-border-2" onClick={() => wt.next()} aria-label="Next step">→</button>
					{active.source?.kind === 'learn' &&
          <button
            type="button"
            className="ahafrog-px-2 ahafrog-py-1 ahafrog-text-xs ahafrog-rounded ahafrog-border ahafrog-border-ahafrog-border-2 ahafrog-ml-auto"
            onClick={() => {
              const src = active.source;
              if (src?.kind === 'learn') learn.exportNodeToZotero(src.nodeId).catch((e: unknown) => alert(String(e)));
            }}>
            Export to Zotero</button>
          }
				</div>
			</div>
		</div>);

};