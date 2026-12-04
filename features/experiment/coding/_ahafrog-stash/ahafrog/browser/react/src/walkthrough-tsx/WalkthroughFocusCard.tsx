/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import React, { useEffect, useState } from 'react'
import { useAccessor } from '../util/services.js'
import { VizHost } from './VizHost.js'

type Tab = 'code' | 'flow' | 'animate'

export const WalkthroughFocusCard = () => {
	const accessor = useAccessor()
	const wt = accessor.get('ICodeWalkthroughService')
	const learn = accessor.get('IRepoLearnService')
	const [tick, setTick] = useState(0)
	const [tab, setTab] = useState<Tab>('code')

	const active = wt.getActive()
	const activeStepId = active?.activeStepId ?? null
	const walkthroughId = active?.walkthroughId ?? null

	useEffect(() => {
		const d = wt.onDidChangeActive(() => setTick(t => t + 1))
		return () => d.dispose()
	}, [wt])

	useEffect(() => {
		setTab('code')
	}, [activeStepId, walkthroughId])

	void tick
	if (!active || active.dismissed || !active.hunks.length) return null

	const idx = Math.max(0, active.hunks.findIndex(h => h.id === active.activeStepId))
	const hunk = active.hunks[idx] || active.hunks[0]
	const n = active.hunks.length
	const fileName = hunk.filePath?.split(/[/\\]/).pop()
	const pathLabel = fileName
		? `${fileName}${hunk.startLine ? ` · L${hunk.startLine}${hunk.endLine && hunk.endLine !== hunk.startLine ? `–${hunk.endLine}` : ''}` : ''}`
		: (hunk.language ? `${hunk.language} snippet` : 'untitled snippet')

	const hasFlow = hunk.viz?.kind === 'flow'
	const hasAnimate = hunk.viz?.kind === 'animate'
	const codePreview = (hunk.code || '').trim()
	const whyText = hunk.why
		|| (hunk.enrichState === 'loading' ? 'Enriching…' : null)
		|| (active.enrichError ? active.enrichError : null)
		|| '—'

	const openTab = (t: Tab) => {
		if (t === 'flow' && !hasFlow) return
		if (t === 'animate' && !hasAnimate) return
		setTab(t)
	}

	return (
		<div
			className="@@ahafrog-scope fixed z-[1000] text-ahafrog-fg-1"
			style={{
				right: 24,
				bottom: 24,
				width: 360,
				maxWidth: 'min(360px, calc(100vw - 48px))',
				pointerEvents: 'auto',
			}}
		>
			<div className="rounded-lg shadow-lg border border-ahafrog-border-1 bg-ahafrog-bg-2 p-3">
				<div className="flex items-start justify-between gap-2 mb-1">
					<strong className="text-sm leading-snug break-words">
						{idx + 1} / {n} · {hunk.title || 'Step'}
					</strong>
					<button type="button" className="opacity-70 hover:opacity-100 text-sm shrink-0" onClick={() => wt.dismiss()} aria-label="Dismiss">✕</button>
				</div>
				<div className="text-xs opacity-80 mb-2 min-h-[2.5em] leading-snug">
					{whyText}
				</div>
				{hunk.citations?.length ? (
					<div className="flex gap-1 flex-wrap mb-2">
						{hunk.citations.map((c, i) => (
							<button
								key={i}
								type="button"
								className="text-[10px] px-1.5 py-0.5 rounded border border-ahafrog-border-2 opacity-90 hover:opacity-100"
								title={c.quote ?? c.label}
								onClick={() => learn.navigateCitation(c)}
							>📄 {c.label}</button>
						))}
					</div>
				) : null}
				<div className="text-[10px] opacity-60 mb-2 flex justify-between gap-2">
					<span className="truncate">{pathLabel}</span>
					<span className="shrink-0">{hunk.status}</span>
				</div>
				<div className="flex gap-1 mb-2 text-xs">
					{(['code', 'flow', 'animate'] as Tab[]).map(t => {
						const disabled = (t === 'flow' && !hasFlow) || (t === 'animate' && !hasAnimate)
						return (
							<button
								key={t}
								type="button"
								disabled={disabled}
								title={disabled ? `No ${t} viz for this step` : undefined}
								className={`px-2 py-0.5 rounded border ${tab === t ? 'border-ahafrog-border-1 bg-ahafrog-bg-1' : 'border-transparent opacity-70'} ${disabled ? 'opacity-35 cursor-not-allowed' : ''}`}
								onClick={() => openTab(t)}
							>
								{t === 'code' ? 'Code' : t === 'flow' ? 'Flow' : 'Animate'}
							</button>
						)
					})}
				</div>
				{tab === 'flow' && hasFlow && <VizHost viz={hunk.viz} />}
				{tab === 'animate' && hasAnimate && <VizHost viz={hunk.viz} />}
				{tab === 'code' && (
					<pre
						className="text-[11px] leading-snug font-mono whitespace-pre-wrap break-words rounded border border-ahafrog-border-2 bg-ahafrog-bg-1 p-2 max-h-[200px] overflow-auto"
						aria-label="Step code"
					>
						{codePreview || '(empty)'}
					</pre>
				)}
				<div className="flex gap-2 mt-2">
					<button type="button" className="px-2 py-1 text-xs rounded border border-ahafrog-border-2" onClick={() => wt.prev()} aria-label="Previous step">←</button>
					<button type="button" className="px-2 py-1 text-xs rounded border border-ahafrog-border-2" onClick={() => wt.next()} aria-label="Next step">→</button>
					{active.source?.kind === 'learn' && (
						<button
							type="button"
							className="px-2 py-1 text-xs rounded border border-ahafrog-border-2 ml-auto"
							onClick={() => {
								const src = active.source
								if (src?.kind === 'learn') learn.exportNodeToZotero(src.nodeId).catch((e: unknown) => alert(String(e)))
							}}
						>Export to Zotero</button>
					)}
				</div>
			</div>
		</div>
	)
}
