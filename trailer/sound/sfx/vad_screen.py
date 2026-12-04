"""Speech-presence screen for real SFX: Silero VAD v6 (MIT, bundled with faster-whisper in the asr engine), run on whole
files at 16 kHz mono. Lists every region the VAD calls speech (it also fires on shouts, chant and some crowd noise,
which is what we want flagged). Merges the ASR chunk results (Jais, Whisper) when given, ignoring Whisper's stock
hallucinations on non-speech ("Thank you.", "see you next time", "be right back", "so", "you").
  crafting-sound run asr vad_screen.py --out OUT.json [--jais J.json] [--whisper W.json] FILE...
"""
import argparse, json, os, re
import numpy as np, soundfile as sf, soxr
from faster_whisper.vad import VadOptions, get_speech_timestamps

ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True)
ap.add_argument("--jais"); ap.add_argument("--whisper"); ap.add_argument("--threshold", type=float, default=0.5)
ap.add_argument("files", nargs="+"); a = ap.parse_args()

STOCK = re.compile(r"^(thank you( very much| so much( for watching)?)?|i'?ll see you next time|we'?ll see you next time|"
                   r"we'?ll be right back|so|you|okay|all right|\.+|…+|oh|i don'?t know)[.,!?]*$", re.I)


def chunk_key(path):
    n = os.path.basename(path)[:-4]; k, ph, i = n.split("_"); return k, int(i) * 8 + (4 if ph == "p4" else 0)


asr = {}
for kind, p in (("jais", a.jais), ("whisper", a.whisper)):
    if not p or not os.path.exists(p): continue
    for r in json.load(open(p))["results"]:
        k, off = chunk_key(r["file"]); txt = (r.get("text") or "").strip()
        if kind == "whisper":
            words = [w for w in (r.get("words") or []) if w["p"] >= 0.5]
            txt = " ".join(w["w"] for w in words).strip()
            if not txt or STOCK.match(txt.strip()): continue
        if not txt or r.get("refused"): continue
        asr.setdefault(k, []).append({"engine": kind, "chunk": [off, off + 8], "text": txt, "language": r.get("language")})

res = {}
for f in a.files:
    y, sr = sf.read(f, always_2d=True, dtype="float32"); m = soxr.resample(y.mean(1), sr, 16000).astype("float32")
    pk = np.abs(m).max(); m = m / pk * 0.5 if pk > 0 else m          # VAD expects speech-like levels
    ts = get_speech_timestamps(m, VadOptions(threshold=a.threshold, min_speech_duration_ms=250, min_silence_duration_ms=300,
                                             speech_pad_ms=100))
    regions = [[round(t["start"] / 16000, 2), round(t["end"] / 16000, 2)] for t in ts]
    key = os.path.basename(f).split("__")[0][:8]
    res[key] = {"file": f, "dur": round(len(m) / 16000, 2), "vadSpeech": regions,
                "vadSeconds": round(sum(e - s for s, e in regions), 2), "asr": sorted(asr.get(key, []), key=lambda x: x["chunk"][0])}
    print(key, len(regions), res[key]["vadSeconds"], flush=True)
json.dump(res, open(a.out, "w"), indent=1, ensure_ascii=False)
