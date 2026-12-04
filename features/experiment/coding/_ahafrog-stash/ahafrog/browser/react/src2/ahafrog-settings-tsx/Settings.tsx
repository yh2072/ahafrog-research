/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react'; // Added useRef import just in case it was missed, though likely already present
import { ProviderName, SettingName, displayInfoOfSettingName, providerNames, AhafrogStatefulModelInfo, customSettingNamesOfProvider, RefreshableProviderName, refreshableProviderNames, displayInfoOfProviderName, nonlocalProviderNames, localProviderNames, GlobalSettingName, featureNames, displayInfoOfFeatureName, isProviderNameDisabled, FeatureName, hasDownloadButtonsOnModelsProviderNames, subTextMdOfProviderName } from '../../../../common/ahafrogSettingsTypes.js';
import ErrorBoundary from '../sidebar-tsx/ErrorBoundary.js';
import { AhafrogButtonBgDarken, AhafrogCustomDropdownBox, AhafrogInputBox2, AhafrogSimpleInputBox, AhafrogSwitch } from '../util/inputs.js';
import { useAccessor, useIsDark, useIsOptedOut, useRefreshModelListener, useRefreshModelState, useSettingsState } from '../util/services.js';
import { X, RefreshCw, Loader2, Check, Asterisk, Plus } from 'lucide-react';
import { URI } from '../../../../../../../base/common/uri.js';
import { ModelDropdown } from './ModelDropdown.js';
import { ChatMarkdownRender } from '../markdown/ChatMarkdownRender.js';
import { WarningBox } from './WarningBox.js';
import { os } from '../../../../common/helpers/systemInfo.js';
import { IconLoading } from '../sidebar-tsx/SidebarChat.js';
import { ToolApprovalType, toolApprovalTypes } from '../../../../common/toolsServiceTypes.js';
import Severity from '../../../../../../../base/common/severity.js';
import { getModelCapabilities, modelOverrideKeys, ModelOverrides } from '../../../../common/modelCapabilities.js';
import { TransferEditorType, TransferFilesInfo } from '../../../extensionTransferTypes.js';
import { MCPServer } from '../../../../common/mcpServiceTypes.js';
import { useMCPServiceState } from '../util/services.js';
import { OPT_OUT_KEY } from '../../../../common/storageKeys.js';
import { StorageScope, StorageTarget } from '../../../../../../../platform/storage/common/storage.js';

type Tab =
'models' |
'localProviders' |
'providers' |
'featureOptions' |
'mcp' |
'general' |
'all';


const ButtonLeftTextRightOption = ({ text, leftButton }: {text: string;leftButton?: React.ReactNode;}) => {

  return <div className="ahafrog-flex ahafrog-items-center ahafrog-text-ahafrog-fg-3 ahafrog-px-3 ahafrog-py-0.5 ahafrog-rounded-sm ahafrog-overflow-hidden ahafrog-gap-2">
		{leftButton ? leftButton : null}
		<span>
			{text}
		</span>
	</div>;
};

// models
const RefreshModelButton = ({ providerName }: {providerName: RefreshableProviderName;}) => {

  const refreshModelState = useRefreshModelState();

  const accessor = useAccessor();
  const refreshModelService = accessor.get('IRefreshModelService');
  const metricsService = accessor.get('IMetricsService');

  const [justFinished, setJustFinished] = useState<null | 'finished' | 'error'>(null);

  useRefreshModelListener(
    useCallback((providerName2, refreshModelState) => {
      if (providerName2 !== providerName) return;
      const { state } = refreshModelState[providerName];
      if (!(state === 'finished' || state === 'error')) return;
      // now we know we just entered 'finished' state for this providerName
      setJustFinished(state);
      const tid = setTimeout(() => {setJustFinished(null);}, 2000);
      return () => clearTimeout(tid);
    }, [providerName])
  );

  const { state } = refreshModelState[providerName];

  const { title: providerTitle } = displayInfoOfProviderName(providerName);

  return <ButtonLeftTextRightOption

    leftButton={
    <button
      className="ahafrog-flex ahafrog-items-center"
      disabled={state === 'refreshing' || justFinished !== null}
      onClick={() => {
        refreshModelService.startRefreshingModels(providerName, { enableProviderOnSuccess: false, doNotFire: false });
        metricsService.capture('Click', { providerName, action: 'Refresh Models' });
      }}>

				{justFinished === 'finished' ? <Check className="ahafrog-stroke-green-500 ahafrog-size-3" /> :
      justFinished === 'error' ? <X className="ahafrog-stroke-red-500 ahafrog-size-3" /> :
      state === 'refreshing' ? <Loader2 className="ahafrog-size-3 ahafrog-animate-spin" /> :
      <RefreshCw className="ahafrog-size-3" />}
			</button>
    }

    text={justFinished === 'finished' ? `${providerTitle} Models are up-to-date!` :
    justFinished === 'error' ? `${providerTitle} not found!` :
    `Manually refresh ${providerTitle} models.`} />;

};

const RefreshableModels = () => {
  const settingsState = useSettingsState();


  const buttons = refreshableProviderNames.map((providerName) => {
    if (!settingsState.settingsOfProvider[providerName]._didFillInProviderSettings) return null;
    return <RefreshModelButton key={providerName} providerName={providerName} />;
  });

  return <>
		{buttons}
	</>;

};



export const AnimatedCheckmarkButton = ({ text, className }: {text?: string;className?: string;}) => {
  const [dashOffset, setDashOffset] = useState(40);

  useEffect(() => {
    const startTime = performance.now();
    const duration = 500; // 500ms animation

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const newOffset = 40 - progress * 40;

      setDashOffset(newOffset);

      if (progress < 1) {
        requestAnimationFrame(animate);
      }
    };

    const animationId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationId);
  }, []);

  return <div
    className={`ahafrog-flex ahafrog-items-center ahafrog-gap-1.5 ahafrog-w-fit ${
    className ? className : `ahafrog-px-2 ahafrog-py-0.5 ahafrog-text-xs ahafrog-text-zinc-900 ahafrog-bg-zinc-100 ahafrog-rounded-sm`} `}>


		<svg className="ahafrog-size-4" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
			<path
        d="M5 13l4 4L19 7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{
          strokeDasharray: 40,
          strokeDashoffset: dashOffset
        }} />

		</svg>
		{text}
	</div>;
};


const AddButton = ({ disabled, text = 'Add', ...props }: {disabled?: boolean;text?: React.ReactNode;} & React.ButtonHTMLAttributes<HTMLButtonElement>) => {

  return <button
    disabled={disabled}
    className={`ahafrog-bg-ahafrog-accent-primary ahafrog-px-3 ahafrog-py-1 ahafrog-text-ahafrog-accent-primary-fg ahafrog-rounded-full ${!disabled ? "hover:ahafrog-bg-ahafrog-accent-primary-hover ahafrog-cursor-pointer" : "ahafrog-opacity-50 ahafrog-cursor-not-allowed ahafrog-bg-opacity-70"}`}
    {...props}>
    {text}</button>;

};

// ConfirmButton prompts for a second click to confirm an action, cancels if clicking outside
const ConfirmButton = ({ children, onConfirm, className }: {children: React.ReactNode;onConfirm: () => void;className?: string;}) => {
  const [confirm, setConfirm] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!confirm) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setConfirm(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [confirm]);
  return (
    <div ref={ref} className={`ahafrog-inline-block`}>
			<AhafrogButtonBgDarken className={className} onClick={() => {
        if (!confirm) {
          setConfirm(true);
        } else {
          onConfirm();
          setConfirm(false);
        }
      }}>
				{confirm ? `Confirm Reset` : children}
			</AhafrogButtonBgDarken>
		</div>);

};

// ---------------- Simplified Model Settings Dialog ------------------

// keys of ModelOverrides we allow the user to override



// This new dialog replaces the verbose UI with a single JSON override box.
const SimpleModelSettingsDialog = ({
  isOpen,
  onClose,
  modelInfo




}: {isOpen: boolean;onClose: () => void;modelInfo: {modelName: string;providerName: ProviderName;type: 'autodetected' | 'custom' | 'default';} | null;}) => {
  if (!isOpen || !modelInfo) return null;

  const { modelName, providerName, type } = modelInfo;
  const accessor = useAccessor();
  const settingsState = useSettingsState();
  const mouseDownInsideModal = useRef(false); // Ref to track mousedown origin
  const settingsStateService = accessor.get('IAhafrogSettingsService');

  // current overrides and defaults
  const defaultModelCapabilities = getModelCapabilities(providerName, modelName, undefined);
  const currentOverrides = settingsState.overridesOfModel?.[providerName]?.[modelName] ?? undefined;
  const { recognizedModelName, isUnrecognizedModel } = defaultModelCapabilities;

  // Create the placeholder with the default values for allowed keys
  const partialDefaults: Partial<ModelOverrides> = {};
  for (const k of modelOverrideKeys) {if (defaultModelCapabilities[k]) partialDefaults[k] = defaultModelCapabilities[k] as any;}
  const placeholder = JSON.stringify(partialDefaults, null, 2);

  const [overrideEnabled, setOverrideEnabled] = useState<boolean>(() => !!currentOverrides);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  // reset when dialog toggles
  useEffect(() => {
    if (!isOpen) return;
    const cur = settingsState.overridesOfModel?.[providerName]?.[modelName];
    setOverrideEnabled(!!cur);
    setErrorMsg(null);
  }, [isOpen, providerName, modelName, settingsState.overridesOfModel, placeholder]);

  const onSave = async () => {
    // if disabled override, reset overrides
    if (!overrideEnabled) {
      await settingsStateService.setOverridesOfModel(providerName, modelName, undefined);
      onClose();
      return;
    }

    // enabled overrides
    // parse json
    let parsedInput: Record<string, unknown>;

    if (textAreaRef.current?.value) {
      try {
        parsedInput = JSON.parse(textAreaRef.current.value);
      } catch (e) {
        setErrorMsg('Invalid JSON');
        return;
      }
    } else {
      setErrorMsg('Invalid JSON');
      return;
    }

    // only keep allowed keys
    const cleaned: Partial<ModelOverrides> = {};
    for (const k of modelOverrideKeys) {
      if (!(k in parsedInput)) continue;
      const isEmpty = parsedInput[k] === '' || parsedInput[k] === null || parsedInput[k] === undefined;
      if (!isEmpty) {
        cleaned[k] = parsedInput[k] as any;
      }
    }
    await settingsStateService.setOverridesOfModel(providerName, modelName, cleaned);
    onClose();
  };

  const sourcecodeOverridesLink = `https://github.com/ahafrog/ahafrog/blob/2e5ecb291d33afbe4565921664fb7e183189c1c5/src/vs/workbench/contrib/ahafrog/common/modelCapabilities.ts#L146-L172`;

  return (
    <div // Backdrop
    className="ahafrog-fixed ahafrog-inset-0 ahafrog-bg-black/50 ahafrog-flex ahafrog-items-center ahafrog-justify-center ahafrog-z-[9999999]"
    onMouseDown={() => {
      mouseDownInsideModal.current = false;
    }}
    onMouseUp={() => {
      if (!mouseDownInsideModal.current) {
        onClose();
      }
      mouseDownInsideModal.current = false;
    }}>

			{/* MODAL */}
			<div
        className="ahafrog-bg-ahafrog-bg-1 ahafrog-rounded-md ahafrog-p-4 ahafrog-max-w-xl ahafrog-w-full ahafrog-shadow-xl ahafrog-overflow-y-auto ahafrog-max-h-[90vh]"
        onClick={(e) => e.stopPropagation()} // Keep stopping propagation for normal clicks inside
        onMouseDown={(e) => {
          mouseDownInsideModal.current = true;
          e.stopPropagation();
        }}>

				<div className="ahafrog-flex ahafrog-justify-between ahafrog-items-center ahafrog-mb-4">
					<h3 className="ahafrog-text-lg ahafrog-font-medium">
						Change Defaults for {modelName} ({displayInfoOfProviderName(providerName).title})
					</h3>
					<button
            onClick={onClose}
            className="ahafrog-text-ahafrog-fg-3 hover:ahafrog-text-ahafrog-fg-1">

						<X className="ahafrog-size-5" />
					</button>
				</div>

				{/* Display model recognition status */}
				<div className="ahafrog-text-sm ahafrog-text-ahafrog-fg-3 ahafrog-mb-4">
					{type === 'default' ? `${modelName} comes packaged with Ahafrog, so you shouldn't need to change these settings.` :
          isUnrecognizedModel ?
          `Model not recognized by Ahafrog.` :
          `Ahafrog recognizes ${modelName} ("${recognizedModelName}").`}
				</div>


				{/* override toggle */}
				<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-2 ahafrog-mb-4">
					<AhafrogSwitch size='xs' value={overrideEnabled} onChange={setOverrideEnabled} />
					<span className="ahafrog-text-ahafrog-fg-3 ahafrog-text-sm">Override model defaults</span>
				</div>

				{/* Informational link */}
				{overrideEnabled && <div className="ahafrog-text-sm ahafrog-text-ahafrog-fg-3 ahafrog-mb-4">
					<ChatMarkdownRender string={`See the [sourcecode](${sourcecodeOverridesLink}) for a reference on how to set this JSON (advanced).`} chatMessageLocation={undefined} />
				</div>}

				<textarea
          key={overrideEnabled + ''}
          ref={textAreaRef}
          className={`ahafrog-w-full ahafrog-min-h-[200px] ahafrog-p-2 ahafrog-rounded-sm ahafrog-border ahafrog-border-ahafrog-border-2 ahafrog-bg-ahafrog-bg-2 ahafrog-resize-none ahafrog-font-mono ahafrog-text-sm ${!overrideEnabled ? "ahafrog-text-ahafrog-fg-3" : ""}`}
          defaultValue={overrideEnabled && currentOverrides ? JSON.stringify(currentOverrides, null, 2) : placeholder}
          placeholder={placeholder}
          readOnly={!overrideEnabled} />

				{errorMsg &&
        <div className="ahafrog-text-red-500 ahafrog-mt-2 ahafrog-text-sm">{errorMsg}</div>
        }


				<div className="ahafrog-flex ahafrog-justify-end ahafrog-gap-2 ahafrog-mt-4">
					<AhafrogButtonBgDarken onClick={onClose} className="ahafrog-px-3 ahafrog-py-1">
						Cancel
					</AhafrogButtonBgDarken>
					<AhafrogButtonBgDarken
            onClick={onSave}
            className="ahafrog-px-3 ahafrog-py-1 ahafrog-bg-ahafrog-accent-primary ahafrog-text-ahafrog-accent-primary-fg ahafrog-rounded-full">

						Save
					</AhafrogButtonBgDarken>
				</div>
			</div>
		</div>);

};




export const ModelDump = ({ filteredProviders }: {filteredProviders?: ProviderName[];}) => {
  const accessor = useAccessor();
  const settingsStateService = accessor.get('IAhafrogSettingsService');
  const settingsState = useSettingsState();

  // State to track which model's settings dialog is open
  const [openSettingsModel, setOpenSettingsModel] = useState<{
    modelName: string;
    providerName: ProviderName;
    type: 'autodetected' | 'custom' | 'default';
  } | null>(null);

  // States for add model functionality
  const [isAddModelOpen, setIsAddModelOpen] = useState(false);
  const [showCheckmark, setShowCheckmark] = useState(false);
  const [userChosenProviderName, setUserChosenProviderName] = useState<ProviderName | null>(null);
  const [modelName, setModelName] = useState<string>('');
  const [errorString, setErrorString] = useState('');

  // a dump of all the enabled providers' models
  const modelDump: (AhafrogStatefulModelInfo & {providerName: ProviderName;providerEnabled: boolean;})[] = [];

  // Use either filtered providers or all providers
  const providersToShow = filteredProviders || providerNames;

  for (let providerName of providersToShow) {
    const providerSettings = settingsState.settingsOfProvider[providerName];
    // if (!providerSettings.enabled) continue
    modelDump.push(...providerSettings.models.map((model) => ({ ...model, providerName, providerEnabled: !!providerSettings._didFillInProviderSettings })));
  }

  // sort by hidden
  modelDump.sort((a, b) => {
    return Number(b.providerEnabled) - Number(a.providerEnabled);
  });

  // Add model handler
  const handleAddModel = () => {
    if (!userChosenProviderName) {
      setErrorString('Please select a provider.');
      return;
    }
    if (!modelName) {
      setErrorString('Please enter a model name.');
      return;
    }

    // Check if model already exists
    if (settingsState.settingsOfProvider[userChosenProviderName].models.find((m) => m.modelName === modelName)) {
      setErrorString(`This model already exists.`);
      return;
    }

    settingsStateService.addModel(userChosenProviderName, modelName);
    setShowCheckmark(true);
    setTimeout(() => {
      setShowCheckmark(false);
      setIsAddModelOpen(false);
      setUserChosenProviderName(null);
      setModelName('');
    }, 1500);
    setErrorString('');
  };

  return <div className="">
		{modelDump.map((m, i) => {
      const { isHidden, type, modelName, providerName, providerEnabled } = m;

      const isNewProviderName = (i > 0 ? modelDump[i - 1] : undefined)?.providerName !== providerName;

      const providerTitle = displayInfoOfProviderName(providerName).title;

      const disabled = !providerEnabled;
      const value = disabled ? false : !isHidden;

      const tooltipName =
      disabled ? `Add ${providerTitle} to enable` :
      value === true ? 'Show in Dropdown' :
      'Hide from Dropdown';



      const detailAboutModel = type === 'autodetected' ?
      <Asterisk size={14} className="ahafrog-inline-block ahafrog-align-text-top ahafrog-brightness-115 ahafrog-stroke-[2] ahafrog-text-ahafrog-accent-primary" data-tooltip-id='ahafrog-tooltip' data-tooltip-place='right' data-tooltip-content='Detected locally' /> :
      type === 'custom' ?
      <Asterisk size={14} className="ahafrog-inline-block ahafrog-align-text-top ahafrog-brightness-115 ahafrog-stroke-[2] ahafrog-text-ahafrog-accent-primary" data-tooltip-id='ahafrog-tooltip' data-tooltip-place='right' data-tooltip-content='Custom model' /> :
      undefined;

      const hasOverrides = !!settingsState.overridesOfModel?.[providerName]?.[modelName];

      return <div key={`${modelName}${providerName}`}
      className={`ahafrog-flex ahafrog-items-center ahafrog-justify-between ahafrog-gap-4 hover:ahafrog-bg-black/10 dark:hover:ahafrog-bg-gray-300/10 ahafrog-py-1 ahafrog-px-3 ahafrog-rounded-sm ahafrog-overflow-hidden ahafrog-cursor-default ahafrog-truncate ahafrog-group `}>


				{/* left part is width:full */}
				<div className={`ahafrog-flex ahafrog-flex-grow ahafrog-items-center ahafrog-gap-4`}>
					<span className="ahafrog-w-full ahafrog-max-w-32">{isNewProviderName ? providerTitle : ''}</span>
					<span className="ahafrog-w-fit ahafrog-max-w-[400px] ahafrog-truncate">{modelName}</span>
				</div>

				{/* right part is anything that fits */}
				<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-2 ahafrog-w-fit">

					{/* Advanced Settings button (gear). Hide entirely when provider/model disabled. */}
					{disabled ? null :
          <div className="ahafrog-w-5 ahafrog-flex ahafrog-items-center ahafrog-justify-center">
							<button
              onClick={() => {setOpenSettingsModel({ modelName, providerName, type });}}
              data-tooltip-id='ahafrog-tooltip'
              data-tooltip-place='right'
              data-tooltip-content='Advanced Settings'
              className={`${hasOverrides ? "" : "ahafrog-opacity-0 group-hover:ahafrog-opacity-100"} ahafrog-transition-opacity`}>

								<Plus size={12} className="ahafrog-text-ahafrog-fg-3 ahafrog-opacity-50" />
							</button>
						</div>
          }

					{/* Blue star */}
					{detailAboutModel}


					{/* Switch */}
					<AhafrogSwitch
            value={value}
            onChange={() => {settingsStateService.toggleModelHidden(providerName, modelName);}}
            disabled={disabled}
            size='sm'

            data-tooltip-id='ahafrog-tooltip'
            data-tooltip-place='right'
            data-tooltip-content={tooltipName} />


					{/* X button */}
					<div className={`ahafrog-w-5 ahafrog-flex ahafrog-items-center ahafrog-justify-center`}>
						{type === 'default' || type === 'autodetected' ? null : <button
              onClick={() => {settingsStateService.deleteModel(providerName, modelName);}}
              data-tooltip-id='ahafrog-tooltip'
              data-tooltip-place='right'
              data-tooltip-content='Delete'
              className={`${hasOverrides ? "" : "ahafrog-opacity-0 group-hover:ahafrog-opacity-100"} ahafrog-transition-opacity`}>

							<X size={12} className="ahafrog-text-ahafrog-fg-3 ahafrog-opacity-50" />
						</button>}
					</div>
				</div>
			</div>;
    })}

		{/* Add Model Section */}
		{showCheckmark ?
    <div className="ahafrog-mt-4">
				<AnimatedCheckmarkButton text='Added' className="ahafrog-bg-ahafrog-accent-primary ahafrog-text-ahafrog-accent-primary-fg ahafrog-px-3 ahafrog-py-1 ahafrog-rounded-full" />
			</div> :
    isAddModelOpen ?
    <div className="ahafrog-mt-4">
				<form className="ahafrog-flex ahafrog-items-center ahafrog-gap-2">

					{/* Provider dropdown */}
					<ErrorBoundary>
						<AhafrogCustomDropdownBox
            options={providersToShow}
            selectedOption={userChosenProviderName}
            onChangeOption={(pn) => setUserChosenProviderName(pn)}
            getOptionDisplayName={(pn) => pn ? displayInfoOfProviderName(pn).title : 'Provider Name'}
            getOptionDropdownName={(pn) => pn ? displayInfoOfProviderName(pn).title : 'Provider Name'}
            getOptionsEqual={(a, b) => a === b}
            className="ahafrog-max-w-32 ahafrog-mx-2 ahafrog-w-full ahafrog-resize-none ahafrog-bg-ahafrog-bg-1 ahafrog-text-ahafrog-fg-1 placeholder:ahafrog-text-ahafrog-fg-3 ahafrog-border ahafrog-border-ahafrog-border-2 focus:ahafrog-border-ahafrog-border-1 ahafrog-py-1 ahafrog-px-2 ahafrog-rounded"
            arrowTouchesText={false} />

					</ErrorBoundary>

					{/* Model name input */}
					<ErrorBoundary>
						<AhafrogSimpleInputBox
            value={modelName}
            compact={true}
            onChangeValue={setModelName}
            placeholder='Model Name'
            className="ahafrog-max-w-32" />

					</ErrorBoundary>

					{/* Add button */}
					<ErrorBoundary>
						<AddButton
            type='button'
            disabled={!modelName || !userChosenProviderName}
            onClick={handleAddModel} />

					</ErrorBoundary>

					{/* X button to cancel */}
					<button
          type="button"
          onClick={() => {
            setIsAddModelOpen(false);
            setErrorString('');
            setModelName('');
            setUserChosenProviderName(null);
          }}
          className="ahafrog-text-ahafrog-fg-4">

						<X className="ahafrog-size-4" />
					</button>
				</form>

				{errorString &&
      <div className="ahafrog-text-red-500 ahafrog-truncate ahafrog-whitespace-nowrap ahafrog-mt-1">
						{errorString}
					</div>
      }
			</div> :

    <div
      className="ahafrog-text-ahafrog-fg-4 ahafrog-flex ahafrog-flex-nowrap ahafrog-text-nowrap ahafrog-items-center hover:ahafrog-brightness-110 ahafrog-cursor-pointer ahafrog-mt-4"
      onClick={() => setIsAddModelOpen(true)}>

				<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-1">
					<Plus size={16} />
					<span>Add a model</span>
				</div>
			</div>
    }

		{/* Model Settings Dialog */}
		<SimpleModelSettingsDialog
      isOpen={openSettingsModel !== null}
      onClose={() => setOpenSettingsModel(null)}
      modelInfo={openSettingsModel} />

	</div>;
};



// providers

const ProviderSetting = ({ providerName, settingName, subTextMd }: {providerName: ProviderName;settingName: SettingName;subTextMd: React.ReactNode;}) => {

  const { title: settingTitle, placeholder, isPasswordField } = displayInfoOfSettingName(providerName, settingName);

  const accessor = useAccessor();
  const ahafrogSettingsService = accessor.get('IAhafrogSettingsService');
  const settingsState = useSettingsState();

  const settingValue = settingsState.settingsOfProvider[providerName][settingName] as string; // this should always be a string in this component
  if (typeof settingValue !== 'string') {
    console.log('Error: Provider setting had a non-string value.');
    return;
  }

  // Zotero-managed embed: the real key is a server-side secret (seeded value
  // is a placeholder) -- show a note instead of an editable key field
  if (providerName === 'openAICompatible' && settingName === 'apiKey' && settingValue === 'zotero-managed') {
    return <div className="ahafrog-my-1 ahafrog-py-1 ahafrog-px-3 ahafrog-opacity-50 ahafrog-text-sm">Managed by Zotero</div>;
  }

  // Create a stable callback reference using useCallback with proper dependencies
  const handleChangeValue = useCallback((newVal: string) => {
    ahafrogSettingsService.setSettingOfProvider(providerName, settingName, newVal);
  }, [ahafrogSettingsService, providerName, settingName]);

  return <ErrorBoundary>
		<div className="ahafrog-my-1">
			<AhafrogSimpleInputBox
        value={settingValue}
        onChangeValue={handleChangeValue}
        placeholder={`${settingTitle} (${placeholder})`}
        passwordBlur={isPasswordField}
        compact={true} />

			{!subTextMd ? null : <div className="ahafrog-py-1 ahafrog-px-3 ahafrog-opacity-50 ahafrog-text-sm">
				{subTextMd}
			</div>}
		</div>
	</ErrorBoundary>;
};

// const OldSettingsForProvider = ({ providerName, showProviderTitle }: { providerName: ProviderName, showProviderTitle: boolean }) => {
// 	const ahafrogSettingsState = useSettingsState()

// 	const needsModel = isProviderNameDisabled(providerName, ahafrogSettingsState) === 'addModel'

// 	// const accessor = useAccessor()
// 	// const ahafrogSettingsService = accessor.get('IAhafrogSettingsService')

// 	// const { enabled } = ahafrogSettingsState.settingsOfProvider[providerName]
// 	const settingNames = customSettingNamesOfProvider(providerName)

// 	const { title: providerTitle } = displayInfoOfProviderName(providerName)

// 	return <div className='my-4'>

// 		<div className='flex items-center w-full gap-4'>
// 			{showProviderTitle && <h3 className='text-xl truncate'>{providerTitle}</h3>}

// 			{/* enable provider switch */}
// 			{/* <AhafrogSwitch
// 				value={!!enabled}
// 				onChange={
// 					useCallback(() => {
// 						const enabledRef = ahafrogSettingsService.state.settingsOfProvider[providerName].enabled
// 						ahafrogSettingsService.setSettingOfProvider(providerName, 'enabled', !enabledRef)
// 					}, [ahafrogSettingsService, providerName])}
// 				size='sm+'
// 			/> */}
// 		</div>

// 		<div className='px-0'>
// 			{/* settings besides models (e.g. api key) */}
// 			{settingNames.map((settingName, i) => {
// 				return <ProviderSetting key={settingName} providerName={providerName} settingName={settingName} />
// 			})}

// 			{needsModel ?
// 				providerName === 'ollama' ?
// 					<WarningBox text={`Please install an Ollama model. We'll auto-detect it.`} />
// 					: <WarningBox text={`Please add a model for ${providerTitle} (Models section).`} />
// 				: null}
// 		</div>
// 	</div >
// }


export const SettingsForProvider = ({ providerName, showProviderTitle, showProviderSuggestions }: {providerName: ProviderName;showProviderTitle: boolean;showProviderSuggestions: boolean;}) => {
  const ahafrogSettingsState = useSettingsState();

  const needsModel = isProviderNameDisabled(providerName, ahafrogSettingsState) === 'addModel';

  // const accessor = useAccessor()
  // const ahafrogSettingsService = accessor.get('IAhafrogSettingsService')

  // const { enabled } = ahafrogSettingsState.settingsOfProvider[providerName]
  const settingNames = customSettingNamesOfProvider(providerName);

  const { title: providerTitle } = displayInfoOfProviderName(providerName);

  return <div>

		<div className="ahafrog-flex ahafrog-items-center ahafrog-w-full ahafrog-gap-4">
			{showProviderTitle && <h3 className="ahafrog-text-xl ahafrog-truncate">{providerTitle}</h3>}

			{/* enable provider switch */}
			{/* <AhafrogSwitch
        value={!!enabled}
        onChange={
        	useCallback(() => {
        		const enabledRef = ahafrogSettingsService.state.settingsOfProvider[providerName].enabled
        		ahafrogSettingsService.setSettingOfProvider(providerName, 'enabled', !enabledRef)
        	}, [ahafrogSettingsService, providerName])}
        size='sm+'
        /> */}
		</div>

		<div className="ahafrog-px-0">
			{/* settings besides models (e.g. api key) */}
			{settingNames.map((settingName, i) => {

        return <ProviderSetting
          key={settingName}
          providerName={providerName}
          settingName={settingName}
          subTextMd={i !== settingNames.length - 1 ? null :
          <ChatMarkdownRender string={subTextMdOfProviderName(providerName)} chatMessageLocation={undefined} />} />;

      })}

			{showProviderSuggestions && needsModel ?
      providerName === 'ollama' ?
      <WarningBox className="ahafrog-pl-2 ahafrog-mb-4" text={`Please install an Ollama model. We'll auto-detect it.`} /> :
      <WarningBox className="ahafrog-pl-2 ahafrog-mb-4" text={`Please add a model for ${providerTitle} (Models section).`} /> :
      null}
		</div>
	</div>;
};


export const AhafrogProviderSettings = ({ providerNames }: {providerNames: ProviderName[];}) => {
  return <>
		{providerNames.map((providerName) =>
    <SettingsForProvider key={providerName} providerName={providerName} showProviderTitle={true} showProviderSuggestions={true} />
    )}
	</>;
};


type TabName = 'models' | 'general';
export const AutoDetectLocalModelsToggle = () => {
  const settingName: GlobalSettingName = 'autoRefreshModels';

  const accessor = useAccessor();
  const ahafrogSettingsService = accessor.get('IAhafrogSettingsService');
  const metricsService = accessor.get('IMetricsService');

  const ahafrogSettingsState = useSettingsState();

  // right now this is just `enabled_autoRefreshModels`
  const enabled = ahafrogSettingsState.globalSettings[settingName];

  return <ButtonLeftTextRightOption
    leftButton={<AhafrogSwitch
      size='xxs'
      value={enabled}
      onChange={(newVal) => {
        ahafrogSettingsService.setGlobalSetting(settingName, newVal);
        metricsService.capture('Click', { action: 'Autorefresh Toggle', settingName, enabled: newVal });
      }} />
    }
    text={`Automatically detect local providers and models (${refreshableProviderNames.map((providerName) => displayInfoOfProviderName(providerName).title).join(', ')}).`} />;



};

export const AIInstructionsBox = () => {
  const accessor = useAccessor();
  const ahafrogSettingsService = accessor.get('IAhafrogSettingsService');
  const ahafrogSettingsState = useSettingsState();
  return <AhafrogInputBox2
    className="ahafrog-min-h-[81px] ahafrog-p-3 ahafrog-rounded-sm"
    initValue={ahafrogSettingsState.globalSettings.aiInstructions}
    placeholder={`Do not change my indentation or delete my comments. When writing TS or JS, do not add ;'s. Write new code using Rust if possible. `}
    multiline
    onChangeText={(newText) => {
      ahafrogSettingsService.setGlobalSetting('aiInstructions', newText);
    }} />;

};

const FastApplyMethodDropdown = () => {
  const accessor = useAccessor();
  const ahafrogSettingsService = accessor.get('IAhafrogSettingsService');

  const options = useMemo(() => [true, false], []);

  const onChangeOption = useCallback((newVal: boolean) => {
    ahafrogSettingsService.setGlobalSetting('enableFastApply', newVal);
  }, [ahafrogSettingsService]);

  return <AhafrogCustomDropdownBox
    className="ahafrog-text-xs ahafrog-text-ahafrog-fg-3 ahafrog-bg-ahafrog-bg-1 ahafrog-border ahafrog-border-ahafrog-border-1 ahafrog-rounded ahafrog-p-0.5 ahafrog-px-1"
    options={options}
    selectedOption={ahafrogSettingsService.state.globalSettings.enableFastApply}
    onChangeOption={onChangeOption}
    getOptionDisplayName={(val) => val ? 'Fast Apply' : 'Slow Apply'}
    getOptionDropdownName={(val) => val ? 'Fast Apply' : 'Slow Apply'}
    getOptionDropdownDetail={(val) => val ? 'Output Search/Replace blocks' : 'Rewrite whole files'}
    getOptionsEqual={(a, b) => a === b} />;


};


export const OllamaSetupInstructions = ({ sayWeAutoDetect }: {sayWeAutoDetect?: boolean;}) => {
  return <div className="prose-p:ahafrog-my-0 prose-ol:ahafrog-list-decimal prose-p:ahafrog-py-0 prose-ol:ahafrog-my-0 prose-ol:ahafrog-py-0 prose-span:ahafrog-my-0 prose-span:ahafrog-py-0 ahafrog-text-ahafrog-fg-3 ahafrog-text-sm ahafrog-list-decimal ahafrog-select-text">
		<div className=""><ChatMarkdownRender string={`Ollama Setup Instructions`} chatMessageLocation={undefined} /></div>
		<div className=" ahafrog-pl-6"><ChatMarkdownRender string={`1. Download [Ollama](https://ollama.com/download).`} chatMessageLocation={undefined} /></div>
		<div className=" ahafrog-pl-6"><ChatMarkdownRender string={`2. Open your terminal.`} chatMessageLocation={undefined} /></div>
		<div
      className="ahafrog-pl-6 ahafrog-flex ahafrog-items-center ahafrog-w-fit"
      data-tooltip-id='ahafrog-tooltip-ollama-settings'>

			<ChatMarkdownRender string={`3. Run \`ollama pull your_model\` to install a model.`} chatMessageLocation={undefined} />
		</div>
		{sayWeAutoDetect && <div className=" ahafrog-pl-6"><ChatMarkdownRender string={`Ahafrog automatically detects locally running models and enables them.`} chatMessageLocation={undefined} /></div>}
	</div>;
};


const RedoOnboardingButton = ({ className }: {className?: string;}) => {
  const accessor = useAccessor();
  const ahafrogSettingsService = accessor.get('IAhafrogSettingsService');
  return <div
    className={`ahafrog-text-ahafrog-fg-4 ahafrog-flex ahafrog-flex-nowrap ahafrog-text-nowrap ahafrog-items-center hover:ahafrog-brightness-110 ahafrog-cursor-pointer ${className}`}
    onClick={() => {ahafrogSettingsService.setGlobalSetting('isOnboardingComplete', false);}}>

		See onboarding screen?
	</div>;

};







export const ToolApprovalTypeSwitch = ({ approvalType, size, desc }: {approvalType: ToolApprovalType;size: "xxs" | "xs" | "sm" | "sm+" | "md";desc: string;}) => {
  const accessor = useAccessor();
  const ahafrogSettingsService = accessor.get('IAhafrogSettingsService');
  const ahafrogSettingsState = useSettingsState();
  const metricsService = accessor.get('IMetricsService');

  const onToggleAutoApprove = useCallback((approvalType: ToolApprovalType, newValue: boolean) => {
    ahafrogSettingsService.setGlobalSetting('autoApprove', {
      ...ahafrogSettingsService.state.globalSettings.autoApprove,
      [approvalType]: newValue
    });
    metricsService.capture('Tool Auto-Accept Toggle', { enabled: newValue });
  }, [ahafrogSettingsService, metricsService]);

  return <>
		<AhafrogSwitch
      size={size}
      value={ahafrogSettingsState.globalSettings.autoApprove[approvalType] ?? false}
      onChange={(newVal) => onToggleAutoApprove(approvalType, newVal)} />

		<span className="ahafrog-text-ahafrog-fg-3 ahafrog-text-xs">{desc}</span>
	</>;
};



export const OneClickSwitchButton = ({ fromEditor = 'VS Code', className = '' }: {fromEditor?: TransferEditorType;className?: string;}) => {
  const accessor = useAccessor();
  const extensionTransferService = accessor.get('IExtensionTransferService');

  const [transferState, setTransferState] = useState<{type: 'done';error?: string;} | {type: 'loading' | 'justfinished';}>({ type: 'done' });



  const onClick = async () => {
    if (transferState.type !== 'done') return;

    setTransferState({ type: 'loading' });

    const errAcc = await extensionTransferService.transferExtensions(os, fromEditor);

    // Even if some files were missing, consider it a success if no actual errors occurred
    const hadError = !!errAcc;
    if (hadError) {
      setTransferState({ type: 'done', error: errAcc });
    } else
    {
      setTransferState({ type: 'justfinished' });
      setTimeout(() => {setTransferState({ type: 'done' });}, 3000);
    }
  };

  return <>
		<AhafrogButtonBgDarken className={`ahafrog-max-w-48 ahafrog-p-4 ${className}`} disabled={transferState.type !== 'done'} onClick={onClick}>
			{transferState.type === 'done' ? `Transfer from ${fromEditor}` :
      transferState.type === 'loading' ? <span className="ahafrog-text-nowrap ahafrog-flex ahafrog-flex-nowrap">Transferring<IconLoading /></span> :
      transferState.type === 'justfinished' ? <AnimatedCheckmarkButton text='Settings Transferred' className="ahafrog-bg-none" /> :
      null
      }
		</AhafrogButtonBgDarken>
		{transferState.type === 'done' && transferState.error ? <WarningBox text={transferState.error} /> : null}
	</>;
};


// full settings

// MCP Server component
const MCPServerComponent = ({ name, server }: {name: string;server: MCPServer;}) => {
  const accessor = useAccessor();
  const mcpService = accessor.get('IMCPService');

  const ahafrogSettings = useSettingsState();
  const isOn = ahafrogSettings.mcpUserStateOfName[name]?.isOn;

  const removeUniquePrefix = (name: string) => name.split('_').slice(1).join('_');

  return (
    <div className="ahafrog-border ahafrog-border-ahafrog-border-2 ahafrog-bg-ahafrog-bg-1 ahafrog-py-3 ahafrog-px-4 ahafrog-rounded-sm ahafrog-my-2">
			<div className="ahafrog-flex ahafrog-items-center ahafrog-justify-between">
				{/* Left side - status and name */}
				<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-2">
					{/* Status indicator */}
					<div className={`ahafrog-w-2 ahafrog-h-2 ahafrog-rounded-full ${
          server.status === 'success' ? "ahafrog-bg-green-500" :
          server.status === 'error' ? "ahafrog-bg-red-500" :
          server.status === 'loading' ? "ahafrog-bg-yellow-500" :
          server.status === 'offline' ? "ahafrog-bg-ahafrog-fg-3" : ""} `}>

          </div>

					{/* Server name */}
					<div className="ahafrog-text-sm ahafrog-font-medium ahafrog-text-ahafrog-fg-1">{name}</div>
				</div>

				{/* Right side - power toggle switch */}
				<AhafrogSwitch
          value={isOn ?? false}
          size='xs'
          disabled={server.status === 'error'}
          onChange={() => mcpService.toggleServerIsOn(name, !isOn)} />

			</div>

			{/* Tools section */}
			{isOn &&
      <div className="ahafrog-mt-3">
					<div className="ahafrog-flex ahafrog-flex-wrap ahafrog-gap-2 ahafrog-max-h-32 ahafrog-overflow-y-auto">
						{(server.tools ?? []).length > 0 ?
          (server.tools ?? []).map((tool: {name: string;description?: string;}) =>
          <span
            key={tool.name}
            className="ahafrog-px-2 ahafrog-py-0.5 ahafrog-bg-ahafrog-bg-2 ahafrog-text-ahafrog-fg-3 ahafrog-rounded-sm ahafrog-text-xs"

            data-tooltip-id='ahafrog-tooltip'
            data-tooltip-content={tool.description || ''}
            data-tooltip-class-name='ahafrog-max-w-[300px]'>

									{removeUniquePrefix(tool.name)}
								</span>
          ) :

          <span className="ahafrog-text-xs ahafrog-text-ahafrog-fg-3">No tools available</span>
          }
					</div>
				</div>
      }

			{/* Command badge */}
			{isOn && server.command &&
      <div className="ahafrog-mt-3">
					<div className="ahafrog-text-xs ahafrog-text-ahafrog-fg-3 ahafrog-mb-1">Command:</div>
					<div className="ahafrog-px-2 ahafrog-py-1 ahafrog-bg-ahafrog-bg-2 ahafrog-text-xs ahafrog-font-mono ahafrog-overflow-x-auto ahafrog-whitespace-nowrap ahafrog-text-ahafrog-fg-2 ahafrog-rounded-sm">
						{server.command}
					</div>
				</div>
      }

			{/* Error message if present */}
			{server.error &&
      <div className="ahafrog-mt-3">
					<WarningBox text={server.error} />
				</div>
      }
		</div>);

};

// Main component that renders the list of servers
const MCPServersList = () => {
  const mcpServiceState = useMCPServiceState();

  let content: React.ReactNode;
  if (mcpServiceState.error) {
    content = <div className="ahafrog-text-ahafrog-fg-3 ahafrog-text-sm ahafrog-mt-2">
			{mcpServiceState.error}
		</div>;
  } else
  {
    const entries = Object.entries(mcpServiceState.mcpServerOfName);
    if (entries.length === 0) {
      content = <div className="ahafrog-text-ahafrog-fg-3 ahafrog-text-sm ahafrog-mt-2">
				No servers found
			</div>;
    } else
    {
      content = entries.map(([name, server]) =>
      <MCPServerComponent key={name} name={name} server={server} />
      );
    }
  }

  return <div className="ahafrog-my-2">{content}</div>;
};

export const Settings = () => {
  const isDark = useIsDark();
  // ─── sidebar nav ──────────────────────────
  const [selectedSection, setSelectedSection] =
  useState<Tab>('models');

  const navItems: {tab: Tab;label: string;}[] = [
  { tab: 'models', label: 'Models' },
  { tab: 'localProviders', label: 'Local Providers' },
  { tab: 'providers', label: 'Main Providers' },
  { tab: 'featureOptions', label: 'Feature Options' },
  { tab: 'general', label: 'General' },
  { tab: 'mcp', label: 'MCP' },
  { tab: 'all', label: 'All Settings' }];

  const shouldShowTab = (tab: Tab) => selectedSection === 'all' || selectedSection === tab;
  const accessor = useAccessor();
  const commandService = accessor.get('ICommandService');
  const environmentService = accessor.get('IEnvironmentService');
  const nativeHostService = accessor.get('INativeHostService');
  const settingsState = useSettingsState();
  const ahafrogSettingsService = accessor.get('IAhafrogSettingsService');
  const chatThreadsService = accessor.get('IChatThreadService');
  const notificationService = accessor.get('INotificationService');
  const mcpService = accessor.get('IMCPService');
  const storageService = accessor.get('IStorageService');
  const metricsService = accessor.get('IMetricsService');
  const isOptedOut = useIsOptedOut();

  const onDownload = (t: 'Chats' | 'Settings') => {
    let dataStr: string;
    let downloadName: string;
    if (t === 'Chats') {
      // Export chat threads
      dataStr = JSON.stringify(chatThreadsService.state, null, 2);
      downloadName = 'ahafrog-chats.json';
    } else
    if (t === 'Settings') {
      // Export user settings
      dataStr = JSON.stringify(ahafrogSettingsService.state, null, 2);
      downloadName = 'ahafrog-settings.json';
    } else
    {
      dataStr = '';
      downloadName = '';
    }

    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadName;
    a.click();
    URL.revokeObjectURL(url);
  };


  // Add file input refs
  const fileInputSettingsRef = useRef<HTMLInputElement>(null);
  const fileInputChatsRef = useRef<HTMLInputElement>(null);

  const [s, ss] = useState(0);

  const handleUpload = (t: 'Chats' | 'Settings') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    const file = files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const json = JSON.parse(reader.result as string);

        if (t === 'Chats') {
          chatThreadsService.dangerousSetState(json as any);
        } else
        if (t === 'Settings') {
          ahafrogSettingsService.dangerousSetState(json as any);
        }

        notificationService.info(`${t} imported successfully!`);
      } catch (err) {
        notificationService.notify({ message: `Failed to import ${t}`, source: err + '', severity: Severity.Error });
      }
    };
    reader.readAsText(file);
    e.target.value = '';

    ss((s) => s + 1);
  };


  return (
    <div className={`ahafrog-scope ${isDark ? "ahafrog-dark" : ""}`} style={{ height: '100%', width: '100%', overflow: 'auto' }}>
			<div className="ahafrog-flex ahafrog-flex-col md:ahafrog-flex-row ahafrog-w-full ahafrog-gap-6 ahafrog-max-w-[900px] ahafrog-mx-auto ahafrog-mb-32" style={{ minHeight: '80vh' }}>
				{/* ──────────────  SIDEBAR  ────────────── */}

				<aside className="md:ahafrog-w-1/4 ahafrog-w-full ahafrog-p-6 ahafrog-shrink-0 ahafrog-rounded-lg">
					{/* vertical tab list */}
					<div className="ahafrog-flex ahafrog-flex-col ahafrog-gap-2 ahafrog-mt-12">
						{navItems.map(({ tab, label }) =>
            <button
              key={tab}
              onClick={() => {
                if (tab === 'all') {
                  setSelectedSection('all');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                } else {
                  setSelectedSection(tab);
                }
              }}
              className={` ahafrog-py-2 ahafrog-px-4 ahafrog-rounded-full ahafrog-text-left ahafrog-transition-all ahafrog-duration-200 ${

              selectedSection === tab ? "ahafrog-bg-ahafrog-accent-primary/80 ahafrog-text-ahafrog-accent-primary-fg ahafrog-font-medium ahafrog-shadow-sm" : "ahafrog-bg-ahafrog-bg-2/90 hover:ahafrog-bg-ahafrog-bg-2 ahafrog-text-ahafrog-fg-1"} `}>




								{label}
							</button>
            )}
					</div>
				</aside>

				{/* ───────────── MAIN PANE ───────────── */}
				<main className="ahafrog-flex-1 ahafrog-p-6 ahafrog-select-none">



					<div className="ahafrog-max-w-3xl">

						<h1 className="ahafrog-text-2xl ahafrog-w-full">{`Ahafrog's Settings`}</h1>

						<div className="ahafrog-w-full ahafrog-h-[1px] ahafrog-my-2" />

						{/* Models section (formerly FeaturesTab) */}
						<ErrorBoundary>
							<RedoOnboardingButton />
						</ErrorBoundary>

						<div className="ahafrog-w-full ahafrog-h-[1px] ahafrog-my-4" />

						{/* All sections in flex container with gap-12 */}
						<div className="ahafrog-flex ahafrog-flex-col ahafrog-gap-12">
							{/* Models section (formerly FeaturesTab) */}
							<div className={shouldShowTab('models') ? `` : "ahafrog-hidden"}>
								<ErrorBoundary>
									{/* Zotero-managed embed: the chat provider is configured by
                       Zotero (sentinel key), surface that state up front */}
									{settingsState.settingsOfProvider.openAICompatible.apiKey === 'zotero-managed' ?
                  <div className="ahafrog-mb-6 ahafrog-px-4 ahafrog-py-3 ahafrog-rounded-lg ahafrog-bg-ahafrog-bg-2/90 ahafrog-border ahafrog-border-ahafrog-border-3">
											<div className="ahafrog-font-medium">Managed by Zotero</div>
											<div className="ahafrog-text-sm ahafrog-text-ahafrog-fg-3 ahafrog-mt-1">
												{`Chat model ${settingsState.settingsOfProvider.openAICompatible.models[0]?.modelName ?? ''} comes from Zotero's AI settings. Change it in Zotero, then use "Retry server" in the context rail. Providers added below work as extras.`}
											</div>
										</div> :
                  null}
									<h2 className={`ahafrog-text-3xl ahafrog-mb-2`}>Models</h2>
									<ModelDump />
									<div className="ahafrog-w-full ahafrog-h-[1px] ahafrog-my-4" />
									<AutoDetectLocalModelsToggle />
									<RefreshableModels />
								</ErrorBoundary>
							</div>

							{/* Local Providers section */}
							<div className={shouldShowTab('localProviders') ? `` : "ahafrog-hidden"}>
								<ErrorBoundary>
									<h2 className={`ahafrog-text-3xl ahafrog-mb-2`}>Local Providers</h2>
									<h3 className={`ahafrog-text-ahafrog-fg-3 ahafrog-mb-2`}>{`Ahafrog can access any model that you host locally. We automatically detect your local models by default.`}</h3>

									<div className="ahafrog-opacity-80 ahafrog-mb-4">
										<OllamaSetupInstructions sayWeAutoDetect={true} />
									</div>

									<AhafrogProviderSettings providerNames={localProviderNames} />
								</ErrorBoundary>
							</div>

							{/* Main Providers section */}
							<div className={shouldShowTab('providers') ? `` : "ahafrog-hidden"}>
								<ErrorBoundary>
									<h2 className={`ahafrog-text-3xl ahafrog-mb-2`}>Main Providers</h2>
									<h3 className={`ahafrog-text-ahafrog-fg-3 ahafrog-mb-2`}>{`Ahafrog can access models from Anthropic, OpenAI, OpenRouter, and more.`}</h3>

									<AhafrogProviderSettings providerNames={nonlocalProviderNames} />
								</ErrorBoundary>
							</div>

							{/* Feature Options section */}
							<div className={shouldShowTab('featureOptions') ? `` : "ahafrog-hidden"}>
								<ErrorBoundary>
									<h2 className={`ahafrog-text-3xl ahafrog-mb-2`}>Feature Options</h2>

									<div className="ahafrog-flex ahafrog-flex-col ahafrog-gap-y-8 ahafrog-my-4">
										<ErrorBoundary>
											{/* FIM */}
											<div>
												<h4 className={`ahafrog-text-base`}>{displayInfoOfFeatureName('Autocomplete')}</h4>
												<div className="ahafrog-text-sm ahafrog-text-ahafrog-fg-3 ahafrog-mt-1">
													<span>
														Experimental.{' '}
													</span>
													<span
                            className="hover:ahafrog-brightness-110"
                            data-tooltip-id='ahafrog-tooltip'
                            data-tooltip-content='We recommend using the largest qwen2.5-coder model you can with Ollama (try qwen2.5-coder:3b).'
                            data-tooltip-class-name='ahafrog-max-w-[20px]'>

														Only works with FIM models.*
													</span>
												</div>

												<div className="ahafrog-my-2">
													{/* Enable Switch */}
													<ErrorBoundary>
														<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-x-2 ahafrog-my-2">
															<AhafrogSwitch
                                size='xs'
                                value={settingsState.globalSettings.enableAutocomplete}
                                onChange={(newVal) => ahafrogSettingsService.setGlobalSetting('enableAutocomplete', newVal)} />

															<span className="ahafrog-text-ahafrog-fg-3 ahafrog-text-xs ahafrog-pointer-events-none">{settingsState.globalSettings.enableAutocomplete ? 'Enabled' : 'Disabled'}</span>
														</div>
													</ErrorBoundary>

													{/* Model Dropdown */}
													<ErrorBoundary>
														<div className={`ahafrog-my-2 ${!settingsState.globalSettings.enableAutocomplete ? "ahafrog-hidden" : ""}`}>
															<ModelDropdown featureName={'Autocomplete'} className="ahafrog-text-xs ahafrog-text-ahafrog-fg-3 ahafrog-bg-ahafrog-bg-1 ahafrog-border ahafrog-border-ahafrog-border-1 ahafrog-rounded ahafrog-p-0.5 ahafrog-px-1" />
														</div>
													</ErrorBoundary>

												</div>

											</div>
										</ErrorBoundary>

										{/* Apply */}
										<ErrorBoundary>

											<div className="ahafrog-w-full">
												<h4 className={`ahafrog-text-base`}>{displayInfoOfFeatureName('Apply')}</h4>
												<div className="ahafrog-text-sm ahafrog-text-ahafrog-fg-3 ahafrog-mt-1">Settings that control the behavior of the Apply button.</div>

												<div className="ahafrog-my-2">
													{/* Sync to Chat Switch */}
													<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-x-2 ahafrog-my-2">
														<AhafrogSwitch
                              size='xs'
                              value={settingsState.globalSettings.syncApplyToChat}
                              onChange={(newVal) => ahafrogSettingsService.setGlobalSetting('syncApplyToChat', newVal)} />

														<span className="ahafrog-text-ahafrog-fg-3 ahafrog-text-xs ahafrog-pointer-events-none">{settingsState.globalSettings.syncApplyToChat ? 'Same as Chat model' : 'Different model'}</span>
													</div>

													{/* Model Dropdown */}
													<div className={`ahafrog-my-2 ${settingsState.globalSettings.syncApplyToChat ? "ahafrog-hidden" : ""}`}>
														<ModelDropdown featureName={'Apply'} className="ahafrog-text-xs ahafrog-text-ahafrog-fg-3 ahafrog-bg-ahafrog-bg-1 ahafrog-border ahafrog-border-ahafrog-border-1 ahafrog-rounded ahafrog-p-0.5 ahafrog-px-1" />
													</div>
												</div>


												<div className="ahafrog-my-2">
													{/* Fast Apply Method Dropdown */}
													<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-x-2 ahafrog-my-2">
														<FastApplyMethodDropdown />
													</div>
												</div>

											</div>
										</ErrorBoundary>




										{/* Tools Section */}
										<div>
											<h4 className={`ahafrog-text-base`}>Tools</h4>
											<div className="ahafrog-text-sm ahafrog-text-ahafrog-fg-3 ahafrog-mt-1">{`Tools are functions that LLMs can call. Some tools require user approval.`}</div>

											<div className="ahafrog-my-2">
												{/* Auto Accept Switch */}
												<ErrorBoundary>
													{[...toolApprovalTypes].map((approvalType) => {
                            return <div key={approvalType} className="ahafrog-flex ahafrog-items-center ahafrog-gap-x-2 ahafrog-my-2">
															<ToolApprovalTypeSwitch size='xs' approvalType={approvalType} desc={`Auto-approve ${approvalType}`} />
														</div>;
                          })}

												</ErrorBoundary>

												{/* Tool Lint Errors Switch */}
												<ErrorBoundary>

													<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-x-2 ahafrog-my-2">
														<AhafrogSwitch
                              size='xs'
                              value={settingsState.globalSettings.includeToolLintErrors}
                              onChange={(newVal) => ahafrogSettingsService.setGlobalSetting('includeToolLintErrors', newVal)} />

														<span className="ahafrog-text-ahafrog-fg-3 ahafrog-text-xs ahafrog-pointer-events-none">{settingsState.globalSettings.includeToolLintErrors ? 'Fix lint errors' : `Fix lint errors`}</span>
													</div>
												</ErrorBoundary>

												{/* Auto Accept LLM Changes Switch */}
												<ErrorBoundary>
													<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-x-2 ahafrog-my-2">
														<AhafrogSwitch
                              size='xs'
                              value={settingsState.globalSettings.autoAcceptLLMChanges}
                              onChange={(newVal) => ahafrogSettingsService.setGlobalSetting('autoAcceptLLMChanges', newVal)} />

														<span className="ahafrog-text-ahafrog-fg-3 ahafrog-text-xs ahafrog-pointer-events-none">Auto-accept LLM changes</span>
													</div>
												</ErrorBoundary>
											</div>
										</div>



										<div className="ahafrog-w-full">
											<h4 className={`ahafrog-text-base`}>Editor</h4>
											<div className="ahafrog-text-sm ahafrog-text-ahafrog-fg-3 ahafrog-mt-1">{`Settings that control the visibility of Ahafrog suggestions in the code editor.`}</div>

											<div className="ahafrog-my-2">
												{/* Auto Accept Switch */}
												<ErrorBoundary>
													<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-x-2 ahafrog-my-2">
														<AhafrogSwitch
                              size='xs'
                              value={settingsState.globalSettings.showInlineSuggestions}
                              onChange={(newVal) => ahafrogSettingsService.setGlobalSetting('showInlineSuggestions', newVal)} />

														<span className="ahafrog-text-ahafrog-fg-3 ahafrog-text-xs ahafrog-pointer-events-none">{settingsState.globalSettings.showInlineSuggestions ? 'Show suggestions on select' : 'Show suggestions on select'}</span>
													</div>
												</ErrorBoundary>
											</div>
										</div>

										{/* SCM */}
										<ErrorBoundary>

											<div className="ahafrog-w-full">
												<h4 className={`ahafrog-text-base`}>{displayInfoOfFeatureName('SCM')}</h4>
												<div className="ahafrog-text-sm ahafrog-text-ahafrog-fg-3 ahafrog-mt-1">Settings that control the behavior of the commit message generator.</div>

												<div className="ahafrog-my-2">
													{/* Sync to Chat Switch */}
													<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-x-2 ahafrog-my-2">
														<AhafrogSwitch
                              size='xs'
                              value={settingsState.globalSettings.syncSCMToChat}
                              onChange={(newVal) => ahafrogSettingsService.setGlobalSetting('syncSCMToChat', newVal)} />

														<span className="ahafrog-text-ahafrog-fg-3 ahafrog-text-xs ahafrog-pointer-events-none">{settingsState.globalSettings.syncSCMToChat ? 'Same as Chat model' : 'Different model'}</span>
													</div>

													{/* Model Dropdown */}
													<div className={`ahafrog-my-2 ${settingsState.globalSettings.syncSCMToChat ? "ahafrog-hidden" : ""}`}>
														<ModelDropdown featureName={'SCM'} className="ahafrog-text-xs ahafrog-text-ahafrog-fg-3 ahafrog-bg-ahafrog-bg-1 ahafrog-border ahafrog-border-ahafrog-border-1 ahafrog-rounded ahafrog-p-0.5 ahafrog-px-1" />
													</div>
												</div>

											</div>
										</ErrorBoundary>
									</div>
								</ErrorBoundary>
							</div>

							{/* General section */}
							<div className={`${shouldShowTab('general') ? `` : "ahafrog-hidden"} ahafrog-flex ahafrog-flex-col ahafrog-gap-12`}>
								{/* One-Click Switch section */}
								<div>
									<ErrorBoundary>
										<h2 className="ahafrog-text-3xl ahafrog-mb-2">One-Click Switch</h2>
										<h4 className="ahafrog-text-ahafrog-fg-3 ahafrog-mb-4">{`Transfer your editor settings into Ahafrog.`}</h4>

										<div className="ahafrog-flex ahafrog-flex-col ahafrog-gap-2">
											<OneClickSwitchButton className="ahafrog-w-48" fromEditor="VS Code" />
											<OneClickSwitchButton className="ahafrog-w-48" fromEditor="Cursor" />
											<OneClickSwitchButton className="ahafrog-w-48" fromEditor="Windsurf" />
										</div>
									</ErrorBoundary>
								</div>

								{/* Import/Export section */}
								<div>
									<h2 className="ahafrog-text-3xl ahafrog-mb-2">Import/Export</h2>
									<h4 className="ahafrog-text-ahafrog-fg-3 ahafrog-mb-4">{`Transfer Ahafrog's settings and chats in and out of Ahafrog.`}</h4>
									<div className="ahafrog-flex ahafrog-flex-col ahafrog-gap-8">
										{/* Settings Subcategory */}
										<div className="ahafrog-flex ahafrog-flex-col ahafrog-gap-2 ahafrog-max-w-48 ahafrog-w-full">
											<input key={2 * s} ref={fileInputSettingsRef} type='file' accept='.json' className="ahafrog-hidden" onChange={handleUpload('Settings')} />
											<AhafrogButtonBgDarken className="ahafrog-px-4 ahafrog-py-1 ahafrog-w-full" onClick={() => {fileInputSettingsRef.current?.click();}}>
												Import Settings
											</AhafrogButtonBgDarken>
											<AhafrogButtonBgDarken className="ahafrog-px-4 ahafrog-py-1 ahafrog-w-full" onClick={() => onDownload('Settings')}>
												Export Settings
											</AhafrogButtonBgDarken>
											<ConfirmButton className="ahafrog-px-4 ahafrog-py-1 ahafrog-w-full" onConfirm={() => {ahafrogSettingsService.resetState();}}>
												Reset Settings
											</ConfirmButton>
										</div>

										{/* Chats Subcategory */}
										<div className="ahafrog-flex ahafrog-flex-col ahafrog-gap-2 ahafrog-max-w-48 ahafrog-w-full">
											<input key={2 * s + 1} ref={fileInputChatsRef} type='file' accept='.json' className="ahafrog-hidden" onChange={handleUpload('Chats')} />
											<AhafrogButtonBgDarken className="ahafrog-px-4 ahafrog-py-1 ahafrog-w-full" onClick={() => {fileInputChatsRef.current?.click();}}>
												Import Chats
											</AhafrogButtonBgDarken>
											<AhafrogButtonBgDarken className="ahafrog-px-4 ahafrog-py-1 ahafrog-w-full" onClick={() => onDownload('Chats')}>
												Export Chats
											</AhafrogButtonBgDarken>
											<ConfirmButton className="ahafrog-px-4 ahafrog-py-1 ahafrog-w-full" onConfirm={() => {chatThreadsService.resetState();}}>
												Reset Chats
											</ConfirmButton>
										</div>
									</div>
								</div>



								{/* Built-in Settings section */}
								<div>
									<h2 className={`ahafrog-text-3xl ahafrog-mb-2`}>Built-in Settings</h2>
									<h4 className={`ahafrog-text-ahafrog-fg-3 ahafrog-mb-4`}>{`IDE settings, keyboard settings, and theme customization.`}</h4>

									<ErrorBoundary>
										<div className="ahafrog-flex ahafrog-flex-col ahafrog-gap-2 ahafrog-justify-center ahafrog-max-w-48 ahafrog-w-full">
											<AhafrogButtonBgDarken className="ahafrog-px-4 ahafrog-py-1" onClick={() => {commandService.executeCommand('workbench.action.openSettings');}}>
												General Settings
											</AhafrogButtonBgDarken>
											<AhafrogButtonBgDarken className="ahafrog-px-4 ahafrog-py-1" onClick={() => {commandService.executeCommand('workbench.action.openGlobalKeybindings');}}>
												Keyboard Settings
											</AhafrogButtonBgDarken>
											<AhafrogButtonBgDarken className="ahafrog-px-4 ahafrog-py-1" onClick={() => {commandService.executeCommand('workbench.action.selectTheme');}}>
												Theme Settings
											</AhafrogButtonBgDarken>
											<AhafrogButtonBgDarken className="ahafrog-px-4 ahafrog-py-1" onClick={() => {nativeHostService?.showItemInFolder?.(environmentService.logsHome.fsPath);}}>
												Open Logs
											</AhafrogButtonBgDarken>
										</div>
									</ErrorBoundary>
								</div>


								{/* Metrics section */}
								<div className="ahafrog-max-w-[600px]">
									<h2 className={`ahafrog-text-3xl ahafrog-mb-2`}>Metrics</h2>
									<h4 className={`ahafrog-text-ahafrog-fg-3 ahafrog-mb-4`}>Very basic anonymous usage tracking helps us keep Ahafrog running smoothly. You may opt out below. Regardless of this setting, Ahafrog never sees your code, messages, or API keys.</h4>

									<div className="ahafrog-my-2">
										{/* Disable All Metrics Switch */}
										<ErrorBoundary>
											<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-x-2 ahafrog-my-2">
												<AhafrogSwitch
                          size='xs'
                          value={isOptedOut}
                          onChange={(newVal) => {
                            storageService.store(OPT_OUT_KEY, newVal, StorageScope.APPLICATION, StorageTarget.MACHINE);
                            metricsService.capture(`Set metrics opt-out to ${newVal}`, {}); // this only fires if it's enabled, so it's fine to have here
                          }} />

												<span className="ahafrog-text-ahafrog-fg-3 ahafrog-text-xs ahafrog-pointer-events-none">{'Opt-out (requires restart)'}</span>
											</div>
										</ErrorBoundary>
									</div>
								</div>

								{/* AI Instructions section */}
								<div className="ahafrog-max-w-[600px]">
									<h2 className={`ahafrog-text-3xl ahafrog-mb-2`}>AI Instructions</h2>
									<h4 className={`ahafrog-text-ahafrog-fg-3 ahafrog-mb-4`}>
										<ChatMarkdownRender inPTag={true} string={`
System instructions to include with all AI requests.
Alternatively, place a \`.ahafrogrules\` file in the root of your workspace.
								`} chatMessageLocation={undefined} />
									</h4>
									<ErrorBoundary>
										<AIInstructionsBox />
									</ErrorBoundary>
									{/* --- Disable System Message Toggle --- */}
									<div className="ahafrog-my-4">
										<ErrorBoundary>
											<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-x-2">
												<AhafrogSwitch
                          size='xs'
                          value={!!settingsState.globalSettings.disableSystemMessage}
                          onChange={(newValue) => {
                            ahafrogSettingsService.setGlobalSetting('disableSystemMessage', newValue);
                          }} />

												<span className="ahafrog-text-ahafrog-fg-3 ahafrog-text-xs ahafrog-pointer-events-none">
													{'Disable system message'}
												</span>
											</div>
										</ErrorBoundary>
										<div className="ahafrog-text-ahafrog-fg-3 ahafrog-text-xs ahafrog-mt-1">
											{`When disabled, Ahafrog will not include anything in the system message except for content you specified above.`}
										</div>
									</div>
								</div>

							</div>



							{/* MCP section */}
							<div className={shouldShowTab('mcp') ? `` : "ahafrog-hidden"}>
								<ErrorBoundary>
									<h2 className="ahafrog-text-3xl ahafrog-mb-2">MCP</h2>
									<h4 className={`ahafrog-text-ahafrog-fg-3 ahafrog-mb-4`}>
										<ChatMarkdownRender inPTag={true} string={`
Use Model Context Protocol to provide Agent mode with more tools.
							`} chatMessageLocation={undefined} />
									</h4>
									<div className="ahafrog-my-2">
										<AhafrogButtonBgDarken className="ahafrog-px-4 ahafrog-py-1 ahafrog-w-full ahafrog-max-w-48" onClick={async () => {await mcpService.revealMCPConfigFile();}}>
											Add MCP Server
										</AhafrogButtonBgDarken>
									</div>

									<ErrorBoundary>
										<MCPServersList />
									</ErrorBoundary>
								</ErrorBoundary>
							</div>





						</div>

					</div>
				</main>
			</div>
		</div>);

};