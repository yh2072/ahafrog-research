/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

export const RESEARCH_SUGGESTIONS = [
	'Summarize this collection',
	'Find methods and datasets in these papers',
	'Draft a related-work outline',
] as const

export function formatCollapsedProjectLine(project: { title: string, items: readonly unknown[] }): string {
	const n = project.items.length
	return `${project.title} · ${n} item${n === 1 ? '' : 's'}`
}

export function formatProjectItemLine(item: { title: string, creators: string, year: string }): string {
	const meta = [item.creators, item.year].filter(Boolean).join(' ')
	if (!meta) return item.title
	return `${meta} — ${item.title}`
}

export function sliceProjectItemsForExpand<T>(items: readonly T[], limit = 5): { visible: T[], moreCount: number } {
	const visible = items.slice(0, limit)
	return { visible, moreCount: Math.max(0, items.length - visible.length) }
}
