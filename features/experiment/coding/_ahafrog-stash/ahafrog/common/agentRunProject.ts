/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { ChatMessage } from './chatThreadServiceTypes.js'
import { AgentRun, DecisionEvent } from './agentRunTypes.js'

function truncate(s: string, n: number): string {
	const t = (s || '').trim().replace(/\s+/g, ' ')
	if (t.length <= n) return t
	return t.slice(0, n - 1) + '…'
}

/**
 * Project live chat messages into durable DecisionEvents (audit projection).
 * Thread remains the execution source of truth.
 */
export function projectMessagesToEvents(messages: ChatMessage[]): DecisionEvent[] {
	const now = () => new Date().toISOString()
	const events: DecisionEvent[] = []
	for (let i = 0; i < messages.length; i++) {
		const m = messages[i]
		if (m.role === 'user') {
			events.push({
				id: `msg-${i}`,
				at: now(),
				type: 'user',
				threadMessageIndex: i,
				summary: truncate(m.displayContent || m.content || '', 200),
			})
		}
		else if (m.role === 'assistant') {
			const summary = truncate(m.displayContent || m.reasoning || '(assistant)', 200)
			events.push({
				id: `msg-${i}`,
				at: now(),
				type: 'assistant',
				threadMessageIndex: i,
				summary,
			})
		}
		else if (m.role === 'tool') {
			if (m.type === 'tool_request') {
				events.push({
					id: `msg-${i}`,
					at: now(),
					type: 'approval',
					threadMessageIndex: i,
					summary: `Awaiting approval: ${m.name}`,
					payload: { toolName: m.name, toolId: m.id },
				})
			}
			else {
				events.push({
					id: `msg-${i}`,
					at: now(),
					type: 'tool',
					threadMessageIndex: i,
					summary: `${m.name}: ${m.type}`,
					payload: { toolName: m.name, toolId: m.id, toolType: m.type },
				})
			}
		}
		else if (m.role === 'checkpoint') {
			events.push({
				id: `msg-${i}`,
				at: now(),
				type: 'checkpoint',
				threadMessageIndex: i,
				summary: `checkpoint:${m.type}`,
			})
		}
	}
	return events
}

export function goalFromMessages(messages: ChatMessage[]): string {
	const firstUser = messages.find(m => m.role === 'user')
	if (!firstUser || firstUser.role !== 'user') return ''
	return truncate(firstUser.displayContent || firstUser.content || '', 500)
}

export function emptyRun(opts: {
	runId: string
	threadId: string
	projectCollectionKey: string | null
}): AgentRun {
	return {
		version: 1,
		runId: opts.runId,
		threadId: opts.threadId,
		projectCollectionKey: opts.projectCollectionKey,
		goal: '',
		status: 'running',
		startedAt: new Date().toISOString(),
		events: [],
	}
}
