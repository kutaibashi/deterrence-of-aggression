"""Mix a fitted choir with its body-percussion layer: python mix.py CHOIR PERC PERC_DB OUT (perc gain relative to the
choir's integrated loudness, BS.1770); peak -1 dBFS; writes OUT and OUT.json."""
import sys, json
import numpy as np, soundfile as sf, pyloudnorm as pyln
c, sr = sf.read(sys.argv[1], always_2d=True); p, _ = sf.read(sys.argv[2], always_2d=True); n = min(len(c), len(p)); c, p = c[:n], p[:n]
m = pyln.Meter(sr); lc, lp = m.integrated_loudness(c), m.integrated_loudness(p)
p = p * 10 ** ((lc + float(sys.argv[3]) - lp) / 20); y = c + p; y *= 10 ** (-1 / 20) / np.abs(y).max()
sf.write(sys.argv[4], y.astype(np.float32), sr, subtype="PCM_24")
json.dump({"choir": sys.argv[1], "perc": sys.argv[2], "percRelLu": float(sys.argv[3]), "synthesised": True,
           "label": "AI-generated choir (ACE-Step 1.5) + synthesised body percussion"}, open(sys.argv[4] + ".json", "w"), indent=1)
print(sys.argv[4], round(lc, 1), round(lp, 1))
