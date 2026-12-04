# Motion contract · ردع العدوان: trailer of the interactive war-room board

## 0. Concept (from qa/concept.md)
- **Insight:** the map had not moved for more than four years; then for twelve days it did not stop.
- **Pitch:** a war-game cinematic: the frozen, dusty war table wakes when a drone swarm cuts a line through the dust, and twelve days sweep the country to the dawn over Damascus; then the film turns out to be a board you can play.
- **Signature moment (f 240–360, 8–12 s):** the Shaheen swarm passes low through the lens; its wash blows a clean line through the grey dust; on one side the frozen grey board, on the other the board in colour and motion.
- **How every beat serves it:** the cold open builds the stillness the swarm breaks; every later beat is motion that does not stop; the turn (60–68 s) hands that motion to the viewer.
- **Swap test:** the frozen front of 2020–2024 and its twelve-day collapse belong to this battle only.
- **Material and ground:** the board itself: a carved relief map on a wooden war table in a dark operations room, its miniatures (vehicles, fighters, landmarks) painted like a wargame table. Hero shots path-traced in Blender (depth of field, dust, smoke, fire light); wide views captured from the live board's frozen clock; the turn uses real recordings of the site.
- **Direction (qa/concept/look.json):** a dark warm room lit by one lamp; grey dust for the frozen years; the board's own control colours once it moves; one accent, brass (the day plate), meaning "the record". Finished better than the sketch: real lens, real light, real grain.

## 1. Message and audience
- **Message:** twelve days ended a front frozen for four years and a rule of 54 years, and you can follow every day of it yourself on the interactive board.
- **Audience:** Syrians and Arab viewers on Instagram, TikTok, YouTube, X and Facebook; sound on for most, captions burned in for sound-off.
- **At the end:** pride, and the urge to open the board (link on the brass plate).
- **Tone:** epic and dignified; celebratory at the dawn, never gloating; quiet at Saydnaya.

## 2. Format
| Field | Value |
|---|---|
| Platforms | Reels, TikTok, Shorts (9:16); YouTube, X, Facebook (16:9); feed (1:1); organic |
| Canvas, fps, length | master 1080×1920, 30 fps, 70 s; sibling compositions 1920×1080 and 1080×1080; cut-downs 30 s and 15 s |
| Safe-zone profile | 9x16-bilingual (9:16); 16x9 and 1x1 per platforms.md |
| Language, direction | Arabic, RTL; Western digits |
| Deliverables | social-h264, youtube-h264 |

## 3. Beat map (master, 9:16)
| # | Time (s) | Frames | Focal element | Read or felt | Transition out |
|---|---|---|---|---|---|
| 1 | 0–8 | 0–240 | the dusty board in the dark (Blender) + «ردع العدوان · مجسّم تفاعليّ» small | stillness, waiting | the swarm enters |
| 2 | 8–12 | 240–360 | the swarm and the line through the dust (Blender) | the break | cut on the drone's pass |
| 3 | 12–16 | 360–480 | the live board day 1 → 3, the brass plate flips | it moves | match cut on Aleppo |
| 4 | 16–22 | 480–660 | night column on the M5, Aleppo's citadel, a flag rises (Blender) | «عادت حلب» | hard cut |
| 5 | 22–26 | 660–780 | the board, the front reaches Hama | speed | cut |
| 6 | 26–30 | 780–900 | Hama's norias through smoke (Blender) | memory | cut |
| 7 | 30–34 | 900–1020 | the board, Homs | speed | cut |
| 8 | 34–40 | 1020–1200 | Homs's clock tower, crowd (Blender) | «عاصمة الثورة» | dip to near black |
| 9 | 40–46 | 1200–1380 | Saydnaya, the doors open (Blender) | silence, grief | slow fade up |
| 10 | 46–52 | 1380–1560 | the board, green spreading south | «54 عامًا… 12 يومًا» | cut on light |
| 11 | 52–57 | 1560–1710 | dawn over the Umayyad, fireworks (Blender) | release | flash-free cut |
| 12 | 57–60 | 1710–1800 | «سوريا حرّة» | pride | freeze → pull back |
| 13 | 60–68 | 1800–2040 | the board on a phone and a laptop, a finger plays it (site recordings) | "this is playable" | — |
| 14 | 68–70 | 2040–2100 | brass plate: «مجسّم تفاعليّ», link, «على الهاتف والحاسوب» | open it | end |

## 4. Style family and vocabulary
- **Family:** cinematic / documentary title.
- **Curves:** camera moves `ease.standard` (slow in, slow out only on camera, never on text), text entrance `ease.enterHero`, exit `ease.exit`.
- **Durations:** titles `dur('medium', fps, 'hero')`, labels `dur('small', fps)`, micro `dur('micro', fps)`.
- **Transitions:** hard cut (default), match cut on shape (Aleppo), dip through near black (Saydnaya only).
- **Stagger:** words, calm. **Overshoot:** none.

## 5. Type and colour
- **Families:** Noto Kufi Arabic 700 for titles (the board's own face); Readex Pro 500–600 for dates, captions, link.
- **Sizes (9:16):** hero 130–150, headline 100–110, caption 52, link 32–36 inside the plate (plate text 60).
- **Palette:** night #0B0A08, ink #F3EBDC, brass #D9B45A (the one accent: the record), the board's control colours.
- **Ground:** the film image; vignette; static grain.

## 6. Audio policy
- VO (synthetic MSA male voice from the library, disclosed in the caption) + humming bed (synthesised hum, `vocal-only:layered`, labelled synthesised) + battle SFX (drones, engines, impacts, tracers) + celebration ambience (crowd, fireworks); no instruments.
- `musicPolicy`: vocal-only (layered).
- Loudness: social −14 LUFS-I / ≤ −1 dBTP.
- Burned-in Arabic captions of the VO for sound-off viewing.

## 7. 3D policy
- Blender plates (Cycles) for the hero shots, rendered as image sequences at 2160×2160 so each aspect crops from one plate; the live board's frozen-clock frames (`?t=`) for the wide views.

## 8. RTL and accessibility
- Progress and reveals run right to left; the day plate counts in Western digits.
- Fireworks and explosions: no more than 3 luminance flashes per second; contrast floor 4.5:1 for text over the image (scrim where needed).

## 9. Tells to avoid
- explosion montage with a hit on every cut; flag waving over a sunrise; text gone before it is read; everything moving at once.

## 10. Delegated skills
- blender-render (hero plates), crafting-sound (VO, hum, SFX), threejs (the board's capture mode), arabic-writing / kutaiba-voice (copy).
