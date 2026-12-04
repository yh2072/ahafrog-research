---
name: interactive-learn-8-bit-orbit
zh_name: 霓虹像素 · 参数探险幻灯课
en_name: Parameter Explorer Deck · 8-Bit Orbit
description: |
  **HTML PPT / slide deck** (zhangzara 8-Bit Orbit skin) with **infographic + micro-interactive game-based learning**.
  Full multi-slide neon pixel presentation — NOT a simplified single-page card. Preserve ALL CSS, slide system,
  scanlines, starfields, nav dots, and decorative layers from the zhangzara theme.
  At least 1–2 slides embed live controls (e.g. range inputs updating SVG growth curves); remaining slides are
  rich explanatory PPT content in Chinese. **Generalizable** to any science/math topic with tunable parameters.
  Demo: exponential vs logistic growth (ecology). Legacy triggers:
  "8-bit-orbit", "zhangzara-8-bit-orbit", "html-ppt-zhangzara-8-bit-orbit", "interactive-learn-ripples".
zh_description: |
  **HTML 互动 PPT 幻灯**（zhangzara 8-Bit Orbit 霓虹像素全套视觉），叠加信息图 + 微型参数游戏。
  保留完整多页幻灯系统，禁止缩成单页卡片。示例：指数 vs 逻辑斯蒂增长；可替换任意学科参数实验。
triggers:
  - "参数探险"
  - "互动学习"
  - "互动幻灯"
  - "interactive PPT"
  - "parameter explorer"
  - "interactive learn"
  - "8-bit-orbit"
  - "zhangzara-8-bit-orbit"
  - "html-ppt-zhangzara-8-bit-orbit"
  - "interactive-learn-8-bit-orbit"
  - "interactive-learn-ripples"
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
    用 interactive-learn-8-bit-orbit 做**中文 HTML PPT 幻灯**（完整 zhangzara 8-Bit Orbit 视觉，禁止单页卡片）：
    示例主题「指数 vs 逻辑斯蒂增长」，至少一页嵌入双滑杆 + 实时 SVG 曲线信息图，其余页为讲解幻灯；
    保留霓虹像素美术、翻页导航；图例标明实线=事实示意、虚线=模型。按 brief 替换为任意学科参数题。
---

# 霓虹像素 · 参数探险幻灯课

**HTML PPT / deck** + **信息图互动** + **微型游戏化学习**。视觉皮肤 = zhangzara 8-Bit Orbit（完整保留）。

## 形态

- `od.mode: deck` — 全屏 16:9 幻灯，箭头/圆点/键盘翻页。
- 1–2 页嵌入控件（滑杆、即时 SVG/信息图）；其余页为精美讲解幻灯。
- 中文文案；页脚/图例：「教学示意 · 可替换为任意学科」。
- 控件内操作不触发翻页（input/button 事件隔离）。

## 视觉约束

- **禁止**剥离 `<style>`、slide 类、装饰 SVG、扫描线/星场/颗粒层。
- **禁止**改色板或换字体栈；只改文案与互动逻辑。

## 工作流

1. 克隆 `example.html`（完整多页 upstream 结构）。
2. 保持中文 + 至少一页参数信息图 + 计分/提示反馈。
3. 图例：实线=观测/事实示意；虚线=模型。
4. 关键互动区加 `data-od-id`；自包含 HTML。

## 输出

一个 `<artifact>` HTML 幻灯文件。
