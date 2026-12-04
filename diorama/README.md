# ردع العدوان: مجسّم المعركة (the diorama)

A standalone page: the twelve days of Operation Deterrence of Aggression (27 Nov – 8 Dec 2024) played step by step
on a war-room table, a plaster relief of Syria with the control map washed over it, miniatures, and a paper card
naming the sources of each step. Arabic, right to left. Vite + React 19 + React Three Fiber (three 0.187).

The spec is `docs/2026-12-03-diorama-design.md` at the repo root.

## Build and run

From `diorama/` (Node 24, npm 11):

```sh
npm ci
npx vite              # dev server
npx vite build        # → dist/ (static; base './', so it can live in any folder)
npx vite preview --port 8112
```

`dist/` is the whole site: `index.html`, the JS chunks (the page shell; then three and the scene, fetched side by side
after the text; the high tier's post effects on their own) and `public/` copied as is.

Query parameters, for people and for the scripts: `?day=6&step=1` opens a step, `?present=1` hides the controls and
plays on its own, `?tier=low|high` forces a performance tier, `?t=<ms>` freezes the step clock (shots),
`?motion=reduce` forces reduced motion, `?hud=0` hides the interface, `?opening=hold` holds the opening shot on its
first pose (the loading pictures are shot so). On a first load (not with reduced motion or `?t=`) the camera starts
standing in the operations room and glides down onto the step; the step's clock and playback wait for it.
`?text=1` is the battle as text (`src/ui/BattleText.tsx`): the twelve days on one light, printable page without the
table, with an anchor per day (`#d7`) and per step (`#d7s1`), which the cards and place slips link to.
`?embed=1` is the board inside someone else's page (the share panel's `<iframe>` snippet): the card and the controls,
links opening in a new tab, and «افتح الصفحة كاملة» to the full page.
Anniversary: from 27 November to 8 December an address without `?day=` opens on today's day of the battle
(`src/ui/anniversary.ts`).

## What the visitor can do

- **Hour strip** (`src/ui/HourStrip.tsx`, `hours.ts`): under the day buttons, the current day from 00:00 to 24:00
  (right to left), one tick per step at its real hour; steps with no hour are hollow ticks spread between their
  neighbours, never shown with an hour. A tick jumps to its step.
- **Place slip** (`src/ui/PlaceSlip.tsx`, `places.ts`): a tap near a place on the table (screen-space nearest of the
  projected places, `src/scene/PlacePicker.tsx`) or on its name tab opens a paper slip beside it (a bottom sheet on
  phones): when and how it changed hands, to whom, the disputed note, the sources and a link into the full text.
- **Dated front lines** (`src/scene/FrontHistory.tsx`, `fronts.ts`): the last three days' front lines stay on the
  plate, faint and dashed with their date, newest strongest; none on day 1 or the memorial.
- **Camera stops** (`src/story/stops.ts`): during playback the camera eases close to Aleppo, Hama, Daraa, Homs and
  Damascus as each falls, holds 6 s under the city's name (through the city's celebration), then returns; playback
  waits for it. Not when stepping by hand, with reduced motion or on a frozen `?t=` clock.
- **City celebrations** (`src/scene/celebrate.ts` plans them, `Celebrations.tsx` draws them): when a governorate
  centre falls to the liberating forces (basemap rank 1 or 2, a captured city step, first time only), 800 ms after
  that step's switch cue a crowd walks in clear of the landmark footprints, waving the independence flag, a big
  flag rises on a mast beside the city, a few small fireworks in warm gold and white (a few in the flag's green and
  red) open over it, and a warm glow swells then settles; after a few seconds the crowd stands calm and the flag
  stays for the rest of the battle. Aleppo, Hama, Daraa, Homs and Damascus (the biggest), plus Suwayda, Quneitra,
  Latakia and Tartus. Not Deir ez-Zor (taken by the SDF, not by the liberating forces), not Idlib (free before the
  battle). Each emits `celebrate` on the sound bus. Reduced motion: no fireworks or movement, the flags and the
  standing crowds only. The low tier draws a third of the people and stars.
- **The finale** (`src/story/finale.ts` the timeline, `App.tsx` and `Celebrations.tsx`): arriving on the memorial
  (`?day=13`) with the table down, the map washes back to 27 November and forward to 8 December while the flags rise
  over every freed city, the camera passes each lit landmark in the order it was freed (Idlib's first when it has
  one; Aleppo, Hama, Daraa, Homs, Saydnaya) with its name and date, ends over the Umayyad Mosque with fireworks,
  returns to the whole country, and the closing card «سوريا حرّة» rises (`src/ui/Memorial.tsx`: the flag band, the
  shares 6% to 63%, the dedication, share, the finale again, replay from day one). About 23 s, once a visit;
  Escape, a click or wheel on the table, or «تخطَّ المشهد الختامي» skips to the end. Emits `finale` on the sound
  bus. Reduced motion: the final view and the card at once. `?day=13&t=<ms>` freezes it at that moment for shots.
- **Landmarks** (`src/scene/Landmarks.tsx`, `landmarks.ts`; models from `blender/build_landmarks.py`): the Citadel of
  Aleppo, the norias of Hama, the new clock tower of Homs, the Umayyad Mosque, the Omari Mosque of Daraa, Saydnaya
  prison and the clock tower of Idlib stand in place of their pins, draped on the relief (the norias a little south of
  Hama's pin, on the plain below Jabal Zayn al-Abidin). Muted until the step their place is liberated (found in
  `days.json`; Idlib, held from the start, is lit from the first step), they warm up over a second from that step's switch cue (at once with reduced motion) and stay lit;
  Saydnaya's gate swings open and its windows light softly. Pads, fire, smoke, impacts, tracers, left equipment and
  columns keep off their footprints. No realtime lights.
- **Find a town** (`src/ui/PlaceSearch.tsx`): «ابحث عن بلدة» lists up to 8 places by name (Arabic-normalised), each
  with its day; choosing one goes to its step, flies the camera to it and opens its slip.
- **Sound** (`src/ui/SoundToggle.tsx`, `src/sound/`): «الصوت» among the page buttons, off unless the visitor turns it on
  (remembered in localStorage; a remembered choice waits for the first tap or key). It plays short CC0 recordings
  (`public/sound/`: 37 clips, Opus in WebM with AAC in M4A for older Safari, about 1.1 MB per visitor (1.3 MB as AAC); cut by
  `scripts/sound-clips.py`, the gunfire by `trailer/sound/sfx/web_export.py`, from the trailer's screened sources, see
  `public/sound/PROVENANCE.json`), fetched and decoded
  only once sound is on (`library.ts`), never at page load; every voice is synthesised (`synth.ts`) until its clip has
  decoded, or if it fails. The recorded voices are in `real.ts`, the clip choices and the level trims in `samples.ts`
  (each recording matched to the synthesised voice it replaces by its loudest 400 ms, K-weighted). Recorded: the
  columns' rumble (a wheeled APC loop, a tank loop joining as more columns move), the motorcycles riding at the head of
  the liberating columns, strikes (two distant explosions, varied per hit in pitch and attack), far guns, the F-15's
  pass (its closest point on the strike), wind as room
  tone, the crowds, the convoy's horns and fireworks (owner-cleared by ear), the bell of Idlib's clock tower as the
  finale's camera reaches it, a single church bell tolling slowly far off (every 2.5-4 s, one bell, never a peal)
  in the capital and the finale, a cell door when the step frees Saydnaya prison, and the gunfire: 8 bursts and 6
  single shots recorded near, an echoing burst and 3 single shots recorded far off (the distant layer), each shot a
  random clip never repeated back to back, pitched about 4% either way and nudged across the stereo field
  (`samples.ts` shotVariant), in the celebrations and the fighting alike, with two loops of a far firefight
  (gunbed-a, gunbed-b) low under the fighting as more tracer lanes fire. Still synthesised: the drones' buzz and dives (the owner
  preferred them: these are not FPV drones), the rocket ripple, the tick, the chime and ululation. There are no synthesised bells.
  Sober, for a memorial: a
  very low room tone, a soft tick on each step, the columns' rumble, and the fighting kept far off, mostly in one
  shared valley reverb: bursts of small arms while tracers fly (the rate grows with the square root of the lanes
  firing, under a ceiling of 4 bursts a second, so a front full of tracers never stacks into noise), far guns or a
  rocket launcher's ripple 1.5 s before shelling lands, a jet's pass before an air strike, impacts by kind (a bomb's
  deep long roll, a drone warhead's short crack, a shell), the drones' thin propeller buzz (level by how many fly,
  nearness and pan by the nearest drone from the camera) and each dive's rising whine into its strike. A freed city
  chimes; a `celebrate` event plays its people coming out, heard from across the city: a crowd swelling with wordless
  shouts and whistles, ululation (زغاريد), car horns, fireworks, and gunfire in the air for joy (bursts and single
  shots across the stereo field, mostly far, densest at the swell, at most 3 a second, under the crowd, over a
  distant layer of guns far across the city, at least 1 s apart); the capital is larger and a church bell tolls. `finale` plays the morning in Damascus (about 45 s: a far bell, Idlib's clock tower, a bell tolling, the crowd at
  its height, then a quiet crowd that stays until the page changes). No music, no words, no voice of
  prayer (takbir or adhan are never synthesised, and every recording was screened for speech and cleared). Gains are in `cues.ts` (`GAIN`), the timing and thinning in
  `plan.ts`; the scene says what happens on `sound/bus.ts`. The audio pauses while the tab is hidden; with reduced
  motion everything is still heard (from the step's full plan). Offline renders of every sound for listening are made
  with an OfflineAudioContext through the same `core.ts`.
- **Lean while zooming** (`src/scene/tilt.ts`): zooming in flattens the pitch a few degrees, zooming out restores it;
  off with reduced motion.

## Tests

```sh
npx vitest run        # unit tests (node and jsdom; the 3D scene is mocked in the UI tests)
npx tsc --noEmit      # types
npm run models:check  # the miniature GLBs: names, LODs, total ≤ 3 MB
```

The data pipeline has its own tests: `cd ../pipeline && npm test`.

## Scripts (run after `npx vite build`; Chrome at `/usr/bin/google-chrome` or `CHROME_PATH`)

- `node scripts/shot.mjs [--query "day=1&step=3&t=4400"] [--swiftshader] [--fallback]`: starts its own preview server
  and saves screenshots to `shots/` at 1920×1080, 390×844 (2×) and 1920×1080 low tier. Fails on console errors,
  a scene that never reports ready, a black canvas, or city tabs off their pins or overlapping. `--fallback` checks
  the no-WebGL page instead.
- `node scripts/still.mjs`: re-shoots the loading pictures (`public/still-open-desktop.webp`, `still-open-phone.webp`)
  from the built page held on the opening pose; build again afterwards.
- `node scripts/tab-check.mjs [--loads 6]`: repeated cold loads at desktop and phone size, checking that Damascus's
  name tab is in the page every time and on show wherever the whole country is in view.
- `node scripts/load-check.mjs [url] [--size 1920x1080] [--query …]`: the first-screen gate against a running
  preview (default `http://127.0.0.1:8112/`). Chrome over CDP with slow 4G (400 kbps, 400 ms RTT), 4× CPU throttle
  and a cold cache, at 1920×1080 and 390×844. Prints the time to the paper card, to the first rendered frame, the
  bytes moved and the largest files. Gate: card ≤ 10 s, transfer ≤ 15 MB.
- `node scripts/fps-check.mjs [url] [--query …] [--seconds 30] [--headed]`: the frame rate over 30 s of
  `?present=1` playback on the GPU, high tier, then `?tier=low` with a 4× CPU throttle. Gate: ≥ 55 and ≥ 30 fps.
- `npm run models`: rebuilds the miniatures from code (see `blender/README.md`).

## Loading order

1. The page shell (React and the interface, about 90 KB gzipped), the fonts and `data/days.json` + `sources.json`:
   the brass plate, the paper card and the controls show from these alone, over the loading picture (about 30 KB,
   one for wide screens and one for portrait), which fades into the live table once it is ready to be seen.
   three (190 KB gzipped, the largest file the first frame needs) is asked for from the start, beside the shell
   (a `modulepreload` the build writes into `index.html`; not on `?text=1`).
2. As soon as the shell runs (not waiting for the text): the scene chunks (R3F; the scene) and its data
   (`src/data/loadScene.ts`, its own chunk with the PNG decoder): `terrain/height-256.png` (55 KB, every tier),
   `data/control.json` (packed: shared vertices and rings, decoded by `src/data/controlPack.ts`) and
   `data/basemap.json`. The first frame is drawn from these; the table stands in its stained colours until its wood
   (the 512 maps on the low tier) arrives.
3. After the first frame: the tier's own heightmap, which replaces the 256 field (`height-2k.png` on the high tier,
   `height-1k.png` on the low tier), the operations room (`room/` and its chunk, 2048 or 1024 atlases by tier), the
   miniatures (`models/*.glb`, drawn by the `Miniatures` chunk with the glTF loader) and, on the high tier, the
   post-effects chunk.

`height-256.png` is a 4 x 4 box average of `height-1k.png` in the same encoding: `node scripts/height-256.mjs` after
`npm run terrain` in `../pipeline`.

The tier is probed once from the GPU, memory and device. A frame-rate drop to the low tier later turns off the post
effects, thins the particles and swaps to low-detail models, but keeps the terrain mesh, its textures and the wash
size it started with, so nothing large is rebuilt mid-play.

## Data refresh

The data comes from `../pipeline` (Node ESM). From `pipeline/`:

```sh
npm run fetch      # downloads the raw inputs in sources.manifest.json into raw/ (skips files already there)
npm run basemap    # out/basemap.json: neighbours, outline, governorates, Euphrates, M4/M5, cities
npm run terrain    # public/terrain/height-512.png, height-1k.png, height-2k.png, terrain.json from cached tiles
                   # (heights rounded to whole metres; re-packed with oxipng when it is installed)
npm run diorama    # public/data/: days.json, control.json (packed), basemap.json, sources.json
npm test
```

The story itself (12 days, 53 steps) is authored in `pipeline/content/days.json` and `sources.json`.
`npm run assemble` builds the first board in `syrianzone/`, a separate project: its data must stay byte-identical.

## Credits

From the page's About panel («عن البيانات والمصادر»):

- **Events.** The primary source for events and their times is the Syrian Arab Army series
  [#هكذا_تحررت_سوريا](https://t.me/SyrArArmy), with Wikipedia, ISW / CTP, Al Jazeera Net, CNN, Anadolu, Shafaq News
  (citing SOHR) and Rudaw. Disputed dates are marked on the step's card. The miniatures are illustrative: they show
  the kinds of forces and equipment in the battle, not every unit.
- **Map.** Control data from the Wikipedia
  [Syrian Civil War overview map module](https://en.wikipedia.org/wiki/Module:Syrian_Civil_War_overview_map)
  ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)) with daily corrections from the sources above;
  the derived control data is under the same licence. Borders from [geoBoundaries](https://www.geoboundaries.org/)
  (ODbL and CC BY 3.0 IGO), rivers from [Natural Earth](https://www.naturalearthdata.com/) (public domain). Front
  lines are approximate.
- **Terrain.** Elevation data published by Mapzen on [AWS Open Data](https://registry.opendata.aws/terrain-tiles/),
  heights exaggerated 7×. Required attribution:
  Mapzen; ArcticDEM terrain data DEM(s) were created from DigitalGlobe, Inc., imagery and funded under National
  Science Foundation awards 1043681, 1559691, and 1542736; Australia terrain data © Commonwealth of Australia
  (Geoscience Australia) 2017; Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM)
  Österreich; Canada terrain data contains information licensed under the Open Government Licence – Canada; Europe
  terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers; Global
  ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration; Mexico terrain data source: INEGI,
  Continental relief, 2016; New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New Zealand
  and the New Zealand Government (All rights reserved); Norway terrain data © Kartverket; United Kingdom terrain data
  © Environment Agency copyright and/or database right 2015. All rights reserved; United States 3DEP (formerly NED)
  and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.
- **Miniatures, table and type.** Every miniature was made for this page in Blender. Table wood:
  [Poly Haven black_walnut_veneer_02](https://polyhaven.com/a/black_walnut_veneer_02) (CC0), re-encoded as WebP.
  The operations room around the table (`blender/build_room.py`, light baked into `public/room/`) uses the Poly Haven
  scans granite_tile, grey_plaster, concrete_wall_001, metal_plate and rough_linen (all CC0).
  Fonts: Noto Kufi Arabic (display, numerals) and Almarai (text), both SIL OFL 1.1 (licences beside the files in
  `public/fonts/`).
