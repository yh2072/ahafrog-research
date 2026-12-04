/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { Disposable } from '../../../../base/common/lifecycle.js'
import { URI } from '../../../../base/common/uri.js'
import { VSBuffer } from '../../../../base/common/buffer.js'
import { IFileService } from '../../../../platform/files/common/files.js'
import { InstantiationType, registerSingleton } from '../../../../platform/instantiation/common/extensions.js'
import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js'
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js'
import { AgentRun } from '../common/agentRunTypes.js'
import { emptyRun, goalFromMessages, projectMessagesToEvents } from '../common/agentRunProject.js'
// Token from the cycle-free module; type-only import of the interface so no
// runtime edge into chatThreadService.js exists (see chatThreadServiceToken.ts)
import { IChatThreadService } from './chatThreadServiceToken.js'
import type { IChatThreadService as IChatThreadServiceType } from './chatThreadService.js'
import { IProjectContextService } from './projectContextService.js'
import { ICodeWalkthroughService } from './codeWalkthroughService.js'

export interface IRunRecorderService {
	readonly _serviceBrand: undefined
	ensureRunForThread(threadId: string): Promise<AgentRun>
	syncFromThread(threadId: string): Promise<void>
	getRunPath(runId: string): URI | null
	getLatestRunForThread(threadId: string): Promise<AgentRun | null>
	finalize(threadId: string, status: 'done' | 'aborted'): Promise<void>
	markExported(threadId: string, attachmentKey: string): Promise<void>
}

export const IRunRecorderService = createDecorator<IRunRecorderService>('ahafrogRunRecorderService')

export class RunRecorderService extends Disposable implements IRunRecorderService {
	readonly _serviceBrand: undefined

	/** threadId → runId */
	private readonly _runIdByThread = new Map<string, string>()

	constructor(
		@IWorkspaceContextService private readonly _workspaceContextService: IWorkspaceContextService,
		@IFileService private readonly _fileService: IFileService,
		@IChatThreadService private readonly _chatThreadService: IChatThreadServiceType,
		@IProjectContextService private readonly _projectContextService: IProjectContextService,
		@ICodeWalkthroughService private readonly _walkthroughService: ICodeWalkthroughService,
	) {
		super()
		// Thin hook: re-project whenever the current thread changes (incl. new messages)
		this._register(this._chatThreadService.onDidChangeCurrentThread(() => {
			const threadId = this._chatThreadService.state.currentThreadId
			if (threadId) {
				void this.syncFromThread(threadId).catch(() => { /* non-blocking */ })
			}
		}))
		this._register(this._walkthroughService.onDidChangeActive(() => {
			const threadId = this._chatThreadService.state.currentThreadId
			if (threadId) {
				void this.syncFromThread(threadId).catch(() => { /* non-blocking */ })
			}
		}))
	}

	private _workspaceRoot(): URI | null {
		const folders = this._workspaceContextService.getWorkspace().folders
		return folders.length ? folders[0].uri : null
	}

	getRunPath(runId: string): URI | null {
		const root = this._workspaceRoot()
		if (!root) return null
		return URI.joinPath(root, '.ahafrog', 'runs', `${runId}.json`)
	}

	async ensureRunForThread(threadId: string): Promise<AgentRun> {
		let runId = this._runIdByThread.get(threadId)
		if (!runId) {
			runId = threadId
			this._runIdByThread.set(threadId, runId)
		}
		const existing = await this._readRun(runId)
		if (existing) return existing
		const project = this._projectContextService.getProject()
		const run = emptyRun({
			runId,
			threadId,
			projectCollectionKey: project?.collectionKey ?? null,
		})
		await this._writeRun(run)
		return run
	}

	async getLatestRunForThread(threadId: string): Promise<AgentRun | null> {
		const runId = this._runIdByThread.get(threadId) || threadId
		return this._readRun(runId)
	}

	async syncFromThread(threadId: string): Promise<void> {
		const root = this._workspaceRoot()
		if (!root) return
		const thread = this._chatThreadService.state.allThreads[threadId]
		if (!thread) return

		const run = await this.ensureRunForThread(threadId)
		const messages = thread.messages || []
		const events = projectMessagesToEvents(messages)
		for (const w of this._walkthroughService.listForThread(threadId)) {
			events.push({
				id: `walkthrough-${w.walkthroughId}`,
				at: new Date().toISOString(),
				type: 'walkthrough',
				threadMessageIndex: w.messageIndex,
				summary: `Walkthrough: ${w.hunkCount} steps`,
				payload: {
					walkthroughId: w.walkthroughId,
					hunkCount: w.hunkCount,
					vizKinds: w.vizKinds,
				},
			})
		}
		run.events = events
		run.goal = goalFromMessages(messages) || run.goal
		const project = this._projectContextService.getProject()
		if (project?.collectionKey) {
			run.projectCollectionKey = project.collectionKey
		}
		const streaming = this._chatThreadService.streamState[threadId]?.isRunning
		if (!streaming && run.status === 'running' && messages.length > 0) {
			// leave as running until finalize; export can still work
		}
		await this._writeRun(run)
	}

	async finalize(threadId: string, status: 'done' | 'aborted'): Promise<void> {
		const run = await this.ensureRunForThread(threadId)
		run.status = status
		run.endedAt = new Date().toISOString()
		await this._writeRun(run)
	}

	async markExported(threadId: string, attachmentKey: string): Promise<void> {
		const run = await this.ensureRunForThread(threadId)
		run.export = {
			exportedAt: new Date().toISOString(),
			zoteroAttachmentKey: attachmentKey,
		}
		if (run.status === 'running') {
			run.status = 'done'
			run.endedAt = run.export.exportedAt
		}
		await this._writeRun(run)
	}

	private async _readRun(runId: string): Promise<AgentRun | null> {
		const path = this.getRunPath(runId)
		if (!path) return null
		try {
			if (!(await this._fileService.exists(path))) return null
			const file = await this._fileService.readFile(path)
			return JSON.parse(file.value.toString()) as AgentRun
		}
		catch {
			return null
		}
	}

	private async _writeRun(run: AgentRun): Promise<void> {
		const path = this.getRunPath(run.runId)
		if (!path) return
		const root = this._workspaceRoot()
		if (!root) return
		const runsDir = URI.joinPath(root, '.ahafrog', 'runs')
		try {
			if (!(await this._fileService.exists(runsDir))) {
				await this._fileService.createFolder(runsDir)
			}
			await this._fileService.writeFile(path, VSBuffer.fromString(JSON.stringify(run, null, '\t')))
		}
		catch (e) {
			console.warn('[Ahafrog RunRecorder] write failed', e)
		}
	}
}

registerSingleton(IRunRecorderService, RunRecorderService, InstantiationType.Eager)
