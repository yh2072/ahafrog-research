/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import React, { useEffect, useState } from 'react'
import { useAccessor } from '../util/services.js'

export const LearnMapView = () => {
	const accessor = useAccessor()
	const learn = accessor.get('IRepoLearnService')
	const [, setTick] = useState(0)
	useEffect(() => {
		const d = learn.onDidChange(() => setTick(t => t + 1))
		return () => d.dispose()
	}, [learn])

	const map = learn.getMap()
	const state = learn.getState()

	if (!map) {
		return (
			<div className="@@ahafrog-scope text-ahafrog-fg-1 p-6 flex flex-col gap-3 h-full overflow-auto">
				<h2 className="text-lg font-semibold">Repo Learning Map</h2>
				{state.phase === 'generating'
					? <div className="opacity-80">Analyzing repository{state.degradedNoPaper ? ' (no paper full text found)' : ''}…</div>
					: <button
						type="button"
						className="px-3 py-1.5 rounded border border-ahafrog-border-1 bg-ahafrog-bg-2 w-fit"
						onClick={() => learn.generateMap()}
					>Generate map</button>}
				{state.phase === 'error' && (
					<div className="text-ahafrog-warning">
						{state.error}
						<button type="button" className="ml-2 underline" onClick={() => learn.generateMap()}>Retry</button>
					</div>
				)}
			</div>
		)
	}

	const byId = new Map(map.nodes.map(n => [n.id, n]))
	const ordered = map.readingOrder.map(id => byId.get(id)).filter(Boolean)

	return (
		<div className="@@ahafrog-scope text-ahafrog-fg-1 p-6 flex flex-col gap-4 overflow-auto h-full">
			<div>
				<h2 className="text-lg font-semibold">Repo Learning Map</h2>
				{map.partialCoverage && <div className="text-xs opacity-70">Partial coverage: {map.partialCoverage.reason}</div>}
				{state.degradedNoPaper && <div className="text-xs opacity-70">No paper full text found — code-only map.</div>}
			</div>
			{ordered.map((node, i) => node && (
				<div key={node.id} className="border border-ahafrog-border-2 rounded p-3 flex flex-col gap-1">
					<div className="flex items-center gap-2">
						<span className="text-xs opacity-60">#{i + 1}</span>
						<span className={
							node.status === 'done' ? 'text-ahafrog-fg-1' : node.status === 'reading' ? 'text-ahafrog-warning' : 'opacity-40'
						}>{node.status === 'done' ? '✓' : '●'}</span>
						<span className="font-medium">{node.title}</span>
					</div>
					<div className="text-sm opacity-80">{node.summary}</div>
					<div className="text-sm italic opacity-70">{node.whyRead}</div>
					<div className="text-xs opacity-60">{node.paths.join(', ')}</div>
					{(() => {
						const deps = map.edges.filter(e => e.to === node.id).map(e => byId.get(e.from)?.title).filter(Boolean)
						return deps.length ? <div className="text-xs opacity-60">Depends on: {deps.join(', ')}</div> : null
					})()}
					{node.paperRefs.length > 0 && (
						<div className="flex gap-1 flex-wrap">
							{node.paperRefs.map((c, j) => (
								<button
									key={j}
									type="button"
									className="text-xs px-1.5 py-0.5 rounded border border-ahafrog-border-2"
									title={c.quote ?? c.label}
									onClick={() => learn.navigateCitation(c)}
								>📄 {c.label}</button>
							))}
						</div>
					)}
					<div className="flex gap-2 mt-1">
						<button
							type="button"
							className="text-sm px-2 py-1 rounded border border-ahafrog-border-1 bg-ahafrog-bg-2"
							onClick={() => learn.openNodeWalkthrough(node.id)}
						>{node.status === 'unread' ? 'Start' : 'Continue'}</button>
						<button
							type="button"
							className="text-sm px-2 py-1 rounded border border-ahafrog-border-2"
							onClick={() => learn.setNodeStatus(node.id, 'done')}
						>Mark done</button>
						<button
							type="button"
							className="text-sm px-2 py-1 rounded border border-ahafrog-border-2"
							onClick={() => learn.exportNodeToZotero(node.id).catch((e: unknown) => alert(String(e)))}
						>Export to Zotero</button>
					</div>
				</div>
			))}
		</div>
	)
}
