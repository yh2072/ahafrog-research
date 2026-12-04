/*
	Edit-mode bridge stub for Wave A.

	Full fork of references/open-design-content/bridge-src/edit-mode-bridge.ts (buildManualEditBridge) is
	deferred within Wave A if needed -- Round-1 L2 hand-edit is style inspect via
	the selection bridge (od:inspect-mode / od:inspect-set). This module exists so
	Session can list 'edit' in BRIDGES without injecting a second identity system.

	When the caret / text-leaf IIFE is forked later, keep the parent shim and
	route text commits through Collectors.fromTextEdit -- never source-patches.
*/

Ahafrog.Studio = Ahafrog.Studio || {};
Ahafrog.Studio.Bridge = Ahafrog.Studio.Bridge || {};

Ahafrog.Studio.Bridge.edit = {
	placement: 'body-end',
	style: '',
	script: ''
};
