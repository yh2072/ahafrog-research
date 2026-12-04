/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import {
	MAX_HUNK_CODE_CHARS,
	MAX_WALKTHROUGH_HUNKS,
	WalkthroughHunk,
	WalkthroughSourceMessage,
} from './walkthroughTypes.js'

const FENCE_RE = /```([\w./+-]*)[ \t]*\n([\s\S]*?)```/g
const FILE_LINE_RE = /^(?:File|Path)\s*:\s*(.+)$/im

function truncateCode(code: string): string {
	if (code.length <= MAX_HUNK_CODE_CHARS) return code
	return code.slice(0, MAX_HUNK_CODE_CHARS) + '\n/* … truncated … */'
}

function basename(filePath: string | null | undefined): string {
	if (!filePath) return 'snippet'
	const parts = filePath.replace(/\\/g, '/').split('/')
	return parts[parts.length - 1] || filePath
}

/** Prefer real statements over module docstrings / pure string banners. */
function isNoiseCodeLine(line: string): boolean {
	const t = line.trim()
	if (!t) return true
	if (t.startsWith('//') || t.startsWith('#') || t.startsWith('*') || t.startsWith('/*')) return true
	// Python / JS module docstrings and banner strings
	if (/^["']{3}/.test(t) || /^["']/.test(t) && t.length < 4) return true
	if (/^["']{1,3}.+\.\w+\s*[-—:]/.test(t)) return true
	return false
}

/** AI often puts `hi.py - description` inside the opening docstring. */
function inferPathFromCode(code: string): string | null {
	const lines = (code || '').split('\n').slice(0, 8)
	for (const raw of lines) {
		const t = raw.trim().replace(/^["']{3}\s*/, '').replace(/["']{3}\s*$/, '').replace(/^["']/, '').replace(/["']$/, '')
		const m = /^([\w./+-]+\.\w{1,8})\s*[-—:]/.exec(t)
			|| /^File\s*:\s*([\w./+-]+\.\w{1,8})/i.exec(t)
			|| /^([\w./+-]+\.\w{1,8})\s*$/.exec(t)
		if (m) return m[1]
	}
	return null
}

function emptyHunk(partial: Partial<WalkthroughHunk> & { id: string; code: string }): WalkthroughHunk {
	return {
		id: partial.id,
		filePath: partial.filePath ?? null,
		startLine: partial.startLine,
		endLine: partial.endLine,
		language: partial.language,
		code: truncateCode(partial.code),
		status: partial.status ?? 'unknown',
		title: partial.title ?? '',
		why: partial.why ?? '',
		enrichState: partial.enrichState ?? 'heuristic',
		viz: partial.viz,
	}
}

function parseFenceInfo(info: string): { language?: string; filePath?: string } {
	const t = (info || '').trim()
	if (!t) return {}
	if (t.includes('/') || t.includes('\\') || /\.\w+$/.test(t)) {
		return { filePath: t, language: t.split('.').pop() }
	}
	return { language: t }
}

/**
 * Extract walkthrough hunks from a turn's messages (assistant fences + edit tools).
 */
export function extractHunksFromMessages(messages: WalkthroughSourceMessage[]): WalkthroughHunk[] {
	const hunks: WalkthroughHunk[] = []
	let seq = 0

	for (const m of messages) {
		if (hunks.length >= MAX_WALKTHROUGH_HUNKS) break

		if (m.role === 'assistant') {
			const content = m.displayContent || ''
			FENCE_RE.lastIndex = 0
			let match: RegExpExecArray | null
			while ((match = FENCE_RE.exec(content)) !== null) {
				if (hunks.length >= MAX_WALKTHROUGH_HUNKS) break
				const info = parseFenceInfo(match[1] || '')
				let code = match[2] || ''
				let filePath = info.filePath ?? null
				const fileLine = FILE_LINE_RE.exec(code)
				if (fileLine) {
					filePath = fileLine[1].trim()
					code = code.replace(FILE_LINE_RE, '').replace(/^\n/, '')
				}
				if (!filePath) {
					filePath = inferPathFromCode(code)
				}
				const lineCount = code.split('\n').length
				hunks.push(emptyHunk({
					id: `h${seq++}`,
					filePath,
					language: info.language,
					code,
					status: 'proposed',
					startLine: filePath ? 1 : undefined,
					endLine: filePath ? Math.max(1, lineCount) : undefined,
				}))
			}
			continue
		}

		if (m.role === 'tool') {
			const editNames = new Set(['rewrite_file', 'edit_file', 'create_file_or_folder'])
			if (!editNames.has(m.name)) continue
			if (!m.code && m.name !== 'create_file_or_folder') continue
			const status = m.type === 'success' ? 'applied' : 'proposed'
			const code = m.code || `(${m.name})`
			const lineCount = code.split('\n').length
			hunks.push(emptyHunk({
				id: `h${seq++}`,
				filePath: m.filePath ?? null,
				language: m.language,
				code,
				status,
				startLine: m.filePath ? 1 : undefined,
				endLine: m.filePath ? Math.max(1, lineCount) : undefined,
				title: '',
			}))
		}
	}

	return hunks
}

export function hintTitleFromHunk(hunk: WalkthroughHunk): string {
	const base = basename(hunk.filePath)
	const lines = (hunk.code || '').split('\n').map(l => l.trim())
	const preferred = lines.find(l => /^(def |class |function |async function |const |let |var |export |import |from )/.test(l))
	const first = preferred || lines.find(l => !isNoiseCodeLine(l)) || ''
	const short = first.length > 48 ? first.slice(0, 47) + '…' : first
	return short ? `${base}: ${short}` : base
}
