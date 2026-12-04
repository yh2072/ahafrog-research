<div align="center">

<img src="docs/assets/readme/logo.png" alt="AhaFrog" width="132">

# AhaFrog-Research：开源的、人在环路里的科研工作台

**让 AI 干活，让人思考。** *Let the AI do the chores. Keep the thinking.*

*从 Zotero 分叉的桌面科研软件：找文献、读懂、写作、绘图、写代码，都在同一个项目里。*

[English](README.md) · **简体中文**

[![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Release](https://img.shields.io/badge/release-v10.4-7fb9e6.svg)](https://github.com/yh2072/ahafrog-research/releases)
[![Platform](https://img.shields.io/badge/platform-macOS-lightgrey.svg)](#安装)
[![Runtime](https://img.shields.io/badge/runtime-Firefox%20140%20ESR-orange.svg)](#安装)
[![Built on Zotero](https://img.shields.io/badge/built%20on-Zotero-cc2936.svg)](https://github.com/zotero/zotero)

[功能演示](#看它怎么用) · [全部功能](#全部功能) · [需要准备什么](#需要准备什么) · [安装](#安装) · [快速开始](#快速开始)

</div>


<img src="docs/assets/readme/demo/zh/projects.svg" alt="项目主页" width="100%">


## 简介

> 做一个课题要来回切十几个软件：一个检索、一个阅读、一个翻译、一个做幻灯片、一个写代码。“全自动科研”解决不了这件事，还让人很难插手。**AhaFrog-Research** 反过来做：一个从 Zotero 分叉的开源软件，让你在 **找文献 → 读懂 → 产出 → 写代码** 的每一步都在环路里。AI 干杂活：它提建议，你接受或拒绝；它说到论文的地方能点回原文那一页，方便你核对。项目就是一个普通文件夹，关掉软件，做出来的东西仍然是 `.md`、`.tex`、`.svg`、`.docx`、`.py` 文件。

<div align="center">
  <img src="docs/assets/readme/problem.jpg" alt="做一个课题，要在十几个软件间来回切换。" width="68%">
</div>

## 📢 新闻

* **[2026-12-03]** 📎 **v10.4。** LaTeX 支持上传 zip 和文件，ACL、COLM 的 style 文件恢复下载，文档可以选择引用样式。
* **[2026-12-03]** 🛠️ **v10.3。** 就长论文提问时会检索全文，不再只看开头；部分 PDF 的主图提取不再崩溃；译文边翻边存；练习窗口可以拖动。
* **[2026-11-29]** 🚀 **v10.2。** 编码工作台现在随安装包一起发布，不再只存在于源码目录里。

## 看它怎么用

下面的动画是**按软件界面画出来的示意动画**，里面的论文、作者和数字都是虚构的，用来说明每个功能怎么运作；动画里的按钮名称和软件里一致。

The animations below are **drawn mock-ups** of the interface, with made-up papers, people and numbers. They show how each feature behaves. The labels in them are the ones the app uses.

### 01 · 用一句话找论文 · Find papers by describing them
<img src="docs/assets/readme/demo/zh/find-papers.svg" alt="用一句话找论文" width="100%">

用自己的话说要找什么。模型先拟出检索词给你改，再到 OpenAlex、Semantic Scholar、Crossref 检索，只导入你勾选的。<br>
Say what you need in your own words. A model drafts search queries that you can edit, the search runs over OpenAlex, Semantic Scholar and Crossref, and only what you tick is imported.

- 每条结果附一句理由，并标出：已在库中、开放获取、预印本、估计分区。<br>
  Each result gets a one-line reason, plus badges: already in your library, open access, preprint, estimated quartile.
- 可筛选：年份、仅综述、最低被引、仅开放获取、研究设计、样本量、期刊、领域等。<br>
  Filters: years, reviews only, minimum citations, open access only, study design, sample size, journals, fields and more.
- 支持**被引**、**相关文章**、**所有版本**；撤稿论文会隐藏。<br>
  Follow **Cited by**, **Related** and **Versions**; retracted papers are hidden.

<sub>需要：联网；检索本身不需要 key。没配模型时没有排序和理由<br>Needs: network; no search key required. Without a model there is no ranking or reasons</sub>

### 02 · 浏览器里直接把论文收进项目 · A browser that saves into the project
<img src="docs/assets/readme/demo/zh/browser.svg" alt="浏览器里直接把论文收进项目" width="100%">

软件里的真浏览器标签页。走你自己机构的权限拿到付费论文，PDF 带着题录直接进项目。<br>
A real web tab inside the app. Reach a paywalled PDF through your own institution and it lands in the project with its metadata.

- 带 DOI 的页面会出现**通过机构获取 PDF**（LibKey）。<br>
  **Get PDF via institution** (LibKey) appears on pages that carry a DOI.
- 打开过的 PDF 可以自动保存；登录状态和下载器共用。<br>
  PDFs you open can be saved automatically; sign-in cookies are shared with the downloader.
- 选中文字可以**找相关文献**；浏览器连接器（Zotero Connector）同样可用。<br>
  Selected text offers **Find related papers**. The browser connector (Zotero Connector) works too.

<sub>需要：机构按钮需要所在机构的 LibKey 编号<br>Needs: an institution LibKey number for the institutional button</sub>

### 03 · 划一段，就能处理 · Act on any selection
<img src="docs/assets/readme/demo/zh/reader.svg" alt="划一段，就能处理" width="100%">

Zotero 的 PDF / EPUB / 网页快照阅读器和批注，划词弹窗里多了四个按钮。<br>
Zotero’s reader for PDF, EPUB and web snapshots, with annotations, and four more buttons in the selection popup.

- **改写**：原文和改写并排，可编辑，带文内引用；可复制、作为修订插入文档、或加进笔记。<br>
  **Paraphrase**: original and rewrite side by side, editable, with the in-text citation; copy it, insert it into a document as a proposed change, or add it to a note.
- **翻译**：就在弹窗里翻成界面语言，原文译文一起存笔记。<br>
  **Translate**: into the interface language, right in the popup; keep both in a note.
- **练习**和**找文献**（选中内容里有 DOI 时直接打开原文）。<br>
  **Practice** and **Find papers** (a DOI in the selection opens the paper instead).
- **朗读**：可从此处开始，用系统语音或免费的微软 Edge 语音。<br>
  **Read Aloud** from here, with system voices or free Microsoft Edge voices.

<sub>需要：改写、翻译、练习需要 AI 模型；Edge 语音需要 `pip3 install edge-tts`<br>Needs: an AI model for paraphrase, translate and practice; `pip3 install edge-tts` for Edge voices</sub>

### 04 · 阅读模式与全文翻译 · Reading Mode with translation
<img src="docs/assets/readme/demo/zh/reading-mode.svg" alt="阅读模式与全文翻译" width="100%">

PDF 按阅读顺序重排成单栏，目录用 PDF 自带书签。<br>
The PDF reflowed into one column, in reading order, with the bookmarks as the outline.

- **原文**、**译文**、**逐段对照**（译文排在每段下面）三种看法。<br>
  Switch between **Original**, **Translation** and **Side by side** (each translation sits under its paragraph).
- 从你正在看的位置开始翻，翻到哪存到哪。<br>
  Translation starts with what you are looking at and is saved as it goes.
- 带编号的图移到正文第一次提到它的地方；可复制为 Markdown 或存入笔记。<br>
  Numbered figures move next to where the text first mentions them. Copy as Markdown or save to a note.

<sub>需要：翻译需要 AI 模型<br>Needs: an AI model for translation</sub>

### 05 · 带我读这张图 · Walk me through this figure
<img src="docs/assets/readme/demo/zh/figure.svg" alt="带我读这张图" width="100%">

内置检测器在本机找出论文主图。右键任意一张，按步骤讲给你听。<br>
Main figures are found on your machine by a bundled detector. Right-click one and it is explained step by step.

- 图上打编号，一步一段讲解，可缩放拖动。<br>
  Numbered pins on the figure, one explanation per step, zoom and pan.
- 引用的原句会和页面文字核对，对不上的删掉。<br>
  A quoted sentence is checked against the page text; one that is not there is removed.
- 主图也会出现在侧栏、笔记本、画布和生成的幻灯片里。<br>
  Figures also appear in the sidebar, the notebook, the canvas and generated slides.

<sub>需要：讲解需要支持看图的模型；找图本身离线完成<br>Needs: a vision-capable model for the walkthrough; detection itself is offline</sub>

### 06 · 读完马上考自己 · Practice what you just read
<img src="docs/assets/readme/demo/zh/practice.svg" alt="读完马上考自己" width="100%">

把一段话、一个段落或整篇论文变成练习题，面板可以拖到任意位置。<br>
Turn a passage, a paragraph or the whole paper into exercises, in a panel you can drag anywhere.

- 选择、判断、填空、排序、闪卡五种题型。<br>
  Multiple choice, true/false, fill-in-the-blank, ordering and flashcards.
- 答错会讲原因，之后再考一次。<br>
  Wrong answers explain themselves and come back once.
- 做完可存成复习笔记。（整篇模式读取前 6 万字符。）<br>
  Save a finished round as a study note. (The whole-paper mode reads the first 60,000 characters.)

<sub>需要：AI 模型<br>Needs: an AI model</sub>

### 07 · 追问本文 · Ask this paper
<img src="docs/assets/readme/demo/zh/ask.svg" alt="追问本文" width="100%">

论文旁边的对话。点一下引用，PDF 里对应的句子就高亮。<br>
A chat beside the paper. Click a citation and the supporting sentence is highlighted in the PDF.

- 对话存成子笔记；自动建议开场问题和追问。<br>
  Conversations are saved as child notes; starter and follow-up questions are suggested.
- 模型可以做只读查找（找段落、读论文、搜文库），并告诉你查了几次。<br>
  The model may run read-only lookups (find passages, read a paper, search the library) and says how many.
- 长论文用关键词加向量检索全文，而不是截断开头。<br>
  Long papers are searched with keyword and vector retrieval rather than truncated.
- 常用指令（**AI 洞察**）可以对任意论文运行，结果存为笔记。<br>
  Saved prompts (**AI Insights**) run on any paper and keep the result as a note.

<sub>需要：AI 模型。引用是供你核对的链接，软件不做逐条事实核查<br>Needs: an AI model. Citations are links you should check; there is no claim-by-claim fact check</sub>

### 08 · 整个分类就是一本笔记本 · A notebook over a whole collection
<img src="docs/assets/readme/demo/zh/notebook.svg" alt="整个分类就是一本笔记本" width="100%">

分类里的每篇论文都是一个可开可关的来源。<br>
Every paper in a collection is a source you can switch on or off.

- **通读全部来源**做比较，或**检索相关段落**找出处。（超过 Token 预算时只发送检索到的段落。）<br>
  **Read all sources** for comparison, or **Search passages** to find who says what. (Past the token budget, only retrieved passages are sent.)
- 一键把**文献综述**或**研究空白**写进笔记，解析不了的引用会列出来。<br>
  One click writes a **literature review** or **research gaps** into a note, listing citations it could not resolve.
- 可接科学数据库（UniProt、ChEMBL、ClinicalTrials.gov、GWAS Catalog、Ensembl）和你自己的 MCP 服务器。<br>
  Scientific databases (UniProt, ChEMBL, ClinicalTrials.gov, GWAS Catalog, Ensembl) and your own MCP servers can add evidence.

<sub>需要：AI 模型；跨多篇检索还需要向量模型<br>Needs: an AI model; multi-paper search also needs an embedding model</sub>

### 09 · 用来想问题的无限画布 · An infinite canvas for thinking
<img src="docs/assets/readme/demo/zh/canvas.svg" alt="用来想问题的无限画布" width="100%">

便签、图形、连线、画框，拖进来的论文和批注能点回原处。<br>
Notes, shapes, connectors and frames, with papers and PDF annotations that link back to their source.

- 14 个研究模版：文献对比矩阵、研究框架、IMRaD、实验设计流程、消融实验矩阵、Rebuttal 应对板等。<br>
  14 research templates: comparison matrix, research framework, IMRaD, experiment design, ablation matrix, rebuttal board and more.
- **画布 AI** 可总结所选、便签分组、建议连线、生成思维导图和研究问题，逐条接受或拒绝。<br>
  **Canvas AI** summarizes a selection, groups notes, proposes links, draws a mind map or research questions. Each is a proposal you accept or reject.
- 编码代理可以通过 MCP 服务器往画布上摆内容。<br>
  Coding agents can lay out boards through an MCP server.

<sub>需要：画布 AI 需要 AI 模型<br>Needs: an AI model for Canvas AI</sub>

### 10 · 带修订的文档编辑器 · Documents with tracked AI edits
<img src="docs/assets/readme/demo/zh/document.svg" alt="带修订的文档编辑器" width="100%">

在软件里编辑真正的 `.docx`、`.xlsx`、`.pptx`。AI 的改动以修订形式出现。<br>
Real `.docx`, `.xlsx` and `.pptx` files, edited in the app. AI changes arrive as revisions.

- **AI 创作**可起草摘要、引言、综述、方法、基金申请书、审稿回复等。<br>
  **AI Write** drafts abstracts, introductions, reviews, methods, grant proposals, reviewer responses and more.
- 智能编辑、续写、校对、3 个版本、平行翻译、总结、与文档对话、期刊排版（APA 7、Chicago、IEEE、MLA、Nature，或按样例）。<br>
  Smart edit, continue, proofread, three versions, parallel translation, summarize, chat with the document, journal formatting (APA 7, Chicago, IEEE, MLA, Nature, or from a sample).
- 从文库**插入引用**，为论断推荐文献，选择引用样式（IEEE 编号、APA、Chicago），参考文献表自动更新；从阅读器粘贴的摘录会变成活引用。<br>
  **Cite** from your library, get suggestions for a claim, choose the citation style (IEEE numbered, APA, Chicago), and keep the bibliography updated. Excerpts pasted from the reader become live citations.
- 菜单里有查找替换、大纲、表格、图表、公式、脚注、交叉引用、批注、比较文档；表格另有图表和数据透视表。<br>
  Menus cover find and replace, outline, tables, charts, equations, footnotes, cross-references, comments and document compare. Spreadsheets add charts and pivot tables.

<sub>需要：AI 工具栏需要模型；编辑和引用不需要<br>Needs: an AI model for the AI ribbon; editing and citing work without one</sub>

### 11 · 从论文到组会幻灯片 · Slides from your papers
<img src="docs/assets/readme/demo/zh/slides.svg" alt="从论文到组会幻灯片" width="100%">

大纲生成幻灯片，或者直接用项目里的论文和主图做组会汇报。<br>
Outline to slides, or a group-meeting deck built from the project’s papers and their figures.

- 以提案形式生成；对不上原文的数字、缺失的引用会标出来。<br>
  Slides arrive as proposals; unsupported numbers and missing citations are flagged.
- 润色、精简、演讲者备注、统一风格、放映、导出 PDF。<br>
  Polish, shorten, speaker notes, unify style, present, export PDF.
- 海报和精排版幻灯片用 **Studio**：150 套设计系统，可导出 `.pptx`（首次打开时选择本机代理或自带密钥）。<br>
  **Studio** goes further for posters and designed decks, with 150 design systems and `.pptx` export (on first open, choose a local agent or your own key).

<sub>需要：AI 模型；Studio 随发布版提供<br>Needs: an AI model; Studio is bundled in release builds</sub>

### 12 · 按会议和期刊模版开写 · Start from the venue’s template
<img src="docs/assets/readme/demo/zh/latex-templates.svg" alt="按会议和期刊模版开写" width="100%">

25 个 LaTeX 模版和 12 个 Word 模版：从 NeurIPS、ACL 到 Elsevier、IEEE 和中文学位论文。<br>
25 LaTeX templates and 12 Word templates, from NeurIPS and ACL to Elsevier, IEEE and Chinese theses.

- 会议 style 文件在你点了之后才从官网下载，也可以指定自己那份（单个文件或会议给的 zip）。<br>
  Conference style files are downloaded from the venue only when you ask, or you point at your own copy (files, or the venue’s zip).
- **上传 zip 或文件**，从现成项目开始。<br>
  **Upload a zip or files** to start from a project you already have.
- 导言区自动指向它们，`refs.bib` 按项目文献生成。<br>
  The preamble is pointed at them and `refs.bib` is generated from the project.

<sub>需要：LaTeX 需要本机 TeX；Word 模版什么都不需要<br>Needs: a TeX install for LaTeX; Word templates need nothing</sub>

### 13 · 报错能看懂的 LaTeX 编辑器 · LaTeX with errors explained
<img src="docs/assets/readme/demo/zh/latex.svg" alt="报错能看懂的 LaTeX 编辑器" width="100%">

代码、文件树、PDF 预览在同一个标签页。<br>
Editor, file tree and live PDF in one tab.

- 自动编译；报错附人话解释和**用 AI 修复**。<br>
  Auto-compile; errors with plain-language hints and **Fix with AI**.
- AI 改动逐块接受或拒绝，编造的引用键会标出。<br>
  AI edits shown hunk by hunk, with invented citation keys flagged.
- PDF 与源码双向跳转；命令和引用键自动补全。<br>
  Jump from PDF to source and back; autocomplete for commands and citation keys.
- 把文件或 zip 加进当前论文；不覆盖已有文件，也不解出 `latexmkrc`。<br>
  Add files or a zip to the open paper; nothing is overwritten, and `latexmkrc` is never unpacked.

<sub>需要：MacTeX 或 TeX Live；AI 操作需要模型<br>Needs: MacTeX or TeX Live; an AI model for the AI actions</sub>

### 14 · 论文图、示意图和海报 · Figures, diagrams and posters
<img src="docs/assets/readme/demo/zh/draw.svg" alt="论文图、示意图和海报" width="100%">

矢量编辑器，内置 25 个模版和开源科研图标。<br>
A vector editor with 25 templates and open science icon sets.

- 海报、图形摘要、机制通路、PRISMA、甘特图、社交卡片。<br>
  Posters, graphical abstracts, mechanism pathways, PRISMA, Gantt, social cards.
- 素材库支持中英文搜索，CC BY 素材附署名文本。<br>
  Icon library searchable in Chinese or English, with attribution text for CC BY sets.
- AI 可按描述生成、改进所选、写图注，接受前只是草稿。导出 PDF、PNG、SVG。<br>
  AI can describe-to-draw, improve a selection or write a caption; results stay as drafts until accepted. Export PDF, PNG, SVG.

<sub>需要：AI 操作需要模型<br>Needs: an AI model for the AI actions</sub>

### 15 · 文库旁边的代码工作区 · A code workspace beside your library
<img src="docs/assets/readme/demo/zh/coding.svg" alt="文库旁边的代码工作区" width="100%">

直接打开项目文件夹的 VS Code 式工作台，论文全文和主图触手可及。<br>
A VS Code-style workbench on the project folder, with papers, full text and figures already within reach.

- 可用软件配置的模型对话，或在工作台里用 **Claude Code**；其他命令行代理在终端打开。<br>
  Chat with the app’s own model, or **Claude Code** inside the workbench; other CLI agents open in a terminal.
- 只读的文库 MCP 服务器（仅本机、需令牌）自动写进项目的 `.mcp.json`。<br>
  A read-only library MCP server (local, token-protected) is wired into the project’s `.mcp.json`.
- 项目内的改动直接生效；运行命令和访问项目外要先同意。Jupyter 首次使用时下载扩展。<br>
  Edits inside the project are applied; commands and outside access ask first. Notebooks work after a one-time extension download.

<sub>需要：发布版自带；代理功能需要命令行代理<br>Needs: bundled in release builds; a CLI agent for agent features</sub>

### 16 · 论文智能体：复现并核对一篇论文 · Paper agents: check a paper against itself
<img src="docs/assets/readme/demo/zh/paper-agents.svg" alt="论文智能体：复现并核对一篇论文" width="100%">

收集论文的代码数据链接和它报告的数字，让本机代理跑起来，再对照。<br>
Collect a paper’s code and data links and its reported numbers, let a local agent build it, and compare.

- 不经你确认不运行任何东西。<br>
  Nothing runs until you confirm.
- 标出复现了几个数值，对不上的照实显示。<br>
  A badge shows how many values reproduced; mismatches stay visible.
- 结果可以做成对话里可调用的工具，也能跨论文分析。<br>
  The result can be published as a tool the chat may call, and several papers can be analysed together.

<sub>需要：本机命令行代理、模型和网络<br>Needs: a local CLI agent, a model and network</sub>

### 17 · 每个项目一张进度表 · A plan for each project
<img src="docs/assets/readme/demo/zh/planner.svg" alt="每个项目一张进度表" width="100%">

里程碑加三列看板，存在项目的 `planner.json` 里。<br>
Milestones and a three-column board, saved in the project as `planner.json`.

- 任务可拖动，也能用方向键移动。<br>
  Drag tasks or move them with the arrow keys.
- **项目报告**对全部文献运行模版，生成笔记和 HTML 文件。<br>
  A **project report** runs a template over all the papers and saves a note and an HTML file.

### 18 · 你的模型，你的密钥 · Your model, your key
<img src="docs/assets/readme/demo/zh/settings.svg" alt="你的模型，你的密钥" width="100%">

软件不内置、也不附带任何密钥。<br>
Nothing is bundled and no key is shipped.

- OpenAI、Anthropic、DeepSeek、通义千问、Kimi、智谱 GLM、OpenRouter、本机 Ollama，或任何兼容 OpenAI 的接口。<br>
  OpenAI, Anthropic, DeepSeek, Qwen, Kimi, Zhipu GLM, OpenRouter, local Ollama, or any OpenAI-compatible endpoint.
- 主模型、快速模型、向量模型、图像模型可分别指定。<br>
  Assign separate models for main, fast, embedding and image work.
- 密钥用系统钥匙串加密。Mac 上安装或更新后第一次读取时会要你输登录密码，请点**始终允许**。<br>
  Keys are encrypted with the system keychain. On a Mac it asks for your login password the first time after an install or update; choose **Always Allow**.

## 全部功能

完整清单和入口位置。下面列的都在本仓库里。


<details open>
<summary><b>项目与文库</b></summary>

| 功能 | 做什么 | 在哪里 |
|---|---|---|
| 项目主页 | 所有项目、作品，以及接下来能做什么 | 主页按钮，⇧⌘H |
| 项目 = 分类 + 文件夹 | `papers/ notes/ canvas/ draw/ office/ latex/ studio/ code/ data/ reports/`，论文是真实文件 | 主页 |
| 作品 | 按类型筛选、打开、定位、改名、删除；同时出现在文库列表里 | 主页、文库 |
| 项目文件窗格 | 文献列表下方的文件浏览器，跟随选中项 | 文库窗口 |
| 规划与项目报告 | 里程碑、看板、基于全部文献的 AI 报告 | 主页 → 规划 / 更多 |
| Markdown ↔ 笔记 | 项目里的 `.md` 与文库笔记双向同步，冲突时两份都留 | 自动 |
| 按章节拆分 | 一本 PDF/EPUB 书按章拆成多个附件 | 右键书籍条目 |
| 继承自 Zotero | 分类、标签、高级搜索、查重、订阅、群组、导入向导、引用样式、约 750 个网页抓取器 | 文库 |

</details>


<details>
<summary><b>检索与采集</b></summary>

| 功能 | 做什么 | 在哪里 |
|---|---|---|
| 找论文 | 描述式检索，带筛选和理由 | 主页 → 找论文 |
| 内置浏览器 | 机构权限取 PDF、自动保存、划词找相关 | 主页 → 浏览器 |
| 浏览器连接器 | 在你自己的浏览器里用 Zotero Connector 保存（端口 23219） | 你的浏览器 |
| 批量机构下载 | 按项目 `data/references_jcr.csv` 里的 DOI 慢速下载，遇验证码即停。只认这一种清单格式 | 浏览器工具栏 |
| 问答面板检索 | 基于 OpenAlex、Crossref、arXiv 回答，可存入文库 | 视图 → AI 问答面板 → 检索文献 |

</details>


<details>
<summary><b>阅读与理解</b></summary>

| 功能 | 做什么 | 在哪里 |
|---|---|---|
| 阅读器 | PDF、EPUB、网页快照；高亮、下划线、笔记、手绘 | 打开任意文献 |
| 改写 · 翻译 · 练习 · 找文献 | 对选中内容操作 | 划词弹窗 |
| 阅读模式翻译 | 全文翻译，边翻边存 | 阅读模式顶部栏 |
| 朗读 | 系统语音或免费 Edge 语音 | 阅读器工具栏 |
| 主图与讲解 | 本机识别主图；分步讲解 | 右键图片；侧栏 |
| 追问本文 · AI 洞察 | 带引用的对话；可复用指令，结果存笔记 | 右侧条目面板 |
| AI 笔记本 | 跨整个分类提问和综述 | 工具 → AI 笔记本 |
| 问问文库 | 带引用的回答直接写进笔记或画布 | 笔记里的 “/” 菜单 |
| 来源记录 | 哪些是你写的、AI 写的、数据源给的 | 条目面板 → 来源 |
| 转换 | 选中条目或分类 → 演示文稿、Word 报告、文献综述 | 右键 → AI |

</details>


<details>
<summary><b>写作与制作</b></summary>

| 功能 | 做什么 | 在哪里 |
|---|---|---|
| 块笔记 | 带引用、大纲、图片的块编辑器 | 新建笔记 |
| 画布 | 模版、文献卡片、画布 AI；条目画布可把画框当幻灯片放映 | 主页 → 画布 |
| 文档 · 表格 · 幻灯片 | 真 Office 文件、修订、引用样式、AI 工具栏、可导入、可用 Word/Excel/PowerPoint 打开 | 主页 → 文档 / 更多 |
| LaTeX 与 Word 模版 | 25 + 12 个模版，上传 zip 和文件、编译、双向跳转、AI 修复 | 主页 → 写论文 |
| 绘图 | SVG 编辑器、模版、素材、AI 绘图 | 主页 → 绘图 |
| Studio 学术设计 | 用论文做海报、幻灯片、原型；导出 `.pptx` / HTML | 主页 → 设计 |
| AI 助手面板 | 本机代理在项目里处理文档、幻灯片、图 | 编辑器工具栏 |
| 产物 | AI 笔记、设计稿、画布登记在条目上，可发给对话、画布、代码 | 条目面板 |

</details>


<details>
<summary><b>代码与实验</b></summary>

| 功能 | 做什么 | 在哪里 |
|---|---|---|
| 代码工作区 | 项目文件夹上的编辑器、终端、搜索、对话 | 主页 → 代码 |
| 文库与画布 MCP | 代理读取检索结果、全文、主图、批注、笔记；文库只读 | 自动 |
| 论文智能体 | 复现论文、跨论文分析 | 主页 → 论文智能体 |

</details>


<details>
<summary><b>软件本身</b></summary>

| 功能 | 做什么 | 在哪里 |
|---|---|---|
| 外观 | 浅色/深色、六种主题色或自定义、三种风格、可换界面字体，阅读器跟随 | 设置 → 常规 |
| 中英文 | 整套界面双语 | 跟随系统语言 |
| 标签页 | 重命名、固定、在访达中显示、重启后恢复 | 标题栏 |
| 小青蛙 | 像素小蛙在空白页陪你，达成里程碑时庆祝 | 到处都是 |
| 你的数据 | 文库在 `~/AhaFrog-Research`，不碰 Zotero 目录；项目是普通文件 | — |

</details>


## 需要准备什么

| 想用 | 需要 |
|---|---|
| 文库、阅读器、批注、浏览器、文档、绘图、画布、规划 | 什么都不需要 |
| AI 功能（提问、翻译、练习、写作工具栏、画布 AI） | 你自己的模型 API key，或本机运行的 Ollama |
| 主图讲解 | 支持看图的模型 |
| 跨很多篇论文检索 | 另需向量模型 |
| 编译 LaTeX | MacTeX 或 TeX Live |
| Claude Code 等代理、论文智能体、AI 助手面板 | 装好并登录对应的命令行工具 |
| 代码工作区和 Studio | 发布版安装包（源码 `dir_build` 需额外配置） |
| Edge 朗读语音 | `pip3 install edge-tts` |
| 通过学校拿 PDF | 学校的 LibKey 编号 |

## 目前的限制

- 以 macOS 为主，Windows 和 Linux 还没打磨。
- 安装包是 ad-hoc 签名、未经公证，第一次打开会被系统拦一次。
- 文库同步指向 AhaFrog 自己的后端，目前不要把它当作可依赖的公共服务。
- AI 可能出错。引用是为了让你核对，软件不逐条验证说法。
- Anthropic 没有向量接口，单用它无法跨多篇检索。
- 协作靠项目文件夹本身（git、共享盘），没有内置的多人功能。

## 安装

**下载安装包**：在 [Releases](https://github.com/yh2072/ahafrog-research/releases) 下载 `AhaFrog-Research-<版本>.dmg`（通用二进制，Apple 芯片和 Intel，macOS 10.15 或更高），拖进“应用程序”，第一次打开时**右键 → 打开**。如果仍被拦，到“系统设置 → 隐私与安全性”里允许。

**或从源码构建**（Node.js 22 以上，约 1 GB 空闲磁盘）：

```bash
git clone https://github.com/yh2072/ahafrog-research.git
cd ahafrog-research
npm install
npm run build
dist/app/scripts/fetch_xulrunner -p m   # 只需一次：Firefox 140 ESR，约 170 MB
dist/app/scripts/dir_build -p m         # 组装 dist/app/staging/AhaFrog-Research.app
open dist/app/staging/AhaFrog-Research.app
```

## 快速开始

1. 打开软件。文库放在 `~/AhaFrog-Research`（可在“设置 → 高级”里改）。
2. “设置 → AI”：选服务商、填密钥、点**测试连接**。
3. 在项目主页选一个存放研究的文件夹，新建项目。
4. **找论文**，或把 PDF 拖进来。
5. 打开一篇，划一段试试；再试笔记本、文档或代码工作区。

## 站在三个开源项目上

| 项目 | 我们用了什么 | 许可证 |
|---|---|---|
| **[Zotero](https://github.com/zotero/zotero)** | 文库、同步客户端、阅读器、引用样式、网页抓取器 | AGPL-3.0 |
| **[Void](https://github.com/voideditor/void) / VS Code** | 代码工作区的外壳，做了大量改造 | Apache-2.0 · MIT |
| **[Open Design](https://github.com/nexu-io/open-design)** | Studio 生成工作区 | Apache-2.0 |

每个打包进来的组件保留自己的许可证文本，见 [NOTICE.md](NOTICE.md)。

## 许可证

[AGPL-3.0](LICENSE)，作为 Zotero 的分支。


---

<div align="center">

**杂活，交给 AI；力气，留给真正重要的研究问题。**<br>
*Chores to the AI; effort to the research question that matters.*

</div>

