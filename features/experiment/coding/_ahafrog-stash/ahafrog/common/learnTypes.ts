/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { CitationSpec } from './walkthroughTypes.js'

export const MAX_LEARN_NODES = 16
export const MAX_LEARN_SAMPLE_FILES = 12
export const MAX_LEARN_SAMPLE_CHARS = 4000
export const MAX_LEARN_NODE_FILES = 6
export const MAX_PAPER_CHARS_IN_PROMPT = 60000

export type LearnNodeStatus = 'unread' | 'reading' | 'done'

export type LearnNode = {
	id: string
	title: string
	summary: string
	whyRead: string
	paths: string[]
	paperRefs: CitationSpec[]
	status: LearnNodeStatus
}

/** What the model returns -- host composes the full LearnMap around it. */
export type LearnMapPayload = {
	nodes: Omit<LearnNode, 'status'>[]
	edges: { from: string; to: string; label?: string }[]
	readingOrder: string[]
}

export type LearnMap = {
	version: 1
	repoRoot: string
	createdAt: string
	paperItems: { itemKey: string; title: string }[]
	nodes: LearnNode[]
	edges: { from: string; to: string; label?: string }[]
	readingOrder: string[]
	partialCoverage?: { reason: string }
}

export type LearnPaperInput = { itemKey: string; title: string; text: string }
export type LearnSampleInput = { path: string; text: string }
