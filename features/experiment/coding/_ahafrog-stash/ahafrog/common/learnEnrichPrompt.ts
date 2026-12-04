/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { MAX_HUNK_CODE_CHARS, MAX_VIZ_PER_WALKTHROUGH, WalkthroughHunk } from './walkthroughTypes.js'
import { LearnPaperInput, MAX_PAPER_CHARS_IN_PROMPT } from './learnTypes.js'

export function buildLearnEnrichPrompt(
	hunks: WalkthroughHunk[],
	papers: LearnPaperInput[],
): { system: string; user: string } {
	const system = [
		'You explain code chunks from a research repository, step by step.',
		'Reply with ONE JSON array and nothing else. One object per input hunk id:',
		'[{ "id": string, "title": string (<=120 chars), "why": string (<=400 chars),',
		`   "viz": optional (same schema as before, at most ${MAX_VIZ_PER_WALKTHROUGH} across all items),`,
		'   "citations": optional [{ "itemKey": string, "pageLabel": string, "quote": string, "label": string }] }]',
		'"why" explains what the chunk does and why it matters for the method.',
		'"citations" tie the chunk to the paper: "quote" MUST be a verbatim 10-300 char span copied',
		'from the paper text below, "pageLabel" from its [[page N]] marker. Omit citations when unsure.',
	].join('\n')
	const payload = hunks.map(h => ({
		id: h.id,
		filePath: h.filePath,
		status: h.status,
		code: h.code.slice(0, MAX_HUNK_CODE_CHARS),
	}))
	const parts = [`Hunks:\n${JSON.stringify(payload, null, 2)}`]
	let budget = MAX_PAPER_CHARS_IN_PROMPT
	for (const p of papers) {
		if (budget <= 0) break
		const text = p.text.slice(0, budget)
		budget -= text.length
		parts.push(`Paper (itemKey: ${p.itemKey}) "${p.title}":\n${text}`)
	}
	return { system, user: parts.join('\n\n---\n\n') }
}
