<div align="center">

<img src="docs/assets/readme/logo.png" alt="AhaFrog" width="132">

# AhaFrog-Research: An Open, Human-in-the-Loop Research Workbench

**让 AI 干活，让人思考。** *Let the AI do the chores. Keep the thinking.*

*A desktop research app forked from Zotero: find, read, understand, write, draw, code — in one project.*

**English** · [简体中文](README.zh-CN.md)

[![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Release](https://img.shields.io/badge/release-v10.4-7fb9e6.svg)](https://github.com/yh2072/ahafrog-research/releases)
[![Platform](https://img.shields.io/badge/platform-macOS-lightgrey.svg)](#installation)
[![Runtime](https://img.shields.io/badge/runtime-Firefox%20140%20ESR-orange.svg)](#installation)
[![Built on Zotero](https://img.shields.io/badge/built%20on-Zotero-cc2936.svg)](https://github.com/zotero/zotero)

[Tour](#see-it-work) · [Every feature](#every-feature) · [What you need](#what-you-need) · [Install](#installation) · [Quick Start](#quick-start)

</div>


<img src="docs/assets/readme/demo/en/projects.svg" alt="Projects home" width="100%">


## Overview

> One research project means a dozen programs: one to search, one to read, one to translate, one for slides, one for code. "Fully automatic research" does not fix that, and it leaves you little room to step in. **AhaFrog-Research** is built the other way round: one open-source app, forked from Zotero, that keeps you in the loop through **find → read → produce → code**. The AI does the chores. It proposes; you accept or reject. What it says about a paper links back to the page, so you can check it. A project is an ordinary folder, so everything you make is still a `.md`, `.tex`, `.svg`, `.docx` or `.py` file when the app is closed.

<div align="center">
  <img src="docs/assets/readme/problem.jpg" alt="做一个课题，要在十几个软件间来回切换。 (One research project means switching between a dozen programs.)" width="68%">
</div>

## 📢 News

* **[2026-12-03]** 📎 **v10.4.** LaTeX takes a zip or files, ACL and COLM style files download again, and a document can choose its citation style.
* **[2026-12-03]** 🛠️ **v10.3.** Questions about a long paper now search all of it, not just its opening. Figure extraction no longer crashes on some PDFs, translations are saved as they go, and the practice window can be dragged.
* **[2026-11-29]** 🚀 **v10.2.** The Coding workbench now ships inside the installed app instead of living only in a source checkout.

## See it work

The animations below are **drawn mock-ups** of the interface, with made-up papers, people and numbers. They show how each feature behaves. The labels in them are the ones the app uses.

下面的动画是**按软件界面画出来的示意动画**，里面的论文、作者和数字都是虚构的，用来说明每个功能怎么运作；动画里的按钮名称和软件里一致。

### 01 · Find papers by describing them · 用一句话找论文
<img src="docs/assets/readme/demo/en/find-papers.svg" alt="Find papers by describing them" width="100%">

Say what you need in your own words. A model drafts search queries that you can edit, the search runs over OpenAlex, Semantic Scholar and Crossref, and only what you tick is imported.<br>
用自己的话说要找什么。模型先拟出检索词给你改，再到 OpenAlex、Semantic Scholar、Crossref 检索，只导入你勾选的。

- Each result gets a one-line reason, plus badges: already in your library, open access, preprint, estimated quartile.<br>
  每条结果附一句理由，并标出：已在库中、开放获取、预印本、估计分区。
- Filters: years, reviews only, minimum citations, open access only, study design, sample size, journals, fields and more.<br>
  可筛选：年份、仅综述、最低被引、仅开放获取、研究设计、样本量、期刊、领域等。
- Follow **Cited by**, **Related** and **Versions**; retracted papers are hidden.<br>
  支持**被引**、**相关文章**、**所有版本**；撤稿论文会隐藏。

<sub>Needs: network; no search key required. Without a model there is no ranking or reasons<br>需要：联网；检索本身不需要 key。没配模型时没有排序和理由</sub>

### 02 · A browser that saves into the project · 浏览器里直接把论文收进项目
<img src="docs/assets/readme/demo/en/browser.svg" alt="A browser that saves into the project" width="100%">

A real web tab inside the app. Reach a paywalled PDF through your own institution and it lands in the project with its metadata.<br>
软件里的真浏览器标签页。走你自己机构的权限拿到付费论文，PDF 带着题录直接进项目。

- **Get PDF via institution** (LibKey) appears on pages that carry a DOI.<br>
  带 DOI 的页面会出现**通过机构获取 PDF**（LibKey）。
- PDFs you open can be saved automatically; sign-in cookies are shared with the downloader.<br>
  打开过的 PDF 可以自动保存；登录状态和下载器共用。
- Selected text offers **Find related papers**. The browser connector (Zotero Connector) works too.<br>
  选中文字可以**找相关文献**；浏览器连接器（Zotero Connector）同样可用。

<sub>Needs: an institution LibKey number for the institutional button<br>需要：机构按钮需要所在机构的 LibKey 编号</sub>

### 03 · Act on any selection · 划一段，就能处理
<img src="docs/assets/readme/demo/en/reader.svg" alt="Act on any selection" width="100%">

Zotero’s reader for PDF, EPUB and web snapshots, with annotations, and four more buttons in the selection popup.<br>
Zotero 的 PDF / EPUB / 网页快照阅读器和批注，划词弹窗里多了四个按钮。

- **Paraphrase**: original and rewrite side by side, editable, with the in-text citation; copy it, insert it into a document as a proposed change, or add it to a note.<br>
  **改写**：原文和改写并排，可编辑，带文内引用；可复制、作为修订插入文档、或加进笔记。
- **Translate**: into the interface language, right in the popup; keep both in a note.<br>
  **翻译**：就在弹窗里翻成界面语言，原文译文一起存笔记。
- **Practice** and **Find papers** (a DOI in the selection opens the paper instead).<br>
  **练习**和**找文献**（选中内容里有 DOI 时直接打开原文）。
- **Read Aloud** from here, with system voices or free Microsoft Edge voices.<br>
  **朗读**：可从此处开始，用系统语音或免费的微软 Edge 语音。

<sub>Needs: an AI model for paraphrase, translate and practice; `pip3 install edge-tts` for Edge voices<br>需要：改写、翻译、练习需要 AI 模型；Edge 语音需要 `pip3 install edge-tts`</sub>

### 04 · Reading Mode with translation · 阅读模式与全文翻译
<img src="docs/assets/readme/demo/en/reading-mode.svg" alt="Reading Mode with translation" width="100%">

The PDF reflowed into one column, in reading order, with the bookmarks as the outline.<br>
PDF 按阅读顺序重排成单栏，目录用 PDF 自带书签。

- Switch between **Original**, **Translation** and **Side by side** (each translation sits under its paragraph).<br>
  **原文**、**译文**、**逐段对照**（译文排在每段下面）三种看法。
- Translation starts with what you are looking at and is saved as it goes.<br>
  从你正在看的位置开始翻，翻到哪存到哪。
- Numbered figures move next to where the text first mentions them. Copy as Markdown or save to a note.<br>
  带编号的图移到正文第一次提到它的地方；可复制为 Markdown 或存入笔记。

<sub>Needs: an AI model for translation<br>需要：翻译需要 AI 模型</sub>

### 05 · Walk me through this figure · 带我读这张图
<img src="docs/assets/readme/demo/en/figure.svg" alt="Walk me through this figure" width="100%">

Main figures are found on your machine by a bundled detector. Right-click one and it is explained step by step.<br>
内置检测器在本机找出论文主图。右键任意一张，按步骤讲给你听。

- Numbered pins on the figure, one explanation per step, zoom and pan.<br>
  图上打编号，一步一段讲解，可缩放拖动。
- A quoted sentence is checked against the page text; one that is not there is removed.<br>
  引用的原句会和页面文字核对，对不上的删掉。
- Figures also appear in the sidebar, the notebook, the canvas and generated slides.<br>
  主图也会出现在侧栏、笔记本、画布和生成的幻灯片里。

<sub>Needs: a vision-capable model for the walkthrough; detection itself is offline<br>需要：讲解需要支持看图的模型；找图本身离线完成</sub>

### 06 · Practice what you just read · 读完马上考自己
<img src="docs/assets/readme/demo/en/practice.svg" alt="Practice what you just read" width="100%">

Turn a passage, a paragraph or the whole paper into exercises, in a panel you can drag anywhere.<br>
把一段话、一个段落或整篇论文变成练习题，面板可以拖到任意位置。

- Multiple choice, true/false, fill-in-the-blank, ordering and flashcards.<br>
  选择、判断、填空、排序、闪卡五种题型。
- Wrong answers explain themselves and come back once.<br>
  答错会讲原因，之后再考一次。
- Save a finished round as a study note. (The whole-paper mode reads the first 60,000 characters.)<br>
  做完可存成复习笔记。（整篇模式读取前 6 万字符。）

<sub>Needs: an AI model<br>需要：AI 模型</sub>

### 07 · Ask this paper · 追问本文
<img src="docs/assets/readme/demo/en/ask.svg" alt="Ask this paper" width="100%">

A chat beside the paper. Click a citation and the supporting sentence is highlighted in the PDF.<br>
论文旁边的对话。点一下引用，PDF 里对应的句子就高亮。

- Conversations are saved as child notes; starter and follow-up questions are suggested.<br>
  对话存成子笔记；自动建议开场问题和追问。
- The model may run read-only lookups (find passages, read a paper, search the library) and says how many.<br>
  模型可以做只读查找（找段落、读论文、搜文库），并告诉你查了几次。
- Long papers are searched with keyword and vector retrieval rather than truncated.<br>
  长论文用关键词加向量检索全文，而不是截断开头。
- Saved prompts (**AI Insights**) run on any paper and keep the result as a note.<br>
  常用指令（**AI 洞察**）可以对任意论文运行，结果存为笔记。

<sub>Needs: an AI model. Citations are links you should check; there is no claim-by-claim fact check<br>需要：AI 模型。引用是供你核对的链接，软件不做逐条事实核查</sub>

### 08 · A notebook over a whole collection · 整个分类就是一本笔记本
<img src="docs/assets/readme/demo/en/notebook.svg" alt="A notebook over a whole collection" width="100%">

Every paper in a collection is a source you can switch on or off.<br>
分类里的每篇论文都是一个可开可关的来源。

- **Read all sources** for comparison, or **Search passages** to find who says what. (Past the token budget, only retrieved passages are sent.)<br>
  **通读全部来源**做比较，或**检索相关段落**找出处。（超过 Token 预算时只发送检索到的段落。）
- One click writes a **literature review** or **research gaps** into a note, listing citations it could not resolve.<br>
  一键把**文献综述**或**研究空白**写进笔记，解析不了的引用会列出来。
- Scientific databases (UniProt, ChEMBL, ClinicalTrials.gov, GWAS Catalog, Ensembl) and your own MCP servers can add evidence.<br>
  可接科学数据库（UniProt、ChEMBL、ClinicalTrials.gov、GWAS Catalog、Ensembl）和你自己的 MCP 服务器。

<sub>Needs: an AI model; multi-paper search also needs an embedding model<br>需要：AI 模型；跨多篇检索还需要向量模型</sub>

### 09 · An infinite canvas for thinking · 用来想问题的无限画布
<img src="docs/assets/readme/demo/en/canvas.svg" alt="An infinite canvas for thinking" width="100%">

Notes, shapes, connectors and frames, with papers and PDF annotations that link back to their source.<br>
便签、图形、连线、画框，拖进来的论文和批注能点回原处。

- 14 research templates: comparison matrix, research framework, IMRaD, experiment design, ablation matrix, rebuttal board and more.<br>
  14 个研究模版：文献对比矩阵、研究框架、IMRaD、实验设计流程、消融实验矩阵、Rebuttal 应对板等。
- **Canvas AI** summarizes a selection, groups notes, proposes links, draws a mind map or research questions. Each is a proposal you accept or reject.<br>
  **画布 AI** 可总结所选、便签分组、建议连线、生成思维导图和研究问题，逐条接受或拒绝。
- Coding agents can lay out boards through an MCP server.<br>
  编码代理可以通过 MCP 服务器往画布上摆内容。

<sub>Needs: an AI model for Canvas AI<br>需要：画布 AI 需要 AI 模型</sub>

### 10 · Documents with tracked AI edits · 带修订的文档编辑器
<img src="docs/assets/readme/demo/en/document.svg" alt="Documents with tracked AI edits" width="100%">

Real `.docx`, `.xlsx` and `.pptx` files, edited in the app. AI changes arrive as revisions.<br>
在软件里编辑真正的 `.docx`、`.xlsx`、`.pptx`。AI 的改动以修订形式出现。

- **AI Write** drafts abstracts, introductions, reviews, methods, grant proposals, reviewer responses and more.<br>
  **AI 创作**可起草摘要、引言、综述、方法、基金申请书、审稿回复等。
- Smart edit, continue, proofread, three versions, parallel translation, summarize, chat with the document, journal formatting (APA 7, Chicago, IEEE, MLA, Nature, or from a sample).<br>
  智能编辑、续写、校对、3 个版本、平行翻译、总结、与文档对话、期刊排版（APA 7、Chicago、IEEE、MLA、Nature，或按样例）。
- **Cite** from your library, get suggestions for a claim, choose the citation style (IEEE numbered, APA, Chicago), and keep the bibliography updated. Excerpts pasted from the reader become live citations.<br>
  从文库**插入引用**，为论断推荐文献，选择引用样式（IEEE 编号、APA、Chicago），参考文献表自动更新；从阅读器粘贴的摘录会变成活引用。
- Menus cover find and replace, outline, tables, charts, equations, footnotes, cross-references, comments and document compare. Spreadsheets add charts and pivot tables.<br>
  菜单里有查找替换、大纲、表格、图表、公式、脚注、交叉引用、批注、比较文档；表格另有图表和数据透视表。

<sub>Needs: an AI model for the AI ribbon; editing and citing work without one<br>需要：AI 工具栏需要模型；编辑和引用不需要</sub>

### 11 · Slides from your papers · 从论文到组会幻灯片
<img src="docs/assets/readme/demo/en/slides.svg" alt="Slides from your papers" width="100%">

Outline to slides, or a group-meeting deck built from the project’s papers and their figures.<br>
大纲生成幻灯片，或者直接用项目里的论文和主图做组会汇报。

- Slides arrive as proposals; unsupported numbers and missing citations are flagged.<br>
  以提案形式生成；对不上原文的数字、缺失的引用会标出来。
- Polish, shorten, speaker notes, unify style, present, export PDF.<br>
  润色、精简、演讲者备注、统一风格、放映、导出 PDF。
- **Studio** goes further for posters and designed decks, with 150 design systems and `.pptx` export (on first open, choose a local agent or your own key).<br>
  海报和精排版幻灯片用 **Studio**：150 套设计系统，可导出 `.pptx`（首次打开时选择本机代理或自带密钥）。

<sub>Needs: an AI model; Studio is bundled in release builds<br>需要：AI 模型；Studio 随发布版提供</sub>

### 12 · Start from the venue’s template · 按会议和期刊模版开写
<img src="docs/assets/readme/demo/en/latex-templates.svg" alt="Start from the venue’s template" width="100%">

25 LaTeX templates and 12 Word templates, from NeurIPS and ACL to Elsevier, IEEE and Chinese theses.<br>
25 个 LaTeX 模版和 12 个 Word 模版：从 NeurIPS、ACL 到 Elsevier、IEEE 和中文学位论文。

- Conference style files are downloaded from the venue only when you ask, or you point at your own copy (files, or the venue’s zip).<br>
  会议 style 文件在你点了之后才从官网下载，也可以指定自己那份（单个文件或会议给的 zip）。
- **Upload a zip or files** to start from a project you already have.<br>
  **上传 zip 或文件**，从现成项目开始。
- The preamble is pointed at them and `refs.bib` is generated from the project.<br>
  导言区自动指向它们，`refs.bib` 按项目文献生成。

<sub>Needs: a TeX install for LaTeX; Word templates need nothing<br>需要：LaTeX 需要本机 TeX；Word 模版什么都不需要</sub>

### 13 · LaTeX with errors explained · 报错能看懂的 LaTeX 编辑器
<img src="docs/assets/readme/demo/en/latex.svg" alt="LaTeX with errors explained" width="100%">

Editor, file tree and live PDF in one tab.<br>
代码、文件树、PDF 预览在同一个标签页。

- Auto-compile; errors with plain-language hints and **Fix with AI**.<br>
  自动编译；报错附人话解释和**用 AI 修复**。
- AI edits shown hunk by hunk, with invented citation keys flagged.<br>
  AI 改动逐块接受或拒绝，编造的引用键会标出。
- Jump from PDF to source and back; autocomplete for commands and citation keys.<br>
  PDF 与源码双向跳转；命令和引用键自动补全。
- Add files or a zip to the open paper; nothing is overwritten, and `latexmkrc` is never unpacked.<br>
  把文件或 zip 加进当前论文；不覆盖已有文件，也不解出 `latexmkrc`。

<sub>Needs: MacTeX or TeX Live; an AI model for the AI actions<br>需要：MacTeX 或 TeX Live；AI 操作需要模型</sub>

### 14 · Figures, diagrams and posters · 论文图、示意图和海报
<img src="docs/assets/readme/demo/en/draw.svg" alt="Figures, diagrams and posters" width="100%">

A vector editor with 25 templates and open science icon sets.<br>
矢量编辑器，内置 25 个模版和开源科研图标。

- Posters, graphical abstracts, mechanism pathways, PRISMA, Gantt, social cards.<br>
  海报、图形摘要、机制通路、PRISMA、甘特图、社交卡片。
- Icon library searchable in Chinese or English, with attribution text for CC BY sets.<br>
  素材库支持中英文搜索，CC BY 素材附署名文本。
- AI can describe-to-draw, improve a selection or write a caption; results stay as drafts until accepted. Export PDF, PNG, SVG.<br>
  AI 可按描述生成、改进所选、写图注，接受前只是草稿。导出 PDF、PNG、SVG。

<sub>Needs: an AI model for the AI actions<br>需要：AI 操作需要模型</sub>

### 15 · A code workspace beside your library · 文库旁边的代码工作区
<img src="docs/assets/readme/demo/en/coding.svg" alt="A code workspace beside your library" width="100%">

A VS Code-style workbench on the project folder, with papers, full text and figures already within reach.<br>
直接打开项目文件夹的 VS Code 式工作台，论文全文和主图触手可及。

- Chat with the app’s own model, or **Claude Code** inside the workbench; other CLI agents open in a terminal.<br>
  可用软件配置的模型对话，或在工作台里用 **Claude Code**；其他命令行代理在终端打开。
- A read-only library MCP server (local, token-protected) is wired into the project’s `.mcp.json`.<br>
  只读的文库 MCP 服务器（仅本机、需令牌）自动写进项目的 `.mcp.json`。
- Edits inside the project are applied; commands and outside access ask first. Notebooks work after a one-time extension download.<br>
  项目内的改动直接生效；运行命令和访问项目外要先同意。Jupyter 首次使用时下载扩展。

<sub>Needs: bundled in release builds; a CLI agent for agent features<br>需要：发布版自带；代理功能需要命令行代理</sub>

### 16 · Paper agents: check a paper against itself · 论文智能体：复现并核对一篇论文
<img src="docs/assets/readme/demo/en/paper-agents.svg" alt="Paper agents: check a paper against itself" width="100%">

Collect a paper’s code and data links and its reported numbers, let a local agent build it, and compare.<br>
收集论文的代码数据链接和它报告的数字，让本机代理跑起来，再对照。

- Nothing runs until you confirm.<br>
  不经你确认不运行任何东西。
- A badge shows how many values reproduced; mismatches stay visible.<br>
  标出复现了几个数值，对不上的照实显示。
- The result can be published as a tool the chat may call, and several papers can be analysed together.<br>
  结果可以做成对话里可调用的工具，也能跨论文分析。

<sub>Needs: a local CLI agent, a model and network<br>需要：本机命令行代理、模型和网络</sub>

### 17 · A plan for each project · 每个项目一张进度表
<img src="docs/assets/readme/demo/en/planner.svg" alt="A plan for each project" width="100%">

Milestones and a three-column board, saved in the project as `planner.json`.<br>
里程碑加三列看板，存在项目的 `planner.json` 里。

- Drag tasks or move them with the arrow keys.<br>
  任务可拖动，也能用方向键移动。
- A **project report** runs a template over all the papers and saves a note and an HTML file.<br>
  **项目报告**对全部文献运行模版，生成笔记和 HTML 文件。

### 18 · Your model, your key · 你的模型，你的密钥
<img src="docs/assets/readme/demo/en/settings.svg" alt="Your model, your key" width="100%">

Nothing is bundled and no key is shipped.<br>
软件不内置、也不附带任何密钥。

- OpenAI, Anthropic, DeepSeek, Qwen, Kimi, Zhipu GLM, OpenRouter, local Ollama, or any OpenAI-compatible endpoint.<br>
  OpenAI、Anthropic、DeepSeek、通义千问、Kimi、智谱 GLM、OpenRouter、本机 Ollama，或任何兼容 OpenAI 的接口。
- Assign separate models for main, fast, embedding and image work.<br>
  主模型、快速模型、向量模型、图像模型可分别指定。
- Keys are encrypted with the system keychain. On a Mac it asks for your login password the first time after an install or update; choose **Always Allow**.<br>
  密钥用系统钥匙串加密。Mac 上安装或更新后第一次读取时会要你输登录密码，请点**始终允许**。

## Every feature

The whole list, with where to find it. Everything below is in this repository.


<details open>
<summary><b>Projects and library</b></summary>

| Feature | What it does | Where |
|---|---|---|
| Projects home | Every project, its works and what you can start next | Home button, ⇧⌘H |
| Project = collection + folder | `papers/ notes/ canvas/ draw/ office/ latex/ studio/ code/ data/ reports/`; papers are real files | Home |
| Works grid | Filter, open, reveal, rename or trash what you made; files also list in the library | Home, library |
| Project files pane | A file browser under the paper list, following the selection | Library window |
| Planner and project report | Milestones, task board, AI report over all papers | Home → Planner / More |
| Markdown ↔ notes | `.md` files in the project sync both ways with library notes; conflicts keep both | Automatic |
| Split into chapters | One PDF or EPUB book into a file per chapter | Right-click a book |
| From Zotero | Collections, tags, searches, duplicates, feeds, groups, import wizard, citation styles, about 750 site translators | Library |

</details>


<details>
<summary><b>Finding and capturing</b></summary>

| Feature | What it does | Where |
|---|---|---|
| Find papers | Described search with filters and reasons | Home → Find papers |
| Built-in browser | Institutional PDF access, auto-save, related-paper search | Home → Browser |
| Browser connector | Zotero Connector saves from your own browser (port 23219) | Your browser |
| Batch institutional download | Fetches DOIs listed in the project’s `data/references_jcr.csv`, slowly, stopping on CAPTCHA. A narrow tool for that file format | Browser toolbar |
| Ask pane search | Answers from OpenAlex, Crossref and arXiv, with save-to-library | View → AI Ask Pane → Search the literature |

</details>


<details>
<summary><b>Reading and understanding</b></summary>

| Feature | What it does | Where |
|---|---|---|
| Reader | PDF, EPUB, snapshots; highlight, underline, notes, ink | Open any paper |
| Paraphrase · Translate · Practice · Find | Actions on a selection | Selection popup |
| Reading Mode translation | Whole-paper translation, saved as it goes | Reading Mode bar |
| Read Aloud | System or free Edge neural voices | Reader toolbar |
| Figures and walkthrough | Local detection; step-by-step explanation | Right-click a figure; sidebar |
| Ask this paper · AI Insights | Cited chat; reusable prompts saved as notes | Item pane |
| AI Notebook | Chat and synthesis across a collection | Tools → AI Notebook |
| Ask your library | A cited answer written into a note or canvas | “/” menu in notes |
| Provenance | What came from you, from AI, from a data source | Item pane → Sources |
| Convert | Selection or collection → presentation, Word report or literature review | Right-click → AI |

</details>


<details>
<summary><b>Writing and making</b></summary>

| Feature | What it does | Where |
|---|---|---|
| Block notes | Block editor with citations, outline and images | New Note |
| Canvas | Templates, paper cards, canvas AI; present frames on an item’s canvas | Home → Canvas |
| Documents · Sheets · Slides | Real Office files, tracked changes, citation styles, AI ribbons, import and open in Word/Excel/PowerPoint | Home → Document / More |
| LaTeX and Word templates | 25 + 12 templates, zip and file upload, compile, SyncTeX, AI fixes | Home → Write paper |
| Drawing | SVG editor, templates, icons, AI drawing | Home → Drawing |
| Studio | Posters, decks and prototypes from your papers; `.pptx` / HTML export | Home → Design |
| AI Assistant panel | A local agent that works inside the project on documents, slides and drawings | Editor toolbar |
| Artifacts | AI notes, designs and canvases registered on the item; send to chat, canvas or code | Item pane |

</details>


<details>
<summary><b>Code and experiments</b></summary>

| Feature | What it does | Where |
|---|---|---|
| Code workspace | Editor, terminal, search and chat on the project folder | Home → Code |
| Library and canvas MCP servers | Agents read search results, full text, figures, annotations and notes; read-only for the library | Automatic |
| Paper agents | Reproduce a paper, analyse across papers | Home → Paper agents |

</details>


<details>
<summary><b>The app itself</b></summary>

| Feature | What it does | Where |
|---|---|---|
| Appearance | Light/dark, six accent colours or your own, three styles, choice of UI font; the reader follows | Settings → General |
| Chinese and English | The whole interface in both | Follows system language |
| Tabs | Rename, pin, reveal in Finder, restored on restart | Title bar |
| The frog | A pixel frog that keeps you company in empty states and celebrates milestones | Everywhere |
| Your data | Library in `~/AhaFrog-Research`, never your Zotero folder; projects are plain files | — |

</details>


## What you need

| For | You need |
|---|---|
| Library, reader, annotations, browser, documents, drawing, canvas, planner | Nothing extra |
| AI features (ask, translate, practice, writing ribbons, canvas AI) | Your own model API key, or Ollama running locally |
| Figure walkthrough | A model that can read images |
| Searching across many papers | An embedding model as well |
| Compiling LaTeX | MacTeX or TeX Live |
| Claude Code and other agents, paper agents, the AI Assistant panel | That CLI installed and signed in |
| Coding workspace and Studio | A release build (a source `dir_build` needs extra setup) |
| Edge read-aloud voices | `pip3 install edge-tts` |
| PDF through your university | Your institution’s LibKey number |

## Known limits

- macOS first; Windows and Linux are not polished.
- The disk image is signed ad hoc and not notarized, so macOS stops you once.
- Library sync points at AhaFrog’s own backend; do not rely on it as a public service yet.
- AI output can be wrong. Citations are there so you can check; nothing verifies claims one by one.
- Anthropic offers no embeddings, so searching across many papers does not work with it alone.
- Project collaboration goes through the folder (git, a shared drive); there is no built-in teamwork.

## Installation

**Download** `AhaFrog-Research-<version>.dmg` from [Releases](https://github.com/yh2072/ahafrog-research/releases) (universal: Apple Silicon and Intel, macOS 10.15 or later), drag it to Applications, then right-click → **Open** the first time. If macOS still refuses, allow it under System Settings → Privacy & Security.

**Or build from source** (Node.js 22+, about 1 GB free):

```bash
git clone https://github.com/yh2072/ahafrog-research.git
cd ahafrog-research
npm install
npm run build
dist/app/scripts/fetch_xulrunner -p m   # once: Firefox 140 ESR, about 170 MB
dist/app/scripts/dir_build -p m         # assembles dist/app/staging/AhaFrog-Research.app
open dist/app/staging/AhaFrog-Research.app
```

## Quick Start

1. Open the app. The library lives in `~/AhaFrog-Research` (change it under Settings → Advanced).
2. Settings → AI: pick a provider, paste your key, **Test connection**.
3. On Projects home, choose a folder for your research and create a project.
4. **Find papers**, or drag PDFs in.
5. Open one and select a passage; then try the notebook, a document, or the code workspace.

## Standing on three open-source projects

| Project | What we took | License |
|---|---|---|
| **[Zotero](https://github.com/zotero/zotero)** | Library, sync client, reader, citation styles, site translators | AGPL-3.0 |
| **[Void](https://github.com/voideditor/void) / VS Code** | The shell of the code workspace, heavily modified | Apache-2.0 · MIT |
| **[Open Design](https://github.com/nexu-io/open-design)** | The Studio generation workspace | Apache-2.0 |

Each bundled component keeps its own license text; see [NOTICE.md](NOTICE.md).

## License

[AGPL-3.0](LICENSE), as a fork of Zotero.


---

<div align="center">

**杂活，交给 AI；力气，留给真正重要的研究问题。**<br>
*Chores to the AI; effort to the research question that matters.*

</div>

