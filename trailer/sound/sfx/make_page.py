"""Library check page (labelled, not blind): sfx/lib/index.html from cuts.json order + lib/CATALOGUE.json.
python3 -I make_page.py <sfx dir>"""
import html, json, sys
from pathlib import Path
sfx = Path(sys.argv[1]); cuts = json.loads((sfx / "cuts.json").read_text())
cuts["clips"] += json.loads((sfx / "cuts-guns.json").read_text())["clips"]
cat = json.loads((sfx / "lib/CATALOGUE.json").read_text())["clips"]
NAMES = {"tank": "1. Tank: engine, idle, moving, passing", "apc": "2a. Armoured vehicle (APC)", "pickup": "2b. Pickup (technical)",
         "motorcycle": "3. Motorcycles", "fpv": "4. FPV drone", "jet": "5. Jet pass-over", "artillery": "6a. Distant explosions",
         "small-arms": "6b. Distant small arms", "wind": "7. Wind over open ground", "crowd": "8. Crowd cheering (cleared by the owner by ear, 18:25)",
         "fireworks": "9. Fireworks", "gunfire-burst": "11a. Celebratory fire: automatic bursts (BURST set)", "gunfire-single": "11b. Celebratory fire: single and double shots (SINGLE set)", "gunfire-bed": "11c. Distant battle gunfire beds", "bell": "10a. Clock bell", "gate": "10b. Prison door / gate"}
GAPS = {"small-arms": "The file has only single distant shots under birdsong; real distant bursts are now in section 11 (gunfire).",
        "gunfire-bed": "gunbed-c is owner-check: listen at 6.0-7.5 s and 10.1-11.4 s (steady tones under the shots).",
        "tank": "No real tank pass-by was downloaded, so the generated pass-by stays the fallback.",
        "apc": "The real APC recording is a wheeled diesel, so the tracked idle and the track squeal stay generated.",
        "fpv": "Real fly-bys only; the dive is generated."}
order = []
for c in cuts["clips"]:
    if c["category"] not in order: order.append(c["category"])
rows = []
for k in order:
    rows.append(f"<section><h2>{html.escape(NAMES[k])}</h2>")
    if k in GAPS: rows.append(f"<p class=gap>{html.escape(GAPS[k])}</p>")
    clips = [c for c in cuts["clips"] if c["category"] == k]
    clips.sort(key=lambda c: (c["id"].startswith("gen-"), c.get("rank", 9)))
    for c in clips:
        m = cat[c["id"]]; gen = c["id"].startswith("gen-")
        tag = "<b class=gen>generated fallback</b>" if gen else ("<b class=held>held</b>" if "held" in c["id"] and not cat[c["id"]].get("ownerEar") else "<b class=real>real</b>")
        lim = " · loudness held down by the peak limit" if m["loudnessLimitedByPeak"] else ""
        safety = f"<div class=safety>Ear check: {html.escape(c['safety'])}</div>" if c.get("safety") else ""
        rows.append(f"""<div class=row><div class=meta>{tag} <span class=lab>{html.escape(c['label'].replace('GENERATED fallback: ', '').replace('HELD: ', ''))}</span>
<div class=n>{c['id']}.wav · {m['seconds']} s · {'stereo' if m['channels'] == 2 else 'mono'} · {m['lufs']} LUFS · TP {m['truePeakDb']} dB{lim} · from {html.escape(c['src'].split('/')[-1][:48])} {c['start']}-{c['end']} s</div></div>
<audio controls preload=none src="{c['id']}.wav"></audio><div class=q>{html.escape(c.get('quality', ''))}</div>{safety}</div>""")
    rows.append("</section>")
page = f"""<!DOCTYPE html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>SFX library check</title><link rel=icon href="data:,">
<style>
body{{font:15px/1.5 system-ui,sans-serif;background:#12130f;color:#e6e1d3;max-width:980px;margin:28px auto;padding:0 16px}}
h1{{font-size:22px;margin:0 0 6px}} h2{{font-size:17px;color:#d8b86a;margin:30px 0 8px}} p{{color:#b8b19f;margin:4px 0}}
.row{{display:grid;grid-template-columns:1fr 320px;gap:4px 16px;padding:10px 0;border-bottom:1px solid #2a2a24}}
.meta{{grid-column:1}} audio{{grid-column:2;grid-row:1/3;width:320px;align-self:center}}
.q,.safety{{grid-column:1;font-size:13px;color:#a9a392}} .safety{{color:#e3a36b}}
.n{{font:12px ui-monospace,monospace;color:#8c8778}} .lab{{font-weight:600}}
b{{font-size:11px;text-transform:uppercase;letter-spacing:.06em;padding:1px 6px;border-radius:4px;margin-right:6px}}
.real{{background:#2e4a2e;color:#bfe3b5}} .gen{{background:#4a3c22;color:#f0d49a}} .held{{background:#5a2b25;color:#f2b9a8}}
.gap{{color:#e3a36b}}
@media (max-width:700px){{.row{{grid-template-columns:1fr}} audio{{grid-column:1;grid-row:auto;width:100%}}}}
</style>
<h1>Sound-effects library check</h1>
<p>Each sound's best real recording comes first, with the generated fallback after it where one exists. Labels are visible: this checks the library, it is not a mix or a blind test.
All clips are normalised to −23 LUFS (short bangs are held lower by the −1 dBTP peak limit), so you can compare them without touching the volume.</p>
<p>The library was approved by ear on 4 December, 18:25. New: section 11, the celebratory gunfire (real recordings; bursts, single shots, distant beds). Orange lines give exact seconds still to check by ear. Screening: sfx/screen/SAFETY.json and SAFETY-guns.json.</p>
{''.join(rows)}
</html>"""
(sfx / "lib/index.html").write_text(page)
print("ok", len(cuts["clips"]))
