/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

export const MAX_WALKTHROUGH_HUNKS = 12
export const MAX_VIZ_PER_WALKTHROUGH = 3
export const MAX_HUNK_CODE_CHARS = 1200

export const ANIMATE_PRESETS = ['pointer-scan', 'stack-push', 'tensor-batch'] as const
export type AnimatePresetName = (typeof ANIMATE_PRESETS)[number]

export type CitationSpec = {
	itemKey: string
	pageLabel?: string
	quote?: string
	label: string
}

export type WalkthroughSource =
	| { kind: 'chat'; threadId: string; messageIndex: number }
	| { kind: 'learn'; nodeId: string }

export type WalkthroughHunkStatus = 'proposed' | 'applied' | 'unknown'
export type WalkthroughEnrichState = 'heuristic' | 'loading' | 'ready' | 'failed'
export type WalkthroughVizEnrichState = 'none' | 'loading' | 'ready' | 'failed'

export type FlowSpec = {
	nodes: { id: string; label: string }[]
	edges: { from: string; to: string; label?: string }[]
}

export type AnimateSpec = {
	scenes: { label: string; draw: AnimatePresetName; params?: Record<string, unknown> }[]
}

export type WalkthroughViz = {
	kind: 'flow' | 'animate'
	spec: FlowSpec | AnimateSpec
	enrichState: WalkthroughVizEnrichState
}

export type WalkthroughHunk = {
	id: string
	filePath: string | null
	startLine?: number
	endLine?: number
	language?: string
	code: string
	status: WalkthroughHunkStatus
	title: string
	why: string
	enrichState: WalkthroughEnrichState
	viz?: WalkthroughViz
	citations?: CitationSpec[]
}

export type WalkthroughRecord = {
	version: 1
	walkthroughId: string
	threadId: string
	messageIndex: number
	createdAt: string
	dismissed: boolean
	activeStepId: string | null
	hunks: WalkthroughHunk[]
	source?: WalkthroughSource
	enrichError?: string
}

/** Minimal message shape for pure extract (no vscode URI dependency). */
export type WalkthroughSourceMessage =
	| { role: 'assistant'; displayContent: string }
	| {
		role: 'tool'
		name: string
		type: string
		filePath?: string | null
		code?: string
		language?: string
	}
