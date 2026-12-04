/**
 * Canvas AI, host side: what chrome needs to propose changes to a board --
 * and nothing that decides about them.
 *
 * Chrome (xpcom/canvas/canvasAI.js) asks the model and keeps the proposals;
 * nothing is added here until the user accepts one. Then exactly that one
 * thing is made: a note, a group around existing notes, a connector between
 * two of them. Each goes through the engine's own store/CRUD, so it is on
 * the undo stack like anything the user draws.
 */
import { EdgelessCRUDIdentifier } from '@blocksuite/affine/blocks/surface';
import { DefaultTheme, NoteDisplayMode } from '@blocksuite/affine-model';
import { GfxControllerIdentifier } from '@blocksuite/std/gfx';
import { Text } from '@blocksuite/store';
import { applyBoardSpec, describeBoardSpec, templateSpecs } from './board-spec';

interface Deps {
	store: () => any;
	std: () => any;
	scheduleSave: () => void;
}

function blockText(model: any): string {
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

export function createCanvasAI({ store, std, scheduleSave }: Deps) {
	function gfx() {
		return std()?.get(GfxControllerIdentifier) || null;
	}

	function crud() {
		return std()?.get(EdgelessCRUDIdentifier) || null;
	}

	function notes() {
		return (store()?.getModelsByFlavour('affine:note') || [])
			.filter((m: any) => m.props.displayMode !== NoteDisplayMode.DocOnly);
	}

	/**
	 * The board: its notes with their text and place, the selection, and
	 * how many groups and connectors it has.
	 */
	function describe() {
		let selected = new Set<string>(gfx()?.selection?.selectedIds || []);
		let elements = gfx()?.layer?.canvasElements || [];
		let nodes = notes().map((m: any) => ({
			id: m.id,
			text: blockText(m).slice(0, 2000),
			box: parseXYWH(m.props.xywh),
			selected: selected.has(m.id),
		})).filter((n: any) => n.text.trim() || n.selected);
		// Shapes and text on the surface count as nodes too when they say something
		for (let el of elements) {
			if (el.type == 'shape' || el.type == 'text') {
				let text = el.text?.toString?.() || '';
				if (text.trim()) {
					nodes.push({ id: el.id, text, box: parseXYWH(el.xywh), selected: selected.has(el.id) });
				}
			}
		}
		return {
			nodes,
			selected: [...selected],
			groups: elements.filter((e: any) => e.type == 'group').length,
			connectors: elements.filter((e: any) => e.type == 'connector').length,
		};
	}

	/** Where a new note goes: right of everything, or at a given point. */
	function freeSlot(width: number) {
		let boxes = notes().map((m: any) => parseXYWH(m.props.xywh)).filter(Boolean) as any[];
		if (!boxes.length) {
			return { x: 80, y: 60 };
		}
		let right = Math.max(...boxes.map(b => b.x + b.w));
		let top = Math.min(...boxes.map(b => b.y));
		return { x: right + 80, y: top };
	}

	/**
	 * A note from text: one paragraph per line, "- " lines as a bulleted
	 * list, a first line ending in ":" or starting "# " as a heading.
	 */
	function addNote({ text = '', x, y, width = 360, background }: any) {
		let s = store();
		if (!s?.root) {
			return { ok: false, reason: 'not-ready' };
		}
		let lines = String(text).split('\n').map(l => l.trimEnd()).filter(l => l.trim());
		let height = Math.min(640, Math.max(96, 48 + lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 40)), 0) * 26));
		let at = x === undefined || y === undefined ? freeSlot(width) : { x, y };
		let props: any = {
			xywh: `[${Math.round(at.x)},${Math.round(at.y)},${width},${height}]`,
			displayMode: NoteDisplayMode.EdgelessOnly,
		};
		// A palette name (Yellow, Blue, ...): the engine's own light/dark pair
		let colour = background && (DefaultTheme as any).NoteBackgroundColorMap?.[background];
		if (colour) {
			props.background = colour;
		}
		let noteId = s.addBlock('affine:note', props, s.root.id);
		lines.forEach((line, i) => {
			let heading = /^#\s+/.test(line) || (i == 0 && lines.length > 1 && line.length < 60 && !/^[-•*]\s/.test(line));
			if (/^[-•*]\s+/.test(line)) {
				s.addBlock('affine:list', { type: 'bulleted', text: new Text(line.replace(/^[-•*]\s+/, '')) }, noteId);
			}
			else {
				s.addBlock('affine:paragraph', { type: heading ? 'h4' : 'text', text: new Text(line.replace(/^#\s+/, '')) }, noteId);
			}
		});
		if (!lines.length) {
			s.addBlock('affine:paragraph', { text: new Text('') }, noteId);
		}
		scheduleSave();
		return { ok: true, id: noteId };
	}

	function exists(id: string) {
		return !!(store()?.getBlock?.(id) || gfx()?.getElementById?.(id) || crud()?.getElementById?.(id));
	}

	/** A group around existing nodes. Refused when any of them is gone. */
	function group({ ids, title }: any) {
		let c = crud();
		if (!c || !ids?.length) {
			return { ok: false, reason: 'not-ready' };
		}
		if (!ids.every(exists)) {
			return { ok: false, reason: 'gone' };
		}
		let children: Record<string, true> = {};
		for (let id of ids) {
			children[id] = true;
		}
		let id = c.addElement('group', { children, title: String(title || '') });
		scheduleSave();
		return id ? { ok: true, id } : { ok: false, reason: 'failed' };
	}

	/** A connector from one node to another, with an optional label. */
	function connect({ from, to, label }: any) {
		let c = crud();
		if (!c) {
			return { ok: false, reason: 'not-ready' };
		}
		if (!exists(from) || !exists(to)) {
			return { ok: false, reason: 'gone' };
		}
		let props: any = { source: { id: from }, target: { id: to } };
		if (label) {
			props.text = String(label);
		}
		let id = c.addElement('connector', props);
		scheduleSave();
		return id ? { ok: true, id } : { ok: false, reason: 'failed' };
	}

	/** For tests: how many of each the board holds. */
	function count() {
		let elements = gfx()?.layer?.canvasElements || [];
		return {
			notes: notes().length,
			groups: elements.filter((e: any) => e.type == 'group').length,
			connectors: elements.filter((e: any) => e.type == 'connector').length,
		};
	}

	function select({ ids }: any) {
		let g = gfx();
		if (!g) {
			return false;
		}
		g.selection.set({ elements: ids || [], editing: false });
		return true;
	}

	/**
	 * Compile a board spec the agent wrote onto this board (board-spec.ts).
	 *
	 * The spec arrived as a file in the project's canvas/ folder; chrome read
	 * it, resolved any library keys to zotero:// links (`items`) and brought
	 * the spec-id -> engine-id map from the last apply. Everything here goes
	 * through the store, so it is one undo away.
	 */
	function applySpec({ spec, map, items }: any) {
		let s = store();
		if (!s?.root) {
			return { ok: false, reason: 'not-ready' };
		}
		let resolve = (key: string) => (items && items[key]) || null;
		let result = applyBoardSpec(s, std(), spec || {}, map || {}, resolve);
		scheduleSave();
		return Object.assign({ ok: true }, result);
	}

	/** This board as a spec, so the agent can see what the user changed. */
	function describeSpec({ map }: any = {}) {
		let s = store();
		if (!s?.root) {
			return { ok: false, reason: 'not-ready' };
		}
		return Object.assign({ ok: true }, describeBoardSpec(s, std(), map || {}));
	}

	/** The academic templates as specs, for an agent starting from one. */
	function templates({ zh }: any = {}) {
		return { ok: true, templates: templateSpecs(!!zh) };
	}

	return {
		methods: {
			describe, addNote, group, connect, count, select,
			applySpec, describeSpec, templates,
		} as Record<string, (args: any) => any>,
	};
}
