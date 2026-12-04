/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import React, { useEffect, useState } from 'react';
import { useAccessor } from '../util/services.js';

export const LearnMapView = () => {
  const accessor = useAccessor();
  const learn = accessor.get('IRepoLearnService');
  const [, setTick] = useState(0);
  useEffect(() => {
    const d = learn.onDidChange(() => setTick((t) => t + 1));
    return () => d.dispose();
  }, [learn]);

  const map = learn.getMap();
  const state = learn.getState();

  if (!map) {
    return (
      <div className="ahafrog-scope ahafrog-text-ahafrog-fg-1 ahafrog-p-6 ahafrog-flex ahafrog-flex-col ahafrog-gap-3 ahafrog-h-full ahafrog-overflow-auto">
				<h2 className="ahafrog-text-lg ahafrog-font-semibold">Repo Learning Map</h2>
				{state.phase === 'generating' ?
        <div className="ahafrog-opacity-80">Analyzing repository{state.degradedNoPaper ? ' (no paper full text found)' : ''}…</div> :
        <button
          type="button"
          className="ahafrog-px-3 ahafrog-py-1.5 ahafrog-rounded ahafrog-border ahafrog-border-ahafrog-border-1 ahafrog-bg-ahafrog-bg-2 ahafrog-w-fit"
          onClick={() => learn.generateMap()}>
          Generate map</button>}
				{state.phase === 'error' &&
        <div className="ahafrog-text-ahafrog-warning">
						{state.error}
						<button type="button" className="ahafrog-ml-2 ahafrog-underline" onClick={() => learn.generateMap()}>Retry</button>
					</div>
        }
			</div>);

  }

  const byId = new Map(map.nodes.map((n) => [n.id, n]));
  const ordered = map.readingOrder.map((id) => byId.get(id)).filter(Boolean);

  return (
    <div className="ahafrog-scope ahafrog-text-ahafrog-fg-1 ahafrog-p-6 ahafrog-flex ahafrog-flex-col ahafrog-gap-4 ahafrog-overflow-auto ahafrog-h-full">
			<div>
				<h2 className="ahafrog-text-lg ahafrog-font-semibold">Repo Learning Map</h2>
				{map.partialCoverage && <div className="ahafrog-text-xs ahafrog-opacity-70">Partial coverage: {map.partialCoverage.reason}</div>}
				{state.degradedNoPaper && <div className="ahafrog-text-xs ahafrog-opacity-70">No paper full text found — code-only map.</div>}
			</div>
			{ordered.map((node, i) => node &&
      <div key={node.id} className="ahafrog-border ahafrog-border-ahafrog-border-2 ahafrog-rounded ahafrog-p-3 ahafrog-flex ahafrog-flex-col ahafrog-gap-1">
					<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-2">
						<span className="ahafrog-text-xs ahafrog-opacity-60">#{i + 1}</span>
						<span className={
          node.status === 'done' ? "ahafrog-text-ahafrog-fg-1" : node.status === 'reading' ? "ahafrog-text-ahafrog-warning" : "ahafrog-opacity-40"}>
            {node.status === 'done' ? '✓' : '●'}</span>
						<span className="ahafrog-font-medium">{node.title}</span>
					</div>
					<div className="ahafrog-text-sm ahafrog-opacity-80">{node.summary}</div>
					<div className="ahafrog-text-sm ahafrog-italic ahafrog-opacity-70">{node.whyRead}</div>
					<div className="ahafrog-text-xs ahafrog-opacity-60">{node.paths.join(', ')}</div>
					{(() => {
          const deps = map.edges.filter((e) => e.to === node.id).map((e) => byId.get(e.from)?.title).filter(Boolean);
          return deps.length ? <div className="ahafrog-text-xs ahafrog-opacity-60">Depends on: {deps.join(', ')}</div> : null;
        })()}
					{node.paperRefs.length > 0 &&
        <div className="ahafrog-flex ahafrog-gap-1 ahafrog-flex-wrap">
							{node.paperRefs.map((c, j) =>
          <button
            key={j}
            type="button"
            className="ahafrog-text-xs ahafrog-px-1.5 ahafrog-py-0.5 ahafrog-rounded ahafrog-border ahafrog-border-ahafrog-border-2"
            title={c.quote ?? c.label}
            onClick={() => learn.navigateCitation(c)}>
            📄 {c.label}</button>
          )}
						</div>
        }
					<div className="ahafrog-flex ahafrog-gap-2 ahafrog-mt-1">
						<button
            type="button"
            className="ahafrog-text-sm ahafrog-px-2 ahafrog-py-1 ahafrog-rounded ahafrog-border ahafrog-border-ahafrog-border-1 ahafrog-bg-ahafrog-bg-2"
            onClick={() => learn.openNodeWalkthrough(node.id)}>
            {node.status === 'unread' ? 'Start' : 'Continue'}</button>
						<button
            type="button"
            className="ahafrog-text-sm ahafrog-px-2 ahafrog-py-1 ahafrog-rounded ahafrog-border ahafrog-border-ahafrog-border-2"
            onClick={() => learn.setNodeStatus(node.id, 'done')}>
            Mark done</button>
						<button
            type="button"
            className="ahafrog-text-sm ahafrog-px-2 ahafrog-py-1 ahafrog-rounded ahafrog-border ahafrog-border-ahafrog-border-2"
            onClick={() => learn.exportNodeToZotero(node.id).catch((e: unknown) => alert(String(e)))}>
            Export to Zotero</button>
					</div>
				</div>
      )}
		</div>);

};