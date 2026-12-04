"""Full 70 s beds from the chosen ACE-Step takes, the coded choir v2 and the owner's layered drone.

  crafting-sound run analysis <this>

Inputs (fixed, see the report): ACE cover take cov-choir-st8-n3-c5-s3 (guided by our coded choir v2), ACE text take
txt-c5-s30, coded choir v2 (choir/out-v2), the coded chant layer (= choir-chant-70s minus choir-70s: both files carry
the same gain, so the difference is exactly the chant and breath hits), and recording/layered/owner-drone-70s.wav.
ACE takes get a 55 Hz high-pass (no male voice sings below F2 = 87 Hz here; it removes generated sub rumble).
Relative levels by RMS: chant 4 dB under the choir it sits with (as in choir.py), coded choir 6 dB under the ACE choir
when blended, owner drone 3 dB under the choir it sits with. Every bed: 70.000 s, 48 kHz/24-bit stereo, 5 ms fade-in,
300 ms fade-out, peak -2 dBFS; a .json beside each names its parts and labels (synthesised / AI-generated / owner).
"""
import json
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt

R = Path("/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound")
OUT = R / "acestep" / "beds"; OUT.mkdir(parents=True, exist_ok=True)
SR = 48000; N = 70 * SR
SRC = {"aceCover": R / "acestep/takes3/cov-choir-st8-n3-c5-s3.wav", "aceText": R / "acestep/takes4/txt-c5-s30.wav",
       "coded": R / "choir/out-v2/choir-70s.wav", "codedChant": R / "choir/out-v2/choir-chant-70s.wav",
       "owner": R / "recording/layered/owner-drone-70s.wav"}
LABEL = {"aceCover": "AI-generated a cappella male choir (ACE-Step 1.5, cover of our coded choir v2), wordless",
         "aceText": "AI-generated a cappella male choir (ACE-Step 1.5, text only), wordless",
         "coded": "synthesised male choir (coded, choir/choir.py v2)", "chant": "synthesised hum-ha chant and breath hits (coded)",
         "owner": "the owner's own recorded voice (owner-1), layered and pitch-corrected"}


def load(p, hp=False):
    x, sr = sf.read(p, always_2d=True)
    assert sr == SR, (p, sr)
    x = x[:, :2] if x.shape[1] >= 2 else np.repeat(x, 2, 1)
    x = np.r_[x, np.zeros((max(0, N - len(x)), 2))][:N]
    if hp:
        x = sosfiltfilt(butter(4, 55, "highpass", fs=SR, output="sos"), x, axis=0)
    return x


def rms(x):
    return float(np.sqrt(np.mean(x ** 2)) + 1e-12)


def at(x, ref, db):
    return x * (rms(ref) / rms(x)) * 10 ** (db / 20)


def fin(x):
    x = x.copy(); k0, k1 = int(0.005 * SR), int(0.3 * SR)
    x[:k0] *= (np.sin(np.linspace(0, np.pi / 2, k0)) ** 2)[:, None]; x[-k1:] *= (np.cos(np.linspace(0, np.pi / 2, k1)) ** 2)[:, None]
    return x * 10 ** (-2 / 20) / (np.abs(x).max() + 1e-12)


def main():
    a, t, c = load(SRC["aceCover"], True), load(SRC["aceText"], True), load(SRC["coded"])
    chant = load(SRC["codedChant"]) - c; o = load(SRC["owner"])
    beds = {
        "ace-cover-70s": ([("aceCover", a)]),
        "ace-cover-chant-70s": ([("aceCover", a), ("chant", at(chant, a, -4))]),
        "ace-cover-coded-chant-70s": ([("aceCover", a), ("coded", at(c, a, -6)), ("chant", at(chant, a, -4))]),
        "ace-text-70s": ([("aceText", t)]),
        "owner-over-coded-chant-70s": ([("coded", c), ("chant", at(chant, c, -4)), ("owner", at(o, c, -3))]),
        "owner-over-ace-chant-70s": ([("aceCover", a), ("chant", at(chant, a, -4)), ("owner", at(o, a, -3))]),
    }
    for name, parts in beds.items():
        x = fin(sum(p for _, p in parts)); f = OUT / f"{name}.wav"
        sf.write(f, x.astype(np.float32), SR, subtype="PCM_24")
        meta = {"file": str(f), "seconds": 70.0, "parts": [{"part": k, "source": str(SRC.get(k, SRC["codedChant"])), "label": LABEL[k]}
                                                         for k, _ in parts],
                "synthesised": any(k != "owner" for k, _ in parts), "aiGenerated": any(k.startswith("ace") for k, _ in parts),
                "ownerVoice": any(k == "owner" for k, _ in parts), "noInstruments": True, "builder": str(Path(__file__).resolve())}
        Path(str(f) + ".json").write_text(json.dumps(meta, indent=1, ensure_ascii=False) + "\n"); print(f)


if __name__ == "__main__":
    main()
