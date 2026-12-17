"""
Generates the HUD and particle textures in assets/fx/.

    python scripts/gen-fx-images.py

Needs Python 3, numpy and Pillow.
"""
import os

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "fx")
os.makedirs(OUT, exist_ok=True)


def save(name, rgba):
    Image.fromarray(np.clip(rgba, 0, 255).astype("uint8"), "RGBA").save(os.path.join(OUT, name))
    print(name)


def grid(w, h):
    y, x = np.mgrid[0:h, 0:w]
    return (x + 0.5) / w * 2 - 1, (y + 0.5) / h * 2 - 1


# Red rim around the whole screen (stretched to fit; alpha rises toward the edges).
w, h = 256, 512
x, y = grid(w, h)
edge = np.maximum(np.abs(x) ** 3, np.abs(y) ** 4)
a = np.clip((edge - 0.25) / 0.75, 0, 1) ** 1.4 * 255
img = np.zeros((h, w, 4))
img[..., 0] = 230
img[..., 1] = 20
img[..., 2] = 30
img[..., 3] = a
save("vignette.png", img)

# Directional damage arc: a red crescent at the top of a square, rotated toward the attacker.
s = 256
x, y = grid(s, s)
r = np.hypot(x, y)
ang = np.degrees(np.arctan2(x, -y))  # 0 = up
ring = np.exp(-(((r - 0.88) / 0.07) ** 2))
spread = np.exp(-((ang / 28) ** 2))
img = np.zeros((s, s, 4))
img[..., 0] = 255
img[..., 1] = 40
img[..., 2] = 40
img[..., 3] = ring * spread * 255
save("damage_arc.png", img)

# Soft round particle (tinted in the engine).
s = 64
x, y = grid(s, s)
r = np.hypot(x, y)
img = np.zeros((s, s, 4))
img[..., :3] = 255
img[..., 3] = np.clip(1 - r, 0, 1) ** 1.8 * 255
save("particle.png", img)

# Hard bright spark with a hot core.
img = np.zeros((s, s, 4))
img[..., :3] = 255
img[..., 3] = (np.clip(1 - r * 1.6, 0, 1) ** 0.8 * 0.8 + np.exp(-((r / 0.6) ** 2)) * 0.4) * 255
save("spark.png", img)

# Muzzle flash star.
s = 128
x, y = grid(s, s)
r = np.hypot(x, y)
theta = np.arctan2(y, x)
star = np.clip(1 - r / (0.35 + 0.65 * np.abs(np.cos(theta * 3)) ** 8), 0, 1)
core = np.exp(-((r / 0.25) ** 2))
img = np.zeros((s, s, 4))
img[..., 0] = 255
img[..., 1] = 200 + 55 * core
img[..., 2] = 90 + 165 * core
img[..., 3] = np.clip(star * 0.9 + core, 0, 1) * 255
save("muzzle.png", img)
