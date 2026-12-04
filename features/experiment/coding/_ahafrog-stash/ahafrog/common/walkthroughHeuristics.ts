/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { hintTitleFromHunk } from './walkthroughExtract.js'
import { FlowSpec, WalkthroughHunk, WalkthroughViz } from './walkthroughTypes.js'

/**
 * Build a tiny structure graph from defs/classes so Flow is useful
 * before (or without) enrich. Caps nodes for the SVG sandbox.
 */
export function heuristicFlowFromCode(code: string, fileLabel: string): WalkthroughViz | undefined {
	const nodes: FlowSpec['nodes'] = []
	const edges: FlowSpec['edges'] = []
	const seen = new Set<string>()
	const add = (id: string, label: string) => {
		if (seen.has(id) || nodes.length >= 12) return false
		seen.add(id)
		nodes.push({ id, label })
		return true
	}

	add('file', fileLabel.slice(0, 18) || 'file')
	const defRe = /^(?:async\s+)?(?:def|class|function)\s+([A-Za-z_][\w]*)/gm
	let m: RegExpExecArray | null
	while ((m = defRe.exec(code || '')) !== null) {
		if (add(m[1], m[1])) {
			edges.push({ from: 'file', to: m[1] })
		}
	}

	if (nodes.length < 2) return undefined
	return {
		kind: 'flow',
		spec: { nodes, edges },
		enrichState: 'none',
	}
}

function hintWhy(hunk: WalkthroughHunk): string {
	const name = hunk.filePath?.split(/[/\\]/).pop() || hunk.language || 'this snippet'
	if (hunk.status === 'applied') return `Applied change in ${name} — read what changed and why it matters.`
	if (hunk.status === 'proposed') return `Proposed code in ${name} — check the hunk before you keep it.`
	return `Review ${name} step by step.`
}

/**
 * Fill instant titles/why; attach a local flow when structure is detectable.
 * Enrich may still replace title/why/viz later.
 */
export function applyHeuristics(hunks: WalkthroughHunk[]): WalkthroughHunk[] {
	return hunks.map(h => {
		const title = h.title || hintTitleFromHunk(h)
		const why = h.why || hintWhy(h)
		const fileLabel = h.filePath?.split(/[/\\]/).pop() || h.language || 'snippet'
		const viz = h.viz || heuristicFlowFromCode(h.code, fileLabel)
		return {
			...h,
			title,
			why,
			enrichState: 'heuristic' as const,
			viz,
		}
	})
}
