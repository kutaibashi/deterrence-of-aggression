"""Measure a take's real tempo, beat phase and downbeats (ACE-Step drifts ~2 % from the asked BPM).

  crafting-sound run analysis <this> TAKE.wav BPM [TAKE BPM ...]

Comb search over tempo (asked +-5 %, 0.05 BPM steps) and phase on the onset envelope; the bar phase is the beat of four
with the most onset weight. Prints tempo, first downbeat, and the downbeat list.
"""
import sys, json
import numpy as np, soundfile as sf, librosa

for p, bpm in zip(sys.argv[1::2], sys.argv[2::2]):
    bpm = float(bpm); y, sr = sf.read(p, always_2d=True); y = librosa.resample(y.mean(1).astype(np.float32), orig_sr=sr, target_sr=22050)
    hop = 128; oe = librosa.onset.onset_strength(y=y, sr=22050, hop_length=hop); fr = 22050 / hop; T = len(oe) / fr
    best = (0, 0, 0)
    for b in np.arange(bpm * 0.95, bpm * 1.05, 0.05):
        q = 60 / b
        for ph in np.arange(0, q, 0.005):
            idx = (np.arange(ph, T, q) * fr).astype(int); s = oe[idx].mean()
            if s > best[0]: best = (s, b, ph)
    s, b, ph = best; q = 60 / b; beats = np.arange(ph, T, q); idx = (beats * fr).astype(int)
    w = [oe[idx[k::4]].mean() for k in range(4)]; k0 = int(np.argmax(w)); down = beats[k0::4]
    print(json.dumps({"file": p.split("/")[-1], "bpm": round(float(b), 2), "beatPhase": round(float(ph), 3), "barWeights": [round(float(v), 2) for v in w],
                      "contrast": round(float(s / oe.mean()), 2), "downbeats": [round(float(t), 3) for t in down]}))
