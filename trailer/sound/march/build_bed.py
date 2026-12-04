"""March bed from real boot recordings + sustained hum (owner, 2026-12-04: 'get the sound from the internet, add huming').

  crafting-sound run analysis build_bed.py --variant A|B|C --out OUT.wav [--boots-only OUT] [--hum-only OUT]

Boots are never time-stretched: each step of martian (squad) and BigSoundBank (12 pairs) is cut onset to onset and
re-placed on an exact grid of 102 steps/min (0.5882 s). Only steps whose own interval is within 5 % of the grid are used,
in left/right pairs, so no step moves by more than ~30 ms and the pulse never stumbles. klankbeeld (121.6/min, measured)
is used whole, cut on its own beats (variant B, from 46 s). stib (Pixabay MP3, ~99/min wash) is a quiet gravel bed,
retimed +2.6 % with Rubber Band (within the 5 % rule).

Arc: distant boots fade in from 3.0; all silent 8.0-9.33; march builds 9.33 -> 38.7 (closer, louder, layers join);
martian's own halt (step + stamp) at 38.15 / 38.75; 40-46 hum only; boots back at full force on 46.0; peak 52-60;
march off (fade + low-pass closing) to 68.5; end card hum only.

Variants
  A  one tempo (102) all through: martian + BSB, platoon (3 layers from 27 s and from 46 s), short room.
  B  as A to 40 s; from 46.0 klankbeeld at its own 121.6/min (3 layers, offsets 0/7/11 beats), large hall.
  C  squad only (martian, one layer; no doubling), short room, hum 3 dB louder.
"""
import argparse, json, os, subprocess, tempfile
import numpy as np, soundfile as sf, librosa
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve

SR = 48000
T = 70.0
N = int(T * SR)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
REF = os.path.join(ROOT, "refs", "march")
GRID = 60 / 102
A2_START = 9.33
HALT_STEP = A2_START + 49 * GRID          # 38.15 (stamp at 38.75, decay clear of 40)
B_START = 46.0
rng = np.random.default_rng(7)


def load(p, sr=SR):
    y, s = sf.read(p, always_2d=True)
    y = y.astype(np.float32)
    if s != sr:
        y = librosa.resample(y.T, orig_sr=s, target_sr=sr).T
    if y.shape[1] == 1:
        y = np.repeat(y, 2, 1)
    return y


def onsets(y):
    m = librosa.resample(y.mean(1), orig_sr=SR, target_sr=22050)
    oe = librosa.onset.onset_strength(y=m, sr=22050, hop_length=128)
    return librosa.onset.onset_detect(onset_envelope=oe, sr=22050, hop_length=128, units="time", delta=0.15,
                                      wait=int(0.2 * 22050 / 128), backtrack=False)


def step_slices(y, ons, lo, hi):
    """Valid steps (interval within 5 % of GRID) as runs of even length; returns list of (start_s, interval)."""
    out = []
    run = []
    for a, b in zip(ons, ons[1:]):
        if lo <= a < hi and abs((b - a) / GRID - 1) <= 0.05:
            run.append((a, b - a))
        else:
            out += run[:len(run) // 2 * 2]
            run = []
    out += run[:len(run) // 2 * 2]
    return out


def rms(x):
    return float(np.sqrt(np.mean(x ** 2)) + 1e-12)


def regrid(y, slices, times, rot=0):
    """Place slices (cycled from index rot, keeping L/R parity) at grid times. Pre-roll 20 ms, 60 ms overlap tail."""
    out = np.zeros((N, 2), np.float32)
    pre, tail = 0.02, 0.06
    rot -= rot % 2
    for k, t in enumerate(times):
        a, d = slices[(k + rot) % len(slices)]
        s0 = int((a - pre) * SR)
        seg = y[max(s0, 0):s0 + int((d + tail) * SR)].copy()
        n = len(seg)
        f_in, f_out = int(0.004 * SR), int(tail * SR)
        seg[:f_in] *= np.linspace(0, 1, f_in)[:, None]
        seg[-f_out:] *= np.linspace(1, 0, f_out)[:, None]
        p = int((t - pre) * SR)
        if p < 0 or p >= N:
            continue
        m = min(n, N - p)
        out[p:p + m] += seg[:m]
    return out


def env(points, n=N):
    """Piecewise-linear dB envelope -> linear gain."""
    t = np.arange(n) / SR
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return (10 ** (np.interp(t, xs, ys) / 20)).astype(np.float32)[:, None]


def lp_sweep(x, points, blocks=0.25):
    """Time-varying low-pass (cutoff in Hz by piecewise-linear points), block-wise with crossfades."""
    out = np.zeros_like(x)
    hop = int(blocks * SR)
    win = np.hanning(2 * hop).astype(np.float32)[:, None]
    for s in range(-hop, len(x), hop):
        a, b = max(s, 0), min(s + 2 * hop, len(x))
        if b <= a:
            continue
        fc = float(np.interp((a + b) / 2 / SR, [p[0] for p in points], [p[1] for p in points]))
        seg = x[max(a - 4800, 0):b]
        if fc < 16000:
            seg = sosfilt(butter(2, fc, "lowpass", fs=SR, output="sos"), seg, axis=0)
        seg = seg[a - max(a - 4800, 0):]
        w = win[(a - s):(b - s)]
        out[a:b] += seg * w
    return out


def pan(x, p):
    """Equal-power pan, p in -1..1 (applied to a stereo signal as balance)."""
    th = (p + 1) * np.pi / 4
    return x * np.array([np.cos(th), np.sin(th)], np.float32) * np.sqrt(2)


def mask(t0, t1, fin=0.01, fout=0.05):
    g = np.zeros((N, 1), np.float32)
    a, b = int(t0 * SR), int(t1 * SR)
    g[a:b] = 1
    fi, fo = int(fin * SR), int(fout * SR)
    g[a:a + fi, 0] = np.linspace(0, 1, fi)
    g[b - fo:b, 0] = np.linspace(1, 0, fo)
    return g


def reverb(x, rt, wet_db, predelay=0.02, seed=1):
    n = int(rt * SR)
    t = np.arange(n) / SR
    r = np.random.default_rng(seed)
    ir = np.stack([r.standard_normal(n), r.standard_normal(n)], 1) * np.exp(-6.9 * t / rt)[:, None]
    ir = sosfilt(butter(2, 5000, "lowpass", fs=SR, output="sos"), ir, axis=0)
    ir = np.vstack([np.zeros((int(predelay * SR), 2)), ir]).astype(np.float32)
    ir /= np.sqrt((ir ** 2).sum(0, keepdims=True))
    w = np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in range(2)], 1).astype(np.float32)
    return x + w * 10 ** (wet_db / 20)


def rubber(path, tempo):
    d = tempfile.mkdtemp()
    o = os.path.join(d, "s.wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", path, "-af", f"rubberband=tempo={tempo}:channels=together",
                    "-ar", str(SR), o], check=True)
    return load(o)


def build_boots(v):
    mart = load(os.path.join(REF, "333907__martian__squad-march.wav"))
    b1 = load(os.path.join(REF, "bsb-3023-marching-in-1.wav"))
    b2 = load(os.path.join(REF, "bsb-3024-marching-in-2.wav"))
    o_m = onsets(mart)
    sl_m = step_slices(mart, o_m, 2.5, 23.0)
    bsb = np.concatenate([b1, b2])
    o_b = np.concatenate([onsets(b1), onsets(b2) + len(b1) / SR])
    sl_b = step_slices(bsb, o_b, 0, len(bsb) / SR)
    # loudness-match: every stream to the same RMS over its used steps
    mart = mart / rms(np.concatenate([mart[int(a * SR):int((a + d) * SR)] for a, d in sl_m]))
    bsb = bsb / rms(np.concatenate([bsb[int(a * SR):int((a + d) * SR)] for a, d in sl_b]))
    info = {"martianSteps": len(sl_m), "bsbSteps": len(sl_b)}

    intro = [3.0 + k * GRID for k in range(int((8.0 - 3.0) / GRID) + 1)]
    a2 = [A2_START + k * GRID for k in range(49)]
    bgrid = [B_START + k * GRID for k in range(int((68.5 - B_START) / GRID) + 1)]

    layers = []        # (signal, section-mask)
    # squad: martian
    sq = regrid(mart, sl_m, intro + a2 + (bgrid if v != "B" else []), rot=0)
    layers.append(pan(sq, 0.0))
    if v in ("A", "B"):
        l2 = regrid(bsb, sl_b, [t + 0.014 for t in a2 + (bgrid if v == "A" else [])], rot=4)
        l2 = sosfiltfilt(butter(2, 7000, "lowpass", fs=SR, output="sos"), l2, axis=0).astype(np.float32)
        g2 = np.maximum(mask(18.0, HALT_STEP - 0.05, 2.0, 0.05), mask(B_START - 0.03, 70, 0.01, 0.05))
        layers.append(pan(l2 * g2, -0.45))
        l3 = regrid(mart, sl_m, [t + 0.026 for t in a2 + (bgrid if v == "A" else [])], rot=11)
        l3 = sosfiltfilt(butter(2, 300, "highpass", fs=SR, output="sos"), l3, axis=0).astype(np.float32)
        g3 = np.maximum(mask(27.0, HALT_STEP - 0.05, 2.0, 0.05), mask(B_START - 0.03, 70, 0.01, 0.05))
        layers.append(pan(l3 * g3, 0.45) * 0.8)
    boots = sum(layers)

    # gravel wash: stib, retimed 99.4 -> 102, quiet under the build (A, B only)
    if v in ("A", "B"):
        st = rubber(os.path.join(REF, "stib-marching-loop-32908.mp3"), 102 / 99.4)
        st = st / rms(st)
        wash = np.zeros((N, 2), np.float32)
        seg = np.concatenate([st, st])[:int((HALT_STEP - A2_START) * SR)]
        p = int((A2_START - 0.02) * SR)
        wash[p:p + len(seg)] = seg
        wash *= mask(A2_START, HALT_STEP - 0.1, 3.0, 0.4) * 10 ** (-12 / 20)
        boots += wash

    # martian's own halt: step at 32.845 -> HALT_STEP, stamp 33.443 -> +0.598; cut before its next sound
    h0, h1 = 32.845 - 0.02, 34.15
    halt = mart[int(h0 * SR):int(h1 * SR)].copy()
    halt[-int(0.25 * SR):] *= np.linspace(1, 0, int(0.25 * SR))[:, None]
    p = int((HALT_STEP - 0.02) * SR)
    hb = np.zeros((N, 2), np.float32)
    hb[p:p + len(halt)] = halt * (1.6 if v in ("A", "B") else 1.0)
    boots += hb

    if v == "B":       # klankbeeld whole, from 46.0, on its own beats
        kb = load(os.path.join(REF, "172369__klankbeeld__marching-boots.wav"))
        kb = kb / rms(kb)
        m = librosa.resample(kb.mean(1), orig_sr=SR, target_sr=22050)
        oe = librosa.onset.onset_strength(y=m, sr=22050, hop_length=128)
        fr = 22050 / 128
        best = (0, 0, 0)
        for bpm in np.arange(120.6, 122.6, 0.05):
            q = 60 / bpm
            for ph in np.arange(0, q, 0.004):
                s = oe[(np.arange(ph, len(oe) / fr - 0.1, q) * fr).astype(int)].mean()
                if s > best[0]:
                    best = (s, bpm, ph)
        _, kbpm, ph = best
        q = 60 / kbpm
        info["klankbeeldSpm"] = round(float(kbpm), 2)
        sb = ph + 4 * q
        dur = int((70 - B_START) * SR)
        kl = []
        for i, (beats, off, pn, fc) in enumerate(((0, 0.0, 0.0, None), (7, 0.016, -0.5, 6000), (11, 0.028, 0.5, None))):
            s0 = int((sb + beats * q - 0.02) * SR)
            seg = kb[s0:s0 + dur].copy()
            if fc:
                seg = sosfiltfilt(butter(2, fc, "lowpass", fs=SR, output="sos"), seg, axis=0).astype(np.float32)
            if i == 2:
                seg = sosfiltfilt(butter(2, 250, "highpass", fs=SR, output="sos"), seg, axis=0).astype(np.float32)
            x = np.zeros((N, 2), np.float32)
            p = int((B_START + off - 0.02) * SR)
            x[p:p + len(seg)] = seg[:N - p]
            kl.append(pan(x, pn) * (1.0 if i == 0 else 0.75))
        boots += sum(kl) * 1.1

    # arc: level and distance (low-pass) per section
    g = env([(0, -60), (3.0, -30), (5.5, -17), (7.4, -16), (8.0, -60), (9.32, -60), (9.33, -13), (20, -9), (30, -5),
             (38.0, -2), (40.0, -2), (45.9, -2), (45.97, 5), (46.35, 5), (46.6, 0), (52, 0), (52.5, 2), (60, 2), (64, -6), (68.5, -30), (70, -60)])
    fc = [(0, 1600), (8, 1800), (9.33, 2400), (20, 4500), (32, 12000), (40, 16000), (60, 16000), (64, 5000), (68.5, 1500), (70, 1200)]
    boots = lp_sweep(boots * g, fc)
    if v == "B":
        boots = reverb(boots, 2.4, -11, 0.03)
    else:
        boots = reverb(boots, 0.7, -17, 0.012)
    # hard rule: silence 8.0-9.33 and hush 40-46 contain no boots (halt decay is cut by 40.0)
    quiet = 1 - np.maximum(mask(8.0, 9.33, 0.001, 0.001), mask(39.7, 46.0 - 0.03, 0.3, 0.001))
    boots *= np.minimum(quiet, 1)
    return boots.astype(np.float32), info


def harmonic_lp(x, lo=80, hi=1200):
    chans = []
    for c in range(2):
        S = librosa.stft(x[:, c], n_fft=4096, hop_length=1024)
        H, _ = librosa.decompose.hpss(S, kernel_size=(31, 63), margin=(2.0, 1.0))
        chans.append(librosa.istft(H, hop_length=1024, length=len(x)))
    h = np.stack(chans, 1)
    h = sosfiltfilt(butter(4, lo, "highpass", fs=SR, output="sos"), h, axis=0)
    h = sosfiltfilt(butter(4, hi, "lowpass", fs=SR, output="sos"), h, axis=0)
    return h.astype(np.float32)


def build_hum(extra):
    drone = load(os.path.join(ROOT, "recording", "layered", "owner-drone-70s.wav"))[:N]
    ifit = harmonic_lp(load(os.path.join(ROOT, "acestep", "fit", "I-fit-70s.wav"))[:N])
    drone = sosfiltfilt(butter(2, 1500, "lowpass", fs=SR, output="sos"), drone, axis=0).astype(np.float32)
    hum = drone / rms(drone) + ifit / rms(ifit) * 10 ** (-3 / 20)
    for p in extra:
        h = load(p)[:N]
        if len(h) < N:
            h = np.vstack([h, np.zeros((N - len(h), 2), np.float32)])
        hum += h / rms(h) * 10 ** (-6 / 20)
    return hum.astype(np.float32)


def smooth_db(x, win=1.0):
    e = np.sqrt(np.convolve(x.mean(1) ** 2, np.ones(int(win * SR)) / int(win * SR), "same")) + 1e-6
    return 20 * np.log10(e)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--variant", required=True, choices="ABC")
    ap.add_argument("--out", required=True)
    ap.add_argument("--hum-extra", nargs="*", default=[])
    ap.add_argument("--stems", action="store_true")
    a = ap.parse_args()
    boots, info = build_boots(a.variant)
    hum = build_hum(a.hum_extra)
    # hum target (dB relative to the boots' full-force level), sustained; the gain rides the hum's own 1 s level
    off = -6 if a.variant == "C" else -9
    tgt = np.interp(np.arange(N) / SR,
                    [0, 0.6, 3.0, 7.6, 8.0, 9.33, 9.8, 20, 30, 38, 40, 41, 45.5, 46, 52, 60, 64, 67.5, 70],
                    [-60, -15, -16, -16, -60, -60, -13 + off + 2, -9 + off, -5 + off, -2 + off, -2 + off, -8, -8,
                     0 + off, 0 + off, 2 + off, -2 + off, -12, -40])
    ref = 20 * np.log10(rms(boots[int(46 * SR):int(52 * SR)]))
    have = smooth_db(hum, 1.5)
    gdb = np.clip(tgt + ref - have, -40, 12)
    gdb = np.convolve(gdb, np.ones(int(0.3 * SR)) / int(0.3 * SR), "same")
    hum = hum * (10 ** (gdb / 20))[:, None]
    hum *= np.minimum(1 - mask(8.0, 9.33, 0.001, 0.001), 1)
    mix = boots + hum
    mix *= 10 ** (-1 / 20) / (np.abs(mix).max() + 1e-9)
    sf.write(a.out, mix, SR, subtype="PCM_24")
    if a.stems:
        s = 10 ** (-1 / 20) / (np.abs(boots + hum).max() + 1e-9)
        sf.write(a.out.replace(".wav", "-boots.wav"), boots * s, SR, subtype="PCM_24")
        sf.write(a.out.replace(".wav", "-hum.wav"), hum * s, SR, subtype="PCM_24")
    info.update({"variant": a.variant, "humOffsetDb": off, "humExtra": a.hum_extra,
                 "humVsBoots46to52Db": round(20 * np.log10(rms(hum[46 * SR:52 * SR]) / rms(boots[46 * SR:52 * SR])), 1),
                 "humVsBoots20to38Db": round(20 * np.log10(rms(hum[20 * SR:38 * SR]) / rms(boots[20 * SR:38 * SR])), 1)})
    json.dump(info, open(a.out + ".json", "w"), indent=1)
    print(json.dumps(info))


if __name__ == "__main__":
    main()
