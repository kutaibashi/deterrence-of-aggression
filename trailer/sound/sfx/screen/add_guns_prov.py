"""Add the gunfire downloads (owner, 2026-12-04 evening) to sfx/PROVENANCE.json with licence lines and screen results.
python3 -I add_guns_prov.py <sfx dir>"""
import hashlib, json, subprocess, sys
from pathlib import Path
sfx = Path(sys.argv[1]); root = sfx.parent; p = sfx / "PROVENANCE.json"; d = json.loads(p.read_text())
FS = ("Creative Commons 0 (CC0 1.0). Page line: 'You can copy, modify, distribute and perform the sound, even for commercial "
      "purposes, all without the need of asking permission to the author.'")
M = "Jais-ASR + Whisper on 8 s chunks at 2 phases, Silero VAD (0.3) on the whole file, gunfire event detection, zoomed spectrograms (sfx/screen/SAFETY-guns.json)"
NEW = [
 ("184750__qubodup__ak-47.flac", "AK-47", "qubodup", "https://freesound.org/people/qubodup/sounds/184750/", "gunfire",
  "Page: AK-47s shot at training grounds, mostly Afghanistan; extracted from YouTube videos by a US Government agency (public domain). Uploader asks for a link (optional; CC0 requires none).",
  {"status": "clean", "use": None, "avoid": [], "earCheck": [], "why": "Jais refused every chunk; VAD found no speech; Whisper gave only its stock hallucinations ('see you next time', 'I'm sorry') on the bursts"}),
 ("520935__ninebilly__ak-47-burst.mp3", "ak 47 - burst.mp3", "ninebilly", "https://freesound.org/people/ninebilly/sounds/520935/", "gunfire",
  "Uploader's own recording (Zoom H2n).", {"status": "clean", "use": None, "avoid": [], "earCheck": [], "why": "no ASR or VAD hit"}),
 ("205588__qubodup__gunfire.flac", "Gunfire", "qubodup", "https://freesound.org/people/qubodup/sounds/205588/", "gunfire",
  "Page: machine guns, rifles, grenade launchers at different perspectives, extracted from US Government videos (public domain).",
  {"status": "clean", "use": None, "avoid": [], "earCheck": [], "why": "Jais refused every chunk; VAD none; Whisper looped a stock phrase ('I'm going to put it in…') over the continuous machine-gun fire at 8-24 s; the zoomed spectrogram shows only the gun's comb pattern, no voice harmonics"}),
 ("855244__qubodup__distant-gunfire-3.flac", "Distant Gunfire 3", "qubodup", "https://freesound.org/people/qubodup/sounds/855244/", "gunfire",
  "Page: extracted from a DVIDS b-roll (Ukrainian troops training, Norwegian camp in Poland, 9 Nov 2025), public domain.",
  {"status": "clean", "use": None, "avoid": [], "earCheck": [], "why": "no ASR or VAD hit"}),
 ("702225__areniporgen__fn-scar-h.wav", "FN SCAR-H", "areniporgen", "https://freesound.org/people/areniporgen/sounds/702225/", "gunfire",
  "Page: 'FN SCAR-H Semi auto and Full Auto recorded on exterior.' Pack 'Real Gun Sounds'.",
  {"status": "clean", "use": None, "avoid": [], "earCheck": [], "why": "no ASR or VAD hit"}),
 ("469895__marcelorabago__distant-gunshots-in-mexico-city.wav", "Distant Gunshots in Mexico City", "marcelorabago", "https://freesound.org/people/marcelorabago/sounds/469895/", "gunfire",
  "Page: 'gunfire in the distance and it starts raining' (Zoom H4n, Mexico City).",
  {"status": "owner-check", "use": [[60.8, 72.8]], "avoid": [[137, 324.26]], "earCheck": [[66.8, 68.3], [70.9, 72.2]],
   "why": "Jais refused every chunk and VAD found no speech; Whisper gave stock hallucinations only (FEMA, 'let's get started'). But this is a long street recording: steady tonal lines at 1.6-2.4 kHz around 67.2-68.1 and 71.1-72.0 s (car brakes, a whistle or a far voice; no formant glides seen) need one listen. A bird/beeper chirps at ~3.5-5 kHz all through (low-passed out of the bed). Rain from ~137 s: not used."}),
 ("706145__felixblume__gock-gun-cal-40-shooting-in-marines-military-range-with-resonance-in-the-mountain-and-motorcycle-far-away.wav",
  "Gock gun cal 40 shooting in marines military range with resonance in the mountain and motorcycle far away", "felix.blume",
  "https://freesound.org/people/felix.blume/sounds/706145/", "gunfire",
  "Page: Schoeps CCM41+CCM8 MS into a Sound Devices 788T, California, October 2012; 'resonance in the mountain', 'motorcycle far away', 'slight bird singing'. No voices mentioned.",
  {"status": "clean", "use": [[25.5, 38.8], [217.1, 222.0], [390.9, 395.8]], "avoid": [[300, 316]], "earCheck": [],
   "why": "VAD none in 8.5 min; Jais read its stock 'flight number 242' on quiet ambience at 304-312 s (avoided) and 'eee' at the end; Whisper only stock hallucinations; the shots used have long clean echo tails"}),
]
have = {s["file"] for s in d["sources"]}
for fn, title, author, url, cat, note, screen in NEW:
    rel = f"refs/sfx/{fn}"
    if rel in have: continue
    f = root / rel
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,sample_rate,channels:format=duration", "-of", "json", str(f)], capture_output=True, text=True).stdout)
    st = j["streams"][0]; sr = int(st["sample_rate"])
    d["sources"].append({"file": rel, "category": cat, "title": title, "author": author, "page": url, "licence": FS, "creditRequired": False,
        "sourceNote": note, "downloadedBy": "owner, 2026-12-04 (Freesound login)",
        "format": f"{st['codec_name']}, {sr / 1000:g} kHz, {'stereo' if st['channels'] == 2 else 'mono'}, {float(j['format']['duration']):.1f} s",
        "bytes": f.stat().st_size, "sha256": hashlib.sha256(f.read_bytes()).hexdigest(), "screen": {**screen, "method": M}})
    print("added", fn[:40], screen["status"])
p.write_text(json.dumps(d, indent=1, ensure_ascii=False))
