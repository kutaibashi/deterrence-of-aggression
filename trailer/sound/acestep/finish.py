"""Release finish for a fitted choir bed: clean low end, room for the voice-over, mono-safe, levelled with headroom.

  crafting-sound run analysis <this> IN.wav --out OUT.wav [--timeline ../vo/timeline.json] [--lufs -18] [--tp -2]

1 high-pass 35 Hz (4th order; nothing a choir needs lives below it), low shelf -1 dB @ 120 Hz (less boom under a voice);
2 static presence dip -1.5 dB @ 2.5 kHz (Q 0.8);
3 with --timeline: a voice-keyed dip of a further -3 dB over 1-4 kHz (band split with linear-phase-free Butterworth
  crossovers, summed back exactly when the dip is 0 dB) while each VO line speaks, 150 ms ramps in and out;
4 side above 150 Hz kept, side below 150 Hz folded to mid (mono-safe low end);
5 level to --lufs integrated (BS.1770, pyloudnorm), then a 4x-oversampled true-peak check; if over --tp a soft
  look-ahead gain ride (5 ms attack, 80 ms release) brings the peaks under; 20 ms fade-in, 400 ms cosine tail to zero.
Writes OUT (48 kHz, PCM 24) and OUT.json with every measured number.
"""
import argparse, json
from pathlib import Path
import numpy as np, soundfile as sf, pyloudnorm as pyln
from scipy.signal import butter, sosfilt, sosfiltfilt, resample_poly

SR = 48000


def peq(x, f, g, q, kind="peak"):
    A = 10 ** (g / 40); w = 2 * np.pi * f / SR; al = np.sin(w) / (2 * q); c = np.cos(w)
    if kind == "peak":
        b = [1 + al * A, -2 * c, 1 - al * A]; a = [1 + al / A, -2 * c, 1 - al / A]
    else:  # low shelf
        s = 2 * np.sqrt(A) * al
        b = [A * ((A + 1) - (A - 1) * c + s), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - s)]
        a = [(A + 1) + (A - 1) * c + s, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - s]
    sos = np.r_[np.array(b) / a[0], np.array(a) / a[0]][None]
    return sosfiltfilt(sos, x, axis=0)


def truepeak(x):
    return 20 * np.log10(np.abs(resample_poly(x, 4, 1, axis=0)).max() + 1e-12)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("inp"); ap.add_argument("--out", required=True)
    ap.add_argument("--timeline"); ap.add_argument("--lufs", type=float, default=-18); ap.add_argument("--tp", type=float, default=-2)
    a = ap.parse_args(); x, sr = sf.read(a.inp, always_2d=True); assert sr == SR
    x = sosfiltfilt(butter(2, 35, "highpass", fs=SR, output="sos"), x, axis=0)
    x = peq(x, 120, -1, 0.7, "shelf"); x = peq(x, 2500, -1.5, 0.8)
    duck = []
    if a.timeline:
        tl = json.loads(Path(a.timeline).read_text()); env = np.zeros(len(x)); r = int(0.15 * SR)
        for ln in tl:
            i0, i1 = int(ln["start"] * SR), int(ln["end"] * SR); env[max(0, i0 - r):min(len(x), i1 + r)] = 1; duck.append([ln["start"], ln["end"]])
        env = np.convolve(env, np.ones(r) / r, "same")
        lo = sosfiltfilt(butter(4, 1000, "lowpass", fs=SR, output="sos"), x, axis=0)
        hi = sosfiltfilt(butter(4, 4000, "highpass", fs=SR, output="sos"), x, axis=0)
        mid = x - lo - hi; g = 10 ** (-3 * env / 20)
        x = lo + hi + mid * g[:, None]
    m, s = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2
    s = s - sosfiltfilt(butter(2, 150, "lowpass", fs=SR, output="sos"), s)
    x = np.stack([m + s, m - s], 1)
    meter = pyln.Meter(SR); l0 = meter.integrated_loudness(x); x = x * 10 ** ((a.lufs - l0) / 20)
    tp0 = truepeak(x); ride = 0.0
    if tp0 > a.tp:
        lim = 10 ** (a.tp / 20) * 0.85; pk = np.abs(x).max(1); look = int(0.005 * SR)
        need = np.minimum(1, lim / np.maximum(pk, 1e-12))
        g = np.ones(len(x)); rel = np.exp(-1 / (0.08 * SR)); att = np.exp(-1 / (0.005 * SR)); cur = 1.0
        tgt = np.convolve(need, np.ones(2 * look) / (2 * look), "same"); tgt = np.minimum(tgt, np.r_[need[look:], np.ones(look)])
        for i in range(len(x)):
            t = tgt[i]; cur = t + (cur - t) * (att if t < cur else rel); g[i] = cur
        x = x * g[:, None]; ride = round(float(20 * np.log10(g.min())), 2)
    k0, k1 = int(0.02 * SR), int(0.4 * SR)
    x[:k0] *= np.linspace(0, 1, k0)[:, None]; x[-k1:] *= (np.cos(np.linspace(0, np.pi / 2, k1)) ** 2)[:, None]
    tp1 = truepeak(x)
    if tp1 > a.tp: x = x * 10 ** ((a.tp - 0.05 - tp1) / 20)                       # last intersample overs: plain trim
    sf.write(a.out, x.astype(np.float32), SR, subtype="PCM_24")
    m, s = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2
    rep = {"in": a.inp, "out": a.out, "integratedLufs": round(meter.integrated_loudness(x), 2), "truePeakDb": round(truepeak(x), 2),
           "monoLufs": round(meter.integrated_loudness(m), 2), "sideMinusMidDb": round(10 * np.log10(np.mean(s ** 2) / np.mean(m ** 2)), 1),
           "peakRideDb": ride, "voDuckWindows": duck, "chain": "HP35, shelf -1@120, -1.5@2.5k, VO-keyed -3 dB 1-4 kHz, mono < 150 Hz"}
    Path(a.out + ".json").write_text(json.dumps(rep, indent=1) + "\n"); print(json.dumps({k: v for k, v in rep.items() if k != "voDuckWindows"}))


if __name__ == "__main__":
    main()
