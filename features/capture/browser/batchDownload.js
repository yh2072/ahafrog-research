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
 * "批量机构下载": "通过机构获取 PDF" (libkey.js) for a list of DOIs, one
 * after another, in the browser tab the person is already signed in to
 * their school through.
 *
 * The list is the project's data/references_jcr.csv (id, doi, ...,
 * JIF_quartile, ...): the DOIs of the wanted quartiles whose PDF is not yet
 * in data/papers/. Each PDF goes where a hand-made save puts it (the
 * project and the library, by Zotero.WebBrowser.Save) and is copied to
 * data/papers/<id>_<doi>.pdf.
 *
 * This is a person's own library access used at the pace of a person.
 * Publishers forbid systematic bulk downloading and a school may cut off an
 * address that does it, so the run is slow and stops by itself:
 *
 * - a random pause of 12-22 s between papers;
 * - a rest of 10 minutes after every 25 papers;
 * - at most 300 papers a day (counted in the state file, so a restart does
 *   not reset it);
 * - at the first sign of a block -- a CAPTCHA or bot-check page, HTTP 429 --
 *   it stops at once; after 5 papers in a row that fail otherwise (403, no
 *   PDF, timeout), or 10 in a row LibKey has no access to, it stops too,
 *   because the session is probably no longer signed in;
 * - a sign-in page waits for the person to sign in (5 minutes), then stops.
 *
 * Progress is kept in data/batch_state.json and every outcome is appended
 * to data/batch_download_log.csv, so a stopped run resumes where it was.
 *
 * @namespace
 */
Zotero.WebBrowser.BatchDownload = new function () {
  const DEFAULTS = {
    quartiles: ['Q1'],
    // The column `aesthetic` of references_jcr.csv: k direct, b background, d not
    aesthetic: ['k', 'b'],
    minDelay: 12 * 1000,
    maxDelay: 22 * 1000,
    batchSize: 25,
    batchRest: 10 * 60 * 1000,
    dailyCap: 300,
    itemTimeout: 90 * 1000,
    loginWait: 5 * 60 * 1000,
    maxFailuresInARow: 5,
    maxNoAccessInARow: 10
  };
  const POLL_MS = 1500;
  // A page that says it is checking the visitor, not showing the paper
  const BLOCK_RE = /captcha|just a moment|verify (?:you are|you're) (?:a )?human|are you a robot|unusual traffic|access denied|attention required|cf-chl|challenges\.cloudflare\.com|px-captcha|press (?:&|and) hold/i;
  const STATE_FILE = 'batch_state.json';
  const LOG_FILE = 'batch_download_log.csv';

  let run = null;

  this.isRunning = function () {
    return !!run;
  };

  /**
   * Stop after the paper in hand.
   */
  this.stop = function (reason = 'stopped') {
    if (run && !run.stopReason) {
      run.stopReason = reason;
      run.wake?.();
    }
  };

  /**
   * @param {Object} options
   * @param {Zotero.Collection} options.collection - the project
   * @param {Window} [options.window]
   * @param {Function} [options.onProgress] - called with a line of text
   * @param {Object} [options.limits] - any of DEFAULTS
   * @return {Promise<Object>} { reason, done, failed, remaining }
   */
  this.start = async function ({ collection, window: win, onProgress = () => {}, limits = {} }) {
    if (run) {
      throw new Error('BatchDownload: already running');
    }
    let LibKey = Zotero.WebBrowser.LibKey;
    if (!LibKey.getLibraryID()) {
      throw new Error('BatchDownload: choose your institution first (Institution button)');
    }
    let folder = collection && Zotero.Projects.folderFor(collection);
    if (!folder) {
      throw new Error('BatchDownload: no project folder');
    }
    let cfg = { ...DEFAULTS, ...limits };
    let dataDir = PathUtils.join(folder, 'data');
    let papersDir = PathUtils.join(dataDir, 'papers');
    await IOUtils.makeDirectory(papersDir, { createAncestors: true });

    run = { stopReason: null, wake: null };
    try {
      let state = await _loadState(dataDir);
      let queue = await _queue(dataDir, cfg, state);
      onProgress(`${queue.length} papers to fetch`);

      let instance = await Zotero.WebBrowser.open({ collection, window: win });
      let sinceRest = 0;
      let failuresInARow = 0;
      let noAccessInARow = 0;
      let done = 0;
      let failed = 0;
      let n = 0;

      for (let row of queue) {
        if (run.stopReason) {
          break;
        }
        let today = _today();
        if ((state.days[today] || 0) >= cfg.dailyCap) {
          run.stopReason = 'daily cap reached';
          break;
        }
        n++;
        onProgress(`${n}/${queue.length} ${row.doi}`);
        state.days[today] = (state.days[today] || 0) + 1;
        let outcome = await _fetchOne(instance, row, cfg, onProgress, run);

        if (outcome.status == 'stopped') {
          n--;
          break;
        }
        if (outcome.status == 'ok') {
          try {
            let src = await outcome.result.attachment.getFilePathAsync();
            let name = `${String(row.id).padStart(5, '0')}_${row.doi.replace(/[^\w.-]+/g, '_').slice(0, 80)}.pdf`;
            await IOUtils.copy(src, PathUtils.join(papersDir, name));
          }
          catch (e) {
            Zotero.logError(e);
          }
          done++;
          failuresInARow = 0;
          noAccessInARow = 0;
        } else
        if (outcome.status == 'no_access') {
          failed++;
          noAccessInARow++;
        } else
        {
          failed++;
          failuresInARow++;
          noAccessInARow = 0;
        }
        state.items[row.doi] = { status: outcome.status, at: new Date().toISOString() };
        await _save(dataDir, state);
        await _log(dataDir, row, outcome);

        if (outcome.status == 'blocked') {
          run.stopReason = 'blocked: ' + outcome.detail;
          break;
        }
        if (outcome.status == 'login_needed') {
          run.stopReason = 'not signed in to the school';
          break;
        }
        if (failuresInARow >= cfg.maxFailuresInARow) {
          run.stopReason = `${failuresInARow} failures in a row`;
          break;
        }
        if (noAccessInARow >= cfg.maxNoAccessInARow) {
          run.stopReason = `no access to ${noAccessInARow} papers in a row; sign in again`;
          break;
        }
        if (run.stopReason || n == queue.length) {
          break;
        }

        sinceRest++;
        if (sinceRest >= cfg.batchSize) {
          sinceRest = 0;
          onProgress(`resting ${Math.round(cfg.batchRest / 60000)} min after ${cfg.batchSize} papers`);
          await _sleep(cfg.batchRest, run);
        } else
        {
          await _sleep(cfg.minDelay + Math.random() * (cfg.maxDelay - cfg.minDelay), run);
        }
      }
      let result = {
        reason: run.stopReason || 'finished',
        done,
        failed,
        remaining: Math.max(0, queue.length - n)
      };
      onProgress(`stopped (${result.reason}): ${done} saved, ${failed} not, ${result.remaining} left`);
      return result;
    } finally
    {
      run = null;
    }
  };

  /**
   * One paper: LibKey, then whatever PDF arrives. Resolves with
   * { status: ok | no_access | blocked | login_needed | denied | timeout |
   * save_failed | error, ... }, never rejects.
   */
  function _fetchOne(instance, row, cfg, onProgress, runState) {
    return new Promise((resolve) => {
      let finished = false;
      let timer = null;
      let deadline = Date.now() + cfg.itemTimeout;
      let loginSince = 0;
      let triedPage = false;
      let finish = (outcome) => {
        if (finished) {
          return;
        }
        finished = true;
        clearInterval(timer);
        instance._watch = null;
        instance._wantPDFUntil = 0;
        resolve(outcome);
      };
      instance._watch = {
        onSaved: (result) => finish({ status: 'ok', result }),
        onFailed: (e) => finish({ status: 'save_failed', detail: String(e.message || e) }),
        onHTTP: (status, url) => {
          if (status == 429) {
            finish({ status: 'blocked', detail: '429 ' + url });
          } else
          if (status == 403 || status == 503) {
            finish({ status: 'denied', detail: status + ' ' + url });
          }
        }
      };
      runState.wake = () => finish({ status: 'stopped' });
      instance._wantPDFUntil = deadline;
      instance.getViaInstitution(row.doi).then((r) => {
        if (r == 'no-access') {
          finish({ status: 'no_access' });
        }
      }, (e) => finish({ status: 'error', detail: String(e.message || e) }));

      timer = setInterval(() => {
        try {
          let title = instance.page?.title || '';
          let url = instance.page?.url || '';
          if (BLOCK_RE.test(title) || BLOCK_RE.test(url)) {
            finish({ status: 'blocked', detail: title || url });
            return;
          }
          let host = '';
          try {
            host = Services.io.newURI(url).host;
          }
          catch {}
          if (host && Zotero.WebBrowser.LibKey.isSignInHost(host)) {
            // Wait for the person to sign in, within reason
            loginSince = loginSince || Date.now();
            deadline = Math.max(deadline, loginSince + cfg.loginWait);
            if (Date.now() - loginSince > cfg.loginWait) {
              finish({ status: 'login_needed', detail: host });
            } else
            {
              onProgress('sign in to your school in the browser tab…');
            }
            return;
          }
          loginSince = 0;
          // The publisher's page names the PDF: fetch it, once
          if (!triedPage && instance.page?.pdfURL && !instance._loading) {
            triedPage = true;
            instance.fetchPDF(instance.page.pdfURL);
          }
          if (Date.now() > deadline) {
            finish({ status: 'timeout' });
          }
        }
        catch (e) {
          Zotero.logError(e);
        }
      }, POLL_MS);
    });
  }

  /**
   * The DOIs to fetch: wanted quartile, no PDF in data/papers yet, not
   * already settled by an earlier run (a no_access one is tried again only
   * in a later run: its status is dropped here when the day is new).
   */
  async function _queue(dataDir, cfg, state) {
    let csv = PathUtils.join(dataDir, 'references_jcr.csv');
    if (!(await IOUtils.exists(csv))) {
      throw new Error('BatchDownload: ' + csv + ' not found');
    }
    let rows = _parseCSV(await IOUtils.readUTF8(csv));
    let head = rows.shift().map((h) => h.replace(/^﻿/, ''));
    let col = (name) => head.indexOf(name);
    let iId = col('id');
    let iDOI = col('doi');
    let iQ = col('JIF_quartile');
    let iA = col('aesthetic');
    let have = new Set();
    for (let dir of ['papers', 'papers_non_q1']) {
      let p = PathUtils.join(dataDir, dir);
      if (!(await IOUtils.exists(p))) {
        continue;
      }
      for (let f of await IOUtils.getChildren(p)) {
        let m = PathUtils.filename(f).match(/^(\d+)_/);
        if (m) {
          have.add(Number(m[1]));
        }
      }
    }
    let queue = [];
    for (let r of rows) {
      let id = Number(r[iId]);
      let doi = (r[iDOI] || '').trim();
      if (!doi || !cfg.quartiles.includes(r[iQ]) || have.has(id) ||
      iA >= 0 && !cfg.aesthetic.includes(r[iA])) {
        continue;
      }
      let prev = state.items[doi];
      if (prev && ['ok', 'no_access', 'denied'].includes(prev.status)) {
        continue;
      }
      queue.push({ id, doi });
    }
    return queue;
  }

  // Quoted fields, doubled quotes, newlines inside quotes
  function _parseCSV(text) {
    let rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      let c = text[i];
      if (quoted) {
        if (c == '"') {
          if (text[i + 1] == '"') {
            field += '"';
            i++;
          } else
          {
            quoted = false;
          }
        } else
        {
          field += c;
        }
      } else
      if (c == '"') {
        quoted = true;
      } else
      if (c == ',') {
        row.push(field);
        field = '';
      } else
      if (c == '\n' || c == '\r') {
        if (c == '\r' && text[i + 1] == '\n') {
          i++;
        }
        row.push(field);
        field = '';
        if (row.length > 1 || row[0] !== '') {
          rows.push(row);
        }
        row = [];
      } else
      {
        field += c;
      }
    }
    if (field !== '' || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }

  async function _loadState(dataDir) {
    let path = PathUtils.join(dataDir, STATE_FILE);
    try {
      let s = JSON.parse(await IOUtils.readUTF8(path));
      return { items: s.items || {}, days: s.days || {} };
    }
    catch {
      return { items: {}, days: {} };
    }
  }

  function _save(dataDir, state) {
    return IOUtils.writeUTF8(PathUtils.join(dataDir, STATE_FILE), JSON.stringify(state, null, 1));
  }

  async function _log(dataDir, row, outcome) {
    let path = PathUtils.join(dataDir, LOG_FILE);
    let line = [new Date().toISOString(), row.id, row.doi, outcome.status, outcome.detail || ''].
    map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(',') + '\n';
    let exists = await IOUtils.exists(path);
    await IOUtils.writeUTF8(path, exists ? line : 'time,id,doi,status,detail\n' + line,
    exists ? { mode: 'append' } : {});
  }

  function _today() {
    return new Date().toISOString().slice(0, 10);
  }

  // A pause that a stop cuts short
  function _sleep(ms, runState) {
    return new Promise((resolve) => {
      let t = setTimeout(resolve, ms);
      runState.wake = () => {
        clearTimeout(t);
        resolve();
      };
    });
  }
}();
