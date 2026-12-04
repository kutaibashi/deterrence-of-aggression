"""March guide at 120 BPM, 4/4 (bar = 2.000 s), 72 s: the owner's structure (2026-12-04 16:52). SYNTHESISED, wordless.

Renders with choir.py's singer model (imported, its module globals replaced; choir.py itself is unchanged).
Voices only (bass, baritone 1, baritone 2, tenor melody), no chant, no breath hits: the guide is the source for
ACE-Step covers, and boots come later from a real recording.

Plan                         bars   seconds
  Intro   low humming          4    0-8
  Verse   unison tune          8    8-24     tune A (phrase 1 ends on V, phrase 2 on i)
  Build   voices join, rising  8    24-40    Aeolian i-bVII-bVI-bVII, then the call up to E4, ends on V
  Break   soft low humming     4    40-48    pad i - iv - V
  Climax  tune A bigger        8    48-64    same tune, ff, "ah", Picardy E major at the end
  Outro   humming cadence      4    64-72    bVI - V - i, mm, fading
Written in E minor, sounded in F minor (choir.TRANSPOSE = 1).

  crafting-sound run analysis <this> --out-dir choir/out-120 [--seed 1] [--singers 4]
"""
import argparse, json
from pathlib import Path
import numpy as np, soundfile as sf
import choir as C

C.BAR = 2.0
C.HALF = 1.0
C.CHANT = []
C.HITS = []
C.LOWER = dict(C.LOWER)
C.LOWER["E"] = ["E2", "B2", "G#3"]          # Picardy: the major third in the top lower voice
C.LOWER["Em_lo"] = ["E2", "B2", "E3"]

PH1 = [("Em", ["E3", "G3", "A3", "B3"]), ("C", ["C4", "B3", "A3", "G3"]), ("Am", ["A3", "C4"]), ("B", ["B3"])]
PH2 = [("Em", ["E3", "G3", "A3", "B3"]), ("C", ["C4", "D4", "E4", "C4"]), ("D", ["D4", "A3"]), ("Em", ["E3"])]
PH2C = [("Em", ["E3", "G3", "A3", "B3"]), ("C", ["C4", "D4", "E4", "C4"]), ("D/F#", ["D4", "A3"]), ("E", ["E4"])]


def bars(t0, blocks, dyns, vowel):
    out = []
    for i, (ch, mel) in enumerate(blocks):
        s = t0 + 2.0 * i
        out.append((s, s + 2.0, ch, dyns[i], vowel, mel))
    return out


SCORE = (
    [(0.0, 4.0, "Em", "ppp", "mm", None), (4.0, 6.0, "Em", "pp", "mm", None), (6.0, 8.0, "D", "pp", "mm", None)]
    + bars(8.0, PH1, ["mp", "mp", "mp", "mf"], "oh")
    + bars(16.0, PH2, ["mp", "mf", "mf", "mp"], "oh")
    + bars(24.0, [("Em", ["E3", "G3", "A3", "B3"]), ("D", ["A3", "B3"]), ("C", ["C4", "B3", "A3", "G3"]), ("D", ["F#3", "A3"])],
           ["mp", "mf", "mf", "mf"], "oh")
    + bars(32.0, [("Em", ["B3", "E4"]), ("D", ["D4", "A3"]), ("C", ["C4", "E4"]), ("B", ["D#4", "B3"])],
           ["f", "f", "f", "ff"], "ah")
    + [(40.0, 44.0, "Em", "pp", "mm", None), (44.0, 46.0, "Am", "ppp", "mm", None), (46.0, 48.0, "B", "pp", "mm", None)]
    + bars(48.0, PH1, ["ff", "ff", "f", "ff"], "ah")
    + bars(56.0, PH2C, ["ff", "ff", "ff", "ff"], "ah")
    + [(64.0, 66.0, "C", "mp", "mm", ["G3"]), (66.0, 68.0, "B", "p", "mm", ["F#3"]), (68.0, 70.0, "Em", "pp", "mm", ["E3"]),
       (70.0, 71.6, "Em", "ppp", "mm", ["E3"])]
)
C.SCORE = SCORE
SECTIONS = [("intro", 0, 8), ("verse", 8, 24), ("build", 24, 40), ("break", 40, 48), ("climax", 48, 64), ("outro", 64, 72)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--singers", type=int, default=4)
    a = ap.parse_args()
    out = Path(a.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    T = 72.0
    n = int(T * C.SR)
    mix = np.zeros((n, 2))
    rng = np.random.default_rng(a.seed)
    pans = {0: (-0.25, 0.1), 1: (0.15, 0.6), 2: (-0.6, -0.15), 3: (-0.4, 0.4)}
    gains = {0: 1.0, 1: 0.8, 2: 0.75, 3: 1.0}
    for part in range(4):
        notes = C.part_notes(part)
        for j in range(a.singers):
            y = C.render_singer(notes, T, a.seed * 1000 + part * 50 + j, rng.uniform(0.92, 1.08), 0.0, T)
            p = rng.uniform(*pans[part])
            mix[:, 0] += gains[part] * y * (0.5 - p / 2)
            mix[:, 1] += gains[part] * y * (0.5 + p / 2)
    mix = C.hall(mix, a.seed + 7)
    k1 = int(0.3 * C.SR)
    mix[-k1:] *= (np.cos(np.linspace(0, np.pi / 2, k1)) ** 2)[:, None]
    mix *= 10 ** (-2 / 20) / np.abs(mix).max()
    p = out / "guide-120.wav"
    sf.write(p, mix.astype(np.float32), C.SR, subtype="PCM_24")
    meta = {"synthesised": True, "label": "coded male choir guide (wordless), 120 BPM march plan", "bpm": 120, "bar_s": 2.0,
            "sections": SECTIONS, "score": SCORE, "lower": C.LOWER, "transpose": C.TRANSPOSE, "seed": a.seed,
            "renderer": str(Path(__file__).resolve())}
    (out / "guide-120.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False))
    print(p)


if __name__ == "__main__":
    main()
