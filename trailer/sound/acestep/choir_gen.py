"""Project-local ACE-Step 1.5 wrapper: a cappella male choir, wordless vocables only (contract engines.choirGenerated).

The skill's engine (engines/acestep/generate.py) forces lyrics "[Instrumental]". This wrapper reuses its verified,
offline model loading but sets instrumental=False and lyrics made only of vocables (Mmm / Ooh / Aah) under section
tags, so the model sings voices instead of playing instruments. Never words, never a sacred phrase.
Never a game-OST reference; no Suno reference for now (instrument leak risk). Cover takes use only our own coded
choir (choir/out-v2) as src_audio.

  crafting-sound run acestep <this> --spec takes.json

takes.json: {"outDir": "...", "takes": [{"id": "t1", "caption": "...", "lyrics": "...", "seed": 1, "duration": 70,
             "bpm": 90, "key": "F minor", "task": "text2music"|"cover", "src": "path.wav",
             "coverStrength": 1.0, "coverNoise": 0.0, "plan": true}]}
Writes <outDir>/<id>.wav (48 kHz stereo, 24-bit) and <id>.wav.json (all parameters, model revisions, timings).
"""
from __future__ import annotations
import argparse, hashlib, json, os, random, sys, time
from pathlib import Path

ENGINE = Path("/home/kutaibashi/Desktop/Projects/Sound-Skill/crafting-sound/engines/acestep")
sys.path.insert(0, str(ENGINE))
import generate as eng  # noqa: E402  (sets offline env vars, checkpoint paths)

BANNED = ("allah", "akbar", "الله", "اكبر", "أكبر")      # belt and braces: lyrics must be vocables only
VOCABLES = {"mmm", "mm", "ooh", "oh", "aah", "ah", "hmm", "ha", "hum"}


def check_lyrics(lyr: str):
    for line in lyr.splitlines():
        s = line.strip()
        if not s or (s.startswith("[") and s.endswith("]")):
            continue
        for w in s.replace(",", " ").replace(".", " ").replace("-", " ").split():
            if w.lower() not in VOCABLES:
                raise SystemExit(f"lyrics contain a non-vocable word: {w!r}")
    low = lyr.lower()
    if any(b in low for b in BANNED):
        raise SystemExit("lyrics contain a banned phrase")


def run_take(dit, llm, t, out_dir: Path):
    import torch, numpy as np, soundfile as sf
    from acestep.inference import GenerationParams, GenerationConfig, generate_music
    check_lyrics(t["lyrics"])
    seed = int(t["seed"]); random.seed(seed); np.random.seed(seed); torch.manual_seed(seed)
    task = t.get("task", "text2music"); plan = bool(t.get("plan", True)) and task == "text2music"
    kw = dict(caption=t["caption"], lyrics=t["lyrics"], instrumental=False, vocal_language="unknown",
              duration=float(t.get("duration", 70)), bpm=t.get("bpm", 90), keyscale=t.get("key", "F minor"),
              timesignature="4", seed=seed, inference_steps=int(t.get("steps", 8)), thinking=plan,
              use_cot_metas=False, use_cot_caption=False, use_cot_language=False,
              enable_normalization=True, normalization_db=-1.0, task_type=task)
    if task != "text2music":
        kw.update(src_audio=str(Path(t["src"]).resolve()), audio_cover_strength=float(t.get("coverStrength", 1.0)),
                  cover_noise_strength=float(t.get("coverNoise", 0.0)))
    p = GenerationParams(**kw)
    c = GenerationConfig(batch_size=1, use_random_seed=False, seeds=[seed], audio_format="wav")
    out = (out_dir / f"{t['id']}.wav").resolve(); tmp = out_dir / f".acestep-{os.getpid()}"
    t0 = time.time(); res = generate_music(dit, llm, p, c, save_dir=str(tmp)); secs = round(time.time() - t0, 1)
    if not res.success or not res.audios:
        raise SystemExit(f"{t['id']}: generation failed: {res.error or res.status_message}")
    a = res.audios[0]; src = a.get("path")
    if src and Path(src).exists():
        y, sr = sf.read(src, always_2d=True)
    else:
        y = a["tensor"].float().cpu().numpy().T; sr = int(a.get("sample_rate", 48000))
    if sr != 48000:
        import soxr
        y = soxr.resample(y, sr, 48000); sr = 48000
    sf.write(out, y, sr, subtype="PCM_24")
    for f in tmp.glob("*"):
        f.unlink()
    if tmp.exists():
        tmp.rmdir()
    meta = {"engine": "acestep (project-local wrapper trailer/sound/acestep/choir_gen.py)", "licence": "MIT",
            "models": eng._lock_revisions(), "synthesised": True,
            "label": "AI-generated a cappella male choir (ACE-Step 1.5), wordless vocables",
            "take": t, "planner": eng.LM if plan else None, "seconds": secs,
            "peakVramMb": int(torch.cuda.max_memory_reserved() / 2**20), "sampleRate": sr,
            "sha256": hashlib.sha256(out.read_bytes()).hexdigest()}
    Path(str(out) + ".json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n")
    print(json.dumps({"id": t["id"], "out": str(out), "seconds": secs}), flush=True)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--spec", required=True); a = ap.parse_args()
    spec = json.loads(Path(a.spec).read_text()); out_dir = Path(spec["outDir"]); out_dir.mkdir(parents=True, exist_ok=True)
    for t in spec["takes"]:
        check_lyrics(t["lyrics"])
        if "ost" in str(t.get("src", "")).lower() or "suno" in str(t.get("src", "")).lower():
            raise SystemExit("src must be our own coded choir, never a reference track")
    need_plan = any(t.get("plan", True) and t.get("task", "text2music") == "text2music" for t in spec["takes"])
    dit, llm, load_s, _ = eng.load(plan=need_plan); print(json.dumps({"loadSeconds": load_s}), flush=True)
    for t in spec["takes"]:
        if (out_dir / f"{t['id']}.wav").exists() and not spec.get("overwrite"):
            continue
        run_take(dit, llm, t, out_dir)


if __name__ == "__main__":
    main()
