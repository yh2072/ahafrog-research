---
name: interactive-learn-blue-professional
zh_name: 钴蓝专业 · 统计功效幻灯课
en_name: Statistical Power Deck · Blue Professional
description: |
  **HTML PPT / slide deck** (zhangzara Blue Professional skin) with **infographic + slider-driven power gauge learning**.
  Full multi-slide cream + cobalt presentation — NOT a simplified single-page card. Preserve ALL CSS, layout-cover
  through layout-closing, progress bar, and nav controls from the zhangzara theme.
  At least 1 slide embeds sliders updating a power gauge infographic with Chinese readout; remaining slides are
  rich explanatory PPT content. **Generalizable** to biostat, experimental design, physics uncertainty, economics.
  Demo: sample size vs statistical power. Legacy triggers:
  "blue-professional", "zhangzara-blue-professional", "html-ppt-zhangzara-blue-professional",
  "interactive-learn-attention-shift".
zh_description: |
  **HTML 互动 PPT 幻灯**（zhangzara Blue Professional 奶油钴蓝全套视觉），叠加滑杆驱动的功效仪表盘信息图。
  保留完整多页幻灯；示例「样本量与统计功效」；可替换任意实验设计参数题。
triggers:
  - "假设检验工作台"
  - "统计功效"
  - "互动幻灯"
  - "interactive PPT"
  - "hypothesis workbench"
  - "interactive learn"
  - "blue-professional"
  - "zhangzara-blue-professional"
  - "html-ppt-zhangzara-blue-professional"
  - "interactive-learn-blue-professional"
  - "interactive-learn-attention-shift"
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
    用 interactive-learn-blue-professional 做**中文 HTML PPT 幻灯**（完整 Blue Professional 视觉，禁止单页卡片）：
    示例「样本量与统计功效」，至少一页嵌入滑杆 + 功效仪表盘信息图 + 中文解读，其余页为讲解幻灯；
    保留钴蓝专业美术与翻页导航。按 brief 替换为任意实验设计/假设检验参数题。
---

# 钴蓝专业 · 统计功效幻灯课

**HTML PPT / deck** + **滑杆信息图** + **假设检验游戏化学习**。视觉皮肤 = zhangzara Blue Professional（完整保留）。

## 形态

- `od.mode: deck` — 全屏 16:9 幻灯，进度条 + 圆角导航按钮。
- 1–2 页嵌入 n/d/α 滑杆 + 功效仪表盘 + 「正确/再试」提示。
- 页脚：「教学示意 · 可替换为任意学科」。

## 视觉约束

- **禁止**剥离 CSS、layout-* 系列、accent-line 装饰。
- **禁止**改奶油+钴蓝色板；只改文案与滑杆逻辑。

## 工作流

1. 克隆 `example.html`。
2. 中文 + 滑杆 + 仪表盘/数值读出 + 反馈文案。
3. 图例区分「观测/计算示意」与「简化模型假设」。
4. 关键区加 `data-od-id`。

## 输出

一个 `<artifact>` HTML 幻灯文件。
