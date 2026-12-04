"""Export the gunfire set for the board, the same way diorama/scripts/sound-clips.py makes the map's clips: mono 48 kHz,
one-shots normalised to a -1 dBFS peak, loops (the beds) crossfaded into their own head and set to -20 dBFS RMS (held under
a -1 dBFS peak), encoded as Opus in WebM (48 kbps, as for the map's impulsive clips) and AAC in M4A (48 kbps, faststart).
Writes sfx/web/<id>.webm|.m4a, sfx/web/PROVENANCE.json and sfx/web/levels.json (seconds and levels for CLIPS/TRIM).
  crafting-sound run analysis web_export.py <trailer/sound dir>
One-shots come from the library cut (sfx/lib/<id>.wav: trimmed at the onset, declipped, real tail, faded); the beds are
re-cut from the source with 1 s more for the loop crossfade."""
import json, subprocess, sys, tempfile, wave
from pathlib import Path
import numpy as np

RATE = 48000
root = Path(sys.argv[1]); sfx = root / "sfx"; out = sfx / "web"; out.mkdir(exist_ok=True)
cuts = json.loads((sfx / "cuts-guns.json").read_text())["clips"]
prov = {s["file"]: s for s in json.loads((sfx / "PROVENANCE.json").read_text())["sources"]}
db = lambda v: 20 * np.log10(max(float(v), 1e-9))


def decode(path, t0=None, dur=None, chain=None):
    cmd = ["ffmpeg", "-v", "error"] + (["-ss", f"{t0}", "-t", f"{dur}"] if t0 is not None else []) + ["-i", str(path)]
    if chain: cmd += ["-af", ",".join(chain)]
    cmd += ["-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"]
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, dtype=np.float32).astype(np.float64)


report, provout, sets = {}, {}, {"BURST": [], "SINGLE": [], "BED": []}
with tempfile.TemporaryDirectory() as td:
    for c in cuts:
        name = c["id"]
        if c["set"] == "BED":
            xf = 1.0
            chain = [f"highpass=f={c.get('hp', 25)}:poles=2"] + ([f"lowpass=f={c['lp']}:poles=2"] if c.get("lp") else [])
            x = decode(root / c["src"], c["start"], c["end"] - c["start"] + xf, chain)
            n = int(xf * RATE); body = x[:len(x) - n].copy(); tail = x[len(x) - n:]; k = np.linspace(0, np.pi / 2, n)
            body[:n] = body[:n] * np.sin(k) + tail * np.cos(k); x = body
            x *= 10 ** (-20 / 20) / np.sqrt(np.mean(x ** 2)); x *= min(1.0, 10 ** (-1 / 20) / np.abs(x).max()); kind = "loop"
        else:
            x = decode(sfx / "lib" / f"{name}.wav"); x *= 10 ** (-1 / 20) / np.abs(x).max(); kind = "shot"
        wav = Path(td) / f"{name}.wav"
        with wave.open(str(wav), "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-c:a", "libopus", "-b:a", "48k", "-application", "audio", str(out / f"{name}.webm")], check=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-c:a", "aac", "-b:a", "48k", "-movflags", "+faststart", str(out / f"{name}.m4a")], check=True)
        win = int(0.4 * RATE); peak_rms = max(np.sqrt(np.mean(x[i:i + win] ** 2)) for i in range(0, max(1, len(x) - win), max(1, win // 4)))
        report[name] = {"set": c["set"], "kind": kind, "seconds": round(len(x) / RATE, 4), "rmsDb": round(db(np.sqrt(np.mean(x ** 2))), 1),
                        "peakRms400Db": round(db(peak_rms), 1), "peakDb": round(db(np.abs(x).max()), 1),
                        "webmBytes": (out / f"{name}.webm").stat().st_size, "m4aBytes": (out / f"{name}.m4a").stat().st_size}
        s = prov[c["src"]]
        provout[name] = {"files": [f"{name}.webm", f"{name}.m4a"], "kind": kind, "set": c["set"], "source": f"trailer/sound/{c['src']}",
                         "in": c["start"], "out": c["end"], **({"loopCrossfade": 1.0} if kind == "loop" else {}),
                         "title": s["title"], "author": s["author"], "url": s["page"], "licence": "CC0 1.0",
                         "screen": s["screen"]["status"] if c.get("safety") is None else "owner-check", "seconds": report[name]["seconds"]}
        sets[c["set"]].append(name)
        print(name, json.dumps(report[name]))
(out / "levels.json").write_text(json.dumps({"sets": sets, "clips": report}, indent=1) + "\n")
(out / "PROVENANCE.json").write_text(json.dumps({
    "note": "Gunfire clips for the board (BURST_CLIPS / SINGLE_CLIPS, plus distant beds), cut by trailer/sound/sfx/web_export.py from the library cuts (sfx/cuts-guns.json). Sources: CC0 recordings from Freesound (licence read on each page, 2026-12-04), screened for speech in sfx/PROVENANCE.json and sfx/screen/SAFETY-guns.json. in/out: seconds of the original file. No speech, chant, takbir or announcement found in any clip; gunbed-c awaits one listen by the owner.",
    "clips": provout}, ensure_ascii=False, indent=1) + "\n")
print("total bytes", sum(r["webmBytes"] + r["m4aBytes"] for r in report.values()))
