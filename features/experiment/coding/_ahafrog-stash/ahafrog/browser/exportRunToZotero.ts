/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { AgentRun } from '../common/agentRunTypes.js'

export async function postRunToZotero(opts: {
	collectionKey: string
	run: AgentRun
}): Promise<{ attachmentKey: string }> {
	// Same-origin relay on the coding server (see webClientServer.ts), which
	// forwards to Zotero's local import endpoint using the port Zotero passed
	// at spawn -- a direct browser fetch would need CORS Zotero doesn't grant,
	// and Zotero's port is profile-specific (23119 is only the default).
	const res = await fetch('/ahafrog/export-run', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ collectionKey: opts.collectionKey, run: opts.run }),
	})
	if (!res.ok) {
		let detail = ''
		try {
			detail = await res.text()
		}
		catch { /* ignore */ }
		throw new Error(`Zotero import failed: HTTP ${res.status}${detail ? ` ${detail}` : ''}`)
	}
	return res.json()
}
