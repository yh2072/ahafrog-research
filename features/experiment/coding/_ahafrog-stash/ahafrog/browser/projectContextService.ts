/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { Emitter, Event } from '../../../../base/common/event.js'
import { Disposable } from '../../../../base/common/lifecycle.js'
import { URI } from '../../../../base/common/uri.js'
import { IFileService } from '../../../../platform/files/common/files.js'
import { InstantiationType, registerSingleton } from '../../../../platform/instantiation/common/extensions.js'
import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js'
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js'
import { AhafrogProjectJson } from '../common/projectContextTypes.js'

export interface IProjectContextService {
	readonly _serviceBrand: undefined
	readonly onDidChangeProject: Event<void>
	getProject(): AhafrogProjectJson | null
	reload(): Promise<void>
}

export const IProjectContextService = createDecorator<IProjectContextService>('ahafrogProjectContextService')

export class ProjectContextService extends Disposable implements IProjectContextService {
	readonly _serviceBrand: undefined

	private _project: AhafrogProjectJson | null = null
	private readonly _onDidChangeProject = this._register(new Emitter<void>())
	readonly onDidChangeProject = this._onDidChangeProject.event

	constructor(
		@IWorkspaceContextService private readonly _workspaceContextService: IWorkspaceContextService,
		@IFileService private readonly _fileService: IFileService,
	) {
		super()
		void this.reload()
		this._register(this._workspaceContextService.onDidChangeWorkspaceFolders(() => {
			void this.reload()
		}))
	}

	getProject(): AhafrogProjectJson | null {
		return this._project
	}

	async reload(): Promise<void> {
		const folders = this._workspaceContextService.getWorkspace().folders
		if (!folders.length) {
			this._setProject(null)
			return
		}
		const uri = URI.joinPath(folders[0].uri, '.ahafrog', 'project.json')
		try {
			const exists = await this._fileService.exists(uri)
			if (!exists) {
				this._setProject(null)
				return
			}
			const file = await this._fileService.readFile(uri)
			const parsed = JSON.parse(file.value.toString()) as AhafrogProjectJson
			if (!parsed || parsed.version !== 1 || !parsed.collectionKey) {
				this._setProject(null)
				return
			}
			this._setProject(parsed)
		}
		catch {
			this._setProject(null)
		}
	}

	private _setProject(p: AhafrogProjectJson | null) {
		this._project = p
		this._onDidChangeProject.fire()
	}
}

registerSingleton(IProjectContextService, ProjectContextService, InstantiationType.Eager)
