/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { LearnPaperInput, LearnSampleInput, MAX_LEARN_NODES, MAX_PAPER_CHARS_IN_PROMPT } from './learnTypes.js'

export function buildMapPrompt(opts: {
	dirTree: string
	samples: LearnSampleInput[]
	papers: LearnPaperInput[]
}): { system: string; user: string } {
	const system = [
		'You analyze a research code repository and produce a learning map as JSON.',
		'Reply with ONE JSON object and nothing else. Schema:',
		'{',
		'  "nodes": [{ "id": string, "title": string, "summary": string, "whyRead": string,',
		'              "paths": string[], "paperRefs": [{ "itemKey": string, "pageLabel": string,',
		'              "quote": string, "label": string }] }],',
		'  "edges": [{ "from": nodeId, "to": nodeId, "label": string }],',
		'  "readingOrder": [nodeId]',
		'}',
		`Rules: at most ${MAX_LEARN_NODES} nodes. "paths" must be copied exactly from the file listing.`,
		'"readingOrder" orders nodes from best entry point to most advanced.',
		'"paperRefs" link a module to the paper: "quote" MUST be copied verbatim from the paper text',
		'(a short 10-300 char span), "pageLabel" comes from the [[page N]] marker preceding it,',
		'"itemKey" from the paper header. Omit paperRefs when unsure -- never invent quotes.',
	].join('\n')
	const parts: string[] = []
	parts.push('File listing:\n' + opts.dirTree)
	for (const s of opts.samples) {
		parts.push(`Sample file ${s.path}:\n${s.text}`)
	}
	let paperBudget = MAX_PAPER_CHARS_IN_PROMPT
	for (const p of opts.papers) {
		if (paperBudget <= 0) break
		const text = p.text.slice(0, paperBudget)
		paperBudget -= text.length
		parts.push(`Paper (itemKey: ${p.itemKey}) "${p.title}":\n${text}`)
	}
	return { system, user: parts.join('\n\n---\n\n') }
}
