"""Fine comb tempo fit.  crafting-sound run analysis combfit.py LO HI FILE [T0 T1]"""
import sys
import numpy as np, soundfile as sf, librosa

lo, hi, p = float(sys.argv[1]), float(sys.argv[2]), sys.argv[3]
y, sr = sf.read(p, always_2d=True)
if len(sys.argv) > 5:
    y = y[int(float(sys.argv[4]) * sr):int(float(sys.argv[5]) * sr)]
m = librosa.resample(y.mean(1).astype(np.float32), orig_sr=sr, target_sr=22050)
oe = librosa.onset.onset_strength(y=m, sr=22050, hop_length=64)
fr = 22050 / 64
res = []
for b in np.arange(lo, hi, 0.02):
    q = 60 / b
    best = max((oe[(np.arange(ph, len(oe) / fr - 0.1, q) * fr).astype(int)].mean(), ph) for ph in np.arange(0, q, 0.002))
    res.append((best[0], b, best[1]))
res.sort(reverse=True)
print(p.split("/")[-1], "top:", [(round(b, 2), round(ph, 3), round(s / oe.mean(), 2)) for s, b, ph in res[:5]])
