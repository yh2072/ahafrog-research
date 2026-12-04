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
 * AhaFrog is not a Claude Code session, and must not look like one.
 *
 * Start the app from a terminal that is inside a Claude Code session --
 * `open dist/app/staging/AhaFrog-Research.app` from one, say -- and the app
 * inherits that session's whole environment: CLAUDECODE, and some thirty
 * CLAUDE_CODE_* variables carrying its messaging socket and token, its
 * account and organization ids, the user's email, the session id.
 *
 * Every process the app then starts inherits them in turn, and two things
 * go wrong:
 *
 *   - Coding's agent is Claude Code. It reads CLAUDECODE, concludes it is
 *     being started inside another session, and refuses: "Claude Code cannot
 *     be launched inside another Claude Code session." The Coding chat is
 *     dead for as long as the app runs.
 *   - A researcher typing in Coding's integrated terminal is one `env` away
 *     from another session's messaging token. That is the same leak
 *     15073aed closed for the model key, arriving by the same route.
 *
 * Which is why this runs where it does. There are eight Subprocess.call
 * sites across six files today -- the Coding shell and server, agents,
 * extensions, Studio's daemon, paper agents -- and scrubbing at each is the
 * arrangement this codebase keeps being bitten by: one copy gets the fix,
 * the next one written does not. The variables entered at one point, when
 * the app was started, and they are cleared at that one point too. A spawn
 * site added next year is clean without knowing this file exists.
 *
 * It runs on load rather than from an init() for the same reason: the
 * earliest ahafrog module, before anything exists that could spawn.
 *
 * @namespace
 */
Ahafrog.Environment = new function () {
	// CLAUDECODE is the flag Claude Code's own nested-session check reads;
	// CLAUDE_CODE_* is the family that carries the session's identity. One
	// pattern for both, since neither is a prefix of the other.
	const SESSION_VAR = /^CLAUDE_?CODE/;

	/**
	 * The process environment, as a plain object.
	 *
	 * Subprocess is the only thing in the platform that can enumerate it:
	 * nsIEnvironment (Services.env) offers get, set and exists and no way to
	 * ask what is there, and the names to clear are not known in advance.
	 *
	 * @return {Object}
	 */
	function current() {
		let { Subprocess } = ChromeUtils.importESModule(
			'resource://gre/modules/Subprocess.sys.mjs');
		return Subprocess.getEnvironment();
	}

	/**
	 * The names in `env` that belong to a Claude Code session.
	 *
	 * Pure, and separate from reading the environment, so the rule can be
	 * tested without one.
	 *
	 * @param {Object} env
	 * @return {String[]}
	 */
	this.sessionVarNames = function (env) {
		return Object.keys(env || {}).filter(name => SESSION_VAR.test(name));
	};

	/**
	 * Those names as a Subprocess `environment` patch that removes them.
	 *
	 * For a child that must not merely fail to read a value but must not see
	 * the name at all. Subprocess documents `=== null` as removal under
	 * environmentAppend, which is stronger than anything this process can do
	 * to its own environment: nsIEnvironment.set(name, '') leaves the name
	 * in place holding an empty string (environmentTest records which it is).
	 * Coding's shell is the case that needs the stronger one -- what it
	 * starts is Claude Code, and "unset" is what its check asks for.
	 *
	 * @return {Object} { NAME: null, ... }
	 */
	this.removals = function () {
		let out = {};
		try {
			for (let name of this.sessionVarNames(current())) {
				out[name] = null;
			}
		}
		catch (e) {
			Zotero.logError(e);
		}
		return out;
	};

	/**
	 * Clear them from this process, so nothing spawned from here carries a
	 * value, whether or not the spawn site knows to ask.
	 *
	 * @return {String[]} the names cleared
	 */
	this.scrub = function () {
		let cleared = [];
		try {
			for (let name of this.sessionVarNames(current())) {
				Services.env.set(name, '');
				cleared.push(name);
			}
		}
		catch (e) {
			Zotero.logError(e);
			return cleared;
		}
		if (cleared.length) {
			// Worth a line: it says the app was started from inside a Claude
			// Code session, which explains a good deal if anything later
			// looks strange
			Zotero.debug('Ahafrog: cleared ' + cleared.length
				+ ' Claude Code session variables inherited at startup');
		}
		return cleared;
	};

	this.scrub();
}();
