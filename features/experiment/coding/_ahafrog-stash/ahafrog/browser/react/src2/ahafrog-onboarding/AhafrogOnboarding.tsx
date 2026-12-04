/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { useEffect, useRef, useState } from 'react';
import { useAccessor, useIsDark, useSettingsState } from '../util/services.js';
import { Brain, Check, ChevronRight, DollarSign, ExternalLink, Lock, X } from 'lucide-react';
import { displayInfoOfProviderName, ProviderName, providerNames, localProviderNames, featureNames, FeatureName, isFeatureNameDisabled } from '../../../../common/ahafrogSettingsTypes.js';
import { ChatMarkdownRender } from '../markdown/ChatMarkdownRender.js';
import { OllamaSetupInstructions, OneClickSwitchButton, SettingsForProvider, ModelDump } from '../ahafrog-settings-tsx/Settings.js';
import { ColorScheme } from '../../../../../../../platform/theme/common/theme.js';
import ErrorBoundary from '../sidebar-tsx/ErrorBoundary.js';
import { isLinux } from '../../../../../../../base/common/platform.js';

const OVERRIDE_VALUE = false;

export const AhafrogOnboarding = () => {

  const ahafrogSettingsState = useSettingsState();
  const isOnboardingComplete = ahafrogSettingsState.globalSettings.isOnboardingComplete || OVERRIDE_VALUE;

  const isDark = useIsDark();

  return (
    <div className={`ahafrog-scope ${isDark ? "ahafrog-dark" : ""}`}>
			<div
        className={` ahafrog-bg-ahafrog-bg-3 ahafrog-fixed ahafrog-top-0 ahafrog-right-0 ahafrog-bottom-0 ahafrog-left-0 ahafrog-width-full ahafrog-z-[99999] ahafrog-transition-all ahafrog-duration-1000 ${

        isOnboardingComplete ? "ahafrog-opacity-0 ahafrog-pointer-events-none" : "ahafrog-opacity-100 ahafrog-pointer-events-auto"} `}

        style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>

				<ErrorBoundary>
					<AhafrogOnboardingContent />
				</ErrorBoundary>
			</div>
		</div>);

};

const AhafrogIcon = () => {
  const accessor = useAccessor();
  const themeService = accessor.get('IThemeService');

  const divRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // ahafrog icon style
    const updateTheme = () => {
      const theme = themeService.getColorTheme().type;
      const isDark = theme === ColorScheme.DARK || theme === ColorScheme.HIGH_CONTRAST_DARK;
      if (divRef.current) {
        divRef.current.style.maxWidth = '220px';
        divRef.current.style.opacity = isDark ? '90%' : '100%';
        divRef.current.style.filter = '';
      }
    };
    updateTheme();
    const d = themeService.onDidColorThemeChange(updateTheme);
    return () => d.dispose();
  }, []);

  return <div ref={divRef} className="ahafrog-icon" />;
};

const FADE_DURATION_MS = 2000;

const FadeIn = ({ children, className, delayMs = 0, durationMs, ...props }: {children: React.ReactNode;delayMs?: number;durationMs?: number;className?: string;} & React.HTMLAttributes<HTMLDivElement>) => {

  const [opacity, setOpacity] = useState(0);

  const effectiveDurationMs = durationMs ?? FADE_DURATION_MS;

  useEffect(() => {

    const timeout = setTimeout(() => {
      setOpacity(1);
    }, delayMs);

    return () => clearTimeout(timeout);
  }, [setOpacity, delayMs]);


  return (
    <div className={className} style={{ opacity, transition: `opacity ${effectiveDurationMs}ms ease-in-out` }} {...props}>
			{children}
		</div>);

};

// Onboarding

// =============================================
//  New AddProvidersPage Component and helpers
// =============================================

const tabNames = ['Free', 'Paid', 'Local'] as const;

type TabName = typeof tabNames[number] | 'Cloud/Other';

// Data for cloud providers tab
const cloudProviders: ProviderName[] = ['googleVertex', 'liteLLM', 'microsoftAzure', 'awsBedrock', 'openAICompatible'];

// Data structures for provider tabs
const providerNamesOfTab: Record<TabName, ProviderName[]> = {
  Free: ['gemini', 'openRouter'],
  Local: localProviderNames,
  Paid: providerNames.filter((pn) => !(['gemini', 'openRouter', ...localProviderNames, ...cloudProviders] as string[]).includes(pn)) as ProviderName[],
  'Cloud/Other': cloudProviders
};

const descriptionOfTab: Record<TabName, string> = {
  Free: `Providers with a 100% free tier. Add as many as you'd like!`,
  Paid: `Connect directly with any provider (bring your own key).`,
  Local: `Active providers should appear automatically. Add as many as you'd like! `,
  'Cloud/Other': `Add as many as you'd like! Reach out for custom configuration requests.`
};


const featureNameMap: {display: string;featureName: FeatureName;}[] = [
{ display: 'Chat', featureName: 'Chat' },
{ display: 'Quick Edit', featureName: 'Ctrl+K' },
{ display: 'Autocomplete', featureName: 'Autocomplete' },
{ display: 'Fast Apply', featureName: 'Apply' },
{ display: 'Source Control', featureName: 'SCM' }];


const AddProvidersPage = ({ pageIndex, setPageIndex }: {pageIndex: number;setPageIndex: (index: number) => void;}) => {
  const [currentTab, setCurrentTab] = useState<TabName>('Free');
  const settingsState = useSettingsState();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Clear error message after 5 seconds
  useEffect(() => {
    let timeoutId: NodeJS.Timeout | null = null;

    if (errorMessage) {
      timeoutId = setTimeout(() => {
        setErrorMessage(null);
      }, 5000);
    }

    // Cleanup function to clear the timeout if component unmounts or error changes
    return () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [errorMessage]);

  return <div className="ahafrog-flex ahafrog-flex-col md:ahafrog-flex-row ahafrog-w-full ahafrog-h-[80vh] ahafrog-gap-6 ahafrog-max-w-[900px] ahafrog-mx-auto ahafrog-relative">
		{/* Left Column — mint gingham brand strip */}
		<div className="md:ahafrog-w-1/4 ahafrog-w-full ahafrog-flex ahafrog-flex-col ahafrog-gap-6 ahafrog-p-6 ahafrog-border-none ahafrog-border-ahafrog-border-2 ahafrog-h-full ahafrog-overflow-y-auto ahafrog-rounded-lg">
			{/* Tab Selector */}
			<div className="ahafrog-flex md:ahafrog-flex-col ahafrog-gap-2">
				{[...tabNames, 'Cloud/Other'].map((tab) =>
        <button
          key={tab}
          className={`ahafrog-py-2 ahafrog-px-4 ahafrog-rounded-full ahafrog-text-left ${currentTab === tab ? "ahafrog-bg-ahafrog-accent-primary/80 ahafrog-text-ahafrog-accent-primary-fg ahafrog-font-medium ahafrog-shadow-sm" : "ahafrog-bg-ahafrog-bg-2 hover:ahafrog-bg-ahafrog-bg-2/80 ahafrog-text-ahafrog-fg-1"} ahafrog-transition-all ahafrog-duration-200`}



          onClick={() => {
            setCurrentTab(tab as TabName);
            setErrorMessage(null); // Reset error message when changing tabs
          }}>

						{tab}
					</button>
        )}
			</div>

			{/* Feature Checklist */}
			<div className="ahafrog-flex ahafrog-flex-col ahafrog-gap-1 ahafrog-mt-4 ahafrog-text-sm ahafrog-opacity-80">
				{featureNameMap.map(({ display, featureName }) => {
          const hasModel = settingsState.modelSelectionOfFeature[featureName] !== null;
          return (
            <div key={featureName} className="ahafrog-flex ahafrog-items-center ahafrog-gap-2">
							{hasModel ?
              <Check className="ahafrog-w-4 ahafrog-h-4 ahafrog-text-emerald-500" /> :

              <div className="ahafrog-w-3 ahafrog-h-3 ahafrog-rounded-full ahafrog-flex ahafrog-items-center ahafrog-justify-center">
									<div className="ahafrog-w-1 ahafrog-h-1 ahafrog-rounded-full ahafrog-bg-white/70"></div>
								</div>
              }
							<span>{display}</span>
						</div>);

        })}
			</div>
		</div>

		{/* Right Column */}
		<div className="ahafrog-flex-1 ahafrog-flex ahafrog-flex-col ahafrog-items-center ahafrog-justify-start ahafrog-p-6 ahafrog-h-full ahafrog-overflow-y-auto">
			<div className="ahafrog-text-5xl ahafrog-mb-2 ahafrog-text-center ahafrog-w-full">Add a Provider</div>

			<div className="ahafrog-w-full ahafrog-max-w-xl ahafrog-mt-4 ahafrog-mb-10">
				<div className="ahafrog-text-4xl ahafrog-font-light ahafrog-my-4 ahafrog-w-full">{currentTab}</div>
				<div className="ahafrog-text-sm ahafrog-opacity-80 ahafrog-text-ahafrog-fg-3 ahafrog-my-4 ahafrog-w-full">{descriptionOfTab[currentTab]}</div>
			</div>

			{providerNamesOfTab[currentTab].map((providerName) =>
      <div key={providerName} className="ahafrog-w-full ahafrog-max-w-xl ahafrog-mb-10">
					<div className="ahafrog-text-xl ahafrog-mb-2">
						Add {displayInfoOfProviderName(providerName).title}
						{providerName === 'gemini' &&
          <span
            data-tooltip-id="ahafrog-tooltip-provider-info"
            data-tooltip-content="Gemini 2.5 Pro offers 25 free messages a day, and Gemini 2.5 Flash offers 500. We recommend using models down the line as you run out of free credits."
            data-tooltip-place="right"
            className="ahafrog-ml-1 ahafrog-text-xs ahafrog-align-top ahafrog-text-ahafrog-link-color">
            *</span>
          }
						{providerName === 'openRouter' &&
          <span
            data-tooltip-id="ahafrog-tooltip-provider-info"
            data-tooltip-content="OpenRouter offers 50 free messages a day, and 1000 if you deposit $10. Only applies to models labeled ':free'."
            data-tooltip-place="right"
            className="ahafrog-ml-1 ahafrog-text-xs ahafrog-align-top ahafrog-text-ahafrog-link-color">
            *</span>
          }
					</div>
					<div>
						<SettingsForProvider providerName={providerName} showProviderTitle={false} showProviderSuggestions={true} />

					</div>
					{providerName === 'ollama' && <OllamaSetupInstructions />}
				</div>
      )}

			{(currentTab === 'Local' || currentTab === 'Cloud/Other') &&
      <div className="ahafrog-w-full ahafrog-max-w-xl ahafrog-mt-8 ahafrog-bg-ahafrog-bg-2/50 ahafrog-rounded-lg ahafrog-p-6 ahafrog-border ahafrog-border-ahafrog-border-4">
					<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-2 ahafrog-mb-4">
						<div className="ahafrog-text-xl ahafrog-font-medium">Models</div>
					</div>

					{currentTab === 'Local' &&
        <div className="ahafrog-text-sm ahafrog-opacity-80 ahafrog-text-ahafrog-fg-3 ahafrog-my-4 ahafrog-w-full">Local models should be detected automatically. You can add custom models below.</div>
        }

					{currentTab === 'Local' && <ModelDump filteredProviders={localProviderNames} />}
					{currentTab === 'Cloud/Other' && <ModelDump filteredProviders={cloudProviders} />}
				</div>
      }



			{/* Navigation buttons in right column */}
			<div className="ahafrog-flex ahafrog-flex-col ahafrog-items-end ahafrog-w-full ahafrog-mt-auto ahafrog-pt-8">
				{errorMessage &&
        <div className="ahafrog-text-amber-400 ahafrog-mb-2 ahafrog-text-sm ahafrog-opacity-80 ahafrog-transition-opacity ahafrog-duration-300">{errorMessage}</div>
        }
				<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-2">
					<PreviousButton onClick={() => setPageIndex(pageIndex - 1)} />
					<NextButton
            onClick={() => {
              const isDisabled = isFeatureNameDisabled('Chat', settingsState);

              if (!isDisabled) {
                setPageIndex(pageIndex + 1);
                setErrorMessage(null);
              } else {
                // Show error message
                setErrorMessage("Please set up at least one Chat model before moving on.");
              }
            }} />

				</div>
			</div>
		</div>
	</div>;
};
// =============================================
// 	OnboardingPage
// 		title:
// 			div
// 				"Welcome to Ahafrog"
// 			image
// 		content:<></>
// 		title
// 		content
// 		prev/next

// 	OnboardingPage
// 		title:
// 			div
// 				"How would you like to use Ahafrog?"
// 		content:
// 			ModelQuestionContent
// 				|
// 					div
// 						"I want to:"
// 					div
// 						"Use the smartest models"
// 						"Keep my data fully private"
// 						"Save money"
// 						"I don't know"
// 				| div
// 					| div
// 						"We recommend using "
// 						"Set API"
// 					| div
// 						""
// 					| div
//
// 		title
// 		content
// 		prev/next
//
// 	OnboardingPage
// 		title
// 		content
// 		prev/next

const NextButton = ({ onClick, ...props }: {onClick: () => void;} & React.ButtonHTMLAttributes<HTMLButtonElement>) => {

  // Create a new props object without the disabled attribute
  const { disabled, ...buttonProps } = props;

  return (
    <button
      onClick={disabled ? undefined : onClick}
      onDoubleClick={onClick}
      className={`ahafrog-px-6 ahafrog-py-2 ahafrog-bg-zinc-100 ${disabled ? "ahafrog-bg-zinc-100/40 ahafrog-cursor-not-allowed" : "hover:ahafrog-bg-zinc-100"} ahafrog-rounded ahafrog-text-black ahafrog-duration-600 ahafrog-transition-all `}




      {...disabled && {
        'data-tooltip-id': 'ahafrog-tooltip',
        "data-tooltip-content": 'Please enter all required fields or choose another provider', // (double-click to proceed anyway, can come back in Settings)
        "data-tooltip-place": 'top'
      }}
      {...buttonProps}>

			Next
		</button>);

};

const PreviousButton = ({ onClick, ...props }: {onClick: () => void;} & React.ButtonHTMLAttributes<HTMLButtonElement>) => {
  return (
    <button
      onClick={onClick}
      className="ahafrog-px-6 ahafrog-py-2 ahafrog-rounded ahafrog-text-ahafrog-fg-3 ahafrog-opacity-80 hover:ahafrog-brightness-115 ahafrog-duration-600 ahafrog-transition-all"
      {...props}>

			Back
		</button>);

};



const OnboardingPageShell = ({ top, bottom, content, hasMaxWidth = true, className = ''





}: {top?: React.ReactNode;bottom?: React.ReactNode;content?: React.ReactNode;hasMaxWidth?: boolean;className?: string;}) => {
  return (
    <div className={`ahafrog-h-[80vh] ahafrog-text-lg ahafrog-flex ahafrog-flex-col ahafrog-gap-4 ahafrog-w-full ahafrog-mx-auto ${hasMaxWidth ? "ahafrog-max-w-[600px]" : ""} ${className}`}>
			{top && <FadeIn className="ahafrog-w-full ahafrog-mb-auto ahafrog-pt-16">{top}</FadeIn>}
			{content && <FadeIn className="ahafrog-w-full ahafrog-my-auto">{content}</FadeIn>}
			{bottom && <div className="ahafrog-w-full ahafrog-pb-8">{bottom}</div>}
		</div>);

};

const OllamaDownloadOrRemoveModelButton = ({ modelName, isModelInstalled, sizeGb }: {modelName: string;isModelInstalled: boolean;sizeGb: number | false | 'not-known';}) => {
  // for now just link to the ollama download page
  return <a
    href={`https://ollama.com/library/${modelName}`}
    target="_blank"
    rel="noopener noreferrer"
    className="ahafrog-flex ahafrog-items-center ahafrog-justify-center ahafrog-text-ahafrog-fg-2 hover:ahafrog-text-ahafrog-fg-1">

		<ExternalLink className="ahafrog-w-3.5 ahafrog-h-3.5" />
	</a>;

};


const YesNoText = ({ val }: {val: boolean | null;}) => {

  return <div
    className={
    val === true ? "ahafrog-text ahafrog-text-emerald-500" :
    val === false ? "ahafrog-text-rose-600" : "ahafrog-text ahafrog-text-amber-300"}>



		{
    val === true ? "Yes" :
    val === false ? 'No' :
    "Yes*"
    }
	</div>;

};



const abbreviateNumber = (num: number): string => {
  if (num >= 1000000) {
    // For millions
    return Math.floor(num / 1000000) + 'M';
  } else if (num >= 1000) {
    // For thousands
    return Math.floor(num / 1000) + 'K';
  } else {
    // For numbers less than 1000
    return num.toString();
  }
};





const PrimaryActionButton = ({ children, className, ringSize, ...props }: {children: React.ReactNode;ringSize?: undefined | 'xl' | 'screen';} & React.ButtonHTMLAttributes<HTMLButtonElement>) => {


  return (
    <button
      type='button'
      className={` ahafrog-flex ahafrog-items-center ahafrog-justify-center ahafrog-text-white dark:ahafrog-text-black ahafrog-bg-black/90 dark:ahafrog-bg-white/90 ${





      ringSize === 'xl' ? ` ahafrog-gap-2 ahafrog-px-16 ahafrog-py-8 ahafrog-transition-all ahafrog-duration-300 ahafrog-ease-in-out ` :



      ringSize === 'screen' ? ` ahafrog-gap-2 ahafrog-px-16 ahafrog-py-8 ahafrog-transition-all ahafrog-duration-1000 ahafrog-ease-in-out ` :


      ringSize === undefined ? ` ahafrog-gap-1 ahafrog-px-4 ahafrog-py-2 ahafrog-transition-all ahafrog-duration-300 ahafrog-ease-in-out ` : ""} ahafrog-rounded-lg ahafrog-group ${






      className} `}

      {...props}>

			{children}
			<ChevronRight
        className={` ahafrog-transition-all ahafrog-duration-300 ahafrog-ease-in-out ahafrog-transform group-hover:ahafrog-translate-x-1 group-active:ahafrog-translate-x-1 `} />







		</button>);

};


type WantToUseOption = 'smart' | 'private' | 'cheap' | 'all';

const AhafrogOnboardingContent = () => {


  const accessor = useAccessor();
  const ahafrogSettingsService = accessor.get('IAhafrogSettingsService');
  const ahafrogMetricsService = accessor.get('IMetricsService');

  const ahafrogSettingsState = useSettingsState();

  const [pageIndex, setPageIndex] = useState(0);


  // page 1 state
  const [wantToUseOption, setWantToUseOption] = useState<WantToUseOption>('smart');

  // Replace the single selectedProviderName with four separate states
  // page 2 state - each tab gets its own state
  const [selectedIntelligentProvider, setSelectedIntelligentProvider] = useState<ProviderName>('anthropic');
  const [selectedPrivateProvider, setSelectedPrivateProvider] = useState<ProviderName>('ollama');
  const [selectedAffordableProvider, setSelectedAffordableProvider] = useState<ProviderName>('gemini');
  const [selectedAllProvider, setSelectedAllProvider] = useState<ProviderName>('anthropic');

  // Helper function to get the current selected provider based on active tab
  const getSelectedProvider = (): ProviderName => {
    switch (wantToUseOption) {
      case 'smart':return selectedIntelligentProvider;
      case 'private':return selectedPrivateProvider;
      case 'cheap':return selectedAffordableProvider;
      case 'all':return selectedAllProvider;
    }
  };

  // Helper function to set the selected provider for the current tab
  const setSelectedProvider = (provider: ProviderName) => {
    switch (wantToUseOption) {
      case 'smart':setSelectedIntelligentProvider(provider);break;
      case 'private':setSelectedPrivateProvider(provider);break;
      case 'cheap':setSelectedAffordableProvider(provider);break;
      case 'all':setSelectedAllProvider(provider);break;
    }
  };

  const providerNamesOfWantToUseOption: { [wantToUseOption in WantToUseOption]: ProviderName[] } = {
    smart: ['anthropic', 'openAI', 'gemini', 'openRouter'],
    private: ['ollama', 'vLLM', 'openAICompatible', 'lmStudio'],
    cheap: ['gemini', 'deepseek', 'openRouter', 'ollama', 'vLLM'],
    all: providerNames
  };


  const selectedProviderName = getSelectedProvider();
  const didFillInProviderSettings = selectedProviderName && ahafrogSettingsState.settingsOfProvider[selectedProviderName]._didFillInProviderSettings;
  const isApiKeyLongEnoughIfApiKeyExists = selectedProviderName && ahafrogSettingsState.settingsOfProvider[selectedProviderName].apiKey ? ahafrogSettingsState.settingsOfProvider[selectedProviderName].apiKey.length > 15 : true;
  const isAtLeastOneModel = selectedProviderName && ahafrogSettingsState.settingsOfProvider[selectedProviderName].models.length >= 1;

  const didFillInSelectedProviderSettings = !!(didFillInProviderSettings && isApiKeyLongEnoughIfApiKeyExists && isAtLeastOneModel);

  const prevAndNextButtons = <div className="ahafrog-max-w-[600px] ahafrog-w-full ahafrog-mx-auto ahafrog-flex ahafrog-flex-col ahafrog-items-end">
		<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-2">
			<PreviousButton
        onClick={() => {setPageIndex(pageIndex - 1);}} />

			<NextButton
        onClick={() => {setPageIndex(pageIndex + 1);}} />

		</div>
	</div>;


  const lastPagePrevAndNextButtons = <div className="ahafrog-max-w-[600px] ahafrog-w-full ahafrog-mx-auto ahafrog-flex ahafrog-flex-col ahafrog-items-end">
		<div className="ahafrog-flex ahafrog-items-center ahafrog-gap-2">
			<PreviousButton
        onClick={() => {setPageIndex(pageIndex - 1);}} />

			<PrimaryActionButton
        onClick={() => {
          ahafrogSettingsService.setGlobalSetting('isOnboardingComplete', true);
          ahafrogMetricsService.capture('Completed Onboarding', { selectedProviderName, wantToUseOption });
        }}
        ringSize={ahafrogSettingsState.globalSettings.isOnboardingComplete ? 'screen' : undefined}>
        Enter the Ahafrog</PrimaryActionButton>
		</div>
	</div>;


  // cannot be md
  const basicDescOfWantToUseOption: { [wantToUseOption in WantToUseOption]: string } = {
    smart: "Models with the best performance on benchmarks.",
    private: "Host on your computer or local network for full data privacy.",
    cheap: "Free and affordable options.",
    all: ""
  };

  // can be md
  const detailedDescOfWantToUseOption: { [wantToUseOption in WantToUseOption]: string } = {
    smart: "Most intelligent and best for agent mode.",
    private: "Private-hosted so your data never leaves your computer or network. [Email us](mailto:founders@ahafrog.com) for help setting up at your company.",
    cheap: "Use great deals like Gemini 2.5 Pro, or self-host a model with Ollama or vLLM for free.",
    all: ""
  };

  // Modified: initialize separate provider states on initial render instead of watching wantToUseOption changes
  useEffect(() => {
    if (selectedIntelligentProvider === undefined) {
      setSelectedIntelligentProvider(providerNamesOfWantToUseOption['smart'][0]);
    }
    if (selectedPrivateProvider === undefined) {
      setSelectedPrivateProvider(providerNamesOfWantToUseOption['private'][0]);
    }
    if (selectedAffordableProvider === undefined) {
      setSelectedAffordableProvider(providerNamesOfWantToUseOption['cheap'][0]);
    }
    if (selectedAllProvider === undefined) {
      setSelectedAllProvider(providerNamesOfWantToUseOption['all'][0]);
    }
  }, []);

  // reset the page to page 0 if the user redos onboarding
  useEffect(() => {
    if (!ahafrogSettingsState.globalSettings.isOnboardingComplete) {
      setPageIndex(0);
    }
  }, [setPageIndex, ahafrogSettingsState.globalSettings.isOnboardingComplete]);


  const contentOfIdx: {[pageIndex: number]: React.ReactNode;} = {
    0: <OnboardingPageShell
      content={
      <div className="ahafrog-flex ahafrog-flex-col ahafrog-items-center ahafrog-gap-8">
					<div className="ahafrog-text-5xl ahafrog-font-light ahafrog-text-center">Welcome to Ahafrog</div>

					{/* Slice of Ahafrog image */}
					<div className="ahafrog-max-w-md ahafrog-w-full ahafrog-h-[30vh] ahafrog-mx-auto ahafrog-flex ahafrog-items-center ahafrog-justify-center">
						{!isLinux && <AhafrogIcon />}
					</div>


					<FadeIn
          delayMs={1000}>

						<PrimaryActionButton
            onClick={() => {setPageIndex(1);}}>

							Get Started
						</PrimaryActionButton>
					</FadeIn>

				</div>
      } />,


    1: <OnboardingPageShell hasMaxWidth={false}
    content={
    <AddProvidersPage pageIndex={pageIndex} setPageIndex={setPageIndex} />
    } />,

    2: <OnboardingPageShell

      content={
      <div>
					<div className="ahafrog-text-5xl ahafrog-font-light ahafrog-text-center">Settings and Themes</div>

					<div className="ahafrog-mt-8 ahafrog-text-center ahafrog-flex ahafrog-flex-col ahafrog-items-center ahafrog-gap-4 ahafrog-w-full ahafrog-max-w-md ahafrog-mx-auto">
						<h4 className="ahafrog-text-ahafrog-fg-3 ahafrog-mb-4">Transfer your settings from an existing editor?</h4>
						<OneClickSwitchButton className="ahafrog-w-full ahafrog-px-4 ahafrog-py-2" fromEditor="VS Code" />
						<OneClickSwitchButton className="ahafrog-w-full ahafrog-px-4 ahafrog-py-2" fromEditor="Cursor" />
						<OneClickSwitchButton className="ahafrog-w-full ahafrog-px-4 ahafrog-py-2" fromEditor="Windsurf" />
					</div>
				</div>
      }
      bottom={lastPagePrevAndNextButtons} />

  };


  return <div key={pageIndex} className="ahafrog-w-full ahafrog-h-[80vh] ahafrog-text-left ahafrog-mx-auto ahafrog-flex ahafrog-flex-col ahafrog-items-center ahafrog-justify-center">
		<ErrorBoundary>
			{contentOfIdx[pageIndex]}
		</ErrorBoundary>
	</div>;

};