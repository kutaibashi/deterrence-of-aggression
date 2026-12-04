"""Round 7 spec: army-choir march (owner, 2026-12-04 15:50: 'not fitting for a military video').
Text-only march captions at 100 / 108 / 116 BPM, F minor and D minor, plus covers of I (de-hit) at a march pulse.
Writes takes7.json; run: crafting-sound run acestep choir_gen.py --spec takes7.json
"""
import json

CAP = {
    "m1": "male army choir, marching song, staccato unison men's voices, short hard sung notes, heroic minor key, deep basses, "
          "steady march rhythm, soldiers singing in step, large hall, a cappella",
    "m2": "epic military men's choir chanting in unison, short accented sung notes on every beat, marching boots and stomps, "
          "claps, dark and heroic, war game menu theme, huge hall reverb, voices and body percussion only",
    "m3": "deep a cappella soldiers' choir, martial march, unison basses and baritones, punchy staccato vocals, "
          "foot stomps on the downbeat, solemn and determined, cinematic, cathedral hall",
}
LYR = {
    "a": "[Intro]\nMmm\n[Verse]\nOh oh oh oh\nOh oh oh oh\n[Pre-Chorus]\nAh ah ah ah\n[Chorus]\nOh oh oh oh\nAh ah ah ah\n"
         "[Bridge]\nMmm mmm\n[Final Chorus]\nOh oh oh oh\nAh ah ah ah\n[Outro]\nOh mmm",
    "h": "[Intro]\nMmm\n[Verse]\nOh oh oh oh\nHa ha ha ha\n[Pre-Chorus]\nAh ah ah ah\n[Chorus]\nOh oh oh oh\nHa ha ha ha\n"
         "[Bridge]\nMmm mmm\n[Final Chorus]\nOh oh oh oh\nHa ha ha ha\n[Outro]\nOh mmm",
}
takes = []
for cap in ("m1", "m2", "m3"):
    for bpm in (100, 108, 116):
        for s in range(200, 206):
            lyr = "h" if s % 2 else "a"
            takes.append({"id": f"{cap}-{bpm}-{lyr}-s{s}", "caption": CAP[cap], "lyrics": LYR[lyr], "seed": s, "duration": 70,
                          "bpm": bpm, "key": "F minor"})
for cap in ("m1", "m2"):
    for s in range(200, 206):
        takes.append({"id": f"{cap}-108-dmin-s{s}", "caption": CAP[cap], "lyrics": LYR["a"], "seed": s, "duration": 70,
                      "bpm": 108, "key": "D minor"})
for src, bpm, dur, tag in (("fit/I-dehit-108.wav", 108, 60, "i108"), ("fit/I-dehit.wav", 92, 70, "i92")):
    for st in (0.3, 0.5, 0.7):
        for n in (0.3, 0.6):
            for s in (1, 2):
                takes.append({"id": f"cov-{tag}-st{int(st*10)}-n{int(n*10)}-s{s}", "caption": CAP["m2"], "lyrics": LYR["a"], "seed": s,
                              "duration": dur, "bpm": bpm, "key": "F minor", "task": "cover", "src": src,
                              "coverStrength": st, "coverNoise": n})
json.dump({"outDir": "takes7", "takes": takes}, open("takes7.json", "w"), indent=1)
print(len(takes), "takes")
