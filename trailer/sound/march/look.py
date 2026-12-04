"""Waveform + spectrogram of boots and hum stems, with arc marks.  crafting-sound run analysis look.py PREFIX OUT.png [T0 T1]"""
import sys
import numpy as np, soundfile as sf
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

pre, out = sys.argv[1], sys.argv[2]
MARKS = (8, 24, 40, 48, 64)
t0, t1 = (float(sys.argv[3]), float(sys.argv[4])) if len(sys.argv) > 4 else (0, 70)
fig, ax = plt.subplots(3, 1, figsize=(18, 9), sharex=True)
for i, (suf, c) in enumerate((("-boots", "k"), ("-hum", "tab:blue"))):
    y, sr = sf.read(pre + suf + ".wav", always_2d=True)
    m = y.mean(1)[int(t0 * sr):int(t1 * sr)]
    t = t0 + np.arange(len(m)) / sr
    ax[i].plot(t[::20], m[::20], c, lw=0.4)
    ax[i].set_ylim(-1, 1)
    ax[i].set_ylabel(suf[1:])
y, sr = sf.read(pre + ".wav", always_2d=True)
m = y.mean(1)[int(t0 * sr):int(t1 * sr)]
ax[2].specgram(m, NFFT=2048, Fs=sr, noverlap=1536, cmap="magma", xextent=(t0, t1), vmin=-140)
ax[2].set_ylim(0, 12000)
for a in ax:
    for x in MARKS:
        if t0 <= x <= t1:
            a.axvline(x, color="r", lw=0.6, alpha=0.6)
plt.tight_layout()
plt.savefig(out, dpi=80)
