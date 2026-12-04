/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { MAX_HUNK_CODE_CHARS, MAX_WALKTHROUGH_HUNKS, WalkthroughHunk } from './walkthroughTypes.js'

export type LearnFileInput = { path: string; text: string; language?: string }

// Top-level definition starters across the languages research repos use most
const DEF_RE = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function|class|def|interface|type|struct|impl|fn|const|let|var)\b/

export function chunkFilesForLearn(files: LearnFileInput[], nodeId: string): WalkthroughHunk[] {
	const hunks: WalkthroughHunk[] = []
	for (const file of files) {
		if (hunks.length >= MAX_WALKTHROUGH_HUNKS) break
		const lines = file.text.split('\n')
		const starts: number[] = []
		for (let i = 0; i < lines.length; i++) {
			if (DEF_RE.test(lines[i])) starts.push(i)
		}
		const ranges: { start: number; end: number }[] = starts.length
			? starts.map((s, idx) => ({ start: s, end: (starts[idx + 1] ?? lines.length) - 1 }))
			: [{ start: 0, end: Math.min(lines.length - 1, 40) }]
		for (const range of ranges) {
			if (hunks.length >= MAX_WALKTHROUGH_HUNKS) break
			const code = lines.slice(range.start, range.end + 1).join('\n').slice(0, MAX_HUNK_CODE_CHARS)
			if (!code.trim()) continue
			hunks.push({
				id: `${nodeId}-h${hunks.length}`,
				filePath: file.path,
				startLine: range.start + 1,
				endLine: range.end + 1,
				language: file.language,
				code,
				status: 'unknown',
				title: '',
				why: '',
				enrichState: 'heuristic',
			})
		}
	}
	return hunks
}
