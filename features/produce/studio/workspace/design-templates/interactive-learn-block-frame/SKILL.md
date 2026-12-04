---
name: interactive-learn-block-frame
zh_name: 色块粗框 · 主张证据配对幻灯课
en_name: Claim–Evidence Match Deck · Block Frame
description: |
  **HTML PPT / slide deck** (zhangzara BlockFrame neobrutalist skin) with **infographic + match-game learning**.
  Full multi-slide thick-border block presentation — NOT a simplified single-page card. Preserve ALL CSS, dot-grid,
  shadow cards, timeline, and nav chrome from the zhangzara theme.
  At least 1 slide embeds a claim–evidence pairing game with Chinese score/hint feedback; remaining slides are
  rich explanatory PPT content. **Generalizable** to research methods, stats literacy, history source criticism.
  Demo: stats intro (correlation≠causation, sampling bias, replicability). Legacy triggers:
  "block-frame", "zhangzara-block-frame", "html-ppt-zhangzara-block-frame", "interactive-learn-pfc-geometry".
zh_description: |
  **HTML 互动 PPT 幻灯**（zhangzara BlockFrame 新粗野主义全套视觉），叠加主张—证据配对小游戏。
  保留完整多页幻灯；示例为统计素养三对配对；可替换任意学科主张–证据题。
triggers:
  - "主张证据配对"
  - "互动学习"
  - "互动幻灯"
  - "interactive PPT"
  - "claim evidence match"
  - "interactive learn"
  - "block-frame"
  - "zhangzara-block-frame"
  - "html-ppt-zhangzara-block-frame"
  - "interactive-learn-block-frame"
  - "interactive-learn-pfc-geometry"
  - "方法课互动"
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
    用 interactive-learn-block-frame 做**中文 HTML PPT 幻灯**（完整 BlockFrame 粗边色块视觉，禁止单页卡片）：
    示例「主张—证据配对」，至少一页嵌入点击配对游戏 + 计分，其余页为讲解幻灯；
    保留新粗野主义美术与翻页导航。按 brief 替换主张与证据为任意学科。
---

# 色块粗框 · 主张证据配对幻灯课

**HTML PPT / deck** + **配对信息图游戏**。视觉皮肤 = zhangzara BlockFrame（完整保留）。

## 形态

- `od.mode: deck` — 全屏 16:9 幻灯，箭头按钮 + 键盘翻页。
- 1–2 页嵌入主张/证据配对 + 「正确/再试」中文反馈。
- 页脚：「教学示意 · 可替换为任意学科」。

## 视觉约束

- **禁止**剥离 CSS、`.nb-card`、粗黑边阴影、dot-grid 背景。
- **禁止**改色板；只改文案与配对逻辑。

## 工作流

1. 克隆 `example.html`。
2. 中文 + 3–5 组主张/证据 + 计分。
3. 图例标明「事实陈述」vs「推断/模型」。
4. 关键区加 `data-od-id`。

## 输出

一个 `<artifact>` HTML 幻灯文件。
