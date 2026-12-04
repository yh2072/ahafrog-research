/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { CitationSpec } from './walkthroughTypes.js'
import { LearnMapPayload, MAX_LEARN_NODES } from './learnTypes.js'

const normalize = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()

function isPlainObject(v: unknown): v is Record<string, unknown> {
	return !!v && typeof v === 'object' && !Array.isArray(v)
}

export function validateCitation(raw: unknown, paperTexts: Record<string, string>): CitationSpec | null {
	if (!isPlainObject(raw)) return null
	if (typeof raw.itemKey !== 'string' || !(raw.itemKey in paperTexts)) return null
	if (typeof raw.label !== 'string' || !raw.label.trim() || raw.label.length > 120) return null
	const out: CitationSpec = { itemKey: raw.itemKey, label: raw.label.trim() }
	if (typeof raw.pageLabel === 'string' && raw.pageLabel.length <= 20) out.pageLabel = raw.pageLabel
	if (typeof raw.quote === 'string' && raw.quote.trim()) {
		const quote = raw.quote.trim()
		// A quote must be copied verbatim from the injected paper text; a miss kills the citation
		if (quote.length < 10 || quote.length > 300) return null
		if (!normalize(paperTexts[raw.itemKey]).includes(normalize(quote))) return null
		out.quote = quote
	}
	return out
}

export function validateLearnMapPayload(
	raw: unknown,
	opts: { knownPaths: string[]; paperTexts: Record<string, string> },
): LearnMapPayload | null {
	if (!isPlainObject(raw) || !Array.isArray(raw.nodes)) return null
	const known = new Set(opts.knownPaths)
	const nodes: LearnMapPayload['nodes'] = []
	const seen = new Set<string>()
	for (const n of raw.nodes.slice(0, MAX_LEARN_NODES)) {
		if (!isPlainObject(n)) continue
		if (typeof n.id !== 'string' || !n.id || seen.has(n.id)) continue
		if (typeof n.title !== 'string' || !n.title || n.title.length > 120) continue
		const paths = Array.isArray(n.paths)
			? n.paths.filter((p): p is string => typeof p === 'string' && known.has(p)).slice(0, 12)
			: []
		if (!paths.length) continue
		const paperRefs = Array.isArray(n.paperRefs)
			? n.paperRefs.map(c => validateCitation(c, opts.paperTexts)).filter((c): c is CitationSpec => !!c).slice(0, 4)
			: []
		seen.add(n.id)
		nodes.push({
			id: n.id,
			title: n.title,
			summary: typeof n.summary === 'string' ? n.summary.slice(0, 400) : '',
			whyRead: typeof n.whyRead === 'string' ? n.whyRead.slice(0, 400) : '',
			paths,
			paperRefs,
		})
	}
	if (!nodes.length) return null
	const ids = new Set(nodes.map(n => n.id))
	const edges = (Array.isArray(raw.edges) ? raw.edges : [])
		.filter(isPlainObject)
		.filter(e => typeof e.from === 'string' && typeof e.to === 'string' && ids.has(e.from) && ids.has(e.to))
		.map(e => ({
			from: e.from as string,
			to: e.to as string,
			...(typeof e.label === 'string' && e.label.length <= 40 ? { label: e.label } : {}),
		}))
	const rawOrder = Array.isArray(raw.readingOrder)
		? raw.readingOrder.filter((id): id is string => typeof id === 'string' && ids.has(id))
		: []
	const readingOrder = [...new Set(rawOrder)]
	for (const n of nodes) {
		if (!readingOrder.includes(n.id)) readingOrder.push(n.id)
	}
	return { nodes, edges, readingOrder }
}
