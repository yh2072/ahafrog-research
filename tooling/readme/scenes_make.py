"""Writing, drawing, code, planning and settings."""

from common import *  # noqa: F401,F403
from common import measure, wrap


def canvas(s):
	x, y, w, h = s.window([('folder', project(s), False), ('canvas', s.t('Research framework', '研究框架'), True)])
	file_bar(s, x, y, w, s.t('●  Canvas · Research framework', '●  画布 · 研究框架'), [s.t('Shortcuts', '快捷键'), s.t('AI Assistant', 'AI 助手')])
	s.rect(x, y + 35, w, h - 35, 0, WHITE)
	grid = s.uid('dots')
	s.defs.append(f'<pattern id="{grid}" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="{LINE2}"/></pattern>')
	s.rect(x, y + 35, w, h - 35, 0, f'url(#{grid})')
	s.text(x + 40, y + 70, s.t('Template: literature comparison matrix', '模版：文献对比矩阵'), 12, INK2)
	fx, fy = x + 36, y + 82
	s.rect(fx, fy, 380, 230, 10, WHITE, LINE2, dash='6 4')
	cols = [s.t('Paper', '文献'), s.t('Method', '方法'), s.t('Finding', '发现')]
	for i, label in enumerate(cols):
		s.rect(fx + 10 + i * 122, fy + 10, 116, 26, 6, [SKY_S, MATCHA_S, TANG_S][i])
		s.text(fx + 68 + i * 122, fy + 27.5, label, 12, INK, 'm', 'middle')
	rows = [('Rivera 2024', s.t('REM nap', 'REM 小睡'), s.t('Remote ↑', '远距联想 ↑')), ('Tanaka 2022', s.t('Reactivation', '记忆再激活'), s.t('Insight ↑', '顿悟 ↑')),
		('Moreau 2023', s.t('Dream report', '梦境报告'), s.t('Mixed', '结果不一'))]
	for r, row in enumerate(rows):
		for i, cell in enumerate(row):
			cx, cy = fx + 10 + i * 122, fy + 44 + r * 60
			start = 1.2 + r * 0.9
			if i == 0:
				with s.moving([(0, -400, 240 - r * 40), (start, -400, 240 - r * 40), (start + 0.8, 0, 0)]):
					with s.during(start - 0.1):
						s.card(cx, cy, 116, 52, 8, BUTTER_S, BUTTER)
						s.icon('pdf', cx + 8, cy + 8, 13, BUTTER_I)
						s.text(cx + 8, cy + 40, cell, 11.5, INK)
			else:
				with s.during(start + 1.0):
					s.card(cx, cy, 116, 52, 8)
					s.text(cx + 10, cy + 31, cell, 11.5, INK)
	# the mind map the model proposes
	hub = (x + 640, y + 230)
	nodes = [(x + 520, y + 110, s.t('REM sleep', 'REM 睡眠'), LAV_S, LAV), (x + 786, y + 112, s.t('Remote associates', '远距联想'), SKY_S, SKY),
		(x + 522, y + 352, s.t('Memory replay', '记忆重放'), MATCHA_S, MATCHA), (x + 790, y + 350, s.t('Open question: dose?', '待解：剂量效应？'), PINK_S, PINK)]
	for i, (nx, ny, label, fill, color) in enumerate(nodes):
		at = 6.2 + i * 0.35
		with s.during(at, 10.2, 0.2):
			s.line(*hub, nx, ny, LAV_I, 1.4, '5 4')
			s.rect(nx - 70, ny - 18, 140, 36, 12, WHITE, LAV_I, 1.4, '5 4')
			s.text(nx, ny + 4.5, label, 12, LAV_I, anchor='middle')
		with s.during(10.2):
			s.line(*hub, nx, ny, LINE2, 1.6)
			s.card(nx - 70, ny - 18, 140, 36, 12, fill, color)
			s.text(nx, ny + 4.5, label, 12, INK, anchor='middle')
	with s.during(6.0):
		s.card(hub[0] - 66, hub[1] - 22, 132, 44, 22, INK, INK)
		s.text(hub[0], hub[1] + 5, s.t('Sleep → insight', '睡眠 → 顿悟'), 13, WHITE, 'm', 'middle')
	with s.during(4.8, 10.4):
		px = x + w - 236
		s.card(px, y + 262 + 80, 220, 118, 12)
		s.text(px + 14, y + 366, s.t('Canvas AI', '画布 AI'), 12.5, INK, 'm')
		for i, label in enumerate([s.t('Mind map of the papers', '从项目文献生成思维导图'), s.t('Group sticky notes', '便签分组')]):
			s.pill(px + 12, y + 376 + i * 32, label, h=25, size=11.5, fill=SKY_S if i == 0 else WHITE)
	with s.during(8.6, 10.3):
		s.button(hub[0] - 84, hub[1] + 34, s.t('Accept all', '全部接受'), True, h=28, size=12, w=80)
		s.pill(hub[0] + 4, hub[1] + 34, s.t('Reject', '拒绝'), h=28, size=12, w=80)
	tx = x + w / 2 - 170
	s.card(tx, y + h - 50, 340, 38, 14)
	for i, icon in enumerate(['chevron', 'canvas', 'link', 'note', 'pen', 'x', 'image', 'list', 'quote']):
		s.icon(icon, tx + 18 + i * 36, y + h - 39, 15)
	s.cursor([(0, 560, 460), (4.0, 560, 460), (4.9, x + w - 48, y + 58), (5.4, x + w - 150, y + 388), (8.4, x + w - 150, y + 388),
		(9.9, hub[0] - 44, hub[1] + 48), (11.5, hub[0] + 40, hub[1] + 120)], clicks=[5.0, 5.9, 10.1])
	s.captions([(0, s.t('Drag papers onto a research template', '把文献拖进研究模版')), (4.8, s.t('Ask the canvas AI for a mind map', '让画布 AI 画思维导图')),
		(8.6, s.t('Proposals stay dashed until you accept them', '虚线是建议，接受了才算数'))])


def write_doc(s):
	x, y, w, h = s.window([('folder', project(s), False), ('doc', s.t('Draft v1', '论文初稿'), True)])
	file_bar(s, x, y, w, 'draft-v1.docx', [s.t('Review 1', '修订 1'), s.t('AI Assistant', 'AI 助手'), s.t('Open in Word', '用 Word 打开'), s.t('Show in Finder', '在访达中显示')])
	s.rect(x, y + 35, w, 36, 0, WHITE)
	bx = x + 10
	pos = {}
	for key, en, zh in [('write', 'AI Write', 'AI 创作'), ('smart', 'Smart edit ▾', '智能编辑 ▾'), ('cont', 'Continue', '续写'), ('proof', 'Proofread', '校对'),
			('ver', '3 versions', '3 个版本'), ('trans', 'Parallel translate', '平行翻译'), ('sum', 'Summarize', '总结'), ('chat', 'Chat with doc', '与文档对话'),
			('fmt', 'AI formatting', 'AI 排版'), ('cite', 'Cite ▾', '引用 ▾')]:
		label = s.t(en, zh)
		width = measure(label, 11.5) + 16
		if key == 'write':
			s.rect(bx, y + 40, width, 26, 8, SKY)
		s.text(bx + 8, y + 57.5, label, 11.5, INK)
		pos[key] = bx + width / 2
		bx += width + (5 if s.lang == 'en' else 14)
	s.line(x, y + 71, x + w, y + 71)
	s.rect(x, y + 72, w, h - 72, 0, PANEL)
	px, pw = x + 60, 560
	s.rect(px, y + 86, pw, h - 100, 2, WHITE, LINE, filt='sh')
	tx, tw = px + 48, pw - 96
	s.text(tx, y + 126, s.t('1. Introduction', '1. 引言'), 17, INK, 'm')
	intro = s.t('People often solve a problem after sleeping on it. Whether sleep itself reorganises memory, or merely lets the solver rest, remains debated.',
		'人们常常“睡一觉就想通了”。究竟是睡眠本身重组了记忆，还是只让人得到休息，至今仍有争论。')
	with s.during(3.0, 6.4, 0.1):
		s.rect(tx - 8, y + 140, tw + 16, 90, 8, MATCHA_S)
		s.typed(tx, y + 162, intro, 3.0, 5.6, 12.5, MATCHA_I, width=tw, lh=22)
	with s.during(6.4, None, 0.1):
		s.para(tx, y + 162, intro, tw, 12.5, 22, INK)
	claim = s.t('Naps containing REM sleep improve performance on previously failed items', '含 REM 的小睡能提高此前失败题目的表现')
	end = y + 250
	with s.during(7.4):
		s.typed(tx, end, claim, 7.4, 8.6, 12.5, INK, width=tw - 130, lh=22)
	lines = wrap(claim, tw - 130, 12.5)
	last_y = end + (len(lines) - 1) * 22
	last_x = tx + measure(lines[-1], 12.5)
	with s.during(11.2):
		s.text(last_x + 4, last_y, '(Rivera & Okafor, 2024).', 12.5, SKY_I)
		s.text(tx, y + 336, s.t('References', '参考文献'), 14, INK, 'm')
		s.para(tx, y + 360, 'Rivera, A., & Okafor, B. (2024). Sleep helps people find remote associations. Journal of Sleep Cognition, 12(3), 101–115.', tw, 11.5, 18, INK2)
	rx = x + 640
	s.rect(rx, y + 72, w - 640, h - 72, 0, PAGE)
	s.line(rx, y + 72, rx, y + h)
	s.text(rx + 18, y + 100, s.t('Review', '修订'), 13.5, INK, 'm')
	with s.during(0, 3.2, 0.1):
		s.para(rx + 18, y + 130, s.t('AI edits arrive here as proposals. Nothing changes until you accept.', 'AI 的改动先作为修订出现在这里，接受了才写进正文。'), 250, 12, 19, INK2)
	with s.during(3.2, 6.4, 0.2):
		s.card(rx + 14, y + 118, w - 668, 128, 12)
		s.badge(rx + 28, y + 132, s.t('AI Write · Introduction', 'AI 创作 · 引言'), MATCHA_S, MATCHA_I)
		s.para(rx + 28, y + 172, s.t('Insert 1 paragraph, grounded in 4 project papers', '插入 1 段，依据项目里的 4 篇文献'), 240, 12, 18, INK)
		s.button(rx + 28, y + 206, s.t('Accept', '接受'), True, h=26, size=12, w=70)
		s.pill(rx + 106, y + 206, s.t('Reject', '拒绝'), h=26, size=12, w=70)
	with s.during(6.4):
		s.card(rx + 14, y + 118, w - 668, 52, 12, shadow=False)
		s.icon('check', rx + 28, y + 136, 15, MATCHA_I)
		s.text(rx + 50, y + 149, s.t('Accepted', '已接受'), 12, INK2)
	with s.during(1.4, 2.9, 0.15):
		mx = pos['write'] - 20
		s.card(mx, y + 70, 190, 168, 10)
		for i, label in enumerate([s.t('Abstract', '摘要'), s.t('Introduction', '引言'), s.t('Literature review', '文献综述'), s.t('Methods', '研究方法'), s.t('Discussion', '讨论'), s.t('Reviewer response', '审稿意见回复')]):
			if i == 1:
				s.rect(mx + 5, y + 76 + i * 26, 180, 24, 6, SKY_S)
			s.text(mx + 16, y + 92 + i * 26, label, 12, INK)
	with s.during(9.4, 11.1, 0.15):
		mx = min(pos['cite'] - 150, x + w - 220)
		s.card(mx, y + 70, 206, 142, 10)
		for i, label in enumerate([s.t('Insert citation…', '插入引用…'), s.t('Suggest for this claim', '为所选论断推荐文献'), s.t('Insert / update bibliography', '插入 / 更新参考文献'), s.t('Unify citation style', '统一引用格式'), s.t('Citation style   ▸', '引用样式   ▸')]):
			if i == 0:
				s.rect(mx + 5, y + 76, 196, 24, 6, SKY_S)
			s.text(mx + 16, y + 92 + i * 26, label, 12, INK)
	s.cursor([(0, 520, 440), (0.5, 520, 440), (1.2, pos['write'], y + 54), (2.0, pos['write'], y + 54), (2.6, pos['write'] + 30, y + 114),
		(5.4, pos['write'] + 30, y + 114), (6.2, rx + 62, y + 219), (8.6, rx + 62, y + 219), (9.3, pos['cite'], y + 54), (10.2, pos['cite'], y + 54),
		(10.8, min(pos['cite'] - 150, x + w - 220) + 60, y + 90), (12.4, 700, 450)], clicks=[1.3, 2.8, 6.4, 9.4, 11.0])
	s.captions([(0, s.t('Pick a section for AI to draft', '选一个部分让 AI 起草')), (3.0, s.t('It arrives as a tracked change', '以修订形式出现，可接受可拒绝')),
		(9.4, s.t('Cite from your library; the bibliography follows', '从文库插引用，参考文献表自动生成'))])


def slides(s):
	x, y, w, h = s.window([('folder', project(s), False), ('image', s.t('Group meeting', '组会汇报'), True)])
	file_bar(s, x, y, w, 'group-meeting.pptx', [s.t('AI Assistant', 'AI 助手'), s.t('Present', '放映幻灯片'), s.t('Export PDF', '导出 PDF'), s.t('Open in PowerPoint', '用 PowerPoint 打开')])
	s.rect(x, y + 35, w, 36, 0, WHITE)
	bx = x + 10
	pos = {}
	for key, en, zh in [('outline', 'Outline → slides', '生成大纲→幻灯片'), ('polish', 'Polish', '润色'), ('short', 'Shorten', '精简'), ('notes', 'Speaker notes', '演讲者备注'),
			('group', 'Group meeting from papers', '从论文生成组会汇报'), ('style', 'Unify style', '统一风格')]:
		label = s.t(en, zh)
		width = measure(label, 12) + 20
		if key == 'group':
			s.rect(bx, y + 40, width, 26, 8, SKY)
		s.text(bx + 10, y + 57.5, label, 12, INK)
		pos[key] = bx + width / 2
		bx += width + 8
	s.line(x, y + 71, x + w, y + 71)
	s.rect(x, y + 72, w, h - 72, 0, PANEL)
	titles = [s.t('Sleep and insight', '睡眠与顿悟'), s.t('The question', '研究问题'), s.t('Rivera 2024: design', 'Rivera 2024：设计'), s.t('Main result', '主要结果'), s.t('Open questions', '待解问题')]

	def slide(sx, sy, sw, i, big=False):
		sh = sw * 9 / 16
		s.rect(sx, sy, sw, sh, 4 if not big else 8, WHITE, LINE2, filt='sh' if big else None)
		k = sw / 520
		s.rect(sx, sy, 7 * k, sh, 0, [SKY, TANG, MATCHA, TANG, LAV][i])
		s.text(sx + 34 * k, sy + 54 * k, titles[i], round(26 * k, 1), INK, 'm')
		if i == 3:
			for j, (hh, color) in enumerate([(60, LINE2), (92, SKY), (160, TANG)]):
				s.rect(sx + (60 + j * 72) * k, sy + sh - (34 + hh) * k, 44 * k, hh * k, 2, color)
			s.text(sx + 300 * k, sy + 120 * k, s.t('Only the REM nap', '只有 REM 小睡'), round(15 * k, 1), INK)
			s.text(sx + 300 * k, sy + 146 * k, s.t('helped on failed items', '帮到了做错的题'), round(15 * k, 1), INK)
			s.text(sx + 34 * k, sy + sh - 12 * k, 'Rivera & Okafor (2024), Fig. 1', round(11 * k, 1), FAINT)
		else:
			for j, length in enumerate([300, 360, 250]):
				s.rect(sx + 34 * k, sy + (96 + j * 34) * k, length * k, 10 * k, 4 * k, PANEL if not big else LINE)

	for i in range(5):
		at = 2.2 + i * 0.7
		with s.during(at):
			s.text(x + 14, y + 100 + i * 82, str(i + 1), 11, INK2)
			slide(x + 28, y + 82 + i * 82, 128, i)
	with s.during(0, 2.2, 0.2):
		s.frog(x + 390, y + 190, 'idle', 60)
		s.text(x + 420, y + 296, s.t('An empty deck', '一份空白演示文稿'), 13, INK2, anchor='middle')
	with s.during(2.4, 7.0, 0.2):
		slide(x + 182, y + 100, 500, 0, True)
	with s.during(7.0):
		slide(x + 182, y + 100, 500, 3, True)
		s.rect(x + 28, y + 82 + 246, 128, 72, 4, 'none', SKY, 2.5)
		s.rect(x + 182, y + 396, 500, 52, 8, WHITE, LINE)
		s.text(x + 196, y + 416, s.t('Speaker notes', '演讲者备注'), 11, FAINT)
		s.typed(x + 196, y + 436, s.t('Stress that new items did not improve: this is not just alertness.', '强调新题目没有进步：这不只是更清醒。'), 7.4, 9.4, 12, INK)
	rx = x + 704
	s.rect(rx, y + 72, w - 704, h - 72, 0, PAGE)
	s.line(rx, y + 72, rx, y + h)
	s.text(rx + 16, y + 100, s.t('AI proposals', 'AI 提案'), 13.5, INK, 'm')
	with s.during(6.0):
		s.card(rx + 12, y + 116, w - 728, 112, 12)
		s.text(rx + 26, y + 142, s.t('5 slides from 4 papers', '依据 4 篇文献生成 5 页'), 12, INK, 'm')
		s.badge(rx + 26, y + 152, s.t('main figures included', '含论文主图'), MATCHA_S, MATCHA_I)
		s.button(rx + 26, y + 182, s.t('Accept', '接受'), True, h=26, size=12, w=70)
		s.pill(rx + 104, y + 182, s.t('Reject', '拒绝'), h=26, size=12, w=70)
	with s.during(9.6):
		s.card(rx + 12, y + 242, w - 728, 96, 12, BUTTER_S, BUTTER)
		s.text(rx + 26, y + 266, s.t('Check before presenting', '放映前核对'), 12, BUTTER_I, 'm')
		s.para(rx + 26, y + 288, s.t('Slide 4: “27%” is not in the cited paper.', '第 4 页：“27%”在所引论文里找不到。'), w - 756, 11.5, 17, BUTTER_I)
	s.cursor([(0, 520, 440), (0.6, 520, 440), (1.7, pos['group'], y + 54), (5.2, pos['group'], y + 54), (6.8, x + 92, y + 82 + 282), (9, 600, 470)], clicks=[2.0, 7.0])
	s.captions([(0, s.t('Turn a project’s papers into a deck', '把项目里的论文变成组会幻灯片')), (6.0, s.t('Slides arrive as proposals, with figures', '以提案形式生成，主图一并带上')),
		(9.6, s.t('Unsupported numbers are flagged', '对不上原文的数字会标出来'))])


def latex_templates(s):
	x, y, w, h = s.window([('folder', project(s), False), ('doc', s.t('New paper', '新建论文'), True)])
	s.rect(x, y, w, h, 0, PAGE)
	s.text(x + 28, y + 40, s.t('New paper', '新建论文'), 21, INK, 'm')
	s.text(x + 28, y + 62, s.t('25 LaTeX and 12 Word templates from the publishers', '25 个 LaTeX 模版和 12 个 Word 模版'), 12, INK2)
	s.rect(x + 326, y + 22, 176, 30, 9, PANEL, LINE)
	s.text(x + 338, y + 42, s.t('Untitled paper', '未命名论文'), 12, INK)
	s.pill(x + 510, y + 23, s.t('Upload a zip or files…', '上传 zip 或文件…'), h=28, size=11.5, w=150)
	s.pill(x + 668, y + 23, s.t('Use my own style file…', '用我自己的 style 文件…'), h=28, size=11.5, w=148)
	s.button(x + 824, y + 23, s.t('Create', '创建'), True, h=28, size=12, w=96)
	cards = [('NEURIPS', 'NeurIPS', 'neurips.cc'), ('ICML', 'ICML', 'icml.cc'), ('ICLR', 'ICLR', 'github.com/ICLR'), ('*ACL', 'ACL · EMNLP', 'github.com/acl-org'),
		('IEEE', 'IEEEtran', None), ('ACM', 'acmart', None), ('SPRINGER', 'LNCS', None), (s.t('CHINESE', '中文'), 'ctexbook', None)]
	for i, (publisher, name, source) in enumerate(cards):
		cx, cy = x + 28 + (i % 4) * 226, y + 82 + (i // 4) * 196
		s.card(cx, cy, 212, 182, 12)
		with s.during(2.4) if i == 0 else s.during(0):
			if i == 0:
				s.rect(cx, cy, 212, 182, 12, 'none', SKY, 2.5)
		s.rect(cx + 1, cy + 1, 210, 112, 11, PANEL)
		s.rect(cx + 62, cy + 12, 88, 101, 2, WHITE, LINE)
		s.rect(cx + 76, cy + 22, 60, 5, 2, INK2)
		columns = 2 if i % 3 else 1
		for col in range(columns):
			for row in range(7):
				s.rect(cx + 70 + col * 38, cy + 38 + row * 6, 72 if columns == 1 else 34, 2.5, 1, LINE2)
		for j, hh in enumerate([14, 22, 28, 18]):
			s.rect(cx + 80 + j * 14, cy + 108 - hh, 9, hh, 1, [SKY, PINK, MATCHA, TANG][j])
		s.text(cx + 12, cy + 132, publisher, 10.5, SKY_I, 'm')
		s.text(cx + 12, cy + 151, name, 13, INK, 'm')
		s.badge(cx + 12, cy + 158, 'pdflatex' if i != 7 else 'xelatex', PANEL, INK2)
		if source:
			s.badge(cx + 80, cy + 158, '↓ ' + source, WHITE, INK2, 10)
	with s.during(4.6, 7.4):
		s.card(x + 300, y + 190, 344, 92, 16)
		s.frog(x + 316, y + 200, 'walk_right', 56)
		s.text(x + 384, y + 230, s.t('Fetching the venue’s style files…', '正在从会议官网取 style 文件…'), 12.5, INK, 'm')
		s.grow(x + 384, y + 244, 8, 240, 4.8, 7.2, SKY, 4)
	with s.during(7.4):
		s.card(x + 250, y + 160, 444, 170, 16)
		s.text(x + 274, y + 192, s.t('Paper folder ready, preamble already points at it', '论文文件夹建好，导言区已指向它'), 13, INK, 'm')
		for i, (name, note) in enumerate([('main.tex', '\\usepackage{neurips_…}'), ('neurips_….sty', s.t('downloaded from the venue', '从会议官网下载')), ('refs.bib', s.t('generated from the project', '按项目文献生成'))]):
			with s.during(7.6 + i * 0.4):
				s.icon('doc', x + 274, y + 208 + i * 34, 14, SKY_I)
				s.text(x + 296, y + 220 + i * 34, name, 12, INK, mono=True)
				s.text(x + 430, y + 220 + i * 34, note, 11.5, INK2)
	s.cursor([(0, 600, 460), (1.0, 600, 460), (2.2, x + 134, y + 170), (3.2, x + 134, y + 170), (4.2, x + 872, y + 37), (6, x + 880, y + 60)], clicks=[2.4, 4.5])
	s.captions([(0, s.t('Start from the venue you are submitting to', '按要投的会议挑模版')), (4.6, s.t('Its style files are fetched on your say-so', '你点了才下载官方 style 文件')),
		(7.4, s.t('References come from your project', '参考文献来自你的项目'))])


def latex(s):
	x, y, w, h = s.window([('folder', project(s), False), ('doc', s.t('Conference paper', '会议论文'), True)])
	s.rect(x, y, w, 38, 0, PAGE)
	s.line(x, y + 38, x + w, y + 38)
	s.button(x + 10, y + 7, s.t('▶ Compile', '▶ 编译'), True, h=25, size=12, w=86)
	bx = x + 108
	for label in [s.t('Auto', '自动'), s.t('Auto-fix', '自动修复')]:
		s.checkbox(bx, y + 13, True, 12)
		s.text(bx + 17, y + 23.5, label, 11.5, INK)
		bx += measure(label, 11.5) + 34
	s.pill(bx, y + 8, 'pdflatex ▾', h=23, size=11.5)
	bx += 96
	for label in [s.t('❝ Cite', '❝ 插入引用'), s.t('↻ References', '↻ 参考文献'), '✦ AI ▾']:
		bx += s.pill(bx, y + 8, label, h=23, size=11.5) + 8
	files_w, editor_x, preview_x = 132, x + 132, x + 552
	s.rect(x, y + 39, files_w, h - 39, 0, PANEL)
	s.text(x + 12, y + 60, s.t('FILES', '文件'), 11, INK2, 'm')
	s.text(x + files_w - 12, y + 61, '＋ 🖼 📐', 11, INK2, anchor='end')
	for i, (icon, name) in enumerate([('folder', 'figures/'), ('doc', 'main.tex'), ('book', 'refs.bib'), ('doc', 'neurips.sty')]):
		if name == 'main.tex':
			s.rect(x + 4, y + 70 + i * 26, files_w - 8, 24, 6, SKY_S)
		s.icon(icon, x + 14, y + 75 + i * 26, 13)
		s.text(x + 34, y + 86 + i * 26, name, 11.5, INK)
	s.rect(editor_x, y + 39, 420, h - 39, 0, WHITE)
	code = [('\\documentclass{article}', LAV_I), ('\\usepackage{neurips}', LAV_I), ('\\begin{document}', LAV_I), ('\\title{Sleep and Insight}', PINK_I), ('\\maketitle', PINK_I),
		('\\section{Results}', PINK_I)]
	for i, (line, color) in enumerate(code):
		s.text(editor_x + 14, y + 64 + i * 22, str(i + 1), 10.5, FAINT, anchor='middle', mono=True)
		s.text(editor_x + 32, y + 64 + i * 22, line, 11.5, color, mono=True)
	ey = y + 64 + 6 * 22
	s.text(editor_x + 14, ey, '7', 10.5, FAINT, anchor='middle', mono=True)
	with s.during(0, 8.4, 0.1):
		s.typed(editor_x + 32, ey, 'Only REM naps helped \\citep{rivera2024.', 0.6, 2.6, 11.5, INK, mono=True)
	with s.during(8.4):
		s.rect(editor_x + 28, ey - 14, 330, 20, 4, MATCHA_S)
		s.text(editor_x + 32, ey, 'Only REM naps helped \\citep{rivera2024}.', 11.5, INK, mono=True)
	s.text(editor_x + 14, ey + 22, '8', 10.5, FAINT, anchor='middle', mono=True)
	s.text(editor_x + 32, ey + 22, '\\end{document}', 11.5, LAV_I, mono=True)
	s.line(preview_x, y + 39, preview_x, y + h)
	s.rect(preview_x + 1, y + 39, x + w - preview_x - 1, h - 39, 0, PAGE)

	def tabs(active):
		tx = preview_x + 16
		for i, label in enumerate([s.t('Preview', '预览'), s.t('Issues', '问题'), s.t('AI suggestions', 'AI 建议')]):
			s.text(tx, y + 62, label, 12, INK, 'm' if i == active else 'r')
			if i == active:
				s.line(tx, y + 70, tx + measure(label, 12, 'm'), y + 70, SKY, 2.5)
			tx += measure(label, 12, 'm') + 20

	with s.during(0, 3.6, 0.1):
		tabs(0)
		s.text(preview_x + 190, y + 240, s.t('Compile to see the PDF', '编译后在这里看 PDF'), 12.5, FAINT, anchor='middle')
	with s.during(3.6, 6.6, 0.15):
		tabs(1)
		s.card(preview_x + 14, y + 84, 356, 132, 12, PINK_S, PINK)
		s.text(preview_x + 30, y + 110, s.t('Error · main.tex line 7', '错误 · main.tex 第 7 行'), 12, PINK_I, 'm')
		s.text(preview_x + 30, y + 132, 'Missing } inserted.', 11.5, INK, mono=True)
		s.para(preview_x + 30, y + 156, s.t('A brace was opened and never closed.', '有一个左花括号没有闭合。'), 320, 11.5, 17, INK2)
		s.button(preview_x + 30, y + 176, s.t('✦ Fix with AI', '✦ 用 AI 修复'), True, h=27, size=12, w=116)
	with s.during(6.6, 9.8, 0.15):
		tabs(2)
		s.card(preview_x + 14, y + 84, 356, 150, 12)
		s.rect(preview_x + 26, y + 100, 332, 28, 6, PINK_S)
		s.text(preview_x + 34, y + 118, '- \\citep{rivera2024.', 11.5, PINK_I, mono=True)
		s.rect(preview_x + 26, y + 132, 332, 28, 6, MATCHA_S)
		s.text(preview_x + 34, y + 150, '+ \\citep{rivera2024}.', 11.5, MATCHA_I, mono=True)
		s.button(preview_x + 26, y + 184, s.t('✓ Accept', '✓ 接受'), True, h=27, size=12, w=90)
		s.pill(preview_x + 124, y + 184, s.t('✕ Reject', '✕ 拒绝'), h=27, size=12, w=90)
	with s.during(9.8):
		tabs(0)
		s.rect(preview_x + 36, y + 84, 312, h - 98, 2, WHITE, LINE, filt='sh')
		s.text(preview_x + 192, y + 120, 'Sleep and Insight', 17, INK, 'm', 'middle')
		s.text(preview_x + 58, y + 156, '1   Results', 13, INK, 'm')
		s.text(preview_x + 58, y + 180, 'Only REM naps helped (Rivera, 2024).', 11, INK)
		for i in range(7):
			s.rect(preview_x + 58, y + 196 + i * 13, 268 if i % 3 != 2 else 190, 4, 2, LINE)
		s.text(preview_x + 58, y + 312, 'References', 12.5, INK, 'm')
		s.para(preview_x + 58, y + 332, 'A. Rivera and B. Okafor. Sleep helps people find remote associations, 2024.', 268, 10.5, 15, INK2)
		s.text(preview_x + 58, y + h - 26, s.t('Double-click the PDF to jump to the source', '双击 PDF 跳到对应源码'), 10, FAINT)
	s.cursor([(0, 500, 440), (2.7, 500, 440), (3.2, x + 52, y + 20), (4.8, x + 52, y + 20), (5.8, preview_x + 88, y + 190), (7.4, preview_x + 88, y + 190),
		(8.2, preview_x + 70, y + 198), (9.4, preview_x + 70, y + 198), (11.6, preview_x + 180, y + 182)], clicks=[3.4, 6.4, 8.4, 11.9])
	s.captions([(0, s.t('Write LaTeX with your project’s references', '用项目里的参考文献写 LaTeX')), (3.6, s.t('Errors come with a plain explanation', '报错用人话解释')),
		(6.6, s.t('AI proposes the fix; you decide', 'AI 给出修改，你决定')), (9.8, s.t('Preview and jump both ways', 'PDF 预览，源码双向跳转'))])


def draw(s):
	x, y, w, h = s.window([('folder', project(s), False), ('pen', s.t('Figure 1', '图 1'), True)])
	file_bar(s, x, y, w, 'figure-1.svg', [s.t('Export .pdf', '导出 .pdf'), s.t('Export .png', '导出 .png'), s.t('Export .svg', '导出 .svg'), s.t('AI Assistant', 'AI 助手')])
	s.rect(x, y + 35, 196, h - 35, 0, PAGE)
	s.line(x + 196, y + 35, x + 196, y + h)
	s.pill(x + 12, y + 44, s.t('Templates', '模版'), h=26, size=12, fill=SKY_S, w=84)
	s.text(x + 128, y + 61.5, s.t('Assets', '素材'), 12, INK2)
	names = [s.t('Graphical abstract', '图形摘要'), s.t('Multi-panel figure', '多面板图'), s.t('Experiment design', '实验设计'), s.t('Bar chart', '显著性柱状图'), s.t('Mechanism', '机制通路'), 'PRISMA']
	for i, name in enumerate(names):
		cx, cy = x + 12 + (i % 2) * 90, y + 82 + (i // 2) * 128
		s.card(cx, cy, 82, 118, 10)
		s.rect(cx + 6, cy + 6, 70, 70, 6, WHITE, LINE)
		if i in (3, 1):
			for j, hh in enumerate([22, 36, 28, 46]):
				s.rect(cx + 14 + j * 15, cy + 68 - hh, 10, hh, 1, [SKY, MATCHA, TANG, LAV][j])
		else:
			for j in range(3):
				s.circle(cx + 18 + j * 23, cy + 42, 8, [SKY, MATCHA, TANG][j])
				if j:
					s.line(cx + 27 + (j - 1) * 23, cy + 42, cx + 9 + j * 23, cy + 42, INK2)
		s.para(cx + 6, cy + 92, name, 72, 10, 13, INK)
	cx = x + 208
	s.rect(cx, y + 44, 36, h - 52, 8, WHITE, LINE)
	for i, icon in enumerate(['chevron', 'search', 'pen', 'canvas', 'note', 'image', 'quote', 'link']):
		s.icon(icon, cx + 11, y + 56 + i * 34, 14)
	s.rect(x + 254, y + 44, 442, h - 56, 2, WHITE, LINE2)
	steps = [(s.t('Learn', '学习'), s.t('word triads', '词语联想题'), SKY_S, SKY), (s.t('Nap', '小睡'), s.t('with REM', '含 REM'), MATCHA_S, MATCHA), (s.t('Retest', '复测'), s.t('failed items ↑', '错题解出 ↑'), TANG_S, TANG)]
	for i, (title, sub, fill, color) in enumerate(steps):
		with s.during(2.0 + i * 0.35):
			nx = x + 320 + i * 156
			s.circle(nx, y + 170, 46, fill, color, 2)
			s.text(nx, y + 168, title, 13.5, INK, 'm', 'middle')
			s.text(nx, y + 187, sub, 10.5, INK2, anchor='middle')
			if i:
				s.path(f'M{nx - 108} {y + 170}h52M{nx - 64} {y + 163}l9 7l-9 7', stroke=INK2, sw=2)
	with s.during(2.0):
		s.text(x + 475, y + 86, s.t('How a nap changes what you can solve', '小睡如何改变能解出的题'), 15, INK, 'm', 'middle')
	with s.during(7.6, 10.6, 0.2):
		s.rect(x + 300, y + 250, 350, 150, 10, 'none', LAV_I, 1.6, '6 4')
		for i, hh in enumerate([34, 56, 104]):
			s.rect(x + 340 + i * 100, y + 380 - hh, 52, hh, 3, 'none', LAV_I, 1.6, '5 3')
		s.badge(x + 310, y + 258, s.t('AI draft — not yet added', 'AI 草稿 —— 尚未加入'), LAV_S, LAV_I)
	with s.during(10.6):
		for i, (hh, color, label) in enumerate([(34, LINE2, s.t('Wake', '清醒')), (56, SKY, s.t('Nap', '小睡')), (104, TANG, 'REM')]):
			s.rect(x + 340 + i * 100, y + 380 - hh, 52, hh, 3, color)
			s.text(x + 366 + i * 100, y + 396, label, 11, INK, anchor='middle')
		s.line(x + 320, y + 380, x + 640, y + 380, INK, 1.2)
	rx = x + 708
	s.rect(rx, y + 35, w - 708, h - 35, 0, PAGE)
	s.line(rx, y + 35, rx, y + h)
	s.text(rx + 16, y + 64, s.t('AI drawing', 'AI 绘图'), 13.5, INK, 'm')
	s.rect(rx + 12, y + 78, w - 732, 74, 10, WHITE, LINE)
	s.typed(rx + 22, y + 100, s.t('Add a bar chart comparing the three conditions under the flow', '在流程图下面加一张三种条件对比的柱状图'), 4.4, 6.6, 12, INK, width=w - 752, lh=19)
	s.button(rx + 12, y + 162, s.t('Describe a figure', '描述生成图'), True, h=27, size=12, w=128)
	s.pill(rx + 12, y + 196, s.t('Improve selection', '改进所选'), h=26, size=11.5, w=128)
	s.pill(rx + 12, y + 228, s.t('Caption', '图注'), h=26, size=11.5, w=128)
	with s.during(9.2, 10.6):
		s.button(rx + 12, y + 270, s.t('Accept', '接受'), True, h=27, size=12, w=80)
	s.cursor([(0, 520, 450), (0.6, 520, 450), (1.5, x + 52, y + 130), (3.4, x + 52, y + 130), (4.2, rx + 60, y + 110), (6.4, rx + 60, y + 110),
		(7.1, rx + 76, y + 176), (9.2, rx + 76, y + 176), (10.2, rx + 52, y + 284), (12, 600, 470)], clicks=[1.8, 4.3, 7.3, 10.4])
	s.captions([(0, s.t('25 templates for figures and posters', '25 个论文图和海报模版')), (4.4, s.t('Describe what to add', '用一句话说要加什么')),
		(10.6, s.t('Accept it, then export PDF, PNG or SVG', '接受后导出 PDF / PNG / SVG'))])


def coding(s):
	x, y, w, h = s.window([('folder', project(s), False), ('code', s.t('Coding', '代码工作区'), True)])
	s.rect(x, y, 170, h, 0, PANEL)
	s.line(x + 170, y, x + 170, y + h)
	s.text(x + 14, y + 24, 'EXPLORER', 10.5, INK2, 'm')
	files = [(0, 'folder', 'code'), (1, 'code', 'analysis.py'), (1, 'image', 'plot.png'), (0, 'folder', 'data'), (1, 'list', 'results.csv'), (0, 'folder', '.ahafrog'),
		(1, 'folder', 'papers'), (2, 'doc', 'Rivera2024.txt'), (0, 'doc', 'AGENTS.md'), (0, 'gear', '.mcp.json')]
	for i, (depth, icon, name) in enumerate(files):
		with s.during(8.4) if name == 'plot.png' else s.during(0):
			yy = y + 40 + i * 24
			if name == 'analysis.py':
				s.rect(x + 4, yy - 2, 162, 22, 5, SKY_S)
			s.icon(icon, x + 12 + depth * 14, yy + 3, 13)
			s.text(x + 30 + depth * 14, yy + 14, name, 11, INK)
	ex, ew = x + 170, 428
	s.rect(ex, y, ew, h, 0, WHITE)
	s.rect(ex, y, ew, 28, 0, PAGE)
	s.text(ex + 14, y + 18.5, 'analysis.py', 11.5, INK)
	old = ['import pandas as pd', '', 'df = pd.read_csv("../data/results.csv")', 'print(df.head())']
	for i, line in enumerate(old):
		s.text(ex + 14, y + 52 + i * 20, str(i + 1), 10, FAINT, mono=True)
		s.text(ex + 34, y + 52 + i * 20, line, 11, INK, mono=True)
	new = ['import matplotlib.pyplot as plt', 'by = df.groupby("condition").solved.mean()', 'by.loc[["wake", "nap", "rem"]].plot.bar()', 'plt.ylabel("items solved")', 'plt.savefig("plot.png")']
	for i, line in enumerate(new):
		yy = y + 52 + (i + 4) * 20
		with s.during(5.0 + i * 0.3):
			s.rect(ex + 28, yy - 14, ew - 40, 19, 3, MATCHA_S)
			s.text(ex + 14, yy, str(i + 5), 10, FAINT, mono=True)
		s.typed(ex + 34, yy, line, 5.0 + i * 0.3, 5.3 + i * 0.3, 11, MATCHA_I, mono=True)
	ty = y + h - 150
	s.rect(ex, ty, ew, 150, 0, '#171c26')
	s.text(ex + 14, ty + 20, 'TERMINAL', 10, '#9aa5b8', 'm')
	s.typed(ex + 14, ty + 44, '$ python code/analysis.py', 7.0, 7.8, 11, '#e6ebf4', mono=True)
	with s.during(8.0):
		for i, line in enumerate(['  condition  solved', '  wake         2.1', '  nap          2.8', '  rem          4.9']):
			s.text(ex + 14, ty + 66 + i * 18, line, 11, '#9fdc8c', mono=True)
	with s.during(9.0):
		s.card(ex + 208, ty + 16, 204, 122, 10)
		for i, (hh, color, label) in enumerate([(30, LINE2, 'wake'), (46, SKY, 'nap'), (80, TANG, 'rem')]):
			s.rect(ex + 232 + i * 58, ty + 120 - hh, 34, hh, 2, color)
			s.text(ex + 249 + i * 58, ty + 134, label, 10, INK2, anchor='middle')
		s.text(ex + 220, ty + 34, 'plot.png', 10.5, FAINT, mono=True)
	cx, cw = ex + ew, w - 170 - 428
	s.rect(cx, y, cw, h, 0, PAGE)
	s.line(cx, y, cx, y + h)
	s.text(cx + 14, y + 24, 'Claude Code', 12.5, INK, 'm')
	chip(s, cx + 100, y + 11, s.t('in the app', '在应用内'))
	ask = s.t('Plot solved items per condition, labelled like Figure 1 of Rivera 2024.', '按条件画出解题数，标签照 Rivera 2024 的图 1。')
	with s.during(1.6):
		s.rect(cx + 12, y + 40, cw - 24, 62, 12, SKY)
		s.para(cx + 24, y + 62, ask, cw - 48, 12, 18, INK)
	with s.during(2.6):
		s.rect(cx + 12, y + 116, cw - 24, 52, 8, WHITE, LINE)
		s.text(cx + 24, y + 136, 'ahafrog-library · get_fulltext', 10.5, SKY_I, mono=True)
		s.text(cx + 24, y + 156, s.t('Read Rivera 2024 and its Figure 1', '读了 Rivera 2024 和它的图 1'), 11.5, INK2)
	s.typed(cx + 14, y + 194, s.t('The paper orders conditions wake, nap, REM. I added a grouped mean and a bar plot.', '论文里的顺序是清醒、小睡、REM。我加了分组均值和柱状图。'), 3.2, 5.0, 12, INK, width=cw - 28, lh=19)
	with s.during(6.4):
		s.text(cx + 14, y + 262, s.t('Edited analysis.py  +5', '修改 analysis.py  +5'), 11.5, MATCHA_I)
		s.text(cx + 14, y + 286, s.t('Run the script?', '运行脚本？'), 12, INK)
		s.button(cx + 14, y + 296, s.t('Allow', '允许'), True, h=26, size=12, w=70)
	s.rect(cx + 12, y + h - 52, cw - 24, 40, 10, WHITE, LINE)
	s.text(cx + 24, y + h - 27, s.t('Drag files or papers in…', '把文件或文献拖进来…'), 11.5, FAINT)
	s.cursor([(0, 700, 480), (5.8, 700, 480), (6.8, cx + 50, y + 309), (9.0, cx + 60, y + 340)], clicks=[7.0])
	s.captions([(0, s.t('A code workspace on the project folder', '直接在项目文件夹上写代码')), (2.6, s.t('The agent reads your library through a read-only bridge', '代理通过只读接口读你的文库')),
		(6.4, s.t('Commands ask before running', '运行命令前先征得同意'))])


def planner(s):
	x, y, w, h = s.window([('folder', s.t('My Library', '我的文库'), False), ('home', s.t('Projects', '项目主页'), True)])
	sidebar_projects(s, x, y, h)
	mx, mw = x + 220, w - 244
	project_header(s, mx, y + 4, mw, 3, 'plan')
	s.card(mx, y + 108, mw, 56, 12)
	s.text(mx + 16, y + 132, s.t('Milestones', '里程碑'), 12.5, INK, 'm')
	items = [(s.t('IRB approval', '伦理审批'), True), (s.t('Pilot study', '预实验'), True), (s.t('Main experiment', '正式实验'), False), (s.t('Submit', '投稿'), False)]
	bx = mx + 110
	for i, (label, done) in enumerate(items):
		if i == 2:
			with s.during(0, 7.0, 0.1):
				s.checkbox(bx, y + 130, False)
			with s.during(7.0):
				s.checkbox(bx, y + 130, True)
		else:
			s.checkbox(bx, y + 130, done)
		s.text(bx + 19, y + 141, label, 12, INK)
		bx += measure(label, 12) + 48
	cw = (mw - 24) / 3
	for i, (title, color) in enumerate([(s.t('To do', '待办'), TANG), (s.t('Doing', '进行中'), SKY), (s.t('Done', '已完成'), MATCHA)]):
		cx = mx + i * (cw + 12)
		s.rect(cx, y + 178, cw, h - 190, 12, PANEL)
		s.circle(cx + 18, y + 199, 5, color)
		s.text(cx + 30, y + 203.5, title, 12.5, INK, 'm')
		s.text(cx + 14, y + h - 24, s.t('+ Add a task', '+ 添加任务，回车确认'), 11.5, FAINT)

	def task(cx, cy, label, tag):
		s.card(cx, cy, cw - 20, 54, 10)
		s.text(cx + 12, cy + 22, label, 12, INK)
		s.badge(cx + 12, cy + 30, tag)

	t0, t1, t2 = mx + 10, mx + cw + 22, mx + 2 * cw + 34
	task(t0, y + 276, s.t('Write the pre-registration', '写预注册'), s.t('writing', '写作'))
	task(t0, y + 338, s.t('Power analysis', '功效分析'), s.t('stats', '统计'))
	task(t2, y + 216, s.t('Collect 20 papers', '收齐 20 篇文献'), s.t('reading', '阅读'))
	with s.moving([(0, 0, 0), (1.6, 0, 0), (3.2, t1 - t0, 0), (4.8, t1 - t0, 0), (6.4, t2 - t0, 62), (14, t2 - t0, 62)]):
		task(t0, y + 216, s.t('Screen stimuli', '筛选刺激材料'), s.t('experiment', '实验'))
	with s.during(7.2):
		toast(s, x + w - 24, y + h - 70, s.t('Milestone reached: Main experiment', '里程碑达成：正式实验'), 'excited')
	s.cursor([(0, 600, 470), (0.8, 600, 470), (1.6, t0 + 90, y + 244), (3.2, t1 + 90, y + 244), (4.8, t1 + 90, y + 244), (6.4, t2 + 90, y + 306), (7.0, bx - 190, y + 137), (9, 700, 400)],
		clicks=[6.9])
	s.captions([(0, s.t('Each project has milestones and a task board', '每个项目都有里程碑和任务看板')), (3.2, s.t('Drag tasks as the work moves', '进度走到哪就拖到哪')),
		(7.0, s.t('The frog celebrates with you', '小青蛙陪你庆祝'))])


def paper_agents(s):
	x, y, w, h = s.window([('folder', project(s), False), ('bot', s.t('Paper agents', '论文智能体'), True)])
	s.rect(x, y, w, h, 0, PAGE)
	s.text(x + 28, y + 38, s.t('Paper agent  ·  Rivera 2024', '论文智能体  ·  Rivera 2024'), 17, INK, 'm')
	s.text(x + 28, y + 58, s.t('Turn a paper into something that runs, and check it against its own numbers', '把一篇论文变成能运行的东西，再用它自己的数字核对'), 12, INK2)
	steps = [(s.t('Code and data links', '代码与数据链接'), 'github.com/…/rem-insight  ·  OSF'),
		(s.t('Results the paper reports', '论文报告的结果'), s.t('4 values extracted as the reference answers', '提取 4 个数值作为标准答案')),
		(s.t('Build with a local agent', '用本地智能体构建'), s.t('Claude Code, after you confirm', '经你确认后由 Claude Code 执行')),
		(s.t('Reproduction test', '复现测试'), s.t('3 of 4 values match', '4 个数值对上 3 个')),
		(s.t('Publish a tool', '公开工具'), s.t('Call it from chat: rem_insight_effect()', '在对话里直接调用 rem_insight_effect()'))]
	for i, (title, detail) in enumerate(steps):
		yy = y + 76 + i * 76
		at = 1.0 + i * 2.0
		s.card(x + 28, yy, 560, 64, 12)
		with s.during(0, at + 1.6, 0.1):
			s.circle(x + 62, yy + 32, 14, PANEL)
			s.text(x + 62, yy + 36.5, str(i + 1), 12, INK2, 'm', 'middle')
		with s.during(at + 1.6):
			s.circle(x + 62, yy + 32, 14, MATCHA)
			s.icon('check', x + 54, yy + 24, 16, INK)
		with s.during(at, at + 1.6, 0.1):
			s.circle(x + 62, yy + 32, 18, 'none', SKY, 3)
		s.text(x + 90, yy + 27, title, 13, INK, 'm')
		with s.during(at + 0.6):
			s.text(x + 90, yy + 48, detail, 11.5, INK2, mono=(i == 0))
	with s.during(9.0):
		s.card(x + 606, y + 76, 310, 292, 14)
		s.badge(x + 624, y + 94, s.t('Reproducible 3/4', '可复现 3/4'), MATCHA_S, MATCHA_I, 12)
		rows = [(s.t('Solved after REM', 'REM 后解出'), '4.9', '4.9', True), (s.t('Solved after wake', '清醒后解出'), '2.1', '2.1', True), (s.t('Effect size d', '效应量 d'), '0.82', '0.81', True), (s.t('p value', 'p 值'), '.004', '.019', False)]
		s.text(x + 624, y + 134, s.t('value', '指标'), 11, FAINT)
		s.text(x + 800, y + 134, s.t('paper', '论文'), 11, FAINT, anchor='end')
		s.text(x + 868, y + 134, s.t('rerun', '复现'), 11, FAINT, anchor='end')
		for i, (name, paper, rerun, ok) in enumerate(rows):
			yy = y + 160 + i * 34
			s.line(x + 618, yy - 20, x + 904, yy - 20)
			s.text(x + 624, yy, name, 12, INK)
			s.text(x + 800, yy, paper, 12, INK, anchor='end', mono=True)
			s.text(x + 868, yy, rerun, 12, INK if ok else PINK_I, anchor='end', mono=True)
			s.icon('check' if ok else 'x', x + 882, yy - 12, 13, MATCHA_I if ok else PINK_I)
		s.para(x + 624, y + 318, s.t('Mismatches stay visible. Then ask across several papers at once.', '对不上的数字照实列出。之后还能跨论文提问。'), 270, 11.5, 17, INK2)
	s.captions([(0, s.t('Give a paper an agent', '给一篇论文配一个智能体')), (5.0, s.t('Code runs only after you approve', '代码经你批准才运行')),
		(9.0, s.t('Reproduced values sit beside the paper’s', '复现结果和论文原值并排放'))])


def settings(s):
	x, y, w, h = s.window([('gear', s.t('Settings', '设置'), True)])
	s.rect(x, y, 170, h, 0, SIDE)
	for i, (icon, en, zh) in enumerate([('gear', 'General', '常规'), ('eye', 'Account', '账户'), ('upload', 'Export', '导出'), ('quote', 'Cite', '引用'), ('spark', 'AI', 'AI'), ('code', 'Advanced', '高级')]):
		yy = y + 14 + i * 40
		if en == 'AI':
			s.rect(x + 8, yy, 154, 32, 16, SKY)
		s.icon(icon, x + 22, yy + 9, 14, INK)
		s.text(x + 46, yy + 21, s.t(en, zh), 13, INK)
	mx = x + 196
	s.text(mx, y + 30, s.t('Direct model (API) — your own key', '直连模型（API）—— 用你自己的密钥'), 14, INK, 'm')
	s.text(mx, y + 62, s.t('Provider', '服务商'), 12, INK2)
	s.rect(mx + 80, y + 46, 200, 26, 9, WHITE, LINE)
	with s.during(0, 2.4, 0.1):
		s.text(mx + 92, y + 63.5, 'OpenAI  ▾', 12, INK)
	with s.during(2.4):
		s.text(mx + 92, y + 63.5, 'DeepSeek  ▾', 12, INK)
	s.text(mx, y + 98, s.t('API key', 'API 密钥'), 12, INK2)
	s.rect(mx + 80, y + 82, 300, 26, 9, WHITE, LINE)
	with s.during(3.0):
		s.text(mx + 92, y + 100, '••••••••••••••••••••••••', 12, INK)
	s.pill(mx + 390, y + 82, s.t('Save', '保存'), h=26, size=12, w=64)
	s.text(mx + 80, y + 126, s.t('Encrypted with your system keychain; never written to the settings file', '用系统钥匙串加密，不写进配置文件'), 10.5, FAINT)
	s.pill(mx + 80, y + 138, s.t('Test connection', '测试连接'), h=27, size=12, w=124)
	with s.during(5.2):
		s.badge(mx + 214, y + 143, s.t('OK · first token 420 ms', '连接成功 · 首字 420 毫秒'), MATCHA_S, MATCHA_I, 11.5)
	s.text(mx, y + 200, s.t('Models and their jobs', '模型与分工'), 14, INK, 'm')
	roles = [s.t('Main', '主'), s.t('Fast', '快速'), s.t('Embedding', '向量'), s.t('Image', '图像')]
	for i, role in enumerate(roles):
		s.text(mx + 266 + i * 74, y + 226, role, 11.5, INK2, anchor='middle')
	for r, (model, on) in enumerate([('deepseek-chat', 0), ('deepseek-fast', 1), ('baai/bge-m3', 2), ('gpt-image', 3)]):
		yy = y + 236 + r * 34
		s.rect(mx, yy, 560, 28, 8, WHITE, LINE)
		s.text(mx + 12, yy + 18.5, model, 11.5, INK, mono=True)
		for i in range(4):
			s.checkbox(mx + 260 + i * 74, yy + 7, False)
			if i == on:
				with s.during(6.4 + r * 0.4):
					s.checkbox(mx + 260 + i * 74, yy + 7, True)
	s.text(mx, y + 398, s.t('Also here', '还有'), 12, INK2, 'm')
	bx = mx
	for label in [s.t('Scientific databases', '科学数据库'), s.t('MCP servers', 'MCP 服务器'), s.t('Per-feature API or local agent', '各功能用 API 或本机代理'), s.t('Token budget', 'Token 预算'), s.t('Institution access', '机构权限')]:
		width = measure(label, 11) + 18
		if bx + width > x + w - 16:
			break
		s.pill(bx, y + 408, label, h=23, size=11, pad=9)
		bx += width + 6
	with s.during(1.0, 2.4, 0.15):
		s.card(mx + 80, y + 76, 200, 242, 10)
		for i, name in enumerate(['OpenAI', 'Anthropic', 'DeepSeek', s.t('Qwen (DashScope)', '通义千问'), 'Kimi', s.t('Zhipu GLM', '智谱 GLM'), 'OpenRouter', s.t('Ollama (local)', 'Ollama（本机）'), s.t('Custom endpoint', '自定义接口')]):
			if i == 2:
				s.rect(mx + 85, y + 82 + i * 26, 190, 24, 6, SKY_S)
			s.text(mx + 96, y + 98 + i * 26, name, 12, INK)
	s.cursor([(0, 640, 460), (0.4, mx + 150, y + 59), (1.4, mx + 150, y + 59), (2.2, mx + 130, y + 146), (3.8, mx + 130, y + 146), (4.4, mx + 140, y + 152), (6.4, 740, 440)], clicks=[0.9, 2.3, 4.7])
	s.captions([(0, s.t('Bring your own model — or run one locally', '接你自己的模型，或在本机跑')), (5.2, s.t('Test the connection in one click', '一键测试连通')),
		(6.4, s.t('Give each model a job', '给每个模型分工'))])
