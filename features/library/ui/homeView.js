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

"use strict";

{
  /**
   * The home screen: your projects, and what you can do inside one.
   *
   * This exists to answer a question the old shell answered wrongly. Opening
   * the app put you in a library -- a table of references -- which said the
   * product is a reference manager that happens to have other panels bolted
   * on. The work is the other way round: a project is a body of research, and
   * the references are one of the things in it, beside the notes, the canvas,
   * the generated designs and the code.
   *
   * So the home screen leads with projects, and names the six things you can
   * do in one. The library is reachable from here like everything else rather
   * than being the ground the app stands on.
   */
  class AhafrogHome extends XULElementBase {
    content = MozXULElement.parseXULToFragment(`
			<html:div class="af-home" xmlns:html="http://www.w3.org/1999/xhtml">
				<html:div class="af-home-inner">

					<!-- Nothing below works without a folder to put it in, so the
					     setup prompt takes the whole width until it is answered -->
					<html:section class="af-home-setup" hidden="hidden">
						<html:div class="af-card af-acc-yellow">
							<html:span class="af-kicker"
								data-l10n-id="home-setup-kicker"></html:span>
							<html:h2 class="af-section-title"
								data-l10n-id="home-setup-title"></html:h2>
							<html:p class="af-muted"
								data-l10n-id="home-setup-body"></html:p>
							<html:button type="button"
								class="af-btn af-home-choose-root"
								data-l10n-id="home-setup-choose"></html:button>
						</html:div>
					</html:section>

					<html:div class="af-hub">
						<!-- Left: every project, with its subprojects nested under it.
						     A subcollection of a project is its subproject, so this
						     is the library's own tree, filtered to the work. Its own
						     scroll, full height, like the library's collection pane. -->
						<html:nav class="af-hub-tree af-home-projects-section">
							<html:div class="af-hub-tree-head">
								<html:h2 class="af-hub-tree-title"
									data-l10n-id="home-projects"></html:h2>
								<!-- Icon only; the label is set as a tooltip in init() -->
								<html:button type="button"
									class="af-hub-icon-btn af-home-new-project"></html:button>
							</html:div>
							<html:div class="af-hub-filter-wrap">
								<html:input type="search" class="af-hub-filter"
									data-l10n-id="home-filter-projects"></html:input>
							</html:div>
							<html:div class="af-home-projects" role="tree"></html:div>
							<html:div class="af-empty af-home-projects-empty" hidden="hidden"
								data-l10n-id="home-no-projects"></html:div>
						</html:nav>

						<!-- Right: the selected project, its name and numbers, what
						     you can start in it, and everything already made in it -->
						<html:main class="af-hub-detail">
							<html:div class="af-hub-detail-inner">
								<html:header class="af-hub-detail-head">
									<html:div class="af-hub-title-block">
										<html:div class="af-hub-crumbs"></html:div>
										<html:h2 class="af-hub-name"></html:h2>
										<html:div class="af-hub-meta">
											<html:button type="button" class="af-hub-meta-link af-hub-count"></html:button>
											<html:span class="af-hub-meta-works"></html:span>
											<html:span class="af-hub-meta-subs"></html:span>
											<html:span class="af-hub-meta-modified"></html:span>
										</html:div>
									</html:div>
									<html:div class="af-hub-head-actions">
										<html:button type="button" class="af-btn af-btn-bare af-hub-open-library"
											data-l10n-id="home-open-library"></html:button>
										<html:button type="button"
											class="af-hub-icon-btn af-hub-more-btn"
											aria-haspopup="menu" aria-expanded="false"></html:button>
										<!-- The project's housekeeping: rare, so in a menu
										     rather than a row of pills under the name -->
										<html:div class="af-hub-menu af-hub-project-menu" role="menu" hidden="hidden">
											<html:button type="button" role="menuitem" class="af-hub-new-sub"
												data-l10n-id="home-new-subproject"></html:button>
											<html:button type="button" role="menuitem" class="af-hub-reveal"
												data-l10n-id="home-reveal-folder"></html:button>
											<!-- One switch for the count and the report, so the
											     report reads the papers the page says it has -->
											<html:button type="button" role="menuitemcheckbox"
												class="af-hub-include-subs" aria-checked="true"
												data-l10n-id="home-include-subprojects"></html:button>
											<!-- The papers are still in Zotero's storage until this
											     runs, so the folder promise is only half kept.
											     Deliberately a button and not automatic: it moves
											     files, and that is the user's call to make. -->
											<html:button type="button" role="menuitem"
												class="af-home-adopt" hidden="hidden"
												data-l10n-id="home-adopt-papers"></html:button>
										</html:div>
									</html:div>
								</html:header>

								<!-- Two views of one project: what is in it, and the plan
								     for it -->
								<html:div class="af-hub-views" role="tablist">
									<html:button type="button" role="tab" data-view="work"
										aria-selected="true" data-l10n-id="home-view-work"></html:button>
									<html:button type="button" role="tab" data-view="plan"
										aria-selected="false" data-l10n-id="home-view-plan"></html:button>
								</html:div>
								<html:div class="af-planner" hidden="hidden"></html:div>

								<html:h3 class="af-section-title af-home-caps-title"
									data-l10n-id="home-capabilities"></html:h3>
								<html:div class="af-home-status" hidden="hidden"></html:div>

								<!-- What you can start here: one compact row, the
								     descriptions as tooltips. Filled by _renderCreate(). -->
								<html:section class="af-hub-create-section">
									<html:div class="af-home-caps af-hub-create" role="toolbar"></html:div>
								</html:section>

								<!-- Filled per project by _renderDetail(): the works,
								     newest first, then the subprojects -->
								<html:div class="af-hub-shelves"></html:div>
							</html:div>
						</html:main>
					</html:div>

				</html:div>
			</html:div>
		`);

    /**
     * What you can start in a project: the "新建" row.
     *
     * `run` names a method on this class rather than a global, so an entry
     * that is not wired yet fails visibly here instead of throwing from a
     * click handler. Each method takes an optional collection and falls back
     * to _requireProject(), which says why when there is none. `when` hides
     * an entry whose module is not in this build.
     *
     * To add an entry point to Home, add it here (and a `home-create-<id>`
     * string plus `home-create-<id>-tip`). A shelf from _collectShelves()
     * with a `create` and no entry here still gets a button: see
     * _renderCreateExtras().
     */
    static CREATE = [
    // Things you make, each a work in the grid below. Studio's designs
    // are works too, so it sits with them rather than after the
    // literature tools.
    { id: 'note', shelf: 'notes', hue: 'pink', icon: 'pen', run: '_openNotes', group: 'make' },
    { id: 'doc', shelf: 'office', hue: 'sky', icon: 'report', run: '_newDoc', group: 'make' },
    { id: 'canvas', shelf: 'canvas', hue: 'tangerine', icon: 'shapes', run: '_openCanvas', group: 'make' },
    { id: 'draw', shelf: 'draw', hue: 'lavender', icon: 'brush', run: '_newDraw', group: 'make' },
    { id: 'latex', shelf: 'latex', hue: 'matcha', icon: 'tex', run: '_newLatex', group: 'make',
      when: () => !!Zotero.LaTeX },
    { id: 'studio', shelf: 'studio', hue: 'butter', icon: 'sparkle', run: '_openStudio', group: 'make' },
    // Getting at the literature
    { id: 'find-papers', hue: 'sky', icon: 'search', run: '_findPapers', group: 'papers',
      l10n: 'paper-search-action' },
    // The built-in browser (Zotero.WebBrowser): institution access,
    // PDFs saved into the project
    { id: 'browser', hue: 'matcha', icon: 'globe', run: '_openBrowser', group: 'papers',
      l10n: 'web-browser-action', when: () => !!Zotero.WebBrowser },
    // Papers as tested, callable agents (Zotero.PaperAgents)
    { id: 'paper-agents', hue: 'tangerine', icon: 'agent', run: '_openPaperAgents', group: 'code',
      l10n: 'project-panel-paper-agents', when: () => !!Zotero.PaperAgents?.UI },
    { id: 'code', shelf: 'code', hue: 'lavender', icon: 'code', run: '_openCoding', group: 'code' }];


    /**
     * Less frequent ways in, behind the row's last button.
     */
    static CREATE_MORE = [
    { id: 'sheet', icon: 'sheet', run: '_newSheet' },
    { id: 'slides', icon: 'slides', run: '_newSlides' },
    { id: 'import', icon: 'import', run: '_importOffice' },
    { id: 'report', icon: 'report', run: '_openReports' }];


    /**
     * Kinds of work, as the works grid labels and filters them. Keyed by
     * shelf id from _collectShelves(); a shelf not listed here is still
     * shown, labelled by its own `home-shelf-<id>` title.
     */
    static KINDS = {
      notes: { hue: 'pink', icon: 'pen' },
      office: { hue: 'sky', icon: 'report' },
      canvas: { hue: 'tangerine', icon: 'shapes' },
      draw: { hue: 'lavender', icon: 'brush' },
      latex: { hue: 'matcha', icon: 'tex' },
      studio: { hue: 'butter', icon: 'sparkle' },
      code: { hue: 'lavender', icon: 'code' },
      data: { hue: 'matcha', icon: 'chart' }
    };

    /**
     * 24px line icons, drawn with currentColor so each takes its tile's
     * ink. Inline rather than files: short paths are cheaper than requests,
     * and they recolour with the theme for free.
     */
    static ICONS = {
      book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5',
      pen: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
      shapes: 'M3 3h8v8H3zM17 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 21l5-8 5 8z',
      palette: 'M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.8 1.5-1.6 0-1.2-1-1.4-1-2.4 0-.9.7-1.5 1.6-1.5H16a5 5 0 0 0 5-5c0-4.1-4-7.5-9-7.5zM7.5 11.5h.01M10 7.5h.01M15 7.5h.01',
      brush: 'M14.5 4.5l5 5L11 18l-5-5zM6 13l-2.5 2.5c-1 1-1 3.5-1 5.5 2 0 4.5 0 5.5-1L11 18',
      report: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
      tex: 'M3 6h9M7.5 6v12M13 9l7 9M20 9l-7 9',
      sparkle: 'M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9zM19 16v4M17 18h4',
      search: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM20 20l-4.8-4.8',
      agent: 'M6 8h12v10H6zM12 4v4M9 12h.01M15 12h.01M9.5 15.5h5M4 12h2M18 12h2',
      chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
      plus: 'M12 5v14M5 12h14',
      code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
      folder: 'M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z',
      chevron: 'M9.5 6.5l5.5 5.5-5.5 5.5',
      more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
      sheet: 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16',
      slides: 'M3 4h18v12H3zM12 16v4M8 20h8',
      import: 'M12 3v12M7 10l5 5 5-5M5 21h14',
      globe: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z'
    };

    _icon(name) {
      let svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      svg.classList.add('af-icon');
      let path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', AhafrogHome.ICONS[name] || '');
      svg.append(path);
      return svg;
    }

    tabID = null;

    /**
     * collectionID -> item count, filled asynchronously. Empty is "not asked
     * yet", which is why this is a Map and not a plain count on the project.
     */
    _counts = new Map();

    init() {
      this._projects = this.querySelector('.af-home-projects');
      this._projectsEmpty = this.querySelector('.af-home-projects-empty');
      // The frog sits above the "no projects yet" line, as a sibling: Fluent
      // rewrites the line's own content when it localizes it
      this._projectsFrog = Zotero.AF.Mascot?.create(document, 'idle');
      if (this._projectsFrog) {
        this._projectsFrog.classList.add('af-home-projects-frog');
        this._projectsEmpty.before(this._projectsFrog);
      }
      this._setup = this.querySelector('.af-home-setup');
      this._caps = this.querySelector('.af-home-caps');
      this._capsTitle = this.querySelector('.af-home-caps-title');
      this._status = this.querySelector('.af-home-status');
      this._detail = this.querySelector('.af-hub-detail');
      this._crumbs = this.querySelector('.af-hub-crumbs');
      this._name = this.querySelector('.af-hub-name');
      this._count = this.querySelector('.af-hub-count');
      this._shelves = this.querySelector('.af-hub-shelves');
      this._planner = this.querySelector('.af-planner');
      this._view = 'work';
      // Which kind of work the grid shows ('all' or a shelf id), and
      // whether it shows everything or the newest few
      this._kindFilter = 'all';
      this._showAllWorks = false;
      this._treeFilter = '';
      this._treeState = this._loadTreeState();
      for (let tab of this.querySelectorAll('.af-hub-views [data-view]')) {
        tab.addEventListener('click', () => this._setView(tab.dataset.view));
        // Left and right switch between the two, as a tab list does
        tab.addEventListener('keydown', (ev) => {
          if (ev.key != 'ArrowLeft' && ev.key != 'ArrowRight') {
            return;
          }
          ev.preventDefault();
          let other = this.querySelector(`.af-hub-views [data-view]:not([data-view="${tab.dataset.view}"])`);
          this._setView(other.dataset.view);
          other.focus();
        });
      }
      this.querySelector('.af-hub-reveal').
      addEventListener('click', () => this._guard(() => this._reveal()));
      this.querySelector('.af-hub-new-sub').
      addEventListener('click', () => this._guard(() => this._newSubproject()));
      this.querySelector('.af-hub-include-subs').addEventListener('click', () => {
        Zotero.Projects.setIncludeSubprojects(!Zotero.Projects.includeSubprojects());
        this._refreshStale();
      });
      this.querySelector('.af-hub-open-library').
      addEventListener('click', () => this._guard(() => this._openLibrary()));
      this._count.addEventListener('click', () => this._guard(() => this._openLibrary()));

      this.querySelector('.af-home-choose-root').
      addEventListener('click', () => this._chooseRoot());
      let newProject = this.querySelector('.af-home-new-project');
      newProject.append(this._icon('plus'));
      newProject.addEventListener('click', () => this._newProject());
      this._tooltip(newProject, 'home-new-project');
      this._adopt = this.querySelector('.af-home-adopt');
      this._adopt.addEventListener('click', () => {
        this._adoptPapers().catch((e) => {
          Zotero.logError(e);
          this._sayRaw(String(e.message || e));
        });
      });

      let moreBtn = this.querySelector('.af-hub-more-btn');
      moreBtn.append(this._icon('more'));
      this._tooltip(moreBtn, 'home-project-more');
      this._bindMenu(moreBtn, this.querySelector('.af-hub-project-menu'));

      let filter = this.querySelector('.af-hub-filter');
      filter.addEventListener('input', () => {
        this._treeFilter = filter.value.trim().toLowerCase();
        this._guardSync(() => this._renderProjects());
      });
      filter.addEventListener('keydown', (ev) => {
        if (ev.key == 'Escape' && filter.value) {
          filter.value = '';
          this._treeFilter = '';
          this._guardSync(() => this._renderProjects());
        } else
        if (ev.key == 'ArrowDown') {
          ev.preventDefault();
          this._projects.querySelector('.af-hub-row')?.focus();
        }
      });
      this._projects.addEventListener('keydown', (ev) => this._treeKey(ev));

      this._renderCreate();

      // Registered and scheduled BEFORE the first render, and the render
      // itself is guarded. A throw inside render() used to take out every
      // line below it -- no notifier, no settle pass -- so one bad render
      // left the screen with no way to ever recover. That is what made a
      // blank project list survive four attempted fixes: the recovery code
      // was never reached.
      // Items too: a paper removed from the project or a note trashed
      // changes the numbers and the works under the name
      this._notifierID = Zotero.Notifier.registerObserver(
        this, ['collection', 'setting', 'item', 'collection-item'], 'ahafrogHome'
      );
      this._settleRender();

      try {
        this.render();
      }
      catch (e) {
        Zotero.logError(e);
      }
    }

    destroy() {
      // Stops the settle loop. Without this it kept calling render() on a
      // torn-down element for up to ten seconds -- invisible in the app,
      // but it bled across test cases and failed a later one.
      this._destroyed = true;
      clearTimeout(this._itemsTimer);
      if (this._notifierID) {
        Zotero.Notifier.unregisterObserver(this._notifierID);
      }
    }

    notify(event, type) {
      if (type == 'item' || type == 'collection-item') {
        this._itemsChanged(event);
        return;
      }
      this._counts = new Map();
      this._countsLoaded = false;
      // Out of sight, only remember: drawing lists the project folder
      // and makes it if missing, which a hidden page has no business
      // doing (and did, over and over, for a collection just deleted)
      if (!this._visible()) {
        this._stale = true;
        return;
      }
      this.render();
    }

    /**
     * Papers and notes come and go far more often than collections, and a
     * note being typed in saves every few seconds, so these are gathered
     * up and redrawn once -- and not at all while the page is out of
     * sight, which only remembers that it is stale.
     */
    _itemsChanged(event) {
      if (!['add', 'modify', 'trash', 'delete', 'remove', 'refresh'].includes(event)) {
        return;
      }
      this._stale = true;
      if (!this._visible()) {
        return;
      }
      clearTimeout(this._itemsTimer);
      this._itemsTimer = setTimeout(() => {
        if (this._destroyed || !this._stale || !this._visible()) {
          return;
        }
        this._refreshStale();
      }, 400);
    }

    _visible() {
      return this.isConnected && this.getClientRects().length > 0;
    }

    _refreshStale() {
      this._stale = false;
      this._counts = new Map();
      this._countsLoaded = false;
      this.render();
    }

    onShown() {
      // Coming back to Home is the moment the counts are most likely to be
      // stale -- you left it to add papers to a project. The observer only
      // watches collections and settings, so it does not hear about an
      // item joining one; this is what keeps the number honest without
      // subscribing to every item change in the library.
      this._stale = false;
      this._counts = new Map();
      this._countsLoaded = false;
      this.render();
    }

    /**
     * Keep rendering until the projects actually show up.
     *
     * Home is built during startup, and the project list lives in
     * Zotero.SyncedSettings, whose cache is filled by an async loadAll()
     * that has not necessarily run yet. The first render therefore sees an
     * empty map and draws an empty screen -- and because Home is the
     * *selected* tab from launch, the tab-selection-change that would
     * refresh it never fires. The result was a blank project list on every
     * single launch while the database held the projects all along.
     *
     * Polling rather than awaiting a promise because there is no public
     * signal for "synced settings are loaded"; an empty map is genuinely
     * ambiguous between "not loaded" and "no projects". Bounded, so a user
     * with no projects costs a handful of cheap reads and then stops.
     */
    async _settleRender() {
      // Embedded, the page waits for the library to hand it a collection
      // (setCollection) -- it has no project list to settle, and polling
      // one this early read library data before it had loaded
      if (this.embedded) {
        return;
      }
      // Why the launch screen was blank, in full:
      //
      // Projects.list() resolves each project's collection with
      // getByLibraryAndKey(), which reads an id map that is only filled
      // once collections have been *loaded*. Collections load when the
      // library tree first renders -- and Home is the startup tab, so the
      // tree never rendered, the map stayed empty, every project failed to
      // resolve, and the screen drew nothing. Clicking the library tab and
      // coming back "fixed" it because that is what loaded them.
      //
      // So Home has to ask for the load itself. The guard matters as much
      // as the call: loadAll() unconditionally re-enters the loader and
      // resets the cache, and calling it when the data was already there
      // blanked the map out from under a passing test. Load only when
      // nothing has loaded it yet.
      let libraryID = Zotero.Libraries.userLibraryID;
      try {
        let library = Zotero.Libraries.get(libraryID);
        if (library && !library.getDataLoaded('collection')) {
          await Zotero.Collections.loadAll(libraryID);
        }
      }
      catch (e) {
        // Someone else's load is already in flight; the poll below picks
        // it up when it lands
        Zotero.debug('Home: collection load: ' + e);
      }
      // Then watch briefly, because the load above may be someone else's
      // and finish after us. Bounded, and it stops the moment there is
      // something to show.
      for (let i = 0; i < 40 && this.isConnected && !this._destroyed; i++) {
        this.render();
        if (Zotero.Projects.list().length || !Zotero.Projects.getRoot()) {
          return;
        }
        await Zotero.Promise.delay(250);
      }
    }

    render() {
      try {
        this._render();
      }
      catch (e) {
        // A half-drawn screen is worse than a broken one that says so.
        // Everything in render() after the throw keeps its markup
        // default, and markup defaults look deliberate: that is how a
        // blank project list survived six attempted fixes while the
        // capability cards stayed full-colour and the adopt button
        // stayed hidden, two states that cannot both be right. Paint the
        // reason where the user -- and the next person to debug this --
        // will actually see it.
        Zotero.logError(e);
        this._sayRaw(String(e.message || e));
      }
    }

    /**
     * Embedded: the project page inside the library tab, beside the
     * collection tree (zoteroPane.js toggleProjectPage). It shows the
     * collection selected there rather than the Home tab's current
     * project, and leaves choosing one to the library.
     */
    get embedded() {
      return this.getAttribute('embedded') == 'true';
    }

    /** The project this page shows. */
    _current() {
      return this.embedded ? this._override || null : Zotero.Projects.getCurrent();
    }

    /**
     * Show a collection (embedded mode). Any collection: one that is not a
     * project yet becomes one the first time something is made in it.
     *
     * @param {Zotero.Collection|null} collection
     */
    setCollection(collection, { refresh = false } = {}) {
      if (this._override?.id == collection?.id && this._override) {
        // The same project, shown again after the paper list was in
        // front: whatever was deleted there must not still be counted
        // here
        if (refresh || this._stale) {
          this._refreshStale();
        }
        return;
      }
      this._override = collection || null;
      this._kindFilter = 'all';
      this._showAllWorks = false;
      this.render();
    }

    _render() {
      // Embedded, the page is built hidden with the window, before the
      // library has loaded; it has nothing to show until the library
      // hands it a collection (setCollection)
      if (this.embedded && !this._override) {
        return;
      }
      // The collection this page showed has been deleted or trashed
      if (this.embedded && (this._override.deleted ||
      !Zotero.Collections.get(this._override.id))) {
        this._override = null;
        this._shelves.replaceChildren();
        return;
      }
      let root = Zotero.Projects.getRoot();
      this._setup.hidden = !!root;
      // Embedded in the library, the library's own collection tree is the
      // project list; this one is hidden and not drawn
      if (!this.embedded) {
        this._renderProjects();
      } else
      if (!this._countsLoaded) {
        // The tree is what normally asks for the counts
        this._loadCounts();
      }
      this._renderCapsTitle();
      // Embedded, this page already is in the library: the button goes
      // back to the paper list, and says so
      this.querySelector('.af-hub-open-library').setAttribute('data-l10n-id',
      this.embedded ? 'home-show-papers' : 'home-open-library');
      // Only offered once there is a project to move papers into
      this._adopt.hidden = !this._current();
      this._renderDetailHead();
      if (this._view == 'plan') {
        this._renderPlanner();
      } else
      {
        this._renderDetail();
      }
    }

    _setView(view) {
      this._view = view;
      for (let tab of this.querySelectorAll('.af-hub-views [data-view]')) {
        tab.setAttribute('aria-selected', tab.dataset.view == view);
      }
      this._detail.classList.toggle('af-hub-planning', view == 'plan');
      this._planner.hidden = view != 'plan';
      this.render();
    }

    // -- Planner ----------------------------------------------------------

    async _renderPlanner() {
      let collection = this._current();
      let generation = this._planGeneration = (this._planGeneration || 0) + 1;
      if (!collection) {
        this._planner.replaceChildren();
        return;
      }
      let plan = await Zotero.Planner.load(collection);
      let designs = [];
      try {
        // folderForKind makes the folder; a plain collection has none
        if (!Zotero.Projects.isProject(collection)) {
          throw new Error('no folder yet');
        }
        let dir = await Zotero.Projects.folderForKind(collection, 'studio');
        for (let path of await IOUtils.getChildren(dir)) {
          let name = PathUtils.filename(path);
          if (!name.startsWith('.') && /\.(html|pptx|pdf|png|svg)$/i.test(name)) {
            designs.push({ path, title: name });
          }
        }
      }
      catch (e) {

        // No studio/ folder yet
      }if (generation !== this._planGeneration || this._destroyed) {
        return;
      }
      let html = 'http://www.w3.org/1999/xhtml';
      let el = (tag, cls, text) => {
        let node = document.createElementNS(html, tag);
        if (cls) node.className = cls;
        if (text !== undefined) node.textContent = text;
        return node;
      };
      let l10n = (node, id, args) => {
        document.l10n.setAttributes(node, id, args);
        return node;
      };
      let refresh = () => this._renderPlanner();

      // Milestones: a dated strip along the top
      let ms = el('section', 'af-plan-milestones');
      let msHead = el('div', 'af-row af-between');
      msHead.append(l10n(el('h4', 'af-section-title'), 'planner-milestones'));
      let addMs = l10n(el('button', 'af-btn af-btn-bare'), 'planner-add-milestone');
      addMs.type = 'button';
      addMs.addEventListener('click', () => this._guard(async () => {
        // Name and date in one box, with a real date picker
        let values = await Zotero.AF.Dialog.show(this.ownerGlobal, {
          title: await document.l10n.formatValue('planner-add-milestone'),
          fields: [
          { id: 'title', label: await document.l10n.formatValue('planner-milestone-title') },
          { id: 'date', type: 'date', label: await document.l10n.formatValue('planner-milestone-date'),
            value: Zotero.Date.dateToSQL(new Date()).slice(0, 10) }]

        });
        if (!values || !values.title.trim()) {
          return;
        }
        await Zotero.Planner.addMilestone(collection, { title: values.title, date: values.date.trim() });
        refresh();
      }));
      msHead.append(addMs);
      ms.append(msHead);
      let strip = el('div', 'af-plan-strip');
      if (!plan.milestones.length) {
        strip.append(l10n(el('div', 'af-hub-shelf-empty'), 'planner-no-milestones'));
      }
      // The user's own calendar day, not UTC's: east of Greenwich the
      // UTC date is still yesterday until the morning, which showed
      // today's deadline as not yet due (and west of it, late a day early)
      let today = Zotero.Date.dateToSQL(new Date()).slice(0, 10);
      for (let m of plan.milestones) {
        let chip = el('div', 'af-plan-milestone');
        chip.classList.toggle('is-done', !!m.done);
        // A milestone saved without a date is not overdue
        chip.classList.toggle('is-late', !m.done && !!m.date && m.date < today);
        let check = el('input');
        check.type = 'checkbox';
        check.checked = !!m.done;
        check.addEventListener('change', () => this._guard(async () => {
          await Zotero.Planner.updateMilestone(collection, m.id, { done: check.checked });
          if (check.checked) {
            this._cheer('excited', 'af-frog-milestone-done', { title: m.title });
          }
          refresh();
        }));
        let text = el('div', 'af-plan-milestone-text');
        text.append(el('span', 'af-plan-date', m.date), el('span', 'af-plan-title', m.title));
        check.setAttribute('aria-label', m.title);
        let del = el('button', 'af-plan-x', '×');
        del.type = 'button';
        l10n(del, 'planner-remove', { title: m.title });
        del.addEventListener('click', () => this._guard(async () => {
          await Zotero.Planner.removeMilestone(collection, m.id);
          refresh();
        }));
        chip.append(check, text, del);
        strip.append(chip);
      }
      ms.append(strip);

      // Tasks: three columns, drag between them
      let board = el('section', 'af-plan-board');
      for (let status of Zotero.Planner.STATUSES) {
        let col = el('div', 'af-plan-col');
        col.dataset.status = status;
        let tasks = plan.tasks.filter((t) => t.status == status);
        let head = el('div', 'af-plan-col-head');
        head.append(l10n(el('span'), `planner-col-${status}`), el('span', 'af-plan-count', String(tasks.length)));
        col.append(head);
        for (let t of tasks) {
          let card = el('div', 'af-plan-card');
          card.draggable = true;
          card.dataset.task = t.id;
          card.addEventListener('dragstart', (e) => {
            e.dataTransfer.setData('text/x-af-task', t.id);
            e.dataTransfer.effectAllowed = 'move';
          });
          // Dragging is the only way across with a mouse; from the
          // keyboard, the arrows move a card a column and Delete
          // removes it
          card.tabIndex = 0;
          l10n(card, 'planner-task-card', { title: t.title });
          card.addEventListener('keydown', (e) => {
            if (e.target != card) {
              return;
            }
            let i = Zotero.Planner.STATUSES.indexOf(status);
            let step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
            let to = step ? Zotero.Planner.STATUSES[i + step] : null;
            if (to) {
              e.preventDefault();
              this._guard(async () => {
                await this._moveTask(collection, plan, t.id, to);
                await refresh();
                this._planner.querySelector(`[data-task="${t.id}"]`)?.focus();
              });
            } else
            if (e.key == 'Delete' || e.key == 'Backspace') {
              e.preventDefault();
              this._guard(async () => {
                await Zotero.Planner.removeTask(collection, t.id);
                refresh();
              });
            }
          });
          let title = el('span', 'af-plan-title', t.title);
          let del = el('button', 'af-plan-x', '×');
          del.type = 'button';
          l10n(del, 'planner-remove', { title: t.title });
          del.addEventListener('click', () => this._guard(async () => {
            await Zotero.Planner.removeTask(collection, t.id);
            refresh();
          }));
          card.append(title, del);
          if (t.due) {
            let due = el('span', 'af-plan-date', t.due);
            due.classList.toggle('is-late', status != 'done' && t.due < today);
            card.append(due);
          }
          col.append(card);
        }
        let input = el('input', 'af-plan-new');
        input.type = 'text';
        document.l10n.setAttributes(input, 'planner-add-task');
        input.addEventListener('keydown', (e) => {
          if (e.key == 'Enter' && input.value.trim()) {
            let value = input.value;
            input.value = '';
            this._guard(async () => {
              await Zotero.Planner.addTask(collection, { title: value, status });
              refresh();
            });
          }
        });
        col.append(input);
        col.addEventListener('dragover', (e) => {
          if (e.dataTransfer.types.includes('text/x-af-task')) {
            e.preventDefault();
            col.classList.add('is-over');
          }
        });
        col.addEventListener('dragleave', () => col.classList.remove('is-over'));
        col.addEventListener('drop', (e) => {
          col.classList.remove('is-over');
          let id = e.dataTransfer.getData('text/x-af-task');
          if (id) {
            e.preventDefault();
            this._guard(async () => {
              await this._moveTask(collection, plan, id, status);
              refresh();
            });
          }
        });
        board.append(col);
      }

      // Designs: what Studio has made for this project, and the way back in
      let ds = el('section', 'af-plan-designs');
      let dsHead = el('div', 'af-row af-between');
      dsHead.append(l10n(el('h4', 'af-section-title'), 'planner-designs', { count: designs.length }));
      let openStudio = l10n(el('button', 'af-btn af-btn-bare'), 'planner-open-studio');
      openStudio.type = 'button';
      openStudio.addEventListener('click', () => this._guard(() => this._openStudio(collection)));
      dsHead.append(openStudio);
      ds.append(dsHead);
      let grid = el('div', 'af-hub-tiles');
      if (!designs.length) {
        grid.append(l10n(el('div', 'af-hub-shelf-empty'), 'planner-no-designs'));
      }
      for (let d of designs) {
        let tile = el('div', 'af-card-flat af-hub-tile');
        tile.tabIndex = 0;
        let sw = el('span', 'af-hub-tile-swatch');
        sw.dataset.hue = 'butter';
        sw.append(this._icon('palette'));
        tile.append(sw, el('span', 'af-hub-tile-name', d.title));
        tile.title = d.path;
        tile.addEventListener('click', () => this._guard(() => this._openStudio(collection)));
        grid.append(tile);
      }
      ds.append(grid);

      this._planner.replaceChildren(ms, board, ds);
    }

    /**
     * Move a task to another column, by drag or by arrow key, and say
     * well done when that finishes it -- or the whole board.
     */
    async _moveTask(collection, plan, id, status) {
      let was = plan.tasks.find((t) => t.id == id)?.status;
      let after = await Zotero.Planner.updateTask(collection, id, { status });
      if (status == 'done' && was != 'done') {
        let allDone = after.tasks.length > 1 && after.tasks.every((t) => t.status == 'done');
        this._cheer(allDone ? 'excited' : 'happy',
        allDone ? 'af-frog-all-done' : 'af-frog-task-done');
      }
    }

    /**
     * Say which project the actions below will act on, by name.
     */
    _renderCapsTitle() {
      let current = this._current();
      if (current) {
        document.l10n.setAttributes(
          this._capsTitle, 'home-capabilities-in',
          { project: current.name }
        );
      } else
      {
        this._capsTitle.setAttribute('data-l10n-id', 'home-capabilities');
      }
      this._caps.classList.toggle('af-home-caps-idle', !current);
    }

    /**
     * The project tree, in the library collection tree's shape: a twisty,
     * a folder, the name, and a quiet count. Each row is still
     * `.af-home-project` (with its folder in `.af-home-project-path`),
     * because a row is what a card was: the thing you click to make a
     * project the subject of everything else.
     */
    _renderProjects() {
      let tree;
      try {
        tree = Zotero.Projects.tree();
      }
      catch (e) {
        // Child collections not loaded yet -- list the top level and let
        // the settle pass fill in the subprojects
        Zotero.debug('Home: project tree: ' + e);
        tree = Zotero.Projects.list().map((p) => ({ ...p, children: [] }));
      }
      let current = Zotero.Projects.getCurrent();
      this._projectsEmpty.hidden = !!tree.length ||
      !Zotero.Projects.getRoot();
      if (this._projectsFrog) {
        this._projectsFrog.hidden = this._projectsEmpty.hidden;
      }

      // The current project's ancestors are open, whatever was saved:
      // the selected row must be visible
      let open = new Set();
      if (current) {
        let parent = current.parentID ? Zotero.Collections.get(current.parentID) : null;
        while (parent) {
          open.add(parent.key);
          parent = parent.parentID ? Zotero.Collections.get(parent.parentID) : null;
        }
        // And its own subprojects, unless the user folded them
        if (this._treeState[current.key] !== false) {
          open.add(current.key);
        }
      }
      let query = this._treeFilter;
      let matches = (node) => !query ||
      node.collection.name.toLowerCase().includes(query) ||
      (node.children || []).some(matches);

      let accents = ['sky', 'pink', 'matcha', 'butter', 'lavender', 'tangerine'];
      let rows = [];
      let walk = (node, depth, hue) => {
        if (!matches(node)) {
          return;
        }
        let children = node.children || [];
        let expanded = !!query || open.has(node.collection.key) ||
        this._isExpanded(node.collection.key);
        rows.push(this._projectRow(node, depth, hue, current,
        children.length ? expanded : null));
        if (expanded) {
          for (let child of children) {
            walk(child, depth + 1, hue);
          }
        }
      };
      tree.forEach((node, i) => walk(node, 0, accents[i % accents.length]));
      rows.push(...this._candidateRows(tree));
      this._projects.replaceChildren(...rows);
      if (query && !rows.length) {
        let none = document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
        none.className = 'af-hub-tree-none';
        none.setAttribute('data-l10n-id', 'home-filter-none');
        // Nothing found: the frog looks too, as a sibling of the
        // localized line so Fluent cannot wipe it
        let frog = Zotero.AF.Mascot?.create(document, 'idle');
        if (frog) {
          frog.classList.add('af-hub-tree-none-frog');
          this._projects.append(frog);
        }
        this._projects.append(none);
      }

      if (tree.some((p) => !this._counts.has(p.collection.id))) {
        this._loadCounts();
      }
    }

    /**
     * Open/closed per project, remembered across launches. A project
     * nobody has toggled starts closed: the tree is an index, and thirty
     * rows of every chapter of everything is what made it read as a
     * flat list.
     */
    _loadTreeState() {
      try {
        return JSON.parse(Zotero.Prefs.get('ahafrog.home.treeState') || '{}') || {};
      }
      catch {
        return {};
      }
    }

    _isExpanded(key) {
      return this._treeState[key] === true;
    }

    _setExpanded(key, expanded) {
      this._treeState[key] = expanded;
      try {
        Zotero.Prefs.set('ahafrog.home.treeState', JSON.stringify(this._treeState));
      }
      catch (e) {
        Zotero.logError(e);
      }
      this._guardSync(() => this._renderProjects());
      // Keep the keyboard where it was across the re-render
      this._projects.querySelector(`[data-key="${key}"]`)?.focus();
    }

    /**
     * Arrow keys move and fold, as in the library's tree.
     */
    _treeKey(ev) {
      let row = ev.target.closest?.('.af-hub-row');
      if (!row) {
        return;
      }
      let rows = [...this._projects.querySelectorAll('.af-hub-row, .af-hub-tree-group')];
      let i = rows.indexOf(row);
      let expanded = row.getAttribute('aria-expanded');
      switch (ev.key) {
        case 'ArrowDown':
          rows[i + 1]?.focus();
          break;
        case 'ArrowUp':
          if (i > 0) {
            rows[i - 1].focus();
          } else
          {
            this.querySelector('.af-hub-filter').focus();
          }
          break;
        case 'ArrowRight':
          if (expanded == 'false') {
            this._setExpanded(row.dataset.key, true);
          }
          break;
        case 'ArrowLeft':
          if (expanded == 'true') {
            this._setExpanded(row.dataset.key, false);
          }
          break;
        default:
          return;
      }
      ev.preventDefault();
    }

    /**
     * The library's own collections that are not projects yet.
     *
     * Without these, Home only ever showed projects made from Home -- a
     * researcher with fifty collections saw an empty list and no way to
     * bring any of them in. Turning one into a project only attaches a
     * folder in the workspace; the collection and its items are untouched.
     * Under their own foldable heading, so they do not crowd the projects.
     */
    _candidateRows(tree) {
      let html = 'http://www.w3.org/1999/xhtml';
      let projectIDs = new Set();
      let collect = (node) => {
        projectIDs.add(node.collection.id);
        node.children?.forEach(collect);
      };
      tree.forEach(collect);
      let query = this._treeFilter;
      let candidates;
      try {
        candidates = Zotero.Collections.getByLibrary(Zotero.Libraries.userLibraryID).
        filter((c) => !c.deleted && !projectIDs.has(c.id) && !Zotero.Projects.isProject(c)).
        filter((c) => !query || c.name.toLowerCase().includes(query)).
        sort((a, b) => a.name.localeCompare(b.name));
      }
      catch (e) {
        // Collections not loaded yet; the settle pass renders again
        return [];
      }
      if (!candidates.length) {
        return [];
      }
      // Open unless the user folded it away
      let expanded = !!query || this._treeState.__other !== false;
      let head = document.createElementNS(html, 'div');
      head.className = 'af-hub-tree-group';
      head.dataset.key = '__other';
      head.setAttribute('tabindex', '0');
      head.setAttribute('role', 'treeitem');
      head.setAttribute('aria-expanded', String(expanded));
      let twisty = document.createElementNS(html, 'span');
      twisty.className = 'af-hub-twisty';
      twisty.append(this._icon('chevron'));
      let label = document.createElementNS(html, 'span');
      label.setAttribute('data-l10n-id', 'home-other-collections');
      let n = document.createElementNS(html, 'span');
      n.className = 'af-hub-row-count';
      n.textContent = String(candidates.length);
      head.append(twisty, label, n);
      let toggle = () => this._setExpanded('__other', !expanded);
      head.addEventListener('click', toggle);
      head.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          toggle();
        }
      });
      let rows = [head];
      if (!expanded) {
        return rows;
      }
      for (let collection of candidates) {
        let row = document.createElementNS(html, 'div');
        row.className = 'af-hub-row af-hub-candidate';
        row.style.setProperty('--af-depth', 0);
        row.setAttribute('role', 'treeitem');
        row.setAttribute('tabindex', '0');
        row.setAttribute('title', collection.name);
        let spacer = document.createElementNS(html, 'span');
        spacer.className = 'af-hub-twisty';
        let icon = document.createElementNS(html, 'span');
        icon.className = 'af-hub-folder af-hub-folder-plain';
        icon.append(this._icon('folder'));
        let name = document.createElementNS(html, 'span');
        name.className = 'af-hub-row-name';
        name.textContent = collection.name;
        let make = document.createElementNS(html, 'span');
        make.className = 'af-hub-make';
        make.setAttribute('data-l10n-id', 'home-make-project');
        row.append(spacer, icon, name, make);
        let adopt = async () => {
          await Zotero.Projects.ensure(collection);
          Zotero.Projects.setCurrent(collection);
          this.render();
        };
        row.addEventListener('click', () => this._guard(adopt));
        row.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            this._guard(adopt);
          }
        });
        rows.push(row);
      }
      return rows;
    }

    /**
     * @param {Boolean|null} expanded - null when the project has no
     *     subprojects (no twisty, but the same indent)
     */
    _projectRow(node, depth, hue, current, expanded) {
      let html = 'http://www.w3.org/1999/xhtml';
      let row = document.createElementNS(html, 'div');
      row.className = 'af-home-project af-hub-row';
      row.dataset.accent = 'af-acc-' + hue;
      row.dataset.key = node.collection.key;
      row.style.setProperty('--af-depth', depth);
      row.setAttribute('role', 'treeitem');
      row.setAttribute('tabindex', '0');
      row.setAttribute('aria-level', String(depth + 1));
      // The full name on hover: a long chapter title is cut to the
      // column, and this is where the rest of it is
      row.setAttribute('title', node.folder ?
      `${node.collection.name}\n${node.folder}` :
      node.collection.name);

      let twisty = document.createElementNS(html, 'span');
      twisty.className = 'af-hub-twisty';
      if (expanded !== null) {
        row.setAttribute('aria-expanded', String(expanded));
        twisty.append(this._icon('chevron'));
        twisty.addEventListener('click', (ev) => {
          // Folding is not choosing
          ev.stopPropagation();
          this._setExpanded(node.collection.key, !expanded);
        });
        twisty.addEventListener('dblclick', (ev) => ev.stopPropagation());
      }
      row.append(twisty);

      let folder = document.createElementNS(html, 'span');
      folder.className = 'af-hub-folder';
      folder.dataset.hue = hue;
      folder.append(this._icon('folder'));
      row.append(folder);

      let text = document.createElementNS(html, 'div');
      text.className = 'af-hub-row-text';
      let name = document.createElementNS(html, 'span');
      name.className = 'af-hub-row-name';
      name.textContent = node.collection.name;
      text.append(name);
      // The folder is the point of the feature. Its own name, with the full
      // path on hover; usually it is the project's name, and repeating it
      // is noise, so it is shown only when they differ.
      let path = document.createElementNS(html, 'span');
      path.className = 'af-faint af-home-project-path';
      path.textContent = node.folder ? PathUtils.filename(node.folder) : node.collection.name;
      path.classList.toggle('af-hub-same', path.textContent == node.collection.name);
      text.append(path);
      row.append(text);

      // Filled in by _loadCounts(). Blank rather than "0" while unknown: a
      // zero that later turns into 41 is a wrong answer shown confidently.
      let count = document.createElementNS(html, 'span');
      count.className = 'af-hub-row-count af-home-project-count';
      count.dataset.collectionId = String(node.collection.id);
      count.textContent = this._countText(node.collection.id);
      row.append(count);

      if (current && current.id === node.collection.id) {
        row.classList.add('af-home-project-current');
        row.setAttribute('aria-selected', 'true');
      }

      // One click makes it the subject of everything on the right, which
      // is cheap and reversible; a double click takes you to its references
      let select = async () => {
        // A subproject without a folder gets one now: selecting it is
        // the user saying this is something they work on
        if (!node.folder) {
          await Zotero.Projects.ensure(node.collection);
        }
        Zotero.Projects.setCurrent(node.collection);
        this._kindFilter = 'all';
        this._showAllWorks = false;
        this.render();
        this._projects.querySelector(`[data-key="${node.collection.key}"]`)?.focus();
      };
      row.addEventListener('click', () => this._guard(select));
      row.addEventListener('dblclick', () => this._guard(
        () => this._openProject({ collection: node.collection })));
      row.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          this._guard(select);
        }
      });
      return row;
    }

    /**
     * Name, breadcrumbs and numbers of the selected project. The works
     * count and last change are filled by _renderDetail() once it has
     * listed them.
     */
    _renderDetailHead() {
      let current = this._current();
      this._detail.classList.toggle('af-hub-detail-empty', !current);
      if (!current) {
        this._crumbs.textContent = '';
        this._name.setAttribute('data-l10n-id', 'home-pick-project');
        this._count.textContent = '';
        return;
      }
      this._name.removeAttribute('data-l10n-id');
      this._name.textContent = current.name;
      this._name.setAttribute('title', current.name);
      let crumbs = [];
      let parent = current.parentID ? Zotero.Collections.get(current.parentID) : null;
      while (parent && Zotero.Projects.projectFor(parent)) {
        crumbs.unshift(parent.name);
        parent = parent.parentID ? Zotero.Collections.get(parent.parentID) : null;
      }
      this._crumbs.textContent = crumbs.join('  ›  ');
      this._paintPaperCount();
    }

    _paintPaperCount() {
      let current = this._current();
      let n = current ? this._counts.get(current.id) : undefined;
      // Counts cover projects only; a plain collection shown in the
      // library counts its own items
      if (n === undefined && current && this.embedded) {
        try {
          n = current.getChildItems(false).filter((i) => i.isRegularItem()).length;
        }
        catch (e) {}
      }
      // The count query has no row for an empty collection: once it has
      // answered, a missing entry is a real zero
      if (n === undefined && current && this._countsLoaded) {
        n = 0;
      }
      let include = Zotero.Projects.includeSubprojects();
      let subsToggle = this.querySelector('.af-hub-include-subs');
      subsToggle.setAttribute('aria-checked', String(include));
      let hasSubs = false;
      try {
        hasSubs = !!current?.hasChildCollections(false);
      }
      catch {}
      if (n === undefined) {
        this._count.textContent = '';
        this._count.removeAttribute('data-l10n-id');
      } else
      {
        // Says when subprojects are in the number, since the library's
        // own row count for the collection leaves them out
        document.l10n.setAttributes(this._count,
        include && hasSubs ? 'home-paper-count-with-subs' : 'home-paper-count',
        { count: n });
      }
    }

    /**
     * Everything already made in the project, newest first, then its
     * subprojects.
     *
     * Async, and stamped with a generation so a slow listing for the project
     * you just left cannot paint over the one you just picked.
     */
    async _renderDetail() {
      let current = this._current();
      let generation = this._detailGeneration = (this._detailGeneration || 0) + 1;
      if (!current) {
        this._shelves.replaceChildren();
        this._renderCreateExtras([]);
        return;
      }
      let shelves;
      try {
        shelves = await this._collectShelves(current);
      }
      catch (e) {
        Zotero.logError(e);
        return;
      }
      if (generation !== this._detailGeneration || this._destroyed) {
        return;
      }
      this._lastShelves = shelves;
      this._renderCreateExtras(shelves);
      this._paintWorks();
    }

    /**
     * Draw the works grid and the subprojects from the last listing.
     * Separate from _renderDetail() so a filter chip redraws without
     * listing the disk again.
     */
    _paintWorks() {
      let shelves = this._lastShelves || [];
      let works = [];
      let subShelf = null;
      for (let shelf of shelves) {
        if (shelf.id == 'subprojects') {
          subShelf = shelf;
          continue;
        }
        for (let item of shelf.items) {
          works.push({ item, shelf });
        }
      }
      works.sort((a, b) => (b.item.modified || 0) - (a.item.modified || 0));
      this._paintMeta(works, subShelf);

      let sections = [];
      if (works.length) {
        sections.push(this._worksSection(works));
      } else
      {
        sections.push(this._startHere());
      }
      if (subShelf && subShelf.items.length) {
        sections.push(this._subprojectsSection(subShelf));
      }
      this._shelves.replaceChildren(...sections);
    }

    _paintMeta(works, subShelf) {
      let worksEl = this.querySelector('.af-hub-meta-works');
      let subsEl = this.querySelector('.af-hub-meta-subs');
      let modEl = this.querySelector('.af-hub-meta-modified');
      document.l10n.setAttributes(worksEl, 'home-meta-works', { count: works.length });
      let subs = subShelf ? subShelf.items.length : 0;
      subsEl.hidden = !subs;
      if (subs) {
        document.l10n.setAttributes(subsEl, 'home-meta-subprojects', { count: subs });
      }
      let latest = works.find((w) => w.item.modified)?.item.modified;
      modEl.hidden = !latest;
      if (latest) {
        document.l10n.setAttributes(modEl, 'home-meta-modified',
        { date: this._formatDate(latest) });
      }
    }

    _formatDate(ms) {
      let date = new Date(ms);
      let now = new Date();
      let opts = date.getFullYear() == now.getFullYear() ?
      { month: 'short', day: 'numeric' } :
      { year: 'numeric', month: 'short', day: 'numeric' };
      try {
        return date.toLocaleDateString(Zotero.locale || undefined, opts);
      }
      catch {
        return date.toLocaleDateString();
      }
    }

    /**
     * The project's works as one grid, with a chip per kind that has any.
     */
    _worksSection(works) {
      let html = 'http://www.w3.org/1999/xhtml';
      let el = (tag, cls) => {
        let node = document.createElementNS(html, tag);
        if (cls) {
          node.className = cls;
        }
        return node;
      };
      let section = el('section', 'af-hub-works');
      let head = el('div', 'af-hub-section-head');
      let title = el('h3', 'af-hub-section-label');
      document.l10n.setAttributes(title, 'home-works-title', { count: works.length });
      head.append(title);

      // Chips, in the order the kinds were listed, only for kinds present
      let kinds = [];
      for (let { shelf } of works) {
        if (!kinds.includes(shelf)) {
          kinds.push(shelf);
        }
      }
      if (this._kindFilter != 'all' && !kinds.some((k) => k.id == this._kindFilter)) {
        this._kindFilter = 'all';
      }
      if (kinds.length > 1) {
        let chips = el('div', 'af-hub-chips');
        chips.setAttribute('role', 'tablist');
        let chip = (id, l10nID, n) => {
          let b = el('button', 'af-hub-chip');
          b.type = 'button';
          b.setAttribute('role', 'tab');
          b.dataset.kind = id;
          b.setAttribute('aria-selected', String(this._kindFilter == id));
          let label = el('span');
          if (l10nID) {
            label.setAttribute('data-l10n-id', l10nID);
          } else
          {
            // A kind added without its strings yet
            label.textContent = id;
          }
          let count = el('span', 'af-hub-chip-count');
          count.textContent = String(n);
          b.append(label, count);
          b.addEventListener('click', () => {
            this._kindFilter = id;
            this._showAllWorks = false;
            this._paintWorks();
          });
          return b;
        };
        chips.append(chip('all', 'home-kind-all', works.length));
        for (let shelf of kinds) {
          chips.append(chip(shelf.id, this._kindL10n(shelf.id),
          works.filter((w) => w.shelf === shelf).length));
        }
        head.append(chips);
      }
      section.append(head);

      let shown = this._kindFilter == 'all' ?
      works :
      works.filter((w) => w.shelf.id == this._kindFilter);
      const LIMIT = 12;
      let grid = el('div', 'af-hub-tiles af-hub-works-grid');
      for (let { item, shelf } of this._showAllWorks ? shown : shown.slice(0, LIMIT)) {
        grid.append(this._workTile(item, shelf));
      }
      section.append(grid);
      if (shown.length > LIMIT) {
        let more = el('button', 'af-btn af-btn-bare af-hub-show-all');
        more.type = 'button';
        document.l10n.setAttributes(more,
        this._showAllWorks ? 'home-works-fewer' : 'home-works-all',
        { count: shown.length });
        more.addEventListener('click', () => {
          this._showAllWorks = !this._showAllWorks;
          this._paintWorks();
        });
        section.append(more);
      }
      return section;
    }

    /**
     * The kind's own word, singular, for chips and tiles. Office files
     * say which of the three they are.
     */
    _kindL10n(id, item) {
      if (id == 'office' && item?.badge) {
        return `office-kind-${item.badge}`;
      }
      return AhafrogHome.KINDS[id] ? `home-kind-${id}` : null;
    }

    _workTile(item, shelf) {
      let html = 'http://www.w3.org/1999/xhtml';
      let kind = AhafrogHome.KINDS[shelf.id] || { hue: shelf.hue, icon: shelf.icon };
      let tile = document.createElementNS(html, 'div');
      tile.className = 'af-hub-tile af-hub-work';
      tile.dataset.shelf = shelf.id;
      tile.setAttribute('tabindex', '0');
      tile.setAttribute('role', 'button');
      let swatch = document.createElementNS(html, 'span');
      swatch.className = 'af-hub-tile-swatch';
      swatch.dataset.hue = kind.hue || 'sky';
      let icon = kind.icon;
      if (item.badge == 'sheet' || item.badge == 'slides') {
        icon = item.badge;
      }
      swatch.append(this._icon(icon || 'report'));
      tile.append(swatch);
      let name = document.createElementNS(html, 'span');
      name.className = 'af-hub-tile-name';
      name.textContent = item.title;
      tile.append(name);
      let meta = document.createElementNS(html, 'span');
      meta.className = 'af-hub-tile-meta';
      let l10nID = this._kindL10n(shelf.id, item);
      if (l10nID) {
        let kindEl = document.createElementNS(html, 'span');
        kindEl.className = 'af-hub-tile-kind';
        if (item.badge) {
          tile.dataset.kind = item.badge;
        }
        kindEl.setAttribute('data-l10n-id', l10nID);
        meta.append(kindEl);
      }
      if (item.modified) {
        let when = document.createElementNS(html, 'span');
        when.className = 'af-hub-tile-when';
        when.textContent = this._formatDate(item.modified);
        meta.append(when);
      }
      tile.append(meta);
      tile.setAttribute('title', item.path ? `${item.title}\n${item.path}` : item.title);
      let go = () => this._guard(() => shelf.open(item));
      tile.addEventListener('click', go);
      tile.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        this._workMenu(ev, item, shelf);
      });
      tile.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          go();
        } else
        if (ev.key == 'ContextMenu' || ev.key == 'F10' && ev.shiftKey) {
          ev.preventDefault();
          this._workMenu(null, item, shelf, tile);
        } else
        if (ev.key == 'Delete' || ev.key == 'Backspace' && ev.metaKey) {
          ev.preventDefault();
          this._guard(() => this._deleteWork(item, shelf));
        } else
        if (ev.key == 'F2') {
          ev.preventDefault();
          this._guard(() => this._renameWork(item, shelf));
        }
      });
      return tile;
    }

    // -- A work's own menu: open, show in folder, rename, delete ----------

    /**
     * Kinds whose works are one file (or, for LaTeX, one folder) the
     * project page can rename and delete. Studio, code and data list
     * whatever is in their folder and open the whole tool, so their files
     * are the tool's to manage.
     */
    static FILE_WORKS = ['canvas', 'draw', 'office', 'latex'];

    _workMenu(ev, item, shelf, anchor) {
      let isNote = shelf.id == 'notes';
      let isFile = AhafrogHome.FILE_WORKS.includes(shelf.id) && !!item.path;
      // Anything that is a file in the project can go to the Trash:
      // designs, code and data too, though only the editors above can
      // be renamed from here
      let canDelete = !isNote && !!item.path && Zotero.Projects.canTrash();
      let entries = [
      ['project-files-menu-open', () => shelf.open(item)],
      item.path && ['project-files-menu-reveal', () => Zotero.File.reveal(item.path)],
      null,
      isFile && ['project-files-menu-rename', () => this._renameWork(item, shelf)],
      canDelete && ['project-files-menu-trash', () => this._deleteWork(item, shelf)],
      isNote && ['home-work-trash-note', () => this._deleteWork(item, shelf)]];

      let popup = document.createXULElement('menupopup');
      let last = null;
      for (let entry of entries) {
        if (!entry) {
          if (entry === null && last && last.localName != 'menuseparator') {
            last = popup.appendChild(document.createXULElement('menuseparator'));
          }
          continue;
        }
        let [l10n, run] = entry;
        let menuitem = document.createXULElement('menuitem');
        document.l10n.setAttributes(menuitem, l10n);
        menuitem.addEventListener('command', () => this._guard(run));
        last = popup.appendChild(menuitem);
      }
      if (last?.localName == 'menuseparator') {
        last.remove();
      }
      popup.addEventListener('popuphidden', () => popup.remove(), { once: true });
      this.append(popup);
      if (ev) {
        popup.openPopupAtScreen(ev.screenX, ev.screenY, true);
      } else
      {
        popup.openPopup(anchor, 'after_start');
      }
      return popup;
    }

    /**
     * The tab that has this work open, if any. A rename or delete under an
     * open editor would leave it saving to a path that is gone.
     */
    _openTabFor(path) {
      let tabs = this.ownerGlobal.Zotero_Tabs?._tabs || [];
      return tabs.find((t) => t.data && (t.data.file == path || t.data.dir == path ||
      t.data.canvasFile == path)) || null;
    }

    async _renameWork(item, shelf) {
      if (!AhafrogHome.FILE_WORKS.includes(shelf.id) || !item.path) {
        return;
      }
      let name = await Zotero.AF.Dialog.prompt(this.ownerGlobal, {
        title: await document.l10n.formatValue('project-files-rename-title'),
        message: await document.l10n.formatValue('project-files-rename-label'),
        value: item.title
      });
      name = String(name || '').trim();
      if (!name || name == item.title) {
        return;
      }
      // A canvas's name is its title: images and links point at the
      // file, so the file stays put (as renaming from its tab does)
      if (shelf.id == 'canvas') {
        let meta = await Zotero.Canvas.Files.readMeta(item.path);
        meta.title = name;
        await Zotero.Canvas.Files.writeMeta(item.path, meta);
        this._renderDetail();
        return;
      }
      if (this._openTabFor(item.path)) {
        await this._say('home-work-close-tab-first');
        return;
      }
      let stem = Zotero.File.getValidFileName(name);
      if (!stem) {
        return;
      }
      let base = PathUtils.filename(item.path);
      let dot = base.lastIndexOf('.');
      let ext = shelf.id == 'latex' || dot <= 0 ? '' : base.slice(dot);
      let to = PathUtils.join(PathUtils.parent(item.path), stem + ext);
      if (to == item.path) {
        return;
      }
      if (await IOUtils.exists(to)) {
        this._sayRaw(await document.l10n.formatValue('tab-rename-exists', { name: stem + ext }));
        return;
      }
      await IOUtils.move(item.path, to, { noOverwrite: true });
      // Keep the work's item in the project's list pointing at it
      await Zotero.ProjectWorks?.renamed(item.path, to);
      this._renderDetail();
    }

    async _deleteWork(item, shelf) {
      if (shelf.id == 'notes') {
        let note = item.itemID && (await Zotero.Items.getAsync(item.itemID));
        if (!note) {
          return;
        }
        let ok = await Zotero.AF.Dialog.confirm(this.ownerGlobal, {
          title: await document.l10n.formatValue('home-work-trash-note-title'),
          message: await document.l10n.formatValue('home-work-trash-note-confirm',
          { name: item.title }),
          danger: true
        });
        if (!ok) {
          return;
        }
        note.deleted = true;
        await note.saveTx();
        this._renderDetail();
        return;
      }
      if (!item.path || !Zotero.Projects.canTrash()) {
        return;
      }
      if (this._openTabFor(item.path)) {
        await this._say('home-work-close-tab-first');
        return;
      }
      let ok = await Zotero.AF.Dialog.confirm(this.ownerGlobal, {
        title: await document.l10n.formatValue('project-files-trash-title'),
        message: await document.l10n.formatValue('project-files-trash-confirm',
        { name: item.title }),
        danger: true
      });
      if (!ok) {
        return;
      }
      await Zotero.Projects.moveToTrash(item.path);
      // A canvas keeps its images and title beside it
      if (shelf.id == 'canvas') {
        let assets = item.path.replace(/\.afcanvas$/i, '.assets');
        if (assets != item.path && (await IOUtils.exists(assets))) {
          await Zotero.Projects.moveToTrash(assets);
        }
      }
      // The item ProjectWorks linked for it goes to the library's trash
      // with it, rather than staying behind as a missing file. Both can
      // be put back.
      let collection = this._current();
      if (collection) {
        for (let child of collection.getChildItems(false)) {
          if (child.isAttachment() &&
          child.attachmentLinkMode == Zotero.Attachments.LINK_MODE_LINKED_FILE &&
          child.getFilePath() == item.path) {
            child.deleted = true;
            await child.saveTx();
          }
        }
      }
      this._renderDetail();
    }

    /**
     * A project with nothing made in it yet: one friendly line instead of a
     * dashed "nothing here" per kind. The "新建" row right above is the way in.
     */
    _startHere() {
      let html = 'http://www.w3.org/1999/xhtml';
      let box = document.createElementNS(html, 'section');
      box.className = 'af-hub-start';
      // The frog is a sibling of the localized lines, never inside one:
      // Fluent rewrites an element's content when it localizes it
      let frog = Zotero.AF.Mascot?.create(document, 'idle');
      if (frog) {
        frog.classList.add('af-hub-start-frog');
        box.append(frog);
      }
      let text = document.createElementNS(html, 'div');
      text.className = 'af-hub-start-text';
      let title = document.createElementNS(html, 'h3');
      title.className = 'af-hub-start-title';
      title.setAttribute('data-l10n-id', 'home-start-title');
      let body = document.createElementNS(html, 'p');
      body.className = 'af-hub-start-body';
      body.setAttribute('data-l10n-id', 'home-start-body');
      text.append(title, body);
      box.append(text);
      return box;
    }

    /**
     * Subprojects as compact rows with their full names: they are places
     * to go, so they read like the tree rather than like works.
     */
    _subprojectsSection(shelf) {
      let html = 'http://www.w3.org/1999/xhtml';
      let section = document.createElementNS(html, 'section');
      section.className = 'af-hub-subprojects';
      section.dataset.shelf = shelf.id;
      let head = document.createElementNS(html, 'div');
      head.className = 'af-hub-section-head';
      let title = document.createElementNS(html, 'h3');
      title.className = 'af-hub-section-label';
      document.l10n.setAttributes(title, 'home-shelf-subprojects', { count: shelf.items.length });
      head.append(title);
      if (shelf.create) {
        let add = document.createElementNS(html, 'button');
        add.type = 'button';
        add.className = 'af-btn af-btn-bare af-hub-shelf-add';
        add.setAttribute('data-l10n-id', 'home-shelf-subprojects-new');
        add.addEventListener('click', () => this._guard(shelf.create));
        head.append(add);
      }
      section.append(head);
      let list = document.createElementNS(html, 'div');
      list.className = 'af-hub-sub-list';
      for (let item of shelf.items) {
        let row = document.createElementNS(html, 'div');
        row.className = 'af-hub-sub';
        row.setAttribute('tabindex', '0');
        row.setAttribute('role', 'button');
        row.setAttribute('title', item.title);
        let icon = document.createElementNS(html, 'span');
        icon.className = 'af-hub-folder';
        icon.dataset.hue = 'sky';
        icon.append(this._icon('folder'));
        let name = document.createElementNS(html, 'span');
        name.className = 'af-hub-sub-name';
        name.textContent = item.title;
        let count = document.createElementNS(html, 'span');
        count.className = 'af-hub-row-count af-home-project-count';
        count.dataset.collectionId = String(item.collection.id);
        count.textContent = this._countText(item.collection.id);
        row.append(icon, name, count);
        let go = () => this._guard(() => shelf.open(item));
        row.addEventListener('click', go);
        row.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            go();
          }
        });
        list.append(row);
      }
      section.append(list);
      return section;
    }

    async _collectShelves(collection) {
      // Only looked at, not worked in yet: a collection gets its folder
      // when the first thing is made in it, not because its page was
      // opened. Until then its works are its notes, which are items.
      if (!Zotero.Projects.isProject(collection)) {
        return this._shelvesWithoutFolder(collection);
      }
      // Copy an old item-anchored canvas into canvas/ the first time the
      // project is shown here. The anchor item is left where it was.
      try {
        await Zotero.Canvas.Files.migrateLegacy(collection);
      }
      catch (e) {
        Zotero.logError(e);
      }
      let folder = await Zotero.Projects.ensure(collection);
      // An old project's flat papers/ moves to one folder per paper
      try {
        await Zotero.Projects.migrateOnce(collection);
      }
      catch (e) {
        Zotero.logError(e);
      }
      let canvases = await Zotero.Canvas.Files.list(collection);
      let files = async (kind, filter) => {
        let dir = PathUtils.join(folder, kind);
        let out = [];
        try {
          for (let path of await IOUtils.getChildren(dir)) {
            let name = PathUtils.filename(path);
            // Hidden files and our own bookkeeping are not the user's work
            if (name.startsWith('.') || name.endsWith('.assets') ||
            filter && !filter(name)) {
              continue;
            }
            let info = await IOUtils.stat(path);
            out.push({ path, title: name, modified: info.lastModified,
              dir: info.type == 'directory' });
          }
        }
        catch (e) {

          // A missing subfolder is an empty shelf, not an error
        }return out.sort((a, b) => b.modified - a.modified);
      };
      let subprojects = [];
      try {
        subprojects = collection.getChildCollections(false).
        sort((a, b) => a.name.localeCompare(b.name));
      }
      catch (e) {
        Zotero.debug('Home: subprojects: ' + e);
      }
      return [
      { id: 'canvas', hue: 'tangerine', icon: 'shapes', items: canvases,
        open: (f) => this._openCanvasFile(collection, f.path),
        create: () => this._openCanvas(collection) },
      { id: 'draw', hue: 'lavender', icon: 'palette',
        items: await Zotero.Draw.list(collection),
        open: (f) => Zotero.Draw.open({ file: f.path, collection, window: this.ownerGlobal }),
        create: async () => {
          let title = await document.l10n.formatValue('draw-new-default');
          await Zotero.Draw.create(collection, title, this.ownerGlobal);
          this._renderDetail();
        } },
      // LaTeX papers: folders in latex/, a new one starts in the gallery
      { id: 'latex', hue: 'matcha', icon: 'report',
        items: await Zotero.LaTeX.list(collection),
        open: (f) => Zotero.LaTeX.open({ dir: f.path, collection, window: this.ownerGlobal }),
        create: () => Zotero.LaTeX.openGallery(collection, this.ownerGlobal) },
      { id: 'office', hue: 'sky', icon: 'report',
        items: (await Zotero.Office.list(collection)).map((f) => ({
          ...f, title: f.title, badge: f.kind
        })),
        open: (f) => Zotero.Office.open({ file: f.path, collection, window: this.ownerGlobal }),
        // Several ways in, so the shelf head carries its own buttons
        actions: [
        ['doc', () => this._newOffice(collection, 'doc')],
        ['sheet', () => this._newOffice(collection, 'sheet')],
        ['slides', () => this._newOffice(collection, 'slides')],
        ['import', async () => {
          await Zotero.Office.pickAndImport(collection, this.ownerGlobal);
          this._renderDetail();
        }]]
      },
      { id: 'studio', hue: 'butter', icon: 'palette',
        items: await files('studio', (n) => n != 'node_modules'),
        open: () => this._openStudio(collection),
        create: () => this._openStudio(collection) },
      // The project's notes are note *items*; notes/ only holds their
      // .html mirrors. Listing the files opened the mirror in whatever
      // the OS picks for .html, not in the note editor.
      { id: 'notes', hue: 'pink', icon: 'pen', items: await this._projectNotes(collection),
        open: (n) => Zotero.Notes.open(n.itemID),
        create: () => this._openNotes(collection) },
      { id: 'code', hue: 'lavender', icon: 'code', items: await files('code'),
        open: () => this._openCoding(collection),
        create: () => this._openCoding(collection) },
      { id: 'data', hue: 'matcha', icon: 'chart', items: await files('data'),
        open: (f) => Zotero.File.reveal(f.path) },
      { id: 'subprojects', hue: 'sky', icon: 'folder',
        items: subprojects.map((c) => ({ title: c.name, collection: c })),
        open: async (sub) => {
          if (this.embedded) {
            // The library's tree is the navigation here: select
            // it there and this page follows
            await this.ownerGlobal.ZoteroPane.collectionsView.selectCollection(sub.collection.id);
            return;
          }
          await Zotero.Projects.ensure(sub.collection);
          Zotero.Projects.setCurrent(sub.collection);
          this.render();
        },
        create: () => this._newSubproject() }];

    }

    /**
     * The shelves of a collection with no project folder: its notes and
     * its subcollections, and nothing that would list (and so create)
     * a folder. The full set's `create` and `open` are the same.
     */
    async _shelvesWithoutFolder(collection) {
      let subprojects = [];
      try {
        subprojects = collection.getChildCollections(false).
        sort((a, b) => a.name.localeCompare(b.name));
      }
      catch (e) {
        Zotero.debug('Home: subprojects: ' + e);
      }
      return [
      { id: 'notes', hue: 'pink', icon: 'pen', items: await this._projectNotes(collection),
        open: (n) => Zotero.Notes.open(n.itemID),
        create: () => this._openNotes(collection) },
      { id: 'subprojects', hue: 'sky', icon: 'folder',
        items: subprojects.map((c) => ({ title: c.name, collection: c })),
        open: async (sub) => {
          if (this.embedded) {
            await this.ownerGlobal.ZoteroPane.collectionsView.selectCollection(sub.collection.id);
            return;
          }
          await Zotero.Projects.ensure(sub.collection);
          Zotero.Projects.setCurrent(sub.collection);
          this.render();
        },
        create: () => this._newSubproject() }];

    }

    /**
     * Note items in a project, newest first. SQL rather than item objects:
     * the hub draws before the library has loaded its items.
     *
     * All of them: the grid shows the newest few anyway, and a cap here
     * made "N 个作品" stop at 24 notes however many there were.
     */
    async _projectNotes(collection) {
      let rows = await Zotero.DB.queryAsync(
        "SELECT itemID, title, clientDateModified AS modified FROM items " +
        "JOIN itemNotes USING (itemID) JOIN collectionItems USING (itemID) " +
        "WHERE collectionID=? AND itemID NOT IN (SELECT itemID FROM deletedItems) " +
        "ORDER BY clientDateModified DESC",
        [collection.id]
      );
      let untitled = await document.l10n.formatValue('home-note-untitled');
      return rows.map((r) => ({
        itemID: r.itemID,
        title: r.title || untitled,
        modified: Zotero.Date.sqlToDate(r.modified, true)?.getTime()
      }));
    }

    /**
     * Run an async action from a click and show its failure, rather than
     * letting a rejection vanish and the click do nothing visible.
     */
    _guard(fn) {
      Promise.resolve().
      then(fn).
      catch((e) => {
        Zotero.logError(e);
        this._sayRaw(String(e.message || e));
        this._cheer('sad', 'af-frog-oops');
      });
    }

    async _reveal() {
      let collection = await this._requireProject();
      if (collection) {
        Zotero.File.reveal(await Zotero.Projects.ensure(collection));
      }
    }

    /**
     * A subproject is a subcollection: made in the library, so the paper
     * tree and the project tree stay the same tree.
     */
    async _newSubproject() {
      let parent = await this._requireProject();
      if (!parent) {
        return;
      }
      let name = await Zotero.AF.Dialog.prompt(this.ownerGlobal, {
        title: await document.l10n.formatValue('home-new-subproject'),
        message: await document.l10n.formatValue('home-new-subproject-prompt',
        { project: parent.name }),
        value: await document.l10n.formatValue('home-new-subproject-default')
      });
      if (!name) {
        return;
      }
      let collection = new Zotero.Collection();
      collection.libraryID = parent.libraryID;
      collection.name = name;
      collection.parentID = parent.id;
      await collection.saveTx();
      await Zotero.Projects.ensure(collection);
      Zotero.Projects.setCurrent(collection);
      this.render();
      this._cheer('aha', 'af-frog-subproject-made', { name: collection.name });
    }

    _countText(collectionID) {
      let n = this._counts.get(collectionID);
      return n === undefined ? '' : String(n);
    }

    /**
     * Fetch the item counts and paint them into the cards already on screen.
     *
     * Separate from render() because the count is the one thing on this
     * screen that cannot be read synchronously, and making the whole render
     * async would mean the settle loop, the notifier and onShown all had to
     * await something before the screen appeared.
     *
     * The in-flight guard is not an optimisation: _settleRender() calls
     * render() up to forty times during startup, and without it a launch
     * would fire forty identical queries at a database that is already busy
     * loading the library.
     */
    async _loadCounts() {
      if (this._countsPending) {
        return;
      }
      this._countsPending = true;
      try {
        this._counts = await Zotero.Projects.itemCounts(undefined,
        { includeSubcollections: Zotero.Projects.includeSubprojects() });
        this._countsLoaded = true;
      }
      catch (e) {
        Zotero.logError(e);
        return;
      } finally
      {
        this._countsPending = false;
      }
      if (this._destroyed || !this.isConnected) {
        return;
      }
      // Paint in place rather than re-rendering: render() is what asked
      // for these, so calling it back would be a loop
      for (let el of this.querySelectorAll('.af-home-project-count')) {
        el.textContent = this._countText(Number(el.dataset.collectionId));
      }
      this._paintPaperCount();
    }

    /**
     * The "新建" row: icon + short word, the longer description as a
     * tooltip. Static, so it is there before any project is picked; with
     * none picked it is dimmed (af-home-caps-idle) and each button says
     * what is missing when clicked.
     */
    _renderCreate() {
      let html = 'http://www.w3.org/1999/xhtml';
      let buttons = [];
      let group = null;
      for (let entry of AhafrogHome.CREATE) {
        if (entry.when && !entry.when()) {
          continue;
        }
        // A hairline between groups, so a row of ten pills reads as
        // three kinds of thing rather than ten
        if (group && entry.group != group) {
          let sep = document.createElementNS(html, 'span');
          sep.className = 'af-hub-create-sep';
          sep.setAttribute('role', 'separator');
          sep.setAttribute('aria-orientation', 'vertical');
          buttons.push(sep);
        }
        group = entry.group;
        buttons.push(this._createButton({
          id: entry.id,
          hue: entry.hue,
          icon: entry.icon,
          l10n: entry.l10n || `home-create-${entry.id}`,
          tip: `home-create-${entry.id}-tip`,
          run: () => this[entry.run]()
        }));
      }
      // The rest, in a small menu behind the last button
      let wrap = document.createElementNS(html, 'div');
      wrap.className = 'af-hub-create-more-wrap';
      let more = this._createButton({
        id: 'more', hue: null, icon: 'more', l10n: 'home-create-more',
        tip: 'home-create-more-tip'
      });
      more.setAttribute('aria-haspopup', 'menu');
      more.setAttribute('aria-expanded', 'false');
      let menu = document.createElementNS(html, 'div');
      menu.className = 'af-hub-menu af-hub-create-menu';
      menu.setAttribute('role', 'menu');
      menu.hidden = true;
      for (let entry of AhafrogHome.CREATE_MORE) {
        let item = document.createElementNS(html, 'button');
        item.type = 'button';
        item.setAttribute('role', 'menuitem');
        item.dataset.create = entry.id;
        item.append(this._icon(entry.icon));
        let label = document.createElementNS(html, 'span');
        label.setAttribute('data-l10n-id', `home-create-${entry.id}`);
        item.append(label);
        item.addEventListener('click', () => {
          this._closeMenus();
          this._guard(() => this[entry.run]());
        });
        menu.append(item);
      }
      wrap.append(more, menu);
      this._bindMenu(more, menu);
      buttons.push(wrap);
      this._caps.replaceChildren(...buttons);
    }

    _createButton({ id, hue, icon, l10n, tip, run }) {
      let html = 'http://www.w3.org/1999/xhtml';
      let btn = document.createElementNS(html, 'button');
      btn.type = 'button';
      btn.className = 'af-hub-create-btn';
      btn.dataset.create = id;
      if (hue) {
        btn.dataset.hue = hue;
      }
      let badge = document.createElementNS(html, 'span');
      badge.className = 'af-hub-create-icon';
      badge.append(this._icon(icon));
      // The word in its own span: Fluent replaces the content of the
      // element it localizes, and the icon must survive that
      let label = document.createElementNS(html, 'span');
      label.className = 'af-hub-create-label';
      label.setAttribute('data-l10n-id', l10n);
      btn.append(badge, label);
      if (tip) {
        this._tooltip(btn, tip);
      }
      if (run) {
        // One click: a button that needs a double click is a click
        // that silently does nothing
        btn.addEventListener('click', () => this._guard(run));
      }
      return btn;
    }

    /**
     * A shelf that can make something but has no entry in CREATE -- one
     * added by another feature -- still gets a button, after the fixed ones.
     */
    _renderCreateExtras(shelves) {
      for (let old of this._caps.querySelectorAll('.af-hub-create-extra')) {
        old.remove();
      }
      let known = new Set(AhafrogHome.CREATE.map((e) => e.shelf).filter(Boolean));
      known.add('subprojects');
      let anchor = this._caps.querySelector('.af-hub-create-more-wrap');
      for (let shelf of shelves) {
        if (known.has(shelf.id) || !shelf.create) {
          continue;
        }
        let btn = this._createButton({
          id: shelf.id,
          hue: shelf.hue,
          icon: shelf.icon,
          l10n: `home-shelf-${shelf.id}-new`,
          run: shelf.create
        });
        btn.classList.add('af-hub-create-extra');
        this._caps.insertBefore(btn, anchor);
      }
    }

    /**
     * A tooltip from Fluent, set on the element itself. Not through
     * data-l10n-id: that would also replace the element's content.
     */
    _tooltip(el, l10nID) {
      document.l10n.formatValue(l10nID).then((text) => {
        if (text) {
          el.setAttribute('title', text);
          if (!el.textContent.trim()) {
            el.setAttribute('aria-label', text);
          }
        }
      }).catch((e) => Zotero.logError(e));
    }

    /**
     * A small popup menu: toggled by its button, closed by a click
     * anywhere else or Escape.
     */
    _bindMenu(button, menu) {
      button.addEventListener('click', (ev) => {
        ev.stopPropagation();
        let open = menu.hidden;
        this._closeMenus();
        menu.hidden = !open;
        button.setAttribute('aria-expanded', String(open));
        if (open) {
          // Opens towards the room there is: the "more" button can
          // sit at the right end of a wrapped row
          menu.classList.remove('af-hub-menu-flip');
          let bounds = (this._detail || this).getBoundingClientRect();
          if (menu.getBoundingClientRect().right > bounds.right) {
            menu.classList.add('af-hub-menu-flip');
          }
          menu.querySelector('button:not([hidden])')?.focus();
        }
      });
      menu.addEventListener('click', (ev) => {
        // Clicks inside stay inside; choosing an item closes it
        ev.stopPropagation();
        if (ev.target.closest('button')) {
          this._closeMenus();
        }
      });
      menu.addEventListener('keydown', (ev) => {
        if (ev.key == 'Escape') {
          this._closeMenus();
          button.focus();
          return;
        }
        // Up and down walk the items, as in any menu
        if (ev.key == 'ArrowDown' || ev.key == 'ArrowUp') {
          let items = [...menu.querySelectorAll('button:not([hidden])')];
          let i = items.indexOf(ev.target);
          let next = items[(i + (ev.key == 'ArrowDown' ? 1 : -1) + items.length) % items.length];
          if (next) {
            ev.preventDefault();
            next.focus();
          }
        }
      });
      if (!this._menuCloser) {
        this._menuCloser = () => this._closeMenus();
        this.addEventListener('click', this._menuCloser);
      }
    }

    _closeMenus() {
      for (let menu of this.querySelectorAll('.af-hub-menu')) {
        menu.hidden = true;
      }
      for (let b of this.querySelectorAll('[aria-haspopup="menu"]')) {
        b.setAttribute('aria-expanded', 'false');
      }
    }

    /**
     * _guard() for synchronous redraws: show the failure rather than
     * leaving half a tree.
     */
    _guardSync(fn) {
      try {
        fn();
      }
      catch (e) {
        Zotero.logError(e);
        this._sayRaw(String(e.message || e));
      }
    }

    async _chooseRoot() {
      let fp = new (this.ownerGlobal.FilePicker || FilePicker)();
      fp.init(
        this.ownerGlobal,
        await document.l10n.formatValue('home-setup-choose'),
        fp.modeGetFolder
      );
      if ((await fp.show()) !== fp.returnOK) {
        return;
      }
      await Zotero.Projects.setRoot(fp.file);
      this.render();
    }

    /**
     * A project needs a collection, because a project *is* a collection --
     * so this makes one and attaches a folder rather than inventing a
     * parallel object the library would not know about.
     */
    async _newProject() {
      if (!Zotero.Projects.getRoot()) {
        await this._chooseRoot();
        if (!Zotero.Projects.getRoot()) {
          return;
        }
      }
      let name = await Zotero.AF.Dialog.prompt(this.ownerGlobal, {
        title: await document.l10n.formatValue('home-new-project'),
        message: await document.l10n.formatValue('home-new-project-prompt'),
        value: await document.l10n.formatValue('home-new-project-default')
      });
      if (!name) {
        return;
      }
      let collection = new Zotero.Collection();
      collection.libraryID = Zotero.Libraries.userLibraryID;
      collection.name = name;
      await collection.saveTx();
      await Zotero.Projects.ensure(collection);
      // You made it to work in it -- having to click it again to make it
      // current would be a step that exists only because the code has two
      // concepts where the user has one
      Zotero.Projects.setCurrent(collection);
      this.render();
      this._cheer('aha', 'af-frog-project-made', { name: collection.name });
    }

    /**
     * The frog's note for a moment worth a feeling (Zotero.AF.Mascot).
     * Never in the way: a missing mascot or string just means no note.
     */
    async _cheer(mood, l10nID, args) {
      try {
        let message = await document.l10n.formatValue(l10nID, args);
        Zotero.AF.Mascot?.toast(this.ownerGlobal, { mood, message });
      }
      catch (e) {
        Zotero.logError(e);
      }
    }

    /**
     * Make a project current and show it in the library.
     *
     * Both, not either: the capability cards act on the current project, and
     * the library sidebar is how you look at its references -- leaving those
     * two disagreeing is what made the surfaces feel unrelated.
     */
    async _openProject(project) {
      Zotero.Projects.setCurrent(project.collection);
      this.render();
      await this._showInLibrary(project.collection);
    }

    /**
     * Point the library at one project and only then go there.
     *
     * selectCollection is async. Switching tabs without awaiting it landed
     * the user on the library *before* the selection took, so they arrived
     * looking at whatever was showing last -- another project's references,
     * or the whole library. That is the "it mixes up other places'
     * literature" bug, and it is a missing await, not a scoping model.
     */
    async _showInLibrary(collection) {
      await ZoteroPane.collectionsView.selectCollection(collection.id);
      Zotero_Tabs.select('zotero-pane');
    }

    /**
     * The project a capability acts on, or null with the reason shown.
     *
     * Every action goes through this. Previously they each reached for
     * ZoteroPane.getSelectedCollection() and did nothing when it was empty,
     * so a click on a card produced no window, no error, and no clue.
     */
    async _openPaperAgents() {
      let collection = await this._requireProject();
      if (collection) {
        await Zotero.Projects.runAction('paper-agents', collection, this.ownerGlobal);
      }
    }

    async _openBrowser() {
      let collection = await this._requireProject();
      if (collection) {
        await Zotero.Projects.runAction('browser', collection, this.ownerGlobal);
      }
    }

    async _findPapers() {
      let collection = await this._requireProject();
      if (!collection) {
        return;
      }
      let result = await Zotero.Projects.runAction('find-papers', collection, this.ownerGlobal);
      if (result) {
        this._counts = new Map();
        this._countsLoaded = false;
        this.render();
      }
    }

    async _requireProject() {
      if (this.embedded) {
        // The page is about one collection; acting on another (the
        // Home tab's current project) would surprise
        if (!this._override) {
          await this._say('home-need-project');
        }
        return this._override || null;
      }
      // contextFor, not getCurrent: if the user has a collection selected
      // but has not made it a project yet, acting on it is what they
      // meant. Refusing on a technicality is how the six actions felt
      // broken.
      let collection = Zotero.Projects.contextFor(this.ownerGlobal);
      if (!collection) {
        await this._say('home-need-project');
        return null;
      }
      return collection;
    }

    async _openLibrary() {
      if (this.embedded) {
        // Already in the library: back to its paper list
        this.ownerGlobal.ZoteroPane.toggleProjectPage(false);
        return;
      }
      let collection = await this._requireProject();
      if (!collection) {
        return;
      }
      await this._showInLibrary(collection);
    }

    /**
     * A new note that belongs to the project, not to whatever the sidebar
     * happened to be showing.
     */
    async _openNotes(collection) {
      collection = collection || (await this._requireProject());
      if (!collection) {
        return;
      }
      let note = new Zotero.Item('note');
      note.libraryID = collection.libraryID;
      note.setNote('');
      note.addToCollection(collection.id);
      await note.saveTx();
      // Register it in the project folder straight away, so notes/ is not
      // an empty promise until the user happens to export something. The
      // note is authoritative; the file is its Markdown copy, kept up to
      // date by ProjectNotes as the note is edited.
      try {
        if (Zotero.Projects.isProject(collection)) {
          await Zotero.ProjectNotes.register(collection, note);
        }
      }
      catch (e) {
        Zotero.logError(e);
      }
      await Zotero.Notes.open(note.id);
    }

    /**
     * A new canvas in the project's canvas/ folder.
     *
     * New every time: a project holds as many canvases as the user wants,
     * and the existing ones are on the canvas shelf, one click away.
     */
    async _openCanvas(collection) {
      collection = collection || (await this._requireProject());
      if (!collection) {
        return;
      }
      let title = await document.l10n.formatValue('home-new-canvas-default');
      let file = await Zotero.Canvas.Files.create(collection, title);
      await this._openCanvasFile(collection, file);
      this._renderDetail();
    }

    async _newOffice(collection, kind) {
      let title = await document.l10n.formatValue(`office-new-${kind}-default`);
      await Zotero.Office.create(collection, kind, title, this.ownerGlobal);
      this._renderDetail();
    }

    // The "新建" row's entries. Each asks for the project itself, so a
    // click with none picked says so instead of doing nothing.

    async _newDoc(collection) {
      collection = collection || (await this._requireProject());
      if (collection) {
        await this._newOffice(collection, 'doc');
      }
    }

    async _newSheet(collection) {
      collection = collection || (await this._requireProject());
      if (collection) {
        await this._newOffice(collection, 'sheet');
      }
    }

    async _newSlides(collection) {
      collection = collection || (await this._requireProject());
      if (collection) {
        await this._newOffice(collection, 'slides');
      }
    }

    async _importOffice(collection) {
      collection = collection || (await this._requireProject());
      if (collection) {
        await Zotero.Office.pickAndImport(collection, this.ownerGlobal);
        this._renderDetail();
      }
    }

    async _newDraw(collection) {
      collection = collection || (await this._requireProject());
      if (!collection) {
        return;
      }
      let title = await document.l10n.formatValue('draw-new-default');
      await Zotero.Draw.create(collection, title, this.ownerGlobal);
      this._renderDetail();
    }

    async _newLatex(collection) {
      collection = collection || (await this._requireProject());
      if (collection) {
        await Zotero.Projects.ensure(collection);
        await Zotero.LaTeX.openGallery(collection, this.ownerGlobal);
      }
    }

    async _openCanvasFile(collection, file) {
      await Zotero.Canvas.open({
        file,
        collection,
        window: this.ownerGlobal
      });
    }

    async _openStudio(collection) {
      collection = collection || (await this._requireProject());
      if (!collection) {
        return;
      }
      if (!Zotero.Studio.Daemon.isAvailable()) {
        await this._say('home-studio-unavailable');
        return;
      }
      // Pass the project through. This line used to drop it: the card had
      // just refused to open without one, and then opened a workspace that
      // did not know which one it was.
      await Zotero.Studio.Tab.open({
        window: this.ownerGlobal,
        collection
      });
    }

    /**
     * A report is a synthesis run over the whole project: read every paper,
     * write one cited document. Uses the collection-scope transformations
     * the notebook already exposes rather than inventing a second mechanism.
     */
    async _openReports(collection, templateName) {
      collection = collection || (await this._requireProject());
      if (!collection) {
        return;
      }
      // One at a time: a second click while the first is still reading
      // every paper would pay for the same report twice
      if (this._reportRunning) {
        await this._say('home-report-busy');
        return;
      }
      let options = Zotero.AI.Transformations.getAll(collection.libraryID).
      filter((t) => t.scope === 'collection');
      if (!options.length) {
        await this._say('home-no-report-templates');
        return;
      }
      // Which report, when there is more than one kind: a review and a
      // list of gaps are different documents, and silently writing the
      // first one is choosing for the user
      let template = options.find((t) => t.name == templateName);
      if (!template) {
        if (options.length > 1) {
          this._reportMenu(collection, options);
          return;
        }
        template = options[0];
      }
      // The same papers the page counts: with or without the
      // subprojects', as the project menu says
      let includeSubcollections = Zotero.Projects.includeSubprojects();
      let itemIDs;
      if (includeSubcollections) {
        itemIDs = await Zotero.AI.Notebook.getScopeItemIDs(collection.id);
      } else
      {
        await collection.loadDataType('childItems');
        itemIDs = collection.getChildItems(false).
        filter((i) => i.isRegularItem()).map((i) => i.id);
      }
      if (!itemIDs.length) {
        await this._say('home-report-empty');
        return;
      }
      this._reportRunning = true;
      this._sayRaw(await document.l10n.formatValue('home-report-running', { count: itemIDs.length }));
      try {
        let note = await Zotero.AI.Transformations.runOverCollection(
          collection.id, template.name, { includeSubcollections }
        );
        // Mirror it into the project's reports/ folder. The note stays
        // authoritative -- this is the copy you can open, mail, or
        // commit without the app running, which is the whole point of
        // the project folder.
        let path = null;
        let title = Zotero.AI.Transformations.displayTitle?.(template) || template.title || template.name;
        try {
          path = await Zotero.Projects.writeArtifact(
            collection, 'reports',
            `${collection.name} - ${title}.html`,
            this._reportDocument(`${title} — ${collection.name}`, note.getNote())
          );
        }
        catch (e) {
          // A failed mirror must not look like a failed report: the
          // deliverable exists either way
          Zotero.logError(e);
        }
        if (path) {
          this._sayRaw(await document.l10n.formatValue('home-report-saved',
          { file: PathUtils.filename(path) }));
        } else
        {
          await this._say(null);
        }
        // The document is the deliverable, so land the user on it
        await Zotero.Notes.open(note.id);
      }
      catch (e) {
        Zotero.logError(e);
        this._sayRaw(String(e.message || e));
      } finally
      {
        this._reportRunning = false;
      }
    }

    /**
     * The kinds of report, as a small menu under the "更多" button.
     */
    _reportMenu(collection, options) {
      let popup = document.createXULElement('menupopup');
      for (let t of options) {
        let menuitem = document.createXULElement('menuitem');
        menuitem.setAttribute('label',
        Zotero.AI.Transformations.displayTitle?.(t) || t.title || t.name);
        menuitem.dataset.template = t.name;
        menuitem.addEventListener('command',
        () => this._guard(() => this._openReports(collection, t.name)));
        popup.append(menuitem);
      }
      popup.addEventListener('popuphidden', () => popup.remove(), { once: true });
      this.append(popup);
      let anchor = this._caps.querySelector('[data-create="more"]');
      popup.openPopup(anchor, 'after_start');
      return popup;
    }

    /**
     * The note as a page that opens anywhere: a full document with its
     * encoding declared, so a browser or Word does not guess at the
     * Chinese and show mojibake.
     */
    _reportDocument(title, noteHTML) {
      let esc = Zotero.Utilities.htmlSpecialChars;
      return '<!DOCTYPE html>\n<html><head><meta charset="utf-8">' +
      `<title>${esc(title)}</title>` +
      '<style>body{max-width:46em;margin:2em auto;padding:0 1em;' +
      'font:16px/1.7 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif}' +
      'a.ai-citation{text-decoration:none}</style>' +
      `</head><body>${noteHTML}</body></html>\n`;
    }

    /**
     * Move the current project's papers into its folder.
     *
     * Confirmed first, because it moves files on disk and there is no undo:
     * the items keep their keys and annotations, but the bytes leave
     * Zotero's storage for good.
     */
    async _adoptPapers() {
      let collection = await this._requireProject();
      if (!collection) {
        return;
      }
      let ok = await Zotero.AF.Dialog.confirm(this.ownerGlobal, {
        title: await document.l10n.formatValue('home-adopt-papers'),
        message: await document.l10n.formatValue('home-adopt-confirm',
        { project: collection.name })
      });
      if (!ok) {
        return;
      }
      this._adopt.disabled = true;
      try {
        let result = await Zotero.Projects.adoptAll(collection, {
          onProgress: ({ done, total }) => {
            document.l10n.formatValue('home-adopt-progress',
            { done, total }).then((t) => this._sayRaw(t));
          }
        });
        this._sayRaw(await document.l10n.formatValue('home-adopt-done', {
          moved: result.moved,
          skipped: result.skipped,
          failed: result.failed.length
        }));
      } finally
      {
        this._adopt.disabled = false;
      }
    }

    async _openCoding(collection) {
      collection = collection || (await this._requireProject());
      if (!collection) {
        return;
      }
      await Zotero.AI.Notebook.openCoding(collection.id,
      { win: this.ownerGlobal });
    }

    async _say(l10nID) {
      this._sayRaw(l10nID ? await document.l10n.formatValue(l10nID) : '');
    }

    _sayRaw(text) {
      this._status.textContent = text || '';
      this._status.hidden = !text;
    }
  }

  customElements.define("ahafrog-home", AhafrogHome);
}
