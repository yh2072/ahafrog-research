/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Disposable } from '../../../../base/common/lifecycle.js';
import { registerWorkbenchContribution2 } from '../../../common/contributions.js';
import { IBrowserWorkbenchEnvironmentService } from '../../../services/environment/browser/environmentService.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IVoidSettingsService } from '../common/voidSettingsService.js';
// When Zotero spawns the embedded coding tab it injects `ahafrogManagedAI`
// (model + endpoint) into the workbench web config; the API key stays in the
// server env. Seed Void's settings with a Zotero-managed openAICompatible
// provider + model so the chat has a usable model without the user configuring
// anything. A placeholder key is stored here -- the server overrides it with the
// real one (see node/sendLLMMessageChannel.ts).
let AhafrogManagedAIContribution = class AhafrogManagedAIContribution extends Disposable {
    static { this.ID = 'workbench.contrib.ahafrogManagedAI'; }
    constructor(environmentService, voidSettingsService, logService) {
        super();
        this.environmentService = environmentService;
        this.voidSettingsService = voidSettingsService;
        this.logService = logService;
        const managed = this.environmentService.options?.ahafrogManagedAI;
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
    async _skipOnboarding() {
        await this.voidSettingsService.waitForInitState;
        await this.voidSettingsService.setGlobalSetting('isOnboardingComplete', true);
    }
    async _seed(endpoint, model) {
        await this.voidSettingsService.waitForInitState;
        // Filling endpoint + apiKey auto-marks the provider enabled
        // (_didFillInProviderSettings is recomputed on change).
        await this.voidSettingsService.setSettingOfProvider('openAICompatible', 'endpoint', endpoint);
        await this.voidSettingsService.setSettingOfProvider('openAICompatible', 'apiKey', 'zotero-managed');
        this.voidSettingsService.addModel('openAICompatible', model);
        const selection = { providerName: 'openAICompatible', modelName: model };
        const features = ['Chat', 'Ctrl+K', 'Apply', 'SCM'];
        for (const feature of features) {
            await this.voidSettingsService.setModelSelectionOfFeature(feature, selection);
        }
        this.logService.info(`[ahafrog] seeded managed AI: ${model} @ ${endpoint}`);
    }
};
AhafrogManagedAIContribution = __decorate([
    __param(0, IBrowserWorkbenchEnvironmentService),
    __param(1, IVoidSettingsService),
    __param(2, ILogService)
], AhafrogManagedAIContribution);
registerWorkbenchContribution2(AhafrogManagedAIContribution.ID, AhafrogManagedAIContribution, 2 /* WorkbenchPhase.BlockRestore */);
