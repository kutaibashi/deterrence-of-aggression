# Blender plates contract · ردع العدوان trailer

Source of truth for the film: `trailer/qa/motion-contract.md` (concept 8 «الخريطة الجامدة», beat map,
look). This file is the art-direction contract the Blender hero plates are built and judged against;
each shot's `shots/<shot>/contract.md` repeats it with the shot's own lines.

## Look
- A miniature war table shot like a wargame cinematic (Total War / Company of Heroes trailer feel):
  low camera at miniature height, shallow depth of field that reads as a miniature (tilt-shift),
  volumetric dust and smoke, warm fire light at night, cool dawn light.
- The board: a carved relief map of Syria on a wooden war table in a dark operations room lit by a
  lamp. The ground carries the live board's paint and control coats for the shot's day
  (regime red-brown, freed green, SDF hatched ochre, SFA blue; cream front line), so plates cut against
  the live-board captures.
- Painted miniatures: matte enamel, worn edges, dark wash in recesses (the diorama's builders).
- Dark warm room, one lamp; grey dust for the frozen years; brass is the one accent (the record).
- Colour key: night #0B0A08, ink #F3EBDC, brass #D9B45A, the board's control colours.

## Surfaces
| Surface | Treatment |
|---|---|
| Relief | painted plaster: the board's base paint + control coats (own-work textures from the board's data), scanned plaster grain as normal |
| Frame / table | scanned dark walnut veneer |
| Miniatures | uniform faction enamel x baked wear (vertex colour), coat 0.12 |
| Landmarks | painted stone (vertex colour) |
| Flags | the green-white-black three-star flag, cloth |
| Dust | grey, matte, patchy (noise as mask only) |

## Format
1920 x 1920 PNG sequences (owner 2026-12-05: Full HD at most, for YouTube and social), 30 fps, AgX Base Contrast, sRGB display. Subject inside the central
1080 px column AND the central 1080 px band (so 9:16, 16:9 and 1:1 all crop from one plate).

## Blender fields
- **credits_shown:** no (only CC0 scans and own-work textures are used)
- **figurative_policy:** miniatures only: painted miniature figures with no facial features, no
  realistic human faces, no gore, no bodies or casualties, no real persons; the three-star revolution
  flag allowed and wanted; mosques and the prison appear as landmark miniatures; no text or
  calligraphy in the render (Arabic is set in Remotion).
- **locked_axes:** none
