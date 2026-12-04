#!/usr/bin/env python3
"""Draw the README's animations into docs/assets/readme/demo/{en,zh}/.

    python3 tooling/readme/build.py              # every scene, both languages
    python3 tooling/readme/build.py practice     # one scene
    python3 tooling/readme/build.py --frames DIR # stills of each scene, to check

Needs fonttools and Pillow. The stills are SVGs frozen at a few moments;
open them in a browser or rasterise them to look.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import scenes_make as make  # noqa: E402
import scenes_read as read  # noqa: E402
from ui import ROOT, Scene  # noqa: E402

OUT = os.path.join(ROOT, 'docs/assets/readme/demo')

# slug, function, seconds, English title, Chinese title
SCENES = [
	('projects', read.home, 14.5, 'Projects home', '项目主页'),
	('find-papers', read.find_papers, 15, 'Find papers', '找论文'),
	('browser', read.browser, 13.5, 'Built-in browser', '内置浏览器'),
	('reader', read.reader_actions, 13.5, 'Reader actions', '划词操作'),
	('reading-mode', read.reading_mode, 13, 'Reading Mode translation', '阅读模式翻译'),
	('figure', read.figure, 12, 'Figure walkthrough', '主图讲解'),
	('practice', read.practice, 16, 'Practice', '练习'),
	('ask', read.ask_paper, 12.5, 'Ask this paper', '追问本文'),
	('notebook', read.notebook, 13, 'AI Notebook', 'AI 笔记本'),
	('canvas', make.canvas, 13.5, 'Research canvas', '研究画布'),
	('document', make.write_doc, 14.5, 'Document editor', '文档编辑器'),
	('slides', make.slides, 13, 'Slides from papers', '从论文生成幻灯片'),
	('latex-templates', make.latex_templates, 12, 'Paper templates', '论文模版'),
	('latex', make.latex, 14, 'LaTeX editor', 'LaTeX 编辑器'),
	('draw', make.draw, 13.5, 'Figures and posters', '论文绘图'),
	('coding', make.coding, 12.5, 'Code workspace', '代码工作区'),
	('paper-agents', make.paper_agents, 13, 'Paper agents', '论文智能体'),
	('planner', make.planner, 10.5, 'Planner', '规划'),
	('settings', make.settings, 11, 'Model settings', '模型设置'),
]


def draw(slug, fn, duration, title, lang, freeze=None):
	scene = Scene(lang, duration, freeze)
	fn(scene)
	return scene.render(title)


def main(argv):
	frames = None
	if argv[:1] == ['--frames']:
		frames, argv = argv[1], argv[2:]
	total = 0
	for slug, fn, duration, en, zh in SCENES:
		if argv and slug not in argv:
			continue
		for lang, title in (('en', en), ('zh', zh)):
			if frames:
				os.makedirs(frames, exist_ok=True)
				for i, at in enumerate((duration * 0.12, duration * 0.45, duration * 0.96)):
					with open(os.path.join(frames, f'{slug}-{lang}-{i}.svg'), 'w') as f:
						f.write(draw(slug, fn, duration, title, lang, at))
				continue
			directory = os.path.join(OUT, lang)
			os.makedirs(directory, exist_ok=True)
			svg = draw(slug, fn, duration, title, lang)
			with open(os.path.join(directory, slug + '.svg'), 'w') as f:
				f.write(svg)
			total += len(svg)
			print(f'{lang}/{slug}.svg  {len(svg) // 1024} KB')
	if total:
		print(f'total {total // 1024} KB')


if __name__ == '__main__':
	main(sys.argv[1:])
