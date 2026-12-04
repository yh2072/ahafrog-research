/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import {
	ANIMATE_PRESETS,
	AnimatePresetName,
	AnimateSpec,
	FlowSpec,
} from './walkthroughTypes.js'

const MAX_FLOW_NODES = 20

function isPlainObject(v: unknown): v is Record<string, unknown> {
	return !!v && typeof v === 'object' && !Array.isArray(v)
}

/** Reject specs that look like they carry executable code. */
function hasForbiddenKeys(obj: unknown): boolean {
	if (!obj || typeof obj !== 'object') return false
	const stack: unknown[] = [obj]
	while (stack.length) {
		const cur = stack.pop()
		if (!cur || typeof cur !== 'object') continue
		for (const [k, v] of Object.entries(cur as Record<string, unknown>)) {
			const key = k.toLowerCase()
			if (key === 'js' || key === 'javascript' || key === 'script' || key === 'eval' || key === 'function' || key === 'code') {
				if (typeof v === 'string' && /function\s*\(|=>|new\s+Function/.test(v)) return true
				if (key === 'eval' || key === 'script') return true
			}
			if (v && typeof v === 'object') stack.push(v)
		}
	}
	return false
}

export function validateFlowSpec(spec: unknown): FlowSpec | null {
	if (!isPlainObject(spec)) return null
	if (hasForbiddenKeys(spec)) return null
	const nodesRaw = spec.nodes
	const edgesRaw = spec.edges
	if (!Array.isArray(nodesRaw) || !Array.isArray(edgesRaw)) return null
	if (nodesRaw.length === 0 || nodesRaw.length > MAX_FLOW_NODES) return null
	const nodes: FlowSpec['nodes'] = []
	const ids = new Set<string>()
	for (const n of nodesRaw) {
		if (!isPlainObject(n)) return null
		if (typeof n.id !== 'string' || typeof n.label !== 'string') return null
		if (!n.id.trim()) return null
		ids.add(n.id)
		nodes.push({ id: n.id, label: n.label.slice(0, 80) })
	}
	const edges: FlowSpec['edges'] = []
	for (const e of edgesRaw) {
		if (!isPlainObject(e)) return null
		if (typeof e.from !== 'string' || typeof e.to !== 'string') return null
		if (!ids.has(e.from) || !ids.has(e.to)) return null
		const edge: FlowSpec['edges'][number] = { from: e.from, to: e.to }
		if (typeof e.label === 'string') edge.label = e.label.slice(0, 40)
		edges.push(edge)
	}
	return { nodes, edges }
}

export function validateAnimateSpec(spec: unknown): AnimateSpec | null {
	if (!isPlainObject(spec)) return null
	if (hasForbiddenKeys(spec)) return null
	const scenesRaw = spec.scenes
	if (!Array.isArray(scenesRaw) || scenesRaw.length === 0 || scenesRaw.length > 8) return null
	const allow = new Set<string>(ANIMATE_PRESETS)
	const scenes: AnimateSpec['scenes'] = []
	for (const s of scenesRaw) {
		if (!isPlainObject(s)) return null
		if (typeof s.label !== 'string' || typeof s.draw !== 'string') return null
		if (!allow.has(s.draw)) return null
		const scene: AnimateSpec['scenes'][number] = {
			label: s.label.slice(0, 80),
			draw: s.draw as AnimatePresetName,
		}
		if (s.params !== undefined) {
			if (!isPlainObject(s.params)) return null
			if (hasForbiddenKeys(s.params)) return null
			scene.params = s.params
		}
		scenes.push(scene)
	}
	return { scenes }
}
