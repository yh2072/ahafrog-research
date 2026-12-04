/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/


import { useAccessor, useActiveURI, useIsDark, useSettingsState } from '../util/services.js';

import '../styles.css';
import { AHAFROG_CTRL_K_ACTION_ID, AHAFROG_CTRL_L_ACTION_ID } from '../../../actionIDs.js';
import { Circle, MoreVertical } from 'lucide-react';
import { useEffect, useState } from 'react';

import { AhafrogSelectionHelperProps } from '../../../../../../contrib/ahafrog/browser/ahafrogSelectionHelperWidget.js';
import { AHAFROG_OPEN_SETTINGS_ACTION_ID } from '../../../ahafrogSettingsPane.js';


export const AhafrogSelectionHelperMain = (props: AhafrogSelectionHelperProps) => {

  const isDark = useIsDark();

  return <div
    className={`ahafrog-scope ${isDark ? "ahafrog-dark" : ""}`}>

		<AhafrogSelectionHelper {...props} />
	</div>;
};



const AhafrogSelectionHelper = ({ rerenderKey }: AhafrogSelectionHelperProps) => {


  const accessor = useAccessor();
  const keybindingService = accessor.get('IKeybindingService');
  const commandService = accessor.get('ICommandService');

  const ctrlLKeybind = keybindingService.lookupKeybinding(AHAFROG_CTRL_L_ACTION_ID);
  const ctrlKKeybind = keybindingService.lookupKeybinding(AHAFROG_CTRL_K_ACTION_ID);

  const dividerHTML = <div className="ahafrog-w-[0.5px] ahafrog-bg-ahafrog-border-3"></div>;

  const [reactRerenderCount, setReactRerenderKey] = useState(rerenderKey);
  const [clickState, setClickState] = useState<'init' | 'clickedOption' | 'clickedMore'>('init');

  useEffect(() => {
    const disposable = commandService.onWillExecuteCommand((e) => {
      if (e.commandId === AHAFROG_CTRL_L_ACTION_ID || e.commandId === AHAFROG_CTRL_K_ACTION_ID) {
        setClickState('clickedOption');
      }
    });

    return () => {
      disposable.dispose();
    };
  }, [commandService, setClickState]);


  // rerender when the key changes
  if (reactRerenderCount !== rerenderKey) {
    setReactRerenderKey(rerenderKey);
    setClickState('init');
  }
  // useEffect(() => {
  // }, [rerenderKey, reactRerenderCount, setReactRerenderKey, setClickState])

  // if the user selected an option, close


  if (clickState === 'clickedOption') {
    return null;
  }

  const defaultHTML = <>
		{ctrlLKeybind &&
    <div
      className=" ahafrog-flex ahafrog-items-center ahafrog-px-2 ahafrog-py-1.5 ahafrog-cursor-pointer "



      onClick={() => {
        commandService.executeCommand(AHAFROG_CTRL_L_ACTION_ID);
        setClickState('clickedOption');
      }}>

				<span>Add to Chat</span>
				<span className="ahafrog-ml-1 ahafrog-px-1 ahafrog-rounded ahafrog-bg-[var(--vscode-keybindingLabel-background)] ahafrog-text-[var(--vscode-keybindingLabel-foreground)] ahafrog-border ahafrog-border-[var(--vscode-keybindingLabel-border)]">
					{ctrlLKeybind.getLabel()}
				</span>
			</div>
    }
		{ctrlLKeybind && ctrlKKeybind &&
    dividerHTML
    }
		{ctrlKKeybind &&
    <div
      className=" ahafrog-flex ahafrog-items-center ahafrog-px-2 ahafrog-py-1.5 ahafrog-cursor-pointer "



      onClick={() => {
        commandService.executeCommand(AHAFROG_CTRL_K_ACTION_ID);
        setClickState('clickedOption');
      }}>

				<span className="ahafrog-ml-1">Edit Inline</span>
				<span className="ahafrog-ml-1 ahafrog-px-1 ahafrog-rounded ahafrog-bg-[var(--vscode-keybindingLabel-background)] ahafrog-text-[var(--vscode-keybindingLabel-foreground)] ahafrog-border ahafrog-border-[var(--vscode-keybindingLabel-border)]">
					{ctrlKKeybind.getLabel()}
				</span>
			</div>
    }

		{dividerHTML}

		<div
      className=" ahafrog-flex ahafrog-items-center ahafrog-px-0.5 ahafrog-cursor-pointer "



      onClick={() => {
        setClickState('clickedMore');
      }}>

			<MoreVertical className="ahafrog-w-4" />
		</div>
	</>;


  const moreOptionsHTML = <>
		<div
      className=" ahafrog-flex ahafrog-items-center ahafrog-px-2 ahafrog-py-1.5 ahafrog-cursor-pointer "



      onClick={() => {
        commandService.executeCommand(AHAFROG_OPEN_SETTINGS_ACTION_ID);
        setClickState('clickedOption');
      }}>

			Disable Suggestions?
		</div>

		{dividerHTML}

		<div
      className=" ahafrog-flex ahafrog-items-center ahafrog-px-0.5 ahafrog-cursor-pointer "



      onClick={() => {
        setClickState('init');
      }}>

			<MoreVertical className="ahafrog-w-4" />
		</div>
	</>;

  return <div className=" ahafrog-pointer-events-auto ahafrog-select-none ahafrog-z-[1000] ahafrog-rounded-sm ahafrog-shadow-md ahafrog-flex ahafrog-flex-nowrap ahafrog-text-nowrap ahafrog-border ahafrog-border-ahafrog-border-3 ahafrog-bg-ahafrog-bg-2 ahafrog-transition-all ahafrog-duration-200 ">






		{clickState === 'init' ? defaultHTML :
    clickState === 'clickedMore' ? moreOptionsHTML :
    <></>
    }
	</div>;
};