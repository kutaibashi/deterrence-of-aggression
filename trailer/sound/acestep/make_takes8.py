"""Round 8 spec: hum layer only (owner signed d9f9f12630de, 2026-12-04). 'mm' only, sustained, no rhythm.
Writes takes8.json; run: crafting-sound run acestep choir_gen.py --spec takes8.json
"""
import json
CAP = {
    "h1": "deep male humming choir, closed-mouth mm, sustained long notes, no rhythm, dark minor key, large hall, a cappella, slow",
    "h2": "low men's choir humming softly, mouth closed, long held drone chords, basses and baritones, solemn, no percussion, "
          "cinematic hall reverb, a cappella",
}
LYR = {
    "a": "[Intro]\nMmm\n[Verse]\nMmm mmm\nMmm mmm\n[Chorus]\nMmm mmm mmm\n[Bridge]\nMmm\n[Outro]\nMmm",
    "b": "[Intro]\nMmm\n[Verse]\nMmm\nMmm\n[Chorus]\nMmm mmm\nMmm mmm\n[Outro]\nMm",
}
takes = []
for cap in ("h1", "h2"):
    for s in range(300, 307):
        lyr = "b" if s % 2 else "a"
        takes.append({"id": f"{cap}-{lyr}-s{s}", "caption": CAP[cap], "lyrics": LYR[lyr], "seed": s, "duration": 70,
                      "bpm": 60, "key": "F minor"})
json.dump({"outDir": "takes8", "takes": takes}, open("takes8.json", "w"), indent=1)
print(len(takes), "takes")
