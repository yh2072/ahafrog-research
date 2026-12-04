"""Projects, finding and reading."""

from common import *  # noqa: F401,F403
from common import measure, wrap


def home(s):
	x, y, w, h = s.window([('folder', s.t('My Library', '我的文库'), False), ('home', s.t('Projects', '项目主页'), True)])
	sidebar_projects(s, x, y, h)
	mx = x + 220
	mw = w - 244
	works = [
		(4.0, 'book', MATCHA_S, MATCHA_I, s.t('Conference paper', '会议论文'), 'latex/cogsci/main.tex'),
		(6.4, 'canvas', TANG_S, TANG_I, s.t('Research framework', '研究框架'), 'canvas/framework.afcanvas'),
		(8.8, 'doc', SKY_S, SKY_I, s.t('Draft v1', '论文初稿'), 'office/draft-v1.docx'),
	]
	for i, (a, b) in enumerate([(0, 4.0), (4.0, 6.4), (6.4, 8.8), (8.8, None)]):
		with s.during(a, b, 0.2):
			project_header(s, mx, y + 4, mw, i)
	pos = new_row(s, mx, y + 108, mx + mw)
	with s.during(0, 4.0, 0.2):
		s.rect(mx, y + 188, mw, 108, 14, WHITE, LINE2, dash='5 4')
		s.frog(mx + 26, y + 208, 'idle', 56)
		s.text(mx + 108, y + 232, s.t('Start here', '从这里开始'), 17, INK, 'm')
		s.text(mx + 108, y + 256, s.t('Start something with the buttons above, or find papers to bring in.',
			'用上面的按钮开始做点什么，或者先去找几篇论文。'), 12.5, INK2)
	with s.during(4.0):
		s.text(mx, y + 202, s.t('Works', '作品'), 13, INK, 'm')
	for i, (at, icon, fill, color, title, path) in enumerate(works):
		cx = mx + i * 238
		with s.during(at):
			s.card(cx, y + 214, 226, 104)
			s.rect(cx + 8, y + 222, 210, 54, 9, fill)
			s.icon(icon, cx + 101, y + 237, 24, color)
			s.text(cx + 14, y + 295, title, 12.5, INK, 'm')
			s.text(cx + 14, y + 311, path, 10.5, FAINT, mono=True)
	s.text(mx, y + 352, s.t('Subprojects  ·  3', '子项目  ·  3'), 12.5, INK)
	for i, name in enumerate([s.t('Literature review', '文献综述'), s.t('Experiment design', '实验设计'), s.t('Conference paper', '会议投稿')]):
		s.card(mx + i * 238, y + 364, 226, 34, 10, shadow=False)
		s.icon('folder', mx + i * 238 + 14, y + 374, 13, SKY_I)
		s.text(mx + i * 238 + 34, y + 386, name, 12, INK)
	with s.during(10.8):
		px = x + w - 262
		s.card(px, y + 178, 246, 268, 14)
		s.text(px + 16, y + 204, s.t('One project, one folder', '一个项目就是一个文件夹'), 13, INK, 'm')
		for i, (name, note) in enumerate([('papers/', 'Rivera-2024.pdf'), ('notes/', 'reading.md'), ('canvas/', 'framework.afcanvas'),
				('office/', 'draft-v1.docx'), ('latex/', 'cogsci/'), ('draw/', 'figure-1.svg'), ('code/', 'analysis.py'), ('data/', 'results.csv')]):
			yy = y + 228 + i * 26
			with s.during(10.8 + i * 0.18):
				s.icon('folder', px + 16, yy - 11, 13, SKY_I)
				s.text(px + 36, yy, name, 11.5, INK, mono=True)
				s.text(px + 112, yy, note, 10.5, FAINT, mono=True)
	s.cursor([(0, 620, 420), (2.6, 620, 420), (3.8, *pos['Write paper']), (5.2, *pos['Write paper']), (6.2, *pos['Canvas']),
		(7.6, *pos['Canvas']), (8.6, *pos['Document']), (10.2, *pos['Document']), (11.4, 640, 470)], clicks=[3.9, 6.3, 8.7])
	s.captions([(0, s.t('A project is a library collection plus a real folder', '一个项目 = 文献分类 + 一个真实的文件夹')),
		(3.9, s.t('Start a paper, canvas or document from one row', '论文、画布、文档，都从这一行开始')),
		(10.8, s.t('Everything you make is a file you can open anywhere', '做出来的都是普通文件，别的软件也能打开'))])


def find_papers(s):
	x, y, w, h = s.window([('folder', project(s), True)])
	s.rect(x, y, w, h, 0, '#c9d1dc')
	cx, cw = x + 108, w - 216
	s.card(cx, y + 16, cw, h - 32, 18)
	s.text(cx + 24, y + 48, s.t('Find papers', '找论文'), 17, INK, 'm')
	s.text(cx + 24, y + 66, s.t(f'For “{project(s)}”', f'为“{project(s)}”'), 11.5, INK2)
	s.icon('x', cx + cw - 34, y + 36, 13)
	ix, iw = cx + 24, cw - 48
	with s.during(0, 4.4, 0.25):
		s.text(ix, y + 100, s.t('What kind of papers are you looking for?', '你在找什么样的论文？'), 13, INK, 'm')
		s.rect(ix, y + 110, iw, 84, 12, PAGE, SKY, 1.5)
		s.typed(ix + 14, y + 134, s.t('Does REM sleep help people connect ideas that seem unrelated? Prefer experiments with adults.',
			'REM 睡眠能不能帮人把看起来不相关的想法联系起来？优先要成年人的实验研究。'), 0.5, 3.2, 13, INK, width=iw - 28)
		s.checkbox(ix, y + 210, True)
		s.text(ix + 20, y + 221, s.t('Pre-tick the 5 most relevant results', '自动勾选最相关的 5 篇'), 12, INK2)
		s.text(ix, y + 252, s.t('Filters', '筛选'), 12, INK2, 'm')
		fx = ix + 52
		for label in [s.t('2015 –', '2015 年以后'), s.t('No preprints', '不含预印本'), s.t('Open access', '开放获取'), s.t('Min. citations 10', '被引 ≥ 10')]:
			fx += s.pill(fx, y + 237, label, h=22, size=11.5, pad=9) + 8
		s.button(cx + cw - 156, y + h - 60, s.t('Generate queries', '生成检索词'), True, h=30, w=132)
	with s.during(4.4, 7.4, 0.25):
		s.text(ix, y + 100, s.t('Suggested queries — edit them before searching', '建议的检索词，可以先改再搜'), 13, INK, 'm')
		for i, q in enumerate(['REM sleep AND remote associates', 'sleep-dependent insight problem solving', 'memory reactivation creativity experiment']):
			with s.during(4.5 + i * 0.35, 7.4):
				s.rect(ix, y + 114 + i * 42, iw, 32, 9, PAGE, LINE)
				s.text(ix + 12, y + 134.5 + i * 42, q, 12, INK, mono=True)
				s.icon('x', ix + iw - 24, y + 124 + i * 42, 11, FAINT)
		s.text(ix, y + 258, s.t('+ Add a query', '+ 添加检索词'), 12, SKY_I)
		s.text(ix, y + 292, 'OpenAlex  ·  Semantic Scholar  ·  Crossref', 11.5, FAINT)
		s.button(cx + cw - 156, y + h - 60, s.t('Start search', '开始搜索'), True, h=30, w=132)
	with s.during(7.4):
		s.text(ix, y + 98, s.t('Found 42 papers — ranked, with a reason for each', '找到 42 篇，按相关性排序，每篇附理由'), 13, INK, 'm')
		rows = [
			('Sleep helps people find remote associations', 'Rivera, Okafor · 2024', s.t('Directly tests REM naps on remote associates', '直接检验 REM 小睡对远距联想的作用'),
				[(s.t('Open access', '开放获取'), MATCHA_S, MATCHA_I), ('Q1', SKY_S, SKY_I)]),
			('Targeted reactivation during sleep and insight', 'Tanaka et al. · 2022', s.t('Experimental, adult sample, insight task', '实验研究，成年被试，顿悟任务'),
				[(s.t('In library', '已在库中'), LAV_S, LAV_I)]),
			('Dream reports and creative restructuring', 'Moreau · 2023', s.t('Related mechanism, observational design', '机制相关，但是观察性设计'),
				[(s.t('Preprint', '预印本'), BUTTER_S, BUTTER_I)]),
		]
		for i, (title, meta, why, badges) in enumerate(rows):
			yy = y + 112 + i * 74
			with s.during(7.5 + i * 0.4):
				s.rect(ix, yy, iw, 66, 10, PAGE, LINE)
				s.checkbox(ix + 12, yy + 12, i != 2)
				s.text(ix + 34, yy + 22, title, 12.5, INK, 'm')
				bx = ix + 40 + measure(title, 12.5, 'm')
				for label, fill, color in badges:
					bx += s.badge(bx, yy + 10, label, fill, color) + 5
				s.text(ix + 34, yy + 39, meta, 11, INK2)
				s.text(ix + 34, yy + 56, why, 11, SKY_I)
				s.text(ix + iw - 12, yy + 56, s.t('Cited by  ·  Related  ·  Versions', '被引 · 相关文章 · 所有版本'), 10.5, FAINT, anchor='end')
		s.text(ix, y + h - 40, s.t('Import into', '导入到'), 12, INK2)
		s.pill(ix + 82, y + h - 56, project(s) + '  ▾', h=26, size=11.5)
		s.button(cx + cw - 164, y + h - 58, s.t('Import 2 papers', '导入 2 篇'), True, h=30, w=140)
	with s.during(12.2):
		toast(s, x + w - 24, y + h - 130, s.t('2 papers imported, PDFs downloading', '已导入 2 篇，正在下载 PDF'))
	s.cursor([(0, 600, 380), (3.2, 600, 380), (4.1, cx + cw - 90, y + h - 45), (5.8, cx + cw - 90, y + h - 45),
		(7.0, cx + cw - 90, y + h - 45), (10.4, cx + cw - 90, y + h - 45), (11.6, cx + cw - 94, y + h - 43)], clicks=[4.2, 7.2, 11.8])
	s.captions([(0, s.t('Describe what you need in your own words', '用自己的话描述要找什么')), (4.4, s.t('Check the queries the model suggests', '检查模型建议的检索词')),
		(7.4, s.t('Import only what you tick', '只导入你勾选的那些'))])


def browser(s):
	x, y, w, h = s.window([('folder', project(s), False), ('globe', s.t('Browser', '浏览器'), True)])
	s.rect(x, y, w, 38, 0, WHITE)
	s.line(x, y + 38, x + w, y + 38)
	s.text(x + 14, y + 25, '←  →  ↻', 14, INK2)
	s.rect(x + 90, y + 7, 300, 25, 12, PAGE, LINE)
	s.text(x + 104, y + 23.5, 'doi.org/10.5555/sleep.2024.017', 11.5, INK, mono=True)
	bx = x + 398
	get = s.t('Get PDF via institution', '通过机构获取 PDF')
	gw = measure(get, 11.5) + 18
	s.button(bx, y + 8, get, True, h=23, size=11.5, pad=9)
	bx2 = bx + gw + 6
	for label in [s.t('Save PDF', '保存 PDF'), s.t('Save into project', '存入项目'), s.t('Institution', '机构')]:
		bx2 += s.pill(bx2, y + 8, label, h=23, size=11.5, pad=9) + 6
	py = y + 39
	s.rect(x, py, w, h - 39, 0, WHITE)
	with s.during(0, 5.2):
		s.rect(x + 40, py + 24, 90, 18, 4, LAV_S)
		s.text(x + 48, py + 37, 'JOURNAL', 10.5, LAV_I, 'm')
		s.text(x + 40, py + 78, 'Sleep helps people find remote associations', 21, INK, 'm')
		s.text(x + 40, py + 102, 'A. Rivera, B. Okafor · 2024 · doi:10.5555/sleep.2024.017', 12, INK2)
		s.text(x + 40, py + 138, 'Abstract', 14, INK, 'm')
		s.para(x + 40, py + 162, 'We asked whether a night containing REM sleep helps people find remote associations that they '
			'missed before sleeping. Participants solved word triads in the evening and again the next morning.', 560, 13, 22, INK2)
		s.rect(x + 40, py + 250, 560, 56, 10, TANG_S)
		s.text(x + 58, py + 283, 'Full text is available through institutional access.', 12.5, TANG_I)
	with s.during(3.0, 5.2):
		s.rect(x, py, w, 28, 0, BUTTER_S)
		s.text(x + 14, py + 18.5, s.t('Resolving through your library…', '正在通过你的图书馆解析…'), 12, BUTTER_I)
	with s.during(5.2):
		s.rect(x, py, w, h - 39, 0, PANEL)
		top = paper_page(s, x + 40, py + 40, 500, h - 90)
		for col in range(2):
			s.para(x + 64 + col * 236, top + 6, 'Sleep is thought to reorganise newly encoded memories. We asked whether a night '
				'containing REM sleep helps people find remote associations that they missed before sleeping. Participants '
				'solved word triads in the evening and again the next morning. Solutions improved most after REM.', 216, 10.5, 15.5, INK2)
		s.rect(x, py, w, 28, 0, MATCHA_S)
		s.text(x + 14, py + 18.5, s.t(f'Saved Rivera-2024.pdf into “{project(s)}”, with its metadata from the DOI',
			f'已把 Rivera-2024.pdf 存入“{project(s)}”，题录按 DOI 补全'), 12, MATCHA_I)
	with s.during(6.4):
		s.card(x + 580, py + 52, 340, 182, 14)
		s.text(x + 600, py + 80, s.t('New in your library', '文库里多了一条'), 12, INK2, 'm')
		s.icon('doc', x + 600, py + 92, 15, SKY_I)
		s.text(x + 622, py + 104, 'Sleep helps people find…', 12.5, INK, 'm')
		for i, (k, v) in enumerate([(s.t('Author', '作者'), 'Rivera, A.; Okafor, B.'), (s.t('Year', '年份'), '2024'),
				('DOI', '10.5555/sleep.2024.017'), (s.t('File', '文件'), 'papers/…/Rivera-2024.pdf')]):
			s.text(x + 600, py + 134 + i * 24, k, 11.5, FAINT)
			s.text(x + 660, py + 134 + i * 24, v, 11.5, INK)
	selection(s, x + 64, y + 39 + 40 + 76 + 6 - 11 + 15.5 * 3, [205, 180], 8.2, 9.4)
	with s.during(9.5):
		s.button(x + 170, y + 244, s.t('Find related papers', '找相关文献'), True, h=28, size=12)
	s.cursor([(0, 640, 380), (1.6, 640, 380), (2.6, bx + gw / 2, y + 20), (6.0, bx + gw / 2, y + 20), (8.1, x + 70, y + 196),
		(9.4, x + 240, y + 212), (10.6, x + 232, y + 258)], clicks=[2.8, 10.9])
	s.captions([(0, s.t('Open a DOI in the built-in browser', '在内置浏览器里打开 DOI')), (2.8, s.t('Reach the PDF through your institution', '走你所在机构的权限拿 PDF')),
		(5.2, s.t('It lands in the project with its metadata', '自动带着题录进项目')), (8.2, s.t('Select text to search for related work', '选中文字，顺手找相关文献'))])


def _body_columns(s, x, top, w):
	left = [
		'Sleep is thought to reorganise', 'newly encoded memories. We', 'asked whether a night with REM', 'sleep helps people find remote',
		'associations that they missed', 'before sleeping. Participants', 'solved word triads in the', 'evening and again the next',
		'morning, after wake, a nap', 'without REM, or a nap with', 'REM. Only the third group', 'improved on triads they had',
		'failed the first time, while', 'accuracy on new triads did', 'not differ between groups.', 'The effect was not explained',
		'by alertness or total sleep.']
	for i, line in enumerate(left):
		s.text(x, top + i * 18, line, 12, INK)
	bx = x + w
	s.line(bx, top + 130, bx + 220, top + 130, INK, 1)
	s.line(bx, top - 6, bx, top + 130, INK, 1)
	for i, (hh, label) in enumerate([(46, s.t('Wake', '清醒')), (68, s.t('Nap', '小睡')), (108, 'REM')]):
		s.rect(bx + 24 + i * 66, top + 130 - hh, 38, hh, 2, [LINE2, SKY, TANG][i])
		s.text(bx + 43 + i * 66, top + 146, label, 10.5, INK2, anchor='middle')
	s.para(bx, top + 170, 'Figure 1. Remote associates solved after wake, a nap without REM, and a nap with REM.', 220, 11, 15, INK2)
	for i, line in enumerate(['A second study replicated the', 'pattern with a larger sample', 'and a pre-registered analysis.', 'Reaction times were unchanged.']):
		s.text(bx, top + 232 + i * 18, line, 12, INK)


def reader_actions(s):
	x, y, w, h = s.window([('folder', project(s), False), ('pdf', 'Rivera 2024', True)])
	reader_toolbar(s, x, y, w)
	s.rect(x, y + 35, w, h - 35, 0, PANEL)
	top = paper_page(s, x + 40, y + 48, 540, h - 48)
	_body_columns(s, x + 68, top + 8, 262)
	selection(s, x + 68, top + 8 + 8 * 18 - 12, [172, 178, 168, 176], 1.0, 2.8)
	sy = top + 8 + 8 * 18 - 12
	px, py = x + 262, sy - 6
	# The English demo opens the paraphrase panel, which replaces the popup
	with s.during(3.0, 12.4 if s.lang == 'zh' else 5.2):
		if s.lang == 'zh':
			py -= 120
		s.card(px, py, 296, 150, 14)
		for i, color in enumerate([BUTTER, PINK, MATCHA, SKY, LAV, TANG]):
			s.circle(px + 24 + i * 24, py + 22, 8, color)
		s.pill(px + 14, py + 40, s.t('Highlight', '高亮'), h=24, size=11.5, w=88)
		s.pill(px + 106, py + 40, s.t('Underline', '下划线'), h=24, size=11.5, w=88)
		s.text(px + 14, py + 86, s.t('＋ Add to note', '＋ 添加至笔记'), 12, INK2)
		s.line(px + 10, py + 98, px + 286, py + 98)
		bx = px + 12
		for en, zh in [('Paraphrase', '改写'), ('Practice', '练习'), ('Translate', '翻译'), ('Find', '找文献')]:
			bx += s.pill(bx, py + 110, s.t(en, zh), h=26, size=11.5, pad=9) + 6
	if s.lang == 'zh':
		with s.during(5.2, 12.4):
			bx, by = x + 262, sy + 36
			s.card(bx, by, 296, 170, 14)
			s.typed(bx + 16, by + 28, '清晨再测时，只有经历了含 REM 睡眠的小睡的那一组，在第一次没做出来的题目上有了进步；新题目上的正确率，各组之间没有差异。', 5.4, 8.2, 13, INK, width=264, lh=22)
			s.pill(bx + 16, by + 130, '显示原文', h=26, size=11.5)
			s.button(bx + 104, by + 130, '存入笔记', True, h=26, size=11.5)
		cursor = [(0, 520, 480), (0.9, x + 70, sy + 6), (2.8, x + 246, sy + 60), (4.6, px + 168, sy - 126 + 123), (8.8, px + 168, sy + 3),
			(10.0, x + 262 + 140, sy + 36 + 143)]
		clicks = [4.9, 10.4]
	else:
		with s.during(5.2, 12.4):
			bx = x + 600
			s.card(bx - 262, y + 60, 598, 232, 16)
			s.text(bx - 244, y + 88, 'AI paraphrase  ·  (Rivera & Okafor, 2024)', 13, INK, 'm')
			s.icon('x', bx + 312, y + 76, 12)
			s.text(bx - 244, y + 116, 'Original', 11, FAINT, 'm')
			s.para(bx - 244, y + 136, 'Only the third group improved on triads they had failed the first time, while accuracy on new triads did not differ.', 262, 12, 19, INK2)
			s.text(bx + 38, y + 116, 'Rewrite — editable', 11, FAINT, 'm')
			s.rect(bx + 30, y + 124, 290, 86, 9, PAGE, SKY)
			s.typed(bx + 42, y + 144, 'Gains on previously unsolved items appeared only after REM-containing naps; performance on new items was the same in all groups.', 5.5, 8.4, 12, INK, width=268, lh=19)
			s.text(bx - 244, y + 234, 'Check it against the original. Nothing is inserted until you choose.', 11, FAINT)
			fx = bx - 244
			for i, label in enumerate(['Copy with citation', 'Insert into document', 'Add to note', 'Rewrite again']):
				fx += s.pill(fx, y + 248, label, h=26, size=11.5, fill=SKY if i == 0 else WHITE, stroke=SKY if i == 0 else LINE) + 8
		cursor = [(0, 520, 480), (0.9, x + 70, sy + 6), (2.8, x + 246, sy + 60), (4.6, px + 50, sy + 117), (9.2, px + 50, sy + 117), (10.2, x + 420, y + 262)]
		clicks = [4.9, 10.6]
	with s.during(10.8):
		toast(s, x + w - 24, y + h - 70, s.t('Added, with its citation', '已存入笔记，带出处'), 'happy')
	with s.during(0):
		s.card(x + 600, y + 316, 320, 142, 14)
		s.text(x + 620, y + 342, s.t('From any selection', '选中一段就能'), 13, INK, 'm')
		for i, (icon, en, zh) in enumerate([('pen', 'Paraphrase with the citation kept', '改写，并保留引用'), ('check', 'Practice questions on it', '就这段出练习题'),
				('globe', 'Translate into your language', '翻译成界面语言'), ('search', 'Find or open related papers', '找相关文献或打开原文')]):
			s.icon(icon, x + 620, y + 356 + i * 24, 13, SKY_I)
			s.text(x + 642, y + 367 + i * 24, s.t(en, zh), 12, INK2)
	s.cursor(cursor, clicks)
	s.captions([(0, s.t('Select a passage in the PDF', '在 PDF 里选中一段')), (3.0, s.t('Pick an action from the popup', '在弹窗里选要做什么')),
		(5.2, s.t('Check the rewrite beside the original', '译文就在弹窗里')), (10.4, s.t('Keep it, with its source', '带着出处存下来'))])


def practice(s):
	x, y, w, h = s.window([('folder', project(s), False), ('pdf', 'Rivera 2024', True)])
	reader_toolbar(s, x, y, w)
	s.rect(x, y + 35, w, h - 35, 0, PANEL)
	top = paper_page(s, x + 40, y + 48, 540, h - 48)
	_body_columns(s, x + 68, top + 8, 262)
	s.rect(x + 66, top + 8 + 8 * 18 - 12, 190, 69, 2, BUTTER, opacity=0.45)

	def head(px, py, n):
		s.card(px, py, 372, 412, 16)
		s.text(px + 18, py + 30, s.t('Practice', '练习'), 14, INK, 'm')
		chip(s, px + (82 if s.lang == 'en' else 58), py + 17, s.t('Passage, p. 1', '段落，第 1 页'))
		s.icon('x', px + 344, py + 18, 12)
		s.rect(px + 18, py + 46, 336, 6, 3, PANEL)
		s.rect(px + 18, py + 46, 84 * n, 6, 3, SKY)

	def option(px, py, i, label, state=''):
		fill, stroke = {'wrong': (PINK_S, PINK), 'right': (MATCHA_S, MATCHA)}.get(state, (WHITE, LINE))
		lines = wrap(label, 280, 12)
		hh = 20 + len(lines) * 17
		s.rect(px + 18, py, 336, hh, 11, fill, stroke, 1.5 if state else 1)
		s.circle(px + 38, py + hh / 2, 10, PANEL)
		s.text(px + 38, py + hh / 2 + 4, str(i + 1), 11, INK, anchor='middle')
		for j, line in enumerate(lines):
			s.text(px + 58, py + 23 + j * 17, line, 12, INK)
		return hh

	opts = [s.t('Everyone who slept at all', '只要睡过觉的人都进步了'), s.t('Only people whose nap contained REM sleep', '只有小睡里含 REM 睡眠的人'),
		s.t('People who stayed awake', '保持清醒的人'), s.t('No group improved on any item, which is why this option is long enough to wrap onto a second line', '没有任何一组在任何题目上有进步——这个选项故意写得长一些，会自动换到第二行显示')]
	question = s.t('Who improved on the triads they had failed the first time?', '谁在第一次没做出来的题目上有了进步？')
	px, py = x + 552, y + 44
	with s.moving([(0, 0, 0), (11.2, 0, 0), (13.0, -420, 22), (15.6, -420, 22)]):
		with s.during(0, 7.0, 0.25):
			head(px, py, 1)
			s.text(px + 18, py + 78, s.t('Choose the right answer', '选择正确答案'), 11, FAINT)
			s.para(px + 18, py + 100, question, 330, 13.5, 20, INK, 'm')
			oy = py + 138
			for i, label in enumerate(opts):
				with s.during(0, 3.0, 0.1):
					hh = option(px, oy, i, label)
				with s.during(3.0, 7.0, 0.1):
					option(px, oy, i, label, 'wrong' if i == 0 else 'right' if i == 1 else '')
				oy += hh + 8
			with s.during(3.2, 7.0):
				s.text(px + 18, py + 360, s.t('Not quite.  Answer: 2', '不太对。 答案：2'), 12.5, PINK_I, 'm')
				s.text(px + 18, py + 380, s.t('The gain needed REM, not just sleep.', '进步需要的是 REM，而不只是睡眠。'), 11.5, INK2)
				s.button(px + 266, py + 366, s.t('Continue', '继续'), True, h=28, w=88)
		with s.during(7.0):
			head(px, py, 2)
			s.text(px + 18, py + 78, s.t('True or false', '判断对错'), 11, FAINT)
			s.para(px + 18, py + 100, s.t('Accuracy on brand-new triads differed between the groups.', '各组在全新题目上的正确率有差异。'), 330, 13.5, 20, INK, 'm')
			with s.during(7.0, 8.8, 0.1):
				option(px, py + 156, 0, s.t('True', '对'))
				option(px, py + 202, 1, s.t('False', '错'))
			with s.during(8.8):
				option(px, py + 156, 0, s.t('True', '对'))
				option(px, py + 202, 1, s.t('False', '错'), 'right')
				s.text(px + 18, py + 270, s.t('Correct!', '答对了！'), 13, MATCHA_I, 'm')
				s.frog(px + 150, py + 270, 'excited', 64)
		s.text(px + 18, py + 400, s.t('multiple choice · true/false · cloze · ordering · flashcards', '选择 · 判断 · 填空 · 排序 · 闪卡'), 10.5, FAINT)
	s.cursor([(0, 520, 470), (1.6, 520, 470), (2.8, px + 80, py + 156), (5.0, px + 80, py + 156), (6.4, px + 310, py + 380), (7.4, px + 310, py + 380),
		(8.6, px + 70, py + 221), (10.4, px + 70, py + 221), (11.2, px + 150, py + 28), (13.0, px + 150 - 420, py + 50), (15.6, px - 270, py + 50)],
		clicks=[3.0, 6.8, 8.8, 11.2])
	s.captions([(0, s.t('Turn a passage — or the whole paper — into questions', '把一段话或整篇论文变成练习题')),
		(3.0, s.t('Wrong answers explain themselves and come back once', '答错会讲原因，之后再考一次')),
		(11.2, s.t('Drag the panel anywhere; save the round as a study note', '面板可以随意拖动，做完能存成复习笔记'))])


def reading_mode(s):
	x, y, w, h = s.window([('folder', project(s), False), ('pdf', s.t('Berger 2023', 'Rivera 2024'), True)])
	reader_toolbar(s, x, y, w)
	s.rect(x, y + 35, w, h - 35, 0, WHITE)
	bx, by = x + 150, y + 46
	seg = [s.t('Original', '原文'), s.t('Translation', '译文'), s.t('Side by side', '逐段对照')]
	sx = bx
	for i, label in enumerate(seg):
		width = measure(label, 12) + 22
		with s.during(0, 2.4, 0.1):
			s.rect(sx, by, width, 26, 6, PANEL if i == 0 else WHITE, LINE)
		with s.during(2.4, None, 0.1):
			s.rect(sx, by, width, 26, 6, PANEL if i == 2 else WHITE, LINE)
		s.text(sx + width / 2, by + 17.5, label, 12, INK, anchor='middle')
		sx += width - 1
	seg_end = sx
	sx += 10
	for label in [s.t('Translate', '翻译全文'), s.t('Copy Markdown', '复制 Markdown'), s.t('Save to note', '存入笔记')]:
		sx += s.pill(sx, by, label, h=26, size=12, pad=10) + 7
	s.line(x + 130, by + 36, x + w - 130, by + 36)
	paras = [
		(s.t('Schlaf und entfernte Assoziationen', 'Sleep and remote associations'), s.t('Sleep and remote associations', '睡眠与远距联想'), True),
		(s.t('Es wird angenommen, dass der Schlaf neu gebildete Gedächtnisspuren umorganisiert und so neue Verbindungen ermöglicht.',
			'Sleep is thought to reorganise newly encoded memories and, in doing so, to make new connections possible.'),
		s.t('Sleep is thought to reorganise newly formed memory traces and so to make new connections possible.',
			'一般认为，睡眠会重组新近编码的记忆，从而让新的联结成为可能。'), False),
		(s.t('Wir prüften, ob ein Mittagsschlaf mit REM-Phasen hilft, Assoziationen zu finden, die zuvor übersehen wurden.',
			'We asked whether a nap containing REM sleep helps people find associations they had missed before.'),
		s.t('We tested whether a nap with REM phases helps to find associations that had been missed before.',
			'我们检验了含 REM 的小睡能否帮人找到此前错过的联想。'), False),
		(s.t('Nur die dritte Gruppe verbesserte sich bei den zuvor nicht gelösten Aufgaben.',
			'Only the third group improved on the items it had failed to solve earlier.'),
		s.t('Only the third group improved on the previously unsolved items.', '只有第三组在先前没解出的题目上有进步。'), False),
	]
	yy = y + 108
	starts = [3.0, 4.2, 6.4, 8.6]
	for (source, translated, heading), at in zip(paras, starts):
		size = 17 if heading else 13.5
		yy = s.para(x + 170, yy, source, 600, size, size * 1.55, INK, 'm' if heading else 'r') + 4
		with s.during(at):
			s.rect(x + 170, yy - 13, 2.5, 20 if heading else 40, 1, LINE2)
		s.typed(x + 182, yy + 2, translated, at, at + 1.4, 13, SKY_I, width=590, lh=20)
		yy += (24 if heading else 48) + 8
	for i, (a, b) in enumerate([(2.6, 4.2), (4.2, 6.4), (6.4, 8.6), (8.6, 10.2), (10.2, None)]):
		with s.during(a, b, 0.1):
			label = s.t(f'Translating… {i}/4' if i < 4 else 'Saved as it goes', f'正在翻译… {i}/4' if i < 4 else '翻到哪存到哪')
			s.text(sx + 4, by + 17.5, label, 11.5, FAINT)
	s.cursor([(0, 600, 460), (1.0, 600, 460), (2.2, seg_end - 36, by + 13), (4.0, seg_end - 36, by + 13), (6.0, 800, 470)], clicks=[2.4])
	s.captions([(0, s.t('Reading Mode reflows the PDF into one column', '阅读模式把 PDF 重排成单栏')),
		(2.4, s.t('Each translation appears under its paragraph', '译文逐段出现在原文下面')),
		(10.2, s.t('Close it any time: finished paragraphs are kept', '随时关掉，翻好的段落都在'))])


def figure(s):
	x, y, w, h = s.window([('folder', project(s), False), ('pdf', 'Rivera 2024', True)])
	s.rect(x, y, w, h, 0, '#c9d1dc')
	cx, cy, cw, ch = x + 50, y + 16, w - 100, h - 32
	s.card(cx, cy, cw, ch, 16)
	s.text(cx + 22, cy + 30, s.t('Figure 1', '图 1'), 15, INK, 'm')
	s.text(cx + 22 + (66 if s.lang == 'en' else 38), cy + 30, s.t('Remote associates solved, by what happened in between', '中间经历不同，远距联想解出数量不同'), 12, INK2)
	s.button(cx + cw - 168, cy + 14, s.t('Explain all', '全部讲解'), True, h=24, size=11.5, w=86)
	s.pill(cx + cw - 74, cy + 14, s.t('Close', '关闭'), h=24, size=11.5, w=58)
	ox, oy = cx + 90, cy + 330
	s.line(ox, cy + 70, ox, oy, INK, 1.4)
	s.line(ox, oy, ox + 430, oy, INK, 1.4)
	for i, v in enumerate([0, 2, 4, 6, 8]):
		s.text(ox - 10, oy - i * 56 + 4, str(v), 11, INK2, anchor='end')
		if i:
			s.line(ox, oy - i * 56, ox + 430, oy - i * 56, LINE, 1, '3 4')
	bars = [(s.t('Wake', '清醒'), 86, LINE2), (s.t('Nap, no REM', '小睡（无 REM）'), 128, SKY), (s.t('Nap with REM', '小睡（有 REM）'), 216, TANG)]
	for i, (label, hh, color) in enumerate(bars):
		bx = ox + 46 + i * 130
		s.rect(bx, oy - hh, 72, hh, 4, color)
		s.line(bx + 36, oy - hh - 14, bx + 36, oy - hh + 14, INK, 1.2)
		s.line(bx + 28, oy - hh - 14, bx + 44, oy - hh - 14, INK, 1.2)
		s.text(bx + 36, oy + 20, label, 11.5, INK, anchor='middle')
	s.text(ox, cy + 60, s.t('Items solved on retest', '复测解出的题数'), 11.5, INK2)
	pins = [(ox + 82, oy - 86 - 34), (ox + 82 + 130, oy - 128 - 34), (ox + 82 + 260, oy - 216 - 34)]
	steps = [
		(s.t('The baseline', '基线'), s.t('Staying awake leaves people close to where they started.', '保持清醒的人基本停在原来的水平。'), '"…accuracy after wake remained near the evening level."'),
		(s.t('Sleep without REM', '不含 REM 的睡眠'), s.t('A little better, within the spread of the baseline.', '略好一点，但仍在基线的误差范围内。'), '"…a nap without REM yielded a modest, non-significant gain."'),
		(s.t('The effect', '主要效应'), s.t('The REM group is clearly higher: this is the paper’s claim.', 'REM 组明显更高——这就是全文的结论。'), '"Only the third group improved on triads they had failed."'),
	]
	times = [(1.4, 4.8), (4.8, 8.2), (8.2, None)]
	for i, ((px, py), (title, body, quote), (a, b)) in enumerate(zip(pins, steps, times)):
		with s.during(0.6 + i * 0.25):
			s.circle(px, py, 13, INK)
			s.text(px, py + 4.5, str(i + 1), 12, WHITE, 'm', 'middle')
		with s.during(a, b, 0.25):
			s.circle(px, py, 19, 'none', SKY, 3)
			bx, by = cx + cw - 300, cy + 74
			s.card(bx, by, 278, 244, 14)
			s.circle(bx + 24, by + 28, 11, SKY)
			s.text(bx + 24, by + 32, str(i + 1), 11.5, INK, 'm', 'middle')
			s.text(bx + 44, by + 33, title, 13.5, INK, 'm')
			s.text(bx + 260, by + 33, '‹  ›', 15, INK2, anchor='end')
			end = s.para(bx + 18, by + 66, body, 244, 12.5, 20, INK)
			s.rect(bx + 18, end + 2, 2.5, 66, 1, MATCHA)
			s.para(bx + 28, end + 16, quote, 232, 11.5, 17, INK2)
			s.badge(bx + 18, by + 208, s.t('quote checked against the page', '原文引句已核对'), MATCHA_S, MATCHA_I)
	zx = cx + cw / 2 - 140
	s.card(zx, cy + ch - 46, 270, 32, 16)
	s.text(zx + 20, cy + ch - 25, s.t('−    100%    +    Fit    |    Pins', '−    100%    +    适合    |    标记'), 12, INK)
	s.cursor([(0, 760, 450), (3.8, 760, 450), (4.7, *pins[1]), (7.2, *pins[1]), (8.1, *pins[2]), (11, pins[2][0] + 30, pins[2][1] + 40)], clicks=[4.8, 8.2])
	s.captions([(0, s.t('Right-click a figure: “Walk me through this figure”', '右键图片：“带我读这张图”')),
		(1.4, s.t('Numbered pins explain it step by step', '按编号一步步讲解')), (8.2, s.t('Quoted sentences are checked against the paper', '引用的原句会对照论文核对'))])


def ask_paper(s):
	x, y, w, h = s.window([('folder', project(s), False), ('pdf', 'Rivera 2024', True)])
	reader_toolbar(s, x, y, w)
	s.rect(x, y + 35, 540, h - 35, 0, PANEL)
	top = paper_page(s, x + 24, y + 48, 492, h - 48)
	_body_columns(s, x + 46, top + 8, 232)
	selection(s, x + 46, top + 8 + 10 * 18 - 12, [162, 168, 150], 8.4, 9.2)
	rx, rw = x + 540, w - 540
	s.rect(rx, y + 35, rw, h - 35, 0, PAGE)
	s.line(rx, y + 35, rx, y + h)
	s.icon('chat', rx + 14, y + 46, 14, SKY_I)
	s.text(rx + 36, y + 58, s.t('Ask This Paper', '追问本文'), 13, INK, 'm')
	s.pill(rx + rw - 116, y + 43, s.t('+ New chat', '+ 新对话'), h=22, size=11, w=100)
	question = s.t('What actually changed after the REM nap?', 'REM 小睡之后，到底什么变了？')
	with s.during(0, 3.0, 0.1):
		for i, q in enumerate([s.t('What is the main contribution?', '核心贡献是什么？'), s.t('What method and data does it use?', '用了什么方法和数据？'), s.t('What are the limitations?', '主要局限有哪些？')]):
			s.pill(rx + 16, y + 90 + i * 34, q, h=26, size=11.5)
	with s.during(3.0):
		qw = measure(question, 12) + 24
		s.rect(rx + rw - qw - 14, y + 76, qw, 30, 12, SKY)
		s.text(rx + rw - qw - 2, y + 95.5, question, 12, INK)
	with s.during(3.6):
		s.text(rx + 16, y + 128, s.t('▸ Looked up 2 things', '▸ 查了 2 次'), 11, FAINT)
	end = s.typed(rx + 16, y + 152, s.t('Only items that were failed the first time got easier. Accuracy on new items was the same in every group,',
		'变化只出现在第一次没做出来的题目上。全新题目的正确率各组一样，'), 3.8, 6.0, 12.5, INK, width=rw - 32, lh=21)
	with s.during(6.0):
		chip(s, rx + 16, end - 10, 'Rivera & Okafor 2024, p. 1')
	end2 = s.typed(rx + 16, end + 30, s.t('so the nap did not simply make people more alert.', '所以小睡并不只是让人更清醒了。'), 6.2, 7.2, 12.5, INK, width=rw - 32, lh=21)
	with s.during(7.2):
		chip(s, rx + 16, end2 - 10, s.t('p. 2, Figure 1', '第 2 页，图 1'), MATCHA_I, MATCHA_S)
	with s.during(10.0):
		s.text(rx + 16, y + 334, s.t('Follow-ups', '接着问'), 11, FAINT)
		for i, q in enumerate([s.t('Was total sleep time controlled?', '总睡眠时长控制了吗？'), s.t('How large was the sample?', '样本量有多大？')]):
			s.pill(rx + 16, y + 342 + i * 32, q, h=25, size=11.5)
	s.rect(rx + 12, y + h - 74, rw - 24, 62, 12, WHITE, LINE)
	with s.during(0, 0.8, 0.1):
		s.text(rx + 24, y + h - 50, s.t('Ask about this paper…', '就这篇文献提问…'), 12, FAINT)
	with s.during(0.8, 3.0, 0.1):
		s.typed(rx + 24, y + h - 50, question, 0.8, 2.6, 12, INK)
	s.button(rx + rw - 76, y + h - 42, s.t('Send', '发送'), True, h=24, size=11.5, w=56)
	s.cursor([(0, 500, 460), (2.0, 500, 460), (2.9, rx + rw - 48, y + h - 30), (7.4, rx + rw - 48, y + h - 30), (8.2, rx + 60, end - 1), (10, rx + 70, end + 4)], clicks=[3.0, 8.3])
	s.captions([(0, s.t('Ask about the paper you are reading', '就正在读的这篇提问')), (3.6, s.t('Answers stream in with page citations', '回答带页码引用')),
		(8.3, s.t('Click a citation to see the sentence highlighted', '点引用，原句在左边高亮'))])


def notebook(s):
	x, y, w, h = s.window([('folder', project(s), False), ('book', s.t('AI Notebook', 'AI 笔记本'), True)])
	lw = 220
	s.rect(x, y, lw, h, 0, PANEL)
	s.line(x + lw, y, x + lw, y + h)
	s.text(x + 14, y + 24, s.t('Sources   4/5', '来源   4/5'), 12, INK2, 'm')
	titles = ['Rivera 2024 · Sleep helps…', 'Tanaka 2022 · Reactivation…', 'Moreau 2023 · Dream reports…', 'Lindqvist 2021 · Incubation…', 'Okafor 2020 · A review…']
	for i, title in enumerate(titles):
		yy = y + 36 + i * 36
		s.rect(x + 10, yy, lw - 20, 30, 8, WHITE, LINE)
		s.checkbox(x + 18, yy + 9, i != 4, 12)
		s.text(x + 38, yy + 19.5, title, 11, INK if i != 4 else FAINT)
	s.text(x + 14, y + 240, s.t('Conversations', '对话'), 12, INK2, 'm')
	s.rect(x + 10, y + 250, lw - 20, 28, 8, SKY_S)
	s.text(x + 20, y + 269, s.t('REM and insight', 'REM 与顿悟'), 12, SKY_I)
	s.text(x + 14, y + 308, s.t('Figures', '主图'), 12, INK2, 'm')
	for i in range(4):
		fx, fy = x + 10 + (i % 2) * 102, y + 318 + (i // 2) * 62
		s.rect(fx, fy, 96, 56, 8, WHITE, LINE)
		for j, hh in enumerate([14 + i * 3, 24, 34 - i * 4]):
			s.rect(fx + 18 + j * 22, fy + 48 - hh, 14, hh, 2, [SKY, TANG, MATCHA][j])
	mx, mw = x + lw, w - lw
	s.text(mx + 18, y + 24, project(s), 14, INK, 'm')
	s.text(mx + 18, y + 42, s.t('4 of 5 sources in use', '正在使用 5 篇来源中的 4 篇'), 11.5, INK2)
	s.line(mx, y + 52, x + w, y + 52)
	with s.during(0, 2.8, 0.25):
		s.frog(mx + mw / 2 - 28, y + 78, 'idle', 56)
		s.text(mx + mw / 2, y + 172, s.t('Ask anything', '想问什么都可以'), 15, INK, 'm', 'middle')
		for i, (title, body) in enumerate([(s.t('Read all sources', '通读全部来源'), s.t('Compare papers, find agreement and disagreement', '比较论文，找一致和分歧')),
				(s.t('Search passages', '检索相关段落'), s.t('Find which paper and page says something', '找出哪篇哪页说过某件事')),
				(s.t('Synthesise', '生成综述'), s.t('Write a literature review into a note', '把整个项目写成综述笔记'))]):
			bx = mx + 40 + i * 220
			s.card(bx, y + 196, 204, 88, 12)
			s.text(bx + 14, y + 220, title, 12.5, INK, 'm')
			s.para(bx + 14, y + 240, body, 178, 11.5, 17, INK2)
	with s.during(2.8):
		s.card(mx + 24, y + 66, mw - 48, 308, 14)
		s.text(mx + 44, y + 96, s.t('Literature review — saved as a note', '文献综述 —— 已存为笔记'), 15, INK, 'm')
		blocks = [(3.2, s.t('1. What the studies agree on', '1. 研究的共识'), s.t('Sleep after exposure tends to help restructuring problems more than the same time awake.', '接触问题之后睡一觉，比同样时间保持清醒更有利于问题重构。'), ['Rivera 2024', 'Tanaka 2022']),
			(5.4, s.t('2. Where they disagree', '2. 分歧'), s.t('Whether REM itself is needed, or whether slow-wave reactivation is enough.', '到底需要 REM 本身，还是慢波期的记忆再激活就够了。'), ['Tanaka 2022', 'Moreau 2023']),
			(7.6, s.t('3. What is still missing', '3. 还缺什么'), s.t('Pre-registered replications with objective sleep staging and larger samples.', '带客观睡眠分期、样本更大的预注册重复研究。'), ['Lindqvist 2021'])]
		yy = y + 126
		for at, head, body, cites in blocks:
			with s.during(at):
				s.text(mx + 44, yy, head, 13, INK, 'm')
			end = s.typed(mx + 44, yy + 22, body, at + 0.2, at + 1.8, 12.5, INK2, width=mw - 90, lh=20)
			bx = mx + 44
			with s.during(at + 1.8):
				for cite in cites:
					bx += chip(s, bx, end - 12, cite) + 6
			yy = end + 28
	cy = y + h - 118
	s.rect(mx, cy, mw, 118, 0, PANEL)
	s.line(mx, cy, x + w, cy)
	first = s.t('Read all sources', '通读全部来源')
	fw = measure(first, 11.5) + 22
	s.pill(mx + 16, cy + 10, first, h=24, size=11.5, fill=SKY, stroke=SKY, w=fw)
	s.pill(mx + 20 + fw, cy + 10, s.t('Search passages', '检索相关段落'), h=24, size=11.5)
	s.rect(mx + 16, cy + 42, mw - 100, 38, 10, WHITE, LINE)
	s.text(mx + 28, cy + 66, s.t('Ask about these sources…', '就这些来源提问…'), 12, FAINT)
	s.button(mx + mw - 72, cy + 48, s.t('Send', '发送'), True, h=28, size=12, w=56)
	s.text(mx + 16, cy + 103, s.t('Write up:', '写成：'), 12, INK2)
	s.pill(mx + 82, cy + 87, s.t('Literature review ▾', '文献综述 ▾'), h=24, size=11.5, w=134)
	s.button(mx + 224, cy + 87, s.t('Synthesise', '生成综述'), h=24, size=11.5, w=88)
	s.cursor([(0, 700, 360), (1.4, 700, 360), (2.5, mx + 268, cy + 99), (4.6, mx + 268, cy + 99), (6.0, 840, 420)], clicks=[2.7])
	s.captions([(0, s.t('One notebook per collection; tick the sources to use', '每个分类一个笔记本，勾选要用的来源')),
		(2.8, s.t('One click writes a review, citing as it goes', '一键写综述，边写边标来源')), (9.8, s.t('Research gaps work the same way', '研究空白也是同样一键生成'))])
