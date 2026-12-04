"""Signal checks for ACE-Step choir takes (and controls): instrument evidence and arc fit.

  crafting-sound run analysis <this> --out OUT.json FILE.wav [FILE.wav ...]

Per file:
- percVsHarmDb: HPSS percussive minus harmonic RMS (mean over 1 s windows); drums push it up.
- onsetRate: sharp percussive onsets per second (onset strength on the percussive part above a fixed threshold).
- sub60Db: energy below 60 Hz relative to total (sung male voices have little; kick drums, synth bass have a lot).
- highF0Share: share of voiced frames with f0 above 520 Hz (C5); male voices rarely sustain there, strings, flutes,
  piano and synth leads do.
- flatnessHi: median spectral flatness 2-8 kHz (noisy percussion / cymbals raise it).
- loud5s: loudness (dB RMS) per 5 s, to compare the arc with ours (hush 40-46 s, peak 52-60 s).
- boomShare / boomTimes: share of 0.1 s frames where the band below 60 Hz is within 10 dB of the whole spectrum
  (sub booms, braams, kick or taiko hits, synth sub-bass: no male voice sings there; our lowest note is F2, 87 Hz),
  and the start times of those bursts.
- hitTimes: broadband transients (a jump in 2-10 kHz flux that coincides with a jump below 120 Hz): drum, taiko,
  boom or impact hits. Voices rarely make these together; breath hits ("hah!") can, so check by ear.
- burstTimes: short broadband noise bursts (4-12 kHz energy > 9 dB above its 200 ms running mean): claps, snares,
  rims, or consonants; a train of them on the beat grid is a backbeat (see screen.py).
- seResidualDb (if a <name>.se.wav sits beside the file): mix minus speech-enhanced mix, relative to the mix;
  non-voice content (instruments) survives in the residual. Compare with the coded-choir control.
"""
import argparse, json
from pathlib import Path
import numpy as np, soundfile as sf, librosa


def db(x):
    return float(20 * np.log10(x + 1e-12))


def one(path):
    y, sr = sf.read(path, always_2d=True); y = y.mean(1).astype(np.float32)
    y = librosa.resample(y, orig_sr=sr, target_sr=22050); sr = 22050
    harm, perc = librosa.effects.hpss(y)
    win = sr
    ph = [db(np.sqrt(np.mean(perc[i:i + win] ** 2))) - db(np.sqrt(np.mean(harm[i:i + win] ** 2)))
          for i in range(0, len(y) - win, win) if np.sqrt(np.mean(y[i:i + win] ** 2)) > 1e-3]
    oenv = librosa.onset.onset_strength(y=perc, sr=sr)
    on = librosa.onset.onset_detect(onset_envelope=oenv, sr=sr, units="time", delta=0.5)
    S = np.abs(librosa.stft(y, n_fft=4096, hop_length=1024)) ** 2; f = librosa.fft_frequencies(sr=sr, n_fft=4096)
    sub = db(np.sqrt(S[f < 60].sum())) - db(np.sqrt(S.sum()))
    hi = S[(f >= 2000) & (f <= 8000)] + 1e-12
    flat = float(np.median(np.exp(np.mean(np.log(hi), 0)) / np.mean(hi, 0)))
    f0, v, _ = librosa.pyin(harm, fmin=70, fmax=1100, sr=sr, frame_length=2048, hop_length=512)
    vf = f0[np.isfinite(f0)]
    high = float(np.mean(vf > 520)) if len(vf) else 0.0
    B = np.abs(librosa.stft(y, n_fft=8192, hop_length=2205)) ** 2; fb = librosa.fft_frequencies(sr=sr, n_fft=8192)
    rel = 10 * np.log10(B[fb < 60].sum(0) + 1e-12) - 10 * np.log10(B.sum(0) + 1e-12)
    loudf = 10 * np.log10(B.sum(0) + 1e-12); act = loudf > loudf.max() - 50
    boom = (rel > -10) & act; bt = []
    for i in np.flatnonzero(boom):
        t = round(i * 0.1, 1)
        if not bt or t - bt[-1][1] > 0.35: bt.append([t, t])
        else: bt[-1][1] = t
    H = np.abs(librosa.stft(y, n_fft=1024, hop_length=220)); fh = librosa.fft_frequencies(sr=sr, n_fft=1024)
    flux = lambda M: np.r_[0, np.maximum(0, np.diff(np.log1p(100 * M), axis=1)).sum(0)]
    fx_hi, fx_lo = flux(H[(fh > 2000) & (fh < 10000)]), flux(H[fh < 120])
    z = lambda v: (v - np.median(v)) / (np.median(np.abs(v - np.median(v))) + 1e-9)
    cand = np.flatnonzero((z(fx_hi) > 12) & (z(fx_lo) > 6)); ht = []
    for i in cand:
        t = round(i * 0.01, 2)
        if not ht or t - ht[-1] > 0.25: ht.append(t)
    Sb = np.abs(librosa.stft(y, n_fft=512, hop_length=110)); fbb = librosa.fft_frequencies(sr=sr, n_fft=512)
    rb = 20 * np.log10(Sb[(fbb > 4000) & (fbb < 11000)].sum(0) + 1e-9); bb = np.convolve(rb, np.ones(41) / 41, "same")
    bursts = []
    for i in np.flatnonzero(rb - bb > 9):
        t = round(i * 110 / sr, 2)
        if not bursts or t - bursts[-1] > 0.2: bursts.append(t)
    loud = [round(db(np.sqrt(np.mean(y[i:i + 5 * sr] ** 2))), 1) for i in range(0, len(y), 5 * sr)]
    out = {"file": str(path), "seconds": round(len(y) / sr, 2), "percVsHarmDb": round(float(np.median(ph)), 1),
           "onsetRate": round(len(on) / (len(y) / sr), 2), "sub60Db": round(sub, 1), "highF0Share": round(high, 3),
           "flatnessHi": round(flat, 4), "loud5s": loud,
           "boomShare": round(float(boom.mean()), 3), "boomTimes": [b[0] for b in bt],
           "hitTimes": ht, "burstTimes": bursts}
    se = Path(path).with_suffix(".se.wav")
    if se.exists():
        z, sr2 = sf.read(se, always_2d=True); z = z.mean(1)
        x, sr1 = sf.read(path, always_2d=True); x = x.mean(1)
        if sr2 != sr1:
            z = librosa.resample(z, orig_sr=sr2, target_sr=sr1)
        n = min(len(x), len(z)); r = x[:n] - z[:n]
        out["seResidualDb"] = round(db(np.sqrt(np.mean(r ** 2))) - db(np.sqrt(np.mean(x[:n] ** 2))), 1)
    return out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("files", nargs="+")
    a = ap.parse_args(); res = [one(f) for f in a.files]
    Path(a.out).write_text(json.dumps(res, indent=1))
    for r in res:
        print(Path(r["file"]).name, {k: r[k] for k in ("percVsHarmDb", "sub60Db", "highF0Share", "boomShare")},
              "hits", len(r["hitTimes"]), r["hitTimes"][:14])


if __name__ == "__main__":
    main()
