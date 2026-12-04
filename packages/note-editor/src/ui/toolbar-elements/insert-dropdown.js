'use strict';

import React from 'react';
import { useLocalization } from '@fluent/react';

import Dropdown from './dropdown';
import { SLASH_MENU_ITEMS } from '../../core/slash-menu/items';
import { groupItems } from '../../core/slash-menu/utils';

import IconInsert from '../../../res/icons/20/plus.svg';

// 清单直接取自斜杠菜单那张表 -- 工具栏和 "/" 从此是同一份来源，
// 加一个块只改 items.js，两处一起变，不会漂移。
//
// 注意这个弹层必须自己排版：.insert-dropdown .popup 在既有样式里是
// display:flex（横向），那是为三个并排图标设计的。塞进文字项会让每一项
// 变成窄弹性子项、文字一个字一行地竖排。所以这里套一层 .af-menu 纵向容器。
export default function InsertDropdown({ isAttachmentNote, onInsertBlock }) {
	const { l10n } = useLocalization();

	// 附件笔记不允许插图（沿用原有约束）
	let items = SLASH_MENU_ITEMS.filter(item => !(item.command === 'image' && isAttachmentNote));
	let sections = groupItems(items);

	return (
		<Dropdown
			className="insert-dropdown"
			icon={<IconInsert />}
			title={l10n.getString('general-insert')}
		>
			<div className="af-menu">
				{sections.map(section => (
					<div className="af-menu-group" key={section.name}>
						<div className="af-menu-group-name" role="presentation">
							{l10n.getString(section.labelKey)}
						</div>
						{section.items.map(item => (
							<button
								key={item.id}
								role="menuitem"
								className="af-menu-item"
								onClick={() => onInsertBlock(item.id)}
								onMouseDown={event => event.preventDefault()}
							>
								{l10n.getString(item.titleKey)}
							</button>
						))}
					</div>
				))}
				<div className="af-menu-hint">{l10n.getString('note-editor-insert-slash-hint')}</div>
			</div>
		</Dropdown>
	);
}
