// A board spec, compiled onto the board.
//
// The agent's side of the canvas: it writes a plain JSON file next to the
// canvas (`<name>.afboard.json`) with its ordinary file tools, and this
// compiles that file onto the real board. See
// docs/superpowers/specs/2026-11-25-agent-driven-canvas-design.md.
//
// Two things make this different from the template drawer next door
// (academic-templates.ts, which draws a fixed spec into a scratch doc):
//
//  - **Upsert by id.** The spec's ids are the agent's own strings; chrome
//    keeps the map from those to the engine's ids beside the canvas. Applying
//    the same spec twice updates the same nodes instead of making a second
//    copy, and a node the spec does not name is never touched.
//  - **Layout is the editor's.** x/y are optional. What the spec leaves out,
//    `layout()` fills in from the edges -- so writing a taxonomy really does
//    come out looking like a tree, with the agent computing no coordinates.
//    A node that already exists keeps where the user put it: position is
//    theirs, text is the agent's.
//
// Everything goes through the engine's own store/CRUD, so an applied spec
// lands on the undo stack like anything drawn by hand.

import * as Y from 'yjs';
import { Text } from '@blocksuite/store';
import { EdgelessCRUDIdentifier } from '@blocksuite/affine/blocks/surface';
import {
	ConnectorMode,
	DefaultTheme,
	FontWeight,
	NoteDisplayMode,
	PointStyle,
	ShapeType,
	TextVerticalAlign,
} from '@blocksuite/affine-model';
import { GfxControllerIdentifier } from '@blocksuite/std/gfx';
import { SPECS } from './academic-templates';

export type SpecNode = {
	id: string;
	kind?: 'note' | 'shape' | 'text';
	text?: string;
	hue?: string;
	shape?: 'rect' | 'ellipse' | 'diamond';
	// Optional: left out, the editor places it
	x?: number;
	y?: number;
	w?: number;
	h?: number;
	// A library item key: the node gets a line back to that paper
	item?: string;
};

export type SpecEdge = { from: string; to: string; label?: string };

export type BoardSpec = {
	title?: string;
	nodes?: SpecNode[];
	edges?: SpecEdge[];
};

/** spec id -> engine id, as chrome keeps it beside the canvas */
export type BoardMap = { nodes?: Record<string, string>; edges?: Record<string, string> };

export type ApplyResult = {
	nodes: Record<string, string>;
	edges: Record<string, string>;
	created: number;
	updated: number;
	connectors: number;
	warnings: string[];
};

const DEFAULT_SIZE = {
	note: { w: 320, h: 140 },
	shape: { w: 240, h: 90 },
	text: { w: 220, h: 44 },
};
// Between layers, and between siblings in one layer
const GAP_X = 120;
const GAP_Y = 48;

const HUES = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Magenta', 'Grey'];

function palette(key: string) {
	return DefaultTheme.Palettes.find(p => p.key == key)?.value ?? DefaultTheme.white;
}

function hueOf(node: SpecNode): string | null {
	let hue = String(node.hue || '');
	// Accept the palette's own capitalisation or anything the agent typed
	let found = HUES.find(h => h.toLowerCase() == hue.toLowerCase());
	return found || null;
}

function parseXYWH(xywh: string) {
	try {
		let [x, y, w, h] = JSON.parse(xywh);
		return { x, y, w, h };
	}
	catch (e) {
		return null;
	}
}

function edgeKey(edge: SpecEdge) {
	return edge.from + '\u0000' + edge.to;
}

/**
 * Where a note's text comes out: one block per line, "- " lines as a
 * bulleted list, a short first line with more below it as a heading. The
 * same rules ai.ts's addNote() uses, so a note written by the agent through
 * either path reads the same.
 */
function fillNote(store: any, noteId: string, text: string, itemLink: { href: string; label: string } | null) {
	let lines = String(text || '').split('\n').map(l => l.trimEnd()).filter(l => l.trim());
	lines.forEach((line, i) => {
		if (/^[-•*]\s+/.test(line)) {
			store.addBlock('affine:list',
				{ type: 'bulleted', text: new Text(line.replace(/^[-•*]\s+/, '')) }, noteId);
			return;
		}
		let heading = /^#\s+/.test(line)
			|| (i == 0 && lines.length > 1 && line.length < 60);
		store.addBlock('affine:paragraph',
			{ type: heading ? 'h4' : 'text', text: new Text(line.replace(/^#\s+/, '')) }, noteId);
	});
	if (itemLink) {
		store.addBlock('affine:paragraph', {
			type: 'text',
			text: new Text([{ insert: itemLink.label, attributes: { link: itemLink.href } }] as any),
		}, noteId);
	}
	if (!lines.length && !itemLink) {
		store.addBlock('affine:paragraph', { text: new Text('') }, noteId);
	}
}

/** A note tall enough for what is written in it, before the engine reflows. */
function noteHeight(text: string, width: number, extraLines: number) {
	let lines = String(text || '').split('\n').filter(l => l.trim());
	let rows = lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / (width / 9))), 0)
		+ extraLines;
	return Math.min(640, Math.max(96, 48 + rows * 26));
}

/**
 * Positions for the nodes that did not bring their own.
 *
 * Layered left to right by edge depth -- a node with no incoming edge is a
 * root -- and stacked top to bottom within a layer. Nodes no edge touches go
 * in a grid after the layers. Starts to the right of whatever is already on
 * the board, so applying a spec never lands on top of the user's work.
 */
function layout(spec: BoardSpec, nodes: SpecNode[], origin: { x: number; y: number }) {
	let byId = new Map(nodes.map(n => [n.id, n]));
	let parents = new Map<string, string[]>();
	for (let edge of spec.edges || []) {
		if (!byId.has(edge.to) || !byId.has(edge.from)) {
			continue;
		}
		parents.set(edge.to, [...(parents.get(edge.to) || []), edge.from]);
	}
	// Depth with a cycle guard: a node already on the path counts as a root,
	// so a spec that accidentally loops still lays out instead of hanging
	let depths = new Map<string, number>();
	let depthOf = (id: string, seen: Set<string>): number => {
		if (depths.has(id)) {
			return depths.get(id)!;
		}
		if (seen.has(id)) {
			return 0;
		}
		let up = parents.get(id) || [];
		let d = up.length
			? 1 + Math.max(...up.map(p => depthOf(p, new Set([...seen, id]))))
			: 0;
		depths.set(id, d);
		return d;
	};
	let connected = new Set<string>();
	for (let edge of spec.edges || []) {
		connected.add(edge.from);
		connected.add(edge.to);
	}

	let sized = nodes.map((n) => {
		let kind = n.kind || 'note';
		let base = DEFAULT_SIZE[kind] || DEFAULT_SIZE.note;
		let w = n.w || base.w;
		let extra = n.item ? 1 : 0;
		let h = n.h || (kind == 'note' ? noteHeight(n.text || '', w, extra) : base.h);
		return { node: n, w, h };
	});

	// Layers
	let layers = new Map<number, typeof sized>();
	let loose: typeof sized = [];
	for (let entry of sized) {
		if (connected.has(entry.node.id)) {
			let d = depthOf(entry.node.id, new Set());
			layers.set(d, [...(layers.get(d) || []), entry]);
		}
		else {
			loose.push(entry);
		}
	}

	let placed = new Map<string, { x: number; y: number; w: number; h: number }>();
	let x = origin.x;
	for (let depth of [...layers.keys()].sort((a, b) => a - b)) {
		let column = layers.get(depth)!;
		let y = origin.y;
		let widest = 0;
		for (let entry of column) {
			placed.set(entry.node.id, { x, y, w: entry.w, h: entry.h });
			y += entry.h + GAP_Y;
			widest = Math.max(widest, entry.w);
		}
		x += widest + GAP_X;
	}

	// Whatever no edge touches, in a grid to the right of the layers
	let perRow = 3;
	loose.forEach((entry, i) => {
		placed.set(entry.node.id, {
			x: x + (i % perRow) * (entry.w + GAP_X),
			y: origin.y + Math.floor(i / perRow) * (entry.h + GAP_Y),
			w: entry.w,
			h: entry.h,
		});
	});
	return placed;
}

/**
 * Compile a spec onto the board.
 *
 * @param store - the live BlockSuite store
 * @param std - the edgeless editor's std, for the CRUD that makes connectors
 * @param spec - what the agent wrote
 * @param map - the spec-id -> engine-id map from the last apply, if any
 * @param resolveItem - a zotero:// link for an `item` key, from chrome
 */
export function applyBoardSpec(
	store: any,
	std: any,
	spec: BoardSpec,
	map: BoardMap = {},
	resolveItem: ((key: string) => { href: string; label: string } | null) | null = null
): ApplyResult {
	let warnings: string[] = [];
	let nodes = (spec.nodes || []).filter((n) => {
		if (!n || typeof n.id != 'string' || !n.id.trim()) {
			warnings.push('a node without an id was skipped');
			return false;
		}
		return true;
	});
	let seen = new Set<string>();
	nodes = nodes.filter((n) => {
		if (seen.has(n.id)) {
			warnings.push(`duplicate node id ${n.id} was skipped`);
			return false;
		}
		seen.add(n.id);
		return true;
	});

	let root = store.root;
	let surface = store.getModelsByFlavour('affine:surface')[0];
	if (!root || !surface) {
		throw new Error('not-ready');
	}
	let gfx = std?.get(GfxControllerIdentifier) || null;
	let crud = std?.get(EdgelessCRUDIdentifier) || null;

	// Always the model, never the Block wrapper around it: the note update
	// path reads .children and .props off whatever comes back
	let findExisting = (engineId: string) => {
		if (!engineId) {
			return null;
		}
		let block = store.getBlock?.(engineId);
		return (block && (block.model || block))
			|| gfx?.getElementById?.(engineId)
			|| crud?.getElementById?.(engineId)
			|| null;
	};

	// Where new nodes start: right of everything already on the board
	let occupied: any[] = [];
	for (let model of store.getModelsByFlavour('affine:note') || []) {
		// A fresh canvas has one empty note, which boot.ts puts in DocOnly --
		// it is not on the board, so it must not push the origin right
		if (model.props?.displayMode === NoteDisplayMode.DocOnly) {
			continue;
		}
		let box = parseXYWH(model.props?.xywh || '');
		if (box) {
			occupied.push(box);
		}
	}
	for (let el of gfx?.layer?.canvasElements || []) {
		let box = parseXYWH(el.xywh || '');
		if (box) {
			occupied.push(box);
		}
	}
	let origin = occupied.length
		? { x: Math.max(...occupied.map(b => b.x + b.w)) + GAP_X, y: Math.min(...occupied.map(b => b.y)) }
		: { x: 80, y: 60 };

	// Existing nodes keep where the user put them; only the new ones are laid out
	let oldNodes = map.nodes || {};
	let fresh = nodes.filter(n => !findExisting(oldNodes[n.id]));
	let positions = layout(spec, fresh, origin);

	let outNodes: Record<string, string> = {};
	let created = 0;
	let updated = 0;

	for (let node of nodes) {
		let kind = node.kind || 'note';
		let hue = hueOf(node);
		let text = String(node.text || '');
		let link = node.item && resolveItem ? resolveItem(node.item) : null;
		if (node.item && !link) {
			warnings.push(`node ${node.id}: no item with key ${node.item}`);
		}
		let existing = findExisting(oldNodes[node.id]);

		if (existing) {
			// Position is the user's, text is the agent's
			let engineId = oldNodes[node.id];
			outNodes[node.id] = engineId;
			updated++;
			if (kind == 'note' && existing.children) {
				for (let child of [...existing.children]) {
					store.deleteBlock(child);
				}
				fillNote(store, engineId, text, link);
				if (hue) {
					let colour = (DefaultTheme as any).NoteBackgroundColorMap?.[hue];
					if (colour) {
						store.updateBlock(existing, { background: colour });
					}
				}
			}
			else if (kind != 'note') {
				let props: any = { text: new Y.Text(text) };
				if (hue) {
					props.fillColor = palette('Light' + hue);
					props.strokeColor = palette('Medium' + hue);
				}
				crud?.updateElement?.(engineId, props);
			}
			continue;
		}

		let at = positions.get(node.id) || { x: origin.x, y: origin.y, w: 320, h: 140 };
		let xywh = `[${Math.round(at.x)},${Math.round(at.y)},${Math.round(at.w)},${Math.round(at.h)}]`;
		if (kind == 'note') {
			let props: any = { xywh, displayMode: NoteDisplayMode.EdgelessOnly };
			let colour = hue && (DefaultTheme as any).NoteBackgroundColorMap?.[hue];
			if (colour) {
				props.background = colour;
			}
			let id = store.addBlock('affine:note', props, root.id);
			fillNote(store, id, text, link);
			outNodes[node.id] = id;
		}
		else if (kind == 'shape') {
			let id = surface.addElement({
				type: 'shape',
				shapeType: node.shape == 'ellipse'
					? ShapeType.Ellipse
					: node.shape == 'diamond' ? ShapeType.Diamond : ShapeType.Rect,
				radius: node.shape ? 0 : 0.1,
				xywh,
				filled: true,
				fillColor: palette('Light' + (hue || 'Grey')),
				strokeColor: palette('Medium' + (hue || 'Grey')),
				strokeWidth: 2,
				text: new Y.Text(text),
				fontSize: 20,
				fontWeight: FontWeight.Regular,
				textVerticalAlign: TextVerticalAlign.Center,
				// Fixed dark ink: the fills are light pastels in both schemes
				color: DefaultTheme.pureBlack,
			});
			outNodes[node.id] = id;
		}
		else {
			let id = surface.addElement({
				type: 'text',
				xywh,
				text: new Y.Text(text),
				fontSize: 20,
				fontWeight: FontWeight.SemiBold,
				color: DefaultTheme.black,
			});
			outNodes[node.id] = id;
		}
		created++;
	}

	// Connectors, after every node exists
	let oldEdges = map.edges || {};
	let outEdges: Record<string, string> = {};
	let connectors = 0;
	for (let edge of spec.edges || []) {
		let from = outNodes[edge.from];
		let to = outNodes[edge.to];
		if (!from || !to) {
			warnings.push(`edge ${edge.from} -> ${edge.to}: no such node in this spec`);
			continue;
		}
		let key = edgeKey(edge);
		let existing = findExisting(oldEdges[key]);
		if (existing) {
			outEdges[key] = oldEdges[key];
			if (edge.label) {
				crud?.updateElement?.(oldEdges[key], { text: new Y.Text(String(edge.label)) });
			}
			continue;
		}
		let props: any = {
			source: { id: from },
			target: { id: to },
			mode: ConnectorMode.Orthogonal,
			stroke: palette('MediumGrey'),
			strokeWidth: 2,
			frontEndpointStyle: PointStyle.None,
			rearEndpointStyle: PointStyle.Arrow,
		};
		if (edge.label) {
			props.text = new Y.Text(String(edge.label));
		}
		let id = crud?.addElement?.('connector', props) || surface.addElement({ type: 'connector', ...props });
		if (id) {
			outEdges[key] = id;
			connectors++;
		}
		else {
			warnings.push(`edge ${edge.from} -> ${edge.to}: the engine refused it`);
		}
	}

	return { nodes: outNodes, edges: outEdges, created, updated, connectors, warnings };
}

/**
 * The board as a spec, for an agent reading back what the user changed.
 *
 * Lossy on purpose, and it says so in the design doc: every node with text,
 * its box, and the connectors between nodes this map knows. A spec is not a
 * round-trip format -- it is what the agent writes and what it reads to see
 * where its own nodes ended up.
 */
export function describeBoardSpec(store: any, std: any, map: BoardMap = {}): BoardSpec & {
	unknown: number;
} {
	let gfx = std?.get(GfxControllerIdentifier) || null;
	// engine id -> spec id, so a node the agent made is reported by its own name
	let names = new Map<string, string>();
	for (let [specId, engineId] of Object.entries(map.nodes || {})) {
		names.set(engineId, specId);
	}
	let blockText = (model: any): string => {
		let out: string[] = [];
		let walk = (m: any) => {
			let text = m.text?.toString?.() ?? m.props?.text?.toString?.();
			if (text) {
				out.push(text);
			}
			for (let child of m.children || []) {
				walk(child);
			}
		};
		walk(model);
		return out.join('\n');
	};

	let nodes: SpecNode[] = [];
	let unknown = 0;
	let ids = new Map<string, string>();
	for (let model of store.getModelsByFlavour('affine:note') || []) {
		if (model.props?.displayMode === NoteDisplayMode.DocOnly) {
			continue;
		}
		let text = blockText(model);
		if (!text.trim() && !names.has(model.id)) {
			continue;
		}
		let box = parseXYWH(model.props?.xywh || '') || { x: 0, y: 0, w: 0, h: 0 };
		let id = names.get(model.id);
		if (!id) {
			unknown++;
			id = 'board:' + model.id;
		}
		ids.set(model.id, id);
		nodes.push({ id, kind: 'note', text: text.slice(0, 4000), x: box.x, y: box.y, w: box.w, h: box.h });
	}
	for (let el of gfx?.layer?.canvasElements || []) {
		if (el.type != 'shape' && el.type != 'text') {
			continue;
		}
		let text = el.text?.toString?.() || '';
		if (!text.trim() && !names.has(el.id)) {
			continue;
		}
		let box = parseXYWH(el.xywh || '') || { x: 0, y: 0, w: 0, h: 0 };
		let id = names.get(el.id);
		if (!id) {
			unknown++;
			id = 'board:' + el.id;
		}
		ids.set(el.id, id);
		nodes.push({
			id,
			kind: el.type == 'shape' ? 'shape' : 'text',
			text,
			x: box.x, y: box.y, w: box.w, h: box.h,
		});
	}

	let edges: SpecEdge[] = [];
	for (let el of gfx?.layer?.canvasElements || []) {
		if (el.type != 'connector') {
			continue;
		}
		let from = ids.get(el.source?.id);
		let to = ids.get(el.target?.id);
		if (!from || !to) {
			// A connector to something with no text, or drawn to empty space
			continue;
		}
		let label = el.text?.toString?.() || '';
		edges.push(label ? { from, to, label } : { from, to });
	}

	return { nodes, edges, unknown };
}

/**
 * The 14 academic templates in the on-disk spec vocabulary.
 *
 * The templates stay where they are -- they serve the editor's Template panel
 * and need the engine's palette, snapshot transformer and SVG previews, none
 * of which gains anything from moving to disk. What is worth handing the agent
 * is their *vocabulary*: "start from the ablation grid and fill it in from my
 * runs" is get the spec, edit it, write it, apply it.
 *
 * Coordinates are kept, unlike a spec the agent writes from nothing: a
 * template's arrangement is the point of it.
 */
export function templateSpecs(zh: boolean): Array<{ id: string; name: string } & BoardSpec> {
	return SPECS.map(spec => ({
		id: spec.id,
		name: zh ? spec.name[0] : spec.name[1],
		title: zh ? spec.name[0] : spec.name[1],
		nodes: spec.boxes.map((box): SpecNode => {
			let node: SpecNode = {
				id: box.id,
				kind: box.kind,
				text: zh ? box.text[0] : box.text[1],
				x: box.x, y: box.y, w: box.w, h: box.h,
			};
			if (box.hue) {
				node.hue = box.hue;
			}
			if (box.shape) {
				node.shape = box.shape;
			}
			return node;
		}),
		edges: spec.arrows.map((arrow): SpecEdge => ({ from: arrow.from, to: arrow.to })),
	}));
}
