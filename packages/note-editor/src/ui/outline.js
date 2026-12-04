'use strict';

import React, { useState, useEffect, useCallback } from 'react';
import { useLocalization } from '@fluent/react';

// T1-14 · 大纲。
//
// 移植表把它记作"上下文窗格里的新 UI"，这里落成了 AFFiNE 的 outline-viewer 形态：
// 编辑器右缘一列细条，悬停展开成标题列表。理由是笔记编辑器活在 iframe 里，
// 做进 Zotero 上下文窗格要跨仓库改 chrome/，而细条方案完全自足；
// 且笔记常常只有条目面板那么窄，长期占一栏并不划算。

// 判定"当前标题"时，标题顶端要越过滚动视口顶端往下这么多才算翻篇。
// 纯粹贴着 0 会在标题正好卡在边界时来回跳。
const ACTIVE_THRESHOLD = 48;

function Outline({ parentRef, pluginState }) {
	const { l10n } = useLocalization();
	const [activeIndex, setActiveIndex] = useState(0);

	let headings = pluginState.headings;

	const updateActive = useCallback(() => {
		let container = parentRef.current;
		if (!container) {
			return;
		}
		let containerTop = container.getBoundingClientRect().top + ACTIVE_THRESHOLD;
		let index = 0;
		for (let i = 0; i < headings.length; i++) {
			let dom = pluginState.getDOM(headings[i].pos);
			if (dom && dom.getBoundingClientRect().top <= containerTop) {
				index = i;
			}
			else {
				break;
			}
		}
		setActiveIndex(index);
	}, [headings, pluginState, parentRef]);

	useEffect(() => {
		let container = parentRef.current;
		if (!container) {
			return undefined;
		}
		// 滚动容器是 .editor-core，不是文档 —— 编辑器自己就是滚动区
		container.addEventListener('scroll', updateActive, { passive: true });
		updateActive();
		return () => container.removeEventListener('scroll', updateActive);
	}, [updateActive, parentRef]);

	function handleClick(heading) {
		pluginState.scrollTo(heading.pos);
	}

	return (
		<div className="outline-viewer">
			<div className="outline-indicators" aria-hidden="true">
				{headings.map((heading, index) => (
					<div
						key={index}
						className={'outline-indicator level-' + heading.level
							+ (index === activeIndex ? ' active' : '')}
					/>
				))}
			</div>
			<div className="outline-panel">
				<div className="outline-panel-header">{l10n.getString('note-editor-outline')}</div>
				{headings.map((heading, index) => (
					<button
						key={index}
						className={'outline-item level-' + heading.level
							+ (index === activeIndex ? ' active' : '')}
						onClick={() => handleClick(heading)}
					>
						{heading.text || l10n.getString('note-editor-outline-empty-heading')}
					</button>
				))}
			</div>
		</div>
	);
}

export default Outline;
