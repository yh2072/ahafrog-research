/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

async function postJson<T>(path: string, body: unknown): Promise<T> {
	const res = await fetch(path, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
	})
	if (!res.ok) {
		let detail = ''
		try {
			detail = await res.text()
		}
		catch { /* ignore */ }
		throw new Error(`Zotero bridge failed: HTTP ${res.status}${detail ? ` ${detail}` : ''}`)
	}
	return res.json()
}

export async function fetchCollectionFulltext(collectionKey: string): Promise<{
	items: { itemKey: string; title: string; text: string }[]
}> {
	return postJson('/ahafrog/learn/fulltext', { collectionKey })
}

export async function postNavigateReader(opts: {
	itemKey: string
	pageLabel?: string
	quote?: string
}): Promise<{ ok: boolean }> {
	return postJson('/ahafrog/learn/navigate', opts)
}

export async function postLearnNote(opts: {
	collectionKey: string
	parentItemKey?: string
	title: string
	html: string
}): Promise<{ noteKey: string }> {
	return postJson('/ahafrog/learn/export-note', opts)
}
