"""Find and remove short broadband hits (clap / snare / rim-like noise bursts) riding on a sustained choir.

  crafting-sound run analysis <this> IN.wav --out OUT.wav [--z 6]

Detection: 4-12 kHz energy (STFT, 5 ms hop) jumping more than z dB above its own 200 ms running mean; one event per
200 ms. Repair, per channel: inside [t - 25 ms, t + 90 ms] every STFT bin above 80 Hz is limited to the level of
the same bin just before and just after the hit (geometric mean of the frames at t - 60 ms and t + 140 ms), phase
kept; 10 ms raised-cosine edges in time. The choir underneath is untouched below 80 Hz. Writes OUT and OUT.json
(hit times, their spacing, and how much 4-12 kHz energy each repair removed).
"""
import argparse, json
from pathlib import Path
import numpy as np, soundfile as sf, librosa


def detect(m, sr, z):
    S = np.abs(librosa.stft(m, n_fft=1024, hop_length=240)); f = librosa.fft_frequencies(sr=sr, n_fft=1024)
    r = 20 * np.log10(S[(f > 4000) & (f < 12000)].sum(0) + 1e-9); base = np.convolve(r, np.ones(41) / 41, "same")
    out = []
    for i in np.flatnonzero(r - base > z):
        t = i * 240 / sr
        if not out or t - out[-1] > 0.2: out.append(round(float(t), 3))
    return out


def repair(x, sr, hits):
    nf, hop = 2048, 128; y = np.zeros_like(x); removed = []
    for c in range(x.shape[1]):
        D = librosa.stft(x[:, c], n_fft=nf, hop_length=hop); M, P = np.abs(D), np.angle(D)
        f = librosa.fft_frequencies(sr=sr, n_fft=nf); band = f > 80; hb = (f > 4000) & (f < 12000)
        for t in hits:
            a, b = int((t - 0.025) * sr / hop), int((t + 0.09) * sr / hop)
            pa, pb = max(0, int((t - 0.06) * sr / hop)), min(M.shape[1] - 1, int((t + 0.14) * sr / hop))
            ref = np.sqrt(M[:, pa] * M[:, pb]) + 1e-12
            before = M[hb, a:b].sum()
            for k in range(max(0, a), min(M.shape[1], b)):
                w = 1.0
                edge = 0.01 * sr / hop
                if k - a < edge: w = 0.5 - 0.5 * np.cos(np.pi * (k - a) / edge)
                if b - k < edge: w = min(w, 0.5 - 0.5 * np.cos(np.pi * (b - k) / edge))
                lim = np.minimum(M[band, k], ref[band] * 1.2)
                M[band, k] = (1 - w) * M[band, k] + w * lim
            if c == 0: removed.append(round(float(20 * np.log10((M[hb, a:b].sum() + 1e-9) / (before + 1e-9))), 1))
        y[:, c] = librosa.istft(M * np.exp(1j * P), hop_length=hop, length=len(x))
    return y, removed


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("inp"); ap.add_argument("--out", required=True); ap.add_argument("--z", type=float, default=6)
    a = ap.parse_args()
    x, sr = sf.read(a.inp, always_2d=True); hits = detect(x.mean(1), sr, a.z)
    y, removed = repair(x, sr, hits)
    sf.write(a.out, y.astype(np.float32), sr, subtype="PCM_24")
    after = detect(y.mean(1), sr, a.z)
    meta = {"in": a.inp, "out": a.out, "z": a.z, "hits": hits, "spacing": np.round(np.diff(hits), 2).tolist(),
            "removedHiDb": removed, "hitsLeftAfter": after}
    Path(a.out + ".json").write_text(json.dumps(meta, indent=1) + "\n")
    print(len(hits), "hits; left after:", len(after), after[:20])


if __name__ == "__main__":
    main()
