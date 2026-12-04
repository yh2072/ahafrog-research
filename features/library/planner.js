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
 * A project's plan: tasks on a three-column board, and milestones.
 *
 * Stored as <project>/planner.json, beside the work it plans, for the same
 * reason everything else in a project is a file: it travels with the folder,
 * syncs with whatever syncs the folder, and is readable without the app. A
 * subproject has its own folder and so its own plan.
 *
 * Writes are whole-file and serialised per project; the plan is small and a
 * last-writer-wins file is the honest model for a single user.
 *
 * @namespace
 */
Zotero.Planner = new function () {
  this.STATUSES = ['todo', 'doing', 'done'];
  const FILE = 'planner.json';
  const VERSION = 1;

  let chains = new Map();

  function empty() {
    return { version: VERSION, tasks: [], milestones: [] };
  }

  function newID() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  async function pathFor(collection) {
    return PathUtils.join(await Zotero.Projects.ensure(collection), FILE);
  }

  /**
   * @param {Zotero.Collection} collection
   * @return {Promise<Object>} { version, tasks: [...], milestones: [...] }
   */
  this.load = async function (collection) {
    // A collection with no folder has no plan yet, and reading one must
    // not make the folder: that happens on the first write
    if (!Zotero.Projects.isProject(collection)) {
      return empty();
    }
    let path = await pathFor(collection);
    let data;
    try {
      data = await IOUtils.readJSON(path);
    }
    catch (e) {
      // No plan yet is the ordinary state, not an error
      if (e.name == 'NotFoundError' || !(await IOUtils.exists(path))) {
        return empty();
      }
      // A plan that is there but does not parse -- a sync conflict, a
      // hand edit -- is set aside under its own name rather than read
      // as empty: the next change would otherwise write an empty board
      // over every task in it
      let kept = path.replace(/\.json$/, `.unreadable-${Date.now()}.json`);
      try {
        await IOUtils.move(path, kept, { noOverwrite: true });
      }
      catch (moveError) {
        Zotero.logError(moveError);
        throw e;
      }
      Zotero.logError(`Planner: ${path} did not parse; kept as ${kept}`);
      return empty();
    }
    if (!data || typeof data != 'object' || Array.isArray(data)) {
      data = {};
    }
    return {
      ...empty(),
      ...data,
      tasks: Array.isArray(data.tasks) ? data.tasks : [],
      milestones: Array.isArray(data.milestones) ? data.milestones : []
    };
  };

  /**
   * Apply a change to a project's plan and write it.
   *
   * @param {Zotero.Collection} collection
   * @param {Function} change - (plan) => void, mutates in place
   * @return {Promise<Object>} the plan as written
   */
  this.update = function (collection, change) {
    let key = collection.key;
    let run = (chains.get(key) || Promise.resolve()).then(async () => {
      let plan = await this.load(collection);
      change(plan);
      plan.version = VERSION;
      await IOUtils.writeJSON(await pathFor(collection), plan, { tmpPath: (await pathFor(collection)) + '.tmp' });
      return plan;
    });
    // Keep the chain alive past a failed write so the next one still runs
    chains.set(key, run.catch(() => {}));
    return run;
  };

  this.addTask = function (collection, { title, status = 'todo', due = null }) {
    let task = { id: newID(), title: String(title).trim(), status, due, created: new Date().toISOString() };
    return this.update(collection, (plan) => plan.tasks.push(task)).then(() => task);
  };

  this.updateTask = function (collection, id, fields) {
    return this.update(collection, (plan) => {
      let task = plan.tasks.find((t) => t.id == id);
      if (task) {
        Object.assign(task, fields);
      }
    });
  };

  this.removeTask = function (collection, id) {
    return this.update(collection, (plan) => {
      plan.tasks = plan.tasks.filter((t) => t.id != id);
    });
  };

  this.addMilestone = function (collection, { title, date }) {
    let milestone = { id: newID(), title: String(title).trim(), date, done: false };
    return this.update(collection, (plan) => {
      plan.milestones.push(milestone);
      plan.milestones.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    }).then(() => milestone);
  };

  this.updateMilestone = function (collection, id, fields) {
    return this.update(collection, (plan) => {
      let m = plan.milestones.find((x) => x.id == id);
      if (m) {
        Object.assign(m, fields);
      }
      plan.milestones.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    });
  };

  this.removeMilestone = function (collection, id) {
    return this.update(collection, (plan) => {
      plan.milestones = plan.milestones.filter((m) => m.id != id);
    });
  };
}();
