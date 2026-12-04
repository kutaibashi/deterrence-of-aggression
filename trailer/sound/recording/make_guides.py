"""Headphone guide tracks for the owner to sing every choir part himself (recording/README.md).
Each guide: 2-bar count-in (8 clicks, 5.333 s; he says "ha" on click 5 as the sync mark), then the 70 s score from
choir/score.json at 90 BPM: click on every beat (bar downbeat louder), the part as a soft hummed-like tone
(sine + 2 weak harmonics), the other parts very quietly (-20 dB) for pitch context. WAV 48 kHz/24-bit + MP3 192k.

  crafting-sound run analysis <this>/make_guides.py
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np, soundfile as sf

R = Path("/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound")
sys.path.insert(0, str(R / "choir"))
from choir import SCORE, LOWER, NOTE, CHANT, HITS, DYN  # noqa: E402

SR = 48000; BEAT = 60 / 90; COUNT = 8 * BEAT; LEN = 70.0
OUT = R / "recording" / "guides"; OUT.mkdir(parents=True, exist_ok=True)


def part_notes(part, fallback=False):
    out = []
    for s, e, ch, dyn, vow, mel in SCORE:
        if part < 3:
            hz = NOTE[LOWER[ch][part]]
            if fallback: hz *= 2                                     # bass, one octave up
            out.append((s, e, hz, dyn, vow))
        elif mel:
            step = (e - s) / len(mel)
            for i, m in enumerate(mel):
                hz = NOTE[m]
                if fallback and hz > NOTE["C4"]: hz /= 2             # tenor fallback: notes above C4 written (C#4 sounded) an octave down
                out.append((s + i * step, s + (i + 1) * step, hz, dyn, vow))
    return out


def tone(notes, n):
    y = np.zeros(n); t = np.arange(n) / SR
    for s, e, hz, dyn, vow in notes:
        i0, i1 = int((s + COUNT) * SR), int((e + COUNT) * SR); tt = t[i0:i1] - t[i0]
        env = np.minimum(1, tt / 0.08) * np.minimum(1, (tt[-1] - tt) / 0.08 + 1e-9)
        y[i0:i1] += 10 ** ((DYN[dyn] + 6) / 20 * 0.5) * env * (np.sin(2 * np.pi * hz * tt) + 0.25 * np.sin(4 * np.pi * hz * tt) + 0.1 * np.sin(6 * np.pi * hz * tt))
    return y


def clicks(n, extra=()):
    y = np.zeros(n); k = int(0.03 * SR); tt = np.arange(k) / SR
    for b in range(int((LEN + COUNT) / BEAT) + 1):
        t0 = b * BEAT; i0 = int(t0 * SR)
        if i0 + k > n: break
        down = b % 4 == 0; f = 1500 if down else 1000
        y[i0:i0 + k] += (0.5 if down else 0.3) * np.sin(2 * np.pi * f * tt) * np.exp(-tt / 0.008)
    for t0, f, amp in extra:
        i0 = int((t0 + COUNT) * SR); kk = int(0.12 * SR); t2 = np.arange(kk) / SR
        if 0 <= i0 < n - kk: y[i0:i0 + kk] += amp * np.sin(2 * np.pi * f * t2) * np.exp(-t2 / 0.04)
    return y


def voice_count(n):
    """A spoken-like marker on click 5 ('ha' here): a short noise burst so he hears where to say it."""
    y = np.zeros(n); i0 = int(4 * BEAT * SR); k = int(0.1 * SR)
    y[i0:i0 + k] = np.random.default_rng(1).normal(0, 0.15, k) * np.exp(-np.arange(k) / (0.03 * SR)); return y


def write(name, y, info):
    y = y * (10 ** (-3 / 20) / (np.abs(y).max() + 1e-9))
    p = OUT / f"{name}.wav"; sf.write(p, y.astype(np.float32), SR, subtype="PCM_24")
    subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(p), "-b:a", "192k", str(p.with_suffix(".mp3"))], check=True)
    info[name] = {"wav": str(p), "mp3": str(p.with_suffix(".mp3")), "seconds": round(len(y) / SR, 3)}


def rng_of(notes):
    hz = [x[2] for x in notes]; lo, hi = min(hz), max(hz)
    import librosa
    return librosa.hz_to_note(lo), librosa.hz_to_note(hi)


def main():
    n = int((LEN + COUNT) * SR); info = {}; ranges = {}
    parts = {"1-bass": (0, False), "1b-bass-octave-up": (0, True), "2-baritone-low": (1, False), "3-baritone-high": (2, False),
             "4-tenor-melody": (3, False), "4b-tenor-melody-low": (3, True)}
    tones = {k: tone(part_notes(p, fb), n) for k, (p, fb) in parts.items()}
    main_parts = ["1-bass", "2-baritone-low", "3-baritone-high", "4-tenor-melody"]
    for k, (p, fb) in parts.items():
        ctx = sum(tones[m] for m in main_parts if m != k and not m.startswith(k[:1])) * 10 ** (-20 / 20)
        write(k, tones[k] + ctx + clicks(n) + voice_count(n), info); ranges[k] = rng_of(part_notes(p, fb))
    # chant guide: high blip on each "hum" beat, low blip on each "ha" beat, inside the chant sections
    ext = []
    for s0, e0, _ in CHANT:
        k0, k1 = int(np.ceil(s0 / BEAT - 1e-9)), int(np.floor(e0 / BEAT))
        for k in range(k0, k1):
            ext.append((k * BEAT, 880 if (k - k0) % 2 == 0 else 440, 0.5))
    write("5-chant-hum-ha", clicks(n, ext) + voice_count(n) + 0.3 * sum(tones[m] for m in main_parts) / 4, info)
    write("6-breath-hits", clicks(n, [(h, 2000, 0.7) for h in HITS]) + voice_count(n) + 0.3 * sum(tones[m] for m in main_parts) / 4, info)
    (OUT / "guides.json").write_text(json.dumps({"countInSeconds": COUNT, "syncMark": f"say 'ha' on click 5 = {4 * BEAT:.3f} s",
                                                  "bpm": 90, "files": info, "ranges": ranges, "chantSections": CHANT, "breathHits": HITS}, indent=1))
    print(json.dumps(ranges))


if __name__ == "__main__":
    main()
