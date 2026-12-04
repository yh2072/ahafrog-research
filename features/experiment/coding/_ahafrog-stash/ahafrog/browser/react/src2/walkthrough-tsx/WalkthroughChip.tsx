/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import React, { useEffect, useState } from 'react';
import { useAccessor } from '../util/services.js';

export const WalkthroughChip = ({
  threadId,
  messageIndex



}: {threadId: string;messageIndex: number;}) => {
  const accessor = useAccessor();
  const wt = accessor.get('ICodeWalkthroughService');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const d = wt.onDidChangeActive(() => setTick((t) => t + 1));
    return () => d.dispose();
  }, [wt]);

  void tick;
  const record = wt.getRecordForMessage(threadId, messageIndex);
  if (!record || !record.hunks.length) return null;

  const active = wt.getActive();
  const isActive = active?.walkthroughId === record.walkthroughId && !active.dismissed;
  const n = record.hunks.length;
  const label = isActive ?
  `Walkthrough · ${n} steps` :
  `Show walkthrough (${n})`;

  return (
    <div className="ahafrog-mt-2 ahafrog-flex ahafrog-flex-wrap ahafrog-items-center ahafrog-gap-2 ahafrog-text-xs">
			<button
        type="button"
        className="ahafrog-px-2 ahafrog-py-1 ahafrog-rounded ahafrog-border ahafrog-border-ahafrog-border-2 ahafrog-bg-ahafrog-bg-2 hover:ahafrog-bg-ahafrog-bg-1"
        onClick={() => {
          if (isActive) return;
          void wt.reopen(record.walkthroughId);
        }}>

				{label}
			</button>
			{record.enrichError &&
      <span className="ahafrog-opacity-70">Couldn’t enrich</span>
      }
			{isActive &&
      <button
        type="button"
        className="ahafrog-opacity-70 hover:ahafrog-opacity-100"
        aria-label="Dismiss walkthrough"
        onClick={() => wt.dismiss()}>

					✕
				</button>
      }
		</div>);

};