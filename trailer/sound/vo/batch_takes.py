"""Phase 3 takes for owner-1, all lines, several delivery variants, one model load.
Reuses the plugin's own generate.py (same sidecars, voiceId, lexicon, [pause:ms] handling); only the model is cached.

  crafting-sound run tts-voxcpm <this>/batch_takes.py
"""
import json, sys
from pathlib import Path

PLUGIN = Path("/home/kutaibashi/Desktop/Projects/Sound-Skill/crafting-sound")
sys.path.insert(0, str(PLUGIN / "engines" / "tts-voxcpm"))
import generate as g  # noqa: E402

ROOT = Path("/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound")
SPEC = json.loads(Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "vo" / "delivery.json").read_text())
_cache = {}
_orig = g.load_model
def cached():
    if "m" not in _cache:
        _cache["m"] = _orig()
    return _cache["m"]
g.load_model = cached

VREF = json.loads((Path.home() / ".local/share/crafting-sound/voices/owner-1/voice.json").read_text())["references"]
for line in SPEC["lines"]:
    out_dir = ROOT / "audio" / "takes3" / line["id"]; out_dir.mkdir(parents=True, exist_ok=True)
    for var in SPEC["variants"]:
        for seed in var["seeds"]:
            out = out_dir / f"{line['id']}-{line.get('tag', '')}{var['id']}-s{seed}.wav"
            if out.exists():
                continue
            args = ["--voice-id", "owner-1", "--text", line["spoken"], "--seed", str(seed), "--cfg", str(var["cfg"]), "--out", str(out)]
            if var.get("ref") and var["ref"] != "msa":       # another consented reference of the same voice
                r = VREF[var["ref"]]
                args = ["--ref-wav", r["file"], "--ref-text", r["transcript"], "--text", line["spoken"], "--seed", str(seed),
                        "--cfg", str(var["cfg"]), "--out", str(out)]
            if var.get("describe"):
                args += ["--voice", line["describe"]]
            try:
                g.main(args)
            except SystemExit as e:
                print("FAIL", out.name, e, flush=True); continue
            side = Path(str(out) + ".json"); m = json.loads(side.read_text())
            m.update(voiceId="owner-1", variant=var["id"], contractText=line["text"])   # keep the library voice id on every take
            side.write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n")
            print("ok", out.name, flush=True)
