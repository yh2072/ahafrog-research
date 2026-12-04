/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { validateAnimateSpec, validateFlowSpec } from './walkthroughValidate.js'
import { validateCitation } from './learnValidate.js'
import {
	CitationSpec,
	MAX_VIZ_PER_WALKTHROUGH,
	WalkthroughHunk,
	WalkthroughViz,
} from './walkthroughTypes.js'

function extractJsonArray(text: string): unknown[] | null {
	const trimmed = (text || '').trim()
	const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
	const body = fence ? fence[1].trim() : trimmed
	const start = body.indexOf('[')
	const end = body.lastIndexOf(']')
	if (start < 0 || end <= start) return null
	try {
		const parsed = JSON.parse(body.slice(start, end + 1))
		return Array.isArray(parsed) ? parsed : null
	}
	catch {
		return null
	}
}

function vizFromRaw(raw: unknown): WalkthroughViz | undefined {
	if (!raw || typeof raw !== 'object') return undefined
	const o = raw as Record<string, unknown>
	if (o.kind === 'flow') {
		const spec = validateFlowSpec(o.spec)
		if (!spec) return undefined
		return { kind: 'flow', spec, enrichState: 'ready' }
	}
	if (o.kind === 'animate') {
		const spec = validateAnimateSpec(o.spec)
		if (!spec) return undefined
		return { kind: 'animate', spec, enrichState: 'ready' }
	}
	return undefined
}

/**
 * Merge enrich LLM output into hunks. On parse failure, returns original hunks + error.
 */
export function parseEnrichResponse(
	text: string,
	hunks: WalkthroughHunk[],
	opts?: { paperTexts?: Record<string, string> },
): { hunks: WalkthroughHunk[]; error?: string } {
	const arr = extractJsonArray(text)
	if (!arr) {
		return {
			hunks: hunks.map(h => ({ ...h, enrichState: 'failed' as const })),
			error: 'Could not parse enrich JSON',
		}
	}

	const byId = new Map<string, Record<string, unknown>>()
	for (const item of arr) {
		if (!item || typeof item !== 'object') continue
		const o = item as Record<string, unknown>
		if (typeof o.id === 'string') byId.set(o.id, o)
	}

	let vizCount = 0
	const next = hunks.map(h => {
		const patch = byId.get(h.id)
		if (!patch) {
			return { ...h, enrichState: 'ready' as const }
		}
		const title = typeof patch.title === 'string' && patch.title.trim() ? patch.title.trim().slice(0, 120) : h.title
		const why = typeof patch.why === 'string' ? patch.why.trim().slice(0, 400) : h.why
		let viz = h.viz
		if (patch.viz !== undefined && vizCount < MAX_VIZ_PER_WALKTHROUGH) {
			const v = vizFromRaw(patch.viz)
			if (v) {
				viz = v
				vizCount += 1
			}
		}
		let citations = h.citations
		if (opts?.paperTexts && Array.isArray(patch.citations)) {
			const valid = patch.citations
				.map(c => validateCitation(c, opts.paperTexts!))
				.filter((c): c is CitationSpec => !!c)
				.slice(0, 4)
			if (valid.length) citations = valid
		}
		return { ...h, title, why, viz, citations, enrichState: 'ready' as const }
	})

	return { hunks: next }
}
