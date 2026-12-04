// Word (.docx) starter templates for the same venues as the LaTeX ones.
//
// These are our own styled equivalents, not the publishers' files: most
// publisher Word templates carry no licence that allows redistribution, so the
// gallery links to each official template page instead. Page size, margins,
// columns, fonts and heading styles follow each venue's published author
// guidelines closely enough to draft in; submit with the official file.
//
// Where a venue's guidelines state a value, the venue's comment below quotes
// it. Several publishers state the manuscript's structure, spacing and
// citation style but never its page size or margins; those comments say so,
// and name the default used here.
//
// Generated at build time by scripts/build.js with the `docx` package the
// office host already installs (features/produce/office/node_modules), so
// nothing extra is downloaded for it. Run alone: node scripts/gen-word.mjs <outDir>

import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', '..', 'office', 'package.json'));
const {
	Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow,
	TableCell, WidthType, BorderStyle, SectionType, PageOrientation, Footer, PageNumber,
	LineNumberRestartFormat, TableOfContents,
} = require('docx');

// twentieths of a point
const CM = 567;
const IN = 1440;
const A4 = { width: 11906, height: 16838, orientation: PageOrientation.PORTRAIT };
const LETTER = { width: 12240, height: 15840, orientation: PageOrientation.PORTRAIT };

// Line spacing, in twips: docx takes 240 for single
const SINGLE = 240;
const LEADED = 276;
const ONE_HALF = 360;
const DOUBLE = 480;

// *...* is set in italics: book titles are, in IEEE and APA alike
const SAMPLE_REFS = {
	numeric: [
		'[1] D. E. Knuth, *The TeXbook*. Reading, MA: Addison-Wesley, 1984.',
		'[2] L. Lamport, *LaTeX: A Document Preparation System*, 2nd ed. Reading, MA: Addison-Wesley, 1994.',
	],
	apa: [
		'Knuth, D. E. (1984). *The TeXbook*. Addison-Wesley.',
		'Lamport, L. (1994). *LaTeX: A document preparation system* (2nd ed.). Addison-Wesley.',
	],
	gbt: [
		'[1] KNUTH D E. The TeXbook[M]. Reading, MA: Addison-Wesley, 1984.',
		'[2] LAMPORT L. LaTeX: a document preparation system[M]. 2nd ed. Reading, MA: Addison-Wesley, 1994.',
	],
	// Nature: surname first then initials, book titles italic with the main
	// words capitalized, publisher and city of publication required
	nature: [
		'1. Knuth, D. E. *The TeXbook* (Addison-Wesley, Reading, MA, 1984).',
		'2. Lamport, L. *LaTeX: A Document Preparation System* 2nd edn (Addison-Wesley, Reading, MA, 1994).',
	],
	// ACS: numbered (1), (2) in order of first citation, titles required,
	// journal names abbreviated as in CASSI
	acs: [
		'(1) Knuth, D. E. *The TeXbook*; Addison-Wesley: Reading, MA, 1984.',
		'(2) Lamport, L. *LaTeX: A Document Preparation System*, 2nd ed.; Addison-Wesley: Reading, MA, 1994.',
	],
	// AIP: initials before the surname, the book in parentheses with its
	// publisher, city and year
	aip: [
		'1. D. E. Knuth, *The TeXbook* (Addison-Wesley, Reading, MA, 1984).',
		'2. L. Lamport, *LaTeX: A Document Preparation System*, 2nd ed. (Addison-Wesley, Reading, MA, 1994).',
	],
};

/**
 * One venue's look. Sizes in half-points (docx `size`), spacing in twips.
 *
 * Keys worth knowing: `cite` is how an in-text citation marker is set
 * (bracketed by default, 'super' for a bare superscript numeral,
 * 'super-bracket' for a superscript [1]); `sections` overrides the body
 * headings; `end` is the end matter after the references; `labels` overrides a
 * figure or table caption.
 */
const VENUES = [
	{
		id: 'elsevier', page: A4, margin: 2.5 * CM, columns: 1,
		font: 'Times New Roman', size: 24, line: ONE_HALF, headingSize: 24, numbered: true,
		refs: 'numeric', lang: 'en',
	},
	// IEEE conference template, US Letter: top 0.75 in, bottom 1 in, sides
	// 0.625 in, 0.17 in (4.22 mm) between columns; sections I., II., ...
	{
		id: 'ieee-conference', page: LETTER, margin: 0.625 * IN, top: 0.75 * IN, bottom: 1 * IN,
		columns: 2, colSpace: 0.17 * IN,
		font: 'Times New Roman', size: 20, line: SINGLE, headingSize: 20, titleSize: 48,
		headingCaps: true, roman: true, ieee: true, numbered: true, refs: 'numeric', lang: 'en',
	},
	{
		id: 'acm', page: LETTER, margin: 0.75 * IN, top: 1 * IN, columns: 2,
		font: 'Calibri', size: 18, line: SINGLE, headingSize: 20, titleSize: 34,
		headingCaps: true, numbered: true, refs: 'numeric', lang: 'en',
	},
	// llncs.cls: a 12.2 x 19.3 cm text block, centred on A4
	{
		id: 'springer-lncs', page: A4, margin: 4.4 * CM, top: 5.2 * CM, bottom: 5.2 * CM, columns: 1,
		font: 'Times New Roman', size: 20, line: SINGLE, headingSize: 24, titleSize: 28,
		numbered: true, refs: 'numeric', lang: 'en',
	},
	{
		id: 'apa7', page: LETTER, margin: 1 * IN, columns: 1,
		font: 'Times New Roman', size: 24, line: DOUBLE, headingSize: 24, apa: true,
		refs: 'apa', lang: 'en',
	},
	{
		id: 'chinese-journal', page: A4, margin: 2.5 * CM, columns: 1,
		// 宋体 for Chinese, Times New Roman for Latin letters and numbers
		font: 'Times New Roman', eastAsia: 'SimSun', size: 21, line: ONE_HALF, headingSize: 28, titleSize: 36,
		numbered: true, refs: 'gbt', lang: 'zh',
	},
	// Nature's formatting guide: "Contributions should be double-spaced",
	// "preferably 12-point Times New Roman", "please include line numbers
	// within the text", and Word is the preferred format. An Article opens on
	// a bold summary paragraph of no more than ~200 words rather than a
	// labelled abstract; subheadings carry no numbers and run to 40
	// characters; "reference numbers are superscript, not in brackets"; and
	// the sequence puts the references, then the tables and figure legends,
	// then Methods and the end notes after the main text. The guide states no
	// page size or margins -- A4 at 2.5 cm here.
	{
		id: 'nature', page: A4, margin: 2.5 * CM, columns: 1,
		font: 'Times New Roman', size: 24, line: DOUBLE, headingSize: 24, titleSize: 32,
		cite: 'super', lead: 'bold', lineNumbers: true, displayAfterRefs: true,
		refs: 'nature', lang: 'en',
		labels: {
			figCaption: 'Fig. 1 | A legend that can be read without the main text.',
			tableCaption: 'Table 1 | Descriptive statistics.',
		},
		end: [
			['Methods', 'Everything another group would need to repeat the work. Nature keeps this section out of the printed issue, so it can carry the detail the main text cannot.'],
			['Data availability', 'Where the data behind every figure can be found, with accession numbers or a repository DOI.'],
			['Code availability', 'Whether the analysis code is available, and where.'],
			['Acknowledgements', 'Brief, and without thanks to referees or editors.'],
			['Funding', 'Only grants the work in this paper arose from, with their numbers.'],
			['Author contributions', 'What each author did, by initials.'],
			['Competing interests', 'The authors declare no competing interests.'],
		],
	},
	// ACS (JACS author guidelines): with the ACS template not in use, "only
	// Times and Symbol fonts and 1.5 or double line spacing should be used".
	// An Article uses "standard Article format ... including section headings
	// and a proper Introduction, a complete Experimental Section ..., Results,
	// and Discussion", with a Conclusion recommended, and headings "may be
	// given Arabic numbers and subsections numbered in decimals". The abstract
	// "should not exceed about 250 words". References are "numbered with
	// Arabic numerals in the order of their first citation in the text and the
	// corresponding numbers placed at the appropriate locations in the text as
	// superscripted numerals", with article titles required. The Supporting
	// Information description "should appear before the Acknowledgement and
	// Reference sections". No page size or margins are stated -- US Letter at
	// 1 in here.
	{
		id: 'acs', page: LETTER, margin: 1 * IN, columns: 1,
		font: 'Times New Roman', size: 24, line: DOUBLE, headingSize: 24, titleSize: 28,
		numbered: true, cite: 'super', refs: 'acs', lang: 'en',
		sections: [
			['Introduction', 'Why the work was done and where it sits in the development of the field{1}. Embed each figure, scheme and table at the point it is discussed.'],
			['Experimental Section', 'Materials, procedures and characterisation, in enough detail to repeat. Any new or significant hazard belongs here.'],
			['Results and Discussion', 'The data and what they mean, with the schemes and figures carrying the chemistry.'],
			['Conclusions', 'A brief summary of the principal conclusions{2}.'],
		],
		end: [
			['Associated Content', 'Supporting Information: NMR spectra for all compounds, crystallographic data and additional procedures (PDF). Describe each file by its actual contents and its extension.'],
			['Author Information', 'Corresponding Author: First Author -- Example University, City, Country; Email: first.author@example.org. Notes: the authors declare no competing financial interest.'],
			['Acknowledgment', 'Financial and professional assistance, briefly.'],
		],
	},
	// AIP Publishing's author instructions: the manuscript order is "Title,
	// author(s), affiliation(s), abstract, text, conclusion, supplementary
	// material section, acknowledgments, author declarations section (conflict
	// of interest, ethics approval, and author contributions), data
	// availability statement, appendixes (if any), and references", and "all
	// pages should be numbered consecutively". The abstract "should be one
	// paragraph of 250 words" with no displayed equations, footnotes,
	// references, graphics or tables. Figures are numbered 1, 2, 3 and tables
	// I, II, III. References appear by number. Headings follow the APS/AIP
	// house look: centred Roman numerals in capitals, as REVTeX sets them. The
	// instructions state no page size, margins, line spacing or column count
	// -- US Letter, 1 in, double spaced and one column here, the shape a
	// physics manuscript is reviewed in.
	{
		id: 'aip', page: LETTER, margin: 1 * IN, columns: 1,
		font: 'Times New Roman', size: 24, line: DOUBLE, headingSize: 24, titleSize: 28,
		numbered: true, roman: true, headingCaps: true, endCaps: true, cite: 'super', pageNumbers: true,
		refs: 'aip', lang: 'en',
		labels: {
			figCaption: 'FIG. 1. A caption that can be read without the text.',
			tableCaption: 'TABLE I. Descriptive statistics.',
		},
		sections: [
			['Introduction', 'What is known, what is missing, and what this paper settles{1}.'],
			['Theory and Method', 'The model, the apparatus or the simulation, in enough detail to repeat.'],
			['Results', 'The measurements and the analysis. A one-column figure is at most 3.37 in (8.5 cm) wide and a two-column figure at most 6.69 in (17 cm).'],
			['Conclusion', 'What the result establishes and what it leaves open{2}.'],
		],
		end: [
			['Supplementary Material', 'A sentence describing what the supplementary material contains.'],
			['Acknowledgments', 'Funding and assistance, briefly.'],
			['Author Declarations', 'Conflict of Interest: the authors have no conflicts to disclose. Ethics Approval: state the approving committee for work on humans or animals. Author Contributions: each author’s contribution, in CRediT terms.'],
			['Data Availability', 'The data that support the findings of this study are available from the corresponding author upon reasonable request.'],
		],
	},
	// arXiv takes TeX or PDF and publishes no Word layout of its own, so this
	// one is ours: the look of a posted preprint rather than of a manuscript
	// under review -- one column of 11 pt on US Letter, 1 in margins, lightly
	// leaded, numbered sections and bracketed citations.
	{
		id: 'preprint', page: LETTER, margin: 1 * IN, columns: 1,
		font: 'Times New Roman', size: 22, line: LEADED, headingSize: 26, titleSize: 36,
		numbered: true, refs: 'numeric', lang: 'en',
	},
	// No venue picked yet: the double-spaced manuscript most journals ask for
	// at first submission, with line and page numbers for the referees.
	{
		id: 'article', page: LETTER, margin: 1 * IN, columns: 1,
		font: 'Times New Roman', size: 24, line: DOUBLE, headingSize: 24, titleSize: 30,
		numbered: true, lineNumbers: true, pageNumbers: true, refs: 'numeric', lang: 'en',
	},
	// 中文学位论文。各校研究生院的规定不同，这里跟着仓库里 ctexthesis 模板的版式：
	// A4，上 3 cm、下 2.5 cm、左 3 cm（留装订边）、右 2.5 cm；正文宋体小四、
	// 1.5 倍行距；章标题黑体三号居中，节标题黑体四号；参考文献 GB/T 7714，
	// 正文引用为上标方括号。结构按 GB/T 7713.1：封面、中英文摘要、目录、
	// 正文各章、参考文献、致谢。
	{
		id: 'chinese-thesis', thesis: true, page: A4,
		top: 3 * CM, bottom: 2.5 * CM, left: 3 * CM, right: 2.5 * CM,
		font: 'Times New Roman', eastAsia: 'SimSun', headingEastAsia: 'SimHei',
		size: 24, line: ONE_HALF, headingSize: 32, subheadingSize: 28, titleSize: 52,
		cite: 'super-bracket', pageNumbers: true, refs: 'gbt', lang: 'zh',
	},
];

const TEXT = {
	en: {
		title: 'A Title That Says What You Found',
		authors: 'First Author¹, Second Author²',
		affil: '¹ Example University, City, Country · ² Institute of Example Studies, City, Country',
		email: 'first.author@example.org',
		abstractLabel: 'Abstract',
		abstract: 'One paragraph: the question, what you did, what you found, and why it matters.',
		keywordsLabel: 'Keywords',
		keywords: 'first keyword; second keyword; third keyword',
		sections: [
			['Introduction', 'Start from what is known and what is missing{1}. Insert citations from your project with the citation tool.'],
			['Method', 'Describe what you did so that someone else could do it again.'],
			['Results', 'Figure 1 and Table 1 show the main result.'],
			['Discussion', 'What the result means, what it does not show, and what comes next{2}.'],
		],
		figure: '[ Figure ]',
		figCaption: 'Figure 1. A caption that can be read without the text.',
		tableCaption: 'Table 1. Descriptive statistics.',
		head: ['Condition', 'M', 'SD'],
		refsLabel: 'References',
	},
	zh: {
		title: '论文题目：简明地说出你的发现',
		authors: '作者一¹，作者二²',
		affil: '¹ 示例大学心理学系 · ² 示例研究所',
		email: 'first.author@example.org',
		abstractLabel: '摘要',
		abstract: '用一段话写清楚：研究问题、研究方法、主要发现及其意义。一般不超过 300 字。',
		keywordsLabel: '关键词',
		keywords: '关键词一；关键词二；关键词三',
		sections: [
			['引言', '从已有研究出发，指出尚未解决的问题{1}。'],
			['方法', '说明研究对象、材料与程序，使他人能够重复。'],
			['结果', '主要结果见图 1 与表 1。'],
			['讨论', '说明结果的含义、局限与下一步工作{2}。'],
		],
		figure: '[ 图 ]',
		figCaption: '图 1　图题应能脱离正文独立读懂',
		tableCaption: '表 1　描述统计',
		head: ['条件', 'M', 'SD'],
		refsLabel: '参考文献',
	},
};

// 学位论文的结构与 TEXT.zh 的期刊论文不同，单独写一份
const THESIS = {
	title: '论文题目',
	kind: '学位论文',
	cover: [
		['作者姓名：', '作者'],
		['指导教师：', '导师'],
		['学科专业：', '专业名称'],
		['培养单位：', '示例大学'],
	],
	abstractLabel: '摘要',
	abstract: '用一到两页说明研究问题、研究方法、主要发现与贡献。摘要应能脱离正文独立成文。',
	keywordsLabel: '关键词：',
	keywords: '关键词一；关键词二；关键词三',
	abstractEnLabel: 'Abstract',
	abstractEn: 'The same summary in English, of the same length as the Chinese one.',
	keywordsEnLabel: 'Keywords: ',
	keywordsEn: 'first; second; third',
	tocLabel: '目录',
	tocHint: '（在 Word 中右键此处选择“更新域”生成目录）',
	chapters: [
		['绪论', [
			['研究背景', '从已有研究出发，指出尚未解决的问题{1}。参考文献由本项目的文库自动整理。'],
			['研究内容与结构安排', '说明本文要解决的问题，以及各章的安排。'],
		]],
		['研究方法', [
			['数据与材料', '说明研究对象、数据来源与采集过程，使他人能够重复。'],
			['模型与分析', '主要结果见图 2-1 与表 2-1。学位论文的图表一般按章编号。'],
		]],
		['总结与展望', [
			['主要结论', '总结全文的主要发现。'],
			['不足与下一步工作', '说明本研究的局限，并提出下一步工作{2}。'],
		]],
	],
	figure: '[ 图 ]',
	figCaption: '图 2-1　图题应能脱离正文独立读懂',
	tableCaption: '表 2-1　描述统计',
	head: ['条件', 'M', 'SD'],
	refsLabel: '参考文献',
	thanksLabel: '致谢',
	thanks: '感谢……',
};

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/**
 * The pieces every venue shares, bound to one venue's settings.
 */
function kit(v) {
	let run = (text, opts = {}) => new TextRun({ text, ...opts });
	let para = (children, opts = {}) => new Paragraph({
		children: Array.isArray(children) ? children : [run(children)],
		...opts,
	});
	// *...* is set in italics
	let styled = (text, opts = {}) => text.split('*').map((part, i) => run(part, { ...opts, italics: i % 2 == 1 }));
	// {1} marks an in-text citation. How it is set is the venue's business, and
	// so is what comes before it: English puts a space in front of a bracket
	// but never in front of a superscript, and Chinese puts none either way.
	let cite = (text, opts = {}) => text.split(/\{(\d+)\}/).map((part, i) => {
		if (i % 2 == 0) {
			return run(part, opts);
		}
		if (v.cite == 'super') {
			return run(part, { ...opts, superScript: true });
		}
		if (v.cite == 'super-bracket') {
			return run('[' + part + ']', { ...opts, superScript: true });
		}
		return run((v.lang == 'en' ? ' [' : '[') + part + ']', opts);
	});
	return { run, para, styled, cite };
}

/**
 * The borderless three-column table every template carries, with rules above
 * and below the head row and under the last row -- a booktabs table.
 */
function sampleTable(para, head) {
	let rule = { style: BorderStyle.SINGLE, size: 8, color: '1E2430' };
	let none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
	let cell = (text, { top = none, bottom = none } = {}) => new TableCell({
		children: [para(text, { alignment: AlignmentType.CENTER })],
		borders: { top, bottom, left: none, right: none },
		width: { size: 33, type: WidthType.PERCENTAGE },
	});
	return new Table({
		width: { size: 100, type: WidthType.PERCENTAGE },
		rows: [
			new TableRow({ children: head.map(h => cell(h, { top: rule, bottom: rule })) }),
			new TableRow({ children: ['A', '3.21', '0.84'].map(x => cell(x)) }),
			new TableRow({ children: ['B', '3.87', '0.79'].map(x => cell(x, { bottom: rule })) }),
		],
	});
}

/** The page settings shared by both document shapes. */
function pageOf(v) {
	return {
		size: v.page,
		margin: {
			top: v.top || v.margin,
			bottom: v.bottom || v.margin,
			left: v.left || v.margin,
			right: v.right || v.margin,
		},
	};
}

/** A centred page number in the footer, where the venue asks for one. */
function footerOf(v, para) {
	if (!v.pageNumbers) {
		return undefined;
	}
	return {
		default: new Footer({
			children: [para([new TextRun({ children: [PageNumber.CURRENT], size: v.size - 2 })],
				{ alignment: AlignmentType.CENTER })],
		}),
	};
}

function build(v) {
	let t = TEXT[v.lang];
	let labels = { ...t, ...v.labels };
	let { run, para, styled, cite } = kit(v);
	let heading = (text, n) => {
		let number = v.roman ? ROMAN[n - 1] + '. ' : v.lang == 'zh' ? n + '　' : n + '. ';
		let label = (v.numbered ? number : '') + (v.headingCaps ? text.toUpperCase() : text);
		return para(label, {
			heading: HeadingLevel.HEADING_1,
			alignment: v.apa || v.headingCaps ? AlignmentType.CENTER : AlignmentType.LEFT,
		});
	};
	// References and the end matter carry no number. They follow the body
	// headings only where the venue sets them in capitals too (AIP), so that
	// the existing templates keep the alignment their thumbnails were made with
	let plainHeading = text => para(v.endCaps ? text.toUpperCase() : text, {
		heading: HeadingLevel.HEADING_1,
		alignment: v.endCaps || v.apa ? AlignmentType.CENTER : AlignmentType.LEFT,
	});

	let front = [
		para([run(labels.title, { bold: true, size: v.titleSize || v.size + 8 })], {
			alignment: AlignmentType.CENTER, spacing: { after: 240 }, style: 'Title',
		}),
		para(labels.authors, { alignment: AlignmentType.CENTER }),
		para([run(labels.affil, { italics: v.lang == 'en', size: v.size - 2 })], { alignment: AlignmentType.CENTER }),
		para([run(labels.email, { size: v.size - 2 })], { alignment: AlignmentType.CENTER, spacing: { after: 240 } }),
	];
	if (v.lead == 'bold') {
		// Nature: a bold summary paragraph of about 200 words, fully
		// referenced, in place of a labelled abstract
		front.push(para(cite(labels.abstract, { bold: true }), { alignment: AlignmentType.JUSTIFIED, spacing: { after: 240 } }));
	}
	else {
		front.push(
			// IEEE: "Abstract—" and "Index Terms—", bold italic, run into the text
			para([run(v.ieee ? 'Abstract—' : labels.abstractLabel + (v.lang == 'zh' ? '：' : '. '), { bold: true, italics: !!v.ieee }), run(labels.abstract, { bold: !!v.ieee })],
				{ alignment: AlignmentType.JUSTIFIED }),
			para([run(v.ieee ? 'Index Terms—' : labels.keywordsLabel + (v.lang == 'zh' ? '：' : ': '), { bold: true, italics: v.lang == 'en' }), run(labels.keywords, { bold: !!v.ieee })],
				{ spacing: { after: 240 } }));
	}

	let display = [
		para([run(labels.figure, { color: '8A94A6' })], { alignment: AlignmentType.CENTER, spacing: { before: 240, after: 120 } }),
		para([run(labels.figCaption, { size: v.size - 2 })], { alignment: AlignmentType.CENTER, style: 'Caption' }),
		para([run(labels.tableCaption, { size: v.size - 2 })], { alignment: AlignmentType.CENTER, style: 'Caption', spacing: { before: 240 } }),
		sampleTable(para, labels.head),
	];
	let refs = [
		plainHeading(labels.refsLabel),
		...SAMPLE_REFS[v.refs].map(ref => para(styled(ref, { size: v.size - 2 }),
			v.apa ? { indent: { left: 0.5 * IN, hanging: 0.5 * IN } } : {})),
	];

	let body = [];
	(v.sections || t.sections).forEach(([h, text], i) => {
		body.push(heading(h, i + 1));
		body.push(para(cite(text), { alignment: AlignmentType.JUSTIFIED, indent: v.apa ? { firstLine: 0.5 * IN } : undefined }));
		// Nature puts the references, then the tables and figure legends,
		// after the main text; everywhere else a display item sits where it is
		// discussed
		if (i == 2 && !v.displayAfterRefs) {
			body.push(...display);
		}
	});
	if (v.displayAfterRefs) {
		body.push(...refs, ...display);
	}
	else {
		body.push(...refs);
	}
	for (let [h, text] of v.end || []) {
		body.push(plainHeading(h));
		body.push(para(text, { alignment: AlignmentType.JUSTIFIED }));
	}

	let page = pageOf(v);
	let lineNumbers = v.lineNumbers
		? { countBy: 1, restart: LineNumberRestartFormat.CONTINUOUS, distance: 0.25 * IN }
		: undefined;
	let footers = footerOf(v, para);
	let layout = v.columns > 1
		? [
			{ properties: { page, lineNumbers }, footers, children: front },
			{
				properties: { page, lineNumbers, type: SectionType.CONTINUOUS, column: { count: v.columns, space: v.colSpace || 0.33 * IN } },
				footers,
				children: body,
			},
		]
		: [{ properties: { page, lineNumbers }, footers, children: [...front, ...body] }];

	let font = v.eastAsia ? { ascii: v.font, hAnsi: v.font, eastAsia: v.eastAsia } : v.font;
	return new Document({
		creator: 'AhaFrog-Research',
		title: labels.title,
		styles: {
			default: {
				document: {
					run: { font, size: v.size },
					paragraph: { spacing: { line: v.line, after: v.apa ? 0 : 120 } },
				},
				heading1: {
					run: { font, size: v.headingSize, bold: true },
					paragraph: { spacing: { before: 240, after: 120 } },
				},
			},
		},
		sections: layout,
	});
}

/**
 * 学位论文：封面、中英文摘要、目录、正文各章、参考文献、致谢，每一部分另起一页。
 * 章节标题用黑体，正文用宋体。
 */
function buildThesis(v) {
	let t = THESIS;
	let { run, para, styled, cite } = kit(v);
	let body = { ascii: v.font, hAnsi: v.font, eastAsia: v.eastAsia };
	let head = { ascii: v.font, hAnsi: v.font, eastAsia: v.headingEastAsia };
	let breakBefore = { pageBreakBefore: true };
	let centre = AlignmentType.CENTER;

	let chapterTitle = (text, i) => para([run('第' + '一二三四五六七八九十'[i] + '章　' + text,
		{ font: head, size: v.headingSize, bold: true })],
	{ heading: HeadingLevel.HEADING_1, alignment: centre, ...breakBefore });
	let partTitle = text => para([run(text, { font: head, size: v.headingSize, bold: true })],
		{ heading: HeadingLevel.HEADING_1, alignment: centre, ...breakBefore });
	let sectionTitle = (text, c, s) => para([run((c + 1) + '.' + (s + 1) + '　' + text,
		{ font: head, size: v.subheadingSize, bold: true })],
	{ heading: HeadingLevel.HEADING_2 });

	let children = [
		// 封面
		para([run(t.title, { font: head, size: v.titleSize, bold: true })],
			{ alignment: centre, spacing: { before: 6 * CM, after: 1.5 * CM } }),
		para([run(t.kind, { font: head, size: v.headingSize })], { alignment: centre, spacing: { after: 3 * CM } }),
		...t.cover.map(([label, value]) => para([run(label + value, { size: v.subheadingSize })],
			{ alignment: centre, spacing: { after: 120 } })),
		para([run('二〇二六年　月', { size: v.subheadingSize })], { alignment: centre, spacing: { before: 2 * CM } }),

		// 中文摘要
		partTitle(t.abstractLabel),
		para(cite(t.abstract), { alignment: AlignmentType.JUSTIFIED }),
		para([run(t.keywordsLabel, { bold: true }), run(t.keywords)], { spacing: { before: 240 } }),

		// 英文摘要
		partTitle(t.abstractEnLabel),
		para(t.abstractEn, { alignment: AlignmentType.JUSTIFIED }),
		para([run(t.keywordsEnLabel, { bold: true }), run(t.keywordsEn)], { spacing: { before: 240 } }),

		// 目录
		partTitle(t.tocLabel),
		new TableOfContents(t.tocLabel, { hyperlink: true, headingStyleRange: '1-2' }),
		para([run(t.tocHint, { size: v.size - 4, color: '8A94A6' })], { alignment: centre, spacing: { before: 240 } }),
	];

	t.chapters.forEach(([chapter, sections], c) => {
		children.push(chapterTitle(chapter, c));
		sections.forEach(([s, text], i) => {
			children.push(sectionTitle(s, c, i));
			children.push(para(cite(text), { alignment: AlignmentType.JUSTIFIED }));
		});
		// 图表放在第二章，和 LaTeX 版一致
		if (c == 1) {
			children.push(
				para([run(t.figure, { color: '8A94A6' })], { alignment: centre, spacing: { before: 240, after: 120 } }),
				para([run(t.figCaption, { size: v.size - 2 })], { alignment: centre, style: 'Caption' }),
				para([run(t.tableCaption, { size: v.size - 2 })], { alignment: centre, style: 'Caption', spacing: { before: 240 } }),
				sampleTable(para, t.head));
		}
	});

	children.push(partTitle(t.refsLabel));
	for (let ref of SAMPLE_REFS[v.refs]) {
		children.push(para(styled(ref, { size: v.size - 2 })));
	}
	children.push(partTitle(t.thanksLabel), para(t.thanks, { alignment: AlignmentType.JUSTIFIED }));

	return new Document({
		creator: 'AhaFrog-Research',
		title: t.title,
		styles: {
			default: {
				document: {
					run: { font: body, size: v.size },
					paragraph: { spacing: { line: v.line, after: 120 } },
				},
				heading1: {
					run: { font: head, size: v.headingSize, bold: true },
					paragraph: { spacing: { before: 240, after: 240 } },
				},
				heading2: {
					run: { font: head, size: v.subheadingSize, bold: true },
					paragraph: { spacing: { before: 240, after: 120 } },
				},
			},
		},
		sections: [{
			properties: { page: pageOf(v) },
			footers: footerOf(v, para),
			children,
		}],
	});
}

let outDir = process.argv[2] || path.join(HERE, '..', 'build', 'zotero', 'templates', 'word');
fs.mkdirSync(outDir, { recursive: true });
for (let v of VENUES) {
	let buf = await Packer.toBuffer(v.thesis ? buildThesis(v) : build(v));
	fs.writeFileSync(path.join(outDir, v.id + '.docx'), buf);
}
console.log(`gen-word: ${VENUES.length} templates -> ${outDir}`);
