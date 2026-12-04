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
import { Event } from '../../../../base/common/event.js';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions.js';
import { IMainProcessService } from '../../../../platform/ipc/common/mainProcessService.js';
import { INativeHostService } from '../../../../platform/native/common/native.js';
import { IRemoteAgentService } from '../../../services/remote/common/remoteAgentService.js';
// Web / code-server has no Electron main process, but Void's services
// (llmMessage, metrics, update, mcp) depend on IMainProcessService to reach
// their IPC channels. In the embedded web tab we route those channels to the
// remote server connection, where the Void channels are registered
// (see vs/server/node/serverServices.ts). Without this, IMainProcessService is
// unregistered and every Void AI service fails to instantiate, leaving the chat
// view blank.
let WebMainProcessService = class WebMainProcessService {
    constructor(remoteAgentService) {
        this.remoteAgentService = remoteAgentService;
    }
    getChannel(channelName) {
        const connection = this.remoteAgentService.getConnection();
        if (!connection) {
            throw new Error(`No remote connection available to get channel '${channelName}'`);
        }
        return connection.getChannel(channelName);
    }
    registerChannel(channelName, channel) {
        const connection = this.remoteAgentService.getConnection();
        connection?.registerChannel(channelName, channel);
    }
};
WebMainProcessService = __decorate([
    __param(0, IRemoteAgentService)
], WebMainProcessService);
registerSingleton(IMainProcessService, WebMainProcessService, 1 /* InstantiationType.Delayed */);
// Void's React accessor requires INativeHostService (Electron-only). It is only
// used for `showItemInFolder` (a "reveal logs" button). Provide a no-op web stub
// so the chat/sidebar view can render; events resolve to Event.None, methods to
// async no-ops.
class WebNativeHostService {
    constructor() {
        return new Proxy({}, {
            get: (_target, prop) => {
                if (prop === '_serviceBrand') {
                    return undefined;
                }
                if (typeof prop === 'string' && /^on[A-Z]/.test(prop)) {
                    return Event.None;
                }
                return async () => undefined;
            }
        });
    }
}
registerSingleton(INativeHostService, WebNativeHostService, 1 /* InstantiationType.Delayed */);
