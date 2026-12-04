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
 * The built-in browser: a tab with a real web page in it, for reaching
 * papers through the user's institution and keeping what they open.
 *
 * The page is a remote <browser> in the default cookie jar on purpose. That
 * is the jar Zotero.HTTP and the attachment downloader use, so a school
 * sign-in done in the tab is the sign-in the PDF download carries -- no
 * cookie copying, no second login. Persistent cookies already outlive a
 * restart in the profile; session cookies (most SSO and EZproxy sessions)
 * do not, so Zotero.WebBrowser.Session keeps those for the sites the tab
 * visited, the way Firefox's session restore does.
 *
 * Three things ride on the page (actors/AhaBrowserChild.mjs reports them):
 * the DOI it is about, which lights "通过机构获取 PDF" (libkey.js); a PDF
 * the page opens or downloads, which is saved into the project (save.js);
 * and a text selection, which offers "找相关文献" (paperSearchDialog.js).
 *
 * @namespace
 */
Zotero.WebBrowser = new function () {
  const HTML = 'http://www.w3.org/1999/xhtml';
  const HOME_PREF = 'ahafrog.browser.home';
  const AUTOSAVE_PREF = 'ahafrog.browser.autoSavePDF';
  const SCHOLARLY_LINKS_PREF = 'ahafrog.browser.openScholarlyLinks';
  // Sites of papers, preprints and their indexes: a link to one of these
  // opens in the browser tab, where the institution's access and saving
  // into the project are. Matched as the host or a subdomain of it
  const SCHOLARLY_SITES = [
  'doi.org',
  'libkey.io',
  'arxiv.org',
  'biorxiv.org',
  'medrxiv.org',
  'psyarxiv.com',
  'osf.io',
  'ssrn.com',
  'pubmed.ncbi.nlm.nih.gov',
  'ncbi.nlm.nih.gov',
  'europepmc.org',
  'semanticscholar.org',
  'scholar.google.com',
  'openalex.org',
  'crossref.org',
  'openreview.net',
  'aclanthology.org',
  'proceedings.neurips.cc',
  'proceedings.mlr.press',
  'jstor.org',
  'sciencedirect.com',
  'cell.com',
  // Their sign-in and linking hosts (auth.elsevier.com, linkinghub,
  // idp.springernature.com) are the publisher's, not a school's
  'elsevier.com',
  'springer.com',
  'springernature.com',
  'nature.com',
  'wiley.com',
  'tandfonline.com',
  'sagepub.com',
  'ieeexplore.ieee.org',
  'acm.org',
  'science.org',
  'pnas.org',
  'plos.org',
  'frontiersin.org',
  'mdpi.com',
  'academic.oup.com',
  'cambridge.org',
  'apa.org',
  'jamanetwork.com',
  'nejm.org',
  'thelancet.com',
  'bmj.com',
  'researchgate.net',
  'cnki.net',
  'wanfangdata.com.cn'];

  const DEFAULT_HOME = 'https://scholar.google.com/';
  const SCHOLAR_SEARCH = 'https://scholar.google.com/scholar?q=';
  // A PDF reached within this long of a LibKey click came through the
  // institution: the resolver hands off to the proxy, the proxy to the
  // publisher, and a sign-in page may sit in between
  const INSTITUTION_WINDOW_MS = 10 * 60 * 1000;
  // After "save PDF", how long the tab waits for the PDF (through a
  // sign-in or a bot check) to save it even with auto-save off
  const WANT_PDF_MS = 2 * 60 * 1000;
  // A selection shorter than this is a click that landed on a word
  const MIN_SELECTION = 4;
  const MAX_SELECTION = 2000;
  // What servers send for a file they want saved rather than shown
  const DOWNLOAD_TYPES = [
  'application/octet-stream',
  'binary/octet-stream',
  'application/download',
  'application/force-download'];


  let instances = new Map();
  let nextID = 1;
  let observing = false;

  // The DOI pattern Crossref recommends, minus what follows a DOI in prose
  const DOI_RE = /\b(10\.\d{4,9}\/[^\s"'<>]+)/i;

  /**
   * The DOI in a string (a URL, a meta tag, a citation), or null.
   *
   * @param {String} text
   * @return {String|null}
   */
  this.extractDOI = function (text) {
    if (!text) {
      return null;
    }
    let str = String(text);
    try {
      str = decodeURIComponent(str);
    }
    catch {

      // A stray % in a URL; the raw string still has the DOI if any
    }let match = str.match(DOI_RE);
    if (!match) {
      return null;
    }
    // Punctuation that closes a sentence or a bracket is not part of it,
    // nor is a path a publisher appends to the DOI in its own URLs
    let doi = match[1].
    replace(/[?#].*$/, '').
    replace(/[.,;:)\]}>]+$/, '').
    replace(/\/(?:full|abstract|pdf|epdf|pdfdirect|summary|references)(?:\/.*)?$/i, '');
    return doi.toLowerCase();
  };

  /**
   * What the address bar should load for what was typed: a URL as is, a
   * bare host with https, a DOI through doi.org, anything else as a
   * Google Scholar search.
   *
   * @param {String} input
   * @return {String|null}
   */
  this.urlFor = function (input) {
    let text = String(input || '').trim();
    if (!text) {
      return null;
    }
    // Loads go in with the system principal (they are the user's own), so
    // of the about: pages only the blank one: about:config and the like
    // are the app's insides, not web pages
    if (/^(https?|file):/i.test(text) || /^about:blank$/i.test(text)) {
      return text;
    }
    let doi = /^(doi:\s*)?10\.\d{4,9}\//i.test(text) && this.extractDOI(text);
    if (doi) {
      return 'https://doi.org/' + doi;
    }
    if (!/\s/.test(text) && /^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(text)) {
      return 'https://' + text;
    }
    return SCHOLAR_SEARCH + encodeURIComponent(text);
  };

  /**
   * Whether a response is a PDF document, from its headers.
   *
   * Servers that force a download send octet-stream with a .pdf filename
   * rather than application/pdf, so the name counts too.
   *
   * @param {Object} response - { contentType, contentDisposition, url }
   * @return {Boolean}
   */
  this.isPDFResponse = function ({ contentType, contentDisposition, url }) {
    let type = String(contentType || '').toLowerCase().split(';')[0].trim();
    if (type == 'application/pdf' || type == 'application/x-pdf') {
      return true;
    }
    if (type && !DOWNLOAD_TYPES.includes(type)) {
      return false;
    }
    let disposition = String(contentDisposition || '');
    if (/filename\*?=[^;]*\.pdf\b/i.test(disposition)) {
      return true;
    }
    return !!type && /\.pdf(?:$|[?#])/i.test(String(url || ''));
  };

  this.getHome = function () {
    return Zotero.Prefs.get(HOME_PREF) || DEFAULT_HOME;
  };

  this.autoSaveEnabled = function () {
    let value = Zotero.Prefs.get(AUTOSAVE_PREF);
    return value === undefined ? true : !!value;
  };

  this.setAutoSave = function (enabled) {
    Zotero.Prefs.set(AUTOSAVE_PREF, !!enabled);
  };

  /**
   * Whether a link is to a paper: a DOI anywhere in it, or a site of
   * papers, preprints or their indexes.
   */
  this.isScholarlyURL = function (url) {
    let uri;
    try {
      uri = Services.io.newURI(url);
    }
    catch {
      return false;
    }
    if (!/^https?$/.test(uri.scheme)) {
      return false;
    }
    if (this.extractDOI(url)) {
      return true;
    }
    let host = uri.host.toLowerCase();
    return SCHOLARLY_SITES.some((site) => host == site || host.endsWith('.' + site));
  };

  /**
   * Zotero.launchURL asks this first: a link to a paper opens in the
   * browser tab rather than the system browser, while the setting is on
   * and there is a main window to hold the tab. Everything else -- help
   * pages, sign-up links -- still goes to the system browser.
   *
   * @return {Boolean} whether the tab took it
   */
  this.openFromLaunch = function (url) {
    let value = Zotero.Prefs.get(SCHOLARLY_LINKS_PREF);
    if (value === false || !this.isScholarlyURL(url)) {
      return false;
    }
    let win = Zotero.getMainWindow();
    if (!win?.Zotero_Tabs) {
      return false;
    }
    this.open({ url, window: win }).catch((e) => Zotero.logError(e));
    return true;
  };

  /**
   * Open the browser tab, or bring the open one forward.
   *
   * @param {Object} [options]
   * @param {String} [options.url] - load this (typed text is fine; see urlFor)
   * @param {Zotero.Collection} [options.collection] - where saved PDFs go;
   *     the current project when not given
   * @param {Window} [options.window]
   * @param {Boolean} [options.newTab] - a tab of its own even when one is
   *     open (restoring several tabs)
   * @param {Number} [options.index] - where the new tab goes
   * @return {Promise<Object>} the tab's instance
   */
  this.open = async function ({ url, collection, window: win, newTab, index } = {}) {
    win = win || Zotero.getMainWindow();
    _observe();
    await this.Session.restore();
    let existing = !newTab && [...instances.values()].find((i) => i.tabID && i._window === win);
    if (existing) {
      win.Zotero_Tabs.select(existing.tabID);
      if (collection) {
        existing.setCollection(collection);
      }
      if (url) {
        existing.load(url);
      }
      return existing;
    }
    return this._openTab({
      window: win,
      collection,
      index,
      url: url ? this.urlFor(url) : this.getHome()
    });
  };

  /**
   * A new browser tab, made now: a page's new window has to have its
   * <browser> before the call that asked for it returns.
   *
   * @param {Object} options - see BrowserInstance#init
   * @return {Object} the tab's instance
   */
  this._openTab = function ({ window: win, collection, ...options }) {
    let instance = new BrowserInstance(win, nextID++, collection || null);
    instances.set(instance.instanceID, instance);
    instance.init(options.url, options);
    return instance;
  };

  /**
   * A page in a browser tab opening a new window -- target=_blank,
   * window.open, a ⌘-click or middle click on a link: a tab of our own
   * next to it, as Firefox opens one. Called by the main window's
   * nsIBrowserDOMWindow (browserWindowShim.js) for <browser>s of the
   * "ahafrogBrowser" group, and by BrowserInstance#openLink.
   *
   * @param {Object} options
   * @param {Window} options.window
   * @param {Element} [options.opener] - the <browser> of the page
   * @param {nsIURI} [options.uri] - not given when the opener fills the
   *     window itself (window.open with an opener)
   * @param {nsIOpenWindowInfo} [options.openWindowInfo]
   * @param {nsIPrincipal} [options.triggeringPrincipal]
   * @param {nsIContentSecurityPolicy} [options.csp]
   * @param {nsIReferrerInfo} [options.referrerInfo]
   * @param {Boolean} [options.skipLoad]
   * @param {Boolean} [options.select=true] - false for a background tab
   * @return {Element|null} the new tab's <browser>
   */
  this.openFromPage = function ({ window: win, opener, uri, openWindowInfo, triggeringPrincipal,
    csp, referrerInfo, skipLoad, select = true }) {
    // mailto:, tel: and the like belong to the system's apps, not a tab
    if (uri && this.isExternalScheme(uri.scheme)) {
      try {
        Zotero.launchURL(uri.spec);
      }
      catch (e) {
        Zotero.logError(e);
      }
      return null;
    }
    let from = this.forBrowser(opener);
    win = win || from?._window || Zotero.getMainWindow();
    if (!win?.Zotero_Tabs) {
      return null;
    }
    let index;
    if (from?.tabID) {
      let { tabIndex } = win.Zotero_Tabs._getTab(from.tabID);
      if (tabIndex >= 0) {
        index = tabIndex + 1;
      }
    }
    // A window its opener fills in (window.open with an opener) has to
    // live in the opener's process; any other one goes where its URL does
    let fill = skipLoad || !uri;
    let loadParams = null;
    if (!fill) {
      loadParams = {
        uri,
        triggeringPrincipal: triggeringPrincipal ||
        Services.scriptSecurityManager.createNullPrincipal({}),
        csp,
        referrerInfo
      };
    }
    let instance = this._openTab({
      window: win,
      collection: from?.collection,
      index,
      select,
      // Shown in the address field until the page arrives
      url: uri ? uri.spec : 'about:blank',
      openWindowInfo,
      remoteType: fill && opener?.remoteType ? opener.remoteType : null,
      preferredRemoteType: opener?.remoteType || null,
      loadParams
    });
    return instance._browser;
  };

  /**
   * Whether a scheme is one only an app outside can open (mailto:, tel:,
   * zoommtg:): Gecko has no handler of its own for it.
   */
  this.isExternalScheme = function (scheme) {
    try {
      return Services.io.getProtocolHandler(scheme) instanceof Ci.nsIExternalProtocolHandler;
    }
    catch {
      return false;
    }
  };

  /**
   * The user agent of the tab's pages: plain Firefox of this platform's
   * version, the one Firefox itself sends, without the app's name.
   */
  this.userAgent = function () {
    return Zotero.VersionHeader.getPlainFirefoxUA();
  };

  /**
   * The open tab whose <browser> this is.
   */
  this.forBrowser = function (browser) {
    if (!browser) {
      return null;
    }
    for (let instance of instances.values()) {
      if (instance._browser === browser) {
        return instance;
      }
    }
    return null;
  };

  this.getInstances = function () {
    return [...instances.values()];
  };

  this._forget = function (instanceID) {
    instances.delete(instanceID);
  };

  /**
   * From actors/AhaBrowserParent.mjs: what the page reported.
   */
  this.onPageMessage = function (browser, name, data) {
    let instance = this.forBrowser(browser);
    if (!instance) {
      return;
    }
    switch (name) {
      case 'pageInfo':
        instance._onPageInfo(data || {});
        break;
      case 'selection':
        instance._onSelection(data || {});
        break;
      case 'openLink':
        instance.openLink(data || {});
        break;
    }
  };

  /**
   * A PDF document on its way into one of our tabs: take it off the tab and
   * save it into the project instead.
   *
   * Only document loads, top-level or framed (a "view PDF" page that wraps
   * the file in an iframe). A page script fetching a PDF for its own viewer
   * is left alone -- cancelling that would break the viewer.
   *
   * Exposed for tests, which hand it a fake channel.
   *
   * @return {Boolean} whether the response was taken
   */
  /**
   * Every request of a tab's page goes out with the tab's user agent.
   * The browsing context's customUserAgent misses one case: a worker in a
   * cross-site frame (another process) sends the app's own UA. That is
   * where Cloudflare's check runs (a challenges.cloudflare.com frame and
   * its worker), and two UAs in one check fail it, or void the clearance
   * it gave, so the "are you human" box came back again and again.
   *
   * @param {nsIHttpChannel} channel - at http-on-modify-request
   * @return {Boolean} whether the header was put right
   */
  this._onRequest = function (channel) {
    if (!instances.size) {
      return false;
    }
    let loadInfo = channel.loadInfo;
    let bc = loadInfo?.browsingContext || loadInfo?.workerAssociatedBrowsingContext;
    if (!this.forBrowser(bc?.top?.embedderElement)) {
      return false;
    }
    let ua = this.userAgent();
    let current = '';
    try {
      current = channel.getRequestHeader('User-Agent');
    }
    catch {

      // No such header
    }if (current == ua) {
      return false;
    }
    channel.setRequestHeader('User-Agent', ua, false);
    return true;
  };

  this._onResponse = function (channel) {
    // Every response in the app comes through here; without a tab there
    // is nothing to look at
    if (!instances.size) {
      return false;
    }
    let loadInfo = channel.loadInfo;
    if (!loadInfo) {
      return false;
    }
    let policy = loadInfo.externalContentPolicyType;
    if (policy != Ci.nsIContentPolicy.TYPE_DOCUMENT &&
    policy != Ci.nsIContentPolicy.TYPE_SUBDOCUMENT) {
      return false;
    }
    let bc = loadInfo.targetBrowsingContext || loadInfo.browsingContext;
    let instance = this.forBrowser(bc?.top?.embedderElement);
    if (!instance) {
      return false;
    }
    // A sign-in hop the tab only passes through (a 302 that sets the
    // session cookie: Shibboleth, OpenAthens, id.elsevier.com) is
    // visited too, so its cookie outlives a restart with the rest
    if (policy == Ci.nsIContentPolicy.TYPE_DOCUMENT) {
      this.Session.noteVisit(channel.URI.host);
    }
    let status = 0;
    try {
      status = channel.responseStatus;
    }
    catch {
      return false;
    }
    if (policy == Ci.nsIContentPolicy.TYPE_DOCUMENT && instance._watch) {
      // A batch download (batchDownload.js) wants to know of a refusal
      instance._watch.onHTTP(status, channel.URI.spec);
    }
    if (status < 200 || status >= 300) {
      return false;
    }
    let disposition = '';
    try {
      disposition = channel.getResponseHeader('Content-Disposition');
    }
    catch {

      // No such header
    }let url = channel.URI.spec;
    if (!this.isPDFResponse({ contentType: channel.contentType, contentDisposition: disposition, url })) {
      return false;
    }
    if (!this.autoSaveEnabled() && !instance.wantsPDF()) {
      return false;
    }
    // The tab stays on the page that linked to the PDF; the file goes to
    // the project, and the status line offers to open it in the reader.
    // The bytes are the ones this response carries -- downloading the URL
    // again is a second request, which a bot check (Cloudflare on
    // dl.acm.org) or a one-time link refuses
    let file = this._capture(channel);
    instance.savePDF(url, { file }).catch((e) => Zotero.logError(e));
    return true;
  };

  /**
   * The response body into a temp file, in place of the tab: the listener
   * is replaced and the original one ended as aborted, the way
   * Zotero.MIMETypeHandler takes an import file off a page load.
   *
   * @param {nsIHttpChannel} channel - at http-on-examine-response
   * @return {Promise<String>} the file's path, once the body is in
   */
  this._capture = function (channel) {
    let path = PathUtils.join(Zotero.getTempDirectory().path,
    'ahafrog-browser-' + Zotero.Utilities.randomString(8) + '.pdf');
    let out = Cc['@mozilla.org/network/file-output-stream;1'].createInstance(Ci.nsIFileOutputStream);
    // Write, create, truncate
    out.init(Zotero.File.pathToFile(path), 0x02 | 0x08 | 0x20, 0o644, 0);
    return new Promise((resolve, reject) => {
      let listener = {
        QueryInterface: ChromeUtils.generateQI(['nsIStreamListener', 'nsIRequestObserver']),
        onStartRequest() {},
        onDataAvailable(request, stream, offset, count) {
          let input = Cc['@mozilla.org/binaryinputstream;1'].createInstance(Ci.nsIBinaryInputStream);
          input.setInputStream(stream);
          let bytes = input.readBytes(count);
          out.write(bytes, bytes.length);
        },
        onStopRequest(request, status) {
          out.close();
          if (Components.isSuccessCode(status)) {
            resolve(path);
            return;
          }
          IOUtils.remove(path).catch(() => {});
          reject(new Error('The PDF download stopped: 0x' + (status >>> 0).toString(16)));
        }
      };
      let original = channel.QueryInterface(Ci.nsITraceableChannel).setNewListener(listener);
      // Make it look like the connection ended, so the tab's own
      // listener cleans up and the page that linked here stays
      original.onStopRequest(channel, Cr.NS_BINDING_ABORTED);
    });
  };

  /**
   * The page that says a site can't be reached (about:neterror,
   * about:certerror) in Chinese: the platform ships its strings in English
   * only, so Mozilla's own zh-CN translation of them is added as one more
   * source of the app's localization. A file source, not a mock one, so
   * the content process that shows the page finds it too.
   */
  function _registerErrorPageStrings() {
    const NAME = 'ahafrog-browser-neterror';
    try {
      let registry = L10nRegistry.getInstance();
      if (registry.hasSource(NAME)) {
        return;
      }
      registry.registerSources([new L10nFileSource(NAME, 'app', ['zh-CN'],
      'chrome://zotero/content/xpcom/ahafrog/browser/l10n/{locale}/')]);
    }
    catch (e) {
      Zotero.logError(e);
    }
  }

  function _observe() {
    if (observing) {
      return;
    }
    observing = true;
    _registerErrorPageStrings();
    let responses = {
      observe(subject) {
        try {
          let channel = subject.QueryInterface(Ci.nsIHttpChannel);
          Zotero.WebBrowser._onResponse(channel);
        }
        catch (e) {
          Zotero.logError(e);
        }
      }
    };
    // A PDF opened before (auto-save off, or a save that failed) comes
    // from the cache the second time, and "save PDF" or Retry must still
    // catch it
    for (let topic of [
    'http-on-examine-response',
    'http-on-examine-cached-response',
    'http-on-examine-merged-response'])
    {
      Services.obs.addObserver(responses, topic);
    }
    Services.obs.addObserver({
      observe(subject) {
        try {
          Zotero.WebBrowser._onRequest(subject.QueryInterface(Ci.nsIHttpChannel));
        }
        catch (e) {
          Zotero.logError(e);
        }
      }
    }, 'http-on-modify-request');
    Services.obs.addObserver({
      observe() {
        Zotero.WebBrowser.Session.saveNow();
      }
    }, 'quit-application-granted');
  }

  /**
   * Session cookies of the sites the browser tab visited, kept across a
   * restart so a school sign-in stays signed in.
   *
   * Written at quit (and after each save into the project, so a crash
   * loses little), restored the first time the tab opens. Only sites the
   * tab itself went to, never the whole cookie jar, and of those only the
   * school's sign-in and proxy hosts (shibboleth.school.edu,
   * login.openathens.net, ezproxy.*). A publisher's own session
   * (_shibsession_elsevier, auth.elsevier.com JSESSIONID, id.elsevier.com
   * PF) ends with the run, as in Firefox: brought back after a restart it
   * is a stale sign-in the publisher may go on using in place of the new
   * one (Elsevier: "missing attributes", ID-702). The publisher signs in
   * again through the school, which is still signed in.
   */
  this.Session = new function () {
    const FILE = 'ahafrog-browser-session.json';
    // A sign-in older than this has expired at the school's end anyway;
    // keeping its cookies on disk longer only keeps a credential around
    const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
    let visited = new Set();
    let restoring = null;

    this._path = function () {
      return PathUtils.join(Zotero.DataDirectory.dir, FILE);
    };

    /**
     * The registrable domain a cookie for this host belongs to.
     */
    this.siteOf = function (host) {
      host = String(host || '').replace(/^\./, '');
      try {
        return Services.eTLD.getBaseDomainFromHost(host);
      }
      catch {
        return host;
      }
    };

    this.noteVisit = function (host) {
      if (host) {
        visited.add(this.siteOf(host));
        // The app's own requests to this site (a PDF download, the
        // save's metadata) go out as the tab does, so the bot check
        // the tab passed there (cf_clearance) holds for them too
        Zotero.VersionHeader.registerPlainUAHost(host);
      }
    };

    this.sites = function () {
      return [...visited];
    };

    /**
     * The session cookies of the visited sites, asked site by site rather
     * than by walking the whole jar. The default jar's own only: not a
     * container's, not a private window's, and not a cookie partitioned
     * under some other site, which restored unpartitioned would follow
     * the user across sites.
     */
    this.collect = function () {
      let out = [];
      for (let site of visited) {
        let cookies;
        try {
          cookies = Services.cookies.getCookiesFromHost(site, {});
        }
        catch {
          // Not a host (a stale entry from an older file)
          continue;
        }
        for (let cookie of cookies) {
          let oa = cookie.originAttributes || {};
          if (!cookie.isSession || oa.userContextId || oa.privateBrowsingId || oa.partitionKey ||
          !this.keeps(cookie.host)) {
            continue;
          }
          out.push(this._record(cookie));
        }
      }
      return out;
    };

    /**
     * Whether a session cookie of this host outlives a restart: a
     * school's sign-in or proxy host, not a publisher's
     */
    this.keeps = function (host) {
      return Zotero.WebBrowser.LibKey.isSignInHost(String(host || '').replace(/^\./, ''));
    };

    this._record = function (cookie) {
      return {
        host: cookie.host,
        path: cookie.path,
        name: cookie.name,
        value: cookie.value,
        isSecure: cookie.isSecure,
        isHttpOnly: cookie.isHttpOnly,
        sameSite: cookie.sameSite,
        schemeMap: cookie.schemeMap
      };
    };

    /**
     * Synchronous, because quit does not wait for a promise. The file holds
     * sign-in cookies, so only the user can read it.
     */
    this.saveNow = function () {
      if (!visited.size) {
        return;
      }
      try {
        let data = JSON.stringify({ saved: Date.now(), sites: [...visited], cookies: this.collect() });
        let file = Zotero.File.pathToFile(this._path());
        Zotero.File.putContents(file, data);
        file.permissions = 0o600;
      }
      catch (e) {
        Zotero.logError(e);
      }
    };

    /**
     * Once per run. Every open() waits on the same promise, so a page
     * never loads before the sign-in it needs is back.
     */
    this.restore = function () {
      if (!restoring) {
        restoring = this._restore();
      }
      return restoring;
    };

    this._restore = async function () {
      let data;
      try {
        if (!(await IOUtils.exists(this._path()))) {
          return;
        }
        data = await IOUtils.readJSON(this._path());
      }
      catch (e) {
        Zotero.logError(e);
        return;
      }
      // A file without a date is from before dates were written; one too
      // old is a sign-in long expired -- either way, start clean
      if (!(data.saved > Date.now() - MAX_AGE)) {
        await IOUtils.remove(this._path(), { ignoreAbsent: true }).catch((e) => Zotero.logError(e));
        return;
      }
      for (let site of data.sites || []) {
        visited.add(site);
      }
      let expiry = Math.floor(Date.now() / 1000) + 24 * 3600;
      for (let c of data.cookies || []) {
        try {
          // A file from before keeps publishers' sessions too.
          // A session cookie the user already has (signed in again
          // before the tab opened) is newer than ours
          if (!this.keeps(c.host) || Services.cookies.cookieExists(c.host, c.path, c.name, {})) {
            continue;
          }
          Services.cookies.add(c.host, c.path, c.name, c.value, c.isSecure, c.isHttpOnly,
          true, expiry, {}, c.sameSite ?? Ci.nsICookie.SAMESITE_NONE,
          c.schemeMap ?? Ci.nsICookie.SCHEME_HTTPS, false);
        }
        catch (e) {
          Zotero.debug(`WebBrowser: could not restore cookie ${c.name} for ${c.host}: ${e}`, 2);
        }
      }
    };

    this._reset = function () {
      visited.clear();
      restoring = null;
    };
  }();

  /**
   * One browser tab.
   */
  function BrowserInstance(win, instanceID, collection) {
    this._window = win;
    this.instanceID = instanceID;
    this.collection = collection;
    this.tabID = null;
    this._browser = null;
    this.page = { url: '', doi: null, pdfURL: null, title: '' };
    this._institution = null;
    this._saving = new Map();
    this._selection = null;
  }

  /**
   * @param {String} url
   * @param {Object} [options]
   * @param {Number} [options.index] - the tab's place in the tab bar
   * @param {Boolean} [options.select=true]
   * @param {nsIOpenWindowInfo} [options.openWindowInfo] - the window a page
   *     asked for, which this <browser> becomes
   * @param {String} [options.remoteType] - the process it must be in
   * @param {String} [options.preferredRemoteType]
   * @param {Object|null} [options.loadParams] - a load the page asked for,
   *     with its own principal: {uri, triggeringPrincipal, csp,
   *     referrerInfo}; null when the opener fills the window itself
   */
  BrowserInstance.prototype.init = function (url, options = {}) {
    let win = this._window;
    let doc = win.document;
    let { id, container } = win.Zotero_Tabs.add({
      type: 'browser',
      title: Zotero.ftl.formatValueSync('web-browser-tab-title'),
      data: { instanceID: this.instanceID, url, collectionKey: this.collection?.key || null },
      index: options.index,
      select: options.select !== false,
      onClose: () => this.destroy()
    });
    this.tabID = id;

    let column = doc.createXULElement('vbox');
    column.setAttribute('flex', '1');
    column.classList.add('office-column', 'af-browser');
    container.append(column);

    let make = (tag, className, l10nID) => {
      let node = doc.createElementNS(HTML, tag);
      if (className) {
        node.className = className;
      }
      if (l10nID) {
        doc.l10n.setAttributes(node, l10nID);
      }
      return node;
    };
    let button = (className, l10nID, onClick) => {
      let b = make('button', 'af-btn af-btn-bare af-browser-btn ' + className, l10nID);
      b.type = 'button';
      b.addEventListener('click', onClick);
      return b;
    };

    let bar = doc.createXULElement('hbox');
    bar.classList.add('office-bar', 'af-browser-bar');
    bar.setAttribute('align', 'center');
    this._back = button('af-browser-back', 'web-browser-back', () => this._browser?.goBack());
    this._forward = button('af-browser-forward', 'web-browser-forward', () => this._browser?.goForward());
    this._reload = button('af-browser-reload', 'web-browser-reload', () => {
      if (this._loading) {
        this._browser?.stop();
      } else
      {
        this._browser?.reload();
      }
    });
    this._urlbar = make('input', 'af-browser-url');
    this._urlbar.type = 'text';
    this._urlbar.spellcheck = false;
    doc.l10n.setAttributes(this._urlbar, 'web-browser-url-placeholder');
    this._urlbar.addEventListener('keydown', (event) => {
      // Enter that picks a candidate in a Chinese or Japanese input
      // method is the input method's, not a request to go
      if (event.isComposing || event.keyCode == 229) {
        return;
      }
      if (event.key == 'Enter') {
        this.load(this._urlbar.value);
        this._browser?.focus();
      } else
      if (event.key == 'Escape') {
        this._urlbar.value = this.page.url;
        this._urlbar.select();
      }
    });
    // The whole address selected on the click that focuses it, as in any
    // browser; selecting on focus alone is undone by that click's mouseup
    let selectOnMouseUp = false;
    this._urlbar.addEventListener('mousedown', () => {
      selectOnMouseUp = doc.activeElement !== this._urlbar;
    });
    this._urlbar.addEventListener('mouseup', (event) => {
      if (selectOnMouseUp && this._urlbar.selectionStart == this._urlbar.selectionEnd) {
        event.preventDefault();
        this._urlbar.select();
      }
      selectOnMouseUp = false;
    });
    this._urlbar.addEventListener('focus', () => this._urlbar.select());
    // "通过机构获取 PDF": only while the page names a DOI
    this._libkeyBtn = button('af-browser-libkey', 'web-browser-get-pdf', () => {
      this.getViaInstitution().catch((e) => this._fail(e));
    });
    this._libkeyBtn.hidden = true;
    this._saveBtn = button('af-browser-save', 'web-browser-save-pdf', () => {
      if (this.page.pdfURL) {
        this.fetchPDF(this.page.pdfURL);
      }
    });
    this._saveBtn.hidden = true;
    this._projectLabel = make('span', 'af-browser-project');
    // "批量机构下载": the project's missing DOIs, slowly (batchDownload.js)
    this._batchBtn = button('af-browser-batch', 'web-browser-batch-start', () => {
      this.toggleBatch().catch((e) => this._fail(e));
    });
    let settings = button('af-browser-settings', 'web-browser-institution', () => {
      Zotero.WebBrowser.LibKey.configure(win, this).catch((e) => this._fail(e));
    });
    bar.append(this._back, this._forward, this._reload, this._urlbar,
    this._libkeyBtn, this._saveBtn, this._projectLabel, this._batchBtn, settings);
    column.append(bar);

    // What just happened to a saved PDF, with the way to open it
    this._status = make('div', 'af-browser-status');
    this._status.hidden = true;
    column.append(this._status);

    // The page, with the selection popup over it
    let body = make('div', 'af-browser-body');
    column.append(body);
    this._body = body;

    let browser = doc.createXULElement('browser');
    browser.setAttribute('type', 'content');
    browser.setAttribute('remote', 'true');
    browser.setAttribute('maychangeremoteness', 'true');
    browser.setAttribute('messagemanagergroup', 'ahafrogBrowser');
    browser.setAttribute('disableglobalhistory', 'true');
    browser.classList.add('af-browser-page');
    // Created with its final remoteType, never flipped once inserted (see
    // codingInstance.js _createWorkbenchBrowser for what flipping costs)
    try {
      let { E10SUtils } = ChromeUtils.importESModule('resource://gre/modules/E10SUtils.sys.mjs');
      let remoteType = options.remoteType ||
      E10SUtils.getRemoteTypeForURI(url, true, Services.appinfo.fissionAutostart,
      options.preferredRemoteType || E10SUtils.DEFAULT_REMOTE_TYPE, null,
      E10SUtils.predictOriginAttributes({ browser }));
      if (remoteType) {
        browser.setAttribute('remoteType', remoteType);
      }
    }
    catch (e) {
      Zotero.debug('WebBrowser: no remote type prediction: ' + e, 2);
    }
    // Must be set before the <browser> is in the document, which is when
    // its browsing context is made
    if (options.openWindowInfo) {
      browser.openWindowInfo = options.openWindowInfo;
    }
    body.append(browser);
    this._browser = browser;
    // The page sees Firefox, the same in its headers and in
    // navigator.userAgent. The app's own UA ("AhaFrog-Research/..." and no
    // "Firefox/") fails Cloudflare's check, and a clearance granted to one
    // UA is refused to the other, so the check repeats forever (cell.com)
    browser.browsingContext.customUserAgent = Zotero.WebBrowser.userAgent();

    this._popup = make('button', 'af-browser-find', 'web-browser-find-related');
    this._popup.type = 'button';
    this._popup.hidden = true;
    // mousedown, not click: by the time a click arrives the page has
    // seen the mouse leave and may have cleared the selection
    this._popup.addEventListener('mousedown', (event) => {
      event.preventDefault();
      this.findRelated().catch((e) => this._fail(e));
    });
    body.append(this._popup);

    column.addEventListener('keydown', (event) => this._onKey(event));

    this._attachProgress();
    this._renderProject();
    if (options.loadParams) {
      let { uri, ...params } = options.loadParams;
      this._urlbar.value = uri.spec;
      this._browser.loadURI(uri, params);
    } else
    if (options.loadParams === undefined) {
      this.load(url);
    } else
    {
      // Its opener fills it
      this._urlbar.value = url == 'about:blank' ? '' : url;
    }
  };

  /**
   * A link the page asked to open in a new tab (⌘-click, middle click),
   * from actors/AhaBrowserChild.mjs. Loaded as the page, the way Firefox's
   * ClickHandlerParent does: its principal and referrer, not ours.
   *
   * @param {Object} data
   * @param {String} data.url
   * @param {Boolean} [data.noReferrer] - rel=noreferrer
   * @param {Boolean} [data.background] - leave this tab in front
   * @return {Element|null} the new tab's <browser>
   */
  BrowserInstance.prototype.openLink = function ({ url, noReferrer, background }) {
    let browser = this._browser;
    let uri;
    try {
      uri = Services.io.newURI(url);
    }
    catch {
      return null;
    }
    if (!browser || /^(javascript|chrome|resource|moz-extension)$/.test(uri.scheme)) {
      return null;
    }
    let referrerInfo = Cc['@mozilla.org/referrer-info;1'].createInstance(Ci.nsIReferrerInfo);
    referrerInfo.init(Ci.nsIReferrerInfo.EMPTY, !noReferrer, browser.currentURI);
    return Zotero.WebBrowser.openFromPage({
      window: this._window,
      opener: browser,
      uri,
      triggeringPrincipal: browser.contentPrincipal,
      csp: browser.csp,
      referrerInfo,
      select: !background
    });
  };

  /**
   * A browser's own keys, while focus is anywhere in this tab: the address
   * field, back and forward, reload and stop.
   *
   * @return {Boolean} whether the key was taken
   */
  BrowserInstance.prototype._onKey = function (event) {
    if (event.defaultPrevented || event.isComposing) {
      return false;
    }
    let mac = Zotero.isMac;
    let accel = mac ? event.metaKey : event.ctrlKey;
    let other = mac ? event.ctrlKey : event.metaKey;
    let key = event.key;
    let action = null;
    if (accel && !other && !event.altKey && !event.shiftKey) {
      action = { l: 'url', r: 'reload', '[': 'back', ']': 'forward' }[key.toLowerCase()];
    }
    // In the address field Alt+arrow moves by word
    else if (event.altKey && !accel && !other && !event.shiftKey && event.target !== this._urlbar) {
      action = { ArrowLeft: 'back', ArrowRight: 'forward' }[key];
    } else
    if (!accel && !other && !event.altKey) {
      if (key == 'F5') {
        action = 'reload';
      } else
      if (key == 'Escape' && this._loading && event.target !== this._urlbar) {
        action = 'stop';
      }
    }
    if (!action) {
      return false;
    }
    event.preventDefault();
    event.stopPropagation();
    switch (action) {
      case 'url':
        this._urlbar.focus();
        this._urlbar.select();
        break;
      case 'reload':
        this._browser?.reload();
        break;
      case 'stop':
        this._browser?.stop();
        break;
      case 'back':
        if (this._browser?.canGoBack) {
          this._browser.goBack();
        }
        break;
      case 'forward':
        if (this._browser?.canGoForward) {
          this._browser.goForward();
        }
        break;
    }
    return true;
  };

  BrowserInstance.prototype.load = function (input) {
    let url = Zotero.WebBrowser.urlFor(input);
    if (!url || !this._browser) {
      return;
    }
    this._urlbar.value = url;
    this._browser.fixupAndLoadURIString(url, {
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()
    });
  };

  BrowserInstance.prototype.setCollection = function (collection) {
    this.collection = collection;
    this._renderProject();
  };

  /**
   * Where a PDF from this tab goes: the project the tab was opened for,
   * else whatever project the app is on now.
   */
  BrowserInstance.prototype.getCollection = function () {
    if (this.collection && !this.collection.deleted) {
      return this.collection;
    }
    return Zotero.Projects?.contextFor(this._window) || null;
  };

  BrowserInstance.prototype._renderProject = function () {
    let collection = this.getCollection();
    let doc = this._window.document;
    if (collection) {
      doc.l10n.setAttributes(this._projectLabel, 'web-browser-saving-to', { project: collection.name });
    } else
    {
      doc.l10n.setAttributes(this._projectLabel, 'web-browser-saving-to-library');
    }
  };

  BrowserInstance.prototype._attachProgress = function () {
    this._progressListener = {
      QueryInterface: ChromeUtils.generateQI(['nsIWebProgressListener', 'nsISupportsWeakReference']),
      onStateChange: (webProgress, request, flags) => {
        if (!webProgress.isTopLevel) {
          return;
        }
        let start = flags & Ci.nsIWebProgressListener.STATE_START;
        let stop = flags & Ci.nsIWebProgressListener.STATE_STOP;
        if ((start || stop) && flags & Ci.nsIWebProgressListener.STATE_IS_NETWORK) {
          this._setLoading(!!start);
        }
      },
      onLocationChange: (webProgress, request, location, flags) => {
        if (!webProgress.isTopLevel) {
          return;
        }
        this._onLocation(location,
        !!(flags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT));
      },
      onProgressChange() {},
      onStatusChange() {},
      onSecurityChange() {},
      onContentBlockingEvent() {}
    };
    this._browser.addProgressListener(this._progressListener,
    Ci.nsIWebProgress.NOTIFY_STATE_NETWORK | Ci.nsIWebProgress.NOTIFY_LOCATION);
    this._browser.addEventListener('pagetitlechanged', () => {
      let title = this._browser.contentTitle;
      if (title) {
        this.page.title = title;
        this._window.Zotero_Tabs.rename(this.tabID, title);
      }
    });
  };

  BrowserInstance.prototype._setLoading = function (loading) {
    this._loading = loading;
    this._reload.classList.toggle('af-browser-stop', loading);
    this._window.document.l10n.setAttributes(this._reload,
    loading ? 'web-browser-stop' : 'web-browser-reload');
    this._updateNav();
  };

  BrowserInstance.prototype._updateNav = function () {
    try {
      this._back.disabled = !this._browser.canGoBack;
      this._forward.disabled = !this._browser.canGoForward;
    }
    catch {

      // No session history before the first load
    }};

  BrowserInstance.prototype._onLocation = function (location, sameDocument) {
    let url = location?.spec || '';
    if (sameDocument) {
      // A #fragment or pushState: the same article, still
      this.page.url = url;
    } else
    {
      // A new page: what the last one said about itself no longer holds,
      // its title included, until this one names itself
      this.page = { url, doi: Zotero.WebBrowser.extractDOI(url), pdfURL: null, title: '' };
      let host = '';
      try {
        host = location.host;
      }
      catch {

        // about:blank
      }this._window.Zotero_Tabs.rename(this.tabID, host || Zotero.ftl.formatValueSync('web-browser-tab-title'));
    }
    if (this._window.document.activeElement !== this._urlbar) {
      this._urlbar.value = url;
    }
    let tab = this._window.Zotero_Tabs._getTab?.(this.tabID)?.tab;
    if (tab?.data) {
      tab.data.url = url;
    }
    let LibKey = Zotero.WebBrowser.LibKey;
    try {
      if (/^https?$/.test(location.scheme)) {
        Zotero.WebBrowser.Session.noteVisit(location.host);
        // Passing through the school's sign-in names the school
        LibKey.noticeHost(location.host, this).catch((e) => Zotero.debug('LibKey: ' + e, 2));
      }
    }
    catch {

      // about: pages have no host
    }LibKey.noticeLibraryPage(url, this);
    this._hidePopup();
    this._renderPageActions();
    this._updateNav();
  };

  BrowserInstance.prototype._onPageInfo = function (info) {
    let bare = (u) => String(u || '').replace(/#.*$/, '');
    if (info.url && bare(info.url) != bare(this.page.url)) {
      // A late report from the page before this one
      return;
    }
    this.page.doi = info.doi ? Zotero.WebBrowser.extractDOI(info.doi) : this.page.doi;
    this.page.pdfURL = info.pdfURL || null;
    this.page.title = info.title || this.page.title;
    this._renderPageActions();
  };

  BrowserInstance.prototype._renderPageActions = function () {
    this._libkeyBtn.hidden = !this.page.doi;
    this._saveBtn.hidden = !this.page.pdfURL;
  };

  /**
   * "通过机构获取 PDF": ask LibKey where the user's library has the full
   * text, and go there. The PDF that arrives is saved by _onResponse and
   * marked as reached through the institution.
   */
  BrowserInstance.prototype.getViaInstitution = async function (doiOverride) {
    let doi = doiOverride || this.page.doi;
    if (!doi) {
      return null;
    }
    let LibKey = Zotero.WebBrowser.LibKey;
    if (!LibKey.getLibraryID()) {
      if (!(await LibKey.configure(this._window, this))) {
        return null;
      }
    }
    this._showStatus('web-browser-status-resolving', { doi });
    let target = await LibKey.resolve(doi);
    if (!target) {
      this._showStatus('web-browser-status-no-access', { doi }, { error: true });
      return 'no-access';
    }
    this._institution = {
      doi,
      pageURL: this.page.url,
      title: this.page.title,
      libraryID: LibKey.getLibraryID(),
      until: Date.now() + INSTITUTION_WINDOW_MS
    };
    if (target.pdfURL) {
      // LibKey knows the file itself; no need to walk the publisher
      // page for it
      this.fetchPDF(target.pdfURL);
      return 'pdf';
    }
    this._hideStatus();
    this.load(target.url);
    return 'page';
  };

  /**
   * Start the batch institution download for this tab's project, or stop
   * the one running.
   */
  BrowserInstance.prototype.toggleBatch = async function () {
    let Batch = Zotero.WebBrowser.BatchDownload;
    let doc = this._window.document;
    if (Batch.isRunning()) {
      Batch.stop('stopped by you');
      return;
    }
    let collection = this.getCollection();
    if (!collection) {
      this._showStatus('web-browser-batch-status', { message: Zotero.ftl.formatValueSync('web-browser-batch-no-project') }, { error: true });
      return;
    }
    doc.l10n.setAttributes(this._batchBtn, 'web-browser-batch-stop');
    try {
      await Batch.start({
        collection,
        window: this._window,
        onProgress: (message) => this._showStatus('web-browser-batch-status', { message })
      });
    } finally
    {
      doc.l10n.setAttributes(this._batchBtn, 'web-browser-batch-start');
    }
  };

  /**
   * Fetch a PDF through the tab itself -- its cookies, its user agent, a
   * bot check it has passed -- and save what arrives, auto-save or not.
   */
  BrowserInstance.prototype.fetchPDF = function (url) {
    this._wantPDFUntil = Date.now() + WANT_PDF_MS;
    this._saving.delete(url);
    this._hideStatus();
    this.load(url);
  };

  /**
   * Whether the user just asked for a PDF in this tab (fetchPDF), so the
   * one that arrives is saved even with auto-save off.
   */
  BrowserInstance.prototype.wantsPDF = function () {
    return (this._wantPDFUntil || 0) > Date.now();
  };

  /**
   * Save a PDF URL into the project, once per URL per tab.
   */
  BrowserInstance.prototype.savePDF = async function (url, { file } = {}) {
    if (this._saving.has(url)) {
      // The same PDF again: one copy is enough
      file?.then((path) => IOUtils.remove(path)).catch(() => {});
      return this._saving.get(url);
    }
    this._wantPDFUntil = 0;
    let institution = this._institution && this._institution.until > Date.now() ?
    this._institution :
    null;
    let collection = this.getCollection();
    let doi = institution?.doi || Zotero.WebBrowser.extractDOI(url) || this._pageDOIFor(url);
    let request = {
      url,
      pageURL: institution?.pageURL || this.page.url,
      doi,
      title: institution?.title || this.page.title,
      viaInstitution: !!institution,
      institution: institution ? { libkeyLibraryID: institution.libraryID } : null,
      collection
    };
    this._showStatus('web-browser-status-saving', {});
    let promise = (file || Promise.resolve(null)).then((path) => {
      request.file = path || undefined;
      return Zotero.WebBrowser.Save.savePDF(request);
    }).then((result) => {
      this._institution = null;
      this._showSaved(result, collection);
      Zotero.WebBrowser.Session.saveNow();
      this._watch?.onSaved(result);
      return result;
    }, (e) => {
      this._saving.delete(url);
      Zotero.logError(e);
      this._watch?.onFailed(e);
      this._showStatus('web-browser-status-failed', { message: String(e.message || e) }, { error: true, retry: url });
      return null;
    });
    this._saving.set(url, promise);
    return promise;
  };

  /**
   * The page's DOI, for a PDF that is the page's own: the one it declares,
   * or one on the same site. A PDF of another paper the page links to (a
   * reference, a related article on arXiv) is not this paper, and filing
   * it under this paper's item would give it the wrong metadata -- it gets
   * its own from the file instead.
   */
  BrowserInstance.prototype._pageDOIFor = function (url) {
    if (!this.page.doi) {
      return null;
    }
    if (url == this.page.pdfURL) {
      return this.page.doi;
    }
    let Session = Zotero.WebBrowser.Session;
    let host = (u) => {
      try {
        return Services.io.newURI(u).host;
      }
      catch {
        return '';
      }
    };
    let pdfHost = host(url);
    return pdfHost && Session.siteOf(pdfHost) == Session.siteOf(host(this.page.url)) ?
    this.page.doi :
    null;
  };

  BrowserInstance.prototype._showSaved = function (result, collection) {
    let title = result.item?.getDisplayTitle?.() || '';
    let id = result.existed ? 'web-browser-status-existed' : 'web-browser-status-saved';
    let project = collection?.name || Zotero.ftl.formatValueSync('web-browser-my-library');
    this._showStatus(id, { title, project }, {
      open: result.attachment ? () => Zotero.Reader.open(result.attachment.id) : null
    });
  };

  BrowserInstance.prototype._showStatus = function (l10nID, args, { error, open, retry, change } = {}) {
    let doc = this._window.document;
    this._status.replaceChildren();
    this._status.hidden = false;
    this._status.classList.toggle('af-browser-status-error', !!error);
    let text = doc.createElementNS(HTML, 'span');
    doc.l10n.setAttributes(text, l10nID, args);
    this._status.append(text);
    let action = (l10n, onClick) => {
      let b = doc.createElementNS(HTML, 'button');
      b.type = 'button';
      b.className = 'af-btn af-btn-bare';
      doc.l10n.setAttributes(b, l10n);
      b.addEventListener('click', onClick);
      this._status.append(b);
    };
    if (open) {
      action('web-browser-open-reader', open);
    }
    if (retry) {
      action('web-browser-retry', () => this.fetchPDF(retry));
    }
    if (change) {
      action('web-browser-change', change);
    }
    action('web-browser-dismiss', () => this._hideStatus());
  };

  BrowserInstance.prototype._hideStatus = function () {
    this._status.hidden = true;
    this._status.replaceChildren();
  };

  /**
   * The page's selection, with where it sits in the page's viewport.
   */
  BrowserInstance.prototype._onSelection = function ({ text, rect }) {
    text = String(text || '').trim();
    if (text.length < MIN_SELECTION || !rect) {
      this._hidePopup();
      return;
    }
    this._selection = text.slice(0, MAX_SELECTION);
    let zoom = this._browser.fullZoom || 1;
    let width = this._body.clientWidth;
    let left = Math.max(8, Math.min(rect.left * zoom, width - 160));
    let top = rect.bottom * zoom + 6;
    // Under the selection when there is room, above it when not
    if (top > this._body.clientHeight - 40) {
      top = Math.max(8, rect.top * zoom - 36);
    }
    this._popup.style.left = left + 'px';
    this._popup.style.top = top + 'px';
    this._popup.hidden = false;
  };

  BrowserInstance.prototype._hidePopup = function () {
    this._selection = null;
    if (this._popup) {
      this._popup.hidden = true;
    }
  };

  /**
   * "找相关文献": the selection as the need, in the project's paper search.
   */
  BrowserInstance.prototype.findRelated = async function () {
    let need = this._selection;
    this._hidePopup();
    if (!need) {
      return null;
    }
    let collection = this.getCollection();
    if (!collection) {
      await Zotero.AF.Dialog.show(this._window, {
        title: await this._window.document.l10n.formatValue('web-browser-find-related'),
        message: await this._window.document.l10n.formatValue('web-browser-need-project'),
        cancel: false
      });
      return null;
    }
    return Zotero.PaperSearch.Dialog.open(this._window, { collection, need });
  };

  BrowserInstance.prototype._fail = function (e) {
    Zotero.logError(e);
    this._showStatus('web-browser-status-failed', { message: String(e.message || e) }, { error: true });
  };

  BrowserInstance.prototype.destroy = function () {
    try {
      this._browser?.removeProgressListener(this._progressListener);
    }
    catch {

      // Already gone with the tab
    }this._browser = null;
    Zotero.WebBrowser._forget(this.instanceID);
  };
}();
