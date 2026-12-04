"""Onset-envelope autocorrelation tempo per window, plus self-similarity (does the file repeat itself?).
  crafting-sound run analysis tempo.py FILE T0 T1 [T0 T1 ...]"""
import sys
import numpy as np, soundfile as sf, librosa

p = sys.argv[1]
y, sr = sf.read(p, always_2d=True)
m = librosa.resample(y.mean(1).astype(np.float32), orig_sr=sr, target_sr=22050)
hop = 128
fr = 22050 / hop
oe = librosa.onset.onset_strength(y=m, sr=22050, hop_length=hop)
oe = oe - oe.mean()


def ac_peaks(seg, lo=0.25, hi=1.5):
    a = np.correlate(seg, seg, "full")[len(seg) - 1:]
    a /= a[0] + 1e-9
    lags = np.arange(len(a)) / fr
    sel = (lags >= lo) & (lags <= hi)
    idx = np.where(sel)[0]
    pk = [i for i in idx[1:-1] if a[i] > a[i - 1] and a[i] >= a[i + 1] and a[i] > 0.1]
    pk = sorted(pk, key=lambda i: -a[i])[:4]
    return [(round(lags[i], 3), round(60 / lags[i], 1), round(float(a[i]), 2)) for i in pk]


args = [float(x) for x in sys.argv[2:]]
for t0, t1 in zip(args[::2], args[1::2]):
    seg = oe[int(t0 * fr):int(t1 * fr)]
    print(f"{t0:5.1f}-{t1:5.1f}  top AC peaks (lag s, per-min, r):", ac_peaks(seg))

# long-lag self-similarity of the whole file (loop detection)
a = np.correlate(oe, oe, "full")[len(oe) - 1:]
a /= a[0]
lags = np.arange(len(a)) / fr
sel = np.where(lags > 5)[0]
best = sel[np.argsort(-a[sel])[:5]]
print("long-lag self-similarity peaks (lag s, r):", [(round(lags[i], 2), round(float(a[i]), 2)) for i in best])
