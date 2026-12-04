"""One whole choir take + klankbeeld boots on the 120 BPM plan, mixed as a standalone OST (no VO, full range).

  crafting-sound run analysis build_120.py --take TAKE.wav --tempo BPM --phase S --out OUT.wav [--boots-db -7] [--hall]

Choir: the take whole. If its measured tempo is off 120 by <= 2 %, one global Rubber Band tempo correction to 120
(no cuts). Then one global time offset so its beat phase sits on the grid (leading silence trimmed or padded).
Boots: klankbeeld only (CC BY 4.0, credit "klankbeeld / freesound.org"), measured 124.1/min, Rubber Band to 120
(-3.3 %), read continuously, placed so its steps land on the beats. Stomps: martian's real halt stamp (CC0) on
downbeats in the build (every bar) and the climax (beats 1 and 3). Arrangement as performed:
  0-8   approaching: swell from far (low-passed) to near
  8-24  in step;  24-40 in step + stomps, rising
  39.0  klankbeeld fades over the last beat (39.0-39.5); martian's stamp on 39.5 is the halt; nothing 40-48
  48    back on the downbeat with a stomp, full; stomps through the climax
  64-72 marching away: level falls and the low-pass closes
Mix: boots --boots-db under the choir's level per section (slow rides only), HP 30 Hz, -16 LUFS, true peak <= -1 dBTP.
"""
import argparse, json, os, subprocess, tempfile
import numpy as np, soundfile as sf, librosa, pyloudnorm as pyln
from scipy.signal import butter, sosfilt, sosfiltfilt, resample_poly
import build_bed as bb

SR = 48000
T = 72.0
N = int(T * SR)
REF = bb.REF
KB_SPM = 124.1          # fine comb (combfit.py); its 6.77 s repeat is exactly 14 steps
BEAT = 0.5


def rubber(path, tempo):
    d = tempfile.mkdtemp()
    o = os.path.join(d, "s.wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", path, "-af", f"rubberband=tempo={tempo}:channels=together",
                    "-ar", str(SR), o], check=True)
    y, _ = sf.read(o, always_2d=True)
    return y.astype(np.float32)


def comb(y, lo, hi):
    m = librosa.resample(y.mean(1), orig_sr=SR, target_sr=22050)
    oe = librosa.onset.onset_strength(y=m, sr=22050, hop_length=128)
    fr = 22050 / 128
    best = (0, 0, 0)
    for b in np.arange(lo, hi, 0.01):
        q = 60 / b
        for ph in np.arange(0, q, 0.002):
            s = oe[(np.arange(ph, len(oe) / fr - 0.1, q) * fr).astype(int)].mean()
            if s > best[0]:
                best = (s, b, ph)
    return best[1], best[2]


def env_db(points):
    t = np.arange(N) / SR
    return np.interp(t, [p[0] for p in points], [p[1] for p in points])


def mavg(v, win):
    k = max(int(win * SR), 1)
    c = np.cumsum(np.concatenate([np.zeros(1), v]))
    i = np.arange(len(v))
    lo = np.clip(i - k // 2, 0, len(v))
    hi = np.clip(i + k // 2 + 1, 0, len(v))
    return (c[hi] - c[lo]) / (hi - lo)


def boots_track(hall):
    kb = rubber(os.path.join(REF, "172369__klankbeeld__marching-boots.wav"), 120 / KB_SPM)
    kb = kb / bb.rms(kb)
    _, ph = comb(kb, 119.8, 120.2)                 # phase of its steps after the stretch
    # continuous read: 0-39.5 from source (ph + k*0.5 lands on 0 + k*0.5); 48-72 from a later stretch
    out = np.zeros((N, 2), np.float32)
    s0 = int((ph + 2 * BEAT - 0.0) * SR)            # skip the file's first second; its beat lands on t = 0
    seg = kb[s0:s0 + int(39.5 * SR)]
    out[:len(seg)] += seg
    fo = int(0.5 * SR)
    a = int(39.0 * SR)
    out[a:a + fo] *= np.linspace(1, 0, fo)[:, None] ** 2
    out[a + fo:] = 0
    s1 = int((ph + 2 * BEAT + 14.0) * SR)            # 14.0 s = 28 beats later in the file, still on a beat
    seg = kb[s1:s1 + int(24.0 * SR)]
    b0 = int(48.0 * SR)
    seg = seg[:N - b0].copy()
    seg[:int(0.004 * SR)] *= np.linspace(0, 1, int(0.004 * SR))[:, None]
    out[b0:b0 + len(seg)] += seg
    # arrangement level (dB, relative) and distance (low-pass) per section
    g = env_db([(0, -34), (2, -24), (6, -12), (8, -8), (24, -7), (32, -5), (39.0, -3), (39.5, -3), (48, 0), (64, 0), (66, -6),
                (70, -22), (72, -40)])
    out *= (10 ** (g / 20))[:, None].astype(np.float32)
    out = bb.lp_sweep(out, [(0, 1200), (6, 4000), (8, 9000), (24, 12000), (48, 16000), (64, 12000), (68, 3000), (72, 1200)])
    # stomps: martian's halt stamp (33.443 s in its file), real, CC0
    mart, _ = sf.read(os.path.join(REF, "333907__martian__squad-march.wav"), always_2d=True)
    st = mart[int((33.443 - 0.015) * SR):int((33.443 + 0.45) * SR)].astype(np.float32)
    st[-int(0.1 * SR):] *= np.linspace(1, 0, int(0.1 * SR))[:, None]
    st = st / bb.rms(st[:int(0.12 * SR)])
    stomp_t = [24 + 2 * k for k in range(8)] + [39.5] + [48 + 1.0 * k for k in range(16)]
    sg = {t: (-9 + 4 * (t - 24) / 16 if t < 40 else (-2 if t == 39.5 else (-1 if (t - 48) % 2 == 0 else -5))) for t in stomp_t}
    sg[48] = 1
    for t in stomp_t:
        p = int((t - 0.015) * SR)
        m = min(len(st), N - p)
        out[p:p + m] += st[:m] * 10 ** (sg[t] / 20) * 0.5
    out = bb.reverb(out, 2.2 if hall else 1.2, -12 if hall else -16, 0.02)
    out *= np.clip((T - np.arange(N) / SR) / 0.5, 0, 1)[:, None]
    return out.astype(np.float32)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--take", required=True)
    ap.add_argument("--tempo", type=float, required=True)
    ap.add_argument("--phase", type=float, required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--boots-db", type=float, default=-7.0)
    ap.add_argument("--hall", action="store_true")
    ap.add_argument("--lufs", type=float, default=-16.0)
    a = ap.parse_args()
    info = {"take": a.take, "measuredTempo": a.tempo, "measuredPhase": a.phase}
    corr = 120 / a.tempo
    if abs(corr - 1) > 0.02:
        raise SystemExit(f"tempo {a.tempo} is more than 2 % off 120")
    if abs(corr - 1) > 0.001:
        ch = rubber(a.take, a.tempo / 120 if False else 120 / a.tempo)
        ph = a.phase * a.tempo / 120
    else:
        ch, _ = sf.read(a.take, always_2d=True)
        ch = ch.astype(np.float32)
        ph = a.phase
    info["tempoCorrection"] = round(corr, 4)
    # global offset: put the take's beat phase on the grid (shift by -ph, or by BEAT - ph when that is smaller)
    shift = -ph if ph < BEAT / 2 else BEAT - ph
    k = int(round(shift * SR))
    if k < 0:
        ch = ch[-k:]
    else:
        ch = np.vstack([np.zeros((k, 2), np.float32), ch])
    ch = ch[:N] if len(ch) >= N else np.vstack([ch, np.zeros((N - len(ch), 2), np.float32)])
    info["globalShiftS"] = round(shift, 3)
    boots = boots_track(a.hall)
    # slow ride: boots follow the choir's 4 s level, --boots-db under it, but keep the arrangement shape
    cdb = 20 * np.log10(np.sqrt(mavg(ch.mean(1).astype(np.float64) ** 2, 4.0)) + 1e-6)
    bdb = 20 * np.log10(np.sqrt(mavg(boots.mean(1).astype(np.float64) ** 2, 4.0)) + 1e-6)
    ref = np.median(cdb[int(48 * SR):int(64 * SR)]) - np.median(bdb[int(48 * SR):int(64 * SR)])
    boots *= 10 ** ((ref + a.boots_db) / 20)
    mix = ch + boots
    mix = sosfiltfilt(butter(2, 30, "highpass", fs=SR, output="sos"), mix, axis=0)
    meter = pyln.Meter(SR)
    lufs = meter.integrated_loudness(mix)
    mix *= 10 ** ((a.lufs - lufs) / 20)
    tp = np.abs(resample_poly(mix, 4, 1, axis=0)).max()
    trim = 0.0
    if tp > 10 ** (-1 / 20):
        trim = 20 * np.log10(10 ** (-1 / 20) / tp)
        mix *= 10 ** (trim / 20)
    sf.write(a.out, mix.astype(np.float32), SR, subtype="PCM_24")
    sc = 10 ** ((a.lufs - lufs + trim) / 20)
    sf.write(a.out.replace(".wav", "-boots.wav"), (boots * sc).astype(np.float32), SR, subtype="PCM_24")
    sf.write(a.out.replace(".wav", "-hum.wav"), (ch * sc).astype(np.float32), SR, subtype="PCM_24")
    info.update({"integratedLufs": round(float(meter.integrated_loudness(mix)), 2), "peakTrimDb": round(trim, 2),
                 "truePeakDb": round(float(20 * np.log10(np.abs(resample_poly(mix, 4, 1, axis=0)).max())), 2),
                 "bootsDbUnderChoirClimax": a.boots_db, "hall": a.hall})
    json.dump(info, open(a.out + ".json", "w"), indent=1)
    print(json.dumps(info))


if __name__ == "__main__":
    main()
