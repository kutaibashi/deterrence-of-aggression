"""Identify the owner's sung takes against the guide tracks (recording/README.md) and measure them.

  crafting-sound run analysis <this>/analyse_takes.py --out OUT.json TAKE [TAKE ...]

For each take:
- level, peak, noise floor (10th-percentile 50 ms RMS), clipping runs, low-band (< 60 Hz) share;
- f0 track (pyin 65-700 Hz, 10 ms);
- for every guide part (score v2 as sounded, from make_guides.part_notes) and every offset from -12 to +12 s,
  the share of voiced frames within 50 cents of the guide note (octave-folded) and the voiced/rest agreement;
  the best part and offset win. Then: the octave he sang it in, the median and spread of the cents error,
  the timing drift (best offset fitted separately on the first and second half), and the sync "ha" candidate
  (the strongest broadband transient in the first 8 s, compared with where click 5 should be).
"""
import argparse, json, sys
from pathlib import Path
import numpy as np, soundfile as sf, librosa

R = Path("/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound")
sys.path.insert(0, str(R / "recording")); sys.path.insert(0, str(R / "choir"))
from make_guides import part_notes, COUNT, BEAT  # noqa: E402
from choir import CHANT  # noqa: E402

SR = 22050; HOP = 220  # 10 ms
PARTS = {"1-bass": (0, False), "1b-bass-octave-up": (0, True), "2-baritone-low": (1, False), "3-baritone-high": (2, False),
         "4-tenor-melody": (3, False), "4b-tenor-melody-low": (3, True)}


def expected(part, fb, n):
    """Expected f0 per 10 ms frame on the guide-file clock (count-in included); 0 = rest."""
    e = np.zeros(n)
    for s, t1, hz, dyn, vow in part_notes(part, fb):
        i0, i1 = int((s + COUNT) * 100), int((t1 + COUNT) * 100)
        e[max(0, i0):max(0, min(n, i1))] = hz
    return e


def score(f0, voiced, exp, off):
    """off: take time = guide time + off (s). Returns (pitch match share, activity agreement, octave shift)."""
    k = int(round(off * 100)); n = len(f0)
    g = np.zeros(n)
    if k >= 0:
        g[k:] = exp[:n - k] if n - k <= len(exp) else np.r_[exp, np.zeros(n - k - len(exp))][:n - k]
    else:
        src = exp[-k:]; g[:min(n, len(src))] = src[:n]
    both = voiced & (g > 0)
    if both.sum() < 100:
        return 0.0, 0.0, 0, None
    c = 1200 * np.log2(f0[both] / g[both])
    octs = np.round(c / 1200); octave = int(np.median(octs)); folded = c - 1200 * octs
    match = float(np.mean(np.abs(folded) < 50))
    act = float(np.mean(voiced[g > 0])) * 0.5 + float(np.mean(~voiced[g == 0])) * 0.5 if (g == 0).any() else float(np.mean(voiced[g > 0]))
    return match, act, octave, folded


def one(path):
    x, sr0 = sf.read(path, always_2d=True); xm = x.mean(1)
    peak = float(20 * np.log10(np.abs(x).max() + 1e-12))
    clip = int(np.sum(np.convolve((np.abs(x).max(1) > 0.999).astype(int), np.ones(3), "valid") >= 3))
    y = librosa.resample(xm.astype(np.float32), orig_sr=sr0, target_sr=SR)
    rms = librosa.feature.rms(y=y, frame_length=1102, hop_length=1102)[0]
    floor = float(20 * np.log10(np.percentile(rms, 10) + 1e-12)); loud = float(20 * np.log10(np.percentile(rms, 90) + 1e-12))
    S = np.abs(librosa.stft(y, n_fft=4096, hop_length=1024)) ** 2; f = librosa.fft_frequencies(sr=SR, n_fft=4096)
    low = float(10 * np.log10(S[f < 60].sum() / S.sum()))
    f0, vflag, vprob = librosa.pyin(y, fmin=65, fmax=700, sr=SR, frame_length=2048, hop_length=HOP)
    voiced = np.isfinite(f0) & (vprob > 0.3); f0 = np.where(voiced, f0, np.nan)
    vf = f0[voiced]
    rng = (librosa.hz_to_note(np.percentile(vf, 2)), librosa.hz_to_note(np.percentile(vf, 98))) if len(vf) else None
    n = len(f0); best = []
    for name, (p, fb) in PARTS.items():
        exp = expected(p, fb, int((70 + COUNT) * 100) + 10)
        top = (-1, None)
        for off in np.arange(-12, 12.001, 0.05):
            m, a, o, _ = score(f0, voiced, exp, off)
            s = 0.7 * m + 0.3 * a
            if s > top[0]:
                top = (s, off, m, a, o)
        s, off, m, a, o = top
        fine = max(((0.7 * score(f0, voiced, exp, off + d)[0] + 0.3 * score(f0, voiced, exp, off + d)[1], off + d)
                    for d in np.arange(-0.1, 0.101, 0.01)), key=lambda z: z[0])[1]
        m, a, o, folded = score(f0, voiced, exp, fine)
        best.append({"part": name, "score": round(0.7 * m + 0.3 * a, 3), "offsetS": round(float(fine), 2), "pitchMatch": round(m, 3),
                     "activity": round(a, 3), "octave": o,
                     "centsMedian": None if folded is None else round(float(np.median(folded)), 1),
                     "centsIqr": None if folded is None else round(float(np.subtract(*np.percentile(folded, [75, 25]))), 1)})
    best.sort(key=lambda b: -b["score"]); w = best[0]
    # drift: refit the winner's offset on each half
    p, fb = PARTS[w["part"]]; exp = expected(p, fb, int((70 + COUNT) * 100) + 10); halves = []
    for h in (0, 1):
        sel = np.zeros(n, bool); sel[h * n // 2:(h + 1) * n // 2] = True
        vv = voiced & sel
        hb = max(((score(f0, vv, exp, w["offsetS"] + d)[0], w["offsetS"] + d) for d in np.arange(-0.6, 0.601, 0.02)), key=lambda z: z[0])
        halves.append(round(float(hb[1]), 2))
    # sync "ha": strongest broadband onset in the first 8 s
    on = librosa.onset.onset_strength(y=y, sr=SR, hop_length=HOP); k8 = min(len(on), 800)
    ha = round(float(np.argmax(on[:k8]) * HOP / SR), 2)
    ha_expected = round(float(4 * BEAT + w["offsetS"]), 2)
    return {"file": str(path), "seconds": round(len(xm) / sr0, 2), "sampleRate": sr0, "peakDbfs": round(peak, 1),
            "clipRuns": clip, "noiseFloorDb": round(floor, 1), "loudDb": round(loud, 1), "snrDb": round(loud - floor, 1),
            "lowBandShareDb": round(low, 1), "voicedShare": round(float(voiced.mean()), 3), "sungRange": rng,
            "bestPart": w, "ranking": best, "driftHalvesOffsetS": halves,
            "syncHaCandidateS": ha, "syncHaExpectedS": ha_expected}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("files", nargs="+")
    a = ap.parse_args(); res = [one(f) for f in a.files]
    Path(a.out).write_text(json.dumps(res, indent=1, ensure_ascii=False))
    for r in res:
        print(json.dumps({k: r[k] for k in r if k != "ranking"}, ensure_ascii=False))
        for b in r["ranking"]:
            print("   ", b)


if __name__ == "__main__":
    main()
