"""Pieces several scenes share. Every paper, author and number here is made up."""

from ui import *  # noqa: F401,F403
from ui import measure


def project(s):
	return s.t('Sleep and Creativity', '睡眠与创造力')


def sidebar_projects(s, x, y, h, w=196):
	s.rect(x, y, w, h, 0, SIDE)
	s.line(x + w, y, x + w, y + h)
	s.text(x + 16, y + 26, s.t('PROJECTS', '项目'), 11, INK2, 'm')
	s.icon('plus', x + w - 28, y + 15, 13)
	s.rect(x + 10, y + 38, w - 20, 28, 9, WHITE, LINE)
	s.text(x + 20, y + 56.5, s.t('Filter projects', '筛选项目'), 12, FAINT)
	s.rect(x + 8, y + 74, w - 16, 28, 14, SKY)
	s.icon('down', x + 16, y + 82, 11, INK)
	s.icon('folder', x + 32, y + 81, 13, INK)
	s.text(x + 50, y + 92.5, project(s), 12.5, INK)
	s.text(x + w - 18, y + 92.5, '7', 11.5, INK, anchor='end')
	for i, name in enumerate([s.t('Literature review', '文献综述'), s.t('Experiment design', '实验设计'),
			s.t('Conference paper', '会议投稿')]):
		yy = y + 108 + i * 28
		s.icon('folder', x + 44, yy + 5, 13, SKY_I)
		s.text(x + 62, yy + 16.5, name, 12.5, INK)
	s.text(x + 16, y + 214, s.t('OTHER COLLECTIONS', '其他文献分类'), 11, FAINT)
	s.icon('folder', x + 22, y + 226, 13, FAINT)
	s.text(x + 40, y + 237.5, s.t('Course reading', '课程阅读'), 12.5, INK2)


NEW_ROW = [
	('note', 'Note', '笔记', PINK_S, PINK_I), ('doc', 'Document', '文档', SKY_S, SKY_I),
	('canvas', 'Canvas', '画布', TANG_S, TANG_I), ('pen', 'Drawing', '绘图', LAV_S, LAV_I),
	('book', 'Write paper', '写论文', MATCHA_S, MATCHA_I), ('spark', 'Design', '设计', BUTTER_S, BUTTER_I),
	('search', 'Find papers', '找论文', SKY_S, SKY_I), ('globe', 'Browser', '浏览器', MATCHA_S, MATCHA_I),
	('bot', 'Paper agents', '论文智能体', TANG_S, TANG_I), ('code', 'Code', '代码', LAV_S, LAV_I),
	('more', 'More', '更多', PANEL, INK2),
]


def new_row(s, x, y, max_x):
	"""The 新建 row; returns {english label: (centre x, centre y)}."""
	pos = {}
	cx, cy = x, y
	for icon, en, zh, fill, color in NEW_ROW:
		label = s.t(en, zh)
		width = measure(label, 12.5) + 44
		if cx + width > max_x:
			cx, cy = x, cy + 34
		if en == 'Find papers' and cx > x:
			s.line(cx + 2, cy + 3, cx + 2, cy + 25)
			cx += 12
		s.pill(cx, cy, label, h=28, icon=icon, icon_fill=fill, icon_color=color, w=width)
		pos[en] = (cx + width / 2, cy + 14)
		cx += width + 8
	return pos


def project_header(s, x, y, w, works, active='work'):
	s.text(x, y + 30, project(s), 23, INK, 'm')
	s.text(x, y + 52, s.t(f'7 papers  ·  {works} works  ·  3 subprojects', f'7 篇文献  ·  {works} 个作品  ·  3 个子项目'), 12, INK2)
	label = s.t('Open in library', '在文献库中打开')
	s.pill(x + w - measure(label, 12) - 62, y + 12, label, h=26, size=12)
	s.icon('more', x + w - 24, y + 17, 16)
	tx = x
	for key, en, zh in [('work', 'Workbench', '工作台'), ('plan', 'Planner', '规划')]:
		label = s.t(en, zh)
		s.text(tx, y + 82, label, 13, INK, 'm' if key == active else 'r')
		if key == active:
			s.line(tx, y + 90, tx + measure(label, 13, 'm'), y + 90, SKY, 2.5)
		tx += measure(label, 13, 'm') + 22
	s.line(x, y + 91.5, x + w, y + 91.5)


def reader_toolbar(s, x, y, w, page='1 / 9'):
	s.rect(x, y, w, 34, 0, WHITE)
	s.line(x, y + 34, x + w, y + 34)
	for i, icon in enumerate(['list', 'search', 'plus', 'doc', 'sound']):
		s.icon(icon, x + 14 + i * 28, y + 10, 14)
	s.rect(x + 168, y + 6, 46, 22, 6, WHITE, LINE)
	s.text(x + 204, y + 21.5, page.split(' /')[0], 12, INK, anchor='end')
	s.text(x + 220, y + 21.5, '/' + page.split('/')[1], 12, INK2)
	for i, icon in enumerate(['note', 'pen', 'doc', 'quote', 'canvas']):
		s.icon(icon, x + w / 2 - 40 + i * 28, y + 10, 14)
	s.text(x + w - 62, y + 22, 'Aa', 13, INK2, 'm')
	s.icon('search', x + w - 30, y + 10, 14)


def paper_page(s, x, y, w, h, columns=2, title=True):
	"""A sheet of a made-up paper, drawn as real words."""
	s.rect(x, y, w, h, 2, WHITE, LINE, filt='sh')
	top = y + 24
	if title:
		s.text(x + w / 2, top + 8, s.t('Sleep Helps People Find Remote Associations',
			'Sleep Helps People Find Remote Associations'), 16, INK, 'm', 'middle')
		s.text(x + w / 2, top + 28, 'A. Rivera  ·  B. Okafor  ·  C. Lindqvist', 10.5, INK2, anchor='middle')
		top += 52
	return top


def selection(s, x, y, widths, a, b, color=BUTTER, lh=18):
	"""A highlight swept across lines of text between seconds a and b."""
	step = (b - a) / len(widths)
	for i, width in enumerate(widths):
		s.grow(x, y + i * lh, 15, width, a + i * step, a + (i + 1) * step, color, 2, opacity=0.6)


def chip(s, x, y, label, color=SKY_I, fill=SKY_S, size=11):
	width = measure(label, size) + 14
	s.rect(x, y, width, 18, 9, fill)
	s.text(x + 7, y + 13, label, size, color)
	return width


def file_bar(s, x, y, w, name, buttons):
	"""The thin bar under the tabs of an editor: file name, buttons on the right."""
	s.rect(x, y, w, 34, 0, PAGE)
	s.line(x, y + 34, x + w, y + 34)
	s.text(x + 12, y + 22, name, 12.5, INK)
	bx = x + w - 10
	for label in reversed(buttons):
		width = measure(label, 11.5) + 18
		bx -= width
		s.pill(bx, y + 6, label, h=22, size=11.5, pad=9)
		bx -= 6


def toast(s, x, y, message, mood='aha'):
	width = measure(message, 12.5) + 78
	s.card(x - width, y, width, 52, 14)
	s.frog(x - width + 10, y + 4, mood, 36)
	s.text(x - width + 54, y + 31, message, 12.5, INK)
