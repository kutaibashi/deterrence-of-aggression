"""Deep male choir bed, voices only, rendered in code (project-local; builds on hum/synth2.py). SYNTHESISED, wordless.

Owner, 2026-12-04: a game-score feel ("Preserver", "Theme of Redmane Castle") with human voices, no music. Style only:
nothing of their melodies, harmonies or rhythms is used. Score: choir/score.json (written by this file from SCORE
below; documented in hum/melody.md, "Choir score").

Per singer: harmonic source (tilt by loudness, taper 3.5-6 kHz), three vowel filter chains blended over time
("mm" nasal, "oh" F1 450/F2 800/F3 2500, "ah" F1 700/F2 1150/F3 2600, scaled per singer 0.92-1.08), vibrato
4.6-5.8 Hz at 12-30 cents with its own phase, drift +-8 cents, detune sigma 7 cents, onset scatter sigma 25 ms,
slow swells (level smoothed over 0.35 s), staggered choral breathing (each singer drops 0.45 s at its own bar
lines, about every 3 bars). 4 parts x 4 singers: bass, baritone 1, baritone 2, tenor (the melody).
Vocal percussion: "hum-ha" chant, 12 men on E2/B2, 90 BPM grid from t = 0 (one "hum-ha" per 40-frame board cut),
and breath hits ("hah!", 12 men, 120 ms) on section downbeats. No stomps or claps (body sounds are not voice).
Hall: synthetic stereo IR, RT60 2.4 s, wet -8 dB.

  crafting-sound run analysis <this>/choir.py --out-dir choir/out [--start 0 --end 70] [--singers 4] [--seed 1]
"""
import argparse, json, sys
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve

sys.path.insert(0, "/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound/hum")
from synth2 import resonator, antires, lp_noise  # noqa: E402

SR = 48000; BAR = 8 / 3; HALF = BAR / 2
DYN = {"ppp": -26, "pp": -20, "p": -14, "mp": -10, "mf": -7, "f": -4, "ff": -1}
NOTE = {"E2": 82.41, "F2": 87.31, "F#2": 92.50, "G2": 98.00, "A2": 110.00, "B2": 123.47, "C3": 130.81, "D3": 146.83,
        "D#3": 155.56, "E3": 164.81, "F3": 174.61, "F#3": 185.00, "G3": 196.00, "G#3": 207.65, "A3": 220.00, "B3": 246.94,
        "C4": 261.63, "D4": 293.66, "D#4": 311.13, "E4": 329.63, "F#4": 369.99, "G4": 392.00, "G#4": 415.30}
LOWER = {"Em": ["E2", "B2", "E3"], "C/E": ["E2", "C3", "G3"], "C": ["C3", "E3", "G3"], "Am": ["A2", "C3", "E3"],
         "B": ["B2", "D#3", "F#3"], "F": ["F2", "C3", "F3"], "D/F#": ["F#2", "D3", "A3"], "E": ["E2", "B2", "E3"],
         "D": ["D3", "F#3", "A3"]}
TRANSPOSE = 1                                     # semitones: written in E minor, sounded in F minor
NOTE = {k: v * 2 ** (TRANSPOSE / 12) for k, v in NOTE.items()}
# (start, end, chord, dyn, vowel, tenor melody per half bar or None). Written in E minor note names; SOUNDED a
# semitone up (F minor, TRANSPOSE = 1), the tonal centre of the owner's two Suno sketches (refs/suno). v2 after the
# sketch analysis: the build runs on the sketches' Aeolian loop i-bVII-bVI-bVII (here Em-D-C-D); Homs keeps the
# Kurd bII (F) and Hijaz V (B); the heroic entries carry the rising 1-b3-4-5 call heard at 3.8-8.5 s of sketch B
# (F-Ab-Bb-C there, E-G-A-B written here); the melody tops out at E4 written (F4 sounded) for one untrained voice.
SCORE = [
    (0.0, 8.0, "Em", "pp", "mm", None),
    (9.333, 10.667, "C/E", "p", "oh", ["G3"]), (10.667, 12.0, "D", "mf", "oh", ["A3"]),
    (12.0, 14.667, "Em", "mp", "oh", ["E3", "G3"]), (14.667, 17.333, "D", "mp", "oh", ["A3", "F#3"]),
    (17.333, 20.0, "C", "mf", "oh", ["G3", "E3"]), (20.0, 22.667, "D", "mf", "ah", ["F#3", "A3"]),
    (22.667, 25.333, "Em", "p", "oh", ["G3", "E3"]), (25.333, 28.0, "C/E", "p", "oh", ["E3", "G3"]),
    (28.0, 30.667, "D", "mp", "oh", ["A3", "D4"]),
    (30.667, 33.333, "F", "f", "ah", ["A3", "C4"]), (33.333, 36.0, "C", "f", "ah", ["E4", "C4"]),
    (36.0, 38.667, "B", "f", "ah", ["D#4", "B3"]), (38.667, 40.0, "Em", "mp", "ah", ["B3"]),
    (40.0, 42.667, "Em", "pp", "mm", None), (42.667, 45.333, "Am", "ppp", "mm", None),
    (46.0, 48.667, "Em", "mf", "ah", ["E3", "G3"]), (48.667, 51.333, "Am", "f", "ah", ["A3", "C4"]),
    (51.333, 52.0, "B", "f", "ah", ["B3"]),
    (52.0, 54.667, "C", "ff", "ah", ["C4", "E4"]), (54.667, 57.333, "D/F#", "ff", "ah", ["D4", "A3"]),
    (57.333, 60.0, "E", "ff", "ah", ["E4", "E4"]),
    (60.0, 62.667, "C", "mp", "oh", ["C4", "G3"]), (62.667, 65.333, "Am", "p", "oh", ["A3", "E3"]),
    (65.333, 68.0, "Em", "p", "oh", ["B3", "G3"]), (68.0, 69.7, "E", "pp", "mm", ["G#3"]),
]
CHANT = [(12.0, 40.0, 30.0), (46.0, 57.333, 52.0)]
HITS = [9.333, 12.0, 30.667, 46.0, 52.0, 57.333]
VOWELS = ("mm", "oh", "ah")


def part_notes(part):
    out = []
    for s, e, ch, dyn, vow, mel in SCORE:
        if part < 3:
            out.append((s, e, NOTE[LOWER[ch][part]], dyn, vow))
        elif mel:
            step = (e - s) / len(mel)
            for i, m in enumerate(mel):
                out.append((s + i * step, s + (i + 1) * step, NOTE[m], dyn, vow))
    return out


def render_singer(notes, length, seed, fscale, start, end, breathe=True):
    rng = np.random.default_rng(seed); n = int(round((end - start) * SR)); t = start + np.arange(n) / SR
    ctl = 0.005; m = int((end - start) / ctl) + 1; tc = start + np.arange(m) * ctl
    f0 = np.full(m, np.nan); lev = np.zeros(m); vw = np.zeros((3, m))
    cents_off = rng.normal(0, 7)
    # staggered breathing: drop 0.45 s before some bar lines
    bars = np.arange(0, length, BAR); holes = [b for b in bars if breathe and rng.random() < 0.33]
    for s, e, hz, dyn, vow in notes:
        s2 = s + rng.normal(0, 0.025); sel = (tc >= s2) & (tc < e)
        f0[sel] = hz; lev[sel] = 10 ** (DYN[dyn] / 20); vw[VOWELS.index(vow), sel] = 1
    for b in holes:
        lev[(tc >= b - 0.45) & (tc < b)] = 0
    # vowel through rests: hold the last vowel (or the next one before the first note), so the blend never collapses
    # to zero while the level is still fading (a hard 0 -> 1 jump in the weights clicked at 9.23, 45.9 and 69.8 s)
    has = vw.sum(0) > 0
    if has.any():
        idx = np.where(has, np.arange(m), -1); idx = np.maximum.accumulate(idx); first = np.argmax(has)
        idx[idx < 0] = first; vw = vw[:, idx]
    k = int(0.35 / ctl); pad = lambda x: np.pad(x, (k, k), mode="edge")
    lev = np.convolve(pad(lev), np.ones(k) / k, "same")[k:-k]
    for i in range(3):
        vw[i] = np.convolve(pad(vw[i]), np.ones(k // 2) / (k // 2), "same")[k:-k]
    vw /= vw.sum(0, keepdims=True) + 1e-9
    fill = pd_fill(f0)
    rate = rng.uniform(4.6, 5.8) + 0.3 * lp_noise(rng, m, 0.2, 1 / ctl)
    depth = np.interp(20 * np.log10(np.maximum(lev, 1e-6)), [-26, -1], [12, 30])
    cents = depth * np.sin(2 * np.pi * np.cumsum(rate) * ctl + rng.uniform(0, 6.28)) + 8 * lp_noise(rng, m, 0.3, 1 / ctl) \
        + 1.2 * lp_noise(rng, m, 25, 1 / ctl) + cents_off
    f = np.interp(t, tc, fill * 2 ** (cents / 1200)); a = np.interp(t, tc, lev * (1 + 0.02 * lp_noise(rng, m, 8, 1 / ctl)))
    tilt = np.interp(20 * np.log10(np.maximum(a, 1e-6)), [-26, -1], [1.9, 1.2])
    ph = 2 * np.pi * np.cumsum(f) / SR + rng.uniform(0, 6.28); src = np.zeros(n)
    for kk in range(1, 60):
        hk = kk * f
        if hk.min() > 6000: break
        src += np.clip((6000 - hk) / 2500, 0, 1) ** 2 * kk ** (-tilt) * np.sin(kk * ph + 0.3 * kk)
    y = src * a; s = fscale
    chains = [antires(resonator(y, 260 * s, 70) + 0.1 * resonator(y, 2300 * s, 180), 1000 * s, 250),
              resonator(y, 450 * s, 90) + 0.6 * resonator(y, 800 * s, 110) + 0.15 * resonator(y, 2500 * s, 200),
              resonator(y, 700 * s, 110) + 0.7 * resonator(y, 1150 * s, 130) + 0.25 * resonator(y, 2600 * s, 200)]
    chains = [c / (np.sqrt(np.mean(c ** 2)) + 1e-12) for c in chains]
    w = [np.interp(t, tc, vw[i]) for i in range(3)]
    out = sum(w[i] * chains[i] for i in range(3))
    return out * np.sqrt(np.mean(y ** 2) + 1e-12) / (np.sqrt(np.mean(out ** 2)) + 1e-12)


def pd_fill(f0):
    idx = np.arange(len(f0)); good = np.isfinite(f0)
    return np.interp(idx, idx[good], f0[good]) if good.any() else np.full(len(f0), 120.0)


def chant_low(start, end, seed, men=12, bpm=90):
    beat = 60 / bpm; n = int(round((end - start) * SR)); L = np.zeros(n); R = np.zeros(n); rng = np.random.default_rng(seed)
    crew = [{"fs": rng.uniform(0.92, 1.08), "hz": (82.41 if i % 2 == 0 else 123.47) * 2 ** (rng.normal(0, 12) / 1200),
             "pan": np.linspace(-0.85, 0.85, men)[i], "seed": seed * 100 + i} for i in range(men)]
    hsos = butter(2, [300, 4000], btype="band", fs=SR, output="sos")
    for s0, e0, full in CHANT:
        k0, k1 = int(np.ceil(s0 / beat - 1e-9)), int(np.floor(e0 / beat))
        for k in range(k0, k1):
            tb = k * beat
            if not (start - 0.5 <= tb < end): continue
            ha = (k - k0) % 2 == 1; g = 10 ** (np.interp(tb, [s0, full], [-10, 0]) / 20) * np.clip((e0 - tb) / 0.7, 0, 1)
            for c in crew:
                r = np.random.default_rng(c["seed"] * 1000 + k); i0 = int((tb + r.normal(0, 0.014) - start) * SR)
                dur = 0.22 if ha else 0.32; m = int(dur * SR); tt = np.arange(m) / SR
                fz = c["hz"] * 2 ** ((r.normal(0, 4) + (-50 * tt / dur if ha else -10 * tt / dur)) / 1200)
                ph = 2 * np.pi * np.cumsum(fz) / SR
                src = sum(kk ** -1.15 * np.sin(kk * ph) for kk in range(1, 45) if kk * c["hz"] < 5500)
                v = src * np.minimum(1, tt / 0.025) * np.exp(-tt / (0.11 if ha else 0.17))
                if ha:
                    voc = resonator(v, 700 * c["fs"], 110) + 0.7 * resonator(v, 1150 * c["fs"], 130) + 0.25 * resonator(v, 2600 * c["fs"], 200)
                    h = int(0.06 * SR); asp = resonator(sosfilt(hsos, r.normal(0, 1, h)) * np.sin(np.linspace(0, np.pi, h)) ** 1.5, 1150 * c["fs"], 400)
                    voc /= np.abs(voc).max() + 1e-9; asp /= np.abs(asp).max() + 1e-9
                    seg = np.concatenate([asp * 0.4, voc]) * 10 ** (4 / 20); i0 -= h
                else:
                    voc = antires(resonator(v, 260 * c["fs"], 70) + 0.1 * resonator(v, 2300 * c["fs"], 180), 1000 * c["fs"], 250)
                    seg = voc / (np.abs(voc).max() + 1e-9)
                tl, hd = int(0.04 * SR), int(0.004 * SR); seg = seg.copy()
                seg[-tl:] *= np.cos(np.linspace(0, np.pi / 2, tl)) ** 2; seg[:hd] *= np.sin(np.linspace(0, np.pi / 2, hd)) ** 2
                if i0 < 0: seg = seg[-i0:]; i0 = 0
                seg = seg[: max(0, n - i0)] * g
                L[i0:i0 + len(seg)] += seg * (0.5 - c["pan"] / 2); R[i0:i0 + len(seg)] += seg * (0.5 + c["pan"] / 2)
    return np.stack([L, R], 1)


def breath_hits(start, end, seed, men=12):
    n = int(round((end - start) * SR)); st = np.zeros((n, 2)); rng = np.random.default_rng(seed)
    sos = butter(2, [300, 3500], btype="band", fs=SR, output="sos")
    for hit in HITS:
        if not (start <= hit < end): continue
        for i in range(men):
            fs = rng.uniform(0.92, 1.08); d = int(0.12 * SR); x = sosfilt(sos, rng.normal(0, 1, d))
            x = resonator(x, 700 * fs, 300) + 0.6 * resonator(x, 1150 * fs, 300)
            x *= np.minimum(1, np.arange(d) / (0.008 * SR)) * np.exp(-np.arange(d) / (0.045 * SR)); x /= np.abs(x).max() + 1e-9
            i0 = max(0, int((hit + rng.normal(0, 0.01) - start) * SR)); pan = rng.uniform(-0.8, 0.8)
            x = x[: max(0, n - i0)]; st[i0:i0 + len(x), 0] += x * (0.5 - pan / 2); st[i0:i0 + len(x), 1] += x * (0.5 + pan / 2)
    return st


def hall(st, seed, rt60=2.4, wet_db=-8):
    rng = np.random.default_rng(seed); L = int(rt60 * 1.3 * SR); t = np.arange(L) / SR; n = len(st); wet = np.zeros_like(st)
    for ch in range(2):
        ir = rng.normal(0, 1, L) * 10 ** (-3 * t / rt60); ir = sosfilt(butter(1, 4500, fs=SR, output="sos"), ir); ir[: int(0.025 * SR)] = 0
        ir /= np.sqrt(np.sum(ir ** 2)); wet[:, ch] = fftconvolve(st.mean(1), ir)[:n]
    rms = lambda x: np.sqrt(np.mean(x ** 2)) + 1e-12
    return st + 10 ** (wet_db / 20) * wet * rms(st) / rms(wet)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out-dir", required=True); ap.add_argument("--start", type=float, default=0.0)
    ap.add_argument("--end", type=float, default=70.0); ap.add_argument("--singers", type=int, default=4); ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--tag", default="")
    a = ap.parse_args(); out = Path(a.out_dir); out.mkdir(parents=True, exist_ok=True)
    (out.parent / "score.json").write_text(json.dumps({"bar_s": BAR, "grid": "90 BPM from t = 0", "lower": LOWER, "score": SCORE,
                                                       "chant": CHANT, "hits": HITS}, indent=1, ensure_ascii=False))
    n = int(round((a.end - a.start) * SR)); choir = np.zeros((n, 2)); rng = np.random.default_rng(a.seed)
    pans = {0: (-0.25, 0.1), 1: (0.15, 0.6), 2: (-0.6, -0.15), 3: (-0.4, 0.4)}
    gains = {0: 1.0, 1: 0.8, 2: 0.75, 3: 0.85}
    for part in range(4):
        notes = part_notes(part)
        for j in range(a.singers):
            y = render_singer(notes, 70.0, a.seed * 1000 + part * 50 + j, rng.uniform(0.92, 1.08), a.start, a.end)
            p = rng.uniform(*pans[part]); choir[:, 0] += gains[part] * y * (0.5 - p / 2); choir[:, 1] += gains[part] * y * (0.5 + p / 2)
    choir = hall(choir, a.seed + 7)
    ch = chant_low(a.start, a.end, a.seed + 9) + 0.5 * breath_hits(a.start, a.end, a.seed + 11)
    ch = hall(ch, a.seed + 8, rt60=2.0, wet_db=-10)
    rms = lambda x: np.sqrt(np.mean(x ** 2)) + 1e-12
    ch *= 10 ** (-4 / 20) * rms(choir) / rms(ch)               # chant 4 dB under the choir's average level
    def fin(x):
        x = x.copy(); k0, k1 = int(0.005 * SR), int(0.3 * SR)
        x[:k0] *= (np.sin(np.linspace(0, np.pi / 2, k0)) ** 2)[:, None]; x[-k1:] *= (np.cos(np.linspace(0, np.pi / 2, k1)) ** 2)[:, None]; return x
    choir, ch = fin(choir), fin(ch); both = choir + ch; sc = 10 ** (-2 / 20) / max(np.abs(choir).max(), np.abs(both).max())
    meta = {"synthesised": True, "style": "layered", "label": "synthesised male choir and chant (wordless; no instruments)",
            "renderer": str(Path(__file__).resolve()), "start": a.start, "end": a.end, "singersPerPart": a.singers, "seed": a.seed}
    for name, x in ((f"choir{a.tag}.wav", choir), (f"choir-chant{a.tag}.wav", both)):
        p = out / name; sf.write(p, (x * sc).astype(np.float32), SR, subtype="PCM_24")
        Path(str(p) + ".json").write_text(json.dumps({**meta, "file": name}, indent=1) + "\n"); print(p)


if __name__ == "__main__":
    main()
