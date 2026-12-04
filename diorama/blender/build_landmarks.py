"""The city landmarks of the board, built from code (Blender 5.2.3, headless). They stand in place of the brass
pins at six places, in the same painted-miniature family as build_models.py (its Builder, its baked wear):

    ~/.local/bin/blender -b --factory-startup --python-exit-code 2 \
        -P diorama/blender/build_landmarks.py -- --out diorama/blender/build/raw [--only citadel,norias]

- citadel   حلب: the Citadel of Aleppo: the oval mound with its stone glacis, the ring of walls and towers, the
            advanced gate tower, the stepped bridge on its arches and the great gate block.
- norias    حماة: three water wheels on the Orontes against their stone towers, the arched aqueduct behind.
- clock     حمص: the new clock tower (1957) in its square: a tall square stone shaft, clock faces near the top.
- umayyad   دمشق: the Umayyad Mosque: the courtyard and its arcades, the prayer hall with its three gables, the
            golden transept front, the Dome of the Eagle, the Treasury dome and the three minarets (the Bride on the
            courtyard wall, Jesus with its spire, Qaitbay octagonal).
- omari     درعا: the Omari Mosque in Hauran basalt: the courtyard, the arcaded prayer hall, the square minaret.
- saydnaya  سجن صيدنايا: the prison, soberly: the three-winged Y-shaped red building in its walled compound with
            watchtowers and the gate (two leaves, `gate_l` and `gate_r`, which the page swings open on 8 Dec), and
            the smaller white L-shaped building beside it.

Every GLB: root <name> with LOD0 and LOD1 (and, for saydnaya, the two gate leaves, hinged at their origins).
Materials: `stone` (white, matte: every colour, from limestone to basalt, river water and lead domes, is in
COLOR_0; never tinted, the page mutes it before the place is liberated) and `light` (warm emissive: windows,
lamps, the clock faces; the page keeps it dark, then lights it). Scene units, origin at the ground centre, the
front (gate, courtyard) at +Y, exported facing +Z (toward the board's viewer).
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
PALE = (0.93, 0.90, 0.82)        # marble paving, plaster
SOIL = (0.62, 0.46, 0.29)
SOIL_DK = (0.42, 0.32, 0.21)
TOWN = (0.52, 0.44, 0.33)         # the ground a landmark stands on
DARK = (0.07, 0.06, 0.055)       # openings, painted shadow
WATER = (0.20, 0.34, 0.36)
WOOD = (0.36, 0.23, 0.12)
LEAD = (0.44, 0.46, 0.48)        # lead roofs and domes
GOLD = (0.78, 0.62, 0.26)        # the transept's mosaic front
GREEN = (0.36, 0.46, 0.25)
BASALT = (0.36, 0.34, 0.32)
BASALT_LT = (0.48, 0.46, 0.43)
RED = (0.66, 0.30, 0.19)         # Saydnaya's red building
RED_ROOF = (0.52, 0.27, 0.19)
WHITE = (0.86, 0.85, 0.81)
CONCRETE = (0.62, 0.60, 0.56)
STEEL = (0.22, 0.22, 0.23)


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


def arch_poly(w, h, n=6):
    """A round-headed opening, (u, v) with v up from its sill."""
    r = w / 2
    pts = [(-r, 0.0), (r, 0.0)]
    for i in range(n + 1):
        a = math.pi * i / n
        pts.append((r * math.cos(a), h - r + r * math.sin(a)))
    return pts


def opening(b, w, h, at, face, tint=DARK, mat='stone', lod=(0, 1), n=6):
    """A painted-dark (or lit) round-headed opening on a wall face: `at` is its sill centre on the face, `face` one
    of '+y', '-y', '+x', '-x' (the way the face looks)."""
    poly = arch_poly(w, h, n if b.lod == 0 else 2)
    x, y, z = at
    d = 0.006
    if face[1] == 'y':
        s = 1 if face[0] == '+' else -1
        b.extrude([(u, z + v) for u, v in poly], d, axis='y', offset=y + s * d / 2, loc=(x, 0, 0), mat=mat,
                  tint=tint, lod=lod)
    else:
        s = 1 if face[0] == '+' else -1
        b.extrude([(u, z + v) for u, v in poly], d, axis='x', offset=x + s * d / 2, loc=(0, y, 0), mat=mat,
                  tint=tint, lod=lod)


def row(b, x0, x1, n, fn):
    """Calls fn(x) at n evenly spaced points from x0 to x1."""
    for i in range(n):
        fn(x0 + (x1 - x0) * (i + 0.5) / n)


def ring_wall(b, rx, ry, z0, h, thick, n, tint, towers=0, tower=(0.06, 0.1), lamps=False, lod=(0, 1)):
    """A wall round an ellipse in n straight runs; `towers` square towers spread round it."""
    pts = [(rx * math.cos(2 * math.pi * i / n), ry * math.sin(2 * math.pi * i / n)) for i in range(n)]
    for i in range(n):
        (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % n]
        ln = math.hypot(x1 - x0, y1 - y0) + thick * 0.6
        ang = math.degrees(math.atan2(y1 - y0, x1 - x0))
        b.box((ln, thick, h), ((x0 + x1) / 2, (y0 + y1) / 2, z0 + h / 2), rot=(0, 0, ang), mat='stone', tint=tint,
              lod=lod)
    for k in range(towers):
        a = 2 * math.pi * (k + 0.5) / towers
        x, y = rx * math.cos(a), ry * math.sin(a)
        ang = math.degrees(math.atan2(ry * math.cos(a), -rx * math.sin(a)))
        b.box((tower[0], tower[0], tower[1]), (x, y, z0 + tower[1] / 2), rot=(0, 0, ang), mat='stone', tint=tint,
              bev=0.005, lod=lod)
        if lamps:
            b.box((0.014, 0.014, 0.012), (x, y, z0 + tower[1] + 0.006), mat='light', lod=lod)


def minaret_cap(b, r, h, z, seg=12, tint=LEAD):
    b.cyl(r, h, (0, 0, z + h / 2), seg=seg, r2=0.0, mat='stone', tint=tint)


# ---------- حلب: the Citadel ----------

def build_citadel(b):
    frustum(b, 0.84, 0.72, 0.80, 0.68, -0.16, 0.024, tint=SOIL_DK, seg=36)            # the dry moat, sunk in
    frustum(b, 0.70, 0.58, 0.49, 0.39, 0.024, 0.26, tint=LIME, seg=36)      # the glacis
    frustum(b, 0.47, 0.37, 0.47, 0.37, 0.26, 0.27, tint=(0.66, 0.58, 0.42), seg=40)   # the plateau
    ring_wall(b, 0.475, 0.375, 0.26, 0.07, 0.03, 24, LIME_LT, towers=11, tower=(0.075, 0.115), lamps=True)
    # the great gate block, its door and its windows
    b.box((0.27, 0.19, 0.31), (0, 0.38, 0.355), mat='stone', tint=LIME_LT, bev=0.008)
    b.box((0.29, 0.21, 0.022), (0, 0.38, 0.52), mat='stone', tint=LIME, bev=0.004)
    opening(b, 0.07, 0.11, (0, 0.475, 0.24), '+y')
    for x in (-0.075, 0.075):
        b.box((0.024, 0.006, 0.05), (x, 0.478, 0.42), mat='light')
    b.box((0.024, 0.006, 0.05), (0, 0.478, 0.42), mat='light', lod=(0,))
    # the stepped bridge on its arches, rising from the advanced tower to the gate
    b.slab((0.84, 0.15), (0.475, 0.25), 0.08, 0.025, mat='stone', tint=LIME_LT, bev=0.004)
    for s in (-1, 1):
        b.slab((0.84, 0.175), (0.475, 0.275), 0.012, 0.022, x=s * 0.035, mat='stone', tint=LIME, lod=(0,))
    for y in (0.56, 0.645, 0.73):
        top = 0.15 + (0.25 - 0.15) * (0.84 - y) / (0.84 - 0.475)
        b.box((0.07, 0.035, top), (0, y, top / 2), mat='stone', tint=LIME, bev=0.004)
    # the advanced tower beyond the moat
    b.box((0.15, 0.12, 0.2), (0, 0.9, 0.1), mat='stone', tint=LIME_LT, bev=0.008)
    b.box((0.17, 0.14, 0.018), (0, 0.9, 0.209), mat='stone', tint=LIME, bev=0.004)
    opening(b, 0.05, 0.08, (0, 0.96, 0.0), '+y')
    b.box((0.02, 0.006, 0.03), (0, 0.963, 0.14), mat='light')
    # inside: the great mosque's square minaret, a small dome, the palace roofs
    b.box((0.05, 0.05, 0.25), (-0.13, -0.06, 0.39), mat='stone', tint=LIME_LT, bev=0.004)
    b.box((0.064, 0.064, 0.016), (-0.13, -0.06, 0.52), mat='stone', tint=LIME, bev=0.003)
    b.box((0.034, 0.034, 0.04), (-0.13, -0.06, 0.548), mat='stone', tint=LIME_LT)
    b.box((0.014, 0.004, 0.024), (-0.13, -0.034, 0.46), mat='light')
    b.box((0.12, 0.09, 0.05), (0.12, -0.12, 0.295), mat='stone', tint=LIME_LT, bev=0.004)
    b.dome(0.04, 0.04, 0.04, (0.12, -0.12, 0.32), seg=14, mat='stone', tint=LIME_LT)
    b.box((0.16, 0.08, 0.035), (-0.05, 0.16, 0.287), mat='stone', tint=LIME_LT, bev=0.004, lod=(0,))
    b.box((0.08, 0.12, 0.03), (0.28, 0.05, 0.285), mat='stone', tint=LIME_LT, bev=0.004, lod=(0,))


# ---------- حماة: the norias ----------

def wheel(b, x, r, y=0.0, depth=0.05):
    """A noria in the XZ plane: a deep rim, spoke beams, the paddle boxes round it, the axle along Y."""
    zc = r * 0.9
    n = 16 if b.lod == 0 else 10
    for yy in (y,):                       # the rim: one band as deep as the wheel
        for i in range(n):
            a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            p0 = (x + r * math.cos(a0), zc + r * math.sin(a0))
            p1 = (x + r * math.cos(a1), zc + r * math.sin(a1))
            ln = math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + 0.014
            ang = math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0]))
            b.box((ln, depth + 0.012, 0.024), ((p0[0] + p1[0]) / 2, yy, (p0[1] + p1[1]) / 2), rot=(0, -ang, 0),
                  mat='stone', tint=WOOD)
    spokes = 5 if b.lod == 0 else 4      # each a beam across the whole wheel: 10 or 8 spokes
    for i in range(spokes):
        a = math.pi * i / spokes + 0.13
        b.box((2 * r, depth, 0.016), (x, y, zc), rot=(0, -math.degrees(a), 0), mat='stone', tint=WOOD)
    if b.lod == 0:
        for i in range(0, n, 2):
            a = 2 * math.pi * (i + 0.5) / n
            b.box((0.03, depth + 0.012, 0.03), (x + (r + 0.01) * math.cos(a), y, zc + (r + 0.01) * math.sin(a)),
                  rot=(0, -math.degrees(a), 0), mat='stone', tint=(0.30, 0.19, 0.10))
    b.cyl(0.035, depth + 0.07, (x, y, zc), axis='y', seg=12, mat='stone', tint=(0.28, 0.18, 0.09))
    return zc


def build_norias(b):
    plinth(b, 1.6, 1.0, top=0.0, tint=SOIL_DK)
    b.box((1.54, 0.30, 0.012), (0, 0.10, 0.006), mat='stone', tint=WATER)                     # the Orontes
    b.box((1.56, 0.45, 0.045), (0, -0.27, 0.0225), mat='stone', tint=SOIL, bev=0.006)        # north bank
    b.box((1.56, 0.20, 0.035), (0, 0.375, 0.0175), mat='stone', tint=SOIL, bev=0.006)        # south bank
    # the aqueduct along the north bank: piers, round arches, the channel on top, lamps
    span, h = 1.44, 0.46
    b.box((span, 0.07, 0.06), (0, -0.2, h - 0.03), mat='stone', tint=LIME, bev=0.005)
    b.box((span + 0.02, 0.08, 0.014), (0, -0.2, h + 0.007), mat='stone', tint=LIME_LT, bev=0.003)
    arches = 7
    pitch = span / arches
    for i in range(arches + 1):
        x = -span / 2 + i * pitch
        b.box((0.05, 0.07, h - 0.05), (x, -0.2, 0.045 + (h - 0.05) / 2 - 0.0), mat='stone', tint=LIME, bev=0.004)
    for i in range(arches):
        x = -span / 2 + (i + 0.5) * pitch
        # the arch's spandrel: a wall face with the opening painted dark under it
        b.box((pitch - 0.05, 0.05, 0.07), (x, -0.2, h - 0.095), mat='stone', tint=LIME, lod=(0,))
        opening(b, pitch - 0.05, h - 0.11, (x, -0.163, 0.045), '+y', tint=(0.14, 0.12, 0.10))
    for i in range(5):
        b.box((0.016, 0.016, 0.014), (-0.6 + i * 0.3, -0.2, h + 0.021), mat='light')
    # three wheels, each against its stone tower on the bank, a small pier in the river
    for x, r in ((-0.49, 0.22), (0.04, 0.28), (0.55, 0.19)):
        zc = wheel(b, x, r, y=0.03)
        top = min(zc + r * 0.8, h - 0.02)
        b.box((0.1, 0.1, top), (x + r * 0.35, -0.11, top / 2), mat='stone', tint=LIME_LT, bev=0.006)
        b.box((0.06, 0.05, zc), (x, 0.1, zc / 2), mat='stone', tint=LIME, bev=0.004)
    # the mill house at the east end
    b.box((0.16, 0.12, 0.12), (0.66, -0.4, 0.105), mat='stone', tint=LIME_LT, bev=0.005)
    b.box((0.022, 0.006, 0.035), (0.63, -0.337, 0.11), mat='light')
    b.box((0.022, 0.006, 0.035), (0.69, -0.337, 0.11), mat='light')


# ---------- حمص: the new clock tower ----------

def build_clock(b):
    frustum(b, 0.43, 0.43, 0.42, 0.42, -0.16, 0.02, tint=PALE, seg=36)                 # Clock Square
    frustum(b, 0.31, 0.31, 0.31, 0.31, 0.02, 0.032, tint=GREEN, seg=32)                 # its garden ring
    frustum(b, 0.17, 0.17, 0.17, 0.17, 0.032, 0.036, tint=PALE, seg=24)
    b.box((0.24, 0.24, 0.04), (0, 0, 0.056), mat='stone', tint=LIME, bev=0.006)          # stepped base
    b.box((0.19, 0.19, 0.05), (0, 0, 0.1), mat='stone', tint=LIME_LT, bev=0.006)
    z0, z1 = 0.125, 0.8
    b.box((0.13, 0.13, z1 - z0), (0, 0, (z0 + z1) / 2), mat='stone', tint=LIME_LT, bev=0.004)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((0.03, 0.03, z1 - z0), (sx * 0.058, sy * 0.058, (z0 + z1) / 2), mat='stone', tint=LIME,
                  bev=0.003, lod=(0,))
    for z in (0.3, 0.55):
        b.box((0.145, 0.145, 0.014), (0, 0, z), mat='stone', tint=LIME, bev=0.003)
    for face in ('+y', '-y', '+x', '-x'):                                                  # tall slit windows
        for z in (0.38, 0.62):
            s = 1 if face[0] == '+' else -1
            at = (0, s * 0.065, z) if face[1] == 'y' else (s * 0.065, 0, z)
            opening(b, 0.026, 0.09, at, face, lod=(0,))
    # the clock stage: four faces near the top
    b.box((0.165, 0.165, 0.17), (0, 0, 0.885), mat='stone', tint=LIME_LT, bev=0.006)
    for i, (dx, dy) in enumerate(((0, 1), (0, -1), (1, 0), (-1, 0))):
        axis = 'y' if dy else 'x'
        loc = (dx * 0.0855, dy * 0.0855, 0.885)
        b.cyl(0.066, 0.01, (dx * 0.084, dy * 0.084, 0.885), axis=axis, seg=20, mat='stone', tint=LIME)
        b.cyl(0.056, 0.008, loc, axis=axis, seg=20, mat='light')
        if b.lod == 0:
            rot = (0, 0, 0)
            hx = (dx * 0.091, dy * 0.091)
            if dy:
                b.box((0.006, 0.004, 0.044), (hx[0], hx[1], 0.9), rot=rot, mat='stone', tint=DARK)
                b.box((0.034, 0.004, 0.006), (hx[0] + 0.014, hx[1], 0.885), mat='stone', tint=DARK)
            else:
                b.box((0.004, 0.006, 0.044), (hx[0], hx[1], 0.9), mat='stone', tint=DARK)
                b.box((0.004, 0.034, 0.006), (hx[0], hx[1] + 0.014, 0.885), mat='stone', tint=DARK)
    b.box((0.19, 0.19, 0.02), (0, 0, 0.98), mat='stone', tint=LIME, bev=0.004)            # cornice
    b.box((0.11, 0.11, 0.07), (0, 0, 1.025), mat='stone', tint=LIME_LT, bev=0.004)        # lantern
    for face in ('+y', '-y', '+x', '-x'):
        s = 1 if face[0] == '+' else -1
        at = (0, s * 0.055, 0.998) if face[1] == 'y' else (s * 0.055, 0, 0.998)
        opening(b, 0.04, 0.05, at, face, tint=DARK, lod=(0,))
    b.box((0.13, 0.13, 0.012), (0, 0, 1.066), mat='stone', tint=LIME, bev=0.003)
    b.tbox((0.12, 0.12, 0.09), (0, 0, 1.117), top=(0.08, 0.08), mat='stone', tint=LIME)  # pyramid cap
    b.cyl(0.006, 0.05, (0, 0, 1.18), seg=6, mat='stone', tint=STEEL)
    for a in range(4):                                                                     # square lamps
        ang = math.pi / 4 + a * math.pi / 2
        b.box((0.016, 0.016, 0.04), (0.36 * math.cos(ang), 0.36 * math.sin(ang), 0.06), mat='light')


# ---------- دمشق: the Umayyad Mosque ----------

def gable(b, length, width, ridge, loc, axis='x', tint=LEAD, lod=(0, 1)):
    """A pitched roof: a triangular prism along `axis`, its eaves at loc."""
    poly = [(-width / 2, 0.0), (width / 2, 0.0), (0.0, ridge)]
    if axis == 'x':
        b.extrude(poly, length, axis='x', loc=loc, mat='stone', tint=tint, bev=0.002, lod=lod)
    else:
        b.extrude(poly, length, axis='y', loc=loc, mat='stone', tint=tint, bev=0.002, lod=lod)


def build_umayyad(b):
    plinth(b, 1.56, 1.0, tint=TOWN)
    X, Y = 0.72, 0.46
    hall0, hall1 = -Y, -0.1                       # the prayer hall at the back, the courtyard toward the viewer
    b.box((2 * X - 0.1, Y - hall1 - 0.05, 0.012), (0, (hall1 + Y) / 2, 0.026), mat='stone', tint=PALE)
    # arcades (riwaq) round the courtyard: the front and the two sides
    ah = 0.095
    b.box((2 * X, 0.07, ah), (0, Y - 0.035, 0.02 + ah / 2), mat='stone', tint=LIME_LT, bev=0.004)
    for s in (-1, 1):
        b.box((0.07, Y - hall1, ah), (s * (X - 0.035), (Y + hall1) / 2, 0.02 + ah / 2), mat='stone', tint=LIME_LT,
              bev=0.004)
        row(b, hall1 + 0.02, Y - 0.08, 6, lambda y, s=s: opening(b, 0.035, 0.06, (s * (X - 0.07), y, 0.02),
                                                                 '-x' if s > 0 else '+x', lod=(0,)))
    # the prayer hall: walls, three parallel gables, the arcaded courtyard front
    hh = 0.14
    b.box((2 * X, hall1 - hall0, hh), (0, (hall0 + hall1) / 2, 0.02 + hh / 2), mat='stone', tint=LIME, bev=0.005)
    d = (hall1 - hall0) / 3
    if b.lod == 0:
        for k in range(3):
            gable(b, 2 * X - 0.02, d, 0.05, (0, hall0 + d * (k + 0.5), 0.02 + hh))
    else:
        gable(b, 2 * X - 0.02, hall1 - hall0, 0.09, (0, (hall0 + hall1) / 2, 0.02 + hh))
    for s in (-1, 1):
        row(b, 0.14, X - 0.08, 6, lambda x, s=s: opening(b, 0.045, 0.09, (s * x, hall1, 0.025), '+y'))
    # the transept: higher walls and a gable along the axis, its courtyard front in gold mosaic
    tw, th = 0.22, 0.2
    b.box((tw, hall1 - hall0 + 0.02, th), (0, (hall0 + hall1) / 2 + 0.01, 0.02 + th / 2), mat='stone', tint=LIME,
          bev=0.005)
    gable(b, hall1 - hall0 + 0.02, tw + 0.02, 0.075, (0, (hall0 + hall1) / 2 + 0.01, 0.02 + th), axis='y')
    b.extrude([(-tw / 2, 0.02), (tw / 2, 0.02), (tw / 2, 0.02 + th), (0, 0.02 + th + 0.075), (-tw / 2, 0.02 + th)],
              0.008, axis='y', offset=hall1 + 0.024, mat='stone', tint=GOLD)
    opening(b, 0.08, 0.15, (0, hall1 + 0.028, 0.02), '+y')
    for x in (-0.07, 0.07):
        opening(b, 0.03, 0.08, (x, hall1 + 0.028, 0.03), '+y')
    for x in (-0.035, 0.035):
        opening(b, 0.022, 0.04, (x, hall1 + 0.028, 0.19), '+y', mat='light', tint=None)
    # the Dome of the Eagle on its octagonal drum over the crossing
    cy = (hall0 + hall1) / 2 + 0.03
    b.cyl(0.085, 0.08, (0, cy, 0.29), seg=8, mat='stone', tint=LIME_LT, bev=0.003)
    for i in range(8):
        a = 2 * math.pi * (i + 0.5) / 8
        b.box((0.02, 0.006, 0.035), (0.083 * math.cos(a), cy + 0.083 * math.sin(a), 0.29),
              rot=(0, 0, math.degrees(a) + 90), mat='light')
    b.dome(0.095, 0.095, 0.12, (0, cy, 0.33), seg=24, mat='stone', tint=LEAD)
    b.cyl(0.006, 0.05, (0, cy, 0.47), seg=6, mat='stone', tint=GOLD)
    # the Treasury dome on its columns in the courtyard
    tx, ty = -0.36, 0.17
    if b.lod == 0:
        for i in range(8):
            a = 2 * math.pi * i / 8
            b.cyl(0.006, 0.06, (tx + 0.035 * math.cos(a), ty + 0.035 * math.sin(a), 0.062), seg=6, mat='stone',
                  tint=PALE)
    else:
        b.cyl(0.02, 0.06, (tx, ty, 0.062), seg=6, mat='stone', tint=PALE)
    b.cyl(0.046, 0.05, (tx, ty, 0.117), seg=8, mat='stone', tint=GOLD)
    b.dome(0.042, 0.042, 0.035, (tx, ty, 0.142), seg=12, mat='stone', tint=LEAD)
    b.cyl(0.03, 0.02, (0.2, 0.2, 0.042), seg=10, mat='stone', tint=PALE)          # the ablution fountain
    # the three minarets
    # the Bride: square, on the courtyard wall facing the hall
    bx, by = 0.0, Y - 0.035
    b.box((0.07, 0.07, 0.3), (bx, by, 0.17), mat='stone', tint=LIME_LT, bev=0.004)
    b.box((0.09, 0.09, 0.014), (bx, by, 0.327), mat='stone', tint=LIME, bev=0.003)
    b.cyl(0.026, 0.09, (bx, by, 0.379), seg=8, mat='stone', tint=LIME_LT)
    b.cyl(0.036, 0.012, (bx, by, 0.43), seg=8, mat='stone', tint=LIME)
    minaret_cap(b, 0.028, 0.06, 0.436)
    b.box((0.016, 0.004, 0.03), (bx, by + 0.037, 0.27), mat='light')
    # Jesus: the tallest, square in stages, a needle spire
    jx, jy = -(X - 0.06), hall0 + 0.06
    b.box((0.085, 0.085, 0.36), (jx, jy, 0.2), mat='stone', tint=LIME_LT, bev=0.004)
    b.box((0.105, 0.105, 0.014), (jx, jy, 0.387), mat='stone', tint=LIME, bev=0.003)
    b.box((0.06, 0.06, 0.1), (jx, jy, 0.444), mat='stone', tint=LIME_LT, bev=0.003)
    b.box((0.078, 0.078, 0.012), (jx, jy, 0.5), mat='stone', tint=LIME, bev=0.003)
    b.cyl(0.032, 0.17, (jx, jy, 0.59), seg=8, r2=0.002, mat='stone', tint=LEAD)
    for s in (-1, 1):
        b.box((0.004, 0.016, 0.03), (jx + s * 0.044, jy, 0.33), mat='light')
    b.box((0.016, 0.004, 0.03), (jx, jy + 0.044, 0.33), mat='light')
    # Qaitbay: octagonal, Mamluk, two balconies and a bulb
    qx, qy = X - 0.06, hall0 + 0.06
    b.cyl(0.045, 0.3, (qx, qy, 0.17), seg=8, mat='stone', tint=LIME_LT)
    b.cyl(0.058, 0.016, (qx, qy, 0.328), seg=8, mat='stone', tint=LIME)
    b.cyl(0.035, 0.11, (qx, qy, 0.39), seg=8, mat='stone', tint=LIME_LT)
    b.cyl(0.048, 0.014, (qx, qy, 0.452), seg=8, mat='stone', tint=LIME)
    b.cyl(0.024, 0.04, (qx, qy, 0.479), seg=8, mat='stone', tint=LIME_LT)
    b.dome(0.03, 0.03, 0.05, (qx, qy, 0.499), seg=12, mat='stone', tint=LEAD)
    b.cyl(0.004, 0.03, (qx, qy, 0.56), seg=6, mat='stone', tint=GOLD)
    for i in range(3):
        a = math.pi / 2 + (i - 1) * 0.8
        b.box((0.014, 0.004, 0.03), (qx + 0.044 * math.cos(a), qy + 0.044 * math.sin(a), 0.27),
              rot=(0, 0, math.degrees(a) - 90), mat='light')
    for x in (-0.5, -0.2, 0.2, 0.5):                                               # courtyard lamps
        b.box((0.012, 0.012, 0.03), (x, 0.0, 0.047), mat='light', lod=(0,))


# ---------- درعا: the Omari Mosque ----------

def build_omari(b):
    plinth(b, 0.92, 0.82, tint=TOWN)
    X, Y = 0.4, 0.34
    hall1 = -0.06
    b.box((2 * X - 0.06, Y - hall1, 0.01), (0, (Y + hall1) / 2, 0.025), mat='stone', tint=BASALT_LT)
    wh = 0.075
    b.box((2 * X, 0.045, wh), (0, Y - 0.0225, 0.02 + wh / 2), mat='stone', tint=BASALT, bev=0.004)
    opening(b, 0.06, 0.06, (-0.12, Y, 0.02), '+y', tint=DARK)                         # the gate
    for s in (-1, 1):
        b.box((0.045, Y - hall1, wh), (s * (X - 0.0225), (Y + hall1) / 2, 0.02 + wh / 2), mat='stone', tint=BASALT,
              bev=0.004)
    # the side arcade along the west wall
    b.box((0.11, Y - hall1 - 0.05, 0.08), (-(X - 0.1), (Y + hall1) / 2 - 0.02, 0.06), mat='stone', tint=BASALT,
          bev=0.004)
    row(b, hall1 + 0.03, Y - 0.08, 4, lambda y: opening(b, 0.04, 0.06, (-(X - 0.155), y, 0.02), '+x', lod=(0,)))
    # the prayer hall: flat roof, arcaded courtyard front, lit windows
    hh = 0.13
    b.box((2 * X, hall1 + Y, hh), (0, (hall1 - Y) / 2, 0.02 + hh / 2), mat='stone', tint=BASALT, bev=0.005)
    b.box((2 * X + 0.01, hall1 + Y + 0.01, 0.012), (0, (hall1 - Y) / 2, 0.02 + hh + 0.006), mat='stone',
          tint=BASALT_LT, bev=0.003)
    row(b, -X + 0.06, X - 0.06, 5, lambda x: opening(b, 0.07, 0.09, (x, hall1, 0.025), '+y'))
    row(b, -X + 0.06, X - 0.06, 5, lambda x: opening(b, 0.025, 0.035, (x, hall1, 0.12), '+y', mat='light', tint=None))
    # the square minaret at the courtyard's corner
    mx, my = X - 0.08, Y - 0.08
    b.box((0.13, 0.13, 0.44), (mx, my, 0.24), mat='stone', tint=BASALT, bev=0.005)
    b.box((0.145, 0.145, 0.016), (mx, my, 0.33), mat='stone', tint=BASALT_LT, bev=0.003)
    b.box((0.145, 0.145, 0.016), (mx, my, 0.46), mat='stone', tint=BASALT_LT, bev=0.003)
    for face in ('+y', '-y', '+x', '-x'):
        s = 1 if face[0] == '+' else -1
        for k in (-1, 1):
            if face[1] == 'y':
                at = (mx + k * 0.025, my + s * 0.065, 0.36)
            else:
                at = (mx + s * 0.065, my + k * 0.025, 0.36)
            opening(b, 0.026, 0.07, at, face, mat='light', tint=None)
        at = (mx, my + s * 0.065, 0.16) if face[1] == 'y' else (mx + s * 0.065, my, 0.16)
        opening(b, 0.016, 0.04, at, face, lod=(0,))
    for sx in (-1, 1):                                                                 # parapet
        b.box((0.14, 0.014, 0.025), (mx, my + sx * 0.063, 0.48), mat='stone', tint=BASALT)
        b.box((0.014, 0.14, 0.025), (mx + sx * 0.063, my, 0.48), mat='stone', tint=BASALT)


# ---------- سجن صيدنايا ----------

def wing(b, ang, length, width, height, tint, z0=0.02):
    """One wing of the Y: a long block from the hub out along `ang` (radians, 0 = +X), windows in rows."""
    c, s = math.cos(ang), math.sin(ang)
    cx, cy = c * (length / 2 + 0.03), s * (length / 2 + 0.03)
    deg = math.degrees(ang)
    b.box((length, width, height), (cx, cy, z0 + height / 2), rot=(0, 0, deg), mat='stone', tint=tint, bev=0.004)
    b.box((length + 0.01, width + 0.01, 0.01), (cx, cy, z0 + height + 0.005), rot=(0, 0, deg), mat='stone',
          tint=RED_ROOF, bev=0.002)
    # three floors of windows along both long sides, painted as dark bands; a few lit, softly
    floors = (0.035, 0.065, 0.095) if b.lod == 0 else (0.065,)
    for side in (-1, 1):
        off = side * (width / 2 + 0.002)
        for j, f in enumerate(floors):
            u = 0.03 + length / 2
            b.box((length - 0.06, 0.004, 0.012), (c * u - s * off, s * u + c * off, z0 + f), rot=(0, 0, deg),
                  mat='stone', tint=(0.13, 0.08, 0.06), lod=(0,))
            for k in range(3):
                u = 0.03 + length * (0.2 + 0.3 * k) + 0.02 * j
                b.box((0.022, 0.006, 0.012), (c * u - s * off, s * u + c * off, z0 + f), rot=(0, 0, deg),
                      mat='light')


def build_saydnaya(b):
    plinth(b, 1.46, 1.34, tint=TOWN)
    X, Y = 0.68, 0.62
    b.box((2 * X - 0.04, 2 * Y - 0.04, 0.008), (0, 0, 0.024), mat='stone', tint=(0.55, 0.47, 0.36))
    # the compound wall, its corner watchtowers and the gate opening in the front wall (the leaves are separate)
    wh, wt = 0.06, 0.022
    gap = 0.12
    b.box((2 * X, wt, wh), (0, -Y, 0.02 + wh / 2), mat='stone', tint=CONCRETE, bev=0.003)
    for s in (-1, 1):
        b.box((wt, 2 * Y, wh), (s * X, 0, 0.02 + wh / 2), mat='stone', tint=CONCRETE, bev=0.003)
        seg = X - gap / 2
        b.box((seg, wt, wh), (s * (gap / 2 + seg / 2), Y, 0.02 + wh / 2), mat='stone', tint=CONCRETE, bev=0.003)
        b.box((0.04, 0.04, 0.1), (s * (gap / 2 + 0.02), Y, 0.07), mat='stone', tint=CONCRETE, bev=0.004)  # gateposts
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * X, sy * Y
            b.box((0.05, 0.05, 0.14), (x, y, 0.09), mat='stone', tint=CONCRETE, bev=0.004)
            b.box((0.07, 0.07, 0.04), (x, y, 0.18), mat='stone', tint=CONCRETE, bev=0.004)
            b.box((0.074, 0.074, 0.008), (x, y, 0.204), mat='stone', tint=STEEL)
    b.box((0.2, 0.08, 0.05), (0.22, Y - 0.1, 0.045), mat='stone', tint=WHITE, bev=0.004)   # gatehouse
    b.box((0.016, 0.004, 0.016), (0.18, Y - 0.06, 0.05), mat='light')
    # the red building: a hub and three long wings, 120 degrees apart, one pointing at the gate
    hx, hy = -0.08, -0.06
    b.push(mat4((hx, hy, 0)))
    for k in range(3):
        wing(b, math.pi / 2 + k * 2 * math.pi / 3, 0.44, 0.11, 0.12, RED)
    b.cyl(0.1, 0.15, (0, 0, 0.095), seg=6, mat='stone', tint=RED, bev=0.004)
    b.cyl(0.105, 0.01, (0, 0, 0.175), seg=6, mat='stone', tint=RED_ROOF)
    b.box((0.06, 0.06, 0.04), (0, 0, 0.2), mat='stone', tint=CONCRETE, bev=0.003)
    b.pop()
    # the white building: an L in the compound's back corner
    b.box((0.36, 0.1, 0.09), (0.42, -0.46, 0.065), mat='stone', tint=WHITE, bev=0.004)
    b.box((0.1, 0.26, 0.09), (0.55, -0.28, 0.065), mat='stone', tint=WHITE, bev=0.004)
    b.box((0.37, 0.11, 0.008), (0.42, -0.46, 0.114), mat='stone', tint=CONCRETE)
    b.box((0.11, 0.27, 0.008), (0.55, -0.28, 0.114), mat='stone', tint=CONCRETE)
    for k in range(4):
        b.box((0.018, 0.004, 0.014), (0.3 + k * 0.07, -0.408, 0.07), mat='light' if k % 2 else 'stone',
              tint=None if k % 2 else (0.15, 0.14, 0.13))


def gate_leaf(d):
    """One leaf of the prison gate, its hinge at the origin, reaching along X toward d (+1 or -1)."""
    def build(b):
        b.box((0.058, 0.012, 0.075), (d * 0.029, 0, 0.0575), mat='stone', tint=STEEL, bev=0.002)
        if b.lod == 0:
            for k in range(4):
                b.box((0.004, 0.016, 0.07), (d * (0.008 + k * 0.014), 0, 0.0575), mat='stone',
                      tint=(0.12, 0.12, 0.12))
    return build


# name: (builder, footprint for the record, ao distance, dust)
LANDMARKS = {
    'citadel': (build_citadel, 0.06, 0.15),
    'norias': (build_norias, 0.06, 0.0),
    'clock': (build_clock, 0.06, 0.0),
    'umayyad': (build_umayyad, 0.05, 0.0),
    'omari': (build_omari, 0.05, 0.1),
    'saydnaya': (build_saydnaya, 0.05, 0.1),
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
    dims = [max(v.co[i] for v in vs) - min(v.co[i] for v in vs) for i in range(3)]
    print(f'MODEL {name}: LOD0 {stats[0]} tris, LOD1 {stats[1]} tris, size x{dims[0]:.3f} '
          f'y{dims[1]:.3f} z{dims[2]:.3f} -> {path}')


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


main()
