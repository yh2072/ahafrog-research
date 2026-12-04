'use strict';

import React from 'react';
import cx from 'classnames';
import { useLocalization } from '@fluent/react';

import Popup from './popup';
import { groupItems } from '../../core/slash-menu/utils';

function SlashMenuPopup({ parentRef, pluginState }) {
	const { l10n } = useLocalization();

	if (!pluginState.active) {
		return null;
	}

	// rect 是插件里的惰性 getter；这里求值一次，拿不到就这一帧不渲染，
	// 免得 Popup 回退去读它没有的 pluginState.node
	let rect = pluginState.rect;
	if (!rect) {
		return null;
	}

	// 键盘 index 仍在扁平 items 上；组标题只是视觉分段，不可聚焦
	let sections = groupItems(pluginState.items);
	let flatOffset = 0;

	return (
		<Popup className="slash-menu-popup" parentRef={parentRef} pluginState={{ ...pluginState, rect }}>
			<div className="af-menu" role="listbox">
				{sections.map((section) => {
					let start = flatOffset;
					flatOffset += section.items.length;
					return (
						<div className="af-menu-group" key={section.name}>
							<div className="af-menu-group-name" role="presentation">
								{l10n.getString(section.labelKey)}
							</div>
							{section.items.map((item, j) => {
								let i = start + j;
								return (
									<div
										key={item.id}
										role="option"
										aria-selected={i === pluginState.index}
										className={cx('af-menu-item', { selected: i === pluginState.index })}
										// 用 mousedown 而非 click -- click 触发时编辑器已经失焦，选区就没了
										onMouseDown={(event) => {
											event.preventDefault();
											pluginState.onSelect(item);
										}}
									>
										{l10n.getString(item.titleKey)}
									</div>
								);
							})}
						</div>
					);
				})}
			</div>
		</Popup>
	);
}

export default SlashMenuPopup;
