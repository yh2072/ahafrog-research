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
 * Where the ledger is kept: its own SQLite file in the data directory,
 * ahafrog-ledger.sqlite.
 *
 * Not a table in zotero.sqlite. That schema belongs to Zotero and moves with
 * every upstream release; a file of our own has its own version and never
 * meets a Zotero upgrade.
 *
 * There is an append and there are reads. There is no update and no delete:
 * an event, once written, is what happened. A deleted item keeps its events;
 * the views say the item is gone.
 */
Ahafrog.AI.Ledger.Store = new function () {
	const DB_NAME = 'ahafrog-ledger';
	const SCHEMA_VERSION = 1;
	// SQLite's default limit on bound parameters is 32766; stay well under it
	const CHUNK = 500;

	let _db = null;
	let _opening = null;
	let _path = null;

	async function _open() {
		if (_db) {
			return _db;
		}
		if (!_opening) {
			_opening = (async () => {
				let db = new Zotero.DBConnection(_path || DB_NAME);
				await db.queryAsync('PRAGMA journal_mode = WAL');
				let version = 0;
				if (await db.tableExists('meta')) {
					version = parseInt(await db.valueQueryAsync(
						"SELECT value FROM meta WHERE key = 'schema'"
					)) || 0;
				}
				if (version > SCHEMA_VERSION) {
					throw new Error(`ledger schema ${version} is newer than this build (${SCHEMA_VERSION})`);
				}
				if (version < SCHEMA_VERSION) {
					await db.executeTransaction(async () => {
						await db.queryAsync('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)');
						await db.queryAsync(`CREATE TABLE IF NOT EXISTS events (
							id TEXT PRIMARY KEY,
							at INTEGER NOT NULL,
							actorKind TEXT NOT NULL,
							actor TEXT NOT NULL,
							action TEXT NOT NULL,
							decision TEXT,
							note TEXT,
							data TEXT,
							libraryID INTEGER
						)`);
						await db.queryAsync(`CREATE TABLE IF NOT EXISTS edges (
							eventID TEXT NOT NULL REFERENCES events(id),
							role TEXT NOT NULL CHECK (role IN ('input', 'output')),
							ref TEXT NOT NULL,
							PRIMARY KEY (eventID, role, ref)
						)`);
						await db.queryAsync('CREATE INDEX IF NOT EXISTS edgesByRef ON edges(ref, role)');
						await db.queryAsync('CREATE INDEX IF NOT EXISTS eventsByTime ON events(at)');
						await db.queryAsync(
							"INSERT OR REPLACE INTO meta VALUES ('schema', ?)", [String(SCHEMA_VERSION)]
						);
					});
				}
				_db = db;
				Zotero.addShutdownListener(() => this.close());
				return db;
			})().finally(() => {
				_opening = null;
			});
		}
		return _opening;
	}

	/**
	 * Write an event normalized by Ahafrog.AI.Ledger. Writing the same event
	 * twice is a no-op: its ID is its content.
	 */
	this.append = async function (event) {
		let db = await _open.call(this);
		await db.executeTransaction(async () => {
			await db.queryAsync(
				'INSERT OR IGNORE INTO events VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
				[
					event.id,
					event.at,
					event.actorKind,
					event.actor,
					event.action,
					event.decision,
					event.note,
					event.data === null ? null : JSON.stringify(event.data),
					event.libraryID
				]
			);
			for (let [role, refs] of [['input', event.inputs], ['output', event.outputs]]) {
				for (let ref of refs) {
					await db.queryAsync(
						'INSERT OR IGNORE INTO edges VALUES (?, ?, ?)', [event.id, role, ref]
					);
				}
			}
		});
	};

	/** Events that list any of refs as an output. */
	this.producing = async function (refs) {
		return _eventsByRef.call(this, refs, "AND role = 'output'");
	};

	/** Events that list any of refs as an input or an output. */
	this.touching = async function (refs) {
		return _eventsByRef.call(this, refs, '');
	};

	/**
	 * Events that took any of refs as an input, counting a page or figure of
	 * a paper (item:KEY#p3) as the paper.
	 */
	this.using = async function (refs) {
		let db = await _open.call(this);
		let ids = new Set();
		for (let ref of refs) {
			// A range on the index, not LIKE: LIKE would scan the table
			let found = await db.columnQueryAsync(
				"SELECT DISTINCT eventID FROM edges WHERE role = 'input' "
				+ 'AND (ref = ? OR (ref >= ? AND ref < ?))',
				[ref, ref + '#', ref + '$']
			);
			for (let id of found) {
				ids.add(id);
			}
		}
		return ids.size ? this.get([...ids]) : [];
	};

	/** Events by ID, in no particular order. */
	this.get = async function (ids) {
		let db = await _open.call(this);
		let rows = [];
		for (let i = 0; i < ids.length; i += CHUNK) {
			let chunk = ids.slice(i, i + CHUNK);
			rows.push(...await db.queryAsync(
				`SELECT * FROM events WHERE id IN (${chunk.map(() => '?').join(', ')})`, chunk
			));
		}
		return _withEdges(db, rows);
	};

	this.close = async function () {
		let db = _db;
		_db = null;
		if (db) {
			// For good: a later _open() makes a new connection, so this one's idle backup
			// must not bring it back
			await db.closeDatabase(true);
		}
	};

	/**
	 * Point the store at another file (tests), closing the current one.
	 *
	 * @param {String|null} path - absolute path, or null for the data directory
	 */
	this.useFile = async function (path) {
		await this.close();
		_path = path;
	};

	async function _eventsByRef(refs, roleClause) {
		let db = await _open.call(this);
		let ids = new Set();
		for (let i = 0; i < refs.length; i += CHUNK) {
			let chunk = refs.slice(i, i + CHUNK);
			let found = await db.columnQueryAsync(
				`SELECT DISTINCT eventID FROM edges WHERE ref IN (${chunk.map(() => '?').join(', ')}) ${roleClause}`,
				chunk
			);
			for (let id of found) {
				ids.add(id);
			}
		}
		return ids.size ? this.get([...ids]) : [];
	}

	async function _withEdges(db, rows) {
		let events = new Map();
		for (let row of rows) {
			events.set(row.id, {
				id: row.id,
				at: row.at,
				actorKind: row.actorKind,
				actor: row.actor,
				action: row.action,
				decision: row.decision,
				note: row.note,
				data: row.data === null ? null : JSON.parse(row.data),
				libraryID: row.libraryID,
				inputs: [],
				outputs: []
			});
		}
		let ids = [...events.keys()];
		for (let i = 0; i < ids.length; i += CHUNK) {
			let chunk = ids.slice(i, i + CHUNK);
			let edges = await db.queryAsync(
				`SELECT eventID, role, ref FROM edges WHERE eventID IN (${chunk.map(() => '?').join(', ')})`
				+ ' ORDER BY ref',
				chunk
			);
			for (let edge of edges) {
				events.get(edge.eventID)[edge.role == 'input' ? 'inputs' : 'outputs'].push(edge.ref);
			}
		}
		return [...events.values()];
	}
};
