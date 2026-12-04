"""Synthesised human body percussion for the march (owner, 2026-12-04 15:50: boots, stomps, claps, chest hits; no drums).

  crafting-sound run analysis <this> --grid GRID.json --out OUT.wav [--seed 7]

Every sound is synthesised here from noise and decaying sines; no samples, so provenance is this file plus its seed.
  boot   one soldier's step: heel thud (85->55 Hz sine, 70 ms) + leather/gravel scuff (band noise 400-3500 Hz, 35 ms)
  stomp  a whole-body stamp on a wooden stage: 48->38 Hz thud (220 ms) + board knock (160 Hz resonance) + scuff
  clap   a hand clap: three noise micro-bursts 9 ms apart, band 900-2600 Hz, 25 ms tail (no snare body below 400 Hz)
  chest  open hand on the chest: 140->90 Hz thud (60 ms) + muffled slap (band 250-900 Hz)
A "group" is N soldiers doing it together: each one with its own timing (Gaussian, sigma ms), level (+-3 dB), pitch
(+-6 %) and pan, so it reads as people, not a machine. The dry group is sent to a synthetic hall (exponential noise IR,
RT60 2.4 s, darker tail) to sit in the choir's space.

GRID.json: {"beats": [t, ...] (every quarter beat on the picture timeline), "bar": [t, ...] (downbeats),
            "sections": [{"t0", "t1", "boots": dB|null, "stomp": dB|null (downbeats), "clap": dB|null (beats 2 and 4),
                          "chest": dB|null (beat 4 of every 2nd bar), "fade": [dB0, dB1]}],
            "hits": [{"t", "kind": "stomp|chest|clap", "n": 40, "db": 0}]   (one-off group hits: the 46 s entry, the peak)}
Writes OUT (48 kHz, 24-bit stereo, peak -3 dBFS) and OUT.json (grid, seed, every event count).
"""
import argparse, json
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve

SR = 48000


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], "bandpass", fs=SR, output="sos"), x)


def env(n, a, d):
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / d)


def thud(rng, f0, f1, dur, d):
    n = int(dur * SR); t = np.arange(n) / SR; f = f1 + (f0 - f1) * np.exp(-t / (dur / 4))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.002, d)


def boot(rng, k):
    n = int(0.12 * SR); y = np.zeros(n)
    y += 0.9 * thud(rng, 85 * k, 55 * k, 0.12, 0.035)
    s = bp(rng.standard_normal(int(0.04 * SR)), 400, 3500) * env(int(0.04 * SR), 0.001, 0.012); y[:len(s)] += 0.35 * s
    return y


def stomp(rng, k):
    n = int(0.35 * SR); y = np.zeros(n)
    y += thud(rng, 48 * k, 38 * k, 0.35, 0.09)
    kn = bp(rng.standard_normal(n), 130 * k, 200 * k, 2) * env(n, 0.001, 0.05); y += 1.6 * kn
    s = bp(rng.standard_normal(int(0.05 * SR)), 500, 3000) * env(int(0.05 * SR), 0.001, 0.015); y[:len(s)] += 0.3 * s
    return y


def clap(rng, k):
    n = int(0.08 * SR); y = np.zeros(n); nz = rng.standard_normal(n)
    for j, g in enumerate((0.7, 0.85, 1.0)):
        i = int(j * 0.009 * SR * k); m = int(0.006 * SR); y[i:i + m] += g * nz[i:i + m] * np.hanning(m)
    i = int(0.018 * SR * k); tail = nz[i:] * env(n - i, 0.0005, 0.012); y[i:] += tail
    return bp(y, 900 * k, 2600 * k, 2) * 2.2


def chest(rng, k):
    n = int(0.1 * SR); y = thud(rng, 140 * k, 90 * k, 0.1, 0.03)
    s = bp(rng.standard_normal(n), 250, 900) * env(n, 0.001, 0.02); return y + 0.6 * s


KIND = {"boot": boot, "stomp": stomp, "clap": clap, "chest": chest}
SIGMA = {"boot": 0.011, "stomp": 0.014, "clap": 0.012, "chest": 0.012}


def group(out, rng, kind, t, n, db):
    g = 10 ** (db / 20) / np.sqrt(n)
    for _ in range(n):
        tt = t + rng.normal(0, SIGMA[kind]); k = 1 + rng.uniform(-0.06, 0.06); y = KIND[kind](rng, k) * g * 10 ** (rng.uniform(-3, 3) / 20)
        p = rng.uniform(-0.8, 0.8); L, R = np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4)
        i = int(tt * SR)
        if i < 0 or i >= len(out): continue
        m = min(len(y), len(out) - i); out[i:i + m, 0] += y[:m] * L; out[i:i + m, 1] += y[:m] * R


def hall(rng, rt=2.4):
    n = int(rt * 1.2 * SR); t = np.arange(n) / SR
    ir = rng.standard_normal((n, 2)) * np.exp(-6.9 * t / rt)[:, None]
    ir = sosfilt(butter(1, 3500, "lowpass", fs=SR, output="sos"), ir, axis=0); ir[:int(0.02 * SR)] = 0
    return ir / np.sqrt((ir ** 2).sum(0))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--grid", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--seed", type=int, default=7); ap.add_argument("--wet", type=float, default=0.35); ap.add_argument("--len", type=float, default=70)
    a = ap.parse_args(); G = json.loads(Path(a.grid).read_text()); rng = np.random.default_rng(a.seed)
    N = int(a.len * SR); dry = np.zeros((N, 2)); count = {}
    beats = np.array(G["beats"]); bars = np.array(G.get("bar", []))
    for s in G["sections"]:
        sel = beats[(beats >= s["t0"]) & (beats < s["t1"])]
        f0, f1 = s.get("fade", [0, 0])
        for t in sel:
            fd = f0 + (f1 - f0) * (t - s["t0"]) / max(1e-6, s["t1"] - s["t0"])
            bi = int(np.argmin(np.abs(bars - t))) if len(bars) else 0
            pos = int(round((t - bars[bars <= t + 0.01].max()) / np.median(np.diff(beats)))) if len(bars) and (bars <= t + 0.01).any() else 0
            if s.get("boots") is not None: group(dry, rng, "boot", t, 18, s["boots"] + fd); count["boot"] = count.get("boot", 0) + 1
            if s.get("stomp") is not None and pos == 0: group(dry, rng, "stomp", t, 24, s["stomp"] + fd); count["stomp"] = count.get("stomp", 0) + 1
            if s.get("clap") is not None and pos in (1, 3): group(dry, rng, "clap", t, 20, s["clap"] + fd); count["clap"] = count.get("clap", 0) + 1
            if s.get("chest") is not None and pos == 3 and bi % 2 == 1: group(dry, rng, "chest", t, 20, s["chest"] + fd); count["chest"] = count.get("chest", 0) + 1
    for h in G.get("hits", []):
        group(dry, rng, h["kind"], h["t"], h.get("n", 40), h.get("db", 0)); count["hit-" + h["kind"]] = count.get("hit-" + h["kind"], 0) + 1
    wet = fftconvolve(dry, hall(rng), axes=0)[:N]
    out = dry + a.wet * wet / (np.abs(wet).max() + 1e-12) * np.abs(dry).max()
    k = int(0.4 * SR); out[-k:] *= (np.cos(np.linspace(0, np.pi / 2, k)) ** 2)[:, None]
    out *= 10 ** (-3 / 20) / (np.abs(out).max() + 1e-12)
    sf.write(a.out, out.astype(np.float32), SR, subtype="PCM_24")
    Path(a.out + ".json").write_text(json.dumps({"grid": a.grid, "seed": a.seed, "wet": a.wet, "events": count, "synthesised": True,
        "provenance": "synthesised in perc/bodyperc.py (noise + decaying sines, no samples)", "label": "synthesised body percussion"}, indent=1) + "\n")
    print(a.out, count)


if __name__ == "__main__":
    main()
