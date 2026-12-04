"""Find gunfire events in a recording: shot onsets (spectral-flux peaks over 1 kHz, 5 ms hop), grouped into events
(shots closer than GAP s belong together). Per event: start, number of shots, mean shot spacing, peak dBFS, and the
free tail (time until the next event's first shot or until the level falls 40 dB under the event peak).
crafting-sound run analysis gunevents.py --out OUT.json [--gap 0.35] FILE ..."""
import argparse, json, os
import numpy as np, soundfile as sf, librosa

ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("--gap", type=float, default=0.35)
ap.add_argument("--thr", type=float, default=0.12, help="onset strength threshold (fraction of the file's 99.5th pct)")
ap.add_argument("files", nargs="+"); a = ap.parse_args()
res = {}
for f in a.files:
    y, sr = sf.read(f, always_2d=True, dtype="float32"); m = y.mean(1)
    if sr != 48000: m = librosa.resample(m, orig_sr=sr, target_sr=48000); sr = 48000
    hop = 240
    S = np.abs(librosa.stft(m, n_fft=1024, hop_length=hop)); fq = librosa.fft_frequencies(sr=sr, n_fft=1024)
    L = np.log1p(100 * S[fq > 1000]); flux = np.maximum(0, np.diff(L, axis=1)).sum(0); flux = np.r_[0, flux]
    ref = np.percentile(flux, 99.5) + 1e-9
    pk = librosa.util.peak_pick(flux / ref, pre_max=4, post_max=4, pre_avg=20, post_avg=4, delta=a.thr, wait=10)
    rms = librosa.feature.rms(y=m, frame_length=1024, hop_length=hop)[0]; db = 20 * np.log10(rms + 1e-9)
    t = pk * hop / sr
    ev = []
    for i, ti in enumerate(t):
        if ev and ti - ev[-1]["shots"][-1] < a.gap: ev[-1]["shots"].append(float(ti))
        else: ev.append({"shots": [float(ti)]})
    out = []
    for j, e in enumerate(ev):
        s0, s1 = e["shots"][0], e["shots"][-1]
        i0, i1 = int(s0 * sr / hop), int(s1 * sr / hop) + 1
        p = float(db[i0:i1 + 20].max())
        nxt = ev[j + 1]["shots"][0] if j + 1 < len(ev) else len(m) / sr
        k = i1
        while k < len(db) and k * hop / sr < nxt and db[k] > p - 40: k += 1
        sp = float(np.mean(np.diff(e["shots"]))) if len(e["shots"]) > 1 else None
        out.append({"start": round(s0, 3), "lastShot": round(s1, 3), "n": len(e["shots"]), "spacing": round(sp, 3) if sp else None,
                    "peakDb": round(p, 1), "tailTo": round(k * hop / sr, 3), "nextEvent": round(nxt, 3)})
    key = os.path.basename(f).split("__")[0]
    res[key] = {"file": f, "dur": round(len(m) / sr, 2), "events": out}
    print(key, len(out), "events", flush=True)
json.dump(res, open(a.out, "w"), indent=1)
