"""Rough drum-versus-body screen for march takes (owner, 2026-12-04: body percussion allowed, drums not).

  crafting-sound run analysis <this> --out OUT.json TAKE.wav [...]

Percussive part by HPSS; at each percussive onset, the 80 ms band shares of the percussive spectrum:
  kickLike  < 100 Hz holds > 45 % (a tuned kick or taiko; a stomp is broader and shorter, but this flags both for a look)
  snareLike 150-300 Hz body > 12 % AND 4-10 kHz > 30 % with a 120-260 Hz tonal ring (snare shell) -> drum kit
  clapLike  800-3000 Hz dominant, little below 300 Hz
plus the highest sustained pitch share above C5 (instruments) from eval_takes' idea. A screen, not proof: survivors still
get spectrogram close-ups.
"""
import argparse, json
import numpy as np, soundfile as sf, librosa


def one(p):
    y, sr = sf.read(p, always_2d=True); y = librosa.resample(y.mean(1).astype(np.float32), orig_sr=sr, target_sr=22050); sr = 22050
    S = librosa.stft(y, n_fft=2048, hop_length=256); H, P = librosa.decompose.hpss(S, margin=2.0)
    Pm = np.abs(P); f = librosa.fft_frequencies(sr=sr, n_fft=2048)
    oe = librosa.onset.onset_strength(S=librosa.amplitude_to_db(Pm), sr=sr); on = librosa.onset.onset_detect(onset_envelope=oe, sr=sr, hop_length=256, units="frames")
    tot = Pm.sum(); share = float(tot / (tot + np.abs(H).sum()))
    k = s = c = 0; times = {"kick": [], "snare": [], "clap": []}
    for i in on:
        w = Pm[:, i:i + 7].sum(1); e = w.sum() + 1e-9
        sub = w[f < 100].sum() / e; body = w[(f > 150) & (f < 300)].sum() / e; hi = w[(f > 4000) & (f < 10000)].sum() / e
        mid = w[(f > 800) & (f < 3000)].sum() / e; low = w[f < 300].sum() / e
        b = w[(f > 120) & (f < 260)]; ring = b.max() / (b.mean() + 1e-9) if len(b) else 0
        t = round(float(i * 256 / sr), 2)
        if sub > 0.45: k += 1; times["kick"].append(t)
        elif body > 0.12 and hi > 0.30 and ring > 3: s += 1; times["snare"].append(t)
        elif mid > 0.4 and low < 0.15: c += 1; times["clap"].append(t)
    n = max(1, len(on)); dur = len(y) / sr
    return {"file": p, "percShare": round(share, 3), "onsetsPerMin": round(60 * len(on) / dur, 1), "kick": k, "snare": s, "clap": c,
            "kickFrac": round(k / n, 3), "snareFrac": round(s / n, 3), "times": {kk: v[:30] for kk, v in times.items()}}


ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("files", nargs="+"); a = ap.parse_args()
rows = []
for p in a.files:
    r = one(p); rows.append(r); print(p.split("/")[-1].ljust(30), {k: r[k] for k in ("percShare", "onsetsPerMin", "kick", "snare", "clap")}, flush=True)
json.dump(rows, open(a.out, "w"), indent=1)
