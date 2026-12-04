---
name: interactive-learn-bold-poster
zh_name: 海报宣言 · 科学主张闪卡幻灯课
en_name: Key-Claim Flash Deck · Bold Poster
description: |
  **HTML PPT / slide deck** (zhangzara Bold Poster Shrikhand red skin) with **infographic + T/F or multi-choice flash-card learning**.
  Full multi-slide poster typography presentation — NOT a simplified single-page card. Preserve ALL CSS, hero/red-stat/
  fin-grid/pillar layouts, progress bar, and click-to-advance from the zhangzara theme.
  At least 1–2 slides embed science-communication flash quizzes with Chinese instant feedback; remaining slides are
  rich explanatory PPT content. **Generalizable** to science comm, critical thinking, ethics, policy slogans.
  Demo: correlation≠causation flash challenge. Legacy triggers:
  "bold-poster", "zhangzara-bold-poster", "html-ppt-zhangzara-bold-poster", "interactive-learn-closed-loop".
zh_description: |
  **HTML 互动 PPT 幻灯**（zhangzara Bold Poster 红黑白海报全套视觉），叠加 T/F 或多选闪卡挑战。
  保留完整多页幻灯；示例为科学传播闪卡；可替换任意学科关键主张题。
triggers:
  - "闪卡挑战"
  - "关键主张"
  - "互动幻灯"
  - "interactive PPT"
  - "key claim flash"
  - "interactive learn"
  - "bold-poster"
  - "zhangzara-bold-poster"
  - "html-ppt-zhangzara-bold-poster"
  - "interactive-learn-bold-poster"
  - "interactive-learn-closed-loop"
  - "互动学习"
od:
  mode: deck
  platform: desktop
  scenario: science
  preview:
    type: html
    entry: example.html
  design_system:
    requires: false
  craft:
    requires: [anti-ai-slop, figure-integrity, scientific-visual, accessibility-baseline]
  example_prompt: |
    用 interactive-learn-bold-poster 做**中文 HTML PPT 幻灯**（完整 Bold Poster 红黑白视觉，禁止单页卡片）：
    示例「科学主张闪卡挑战」，至少一页嵌入 T/F 或多选 + 即时对错反馈，其余页为讲解/海报幻灯；
    保留 Shrikhand 海报美术与翻页导航。按 brief 替换主张与选项为任意学科。
---

# 海报宣言 · 科学主张闪卡幻灯课

**HTML PPT / deck** + **海报信息图** + **闪卡游戏化学习**。视觉皮肤 = zhangzara Bold Poster（完整保留）。

## 形态

- `od.mode: deck` — 全屏 poster 幻灯，点击左右/键盘/滑动翻页。
- 1–2 页嵌入 T/F 或多选闪卡 + 「正确/再试」中文反馈 + 得分。
- 页脚：「教学示意 · 可替换为任意学科」。

## 视觉约束

- **禁止**剥离 CSS、Shrikhand 标题层、红色 statement 页、fin-grid 等 slide 系统。
- **禁止**改红黑白海报色板；只改文案与测验逻辑。

## 工作流

1. 克隆 `example.html`。
2. 中文 + 2–5 轮闪卡 + 即时反馈。
3. 脚注区分「事实」与「常见误解」。
4. 关键区加 `data-od-id`。

## 输出

一个 `<artifact>` HTML 幻灯文件。
