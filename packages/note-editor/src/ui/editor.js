'use strict';

import React, { useCallback, useRef, useState, useLayoutEffect, useEffect, Fragment } from 'react';
import { LocalizationProvider, ReactLocalization, useLocalization } from '@fluent/react';

import Toolbar from './toolbar';
import Findbar from './findbar';
import LinkPopup from './popups/link-popup';
import SlashMenuPopup from './popups/slash-menu-popup';
import { SLASH_MENU_ITEMS } from '../core/slash-menu/items';
import { runSlashCommand } from '../core/slash-menu/run-command';
import HighlightPopup from './popups/highlight-popup';
import CitationPopup from './popups/citation-popup';
import ImagePopup from './popups/image-popup';
import TablePopup from './popups/table-popup';
import Noticebar from './noticebar';
import Outline from './outline';
import { bundle } from '../fluent';

function Editor(props) {
	const { l10n } = useLocalization();

	const editorRef = useRef(null);
	const [editorState, setEditorState] = useState(props.editorCore.pluginState);
	const [contextPaneButtonMode, setContextPaneButtonMode] = useState(props.contextPaneButtonMode);
	// Library / unsupported-schema lock forces Preview; otherwise default Edit
	const readOnlyLocked = !!props.readOnly;
	const [presentationMode, setPresentationMode] = useState(
		readOnlyLocked ? 'preview' : 'edit'
	);

	const [refReady, setRefReady] = useState(false);
	useEffect(() => {
		setRefReady(true);
	}, []);

	useLayoutEffect(() => {
		props.editorCore.onUpdateState = (state) => {
			setEditorState(props.editorCore.pluginState);
		};
		props.editorCore.setContextPaneButtonMode = setContextPaneButtonMode;
		editorRef.current.appendChild(props.editorCore.view.dom);
	}, []);

	useEffect(() => {
		if (readOnlyLocked && presentationMode !== 'preview') {
			setPresentationMode('preview');
		}
	}, [readOnlyLocked, presentationMode]);

	useEffect(() => {
		let wantReadOnly = readOnlyLocked || presentationMode === 'preview';
		props.editorCore.setReadOnly(wantReadOnly);
	}, [props.editorCore, readOnlyLocked, presentationMode]);

	const handlePresentationModeChange = useCallback((mode) => {
		if (readOnlyLocked && mode === 'edit') {
			return;
		}
		setPresentationMode(mode);
	}, [readOnlyLocked]);

	// 工具栏插入菜单与斜杠菜单共用同一份清单和同一个派发器 --
	// 新增一个块只需要动 core/slash-menu/items.js
	const handleInsertBlock = useCallback((id) => {
		let item = SLASH_MENU_ITEMS.find(i => i.id === id);
		if (!item) {
			return;
		}
		props.editorCore.view.dom.focus();
		runSlashCommand(props.editorCore, item);
	}, [props.editorCore]);

	return (
		<div className={'editor'
			+ (presentationMode === 'preview' ? ' note-editor-preview' : '')}>
			{!props.disableUI && <Toolbar
				viewMode={props.viewMode}
				enableReturnButton={props.enableReturnButton}
				contextPaneButtonMode={contextPaneButtonMode}
				textColorState={editorState.textColor}
				highlightColorState={editorState.highlightColor}
				underlineColorState={editorState.underlineColor}
				menuState={editorState.menu}
				isAttachmentNote={props.editorCore.isAttachmentNote}
				linkState={editorState.link}
				citationState={editorState.citation}
				unsaved={editorState.core.unsaved}
				searchState={editorState.search}
				presentationMode={presentationMode}
				readOnlyLocked={readOnlyLocked}
				onPresentationModeChange={handlePresentationModeChange}
				onClickReturn={props.onClickReturn}
				onToggleContextPane={props.onToggleContextPane}
				onFocusBack={props.onFocusBack}
				onFocusForward={props.onFocusForward}
				onShowNote={props.onShowNote}
				onOpenWindow={props.onOpenWindow}
				onInsertBlock={handleInsertBlock}
			/>}
			<Findbar searchState={editorState.search} active={editorState.search.active}/>
			{props.showUpdateNotice && <Noticebar>
				{l10n.getString('note-editor-update-notice')
				// Transform \n to <br>
				.split(/\n/)
				.reduce((result, word) => result.length ? [...result, <br/>, word] : [word], [])}
			</Noticebar>}
			<div className="editor-core" ref={editorRef}>
				<div className="relative-container">
					{refReady && !props.disableUI && presentationMode !== 'preview' && <Fragment>
						{!editorState.link?.popup.active && editorState.table.isTableSelected() && <TablePopup parentRef={editorRef} tableState={editorState.table} /> }
						{editorState.link && <LinkPopup parentRef={editorRef} pluginState={editorState.link.popup}/>}
						{editorState.slashMenu && <SlashMenuPopup parentRef={editorRef} pluginState={editorState.slashMenu.popup}/>}
					{/* 细条大纲在窄屏上会压住正文，移动端不出 */}
					{!['ios', 'android'].includes(props.viewMode) && editorState.outline?.active
						&& <Outline parentRef={editorRef} pluginState={editorState.outline}/>}
						{editorState.highlight && <HighlightPopup parentRef={editorRef} highlightState={editorState.highlight} citationState={editorState.citation} viewMode={props.viewMode} />}
						{!['web'].includes(props.viewMode) && editorState.image && <ImagePopup parentRef={editorRef} imageState={editorState.image} citationState={editorState.citation}/>}
						{editorState.citation && <CitationPopup
							parentRef={editorRef}
							citationState={editorState.citation}
							viewMode={props.viewMode}
						/>}
					</Fragment>}
					{refReady && !props.disableUI && presentationMode === 'preview'
						&& !['ios', 'android'].includes(props.viewMode)
						&& editorState.outline?.active
						&& <Outline parentRef={editorRef} pluginState={editorState.outline}/>}
				</div>
			</div>
		</div>
	);
}

function EditorWrapper(props) {
	return (
		<LocalizationProvider l10n={new ReactLocalization([bundle])}>
			<Editor {...props} />
		</LocalizationProvider>
	)
}

export default EditorWrapper;
