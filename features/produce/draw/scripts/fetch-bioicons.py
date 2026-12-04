#!/usr/bin/env python3
"""Fetch the Bioicons scientific illustration library into vendor/bioicons/.

    python3 features/produce/draw/scripts/fetch-bioicons.py

Not part of the build: the icons are fetched once and vendored (vendor/ is
git-ignored; the build skips the set when it is absent). What it keeps:

  - every icon whose licence permits use in a paper without obligations on
    the figure itself: CC0, CC-BY 3.0/4.0, MIT, BSD. CC-BY-SA is skipped --
    share-alike would extend to a figure that uses the icon.
  - vector only: files that embed a bitmap (<image>) or are over 300 KB are
    skipped; they are pictures dressed as icons and blow up the bundle.

The upstream icons.json names author folders inconsistently (EwaOz / Ewa-Oz /
ewaoz), so files are located through the repository tree, keyed on licence,
category and file name.
"""

import concurrent.futures as cf
import json
import os
import re
import subprocess
import urllib.parse
import urllib.request

REPO = 'duerrsimon/bioicons'
RAW = f'https://raw.githubusercontent.com/{REPO}/main/'
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'vendor', 'bioicons')
MAX_BYTES = 300 * 1024


def get(url):
    return urllib.request.urlopen(url, timeout=120).read()


def clean(svg):
    """Drop editor bookkeeping; keep geometry as drawn."""
    svg = re.sub(r'<!--.*?-->', '', svg, flags=re.S)
    svg = re.sub(r'<\?xml[^>]*\?>', '', svg)
    svg = re.sub(r'<metadata\b.*?</metadata>', '', svg, flags=re.S)
    svg = re.sub(r'</?(?:sodipodi|inkscape):[^>]*>', '', svg)
    svg = re.sub(r'\s(?:sodipodi|inkscape):[\w-]+="[^"]*"', '', svg)
    svg = re.sub(r'(-?\d+\.\d{3,})', lambda m: ('%.2f' % float(m.group(1))).rstrip('0').rstrip('.'), svg)
    return re.sub(r'>\s+<', '><', svg).strip()


def main():
    os.makedirs(os.path.join(OUT, 'svg'), exist_ok=True)
    index = json.loads(get(RAW + 'static/icons/icons.json'))
    with open(os.path.join(OUT, 'icons.json'), 'w') as f:
        json.dump(index, f)
    tree = json.loads(get(f'https://api.github.com/repos/{REPO}/git/trees/main?recursive=1'))
    real = {}
    for t in tree['tree']:
        parts = t['path'].split('/')
        if len(parts) == 6 and parts[0] == 'static' and parts[-1].endswith('.svg'):
            real.setdefault((parts[2], parts[3], parts[5][:-4].lower()), t['path'])

    def fetch(x):
        if x['license'].startswith('cc-by-sa'):
            return 'share-alike'
        path = real.get((x['license'], x['category'], x['name'].lower()))
        if not path:
            return 'missing'
        try:
            data = get(RAW + urllib.parse.quote(path))
        except Exception:
            return 'failed'
        if len(data) > MAX_BYTES:
            return 'too-big'
        if b'<image' in data:
            return 'raster'
        name = f"{x['license']}__{x['category']}__{x['author']}__{x['name']}.svg"
        target = os.path.join(OUT, 'svg', name)
        with open(target, 'w', encoding='utf-8') as f:
            f.write(clean(data.decode('utf-8', 'replace')))
        if subprocess.run(['xmllint', '--noout', target], capture_output=True).returncode:
            os.remove(target)
            return 'invalid'
        return 'ok'

    stats = {}
    with cf.ThreadPoolExecutor(8) as pool:
        for status in pool.map(fetch, index):
            stats[status] = stats.get(status, 0) + 1
    print(stats)


if __name__ == '__main__':
    main()
