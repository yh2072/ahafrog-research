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
 * The library as an MCP server, so a coding agent can read the research.
 *
 * Model Context Protocol, Streamable HTTP transport (spec 2025-06-18),
 * served at /mcp by the app's own local HTTP server: JSON-RPC 2.0 over POST,
 * one JSON reply per request, no server-initiated stream (GET answers 405,
 * which the spec allows). Stateless -- there is no session to keep, since
 * every tool only reads.
 *
 * Read-only on purpose. Search, metadata, full text, figures, annotations,
 * notes and the project tree; nothing that writes. An agent that can change
 * the library is a later, separate decision.
 *
 * Who may call it:
 *  - the server only listens on 127.0.0.1 and already refuses a Host header
 *    that is not local (DNS rebinding);
 *  - every request must carry this profile's token
 *    (`Authorization: Bearer <token>`), which lives in a pref of the profile
 *    and is written into the project's .mcp.json for Claude Code;
 *  - any request with an Origin header is refused outright: a web page can
 *    reach localhost, an agent CLI never sends Origin.
 *
 * @namespace
 */
/* eslint-disable camelcase -- MCP tool names and arguments are snake_case on the wire */
Zotero.LibraryMCP = new function () {
  const TOKEN_PREF = 'ahafrog.mcp.token';
  const PATH = '/mcp';
  const SERVER_NAME = 'ahafrog-library';
  this.PATH = PATH;
  this.SERVER_NAME = SERVER_NAME;
  // Newest first: the one we answer with when the client asks for one we
  // do not know
  this.PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

  const SEARCH_LIMIT = 20;
  const SEARCH_MAX = 100;
  const TEXT_DEFAULT = 20000;
  const TEXT_MAX = 100000;

  // -- Token --------------------------------------------------------------

  /**
   * This profile's token, made on first use.
   *
   * @return {String}
   */
  this.getToken = function () {
    let token = Zotero.Prefs.get(TOKEN_PREF);
    if (token && /^[0-9a-f]{32,}$/.test(token)) {
      return token;
    }
    let bytes = Cc['@mozilla.org/security/random-generator;1'].
    getService(Ci.nsIRandomGenerator).
    generateRandomBytes(24);
    token = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
    Zotero.Prefs.set(TOKEN_PREF, token);
    return token;
  };

  /**
   * A fresh token; every .mcp.json written before stops working.
   *
   * @return {String}
   */
  this.resetToken = function () {
    Zotero.Prefs.clear(TOKEN_PREF);
    return this.getToken();
  };

  this.endpointURL = function () {
    return `http://127.0.0.1:${Zotero.Server.port}${PATH}`;
  };

  /**
   * The entry an MCP client config needs, in Claude Code's .mcp.json shape.
   *
   * @return {Object} { type, url, headers }
   */
  this.clientConfig = function () {
    return {
      type: 'http',
      url: this.endpointURL(),
      headers: { Authorization: 'Bearer ' + this.getToken() }
    };
  };

  // -- Tools --------------------------------------------------------------

  let keyProp = {
    type: 'string',
    description: 'Item key (8 characters, from search_library or list_projects)'
  };

  this.TOOLS = [
  {
    name: 'list_projects',
    title: 'List projects',
    description: 'The research projects in the library (collections with a project ' +
    'folder), with their subprojects, folders on disk and item counts. Use the ' +
    'returned collection keys to scope search_library and get_notes.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'search_library',
    title: 'Search the library',
    description: 'Find papers and other items. Matches title, creators and year by ' +
    'default; mode "fields" also searches every field (abstract, tags, notes), ' +
    'mode "everything" also searches indexed full text. With only a collection ' +
    'key and no query, lists that collection (including subcollections).',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Words to search for' },
        collection: {
          type: 'string',
          description: 'Collection/project key to search within (subcollections included)'
        },
        mode: {
          type: 'string',
          enum: ['titleCreatorYear', 'fields', 'everything'],
          description: 'How widely to match (default titleCreatorYear)'
        },
        limit: { type: 'integer', minimum: 1, maximum: SEARCH_MAX, description: 'Default 20' }
      }
    }
  },
  {
    name: 'get_item',
    title: 'Get item metadata',
    description: 'Full metadata for one item: type, title, creators, date, DOI, venue, ' +
    'abstract, tags, collections, attachments, and how many notes and ' +
    'annotations it has.',
    inputSchema: { type: 'object', properties: { key: keyProp }, required: ['key'] }
  },
  {
    name: 'get_fulltext',
    title: 'Get full text',
    description: 'The extracted text of a paper (its best PDF/EPUB/snapshot attachment, ' +
    'or the attachment itself). Long texts come in pages: pass offset to read on.',
    inputSchema: {
      type: 'object',
      properties: {
        key: keyProp,
        offset: { type: 'integer', minimum: 0, description: 'Character offset (default 0)' },
        max_chars: {
          type: 'integer',
          minimum: 1000,
          maximum: TEXT_MAX,
          description: `Characters to return (default ${TEXT_DEFAULT})`
        }
      },
      required: ['key']
    }
  },
  {
    name: 'list_figures',
    title: 'List main figures',
    description: 'The main figures AhaFrog has extracted from a paper\'s PDF (figure ' +
    'number, page, detector confidence). Empty when figures have not been ' +
    'extracted yet. Fetch the image with get_figure.',
    inputSchema: { type: 'object', properties: { key: keyProp }, required: ['key'] }
  },
  {
    name: 'get_figure',
    title: 'Get a figure image',
    description: 'One extracted figure as a PNG image.',
    inputSchema: {
      type: 'object',
      properties: {
        key: keyProp,
        figure_id: { type: 'string', description: 'id from list_figures' }
      },
      required: ['key', 'figure_id']
    }
  },
  {
    name: 'get_annotations',
    title: 'Get annotations',
    description: 'Highlights, underlines, notes and image annotations the researcher ' +
    'made in a paper\'s attachments, with page labels and comments.',
    inputSchema: { type: 'object', properties: { key: keyProp }, required: ['key'] }
  },
  {
    name: 'get_notes',
    title: 'Get notes',
    description: 'Notes as plain text: the child notes of an item (key), or the ' +
    'standalone notes in a collection/project (collection).',
    inputSchema: {
      type: 'object',
      properties: {
        key: keyProp,
        collection: { type: 'string', description: 'Collection/project key' }
      }
    }
  }];

  for (let tool of this.TOOLS) {
    tool.annotations = { readOnlyHint: true, openWorldHint: false };
  }

  class ToolError extends Error {}

  async function _itemByKey(key) {
    key = String(key || '').trim();
    if (!key) {
      throw new ToolError('key is required');
    }
    let libraries = [Zotero.Libraries.userLibraryID,
    ...Zotero.Libraries.getAll().map((l) => l.libraryID).
    filter((id) => id != Zotero.Libraries.userLibraryID)];
    for (let libraryID of libraries) {
      let item = await Zotero.Items.getByLibraryAndKeyAsync(libraryID, key);
      if (item && !item.deleted) {
        await Zotero.Items.loadDataTypes([item]);
        return item;
      }
    }
    throw new ToolError(`No item with key ${key}`);
  }

  function _collectionByKey(key) {
    key = String(key || '').trim();
    for (let library of Zotero.Libraries.getAll()) {
      let collection = Zotero.Collections.getByLibraryAndKey(library.libraryID, key);
      if (collection && !collection.deleted) {
        return collection;
      }
    }
    throw new ToolError(`No collection with key ${key}`);
  }

  function _creators(item) {
    return item.getCreators().map((c) => {
      let name = c.name || [c.firstName, c.lastName].filter(Boolean).join(' ');
      return { name, type: Zotero.CreatorTypes.getName(c.creatorTypeID) };
    });
  }

  function _year(item) {
    let date = item.getField('date', true, true) || '';
    return String(date).slice(0, 4).replace(/^0000$/, '') || null;
  }

  const VENUE_FIELDS = [
  'publicationTitle',
  'proceedingsTitle',
  'bookTitle',
  'publisher',
  'university',
  'repository'];


  function _summary(item) {
    // getField() answers '' for a field the item type does not have
    let venue = VENUE_FIELDS.map((field) => item.getField(field)).find(Boolean) || '';
    let doi = item.getField('DOI');
    return {
      key: item.key,
      itemType: Zotero.ItemTypes.getName(item.itemTypeID),
      title: item.getDisplayTitle(),
      creators: _creators(item).map((c) => c.name),
      year: _year(item),
      venue: venue || null,
      doi: doi || null,
      libraryID: item.libraryID
    };
  }

  async function _bestAttachment(item) {
    if (item.isAttachment()) {
      return item;
    }
    if (!item.isRegularItem()) {
      return null;
    }
    return item.getBestAttachment();
  }

  function _noteText(note) {
    let html = note.getNote() || '';
    let text = Zotero.Utilities.unescapeHTML(html.
    replace(/<\/(p|h[1-6]|li|div|blockquote|pre|tr)>/gi, '$&\n').
    replace(/<br\s*\/?>/gi, '\n'));
    return text.replace(/\n{3,}/g, '\n\n').trim();
  }

  /**
   * What a Coding workspace already wrote for this paper, when the library's
   * own index has nothing: `<project>/.ahafrog/papers/<key>.txt`.
   */
  async function _workspaceText(item) {
    let top = item.parentItem || item;
    for (let collectionID of top.getCollections()) {
      let collection = Zotero.Collections.get(collectionID);
      let project = collection && Zotero.Projects?.projectFor(collection);
      let folder = project && Zotero.Projects.folderFor(collection);
      if (!folder) {
        continue;
      }
      let path = await Zotero.Projects.paperTextPath(folder, top.key);
      if (path) {
        return IOUtils.readUTF8(path);
      }
    }
    return '';
  }

  let _tools = {
    async list_projects() {
      let counts = Zotero.Projects ? await Zotero.Projects.itemCounts() : new Map();
      let node = (n) => ({
        key: n.collection.key,
        name: n.collection.name,
        folder: n.folder,
        items: counts.get(n.collection.id) || 0,
        subprojects: n.children.map(node)
      });
      let projects = Zotero.Projects ? Zotero.Projects.tree().map(node) : [];
      let current = Zotero.Projects?.getCurrent();
      return { current: current ? current.key : null, projects };
    },

    async search_library({ query = '', collection, mode = 'titleCreatorYear', limit = SEARCH_LIMIT } = {}) {
      query = String(query || '').trim();
      if (!query && !collection) {
        throw new ToolError('Give a query, a collection, or both');
      }
      if (!['titleCreatorYear', 'fields', 'everything'].includes(mode)) {
        throw new ToolError('mode must be titleCreatorYear, fields or everything');
      }
      limit = Math.max(1, Math.min(SEARCH_MAX, parseInt(limit) || SEARCH_LIMIT));
      let scope = collection ? _collectionByKey(collection) : null;
      let search = new Zotero.Search();
      search.libraryID = scope ? scope.libraryID : Zotero.Libraries.userLibraryID;
      if (scope) {
        search.addCondition('collection', 'is', scope.key);
        search.addCondition('recursive', 'true');
      }
      if (query) {
        search.addCondition('quicksearch-' + mode, 'contains', query);
      }
      let ids = await search.search();
      let items = (await Zotero.Items.getAsync(ids)).filter(Boolean);
      // A hit inside a note or a PDF's text is a hit for its paper
      let tops = new Map();
      for (let item of items) {
        let top = item.parentItemID ? Zotero.Items.get(item.parentItemID) : item;
        if (top && !top.deleted && (top.isRegularItem() || top.isAttachment()) &&
        !tops.has(top.id)) {
          tops.set(top.id, top);
        }
      }
      let found = [...tops.values()];
      await Zotero.Items.loadDataTypes(found);
      found.sort((a, b) => (b.dateModified || '').localeCompare(a.dateModified || ''));
      return {
        total: found.length,
        items: found.slice(0, limit).map(_summary)
      };
    },

    async get_item({ key } = {}) {
      let item = await _itemByKey(key);
      let out = _summary(item);
      let fields = {};
      for (let fieldID of item.getUsedFields()) {
        let name = Zotero.ItemFields.getName(fieldID);
        fields[name] = item.getField(name);
      }
      out.fields = fields;
      out.creators = _creators(item);
      out.abstract = fields.abstractNote || null;
      out.tags = item.getTags().map((t) => t.tag);
      out.collections = item.getCollections().
      map((id) => Zotero.Collections.get(id)).
      filter(Boolean).
      map((c) => ({ key: c.key, name: c.name }));
      out.dateAdded = item.dateAdded;
      if (item.isRegularItem()) {
        let attachments = (await Zotero.Items.getAsync(item.getAttachments())).filter(Boolean);
        out.attachments = attachments.map((a) => ({
          key: a.key,
          title: a.getField('title'),
          contentType: a.attachmentContentType || null,
          linkMode: a.attachmentLinkMode
        }));
        out.notes = item.numNotes(false, true);
        out.annotations = attachments.
        filter((a) => a.isFileAttachment()).
        reduce((n, a) => n + a.numAnnotations(), 0);
      }
      return out;
    },

    async get_fulltext({ key, offset = 0, max_chars: maxChars = TEXT_DEFAULT } = {}) {
      let item = await _itemByKey(key);
      let attachment = await _bestAttachment(item);
      let text = '';
      let source = null;
      if (attachment) {
        try {
          text = (await attachment.attachmentText) || '';
          source = 'library';
        }
        catch (e) {
          Zotero.debug('LibraryMCP: attachmentText failed: ' + e, 2);
        }
      }
      if (!text) {
        text = await _workspaceText(item);
        source = text ? 'workspace' : null;
      }
      if (!text) {
        if (attachment) {
          Zotero.AI?.Prepare?.enqueue?.(attachment.id);
        }
        return {
          key: item.key,
          available: false,
          message: attachment ?
          'No text has been extracted for this paper yet; it has been queued.' :
          'This item has no PDF, EPUB or snapshot attachment.'
        };
      }
      offset = Math.max(0, parseInt(offset) || 0);
      maxChars = Math.max(1000, Math.min(TEXT_MAX, parseInt(maxChars) || TEXT_DEFAULT));
      let slice = text.slice(offset, offset + maxChars);
      let next = offset + slice.length;
      return {
        key: item.key,
        attachmentKey: attachment ? attachment.key : null,
        available: true,
        source,
        totalChars: text.length,
        offset,
        nextOffset: next < text.length ? next : null,
        text: slice
      };
    },

    async list_figures({ key } = {}) {
      let item = await _itemByKey(key);
      let attachment = await _bestAttachment(item);
      if (!attachment || !Zotero.AI?.MainFigures) {
        return { key: item.key, figures: [] };
      }
      let entries = await Zotero.AI.MainFigures.rankedManifestFigures(attachment, 50);
      return {
        key: item.key,
        attachmentKey: attachment.key,
        figures: entries.map((e) => ({
          id: e.id,
          number: e.number || null,
          page: e.page ?? null,
          confidence: e.conf ?? null
        }))
      };
    },

    async get_figure({ key, figure_id: figureID } = {}) {
      let item = await _itemByKey(key);
      let attachment = await _bestAttachment(item);
      if (!attachment || !Zotero.AI?.MainFigures) {
        throw new ToolError('This item has no extracted figures');
      }
      let entries = await Zotero.AI.MainFigures.rankedManifestFigures(attachment, 1000);
      let entry = entries.find((e) => String(e.id) == String(figureID));
      if (!entry) {
        throw new ToolError(`No figure ${figureID}; call list_figures first`);
      }
      let figure = await Zotero.AI.MainFigures.loadFigure(attachment, entry);
      if (!figure) {
        throw new ToolError('The figure image is missing on disk');
      }
      let [, data] = String(figure.dataURL).split(',');
      return {
        _content: [
        {
          type: 'text',
          text: `Figure ${figure.number || figure.id} of "${item.getDisplayTitle()}"` + (
          figure.page !== undefined ? `, page ${figure.page}` : '')
        },
        { type: 'image', data, mimeType: 'image/png' }]

      };
    },

    async get_annotations({ key } = {}) {
      let item = await _itemByKey(key);
      let attachments = item.isAttachment() ?
      [item] :
      (await Zotero.Items.getAsync(item.isRegularItem() ? item.getAttachments() : [])).
      filter(Boolean);
      let out = [];
      for (let attachment of attachments) {
        if (!attachment.isFileAttachment()) {
          continue;
        }
        let annotations = attachment.getAnnotations();
        await Zotero.Items.loadDataTypes(annotations);
        for (let a of annotations) {
          out.push({
            key: a.key,
            attachmentKey: attachment.key,
            type: a.annotationType,
            text: a.annotationText || null,
            comment: a.annotationComment || null,
            page: a.annotationPageLabel || null,
            color: a.annotationColor || null,
            tags: a.getTags().map((t) => t.tag)
          });
        }
      }
      return { key: item.key, annotations: out };
    },

    async get_notes({ key, collection } = {}) {
      let notes;
      let scope;
      if (key) {
        let item = await _itemByKey(key);
        if (item.isNote()) {
          notes = [item];
        } else
        {
          notes = (await Zotero.Items.getAsync(item.isRegularItem() ? item.getNotes() : [])).
          filter(Boolean);
        }
        scope = { key: item.key };
      } else
      if (collection) {
        let c = _collectionByKey(collection);
        let ids = await Zotero.DB.columnQueryAsync(
          "SELECT itemID FROM collectionItems JOIN itemNotes USING (itemID) " +
          "WHERE collectionID=? AND parentItemID IS NULL " +
          "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
          [c.id]
        );
        notes = (await Zotero.Items.getAsync(ids || [])).filter(Boolean);
        scope = { collection: c.key };
      } else
      {
        throw new ToolError('Give an item key or a collection key');
      }
      await Zotero.Items.loadDataTypes(notes);
      return {
        ...scope,
        notes: notes.map((n) => ({
          key: n.key,
          title: n.getNoteTitle(),
          dateModified: n.dateModified,
          text: _noteText(n)
        }))
      };
    }
  };

  // -- JSON-RPC -----------------------------------------------------------

  const PARSE_ERROR = -32700;
  const INVALID_REQUEST = -32600;
  const METHOD_NOT_FOUND = -32601;
  const INVALID_PARAMS = -32602;
  const INTERNAL_ERROR = -32603;

  function _error(id, code, message) {
    return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
  }

  function _result(id, result) {
    return { jsonrpc: '2.0', id, result };
  }

  this.instructions = function () {
    return 'Read-only access to the researcher\'s AhaFrog-Research library. ' +
    'Start with list_projects (the projects and their keys) or search_library. ' +
    'For a paper, get_item gives metadata, get_fulltext its text, list_figures/' +
    'get_figure its main figures, get_annotations what the researcher highlighted, ' +
    'get_notes their notes. Cite papers by title and year.';
  };

  /**
   * Run one tool.
   *
   * @return {Promise<Object>} an MCP CallToolResult
   */
  this.callTool = async function (name, args = {}) {
    let fn = Object.hasOwn(_tools, name) ? _tools[name] : null;
    if (!fn) {
      let e = new Error(`Unknown tool: ${name}`);
      e.rpcCode = INVALID_PARAMS;
      throw e;
    }
    try {
      let value = await fn(args && typeof args == 'object' ? args : {});
      if (value?._content) {
        return { content: value._content };
      }
      return {
        content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
        structuredContent: value
      };
    }
    catch (e) {
      if (!(e instanceof ToolError)) {
        Zotero.logError(e);
      }
      // A tool that failed is a result the agent should read, not a
      // protocol error: it may well try again with another key
      return {
        content: [{ type: 'text', text: String(e.message || e) }],
        isError: true
      };
    }
  };

  /**
   * Answer one JSON-RPC message.
   *
   * @param {Object} message
   * @return {Promise<Object|null>} the response, or null for a notification
   *     or a client's response (nothing to send back)
   */
  this.handleMessage = async function (message) {
    if (!message || typeof message != 'object' || Array.isArray(message) ||
    message.jsonrpc !== '2.0') {
      return _error(message?.id, INVALID_REQUEST, 'Not a JSON-RPC 2.0 message');
    }
    let { id, method, params } = message;
    let isNotification = id === undefined;
    if (typeof method != 'string') {
      // A response to something we sent; we never send requests
      return null;
    }
    if (isNotification) {
      // notifications/initialized, notifications/cancelled: nothing to do
      // for a server that keeps no state and answers synchronously
      return null;
    }
    try {
      switch (method) {
        case 'initialize':{
            let asked = params?.protocolVersion;
            let protocolVersion = this.PROTOCOL_VERSIONS.includes(asked) ?
            asked :
            this.PROTOCOL_VERSIONS[0];
            return _result(id, {
              protocolVersion,
              capabilities: { tools: { listChanged: false } },
              serverInfo: {
                name: SERVER_NAME,
                title: 'AhaFrog-Research library',
                version: Zotero.version
              },
              instructions: this.instructions()
            });
          }
        case 'ping':
          return _result(id, {});
        case 'tools/list':
          return _result(id, { tools: this.TOOLS });
        case 'tools/call':{
            if (!params || typeof params.name != 'string') {
              return _error(id, INVALID_PARAMS, 'params.name is required');
            }
            return _result(id, await this.callTool(params.name, params.arguments || {}));
          }
        // Asked for by some clients regardless of capabilities
        case 'resources/list':
          return _result(id, { resources: [] });
        case 'prompts/list':
          return _result(id, { prompts: [] });
        default:
          return _error(id, METHOD_NOT_FOUND, `Method not found: ${method}`);
      }
    }
    catch (e) {
      if (e.rpcCode) {
        return _error(id, e.rpcCode, e.message);
      }
      Zotero.logError(e);
      return _error(id, INTERNAL_ERROR, String(e.message || e));
    }
  };

  // -- HTTP ---------------------------------------------------------------

  /**
   * @param {Object} request - { method, headers, data } as the local server
   *     hands a single-argument endpoint
   * @return {Promise<Array>} [status, headers, body]
   */
  this.handleHTTP = async function ({ method, headers, data }) {
    let json = { 'Content-Type': 'application/json' };
    let fail = (status, code, message, extra = {}) => [
    status,
    { ...json, ...extra },
    JSON.stringify(_error(null, code, message))];

    // A browser page can reach 127.0.0.1; an agent never sends Origin
    if (headers.origin) {
      return fail(403, INVALID_REQUEST, 'Requests from web pages are not allowed');
    }
    let auth = String(headers.authorization || '');
    let given = auth.replace(/^Bearer\s+/i, '').trim() ||
    String(headers['x-ahafrog-token'] || '').trim();
    if (!given || given !== this.getToken()) {
      return fail(401, INVALID_REQUEST, 'Missing or wrong token',
      { 'WWW-Authenticate': 'Bearer realm="ahafrog-library"' });
    }
    if (method == 'GET') {
      // No server-to-client stream: everything is answered inline
      return [405, { Allow: 'POST' }, ''];
    }
    let version = headers['mcp-protocol-version'];
    if (version && !this.PROTOCOL_VERSIONS.includes(version)) {
      return fail(400, INVALID_REQUEST, `Unsupported MCP-Protocol-Version: ${version}`);
    }
    if (data === null || data === undefined || typeof data == 'string') {
      return fail(400, PARSE_ERROR, 'Expected a JSON body (Content-Type: application/json)');
    }
    let replies;
    if (Array.isArray(data)) {
      // Batches were dropped in 2025-06-18 but older clients send them
      replies = (await Promise.all(data.map((m) => this.handleMessage(m)))).filter(Boolean);
      if (!replies.length) {
        return [202, null, ''];
      }
      return [200, json, JSON.stringify(replies)];
    }
    let reply = await this.handleMessage(data);
    if (!reply) {
      return [202, null, ''];
    }
    return [200, json, JSON.stringify(reply)];
  };

  if (Zotero.Server) {
    // The local server's table predates these
    Object.assign(Zotero.Server.responseCodes, {
      202: 'Accepted',
      401: 'Unauthorized',
      405: 'Method Not Allowed'
    });
    let Endpoint = function () {};
    Endpoint.prototype = {
      supportedMethods: ['GET', 'POST'],
      supportedDataTypes: ['application/json'],
      // Let the request through to init(), which refuses any Origin
      // with a real answer (the default drops the connection instead)
      // and requires the token either way
      allowRequestsFromUnsafeWebContent: true,
      permitBookmarklet: false,
      init: async function (request) {
        return Zotero.LibraryMCP.handleHTTP(request);
      }
    };
    Zotero.Server.Endpoints[PATH] = Endpoint;
  }
}();
