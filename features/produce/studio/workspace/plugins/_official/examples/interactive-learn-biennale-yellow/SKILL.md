---
name: interactive-learn-biennale-yellow
zh_name: 羊皮纸 · 概念图探索幻灯课
en_name: Concept Map Explorer Deck · Biennale Yellow
description: |
  **HTML PPT / slide deck** (zhangzara Biennale Yellow skin) with **infographic + clickable concept-map game-based learning**.
  Full multi-slide parchment + solar yellow presentation — NOT a simplified single-page card. Preserve ALL CSS,
  editorial layouts, sunglow blocks, and page-number rail from the zhangzara theme.
  At least 1 slide embeds clickable infographic nodes with Chinese explainers and progress chips; remaining slides
  are rich explanatory PPT content. **Generalizable** to earth science, systems biology, policy loops, CS architecture.
  Demo: carbon-cycle feedback. Legacy triggers:
  "biennale-yellow", "zhangzara-biennale-yellow", "html-ppt-zhangzara-biennale-yellow",
  "interactive-learn-precision-imaging".
zh_description: |
  **HTML 互动 PPT 幻灯**（zhangzara Biennale Yellow 羊皮纸日晕全套视觉），叠加可点击概念图信息图 + 探索游戏。
  保留完整多页幻灯；示例「碳循环反馈环」；可替换任意系统网络主题。
triggers:
  - "概念图探索"
  - "互动学习"
  - "互动幻灯"
  - "interactive PPT"
  - "concept map explorer"
  - "interactive learn"
  - "biennale-yellow"
  - "zhangzara-biennale-yellow"
  - "html-ppt-zhangzara-biennale-yellow"
  - "interactive-learn-biennale-yellow"
  - "interactive-learn-precision-imaging"
  - "journal club interactive"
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
    用 interactive-learn-biennale-yellow 做**中文 HTML PPT 幻灯**（完整 Biennale Yellow 视觉，禁止单页卡片）：
    示例「碳循环反馈」，至少一页可点击概念图节点 + 进度芯片，其余页为讲解幻灯；
    保留羊皮纸美术与翻页导航。按 brief 替换节点与文案为任意学科概念网络。
---

# 羊皮纸 · 概念图探索幻灯课

**HTML PPT / deck** + **可点击信息图** + **探索式游戏化学习**。视觉皮肤 = zhangzara Biennale Yellow（完整保留）。

## 形态

- `od.mode: deck` — 全屏 editorial 幻灯，←/→/空格翻页。
- 1–2 页嵌入可点击概念图节点 + 中文解释 + 进度/得分。
- 中文文案；页脚：「教学示意 · 可替换为任意学科」。

## 视觉约束

- **禁止**剥离 CSS、`.s-cover` / `.s-programme` 等 slide 系统、日晕装饰与页码轨。
- **禁止**改色板；只改节点内容与互动逻辑。

## 工作流

1. 克隆 `example.html`。
2. 中文 + 概念图节点 + 探索进度反馈。
3. 脚注区分「事实」与「简化模型」。
4. 关键区加 `data-od-id`。

## 输出

一个 `<artifact>` HTML 幻灯文件。
