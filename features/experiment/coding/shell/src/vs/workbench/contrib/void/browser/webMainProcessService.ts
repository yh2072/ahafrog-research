/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { IChannel, IServerChannel } from '../../../../base/parts/ipc/common/ipc.js';
import { Event } from '../../../../base/common/event.js';
import { registerSingleton, InstantiationType } from '../../../../platform/instantiation/common/extensions.js';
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
class WebMainProcessService implements IMainProcessService {

	declare readonly _serviceBrand: undefined;

	constructor(
		@IRemoteAgentService private readonly remoteAgentService: IRemoteAgentService
	) { }

	getChannel(channelName: string): IChannel {
		const connection = this.remoteAgentService.getConnection();
		if (!connection) {
			throw new Error(`No remote connection available to get channel '${channelName}'`);
		}
		return connection.getChannel(channelName);
	}

	registerChannel(channelName: string, channel: IServerChannel<string>): void {
		const connection = this.remoteAgentService.getConnection();
		connection?.registerChannel(channelName, channel as IServerChannel<any>);
	}
}

registerSingleton(IMainProcessService, WebMainProcessService, InstantiationType.Delayed);

// Void's React accessor requires INativeHostService (Electron-only). It is only
// used for `showItemInFolder` (a "reveal logs" button). Provide a no-op web stub
// so the chat/sidebar view can render; events resolve to Event.None, methods to
// async no-ops.
class WebNativeHostService {
	declare readonly _serviceBrand: undefined;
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
		}) as unknown as WebNativeHostService;
	}
}

registerSingleton(INativeHostService, WebNativeHostService as any, InstantiationType.Delayed);
