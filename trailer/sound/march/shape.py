"""Dynamic shape (short-term loudness per 1 s, 3 s smoothed) and pulse of one take.
  crafting-sound run analysis shape.py FILE"""
import sys
import numpy as np, soundfile as sf, librosa, pyloudnorm as pyln

p = sys.argv[1]
y, sr = sf.read(p, always_2d=True)
meter = pyln.Meter(sr, block_size=0.4)
st = []
for t in np.arange(0, len(y) / sr - 3 + 1e-6, 1.0):
    seg = y[int(t * sr):int((t + 3) * sr)]
    try:
        st.append((t + 1.5, meter.integrated_loudness(seg)))
    except Exception:
        st.append((t + 1.5, -70))
print("short-term LUFS (3 s window, centre time):")
print(" ".join(f"{c:4.1f}:{l:5.1f}" for c, l in st))
m = librosa.resample(y.mean(1).astype(np.float32), orig_sr=sr, target_sr=22050)
oe = librosa.onset.onset_strength(y=m, sr=22050, hop_length=128)
tg = librosa.feature.tempo(onset_envelope=oe, sr=22050, hop_length=128, aggregate=None)
fr = 22050 / 128
for a in range(0, int(len(y) / sr) - 9, 10):
    s = tg[int(a * fr):int((a + 10) * fr)]
    print(f"tempo {a:2d}-{a+10:2d}s median {np.median(s):6.1f}")
best = (0, 0, 0)
for b in np.arange(84, 96, 0.05):
    q = 60 / b
    for ph in np.arange(0, q, 0.005):
        s = oe[(np.arange(ph, len(oe) / fr - 0.1, q) * fr).astype(int)].mean()
        if s > best[0]:
            best = (s, b, ph)
print(f"comb fit: {best[1]:.2f} BPM, first beat {best[2]:.3f} s, strength {best[0]/oe.mean():.2f}x mean")
