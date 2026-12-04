#!/usr/bin/env python3
"""Fail if any custom element's parseXULToFragment markup is not well-formed XML.

    python3 tooling/scripts/check-xul-markup.py

A malformed template (most often "--" inside an XML comment, which is legal in
JS comments and HTML but not XML) throws "not well-formed XML" from
customElements.js at runtime and takes the whole element down -- the home
screen went blank twice that way. This finds it before a build ships it.
"""
import glob, os, re, sys, xml.dom.minidom

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
bad = 0
files = glob.glob(os.path.join(ROOT, 'features', '**', '*.js'), recursive=True) \
    + glob.glob(os.path.join(ROOT, 'platform', 'chrome', 'content', 'zotero', 'elements', '*.js'))
for path in files:
    if 'node_modules' in path or '/build/' in path or '/shell' in path:
        continue
    src = open(path, encoding='utf-8').read()
    for m in re.finditer(r'parseXULToFragment\(`(.*?)`', src, re.S):
        markup = m.group(1)
        if '${' in markup:
            continue
        try:
            xml.dom.minidom.parseString(
                '<root xmlns="http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul" '
                'xmlns:html="http://www.w3.org/1999/xhtml">' + re.sub(r'&[a-zA-Z.]+;', '', markup) + '</root>')
        except Exception as e:
            line = src[:m.start()].count('\n') + 1
            print(f'{os.path.relpath(path, ROOT)}:{line}: {e}')
            bad += 1
sys.exit(1 if bad else 0)
