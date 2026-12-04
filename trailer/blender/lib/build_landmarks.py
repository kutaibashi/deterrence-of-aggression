"""The city landmarks of the board, built from code (Blender 5.2.3, headless). They stand in place of the brass
pins at seven places, in the same painted-miniature family as build_models.py (its Builder, its baked wear):

    ~/.local/bin/blender -b --factory-startup --python-exit-code 2 \
        -P diorama/blender/build_landmarks.py -- --out diorama/blender/build/raw [--only citadel,norias]

- citadel   حلب: the Citadel of Aleppo: the oval mound with its paved glacis and dry moat, the crenellated ring wall
            with its square towers, the advanced gate tower, the bridge rising on its arches to the great gate block
            (machicolations, the throne hall's windows above), the Great Mosque's square minaret, the small mosque's
            dome, the barracks and the amphitheatre inside.
- norias    حماة: four norias of different sizes on the Orontes (double rims, spokes, paddle boxes), each against its
            stone tower, the aqueduct on pointed arches carrying the channel along the north bank, weirs, quays and
            poplars.
- clock     حمص: the new clock tower in its square: a tall square shaft of white stone with black basalt courses,
            panelled pilasters, a gallery under the clock stage, four clock faces, a lantern and a pyramid cap; the
            square's garden ring, lamps and trees.
- umayyad   دمشق: the Umayyad Mosque: the courtyard paved in marble, its two-storey arcades, the prayer hall with
            its three gables, the gabled transept front in gold mosaic, the Dome of the Eagle on its drum, the Treasury
            dome on its columns, the fountain dome and the Dome of the Clocks, and the three minarets of different
            forms (the Bride, square with its gallery and cone; Jesus, the tallest, with its needle spire; Qaitbay,
            octagonal, with two balconies).
- omari     درعا: the Omari Mosque in Hauran basalt: the courtyard and its arcades on columns, the arcaded prayer
            hall, the heavy square minaret with its paired windows and parapet.
- saydnaya  سجن صيدنايا: the prison, soberly: the three-winged Y-shaped red building in its walled compound
            (buttressed walls, wire along the top, raised watchtowers), the gatehouse and the gate (two leaves,
            `gate_l` and `gate_r`, which the page swings open on 8 Dec), and the smaller white L-shaped building.
- idlib     إدلب: the clock tower in the city's central square: four panelled piers joined by round arches (an open
            arched base), a dentilled cornice, the square clock stage with four faces, a low cap; the round square
            with its basin, palms and lamps. (Not Homs' tall closed shaft.)

Every GLB: root <name> with LOD0 and LOD1 (and, for saydnaya, the two gate leaves, hinged at their origins).
Materials: `stone` (white, matte: every colour, from limestone to basalt, river water and lead domes, is in
COLOR_0; never tinted, the page mutes it before the place is liberated) and `light` (warm emissive: windows,
lamps, the clock faces; the page keeps it dark, then lights it). Scene units, origin at the ground centre, the
front (gate, courtyard) at +Y, exported facing +Z (toward the board's viewer). Build +X is the viewer's left.
"""
import math
import os
import random
import sys
import zlib

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_models as bm  # noqa: E402  (its main() runs only as a script)
from build_models import Builder, mat4  # noqa: E402

if 'stone' not in bm.MATS:
    bm.MATS.append('stone')
    bm.MI['stone'] = bm.MATS.index('stone')

LIME = (0.86, 0.68, 0.45)        # Aleppo limestone
LIME_LT = (0.93, 0.80, 0.60)
LIME_DK = (0.70, 0.54, 0.36)
PALE = (0.93, 0.90, 0.82)        # marble paving, plaster
MARBLE = (0.96, 0.94, 0.88)
SOIL = (0.62, 0.46, 0.29)
SOIL_DK = (0.42, 0.32, 0.21)
TOWN = (0.52, 0.44, 0.33)         # the ground a landmark stands on
PAVING = (0.70, 0.64, 0.54)
DARK = (0.07, 0.06, 0.055)       # openings, painted shadow
SHADE = (0.22, 0.18, 0.14)        # recessed panels, arch shadow
WATER = (0.20, 0.36, 0.38)
WATER_LT = (0.55, 0.70, 0.68)    # ripples, the weirs' white water
WOOD = (0.36, 0.23, 0.12)
WOOD_DK = (0.24, 0.15, 0.08)
LEAD = (0.44, 0.47, 0.50)        # lead roofs and domes
GOLD = (0.80, 0.63, 0.25)        # the transept's mosaic front
MOSAIC_GREEN = (0.32, 0.46, 0.30)
GREEN = (0.36, 0.46, 0.25)
TREE = (0.24, 0.36, 0.17)
TREE_DK = (0.17, 0.27, 0.12)
BASALT = (0.34, 0.33, 0.31)
BASALT_LT = (0.48, 0.46, 0.43)
BASALT_DK = (0.22, 0.21, 0.20)
RED = (0.66, 0.30, 0.19)         # Saydnaya's red building
RED_DK = (0.48, 0.22, 0.15)
RED_ROOF = (0.52, 0.27, 0.19)
WHITE = (0.86, 0.85, 0.81)
CONCRETE = (0.62, 0.60, 0.56)
CONCRETE_DK = (0.46, 0.45, 0.42)
STEEL = (0.22, 0.22, 0.23)
ROSE = (0.88, 0.66, 0.52)        # Idlib's rose limestone
ROSE_LT = (0.94, 0.78, 0.64)
ROSE_DK = (0.72, 0.50, 0.38)


# ---------- shapes the vehicles never needed ----------

def frustum(b, rx0, ry0, rx1, ry1, z0, z1, loc=(0, 0, 0), seg=32, tint=None, bev=0.0, lod=(0, 1)):
    """Elliptic frustum (a mound, a plinth, a drum): base radii at z0, top radii at z1."""
    if not b._ok(lod):
        return
    t = bmesh.new()
    n = b.seg(seg)
    lo = [t.verts.new((rx0 * math.cos(2 * math.pi * i / n), ry0 * math.sin(2 * math.pi * i / n), z0)) for i in range(n)]
    hi = [t.verts.new((rx1 * math.cos(2 * math.pi * i / n), ry1 * math.sin(2 * math.pi * i / n), z1)) for i in range(n)]
    for i in range(n):
        j = (i + 1) % n
        t.faces.new((lo[i], lo[j], hi[j], hi[i]))
    t.faces.new(list(reversed(lo)))
    t.faces.new(hi)
    bmesh.ops.recalc_face_normals(t, faces=t.faces)
    b._commit(t, 'stone', mat4(loc), bev, tint)


def plinth(b, w, d, top=0.02, depth=0.16, tint=TOWN):
    """The ground the landmark stands on: a low tapered block, sunk into the relief so no edge floats."""
    b.tbox((w, d, top + depth), (0, 0, (top - depth) / 2), top=(1 - 0.06 / w, 1 - 0.06 / d), mat='stone', tint=tint,
           bev=0.01)


def disc_plinth(b, r, top=0.02, depth=0.16, tint=PAVING, seg=36):
    """A round plinth (a square or a roundabout), sunk into the relief like plinth()."""
    frustum(b, r, r, r - 0.03, r - 0.03, -depth, top, seg=seg, tint=tint, bev=0.008)


def arch_poly(w, h, n=6, pointed=False):
    """A round- (or pointed-) headed opening, (u, v) with v up from its sill."""
    r = w / 2
    pts = [(-r, 0.0), (r, 0.0)]
    if pointed:
        # two arcs of radius 0.8 w meeting at the apex
        R = 0.8 * w
        spring = h - math.sqrt(R * R - (R - r) ** 2)
        for i in range(n + 1):
            a = math.acos((R - r) / R) * (i / n)
            pts.append((r - R + R * math.cos(a), spring + R * math.sin(a)))
        for i in range(1, n + 1):
            a = math.acos((R - r) / R) * (1 - i / n)
            pts.append((-(r - R + R * math.cos(a)), spring + R * math.sin(a)))
        return pts
    for i in range(n + 1):
        a = math.pi * i / n
        pts.append((r * math.cos(a), h - r + r * math.sin(a)))
    return pts


def opening(b, w, h, at, face, tint=DARK, mat='stone', lod=(0, 1), n=6, pointed=False, d=0.006):
    """A painted-dark (or lit) round-headed opening on a wall face: `at` is its sill centre on the face, `face` one
    of '+y', '-y', '+x', '-x' (the way the face looks)."""
    poly = arch_poly(w, h, n if b.lod == 0 else 2, pointed)
    x, y, z = at
    s = 1 if face[0] == '+' else -1
    if face[1] == 'y':
        b.extrude([(u, z + v) for u, v in poly], d, axis='y', offset=y + s * d / 2, loc=(x, 0, 0), mat=mat,
                  tint=tint, lod=lod)
    else:
        b.extrude([(-u, z + v) for u, v in poly], d, axis='x', offset=x + s * d / 2, loc=(0, y, 0), mat=mat,
                  tint=tint, lod=lod)


def panel(b, w, h, at, face, tint=SHADE, d=0.004, lod=(0, 1), mat='stone'):
    """A flat painted rectangle on a wall face (a window, a recessed panel, a band): `at` its centre on the face."""
    x, y, z = at
    s = 1 if face[0] == '+' else -1
    if face[1] == 'y':
        b.box((w, d, h), (x, y + s * d / 2, z), mat=mat, tint=tint, lod=lod)
    else:
        b.box((d, w, h), (x + s * d / 2, y, z), mat=mat, tint=tint, lod=lod)


def faces4(cx, cy, hw, hd):
    """The four faces of a box centred on (cx, cy) with half-sizes hw, hd: (face, centre-on-face, along-axis)."""
    return [('+y', (cx, cy + hd), 'x', hw), ('-y', (cx, cy - hd), 'x', hw),
            ('+x', (cx + hw, cy), 'y', hd), ('-x', (cx - hw, cy), 'y', hd)]


def on_face(face_c, along, u, z):
    """A point u along a face (from its centre) at height z."""
    x, y = face_c
    return (x + u, y, z) if along == 'x' else (x, y + u, z)


def row(b, x0, x1, n, fn):
    """Calls fn(x) at n evenly spaced points from x0 to x1."""
    for i in range(n):
        fn(x0 + (x1 - x0) * (i + 0.5) / n)


def merlons(b, p0, p1, z, thick, tint, w=0.016, h=0.016, pitch=0.034):
    """Crenellations along the wall top from p0 to p1 (LOD0 only)."""
    if b.lod != 0:
        return
    ln = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    n = max(1, int(ln / pitch))
    ang = math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0]))
    for i in range(n):
        t = (i + 0.5) / n
        b.box((w, thick, h), (p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, z + h / 2), rot=(0, 0, ang),
              mat='stone', tint=tint)


def tree(b, x, y, z, r=0.035, h=0.07, tint=TREE, lod=(0,), poplar=False):
    """A painted tree: a short trunk and a round (or a tall, narrow poplar) crown."""
    if not b._ok(lod):
        return
    b.cyl(0.006, h * 0.4, (x, y, z + h * 0.2), seg=6, mat='stone', tint=WOOD_DK, lod=lod)
    if poplar:
        b.cyl(r * 0.6, h, (x, y, z + h * 0.3 + h / 2), seg=7, r2=0.002, mat='stone', tint=tint, lod=lod)
    else:
        b.dome(r, r, r * 1.2, (x, y, z + h * 0.35), seg=8, mat='stone', tint=tint, lod=lod)


def palm(b, x, y, z, h=0.12, lod=(0,)):
    """A date palm: a thin trunk and a crown of drooping fronds."""
    if not b._ok(lod):
        return
    b.cyl(0.006, h, (x, y, z + h / 2), seg=6, r2=0.004, mat='stone', tint=(0.40, 0.31, 0.20), lod=lod)
    for i in range(6):
        a = 2 * math.pi * i / 6 + 0.3
        b.box((0.045, 0.012, 0.004), (x + 0.02 * math.cos(a), y + 0.02 * math.sin(a), z + h - 0.006),
              rot=(0, 25, math.degrees(a)), mat='stone', tint=TREE, lod=lod)


def lamp_post(b, x, y, z, h=0.07, lod=(0,)):
    if not b._ok(lod):
        return
    b.cyl(0.003, h, (x, y, z + h / 2), seg=5, mat='stone', tint=STEEL, lod=lod)
    b.box((0.012, 0.012, 0.012), (x, y, z + h + 0.004), mat='light', lod=lod)


def ring_wall(b, rx, ry, z0, h, thick, n, tint, towers=0, tower=(0.06, 0.1), lamps=False, lod=(0, 1), crenel=True):
    """A wall round an ellipse in n straight runs, crenellated; `towers` square towers spread round it."""
    pts = [(rx * math.cos(2 * math.pi * i / n), ry * math.sin(2 * math.pi * i / n)) for i in range(n)]
    for i in range(n):
        (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % n]
        ln = math.hypot(x1 - x0, y1 - y0) + thick * 0.6
        ang = math.degrees(math.atan2(y1 - y0, x1 - x0))
        b.box((ln, thick, h), ((x0 + x1) / 2, (y0 + y1) / 2, z0 + h / 2), rot=(0, 0, ang), mat='stone', tint=tint,
              bev=0.003, lod=lod)
        if crenel:
            merlons(b, (x0, y0), (x1, y1), z0 + h, thick * 0.9, tint)
    for k in range(towers):
        a = 2 * math.pi * (k + 0.5) / towers
        x, y = rx * math.cos(a), ry * math.sin(a)
        ang = math.degrees(math.atan2(ry * math.cos(a), -rx * math.sin(a)))
        tw, th = tower
        b.box((tw, tw, th), (x, y, z0 + th / 2), rot=(0, 0, ang), mat='stone', tint=tint, bev=0.006, lod=lod)
        b.box((tw + 0.01, tw + 0.01, 0.01), (x, y, z0 + th - 0.012), rot=(0, 0, ang), mat='stone', tint=LIME_DK,
              lod=(0,))
        # arrow slits facing out
        ox, oy = math.cos(math.radians(ang - 90)), math.sin(math.radians(ang - 90))
        if b.lod == 0:
            b.box((0.008, 0.004, 0.028), (x + ox * (tw / 2 + 0.002), y + oy * (tw / 2 + 0.002), z0 + th * 0.62),
                  rot=(0, 0, ang), mat='stone', tint=DARK)
        if lamps:
            b.box((0.012, 0.012, 0.01), (x, y, z0 + th + 0.006), mat='light', lod=lod)


def gable(b, length, width, ridge, loc, axis='x', tint=LEAD, lod=(0, 1)):
    """A pitched roof: a triangular prism along `axis`, its eaves at loc."""
    poly = [(-width / 2, 0.0), (width / 2, 0.0), (0.0, ridge)]
    b.extrude(poly, length, axis=axis, loc=loc, mat='stone', tint=tint, bev=0.002, lod=lod)


# ---------- حلب: the Citadel ----------

def build_citadel(b):
    # the town round the moat, the dry moat sunk in, its counterscarp
    frustum(b, 0.84, 0.72, 0.82, 0.70, -0.16, 0.02, tint=TOWN, seg=40, bev=0.006)
    frustum(b, 0.78, 0.66, 0.76, 0.64, 0.0, 0.026, tint=SOIL_DK, seg=40)
    # the glacis: paved slope in courses, paler where the sun takes it
    frustum(b, 0.70, 0.58, 0.49, 0.39, 0.026, 0.26, tint=LIME, seg=40)
    if b.lod == 0:
        for k, z in enumerate((0.075, 0.13, 0.19)):
            f = (z - 0.026) / (0.26 - 0.026)
            rx, ry = 0.70 + (0.49 - 0.70) * f, 0.58 + (0.39 - 0.58) * f
            frustum(b, rx + 0.004, ry + 0.004, rx - 0.004, ry - 0.004, z - 0.004, z + 0.004, seg=40,
                    tint=LIME_DK if k % 2 == 0 else LIME_LT)
    frustum(b, 0.48, 0.38, 0.47, 0.37, 0.25, 0.27, tint=(0.66, 0.58, 0.42), seg=40)   # the plateau
    # the ring wall: crenellated, eleven towers
    ring_wall(b, 0.475, 0.375, 0.26, 0.075, 0.03, 28, LIME_LT, towers=11, tower=(0.075, 0.125), lamps=True)
    # the great gate block: its two flanking bastions, the machicolation over the door, the throne hall above
    gy = 0.38
    b.box((0.30, 0.20, 0.30), (0, gy, 0.35), mat='stone', tint=LIME_LT, bev=0.008)
    for s in (-1, 1):
        b.box((0.08, 0.22, 0.33), (s * 0.13, gy + 0.005, 0.365), mat='stone', tint=LIME, bev=0.008)
        merlons(b, (s * 0.13 - 0.035, gy + 0.115), (s * 0.13 + 0.035, gy + 0.115), 0.53, 0.012, LIME_LT)
    b.box((0.32, 0.215, 0.022), (0, gy, 0.511), mat='stone', tint=LIME_DK, bev=0.004)            # cornice
    merlons(b, (-0.09, gy + 0.105), (0.09, gy + 0.105), 0.522, 0.012, LIME_LT)
    b.box((0.10, 0.03, 0.03), (0, gy + 0.11, 0.33), mat='stone', tint=LIME, bev=0.003)          # machicolation
    if b.lod == 0:
        for x in (-0.03, 0, 0.03):
            b.box((0.006, 0.004, 0.016), (x, gy + 0.126, 0.322), mat='stone', tint=DARK)
    opening(b, 0.075, 0.13, (0, gy + 0.1, 0.205), '+y')                                          # the door
    for x in (-0.06, 0, 0.06):                                                                   # throne hall
        opening(b, 0.026, 0.05, (x, gy + 0.1, 0.42), '+y', mat='light', tint=None)
    for s in (-1, 1):
        opening(b, 0.016, 0.03, (s * 0.13, gy + 0.115, 0.43), '+y', lod=(0,))
    # the bridge on its arches, stepped, its parapets, rising from the advanced tower to the gate
    b.slab((0.84, 0.15), (0.48, 0.25), 0.075, 0.025, mat='stone', tint=LIME_LT, bev=0.004)
    for s in (-1, 1):
        b.slab((0.84, 0.172), (0.48, 0.272), 0.012, 0.024, x=s * 0.034, mat='stone', tint=LIME, lod=(0,))
    if b.lod == 0:
        for i in range(8):                                                                       # steps
            y = 0.84 - (0.84 - 0.48) * (i + 0.5) / 8
            z = 0.15 + 0.1 * (0.84 - y) / 0.36 + 0.014
            b.box((0.06, 0.006, 0.004), (0, y, z), mat='stone', tint=LIME_DK)
    piers = (0.53, 0.61, 0.69, 0.77)
    for y in piers:
        top = 0.15 + (0.25 - 0.15) * (0.84 - y) / (0.84 - 0.48)
        b.box((0.075, 0.03, top - 0.012), (0, y, (top - 0.012) / 2), mat='stone', tint=LIME, bev=0.004)
    for y0, y1 in zip(piers, piers[1:]):
        top = 0.15 + (0.25 - 0.15) * (0.84 - (y0 + y1) / 2) / (0.84 - 0.48)
        for s in (-1, 1):
            opening(b, (y1 - y0) - 0.03, top - 0.03, (s * 0.038, (y0 + y1) / 2, 0.0), '+x' if s > 0 else '-x',
                    tint=SHADE, lod=(0,))
    # the advanced tower beyond the moat, two stages, crenellated
    b.box((0.16, 0.13, 0.21), (0, 0.90, 0.105), mat='stone', tint=LIME_LT, bev=0.008)
    b.box((0.175, 0.145, 0.016), (0, 0.90, 0.205), mat='stone', tint=LIME_DK, bev=0.003)
    merlons(b, (-0.07, 0.968), (0.07, 0.968), 0.213, 0.012, LIME_LT)
    merlons(b, (-0.07, 0.832), (0.07, 0.832), 0.213, 0.012, LIME_LT)
    opening(b, 0.055, 0.09, (0, 0.965, 0.0), '+y')
    b.box((0.02, 0.006, 0.03), (0, 0.968, 0.14), mat='light')
    for s in (-1, 1):
        opening(b, 0.014, 0.032, (s * 0.08, 0.90, 0.13), '+x' if s > 0 else '-x', lod=(0,))
    # inside: the Great Mosque's square minaret in stages, the small mosque's dome, barracks, the amphitheatre
    mx, my = -0.12, -0.06
    b.box((0.056, 0.056, 0.27), (mx, my, 0.40), mat='stone', tint=LIME_LT, bev=0.004)
    b.box((0.07, 0.07, 0.014), (mx, my, 0.50), mat='stone', tint=LIME_DK, bev=0.003)
    b.box((0.042, 0.042, 0.05), (mx, my, 0.532), mat='stone', tint=LIME_LT, bev=0.003)
    b.box((0.052, 0.052, 0.01), (mx, my, 0.56), mat='stone', tint=LIME_DK)
    b.tbox((0.034, 0.034, 0.03), (mx, my, 0.58), top=(0.2, 0.2), mat='stone', tint=LIME)
    for face, c, along, hw in faces4(mx, my, 0.028, 0.028):
        opening(b, 0.012, 0.03, on_face(c, along, 0, 0.47), face, mat='light', tint=None, lod=(0,))
        opening(b, 0.012, 0.022, on_face(c, along, 0, 0.515), face, lod=(0,))
    b.box((0.12, 0.09, 0.055), (0.13, -0.13, 0.297), mat='stone', tint=LIME_LT, bev=0.004)     # Abraham's mosque
    b.cyl(0.042, 0.02, (0.13, -0.13, 0.334), seg=12, mat='stone', tint=LIME)
    b.dome(0.04, 0.04, 0.045, (0.13, -0.13, 0.344), seg=14, mat='stone', tint=LIME_LT)
    b.box((0.18, 0.07, 0.04), (-0.12, 0.16, 0.29), mat='stone', tint=LIME_LT, bev=0.004, lod=(0,))   # barracks
    gable(b, 0.18, 0.07, 0.02, (-0.12, 0.16, 0.31), tint=(0.62, 0.40, 0.28), lod=(0,))
    row(b, -0.2, -0.04, 5, lambda x: panel(b, 0.012, 0.016, (x, 0.195, 0.29), '+y', tint=DARK, lod=(0,)))
    b.box((0.08, 0.13, 0.03), (0.30, 0.04, 0.285), mat='stone', tint=LIME_LT, bev=0.004, lod=(0,))
    if b.lod == 0:                                                                                # amphitheatre
        for k in range(3):
            r = 0.07 + k * 0.022
            for i in range(7):
                a0 = math.pi * (0.15 + 0.7 * i / 7)
                b.box((0.02, 0.016, 0.008 + k * 0.007), (0.05 + r * math.cos(a0), 0.02 - r * math.sin(a0) * 0.8,
                                                         0.274 + (0.008 + k * 0.007) / 2),
                      rot=(0, 0, math.degrees(a0) + 90), mat='stone', tint=PALE)
    for x, y in ((-0.25, -0.12), (0.2, 0.14), (-0.3, 0.05)):
        tree(b, x, y, 0.27, r=0.025, h=0.05)


# ---------- حماة: the norias ----------

def noria(b, x, r, y=0.0, depth=0.05):
    """A noria in the XZ plane, its axle on Y: two rims (the wheel is a cage), many thin spokes on each side, the
    paddle boxes between the rims, the hub; its bottom dips into the river."""
    zc = r - 0.012
    n = 18 if b.lod == 0 else 10
    rims = (y - depth / 2, y + depth / 2) if b.lod == 0 else (y,)
    for yy in rims:
        for i in range(n):
            a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            p0 = (x + r * math.cos(a0), zc + r * math.sin(a0))
            p1 = (x + r * math.cos(a1), zc + r * math.sin(a1))
            ln = math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + 0.008
            ang = math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0]))
            b.box((ln, 0.012 if b.lod == 0 else depth + 0.012, 0.018), ((p0[0] + p1[0]) / 2, yy, (p0[1] + p1[1]) / 2),
                  rot=(0, -ang, 0), mat='stone', tint=WOOD)
    spokes = 8 if b.lod == 0 else 4      # each a beam across the whole wheel
    for yy in rims:
        for i in range(spokes):
            a = math.pi * i / spokes + 0.13
            b.box((2 * r - 0.01, 0.008 if b.lod == 0 else depth, 0.008), (x, yy, zc), rot=(0, -math.degrees(a), 0),
                  mat='stone', tint=WOOD_DK)
    if b.lod == 0:
        for i in range(0, n):
            a = 2 * math.pi * (i + 0.5) / n
            b.box((0.022, depth + 0.004, 0.012), (x + (r - 0.012) * math.cos(a), y, zc + (r - 0.012) * math.sin(a)),
                  rot=(0, -math.degrees(a) + 30, 0), mat='stone', tint=(0.30, 0.19, 0.10))
        b.cyl(r * 0.18, depth + 0.004, (x, y, zc), axis='y', seg=10, mat='stone', tint=WOOD_DK)
    b.cyl(0.016, depth + 0.07, (x, y, zc), axis='y', seg=10, mat='stone', tint=(0.28, 0.18, 0.09))
    return zc


def build_norias(b):
    W = 1.36
    zN, zS = -0.27, 0.39              # the footprint's back (north) and front (south) edges
    plinth(b, W + 0.04, zS - zN + 0.04, top=0.0, tint=SOIL_DK)
    b.push(mat4((0, (zN + zS) / 2, 0)))
    D = zS - zN
    # the Orontes: water across the board, ripples, two weirs slanting across it (white water below them)
    ry0, ry1 = -0.06, 0.18
    b.box((W, ry1 - ry0, 0.012), (0, (ry0 + ry1) / 2, 0.004), mat='stone', tint=WATER)
    if b.lod == 0:
        for k, (x, y) in enumerate(((-0.55, 0.0), (-0.2, 0.12), (0.2, 0.03), (0.5, 0.14), (-0.35, 0.08), (0.62, 0.0))):
            b.box((0.12 + 0.03 * (k % 3), 0.006, 0.002), (x, y, 0.011), mat='stone', tint=WATER_LT)
        for x0 in (-0.12, 0.44):
            b.box((0.006, ry1 - ry0, 0.014), (x0, (ry0 + ry1) / 2, 0.012), rot=(0, 0, 18), mat='stone',
                  tint=(0.70, 0.66, 0.58))
            b.box((0.03, ry1 - ry0 - 0.02, 0.003), (x0 + 0.025, (ry0 + ry1) / 2, 0.012), rot=(0, 0, 18),
                  mat='stone', tint=WATER_LT)
    # the quays: dressed-stone walls on both banks, the banks' paths and gardens
    bankN = D / 2 - (ry1 - (ry0 + ry1) / 2)
    for s, y0, y1 in ((-1, -D / 2, ry0), (1, ry1, D / 2)):
        b.box((W, y1 - y0, 0.04), (0, (y0 + y1) / 2, 0.02), mat='stone', tint=SOIL, bev=0.004)
        qy = y1 if s < 0 else y0
        b.box((W, 0.016, 0.042), (0, qy, 0.021), mat='stone', tint=LIME, bev=0.002)
        if b.lod == 0:
            for k in range(1, 3):
                b.box((W, 0.018, 0.003), (0, qy, 0.012 * k + 0.006), mat='stone', tint=LIME_DK)
    b.box((W, 0.03, 0.002), (0, D / 2 - 0.05, 0.041), mat='stone', tint=PAVING, lod=(0,))
    # the aqueduct along the north bank: piers, pointed arches, the channel on top, lamps
    ay = -0.115
    span, h = 1.26, 0.44
    b.box((span + 0.02, 0.06, 0.05), (0, ay, h - 0.025), mat='stone', tint=LIME, bev=0.004)
    b.box((span + 0.03, 0.068, 0.012), (0, ay, h + 0.006), mat='stone', tint=LIME_LT, bev=0.003)
    b.box((span, 0.03, 0.004), (0, ay, h + 0.013), mat='stone', tint=WATER, lod=(0,))
    arches = 9
    pitch = span / arches
    for i in range(arches + 1):
        x = -span / 2 + i * pitch
        b.box((0.04, 0.062, h - 0.05), (x, ay, 0.04 + (h - 0.09) / 2), mat='stone', tint=LIME, bev=0.004)
    for i in range(arches):
        x = -span / 2 + (i + 0.5) * pitch
        b.box((pitch - 0.04, 0.05, 0.06), (x, ay, h - 0.08), mat='stone', tint=LIME, lod=(0,))
        opening(b, pitch - 0.04, h - 0.1, (x, ay + 0.031, 0.04), '+y', tint=(0.16, 0.13, 0.10), pointed=True)
        if b.lod == 0:
            panel(b, 0.004, 0.006, (x, ay + 0.031, h - 0.03), '+y', tint=LIME_DK)
    for i in range(5):
        b.box((0.014, 0.014, 0.012), (-0.5 + i * 0.25, ay, h + 0.024), mat='light')
    # four norias of different sizes, each against its tower on the north bank, a pier on the river side
    # side by side along the river, a little gap between rims; the axle runs from the tower behind (on the
    # aqueduct) to a slim pier in the river in front
    wheels = ((-0.45, 0.22), (-0.08, 0.13), (0.24, 0.17), (0.55, 0.12))
    wy = 0.05
    for x, r in wheels:
        zc = noria(b, x, r, y=wy, depth=0.05)
        t0, t1 = ay + 0.031, wy - 0.03          # the tower fills the gap from the aqueduct to the wheel
        top = min(zc + r * 0.55, h)
        b.box((0.075, t1 - t0, top), (x, (t0 + t1) / 2, top / 2), mat='stone', tint=LIME_LT, bev=0.004)
        b.box((0.085, t1 - t0 + 0.008, 0.01), (x, (t0 + t1) / 2, top), mat='stone', tint=LIME_DK, lod=(0,))
        opening(b, 0.02, 0.04, (x, t1, top * 0.3), '+y', tint=DARK, lod=(0,))
        b.box((0.022, 0.026, zc), (x, wy + 0.05, zc / 2), mat='stone', tint=LIME, bev=0.003)
    # the mill house and the gardens on the south bank, poplars along it
    b.box((0.12, 0.07, 0.05), (0.58, D / 2 - 0.06, 0.065), mat='stone', tint=LIME_LT, bev=0.004)
    b.tbox((0.13, 0.08, 0.025), (0.58, D / 2 - 0.06, 0.1025), top=(0.6, 0.2), mat='stone', tint=(0.62, 0.40, 0.28))
    for x in (0.555, 0.605):
        b.box((0.016, 0.006, 0.022), (x, D / 2 - 0.023, 0.065), mat='light')
    for x in (-0.6, -0.45, -0.3, -0.12, 0.05, 0.22, 0.36):
        tree(b, x, D / 2 - 0.06, 0.04, r=0.02, h=0.08, poplar=True, tint=TREE if int(x * 20) % 2 else TREE_DK)
    for x in (-0.58, 0.58):
        tree(b, x, -D / 2 + 0.05, 0.04, r=0.03, h=0.05)
    b.pop()


# ---------- حمص: the new clock tower ----------

def build_clock(b):
    disc_plinth(b, 0.43, tint=PALE)                                                      # Clock Square
    frustum(b, 0.34, 0.34, 0.34, 0.34, 0.02, 0.03, tint=PAVING, seg=36)                 # its paving
    frustum(b, 0.30, 0.30, 0.30, 0.30, 0.02, 0.034, tint=GREEN, seg=32)                 # the garden ring
    frustum(b, 0.17, 0.17, 0.17, 0.17, 0.02, 0.038, tint=PALE, seg=24)
    if b.lod == 0:
        for i in range(8):                                                                # paths across the garden
            a = math.pi / 8 + i * math.pi / 4
            if i % 2 == 0:
                b.box((0.13, 0.03, 0.004), (0.235 * math.cos(a), 0.235 * math.sin(a), 0.036),
                      rot=(0, 0, math.degrees(a)), mat='stone', tint=PALE)
            else:
                tree(b, 0.25 * math.cos(a), 0.25 * math.sin(a), 0.034, r=0.03, h=0.06)
    # the stepped base, white with a basalt course
    b.box((0.25, 0.25, 0.03), (0, 0, 0.052), mat='stone', tint=BASALT, bev=0.006)
    b.box((0.21, 0.21, 0.05), (0, 0, 0.092), mat='stone', tint=LIME_LT, bev=0.006)
    b.box((0.17, 0.17, 0.03), (0, 0, 0.13), mat='stone', tint=PALE, bev=0.005)
    z0, z1 = 0.145, 0.80
    w = 0.13
    b.box((w, w, z1 - z0), (0, 0, (z0 + z1) / 2), mat='stone', tint=PALE, bev=0.004)
    for sx in (-1, 1):                                                                   # corner pilasters
        for sy in (-1, 1):
            b.box((0.03, 0.03, z1 - z0), (sx * 0.058, sy * 0.058, (z0 + z1) / 2), mat='stone', tint=LIME_LT,
                  bev=0.003, lod=(0,))
    for z in (0.32, 0.56):                                                               # basalt courses
        b.box((w + 0.016, w + 0.016, 0.016), (0, 0, z), mat='stone', tint=BASALT, bev=0.003)
    for face, c, along, hw in faces4(0, 0, w / 2, w / 2):                                # panels and slit windows
        for zc, hh in ((0.235, 0.15), (0.44, 0.2), (0.68, 0.2)):
            panel(b, 0.06, hh, on_face(c, along, 0, zc), face, tint=LIME, lod=(0,))
        for z in (0.40, 0.63):
            opening(b, 0.022, 0.08, on_face(c, along, 0, z), face, lod=(0,), d=0.008)
    # the gallery: a corbelled balcony with a balustrade under the clock stage
    b.box((0.18, 0.18, 0.02), (0, 0, 0.805), mat='stone', tint=LIME_LT, bev=0.004)
    if b.lod == 0:
        for face, c, along, hw in faces4(0, 0, 0.088, 0.088):
            for k in range(-3, 4):
                b.box((0.006, 0.006, 0.026), (*on_face(c, along, k * 0.024, 0)[:2], 0.828), mat='stone', tint=PALE)
        b.box((0.18, 0.18, 0.006), (0, 0, 0.843), mat='stone', tint=LIME_LT)
    # the clock stage: four faces
    b.box((0.15, 0.15, 0.15), (0, 0, 0.92), mat='stone', tint=PALE, bev=0.006)
    for face, c, along, hw in faces4(0, 0, 0.075, 0.075):
        axis = 'x' if along == 'y' else 'y'
        x, y = c
        s = 1 if face[0] == '+' else -1
        dx, dy = (s, 0) if axis == 'x' else (0, s)
        b.cyl(0.062, 0.01, (x + dx * 0.003, y + dy * 0.003, 0.92), axis=axis, seg=20, mat='stone', tint=BASALT)
        b.cyl(0.052, 0.008, (x + dx * 0.007, y + dy * 0.007, 0.92), axis=axis, seg=20, mat='light')
        if b.lod == 0:
            hx, hy = x + dx * 0.012, y + dy * 0.012
            if axis == 'y':
                b.box((0.005, 0.004, 0.04), (hx, hy, 0.935), mat='stone', tint=DARK)
                b.box((0.03, 0.004, 0.005), (hx + 0.012, hy, 0.92), mat='stone', tint=DARK)
            else:
                b.box((0.004, 0.005, 0.04), (hx, hy, 0.935), mat='stone', tint=DARK)
                b.box((0.004, 0.03, 0.005), (hx, hy + 0.012, 0.92), mat='stone', tint=DARK)
    b.box((0.175, 0.175, 0.02), (0, 0, 1.005), mat='stone', tint=BASALT, bev=0.004)          # cornice
    b.box((0.10, 0.10, 0.07), (0, 0, 1.05), mat='stone', tint=PALE, bev=0.004)               # lantern
    for face, c, along, hw in faces4(0, 0, 0.05, 0.05):
        opening(b, 0.036, 0.05, on_face(c, along, 0, 1.022), face, tint=DARK, lod=(0,))
    b.box((0.12, 0.12, 0.012), (0, 0, 1.091), mat='stone', tint=LIME_LT, bev=0.003)
    b.tbox((0.11, 0.11, 0.09), (0, 0, 1.142), top=(0.06, 0.06), mat='stone', tint=LEAD)    # pyramid cap
    b.cyl(0.005, 0.05, (0, 0, 1.21), seg=6, mat='stone', tint=STEEL)
    for a in range(4):                                                                     # square lamps
        ang = math.pi / 4 + a * math.pi / 2
        lamp_post(b, 0.37 * math.cos(ang), 0.37 * math.sin(ang), 0.02, lod=(0, 1))


# ---------- دمشق: the Umayyad Mosque ----------

def arcade_y(b, x0, x1, y, z0, h, n, face, tint, pier=0.012, upper=True, lod=(0, 1)):
    """A two-storey arcade along X on a face: piers, round arches painted dark, the smaller paired windows above."""
    pitch = (x1 - x0) / n
    for i in range(n):
        x = x0 + (i + 0.5) * pitch
        opening(b, pitch - pier, h * 0.62, (x, y, z0), face, tint=SHADE, lod=lod)
        if upper and b.lod == 0:
            for dx in (-pitch * 0.18, pitch * 0.18):
                opening(b, pitch * 0.22, h * 0.2, (x + dx, y, z0 + h * 0.7), face, tint=DARK)


def arcade_x(b, y0, y1, x, z0, h, n, face, tint, pier=0.012, upper=True, lod=(0, 1)):
    pitch = (y1 - y0) / n
    for i in range(n):
        y = y0 + (i + 0.5) * pitch
        opening(b, pitch - pier, h * 0.62, (x, y, z0), face, tint=SHADE, lod=lod)
        if upper and b.lod == 0:
            for dy in (-pitch * 0.18, pitch * 0.18):
                opening(b, pitch * 0.22, h * 0.2, (x, y + dy, z0 + h * 0.7), face, tint=DARK)


def build_umayyad(b):
    plinth(b, 1.56, 1.0, tint=TOWN)
    X, Y = 0.72, 0.46
    hall0, hall1 = -Y, -0.1                       # the prayer hall at the back, the courtyard toward the viewer
    # the courtyard: marble paving with darker bands
    b.box((2 * X - 0.12, Y - hall1 - 0.06, 0.012), (0, (hall1 + Y) / 2, 0.026), mat='stone', tint=MARBLE)
    if b.lod == 0:
        for k in range(1, 6):
            y = hall1 + (Y - hall1) * k / 6
            b.box((2 * X - 0.14, 0.006, 0.002), (0, y, 0.033), mat='stone', tint=PALE)
        b.box((0.006, Y - hall1 - 0.08, 0.002), (0, (hall1 + Y) / 2, 0.033), mat='stone', tint=PALE)
    # the arcades (riwaq) round the courtyard: two storeys, the front (north wall) and the two sides
    ah = 0.12
    b.box((2 * X, 0.07, ah), (0, Y - 0.035, 0.02 + ah / 2), mat='stone', tint=LIME_LT, bev=0.004)
    b.box((2 * X + 0.004, 0.074, 0.012), (0, Y - 0.035, 0.02 + ah + 0.004), mat='stone', tint=LEAD, lod=(0,))
    arcade_y(b, -X + 0.08, X - 0.08, Y - 0.07, 0.022, ah, 14, '-y', LIME_LT)
    for s in (-1, 1):
        b.box((0.07, Y - hall1, ah), (s * (X - 0.035), (Y + hall1) / 2, 0.02 + ah / 2), mat='stone', tint=LIME_LT,
              bev=0.004)
        b.box((0.074, Y - hall1, 0.012), (s * (X - 0.035), (Y + hall1) / 2, 0.02 + ah + 0.004), mat='stone',
              tint=LEAD, lod=(0,))
        arcade_x(b, hall1 + 0.01, Y - 0.08, s * (X - 0.07), 0.022, ah, 6, '-x' if s > 0 else '+x', LIME_LT)
    # the outer face toward the viewer: blind arches and the north gate (Bab al-Faradis side)
    row(b, -X + 0.06, X - 0.06, 12, lambda x: opening(b, 0.06, 0.07, (x, Y, 0.03), '+y', tint=SHADE, lod=(0,)))
    opening(b, 0.07, 0.1, (0.0, Y, 0.022), '+y', tint=DARK)
    # the prayer hall: walls, three parallel gables, the arcaded courtyard front
    hh = 0.15
    b.box((2 * X, hall1 - hall0, hh), (0, (hall0 + hall1) / 2, 0.02 + hh / 2), mat='stone', tint=LIME, bev=0.005)
    d = (hall1 - hall0) / 3
    if b.lod == 0:
        for k in range(3):
            gable(b, 2 * X - 0.02, d, 0.05, (0, hall0 + d * (k + 0.5), 0.02 + hh))
    else:
        gable(b, 2 * X - 0.02, hall1 - hall0, 0.09, (0, (hall0 + hall1) / 2, 0.02 + hh))
    for s in (-1, 1):
        row(b, 0.15, X - 0.08, 7, lambda x, s=s: opening(b, 0.04, 0.085, (s * x, hall1, 0.025), '+y', tint=SHADE))
        row(b, 0.15, X - 0.08, 7, lambda x, s=s: opening(b, 0.016, 0.03, (s * x, hall1, 0.125), '+y', lod=(0,)))
    # the transept: higher walls and a gable along the axis, its courtyard front in gold mosaic
    tw, th = 0.22, 0.21
    b.box((tw, hall1 - hall0 + 0.02, th), (0, (hall0 + hall1) / 2 + 0.01, 0.02 + th / 2), mat='stone', tint=LIME,
          bev=0.005)
    gable(b, hall1 - hall0 + 0.02, tw + 0.02, 0.075, (0, (hall0 + hall1) / 2 + 0.01, 0.02 + th), axis='y')
    b.extrude([(-tw / 2, 0.02), (tw / 2, 0.02), (tw / 2, 0.02 + th), (0, 0.02 + th + 0.075), (-tw / 2, 0.02 + th)],
              0.008, axis='y', offset=hall1 + 0.024, mat='stone', tint=GOLD)
    if b.lod == 0:                                              # the mosaic's green trees and its frame
        for x in (-0.07, -0.035, 0.035, 0.07):
            b.box((0.014, 0.004, 0.04), (x, hall1 + 0.03, 0.17), mat='stone', tint=MOSAIC_GREEN)
        b.box((tw, 0.004, 0.006), (0, hall1 + 0.03, 0.2), mat='stone', tint=LIME_DK)
    opening(b, 0.07, 0.13, (0, hall1 + 0.028, 0.02), '+y')
    for x in (-0.07, 0.07):
        opening(b, 0.04, 0.1, (x, hall1 + 0.028, 0.02), '+y')
    for x in (-0.045, 0, 0.045):
        opening(b, 0.022, 0.04, (x, hall1 + 0.028, 0.205), '+y', mat='light', tint=None)
    # the Dome of the Eagle on its octagonal drum over the crossing
    cy = (hall0 + hall1) / 2 + 0.03
    b.cyl(0.088, 0.085, (0, cy, 0.30), seg=8, mat='stone', tint=LIME_LT, bev=0.003)
    b.cyl(0.094, 0.01, (0, cy, 0.347), seg=8, mat='stone', tint=LIME_DK)
    for i in range(8):
        a = 2 * math.pi * (i + 0.5) / 8
        b.box((0.022, 0.006, 0.035), (0.084 * math.cos(a), cy + 0.084 * math.sin(a), 0.30),
              rot=(0, 0, math.degrees(a) + 90), mat='light')
    b.dome(0.092, 0.092, 0.125, (0, cy, 0.352), seg=24, mat='stone', tint=LEAD)
    b.cyl(0.005, 0.05, (0, cy, 0.497), seg=6, mat='stone', tint=GOLD)
    b.dome(0.008, 0.008, 0.012, (0, cy, 0.52), seg=8, mat='stone', tint=GOLD, lod=(0,))
    # in the courtyard (turned half round: the Treasury dome toward the viewer's right, the Dome of the Clocks left)
    tx, ty = -0.40, 0.17
    if b.lod == 0:
        for i in range(8):
            a = 2 * math.pi * i / 8
            b.cyl(0.005, 0.06, (tx + 0.034 * math.cos(a), ty + 0.034 * math.sin(a), 0.062), seg=6, mat='stone',
                  tint=MARBLE)
    else:
        b.cyl(0.02, 0.06, (tx, ty, 0.062), seg=6, mat='stone', tint=PALE)
    b.cyl(0.046, 0.05, (tx, ty, 0.117), seg=8, mat='stone', tint=GOLD)
    if b.lod == 0:
        for i in range(8):
            a = 2 * math.pi * (i + 0.5) / 8
            b.box((0.016, 0.004, 0.026), (tx + 0.043 * math.cos(a), ty + 0.043 * math.sin(a), 0.117),
                  rot=(0, 0, math.degrees(a) + 90), mat='stone', tint=MOSAIC_GREEN)
    b.dome(0.042, 0.042, 0.035, (tx, ty, 0.142), seg=12, mat='stone', tint=LEAD)
    fx, fy = 0.0, 0.17                                                            # the fountain dome
    if b.lod == 0:
        for i in range(8):
            a = 2 * math.pi * i / 8
            b.cyl(0.004, 0.04, (fx + 0.028 * math.cos(a), fy + 0.028 * math.sin(a), 0.052), seg=5, mat='stone',
                  tint=MARBLE)
    b.cyl(0.036, 0.012, (fx, fy, 0.075), seg=8, mat='stone', tint=PALE)
    b.dome(0.032, 0.032, 0.025, (fx, fy, 0.081), seg=10, mat='stone', tint=LEAD)
    cx2 = 0.40                                                                     # the Dome of the Clocks
    b.cyl(0.03, 0.05, (cx2, 0.17, 0.057), seg=8, mat='stone', tint=LIME_LT)
    b.dome(0.03, 0.03, 0.03, (cx2, 0.17, 0.082), seg=10, mat='stone', tint=LEAD)
    # the Bride: square, Ayyubid stages, on the courtyard wall (the viewer's side), a gallery and a cone
    bx, by = 0.0, Y - 0.035
    b.box((0.075, 0.075, 0.30), (bx, by, 0.17), mat='stone', tint=LIME_LT, bev=0.004)
    for z in (0.15, 0.24):
        b.box((0.08, 0.08, 0.008), (bx, by, z), mat='stone', tint=LIME_DK, lod=(0,))
    for face, c, along, hw in faces4(bx, by, 0.0375, 0.0375):
        opening(b, 0.016, 0.04, on_face(c, along, 0, 0.26), face, tint=DARK, lod=(0,))
    b.box((0.095, 0.095, 0.016), (bx, by, 0.327), mat='stone', tint=LIME, bev=0.003)
    b.cyl(0.027, 0.09, (bx, by, 0.38), seg=8, mat='stone', tint=LIME_LT)
    b.cyl(0.04, 0.012, (bx, by, 0.431), seg=8, mat='stone', tint=LIME)
    b.cyl(0.024, 0.03, (bx, by, 0.452), seg=8, mat='stone', tint=LIME_LT)
    b.cyl(0.028, 0.06, (bx, by, 0.497), seg=12, r2=0.0, mat='stone', tint=LEAD)
    b.box((0.016, 0.004, 0.03), (bx, by + 0.039, 0.30), mat='light')
    # Jesus: the tallest, square in stages, a needle spire (turned half round: at the viewer's back left)
    jx, jy = X - 0.06, hall0 + 0.06
    b.box((0.09, 0.09, 0.36), (jx, jy, 0.2), mat='stone', tint=LIME_LT, bev=0.004)
    for z in (0.16, 0.27):
        b.box((0.094, 0.094, 0.008), (jx, jy, z), mat='stone', tint=LIME_DK, lod=(0,))
    for face, c, along, hw in faces4(jx, jy, 0.045, 0.045):
        for dz in (0.31, 0.215):
            for du in (-0.015, 0.015):
                opening(b, 0.012, 0.035, on_face(c, along, du, dz), face, tint=DARK, lod=(0,))
    b.box((0.112, 0.112, 0.016), (jx, jy, 0.388), mat='stone', tint=LIME, bev=0.003)
    b.cyl(0.036, 0.1, (jx, jy, 0.446), seg=8, mat='stone', tint=LIME_LT)
    b.cyl(0.046, 0.012, (jx, jy, 0.5), seg=8, mat='stone', tint=LIME)
    b.cyl(0.032, 0.19, (jx, jy, 0.6), seg=8, r2=0.002, mat='stone', tint=LEAD)
    b.box((0.016, 0.004, 0.03), (jx, jy + 0.047, 0.33), mat='light')
    b.box((0.004, 0.016, 0.03), (jx - 0.047, jy, 0.33), mat='light')
    # Qaitbay: octagonal, Mamluk, banded, two balconies and a bulb (at the viewer's back right)
    qx, qy = -(X - 0.06), hall0 + 0.06
    b.cyl(0.046, 0.30, (qx, qy, 0.17), seg=8, mat='stone', tint=LIME_LT)
    if b.lod == 0:
        for z in (0.08, 0.12, 0.2, 0.24):
            b.cyl(0.048, 0.008, (qx, qy, z), seg=8, mat='stone', tint=BASALT)
    b.cyl(0.06, 0.016, (qx, qy, 0.328), seg=8, mat='stone', tint=LIME)
    if b.lod == 0:
        for i in range(8):
            a = 2 * math.pi * (i + 0.5) / 8
            b.box((0.004, 0.02, 0.014), (qx + 0.058 * math.cos(a), qy + 0.058 * math.sin(a), 0.343),
                  rot=(0, 0, math.degrees(a)), mat='stone', tint=LIME)
    b.cyl(0.036, 0.11, (qx, qy, 0.39), seg=8, mat='stone', tint=LIME_LT)
    b.cyl(0.05, 0.014, (qx, qy, 0.452), seg=8, mat='stone', tint=LIME)
    b.cyl(0.025, 0.04, (qx, qy, 0.479), seg=8, mat='stone', tint=LIME_LT)
    b.dome(0.031, 0.031, 0.055, (qx, qy, 0.499), seg=12, mat='stone', tint=LEAD)
    b.cyl(0.004, 0.03, (qx, qy, 0.565), seg=6, mat='stone', tint=GOLD)
    for i in range(3):
        a = math.pi / 2 + (i - 1) * 0.8
        b.box((0.014, 0.004, 0.03), (qx + 0.045 * math.cos(a), qy + 0.045 * math.sin(a), 0.27),
              rot=(0, 0, math.degrees(a) - 90), mat='light')
    for x in (-0.5, -0.2, 0.2, 0.5):                                               # courtyard lamps
        b.box((0.012, 0.012, 0.03), (x, 0.32, 0.047), mat='light', lod=(0,))


# ---------- درعا: the Omari Mosque ----------

def build_omari(b):
    plinth(b, 0.92, 0.82, tint=TOWN)
    X, Y = 0.4, 0.34
    hall1 = -0.06
    b.box((2 * X - 0.06, Y - hall1, 0.01), (0, (Y + hall1) / 2, 0.025), mat='stone', tint=BASALT_LT)
    if b.lod == 0:                                                     # courtyard flagstones in a grid
        for k in range(1, 5):
            b.box((2 * X - 0.08, 0.004, 0.002), (0, hall1 + (Y - hall1) * k / 5, 0.031), mat='stone', tint=BASALT)
        for k in range(1, 6):
            b.box((0.004, Y - hall1 - 0.02, 0.002), (-X + 0.03 + (2 * X - 0.06) * k / 6, (Y + hall1) / 2, 0.031),
                  mat='stone', tint=BASALT)
    b.cyl(0.04, 0.02, (0.06, 0.14, 0.04), seg=8, mat='stone', tint=BASALT_DK)        # the ablution basin
    b.cyl(0.03, 0.006, (0.06, 0.14, 0.05), seg=8, mat='stone', tint=WATER, lod=(0,))
    wh = 0.08
    b.box((2 * X, 0.045, wh), (0, Y - 0.0225, 0.02 + wh / 2), mat='stone', tint=BASALT, bev=0.004)
    opening(b, 0.06, 0.065, (-0.12, Y, 0.02), '+y', tint=DARK)                         # the gate
    if b.lod == 0:
        for k in range(1, 3):                                                          # courses of the wall
            b.box((2 * X + 0.002, 0.047, 0.003), (0, Y - 0.0225, 0.02 + wh * k / 3), mat='stone', tint=BASALT_DK)
    for s in (-1, 1):
        b.box((0.045, Y - hall1, wh), (s * (X - 0.0225), (Y + hall1) / 2, 0.02 + wh / 2), mat='stone', tint=BASALT,
              bev=0.004)
    # the riwaq along the west and east walls: a lean-to roof on columns and arches
    for s in (-1, 1):
        rx = s * (X - 0.1)
        b.box((0.11, Y - hall1 - 0.05, 0.016), (rx, (Y + hall1) / 2 - 0.02, 0.108), mat='stone', tint=BASALT_LT,
              bev=0.003)
        n = 5
        y0, y1 = hall1 + 0.02, Y - 0.07
        for i in range(n + 1):
            y = y0 + (y1 - y0) * i / n
            b.cyl(0.008, 0.08, (rx - s * 0.045, y, 0.06), seg=6, mat='stone', tint=BASALT_LT)
        for i in range(n):
            y = y0 + (y1 - y0) * (i + 0.5) / n
            b.box((0.012, (y1 - y0) / n, 0.016), (rx - s * 0.045, y, 0.093), mat='stone', tint=BASALT, lod=(0,))
        row(b, y0, y1, n, lambda y, rx=rx, s=s: opening(b, 0.05, 0.065, (rx + s * 0.045, y, 0.025),
                                                       '-x' if s > 0 else '+x', tint=SHADE, lod=(0,)))
    # the prayer hall: flat roof with a parapet, arcaded courtyard front, lit windows, a small dome over the mihrab
    hh = 0.13
    b.box((2 * X, hall1 + Y, hh), (0, (hall1 - Y) / 2, 0.02 + hh / 2), mat='stone', tint=BASALT, bev=0.005)
    b.box((2 * X + 0.01, hall1 + Y + 0.01, 0.012), (0, (hall1 - Y) / 2, 0.02 + hh + 0.006), mat='stone',
          tint=BASALT_LT, bev=0.003)
    if b.lod == 0:
        b.box((2 * X, 0.01, 0.018), (0, hall1 - 0.005, 0.02 + hh + 0.02), mat='stone', tint=BASALT)
    row(b, -X + 0.06, X - 0.06, 6, lambda x: opening(b, 0.075, 0.09, (x, hall1, 0.025), '+y', tint=SHADE))
    row(b, -X + 0.06, X - 0.06, 6, lambda x: opening(b, 0.02, 0.03, (x, hall1, 0.125), '+y', mat='light', tint=None))
    b.cyl(0.05, 0.03, (0.0, -0.24, 0.175), seg=12, mat='stone', tint=BASALT_LT)
    b.dome(0.05, 0.05, 0.05, (0.0, -0.24, 0.19), seg=14, mat='stone', tint=BASALT_LT)
    # the square minaret at the courtyard's corner: tall and heavy, its stages marked, paired windows, parapet
    mx, my = X - 0.08, Y - 0.08
    b.box((0.13, 0.13, 0.44), (mx, my, 0.24), mat='stone', tint=BASALT, bev=0.005)
    if b.lod == 0:
        for z in (0.1, 0.16, 0.22, 0.28):                                              # its courses
            b.box((0.132, 0.132, 0.003), (mx, my, z), mat='stone', tint=BASALT_DK)
    b.box((0.145, 0.145, 0.016), (mx, my, 0.33), mat='stone', tint=BASALT_LT, bev=0.003)
    b.box((0.145, 0.145, 0.016), (mx, my, 0.46), mat='stone', tint=BASALT_LT, bev=0.003)
    for face, c, along, hw in faces4(mx, my, 0.065, 0.065):
        for k in (-1, 1):
            opening(b, 0.026, 0.07, on_face(c, along, k * 0.025, 0.36), face, mat='light', tint=None)
        opening(b, 0.016, 0.04, on_face(c, along, 0, 0.16), face, lod=(0,))
        opening(b, 0.016, 0.04, on_face(c, along, 0, 0.25), face, lod=(0,))
    for sx in (-1, 1):                                                                 # parapet with merlons
        b.box((0.14, 0.014, 0.025), (mx, my + sx * 0.063, 0.48), mat='stone', tint=BASALT)
        b.box((0.014, 0.14, 0.025), (mx + sx * 0.063, my, 0.48), mat='stone', tint=BASALT)
        merlons(b, (mx - 0.06, my + sx * 0.063), (mx + 0.06, my + sx * 0.063), 0.492, 0.014, BASALT, w=0.014,
                h=0.014, pitch=0.03)
    b.box((0.05, 0.05, 0.04), (mx, my, 0.49), mat='stone', tint=BASALT_LT, lod=(0,))
    for x, y in ((-0.18, 0.2), (0.18, 0.04)):
        tree(b, x, y, 0.03, r=0.035, h=0.07)


# ---------- سجن صيدنايا ----------

def wing(b, ang, length, width, height, tint, z0=0.02):
    """One wing of the Y: a long block from the hub out along `ang` (radians, 0 = +X), windows in rows, roof vents."""
    c, s = math.cos(ang), math.sin(ang)
    deg = math.degrees(ang)
    cx, cy = c * (length / 2 + 0.03), s * (length / 2 + 0.03)
    b.box((length, width, height), (cx, cy, z0 + height / 2), rot=(0, 0, deg), mat='stone', tint=tint, bev=0.004)
    b.box((length + 0.01, width + 0.01, 0.01), (cx, cy, z0 + height + 0.005), rot=(0, 0, deg), mat='stone',
          tint=RED_ROOF, bev=0.002)
    b.box((length - 0.02, width - 0.03, 0.004), (cx, cy, z0 + height + 0.011), rot=(0, 0, deg), mat='stone',
          tint=CONCRETE_DK, lod=(0,))
    # the end of the wing: a darker stair tower
    ex, ey = c * (length + 0.03), s * (length + 0.03)
    b.box((0.05, width + 0.02, height + 0.02), (ex, ey, z0 + (height + 0.02) / 2), rot=(0, 0, deg), mat='stone',
          tint=RED_DK, bev=0.003)
    if b.lod == 0:
        for k in range(3):                                                           # roof vents
            u = 0.03 + length * (0.25 + 0.25 * k)
            b.box((0.024, 0.024, 0.016), (c * u, s * u, z0 + height + 0.018), rot=(0, 0, deg), mat='stone',
                  tint=CONCRETE)
    # three floors of narrow windows along both long sides, a few lit, softly; pilasters between bays
    floors = (0.03, 0.062, 0.094) if b.lod == 0 else (0.062,)
    for side in (-1, 1):
        off = side * (width / 2 + 0.002)
        for j, f in enumerate(floors):
            nwin = 9 if b.lod == 0 else 4
            for k in range(nwin):
                u = 0.03 + length * (k + 0.5) / nwin
                lit = (k + j) % 4 == 1
                b.box((0.014, 0.005, 0.014), (c * u - s * off, s * u + c * off, z0 + f), rot=(0, 0, deg),
                      mat='light' if lit else 'stone', tint=None if lit else (0.12, 0.07, 0.05))
        if b.lod == 0:
            for k in range(1, 5):
                u = 0.03 + length * k / 5
                b.box((0.008, 0.006, height), (c * u - s * off, s * u + c * off, z0 + height / 2), rot=(0, 0, deg),
                      mat='stone', tint=RED_DK)


def watchtower(b, x, y, h=0.17):
    """A raised guard post: four legs, a cabin with dark slit windows, a flat roof, a lamp."""
    for dx in (-0.016, 0.016):
        for dy in (-0.016, 0.016):
            b.box((0.007, 0.007, h - 0.04), (x + dx, y + dy, (h - 0.04) / 2 + 0.02), mat='stone', tint=CONCRETE_DK,
                  lod=(0,))
    if b.lod == 1:
        b.box((0.03, 0.03, h - 0.04), (x, y, (h - 0.04) / 2 + 0.02), mat='stone', tint=CONCRETE_DK)
    b.box((0.056, 0.056, 0.04), (x, y, h), mat='stone', tint=CONCRETE, bev=0.003)
    b.box((0.058, 0.058, 0.01), (x, y, h - 0.003), mat='stone', tint=DARK, lod=(0,))
    b.box((0.07, 0.07, 0.008), (x, y, h + 0.024), mat='stone', tint=STEEL)
    b.box((0.012, 0.012, 0.01), (x, y, h + 0.033), mat='light')


def build_saydnaya(b):
    plinth(b, 1.46, 1.34, tint=TOWN)
    X, Y = 0.68, 0.62
    b.box((2 * X - 0.04, 2 * Y - 0.04, 0.008), (0, 0, 0.024), mat='stone', tint=(0.55, 0.47, 0.36))
    b.box((0.06, Y - 0.1, 0.003), (-0.08, Y / 2 + 0.05, 0.03), mat='stone', tint=CONCRETE_DK)   # the road in
    # the compound wall: buttressed panels, wire along the top, its gate opening (the leaves are separate)
    wh, wt = 0.065, 0.022
    gap = 0.12
    runs = [((-X, -Y), (X, -Y)), ((-X, -Y), (-X, Y)), ((X, -Y), (X, Y)),
            ((-X, Y), (-gap / 2, Y)), ((gap / 2, Y), (X, Y))]
    for (x0, y0), (x1, y1) in runs:
        ln = math.hypot(x1 - x0, y1 - y0)
        ang = math.degrees(math.atan2(y1 - y0, x1 - x0))
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        b.box((ln + wt, wt, wh), (mx, my, 0.02 + wh / 2), rot=(0, 0, ang), mat='stone', tint=CONCRETE, bev=0.003)
        if b.lod == 0:
            n = max(1, int(ln / 0.09))
            for i in range(n + 1):
                t = i / n
                px, py = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
                b.box((0.012, wt + 0.012, wh), (px, py, 0.02 + wh / 2), rot=(0, 0, ang), mat='stone',
                      tint=CONCRETE_DK)
            b.box((ln, 0.006, 0.012), (mx, my, 0.02 + wh + 0.008), rot=(0, 0, ang), mat='stone', tint=STEEL)
    for s in (-1, 1):
        b.box((0.045, 0.045, 0.11), (s * (gap / 2 + 0.022), Y, 0.075), mat='stone', tint=CONCRETE, bev=0.004)
    b.box((gap + 0.09, 0.04, 0.02), (0, Y, 0.14), mat='stone', tint=CONCRETE_DK, bev=0.003)    # the gate's lintel
    for sx in (-1, 1):
        for sy in (-1, 1):
            watchtower(b, sx * X, sy * Y)
    watchtower(b, -X, 0.0, h=0.15)
    watchtower(b, X, 0.0, h=0.15)
    # the gatehouse inside the gate, a barrier
    b.box((0.2, 0.08, 0.055), (0.2, Y - 0.1, 0.0475), mat='stone', tint=WHITE, bev=0.004)
    b.box((0.21, 0.09, 0.008), (0.2, Y - 0.1, 0.078), mat='stone', tint=CONCRETE_DK)
    for k in range(3):
        b.box((0.016, 0.004, 0.016), (0.14 + k * 0.06, Y - 0.058, 0.05), mat='light' if k == 1 else 'stone',
              tint=None if k == 1 else DARK)
    b.box((0.12, 0.008, 0.008), (-0.08, Y - 0.16, 0.06), mat='stone', tint=(0.75, 0.2, 0.15), lod=(0,))
    # the red building: a hub and three long wings, 120 degrees apart, one pointing at the gate
    hx, hy = -0.08, -0.06
    b.push(mat4((hx, hy, 0)))
    for k in range(3):
        wing(b, math.pi / 2 + k * 2 * math.pi / 3, 0.44, 0.11, 0.12, RED)
    b.cyl(0.1, 0.15, (0, 0, 0.095), seg=6, mat='stone', tint=RED, bev=0.004)
    b.cyl(0.105, 0.01, (0, 0, 0.175), seg=6, mat='stone', tint=RED_ROOF)
    b.box((0.06, 0.06, 0.05), (0, 0, 0.205), mat='stone', tint=CONCRETE, bev=0.003)
    b.box((0.07, 0.07, 0.008), (0, 0, 0.234), mat='stone', tint=STEEL)
    b.pop()
    # the white building: an L in the compound's back corner, its windows, its yard wall
    b.box((0.36, 0.1, 0.09), (0.42, -0.46, 0.065), mat='stone', tint=WHITE, bev=0.004)
    b.box((0.1, 0.26, 0.09), (0.55, -0.28, 0.065), mat='stone', tint=WHITE, bev=0.004)
    b.box((0.37, 0.11, 0.008), (0.42, -0.46, 0.114), mat='stone', tint=CONCRETE)
    b.box((0.11, 0.27, 0.008), (0.55, -0.28, 0.114), mat='stone', tint=CONCRETE)
    for k in range(6):
        lit = k % 3 == 1
        for z in (0.05, 0.085):
            b.box((0.016, 0.004, 0.014), (0.27 + k * 0.045, -0.408, z), mat='light' if lit and z < 0.06 else 'stone',
                  tint=None if lit and z < 0.06 else (0.15, 0.14, 0.13))
    for k in range(4):
        b.box((0.004, 0.016, 0.014), (0.498, -0.36 + k * 0.05, 0.07), mat='stone', tint=(0.15, 0.14, 0.13), lod=(0,))
    b.box((0.2, 0.012, 0.04), (0.32, -0.25, 0.04), mat='stone', tint=CONCRETE_DK, lod=(0,))


def gate_leaf(d):
    """One leaf of the prison gate, its hinge at the origin, reaching along X toward d (+1 or -1)."""
    def build(b):
        b.box((0.058, 0.012, 0.085), (d * 0.029, 0, 0.0625), mat='stone', tint=STEEL, bev=0.002)
        if b.lod == 0:
            for k in range(4):
                b.box((0.004, 0.016, 0.08), (d * (0.008 + k * 0.014), 0, 0.0625), mat='stone',
                      tint=(0.12, 0.12, 0.12))
            b.box((0.058, 0.016, 0.006), (d * 0.029, 0, 0.09), mat='stone', tint=(0.12, 0.12, 0.12))
    return build


# ---------- إدلب: the clock tower in the central square ----------

def build_idlib(b):
    disc_plinth(b, 0.40, tint=PAVING)                                                  # the square (a roundabout)
    frustum(b, 0.36, 0.36, 0.36, 0.36, 0.02, 0.028, tint=(0.62, 0.58, 0.52), seg=36)
    frustum(b, 0.30, 0.30, 0.30, 0.30, 0.02, 0.034, tint=GREEN, seg=32)                # garden ring
    frustum(b, 0.20, 0.20, 0.19, 0.19, 0.02, 0.05, tint=ROSE_LT, seg=28, bev=0.004)   # the basin's rim
    frustum(b, 0.18, 0.18, 0.18, 0.18, 0.02, 0.052, tint=WATER, seg=28)               # its water
    if b.lod == 0:
        for i in range(8):
            a = 2 * math.pi * (i + 0.5) / 8
            palm(b, 0.255 * math.cos(a), 0.255 * math.sin(a), 0.034, h=0.13)
        for i in range(4):
            a = 2 * math.pi * i / 4
            b.box((0.12, 0.03, 0.004), (0.25 * math.cos(a), 0.25 * math.sin(a), 0.036), rot=(0, 0, math.degrees(a)),
                  mat='stone', tint=PAVING)
            lamp_post(b, 0.34 * math.cos(a + math.pi / 4), 0.34 * math.sin(a + math.pi / 4), 0.028)
    # the stepped base in the basin
    b.box((0.17, 0.17, 0.03), (0, 0, 0.06), mat='stone', tint=ROSE_DK, bev=0.005)
    b.box((0.15, 0.15, 0.02), (0, 0, 0.085), mat='stone', tint=ROSE, bev=0.004)
    # four panelled piers, tall, joined at the top by round arches on every face: the open base
    pw, pz0, zs, ez = 0.036, 0.095, 0.40, 0.475
    off = 0.052
    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = sx * off, sy * off
            b.box((pw + 0.012, pw + 0.012, 0.03), (px, py, pz0 + 0.015), mat='stone', tint=ROSE_DK, bev=0.003)
            b.box((pw, pw, ez - pz0), (px, py, (pz0 + ez) / 2), mat='stone', tint=ROSE, bev=0.003)
            b.box((pw + 0.008, pw + 0.008, 0.01), (px, py, zs + 0.006), mat='stone', tint=ROSE_DK, lod=(0,))
            if b.lod == 0:
                for face, c, along, hw in faces4(px, py, pw / 2, pw / 2):
                    panel(b, pw * 0.5, 0.2, on_face(c, along, 0, 0.26), face, tint=ROSE_DK, d=0.003)
    # the arch panels: a slab across each face with a round-headed opening cut out of it (a concave outline)
    span = 2 * off - pw
    W = 2 * off + pw
    r = span / 2
    n = 8 if b.lod == 0 else 3
    outline = [(-W / 2, zs), (-W / 2, ez), (W / 2, ez), (W / 2, zs), (r, zs)]
    outline += [(r * math.cos(math.pi * i / n), zs + 0.012 + r * math.sin(math.pi * i / n)) for i in range(n + 1)]
    outline += [(-r, zs)]
    for face, c, along, hw in faces4(0, 0, off + pw / 2 - 0.006, off + pw / 2 - 0.006):
        x, y = c
        if along == 'x':
            b.extrude(outline, 0.012, axis='y', offset=y, mat='stone', tint=ROSE_LT)
        else:
            b.extrude([(-u, v) for u, v in outline], 0.012, axis='x', offset=x, mat='stone', tint=ROSE_LT)
    # the entablature: a dentilled cornice over the arches
    b.box((2 * off + pw + 0.02, 2 * off + pw + 0.02, 0.02), (0, 0, ez + 0.01), mat='stone', tint=ROSE, bev=0.004)
    if b.lod == 0:
        for face, c, along, hw in faces4(0, 0, off + pw / 2 + 0.012, off + pw / 2 + 0.012):
            for k in range(-6, 7):
                b.box((0.007, 0.007, 0.008), (*on_face(c, along, k * 0.012, 0)[:2], ez + 0.024), mat='stone',
                      tint=ROSE_LT)
    b.box((2 * off + pw + 0.034, 2 * off + pw + 0.034, 0.012), (0, 0, ez + 0.034), mat='stone', tint=ROSE_DK,
          bev=0.003)
    # the clock stage: four faces in dark frames
    cs = 0.13
    cz = ez + 0.04 + cs / 2
    b.box((cs, cs, cs), (0, 0, cz), mat='stone', tint=ROSE_LT, bev=0.005)
    for face, c, along, hw in faces4(0, 0, cs / 2, cs / 2):
        axis = 'x' if along == 'y' else 'y'
        x, y = c
        s = 1 if face[0] == '+' else -1
        dx, dy = (s, 0) if axis == 'x' else (0, s)
        panel(b, cs - 0.02, cs - 0.02, (x, y, cz), face, tint=ROSE_DK, d=0.003)
        b.cyl(0.047, 0.008, (x + dx * 0.005, y + dy * 0.005, cz), axis=axis, seg=20, mat='stone', tint=DARK)
        b.cyl(0.04, 0.008, (x + dx * 0.008, y + dy * 0.008, cz), axis=axis, seg=20, mat='light')
        if b.lod == 0:
            hx, hy = x + dx * 0.013, y + dy * 0.013
            if axis == 'y':
                b.box((0.004, 0.004, 0.032), (hx, hy, cz + 0.012), mat='stone', tint=DARK)
                b.box((0.024, 0.004, 0.004), (hx + 0.01, hy, cz), mat='stone', tint=DARK)
            else:
                b.box((0.004, 0.004, 0.032), (hx, hy, cz + 0.012), mat='stone', tint=DARK)
                b.box((0.004, 0.024, 0.004), (hx, hy + 0.01, cz), mat='stone', tint=DARK)
    top = cz + cs / 2
    b.box((cs + 0.024, cs + 0.024, 0.016), (0, 0, top + 0.008), mat='stone', tint=ROSE, bev=0.004)
    b.tbox((cs + 0.004, cs + 0.004, 0.035), (0, 0, top + 0.034), top=(0.55, 0.55), mat='stone', tint=ROSE_DK)
    b.box((0.03, 0.03, 0.02), (0, 0, top + 0.06), mat='stone', tint=ROSE, lod=(0,))
    b.cyl(0.003, 0.08, (0, 0, top + 0.1), seg=5, mat='stone', tint=STEEL)
    b.box((0.012, 0.012, 0.01), (0, 0, top + 0.145), mat='light')


# name: (builder, ao distance, dust)
LANDMARKS = {
    'citadel': (build_citadel, 0.06, 0.15),
    'norias': (build_norias, 0.06, 0.0),
    'clock': (build_clock, 0.06, 0.0),
    'umayyad': (build_umayyad, 0.05, 0.0),
    'omari': (build_omari, 0.05, 0.1),
    'saydnaya': (build_saydnaya, 0.05, 0.1),
    'idlib': (build_idlib, 0.05, 0.0),
}
GATE = {'saydnaya': 0.12}   # gate opening width: the leaves hinge at x = +-width/2 on the front wall


def make_materials():
    bm.make_materials()
    m = bpy.data.materials.new('stone')
    bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.88
    m.diffuse_color = (1.0, 1.0, 1.0, 1.0)
    m.use_backface_culling = True


def add_mesh(name, fn, lod, ao, dust, final, parent, key):
    rng = random.Random(zlib.crc32(f'{key}:{lod}'.encode()))
    b = Builder(lod, rng)
    fn(b)
    me = b.finish(name, ao, dust, final)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = parent
    return ob, sum(len(p.vertices) - 2 for p in me.polygons)


def build_landmark(name, out_dir):
    fn, ao, dust = LANDMARKS[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_materials()
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    final = Matrix.Rotation(math.pi, 4, 'Z')
    stats = {}
    for lod in (0, 1):
        _, stats[lod] = add_mesh(f'LOD{lod}', fn, lod, ao, dust, final, root, name)
    if name in GATE:
        w = GATE[name]
        front = 0.62
        for side, sx in (('gate_l', -1), ('gate_r', 1)):
            # Hinged on the front wall at x = sx * w / 2, each leaf reaching toward the middle; the half turn that
            # faces the model +Z applies to the leaves and their hinges alike.
            ob, _ = add_mesh(side, gate_leaf(-sx), 0, 0.03, 0.0, final, root, f'{name}:{side}')
            ob.location = final @ Vector((sx * w / 2, front, 0.0))
    path = os.path.join(out_dir, f'{name}.glb')
    res = bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_vertex_color='ACTIVE',
                                    export_all_vertex_colors=False, export_normals=True,
                                    export_materials='EXPORT', export_cameras=False,
                                    export_lights=False, export_animations=False,
                                    export_extras=False, export_yup=True, export_apply=True)
    assert res == {'FINISHED'}, res
    vs = bpy.data.objects['LOD0'].data.vertices
    lo = [min(v.co[i] for v in vs) for i in range(3)]
    hi = [max(v.co[i] for v in vs) for i in range(3)]
    print(f'MODEL {name}: LOD0 {stats[0]} tris, LOD1 {stats[1]} tris, x {-hi[0]:.3f}..{-lo[0]:.3f} (scene x), '
          f'scene z {-hi[1]:.3f}..{-lo[1]:.3f} ... built y {lo[1]:.3f}..{hi[1]:.3f}, top {hi[2]:.3f} -> {path}')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = 'diorama/blender/build/raw'
    only = None
    for i, a in enumerate(argv):
        if a == '--out':
            out = argv[i + 1]
        if a == '--only':
            only = argv[i + 1].split(',')
    os.makedirs(out, exist_ok=True)
    for name in LANDMARKS:
        if only is None or name in only:
            build_landmark(name, out)


if __name__ == '__main__':  # trailer copy: importable as a library
    main()
