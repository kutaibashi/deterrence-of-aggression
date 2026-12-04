"""Hum v2 + parade chant, rendered straight from melody.json (project-local; replaces the pyin-guide route).

Why v2 (owner, 2026-12-04: "it has noise, it feels synthesised"): the plugin's hum_synth.py fills EVERY gap with steady
band noise at 0.02 x peak (measured -45 dBFS in all rests of lead-s1, the lower voice's 56 % of rests too), uses white
per-10 ms jitter (3 cents) and shimmer (3 %), one fixed "mm" filter for every singer, and hard-gates harmonics at 5 kHz.

v2 (all values below are what is rendered; label: SYNTHESISED voice, no instruments):
- pitch: score glides (90 ms, log), natural vibrato 5.0-5.6 Hz wandering, onset after min(0.35 s, 30 % of the note),
  depth ramps over 0.4 s to 18-30 cents by loudness; slow drift +-6 cents (0.3 Hz low-passed walk); jitter 1.2 cents
  low-passed at 25 Hz; a 15-cent fall over the last 150 ms of each phrase.
- loudness: attack 100-160 ms (softer = slower), release 140 ms, shimmer 2 % low-passed at 8 Hz.
- source: harmonics with a loudness-dependent tilt (k^-1.9 at ppp/pp -> k^-1.25 at ff, louder = brighter), tapered
  smoothly 3.5-6 kHz (no cliff); breath noise coupled to voicing at -38 dB (silent in rests).
- filter: per-singer formant scale (0.94-1.06). Two chains blended by "openness": closed "mm" (nasal murmur
  ~260 Hz, anti-resonance ~1 kHz, weak 2.3 kHz) and a half-open "oo" (F1 ~360, F2 ~780, F3 ~2400); openness follows
  loudness (0 at pp, 0.55 at ff), so the lift opens the mouth a little.
- breaths: one shaped inhale (0.25-0.45 s, 600-3000 Hz) before each phrase that follows a rest >= 0.4 s; true
  silence otherwise.
- layers: each singer is its own render (own seed, formant scale, +-cents, 10-30 ms late), no pitch-shifting.
- room: synthetic small hall IR (8 early taps 7-41 ms + decaying noise, RT60 ~0.75 s, stereo), wet -20 dB (hum),
  -13 dB (chant).
- chant ("hum-ha"): wordless, 90 BPM grid from t = 0 (one beat = 0.6667 s; 12.0 s and 46.0 s fall on the grid, every
  board cut of 40 frames = 2 beats = one "hum-ha"). "hum" 0.30 s nasal on the beat, "ha" on the off-beat: 55 ms
  aspiration into an open "a" (F1 ~700, F2 ~1200, F3 ~2500) for 0.20 s, +4 dB accent, slight pitch fall; every syllable ends in a 40 ms fade and starts in 4 ms (no clicks). 8 men:
  timing sigma 12 ms, pitch sigma 12 cents, formant scale 0.92-1.08, half on D3 and half on A2, spread across the
  stereo field. Sections 12.0-40.0 s (soft entry, full by 30 s) and 46.0-57.3 s (full by 52 s).

  crafting-sound run analysis <this>/synth2.py --melody melody.json --out-dir bed2 [--seed 1]
"""
import argparse, json
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, lfilter, fftconvolve

SR = 48000
CTL = 0.005                       # control step 5 ms
DYN_DB = {"ppp": -24, "pp": -18, "p": -12, "mp": -8, "mf": -5, "f": -2, "ff": 0}


def lp_noise(rng, n, fc, fs):
    x = rng.normal(0, 1, n); sos = butter(2, fc, fs=fs, output="sos"); y = sosfilt(sos, x)
    return y / (np.std(y) + 1e-12)


def resonator(x, f, bw):
    r = np.exp(-np.pi * bw / SR); th = 2 * np.pi * f / SR
    return lfilter([1 - r], [1, -2 * r * np.cos(th), r * r], x)


def antires(x, f, bw):
    r = np.exp(-np.pi * bw / SR); th = 2 * np.pi * f / SR
    b = np.array([1, -2 * r * np.cos(th), r * r]); return lfilter(b / b.sum(), [1], x)


def controls(notes, length, rng, cents_off=0.0, delay=0.0):
    """Per-5 ms f0 (Hz), level (linear), openness, voiced; plus phrase starts and rest lengths."""
    m = int(length / CTL) + 1; t = np.arange(m) * CTL
    f0 = np.full(m, np.nan); lev = np.zeros(m); vib_depth = np.zeros(m); att = np.zeros(m)
    for i, x in enumerate(notes):
        a, b = x["start"] + delay, x["end"] + delay
        sel = (t >= a) & (t < b); f0[sel] = x["hz"]
        lev[sel] = 10 ** (DYN_DB[x["dyn"]] / 20)
        dur = b - a; on = min(0.35, 0.3 * dur); depth = np.interp(DYN_DB[x["dyn"]], [-24, 0], [18, 30])
        tt = t[sel] - a; vib_depth[sel] = depth * np.clip((tt - on) / 0.4, 0, 1)
    voiced = np.isfinite(f0)
    # glides between joined notes (log-frequency, 90 ms)
    for x, y in zip(notes, notes[1:]):
        if abs(y["start"] - x["end"]) < 1e-6:
            c = x["end"] + delay; sel = (t >= c - 0.045) & (t < c + 0.045)
            w = np.clip((t[sel] - (c - 0.045)) / 0.09, 0, 1); w = 0.5 - 0.5 * np.cos(np.pi * w)
            f0[sel] = np.exp(np.log(x["hz"]) * (1 - w) + np.log(y["hz"]) * w)
    # phrases
    starts, ends = [], []
    for i, x in enumerate(notes):
        if i == 0 or abs(x["start"] - notes[i - 1]["end"]) > 1e-6: starts.append(x["start"] + delay)
        if i == len(notes) - 1 or abs(notes[i + 1]["start"] - x["end"]) > 1e-6: ends.append(x["end"] + delay)
    # loudness envelope: attack by loudness, release 140 ms, smoothed level moves
    env = np.zeros(m)
    for s, e in zip(starts, ends):
        sel = (t >= s) & (t < e); seg = lev[sel]
        atk = np.interp(20 * np.log10(seg[0] + 1e-9), [-24, 0], [0.16, 0.10])
        tt = t[sel] - s; up = np.clip(tt / atk, 0, 1) ** 1.5
        dn = np.clip((e - t[sel]) / 0.14, 0, 1)
        k = max(1, int(0.06 / CTL)); sm = np.convolve(np.pad(seg, (k, k), mode="edge"), np.ones(k) / k, "same")[k:-k]
        env[sel] = sm * up * dn
        fall = (t >= e - 0.15) & (t < e); f0[fall] *= 2 ** (-15 * ((t[fall] - (e - 0.15)) / 0.15) / 1200)
    f0 = np.where(voiced, f0, np.nan)
    # vibrato, drift, jitter
    rate = 5.3 + 0.3 * lp_noise(rng, m, 0.2, 1 / CTL)
    vib = vib_depth * np.sin(2 * np.pi * np.cumsum(rate) * CTL + rng.uniform(0, 6.28))
    drift = 6 * lp_noise(rng, m, 0.3, 1 / CTL); jit = 1.2 * lp_noise(rng, m, 25, 1 / CTL)
    cents = vib + drift + jit + cents_off
    shim = 1 + 0.02 * lp_noise(rng, m, 8, 1 / CTL)
    openness = np.clip(np.interp(20 * np.log10(np.maximum(env, 1e-6)), [-18, 0], [0, 0.55]), 0, 0.55)
    return t, f0, cents, env * shim, openness, starts, ends


def render_voice(notes, length, seed, fscale=1.0, cents_off=0.0, delay=0.0, breaths=True):
    rng = np.random.default_rng(seed)
    t, f0, cents, env, openness, starts, ends = controls(notes, length, rng, cents_off, delay)
    n = int(round(length * SR)); ta = np.arange(n) / SR
    fz = np.where(np.isfinite(f0), f0, 120.0) * 2 ** (cents / 1200)
    f = np.interp(ta, t, fz); a = np.interp(ta, t, env); op = np.interp(ta, t, openness)
    tilt = np.interp(20 * np.log10(np.maximum(a, 1e-6)), [-18, 0], [1.9, 1.25])
    phase = 2 * np.pi * np.cumsum(f) / SR; src = np.zeros(n)
    for k in range(1, 48):
        hk = k * f
        if hk.min() > 6000: break
        taper = np.clip((6000 - hk) / 2500, 0, 1) ** 2
        src += taper * k ** (-tilt) * np.sin(k * phase + 0.3 * k)
    breathy = sosfilt(butter(2, [1000, 6000], btype="band", fs=SR, output="sos"), rng.normal(0, 1, n))
    src = src + 10 ** (-38 / 20) * breathy * (np.abs(np.sin(phase / 2)) ** 4) * 3
    y = src * a
    s = fscale
    mm = antires(resonator(y, 260 * s, 70) + 0.10 * resonator(y, 2300 * s, 180), 1000 * s, 250)
    oo = resonator(y, 360 * s, 80) + 0.55 * resonator(y, 780 * s, 110) + 0.12 * resonator(y, 2400 * s, 200)
    mm /= np.sqrt(np.mean(mm ** 2) + 1e-12); oo /= np.sqrt(np.mean(oo ** 2) + 1e-12)
    out = (1 - op) * mm + op * oo
    out *= np.sqrt(np.mean(y ** 2) + 1e-12) / (np.sqrt(np.mean(out ** 2)) + 1e-12)
    if breaths:
        prev_end = -10.0; bsos = butter(2, [600, 3000], btype="band", fs=SR, output="sos")
        for s0, e0 in zip(starts, ends):
            rest = s0 - prev_end
            if rest >= 0.4:
                d = min(0.45, max(0.25, rest - 0.15)); b0 = s0 - d - 0.05
                i0, i1 = int(max(0, b0) * SR), int(max(0, b0 + d) * SR)
                if i1 > i0:
                    w = np.sin(np.linspace(0, np.pi, i1 - i0)) ** 2
                    lvl = np.interp(ta[min(n - 1, int(s0 * SR) + int(0.3 * SR))], ta, a) if s0 < length else 0
                    out[i0:i1] += sosfilt(bsos, rng.normal(0, 1, i1 - i0)) * w * 0.05 * max(lvl, 0.05)
            prev_end = e0
    return out


def chant(length, seed, sections, bpm=90):
    beat = 60 / bpm; n = int(round(length * SR)); L = np.zeros(n); R = np.zeros(n)
    rng = np.random.default_rng(seed)
    men = [{"fs": rng.uniform(0.92, 1.08), "hz": (146.83 if i % 2 == 0 else 110.0) * 2 ** (rng.normal(0, 12) / 1200),
            "pan": np.linspace(-0.8, 0.8, 8)[i], "seed": seed * 100 + i} for i in range(8)]
    hsos = butter(2, [400, 4000], btype="band", fs=SR, output="sos")
    for (s0, e0, full_at) in sections:
        k0 = int(np.ceil(s0 / beat - 1e-9)); k1 = int(np.floor(e0 / beat))
        for k in range(k0, k1):
            tb = k * beat; is_ha = (k - k0) % 2 == 1
            g = 10 ** (np.interp(tb, [s0, full_at], [-10, 0]) / 20) * np.clip((e0 - tb) / 0.7, 0, 1)
            for mn in men:
                r = np.random.default_rng(mn["seed"] * 1000 + k)
                st = tb + r.normal(0, 0.012); i0 = int(st * SR)
                dur = 0.20 if is_ha else 0.30; m = int(dur * SR); tt = np.arange(m) / SR
                f = mn["hz"] * 2 ** ((r.normal(0, 4) + (-40 * tt / dur if is_ha else -10 * tt / dur)) / 1200)
                ph = 2 * np.pi * np.cumsum(f) / SR
                src = sum(kk ** -1.3 * np.sin(kk * ph) for kk in range(1, 30) if kk * mn["hz"] < 5500)
                env = np.minimum(1, tt / 0.03) * np.exp(-tt / (0.10 if is_ha else 0.16))
                v = src * env
                if is_ha:
                    voc = (resonator(v, 700 * mn["fs"], 110) + 0.7 * resonator(v, 1200 * mn["fs"], 130)
                           + 0.25 * resonator(v, 2500 * mn["fs"], 200))
                    h = int(0.055 * SR); asp = sosfilt(hsos, r.normal(0, 1, h)) * np.sin(np.linspace(0, np.pi, h)) ** 1.5
                    asp = resonator(asp, 1200 * mn["fs"], 400) * 0.6
                    voc /= (np.abs(voc).max() + 1e-9); asp /= (np.abs(asp).max() + 1e-9)
                    seg = np.concatenate([asp * 0.35, voc]) * 10 ** (4 / 20); i0 -= h
                else:
                    voc = antires(resonator(v, 260 * mn["fs"], 70) + 0.1 * resonator(v, 2300 * mn["fs"], 180), 1000 * mn["fs"], 250)
                    seg = voc / (np.abs(voc).max() + 1e-9)
                tl = int(0.04 * SR); seg = seg.copy(); seg[-tl:] *= np.cos(np.linspace(0, np.pi / 2, tl)) ** 2   # no cut-off click
                hd = int(0.004 * SR); seg[:hd] *= np.sin(np.linspace(0, np.pi / 2, hd)) ** 2
                i0 = max(0, i0); seg = seg[: max(0, n - i0)] * g
                L[i0:i0 + len(seg)] += seg * (0.5 - mn["pan"] / 2); R[i0:i0 + len(seg)] += seg * (0.5 + mn["pan"] / 2)
    return np.stack([L, R], 1)


def room_ir(seed, rt60=0.75, length=1.2):
    rng = np.random.default_rng(seed); n = int(length * SR); t = np.arange(n) / SR
    irs = []
    for ch in range(2):
        tail = rng.normal(0, 1, n) * 10 ** (-3 * t / rt60); tail = sosfilt(butter(1, 5000, fs=SR, output="sos"), tail)
        tail[: int(0.012 * SR)] = 0
        for d in rng.uniform(0.007, 0.041, 8):
            tail[int(d * SR)] += rng.uniform(0.3, 0.7) * rng.choice([-1, 1]) * 8
        irs.append(tail / np.sqrt(np.sum(tail ** 2)))
    return irs


def add_room(st, wet_db, seed):
    irs = room_ir(seed); n = len(st)
    wet = np.stack([fftconvolve(st.mean(1), irs[c])[:n] for c in range(2)], 1)
    return st + 10 ** (wet_db / 20) * wet / (np.sqrt(np.mean(wet ** 2)) + 1e-12) * np.sqrt(np.mean(st ** 2))


KNOTS = [(0, 0), (14, 0), (16, 1), (39.6, 1), (41, 0), (46.6, 0), (48, 1), (67, 1), (68, 0), (70, 0)]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--melody", required=True); ap.add_argument("--out-dir", required=True)
    ap.add_argument("--seed", type=int, default=1); a = ap.parse_args()
    m = json.loads(Path(a.melody).read_text()); L = m["lengthS"]; n = int(round(L * SR)); out = Path(a.out_dir); out.mkdir(parents=True, exist_ok=True)
    s = a.seed * 10
    lead = render_voice(m["lead"], L, s + 1, 1.00, 0, 0.0)
    dL = render_voice(m["lead"], L, s + 2, 0.96, +6, 0.024, breaths=False)
    dR = render_voice(m["lead"], L, s + 3, 1.05, -5, 0.013, breaths=False)
    low = render_voice(m["lower"], L, s + 4, 0.95, 0, 0.008)
    low2 = render_voice(m["lower"], L, s + 5, 1.03, +4, 0.027, breaths=False)
    w = np.interp(np.arange(n) / SR, [k[0] for k in KNOTS], [k[1] for k in KNOTS]); w = np.sin(w * np.pi / 2) ** 2
    g = lambda db: 10 ** (db / 20); pan = 0.6; lg = g(m["lowerVoiceGainDb"])
    Lc = lead + w * g(-3) * (dL * (0.5 + pan / 2) + dR * (0.5 - pan / 2)) + lg * (low * 0.55 + g(-4) * low2 * 0.45)
    Rc = lead + w * g(-3) * (dL * (0.5 - pan / 2) + dR * (0.5 + pan / 2)) + lg * (low * 0.45 + g(-4) * low2 * 0.55)
    hum = add_room(np.stack([Lc, Rc], 1), -20, s + 7)
    ch = chant(L, s + 9, [(12.0, 40.0, 30.0), (46.0, 57.3, 52.0)])
    ch = add_room(ch, -13, s + 8)
    # chant level: its loudest pair 3 dB under the hum's level at the same time (measured per 1 s window at the mix)
    hr = np.sqrt(np.mean(hum[int(52 * SR):int(57 * SR)] ** 2)); cr = np.sqrt(np.mean(ch[int(52 * SR):int(57 * SR)] ** 2))
    ch *= g(-3) * hr / (cr + 1e-12)
    def fin(x):
        x = x[:n].copy(); k0, k1 = int(0.005 * SR), int(0.3 * SR)
        x[:k0] *= (np.sin(np.linspace(0, np.pi / 2, k0)) ** 2)[:, None]; x[-k1:] *= (np.cos(np.linspace(0, np.pi / 2, k1)) ** 2)[:, None]
        return x
    hum, ch = fin(hum), fin(ch); both = hum + ch
    peak = max(np.abs(hum).max(), np.abs(both).max()); sc = g(-2) / peak   # same gain on every file: they stay level-matched
    meta = {"synthesised": True, "style": "layered", "label": "synthesised hum and chant (wordless male voices; no instruments)",
            "melody": str(Path(a.melody).resolve()), "seed": a.seed, "renderer": str(Path(__file__).resolve())}
    for name, x in (("hum2-70s.wav", hum), ("chant-70s.wav", ch), ("hum2-chant-70s.wav", both)):
        p = out / name; sf.write(p, (x * sc).astype(np.float32), SR, subtype="PCM_24")
        Path(str(p) + ".json").write_text(json.dumps({**meta, "file": name, "seconds": n / SR}, indent=1) + "\n"); print(p)


if __name__ == "__main__":
    main()
