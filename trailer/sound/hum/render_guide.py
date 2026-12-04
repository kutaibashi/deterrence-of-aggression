"""melody.json -> sine guide WAVs (pitch + loudness carriers for hum_synth.py from-take). Never mixed or delivered.

  crafting-sound run analysis <this>/render_guide.py --melody melody.json --out-dir guide/
"""
import argparse, json
from pathlib import Path
import numpy as np, soundfile as sf

SR = 48000


def render(notes, length_s, glide_ms, fade_ms):
    n = int(round(length_s * SR)); t = np.arange(n) / SR
    f = np.zeros(n); a = np.zeros(n)
    g, fd = glide_ms / 1000, fade_ms / 1000
    for i, x in enumerate(notes):
        s0, s1 = int(round(x["start"] * SR)), int(round(x["end"] * SR))
        f[s0:s1] = x["hz"]; a[s0:s1] = 10 ** (x["db"] / 20)
    # glides and level moves between joined notes (log-frequency, centred on the join)
    for x, y in zip(notes, notes[1:]):
        if abs(y["start"] - x["end"]) > 1e-6:
            continue
        c = x["end"]; i0, i1 = int(round((c - g / 2) * SR)), int(round((c + g / 2) * SR))
        w = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, i1 - i0))
        f[i0:i1] = np.exp(np.log(x["hz"]) * (1 - w) + np.log(y["hz"]) * w)
        a[i0:i1] = (10 ** (x["db"] / 20)) * (1 - w) + (10 ** (y["db"] / 20)) * w
    # fades at phrase edges
    k = int(fd * SR); edge = np.sin(np.linspace(0, np.pi / 2, k)) ** 2
    starts = [x["start"] for i, x in enumerate(notes) if i == 0 or abs(x["start"] - notes[i - 1]["end"]) > 1e-6]
    ends = [x["end"] for i, x in enumerate(notes) if i == len(notes) - 1 or abs(notes[i + 1]["start"] - x["end"]) > 1e-6]
    for s in starts:
        i = int(round(s * SR)); a[i:i + k] *= edge
    for e in ends:
        i = int(round(e * SR)); a[i - k:i] *= edge[::-1]
    fill = np.where(f > 0, f, 100.0)
    y = 0.5 * a * np.sin(2 * np.pi * np.cumsum(fill) / SR)
    return y.astype(np.float32)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--melody", required=True); ap.add_argument("--out-dir", required=True)
    a = ap.parse_args(); m = json.loads(Path(a.melody).read_text()); out = Path(a.out_dir); out.mkdir(parents=True, exist_ok=True)
    for part in ("lead", "lower"):
        y = render(m[part], m["lengthS"], m["glideMs"], m["noteFadeMs"])
        p = out / f"guide-{part}.wav"; sf.write(p, y, SR, subtype="PCM_24")
        Path(str(p) + ".json").write_text(json.dumps({"role": "guide (pitch/loudness carrier, never mixed)", "part": part,
                                                      "melody": str(Path(a.melody).resolve()), "seconds": len(y) / SR}, indent=1) + "\n")
        print(p, len(y) / SR)


if __name__ == "__main__":
    main()
