#!/usr/bin/env python3
"""Generate the second batch of drawing templates.

    python3 features/produce/draw/scripts/gen-templates.py

The first eight templates were drawn by hand; these are generated so a large
set stays one visual system -- same pastels, inks, radii and type -- rather
than sixteen slightly different ones. Re-run after editing; the SVGs it writes
are committed. Every element is a plain shape or text, so each template is
fully editable in the drawing tool.
"""

import json
import os
from xml.sax.saxutils import escape

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'templates')

FONT = '-apple-system, PingFang SC, Helvetica Neue, sans-serif'
INK, SOFT, FAINT, LINE, PAGE = '#1e2430', '#4a5363', '#636c7c', '#dde3ec', '#f7f9fc'
HUES = {
    'sky': ('#7fb9e6', '#e5f0fa', '#2b6a9b'),
    'butter': ('#f4d77a', '#fcf4d9', '#7f5f00'),
    'pink': ('#f98ba9', '#fee5ec', '#b8325c'),
    'lavender': ('#d6beea', '#f3ecfa', '#6e4a9e'),
    'matcha': ('#b7c96a', '#eef3da', '#556a12'),
    'tangerine': ('#ff8f45', '#ffeadb', '#a84a08'),
}
ORDER = ['sky', 'matcha', 'tangerine', 'lavender', 'pink', 'butter']


def svg(w, h, body, bg='#ffffff'):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" '
            f'viewBox="0 0 {w} {h}" font-family="{FONT}">'
            f'<rect width="{w}" height="{h}" fill="{bg}"/>{"".join(body)}</svg>')


def rect(x, y, w, h, fill, rx=12, stroke=None, sw=1.5):
    s = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ''
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}"{s}/>'


def text(x, y, t, size=16, fill=INK, weight=None, anchor=None):
    w = f' font-weight="{weight}"' if weight else ''
    a = f' text-anchor="{anchor}"' if anchor else ''
    return f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}"{w}{a}>{escape(t)}</text>'


def line(x1, y1, x2, y2, stroke=SOFT, sw=2, arrow=False):
    m = ' marker-end="url(#arrow)"' if arrow else ''
    return f'<path d="M{x1} {y1}L{x2} {y2}" stroke="{stroke}" stroke-width="{sw}" fill="none"{m}/>'


ARROW_DEF = ('<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" '
             f'markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="{SOFT}"/></marker></defs>')


def card(x, y, w, h, hue, title, lines=(), tsize=20):
    fill, soft, ink = HUES[hue]
    out = [rect(x, y, w, h, '#ffffff', 14, LINE), rect(x, y, 8, h, fill, 4)]
    out.append(text(x + 28, y + 40, title, tsize, INK, 700))
    for i, ln in enumerate(lines):
        out.append(text(x + 28, y + 74 + i * 26, ln, 14, SOFT))
    return out


def placeholder(x, y, w, h, hue, label):
    fill, soft, ink = HUES[hue]
    return [rect(x, y, w, h, soft, 10), text(x + w / 2, y + h / 2 + 5, label, 14, ink, None, 'middle')]


T = {}

# -- Posters ------------------------------------------------------------------

b = [rect(0, 0, 1189, 140, HUES['lavender'][0], 0),
     text(48, 72, '研究题目：一句话说清你的发现', 40, '#13202e', 700),
     text(48, 110, '作者一¹ · 作者二² · ¹机构 ²机构 · 会议名称 2026', 17, '#13202e')]
cols = [('背景与问题', 'sky', ['问题为什么重要？', '已有方法的局限']),
        ('方法', 'matcha', ['数据与被试', '实验流程', '分析方法']),
        ('结果', 'tangerine', ['关键发现一', '关键发现二']),
        ('结论与展望', 'pink', ['一句话结论', '下一步工作'])]
for i, (title, hue, ls) in enumerate(cols):
    x = 40 + i * 282
    b += card(x, 170, 262, 230, hue, title, ls)
    b += placeholder(x + 20, 420, 222, 230, hue, '图 ' + str(i + 1))
b += [text(48, 810, '参考文献：[1] …  [2] …', 13, FAINT), rect(1049, 680, 100, 100, '#ffffff', 8, LINE),
      text(1099, 800, '扫码阅读', 12, FAINT, None, 'middle')]
T['poster-landscape'] = ('横版学术海报', '海报', svg(1189, 841, b, PAGE))

b = [rect(0, 0, 841, 240, INK, 0), rect(48, 60, 70, 8, HUES['butter'][0], 4),
     text(48, 130, '研究题目放在这里', 44, '#ffffff', 700),
     text(48, 176, '副标题：方法 + 对象 + 发现', 20, '#c9d1dc'),
     text(48, 212, '作者 · 机构 · 联系方式', 15, '#9aa4b2')]
for i, (title, hue) in enumerate([('摘要', 'butter'), ('方法', 'sky'), ('结果', 'matcha'), ('讨论', 'pink')]):
    x, y = 40 + (i % 2) * 391, 280 + (i // 2) * 420
    b += card(x, y, 371, 390, hue, title, ['要点一', '要点二'])
    b += placeholder(x + 24, y + 150, 323, 210, hue, '图表')
T['poster-dark'] = ('深色标题海报', '海报', svg(841, 1189, b, PAGE))

# -- Paper figures ----------------------------------------------------------

b = [ARROW_DEF, text(600, 52, '实验设计', 28, INK, 700, 'middle')]
b += [rect(470, 90, 260, 70, HUES['sky'][1], 35), text(600, 133, '被试 N = 120', 18, HUES['sky'][2], 700, 'middle')]
b += [line(600, 160, 600, 200, arrow=True), text(616, 186, '随机分配', 13, FAINT)]
for i, (name, hue, cond) in enumerate([('A 组', 'matcha', '干预 1'), ('B 组', 'tangerine', '干预 2'), ('C 组', 'lavender', '对照')]):
    x = 120 + i * 340
    fill, soft, ink = HUES[hue]
    b += [line(600, 210, x + 140, 250, arrow=True), rect(x, 260, 280, 90, soft, 14),
          text(x + 140, 300, name, 20, ink, 700, 'middle'), text(x + 140, 328, cond, 15, SOFT, None, 'middle')]
    for j, stage in enumerate(['前测', '训练 4 周', '后测']):
        y = 390 + j * 80
        b += [rect(x + 40, y, 200, 52, '#ffffff', 26, fill), text(x + 140, y + 32, stage, 15, INK, None, 'middle')]
        if j < 2:
            b.append(line(x + 140, y + 52, x + 140, y + 78, arrow=True))
T['experiment-design'] = ('实验设计示意图', '论文', svg(1200, 680, b))

b = [text(60, 56, '统计结果图（含显著性标注）', 24, INK, 700)]
b += [line(120, 560, 120, 110, INK, 2), line(120, 560, 1060, 560, INK, 2)]
for i in range(5):
    y = 560 - i * 100
    b += [line(112, y, 120, y, INK, 2), text(104, y + 5, str(i * 25), 13, SOFT, None, 'end')]
b.append(f'<text x="64" y="340" font-size="15" fill="{SOFT}" transform="rotate(-90 64 340)" text-anchor="middle">得分</text>')
bars = [('对照', 210, 'sky'), ('条件 A', 330, 'matcha'), ('条件 B', 290, 'tangerine'), ('条件 C', 380, 'lavender')]
for i, (name, h, hue) in enumerate(bars):
    x = 190 + i * 220
    fill, soft, ink = HUES[hue]
    b += [rect(x, 560 - h, 120, h, fill, 6), line(x + 60, 560 - h - 30, x + 60, 560 - h + 30, INK, 2),
          line(x + 45, 560 - h - 30, x + 75, 560 - h - 30, INK, 2), line(x + 45, 560 - h + 30, x + 75, 560 - h + 30, INK, 2),
          text(x + 60, 590, name, 16, INK, None, 'middle')]
# Brackets sit above every error bar they span (tallest bar top is 150), and
# adjacent ones stop short of the shared bar so they read as two comparisons
for (a, c, y, star) in [(0, 1, 175, '**'), (1, 2, 175, 'n.s.'), (0, 3, 115, '***')]:
    x1, x2 = 250 + a * 220 + 6, 250 + c * 220 - 6
    b += [f'<path d="M{x1} {y + 12}V{y}H{x2}V{y + 12}" stroke="{INK}" stroke-width="2" fill="none"/>',
          text((x1 + x2) / 2, y - 8, star, 20 if star != 'n.s.' else 14, INK, 700, 'middle')]
b.append(text(60, 640, '* p < .05, ** p < .01, *** p < .001；误差线为 95% CI。', 13, FAINT))
T['stats-significance'] = ('显著性柱状图', '论文', svg(1120, 660, b))

b = [ARROW_DEF, text(600, 50, '模型架构', 28, INK, 700, 'middle')]
stages = [('输入', 'sky', ['图像 224×224']), ('编码器', 'matcha', ['ResNet-50', '特征 2048 维']),
          ('注意力', 'lavender', ['多头注意力', '× 6 层']), ('解码器', 'tangerine', ['MLP', '2 层']), ('输出', 'pink', ['类别概率'])]
for i, (name, hue, ls) in enumerate(stages):
    x = 40 + i * 230
    fill, soft, ink = HUES[hue]
    hgt = 160 + (40 if i in (1, 2) else 0)
    y = 300 - hgt / 2
    b += [rect(x, y, 180, hgt, soft, 16, fill, 2), text(x + 90, y + 40, name, 20, ink, 700, 'middle')]
    b += [text(x + 90, y + 76 + k * 24, s, 14, SOFT, None, 'middle') for k, s in enumerate(ls)]
    if i < len(stages) - 1:
        b.append(line(x + 184, 300, x + 226, 300, arrow=True))
b += [f'<path d="M500 420C500 500 760 500 760 420" stroke="{FAINT}" stroke-width="2" stroke-dasharray="6 6" fill="none" marker-end="url(#arrow)"/>',
      text(630, 520, '残差连接', 13, FAINT, None, 'middle')]
T['model-architecture'] = ('模型架构图', '论文', svg(1200, 560, b))

b = [text(40, 52, '机制通路示意', 26, INK, 700), ARROW_DEF,
     rect(40, 90, 1120, 90, HUES['lavender'][1], 45), text(600, 142, '细胞膜', 18, HUES['lavender'][2], 700, 'middle')]
nodes = [(160, 135, '配体', 'tangerine'), (380, 135, '受体', 'sky'), (380, 290, '激酶 A', 'matcha'),
         (640, 290, '激酶 B', 'matcha'), (900, 290, '转录因子', 'pink'), (900, 470, '靶基因表达', 'butter')]
for x, y, label, hue in nodes:
    fill, soft, ink = HUES[hue]
    b += [f'<ellipse cx="{x}" cy="{y}" rx="88" ry="40" fill="{fill}"/>', text(x, y + 6, label, 16, '#13202e', 700, 'middle')]
for (x1, y1, x2, y2) in [(250, 135, 290, 135), (380, 175, 380, 248), (470, 290, 550, 290), (730, 290, 810, 290), (900, 330, 900, 428)]:
    b.append(line(x1, y1, x2, y2, SOFT, 3, True))
b += [rect(40, 540, 1120, 80, HUES['sky'][1], 40), text(600, 588, '细胞核', 18, HUES['sky'][2], 700, 'middle')]
T['pathway'] = ('机制通路图', '论文', svg(1200, 660, b, PAGE))

b = [text(40, 48, '图 2', 22, INK, 700)]
for i in range(6):
    x, y = 40 + (i % 3) * 380, 80 + (i // 3) * 300
    hue = ORDER[i]
    b += [text(x, y + 22, 'ABCDEF'[i], 24, INK, 700)] + placeholder(x + 30, y, 330, 270, hue, f'面板 {"ABCDEF"[i]}')
b.append(text(40, 690, '图 2. (A–F) 图注：逐个说明每个面板。', 14, FAINT))
T['figure-2x3'] = ('2×3 面板插图', '论文', svg(1200, 710, b))

# -- Diagrams ---------------------------------------------------------------

b = [text(560, 56, '韦恩图', 26, INK, 700, 'middle')]
for (cx, cy, hue, label, lx, ly) in [(430, 300, 'sky', '集合 A', 300, 200), (690, 300, 'pink', '集合 B', 820, 200), (560, 470, 'matcha', '集合 C', 560, 640)]:
    fill, soft, ink = HUES[hue]
    b += [f'<circle cx="{cx}" cy="{cy}" r="200" fill="{fill}" fill-opacity=".45" stroke="{fill}" stroke-width="3"/>',
          text(lx, ly, label, 20, ink, 700, 'middle')]
b.append(text(560, 360, '共同部分', 16, INK, 700, 'middle'))
T['venn'] = ('三集合韦恩图', '图表', svg(1120, 700, b))

b = [text(60, 60, '方法对比', 28, INK, 700)]
heads = ['', '方法 A', '方法 B', '本文方法']
rows = ['准确率', '速度', '可解释性', '数据需求', '开源']
vals = [['82%', '79%', '91%'], ['快', '中', '快'], ['低', '中', '高'], ['大', '大', '小'], ['否', '是', '是']]
for j, h in enumerate(heads):
    x = 60 + j * 260
    if j:
        hue = ['sky', 'lavender', 'matcha'][j - 1]
        b += [rect(x, 90, 240, 60, HUES[hue][1], 12), text(x + 120, 128, h, 18, HUES[hue][2], 700, 'middle')]
for i, r in enumerate(rows):
    y = 170 + i * 70
    b += [rect(60, y, 1000, 60, '#ffffff' if i % 2 else PAGE, 10), text(80, y + 37, r, 17, INK, 700)]
    for j, v in enumerate(vals[i]):
        b.append(text(320 + j * 260 + 120, y + 37, v, 17, HUES['matcha'][2] if j == 2 else SOFT, 700 if j == 2 else None, 'middle'))
T['comparison-table'] = ('方法对比表', '图表', svg(1120, 540, b))

b = [ARROW_DEF, text(600, 50, 'PRISMA 文献筛选流程', 26, INK, 700, 'middle')]
# The counts add up stage to stage (1,240 + 36 - 296 duplicates = 980, and so
# on), and both identification sources flow into deduplication: an arrow
# from one source box to the other read as one feeding the other.
stages = [('识别', 'sky', '数据库检索 (n = 1,240)', '其他来源 (n = 36)'),
          ('筛选', 'matcha', '去重后记录 (n = 980；去除重复 296)', '排除：题目/摘要 (n = 720)'),
          ('合格', 'tangerine', '全文评估 (n = 260)', '排除：全文 (n = 198)'),
          ('纳入', 'lavender', '纳入综述 (n = 62)', '纳入 Meta 分析 (n = 41)')]
for i, (stage, hue, main, side) in enumerate(stages):
    y = 90 + i * 150
    fill, soft, ink = HUES[hue]
    b += [rect(40, y, 60, 110, fill, 12), f'<text x="70" y="{y + 55}" font-size="16" font-weight="700" fill="#13202e" text-anchor="middle" transform="rotate(-90 70 {y + 55})">{stage}</text>',
          rect(140, y + 10, 420, 90, '#ffffff', 12, LINE), text(350, y + 62, main, 17, INK, None, 'middle'),
          rect(680, y + 10, 420, 90, soft, 12), text(890, y + 62, side, 16, ink, None, 'middle')]
    if i == 0:
        b.append(f'<path d="M890 {y + 100}L890 {y + 128}L390 {y + 128}L390 {y + 156}" stroke="{SOFT}" '
                 'stroke-width="2" fill="none" marker-end="url(#arrow)"/>')
    else:
        b.append(line(560, y + 55, 676, y + 55, arrow=True))
    if i < 3:
        b.append(line(350, y + 100, 350, y + 156, arrow=True))
T['prisma'] = ('PRISMA 筛选流程', '图表', svg(1200, 720, b))

b = [text(40, 52, '研究计划甘特图', 26, INK, 700)]
months = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']
for i, m in enumerate(months):
    x = 260 + i * 75
    b += [text(x + 37, 100, m, 13, FAINT, None, 'middle'), line(x, 112, x, 560, LINE, 1)]
tasks = [('文献综述', 0, 3, 'sky'), ('研究设计', 2, 2, 'lavender'), ('伦理审批', 3, 1, 'butter'),
         ('数据收集', 4, 4, 'matcha'), ('数据分析', 7, 3, 'tangerine'), ('论文写作', 8, 4, 'pink')]
for i, (name, start, dur, hue) in enumerate(tasks):
    y = 130 + i * 70
    b += [text(40, y + 30, name, 16, INK, 700), rect(260 + start * 75 + 4, y + 8, dur * 75 - 8, 34, HUES[hue][0], 17)]
b += [f'<path d="M{260 + 6 * 75} 112V560" stroke="{HUES["pink"][2]}" stroke-width="2" stroke-dasharray="5 5"/>',
      text(260 + 6 * 75 + 6, 580, '中期检查', 13, HUES['pink'][2])]
T['gantt'] = ('研究计划甘特图', '图表', svg(1180, 600, b))

b = [text(560, 50, '2×2 象限分析', 26, INK, 700, 'middle')]
for i, (label, hue, sub) in enumerate([('高影响 · 低难度', 'matcha', '优先做'), ('高影响 · 高难度', 'sky', '长期规划'),
                                       ('低影响 · 低难度', 'butter', '有空再做'), ('低影响 · 高难度', 'pink', '暂不考虑')]):
    x, y = 140 + (i % 2) * 430, 90 + (i // 2) * 290
    fill, soft, ink = HUES[hue]
    b += [rect(x, y, 410, 270, soft, 18), text(x + 205, y + 125, label, 20, ink, 700, 'middle'),
          text(x + 205, y + 158, sub, 15, SOFT, None, 'middle')]
b += [f'<text x="100" y="380" font-size="15" fill="{FAINT}" text-anchor="middle" transform="rotate(-90 100 380)">影响 →</text>',
      text(560, 690, '难度 →', 15, FAINT, None, 'middle')]
T['quadrant'] = ('2×2 象限图', '图表', svg(1120, 710, b))

# -- Slides -----------------------------------------------------------------

for key, title, sub, hue in [('slide-section', '第二部分', '研究方法', 'matcha'),
                             ('slide-thanks', '谢谢！', '欢迎提问与讨论 · name@university.edu', 'pink')]:
    fill, soft, ink = HUES[hue]
    b = [f'<circle cx="1080" cy="560" r="300" fill="{soft}"/>', f'<circle cx="160" cy="80" r="140" fill="{HUES["butter"][1]}"/>',
         rect(96, 300, 72, 8, fill, 4), text(96, 390, title, 64, INK, 700), text(96, 446, sub, 26, SOFT)]
    T[key] = ('章节页 16:9' if key == 'slide-section' else '致谢页 16:9', '演示', svg(1280, 720, b, PAGE))

b = [text(80, 110, '结论', 44, INK, 700), rect(80, 136, 60, 6, HUES['sky'][0], 3)]
for i, (hue, t) in enumerate([('sky', '发现一：一句话写清'), ('matcha', '发现二：附上关键数字'), ('tangerine', '发现三：与已有研究的关系')]):
    y = 200 + i * 140
    fill, soft, ink = HUES[hue]
    b += [rect(80, y, 1120, 110, soft, 20), f'<circle cx="150" cy="{y + 55}" r="30" fill="{fill}"/>',
          text(150, y + 65, str(i + 1), 26, '#13202e', 700, 'middle'), text(210, y + 64, t, 26, INK, 700)]
T['slide-conclusion'] = ('结论页 16:9', '演示', svg(1280, 720, b))

# -- Social -----------------------------------------------------------------

b = [rect(0, 0, 1080, 1440, HUES['butter'][1], 0), rect(60, 60, 960, 1320, '#ffffff', 40),
     rect(120, 130, 220, 54, HUES['tangerine'][0], 27), text(230, 166, '论文速读', 24, '#13202e', 700, 'middle'),
     text(120, 290, '一个问题', 72, INK, 700), text(120, 380, '一个发现', 72, INK, 700)]
b += placeholder(120, 440, 840, 520, 'sky', '放关键图')
for i, t in enumerate(['① 研究了什么', '② 怎么做的', '③ 发现了什么']):
    b.append(text(120, 1050 + i * 70, t, 32, SOFT))
b.append(text(120, 1300, '期刊 · 2026 · doi', 24, FAINT))
T['xiaohongshu'] = ('小红书竖版卡片', '社交', svg(1080, 1440, b))

b = [rect(0, 0, 900, 383, HUES['sky'][0], 0), f'<circle cx="780" cy="60" r="200" fill="{HUES["lavender"][0]}" fill-opacity=".6"/>',
     f'<circle cx="860" cy="360" r="120" fill="{HUES["butter"][0]}" fill-opacity=".7"/>',
     text(60, 170, '公众号文章标题', 52, '#13202e', 700), text(60, 230, '副标题：一句话吸引读者', 24, '#13202e')]
T['wechat-cover'] = ('公众号封面', '社交', svg(900, 383, b))


def main():
    index_path = os.path.join(OUT, 'templates.json')
    index = json.load(open(index_path))
    known = {t['id'] for t in index}
    for key, (title, group, content) in T.items():
        with open(os.path.join(OUT, key + '.svg'), 'w', encoding='utf-8') as f:
            f.write(content)
        if key not in known:
            index.append({'id': key, 'file': key + '.svg', 'title': title, 'group': group})
    order = ['海报', '论文', '图表', '演示', '社交']
    index.sort(key=lambda t: order.index(t['group']) if t['group'] in order else 99)
    with open(index_path, 'w', encoding='utf-8') as f:
        json.dump(index, f, ensure_ascii=False, indent='\t')
        f.write('\n')
    print(f'{len(T)} generated, {len(index)} templates in total')


if __name__ == '__main__':
    main()
