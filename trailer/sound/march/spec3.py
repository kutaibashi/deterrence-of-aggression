"""Stacked spectrograms (0-8 kHz) of several files over one time window.  crafting-sound run analysis spec3.py OUT.png T0 T1 FILE..."""
import sys, os
import numpy as np, soundfile as sf
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

out, t0, t1 = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
fs = sys.argv[4:]
fig, ax = plt.subplots(len(fs), 1, figsize=(18, 3.2 * len(fs)), sharex=True)
for a, p in zip(np.atleast_1d(ax), fs):
    y, sr = sf.read(p, always_2d=True)
    m = y.mean(1)[int(t0 * sr):int(t1 * sr)]
    a.specgram(m, NFFT=4096, Fs=sr, noverlap=3584, cmap="magma", xextent=(t0, t1), vmin=-150)
    a.set_ylim(0, 8000)
    a.set_title(os.path.basename(p), fontsize=9)
plt.tight_layout()
plt.savefig(out, dpi=70)
