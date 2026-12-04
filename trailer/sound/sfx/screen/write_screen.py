"""Write the per-file safety screen result into sfx/PROVENANCE.json (field "screen"). python3 -I write_screen.py <sfx dir>"""
import json, sys
from pathlib import Path
p = Path(sys.argv[1]) / "PROVENANCE.json"; d = json.loads(p.read_text())
M = "Jais-ASR + Whisper on 8 s chunks at 2 phases, Silero VAD on the whole file, zoomed spectrograms (sfx/screen/SAFETY.json)"
S = {
 "637438": {"status": "owner-check", "use": [[0, 11.5]], "avoid": [[11.5, 23.19]], "earCheck": [[0, 11.5]],
            "why": "crowd file: Jais (an Egyptian-dialect sentence) and Whisper (English words) both heard speech at 12-20 s; 0-11.5 s had no ASR or VAD hit, but a crowd clip stays held until the owner clears it by ear"},
 "455659": {"status": "owner-check", "use": [[0, 15.5]], "avoid": [[15.5, 31.78]], "earCheck": [[0, 15.5]],
            "why": "crowd file: Jais read religious phrases, including takbir, at 16-32 s (takbir at 24-32 s), and Whisper heard 'Thank you very much' at 24-25.6 s, so that part is rejected; 0-15.5 s had no ASR hit but stays held for the owner's ear"},
 "405007": {"status": "owner-check", "use": [[0, 14]], "avoid": [[23, 39.22]], "earCheck": [[7.3, 8.6]],
            "why": "convoy: Whisper read English sentences at 24-37 s (both phases) and the spectrogram shows possible shouting at 28-35 s; Jais refused every chunk; small voice-like glides under the horns at 7.3-8.6 s"},
 "667577": {"status": "owner-check", "use": [[93, 118], [237, 262]], "avoid": [[274, 290]], "earCheck": [[93, 118], [237, 262]],
            "why": "airshow: Jais read a flight-number announcement at 276-288 s; the two passes used had no ASR or VAD hit, but an airshow can carry crowd or PA sound, so listen once"},
 "bsb-0831": {"status": "owner-check", "use": [[0, 25], [145.5, 181]], "avoid": [[181, 201.7]], "earCheck": [[176.5, 181]],
              "why": "people talking after the last burst, with a Jais takbir read at 188-196 s: that part is rejected; Whisper read words in the crackle at 177-181 s"},
 "572292": {"status": "clean", "use": [[140, 170]], "avoid": [[222, 240]], "earCheck": [],
            "why": "possible crew voice at 226-236 s (Jais and Whisper both); the rest had no hit"},
 "572294": {"status": "clean", "use": [[8, 36.5], [55, 65.5]], "avoid": [[0, 8], [66, 72]], "earCheck": [],
            "why": "Whisper hints at 54.4 and 68-69.5 s (a squeak or voice at 68.4-69.4 s); the parts used had no hit"},
 "324370": {"status": "clean", "use": [[0.5, 27.5]], "avoid": [[27.5, 30.65]], "earCheck": [],
            "why": "Jais made up words on the near-silent tail only"},
 "212671": {"status": "clean", "use": [[0.5, 15.3]], "avoid": [[15.5, 40]], "earCheck": [],
            "why": "no speech hit (a Jais hallucination on the silent tail at 100 s); 15.5-40 s has a steady 2.1 kHz pulsing tone and is not used"},
}
for s in d["sources"]:
    n = s["file"].split("/")[-1]; k = n[:8] if n.startswith("bsb-") else n.split("__")[0]
    sc = dict(S.get(k, {"status": "clean", "use": None, "avoid": [], "earCheck": [],
                        "why": "no Jais, Whisper (beyond its stock hallucinations) or VAD speech hit"}))
    sc["method"] = M; s["screen"] = sc
d["screenNote"] = ("screen.status: clean = no speech hint in the parts listed under use (use null = whole file); owner-check = held "
                   "until the owner clears the earCheck ranges by ear; avoid = ranges of the source not to use. Times are seconds of the original file.")
p.write_text(json.dumps(d, indent=1, ensure_ascii=False))
for s in d["sources"]: print(s["screen"]["status"], s["file"][9:40])
