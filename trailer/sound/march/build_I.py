"""I uninterrupted + one steady boots layer (owner, 2026-12-04 16:42: 'no harmoney, no one soul').

  crafting-sound run analysis build_I.py

Rule: the music is one continuous performance and the picture is cut to it. No internal silences, joins or source
switches; only fade-in, fade-out and slow level rides.

Choir: acestep/fit/I-clean-90.wav (take txt-c5-s30, clap bursts removed, 90 BPM) window 1.52-71.52 s = the take's last
70 s, so its own ending is kept; fade-in 2.5 s, fade-out over the last 6 s on top of the natural decay.
Boots: martian squad only (one recording, one tempo). No recording has a step rate within 5 % of I's 90.05/min
(martian 96-105, BigSoundBank 103-112, klankbeeld 121.6), so martian's own steps are re-placed one per beat on I's
measured beat grid (90.05/min, phase 0.040 s in take time); no step is stretched. Enters at 9.0 s with an 8 s swell,
then continuous to the end, riding slowly with the choir's short-term level, about 12 dB under it.
Writes march/I/: I-alone-raw.wav, I-boots-raw.wav, I-boots-raw-boots.wav (stem), build.json.
"""
import json, os
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt
import build_bed as bb

SR = bb.SR
N = bb.N
HERE = bb.HERE
ROOT = bb.ROOT
OUT = os.path.join(HERE, "I")
os.makedirs(OUT, exist_ok=True)
W0 = 1.52                    # window start in take time
BPM, PH = 90.05, 0.040       # measured on I-clean-90 (shape.py comb fit)
ENTER = 9.0
UNDER_DB = -12.0


def mavg(v, win):
    k = max(int(win * SR), 1)
    c = np.cumsum(np.concatenate([np.zeros(1), v]))
    i = np.arange(len(v))
    lo = np.clip(i - k // 2, 0, len(v))
    hi = np.clip(i + k // 2 + 1, 0, len(v))
    return (c[hi] - c[lo]) / (hi - lo)


def st_db(x, win=3.0):
    return 20 * np.log10(np.sqrt(mavg(x.mean(1).astype(np.float64) ** 2, win)) + 1e-6)


def main():
    y = bb.load(os.path.join(ROOT, "acestep", "fit", "I-clean-90.wav"))
    ch = y[int(W0 * SR):int(W0 * SR) + N].copy()
    if len(ch) < N:
        ch = np.vstack([ch, np.zeros((N - len(ch), 2), np.float32)])
    t = np.arange(N) / SR
    fade = np.clip(t / 2.5, 0, 1) * np.clip((70.0 - t) / 6.0, 0, 1)
    ch *= (np.sin(fade * np.pi / 2) ** 2)[:, None]

    mart = bb.load(os.path.join(bb.REF, "333907__martian__squad-march.wav"))
    o = bb.onsets(mart)
    sl = [(a, b - a) for a, b in zip(o, o[1:]) if (3.0 <= a < 9.0 or 11.4 <= a < 23.0) and 0.55 <= b - a <= 0.64]
    sl = sl[:len(sl) // 2 * 2]
    mart = mart / bb.rms(np.concatenate([mart[int(a * SR):int((a + d) * SR)] for a, d in sl]))
    q = 60 / BPM
    first = PH - W0
    k0 = int(np.ceil((ENTER - first) / q))
    grid = [first + k * q for k in range(k0, 400) if first + k * q < 69.5]
    # each step from its onset - 20 ms up to 20 ms before the next step's onset (never any of the next step),
    # 25 ms fade-out; the longer beat leaves the step's own decay to ring into a short near-silence
    boots = np.zeros((N, 2), np.float32)
    for k, tg in enumerate(grid):
        a, d = sl[k % len(sl)]
        seg = mart[int((a - 0.02) * SR):int((a + d - 0.02) * SR)].copy()
        fo = int(0.025 * SR)
        seg[:int(0.003 * SR)] *= np.linspace(0, 1, int(0.003 * SR))[:, None]
        seg[-fo:] *= np.linspace(1, 0, fo)[:, None]
        p0 = int((tg - 0.02) * SR)
        m = min(len(seg), N - p0)
        boots[p0:p0 + m] += seg[:m]
    boots = sosfiltfilt(butter(2, 9000, "lowpass", fs=SR, output="sos"), boots, axis=0).astype(np.float32)
    boots = bb.reverb(boots, 1.4, -14, 0.02)        # same kind of room as the choir, not a separate hall

    # slow level ride: boots follow the choir's 3 s level, UNDER_DB below it; 8 s swell from ENTER; never cut
    cdb = st_db(ch, 3.0)
    cdb = mavg(cdb, 2.0)
    bdb = st_db(boots, 3.0)
    bdb = mavg(bdb, 2.0)
    g = np.clip(cdb + UNDER_DB - bdb, -70, 20)
    g = mavg(g, 1.5)
    swell = np.clip((t - ENTER) / 8.0, 0, 1) ** 1.5
    boots *= (10 ** (g / 20) * swell)[:, None]
    boots *= fade[:, None]

    mix = ch + boots
    s = 10 ** (-1 / 20) / np.abs(mix).max()
    sa = 10 ** (-1 / 20) / np.abs(ch).max()
    sf.write(os.path.join(OUT, "I-boots-raw.wav"), mix * s, SR, subtype="PCM_24")
    sf.write(os.path.join(OUT, "I-boots-raw-boots.wav"), boots * s, SR, subtype="PCM_24")
    sf.write(os.path.join(OUT, "I-alone-raw.wav"), ch * sa, SR, subtype="PCM_24")
    a, b = int(20 * SR), int(65 * SR)
    info = {"window": [W0, W0 + 70], "bpm": BPM, "phaseTake": PH, "bootsEnter": ENTER, "steps": len(grid),
            "martianSlices": len(sl), "bootsUnderChoirDb_20to65": round(20 * np.log10(bb.rms(boots[a:b]) / bb.rms(ch[a:b])), 1)}
    json.dump(info, open(os.path.join(OUT, "build.json"), "w"), indent=1)
    print(json.dumps(info))


if __name__ == "__main__":
    main()
