"""Make a march grid for bodyperc.py on the picture's arc.

  python3 mkgrid.py --bpm 108 --a 9.333 --b 46.0 --out grid-108.json [--a-end 40.0]

Part A: a downbeat at --a (end of the 8-9.33 silence), beats run back to 3 s (distant boots in the intro) and on to
--a-end (the cut into the Saydnaya hush, where the march stops). Part B restarts the phase with a downbeat at --b (46 s:
the march returns at full force) and runs to 66 s. Choir takes are fitted so their own downbeats sit on the same grid.
"""
import argparse, json
import numpy as np

ap = argparse.ArgumentParser(); ap.add_argument("--bpm", type=float, required=True); ap.add_argument("--a", type=float, default=9.333)
ap.add_argument("--b", type=float, default=46.0); ap.add_argument("--a-end", type=float, default=40.0); ap.add_argument("--out", required=True)
ap.add_argument("--shift", type=float, default=0.0)  # s added to every event (lock to the choir's measured onsets)
a = ap.parse_args(); q = 60 / a.bpm
A = np.arange(a.a - np.floor((a.a - 3.0) / (4 * q)) * 4 * q, a.a_end - 1e-6, q)
B = np.arange(a.b, 66.0 + 1e-6, q)
bars = [round(float(t), 4) for t in A[::4]] + [round(float(t), 4) for t in B[::4]]
beats = [round(float(t), 4) for t in np.r_[A, B]]
lastbar = max(t for t in bars if t <= 66.0)
peak = min((t for t in bars if t >= 52.0), default=52.0)
cut = max(t for t in bars if t <= a.a_end)
G = {"bpm": a.bpm, "beats": beats, "bar": bars,
     "sections": [
         {"t0": 3.0, "t1": 8.0, "boots": -24, "fade": [-10, 0]},
         {"t0": a.a, "t1": 20.0, "boots": -12, "fade": [-4, 0]},
         {"t0": 20.0, "t1": 30.0, "boots": -10, "stomp": -10},
         {"t0": 30.0, "t1": a.a_end, "boots": -8, "stomp": -6, "clap": -12, "chest": -12, "fade": [0, 2]},
         {"t0": a.b, "t1": peak, "boots": -5, "stomp": -3, "clap": -8, "chest": -8},
         {"t0": peak, "t1": 60.0, "boots": -4, "stomp": -1, "clap": -6, "chest": -6},
         {"t0": 60.0, "t1": lastbar, "boots": -8, "stomp": -8, "fade": [0, -10]}],
     "hits": [{"t": cut, "kind": "stomp", "n": 40, "db": -3},
              {"t": a.b, "kind": "stomp", "n": 60, "db": 2}, {"t": a.b, "kind": "chest", "n": 30, "db": -4},
              {"t": a.b, "kind": "clap", "n": 30, "db": -6},
              {"t": peak, "kind": "stomp", "n": 60, "db": 1}, {"t": peak, "kind": "chest", "n": 30, "db": -4},
              {"t": lastbar, "kind": "stomp", "n": 50, "db": -2}]}
G["beats"] = [round(t + a.shift, 4) for t in G["beats"]]; G["bar"] = [round(t + a.shift, 4) for t in G["bar"]]
for h in G["hits"]: h["t"] = round(h["t"] + a.shift, 4)
G["shift"] = a.shift
json.dump(G, open(a.out, "w"), indent=1); print(a.out, "bars", len(bars), "cut", cut, "peak", peak, "last", lastbar)
