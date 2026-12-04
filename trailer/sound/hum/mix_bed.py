"""Section mix of the synthesised hum: solo lead always, the two doubles (hum_layers.double, the skill's own doubling)
faded in by melody.json's layer envelope, the composed lower voice at lowerVoiceGainDb. Exactly lengthS, 48 kHz/24-bit
stereo, peak -2 dBFS. Also measures each lead note's median pitch against the score.

  crafting-sound run analysis <this>/mix_bed.py --melody melody.json --lead synth/lead-s1.wav --lower synth/lower-s11.wav --out bed/hum-bed-70s.wav
"""
import argparse, json, sys, tempfile
from pathlib import Path
import numpy as np, soundfile as sf

sys.path.insert(0, "/home/kutaibashi/Desktop/Projects/Sound-Skill/crafting-sound/scripts")
from hum_layers import double, load, DOUBLE_DB, PAN, SR  # noqa: E402

# layer weight (0 = solo, 1 = doubles in): from melody.json layerEnvelope
KNOTS = [(0, 0), (14, 0), (16, 1), (39.6, 1), (41, 0), (46.6, 0), (48, 1), (67, 1), (68, 0), (70, 0)]


def note_pitch(path, notes):
    import librosa
    y, sr = sf.read(path, dtype="float32", always_2d=True); y = librosa.resample(y.mean(1), orig_sr=sr, target_sr=16000)
    f0, v, _ = librosa.pyin(y, fmin=70, fmax=600, sr=16000, frame_length=1024, hop_length=160)
    out = []
    for x in notes:
        a, b = int((x["start"] + 0.12) * 100), int((x["end"] - 0.12) * 100)
        seg = f0[a:b][np.isfinite(f0[a:b])]
        cents = None if not len(seg) else round(float(1200 * np.log2(np.median(seg) / x["hz"])), 1)
        out.append({"start": x["start"], "note": x["note"], "cents": cents})
    return out


def main():
    ap = argparse.ArgumentParser()
    for k in ("--melody", "--lead", "--lower", "--out"):
        ap.add_argument(k, required=True)
    ap.add_argument("--seed", type=int, default=1)
    a = ap.parse_args(); m = json.loads(Path(a.melody).read_text())
    n = int(round(m["lengthS"] * SR))
    fit = lambda x: np.pad(x, (0, max(0, n - len(x))))[:n]
    lead, lower = fit(load(a.lead)), fit(load(a.lower))
    with tempfile.TemporaryDirectory() as t:
        d1, m1 = double(a.lead, t, a.seed); d2, m2 = double(a.lead, t, a.seed + 101)
    d1, d2 = fit(d1), fit(d2)
    tt = np.arange(n) / SR
    w = np.interp(tt, [k[0] for k in KNOTS], [k[1] for k in KNOTS]); w = np.sin(w * np.pi / 2) ** 2
    g = lambda db: 10 ** (db / 20); lg = g(m["lowerVoiceGainDb"])
    L = lead + w * g(DOUBLE_DB) * (d1 * (0.5 + PAN / 2) + d2 * (0.5 - PAN / 2)) + lg * lower
    R = lead + w * g(DOUBLE_DB) * (d1 * (0.5 - PAN / 2) + d2 * (0.5 + PAN / 2)) + lg * lower
    st = np.stack([L, R], 1)
    k0, k1 = int(0.005 * SR), int(0.3 * SR)                     # QC edge: 5 ms in, 300 ms out (the score ends at 69.7 s)
    st[:k0] *= (np.sin(np.linspace(0, np.pi / 2, k0)) ** 2)[:, None]
    st[-k1:] *= (np.cos(np.linspace(0, np.pi / 2, k1)) ** 2)[:, None]
    st *= g(-2.0) / np.abs(st).max()
    Path(a.out).parent.mkdir(parents=True, exist_ok=True); sf.write(a.out, st.astype(np.float32), SR, subtype="PCM_24")
    pitch = note_pitch(a.lead, m["lead"])
    off = [p for p in pitch if p["cents"] is None or abs(p["cents"]) > 25]
    meta = {"synthesised": True, "style": "layered", "label": "synthesised hum (no instruments)", "seconds": len(st) / SR,
            "melody": str(Path(a.melody).resolve()), "lead": a.lead, "lower": a.lower, "lowerGainDb": m["lowerVoiceGainDb"],
            "doubles": [m1, m2], "doublesDb": DOUBLE_DB, "layerKnots": KNOTS,
            "leadPitchVsScore": {"notes": len(pitch), "maxAbsCents": max(abs(p["cents"]) for p in pitch if p["cents"] is not None),
                                 "medianAbsCents": float(np.median([abs(p["cents"]) for p in pitch if p["cents"] is not None])),
                                 "over25Cents": off}}
    Path(a.out + ".json").write_text(json.dumps(meta, indent=1, ensure_ascii=False) + "\n")
    print(json.dumps({k: meta[k] for k in ("seconds", "leadPitchVsScore")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
