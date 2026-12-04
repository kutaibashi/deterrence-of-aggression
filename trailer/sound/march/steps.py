"""Measure step times and local step rate of real marching recordings.
  crafting-sound run analysis steps.py FILE [FILE ...]
Prints a 3 s sliding-window step rate, regularity (IOI coefficient of variation) and level, and writes
<name>-steps.json beside this script (onset times + per-window rows)."""
import sys, json, os
import numpy as np, soundfile as sf, librosa

out = os.path.dirname(os.path.abspath(__file__))
for p in sys.argv[1:]:
    y, sr = sf.read(p, always_2d=True)
    m = y.mean(1).astype(np.float32)
    y22 = librosa.resample(m, orig_sr=sr, target_sr=22050)
    hop = 128
    fr = 22050 / hop
    oe = librosa.onset.onset_strength(y=y22, sr=22050, hop_length=hop)
    ons = librosa.onset.onset_detect(onset_envelope=oe, sr=22050, hop_length=hop, units="time",
                                     delta=0.15, wait=int(0.2 * fr))
    rms = librosa.feature.rms(y=y22, hop_length=hop)[0]
    print(f"== {os.path.basename(p)}  dur {len(m)/sr:.2f}s  sr {sr}  ch {y.shape[1]}  "
          f"peak {20*np.log10(np.abs(y).max()+1e-9):.1f} dBFS  onsets {len(ons)}")
    rows = []
    for t0 in np.arange(0, len(m) / sr - 2, 1.0):
        sel = ons[(ons >= t0) & (ons < t0 + 3)]
        iois = np.diff(sel)
        rate = 60 / np.median(iois) if len(iois) >= 2 else 0
        cv = float(np.std(iois) / np.mean(iois)) if len(iois) >= 2 else 0
        lv = 20 * np.log10(rms[int(t0 * fr):int((t0 + 3) * fr)].mean() + 1e-9)
        rows.append({"t": float(t0), "spm": round(float(rate), 1), "cv": round(cv, 2), "n": int(len(sel)),
                     "dB": round(float(lv), 1)})
        print(f"  {t0:5.1f}-{t0+3:5.1f}  spm {rate:6.1f}  ioi-cv {cv:4.2f}  n {len(sel):2d}  {lv:6.1f} dB")
    json.dump({"onsets": [round(float(x), 4) for x in ons], "windows": rows},
              open(os.path.join(out, os.path.basename(p) + "-steps.json"), "w"))
