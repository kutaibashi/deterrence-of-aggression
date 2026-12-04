"""High-resolution zoom of suspect windows for the voice check: linear 80-5000 Hz spectrogram (46 ms window, fine enough
to show voice harmonics and formant glides) over [t0, t1]. crafting-sound run analysis zoom.py --out DIR KEY:FILE:T0:T1 ..."""
import argparse, os
import numpy as np, soundfile as sf, librosa, matplotlib
matplotlib.use("Agg"); import matplotlib.pyplot as plt

ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("items", nargs="+"); a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)
for it in a.items:
    key, f, t0, t1 = it.rsplit(":", 3); t0, t1 = float(t0), float(t1)
    info = sf.info(f); sr0 = info.samplerate
    y, sr = sf.read(f, start=int(t0 * sr0), stop=int(t1 * sr0), always_2d=True, dtype="float32"); m = y.mean(1)
    if sr != 16000: m = librosa.resample(m, orig_sr=sr, target_sr=16000); sr = 16000
    S = np.abs(librosa.stft(m, n_fft=1024, hop_length=128)); f_ = librosa.fft_frequencies(sr=sr, n_fft=1024)
    D = 20 * np.log10(S + 1e-7); sel = (f_ >= 80) & (f_ <= 5000); t = t0 + np.arange(S.shape[1]) * 128 / sr
    fig, ax = plt.subplots(figsize=(max(8, (t1 - t0) * 1.1), 4))
    vmax = np.percentile(D[sel], 99.5)
    ax.pcolormesh(t, f_[sel], D[sel], vmin=vmax - 55, vmax=vmax, shading="auto", cmap="magma")
    ax.set_xticks(np.arange(np.ceil(t0), t1 + .01, 1)); ax.tick_params(labelsize=7); ax.set_title(f"{key} {t0:.1f}-{t1:.1f} s", fontsize=9)
    fig.tight_layout(); fig.savefig(os.path.join(a.out, f"{key}_{int(t0)}-{int(t1)}.png"), dpi=80); plt.close(fig)
    print(key, t0, t1)
