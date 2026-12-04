/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import React, { useEffect, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, X } from 'lucide-react';
import { useSettingsState } from '../util/services.js';
import { errorDetails } from '../../../../common/sendLLMMessageTypes.js';


export const ErrorDisplay = ({
  message: message_,
  fullError,
  onDismiss,
  showDismiss





}: {message: string;fullError: Error | null;onDismiss: (() => void) | null;showDismiss?: boolean;}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  const details = errorDetails(fullError);
  const isExpandable = !!details;

  const message = message_ + '';

  return (
    <div className={`ahafrog-rounded-lg ahafrog-border ahafrog-border-red-200 ahafrog-bg-red-50 ahafrog-p-4 ahafrog-overflow-auto`}>
			{/* Header */}
			<div className="ahafrog-flex ahafrog-items-start ahafrog-justify-between">
				<div className="ahafrog-flex ahafrog-gap-3">
					<AlertCircle className="ahafrog-h-5 ahafrog-w-5 ahafrog-text-red-600 ahafrog-mt-0.5" />
					<div className="ahafrog-flex-1">
						<h3 className="ahafrog-font-semibold ahafrog-text-red-800">
							{/* eg Error */}
							Error
						</h3>
						<p className="ahafrog-text-red-700 ahafrog-mt-1">
							{/* eg Something went wrong */}
							{message}
						</p>
					</div>
				</div>

				<div className="ahafrog-flex ahafrog-gap-2">
					{isExpandable &&
          <button className="ahafrog-text-red-600 hover:ahafrog-text-red-800 ahafrog-p-1 ahafrog-rounded"
          onClick={() => setIsExpanded(!isExpanded)}>

							{isExpanded ?
            <ChevronUp className="ahafrog-h-5 ahafrog-w-5" /> :

            <ChevronDown className="ahafrog-h-5 ahafrog-w-5" />
            }
						</button>
          }
					{showDismiss && onDismiss &&
          <button className="ahafrog-text-red-600 hover:ahafrog-text-red-800 ahafrog-p-1 ahafrog-rounded"
          onClick={onDismiss}>

							<X className="ahafrog-h-5 ahafrog-w-5" />
						</button>
          }
				</div>
			</div>

			{/* Expandable Details */}
			{isExpanded && details &&
      <div className="ahafrog-mt-4 ahafrog-space-y-3 ahafrog-border-t ahafrog-border-red-200 ahafrog-pt-3 ahafrog-overflow-auto">
					<div>
						<span className="ahafrog-font-semibold ahafrog-text-red-800">Full Error: </span>
						<pre className="ahafrog-text-red-700">{details}</pre>
					</div>
				</div>
      }
		</div>);

};