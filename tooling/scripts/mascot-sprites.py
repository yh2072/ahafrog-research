#!/usr/bin/env python3
"""Bring the aha-ip frog sprites into the app with a transparent ground.

The aha-ip kit renders every frame on its
paper colour with a ground line and a contact shadow, which looks right on its
own page and like a beige card on ours, worst in dark mode. The art is palette
pixel art, so this is exact, not a matte:

  paper and ground line  -> transparent
  contact shadow         -> the ink at 22% alpha, so it reads on any ground

Usage: tooling/scripts/mascot-sprites.py [kit sprites dir] [out dir]
"""
import json
import shutil
import os
import sys
from pathlib import Path

from PIL import Image

KIT = Path(sys.argv[1] if len(sys.argv) > 1 else
           os.environ.get('AHA_IP_SPRITES', 'aha-ip/docs/sprites'))
OUT = Path(sys.argv[2] if len(sys.argv) > 2 else
           Path(__file__).resolve().parents[2] / 'platform/chrome/skin/default/zotero/mascot')
MOODS = ['idle', 'aha', 'excited', 'happy', 'crying', 'sad', 'walk_left', 'walk_right']

# From aha-ip src/core.js: PAL.paper, PAL.ink, and mixCol(paper, ink, k)
PAPER = (0xF6, 0xF1, 0xE8)
INK = (0x2B, 0x22, 0x33)


def mix(a, b, k):
    return tuple(round(a[i] + (b[i] - a[i]) * k) for i in range(3))


GROUND = mix(PAPER, INK, .14)   # anims.js stage(): the ground line
SHADOW = mix(PAPER, INK, .3)    # anims.js shadow(): under the feet

OUT.mkdir(parents=True, exist_ok=True)
for mood in MOODS:
    img = Image.open(KIT / f'{mood}.png').convert('RGBA')
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if (r, g, b) in (PAPER, GROUND):
                px[x, y] = (0, 0, 0, 0)
            elif (r, g, b) == SHADOW:
                px[x, y] = INK + (56,)
    img.save(OUT / f'{mood}.png', optimize=True)
    shutil.copyfile(KIT / f'{mood}.json', OUT / f'{mood}.json')
    meta = json.loads((KIT / f'{mood}.json').read_text())
    print(f'{mood}: {meta["frames"]} frames')
