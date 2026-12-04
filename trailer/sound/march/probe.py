"""Duration, channels and a 2.5 s RMS contour of audio files.  crafting-sound run analysis probe.py FILE..."""
import sys
import numpy as np, soundfile as sf

for p in sys.argv[1:]:
    y, sr = sf.read(p, always_2d=True)
    print(p.split("/")[-1], y.shape[1], "ch", sr, round(len(y) / sr, 2), "s")
    print("  ", [round(float(20 * np.log10(np.sqrt((y[int(t * sr):int((t + 2.5) * sr)] ** 2).mean()) + 1e-9)), 1)
                 for t in np.arange(0, len(y) / sr - 2.4, 2.5)])
