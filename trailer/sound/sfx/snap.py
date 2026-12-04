"""Snap approximate shot times to the real onset (largest rise of the 2 ms envelope within +-W s) and report the level
after it, so cuts start a few ms before the attack and end in the real tail. crafting-sound run analysis snap.py FILE T [T ...]"""
import sys
import numpy as np, soundfile as sf

f = sys.argv[1]; ts = [float(t) for t in sys.argv[2:]]; W = 0.4
info = sf.info(f); sr = info.samplerate
for t in ts:
    a = max(0, int((t - W) * sr)); y, _ = sf.read(f, start=a, stop=int((t + W + 3) * sr), always_2d=True, dtype="float32")
    m = np.abs(y).max(1); h = int(0.002 * sr); env = np.array([m[i:i + h].max() for i in range(0, len(m) - h, h)])
    db = 20 * np.log10(env + 1e-9); rise = np.diff(db); n = int(2 * W / 0.002)
    k = int(np.argmax(rise[:n])) + 1; on = (a + k * h) / sr; pk = db[k:k + 25].max()
    after = [round(float(db[k + int(s / 0.002):k + int(s / 0.002) + 25].max() - pk), 1) for s in (0.5, 1.0, 1.5, 2.0, 2.5) if k + int(s / 0.002) + 25 < len(db)]
    print(f"{t:8.2f} -> onset {on:8.3f}  peak {pk:6.1f} dBFS  rel@0.5/1/1.5/2/2.5s {after}")
