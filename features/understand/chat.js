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
 * A conversation grounded in a set of Zotero items.
 *
 * One class serves the notebook, the reader's single-source chat, and anything
 * else that needs a grounded conversation: they differ only in what goes into
 * the scope, so the transport, the history trimming and the citation index are
 * shared rather than reimplemented per surface.
 *
 * A session holds the turns and the citation index; it does not hold the UI.
 * Rendering a citation is the caller's job, and it does it through
 * resolveCitation(), which is what keeps a hallucinated key from ever becoming a
 * link -- an ID the model invented isn't in the index, so it resolves to null
 * and renders as plain text.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.Chat = new function () {
  // Marks the note a conversation is stored in, in the same scheme insights
  // use, so a conversation is findable in the tag selector and cleared by
  // "Delete Automatic Tags"
  const CONVERSATION_TAG = 'AI/Conversation';

  // How much of the budget the context may take, leaving the rest for the
  // history and the answer. Context is rebuilt every turn and dwarfs the
  // history, so it's the side worth capping
  const CONTEXT_SHARE = 0.7;

  const MAX_OUTPUT_TOKENS = 4096;

  /**
   * @param {Object} options
   * @param {Integer} options.libraryID
   * @param {Integer[]} options.itemIDs - what the answer is grounded in
   * @param {String} [options.scopeName] - shown to the model for orientation
   * @param {Zotero.Item} [options.note] - where the conversation is persisted
   * @param {String} [options.scopeKind] - 'items' | 'collection' | 'library'
   * @param {Integer} [options.attachmentID] - one part of the single item
   *     that is read instead of the whole: a chapter cut from a book
   */
  this.Session = function ({ libraryID, itemIDs, scopeName, note, collectionID, scopeKind, attachmentID }) {
    this.libraryID = libraryID;
    this.itemIDs = itemIDs;
    this.attachmentID = attachmentID || null;
    this.scopeName = scopeName;
    this.note = note || null;
    // What the conversation is pinned to. Fixed when the session is created
    // and never followed to the selection: an answer already on screen has
    // to stay explainable by what the header says it is about
    this.scopeKind = scopeKind || (collectionID ? 'collection' : 'items');
    // Where a newly created conversation note is filed, so it travels with
    // what it is about rather than floating in the library root: a collection
    // for a notebook, the item itself for a single-source chat
    this.collectionID = collectionID || null;
    this.parentItemID = null;
    // What the user called this conversation, if they renamed it. Empty
    // means "named after its first question" -- see threadTitle
    this.title = '';

    // [{ role: 'user' | 'assistant', content, index? }]. The citation index
    // is kept per assistant turn: context is rebuilt each turn and the keys
    // in it can change, so a single shared index would let an old answer's
    // citation resolve against a newer turn's context
    this.messages = [];

    this._aborter = null;
  };

  this.Session.prototype = {
    get running() {
      return !!this._aborter;
    },

    /**
     * The part of the item the conversation is about, if it is about a
     * part, and the part is still there.
     *
     * @return {Zotero.Item|null}
     */
    get attachment() {
      let attachment = this.attachmentID && Zotero.Items.get(this.attachmentID);
      return attachment && !attachment.deleted && this.itemIDs?.includes(attachment.parentItemID) ?
      attachment :
      null;
    },

    // A whole library of full text fits no budget, so a library-scoped
    // session is answered from metadata, abstracts and notes only. The pane
    // says so, because otherwise a thin answer reads as a bug
    get includeFullText() {
      return this.scopeKind !== 'library';
    },

    /**
     * The name a conversation goes by in a list of conversations.
     *
     * Not scopeName: every conversation about one paper shares that, so it
     * cannot tell two of them apart. The first question can.
     *
     * @return {String} '' for a conversation with no question yet
     */
    get threadTitle() {
      return _threadTitle(this.title, this.messages);
    },

    /**
     * Ask a question and stream the answer.
     *
     * @param {String} question
     * @param {Object} [options]
     * @param {Function} [options.onToken]
     * @param {Function} [options.onContext] - called with the context report
     *     ({ tokens, truncated, sources }) before the request goes out, so the
     *     UI can say what the answer is about to be based on
     * @param {Function} [options.onStage] - called with a short label when the
     *     answer goes to look something up, so the half-written reply that
     *     asked for it leaves the screen instead of being read as the answer
     * @return {Promise<Object>} the assistant turn
     */
    async ask(question, { onToken, onContext, onStage, artifactIds } = {}) {
      if (this.running) {
        throw new Error("This conversation is already waiting on an answer");
      }
      this._aborter = new AbortController();
      // Scientific databases, asked while the library context is built.
      // The planner skips a question no database bears on, and a
      // database that fails only costs its records
      let pendingRecords = Zotero.AI.Connectors.
      consult(question, { signal: this._aborter.signal }).
      catch(() => []);

      try {
        let budget = Zotero.Prefs.get('ai.contextBudget') || 100000;
        let contextBudget = Math.floor(budget * CONTEXT_SHARE);
        let context;
        let pendingArtifacts = artifactIds ||
        this.pendingArtifactIds ||
        [];
        // A chapter is read whole, from its own file: retrieval indexes
        // the book's best attachment, which is the whole book
        let attachment = this.attachment;
        // Interactive budget first (see _interactiveContext); null means
        // the old whole-scope path below
        let interactive = attachment ?
        null :
        await _interactiveContext(
          this, question, pendingArtifacts, this._aborter.signal
        );
        let mode = attachment ?
        'stuff' :
        interactive ?
        interactive.mode :
        await Zotero.AI.Retrieval.decideMode(this.itemIDs, contextBudget);
        if (attachment) {
          context = await Zotero.AI.Context.build(
            Zotero.Items.get(this.itemIDs),
            { budget: contextBudget, artifactIds: pendingArtifacts, attachment }
          );
          context.mode = 'stuff';
        } else
        if (interactive) {
          context = interactive;
        } else
        if (mode === 'stuff') {
          context = await Zotero.AI.Context.build(
            Zotero.Items.get(this.itemIDs),
            { budget: contextBudget, artifactIds: pendingArtifacts }
          );
          context.mode = 'stuff';
        } else
        {
          await Zotero.AI.Retrieval.ensure(this.itemIDs, {
            collectionID: this.collectionID,
            signal: this._aborter.signal
          });
          let retrieved = await Zotero.AI.Retrieval.retrieve(question, this.itemIDs, {
            limit: 12,
            collectionID: this.collectionID,
            signal: this._aborter.signal
          });
          let text = Zotero.AI.Retrieval.formatPassages(retrieved.passages);
          if (pendingArtifacts.length && Zotero.AI.Artifacts?.Context?.resolveMany) {
            let libraryID = Zotero.Items.get(this.itemIDs[0])?.libraryID ||
            Zotero.Libraries.userLibraryID;
            let { blocks } = await Zotero.AI.Artifacts.Context.resolveMany(
              libraryID, pendingArtifacts
            );
            if (blocks.length) {
              text = (text ? text + '\n\n' : '') + blocks.join('\n\n');
            }
          }
          context = {
            text,
            index: retrieved.index,
            truncated: true,
            hasPageMarkers: retrieved.passages.some((p) => p.page),
            tokens: Zotero.AI.Context.estimateTokens(text),
            mode: 'retrieve',
            retrievalMode: retrieved.mode
          };
        }
        this.pendingArtifactIds = [];
        if (onContext) {
          onContext({
            tokens: context.tokens,
            truncated: context.truncated,
            sources: context.index.size,
            mode: context.mode
          });
        }

        this.messages.push({ role: 'user', content: question });

        let vision = { parts: [], legend: '', hasFigures: false };
        try {
          let figCtx = await Zotero.AI.MainFigures.buildContext(
            Zotero.Items.get(this.itemIDs),
            { attachment, signal: this._aborter.signal }
          );
          figCtx.registerIn(context.index);
          if (Zotero.AI.MainFigures.shouldAttachFigures(question)) {
            vision = figCtx.vision;
          }
        }
        catch (e) {
          if (e?.name === 'AbortError') {
            throw e;
          }
          Zotero.debug('AI.Chat: main-figure buildContext failed: ' + e);
        }

        let prior = this.messages.slice(0, -1).map(({ role, content }) => ({ role, content }));
        if (interactive) {
          prior = prior.slice(-Zotero.AI.Routing.chatHistoryLimit());
        }
        let userContent = vision.hasFigures ?
        [
        { type: 'text', text: `${vision.legend}\n\n# QUESTION\n\n${question}` },
        ...vision.parts] :

        question;

        let tools = await _paperTools(this);
        let records = await pendingRecords;
        let system = Zotero.AI.Prompts.chatSystem({
          context: context.text,
          scopeName: this.scopeName,
          hasPageMarkers: context.hasPageMarkers,
          hasFigures: vision.hasFigures,
          records
        });
        if (tools.length) {
          system += '\n\n' + _toolSection(tools);
        }
        // A chapter is read whole and is the one thing asked about, so there
        // is nothing to go looking for; everywhere else the answer may search
        let canLookUp = !attachment && !!this.itemIDs?.length && !!Zotero.AI.Lookup;
        if (canLookUp) {
          system += '\n\n' + Zotero.AI.Lookup.section({
            hasProject: !!this.collectionID
          });
        }
        let messages = [
        {
          role: 'system',
          content: system
        },
        ...prior,
        { role: 'user', content: userContent }];


        let surface = this.scopeKind === 'items' ? 'chat' : 'notebook';
        let answer = await Zotero.AI.Provider.chat({
          messages,
          maxTokens: MAX_OUTPUT_TOKENS,
          onToken,
          signal: this._aborter.signal,
          surface
        });

        // Looking things up. Each round is one more model call, so the
        // ceiling is a cost ceiling too; MAX_ROUNDS is small on purpose
        let lookups = [];
        for (let round = 0; canLookUp && round < Zotero.AI.Lookup.MAX_ROUNDS; round++) {
          let asked = Zotero.AI.Lookup.parse(_stripThinking(answer));
          if (!asked.call) {
            break;
          }
          let result = await Zotero.AI.Lookup.run(
            asked.call,
            {
              itemIDs: this.itemIDs,
              collectionID: this.collectionID,
              libraryID: this.libraryID
            },
            { signal: this._aborter.signal }
          );
          // Before the next call, not after this one: the block the model
          // just streamed is not an answer, and leaving it on screen while
          // the lookup runs reads as one
          if (onStage) {
            onStage(result.label);
          }
          lookups.push({ tool: result.tool, label: result.label, why: result.why });
          // Passages found this way are citable like any other
          for (let [id, entry] of result.index) {
            if (!context.index.has(id)) {
              context.index.set(id, entry);
            }
          }
          messages = [
          ...messages,
          {
            role: 'assistant',
            content: asked.text || '(looking something up)'
          },
          Zotero.AI.Lookup.resultMessage(result)];

          answer = await Zotero.AI.Provider.chat({
            messages,
            maxTokens: MAX_OUTPUT_TOKENS,
            onToken,
            signal: this._aborter.signal,
            surface
          });
        }
        // A model that spent its last round on a lookup leaves the block in
        // its final answer; it is not a proposal any more, so it is dropped
        answer = Zotero.AI.Lookup ? Zotero.AI.Lookup.parse(answer).text : answer;

        let { text, proposal } = _extractToolProposal(_stripThinking(answer), tools);
        let turn = {
          role: 'assistant',
          content: text,
          index: context.index
        };
        if (lookups.length) {
          turn.lookups = lookups;
        }
        if (proposal) {
          turn.toolProposal = proposal;
        }
        if (records.length) {
          turn.records = records;
        }
        // The passages each citation was written from, kept with the
        // answer (the index is not saved): a click finds that paragraph
        let evidence = Zotero.AI.Evidence.citedPassages(text, context.index);
        if (evidence) {
          turn.evidence = evidence;
        }
        this.messages.push(turn);
        await this.persist();
        await Zotero.AI.Ledger.Hooks.recordLookups(records, { libraryID: this.libraryID });
        await Zotero.AI.Ledger.Hooks.recordExchange({
          note: this.note,
          question,
          turn,
          turnIndex: this.messages.length - 1,
          surface: this.scopeKind === 'items' ? 'chat' : 'notebook',
          resolve: (id) => this.resolveCitation(id, this.messages.length - 1)
        });
        return turn;
      }
      catch (e) {
        // The databases may still be out; nothing will read their answer
        this._aborter.abort();
        // A failed turn leaves the question in the history, which would
        // make the next attempt look like the user asked twice
        if (this.messages[this.messages.length - 1]?.role === 'user') {
          this.messages.pop();
        }
        throw e;
      } finally
      {
        this._aborter = null;
      }
    },

    cancel() {
      this._aborter?.abort();
    },

    /**
     * Run the paper-agent tool an answer proposed, now that the researcher
     * has said yes, and let the model finish its answer from the result.
     *
     * Nothing runs without this call: the model can only propose (see
     * _extractToolProposal), and only a click in the conversation calls
     * this. The finished answer is appended to the same turn, so the
     * history stays question / answer and the run is cited by its id.
     *
     * @param {Integer} messageIndex
     * @param {Object} [options]
     * @param {Function} [options.onToken]
     * @return {Promise<Object>} the turn
     */
    async runToolProposal(messageIndex, { onToken } = {}) {
      let turn = this.messages[messageIndex];
      let proposal = turn?.toolProposal;
      if (!proposal || proposal.status != 'proposed') {
        throw new Error('No tool call is waiting on this answer');
      }
      if (this.running) {
        throw new Error("This conversation is already waiting on an answer");
      }
      this._aborter = new AbortController();
      proposal.status = 'running';
      try {
        let collection = this.collectionID ? Zotero.Collections.get(this.collectionID) : undefined;
        let run;
        try {
          run = await Zotero.PaperAgents.callTool(proposal.itemID, proposal.tool, proposal.args,
          { source: 'chat', collection });
        }
        catch (e) {
          run = { ok: false, error: String(e.message || e), runId: null };
        }
        Object.assign(proposal, {
          status: run.ok ? 'done' : 'failed',
          runId: run.runId || null,
          error: run.ok ? null : run.error || 'failed',
          durationMs: run.durationMs || null
        });
        let output = JSON.stringify(run.ok ? run.output : { error: proposal.error });
        if (output && output.length > TOOL_OUTPUT_CHARS) {
          output = output.slice(0, TOOL_OUTPUT_CHARS) + ' …(truncated)';
        }
        let question = [...this.messages.slice(0, messageIndex)].reverse().
        find((m) => m.role === 'user')?.content || '';
        let messages = [
        { role: 'system', content: Zotero.AI.Prompts.chatSystem({ context: '', scopeName: this.scopeName }) },
        { role: 'user', content: question },
        { role: 'assistant', content: turn.content || '(proposed running a tool)' },
        {
          role: 'user',
          content: `# TOOL RESULT\n\nThe researcher approved and ran \`${proposal.tool}\`` +
          ` with ${JSON.stringify(proposal.args)}.` + (
          proposal.runId ? ` Run id: ${proposal.runId}.` : '') +
          `\n\n${run.ok ? 'Output' : 'It failed'}:\n\n${output}\n\n` +
          'Finish answering my question from this result. Quote the numbers you use, ' + (
          proposal.runId ? `cite them as (run ${proposal.runId.slice(0, 8)}), ` : '') +
          'and if it failed, say so plainly instead of guessing what it would have shown.'
        }];

        let answer = await Zotero.AI.Provider.chat({
          messages,
          maxTokens: MAX_OUTPUT_TOKENS,
          onToken,
          signal: this._aborter.signal,
          surface: this.scopeKind === 'items' ? 'chat' : 'notebook'
        });
        let followUp = _stripThinking(answer).replace(TOOL_BLOCK, '').trim();
        if (followUp) {
          turn.content = (turn.content ? turn.content + '\n\n' : '') + followUp;
        }
        await this.persist();
        return turn;
      }
      catch (e) {
        if (proposal.status == 'running') {
          proposal.status = 'proposed';
        }
        throw e;
      } finally
      {
        this._aborter = null;
      }
    },

    /**
     * The researcher said no: the proposal stays visible as declined.
     */
    async dismissToolProposal(messageIndex) {
      let proposal = this.messages[messageIndex]?.toolProposal;
      if (proposal?.status == 'proposed') {
        proposal.status = 'declined';
        await this.persist();
      }
    },

    /**
     * Turn a citation from an answer into something clickable.
     *
     * @param {String} id - e.g. "item:ABCD1234"
     * @param {Integer} messageIndex - which turn the citation appeared in
     * @return {Object|null} null for an ID the model invented
     */
    resolveCitation(id, messageIndex) {
      if (/^record:/.test(id || '')) {
        return Zotero.AI.Context.resolveRecord(id, this.messages[messageIndex]?.records);
      }
      let turn = this.messages[messageIndex];
      let resolved = turn?.index ?
      Zotero.AI.Context.resolveCitation(id, turn.index, this.libraryID) :
      null;
      // The per-turn index is never saved, so a reopened conversation has
      // none. Fall back to what the conversation is about: a key of a
      // paper (or its notes and attachments) in scope still links, and a
      // key the model invented still does not
      resolved ||= this._resolveInScope(id);
      // Only ever added to a citation that resolved: what it was written
      // from, which a reopened conversation keeps
      let passages = turn?.evidence?.[id];
      if (resolved && Array.isArray(passages) && passages.length) {
        resolved.passages = passages;
      }
      return resolved;
    },

    _resolveInScope(id) {
      let match = /^(item|note):([A-Z0-9]{8})(?:#(p|f)(\d+))?$/.exec(id || '');
      if (!match) {
        return null;
      }
      let item = Zotero.Items.getByLibraryAndKey(this.libraryID, match[2]);
      if (!item || !this._scopeItemIDs().has(item.id)) {
        return null;
      }
      let entry = { key: item.key, itemID: item.id };
      if (match[3] == 'p') {
        entry.page = Number(match[4]);
      }
      let index = new Map([[id, entry]]);
      return Zotero.AI.Context.resolveCitation(id, index, this.libraryID);
    },

    _scopeItemIDs() {
      if (this._scopeIDs) {
        return this._scopeIDs;
      }
      let ids = new Set();
      let add = (item) => {
        if (!item || ids.has(item.id)) {
          return;
        }
        ids.add(item.id);
        if (item.parentItemID) {
          ids.add(item.parentItemID);
        }
        if (item.isRegularItem()) {
          for (let child of [...item.getAttachments(), ...item.getNotes()]) {
            ids.add(child);
          }
        }
      };
      for (let item of Zotero.Items.get(this.itemIDs || [])) {
        add(item);
        if (item?.parentItem) {
          add(item.parentItem);
        }
      }
      if (this.collectionID) {
        let collection = Zotero.Collections.get(this.collectionID);
        for (let item of collection ? collection.getChildItems(false, true) : []) {
          add(item);
        }
      }
      this._scopeIDs = ids;
      return ids;
    },

    /**
     * Write the conversation to its note.
     *
     * Stored as an ordinary Zotero note rather than in a table of its own, so
     * it syncs, is searchable, survives export, and can be read in a client
     * that has none of this code.
     */
    async persist() {
      if (!this.note) {
        this.note = new Zotero.Item('note');
        this.note.libraryID = this.libraryID;
        this.note.addTag(CONVERSATION_TAG, 1);
        if (this.parentItemID) {
          this.note.parentItemID = this.parentItemID;
        } else
        if (this.collectionID) {
          // A child note can't also be filed in a collection, so this is
          // either/or rather than both
          this.note.addToCollection(this.collectionID);
        }
      }
      this.note.setNote(this.toHTML());
      await this.note.saveTx({
        notifierData: { autoSyncDelay: Zotero.Notes.AUTO_SYNC_DELAY }
      });
      return this.note;
    },

    /**
     * Ask about part of an answer, without disturbing the thread.
     *
     * The reply is attached to the turn it is about rather than appended to
     * the history, because a side question should not become part of what
     * the next real turn is conditioned on.
     *
     * @param {Integer} messageIndex
     * @param {String} quote - the selected passage
     * @return {Promise<String>} the answer
     */
    async subAsk(messageIndex, quote) {
      let message = this.messages[messageIndex];
      if (!message) {
        throw new Error(`No turn at index ${messageIndex}`);
      }
      let answer = await Zotero.AI.Provider.chat({
        messages: [
        {
          role: 'system',
          content: 'Explain the quoted part of the answer below. ' +
          'Be brief and concrete. Answer in the same language ' +
          'as the answer quoted.'
        },
        {
          role: 'user',
          content: `Answer:\n${message.content}\n\nQuoted:\n${quote}`
        }],

        maxTokens: 800,
        surface: 'subask'
      });
      answer = Zotero.AI.Chat.stripThinking(answer);
      message.asks = message.asks || [];
      message.asks.push({ quote, answer });
      await this.persist();
      return answer;
    },

    /**
     * Questions worth asking next, from the answer just given.
     *
     * The result is kept on the answer it was suggested from (and saved
     * with the conversation when there is a note to save to), so reopening
     * a conversation or re-rendering the pane costs no second call.
     *
     * @param {Object} [options]
     * @param {AbortSignal} [options.signal]
     * @return {Promise<String[]>} up to three, or [] before the first answer
     */
    async followUps({ signal } = {}) {
      let last = this.messages[this.messages.length - 1];
      if (!last || last.role !== 'assistant') {
        return [];
      }
      if (Array.isArray(last.suggestions)) {
        return last.suggestions;
      }
      let question = this.messages[this.messages.length - 2];
      let asked = question?.role === 'user' ?
      `Question:\n${question.content.slice(0, 1000)}\n\n` :
      '';
      try {
        let text = await Zotero.AI.Provider.chat({
          messages: [
          {
            role: 'system',
            content: 'Suggest up to three short follow-up ' +
            'questions the reader could ask next about the ' +
            'same material. One per line, numbered, no ' +
            'preamble.' + _followUpLanguage(question?.role === 'user' ? question.content : '')
          },
          {
            role: 'user',
            content: `${asked}Answer:\n${last.content.slice(0, 4000)}`
          }],

          maxTokens: 200,
          signal,
          surface: 'suggest'
        });
        let questions = Zotero.AI.Chat.parseNumberedLines(
          _stripThinking(text)
        ).slice(0, 3);
        // Only a real answer is remembered: an empty list from a failed
        // call would otherwise stop the next render from trying again
        if (questions.length && this.messages[this.messages.length - 1] === last) {
          last.suggestions = questions;
          if (this.note && !this.running) {
            await this.persist();
          }
        }
        return questions;
      }
      catch (e) {
        Zotero.debug(`AI: follow-ups unavailable (${e})`, 2);
        return [];
      }
    },

    /**
     * The scope in a form that survives sync.
     *
     * Keys rather than IDs: an itemID is local to one database, while a key
     * is the same on every device -- the same reasoning Zotero.AI.Context
     * already applies to citations.
     *
     * @return {Object} { kind, itemKeys, collectionKey, name }
     */
    scopeDescriptor() {
      let collection = this.collectionID ?
      Zotero.Collections.get(this.collectionID) :
      null;
      return {
        kind: this.scopeKind,
        itemKeys: Zotero.Items.get(this.itemIDs || []).
        filter((item) => item).
        map((item) => item.key),
        collectionKey: collection ? collection.key : null,
        attachmentKey: Zotero.Items.get(this.attachmentID)?.key || null,
        name: this.scopeName || ''
      };
    },

    /**
     * The conversation as note HTML.
     *
     * The turns are also encoded into a data attribute on the wrapper, which
     * is how the conversation survives a restart: the rendered HTML is for a
     * human (and for a client without this code), while parsing it back would
     * be lossy -- Markdown has already become HTML by then, and the citation
     * indexes aren't in the prose at all. Annotation notes carry their
     * citation data the same way, in data-citation-items.
     */
    toHTML() {
      let title = this.scopeName ?
      `AI: ${this.scopeName}` :
      'AI Conversation';
      let body = this.messages.map((message) => {
        let who = message.role === 'user' ? 'Q' : 'A';
        // toNoteHTML, not toHTML: the saved answer has to carry the
        // citations and formulas the chat panel renders live, or the
        // note and the canvas show "[item:KEY]" and "$V$" as raw text.
        // The turn's own index is what keeps a fabricated key unlinked
        return `<h2>${who}</h2>${message.role === 'user' ?
        `<p>${Zotero.Utilities.htmlSpecialChars(message.content)}</p>` :
        Zotero.AI.Markdown.toNoteHTML(message.content, {
          index: message.index,
          records: message.records,
          libraryID: this.libraryID
        })}`;
      }).join('\n');
      // Optional fields are omitted when absent rather than written as
      // null, so a plain turn stays the two keys it has always been
      let turns = encodeURIComponent(JSON.stringify(
        this.messages.map(({ role, content, asks, papers, records, suggestions, toolProposal, evidence, lookups }) => {
          let turn = { role, content };
          if (toolProposal) {
            turn.toolProposal = toolProposal;
          }
          // What the answer went and looked up. Kept because it is how a
          // reader tells a grounded answer from a fluent one
          if (lookups && lookups.length) {
            turn.lookups = lookups;
          }
          if (asks && asks.length) {
            turn.asks = asks;
          }
          if (papers && papers.length) {
            turn.papers = papers;
          }
          // What [record:N] points at; without them a reloaded answer
          // cites records it can't show
          if (records && records.length) {
            turn.records = records;
          }
          if (suggestions && suggestions.length) {
            turn.suggestions = suggestions;
          }
          // Where each citation's paragraph is (Evidence.citedPassages)
          if (evidence) {
            turn.evidence = evidence;
          }
          return turn;
        })
      ));
      let scope = encodeURIComponent(JSON.stringify(this.scopeDescriptor()));
      let threadTitle = this.title ?
      ` data-ai-title="${encodeURIComponent(this.title)}"` :
      '';
      return `<div data-schema-version="9" data-ai-conversation="${turns}"` +
      ` data-ai-scope="${scope}"${threadTitle}>` +
      `<h1>${Zotero.Utilities.htmlSpecialChars(title)}</h1>` +
      `${body}</div>`;
    }
  };

  /**
   * Three questions worth asking about these items, to remove the cold start.
   *
   * Built from titles and abstracts -- one cheap call, no retrieval and no
   * full text, because this runs every time an empty session is opened and
   * must not cost what a real turn costs.
   *
   * Section headings would sharpen these, but the SDT pack does not carry an
   * outline -- its catalog holds pages and nothing heading-shaped -- so
   * getting them would mean inferring structure from page text, which is not
   * worth it for an opener.
   *
   * @param {Integer[]} itemIDs
   * @param {Object} [options]
   * @param {AbortSignal} [options.signal]
   * @return {Promise<String[]>} up to three, or [] if anything went wrong
   */
  this.starterQuestions = async function (itemIDs, { signal } = {}) {
    let items = Zotero.Items.get(itemIDs || []).
    filter((item) => item).
    slice(0, 5);
    if (!items.length) {
      return [];
    }
    // Every empty conversation about a paper would otherwise pay for the
    // same three questions again. Keyed on what the prompt is built from,
    // so editing the title or abstract asks afresh
    let cacheKey = items.map((item) => `${item.id}@${item.dateModified}`).join(',');
    if (_starterCache.has(cacheKey)) {
      return _starterCache.get(cacheKey);
    }
    let outline = items.map((item) => {
      let parts = [`Title: ${item.getDisplayTitle()}`];
      let abstract = item.getField('abstractNote');
      if (abstract) {
        parts.push(`Abstract: ${abstract.slice(0, 800)}`);
      }
      return parts.join('\n');
    });
    try {
      let text = await Zotero.AI.Provider.chat({
        messages: [
        {
          role: 'system',
          content: 'Suggest three short questions a reader might ' +
          'ask about the following. One per line, numbered, ' +
          'no preamble. Each must be answerable from the ' +
          'material described.' +
          _languageHint()
        },
        { role: 'user', content: outline.join('\n\n') }],

        maxTokens: 300,
        signal,
        surface: 'suggest'
      });
      let questions = _numberedLines(_stripThinking(text)).slice(0, 3);
      if (questions.length) {
        _starterCache.set(cacheKey, questions);
      }
      return questions;
    }
    catch (e) {
      // An opener is a convenience. Failing to produce one is not a reason
      // to show an error where a blank composer would do
      Zotero.debug(`AI: starter questions unavailable (${e})`, 2);
      return [];
    }
  };

  // itemIDs@dateModified -> String[]. Memory only: an opener is cheap to
  // regenerate after a restart, and not worth a place in the user's notes
  let _starterCache = new Map();

  /**
   * Which language follow-up questions are written in, said outright.
   *
   * It used to be "the language of the answer", and the answer is the one
   * thing that is not reliably the reader's: a Chinese reader asking about an
   * English paper gets an English answer with a Chinese citation label in it
   * ("Zhao 等 2024"), and a small model given that mixed text could pick any
   * language, French included. The questions are for the person who asked, so
   * they follow the question; where there is none, the app's language.
   *
   * @param {String} question - what the reader last asked
   * @return {String} a sentence to append to the instruction
   */
  function _followUpLanguage(question) {
    let text = String(question || '');
    if (/[\u3400-\u9fff]/.test(text)) {
      return ' Write them in Simplified Chinese.';
    }
    if (/[A-Za-z\u00c0-\u024f]{3,}/.test(text)) {
      return ' Write them in the same language as the Question above, ' +
      'not the language of the Answer.';
    }
    return Zotero.locale?.startsWith('zh') ?
    ' Write them in Simplified Chinese.' :
    ' Write them in English.';
  }

  // The reader's language, not the paper's: the questions are for the person
  // at the keyboard, and most papers are in English whoever reads them
  function _languageHint() {
    let locale = Zotero.locale || '';
    if (locale.startsWith('zh')) {
      return ' Write the questions in Simplified Chinese.';
    }
    return '';
  }

  function _clipTitle(text, max = 40) {
    let line = String(text || '').replace(/\s+/g, ' ').trim();
    return line.length > max ? line.slice(0, max - 1) + '…' : line;
  }

  function _threadTitle(title, messages) {
    if (title) {
      return title;
    }
    let first = (messages || []).find((m) => m.role === 'user');
    return first ? _clipTitle(first.content) : '';
  }

  /**
   * Read what a list of conversations needs from a note, without building
   * a session from it.
   *
   * @param {Zotero.Item} note
   * @return {Object} { title, threadTitle, turns }
   */
  this.threadInfo = function (note) {
    let html = note.getNote();
    let title = '';
    let titleMatch = html.match(/data-ai-title="([^"]*)"/);
    if (titleMatch) {
      try {
        title = decodeURIComponent(titleMatch[1]);
      }
      catch (e) {
        Zotero.debug(`AI: unreadable conversation title (${e})`, 2);
      }
    }
    let turns = [];
    let match = html.match(/data-ai-conversation="([^"]*)"/);
    if (match) {
      try {
        let parsed = JSON.parse(decodeURIComponent(match[1]));
        if (Array.isArray(parsed)) {
          turns = parsed.filter((t) => t && typeof t.content === 'string');
        }
      }
      catch (e) {
        Zotero.debug(`AI: unreadable conversation turns (${e})`, 2);
      }
    }
    return { title, threadTitle: _threadTitle(title, turns), turns: turns.length };
  };

  function _numberedLines(text) {
    return (text || '').split('\n').
    map((line) => line.replace(/^\s*\d+[.)]\s*/, '').trim()).
    filter((line) => line.length > 3);
  }
  this.parseNumberedLines = _numberedLines;

  /**
   * Read the scope a conversation was pinned to.
   *
   * @param {Zotero.Item} note
   * @return {Object|null} { kind, itemIDs, collectionID, scopeName }, or null
   *     for a note written before scopes were stored, or one hand-edited into
   *     something unparseable
   */
  this.scopeFromNote = function (note) {
    let match = note.getNote().match(/data-ai-scope="([^"]*)"/);
    if (!match) {
      return null;
    }
    let raw;
    try {
      raw = JSON.parse(decodeURIComponent(match[1]));
    }
    catch (e) {
      Zotero.debug(`AI: could not read stored scope (${e}); using the caller's`, 2);
      return null;
    }
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    let libraryID = note.libraryID;
    // A key that no longer resolves is an item deleted since -- drop it and
    // answer from what is left, rather than failing to open the conversation
    let itemIDs = (Array.isArray(raw.itemKeys) ? raw.itemKeys : []).
    map((key) => Zotero.Items.getIDFromLibraryAndKey(libraryID, key)).
    filter((id) => id);
    let collectionID = raw.collectionKey ?
    Zotero.Collections.getIDFromLibraryAndKey(libraryID, raw.collectionKey) || null :
    null;
    let kind = ['items', 'collection', 'library'].includes(raw.kind) ?
    raw.kind :
    'items';
    let attachmentID = raw.attachmentKey ?
    Zotero.Items.getIDFromLibraryAndKey(libraryID, raw.attachmentKey) || null :
    null;
    return { kind, itemIDs, collectionID, attachmentID, attachmentKey: raw.attachmentKey || null, scopeName: raw.name || '' };
  };

  /**
   * Rebuild a session from the note a previous one was saved to.
   *
   * Restored turns carry no citation index: the index describes the context of
   * the turn that produced it, and that context is gone. Citations in restored
   * answers therefore render as plain text rather than as links that might
   * point somewhere else -- see resolveCitation().
   *
   * @param {Zotero.Item} note
   * @param {Object} [scope] - { libraryID, itemIDs, scopeName }, used only
   *     when the note carries no scope of its own
   * @return {Zotero.AI.Chat.Session}
   */
  this.fromNote = function (note, scope) {
    let stored = this.scopeFromNote(note);
    let session = new this.Session(stored ?
    {
      libraryID: note.libraryID,
      itemIDs: stored.itemIDs,
      collectionID: stored.collectionID,
      attachmentID: stored.attachmentID,
      scopeKind: stored.kind,
      scopeName: stored.scopeName,
      note
    } :
    { ...scope, note });
    session.title = this.threadInfo(note).title;
    let match = note.getNote().match(/data-ai-conversation="([^"]*)"/);
    if (match) {
      try {
        let turns = JSON.parse(decodeURIComponent(match[1]));
        if (Array.isArray(turns)) {
          session.messages = turns.
          filter(
            (t) => t && typeof t.content === 'string' && (
            t.role === 'user' || t.role === 'assistant')
          ).
          map((t) => {
            let turn = { role: t.role, content: t.content };
            if (Array.isArray(t.asks) && t.asks.length) {
              turn.asks = t.asks.
              filter((a) => a &&
              typeof a.quote === 'string' &&
              typeof a.answer === 'string').
              map((a) => ({ quote: a.quote, answer: a.answer }));
            }
            if (Array.isArray(t.papers) && t.papers.length) {
              turn.papers = t.papers.filter(
                (p) => p && typeof p.title === 'string'
              );
            }
            if (Array.isArray(t.records) && t.records.length) {
              turn.records = t.records.
              filter((r) => r &&
              typeof r.title === 'string' &&
              typeof r.source === 'string' &&
              typeof r.id === 'string').
              map((r) => ({
                source: r.source,
                id: r.id,
                title: r.title,
                summary: typeof r.summary === 'string' ? r.summary : '',
                // Only a web link: a stored note is data, and a
                // click must not launch anything else
                url: /^https:\/\//.test(r.url) ? r.url : ''
              }));
            }
            if (t.evidence && typeof t.evidence === 'object' && !Array.isArray(t.evidence)) {
              // Paper text to look for, never markup or a link:
              // strings under citation IDs, nothing else
              let evidence = {};
              for (let [id, list] of Object.entries(t.evidence)) {
                if (/^(?:item|note):[A-Z0-9]{8}(?:#p\d+)?$/.test(id) && Array.isArray(list)) {
                  let texts = list.filter((s) => typeof s === 'string' && s).slice(0, 3);
                  if (texts.length) {
                    evidence[id] = texts;
                  }
                }
              }
              if (Object.keys(evidence).length) {
                turn.evidence = evidence;
              }
            }
            if (Array.isArray(t.suggestions) && t.suggestions.length) {
              turn.suggestions = t.suggestions.
              filter((q) => typeof q === 'string');
            }
            if (Array.isArray(t.lookups) && t.lookups.length) {
              // Labels only -- they are shown, never replayed, so a note
              // edited by hand cannot make a stored turn run anything
              turn.lookups = t.lookups.
              filter((l) => l && typeof l.label === 'string').
              map((l) => ({
                tool: typeof l.tool === 'string' ? l.tool : '',
                label: l.label,
                why: typeof l.why === 'string' ? l.why : ''
              })).
              slice(0, 8);
            }
            let p = t.toolProposal;
            if (p && typeof p.tool === 'string' && Number.isInteger(p.itemID)) {
              // A call that was running when the app quit never
              // finished; offer it again rather than show a spinner
              turn.toolProposal = {
                ...p,
                status: p.status == 'running' ? 'proposed' : p.status
              };
            }
            return turn;
          });
        }
      }
      catch (e) {
        // A note edited by hand can leave this unparseable. Losing the
        // history is better than refusing to open the notebook
        Zotero.debug('AI: could not read stored conversation; starting fresh', 2);
        Zotero.logError(e);
      }
    }
    return session;
  };

  /**
   * Strip a reasoning model's visible chain of thought.
   *
   * Models in the Qwen and DeepSeek families emit their reasoning inside
   * <think> tags on the same channel as the answer. Left in, it lands in the
   * saved note and swamps the part the user asked for.
   *
   * A stream cut off mid-reasoning leaves an unclosed tag, so an unterminated
   * block is dropped to the end rather than kept -- the alternative is showing
   * the user a wall of deliberation and no answer.
   *
   * @param {String} text
   * @return {String}
   */
  function _stripThinking(text) {
    return (text || '').
    replace(/<think>[\s\S]*?<\/think>/gi, '').
    replace(/<think>[\s\S]*$/i, '').
    trim();
  }
  this.stripThinking = _stripThinking;

  /**
   * Context for an interactive turn, bounded by Zotero.AI.Routing.
   *
   * The whole-scope path resends everything that fits ai.contextBudget on
   * every turn -- with a large budget, the whole paper per follow-up, which
   * is what made follow-ups slow. Here the first turn gets the whole paper
   * only if it fits the chat budget (~48k chars), and otherwise, like every
   * follow-up, the passages that match the question (plus the previous one,
   * so "and the second experiment?" still finds its place), picked locally
   * by Retrieval.retrieveLexical with no model call.
   *
   * @return {Promise<Object|null>} a context like Context.build()'s, or null
   *     to use the whole-scope path (the user asked for full text every turn,
   *     or the scope is a whole library, which has its own rules)
   */
  async function _interactiveContext(session, question, artifactIds, signal) {
    let Routing = Zotero.AI.Routing;
    if (!Routing || Routing.chatFullTextEveryTurn() || !session.includeFullText) {
      return null;
    }
    let followUp = session.messages.some((m) => m.role === 'assistant');
    let budget = Routing.chatContextBudget({ followUp });
    let items = Zotero.Items.get(session.itemIDs || []).filter((item) => item);
    let stuff = async () => {
      let context = await Zotero.AI.Context.build(items, { budget, artifactIds });
      context.mode = 'stuff';
      return context;
    };
    if (!followUp &&
    (await Zotero.AI.Retrieval.decideMode(session.itemIDs, budget)) === 'stuff') {
      return stuff();
    }
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    let previous = [...session.messages].reverse().find((m) => m.role === 'user');
    let retrieved = await Zotero.AI.Retrieval.retrieveLexical(
      previous ? `${question}\n${previous.content}` : question,
      session.itemIDs,
      // Keywords see the question and the one before it, so "and the second
      // experiment?" finds its place. The vector sees the question alone: two
      // questions averaged into one point are about neither
      { budget, vectorQuery: question, signal }
    );
    if (!retrieved.passages.length) {
      // Nothing to search (no attachments): the old path, but bounded
      return stuff();
    }
    let text = retrieved.text;
    if (artifactIds.length && Zotero.AI.Artifacts?.Context?.resolveMany) {
      let libraryID = items[0]?.libraryID || Zotero.Libraries.userLibraryID;
      let { blocks } = await Zotero.AI.Artifacts.Context.resolveMany(libraryID, artifactIds);
      if (blocks.length) {
        text += '\n\n' + blocks.join('\n\n');
      }
    }
    return {
      text,
      index: retrieved.index,
      truncated: retrieved.truncated,
      hasPageMarkers: retrieved.passages.some((p) => p.page),
      tokens: Zotero.AI.Context.estimateTokens(text),
      mode: 'lexical'
    };
  }

  // -- Paper-agent tools ----------------------------------------------------

  // How a model proposes a call. A fenced block rather than the provider's
  // native tool calling: it works with every endpoint the user can configure,
  // and a proposal is only text until the researcher clicks Run
  const TOOL_BLOCK = /```ahafrog-tool\s*([\s\S]*?)```/;
  const TOOL_OUTPUT_CHARS = 8000;
  const TOOL_PAPERS = 5;

  /**
   * The exposed tools of the papers a conversation is about, each with the
   * item it runs on. Empty when there is no paper agent -- the common case,
   * in which the prompt is exactly what it was before.
   *
   * @return {Promise<Object[]>} [{ name, description, parameters, itemID }]
   */
  async function _paperTools(session) {
    let PaperAgents = Zotero.PaperAgents;
    if (!PaperAgents?.toolsFor) {
      return [];
    }
    try {
      if (session.scopeKind === 'collection' && session.collectionID) {
        let collection = Zotero.Collections.get(session.collectionID);
        let tools = collection ? await PaperAgents.projectTools(collection) : [];
        return tools.map((t) => ({ ...t.function, itemID: t._paper.itemID }));
      }
      let out = [];
      for (let itemID of (session.itemIDs || []).slice(0, TOOL_PAPERS)) {
        let item = Zotero.Items.get(itemID);
        let paper = item?.isAttachment() && item.parentItem ? item.parentItem : item;
        if (!paper) {
          continue;
        }
        let tools = await PaperAgents.toolsFor(paper.id).catch(() => []);
        out.push(...tools.map((t) => ({ ...t.function, itemID: paper.id })));
      }
      return out;
    }
    catch (e) {
      Zotero.debug('AI.Chat: no paper-agent tools: ' + e, 2);
      return [];
    }
  }

  function _toolSection(tools) {
    let list = tools.map((t) => `- \`${t.name}\`: ${t.description}\n  arguments (JSON Schema): ${JSON.stringify(t.parameters)}`).
    join('\n');
    return `# PAPER AGENT TOOLS

These papers' own code has been wrapped as tools and checked against the numbers the papers report. You cannot run them; the researcher can. When running one would answer the question better than the text alone -- a number for a new input, a reproduction, a what-if -- end your answer with exactly one block:

\`\`\`ahafrog-tool
{"tool": "<name>", "arguments": { ... }, "why": "<one sentence: what it will show>"}
\`\`\`

Answer what you can from the text first. Never state what the tool would output -- it has not run. Propose at most one call, and none when the text already answers the question.

${list}`;
  }

  /**
   * Take a proposed call out of an answer.
   *
   * A proposal naming a tool that was not offered, or with arguments that
   * are not an object, is dropped (and its block removed) -- the same rule
   * as a fabricated citation: it never becomes a button.
   *
   * @return {{ text: String, proposal: Object|null }}
   */
  function _extractToolProposal(answer, tools) {
    let match = (answer || '').match(TOOL_BLOCK);
    if (!match) {
      return { text: answer, proposal: null };
    }
    let text = answer.replace(TOOL_BLOCK, '').trim();
    let spec;
    try {
      spec = JSON.parse(match[1]);
    }
    catch (e) {
      return { text, proposal: null };
    }
    let tool = tools.find((t) => t.name === spec?.tool);
    let args = spec?.arguments ?? {};
    if (!tool || typeof args != 'object' || Array.isArray(args) || args === null) {
      return { text, proposal: null };
    }
    return {
      text,
      proposal: {
        tool: tool.name,
        itemID: tool.itemID,
        args,
        why: typeof spec.why == 'string' ? spec.why.slice(0, 300) : '',
        status: 'proposed'
      }
    };
  }
  this.extractToolProposal = _extractToolProposal;

  this.CONVERSATION_TAG = CONVERSATION_TAG;
}();
