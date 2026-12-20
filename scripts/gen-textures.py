"""
Procedurally generates the AR material textures and UI backgrounds in assets/textures/.
All original — no third-party art. Re-run after tweaking:

    python scripts/gen-textures.py

Needs Python 3, numpy and Pillow.
"""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "textures")
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(42)


def save(name, arr, mode="RGBA"):
    Image.fromarray(np.clip(arr, 0, 255).astype("uint8"), mode).save(os.path.join(OUT, name), optimize=True)
    print(name)


def value_noise(size, scale, octaves=4, seed=0):
    """Tileable-ish fractal value noise in 0..1."""
    r = np.random.default_rng(seed)
    out = np.zeros((size, size))
    amp, total = 1.0, 0.0
    for o in range(octaves):
        n = max(2, int(scale * 2**o))
        grid = r.random((n + 1, n + 1))
        grid[-1, :] = grid[0, :]
        grid[:, -1] = grid[:, 0]
        img = Image.fromarray((grid * 255).astype("uint8")).resize((size, size), Image.BICUBIC)
        out += np.asarray(img) / 255 * amp
        total += amp
        amp *= 0.5
    return out / total


def rgb(base, shade):
    """base: (r,g,b); shade: HxW 0..1 multiplier → HxWx4."""
    h, w = shade.shape
    a = np.zeros((h, w, 4))
    for i in range(3):
        a[..., i] = base[i] * shade
    a[..., 3] = 255
    return a


S = 512

# 1) Metal panel: brushed steel with panel seams and rivets (bots, weapons, turrets).
n = value_noise(S, 4, 5, 1)
brushed = np.repeat(rng.random((S, 1)), S, axis=1) * 0.15
shade = 0.55 + 0.3 * n + brushed
img = rgb((150, 160, 175), shade)
pil = Image.fromarray(np.clip(img, 0, 255).astype("uint8"), "RGBA")
d = ImageDraw.Draw(pil)
for k in (0, S // 2):
    d.line([(k, 0), (k, S)], fill=(40, 45, 55, 255), width=4)
    d.line([(0, k), (S, k)], fill=(40, 45, 55, 255), width=4)
for cx in (24, S // 2 - 24, S // 2 + 24, S - 24):
    for cy in (24, S // 2 - 24, S // 2 + 24, S - 24):
        d.ellipse([cx - 7, cy - 7, cx + 7, cy + 7], fill=(90, 96, 108, 255), outline=(30, 34, 40, 255), width=2)
pil.save(os.path.join(OUT, "metal_panel.png"), optimize=True)
print("metal_panel.png")

# 2) Rust / scrap: orange-brown blotches over dark metal (rogue scrap bots, chests).
n1, n2 = value_noise(S, 3, 6, 2), value_noise(S, 8, 4, 3)
rust = np.clip((n1 - 0.45) * 3, 0, 1)
base = rgb((70, 74, 82), 0.7 + 0.3 * n2)
rc = rgb((150, 78, 32), 0.6 + 0.5 * n2)
img = base * (1 - rust[..., None]) + rc * rust[..., None]
img[..., 3] = 255
save("rust.png", img)

# 3) Hazard stripes (traps, barrels, warnings).
y, x = np.mgrid[0:256, 0:256]
stripe = ((x + y) // 32) % 2
img = np.zeros((256, 256, 4))
img[..., 0] = np.where(stripe, 255, 25)
img[..., 1] = np.where(stripe, 190, 25)
img[..., 2] = np.where(stripe, 30, 28)
grime = value_noise(256, 6, 4, 4)
img[..., :3] *= (0.75 + 0.25 * grime)[..., None]
img[..., 3] = 255
save("hazard_stripes.png", img)

# 4) Holo grid (player holo-tags, zone wall, UI backgrounds). Transparent with cyan lines.
s = 256
y, x = np.mgrid[0:s, 0:s]
line = ((x % 32) < 2) | ((y % 32) < 2)
glow = np.exp(-(np.minimum(x % 32, 32 - x % 32) ** 2) / 8) + np.exp(-(np.minimum(y % 32, 32 - y % 32) ** 2) / 8)
img = np.zeros((s, s, 4))
img[..., 0], img[..., 1], img[..., 2] = 54, 226, 244
img[..., 3] = np.clip(line * 220 + glow * 50, 0, 255)
save("holo_grid.png", img)

# 5) Zone wall shimmer (battle royale storm): vertical streaks in magenta/violet, alpha gradient.
s = 256
streaks = np.repeat(value_noise(s, 16, 3, 5)[0:1, :], s, axis=0)
vert = np.linspace(1, 0.15, s)[:, None]
img = np.zeros((s, s, 4))
img[..., 0] = 255 * (0.6 + 0.4 * streaks)
img[..., 1] = 61 * streaks
img[..., 2] = 166 + 89 * streaks
img[..., 3] = 160 * vert * (0.5 + 0.5 * streaks)
save("zone_wall.png", img)

# 6) Crack decal (ground emergence): dark jagged cracks radiating out, glowing core.
s = 512
pil = Image.new("RGBA", (s, s), (0, 0, 0, 0))
d = ImageDraw.Draw(pil)
c = s / 2
for i in range(14):
    ang = rng.uniform(0, 2 * np.pi)
    px, py = c, c
    length = rng.uniform(0.45, 0.95) * c
    steps = 9
    for k in range(steps):
        ang += rng.normal(0, 0.35)
        nx = px + np.cos(ang) * length / steps
        ny = py + np.sin(ang) * length / steps
        w = int(max(1, 10 * (1 - k / steps)))
        d.line([(px, py), (nx, ny)], fill=(20, 12, 8, 255), width=w)
        if rng.random() < 0.25:
            ba = ang + rng.choice([-1, 1]) * rng.uniform(0.5, 1.0)
            d.line([(nx, ny), (nx + np.cos(ba) * 30, ny + np.sin(ba) * 30)], fill=(20, 12, 8, 220), width=max(1, w // 2))
        px, py = nx, ny
core = Image.new("RGBA", (s, s), (0, 0, 0, 0))
dc = ImageDraw.Draw(core)
dc.ellipse([c - 60, c - 60, c + 60, c + 60], fill=(255, 61, 166, 200))
core = core.filter(ImageFilter.GaussianBlur(28))
pil = Image.alpha_composite(core, pil)
pil.save(os.path.join(OUT, "crack_decal.png"), optimize=True)
print("crack_decal.png")

# 7) Rift decal (wall emergence): vertical tear with magenta glow.
s = 512
y, x = np.mgrid[0:s, 0:s] / s
cx = 0.5 + 0.06 * np.sin(y * 18) + 0.03 * np.sin(y * 47)
width = 0.03 + 0.12 * np.sin(np.pi * y) ** 1.5
dist = np.abs(x - cx) / width
core = np.clip(1 - dist, 0, 1)
halo = np.exp(-(dist**2) / 3) * np.sin(np.pi * y) ** 0.7
img = np.zeros((s, s, 4))
img[..., 0] = 255
img[..., 1] = 40 + 200 * core
img[..., 2] = 166 + 89 * core
img[..., 3] = np.clip(halo * 210 + core * 255, 0, 255)
save("rift_decal.png", img)

# 8) Glow ring (power-ups, trap radius, revive circles, telegraphs). White, tinted in-engine.
s = 256
y, x = np.mgrid[0:s, 0:s]
r = np.hypot(x - s / 2, y - s / 2) / (s / 2)
ring = np.exp(-((r - 0.85) ** 2) / 0.004) + 0.25 * np.exp(-((r - 0.85) ** 2) / 0.03)
img = np.zeros((s, s, 4))
img[..., :3] = 255
img[..., 3] = np.clip(ring * 255, 0, 255)
save("glow_ring.png", img)

# 9) Telegraph disc (boss slam warning): red filled disc with a bright rim and hatch lines.
fill = (r < 0.95) * 0.35 + np.exp(-((r - 0.93) ** 2) / 0.0015)
hatch = (((x + y) // 12) % 2) * (r < 0.93) * 0.15
img = np.zeros((s, s, 4))
img[..., 0], img[..., 1], img[..., 2] = 255, 60, 80
img[..., 3] = np.clip((fill + hatch) * 255, 0, 255)
save("telegraph_disc.png", img)

# 10) World Eater chitin (bosses, vanguard): dark violet plates with iridescent veins.
s = 512
n1 = value_noise(s, 5, 5, 7)
cells = value_noise(s, 10, 2, 8)
veins = np.exp(-((cells - 0.5) ** 2) / 0.002)
img = np.zeros((s, s, 4))
img[..., 0] = 40 + 50 * n1 + 200 * veins
img[..., 1] = 18 + 20 * n1 + 40 * veins
img[..., 2] = 60 + 70 * n1 + 140 * veins
img[..., 3] = 255
save("chitin.png", img)

# 11) Emissive weak point: hot core with pulsing rings (tinted in engine).
s = 256
y, x = np.mgrid[0:s, 0:s]
r = np.hypot(x - s / 2, y - s / 2) / (s / 2)
img = np.zeros((s, s, 4))
img[..., 0] = 255
img[..., 1] = 200 * np.exp(-(r**2) / 0.08) + 80
img[..., 2] = 120 * np.exp(-(r**2) / 0.05) + 40
rings = 0.5 + 0.5 * np.cos(r * 30)
img[..., 3] = np.clip((np.exp(-(r**2) / 0.25) * (0.7 + 0.3 * rings)) * 255 * (r < 1), 0, 255)
save("weak_point.png", img)

# 12) Choir plate (friendly Choir tech: relay, beacon, shop drones): white ceramic + cyan seams.
s = 512
n = value_noise(s, 6, 4, 9)
img = rgb((225, 232, 240), 0.85 + 0.15 * n)
pil = Image.fromarray(np.clip(img, 0, 255).astype("uint8"), "RGBA")
d = ImageDraw.Draw(pil)
for k in range(0, s, 128):
    d.line([(k, 0), (k, s)], fill=(54, 226, 244, 255), width=3)
d.line([(0, s // 2), (s, s // 2)], fill=(54, 226, 244, 255), width=3)
pil.save(os.path.join(OUT, "choir_plate.png"), optimize=True)
print("choir_plate.png")

# 13) Chest wood + metal bands (loot chests).
s = 512
grain = value_noise(s, 3, 5, 10)
rings = 0.5 + 0.5 * np.sin((np.arange(s)[None, :] / s * 40) + grain * 12)
img = rgb((120, 78, 44), 0.55 + 0.25 * rings + 0.2 * grain)
for band in (40, s // 2 - 20, s - 80):
    img[:, band : band + 40, :3] = np.array([60, 64, 72]) * (0.8 + 0.2 * grain[:, band : band + 40, None])
save("chest_wood.png", img)

# 14) UI background: deep navy with faint grid + scanlines + vignette (menus).
w, h = 512, 1024
y, x = np.mgrid[0:h, 0:w]
grid = (((x % 48) < 1) | ((y % 48) < 1)) * 14
scan = ((y % 4) < 1) * 6
vig = 1 - 0.55 * ((np.abs(x / w - 0.5) * 2) ** 2 + (np.abs(y / h - 0.45) * 2) ** 2) / 2
img = np.zeros((h, w, 4))
img[..., 0] = (11 + grid * 0.3) * vig
img[..., 1] = (15 + grid * 1.2 + scan) * vig
img[..., 2] = (23 + grid * 1.4 + scan) * vig
img[..., 3] = 255
save("ui_bg.png", img)

# 15) Signal waveform strip (home screen header), transparent.
w, h = 1024, 200
pil = Image.new("RGBA", (w, h), (0, 0, 0, 0))
d = ImageDraw.Draw(pil)
pts = []
for i in range(w):
    t = i / w
    amp = 70 * np.exp(-(((t - 0.5) / 0.22) ** 2))
    pts.append((i, h / 2 + amp * np.sin(t * 60) * np.sin(t * 7)))
glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
ImageDraw.Draw(glow).line(pts, fill=(54, 226, 244, 200), width=10)
glow = glow.filter(ImageFilter.GaussianBlur(8))
d.line(pts, fill=(200, 250, 255, 255), width=3)
Image.alpha_composite(glow, pil).save(os.path.join(OUT, "signal_wave.png"), optimize=True)
print("signal_wave.png")
