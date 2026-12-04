"""Turn the owner's sung takes into a layered choir part (recording/README.md section 6), first pass.

  crafting-sound run analysis <this>/build_layers.py --spec layers.json

layers.json: {"out": "recording/layered/owner-drone-70s.wav", "singersPerTake": 3, "seed": 1,
              "takes": [{"file": "recording/work/owner-test-1.wav", "pieceStart": 8.01}, ...]}

Per take: cut at the piece start (found from the music: entries and the guide's rests line up), 70 s, high-pass 70 Hz.
Tuning: pyin f0 every 10 ms; a frame within 120 cents of the tonic or fifth (F or C, any octave) is pulled to it, as a
pedal held through every chord; otherwise it goes to the nearest chord tone of the score-v2 chord at that moment. Smoothed (150 ms median, held through breaths, clamped to +-150 cents) and applied as a time-varying
Rubber Band pitch map (ffmpeg asendcmd), so timing is untouched. Rubber Band moves the voice colour slightly with pitch
(measured 2026-11-10); the corrections here are mostly under a semitone.
Virtual singers: every take gives singersPerTake singers, each with its own +-5..10 cent detune, +-10..30 ms delay,
EQ colour (+-2 dB at 500 Hz, 1.2 kHz, 2.5 kHz) and pan; all share one hall (choir.hall, RT60 2.4 s).
Writes the stereo WAV (48 kHz, 24-bit, peak -3 dBFS) and a .json beside it with every parameter and the per-take
tuning statistics (median absolute correction, share of frames corrected by more than 50 cents).
"""
import argparse, json, subprocess, sys, tempfile
from pathlib import Path
import numpy as np, soundfile as sf, librosa
from scipy.ndimage import median_filter

R = Path("/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound")
sys.path.insert(0, str(R / "choir"))
from choir import SCORE, LOWER, NOTE, hall  # noqa: E402

SR = 48000; LEN = 70.0
PEDAL = ("E2", "B2")          # written E and B = sounded F and C (tonic and fifth)


def chord_at(t):
    for s, e, ch, *_ in SCORE:
        if s <= t < e:
            return ch
    best = min(SCORE, key=lambda r: min(abs(t - r[0]), abs(t - r[1])))
    return best[2]


def tuning_map(y, sr):
    f0, v, p = librosa.pyin(y, fmin=60, fmax=400, sr=sr, frame_length=4096, hop_length=sr // 100)
    v = v & (p > 0.3)
    d = np.zeros(len(f0)); have = np.zeros(len(f0), bool)
    for i, hz in enumerate(f0):
        if not v[i] or not np.isfinite(hz):
            continue
        m = librosa.hz_to_midi(hz)
        pedal = [librosa.hz_to_midi(NOTE[x]) + 12 * k for x in PEDAL for k in range(-3, 4)]
        tp = min(pedal, key=lambda c: abs(c - m))
        if abs(m - tp) <= 1.2:                       # a held tonic or fifth stays a pedal through every chord
            tgt = tp
        else:
            tones = [NOTE[n] for n in LOWER[chord_at(i * 0.01)]]
            cand = [librosa.hz_to_midi(tn) + 12 * k for tn in tones for k in range(-3, 4)]
            tgt = min(cand, key=lambda c: abs(c - m))
        d[i] = 100 * (m - tgt); have[i] = True
    if have.any():
        idx = np.flatnonzero(have); d = np.interp(np.arange(len(d)), idx, d[idx])     # hold through breaths
    d = np.clip(median_filter(d, size=15), -150, 150)
    d = np.convolve(np.r_[np.full(4, d[0]), d, np.full(4, d[-1])], np.ones(9) / 9, "valid")   # 90 ms glide, no steps
    stats = {"medianAbsCorrectionCents": round(float(np.median(np.abs(d[have]))), 1) if have.any() else None,
             "shareOver50Cents": round(float(np.mean(np.abs(d[have]) > 50)), 3) if have.any() else None,
             "voicedShare": round(float(have.mean()), 3)}
    return d, stats


def ff(*a):
    subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", *a], check=True)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--spec", required=True); a = ap.parse_args()
    spec = json.loads(Path(a.spec).read_text()); rng = np.random.default_rng(spec.get("seed", 1))
    out = (R / spec["out"]); out.parent.mkdir(parents=True, exist_ok=True)
    n = int(LEN * SR); mix = np.zeros((n, 2)); meta = {"spec": spec, "takes": []}
    tmp = Path(tempfile.mkdtemp(prefix="layers-"))
    for ti, t in enumerate(spec["takes"]):
        src = R / t["file"]; cut = tmp / f"cut{ti}.wav"
        ff("-ss", f"{t['pieceStart']:.3f}", "-t", f"{LEN:.3f}", "-i", str(src), "-ac", "1", "-ar", str(SR),
           "-af", "highpass=f=70:poles=2,apad", "-t", f"{LEN:.3f}", "-c:a", "pcm_f32le", str(cut))
        y, _ = sf.read(cut)
        d, stats = tuning_map(librosa.resample(y.astype(np.float32), orig_sr=SR, target_sr=22050), 22050)
        meta["takes"].append({"file": t["file"], "pieceStart": t["pieceStart"], **stats})
        for j in range(spec.get("singersPerTake", 3)):
            det = float(rng.uniform(5, 10) * rng.choice([-1, 1])) if j else 0.0
            dl = float(rng.uniform(10, 30)) if j else 0.0
            eq = [float(rng.uniform(-2, 2)) for _ in range(3)]; pan = float(rng.uniform(-0.6, 0.6)) if j else 0.0
            cmd = tmp / f"cmd{ti}-{j}.txt"
            cmd.write_text("".join(f"{k * 0.05:.2f} rubberband pitch {2 ** ((-d[min(len(d) - 1, k * 5)] + det) / 1200):.6f};\n"
                                   for k in range(int(LEN / 0.05))))
            o = tmp / f"s{ti}-{j}.wav"
            ff("-i", str(cut), "-af", f"asendcmd=f={cmd},rubberband=pitch=1:pitchq=quality,"
               f"equalizer=f=500:t=q:w=1.2:g={eq[0]:.2f},equalizer=f=1200:t=q:w=1.2:g={eq[1]:.2f},"
               f"equalizer=f=2500:t=q:w=1.2:g={eq[2]:.2f},adelay={dl:.1f},atrim=0:{LEN:.3f}", "-ar", str(SR), "-c:a", "pcm_f32le", str(o))
            z, _ = sf.read(o); z = np.r_[z, np.zeros(max(0, n - len(z)))][:n]
            mix[:, 0] += z * (0.5 - pan / 2); mix[:, 1] += z * (0.5 + pan / 2)
            meta["takes"][-1].setdefault("singers", []).append({"detuneCents": round(det, 1), "delayMs": round(dl, 1),
                                                                 "eqDb": [round(x, 2) for x in eq], "pan": round(pan, 2)})
    mix = hall(mix, spec.get("seed", 1) + 3)
    k0, k1 = int(0.005 * SR), int(0.3 * SR)
    mix[:k0] *= (np.sin(np.linspace(0, np.pi / 2, k0)) ** 2)[:, None]; mix[-k1:] *= (np.cos(np.linspace(0, np.pi / 2, k1)) ** 2)[:, None]
    mix *= 10 ** (-3 / 20) / (np.abs(mix).max() + 1e-12)
    sf.write(out, mix.astype(np.float32), SR, subtype="PCM_24")
    meta.update({"file": str(out), "label": "the owner's own recorded voice (owner-1, consent on file), layered; "
                 "pitch-corrected and doubled in code; not synthesised", "synthesised": False})
    Path(str(out) + ".json").write_text(json.dumps(meta, indent=1, ensure_ascii=False) + "\n")
    print(json.dumps({k: meta[k] for k in ("file",)}), json.dumps([{k: v for k, v in t.items() if k != "singers"} for t in meta["takes"]]))


if __name__ == "__main__":
    main()
