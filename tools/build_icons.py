"""Draws the app icon, a weight stack with a blue pin, with no extra packages."""
import os
import struct
import zlib

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "icons")
BG, LIT, DIM, BLUE = (14, 15, 17), (244, 245, 247), (74, 79, 88), (43, 116, 255)
SS = 4  # supersampling

# (x0, y0, x1, y1, corner radius, colour) on a 100 x 100 canvas
SHAPES = [(22, 21 + i * 12, 68, 30 + i * 12, 2.4, LIT if i < 3 else DIM) for i in range(5)]
SHAPES += [(54, 47, 80, 52, 2.5, BLUE), (73.5, 42, 88.5, 57, 7.5, BLUE)]


def colour(x, y):
    c = BG
    for x0, y0, x1, y1, r, col in SHAPES:
        if x0 <= x <= x1 and y0 <= y <= y1:
            dx = max(x0 + r - x, x - (x1 - r), 0)
            dy = max(y0 + r - y, y - (y1 - r), 0)
            if dx * dx + dy * dy <= r * r:
                c = col
    return c


def png(size):
    k = 100 / (size * SS)
    raw = bytearray()
    for py in range(size):
        raw.append(0)
        for px in range(size):
            t = [0, 0, 0]
            for sy in range(SS):
                for sx in range(SS):
                    for i, v in enumerate(colour((px * SS + sx + .5) * k, (py * SS + sy + .5) * k)):
                        t[i] += v
            raw += bytes(round(v / SS ** 2) for v in t)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b""))


os.makedirs(OUT, exist_ok=True)
for s in (180, 192, 512):
    with open(os.path.join(OUT, f"icon-{s}.png"), "wb") as f:
        f.write(png(s))
    print("icon", s)
