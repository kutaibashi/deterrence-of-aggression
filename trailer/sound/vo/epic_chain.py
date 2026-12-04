"""'A little more epic' (owner, 2026-12-04): a gentle, measured chain on a POLISHED voice take. The dry (polished) file
stays as it is; this writes <name>-epic.wav + .json with every setting.

Chain (in order):
  1. high-pass 70 Hz (2nd order)                         - keeps the warmth boost from lifting rumble
  2. EQ: +2.0 dB @ 160 Hz (Q 0.9) warmth/proximity, -1.5 dB @ 450 Hz (Q 1.2) de-box, +1.5 dB @ 3.2 kHz (Q 1.0) presence
  3. compressor: threshold -22 dBFS, ratio 2.5:1, attack 15 ms, release 180 ms, knee 6 dB (FFmpeg acompressor)
  4. dark hall send: synthetic stereo IR, pre-delay 60 ms, RT60 1.3 s, low-passed at 3 kHz, wet -24 dB (tries: 35 ms/1.3 s/-21 dB still blurred حماة and أشرقت; first try 1.6 s / -17 dB blurred ص in صيدنايا and the final ت of أشرقت for Jais) vs the dry
     voice's RMS (summed back under the dry voice)
  5. peak to -3 dBFS (gain only, no limiter)
No pitch shift: the analysis engine's Rubber Band does not keep formants (the plugin measured a 714 Hz resonance moving
to 535 Hz at -5 st), so lowering the voice would change its character, not deepen it.

  crafting-sound run analysis <this>/epic_chain.py IN.wav [IN2.wav ...]
"""
import json, subprocess, sys, tempfile, hashlib
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import fftconvolve, butter, sosfilt

SR = 48000
SETTINGS = {"highpassHz": 70, "eq": [{"hz": 160, "db": 2.0, "q": 0.9}, {"hz": 450, "db": -1.5, "q": 1.2}, {"hz": 3200, "db": 1.5, "q": 1.0}],
            "compressor": {"thresholdDb": -22, "ratio": 2.5, "attackMs": 15, "releaseMs": 180, "kneeDb": 6},
            "hall": {"predelayMs": 60, "rt60S": 1.3, "lowpassHz": 3000, "wetDb": -24, "seed": 5}, "peakDbfs": -3.0, "pitchShift": None}


def hall_ir(seed, rt60, lp, pre):
    rng = np.random.default_rng(seed); n = int((rt60 * 1.3 + pre) * SR); t = np.arange(n) / SR
    out = []
    for _ in range(2):
        x = rng.normal(0, 1, n) * 10 ** (-3 * t / rt60); x = sosfilt(butter(2, lp, fs=SR, output="sos"), x)
        x[: int(pre * SR)] = 0; out.append(x / np.sqrt(np.sum(x ** 2)))
    return out


def process(src):
    src = Path(src); out = src.with_name(src.stem + "-epic.wav")
    c = SETTINGS["compressor"]; thr = 10 ** (c["thresholdDb"] / 20)
    af = (f"highpass=f={SETTINGS['highpassHz']}:poles=2,"
          + ",".join(f"equalizer=f={e['hz']}:t=q:w={e['q']}:g={e['db']}" for e in SETTINGS["eq"])
          + f",acompressor=threshold={thr:.5f}:ratio={c['ratio']}:attack={c['attackMs']}:release={c['releaseMs']}:knee={10 ** (c['kneeDb'] / 20):.4f}:makeup=1")
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t) / "eq.wav"
        r = subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(src), "-ac", "1", "-ar", str(SR), "-af", af, "-c:a", "pcm_f32le", str(tmp)],
                           capture_output=True, text=True)
        if r.returncode:
            raise SystemExit(r.stderr)
        y, _ = sf.read(tmp, dtype="float64")
    h = SETTINGS["hall"]; irs = hall_ir(h["seed"], h["rt60S"], h["lowpassHz"], h["predelayMs"] / 1000)
    pad = np.concatenate([y, np.zeros(int(h["rt60S"] * SR))])     # let the tail ring out
    wet = np.stack([fftconvolve(pad, ir)[: len(pad)] for ir in irs], 1)
    vr = np.sqrt(np.mean(y[np.abs(y) > 1e-4] ** 2)) if np.any(np.abs(y) > 1e-4) else 1.0
    wet *= 10 ** (h["wetDb"] / 20) * vr / (np.sqrt(np.mean(wet[: len(y)] ** 2)) + 1e-12)
    st = np.stack([pad, pad], 1) + wet
    st *= 10 ** (SETTINGS["peakDbfs"] / 20) / np.abs(st).max()
    sf.write(out, st.astype(np.float32), SR, subtype="PCM_24")
    meta = {"input": str(src), "inputSha256": hashlib.sha256(src.read_bytes()).hexdigest(), "chain": "epic (owner: 'a little more epic')",
            "settings": SETTINGS, "ffmpegFilter": af, "voiceId": "owner-1", "synthesisedVoice": True, "seconds": round(len(st) / SR, 3)}
    Path(str(out) + ".json").write_text(json.dumps(meta, indent=1, ensure_ascii=False) + "\n"); print(out)


if __name__ == "__main__":
    for f in sys.argv[1:]:
        process(f)
