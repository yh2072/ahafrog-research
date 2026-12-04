/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { EditorInput } from '../../../common/editor/editorInput.js';
import * as nls from '../../../../nls.js';
import { EditorExtensions } from '../../../common/editor.js';
import { EditorPane } from '../../../browser/parts/editor/editorPane.js';
import { IEditorGroup } from '../../../services/editor/common/editorGroupsService.js';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { IStorageService } from '../../../../platform/storage/common/storage.js';
import { Dimension } from '../../../../base/browser/dom.js';
import { EditorPaneDescriptor, IEditorPaneRegistry } from '../../../browser/editor.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { ServicesAccessor } from '../../../../editor/browser/editorExtensions.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { URI } from '../../../../base/common/uri.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { toDisposable } from '../../../../base/common/lifecycle.js';

import { mountLearnMap } from './react/out/learn-tsx/index.js'

class LearnMapInput extends EditorInput {
	static readonly ID: string = 'workbench.input.ahafrog.learnMap';

	static readonly RESOURCE = URI.from({
		scheme: 'ahafrog',
		path: 'learn-map'
	})
	readonly resource = LearnMapInput.RESOURCE;

	constructor() {
		super();
	}

	override get typeId(): string {
		return LearnMapInput.ID;
	}

	override getName(): string {
		return nls.localize('ahafrogLearnMapInputName', 'Repo Learning Map');
	}

	override getIcon() {
		return Codicon.map;
	}
}

class LearnMapPane extends EditorPane {
	static readonly ID = 'workbench.pane.ahafrog.learnMap';

	constructor(
		group: IEditorGroup,
		@ITelemetryService telemetryService: ITelemetryService,
		@IThemeService themeService: IThemeService,
		@IStorageService storageService: IStorageService,
		@IInstantiationService private readonly instantiationService: IInstantiationService
	) {
		super(LearnMapPane.ID, group, telemetryService, themeService, storageService);
	}

	protected createEditor(parent: HTMLElement): void {
		parent.style.height = '100%';
		parent.style.width = '100%';

		const elt = document.createElement('div');
		elt.style.height = '100%';
		elt.style.width = '100%';
		parent.appendChild(elt);

		this.instantiationService.invokeFunction(accessor => {
			const disposeFn = mountLearnMap(elt, accessor)?.dispose;
			this._register(toDisposable(() => disposeFn?.()));
		});
	}

	layout(_dimension: Dimension): void {
	}
}

// register the learning-map pane
Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(
	EditorPaneDescriptor.create(LearnMapPane, LearnMapPane.ID, nls.localize('ahafrogLearnMapPane', "Repo Learning Map")),
	[new SyncDescriptor(LearnMapInput)]
);

export const AHAFROG_LEARN_REPO_ACTION_ID = 'ahafrog.learnRepo'
registerAction2(class extends Action2 {
	constructor() {
		super({
			id: AHAFROG_LEARN_REPO_ACTION_ID,
			title: nls.localize2('ahafrogLearnRepo', 'Ahafrog: Learn This Repo'),
			f1: true,
			icon: Codicon.map,
		});
	}
	async run(accessor: ServicesAccessor): Promise<void> {
		const editorService = accessor.get(IEditorService);
		const instantiationService = accessor.get(IInstantiationService);

		const openEditors = editorService.findEditors(LearnMapInput.RESOURCE);
		if (openEditors.length > 0) {
			await editorService.closeEditors(openEditors);
		}
		const input = instantiationService.createInstance(LearnMapInput);
		await editorService.openEditor(input);
	}
})
