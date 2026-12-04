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
 * Where a diagnostic report goes.
 *
 * It used to go to `repo.zotero.org`, because that is where upstream sends it
 * and the URL came along with the fork. Three separate paths did it -- the
 * error report wizard, the debug output window, and the debug viewer -- and all
 * three POSTed without asking.
 *
 * That was wrong in a way that is easy to miss because the code is upstream's
 * and works. A debug log is not an anonymous crash counter: it carries item
 * titles, file paths, SQL, sync account state and HTTP traffic. Sending it to
 * a third party is a disclosure, and it was made on our users' behalf, under
 * our brand, to people who do not ship this code and cannot act on it. The one
 * honest reading of "send this to the developers" is that the developers are
 * whoever ships the product -- and we do not run a report endpoint.
 *
 * So the destination is now a decision rather than an inherited constant:
 *
 *   - `ahafrog.errorReportURL` unset (the default): the report is **written to
 *     a file** the user can read before deciding to share it. Nothing leaves
 *     the machine.
 *   - set to a URL: posted there, exactly as before.
 *
 * Saving rather than silently dropping matters -- a diagnostic the user cannot
 * hand to anyone is the same as no diagnostic. The file is the deliverable.
 *
 * @namespace
 */
Zotero.ErrorReportTarget = new function () {
	const PREF = 'ahafrog.errorReportURL';

	/**
	 * The configured endpoint, or null when reports stay on this machine.
	 *
	 * @return {String|null}
	 */
	this.getURL = function () {
		let url;
		try {
			url = Zotero.Prefs.get(PREF);
		}
		catch {
			// Prefs.get() throws rather than returning undefined. An unreadable
			// pref is "not configured", and the fallback for that has to be the
			// option that keeps the user's data on their machine.
			return null;
		}
		// A blank pref is "not configured", not "post to the empty string" --
		// the difference decides whether user data leaves the machine, so it is
		// checked rather than assumed
		return (typeof url === 'string' && url.trim()) ? url.trim() : null;
	};

	/**
	 * @return {Boolean} whether submitting would send anything off this machine
	 */
	this.isRemote = function () {
		return !!this.getURL();
	};

	/**
	 * Write a report next to the user's data, where they can find it again.
	 *
	 * In the data directory rather than a temp folder: the user is about to be
	 * told where it is, and a path that the system may clear before they get
	 * there would make the message a lie.
	 *
	 * @param {String} content
	 * @param {String} [kind] - 'debug' or 'error', used in the filename
	 * @return {Promise<String>} the path written
	 */
	this.save = async function (content, kind = 'report') {
		let dir = PathUtils.join(Zotero.DataDirectory.dir, 'reports');
		await IOUtils.makeDirectory(dir, { ignoreExisting: true });
		let stamp = new Date().toISOString()
			.replace(/[:.]/g, '-')
			.slice(0, 19);
		let path = PathUtils.join(dir, `${kind}-${stamp}.txt`);
		// A second-resolution timestamp is not unique, and two clicks in a row
		// is exactly what a user does when the first report looked wrong. The
		// earlier one is the one they were about to send; overwriting it loses
		// the report they already have in favour of one they have not read.
		let n = 2;
		while (await IOUtils.exists(path)) {
			path = PathUtils.join(dir, `${kind}-${stamp}-${n++}.txt`);
		}
		await IOUtils.writeUTF8(path, content);
		return path;
	};

	/**
	 * Send the report, or save it, depending on where this install points.
	 *
	 * @param {String} content
	 * @param {Object} [options]
	 * @param {String} [options.kind] - 'debug' or 'error'
	 * @param {String} [options.query] - appended to the endpoint when posting
	 * @param {Boolean} [options.compressBody]
	 * @return {Promise<Object>} { sent, path, xmlhttp }
	 */
	this.submit = async function (content, { kind = 'report', query = '', compressBody = false } = {}) {
		let url = this.getURL();
		if (!url) {
			return { sent: false, path: await this.save(content, kind), xmlhttp: null };
		}
		let xmlhttp = await Zotero.HTTP.request('POST', url + query, {
			body: content,
			compressBody,
			successCodes: false,
			foreground: true
		});
		return { sent: true, path: null, xmlhttp };
	};
};
