"""
Synthesizes every Larp Raiders sound effect into assets/sfx/*.wav.

All sounds are generated from scratch (noise + oscillators), so there are no
third-party audio licenses to worry about. Re-run after tweaking:

    python scripts/gen-sfx.py

Needs Python 3 and numpy.
"""
import os
import wave

import numpy as np

SR = 22050
OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "sfx")
rng = np.random.default_rng(7)


# ---------- building blocks ----------
def t(dur):
    return np.arange(int(SR * dur)) / SR


def noise(dur):
    return rng.uniform(-1, 1, int(SR * dur))


def sweep(f0, f1, dur, shape="sine", curve=1.0):
    """Oscillator whose pitch glides from f0 to f1."""
    x = t(dur)
    k = (x / dur) ** curve
    f = f0 + (f1 - f0) * k
    phase = 2 * np.pi * np.cumsum(f) / SR
    if shape == "sine":
        return np.sin(phase)
    if shape == "square":
        return np.sign(np.sin(phase))
    if shape == "saw":
        return 2 * ((phase / (2 * np.pi)) % 1) - 1
    if shape == "tri":
        return 2 * np.abs(2 * ((phase / (2 * np.pi)) % 1) - 1) - 1
    raise ValueError(shape)


def tone(f, dur, shape="sine"):
    return sweep(f, f, dur, shape)


def decay(sig, rate):
    """Exponential decay envelope; rate = how many e-folds over the clip."""
    return sig * np.exp(-np.linspace(0, rate, len(sig)))


def attack(sig, ms=4):
    n = min(len(sig), int(SR * ms / 1000))
    env = np.ones(len(sig))
    env[:n] = np.linspace(0, 1, n)
    return sig * env


def fade_out(sig, ms=20):
    n = min(len(sig), int(SR * ms / 1000))
    env = np.ones(len(sig))
    env[-n:] = np.linspace(1, 0, n)
    return sig * env


def lowpass(sig, cutoff):
    """One-pole low-pass. cutoff may be a number or an array (for sweeps)."""
    out = np.zeros_like(sig)
    cut = np.broadcast_to(np.asarray(cutoff, dtype=float), sig.shape)
    a = 1 - np.exp(-2 * np.pi * cut / SR)
    y = 0.0
    for i, s in enumerate(sig):
        y += a[i] * (s - y)
        out[i] = y
    return out


def highpass(sig, cutoff):
    return sig - lowpass(sig, cutoff)


def bandpass(sig, lo, hi):
    return lowpass(highpass(sig, lo), hi)


def drive(sig, amount):
    return np.tanh(sig * amount) / np.tanh(amount)


def crush(sig, steps):
    return np.round(sig * steps) / steps


def pad(sig, dur):
    n = int(SR * dur)
    return np.concatenate([sig, np.zeros(max(0, n - len(sig)))])


def at(sig, start, total):
    """Place sig at `start` seconds inside a silent clip `total` seconds long."""
    out = np.zeros(int(SR * total))
    i = int(SR * start)
    n = min(len(sig), len(out) - i)
    out[i : i + n] += sig[:n]
    return out


def mix(*sigs):
    n = max(len(s) for s in sigs)
    out = np.zeros(n)
    for s in sigs:
        out[: len(s)] += s
    return out


def echo(sig, delay=0.08, fb=0.35, taps=4):
    d = int(SR * delay)
    out = np.zeros(len(sig) + d * taps)
    out[: len(sig)] = sig
    for k in range(1, taps + 1):
        out[d * k : d * k + len(sig)] += sig * (fb**k)
    return out


def note(name):
    names = {"C": -9, "D": -7, "E": -5, "F": -4, "G": -2, "A": 0, "B": 2}
    base = names[name[0]]
    if "#" in name:
        base += 1
    octave = int(name[-1])
    return 440 * 2 ** ((base + (octave - 4) * 12) / 12)


def chime(freq, dur=0.5, bright=1.0):
    s = tone(freq, dur) + 0.4 * bright * tone(freq * 2, dur) + 0.15 * bright * tone(freq * 3.01, dur)
    return attack(decay(s, 6), 2)


def write(name, sig, gain=0.9):
    sig = np.asarray(sig, dtype=float)
    peak = np.max(np.abs(sig)) or 1
    sig = fade_out(sig / peak * gain, 8)
    data = (sig * 32767).astype("<i2")
    os.makedirs(OUT, exist_ok=True)
    with wave.open(os.path.join(OUT, f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())
    print(f"{name}.wav  {len(sig) / SR:.2f}s")


# ---------- weapons ----------
def gunshot(dur, body_hz, crack_hz, boom=0.6, tail=8, gain=1.0):
    crack = decay(bandpass(noise(dur), crack_hz * 0.5, crack_hz), tail * 2.5)
    body = decay(lowpass(noise(dur), body_hz), tail)
    thump = decay(sweep(body_hz * 0.6, 40, dur, curve=0.4), tail * 1.2) * boom
    return attack(drive(mix(crack, body * 1.2, thump), 2.5) * gain, 1)


write("shot_pistol", echo(gunshot(0.22, 1800, 5000, 0.5, 9), 0.06, 0.2, 3))
write("shot_smg", gunshot(0.12, 2200, 6500, 0.35, 12))
write("shot_rifle", echo(gunshot(0.28, 1500, 4500, 0.7, 8), 0.07, 0.22, 3))
write("shot_shotgun", echo(gunshot(0.45, 900, 3500, 1.0, 6), 0.09, 0.3, 3))
write("shot_marksman", echo(gunshot(0.5, 1200, 6000, 0.9, 6), 0.12, 0.35, 4))
write("shot_suppressed", decay(mix(lowpass(noise(0.12), 900) * 0.7, sweep(300, 80, 0.12) * 0.5), 14))
write(
    "shot_launcher",
    mix(
        decay(sweep(140, 45, 0.35, curve=0.5), 6) * 1.2,
        decay(lowpass(noise(0.35), 500), 9),
        at(decay(sweep(900, 1400, 0.25, "tri"), 4) * 0.25, 0.05, 0.4),
    ),
)
zap = sweep(1800, 600, 0.18, "saw") * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 60 * t(0.18))))
write("shot_zap", decay(mix(crush(zap, 6), bandpass(noise(0.18), 2000, 8000) * 0.5), 5))
write("shot_fists", decay(bandpass(noise(0.2), 400, 1800) * np.sin(np.pi * t(0.2) / 0.2), 2))
write("dry_fire", mix(decay(bandpass(noise(0.05), 2500, 7000), 20), at(decay(tone(3200, 0.03, "square"), 18) * 0.3, 0.02, 0.06)))
write(
    "reload",
    mix(
        at(decay(bandpass(noise(0.06), 1500, 5000), 14), 0.0, 0.55),
        at(decay(tone(900, 0.05, "square"), 12) * 0.4, 0.02, 0.55),
        at(decay(bandpass(noise(0.08), 800, 4000), 10), 0.32, 0.55),
        at(decay(tone(1400, 0.04, "square"), 14) * 0.5, 0.35, 0.55),
    ),
)

# ---------- impacts ----------
write("hit_bot", mix(decay(tone(1900, 0.18) + 0.6 * tone(2870, 0.18) + 0.3 * tone(4100, 0.18), 10), decay(bandpass(noise(0.18), 3000, 9000), 25) * 0.6))
write("hitmarker", decay(tone(2600, 0.06, "square"), 14) * 0.6 + decay(tone(3900, 0.06), 16) * 0.4)
write(
    "bot_destroyed",
    echo(
        mix(
            decay(lowpass(noise(0.9), np.linspace(3500, 300, int(SR * 0.9))), 5),
            decay(sweep(220, 40, 0.9, curve=0.5), 4),
            at(decay(sweep(1200, 200, 0.4, "square"), 5) * 0.25, 0.02, 0.9),
            at(decay(bandpass(noise(0.1), 2000, 7000), 15) * 0.5, 0.25, 0.9),
            at(decay(bandpass(noise(0.1), 2000, 7000), 15) * 0.4, 0.42, 0.9),
        ),
        0.1,
        0.25,
        3,
    ),
)
write("explosion", echo(mix(decay(lowpass(noise(1.0), np.linspace(4000, 200, int(SR * 1.0))), 4.5), decay(sweep(120, 30, 1.0, curve=0.4), 3.5) * 1.3), 0.12, 0.3, 3))

# ---------- enemies ----------
write("bot_shot", decay(mix(sweep(2200, 500, 0.2, "square") * 0.5, sweep(2205, 505, 0.2, "saw") * 0.4), 6))
write("bot_heavy_shot", mix(decay(sweep(700, 90, 0.4, "saw"), 5), decay(lowpass(noise(0.4), 800), 8) * 0.8))
write("bot_melee", decay(crush(sweep(160, 120, 0.25, "saw") * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 35 * t(0.25)))), 5), 4))
alert = np.concatenate([tone(1300, 0.08, "square"), np.zeros(int(SR * 0.04)), tone(1750, 0.12, "square")])
write("bot_alert", decay(alert, 2) * 0.7)
write("boss_alert", mix(decay(sweep(90, 70, 1.0, "saw"), 2.5), decay(sweep(180, 140, 1.0, "square"), 3) * 0.4, decay(tone(1200, 1.0, "square") * (np.sin(2 * np.pi * 6 * t(1.0)) > 0), 2) * 0.25))

# ---------- player ----------
write("hurt", mix(decay(sweep(180, 70, 0.3), 6) * 1.2, decay(lowpass(noise(0.3), 900), 10), decay(bandpass(noise(0.3), 300, 1200), 8) * 0.4))
write("shield_hit", mix(decay(sweep(1200, 2400, 0.3, "tri"), 7) * 0.6, decay(bandpass(noise(0.3), 4000, 10000), 9) * 0.5, decay(tone(600, 0.3), 7) * 0.4))
write("shield_break", mix(decay(bandpass(noise(0.6), 3000, 10000), 5), decay(sweep(2400, 300, 0.6, "tri"), 4) * 0.7))
write("downed", mix(decay(sweep(440, 110, 1.1, "square", curve=0.7), 2.5) * 0.5, decay(sweep(445, 112, 1.1, "saw", curve=0.7), 2.5) * 0.4))
write("reboot", mix(*[at(chime(note(n), 0.35), i * 0.09, 0.8) for i, n in enumerate(["C5", "E5", "G5", "C6"])]))
write("heal", mix(decay(sweep(500, 1100, 0.5, "sine"), 3), at(chime(note("E6"), 0.4, 0.5) * 0.4, 0.2, 0.6)))
write("low_hp", mix(at(decay(sweep(90, 55, 0.18), 6), 0.0, 0.6), at(decay(sweep(90, 55, 0.18), 6) * 0.7, 0.22, 0.6)))

# ---------- loot ----------
creak = sweep(220, 520, 0.4, "saw", curve=1.5) * (0.5 + 0.5 * np.sin(2 * np.pi * 28 * t(0.4)))
write("chest_open", mix(decay(bandpass(noise(0.05), 1000, 5000), 12), at(lowpass(creak, 1500) * 0.5 * np.hanning(int(SR * 0.4)), 0.05, 0.6), at(decay(lowpass(noise(0.12), 600), 10), 0.45, 0.6)))
write("loot_common", mix(at(chime(note("G5"), 0.4), 0, 0.6), at(chime(note("C6"), 0.4), 0.08, 0.6)))
write("loot_rare", mix(*[at(chime(note(n), 0.5), i * 0.08, 0.9) for i, n in enumerate(["C5", "E5", "G5", "C6", "E6"])]))
write(
    "loot_legendary",
    echo(
        mix(
            *[at(chime(note(n), 0.7), i * 0.07, 1.4) for i, n in enumerate(["C5", "E5", "G5", "C6", "E6", "G6", "C7"])],
            at(decay(bandpass(noise(1.0), 6000, 10000), 4) * 0.25, 0.3, 1.4),
        ),
        0.11,
        0.3,
        3,
    ),
)
write("vault_locked", mix(decay(tone(110, 0.35, "square"), 3) * 0.6, decay(tone(116, 0.35, "square"), 3) * 0.5, decay(bandpass(noise(0.08), 1500, 5000), 14)))
write("pickup", mix(decay(tone(note("A5"), 0.1), 8), at(decay(tone(note("E6"), 0.12), 8), 0.05, 0.18)))

# ---------- gadgets ----------
write("throw", decay(bandpass(noise(0.35), 500, 2500) * np.sin(np.pi * t(0.35) / 0.35) ** 2, 1.5))
write("smoke", decay(highpass(noise(1.2), 1500) * np.minimum(1, t(1.2) * 6), 2.5))
write("snare", mix(decay(sweep(3000, 600, 0.3, "saw"), 5) * 0.4, decay(bandpass(noise(0.3), 2500, 8000), 6) * 0.6))
quack = sweep(700, 450, 0.18, "saw") * (0.5 + 0.5 * np.sin(2 * np.pi * 40 * t(0.18)))
write("decoy", mix(at(bandpass(quack, 400, 2500) * np.hanning(len(quack)), 0, 0.5), at(bandpass(quack, 400, 2500) * np.hanning(len(quack)) * 0.8, 0.24, 0.5)))

# ---------- raid flow ----------
write("beacon", echo(mix(decay(tone(note("A4"), 0.6, "saw") * 0.5 + tone(note("E5"), 0.6, "square") * 0.25, 1.5), at(decay(tone(note("A5"), 0.6, "saw") * 0.5, 1.5), 0.6, 1.3)), 0.15, 0.3, 3))
write("extract", echo(mix(*[at(chime(note(n), 0.6), i * 0.12, 1.4) for i, n in enumerate(["G4", "C5", "E5", "G5", "C6"])]), 0.12, 0.3, 3))
write("raid_start", mix(at(decay(tone(note("C4"), 0.25, "square"), 3) * 0.5, 0, 1.0), at(decay(tone(note("C4"), 0.25, "square"), 3) * 0.5, 0.3, 1.0), at(decay(tone(note("C5"), 0.5, "square"), 2) * 0.6, 0.6, 1.0)))
write("raid_end", mix(*[at(decay(tone(note(n), 0.45, "tri"), 3), i * 0.18, 1.2) for i, n in enumerate(["C5", "A4", "F4", "C4"])]))
write("tap", decay(tone(1800, 0.03), 10) * 0.5)
write("tick", decay(tone(2400, 0.02, "square"), 10) * 0.4)

# ---------- v2: Dead Signal ----------
def roar(f0, f1, dur, grit=0.5):
    body = sweep(f0, f1, dur, "saw", curve=0.6)
    wob = 0.6 + 0.4 * np.sin(2 * np.pi * 9 * t(dur))
    return attack(decay(lowpass(body * wob + grit * bandpass(noise(dur), 200, 1500), 1800), 2.2), 30)


write("boss_king", echo(mix(roar(90, 60, 1.6), decay(sweep(180, 120, 1.6, "square"), 3) * 0.3), 0.14, 0.35, 3))
write("boss_maw", echo(mix(roar(60, 35, 1.8, 0.9), decay(lowpass(noise(1.8), 300), 2) * 0.8), 0.16, 0.35, 3))
signal = tone(220, 2.0, "square") * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 5 * t(2.0))))
write("boss_signal", echo(mix(decay(crush(signal, 4), 1.5) * 0.5, decay(sweep(880, 110, 2.0, "saw"), 1.5) * 0.4, decay(bandpass(noise(2.0), 2000, 6000), 2) * 0.3), 0.2, 0.4, 4))
write("boss_slam", echo(mix(decay(sweep(110, 30, 0.9, curve=0.3), 4) * 1.5, decay(lowpass(noise(0.9), 600), 5)), 0.1, 0.3, 3))
write("boss_beam", mix(decay(sweep(300, 1600, 1.2, "saw"), 1) * 0.5, decay(bandpass(noise(1.2), 3000, 9000), 1.5) * 0.4))
write("boss_down", echo(mix(decay(lowpass(noise(2.4), np.linspace(5000, 100, int(SR * 2.4))), 2.5), decay(sweep(200, 25, 2.4, curve=0.4), 2) * 1.2, *[at(chime(note(n), 0.8), 1.0 + i * 0.12, 2.4) for i, n in enumerate(["C5", "E5", "G5", "C6"])]), 0.15, 0.3, 3))
write("telegraph", decay(mix(tone(880, 0.5, "square") * (np.sin(2 * np.pi * 10 * t(0.5)) > 0), tone(660, 0.5, "square") * 0.5), 2) * 0.6)
write("emerge_ground", mix(decay(lowpass(noise(1.4), 250), 1.5) * 1.2, at(decay(bandpass(noise(0.4), 300, 3000), 6), 1.0, 1.4), at(decay(sweep(80, 40, 0.4), 4), 1.0, 1.4)))
write("emerge_wall", mix(decay(bandpass(noise(1.2), 1500, 7000) * np.linspace(0.2, 1, int(SR * 1.2)), 1.2), at(decay(sweep(1200, 200, 0.4, "saw"), 5) * 0.5, 0.8, 1.3)))
write("emerge_sky", mix(decay(sweep(2000, 300, 1.2, "sine", curve=0.5), 2) * 0.6, decay(bandpass(noise(1.2), 4000, 10000), 2) * 0.3))
write("trap_place", mix(decay(bandpass(noise(0.08), 800, 4000), 12), at(decay(tone(1100, 0.12, "square"), 10) * 0.4, 0.06, 0.25), at(decay(tone(1650, 0.1, "square"), 10) * 0.4, 0.13, 0.25)))
write("trap_snap", mix(decay(bandpass(noise(0.15), 2000, 9000), 18), decay(tone(300, 0.15, "square"), 12) * 0.5))
write("turret_fire", decay(mix(sweep(1600, 700, 0.09, "square") * 0.5, bandpass(noise(0.09), 2000, 7000) * 0.5), 10))
write("powerup_spawn", mix(*[at(decay(tone(note(n), 0.25, "tri"), 5), i * 0.06, 0.5) for i, n in enumerate(["E6", "G6", "B6"])]))
write("powerup_get", echo(mix(decay(sweep(400, 2000, 0.4, "tri"), 3), at(chime(note("E7"), 0.4), 0.2, 0.7) * 0.5), 0.08, 0.3, 3))
write("zone_warning", mix(*[at(decay(sweep(500, 900, 0.35, "saw"), 2) * 0.5, i * 0.45, 1.4) for i in range(3)]))
write("storm_tick", decay(mix(bandpass(noise(0.2), 1500, 6000), crush(tone(90, 0.2, "saw"), 3) * 0.4), 6))
write("revive", mix(decay(sweep(300, 1200, 0.8), 2), *[at(chime(note(n), 0.4), 0.3 + i * 0.08, 1.0) for i, n in enumerate(["G5", "C6", "E6"])]))
write("level_up", echo(mix(*[at(chime(note(n), 0.5), i * 0.1, 1.4) for i, n in enumerate(["C5", "G5", "C6", "E6", "G6", "C7"])], at(decay(bandpass(noise(1.0), 5000, 10000), 3) * 0.3, 0.4, 1.4)), 0.12, 0.3, 3))
write("coin", mix(decay(tone(note("B5"), 0.08, "square"), 8) * 0.5, at(decay(tone(note("E6"), 0.3, "square"), 5) * 0.5, 0.07, 0.4)))
write("craft", mix(*[at(decay(bandpass(noise(0.07), 1500, 6000), 14), i * 0.12, 0.8) for i in range(3)], at(chime(note("A5"), 0.4), 0.4, 0.8)))
write("ui_open", decay(sweep(600, 1400, 0.12, "tri"), 4) * 0.5)
write("ui_back", decay(sweep(1200, 500, 0.12, "tri"), 4) * 0.5)
write("wave_horn", echo(decay(mix(tone(note("D3"), 1.0, "saw") * 0.5, tone(note("A3"), 1.0, "saw") * 0.4), 1.5), 0.2, 0.35, 3))
write("core_pickup", mix(decay(sweep(200, 800, 0.4, "square"), 3) * 0.4, at(chime(note("D6"), 0.4), 0.15, 0.6)))
write("win", echo(mix(*[at(chime(note(n), 0.7), i * 0.15, 2.0) for i, n in enumerate(["C5", "E5", "G5", "C6", "G5", "C6", "E6"])]), 0.12, 0.3, 3))
write("lose", mix(*[at(decay(tone(note(n), 0.6, "tri"), 3), i * 0.25, 1.6) for i, n in enumerate(["G4", "F4", "D#4", "C4"])]))
write("ping", echo(decay(tone(1400, 0.25), 4), 0.15, 0.4, 4))
