/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { LearnMapPayload } from './learnTypes.js'
import { validateLearnMapPayload } from './learnValidate.js'

function extractJsonObject(text: string): string | null {
	const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
	const body = fenced ? fenced[1] : text
	const start = body.indexOf('{')
	const end = body.lastIndexOf('}')
	if (start === -1 || end <= start) return null
	return body.slice(start, end + 1)
}

export function parseMapResponse(
	text: string,
	opts: { knownPaths: string[]; paperTexts: Record<string, string> },
): { payload: LearnMapPayload | null; error?: string } {
	const jsonText = extractJsonObject(text)
	if (!jsonText) return { payload: null, error: 'No JSON object in response' }
	let raw: unknown
	try {
		raw = JSON.parse(jsonText)
	}
	catch {
		return { payload: null, error: 'Could not parse map JSON' }
	}
	const payload = validateLearnMapPayload(raw, opts)
	if (!payload) return { payload: null, error: 'Map payload failed validation' }
	return { payload }
}
