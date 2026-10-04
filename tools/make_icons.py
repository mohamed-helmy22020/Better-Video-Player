#!/usr/bin/env python3
"""Generate the extension PNG icons (no third-party deps).

Draws a rounded square with a play glyph, 4x supersampled for smooth edges.
Run:  python3 tools/make_icons.py
"""

import os
import struct
import zlib

SS = 4  # supersampling factor

BG_TOP = (0x22, 0x27, 0x30)
BG_BOTTOM = (0x14, 0x17, 0x1D)
ACCENT = (0x4C, 0x8D, 0xFF)
ACCENT_2 = (0x7F, 0xB2, 0xFF)


def write_png(path, width, height, pixels):
    raw = b"".join(b"\x00" + bytes(pixels[y]) for y in range(height))

    def chunk(tag, data):
        out = struct.pack(">I", len(data)) + tag + data
        return out + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")

    with open(path, "wb") as fh:
        fh.write(png)


def inside_rounded_rect(x, y, w, h, r):
    if x < 0 or y < 0 or x > w or y > h:
        return False
    cx = min(max(x, r), w - r)
    cy = min(max(y, r), h - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def inside_triangle(px, py, a, b, c):
    def sign(p1, p2, p3):
        return (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1])

    d1 = sign((px, py), a, b)
    d2 = sign((px, py), b, c)
    d3 = sign((px, py), c, a)
    has_neg = d1 < 0 or d2 < 0 or d3 < 0
    has_pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (has_neg and has_pos)


def render(size):
    big = size * SS
    radius = 0.22 * big

    # Play glyph, slightly right of centre so it looks optically centred.
    a = (0.34 * big, 0.21 * big)
    b = (0.34 * big, 0.79 * big)
    c = (0.82 * big, 0.50 * big)

    # Render the supersampled grid once, then box-filter it down.
    rows = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            acc = [0.0, 0.0, 0.0, 0.0]
            for sy in range(SS):
                py = y * SS + sy + 0.5
                for sx in range(SS):
                    px = x * SS + sx + 0.5

                    if not inside_rounded_rect(px, py, big, big, radius):
                        continue

                    t = py / big
                    color = [
                        BG_TOP[i] + (BG_BOTTOM[i] - BG_TOP[i]) * t for i in range(3)
                    ]
                    alpha = 1.0

                    if inside_triangle(px, py, a, b, c):
                        tt = (px / big - 0.34) / 0.48
                        color = [
                            ACCENT[i] + (ACCENT_2[i] - ACCENT[i]) * tt for i in range(3)
                        ]
                        alpha = 1.0

                    acc[0] += color[0] * alpha
                    acc[1] += color[1] * alpha
                    acc[2] += color[2] * alpha
                    acc[3] += alpha

            n = SS * SS
            if acc[3] == 0:
                row += bytes((0, 0, 0, 0))
            else:
                cover = acc[3] / n
                row += bytes(
                    (
                        int(round(acc[0] / acc[3])),
                        int(round(acc[1] / acc[3])),
                        int(round(acc[2] / acc[3])),
                        int(round(cover * 255)),
                    )
                )
        rows.append(row)
    return rows


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out = os.path.join(root, "icons")
    os.makedirs(out, exist_ok=True)
    for size in (16, 32, 48, 128):
        path = os.path.join(out, f"icon{size}.png")
        write_png(path, size, size, render(size))
        print("wrote", path)


if __name__ == "__main__":
    main()