// Academic templates for the board's Template tool.
//
// Open-source BlockSuite ships no templates: AFFiNE's own come from its
// servers, so the tool opened an empty panel here. These are ours, for
// research work: surveying (literature matrix, taxonomy, related-work map),
// framing (conceptual framework, question tree), building and running (system
// architecture, data pipeline, experiment design, ablation grid), writing
// (IMRaD outline, reproducibility checklist), submitting (submission
// timeline, rebuttal board) and the weekly group-meeting board.
//
// Each is written once, as a list of boxes and arrows (SPECS). From that one
// description come both the thing inserted -- drawn for real in a scratch doc
// with the engine's own APIs and exported by its own transformer, so the
// snapshot is always in the shape TemplateJob expects -- and the card's
// preview, drawn as SVG.

import * as Y from 'yjs';
import { Text } from '@blocksuite/store';
import {
	ConnectorMode,
	DefaultTheme,
	FontWeight,
	NoteDisplayMode,
	PointStyle,
	ShapeType,
	TextVerticalAlign,
} from '@blocksuite/affine-model';
import { createDefaultDoc } from './vendor/create-default-doc';

type Hue = 'Red' | 'Orange' | 'Yellow' | 'Green' | 'Blue' | 'Purple' | 'Magenta' | 'Grey';
type Words = [zh: string, en: string];

type Box = {
	id: string;
	// note: a card you write in; shape: a labelled box; text: a free label
	kind: 'note' | 'shape' | 'text';
	x: number;
	y: number;
	w: number;
	h: number;
	text: Words;
	hue?: Hue;
	shape?: 'rect' | 'ellipse' | 'diamond';
	bold?: boolean;
	// A shape big enough to hold other boxes labels itself at the top, out of
	// the way of whatever sits in it; everything else centres its text
	label?: 'top';
};

type Arrow = { from: string; to: string };

type Spec = { id: string; name: Words; boxes: Box[]; arrows: Arrow[] };

// -- The templates --------------------------------------------------------

function matrix(): Spec {
	let cols: Words[] = [
		['论文（作者, 年份）', 'Paper (author, year)'],
		['研究问题', 'Question'],
		['方法', 'Method'],
		['数据 / 样本', 'Data / sample'],
		['主要发现', 'Findings'],
		['局限', 'Limitations'],
	];
	let boxes: Box[] = [];
	cols.forEach((text, c) => {
		boxes.push({ id: `h${c}`, kind: 'shape', x: c * 230, y: 0, w: 220, h: 60, text, hue: 'Blue', bold: true });
		for (let r = 0; r < 3; r++) {
			boxes.push({
				// A note grows with what is written in it: start at one card's
				// height, rows close together, like a table
				id: `c${c}-${r}`, kind: 'note', x: c * 230, y: 76 + r * 112, w: 220, h: 100,
				text: c == 0 ? [`论文 ${r + 1}`, `Paper ${r + 1}`] : ['', ''],
				hue: c == 0 ? 'Yellow' : undefined,
			});
		}
	});
	return { id: 'literature-matrix', name: ['文献对比矩阵', 'Literature matrix'], boxes, arrows: [] };
}

function framework(): Spec {
	return {
		id: 'conceptual-framework',
		name: ['研究框架（概念模型）', 'Conceptual framework'],
		boxes: [
			{ id: 'iv', kind: 'shape', x: 0, y: 220, w: 240, h: 100, text: ['自变量 (X)', 'Independent variable (X)'], hue: 'Blue', bold: true },
			{ id: 'med', kind: 'shape', x: 380, y: 40, w: 240, h: 100, text: ['中介变量 (M)', 'Mediator (M)'], hue: 'Purple', bold: true },
			{ id: 'dv', kind: 'shape', x: 760, y: 220, w: 240, h: 100, text: ['因变量 (Y)', 'Dependent variable (Y)'], hue: 'Green', bold: true },
			{ id: 'mod', kind: 'shape', shape: 'ellipse', x: 400, y: 400, w: 200, h: 100, text: ['调节变量 (W)', 'Moderator (W)'], hue: 'Orange', bold: true },
			{ id: 'h1', kind: 'text', x: 150, y: 110, w: 60, h: 30, text: ['H1', 'H1'] },
			{ id: 'h2', kind: 'text', x: 790, y: 110, w: 60, h: 30, text: ['H2', 'H2'] },
			{ id: 'h3', kind: 'text', x: 470, y: 230, w: 60, h: 30, text: ['H3', 'H3'] },
			{ id: 'ctl', kind: 'note', x: 760, y: 420, w: 240, h: 130, text: ['控制变量：\n年龄、性别、……', 'Controls:\nage, gender, …'], hue: 'Grey' },
		],
		arrows: [
			{ from: 'iv', to: 'med' },
			{ from: 'med', to: 'dv' },
			{ from: 'iv', to: 'dv' },
			{ from: 'mod', to: 'dv' },
		],
	};
}

function meeting(): Spec {
	let cols: [Words, Hue][] = [
		[['本周进展', 'Done this week'], 'Green'],
		[['遇到的问题', 'Problems'], 'Red'],
		[['下周计划', 'Next week'], 'Blue'],
		[['需要帮助', 'Need help with'], 'Orange'],
	];
	let boxes: Box[] = [];
	cols.forEach(([text, hue], c) => {
		boxes.push({ id: `h${c}`, kind: 'shape', x: c * 280, y: 0, w: 260, h: 64, text, hue, bold: true });
		for (let r = 0; r < 2; r++) {
			boxes.push({ id: `n${c}-${r}`, kind: 'note', x: c * 280, y: 84 + r * 116, w: 260, h: 100, text: ['', ''], hue });
		}
	});
	return { id: 'group-meeting', name: ['组会讨论板', 'Group meeting board'], boxes, arrows: [] };
}

function imrad(): Spec {
	let parts: [Words, Words, Hue][] = [
		[['引言', 'Introduction'], ['研究背景\n研究空白\n研究问题与贡献', 'Background\nThe gap\nQuestion and contribution'], 'Blue'],
		[['相关工作', 'Related work'], ['已有研究分成哪几类\n各自的不足', 'Lines of prior work\nWhat each misses'], 'Purple'],
		[['方法', 'Method'], ['被试 / 数据\n材料与流程\n分析方法', 'Participants / data\nMaterials and procedure\nAnalysis'], 'Green'],
		[['结果', 'Results'], ['主要结果\n图表编号\n统计量', 'Main results\nFigures and tables\nStatistics'], 'Yellow'],
		[['讨论', 'Discussion'], ['与假设对照\n理论与实践意义\n局限', 'Against the hypotheses\nImplications\nLimitations'], 'Orange'],
		[['结论', 'Conclusion'], ['一句话结论\n未来工作', 'The one-line answer\nFuture work'], 'Red'],
	];
	let boxes: Box[] = [];
	let arrows: Arrow[] = [];
	parts.forEach(([title, notes, hue], i) => {
		boxes.push({ id: `s${i}`, kind: 'shape', x: i * 260, y: 0, w: 200, h: 70, text: title, hue, bold: true });
		boxes.push({ id: `n${i}`, kind: 'note', x: i * 260, y: 110, w: 200, h: 170, text: notes, hue });
		if (i) {
			arrows.push({ from: `s${i - 1}`, to: `s${i}` });
		}
	});
	return { id: 'imrad-outline', name: ['论文结构（IMRaD）', 'Paper outline (IMRaD)'], boxes, arrows };
}

function questionTree(): Spec {
	let boxes: Box[] = [
		{ id: 'rq', kind: 'shape', shape: 'ellipse', x: 0, y: 230, w: 260, h: 120, text: ['总研究问题', 'Main research question'], hue: 'Purple', bold: true },
	];
	let arrows: Arrow[] = [];
	for (let i = 0; i < 3; i++) {
		boxes.push({ id: `sq${i}`, kind: 'shape', x: 380, y: i * 200, w: 240, h: 90, text: [`子问题 ${i + 1}`, `Sub-question ${i + 1}`], hue: 'Blue', bold: true });
		boxes.push({ id: `h${i}`, kind: 'note', x: 720, y: i * 200 - 10, w: 260, h: 120, text: [`假设 H${i + 1}：`, `Hypothesis H${i + 1}:`], hue: 'Green' });
		arrows.push({ from: 'rq', to: `sq${i}` }, { from: `sq${i}`, to: `h${i}` });
	}
	return { id: 'question-tree', name: ['研究问题拆解', 'Research question tree'], boxes, arrows };
}

function experiment(): Spec {
	return {
		id: 'experiment-design',
		name: ['实验设计流程', 'Experiment design'],
		boxes: [
			{ id: 'rec', kind: 'shape', x: 0, y: 160, w: 200, h: 80, text: ['被试招募\n(N = ?)', 'Recruit\n(N = ?)'], hue: 'Blue', bold: true },
			{ id: 'rand', kind: 'shape', shape: 'diamond', x: 270, y: 140, w: 180, h: 120, text: ['随机分组', 'Randomise'], hue: 'Purple', bold: true },
			{ id: 'exp', kind: 'shape', x: 530, y: 30, w: 220, h: 80, text: ['实验组', 'Treatment'], hue: 'Green', bold: true },
			{ id: 'ctl', kind: 'shape', x: 530, y: 290, w: 220, h: 80, text: ['对照组', 'Control'], hue: 'Grey', bold: true },
			{ id: 'mea', kind: 'shape', x: 830, y: 160, w: 200, h: 80, text: ['测量', 'Measure'], hue: 'Orange', bold: true },
			{ id: 'ana', kind: 'shape', x: 1110, y: 160, w: 200, h: 80, text: ['分析', 'Analyse'], hue: 'Red', bold: true },
			{ id: 'n-exp', kind: 'note', x: 530, y: 130, w: 220, h: 130, text: ['操纵：', 'Manipulation:'], hue: 'Green' },
			{ id: 'n-mea', kind: 'note', x: 830, y: 270, w: 200, h: 130, text: ['因变量与量表：', 'Outcomes and scales:'], hue: 'Orange' },
			{ id: 'n-ana', kind: 'note', x: 1110, y: 270, w: 200, h: 130, text: ['检验方法：', 'Tests:'], hue: 'Red' },
		],
		arrows: [
			{ from: 'rec', to: 'rand' },
			{ from: 'rand', to: 'exp' },
			{ from: 'rand', to: 'ctl' },
			{ from: 'exp', to: 'mea' },
			{ from: 'ctl', to: 'mea' },
			{ from: 'mea', to: 'ana' },
		],
	};
}

// -- The research work itself ---------------------------------------------
//
// The six above are for reading and for planning. These are for the shape of
// the work: what you built, what you ran, what you are claiming, and the
// months of submission and rebuttal that follow.

function architecture(): Spec {
	return {
		id: 'system-architecture',
		name: ['系统 / 模型架构图', 'System architecture'],
		boxes: [
			{ id: 'in', kind: 'shape', x: 0, y: 200, w: 180, h: 90, text: ['输入', 'Input'], hue: 'Grey', bold: true },
			{ id: 'enc', kind: 'shape', x: 250, y: 200, w: 200, h: 90, text: ['编码器 / 表示', 'Encoder'], hue: 'Blue', bold: true },
			// The contribution, set apart on purpose: a reviewer should see in
			// one glance which box is new
			{ id: 'ours', kind: 'shape', x: 530, y: 180, w: 240, h: 130, text: ['我们的模块', 'Our module'], hue: 'Purple', bold: true },
			{ id: 'dec', kind: 'shape', x: 850, y: 200, w: 200, h: 90, text: ['解码器 / 预测头', 'Decoder / head'], hue: 'Blue', bold: true },
			{ id: 'out', kind: 'shape', x: 1130, y: 200, w: 180, h: 90, text: ['输出', 'Output'], hue: 'Green', bold: true },
			{ id: 'loss', kind: 'shape', shape: 'ellipse', x: 1130, y: 390, w: 180, h: 90, text: ['损失', 'Loss'], hue: 'Red', bold: true },
			{ id: 'n-enc', kind: 'note', x: 250, y: 360, w: 200, h: 170, text: ['输入表示：\n维度\n预处理', 'Input representation:\nshape\npreprocessing'], hue: 'Blue' },
			{ id: 'n-ours', kind: 'note', x: 530, y: 360, w: 240, h: 170, text: ['贡献点：\n做了什么\n为什么有效', 'The contribution:\nwhat it does\nwhy it works'], hue: 'Purple' },
			{ id: 'n-dec', kind: 'note', x: 850, y: 360, w: 200, h: 170, text: ['训练细节：\n目标\n优化器', 'Training:\nobjective\noptimiser'], hue: 'Grey' },
		],
		arrows: [
			{ from: 'in', to: 'enc' },
			{ from: 'enc', to: 'ours' },
			{ from: 'ours', to: 'dec' },
			{ from: 'dec', to: 'out' },
			{ from: 'out', to: 'loss' },
		],
	};
}

function pipeline(): Spec {
	return {
		id: 'data-pipeline',
		name: ['数据处理流水线', 'Data pipeline'],
		boxes: [
			{ id: 'raw', kind: 'shape', x: 0, y: 180, w: 200, h: 90, text: ['原始数据', 'Raw data'], hue: 'Grey', bold: true },
			{ id: 'clean', kind: 'shape', x: 270, y: 180, w: 200, h: 90, text: ['清洗 / 去重', 'Clean / dedupe'], hue: 'Blue', bold: true },
			{ id: 'gate', kind: 'shape', shape: 'diamond', x: 540, y: 155, w: 190, h: 140, text: ['质检通过？', 'Passes checks?'], hue: 'Orange', bold: true },
			{ id: 'drop', kind: 'shape', x: 800, y: 340, w: 200, h: 90, text: ['丢弃 / 回看', 'Drop / revisit'], hue: 'Red', bold: true },
			{ id: 'feat', kind: 'shape', x: 800, y: 30, w: 200, h: 90, text: ['特征 / 分词', 'Features / tokens'], hue: 'Green', bold: true },
			{ id: 'sets', kind: 'shape', x: 1070, y: 30, w: 240, h: 90, text: ['训练 / 验证 / 测试', 'Train / val / test'], hue: 'Purple', bold: true },
			{ id: 'n-ver', kind: 'note', x: 270, y: 340, w: 200, h: 170, text: ['版本与种子：\n数据版本\n随机种子', 'Versions and seeds:\ndata version\nrandom seed'], hue: 'Grey' },
			{ id: 'n-leak', kind: 'note', x: 1070, y: 170, w: 240, h: 170, text: ['防泄漏：\n按什么切分\n去重范围', 'Against leakage:\nwhat you split on\nwhere you dedupe'], hue: 'Purple' },
		],
		arrows: [
			{ from: 'raw', to: 'clean' },
			{ from: 'clean', to: 'gate' },
			{ from: 'gate', to: 'feat' },
			{ from: 'gate', to: 'drop' },
			{ from: 'feat', to: 'sets' },
		],
	};
}

function ablation(): Spec {
	let cols: Words[] = [
		['变体', 'Variant'],
		['主指标', 'Main metric'],
		['次指标', 'Second metric'],
		['参数量', 'Params'],
		['推理耗时', 'Latency'],
		['说明了什么', 'What it tells you'],
	];
	let rows: Words[] = [
		['完整模型（ours）', 'Full (ours)'],
		['− 模块 A', '− module A'],
		['− 模块 B', '− module B'],
		['− A 和 B', '− both'],
		['换回基线做法', 'Baseline variant'],
	];
	let boxes: Box[] = [];
	cols.forEach((text, c) => {
		boxes.push({ id: `h${c}`, kind: 'shape', x: c * 210, y: 0, w: 200, h: 60, text, hue: 'Purple', bold: true });
		rows.forEach((label, r) => {
			boxes.push({
				id: `c${c}-${r}`, kind: 'note', x: c * 210, y: 76 + r * 92, w: 200, h: 80,
				// Only the first column is filled in: the rest is the run
				text: c == 0 ? label : ['', ''],
				hue: c == 0 ? 'Yellow' : undefined,
			});
		});
	});
	return { id: 'ablation-grid', name: ['消融实验矩阵', 'Ablation grid'], boxes, arrows: [] };
}

function taxonomy(): Spec {
	let branches: Words[] = [
		['按方法分', 'By method'],
		['按任务 / 数据分', 'By task / data'],
		['按评测方式分', 'By evaluation'],
	];
	let boxes: Box[] = [
		{ id: 'root', kind: 'shape', shape: 'ellipse', x: 0, y: 250, w: 260, h: 120, text: ['研究主题', 'The topic'], hue: 'Purple', bold: true },
	];
	let arrows: Arrow[] = [];
	branches.forEach((text, i) => {
		boxes.push({ id: `b${i}`, kind: 'shape', x: 380, y: i * 260, w: 240, h: 90, text, hue: 'Blue', bold: true });
		arrows.push({ from: 'root', to: `b${i}` });
		for (let j = 0; j < 2; j++) {
			boxes.push({
				id: `l${i}-${j}`, kind: 'note', x: 720, y: i * 260 - 15 + j * 110, w: 260, h: 100,
				text: ['这一类的代表论文：', 'Papers in this bucket:'], hue: 'Green',
			});
			arrows.push({ from: `b${i}`, to: `l${i}-${j}` });
		}
	});
	return { id: 'literature-taxonomy', name: ['文献分类树', 'Literature taxonomy'], boxes, arrows };
}

function relatedWorkMap(): Spec {
	return {
		id: 'related-work-map',
		name: ['Related Work 定位图', 'Related work map'],
		boxes: [
			// The four quadrants first, so the cards below land on top of them
			{ id: 'tl', kind: 'shape', x: 0, y: 0, w: 400, h: 280, text: ['做法接近，场景不同', 'Similar method, other setting'], hue: 'Grey', label: 'top' },
			{ id: 'tr', kind: 'shape', x: 420, y: 0, w: 400, h: 280, text: ['我们要占的位置', 'Where we aim'], hue: 'Green', label: 'top' },
			{ id: 'bl', kind: 'shape', x: 0, y: 300, w: 400, h: 280, text: ['更早的工作', 'Earlier work'], hue: 'Grey', label: 'top' },
			{ id: 'br', kind: 'shape', x: 420, y: 300, w: 400, h: 280, text: ['场景相同，做法不同', 'Same setting, other method'], hue: 'Grey', label: 'top' },
			{ id: 'ours', kind: 'shape', shape: 'ellipse', x: 550, y: 140, w: 220, h: 110, text: ['我们的工作', 'Our work'], hue: 'Purple', bold: true },
			{ id: 'b1', kind: 'note', x: 30, y: 130, w: 250, h: 120, text: ['Baseline A：\n差在哪里', 'Baseline A:\nwhat it misses'], hue: 'Blue' },
			{ id: 'b2', kind: 'note', x: 30, y: 430, w: 250, h: 120, text: ['Baseline B：', 'Baseline B:'], hue: 'Blue' },
			{ id: 'b3', kind: 'note', x: 450, y: 430, w: 250, h: 120, text: ['Baseline C：', 'Baseline C:'], hue: 'Blue' },
			{ id: 'ax', kind: 'text', x: 180, y: 615, w: 460, h: 40, text: ['横轴 →（例如：贴近真实场景的程度）', 'x-axis → (e.g. how realistic the setting)'] },
			{ id: 'ay', kind: 'text', x: 860, y: 270, w: 300, h: 40, text: ['↑ 纵轴（例如：自动化程度）', '↑ y-axis (e.g. how automated)'] },
		],
		arrows: [],
	};
}

function reproducibility(): Spec {
	let items: [Words, Words, Hue][] = [
		[['代码', 'Code'], ['仓库地址\n具体 commit\n入口脚本', 'Repository\nthe exact commit\nentry point'], 'Blue'],
		[['数据', 'Data'], ['来源\n版本\n许可', 'Where from\nversion\nlicence'], 'Green'],
		[['环境', 'Environment'], ['依赖版本\n镜像\n硬件', 'Dependency versions\nimage\nhardware'], 'Purple'],
		[['随机性', 'Randomness'], ['种子\n跑了几次\n方差', 'Seeds\nhow many runs\nvariance'], 'Orange'],
		[['超参', 'Hyperparameters'], ['搜索范围\n最终取值\n怎么选的', 'Search range\nfinal values\nhow chosen'], 'Yellow'],
		[['算力', 'Compute'], ['GPU 小时\n成本\n总训练时长', 'GPU hours\ncost\ntotal wall clock'], 'Magenta'],
		[['评测', 'Evaluation'], ['指标定义\n数据划分\n显著性检验', 'Metric definitions\nsplits\nsignificance tests'], 'Red'],
		[['产出', 'Artifacts'], ['权重\n日志\n画图脚本', 'Weights\nlogs\nplotting scripts'], 'Grey'],
	];
	let boxes: Box[] = [];
	items.forEach(([title, body, hue], i) => {
		let c = i % 4;
		let r = Math.floor(i / 4);
		boxes.push({ id: `h${i}`, kind: 'shape', x: c * 280, y: r * 300, w: 260, h: 64, text: title, hue, bold: true });
		boxes.push({ id: `n${i}`, kind: 'note', x: c * 280, y: r * 300 + 80, w: 260, h: 170, text: body, hue });
	});
	return { id: 'reproducibility-checklist', name: ['复现清单', 'Reproducibility checklist'], boxes, arrows: [] };
}

function submission(): Spec {
	let stages: [Words, Hue][] = [
		[['摘要截止', 'Abstract deadline'], 'Blue'],
		[['正文截止', 'Paper deadline'], 'Blue'],
		[['补充材料', 'Supplementary'], 'Blue'],
		[['审稿意见', 'Reviews out'], 'Orange'],
		[['Rebuttal 截止', 'Rebuttal due'], 'Red'],
		[['录用通知', 'Decision'], 'Green'],
		[['Camera-ready', 'Camera-ready'], 'Purple'],
	];
	let boxes: Box[] = [];
	let arrows: Arrow[] = [];
	stages.forEach(([text, hue], i) => {
		boxes.push({ id: `s${i}`, kind: 'shape', x: i * 230, y: 0, w: 210, h: 70, text, hue, bold: true });
		boxes.push({ id: `n${i}`, kind: 'note', x: i * 230, y: 110, w: 210, h: 150, text: ['日期：\n还要做：', 'Date:\nStill to do:'], hue });
		if (i) {
			arrows.push({ from: `s${i - 1}`, to: `s${i}` });
		}
	});
	return { id: 'submission-timeline', name: ['投稿时间线', 'Submission timeline'], boxes, arrows };
}

function rebuttal(): Spec {
	let cols: Words[] = [
		['审稿人', 'Reviewer'],
		['主要意见', 'Their point'],
		['轻重', 'Weight'],
		['我们的回应', 'Our reply'],
		['要补的实验 / 图', 'Extra run or figure'],
	];
	let boxes: Box[] = [];
	cols.forEach((text, c) => {
		boxes.push({ id: `h${c}`, kind: 'shape', x: c * 250, y: 0, w: 240, h: 60, text, hue: 'Orange', bold: true });
		for (let r = 0; r < 3; r++) {
			boxes.push({
				id: `c${c}-${r}`, kind: 'note', x: c * 250, y: 76 + r * 142, w: 240, h: 130,
				text: c == 0 ? [`R${r + 1}（评分：）`, `R${r + 1} (score:)`] : ['', ''],
				hue: c == 0 ? 'Yellow' : undefined,
			});
		}
	});
	return { id: 'rebuttal-board', name: ['Rebuttal 应对板', 'Rebuttal board'], boxes, arrows: [] };
}

// In the order the work happens: survey, frame, build, run, write, submit --
// and the weekly board that runs alongside all of it. The panel lists them in
// this order, so neighbours are the ones you reach for together.
export const SPECS: Spec[] = [
	matrix(), taxonomy(), relatedWorkMap(),
	framework(), questionTree(),
	architecture(), pipeline(),
	experiment(), ablation(),
	imrad(), reproducibility(),
	submission(), rebuttal(),
	meeting(),
];

// -- Colours --------------------------------------------------------------

function palette(key: string) {
	return DefaultTheme.Palettes.find(p => p.key == key)?.value ?? DefaultTheme.white;
}

/** One concrete colour from a theme colour, for the SVG preview */
function lightHex(color: any): string {
	if (typeof color == 'string') {
		return color.startsWith('--') ? '#ffffff' : color;
	}
	return color?.light || color?.normal || '#ffffff';
}

// -- Drawing into a doc ---------------------------------------------------

function words(text: Words, zh: boolean) {
	return zh ? text[0] : text[1];
}

function noteParagraphs(store: any, noteId: string, text: string, bold: boolean) {
	let lines = text.split('\n');
	lines.forEach((line, i) => {
		let delta = line ? [{ insert: line, ...(bold && i == 0 ? { attributes: { bold: true } } : {}) }] : [];
		store.addBlock('affine:paragraph', { type: 'text', text: new Text(delta as any) }, noteId);
	});
}

function draw(store: any, spec: Spec, zh: boolean) {
	let root = store.root;
	let surface = store.getModelsByFlavour('affine:surface')[0];
	// The default doc's empty note would come along as a blank card
	for (let note of store.getModelsByFlavour('affine:note')) {
		store.deleteBlock(note);
	}
	let ids: Record<string, string> = {};
	for (let box of spec.boxes) {
		let xywh = `[${box.x},${box.y},${box.w},${box.h}]`;
		let text = words(box.text, zh);
		if (box.kind == 'note') {
			let id = store.addBlock('affine:note', {
				xywh,
				background: box.hue ? DefaultTheme.NoteBackgroundColorMap[box.hue as keyof typeof DefaultTheme.NoteBackgroundColorMap] : DefaultTheme.noteBackgrounColor,
				displayMode: NoteDisplayMode.EdgelessOnly,
			}, root.id);
			noteParagraphs(store, id, text, true);
			ids[box.id] = id;
		}
		else if (box.kind == 'shape') {
			ids[box.id] = surface.addElement({
				type: 'shape',
				shapeType: box.shape == 'ellipse' ? ShapeType.Ellipse : box.shape == 'diamond' ? ShapeType.Diamond : ShapeType.Rect,
				radius: box.shape ? 0 : 0.1,
				xywh,
				filled: true,
				fillColor: palette('Light' + (box.hue || 'Grey')),
				strokeColor: palette('Medium' + (box.hue || 'Grey')),
				strokeWidth: 2,
				text: new Y.Text(text),
				fontSize: 20,
				fontWeight: box.bold ? FontWeight.SemiBold : FontWeight.Regular,
				textVerticalAlign: box.label == 'top' ? TextVerticalAlign.Top : TextVerticalAlign.Center,
				// Fixed dark ink: the fills are light pastels in both schemes,
				// and the adaptive black turned white on them in dark mode
				color: DefaultTheme.pureBlack,
			});
		}
		else {
			ids[box.id] = surface.addElement({
				type: 'text',
				xywh,
				text: new Y.Text(text),
				fontSize: 20,
				fontWeight: FontWeight.SemiBold,
				color: DefaultTheme.black,
			});
		}
	}
	for (let arrow of spec.arrows) {
		surface.addElement({
			type: 'connector',
			source: { id: ids[arrow.from] },
			target: { id: ids[arrow.to] },
			mode: ConnectorMode.Orthogonal,
			stroke: palette('MediumGrey'),
			strokeWidth: 2,
			frontEndpointStyle: PointStyle.None,
			rearEndpointStyle: PointStyle.Arrow,
		});
	}
}

/**
 * A template's content: drawn in a scratch doc, exported by the engine's
 * transformer, the scratch doc removed again.
 */
async function snapshotOf(collection: any, spec: Spec, zh: boolean) {
	let store = createDefaultDoc(collection, { title: words(spec.name, zh) });
	store.load();
	try {
		draw(store, spec, zh);
		return await store.getTransformer().docToSnapshot(store);
	}
	finally {
		try {
			collection.removeDoc(store.id);
		}
		catch (e) {
			// A leftover scratch doc is never saved with the board
		}
	}
}

// -- The preview card ------------------------------------------------------

function previewOf(spec: Spec) {
	let maxX = Math.max(...spec.boxes.map(b => b.x + b.w));
	let maxY = Math.max(...spec.boxes.map(b => b.y + b.h));
	let pad = 30;
	let at = Object.fromEntries(spec.boxes.map(b => [b.id, b]));
	let lines = spec.arrows.map((a) => {
		let s = at[a.from];
		let t = at[a.to];
		return `<line x1="${s.x + s.w / 2}" y1="${s.y + s.h / 2}" x2="${t.x + t.w / 2}" y2="${t.y + t.h / 2}" stroke="#9aa3ad" stroke-width="6"/>`;
	}).join('');
	let shapes = spec.boxes.filter(b => b.kind != 'text').map((b) => {
		let fill = b.kind == 'note'
			? lightHex(b.hue ? DefaultTheme.NoteBackgroundColorMap[b.hue as keyof typeof DefaultTheme.NoteBackgroundColorMap] : DefaultTheme.noteBackgrounColor)
			: lightHex(palette('Light' + (b.hue || 'Grey')));
		let stroke = b.kind == 'note' ? '#d9dde3' : lightHex(palette('Medium' + (b.hue || 'Grey')));
		if (b.shape == 'ellipse') {
			return `<ellipse cx="${b.x + b.w / 2}" cy="${b.y + b.h / 2}" rx="${b.w / 2}" ry="${b.h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="4"/>`;
		}
		if (b.shape == 'diamond') {
			let cx = b.x + b.w / 2;
			let cy = b.y + b.h / 2;
			return `<polygon points="${cx},${b.y} ${b.x + b.w},${cy} ${cx},${b.y + b.h} ${b.x},${cy}" fill="${fill}" stroke="${stroke}" stroke-width="4"/>`;
		}
		return `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${b.kind == 'note' ? 8 : 14}" fill="${fill}" stroke="${stroke}" stroke-width="4"/>`;
	}).join('');
	let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${maxX + 2 * pad} ${maxY + 2 * pad}">`
		+ `<rect x="${-pad}" y="${-pad}" width="${maxX + 2 * pad}" height="${maxY + 2 * pad}" fill="#ffffff"/>${lines}${shapes}</svg>`;
	return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// -- What the Template tool asks for --------------------------------------

/**
 * A TemplateManager over the academic templates, for
 * EdgelessTemplatePanel.templates.extend(). Content is drawn on first use and
 * kept: the panel lists on every open.
 */
export function academicTemplates(getCollection: () => any, zh: boolean) {
	let category = zh ? '学术' : 'Academic';
	let cache: Promise<any[]> | null = null;
	let all = () => {
		cache ||= Promise.all(SPECS.map(async spec => ({
			name: words(spec.name, zh),
			type: 'template' as const,
			preview: previewOf(spec),
			content: await snapshotOf(getCollection(), spec, zh),
		}))).catch((e) => {
			cache = null;
			throw e;
		});
		return cache;
	};
	return {
		categories: () => [category],
		list: async (cat: string) => (cat == category ? all() : []),
		search: async (keyword: string) => {
			let k = keyword.trim().toLowerCase();
			return (await all()).filter(t => t.name.toLowerCase().includes(k));
		},
	};
}
