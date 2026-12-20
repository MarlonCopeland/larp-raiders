"""
Generate the printable "Home Base" image marker used to align every phone to the
same room frame in House Raid (iOS ARKit + Android ARCore image tracking).

    python scripts/gen-marker.py

Writes assets/marker/home-base.png (1600x1600) and assets/marker/home-base-print.png
(the same card on a white A4-ish page with a 20 cm scale bar and instructions).

Print the card so the black square is exactly 20 cm wide (MARKER_WIDTH_M = 0.2 in
src/house/marker.ts). Good tracking images are high-contrast, full of corners,
non-repeating and NOT symmetric (otherwise the tracker can't tell which way is up),
so this is a seeded random scatter of hard-edged shapes plus a big off-centre motif.
"""
import math
import os
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFont

SIZE = 1600
SEED = 0xD5A1  # fixed: the marker must never change once people have printed it
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "assets", "marker")

BLACK = (12, 12, 14)
WHITE = (250, 250, 247)
AMBER = (255, 181, 36)


def font(size, bold=True):
    candidates = [
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ]
    for c in candidates:
        if os.path.exists(c):
            return ImageFont.truetype(c, size)
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def gear(d, cx, cy, r_out, r_in, teeth, fill, hole_fill):
    pts = []
    for i in range(teeth * 2):
        a0 = (i / (teeth * 2)) * 2 * math.pi
        a1 = ((i + 1) / (teeth * 2)) * 2 * math.pi
        r = r_out if i % 2 == 0 else r_in
        pts.append((cx + r * math.cos(a0), cy + r * math.sin(a0)))
        pts.append((cx + r * math.cos(a1), cy + r * math.sin(a1)))
    d.polygon(pts, fill=fill)
    d.ellipse([cx - r_in * 0.45, cy - r_in * 0.45, cx + r_in * 0.45, cy + r_in * 0.45], fill=hole_fill)


def signal(d, cx, cy, start_r, rings, width, color, a0=-140, a1=-40):
    """Broadcast arcs: the Signal the Tinkerers are forging."""
    for i in range(rings):
        r = start_r + i * width * 2.2
        d.arc([cx - r, cy - r, cx + r, cy + r], start=a0, end=a1, fill=color, width=width)
    d.ellipse([cx - width * 1.3, cy - width * 1.3, cx + width * 1.3, cy + width * 1.3], fill=color)


def make_card():
    rng = random.Random(SEED)
    img = Image.new("RGB", (SIZE, SIZE), WHITE)
    d = ImageDraw.Draw(img)

    # Thick asymmetric frame: notches only on the top-left and bottom edges.
    m = 40
    d.rectangle([m, m, SIZE - m, SIZE - m], outline=BLACK, width=46)
    d.rectangle([m, m, m + 260, m + 70], fill=BLACK)  # top-left tab ("up" cue)
    d.rectangle([SIZE - m - 120, SIZE - m - 60, SIZE - m, SIZE - m], fill=BLACK)
    d.polygon([(m + 40, SIZE - m), (m + 200, SIZE - m - 150), (m + 360, SIZE - m)], fill=BLACK)

    inner0, inner1 = 120, SIZE - 120

    # Random scatter of hard-edged shapes (lots of corners, no repetition).
    for _ in range(240):
        kind = rng.random()
        x = rng.uniform(inner0 + 10, inner1 - 150)
        y = rng.uniform(inner0 + 220, inner1 - 230)
        s = rng.uniform(14, 70)
        col = BLACK if rng.random() < 0.8 else AMBER
        if kind < 0.35:
            w, h = s * rng.uniform(0.4, 2.2), s * rng.uniform(0.3, 1.6)
            d.rectangle([x, y, x + w, y + h], fill=col)
        elif kind < 0.65:
            pts = [(x + rng.uniform(-s, s), y + rng.uniform(-s, s)) for _ in range(3)]
            d.polygon(pts, fill=col)
        elif kind < 0.8:
            d.ellipse([x, y, x + s, y + s], outline=col, width=max(4, int(s / 5)))
        else:
            a = rng.uniform(0, math.pi)
            d.line([(x, y), (x + s * 1.8 * math.cos(a), y + s * 1.8 * math.sin(a))], fill=col, width=int(rng.uniform(6, 14)))

    # Big off-centre motif: a Tinkerer gear broadcasting the Signal, plus an antenna mast.
    clear = [(360, 600, 250)]
    for cx, cy, r in clear:
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=WHITE)
    gear(d, 360, 640, 190, 150, 11, BLACK, WHITE)
    d.rectangle([350, 330, 372, 520], fill=BLACK)  # mast
    signal(d, 361, 330, 50, 4, 16, BLACK, a0=-75, a1=15)

    # Circuit traces with pads on the right (asymmetric).
    x = 1020
    for i in range(7):
        y = 420 + i * 62
        x2 = x + rng.randint(120, 380)
        d.line([(x, y), (x2, y)], fill=BLACK, width=12)
        d.line([(x2, y), (x2 + 40, y + 40)], fill=BLACK, width=12)
        d.rectangle([x2 + 28, y + 28, x2 + 64, y + 64], fill=BLACK if i % 3 else AMBER)
        d.ellipse([x - 18, y - 18, x + 18, y + 18], fill=BLACK)

    # Keep the instructions strip clean so the text stays readable when printed.
    d.rectangle([inner0, inner1 - 140, inner1, inner1], fill=WHITE)

    # Header text band (white on black), plus a sub-line.
    d.rectangle([inner0, inner0, inner1, inner0 + 170], fill=BLACK)
    f1 = font(92)
    t1 = "LARP RAIDERS · HOME BASE"
    tw = d.textlength(t1, font=f1)
    d.text(((SIZE - tw) / 2, inner0 + 34), t1, fill=WHITE, font=f1)
    f2 = font(44)
    d.text((inner0 + 20, inner1 - 120), "TINKERER RELAY 01  ▲ THIS SIDE UP", fill=BLACK, font=f2)
    f3 = font(30, bold=False)
    d.text((inner0 + 20, inner1 - 64), "Lay flat on the floor. Do not move once the house is scanned.", fill=BLACK, font=f3)

    # A few amber blocks to break any accidental symmetry in colour.
    d.rectangle([1340, 1180, 1440, 1240], fill=AMBER)
    d.rectangle([700, 1240, 760, 1330], fill=AMBER)

    return img


def make_print_page(card):
    # 150 dpi page, card exactly 20 cm wide => 1181 px.
    dpi = 150
    px_per_cm = dpi / 2.54
    card_px = int(round(20 * px_per_cm))
    page = Image.new("RGB", (int(21 * px_per_cm), int(29.7 * px_per_cm)), (255, 255, 255))
    d = ImageDraw.Draw(page)
    top = int(2.2 * px_per_cm)
    left = (page.width - card_px) // 2
    page.paste(card.resize((card_px, card_px), Image.LANCZOS), (left, top))
    y = top + card_px + int(0.8 * px_per_cm)
    d.line([(left, y), (left + card_px, y)], fill=BLACK, width=4)
    for x in (left, left + card_px):
        d.line([(x, y - 12), (x, y + 12)], fill=BLACK, width=4)
    f = font(28, bold=False)
    d.text((left, y + 18), "This line must measure exactly 20 cm. Print at 100% / actual size.", fill=BLACK, font=f)
    d.text((left, int(0.8 * px_per_cm)), "LARP RAIDERS - HOME BASE CARD (House Raid alignment marker)", fill=BLACK, font=font(32))
    return page, dpi


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    card = make_card()
    arr = np.asarray(card.convert("L"), dtype=np.float32)
    # Quick self-check: the card must not be (near) symmetric under flips/rotation.
    for name, other in (("lr", arr[:, ::-1]), ("ud", arr[::-1, :]), ("rot180", arr[::-1, ::-1])):
        diff = float(np.mean(np.abs(arr - other)) / 255)
        assert diff > 0.1, f"marker too symmetric under {name}: {diff:.3f}"
    card.save(os.path.join(OUT_DIR, "home-base.png"), optimize=True)
    page, dpi = make_print_page(card)
    page.save(os.path.join(OUT_DIR, "home-base-print.png"), dpi=(dpi, dpi), optimize=True)
    print("wrote", os.path.join(OUT_DIR, "home-base.png"), "and home-base-print.png")


if __name__ == "__main__":
    main()
