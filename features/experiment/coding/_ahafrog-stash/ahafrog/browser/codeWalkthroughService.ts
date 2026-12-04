/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { Emitter, Event } from '../../../../base/common/event.js'
import { Disposable } from '../../../../base/common/lifecycle.js'
import { URI } from '../../../../base/common/uri.js'
import { VSBuffer } from '../../../../base/common/buffer.js'
import { generateUuid } from '../../../../base/common/uuid.js'
import { ICodeEditor } from '../../../../editor/browser/editorBrowser.js'
import { ICodeEditorService } from '../../../../editor/browser/services/codeEditorService.js'
import { Range } from '../../../../editor/common/core/range.js'
import { IModelDeltaDecoration, TrackedRangeStickiness } from '../../../../editor/common/model.js'
import { IFileService } from '../../../../platform/files/common/files.js'
import { InstantiationType, registerSingleton } from '../../../../platform/instantiation/common/extensions.js'
import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js'
import { IStorageService, StorageScope } from '../../../../platform/storage/common/storage.js'
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js'
import { IEditorService } from '../../../services/editor/common/editorService.js'
import { ChatMessage } from '../common/chatThreadServiceTypes.js'
import { parseEnrichResponse } from '../common/walkthroughEnrichParse.js'
import { buildEnrichPrompt } from '../common/walkthroughEnrichPrompt.js'
import { extractHunksFromMessages } from '../common/walkthroughExtract.js'
import { applyHeuristics } from '../common/walkthroughHeuristics.js'
import {
	WalkthroughRecord,
	WalkthroughSourceMessage,
} from '../common/walkthroughTypes.js'
import { ILLMMessageService } from '../common/sendLLMMessageService.js'
import { IAhafrogSettingsService } from '../common/ahafrogSettingsService.js'
import { IChatThreadService } from './chatThreadServiceToken.js'
import type { IChatThreadService as IChatThreadServiceType } from './chatThreadService.js'

export const WALKTHROUGH_ENABLED_KEY = 'ahafrog.enableCodeWalkthrough'

export type WalkthroughThreadSummary = {
	walkthroughId: string
	messageIndex: number
	hunkCount: number
	vizKinds: string[]
}

export interface ICodeWalkthroughService {
	readonly _serviceBrand: undefined
	readonly onDidChangeActive: Event<void>
	isEnabled(): boolean
	getActive(): WalkthroughRecord | null
	getRecordForMessage(threadId: string, messageIndex: number): WalkthroughRecord | null
	listForThread(threadId: string): WalkthroughThreadSummary[]
	maybeStartFromThread(threadId: string): Promise<void>
	startExternal(record: WalkthroughRecord, opts?: {
		enrichPrompt?: { system: string; user: string }
		paperTexts?: Record<string, string>
		skipEnrich?: boolean
	}): Promise<void>
	setActiveStep(stepId: string): void
	next(): void
	prev(): void
	dismiss(): void
	reopen(walkthroughId: string): Promise<void>
}

export const ICodeWalkthroughService = createDecorator<ICodeWalkthroughService>('ahafrogCodeWalkthroughService')

function messagesToSource(messages: ChatMessage[]): WalkthroughSourceMessage[] {
	const out: WalkthroughSourceMessage[] = []
	for (const m of messages) {
		if (m.role === 'assistant') {
			out.push({ role: 'assistant', displayContent: m.displayContent || '' })
			continue
		}
		if (m.role !== 'tool') continue
		const name = m.name
		if (name !== 'rewrite_file' && name !== 'edit_file' && name !== 'create_file_or_folder') continue
		if (m.type === 'invalid_params' || m.type === 'rejected') continue
		const params = 'params' in m ? m.params as Record<string, unknown> : undefined
		const uri = params && typeof params === 'object' ? (params as { uri?: URI }).uri : undefined
		const filePath = uri?.fsPath ?? null
		let code = ''
		if (name === 'rewrite_file' && params && typeof (params as { newContent?: string }).newContent === 'string') {
			code = (params as { newContent: string }).newContent
		}
		else if (name === 'edit_file' && params && typeof (params as { searchReplaceBlocks?: string }).searchReplaceBlocks === 'string') {
			code = (params as { searchReplaceBlocks: string }).searchReplaceBlocks
		}
		else if (name === 'create_file_or_folder') {
			code = `(create ${filePath || 'path'})`
		}
		out.push({ role: 'tool', name, type: m.type, filePath, code })
	}
	return out
}

/** Slice messages belonging to the latest assistant turn (from last user to end). */
function latestTurnMessages(messages: ChatMessage[]): { slice: ChatMessage[]; assistantIndex: number } | null {
	let lastUser = -1
	for (let i = messages.length - 1; i >= 0; i--) {
		if (messages[i].role === 'user') {
			lastUser = i
			break
		}
	}
	if (lastUser < 0) return null
	const slice = messages.slice(lastUser + 1)
	let assistantIndex = -1
	for (let i = messages.length - 1; i > lastUser; i--) {
		if (messages[i].role === 'assistant') {
			assistantIndex = i
			break
		}
	}
	if (assistantIndex < 0) return null
	return { slice, assistantIndex }
}

export class CodeWalkthroughService extends Disposable implements ICodeWalkthroughService {
	readonly _serviceBrand: undefined

	private readonly _onDidChangeActive = this._register(new Emitter<void>())
	readonly onDidChangeActive = this._onDidChangeActive.event

	private _active: WalkthroughRecord | null = null
	/** threadId → messageIndex → record */
	private readonly _byThread = new Map<string, Map<number, WalkthroughRecord>>()
	private readonly _byId = new Map<string, WalkthroughRecord>()
	private _enrichRequestId: string | null = null
	private _enrichTimer: ReturnType<typeof setTimeout> | null = null
	private _decorationIds: string[] = []
	private _decoratedEditor: ICodeEditor | null = null
	/** threadId → last isRunning value */
	private readonly _lastStreamRunning = new Map<string, string>()
	private readonly _startTimers = new Map<string, ReturnType<typeof setTimeout>>()
	private static readonly ENRICH_TIMEOUT_MS = 25_000

	constructor(
		@IWorkspaceContextService private readonly _workspaceContextService: IWorkspaceContextService,
		@IFileService private readonly _fileService: IFileService,
		@IStorageService private readonly _storageService: IStorageService,
		@IChatThreadService private readonly _chatThreadService: IChatThreadServiceType,
		@IEditorService private readonly _editorService: IEditorService,
		@ICodeEditorService private readonly _codeEditorService: ICodeEditorService,
		@ILLMMessageService private readonly _llmMessageService: ILLMMessageService,
		@IAhafrogSettingsService private readonly _settingsService: IAhafrogSettingsService,
	) {
		super()
		this._register(this._chatThreadService.onDidChangeStreamState(({ threadId }) => {
			const running = this._chatThreadService.streamState[threadId]?.isRunning
			const prev = this._lastStreamRunning.get(threadId)
			const next = running === undefined ? undefined : String(running)
			if (next === undefined) this._lastStreamRunning.delete(threadId)
			else this._lastStreamRunning.set(threadId, next)

			const pending = this._startTimers.get(threadId)
			if (pending) {
				clearTimeout(pending)
				this._startTimers.delete(threadId)
			}

			// Only after a real end (undefined), and only if the previous phase
			// was LLM/idle — not mid-retry noise. Debounce so a quick restart
			// of the agent loop cancels the walkthrough/enrich.
			if (prev && running === undefined && (prev === 'LLM' || prev === 'idle' || prev === 'tool')) {
				const t = setTimeout(() => {
					this._startTimers.delete(threadId)
					if (this._chatThreadService.streamState[threadId]?.isRunning !== undefined) return
					void this.maybeStartFromThread(threadId).catch(() => { /* non-blocking */ })
				}, 400)
				this._startTimers.set(threadId, t)
			}
		}))
	}

	isEnabled(): boolean {
		return this._storageService.getBoolean(WALKTHROUGH_ENABLED_KEY, StorageScope.APPLICATION, true)
	}

	getActive(): WalkthroughRecord | null {
		return this._active
	}

	getRecordForMessage(threadId: string, messageIndex: number): WalkthroughRecord | null {
		return this._byThread.get(threadId)?.get(messageIndex) ?? null
	}

	listForThread(threadId: string): WalkthroughThreadSummary[] {
		const map = this._byThread.get(threadId)
		if (!map) return []
		return [...map.values()].map(r => ({
			walkthroughId: r.walkthroughId,
			messageIndex: r.messageIndex,
			hunkCount: r.hunks.length,
			vizKinds: r.hunks.map(h => h.viz?.kind).filter(Boolean) as string[],
		}))
	}

	async maybeStartFromThread(threadId: string): Promise<void> {
		if (!this.isEnabled()) return
		const thread = this._chatThreadService.state.allThreads[threadId]
		if (!thread) return
		const turn = latestTurnMessages(thread.messages || [])
		if (!turn) return
		const source = messagesToSource(turn.slice)
		let hunks = applyHeuristics(extractHunksFromMessages(source))
		if (!hunks.length) return

		// Avoid duplicate for same assistant message
		const existing = this.getRecordForMessage(threadId, turn.assistantIndex)
		if (existing && !existing.dismissed) {
			this._active = existing
			this._onDidChangeActive.fire()
			await this._revealActiveHunk()
			// Stuck enrich (aborted / hung): fail soft so UI leaves "Enriching…"
			const stillLoading = existing.hunks.some(h => h.enrichState === 'loading')
			if (stillLoading && !this._enrichRequestId) {
				this._failEnrich(existing.walkthroughId, 'Enrich timed out')
			}
			return
		}

		if (this._active && !this._active.dismissed) {
			this._active = { ...this._active, dismissed: true }
			this._index(this._active)
			this._clearDecorations()
		}

		const record: WalkthroughRecord = {
			version: 1,
			walkthroughId: generateUuid(),
			threadId,
			messageIndex: turn.assistantIndex,
			createdAt: new Date().toISOString(),
			dismissed: false,
			activeStepId: hunks[0]?.id ?? null,
			hunks,
			source: { kind: 'chat', threadId, messageIndex: turn.assistantIndex },
		}
		this._index(record)
		this._active = record
		await this._persist(record)
		this._onDidChangeActive.fire()
		await this._revealActiveHunk()
		this._startEnrich(record.walkthroughId)
	}

	async startExternal(record: WalkthroughRecord, opts?: {
		enrichPrompt?: { system: string; user: string }
		paperTexts?: Record<string, string>
		skipEnrich?: boolean
	}): Promise<void> {
		if (!this.isEnabled()) return
		if (this._active && !this._active.dismissed && this._active.walkthroughId !== record.walkthroughId) {
			this._active = { ...this._active, dismissed: true }
			this._index(this._active)
			this._clearDecorations()
		}
		this._index(record)
		this._active = record
		await this._persist(record)
		this._onDidChangeActive.fire()
		await this._revealActiveHunk()
		const allReady = record.hunks.every(h => h.enrichState === 'ready')
		if (!opts?.skipEnrich && !allReady) {
			this._startEnrich(record.walkthroughId, opts)
		}
	}

	setActiveStep(stepId: string): void {
		if (!this._active) return
		if (!this._active.hunks.some(h => h.id === stepId)) return
		this._active = { ...this._active, activeStepId: stepId, dismissed: false }
		this._index(this._active)
		void this._persist(this._active)
		this._onDidChangeActive.fire()
		void this._revealActiveHunk()
	}

	next(): void {
		const a = this._active
		if (!a) return
		const idx = a.hunks.findIndex(h => h.id === a.activeStepId)
		if (idx < 0 || idx >= a.hunks.length - 1) return
		this.setActiveStep(a.hunks[idx + 1].id)
	}

	prev(): void {
		const a = this._active
		if (!a) return
		const idx = a.hunks.findIndex(h => h.id === a.activeStepId)
		if (idx <= 0) return
		this.setActiveStep(a.hunks[idx - 1].id)
	}

	dismiss(): void {
		if (!this._active) return
		this._cancelEnrich()
		this._active = { ...this._active, dismissed: true }
		this._index(this._active)
		void this._persist(this._active)
		this._clearDecorations()
		this._onDidChangeActive.fire()
	}

	async reopen(walkthroughId: string): Promise<void> {
		const rec = this._byId.get(walkthroughId)
		if (!rec) return
		this._active = { ...rec, dismissed: false }
		if (!this._active.activeStepId && this._active.hunks[0]) {
			this._active.activeStepId = this._active.hunks[0].id
		}
		this._index(this._active)
		await this._persist(this._active)
		this._onDidChangeActive.fire()
		await this._revealActiveHunk()
	}

	private _index(record: WalkthroughRecord): void {
		this._byId.set(record.walkthroughId, record)
		let map = this._byThread.get(record.threadId)
		if (!map) {
			map = new Map()
			this._byThread.set(record.threadId, map)
		}
		map.set(record.messageIndex, record)
	}

	private _workspaceRoot(): URI | null {
		const folders = this._workspaceContextService.getWorkspace().folders
		return folders.length ? folders[0].uri : null
	}

	private _recordUri(record: WalkthroughRecord): URI | null {
		const root = this._workspaceRoot()
		if (!root) return null
		if (record.source?.kind === 'learn') {
			return URI.joinPath(root, '.ahafrog', 'learn', 'walkthroughs', `${record.source.nodeId}.json`)
		}
		return URI.joinPath(root, '.ahafrog', 'walkthroughs', `${record.walkthroughId}.json`)
	}

	private async _persist(record: WalkthroughRecord): Promise<void> {
		const uri = this._recordUri(record)
		if (!uri) return
		try {
			await this._fileService.writeFile(uri, VSBuffer.fromString(JSON.stringify(record, null, 2)))
		}
		catch (e) {
			console.warn('[Ahafrog Walkthrough] persist failed', e)
		}
	}

	private _cancelEnrich(): void {
		if (this._enrichTimer) {
			clearTimeout(this._enrichTimer)
			this._enrichTimer = null
		}
		if (this._enrichRequestId) {
			this._llmMessageService.abort(this._enrichRequestId)
			this._enrichRequestId = null
		}
	}

	private _failEnrich(walkthroughId: string, message: string): void {
		if (this._enrichTimer) {
			clearTimeout(this._enrichTimer)
			this._enrichTimer = null
		}
		this._enrichRequestId = null
		const cur = this._byId.get(walkthroughId)
		if (!cur) return
		const next: WalkthroughRecord = {
			...cur,
			hunks: cur.hunks.map(h => ({
				...h,
				enrichState: h.enrichState === 'ready' ? 'ready' as const : 'failed' as const,
			})),
			enrichError: message,
		}
		this._index(next)
		if (this._active?.walkthroughId === walkthroughId) {
			this._active = { ...next, activeStepId: this._active.activeStepId, dismissed: this._active.dismissed }
		}
		void this._persist(next)
		this._onDidChangeActive.fire()
	}

	private _startEnrich(walkthroughId: string, opts?: {
		enrichPrompt?: { system: string; user: string }
		paperTexts?: Record<string, string>
	}): void {
		const record = this._byId.get(walkthroughId)
		if (!record) return
		this._cancelEnrich()

		const loading: WalkthroughRecord = {
			...record,
			hunks: record.hunks.map(h => ({ ...h, enrichState: 'loading' as const })),
			enrichError: undefined,
		}
		this._index(loading)
		if (this._active?.walkthroughId === walkthroughId) {
			this._active = { ...loading, activeStepId: this._active.activeStepId, dismissed: this._active.dismissed }
		}
		this._onDidChangeActive.fire()

		const { system, user } = opts?.enrichPrompt ?? buildEnrichPrompt(record.hunks)
		const settings = this._settingsService.state
		const modelSelection = settings.modelSelectionOfFeature['Chat']
		// Never compete with agent Thinking — enrich must stay a short call.
		const modelSelectionOptions = {
			...(modelSelection
				? settings.optionsOfModelSelection['Chat'][modelSelection.providerName]?.[modelSelection.modelName]
				: undefined),
			reasoningEnabled: false,
		}

		this._enrichTimer = setTimeout(() => {
			this._enrichTimer = null
			const id = this._enrichRequestId
			this._enrichRequestId = null
			if (id) this._llmMessageService.abort(id)
			this._failEnrich(walkthroughId, 'Enrich timed out')
		}, CodeWalkthroughService.ENRICH_TIMEOUT_MS)

		const requestId = this._llmMessageService.sendLLMMessage({
			messagesType: 'chatMessages',
			messages: [{ role: 'user', content: user }],
			separateSystemMessage: system,
			chatMode: null,
			modelSelection,
			modelSelectionOptions,
			overridesOfModel: settings.overridesOfModel,
			onText: () => { },
			onFinalMessage: ({ fullText }) => {
				if (this._enrichTimer) {
					clearTimeout(this._enrichTimer)
					this._enrichTimer = null
				}
				this._enrichRequestId = null
				const cur = this._byId.get(walkthroughId)
				if (!cur) return
				const { hunks, error } = parseEnrichResponse(fullText, cur.hunks,
					opts?.paperTexts ? { paperTexts: opts.paperTexts } : undefined)
				const next: WalkthroughRecord = {
					...cur,
					hunks,
					enrichError: error,
				}
				this._index(next)
				if (this._active?.walkthroughId === walkthroughId) {
					const keepStep = this._active.activeStepId
					this._active = { ...next, activeStepId: keepStep, dismissed: this._active.dismissed }
				}
				void this._persist(next)
				this._onDidChangeActive.fire()
			},
			onError: () => {
				this._failEnrich(walkthroughId, 'Couldn’t enrich')
			},
			onAbort: () => {
				this._enrichRequestId = null
			},
			logging: { loggingName: 'Ahafrog Walkthrough Enrich' },
		})
		if (!requestId) {
			this._failEnrich(walkthroughId, 'Couldn’t start enrich')
			return
		}
		this._enrichRequestId = requestId
	}

	/** Prefer workspace-scheme URIs (vscode-remote in embed) over raw file://. */
	private _uriFromPath(filePath: string): URI {
		const root = this._workspaceRoot()
		if (!root) return URI.file(filePath)
		const rootPath = (root.fsPath || root.path || '').replace(/[/\\]+$/, '')
		const normalized = filePath.replace(/\\/g, '/')
		const rootNorm = rootPath.replace(/\\/g, '/')
		if (rootNorm && (normalized === rootNorm || normalized.startsWith(rootNorm + '/'))) {
			const rel = normalized.slice(rootNorm.length).replace(/^\/+/, '')
			return rel ? URI.joinPath(root, ...rel.split('/')) : root
		}
		if (!normalized.startsWith('/')) {
			return URI.joinPath(root, ...normalized.split('/'))
		}
		return URI.file(filePath)
	}

	private async _revealActiveHunk(): Promise<void> {
		const active = this._active
		if (!active || active.dismissed) {
			this._clearDecorations()
			return
		}
		const hunk = active.hunks.find(h => h.id === active.activeStepId) || active.hunks[0]
		if (!hunk?.filePath) {
			this._clearDecorations()
			return
		}
		const uri = this._uriFromPath(hunk.filePath)
		try {
			if (!(await this._fileService.exists(uri))) {
				this._clearDecorations()
				return
			}
			await this._editorService.openEditor({ resource: uri, options: { preserveFocus: true, revealIfOpened: true } })
		}
		catch {
			this._clearDecorations()
			return
		}
		const editor = this._codeEditorService.getActiveCodeEditor() || this._codeEditorService.getFocusedCodeEditor()
		if (!editor) return
		const start = hunk.startLine ?? 1
		const end = hunk.endLine ?? start
		const range = new Range(start, 1, end, 1)
		editor.revealRangeInCenter(range)
		this._setDecoration(editor, range)
	}

	private _setDecoration(editor: ICodeEditor, range: Range): void {
		this._clearDecorations()
		this._decoratedEditor = editor
		const dec: IModelDeltaDecoration = {
			range,
			options: {
				description: 'ahafrog-walkthrough',
				isWholeLine: true,
				className: 'ahafrog-walkthrough-line',
				overviewRuler: undefined,
				stickiness: TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
			},
		}
		this._decorationIds = editor.deltaDecorations([], [dec])
	}

	private _clearDecorations(): void {
		if (this._decoratedEditor && this._decorationIds.length) {
			this._decoratedEditor.deltaDecorations(this._decorationIds, [])
		}
		this._decorationIds = []
		this._decoratedEditor = null
	}
}

registerSingleton(ICodeWalkthroughService, CodeWalkthroughService, InstantiationType.Eager)
