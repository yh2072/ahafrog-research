"""Drawing kit for the README's interface animations.

Each scene is an SVG drawn to look like the app, animated with SMIL so it
plays inside an <img> on GitHub. The app's own UI face (LXGW WenKai, SIL OFL)
is embedded, cut down to the glyphs each file uses. Colours come from
features/capture/shared/theme/af-tokens.css.

Rendering with freeze=<seconds> draws the scene as it stands at that moment,
with no animation, which is how the frames are checked.
"""

import base64
import contextlib
import io
import os
from xml.sax.saxutils import escape

from fontTools import subset
from fontTools.ttLib import TTFont
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FONTS = {
	'r': os.path.join(ROOT, 'platform/resource/fonts/lxgw-wenkai-regular.ttf'),
	'm': os.path.join(ROOT, 'platform/resource/fonts/lxgw-wenkai-medium.ttf'),
}
MASCOT = os.path.join(ROOT, 'platform/chrome/skin/default/zotero/mascot')

INK = '#1e2430'
INK2 = '#4a5363'
FAINT = '#7b8494'
LINE = '#dde3ec'
LINE2 = '#c3ccd9'
PAGE = '#f7f9fc'
PANEL = '#eef2f7'
SIDE = '#e5f0fa'
WHITE = '#ffffff'
SKY, SKY_S, SKY_I = '#7fb9e6', '#e5f0fa', '#2b6a9b'
BUTTER, BUTTER_S, BUTTER_I = '#f4d77a', '#fcf4d9', '#7f5f00'
PINK, PINK_S, PINK_I = '#f98ba9', '#fee5ec', '#b8325c'
LAV, LAV_S, LAV_I = '#d6beea', '#f3ecfa', '#6e4a9e'
MATCHA, MATCHA_S, MATCHA_I = '#b7c96a', '#eef3da', '#556a12'
TANG, TANG_S, TANG_I = '#ff8f45', '#ffeadb', '#a84a08'

W = 960
H = 600

_metrics = {}


def _font_metrics(weight):
	if weight not in _metrics:
		font = TTFont(FONTS[weight], lazy=True)
		_metrics[weight] = (font.getBestCmap(), font['hmtx'].metrics, font['head'].unitsPerEm)
	return _metrics[weight]


def measure(text, size, weight='r'):
	cmap, hmtx, upm = _font_metrics(weight)
	total = 0
	for ch in text:
		glyph = cmap.get(ord(ch))
		total += hmtx[glyph][0] if glyph else (upm if ord(ch) > 0x2e80 else upm // 2)
	return total * size / upm


def wrap(text, width, size, weight='r'):
	"""Greedy wrap: Latin text breaks at spaces, CJK anywhere."""
	lines = []
	for para in text.split('\n'):
		tokens = []
		word = ''
		for ch in para:
			if ord(ch) > 0x2e80:
				if word:
					tokens.append(word)
					word = ''
				tokens.append(ch)
			elif ch == ' ':
				tokens.append(word + ' ')
				word = ''
			else:
				word += ch
		if word:
			tokens.append(word)
		line = ''
		for token in tokens:
			if line and measure((line + token).rstrip(), size, weight) > width:
				# Closing punctuation never starts a line
				if token[0] in '，。、；：？！）】》”’':
					line += token
					continue
				lines.append(line.rstrip())
				line = token.lstrip()
			else:
				line += token
		lines.append(line.rstrip())
	return lines


def _num(v):
	return f'{v:.2f}'.rstrip('0').rstrip('.') if isinstance(v, float) else str(v)


class Scene:
	def __init__(self, lang, duration=14.0, freeze=None, width=W, height=H):
		self.lang = lang
		self.dur = float(duration)
		self.freeze = freeze
		self.w = width
		self.h = height
		self.out = []
		self.defs = []
		self.glyphs = {'r': set(), 'm': set()}
		self._ids = 0
		self._images = {}

	def t(self, en, zh):
		return zh if self.lang == 'zh' else en

	def uid(self, prefix='i'):
		self._ids += 1
		return f'{prefix}{self._ids}'

	def add(self, s):
		self.out.append(s)

	# -- primitives -------------------------------------------------------

	def rect(self, x, y, w, h, r=0, fill=WHITE, stroke=None, sw=1, dash=None, opacity=None, filt=None):
		a = f'<rect x="{_num(x)}" y="{_num(y)}" width="{_num(w)}" height="{_num(h)}" fill="{fill}"'
		if r:
			a += f' rx="{_num(r)}"'
		if stroke:
			a += f' stroke="{stroke}" stroke-width="{sw}"'
		if dash:
			a += f' stroke-dasharray="{dash}"'
		if opacity is not None:
			a += f' opacity="{opacity}"'
		if filt:
			a += f' filter="url(#{filt})"'
		self.add(a + '/>')

	def card(self, x, y, w, h, r=12, fill=WHITE, stroke=LINE, shadow=True):
		self.rect(x, y, w, h, r, fill, stroke, filt='sh' if shadow else None)

	def line(self, x1, y1, x2, y2, color=LINE, sw=1, dash=None, cap='butt'):
		a = (f'<line x1="{_num(x1)}" y1="{_num(y1)}" x2="{_num(x2)}" y2="{_num(y2)}" stroke="{color}" '
			f'stroke-width="{sw}" stroke-linecap="{cap}"')
		if dash:
			a += f' stroke-dasharray="{dash}"'
		self.add(a + '/>')

	def circle(self, cx, cy, r, fill=SKY, stroke=None, sw=1):
		a = f'<circle cx="{_num(cx)}" cy="{_num(cy)}" r="{_num(r)}" fill="{fill}"'
		if stroke:
			a += f' stroke="{stroke}" stroke-width="{sw}"'
		self.add(a + '/>')

	def path(self, d, fill='none', stroke=None, sw=1.5, opacity=None):
		a = f'<path d="{d}" fill="{fill}"'
		if stroke:
			a += f' stroke="{stroke}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round"'
		if opacity is not None:
			a += f' opacity="{opacity}"'
		self.add(a + '/>')

	def text(self, x, y, s, size=13, color=INK, weight='r', anchor='start', mono=False, italic=False):
		if mono:
			family = 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace'
		else:
			family = f'af{weight},-apple-system,PingFang SC,Microsoft YaHei,sans-serif'
			self.glyphs[weight].update(s)
		a = f'<text x="{_num(x)}" y="{_num(y)}" font-size="{size}" fill="{color}" font-family="{family}"'
		if anchor != 'start':
			a += f' text-anchor="{anchor}"'
		if italic:
			a += ' font-style="italic"'
		self.add(a + f' xml:space="preserve">{escape(s)}</text>')

	def para(self, x, y, s, width, size=13, lh=None, color=INK, weight='r', max_lines=None):
		"""Wrapped text from baseline y; returns the y after the last line."""
		lh = lh or size * 1.55
		lines = wrap(s, width, size, weight)
		if max_lines:
			lines = lines[:max_lines]
		for i, line in enumerate(lines):
			self.text(x, y + i * lh, line, size, color, weight)
		return y + len(lines) * lh

	def pill(self, x, y, label, h=26, fill=WHITE, stroke=LINE, color=INK, size=12.5, pad=12,
			icon=None, icon_fill=None, icon_color=None, weight='r', w=None):
		extra = (h - 4 if icon else 0)
		width = w or measure(label, size, weight) + pad * 2 + extra
		self.rect(x, y, width, h, h / 2, fill, stroke)
		tx = x + pad
		if icon:
			if icon_fill:
				self.circle(x + h / 2, y + h / 2, h / 2 - 4, icon_fill)
			self.icon(icon, x + h / 2 - 6.5, y + h / 2 - 6.5, 13, icon_color or color)
			tx = x + h + 2
		if w:
			self.text(x + width / 2 + (extra / 2 if icon else 0), y + h / 2 + size * 0.36, label, size, color, weight, 'middle')
		else:
			self.text(tx, y + h / 2 + size * 0.36, label, size, color, weight)
		return width

	def button(self, x, y, label, primary=False, **kw):
		if primary:
			kw.setdefault('fill', SKY)
			kw.setdefault('stroke', SKY)
		return self.pill(x, y, label, **kw)

	def badge(self, x, y, label, fill=SKY_S, color=SKY_I, size=10.5):
		width = measure(label, size) + 12
		self.rect(x, y, width, 17, 5, fill)
		self.text(x + 6, y + 12.3, label, size, color)
		return width

	def checkbox(self, x, y, on=False, size=13):
		self.rect(x, y, size, size, 3.5, SKY if on else WHITE, SKY if on else LINE2)
		if on:
			self.path(f'M{x + 3} {y + size / 2}l{size * .2} {size * .2}l{size * .34} -{size * .38}', stroke=INK, sw=1.6)

	def icon(self, name, x, y, size=14, color=INK2):
		d = ICONS[name]
		self.add(f'<g transform="translate({_num(x)} {_num(y)}) scale({size / 16:.4f})" fill="none" '
			f'stroke="{color}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">'
			f'<path d="{d}"/></g>')

	def image(self, key, data_uri, x, y, w, h):
		self.add(f'<image x="{_num(x)}" y="{_num(y)}" width="{_num(w)}" height="{_num(h)}" href="{data_uri}"/>')

	def frog(self, x, y, mood='idle', size=64, animate=True):
		"""The mascot, stepping through its sprite sheet."""
		sheet = Image.open(os.path.join(MASCOT, mood + '.png')).convert('RGBA')
		frames = sheet.width // 64
		step = max(1, frames // 12)
		picks = list(range(0, frames, step))[:12]
		strip = Image.new('RGBA', (64 * len(picks), 80))
		for i, f in enumerate(picks):
			strip.paste(sheet.crop((f * 64, 0, f * 64 + 64, 80)), (i * 64, 0))
		buf = io.BytesIO()
		strip.save(buf, 'PNG', optimize=True)
		uri = 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()
		k = size / 64
		clip = self.uid('fc')
		self.defs.append(f'<clipPath id="{clip}"><rect x="{_num(x)}" y="{_num(y)}" width="{_num(size)}" height="{_num(80 * k)}"/></clipPath>')
		self.add(f'<g clip-path="url(#{clip})"><g>')
		self.add(f'<image x="{_num(x)}" y="{_num(y)}" width="{_num(64 * k * len(picks))}" height="{_num(80 * k)}" '
			f'href="{uri}" preserveAspectRatio="none" style="image-rendering:pixelated"/>')
		if animate and self.freeze is None:
			values = ';'.join(f'{-i * size:.1f} 0' for i in range(len(picks)))
			self.add(f'<animateTransform attributeName="transform" type="translate" calcMode="discrete" '
				f'values="{values}" dur="{len(picks) * 0.14:.2f}s" repeatCount="indefinite"/>')
		self.add('</g></g>')

	# -- time -------------------------------------------------------------

	def _frac(self, t):
		return max(0.0, min(1.0, t / self.dur))

	def _opacity_at(self, a, b, fade, t):
		if t < a or (b is not None and t >= b):
			return 0
		return min(1, (t - a) / fade) if fade and a > 0 else 1

	@contextlib.contextmanager
	def during(self, a, b=None, fade=0.3):
		"""Content visible from second a to second b (None: to the end)."""
		if self.freeze is not None:
			start = len(self.out)
			yield
			if self._opacity_at(a, b, fade, self.freeze) <= 0:
				del self.out[start:]
			return
		pts = [(0, 1 if a <= 0 else 0)]
		if a > 0:
			pts += [(a, 0), (min(a + fade, self.dur), 1)]
		if b is not None and b < self.dur:
			pts += [(b, 1), (min(b + fade, self.dur), 0), (self.dur, 0)]
		else:
			pts += [(self.dur, 1)]
		self.add(f'<g opacity="{pts[0][1]}">')
		self.add(self._anim('opacity', pts))
		yield
		self.add('</g>')

	def _anim(self, attr, pts):
		times = []
		values = []
		last = -1
		for t, v in pts:
			f = max(self._frac(t), last)
			times.append(f'{f:.4f}')
			values.append(_num(v))
			last = f
		return (f'<animate attributeName="{attr}" values="{";".join(values)}" keyTimes="{";".join(times)}" '
			f'dur="{self.dur}s" repeatCount="indefinite"/>')

	@contextlib.contextmanager
	def moving(self, frames):
		"""Translate content along [(second, dx, dy), ...], easing between."""
		def at(t):
			prev = frames[0]
			for f in frames:
				if f[0] >= t:
					if f[0] == prev[0]:
						return f[1], f[2]
					k = (t - prev[0]) / (f[0] - prev[0])
					k = k * k * (3 - 2 * k)
					return prev[1] + (f[1] - prev[1]) * k, prev[2] + (f[2] - prev[2]) * k
				prev = f
			return frames[-1][1], frames[-1][2]
		if self.freeze is not None:
			dx, dy = at(self.freeze)
			self.add(f'<g transform="translate({dx:.1f} {dy:.1f})">')
			yield
			self.add('</g>')
			return
		pts = [(0, frames[0][1], frames[0][2])] + list(frames) + [(self.dur, frames[-1][1], frames[-1][2])]
		self.add('<g>')
		times, values, splines, last = [], [], [], -1
		for t, dx, dy in pts:
			f = max(self._frac(t), last)
			times.append(f'{f:.4f}')
			values.append(f'{_num(float(dx))} {_num(float(dy))}')
			last = f
		splines = ';'.join(['0.4 0 0.6 1'] * (len(times) - 1))
		self.add(f'<animateTransform attributeName="transform" type="translate" calcMode="spline" '
			f'values="{";".join(values)}" keyTimes="{";".join(times)}" keySplines="{splines}" '
			f'dur="{self.dur}s" repeatCount="indefinite"/>')
		yield
		self.add('</g>')

	def grow(self, x, y, h, w, a, b, fill=SKY, r=0, opacity=None):
		"""A bar or highlight that widens from 0 to w between seconds a and b."""
		if self.freeze is not None:
			k = max(0, min(1, (self.freeze - a) / max(b - a, 0.001)))
			if k > 0:
				self.rect(x, y, w * k, h, r, fill, opacity=opacity)
			return
		op = f' opacity="{opacity}"' if opacity is not None else ''
		self.add(f'<rect x="{_num(x)}" y="{_num(y)}" width="0" height="{_num(h)}" rx="{r}" fill="{fill}"{op}>'
			+ self._anim('width', [(0, 0), (a, 0), (b, float(w)), (self.dur, float(w))]) + '</rect>')

	def typed(self, x, y, s, a, b, size=13, color=INK, weight='r', width=None, lh=None, caret=False, mono=False):
		"""Text that writes itself between seconds a and b, line by line."""
		lh = lh or size * 1.6
		lines = wrap(s, width, size, weight) if width else s.split('\n')
		total = sum(max(len(line), 1) for line in lines)
		t = a
		for i, line in enumerate(lines):
			share = (b - a) * max(len(line), 1) / total
			lw = (len(line) * size * 0.6 if mono else measure(line, size, weight)) + 4
			ly = y + i * lh
			if self.freeze is not None:
				k = max(0, min(1, (self.freeze - t) / share))
				if k > 0:
					n = max(1, round(len(line) * k))
					self.text(x, ly, line[:n], size, color, weight, mono=mono)
			else:
				clip = self.uid('tc')
				self.defs.append(f'<clipPath id="{clip}"><rect x="{_num(x - 1)}" y="{_num(ly - size)}" width="0" height="{_num(size * 1.4)}">'
					+ self._anim('width', [(0, 0), (t, 0), (t + share, float(lw)), (self.dur, float(lw))])
					+ '</rect></clipPath>')
				self.add(f'<g clip-path="url(#{clip})">')
				self.text(x, ly, line, size, color, weight, mono=mono)
				self.add('</g>')
			t += share
		return y + len(lines) * lh

	def cursor(self, path, clicks=()):
		"""The pointer: path is [(second, x, y), ...]; clicks ripple."""
		for t in clicks:
			x, y = None, None
			for pt, px, py in path:
				if pt <= t:
					x, y = px, py
			if self.freeze is not None:
				if t <= self.freeze < t + 0.45:
					self.circle(x, y, 13, 'none', SKY_I, 2)
				continue
			self.add(f'<circle cx="{x}" cy="{y}" r="4" fill="none" stroke="{SKY_I}" stroke-width="2" opacity="0">'
				+ self._anim('r', [(0, 4), (t, 4), (t + 0.45, 20), (self.dur, 20)])
				+ self._anim('opacity', [(0, 0), (t, 0), (t + 0.02, 0.9), (t + 0.45, 0), (self.dur, 0)])
				+ '</circle>')
		with self.moving(path):
			self.add('<path d="M0 0L0 17L4.4 13L7.4 19.6L10.4 18.3L7.5 11.9L13.4 11.7Z" fill="#fff" '
				f'stroke="{INK}" stroke-width="1.2" stroke-linejoin="round"/>')

	def captions(self, steps, y=None):
		"""The strip under the window saying what is happening: [(second, text)]."""
		y = y if y is not None else self.h - 34
		for i, (start, label) in enumerate(steps):
			end = steps[i + 1][0] if i + 1 < len(steps) else None
			with self.during(start, end, 0.2):
				size = 14
				width = measure(label, size, 'm') + 54
				x = (self.w - width) / 2
				self.rect(x, y, width, 28, 14, INK)
				self.circle(x + 15, y + 14, 9, SKY)
				self.text(x + 15, y + 18.4, str(i + 1), 11.5, INK, 'm', 'middle')
				self.text(x + 32, y + 19, label, size, WHITE, 'm')

	# -- the app's chrome ---------------------------------------------------

	def window(self, tabs, bottom=44):
		"""Draw the app window; returns the content box (x, y, w, h).

		tabs: [(icon, label, active)]
		"""
		x, y, w, h = 8, 8, self.w - 16, self.h - 16 - bottom
		self.rect(x, y, w, h, 12, PAGE, LINE2, filt='sh')
		self.add(f'<path d="M{x} {y + 34}V{y + 12}Q{x} {y} {x + 12} {y}H{x + w - 12}Q{x + w} {y} {x + w} {y + 12}V{y + 34}Z" fill="{PANEL}"/>')
		self.line(x, y + 34, x + w, y + 34)
		for i, color in enumerate(['#ff5f57', '#febc2e', '#28c840']):
			self.circle(x + 18 + i * 17, y + 17, 5.5, color)
		tx = x + 74
		for icon, label, active in tabs:
			tw = min(190, measure(label, 12.5) + 50)
			if active:
				self.rect(tx, y + 6, tw, 28, 9, PAGE, LINE)
				self.rect(tx + 1, y + 30, tw - 2, 6, 0, PAGE)
			self.icon(icon, tx + 11, y + 13, 13, SKY_I if active else FAINT)
			self.text(tx + 30, y + 24.5, label, 12.5, INK if active else FAINT)
			tx += tw + 6
		self.icon('home', x + w - 52, y + 11, 13, FAINT)
		self.icon('sync', x + w - 26, y + 11, 13, FAINT)
		return x, y + 35, w, h - 35

	# -- output ---------------------------------------------------------------

	def _font_face(self, weight):
		if not self.glyphs[weight]:
			return ''
		options = subset.Options()
		options.flavor = 'woff'
		options.layout_features = ['kern']
		options.name_IDs = []
		options.name_languages = []
		options.notdef_outline = True
		options.hinting = False
		options.desubroutinize = True
		font = subset.load_font(FONTS[weight], options)
		subsetter = subset.Subsetter(options)
		subsetter.populate(text=''.join(sorted(self.glyphs[weight])) + ' 0123456789')
		subsetter.subset(font)
		buf = io.BytesIO()
		subset.save_font(font, buf, options)
		data = base64.b64encode(buf.getvalue()).decode()
		return f'@font-face{{font-family:af{weight};src:url(data:font/woff;base64,{data}) format("woff")}}'

	def render(self, title):
		shadow = ('<filter id="sh" x="-20%" y="-20%" width="140%" height="150%">'
			'<feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="#162238" flood-opacity=".10"/></filter>')
		style = self._font_face('r') + self._font_face('m')
		return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" width="{self.w}" height="{self.h}" role="img">'
			f'<title>{escape(title)}</title><style>{style}</style><defs>{shadow}{"".join(self.defs)}</defs>'
			+ ''.join(self.out) + '</svg>')


ICONS = {
	'home': 'M2 7.5L8 2.5l6 5M3.5 6.8V13.5h9V6.8M6.5 13.5v-4h3v4',
	'sync': 'M13 6.5A5.2 5.2 0 0 0 3.6 5M3 9.5A5.2 5.2 0 0 0 12.4 11M3.4 2.2v3h3M12.6 13.8v-3h-3',
	'folder': 'M1.8 4.2h4.4l1.4 1.6h6.6v7.4H1.8z',
	'doc': 'M3.5 1.8h6l3 3v9.4h-9zM9.2 2v3.2h3.2M5.5 8h5M5.5 10.5h5',
	'pdf': 'M3.5 1.8h6l3 3v9.4h-9zM9.2 2v3.2h3.2M5.5 11.5c2-1 3-5 2.2-5s.1 4 2.8 4',
	'search': 'M7 2.2a4.8 4.8 0 1 1 0 9.6a4.8 4.8 0 0 1 0-9.6M10.5 10.5l3.5 3.5',
	'note': 'M2.8 13.2l1-3.4 7-7a1.5 1.5 0 0 1 2.4 2.4l-7 7zM9.6 4l2.4 2.4',
	'canvas': 'M2 2.5h5v5H2zM9 8.5h5v5H9zM11.5 2l3 5h-6zM4.5 9a2.6 2.6 0 1 1 0 5.2a2.6 2.6 0 0 1 0-5.2',
	'pen': 'M3 13l1.2-4L11 2.2l2.8 2.8L7 11.8zM3 13l3-1',
	'code': 'M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5M9 3l-2 10',
	'globe': 'M8 1.8a6.2 6.2 0 1 1 0 12.4a6.2 6.2 0 0 1 0-12.4M1.8 8h12.4M8 1.8c-4 4-4 8.4 0 12.4c4-4 4-8.4 0-12.4',
	'spark': 'M7 2l1.3 3.7L12 7l-3.7 1.3L7 12L5.7 8.3L2 7l3.7-1.3zM12.5 10.5v4M10.5 12.5h4',
	'bot': 'M3 6h10v7H3zM8 6V3M8 3a1 1 0 1 1 0-.1M5.8 9.2v.2M10.2 9.2v.2M1.5 8.5v2M14.5 8.5v2',
	'more': 'M3.2 8h.1M8 8h.1M12.8 8h.1',
	'x': 'M4 4l8 8M12 4l-8 8',
	'plus': 'M8 3v10M3 8h10',
	'chevron': 'M5.5 3.5L10 8l-4.5 4.5',
	'down': 'M3.5 5.5L8 10l4.5-4.5',
	'check': 'M3 8.5l3.2 3.2L13 4.5',
	'play': 'M5 3l8 5l-8 5z',
	'upload': 'M8 11V3M4.8 6L8 2.8L11.2 6M3 13.5h10',
	'download': 'M8 3v8M4.8 8L8 11.2L11.2 8M3 13.5h10',
	'chat': 'M2.2 3h11.6v8H8l-3.2 2.6V11H2.2zM8 5.2v3.6M6.2 7h3.6',
	'image': 'M2 3h12v10H2zM2 11l3.5-3.5l3 3l2-2l3.5 3.5M10.8 5.6v.2',
	'quote': 'M3 5h4v4q0 2-3 2.5M9 5h4v4q0 2-3 2.5',
	'book': 'M8 4C6 2.5 3.5 2.5 2 3.2v9.4c1.5-.7 4-.7 6 .8c2-1.5 4.5-1.5 6-.8V3.2C12.5 2.5 10 2.5 8 4zM8 4v9.4',
	'gear': 'M8 5.4a2.6 2.6 0 1 1 0 5.2a2.6 2.6 0 0 1 0-5.2M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6L5 5M11 11l1.4 1.4M3.6 12.4L5 11M11 5l1.4-1.4',
	'tag': 'M2.5 2.5h5l6 6l-5 5l-6-6zM5.2 5.2v.2',
	'list': 'M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.1M2.5 8h.1M2.5 12h.1',
	'eye': 'M1.5 8q6.5-8 13 0q-6.5 8-13 0zM8 6a2 2 0 1 1 0 4a2 2 0 0 1 0-4',
	'link': 'M6.5 9.5l3-3M7 4.8l1.6-1.6a2.8 2.8 0 0 1 4 4L11 8.8M9 11.2l-1.6 1.6a2.8 2.8 0 0 1-4-4L5 7.2',
	'terminal': 'M1.8 3h12.4v10H1.8zM4 6l2.4 2L4 10M8 10.5h4',
	'sound': 'M2.5 6h2.5L8.5 3v10L5 10H2.5zM11 5.5q2 2.5 0 5M13 3.8q3.2 4.2 0 8.4',
	'flag': 'M3.5 14V2.5h9l-2 3.2l2 3.2h-9',
}
