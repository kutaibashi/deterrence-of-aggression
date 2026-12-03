# ردع العدوان — the diorama (3D war-room table) — design

Date: 2026-12-03 · Owner: Kutaiba · Status: draft for owner approval

## 1. Intent

A second, standalone version of the Deterrence of Aggression memorial board (27 Nov – 8 Dec 2024), separate from
Syrian Zone and its brand. It is a **miniature diorama** of Syria on a war-room table: real relief terrain,
miniatures of the real equipment, and the battle replayed step by step with movement, smoke, drone strikes,
gunfire and air strikes. It should be **as rich as a web page can be** and may **look like a modern strategy game**,
but it **is not a game**: there is nothing to play, win or score. It ends as a memorial on 8 December.

Owner's words, kept verbatim:
- "visually strong with 3d models and animations, to make really a war room board"
- "you have the most freedom in layout, colors (must be military), shapes (must reflect the real stuff)"
- "Miniature diorama"
- "no let look like a game, but it musnt be a game, thats what i mean"
- "make it as rich as possible for a web page" (fighting: smoke, drone hits, gunfire — all of it)

Where people see it (owner accepted the proposal): **a web page, desktop first**, light enough to run on phones, and
designed so that a screen recording of it makes a good video.

## 2. Goals, non-goals, anti-goals

**Goals**
- One page: a lamp-lit relief model of Syria on a table in a dark operations room; the camera leans over the front of
  each step; the battle plays as a sequence of the 53 timed steps already researched for the first board.
- Fighting shown fully, in the language of strategy games: vehicle columns moving with dust; smoke over towns as they
  fall; drones flying their real paths and striking; tracers and muzzle flashes along the active front; regime
  shelling and Russian air strikes on Idlib and Aleppo (30 Nov – 1 Dec); regime positions burning out when taken.
- Every step keeps its date, hour, label and sources from the first board; accuracy rules carry over unchanged
  (army series #هكذا_تحررت_سوريا is the primary source; disputed dates marked).
- Ends with the memorial: on 8 Dec the fighting stops, smoke settles, the table falls quiet, «دمشق حرّة» and the
  dedication appear, with the liberated share (6% → 63%).

**Non-goals**
- Not a game: no selectable units, orders, turns, score, health bars, win/lose, sound of victory fanfares.
- Not an order of battle: miniatures are representative of the forces and equipment used, not a unit-by-unit record.
  The page says so («المجسّمات توضيحية»).
- Not tied to Syrian Zone: no SZ tokens, logo or repo conventions. Its own palette and type.

**Anti-goals (failure even if it works)**
- People shown: miniature figures are allowed (riders, crews, fighters on foot; owner, 2026-12-03). Still no bodies,
  blood or casualties shown, no killcam.
- Explosions celebrated: no slow-motion kills, no killcam, no "kill" counters, no camera shake for spectacle.
- Inventing facts to feed the spectacle: every strike, shelling or air strike drawn on the table must be a sourced event.
- A page that takes more than ~10 s on a slow connection to show something, or stutters on an average laptop.
- Copied game assets or brand looks (no ripped models, no imitation of a specific game's UI).

## 3. Constraints

- Standalone folder `diorama/` in this project (own `package.json`, own build). No Syrian Zone code imported at
  runtime; logic may be copied.
- Data comes from the existing pipeline (`pipeline/`), which already produces days, steps, places, arrows, control
  snapshots, liberated shares and sources. The pipeline is extended, not forked.
- Arabic, right to left; Western digits; no letter-spacing on Arabic.
- Machine: RTX 4080 SUPER, Blender 5.2.3, Node 24. No Docker, Bun, pnpm.
- Private preview through the artifact server (multi-file publish), like the first board.
- All models original (built in Blender for this page); all data sources openly licensed and credited on the page.

## 4. Approaches considered

| | What | Trade-off |
|---|---|---|
| **A. React Three Fiber (chosen)** | React 19 + three.js through R3F, drei (controls, loaders, helpers), postprocessing (depth of field, bloom, ambient occlusion, tone mapping) | Fastest route to the richest look; page UI (Arabic cards, rail, controls) in the same React tree; reuses the first board's playback reducer, URL sync and data loader. More dependencies. |
| B. Plain three.js | Vite + three only | Fewer dependencies, same visual ceiling, but page UI and effects rebuilt by hand: less time left for the look. |
| C. Babylon.js | Babylon engine + its node editors | Comparable look; strong built-in particles; reuses nothing from the first board. |

Concept alternatives considered with the owner: sand table with wooden blocks (sober, real staff practice);
holographic screen (science fiction, not "real stuff"). The owner chose the **miniature diorama**.

## 5. The design

### 5.1 The scene

- **The room:** dark, out of focus around the table; one warm key lamp from above-left (hard shadows), a cool rim from
  behind, faint dust in the lamp beam. The table edge is dark wood with a brass rail.
- **The terrain:** Syria and its neighbours as one relief model, vertical exaggeration about ×6–8, built from real
  elevation data (Copernicus GLO-90, or AWS terrain tiles; credited). Syria is painted like a diorama (sand, olive
  scrub, rock by height and slope; the Euphrates and lakes as glossy resin). Neighbours are raw grey-white plaster,
  unpainted, so the eye stays on Syria. The sea is dark resin.
- **Control on the terrain:** each step's control snapshot is painted onto the terrain as a tinted wash (a canvas
  texture drawn from the snapshot paths), cross-fading between steps. The ground taken in a step glows briefly at its
  edge; the front line is a thin bright line.
- **Map furniture:** governorate borders as fine painted lines; city names as small printed tabs on pins; M4/M5 as
  thin roads.

### 5.2 The miniatures (built in Blender, exported as compressed GLB)

| Side | Miniatures |
|---|---|
| Opposition (liberating forces) | dual-sport motorcycles with their riders at the head of each column, then a few fighters on foot (not the SNA's column); pickup technical with heavy machine gun and its gunner; BMP-1; captured T-55/T-62 (from Hama onwards captured tanks join columns); small fixed-wing loitering drone (Shaheen units); pickup with rocket launcher |
| Regime and allies | fortified base (berms, bunkers, tower) for positions such as the 46th Regiment; airbase set (runway, hardened shelters, parked jets) for Nayrab, Kuweires, Hama, Mennagh; T-72 at positions; artillery battery; Su-24/Su-34 jets for the air strikes (Russian markings omitted) |
| SDF / SFA | generic pickup and armoured-car miniatures in their colour, used only where the data has them (see 5.3.1) |
| Israel | no miniatures (see 5.3.1) |

Miniatures carry their side's colour as paint (not flags): faction colours are part of the military palette (5.4).
Exception (owner, 3 Dec): each base and airbase flies its holder's flag on a mast in a corner of its pad (the regime the pre-2024 flag, the liberating forces including the SNA and SFA the independence flag, the SDF a plain yellow field with a thin green border; no flag for Israel or ISIS). At a capture the old flag comes down and the new one goes up on the lights-out / burn-out cue; reduced motion swaps at once. Each pad also has a small name tab under its near corner, below the city tabs in the declutter.
Each model has two levels of detail; total model weight ≤ 3 MB.

### 5.3 What happens in a step

From the step data (places, arrows, control snapshot, new event fields below):

1. The camera eases to the step's front (target and distance from the step's places and arrows, like the first
   board's frame logic), with a slight tilt; ~2 s, smooth.
2. Columns (2–5 miniatures) drive along each arrow, raising dust; a strike arrow flies a drone along its path.
3. At captured places, by how the place changed hands (new field `how` on each place, see below):
   - `fought`: tracers and muzzle flashes along the edge being taken for a few seconds; the regime position there burns
     out (fire, then smoke); a smoke column rises and thins over the next steps.
   - `withdrawal` (the other side pulled out) and `entered` (taken without fighting, e.g. Salamiyah «دون قتال»):
     the column drives in, no gunfire, no fire; the abandoned position's lights go out.
   - Unknown defaults to `entered`: fighting is drawn only where a source says there was fighting.
4. The control wash cross-fades to the step's snapshot; the gain edge glows.
5. The paper card shows the hour and label; the brass plate shows the date; sources on the card.

#### 5.3.1 The other forces (researched 2026-12-03)

The table tells the story of the liberating forces and the regime. Tracers, fire and burn-outs are drawn **only
between those two**. Other forces appear where the data has them, quietly:

| Steps | What happened (sources) | On the table |
|---|---|---|
| d4s8 Nubl, Zahraa, Deir Hafer; d10s4 Deir ez-Zor, Mayadin, Albukamal | The regime pulled out and the SDF took the positions over without a fight (sources already cited; Al Jazeera, 11 Dec 2024, on the regime's withdrawal from Deir ez-Zor) | `withdrawal`: an ochre column drives in, the regime position's lights go out, the ochre hatched wash spreads |
| d5s5 Tal Rifaat, Menagh airbase | The SNA's "Dawn of Freedom" took them on 1 Dec after clashes, then the SDF evacuated (Anadolu; Shafaq News citing SOHR; Enab Baladi) | an olive column drives in with no tracers: fighting between Syrian factions is not staged as spectacle on a memorial. The card keeps the text; the first board's label «بعد انسحاب قسد منهما» is flagged for the owner (sources say clashes came first) |
| Palmyra, Sukhnah, Qaryatayn (SFA) | Taken as the regime collapsed in the desert (sources already cited) | `entered`: a slate-blue column drives in |
| d12s4 Jabal al-Sheikh and the buffer zone | On 8 Dec Israeli troops entered the buffer zone and took the Syrian side of Mount Hermon (FDD Long War Journal, 8 Dec 2024; L'Orient–Le Jour). Air strikes were reported that afternoon and ran in the hundreds over the next days (Al Jazeera, 10 Dec) | no miniatures and no strikes: a dark-grey hatched patch appears on the buffer zone with its card, before the memorial. The strike campaign belongs to the days after the battle and is out of scope |

Step hold while playing: 6 s, new day 9 s, as the owner asked for the first board ("moving too fast, cant read").

**New content (pipeline):** `how` on each captured place (`fought` / `withdrawal` / `entered`), set by a research
pass over the ~120 captures using the sources already cited (the army narration describes most fights in days 1–6).
`events` on a step — `airstrike` (Russian/regime jets), `shelling` (regime artillery),
with target lon/lat and a source each. Only events with a source are drawn; the same sourcing rules as the first board apply (the army series where it
covers the step, otherwise the cited news, ISW and Wikipedia sources), and the owner reviews the list in the
preview like the first board's content. Drone strikes appear only where sourced (today: day 1 Nayrab airbase,
day 6 Zayn al-Abidin and Hama airbase; the research pass may add others). A first research pass lists them (the
known ones: 30 Nov – 2 Dec air strikes on Idlib city and Aleppo; shelling of Saraqib and the Idlib countryside).
The pipeline also exports, per step, the **front line** (boundary between liberated and regime areas) as polylines
for the tracers, and the places and arrows in lon/lat as well as board coordinates.

### 5.4 Look and palette

Military, not brand: the scene in olive drab, khaki, sand, gunmetal and dark wood; UI in parchment paper, brass and
stencil-like display type for numbers. Faction colours, chosen to read apart for colour-blind visitors and in
greyscale (checked with the dataviz palette validator): liberated — the revolution's green, muted to olive-green;
regime — oxide red; SDF — ochre yellow with a hatched pattern; SFA — slate blue; Israel — dark grey hatch. Arabic
type: a strong Arabic display face for headings and a readable text face (open licences, self-hosted).

### 5.5 Page and UI

- Full-screen scene; Arabic UI over it: brass plate (day, weekday, date, hour), paper card (step label, sources,
  disputed note), day timeline along the bottom, play / pause / previous / next, legend, a small "about the data" panel
  with credits and the «المجسّمات توضيحية» note.
- The visitor may orbit and zoom the table within limits; the next step brings the camera back.
- Keyboard: arrows for steps, space for play; address keeps `?day=&step=`.
- All days and steps also exist as text in the page (for screen readers, search and no-WebGL browsers).
- Optional sound, **off by default** with a visible toggle: low room tone, distant artillery and engine rumble,
  no music. (Builder's call to drop if it cheapens the piece.)

### 5.6 Motion and accessibility

- `prefers-reduced-motion`: no camera flights (cuts instead), no particles; columns appear at their destination;
  control washes change without the glow.
- Contrast of all UI text ≥ 4.5:1; controls named; focus visible.

### 5.7 Performance tiers

- **High** (desktop GPU): 2k terrain textures, soft shadows, ambient occlusion, depth of field, bloom, full particles.
- **Low** (phones, weak GPUs, detected at runtime and on frame-rate drop): 1k terrain, baked shadow, no post effects,
  a third of the particles, low-detail models.
- First screen (text card + loading table) within 10 s on slow 4G with 4× CPU throttle; total transfer ≤ 15 MB;
  60 fps target on desktop, ≥ 30 fps on a mid phone.
- No WebGL: the page shows the text of all days and a still image of the table.

### 5.8 Data, credits, licences

Reused: the first board's sources (army series, Wikipedia, ISW/CTP, Al Jazeera, Anadolu, Enab Baladi…; Reuters,
France 24, AP, New Arab and VOA removed by the owner). Map data: Wikipedia module (CC BY-SA 4.0), geoBoundaries
(ODbL / CC BY 3.0 IGO), Natural Earth (public domain), elevation (Copernicus / terrain tiles attribution). Credits are
printed on the page.

### 5.9 Video

Landscape 16:9 is the reference framing for cameras and card placement. A **presentation mode** (`?present=1`) hides
the controls and the timeline and plays the whole run on its own, for screen recording. A vertical 9:16 version is
not in scope (it needs its own camera rules).

## 6. Decided by the owner

Miniature diorama; web page, desktop first, phones supported; fighting shown fully (people allowed since 2026-12-03, see 6.1); may look like a
game, must not be one; military colours; real shapes; full freedom in layout. Option A (R3F), recommended for the
best result.

### 6.1 Owner decisions, 2026-12-03 (after the first full build)

"No people" was Claude's proposal, never the owner's; the owner lifted it: "add people and motorcycles". All of
these were accepted ("all of them are good"):

1. Accuracy first: research how each of the 72 unmarked captures fell (fought / withdrawal / entered, with sources
   and the source rules); add the SDF pocket at Tal Rifaat and Menagh for the diorama; no base pad may straddle
   the front.
2. Show the regime's collapse: regime columns pulling back along the roads on withdrawals, and abandoned tanks and
   guns left at bases that fell without a fight.
3. Light follows the plate's clock: dawn, day, dusk and night, with base lights glowing in the dark.
4. Readability: names clear of the models, a closer default wide view, palette (liberated less olive, SFA readable),
   Arabic publisher names on the cards, the share line on the phone plate.
5. Models: a jet that reads as a Su-24; people as painted miniature figures (riders on the dual-sport motorcycles,
   crews on technicals, fighters on foot with the columns); no bodies or casualties.
6. Real-world: lighter load on phones; hosting is the owner's call.
7. Better Arabic fonts (the owner rejected Reem Kufi / Noto Naskh / Saira Stencil).
8. The room around the table is a military operations room, not a frame in a void: walls, maps and boards,
   lamps, equipment, all cheap to draw (baked light, few draw calls, no real-time shadows from it), so it loads
   fast and runs on ordinary PCs and phones.
9. Columns never set off from regime ground and never drive across it as if it were safe: a column starts inside
   its own side's ground at the step's start and only enters enemy ground on its attack leg to the target.
10. Captured bases make way (owner, 2026-12-03: "hide the bases after they get captured … its more clean"; agreed
    in its middle form): on the step a base falls it plays in full (lights out, old flag down, new flag up, any
    abandoned equipment); from the next step on its pad, buildings and equipment fade away and only a small new flag
    stays on the spot, with a quiet name or none. The last day's whole-table view becomes a field of liberation flags.

## 7. Left to the builder

Exact palette values (validated); model detail and polygon budgets within the weight cap; particle technique;
camera paths; the Arabic type pair; whether sound ships; elevation source choice. Each is recorded as a decision
in the plan.

## 8. Delivery

`diorama/` builds to a static folder; a private preview link through the artifact server for the owner to react to;
then rounds of polish. No public hosting decided yet.
