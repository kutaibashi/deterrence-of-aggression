"""Round 9 spec: the owner's 120 BPM march plan (2026-12-04 16:52), 72 s.
Covers of the coded guide choir/out-120/guide-120.wav (choir/march120.py) and section-tagged text2music.
Writes takes9c.json (covers, no planner) and takes9t.json (text2music, planner on).
  cd acestep && crafting-sound run acestep /abs/choir_gen.py --spec /abs/takes9c.json
"""
import json

CAP_I = ("a cappella men's choir, military march, unaccompanied vocal harmony, deep basses, sustained ooh and aah "
         "and humming, solemn and heroic, warm hall")
CAP_T = ("a cappella male army choir, military march at a steady walking pace, unison men's voices, deep basses and "
         "baritones, heroic minor key, warm hall, voices only")
LYR = ("[Intro]\nMmm mmm\n[Verse]\nOh oh oh oh\nOh oh oh oh\nOh oh oh oh\nOh oh oh\n[Build]\nOh oh oh oh\nAh ah ah ah\n"
       "Ah ah ah ah\nAh ah ah\n[Bridge]\nMmm\nMmm\n[Chorus]\nAh ah ah ah\nAh ah ah ah\nAh ah ah ah\nAh ah ah\n[Outro]\nMmm mmm")
SRC = "../choir/out-120/guide-120.wav"
cov = []
for st in (0.4, 0.6, 0.8):
    for n in (0.2, 0.5):
        for s in range(1, 6):
            cov.append({"id": f"cov-st{int(st*10)}-n{int(n*10)}-s{s}", "caption": CAP_I, "lyrics": LYR, "seed": s, "duration": 72,
                        "bpm": 120, "key": "F minor", "task": "cover", "src": SRC, "coverStrength": st, "coverNoise": n})
txt = []
for tag, cap in (("ti", CAP_I), ("tt", CAP_T)):
    for s in range(400, 408):
        txt.append({"id": f"txt-{tag}-s{s}", "caption": cap, "lyrics": LYR, "seed": s, "duration": 72, "bpm": 120, "key": "F minor"})
json.dump({"outDir": "takes9", "takes": cov}, open("takes9c.json", "w"), indent=1)
json.dump({"outDir": "takes9", "takes": txt}, open("takes9t.json", "w"), indent=1)
print(len(cov), "covers,", len(txt), "text")
# round 9b: higher cover noise (0.2/0.5 stayed 0.95 mel-correlated to the coded guide) -> takes9d.json
# round 9c: cover_noise is 0=pure noise, 1=closest to src (ACE doc); audio_cover_strength ~0.2 for style transfer -> takes9e.json (st 0.1-0.3, noise 0/0.3)
# round 9d: noise 0 sounds real but loses the break; 0.2+ clones the guide -> takes9f.json (noise 0.05-0.15, st 0.3/0.5)
# round 9e: noise 0.10 keeps the break with real voice texture; finer noise with 16 steps + more n0.10 seeds -> takes9g.json
