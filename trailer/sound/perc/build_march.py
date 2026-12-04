"""Build the march candidates: choir fit (fit_arc.py) + synthesised body percussion (bodyperc.py) on the choir's own grid,
mixed and finished (finish.py). Run in any Python; it calls the engines through crafting-sound.

  python3 build_march.py [name ...]
"""
import json, subprocess, sys
from pathlib import Path

CS = "/home/kutaibashi/Desktop/Projects/Sound-Skill/crafting-sound/bin/crafting-sound"
S = Path("/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound")
A, P = S / "acestep", S / "perc"
TL = S / "vo/timeline.json"

# name: take, measured bpm, choir downbeat (target = source) nearest 9.333, cut = last downbeat <= 40, source downbeat for the 46 s return
C = {
    "M1": dict(take="takes7/m1-108-h-s201.wav", bpm=106.05, a=9.187, cut=38.607, b=43.134, percDb=-7, shift=-0.018),
    "M3": dict(take="takes7/m3-108-h-s203.wav", bpm=108.0, a=8.974, cut=37.863, b=28.974, percDb=-9, shift=-0.016, hushEnd=44.4),
    "M3b": dict(take="takes7/m3-100-a-s200.wav", bpm=100.0, a=9.115, cut=37.915, b=42.715, percDb=-8, shift=-0.014),
    "MI": dict(take="takes7/cov-i108-st5-n6-s2.wav", bpm=108.05, a=10.025, cut=38.901, b=30.016, percDb=-6, shift=-0.026),
}


def run(*args):
    r = subprocess.run([CS, "run", "analysis", *map(str, args)], capture_output=True, text=True)
    if r.returncode: raise SystemExit(r.stderr[-1500:])
    return r.stdout.strip().splitlines()[-1]


def build(n, c):
    a, cut, b = c["a"], c["cut"], c["b"]
    spec = {"source": c["take"], "out": f"fit/{n}-choir-70s.wav",
            "note": f"march candidate {n}: {c['take']} at its measured {c['bpm']} BPM; choir downbeat on {a} s after the 8 s silence; "
                    f"the march stops on the downbeat at {cut} s into a low-passed hush from the take's own opening; "
                    f"source downbeat {b} s lands on 46.0 s", "monoFix": [],
            "segments": [
                {"t0": 0.0, "t1": cut, "s0": 0.0, "env": [[0, -4], [8, -3], [a, -3], [30, 0], [cut, 0]]},
                {"t0": cut, "t1": 46.0, "s0": 0.5, "env": [[cut, -9], [42, -11], [45.3, -13]] if "hushEnd" not in c else [[cut, -9], [42, -11], [c["hushEnd"], -13], [c["hushEnd"] + 0.3, -60]], "lp": 2500, "x": 0.5},
                {"t0": 46.0, "t1": 70.0, "s0": b, "env": [[46, 0], [52, 1], [60, 1], [64, -1], [70, -2]], "x": 0.04}],
            "gates": [[8.0, a - 0.01, 0.35, 0.01], [45.4, 45.985, 0.3, 0.01]], "xfade": 0.12, "tail": 1.0}
    sp = A / f"fit/{n}-choir.json"; sp.write_text(json.dumps(spec, indent=1) + "\n")
    run("/tmp/claude-1000/s/457806733874/monowin.py", sp)
    run(A / "fit_arc.py", "--spec", sp)
    g = P / f"grid-{n}.json"
    subprocess.run(["python3", str(P / "mkgrid.py"), "--bpm", str(c["bpm"]), "--a", str(a), "--b", "46.0", "--a-end", str(cut + 0.01), "--shift", str(c.get("shift", 0)), "--out", str(g)], check=True)
    run(P / "bodyperc.py", "--grid", g, "--out", P / f"{n}-perc-70s.wav", "--seed", "7")
    run(P / "mix.py", A / f"fit/{n}-choir-70s.wav", P / f"{n}-perc-70s.wav", c["percDb"], A / f"fit/{n}-mix-70s.wav")
    out = run(A / "finish.py", A / f"fit/{n}-mix-70s.wav", "--out", A / f"fit/{n}-final-70s.wav", "--timeline", TL, "--lufs", "-19")
    print(n, out[-200:])


for n in (sys.argv[1:] or C):
    build(n, C[n])
