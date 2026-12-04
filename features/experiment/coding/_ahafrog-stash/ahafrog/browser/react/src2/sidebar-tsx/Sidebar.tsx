/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { useIsDark } from '../util/services.js';

import '../styles.css';
import { SidebarChat } from './SidebarChat.js';
import ErrorBoundary from './ErrorBoundary.js';
import { WalkthroughFocusCard } from '../walkthrough-tsx/WalkthroughFocusCard.js';

export const Sidebar = ({ className }: {className: string;}) => {

  const isDark = useIsDark();
  return <div
    className={`ahafrog-scope ${isDark ? "ahafrog-dark" : ""}`}
    style={{ width: '100%', height: '100%' }}>

		<div
      className={` ahafrog-w-full ahafrog-h-full ahafrog-min-h-0 ahafrog-bg-ahafrog-bg-3 ahafrog-text-ahafrog-fg-1 `}>





			<div className={`ahafrog-w-full ahafrog-h-full ahafrog-min-h-0`}>
				<ErrorBoundary>
					<SidebarChat />
				</ErrorBoundary>
			</div>
		</div>
		<ErrorBoundary>
			<WalkthroughFocusCard />
		</ErrorBoundary>
	</div>;
};