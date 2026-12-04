"""Soften low-band thumps (kick- or tom-like attacks, 60-600 Hz) that ride the start of sung notes.

  crafting-sound run analysis <this> IN.wav --out OUT.wav [--z 7]

Detection: 60-600 Hz energy (STFT, 5 ms hop) jumping more than z dB over its own 200 ms running mean, and the
waveform peak in the 60 ms after it at least 1.6x the peak of the 120-320 ms that follow (an attack, not a swell).
Repair, per channel: inside [t - 15 ms, t + 70 ms] every STFT bin is limited to its level at t + 120 ms (the sung
note that follows), phase kept, 10 ms raised-cosine edges. The note itself is kept; only the hit on its front goes.
Writes OUT and OUT.json (times and attack ratios).
"""
import argparse, json
from pathlib import Path
import numpy as np, soundfile as sf, librosa


def detect(x, sr, z):
    m = x.mean(1); S = np.abs(librosa.stft(m, n_fft=1024, hop_length=240)); f = librosa.fft_frequencies(sr=sr, n_fft=1024)
    r = 20 * np.log10(S[(f > 60) & (f < 600)].sum(0) + 1e-9); base = np.convolve(r, np.ones(41) / 41, "same")
    out = []
    for i in np.flatnonzero(r - base > z):
        t = i * 240 / sr
        if out and t - out[-1][0] < 0.25: continue
        a = np.abs(m[int(t * sr):int((t + 0.06) * sr)]).max(initial=0)
        b = np.abs(m[int((t + 0.12) * sr):int((t + 0.32) * sr)]).max(initial=1e-9)
        if a / b >= 1.6: out.append((round(float(t), 3), round(float(a / b), 2)))
    return out


def repair(x, sr, hits):
    nf, hop = 2048, 128; y = np.zeros_like(x)
    for c in range(x.shape[1]):
        D = librosa.stft(x[:, c], n_fft=nf, hop_length=hop); M, P = np.abs(D), np.angle(D)
        for t, _ in hits:
            a, b = int((t - 0.015) * sr / hop), int((t + 0.07) * sr / hop)
            pr = min(M.shape[1] - 1, int((t + 0.12) * sr / hop)); ref = M[:, pr].copy(); edge = 0.01 * sr / hop
            for k in range(max(0, a), min(M.shape[1], b)):
                w = 1.0
                if k - a < edge: w = 0.5 - 0.5 * np.cos(np.pi * (k - a) / edge)
                if b - k < edge: w = min(w, 0.5 - 0.5 * np.cos(np.pi * (b - k) / edge))
                M[:, k] = (1 - w) * M[:, k] + w * np.minimum(M[:, k], ref)
        y[:, c] = librosa.istft(M * np.exp(1j * P), hop_length=hop, length=len(x))
    return y


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("inp"); ap.add_argument("--out", required=True)
    ap.add_argument("--z", type=float, default=7); a = ap.parse_args()
    x, sr = sf.read(a.inp, always_2d=True); hits = detect(x, sr, a.z)
    y = repair(x, sr, hits); sf.write(a.out, y.astype(np.float32), sr, subtype="PCM_24"); after = detect(y, sr, a.z)
    Path(a.out + ".json").write_text(json.dumps({"in": a.inp, "z": a.z, "hits": hits, "left": after}, indent=1) + "\n")
    print(len(hits), "thumps", [h[0] for h in hits]); print("left", len(after), [h[0] for h in after])


if __name__ == "__main__":
    main()
