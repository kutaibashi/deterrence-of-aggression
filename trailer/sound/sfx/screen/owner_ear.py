"""Record the owner's ear approval (2026-12-04 18:25 "ok approved") in PROVENANCE.json and lib/CATALOGUE.json.
python3 -I owner_ear.py <sfx dir>"""
import json, sys
from pathlib import Path
sfx = Path(sys.argv[1]); EAR = "2026-12-04 18:25 ok approved"
p = sfx / "PROVENANCE.json"; d = json.loads(p.read_text())
for s in d["sources"]:
    sc = s["screen"]
    if sc["status"] == "owner-check":
        sc["status"] = "clean"; sc["ownerEar"] = EAR
        sc["why"] += "; owner cleared the use ranges by ear (avoid ranges stay rejected)"
    if s["file"].endswith("572294__monosfera__tank_engine.wav"):
        sc["ownerEar"] = EAR + " (tank-idle click candidate at 4.64 s of the clip accepted)"
    print(sc["status"], sc.get("ownerEar", ""), s["file"][9:40])
p.write_text(json.dumps(d, indent=1, ensure_ascii=False))
c = sfx / "lib/CATALOGUE.json"; cat = json.loads(c.read_text())
for cid in ["crowd-parade-held", "crowd-applause-held", "moto-group-horns", "fireworks-barrage", "jet-close-pass", "jet-pass-2", "tank-idle"]:
    cat["clips"][cid]["ownerEar"] = EAR; cat["clips"][cid]["status"] = "approved"
cat["ownerVerdict"] = {"date": "2026-12-04T18:25", "words": "ok approved", "scope": "the whole library page sfx/lib/index.html, held clips included"}
c.write_text(json.dumps(cat, indent=1, ensure_ascii=False))
