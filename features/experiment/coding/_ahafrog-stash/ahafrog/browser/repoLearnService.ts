/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { Emitter, Event } from '../../../../base/common/event.js'
import { Disposable } from '../../../../base/common/lifecycle.js'
import { URI } from '../../../../base/common/uri.js'
import { VSBuffer } from '../../../../base/common/buffer.js'
import { generateUuid } from '../../../../base/common/uuid.js'
import { IFileService } from '../../../../platform/files/common/files.js'
import { InstantiationType, registerSingleton } from '../../../../platform/instantiation/common/extensions.js'
import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js'
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js'
import { ILLMMessageService } from '../common/sendLLMMessageService.js'
import { IAhafrogSettingsService } from '../common/ahafrogSettingsService.js'
import { IDirectoryStrService, getAllUrisInDirectory } from '../common/directoryStrService.js'
import { applyHeuristics } from '../common/walkthroughHeuristics.js'
import { buildMapPrompt } from '../common/learnMapPrompt.js'
import { parseMapResponse } from '../common/learnMapParse.js'
import { buildLearnEnrichPrompt } from '../common/learnEnrichPrompt.js'
import { chunkFilesForLearn, LearnFileInput } from '../common/learnChunker.js'
import { walkthroughToNoteHtml } from '../common/learnNoteHtml.js'
import {
	LearnMap,
	LearnNodeStatus,
	LearnPaperInput,
	LearnSampleInput,
	MAX_LEARN_NODE_FILES,
	MAX_LEARN_SAMPLE_CHARS,
	MAX_LEARN_SAMPLE_FILES,
} from '../common/learnTypes.js'
import { CitationSpec, WalkthroughRecord } from '../common/walkthroughTypes.js'
import { ICodeWalkthroughService } from './codeWalkthroughService.js'
import { IProjectContextService } from './projectContextService.js'
import {
	fetchCollectionFulltext,
	postLearnNote,
	postNavigateReader,
} from './learnBridgeClient.js'

export interface IRepoLearnService {
	readonly _serviceBrand: undefined
	readonly onDidChange: Event<void>
	getMap(): LearnMap | null
	getState(): { phase: 'idle' | 'generating' | 'ready' | 'error'; error?: string; degradedNoPaper?: boolean }
	generateMap(): Promise<void>
	openNodeWalkthrough(nodeId: string): Promise<void>
	setNodeStatus(nodeId: string, status: LearnNodeStatus): Promise<void>
	navigateCitation(citation: CitationSpec): Promise<void>
	exportNodeToZotero(nodeId: string): Promise<{ noteKey: string }>
}

export const IRepoLearnService = createDecorator<IRepoLearnService>('ahafrogRepoLearnService')

const MAP_TIMEOUT_MS = 90_000
const SAMPLE_URI_SCAN_LIMIT = 400
const CODE_EXT_RE = /\.(py|ts|tsx|js|jsx|mjs|c|cc|cpp|h|hpp|rs|go|java|jl|m|sh|yaml|yml|toml|json|md)$/i

export class RepoLearnService extends Disposable implements IRepoLearnService {
	declare readonly _serviceBrand: undefined
	private readonly _onDidChange = this._register(new Emitter<void>())
	readonly onDidChange = this._onDidChange.event

	private _map: LearnMap | null = null
	private _phase: 'idle' | 'generating' | 'ready' | 'error' = 'idle'
	private _error: string | undefined
	private _degradedNoPaper = false
	private _paperCache: LearnPaperInput[] | null = null

	constructor(
		@IWorkspaceContextService private readonly _workspaceContextService: IWorkspaceContextService,
		@IFileService private readonly _fileService: IFileService,
		@ILLMMessageService private readonly _llmMessageService: ILLMMessageService,
		@IAhafrogSettingsService private readonly _settingsService: IAhafrogSettingsService,
		@IDirectoryStrService private readonly _directoryStrService: IDirectoryStrService,
		@IProjectContextService private readonly _projectContext: IProjectContextService,
		@ICodeWalkthroughService private readonly _walkthroughService: ICodeWalkthroughService,
	) {
		super()
		void this._loadPersisted()
	}

	getMap(): LearnMap | null { return this._map }
	getState() {
		return { phase: this._phase, error: this._error, degradedNoPaper: this._degradedNoPaper }
	}

	private _root(): URI | null {
		const folders = this._workspaceContextService.getWorkspace().folders
		return folders.length ? folders[0].uri : null
	}
	private _mapUri(): URI | null {
		const root = this._root()
		return root ? URI.joinPath(root, '.ahafrog', 'learn', 'map.json') : null
	}

	private async _loadPersisted(): Promise<void> {
		const uri = this._mapUri()
		if (!uri) return
		try {
			const content = await this._fileService.readFile(uri)
			const parsed = JSON.parse(content.value.toString())
			if (parsed?.version === 1 && Array.isArray(parsed.nodes)) {
				this._map = parsed
				this._phase = 'ready'
				this._onDidChange.fire()
			}
		}
		catch { /* no persisted map -- fine */ }
	}

	private async _persistMap(): Promise<void> {
		const uri = this._mapUri()
		if (!uri || !this._map) return
		await this._fileService.writeFile(uri, VSBuffer.fromString(JSON.stringify(this._map, null, 2)))
	}

	private async _fetchPapers(): Promise<LearnPaperInput[]> {
		if (this._paperCache) return this._paperCache
		const collectionKey = this._projectContext.getProject()?.collectionKey
		if (!collectionKey) {
			this._degradedNoPaper = true
			return []
		}
		try {
			const { items } = await fetchCollectionFulltext(collectionKey)
			this._degradedNoPaper = items.length === 0
			this._paperCache = items
			return items
		}
		catch {
			this._degradedNoPaper = true
			return []
		}
	}

	private _paperTexts(papers: LearnPaperInput[]): Record<string, string> {
		const out: Record<string, string> = {}
		for (const p of papers) out[p.itemKey] = p.text
		return out
	}

	async generateMap(): Promise<void> {
		const root = this._root()
		if (!root || this._phase === 'generating') return
		this._phase = 'generating'
		this._error = undefined
		this._onDidChange.fire()
		try {
			const dirTree = await this._directoryStrService.getDirectoryStrTool(root)
			const allUris = await getAllUrisInDirectory(root, SAMPLE_URI_SCAN_LIMIT, this._fileService)
			const rel = (uri: URI) => uri.path.slice(root.path.length + 1)
			const codeUris = allUris.filter(u => CODE_EXT_RE.test(u.path) && !u.path.includes('/.'))
			const knownPaths = codeUris.map(rel)
			// README and shallow entry files first, then the rest, capped
			const ranked = [...codeUris].sort((a, b) => {
				const score = (u: URI) => (/readme/i.test(u.path) ? 0 : 1) + rel(u).split('/').length
				return score(a) - score(b)
			})
			const samples: LearnSampleInput[] = []
			for (const uri of ranked.slice(0, MAX_LEARN_SAMPLE_FILES)) {
				try {
					const content = await this._fileService.readFile(uri)
					samples.push({ path: rel(uri), text: content.value.toString().slice(0, MAX_LEARN_SAMPLE_CHARS) })
				}
				catch { /* unreadable file -- skip */ }
			}
			const papers = await this._fetchPapers()
			const { system, user } = buildMapPrompt({ dirTree, samples, papers })
			const fullText = await this._sendLLM(system, user)
			const { payload, error } = parseMapResponse(fullText, {
				knownPaths,
				paperTexts: this._paperTexts(papers),
			})
			if (!payload) throw new Error(error ?? 'Map generation failed')
			this._map = {
				version: 1,
				repoRoot: root.fsPath,
				createdAt: new Date().toISOString(),
				paperItems: papers.map(p => ({ itemKey: p.itemKey, title: p.title })),
				nodes: payload.nodes.map(n => ({ ...n, status: 'unread' as LearnNodeStatus })),
				edges: payload.edges,
				readingOrder: payload.readingOrder,
				...(allUris.length >= SAMPLE_URI_SCAN_LIMIT
					? { partialCoverage: { reason: `sampled first ${SAMPLE_URI_SCAN_LIMIT} files` } }
					: {}),
			}
			await this._persistMap()
			this._phase = 'ready'
		}
		catch (e) {
			this._phase = 'error'
			this._error = e instanceof Error ? e.message : String(e)
		}
		this._onDidChange.fire()
	}

	private _sendLLM(system: string, user: string): Promise<string> {
		return new Promise<string>((resolve, reject) => {
			const settings = this._settingsService.state
			const modelSelection = settings.modelSelectionOfFeature['Chat']
			const modelSelectionOptions = {
				...(modelSelection
					? settings.optionsOfModelSelection['Chat'][modelSelection.providerName]?.[modelSelection.modelName]
					: undefined),
				reasoningEnabled: false,
			}
			let requestId: string | null = null
			const timer = setTimeout(() => {
				if (requestId) this._llmMessageService.abort(requestId)
				reject(new Error('Map generation timed out'))
			}, MAP_TIMEOUT_MS)
			requestId = this._llmMessageService.sendLLMMessage({
				messagesType: 'chatMessages',
				messages: [{ role: 'user', content: user }],
				separateSystemMessage: system,
				chatMode: null,
				modelSelection,
				modelSelectionOptions,
				overridesOfModel: settings.overridesOfModel,
				onText: () => { },
				onFinalMessage: ({ fullText }) => {
					clearTimeout(timer)
					resolve(fullText)
				},
				onError: () => {
					clearTimeout(timer)
					reject(new Error('LLM call failed'))
				},
				onAbort: () => {
					clearTimeout(timer)
					reject(new Error('Aborted'))
				},
				logging: { loggingName: 'Ahafrog Learn Map' },
			})
			if (!requestId) {
				clearTimeout(timer)
				reject(new Error('Could not start LLM call'))
			}
		})
	}

	async openNodeWalkthrough(nodeId: string): Promise<void> {
		const root = this._root()
		const node = this._map?.nodes.find(n => n.id === nodeId)
		if (!root || !node) return
		// Resume a persisted record when present
		const recordUri = URI.joinPath(root, '.ahafrog', 'learn', 'walkthroughs', `${nodeId}.json`)
		try {
			const content = await this._fileService.readFile(recordUri)
			const record = JSON.parse(content.value.toString())
			if (record?.version === 1) {
				await this._walkthroughService.startExternal(record, { skipEnrich: true })
				await this.setNodeStatus(nodeId, node.status === 'done' ? 'done' : 'reading')
				return
			}
		}
		catch { /* not persisted yet -- generate */ }
		const files: LearnFileInput[] = []
		for (const path of node.paths.slice(0, MAX_LEARN_NODE_FILES)) {
			try {
				const content = await this._fileService.readFile(URI.joinPath(root, path))
				files.push({ path, text: content.value.toString() })
			}
			catch { /* missing file -- skip */ }
		}
		if (!files.length) return
		const hunks = applyHeuristics(chunkFilesForLearn(files, nodeId))
		const papers = await this._fetchPapers()
		const record: WalkthroughRecord = {
			version: 1,
			walkthroughId: generateUuid(),
			threadId: `learn:${nodeId}`,
			messageIndex: 0,
			createdAt: new Date().toISOString(),
			dismissed: false,
			activeStepId: hunks[0]?.id ?? null,
			hunks,
			source: { kind: 'learn', nodeId },
		}
		await this._walkthroughService.startExternal(record, {
			enrichPrompt: buildLearnEnrichPrompt(hunks, papers),
			paperTexts: this._paperTexts(papers),
		})
		await this.setNodeStatus(nodeId, 'reading')
	}

	async setNodeStatus(nodeId: string, status: LearnNodeStatus): Promise<void> {
		const node = this._map?.nodes.find(n => n.id === nodeId)
		if (!node || node.status === status) return
		node.status = status
		await this._persistMap()
		this._onDidChange.fire()
	}

	async navigateCitation(citation: CitationSpec): Promise<void> {
		await postNavigateReader({
			itemKey: citation.itemKey,
			pageLabel: citation.pageLabel,
			quote: citation.quote,
		})
	}

	async exportNodeToZotero(nodeId: string): Promise<{ noteKey: string }> {
		const root = this._root()
		const node = this._map?.nodes.find(n => n.id === nodeId)
		const collectionKey = this._projectContext.getProject()?.collectionKey
		if (!root || !node || !collectionKey) {
			throw new Error('No map node or Zotero binding')
		}
		const recordUri = URI.joinPath(root, '.ahafrog', 'learn', 'walkthroughs', `${nodeId}.json`)
		const content = await this._fileService.readFile(recordUri)
		const record: WalkthroughRecord = JSON.parse(content.value.toString())
		return postLearnNote({
			collectionKey,
			title: `Learn: ${node.title}`,
			html: walkthroughToNoteHtml(record, node),
		})
	}
}

registerSingleton(IRepoLearnService, RepoLearnService, InstantiationType.Eager)
