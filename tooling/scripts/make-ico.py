#!/usr/bin/env python3
"""Assemble a Windows .ico from PNGs that are already the right sizes.

ImageMagick is the usual way to do this, and generate-icons.sh skipped the
Windows icon entirely when it was missing -- which meant the Windows build kept
whatever icon it had, silently, on every machine without ImageMagick.

An .ico is a directory of images, and since Vista each entry may simply be a
PNG. So the only thing a converter is really needed for is resizing, and sips
(which the icon script already requires) does that. This just writes the
container.

    python3 make-ico.py OUT.ico 16.png 32.png 48.png ...
"""

import struct
import sys
from pathlib import Path

ICONDIR = "<HHH"        # reserved, type, count
ICONDIRENTRY = "<BBBBHHII"  # w, h, colours, reserved, planes, bpp, size, offset


def main(argv):
    if len(argv) < 3:
        print(__doc__, file=sys.stderr)
        return 2

    out = Path(argv[1])
    pngs = [Path(p) for p in argv[2:]]
    images = []
    for png in pngs:
        if not png.is_file():
            print(f"missing: {png}", file=sys.stderr)
            return 1
        data = png.read_bytes()
        if data[:8] != b"\x89PNG\r\n\x1a\n":
            print(f"not a PNG: {png}", file=sys.stderr)
            return 1
        # IHDR is always the first chunk: length(4) type(4) width(4) height(4)
        width, height = struct.unpack(">II", data[16:24])
        images.append((width, height, data))

    # Largest last is conventional; Windows picks by size either way
    images.sort(key=lambda i: i[0])

    header = struct.pack(ICONDIR, 0, 1, len(images))
    offset = len(header) + len(images) * struct.calcsize(ICONDIRENTRY)

    entries = []
    for width, height, data in images:
        if width > 256 or height > 256:
            print(f"too large for an .ico: {width}x{height}", file=sys.stderr)
            return 1
        # 256 is stored as 0 -- the field is one byte
        entries.append(struct.pack(
            ICONDIRENTRY,
            0 if width == 256 else width,
            0 if height == 256 else height,
            0, 0, 1, 32,
            len(data), offset))
        offset += len(data)

    out.write_bytes(header + b"".join(entries) + b"".join(d for _, _, d in images))
    sizes = ", ".join(f"{w}x{h}" for w, h, _ in images)
    print(f"Wrote {out} ({sizes})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
