"""Arrange a chosen choir take to the 70 s picture timeline from an edit list (bar-line cuts at 90 BPM).

  crafting-sound run analysis <this> --spec EDIT.json

EDIT.json:
{"source": "takes4/txt-c5-s30.wav", "out": "fit/I-fit-70s.wav",
 "monoFix": [[20.8, 22.0, 0.25]],            # source-time windows where the side signal is scaled (anti-phase fix)
 "segments": [                               # target start/end, source start; gain dB at start/end; optional low-pass Hz
   {"t0": 0.0, "t1": 40.0, "s0": 0.07, "g0": -3, "g1": 0},
   ...],
 "gates": [[8.0, 9.333]],                    # target windows forced to silence (with 60 ms / 120 ms ramps)
 "xfade": 0.12, "tail": 0.0}
Segments are laid on the target timeline with equal-power crossfades of `xfade` s (or the segment's own "x") centred on each join (cuts are
meant to sit on phrase boundaries, which the edit list chooses). Gains ramp linearly inside a segment, or follow its "env" ([[target s, dB], ...]). A segment's
"lp" applies a gentle 2-pole low-pass (for a hushed reprise). Output 48 kHz/24-bit stereo, exactly 70.000 s, peak
-1 dBFS; JSON beside it records the edit list and the join times for close-up checks.
"""
import argparse, json
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt

A = Path("/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound/acestep")
SR = 48000; N = 70 * SR


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--spec", required=True); a = ap.parse_args()
    sp = json.loads(Path(a.spec).read_text())
    x, sr = sf.read(A / sp["source"], always_2d=True); assert sr == SR
    for w0, w1, g in sp.get("monoFix", []):
        i0, i1 = int(w0 * SR), int(w1 * SR); r = int(0.15 * SR)
        env = np.ones(len(x)); env[i0:i1] = g
        ramp = np.linspace(1, g, r); env[max(0, i0 - r):i0] = ramp[-(i0 - max(0, i0 - r)):]; env[i1:i1 + r] = ramp[::-1][:len(env[i1:i1 + r])]
        m, s = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2 * env
        x = np.stack([m + s, m - s], 1)
    xf = int(sp.get("xfade", 0.12) * SR); out = np.zeros((N, 2)); wsum = np.zeros(N); joins = []
    segs = sp["segments"]
    for k, g in enumerate(segs):
        t0, t1, s0 = g["t0"], g["t1"], g["s0"]
        xk = int(g.get("x", sp.get("xfade", 0.12)) * SR)                       # this segment's join crossfade
        xn = int(segs[k + 1].get("x", sp.get("xfade", 0.12)) * SR) if k < len(segs) - 1 else 0
        h0 = xk // 2 if k > 0 else 0; h1 = xn // 2
        i0, i1 = int(t0 * SR) - h0, int(t1 * SR) + h1
        j0 = int(s0 * SR) - h0
        seg = x[max(0, j0):max(0, j0) + (i1 - i0)].copy()
        if len(seg) < i1 - i0: seg = np.r_[seg, np.zeros((i1 - i0 - len(seg), 2))]
        if g.get("lp"): seg = sosfiltfilt(butter(2, g["lp"], fs=SR, output="sos"), seg, axis=0)
        if g.get("env"):                                                        # piecewise-linear [target s, dB] points
            tt = (np.arange(len(seg)) + i0) / SR; e = np.array(g["env"], float)
            gain = 10 ** (np.interp(tt, e[:, 0], e[:, 1]) / 20)
        else:
            gain = 10 ** (np.linspace(g.get("g0", 0), g.get("g1", g.get("g0", 0)), len(seg)) / 20)
        w = np.ones(len(seg))
        if h0: w[:2 * h0] = np.sin(np.linspace(0, np.pi / 2, 2 * h0))          # equal-power crossfade
        if h1: w[-2 * h1:] = np.cos(np.linspace(0, np.pi / 2, 2 * h1))
        lo, hi = max(0, i0), min(N, i1)
        out[lo:hi] += (seg * (gain * w)[:, None])[lo - i0:hi - i0]
        if k > 0: joins.append(round(t0, 3))
    for gt in sp.get("gates", []):                                              # [start, end(, ramp in s, ramp out s)]
        g0, g1 = gt[:2]; ra, rb = (gt[2], gt[3]) if len(gt) > 3 else (0.06, 0.12)
        i0, i1 = int(g0 * SR), int(g1 * SR); r0, r1 = int(ra * SR), int(rb * SR)
        env = np.ones(N); env[i0:i1] = 0
        env[max(0, i0 - r0):i0] = np.cos(np.linspace(0, np.pi / 2, i0 - max(0, i0 - r0))) ** 2
        env[i1:i1 + r1] = np.sin(np.linspace(0, np.pi / 2, len(env[i1:i1 + r1]))) ** 2
        out *= env[:, None]
    k0 = int(0.005 * SR); out[:k0] *= np.linspace(0, 1, k0)[:, None]
    if sp.get("tail"):
        k1 = int(sp["tail"] * SR); out[-k1:] *= (np.cos(np.linspace(0, np.pi / 2, k1)) ** 2)[:, None]
    out *= 10 ** (-1 / 20) / (np.abs(out).max() + 1e-12)
    o = A / sp["out"]; o.parent.mkdir(parents=True, exist_ok=True)
    sf.write(o, out.astype(np.float32), SR, subtype="PCM_24")
    Path(str(o) + ".json").write_text(json.dumps({"spec": sp, "joins": joins, "label": "AI-generated a cappella male choir "
                                                  "(ACE-Step 1.5), arranged to the picture", "synthesised": True}, indent=1) + "\n")
    print(o, "joins", joins)


if __name__ == "__main__":
    main()
