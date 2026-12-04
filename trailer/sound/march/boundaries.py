"""Measure section boundaries of a take against the 120 BPM plan (0/8/24/40/48/64/72) and its level per section.

  crafting-sound run analysis boundaries.py --out OUT.json FILE.wav [FILE.wav ...]

Novelty: checkerboard kernel (+-2 s) on the self-similarity of MFCC + chroma + loudness frames (hop 50 ms). For each
planned boundary, the nearest novelty peak within +-1.5 s, its offset and its height (0-1, normalised to the file's
strongest peak). Level: integrated LUFS per section. Shape check: break at least 6 LU under the climax, intro under
the verse, climax the loudest section. Tempo: onset-envelope comb 114-126 BPM, beat phase vs the bar grid.
"""
import argparse, json, os
import numpy as np, soundfile as sf, librosa, pyloudnorm as pyln

PLAN = [8, 24, 40, 48, 64]
SECT = [("intro", 0, 8), ("verse", 8, 24), ("build", 24, 40), ("break", 40, 48), ("climax", 48, 64), ("outro", 64, 72)]


def novelty(y, sr):
    hop = int(0.05 * sr)
    m = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=20, hop_length=hop)
    c = librosa.feature.chroma_stft(y=y, sr=sr, hop_length=hop)
    r = librosa.amplitude_to_db(librosa.feature.rms(y=y, hop_length=hop), ref=1.0)
    f = np.vstack([librosa.util.normalize(m, axis=1) if False else (m - m.mean(1, keepdims=True)) / (m.std(1, keepdims=True) + 1e-9),
                   (c - c.mean(1, keepdims=True)) / (c.std(1, keepdims=True) + 1e-9),
                   2 * (r - r.mean()) / (r.std() + 1e-9)])
    f = f / (np.linalg.norm(f, axis=0, keepdims=True) + 1e-9)
    S = f.T @ f
    L = int(2.0 / 0.05)
    g = np.outer(np.r_[-np.ones(L), np.ones(L)], np.r_[-np.ones(L), np.ones(L)])
    w = np.exp(-0.5 * (np.linspace(-2, 2, 2 * L)[:, None] ** 2 + np.linspace(-2, 2, 2 * L)[None, :] ** 2))
    k = g * w
    n = S.shape[0]
    nov = np.zeros(n)
    Sp = np.pad(S, L, mode="edge")
    for i in range(n):
        nov[i] = np.sum(Sp[i:i + 2 * L, i:i + 2 * L] * k)
    nov = np.maximum(nov, 0)
    return nov / (nov.max() + 1e-9), 0.05


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("files", nargs="+")
    a = ap.parse_args()
    rows = []
    for p in a.files:
        y2, sr = sf.read(p, always_2d=True)
        y = librosa.resample(y2.mean(1).astype(np.float32), orig_sr=sr, target_sr=22050)
        nov, dt = novelty(y, 22050)
        t = np.arange(len(nov)) * dt
        pk = [i for i in range(1, len(nov) - 1) if nov[i] >= nov[i - 1] and nov[i] > nov[i + 1] and nov[i] > 0.15]
        bnd = []
        for B in PLAN:
            near = [i for i in pk if abs(t[i] - B) <= 1.5]
            if near:
                i = max(near, key=lambda j: nov[j] - 0.2 * abs(t[j] - B))
                bnd.append({"plan": B, "found": round(float(t[i]), 2), "off": round(float(t[i] - B), 2), "height": round(float(nov[i]), 2)})
            else:
                bnd.append({"plan": B, "found": None, "off": None, "height": 0})
        meter = pyln.Meter(sr)
        lv = {}
        for name, s, e in SECT:
            seg = y2[int(s * sr):int(min(e, len(y2) / sr) * sr)]
            try:
                lv[name] = round(float(meter.integrated_loudness(seg)), 1)
            except Exception:
                lv[name] = None
        oe = librosa.onset.onset_strength(y=y, sr=22050, hop_length=128)
        fr = 22050 / 128
        best = (0, 0, 0)
        for b in np.arange(114, 126, 0.05):
            q = 60 / b
            for ph in np.arange(0, q, 0.005):
                s_ = oe[(np.arange(ph, len(oe) / fr - 0.1, q) * fr).astype(int)].mean()
                if s_ > best[0]:
                    best = (s_, b, ph)
        L = {k: (v if v is not None else -70) for k, v in lv.items()}
        shape = {"breakUnderClimax": round(L["climax"] - L["break"], 1), "introUnderVerse": round(L["verse"] - L["intro"], 1),
                 "climaxLoudest": L["climax"] >= max(L.values()) - 0.5}
        ok = sum(1 for b in bnd if b["off"] is not None and abs(b["off"]) <= 0.3)
        row = {"file": os.path.basename(p), "dur": round(len(y2) / sr, 2), "boundaries": bnd, "onGrid": ok, "lufs": lv,
               "shape": shape, "tempo": round(float(best[1]), 2), "phase": round(float(best[2]), 3),
               "pulseStrength": round(float(best[0] / (oe.mean() + 1e-9)), 2)}
        rows.append(row)
        offs = " ".join(f"{b['plan']}:{'--' if b['off'] is None else f'{b[chr(111)+chr(102)+chr(102)]:+.2f}'}({b['height']:.2f})" for b in bnd)
        print(f"{row['file']:34s} grid {ok}/5  {offs}  tempo {row['tempo']} ph {row['phase']}  break-{shape['breakUnderClimax']}  "
              f"lufs {[lv[s[0]] for s in SECT]}")
    json.dump(rows, open(a.out, "w"), indent=1)


if __name__ == "__main__":
    main()
