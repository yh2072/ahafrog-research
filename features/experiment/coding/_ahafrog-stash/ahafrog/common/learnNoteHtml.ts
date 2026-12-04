/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { WalkthroughRecord } from './walkthroughTypes.js'
import { LearnNode } from './learnTypes.js'

const esc = (s: string) => s
	.replace(/&/g, '&amp;')
	.replace(/</g, '&lt;')
	.replace(/>/g, '&gt;')

export function walkthroughToNoteHtml(record: WalkthroughRecord, node: LearnNode): string {
	const parts: string[] = []
	parts.push(`<h2>${esc(node.title)}</h2>`)
	if (node.summary) parts.push(`<p>${esc(node.summary)}</p>`)
	for (const hunk of record.hunks) {
		parts.push(`<h3>${esc(hunk.title || hunk.filePath || 'Step')}</h3>`)
		if (hunk.why) parts.push(`<p>${esc(hunk.why)}</p>`)
		if (hunk.filePath) {
			const loc = hunk.startLine ? `${hunk.filePath}:${hunk.startLine}` : hunk.filePath
			parts.push(`<p><code>${esc(loc)}</code></p>`)
		}
		parts.push(`<pre>${esc(hunk.code)}</pre>`)
		for (const c of hunk.citations ?? []) {
			const page = c.pageLabel ? ` (p. ${esc(c.pageLabel)})` : ''
			parts.push(`<p><em>Ref: ${esc(c.label)}${page}</em></p>`)
		}
	}
	return parts.join('\n')
}
