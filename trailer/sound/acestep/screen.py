"""Automatic screen for ACE-Step choir takes, from eval_takes.py output (run in any Python).

  python3 screen.py EVAL.json [EVAL.json ...]

Pass = no instrument evidence by the thresholds calibrated on rounds 1-4 against spectrogram checks:
  hits <= 2          broadband transients that coincide with a low-band jump (drums, booms, impacts)
  percVsHarmDb <= -14 percussive share (takes with rhythmic stabs or drums sat at -8..-12)
  boomShare <= 0.25  share of frames where < 60 Hz is within 10 dB of everything (sub booms, synth sub)
  highF0Share <= 0.01 sustained pitch above C5 (strings, flutes, synth leads)
  backbeat bursts: short 4-11 kHz noise bursts at a steady spacing (0.4-2 s, each gap within 6 %) four or more in a row
  periodic booms: boom bursts whose spacing falls on the 90 BPM bar (2.667 s +- 0.15) three or more times in a row
Survivors still get a spectrogram look and Jais windows before anyone listens.
"""
import json, sys
from pathlib import Path

BAR = 60 / 90 * 4


def periodic(times, tol=0.15, unit=None):
    unit = unit or BAR
    run = best = 0
    for a, b in zip(times, times[1:]):
        d = b - a; k = round(d / unit)
        if k >= 1 and abs(d - k * unit) <= tol * k:
            run += 1; best = max(best, run)
        else:
            run = 0
    return best


def steady(times):
    """Longest run of bursts at a steady spacing (each interval within 6 % of the previous, 0.4-2.0 s): a beat."""
    iv = [b - a for a, b in zip(times, times[1:])]; run = best = 0
    for x, y in zip(iv, iv[1:]):
        if 0.4 <= y <= 2.0 and abs(y - x) <= 0.06 * x:
            run += 1; best = max(best, run + 1)
        else:
            run = 0
    return best


def verdict(r):
    why = []
    if len(r["hitTimes"]) > 2: why.append(f"hits {len(r['hitTimes'])}")
    if r["percVsHarmDb"] > -14: why.append(f"perc {r['percVsHarmDb']}")
    if r["boomShare"] > 0.25: why.append(f"boom {r['boomShare']}")
    if r["highF0Share"] > 0.01: why.append(f"highF0 {r['highF0Share']}")
    pb = steady(r.get("burstTimes", []))
    if pb >= 4: why.append(f"backbeat bursts x{pb}")
    p = periodic(r["boomTimes"])
    if p >= 3: why.append(f"bar-periodic booms x{p}")
    return why


def main():
    rows = []
    for f in sys.argv[1:]:
        rows += json.load(open(f))
    keep = []
    for r in rows:
        w = verdict(r); name = Path(r["file"]).name
        print(("PASS " if not w else "fail ") + name.ljust(28), "; ".join(w))
        if not w: keep.append(r["file"])
    print(f"\n{len(keep)} of {len(rows)} pass")
    Path("/tmp/claude-1000/s/457806733874/scratchpad/survivors.txt").write_text("\n".join(keep) + "\n")


if __name__ == "__main__":
    main()
