"""Place the chosen polished takes on the trailer timeline (vo-script windows) -> read-dry-70s.wav and read-epic-70s.wav
(+ timeline JSON for assemble.py). Leading/trailing silence trimmed at -50 dBFS (dry); the epic file keeps its hall tail.

  crafting-sound run analysis <this>/build_read.py [--l9 L9-m26-s1]
"""
import argparse, json
from pathlib import Path
import numpy as np, soundfile as sf

SR = 48000; LEN = 70.0
R = Path("/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound")
START = {"L1": 0.4, "L2": 8.3, "L3": 13.0, "L4": 22.6, "L5": 30.6, "L6": 40.0, "L7": 47.3, "L8": 52.3, "L9": 57.2, "L10": 60.4}


def onset_offset(y, thr_db=-50):
    a = np.abs(y if y.ndim == 1 else y.mean(1)); thr = 10 ** (thr_db / 20) * a.max()
    idx = np.where(a > thr)[0]; return (idx[0], idx[-1] + 1) if len(idx) else (0, len(a))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--l9", default=None); ap.add_argument("--tag", default="")
    a = ap.parse_args(); picks = json.loads((R / "audio/polished3/picks.json").read_text())["picks"]
    if a.l9: picks["L9"] = a.l9
    n = int(LEN * SR); dry = np.zeros(n); epic = np.zeros((n, 2)); tl = []
    for L, t in picks.items():
        y, _ = sf.read(R / "audio/polished3" / f"{t}-polished.wav", dtype="float64", always_2d=True); y = y.mean(1)
        e, _ = sf.read(R / "audio/polished3" / f"{t}-polished-epic.wav", dtype="float64", always_2d=True)
        i0, i1 = onset_offset(y); s = int(START[L] * SR)
        seg = y[i0:i1].copy(); k = int(0.01 * SR); seg[:k] *= np.linspace(0, 1, k); seg[-k:] *= np.linspace(1, 0, k)
        m = min(len(seg), n - s); dry[s:s + m] += seg[:m]
        es = e[i0:]; me = min(len(es), n - s); epic[s:s + me] += es[:me]
        tl.append({"id": L, "take": t, "start": START[L], "end": round(START[L] + len(seg) / SR, 3)})
    for i in range(len(tl) - 1):
        if tl[i]["end"] > tl[i + 1]["start"]:
            print("OVERLAP", tl[i]["id"], tl[i]["end"], ">", tl[i + 1]["start"])
    sfx = a.tag or ""
    for name, x in ((f"read-dry-70s{sfx}.wav", dry), (f"read-epic-70s{sfx}.wav", epic)):
        x = x * (10 ** (-3 / 20) / np.abs(x).max()); p = R / "vo" / name; sf.write(p, x.astype(np.float32), SR, subtype="PCM_24")
        Path(str(p) + ".json").write_text(json.dumps({"voiceId": "owner-1", "synthesisedVoice": True, "timeline": tl,
                                                       "chain": "epic (vo/epic_chain.py)" if "epic" in name else "dry (polished only)"}, indent=1, ensure_ascii=False) + "\n")
        print(p)
    (R / "vo" / f"timeline{sfx}.json").write_text(json.dumps(tl, indent=1))
    for t in tl: print(t)


if __name__ == "__main__":
    main()
