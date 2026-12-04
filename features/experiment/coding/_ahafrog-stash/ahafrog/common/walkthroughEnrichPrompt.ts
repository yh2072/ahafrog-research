/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { ANIMATE_PRESETS, MAX_HUNK_CODE_CHARS, MAX_VIZ_PER_WALKTHROUGH, WalkthroughHunk } from './walkthroughTypes.js'

export function buildEnrichPrompt(hunks: WalkthroughHunk[]): { system: string; user: string } {
	const system = [
		'You are a research-code tutor walking a scientist through AI-generated edits, step by step.',
		'title: ≤8 words, verb-first, what this hunk does (e.g. "Compute batch loss").',
		'why: 1–2 plain sentences — intent + how it connects to the experiment/pipeline; no jargon dump, no restating the code line-by-line.',
		'Assume the reader knows ML basics but not this repo; prefer "so that…" over "this function returns…".',
		'Reply with ONLY a JSON array (no markdown). Each item:',
		'{ "id": string, "title": string, "why": string, "viz"?: { "kind": "flow"|"animate", "spec": object } }',
		`ids must match input. At most ${MAX_VIZ_PER_WALKTHROUGH} items may include viz.`,
		'flow.spec = { nodes:[{id,label}], edges:[{from,to,label?}] } ≤20 nodes — use for module/data dependencies.',
		`animate.spec = { scenes:[{ label, draw, params? }] }; draw ∈ ${ANIMATE_PRESETS.join(', ')} — use for loops/state/batch steps.`,
		'Never include JavaScript, eval, or script fields. Skip viz unless it truly clarifies structure or algorithm.',
	].join(' ')

	const payload = hunks.map(h => ({
		id: h.id,
		filePath: h.filePath,
		status: h.status,
		code: (h.code || '').slice(0, MAX_HUNK_CODE_CHARS),
	}))
	const user = `Hunks:\n${JSON.stringify(payload, null, 2)}`
	return { system, user }
}
