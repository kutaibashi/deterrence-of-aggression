"""Screen generated SFX takes.  crafting-sound run analysis sfxscreen.py --out OUT.json FILE...
Per take: peak, clipped samples, 1 s level contour, peak time, spectral centroid contour (a pass or dive should move),
tonal share (frames with one dominant spectral peak 30 dB over the median: beeps, music, synth tones),
harmonic-vs-percussive balance, and energy below 120 Hz (engine body)."""
import argparse, json, os
import numpy as np, soundfile as sf, librosa

ap = argparse.ArgumentParser()
ap.add_argument("--out", required=True)
ap.add_argument("files", nargs="+")
a = ap.parse_args()
rows = []
for p in a.files:
    y, sr = sf.read(p, always_2d=True)
    m = y.mean(1).astype(np.float32)
    clip = int((np.abs(y) > 0.999).sum())
    hop = int(0.05 * sr)
    rms = librosa.feature.rms(y=m, frame_length=2 * hop, hop_length=hop)[0]
    db = 20 * np.log10(rms + 1e-9)
    n = int(len(m) / sr)
    sec = [round(float(db[int(i / 0.05):int((i + 1) / 0.05)].mean()), 1) for i in range(n)]
    S = np.abs(librosa.stft(m, n_fft=4096, hop_length=hop))
    f = librosa.fft_frequencies(sr=sr, n_fft=4096)
    cen = librosa.feature.spectral_centroid(S=S, sr=sr)[0]
    censec = [int(cen[int(i / 0.05):int((i + 1) / 0.05)].mean()) for i in range(n)]
    band = S[f > 200]
    tonal = float(np.mean(20 * np.log10(band.max(0) / (np.median(band, 0) + 1e-9)) > 30))
    H, P = librosa.decompose.hpss(S)
    hp = float(10 * np.log10((H ** 2).sum() / ((P ** 2).sum() + 1e-9)))
    low = float(10 * np.log10((S[f < 120] ** 2).sum() / ((S ** 2).sum() + 1e-9)))
    r = {"file": os.path.basename(p), "dur": round(len(m) / sr, 2), "peakDb": round(float(20 * np.log10(np.abs(y).max() + 1e-9)), 1),
         "clipped": clip, "peakAt": round(int(np.argmax(db)) * 0.05, 2), "levelPerSec": sec, "centroidPerSec": censec,
         "tonalShare": round(tonal, 3), "harmVsPercDb": round(hp, 1), "below120Db": round(low, 1)}
    rows.append(r)
    print(f"{r['file']:28s} peakAt {r['peakAt']:5.2f} tonal {r['tonalShare']:.3f} H-P {r['harmVsPercDb']:5.1f} <120 {r['below120Db']:6.1f} "
          f"clip {clip} lvl {sec} cen {censec}")
json.dump(rows, open(a.out, "w"), indent=1)
