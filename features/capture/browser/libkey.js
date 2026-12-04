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
 * "通过机构获取 PDF": where the user's library has the full text of a DOI,
 * by Third Iron's LibKey -- natively, not by loading the LibKey Nomad
 * extension.
 *
 * Nomad does two things: it finds the DOI on a page, and it asks LibKey
 * where the user's institution provides that article. The first is
 * actors/AhaBrowserChild.mjs. The second is one of two calls here:
 *
 * - With a LibKey API token (Third Iron issues one to a library on
 *   request), the DOI lookup endpoint answers directly: the PDF link, or
 *   the article page, as the library's proxy and subscriptions reach it.
 * - Without one, the public LibKey link libkey.io/libraries/<id>/<doi>.
 *   It needs only the library's number and does the same resolution in the
 *   page, redirecting through the proxy (and the school's sign-in) to the
 *   full text. That is what Nomad's own "Download PDF" button opens.
 *
 * Choosing the institution. Third Iron publishes its directory of
 * libraries (api.thirdiron.com/v2/libraries, no token) with each library's
 * web addresses, but not the IP ranges Nomad's server matches against. So
 * the school is found the way a person would: by the school's own sites.
 * When the tab passes through a sign-in, proxy or library host of a school
 * in the directory (shibboleth.school.edu, ezproxy.library.school.edu), that
 * school is taken (noticeHost). The settings dialog searches the directory
 * by name as the user types, and still takes a number or a libkey.io
 * address.
 *
 * @namespace
 */
Zotero.WebBrowser.LibKey = new function () {
  const LIBRARY_PREF = 'ahafrog.browser.libkey.libraryID';
  const API = 'https://public-api.thirdiron.com/public/v1';
  const LINK = 'https://libkey.io/libraries/';
  const DIRECTORY = 'https://api.thirdiron.com/v2/libraries' +
  '?fields%5Blibraries%5D=name,aliases,infoURL,webInfoURL,linkResolverUrlBase,libkeyFallbackUrl';
  // The fields of a directory entry that are the library's own addresses
  const HOST_FIELDS = ['infoURL', 'webInfoURL', 'linkResolverUrlBase', 'libkeyFallbackUrl'];
  const DIRECTORY_FILE = 'ahafrog-libkey-libraries.json';
  const DIRECTORY_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
  const NAME_PREF = 'ahafrog.browser.libkey.libraryName';
  // Sites that are not anyone's school
  const SHARED_SITES = new Set([
  'libkey.io',
  'thirdiron.com',
  'doi.org',
  'openathens.net',
  'oclc.org',
  'exlibrisgroup.com',
  'libguides.com',
  'google.com']
  );
  // A host label that says the page is a school's sign-in, proxy or library
  const INSTITUTION_LABEL_RE = /^(?:login|logon|weblogin|sso|idp|shib|shibboleth|auth|cas|wayf|ezproxy|proxy|libproxy|lib|library|libraries)(?:-|$)/;
  const LOGIN_HOST = 'chrome://zotero';
  const LOGIN_REALM = 'AhaFrog LibKey';
  const LOGIN_USER = 'LibKey API Token';
  const LIBRARY_PAGE_RE = /^https:\/\/(?:[\w-]+\.)?libkey\.io\/libraries\/(\d+)(?:[/?#]|$)/i;

  // { fetched, libraries: [{ id, name, aliases, hosts }] }
  let directory = null;
  let directoryLoading = null;

  this.getLibraryID = function () {
    let id = String(Zotero.Prefs.get(LIBRARY_PREF) || '').trim();
    return /^\d+$/.test(id) ? id : null;
  };

  this.setLibraryID = function (id, name) {
    id = String(id || '').trim();
    if (!id) {
      Zotero.Prefs.clear(LIBRARY_PREF);
      Zotero.Prefs.clear(NAME_PREF);
      return;
    }
    if (!/^\d+$/.test(id)) {
      throw new Error('LibKey library ID must be a number');
    }
    Zotero.Prefs.set(LIBRARY_PREF, id);
    if (name) {
      Zotero.Prefs.set(NAME_PREF, name);
    } else
    {
      Zotero.Prefs.clear(NAME_PREF);
    }
  };

  this.getLibraryName = function () {
    return this.getLibraryID() && Zotero.Prefs.get(NAME_PREF) || null;
  };

  /**
   * Third Iron's directory of libraries, cached for a week in the data
   * directory (it is about a megabyte). A stale copy is used when the
   * network fails.
   *
   * @return {Promise<Object[]>} [{ id, name, aliases, hosts }]
   */
  this.directory = async function () {
    if (directory && directory.fetched > Date.now() - DIRECTORY_MAX_AGE) {
      return directory.libraries;
    }
    if (!directoryLoading) {
      directoryLoading = _loadDirectory().finally(() => {
        directoryLoading = null;
      });
    }
    return directoryLoading;
  };

  /**
   * Libraries whose name (or alias) contains the text, best first.
   */
  this.search = function (text, libraries) {
    let query = String(text || '').trim().toLowerCase();
    if (query.length < 2) {
      return [];
    }
    let scored = [];
    for (let library of libraries) {
      let names = [library.name, ...(library.aliases || [])].map((n) => String(n).toLowerCase());
      let at = Math.min(...names.map((n) => n.indexOf(query)).filter((i) => i >= 0));
      if (at !== Infinity) {
        scored.push({ library, rank: at == 0 ? 0 : 1, length: library.name.length });
      }
    }
    scored.sort((a, b) => a.rank - b.rank || a.length - b.length);
    return scored.map((s) => s.library);
  };

  /**
   * The library a web host belongs to: same registrable domain as one of
   * the library's own addresses. Among several on one domain (a university
   * and its medical library), the one sharing the most of the host's
   * labels, then the one with the shorter address -- the main library.
   *
   * @return {Object|null}
   */
  this.libraryForHost = function (host, libraries) {
    host = String(host || '').toLowerCase().replace(/^www\./, '');
    let site = _siteOf(host);
    if (!site || SHARED_SITES.has(site)) {
      return null;
    }
    let best = null;
    let bestShared = -1;
    let bestDepth = Infinity;
    for (let library of libraries) {
      for (let libraryHost of library.hosts) {
        if (_siteOf(libraryHost) != site) {
          continue;
        }
        let shared = _sharedLabels(host, libraryHost);
        let depth = libraryHost.split('.').length;
        if (shared > bestShared || shared == bestShared && depth < bestDepth) {
          best = library;
          bestShared = shared;
          bestDepth = depth;
        }
      }
    }
    return best;
  };

  /**
   * Whether a host looks like a school's own: an academic domain
   * (.edu, .ac.uk, .edu.cn ...), or a sign-in, proxy or library host. A
   * publisher's site never is, even where the publisher has a corporate
   * library of its own in the directory.
   */
  this.isInstitutionHost = function (host) {
    let labels = String(host || '').toLowerCase().split('.');
    if (labels.length < 2) {
      return false;
    }
    if (labels.some((l) => l == 'edu' || l == 'ac')) {
      return true;
    }
    return labels.slice(0, -2).some((l) => INSTITUTION_LABEL_RE.test(l));
  };

  /**
   * Whether a host is a sign-in, proxy or library host (shibboleth.school.edu,
   * ezproxy.library.school.edu, idp.ox.ac.uk), not just any page of a school.
   * A paper on a lab's site (people.csail.mit.edu) is one a Scholar search
   * leads anyone to; passing through a school's sign-in is what only its
   * own members do.
   */
  this.isSignInHost = function (host) {
    let labels = String(host || '').toLowerCase().split('.');
    if (labels.length <= 2 || !labels.slice(0, -2).some((l) => INSTITUTION_LABEL_RE.test(l))) {
      return false;
    }
    // A publisher's own sign-in (login.springer.com) is not a school's,
    // though some publishers have a corporate library in the directory
    return !Zotero.WebBrowser.isScholarlyURL('https://' + labels.join('.') + '/');
  };

  /**
   * From the browser tab, on every page while no institution is set: a
   * school's sign-in, proxy or library host names the school. Its other
   * pages do not (isSignInHost).
   *
   * @param {String} host
   * @param {Object} [instance] - the browser tab, told what was found
   * @return {Promise<Object|null>} the library taken
   */
  this.noticeHost = async function (host, instance) {
    if (this.getLibraryID() || !this.isSignInHost(host)) {
      return null;
    }
    let library = this.libraryForHost(host, await this.directory());
    if (!library || this.getLibraryID()) {
      return null;
    }
    this.setLibraryID(library.id, library.name);
    instance?._showStatus?.('web-browser-status-institution-found', { name: library.name }, {
      change: () => this.configure(instance._window, instance)
    });
    return library;
  };

  /**
   * What the user put in the institution field, as a library: a number,
   * a pick from the suggestions ("Name (#177)"), a libkey.io address, or a
   * name that matches one library.
   *
   * @return {Object|null} { id, name }
   */
  this.parseChoice = function (text, libraries) {
    text = String(text || '').trim();
    let byID = (id) => libraries.find((l) => l.id == id) || { id, name: null };
    let id = text.match(/^(\d+)$/)?.[1] ||
    text.match(/\(#(\d+)\)$/)?.[1] ||
    this.libraryIDFromURL(text);
    if (id) {
      return byID(id);
    }
    let found = this.search(text, libraries);
    let exact = found.filter((l) => l.name.toLowerCase() == text.toLowerCase());
    if (exact.length == 1) {
      return exact[0];
    }
    return found.length == 1 ? found[0] : null;
  };

  /**
   * The public LibKey link for a DOI at a library.
   */
  this.linkFor = function (libraryID, doi) {
    // The DOI's own slash stays a path separator; a "#" or "?" in a DOI
    // (they exist) would otherwise end the path
    return LINK + encodeURIComponent(libraryID) + '/' +
    String(doi).split('/').
    map(encodeURIComponent).
    join('/');
  };

  /**
   * The library number in a libkey.io address, or null.
   */
  this.libraryIDFromURL = function (url) {
    let match = String(url || '').match(LIBRARY_PAGE_RE);
    return match ? match[1] : null;
  };

  /**
   * Ask the DOI lookup endpoint. Needs the token; null when the library
   * has nothing for the DOI (404) or no token is stored.
   *
   * @param {String} doi
   * @return {Promise<Object|null>} { pdfURL, url, openAccess, retracted, title }
   */
  this.lookup = async function (doi) {
    let libraryID = this.getLibraryID();
    let token = await this.getToken();
    if (!libraryID || !token || !doi) {
      return null;
    }
    let url = `${API}/libraries/${encodeURIComponent(libraryID)}/articles/doi/` +
    `${encodeURIComponent(doi)}?include=journal`;
    let xhr;
    try {
      xhr = await Zotero.HTTP.request('GET', url, {
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
        responseType: 'json',
        successCodes: [200],
        timeout: 15000
      });
    }
    catch (e) {
      if (e.status == 404) {
        return null;
      }
      throw e;
    }
    let data = xhr.response?.data;
    if (!data) {
      return null;
    }
    return {
      pdfURL: data.fullTextFile || null,
      url: data.contentLocation || data.browzineWebLink || null,
      openAccess: !!data.openAccess,
      retracted: !!data.retractionNoticeUrl,
      title: data.title || null
    };
  };

  /**
   * Where to go for a DOI's full text through the library.
   *
   * The API answer when there is a token and it knows the article; the
   * public link otherwise, which resolves the same thing in the page.
   *
   * @param {String} doi
   * @return {Promise<Object|null>} { pdfURL } or { url }; null without a library
   */
  this.resolve = async function (doi) {
    let libraryID = this.getLibraryID();
    if (!libraryID || !doi) {
      return null;
    }
    try {
      let found = await this.lookup(doi);
      if (found?.pdfURL) {
        return { pdfURL: found.pdfURL };
      }
      if (found?.url) {
        return { url: found.url };
      }
    }
    catch (e) {
      // A bad token or an outage should not cost the user the link
      Zotero.debug('LibKey: lookup failed, using the public link: ' + e, 2);
    }
    return { url: this.linkFor(libraryID, doi) };
  };

  /**
   * From the browser tab, on every page while no institution is set: a
   * libkey.io library page (the user opened their library's LibKey link)
   * names the library.
   *
   * @return {String|null} the library number taken
   */
  this.noticeLibraryPage = function (url, instance) {
    let id = this.libraryIDFromURL(url);
    if (!id || this.getLibraryID()) {
      return null;
    }
    this.setLibraryID(id);
    instance?._showStatus?.('web-browser-status-institution-set', { name: '#' + id });
    return id;
  };

  /**
   * The institution settings, as a dialog: the library number and the
   * optional API token. Leaving the number empty opens libkey.io in the
   * tab to pick the school there.
   *
   * @param {Window} win
   * @param {Object} [instance] - the browser tab asking
   * @return {Promise<Boolean>} whether a library is set afterwards
   */
  this.configure = async function (win, instance) {
    let l10n = win.document.l10n;
    let [title, message, idLabel, tokenLabel, idPlaceholder] = await l10n.formatValues([
    'web-browser-institution-title',
    'web-browser-institution-message',
    'web-browser-institution-id',
    'web-browser-institution-token',
    'web-browser-institution-id-placeholder']
    );
    let libraries = [];
    try {
      libraries = await this.directory();
    }
    catch (e) {
      // Offline: a number still works
      Zotero.debug('LibKey: no directory: ' + e, 2);
    }
    let label = (l) => `${l.name} (#${l.id})`;
    let current = this.getLibraryID();
    let value = '';
    if (current) {
      let known = libraries.find((l) => l.id == current);
      value = known ? label(known) : current;
    } else
    {
      // The school of a site already visited, if any
      let guess = Zotero.WebBrowser.Session.sites().
      filter((site) => this.isInstitutionHost(site)).
      map((site) => this.libraryForHost(site, libraries)).
      find(Boolean);
      value = guess ? label(guess) : '';
    }
    let result = await Zotero.AF.Dialog.show(win, {
      title,
      message,
      fields: [
      {
        id: 'libraryID',
        label: idLabel,
        value,
        placeholder: idPlaceholder,
        suggest: async (text) => this.search(text, libraries).
        map((l) => ({ label: l.name, value: label(l) }))
      },
      { id: 'token', label: tokenLabel, value: await this.getToken(), type: 'password' }]

    });
    if (!result) {
      return !!this.getLibraryID();
    }
    await this.setToken(String(result.token || '').trim());
    let text = String(result.libraryID || '').trim();
    if (!text) {
      this.setLibraryID('');
      return false;
    }
    let choice = this.parseChoice(text, libraries);
    if (!choice) {
      instance?._showStatus?.('web-browser-status-institution-unknown', { text }, { error: true });
      return !!this.getLibraryID();
    }
    this.setLibraryID(choice.id, choice.name);
    instance?._showStatus?.('web-browser-status-institution-set', { name: choice.name || '#' + choice.id });
    return true;
  };

  // The token is a credential: kept like the AI keys (provider.js), through
  // the OS keystore and the login manager, never in prefs
  this.getToken = async function () {
    let login = _getLogin();
    if (!login) {
      return '';
    }
    try {
      return await Zotero.OSKeyStore.decrypt(login.password);
    }
    catch (e) {
      Zotero.logError(e);
      return '';
    }
  };

  this.setToken = async function (token) {
    let old = _getLogin();
    if (!token) {
      if (old) {
        Services.logins.removeLogin(old);
      }
      return;
    }
    let stored = await Zotero.OSKeyStore.encrypt(token);
    let nsLoginInfo = new Components.Constructor('@mozilla.org/login-manager/loginInfo;1',
    Ci.nsILoginInfo, 'init');
    let info = new nsLoginInfo(LOGIN_HOST, null, LOGIN_REALM, LOGIN_USER, stored, '', '');
    if (old) {
      Services.logins.modifyLogin(old, info);
    } else
    {
      await Services.logins.addLoginAsync(info);
    }
  };

  function _getLogin() {
    try {
      return Services.logins.findLogins(LOGIN_HOST, null, LOGIN_REALM).
      find((l) => l.username === LOGIN_USER) || null;
    }
    catch (e) {
      Zotero.logError(e);
      return null;
    }
  }

  async function _loadDirectory() {
    let path = PathUtils.join(Zotero.DataDirectory.dir, DIRECTORY_FILE);
    let cached = null;
    try {
      cached = await IOUtils.readJSON(path);
    }
    catch {

      // Not fetched yet
    }if (cached?.fetched > Date.now() - DIRECTORY_MAX_AGE && Array.isArray(cached.libraries)) {
      directory = cached;
      return cached.libraries;
    }
    try {
      let xhr = await Zotero.HTTP.request('GET', DIRECTORY, {
        headers: { Accept: 'application/json' },
        responseType: 'json',
        timeout: 30000
      });
      let libraries = (xhr.response?.data || []).map(_entry).filter(Boolean);
      directory = { fetched: Date.now(), libraries };
      IOUtils.writeJSON(path, directory).catch((e) => Zotero.logError(e));
      return libraries;
    }
    catch (e) {
      if (Array.isArray(cached?.libraries)) {
        Zotero.debug('LibKey: directory refresh failed, using the old copy: ' + e, 2);
        return cached.libraries;
      }
      throw e;
    }
  }

  function _entry({ id, attributes }) {
    if (!id || !attributes?.name) {
      return null;
    }
    let hosts = new Set();
    for (let key of HOST_FIELDS) {
      let url = attributes[key];
      let match = String(url || '').match(/^https?:\/\/([^/:?#]+)/i);
      if (match) {
        hosts.add(match[1].toLowerCase().replace(/^www\./, ''));
      }
    }
    return { id: String(id), name: attributes.name, aliases: attributes.aliases || [], hosts: [...hosts] };
  }

  // libraryForHost asks this for every host of some 3000 libraries; the
  // answer for a host never changes
  let sites = new Map();

  function _siteOf(host) {
    if (sites.has(host)) {
      return sites.get(host);
    }
    let site;
    try {
      site = Services.eTLD.getBaseDomainFromHost(host);
    }
    catch {
      // An IP address, or a bare name
      site = null;
    }
    sites.set(host, site);
    return site;
  }

  // How many trailing labels two hosts share: shibboleth.school.edu and
  // library.school.edu share 2
  function _sharedLabels(a, b) {
    let x = a.split('.').reverse();
    let y = b.split('.').reverse();
    let n = 0;
    while (n < x.length && n < y.length && x[n] == y[n]) {
      n++;
    }
    return n;
  }
}();
