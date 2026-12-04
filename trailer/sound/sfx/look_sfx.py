"""Overview sheets for real SFX: spectrogram (log freq 50 Hz-16 kHz) + level (dBFS, 50 ms RMS) + a voice-band
modulation track (300-3400 Hz energy envelope, share of 2.5-8 Hz syllable-rate modulation: high where speech or chant
could be; also high for rhythmic engines and bursts, so it only points where to look). Rows of ROWSEC seconds.
crafting-sound run analysis look_sfx.py --out DIR FILE..."""
import argparse, json, os
import numpy as np, soundfile as sf, librosa, matplotlib
matplotlib.use("Agg"); import matplotlib.pyplot as plt

ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("--rowsec", type=float, default=40)
ap.add_argument("files", nargs="+"); a = ap.parse_args()
os.makedirs(a.out, exist_ok=True); summary = {}
for p in a.files:
    y, sr = sf.read(p, always_2d=True, dtype="float32"); m = y.mean(1)
    if sr != 48000: m = librosa.resample(m, orig_sr=sr, target_sr=48000); sr = 48000
    hop = int(0.025 * sr)
    S = np.abs(librosa.stft(m, n_fft=2048, hop_length=hop)); f = librosa.fft_frequencies(sr=sr, n_fft=2048)
    SdB = 20 * np.log10(S + 1e-7)
    rms = 20 * np.log10(librosa.feature.rms(y=m, frame_length=2 * hop, hop_length=hop)[0] + 1e-9)
    vb = S[(f > 300) & (f < 3400)].sum(0); env = np.log(vb + 1e-9)
    fr = sr / hop; win = int(2 * fr); step = int(fr / 4); mod = np.zeros_like(env)
    for i in range(0, max(1, len(env) - win), step):
        seg = env[i:i + win] - env[i:i + win].mean()
        if len(seg) < win: break
        F = np.abs(np.fft.rfft(seg * np.hanning(win))) ** 2
        fq = np.fft.rfftfreq(win, 1 / fr); tot = F[fq > 0.5].sum() + 1e-12
        mod[i + win // 2 - step // 2:i + win // 2 + step // 2] = F[(fq >= 2.5) & (fq <= 8)].sum() / tot
    n = min(S.shape[1], len(rms)); S, SdB, rms, mod = S[:, :n], SdB[:, :n], rms[:n], mod[:n]
    dur = len(m) / sr; rows = int(np.ceil(dur / a.rowsec)); t = np.arange(n) / fr
    fig, axes = plt.subplots(rows * 2, 1, figsize=(16, 3.2 * rows), gridspec_kw={"height_ratios": [3, 1] * rows}, squeeze=False)
    vmax = SdB.max()
    for r in range(rows):
        t0, t1 = r * a.rowsec, min(dur, (r + 1) * a.rowsec); sel = (t >= t0) & (t < t1)
        ax = axes[2 * r, 0]
        ax.pcolormesh(t[sel], f[1:], SdB[1:, sel], vmin=vmax - 80, vmax=vmax, shading="auto", cmap="magma")
        ax.set_yscale("log"); ax.set_ylim(50, 16000); ax.set_xlim(t0, t0 + a.rowsec)
        ax.set_xticks(np.arange(t0, t0 + a.rowsec + .1, 2)); ax.tick_params(labelsize=7); ax.set_ylabel("Hz", fontsize=7)
        ax2 = axes[2 * r + 1, 0]; ax2.plot(t[sel], rms[sel], lw=.7, color="k"); ax2.set_ylim(-70, 0); ax2.set_xlim(t0, t0 + a.rowsec)
        ax3 = ax2.twinx(); ax3.fill_between(t[sel], 0, mod[sel], color="tab:blue", alpha=.35, lw=0); ax3.set_ylim(0, 1)
        ax2.set_xticks(np.arange(t0, t0 + a.rowsec + .1, 2)); ax2.tick_params(labelsize=7); ax3.tick_params(labelsize=6)
    fig.suptitle(os.path.basename(p)[:110], fontsize=9); fig.tight_layout()
    key = os.path.basename(p).split("__")[0][:8]
    fig.savefig(os.path.join(a.out, f"{key}.png"), dpi=70); plt.close(fig)
    persec = [round(float(rms[int(i * fr):int((i + 1) * fr)].mean()), 1) for i in range(int(dur))]
    modsec = [round(float(mod[int(i * fr):int((i + 1) * fr)].mean()), 2) for i in range(int(dur))]
    summary[key] = {"file": p, "dur": round(dur, 2), "peakDb": round(float(20 * np.log10(np.abs(y).max() + 1e-9)), 2),
                    "clipped": int((np.abs(y) > 0.999).sum()), "levelPerSec": persec, "voiceModPerSec": modsec}
    print(key, flush=True)
json.dump(summary, open(os.path.join(a.out, "overview.json"), "w"), indent=0)
print("ok", len(summary))
