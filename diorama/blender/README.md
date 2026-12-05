# Miniatures (Blender → GLB)

Original painted miniatures for the diorama, built entirely from code. `build_models.py` is the
only source; there is no `.blend` file to keep in sync. People are painted-miniature figures (owner, 3 Dec
2026: "add people and motorcycles"): riders on the motorcycles, a gunner in each technical, fighters on foot
and defenders at the regime's gates. No bodies, blood or casualties.

## Rebuild

From `diorama/` (Blender 5.2.3 at `~/.local/bin/blender`, or set `BLENDER=/path/to/blender`):

```sh
npm run models            # = the three steps below
npm run models:blender    # blender -b … -P blender/build_models.py -- --out blender/build/raw
npm run models:optimize   # gltf-transform optimize → public/models/*.glb (meshopt, webp)
npm run models:check      # node scripts/check-models.mjs (the test: names, LODs, ≤ 3 MB)
```

The build is deterministic: the same script gives byte-identical GLBs (seeded per model, no
random-order bmesh operators). `blender/build/` is git-ignored; `public/models/` is committed.
One model only: `… -P blender/build_models.py -- --out blender/build/raw --only t55,t72`.

Look-check stills (Cycles + OptiX, paint tinted in the faction colour the model mostly carries):

```sh
~/.local/bin/blender -b --factory-startup --python-exit-code 2 -P blender/render_models.py -- \
  --in blender/build/raw --out shots/models [--only t55] [--angle 32] [--azimuth -40]
```

writes `shots/models/<name>.png` (LOD0, 768 px) and `<name>-lod1.png` (git-ignored).

## What is in each GLB

- Node tree: root `<name>` → `LOD0`, `LOD1` (both visible; the scene picks one). LOD1 has
  15–40 % of LOD0's triangles (vehicles about a fifth) (no bevels, fewer segments, small fittings dropped).
- Facing: the model's front is **+Z**, up is +Y, origin on the ground at its centre (`Object3D.lookAt`
  points +Z at the target). The drone and the jet have their origin at their centre (they fly).
- Materials (all single-sided, no textures):
  - `paint` — light neutral (0.8 linear), roughness 0.74, matte enamel. The scene tints it per
    faction: liberated `#568749`, regime `#a23313`, SDF `#c5960f`, SFA `#4c91c1`.
  - `metal` — dark gunmetal (tracks, tyres, guns, rockets, grilles).
  - `glass` — dark glossy (windows, sights, canopies).
  - `light` — warm emissive (headlights, searchlights, runway and gate lamps, jet exhaust glow).
    Set its emissive to black when a position is taken.
  - `ground` — only in `base`, `airbase` and `artillery` (earth berms, concrete, runway). Never tint it.
  - `cloth` — white matte; the figures' skin, head wraps, boots and rifle wood carry their colour in
    `COLOR_0`. Never tint it (in `motorcycle`, `technical`, `walker`, `guard`).
- Wear is baked into `COLOR_0` (per face corner, multiplied by the material colour by three.js):
  flat paint ≈ 0.55 linear, worn bevelled edges 1.0, a dark wash in recesses (ray-cast
  occlusion), sun-faded tops, dust on the lower parts of vehicles; ground parts carry their earth /
  concrete / asphalt colour in it. Because flat areas sit at ≈ 0.55, the faction colour shows at
  full strength only on the worn edges; brighten the tint (×1.2–1.4) if it reads too dark.

## Sizes (scene units)

| Model | What it is | L × W × H |
|---|---|---|
| motorcycle | dual-sport (enduro) bike: 21/18-inch knobby tyres, long forks, high front fender, narrow seat, high exhaust; its rider is part of the model (hands on the grips, rifle on his back); drawn at 1.5× the vehicle scale | 0.25 × 0.09 × 0.22 |
| technical | Hilux-class pickup, DShK-class HMG on a pedestal, gun shield, a gunner standing in the bed (1.25× scale) | 0.41 × 0.15 × 0.19 |
| rocket-pickup | same pickup, 12-tube 107 mm-class launcher | 0.41 × 0.15 × 0.14 |
| armoured-car | generic 4×4 armoured car / MRAP with roof MG (SDF, SFA) | 0.47 × 0.18 × 0.29 |
| bmp1 | BMP-1: ribbed shallow glacis, conical turret, 73 mm gun, Malyutka rail | 0.51 × 0.24 × 0.21 |
| t55 | T-55 (also T-62 and captured tanks): dome turret, gap after 1st wheel, rear drums | 0.73 × 0.27 × 0.25 |
| t72 | T-72: low wide turret with ERA, glacis ERA, 6 wheels, skirts, dozer blade | 0.78 × 0.28 × 0.24 |
| artillery | D-30-class 122 mm howitzer, firing position, crates, horseshoe berm | 0.61 × 0.56 × 0.16 |
| shaheen | small fixed-wing loitering drone, V-tail, pusher prop | 0.25 × 0.37 span × 0.07 |
| walker | fighter on foot, mid-stride, rifle across the chest (columns); heroic proportions, 1.5× scale like the bikes | 0.16 × 0.07 × 0.20 |
| guard | fighter standing on guard, rifle at the low ready (regime gates); same scale | 0.15 × 0.07 × 0.20 |
| jet | Su-24 "Fencer": wide blunt nose with a light radome, side-by-side canopy, slab intake trunks with rectangular mouths, wings swept to 64°, one tall fin, two nozzles, drop tanks and bombs, **no markings** | 0.97 × 0.49 span × 0.25 |
| base | fortified position: berm with gate, 3 bunkers, 2 towers, barracks, HQ, 3 revetments | 1.49 × 1.29 footprint, 0.42 high (mast) |
| airbase | runway 3.0 long with edge lights, taxiway, apron, 4 hardened shelters, tower, hangar, 3 parked jets | 3.30 × 1.30 footprint |

Vehicles share one scale (1 m = 0.075 units), so they read in proportion to each other; guns,
barrels and small fittings are thickened so they survive at miniature size. The motorcycle alone is
drawn at 1.5× that scale (1 m = 0.1125): at true scale it is a 10-pixel sliver from the board's camera. The jet uses
1 m = 0.04, the drone 1 m = 0.15; the set pieces are drawn in scene units.

## Editing

All parts go through the `Builder` primitives (`box`, `tbox`, `extrude`, `cyl`, `dome`, `vault`,
`loft`, `slab`, `wheel`, `track`); pass `lod=(0,)` for LOD0-only detail. Keep every model using all
four required materials (the optimiser prunes unused ones and `check-models.mjs` fails); the figures need
paint, metal and cloth. Figures are built from joint positions (`figure()`, `*_joints()`): metres, +Y
forward, feet on z = 0, 1.8 m tall with a big head and a thick rifle so a 6-pixel figure still reads.
Never name anything like a body or a casualty (the check rejects such words).

# The landmarks (Blender → GLB)

`build_landmarks.py` builds seven landmarks that stand in place of the brass pins (the page's `src/scene/landmarks.ts`
says where and when they light): the Citadel of Aleppo (`citadel`), the norias of Hama (`norias`), the new clock tower
of Homs (`clock`), the Umayyad Mosque (`umayyad`), the Omari Mosque of Daraa (`omari`) and Saydnaya prison
(`saydnaya`: the Y-shaped red building in its walled compound, the white L building, and the gate's two leaves
`gate_l` / `gate_r`, separate nodes hinged at their origins), and the clock tower in Idlib's central square
(`idlib`: four panelled piers joined by round arches, the clock stage, the round square with its basin and palms).
It imports `build_models.py`'s Builder, so the look,
the wear bake and the LOD rules are the same.

```sh
~/.local/bin/blender -b --factory-startup --python-exit-code 2 -P blender/build_landmarks.py -- \
  --out blender/build/raw [--only citadel,umayyad]
node scripts/optimize-models.mjs && node scripts/check-models.mjs     # each landmark at most 120 KB
~/.local/bin/blender -b --factory-startup --python-exit-code 2 -P blender/render_landmarks.py -- \
  --in blender/build/raw --out blender/renders/landmarks               # 3/4, board, top and LOD1 stills
```

- Scene units, origin at the ground centre, the front (gate, courtyard) at +Y, exported facing +Z (the viewer).
  Each stands on a low tapered plinth that reaches 0.16 below its origin, so it never floats on the relief.
- Materials: `stone` (white, matte; every colour is in COLOR_0, from limestone and basalt to the river and the lead
  domes; the page mutes it before the place is liberated) and `light` (warm emissive windows, lamps, clock faces;
  the page keeps it dark, then lights it). No textures.
- The Umayyad Mosque is turned half round from its true bearing so its courtyard and golden transept front face
  the board's viewer (who looks north); the minarets keep their places relative to the building.

# The detailed landmarks and T-55 (the trailer's models on the board)

The trailer must not show a better board than the one at the link, so the board swaps in the trailer's detailed
models as the camera comes close. `build_detailed_landmarks.py` builds five of them (citadel, norias, clock, umayyad,
saydnaya; Idlib's tower and the Omari mosque have no detailed builder) with the trailer's own builders
(`trailer/blender/lib/twdetail.py`, `twlib.py`), on this folder's Builder (same wear bake, materials `stone` and
`light`, colour in COLOR_0, no textures). Each is fitted per axis onto the simple model's LOD0 bounds (the citadel
shrinks about 0.82, the norias' wheels are cut to 0.755 of the trailer's radius to keep the height), metal and glass
fold into `stone` with a tint, Saydnaya's road is dropped and its razor wire thinned, and the gate leaves stay
separate `gate_l` / `gate_r` nodes. `build_detailed_t55.py` writes the trailer's T-55 (LOD0) with the board's own
LOD1.

```sh
~/.local/bin/blender -b --factory-startup --python-exit-code 2 -P blender/build_detailed_landmarks.py -- \
  --out blender/build/landmarks [--only citadel]
node scripts/optimize-landmarks.mjs          # meshopt, into public/landmarks/<name>.glb
~/.local/bin/blender -b --factory-startup --python-exit-code 2 -P blender/build_detailed_t55.py -- \
  --out blender/build/raw-detail
node scripts/optimize-models.mjs --src blender/build/raw-detail && node scripts/check-models.mjs   # models/t55-detail.glb
```

- Budget (`src/scene/landmarkAssets.test.ts`): each landmark at most 150 KB gzipped, 1 MB together; one LOD0 node,
  the two materials, COLOR_0, the same bounds as the simple model to 0.01, Saydnaya's gates where the simple model
  has them. Now about 54-208 KB on disk, 25-106 KB gzipped, 794 KB / 322 KB in all.
- At run time (`src/scene/landmarkDetail.ts`, `Landmarks.tsx`): the simple model is the first view and the
  fallback. The high tier fetches a landmark's detail when the step's camera framing is on it, or once a near view
  (camera within 45, the landmark in the frustum) or a close stop has held 1 s; the low tier (phones) only at a close
  stop that has held 1.5 s; Save-Data never. `?detail=off|toured|approach` overrides. The file loads with three's
  GLTFLoader and meshopt decoder in a lazy chunk (`detailGltf.ts`), its shaders compile off the frame
  (`compileAsync`), then the two crossfade over 600 ms with a screen-door dither (at once with reduced motion). A
  failed fetch keeps the simple model. The light, celebration, flag and gate logic paint both models.
- The T-55: the high tier draws `t55-detail.glb`, the low tier keeps `t55.glb` (`modelUrl` in `src/scene/fleet.ts`).

# The operations room (Blender → baked GLB)

`build_room.py` builds the room around the table (walls with a painted dado, map and status
boards, a clock, filing cabinets, a radio rack, a steel desk, sandbags at the window slit, chairs,
the table's underframe) and bakes its light with Cycles into two atlases, so the page draws it with
unlit materials and no lights: two meshes (`shell`: floor and walls; `props`: everything else) and
the two clock hands (`clock_hour`, `clock_minute`, turned to the plate's hour at runtime).

```sh
~/.local/bin/blender -b --factory-startup --python-exit-code 2 -P blender/build_room.py -- \
  --out blender/build/room [--samples 512]     # bake: shell.png, props.png (4096), room.glb
node scripts/build-room.mjs [--quality 72]       # → public/room/{shell,props}-{2048,1024}.webp, room.glb
~/.local/bin/blender -b --factory-startup --python-exit-code 2 -P blender/build_room.py -- \
  --out blender/build/room --preview             # look-dev stills from the page's cameras
```

- Authored in metres, floor at z = 0, table centred; the page draws it at scale 80 with the floor
  at y = -76.7, so the underframe meets the page's table exactly.
- The page's camera never looks up (polar 25–65°), so the ceiling and the pendant lamps sit
  above every camera position: they light the bake but are not exported. The real-time key and
  pool lights hang where the baked pendants are (`src/scene/Daylight.tsx`).
- Nothing taller than the table top stands near the table, so the room never hides the map.
- The bake is combined diffuse light only (direct, indirect, emission; no gloss), so nothing in it
  depends on where the camera stands. It is the lamp-lit room; the page tints it per hour.
- Texel weights per part (`texel` face attribute) give the floor and the lower walls more of the
  atlas than the upper walls and the wall behind the default camera.
- Textures: Poly Haven CC0 scans (granite_tile, grey_plaster, concrete_wall_001, metal_plate,
  rough_linen), downloaded into `blender/build/room/cache/` on the first run.
