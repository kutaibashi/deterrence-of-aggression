"""Cut, clean and loudness-normalise the real SFX library from refs/sfx/ (originals stay untouched) into sfx/lib/.

  crafting-sound run analysis build_lib.py --cuts cuts.json --root <trailer/sound> [--only ID ...]

Per clip (cuts.json entries): ffmpeg trims [start, end] from the source, resamples to 48 kHz (soxr), keeps mono or
stereo, then the chain: high-pass (default 25 Hz, removes DC and rumble), optional adeclip (sources with clipped
samples), optional light adeclick, optional afftdn (only where named, for steady hiss), fade in/out (cosine).
Then loudness: integrated BS.1770 (pyloudnorm) to TARGET LUFS (default -23), lowered if the true peak (4x oversampled)
would pass -1 dBTP. Writes lib/<id>.wav (PCM 24) and CATALOGUE.json with what was done and measured.
"""
import argparse, hashlib, json, subprocess, tempfile
from pathlib import Path
import numpy as np, soundfile as sf, pyloudnorm as pyln
from scipy.signal import resample_poly

ap = argparse.ArgumentParser(); ap.add_argument("--cuts", required=True); ap.add_argument("--root", required=True)
ap.add_argument("--only", nargs="*"); a = ap.parse_args()
root = Path(a.root); cuts = json.loads(Path(a.cuts).read_text()); out = root / "sfx/lib"; out.mkdir(parents=True, exist_ok=True)
cat_path = out / "CATALOGUE.json"
catalogue = json.loads(cat_path.read_text()) if cat_path.exists() else {"clips": {}}


def true_peak_db(x, sr):
    up = resample_poly(x, 4, 1, axis=0) if sr <= 48000 else x
    return float(20 * np.log10(np.abs(up).max() + 1e-12))


for c in cuts["clips"]:
    if a.only and c["id"] not in a.only: continue
    src = root / c["src"]
    fade_in, fade_out = c.get("fadeIn", 0.05), c.get("fadeOut", 0.5)
    dur = c["end"] - c["start"]
    af = [f"aresample=48000:resampler=soxr:precision=28", f"highpass=f={c.get('hp', 25)}:poles=2"]
    if c.get("lp"): af.append(f"lowpass=f={c['lp']}:poles=2")
    if c.get("declip"): af.append("adeclip=window=55:overlap=75:arorder=8:threshold=10")
    if c.get("declick"): af.append("adeclick=window=55:overlap=75:arorder=2:threshold=8")
    if c.get("denoise"): af.append(f"afftdn=nr={c['denoise']}:nf=-55:tn=1")
    af += [f"afade=t=in:st=0:d={fade_in}:curve=qsin", f"afade=t=out:st={dur - fade_out:.3f}:d={fade_out}:curve=qsin"]
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td) / "c.wav"
        subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-ss", f"{c['start']}", "-t", f"{dur}", "-i", str(src),
                        "-af", ",".join(af), "-c:a", "pcm_f32le", str(tmp)], check=True)
        x, sr = sf.read(str(tmp), dtype="float64", always_2d=True)
    meter = pyln.Meter(sr)
    I0 = meter.integrated_loudness(x)
    target = c.get("lufs", cuts.get("targetLufs", -23.0))
    gain = target - I0
    tp = true_peak_db(x, sr) + gain
    if tp > -1.0: gain -= tp + 1.0
    y = x * 10 ** (gain / 20)
    dst = out / f"{c['id']}.wav"
    sf.write(str(dst), y if y.shape[1] > 1 else y[:, 0], sr, subtype="PCM_24")
    I1 = meter.integrated_loudness(y); tp1 = true_peak_db(y, sr)
    catalogue["clips"][c["id"]] = {
        "file": f"sfx/lib/{c['id']}.wav", "category": c["category"], "label": c["label"], "src": c["src"],
        "srcRange": [c["start"], c["end"]], "seconds": round(len(y) / sr, 2), "channels": int(y.shape[1]), "sr": sr,
        "chain": af, "lufs": round(I1, 2), "truePeakDb": round(tp1, 2), "gainDb": round(gain, 2),
        "loudnessLimitedByPeak": bool(I1 < target - 0.2), "quality": c.get("quality", ""), "safety": c.get("safety", ""),
        "rank": c.get("rank"), **({"set": c["set"]} if "set" in c else {}), "sha256": hashlib.sha256(dst.read_bytes()).hexdigest()}
    print(f"{c['id']:28s} {len(y)/sr:6.2f}s  I {I1:6.2f}  TP {tp1:6.2f}  gain {gain:+6.2f}", flush=True)
catalogue.setdefault("notes", {})[Path(a.cuts).name] = cuts.get("note", "")
catalogue.setdefault("note", cuts.get("note", ""))
cat_path.write_text(json.dumps(catalogue, indent=1, ensure_ascii=False))
