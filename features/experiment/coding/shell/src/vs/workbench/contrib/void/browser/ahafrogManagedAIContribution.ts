/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { Disposable } from '../../../../base/common/lifecycle.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IBrowserWorkbenchEnvironmentService } from '../../../services/environment/browser/environmentService.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IVoidSettingsService } from '../common/voidSettingsService.js';
import { FeatureName } from '../common/voidSettingsTypes.js';

// When Zotero spawns the embedded coding tab it injects `ahafrogManagedAI`
// (model + endpoint) into the workbench web config; the API key stays in the
// server env. Seed Void's settings with a Zotero-managed openAICompatible
// provider + model so the chat has a usable model without the user configuring
// anything. A placeholder key is stored here -- the server overrides it with the
// real one (see node/sendLLMMessageChannel.ts).
class AhafrogManagedAIContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.ahafrogManagedAI';

	constructor(
		@IBrowserWorkbenchEnvironmentService private readonly environmentService: IBrowserWorkbenchEnvironmentService,
		@IVoidSettingsService private readonly voidSettingsService: IVoidSettingsService,
		@ILogService private readonly logService: ILogService,
	) {
		super();
		const managed = (this.environmentService.options as any)?.ahafrogManagedAI;
		// Embedded in the app: AI is set up in AhaFrog's settings, never in
		// Void's, so Void's first-run onboarding is skipped either way. It
		// used to be skipped only when a model was configured -- a new install
		// with no AI yet got Void's onboarding, whose last step will not go
		// on without a model chosen there, over the whole workbench
		if (managed && managed.managed) {
			this._skipOnboarding().catch(err => this.logService.error('[ahafrog] skip onboarding failed', err));
		}
		if (managed && managed.managed && managed.endpoint && managed.model) {
			this._seed(managed.endpoint, managed.model).catch(err => this.logService.error('[ahafrog] seed managed AI failed', err));
		}
	}

	private async _skipOnboarding(): Promise<void> {
		await this.voidSettingsService.waitForInitState;
		await this.voidSettingsService.setGlobalSetting('isOnboardingComplete', true);
	}

	private async _seed(endpoint: string, model: string): Promise<void> {
		await this.voidSettingsService.waitForInitState;
		// Filling endpoint + apiKey auto-marks the provider enabled
		// (_didFillInProviderSettings is recomputed on change).
		await this.voidSettingsService.setSettingOfProvider('openAICompatible', 'endpoint', endpoint);
		await this.voidSettingsService.setSettingOfProvider('openAICompatible', 'apiKey', 'zotero-managed');
		this.voidSettingsService.addModel('openAICompatible', model);
		const selection = { providerName: 'openAICompatible' as const, modelName: model };
		const features: FeatureName[] = ['Chat', 'Ctrl+K', 'Apply', 'SCM'];
		for (const feature of features) {
			await this.voidSettingsService.setModelSelectionOfFeature(feature, selection);
		}
		this.logService.info(`[ahafrog] seeded managed AI: ${model} @ ${endpoint}`);
	}
}

registerWorkbenchContribution2(AhafrogManagedAIContribution.ID, AhafrogManagedAIContribution, WorkbenchPhase.BlockRestore);
