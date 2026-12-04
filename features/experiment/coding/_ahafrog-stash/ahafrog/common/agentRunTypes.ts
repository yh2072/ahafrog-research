/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

export type DecisionEventType = 'user' | 'assistant' | 'tool' | 'approval' | 'checkpoint' | 'walkthrough'

export type DecisionEvent = {
	id: string
	at: string
	type: DecisionEventType
	threadMessageIndex?: number
	summary: string
	payload?: object
}

export type AgentRun = {
	version: 1
	runId: string
	threadId: string
	projectCollectionKey: string | null
	goal: string
	status: 'running' | 'done' | 'aborted'
	stage?: string
	startedAt: string
	endedAt?: string
	events: DecisionEvent[]
	export?: {
		exportedAt: string
		zoteroAttachmentKey?: string
	}
}
