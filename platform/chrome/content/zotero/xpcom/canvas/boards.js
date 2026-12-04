/*
	***** BEGIN LICENSE BLOCK *****

	Copyright © 2026 Ahafrog

	This file is part of Zotero.

	Zotero is free software: you can redistribute it and/or modify
	it under the terms of the GNU Affero General Public License as published by
	the Free Software Foundation, either version 3 of the License, or
	(at your option) any later version.

	Zotero is distributed in the hope that it will be useful,
	but WITHOUT ANY WARRANTY; without even the implied warranty of
	MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
	GNU Affero General Public License for more details.

	You should have received a copy of the GNU Affero General Public License
	along with Zotero.  If not, see <http://www.gnu.org/licenses/>.

	***** END LICENSE BLOCK *****
*/

/**
 * Board specs: the agent's way onto the canvas.
 *
 * A canvas is a YDoc, which is the editor's own format and no one else's --
 * so an agent cannot read or write `.afcanvas` any more than it can read a
 * .sqlite. What it can write is a plain JSON file beside it:
 *
 *   <project>/canvas/<name>.afboard.json          what the agent wrote
 *   <project>/canvas/<name>.assets/board.json     spec id -> engine id
 *
 * The spec is a *source*, not the source of truth. It is compiled onto the
 * board (board-spec.ts, inside the host) rather than rendered as the board,
 * which is what lets this exist without a file watcher, a merge engine or a
 * daemon -- see
 * docs/superpowers/specs/2026-11-25-agent-driven-canvas-design.md for why the
 * other way round costs more than it is worth here.
 *
 * Applying is an upsert by the agent's own ids: a node the spec does not name
 * is never touched, an existing node keeps where the user put it, and the
 * whole apply lands on the engine's undo stack.
 *
 * Must load after canvasInstance.js so Ahafrog.Canvas already exists.
 *
 * @namespace
 */
Ahafrog.Canvas = Ahafrog.Canvas || {};

Ahafrog.Canvas.Boards = new function () {
	this.SPEC_EXT = '.afboard.json';
	this.MAP_NAME = 'board.json';

	function assetsDir(canvasPath) {
		return canvasPath.slice(0, -Ahafrog.Canvas.Files.EXT.length) + '.assets';
	}

	/**
	 * The spec file that belongs to a canvas.
	 *
	 * Named after the canvas file, not its title: the title is what the user
	 * renamed the tab to and can change under the agent's feet, while the
	 * path is what images and links already point at.
	 *
	 * @param {String} canvasPath - a .afcanvas path
	 * @return {String}
	 */
	this.specPath = function (canvasPath) {
		return canvasPath.slice(0, -Ahafrog.Canvas.Files.EXT.length) + this.SPEC_EXT;
	};

	this.mapPath = function (canvasPath) {
		return PathUtils.join(assetsDir(canvasPath), this.MAP_NAME);
	};

	/**
	 * @param {String} canvasPath
	 * @return {Promise<Object|null>} the spec, or null when there is none
	 */
	this.readSpec = async function (canvasPath) {
		let path = this.specPath(canvasPath);
		if (!await IOUtils.exists(path)) {
			return null;
		}
		let spec = await IOUtils.readJSON(path);
		if (!spec || typeof spec != 'object' || Array.isArray(spec)) {
			throw new Error('Not a board spec: ' + path);
		}
		return spec;
	};

	this.writeSpec = async function (canvasPath, spec) {
		let path = this.specPath(canvasPath);
		await IOUtils.writeJSON(path, spec, { tmpPath: path + '.tmp' });
		return path;
	};

	this.readMap = async function (canvasPath) {
		try {
			let map = await IOUtils.readJSON(this.mapPath(canvasPath));
			return {
				nodes: map?.nodes && typeof map.nodes == 'object' ? map.nodes : {},
				edges: map?.edges && typeof map.edges == 'object' ? map.edges : {}
			};
		}
		catch {
			// No apply has run on this canvas yet
			return { nodes: {}, edges: {} };
		}
	};

	this.writeMap = async function (canvasPath, map) {
		let dir = assetsDir(canvasPath);
		await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
		let path = this.mapPath(canvasPath);
		await IOUtils.writeJSON(path, map, { tmpPath: path + '.tmp' });
	};

	/**
	 * zotero:// links for the library keys a spec's nodes name.
	 *
	 * Resolved here rather than in the host: the iframe has no XPCOM, and a
	 * key that names nothing should be a warning on the apply rather than a
	 * dead link on the board.
	 *
	 * @param {Object} spec
	 * @param {Integer} libraryID
	 * @return {Promise<Object>} key -> { href, label }
	 */
	this.resolveItems = async function (spec, libraryID) {
		let out = {};
		let isZH = /^zh/i.test(Ahafrog.AF?.I18n?.surfaceLocale?.() || '');
		let keys = [...new Set((spec?.nodes || [])
			.map((node) => {
				return node && typeof node.item == 'string' ? node.item.trim() : '';
			})
			.filter(Boolean))];
		for (let key of keys) {
			let item = await Zotero.Items.getByLibraryAndKeyAsync(libraryID, key);
			if (!item || item.deleted) {
				continue;
			}
			let paper = item.isRegularItem() ? item : (item.parentItem || item);
			out[key] = {
				href: 'zotero://select/'
					+ Zotero.API.getLibraryPrefix(paper.libraryID) + '/items/' + paper.key,
				label: isZH ? '在文献库中显示' : 'Show in Library'
			};
		}
		return out;
	};

	/**
	 * Find a canvas in a project by file name or title.
	 *
	 * The agent names a canvas the way the user does -- "Taxonomy" -- so both
	 * the file stem and the title it was renamed to are accepted.
	 *
	 * @param {Zotero.Collection} collection
	 * @param {String} name
	 * @return {Promise<String|null>} its path
	 */
	this.find = async function (collection, name) {
		let wanted = String(name || '').trim().toLowerCase();
		if (!wanted) {
			return null;
		}
		// A path the agent read out of list_canvases
		if (wanted.endsWith(Ahafrog.Canvas.Files.EXT)
				&& await IOUtils.exists(String(name).trim())) {
			return String(name).trim();
		}
		let stem = wanted.endsWith(Ahafrog.Canvas.Files.EXT)
			? wanted.slice(0, -Ahafrog.Canvas.Files.EXT.length)
			: wanted;
		for (let canvas of await Ahafrog.Canvas.Files.list(collection)) {
			if (Ahafrog.Canvas.Files.titleFromPath(canvas.path).toLowerCase() == stem
					|| String(canvas.title || '').toLowerCase() == stem) {
				return canvas.path;
			}
		}
		return null;
	};

	/**
	 * The canvas tab for a file, opened if it is not already.
	 *
	 * Opening is not a cost to work around: a board the agent just laid out is
	 * the thing the researcher asked to see. The headless alternative -- a
	 * hidden iframe booting the ~15MB engine bundle -- is noted as later work
	 * in the design doc, for the case where the agent wants to prepare a board
	 * without taking over the window.
	 *
	 * @param {String} canvasPath
	 * @param {Zotero.Collection} collection
	 * @return {Promise<Object>} the CanvasInstance
	 */
	this.instanceFor = async function (canvasPath, collection) {
		let instance = await Ahafrog.Canvas.open({
			file: canvasPath,
			collection,
			window: Zotero.getMainWindow()
		});
		if (!await instance.whenReady()) {
			throw new Error('Canvas did not finish loading');
		}
		return instance;
	};

	/**
	 * Compile a canvas's spec file onto its board.
	 *
	 * @param {Zotero.Collection} collection
	 * @param {String} name - canvas name or path
	 * @param {Object} [options]
	 * @param {Object} [options.spec] - a spec to use instead of the file's
	 * @return {Promise<Object>} { path, created, updated, connectors, warnings }
	 */
	this.apply = async function (collection, name, { spec } = {}) {
		let path = await this.find(collection, name);
		if (!path) {
			throw new Error('No canvas named ' + name + ' in ' + collection.name);
		}
		let board = spec || await this.readSpec(path);
		if (!board) {
			throw new Error('No spec at ' + this.specPath(path)
				+ ' -- write one there first');
		}
		if (spec) {
			await this.writeSpec(path, spec);
		}
		let instance = await this.instanceFor(path, collection);
		let map = await this.readMap(path);
		let items = await this.resolveItems(board, instance.libraryID);
		let result = await instance.call('applySpec', { spec: board, map, items }, 30000);
		if (!result?.ok) {
			throw new Error('Canvas refused the spec: ' + (result?.reason || 'unknown'));
		}
		await this.writeMap(path, { nodes: result.nodes, edges: result.edges });
		// The apply is in the document; make sure it is in the file too, so an
		// agent that reads back a moment later is not racing the debounce
		await instance.flush();
		return {
			path,
			spec: this.specPath(path),
			created: result.created,
			updated: result.updated,
			connectors: result.connectors,
			warnings: result.warnings || []
		};
	};

	/**
	 * A canvas's board as a spec -- what the user has made of it.
	 *
	 * Nodes the agent put there are reported under the agent's own ids; a node
	 * the user drew themselves comes back as `board:<engine id>`, which is a
	 * usable id to connect to but is not stable across a rebuild of the doc.
	 *
	 * @param {Zotero.Collection} collection
	 * @param {String} name
	 * @return {Promise<Object>} { path, title, nodes, edges, unknown }
	 */
	this.describe = async function (collection, name) {
		let path = await this.find(collection, name);
		if (!path) {
			throw new Error('No canvas named ' + name + ' in ' + collection.name);
		}
		let instance = await this.instanceFor(path, collection);
		let map = await this.readMap(path);
		let result = await instance.call('describeSpec', { map }, 20000);
		if (!result?.ok) {
			throw new Error('Canvas could not be read: ' + (result?.reason || 'unknown'));
		}
		let meta = await Ahafrog.Canvas.Files.readMeta(path);
		return {
			path,
			spec: this.specPath(path),
			title: meta.title || Ahafrog.Canvas.Files.titleFromPath(path),
			nodes: result.nodes,
			edges: result.edges,
			unknown: result.unknown
		};
	};

	/**
	 * The canvases in a project, with whether each has a spec.
	 *
	 * @param {Zotero.Collection} collection
	 * @return {Promise<Object[]>}
	 */
	this.list = async function (collection) {
		let out = [];
		for (let canvas of await Ahafrog.Canvas.Files.list(collection)) {
			out.push({
				title: canvas.title,
				path: canvas.path,
				spec: await IOUtils.exists(this.specPath(canvas.path))
					? this.specPath(canvas.path)
					: null,
				modified: canvas.modified
			});
		}
		return out;
	};

	/**
	 * A new, empty canvas and the path its spec goes at.
	 *
	 * @param {Zotero.Collection} collection
	 * @param {String} title
	 * @return {Promise<Object>} { path, spec, title }
	 */
	this.create = async function (collection, title) {
		let path = await Ahafrog.Canvas.Files.create(collection, title);
		return {
			path,
			spec: this.specPath(path),
			title: (await Ahafrog.Canvas.Files.readMeta(path)).title
				|| Ahafrog.Canvas.Files.titleFromPath(path)
		};
	};
};
