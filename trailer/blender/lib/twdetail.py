"""twdetail: r01 detail for the trailer's Blender hero plates (Blender 5.2.3). Imported by a shot's scene.py next to
twlib; importing it registers the detailed builders with twlib (used when twlib.DETAIL['on']).

- Landmarks rebuilt or extended at finer grain: the Aleppo citadel (steep elliptical glacis in courses, the bridge on
  real pointed arches, the gate block with its flanking towers and machicolations, a taller crenellated ring wall
  with fourteen towers); Hama's norias (three bigger wheels as separate objects about their axles, spokes, paddles
  and water boxes; the aqueduct on open pointed arches; a deeper river); the Umayyad mosque (arcade columns, the
  mosaic frieze, the stepped parapets, minaret galleries with balusters and corbel rings); Homs' clock tower and
  the buildings round its square; Saydnaya's walls (coping, razor wire, floodlights) and a barred gate.
- Vehicles: hatches, periscopes, smoke dischargers, grab rails, tow cables, unditching logs, spare track, stowage
  (tanks, BMP, gun); canvas covers on the pickups; the drone swarm as FPV quadcopters with prop discs and a slung
  warhead (they read as drones, not planes).
- Figures: more poses (pointing, V sign, filming), flags with two-frequency folds.
Units: models in metres, landmarks in board units, as their builders (+Y front, Z up).
"""
import math
import random
import zlib

import bmesh
import bpy
from mathutils import Matrix, Vector

import twlib as tw
import build_models as bmod
import build_landmarks as blm
from build_models import mat4, limb, ball
from build_landmarks import (frustum, merlons, opening, panel, faces4, on_face, tree, gable, arch_poly, row,
                             LIME, LIME_LT, LIME_DK, PALE, MARBLE, TOWN, SOIL, SOIL_DK, DARK, SHADE, WATER, WATER_LT,
                             WOOD, WOOD_DK, LEAD, GOLD, MOSAIC_GREEN, TREE, TREE_DK, BASALT, BASALT_DK, WHITE,
                             CONCRETE, CONCRETE_DK, STEEL, PAVING, GREEN)


# =====================================================================================================
# helpers
# =====================================================================================================
def torus(b, R, r, loc, rot=(0, 0, 0), mat='stone', tint=None, u=12, v=5):
    t = bmesh.new()
    rings = []
    for i in range(u):
        a = 2 * math.pi * i / u
        rings.append([t.verts.new(((R + r * math.cos(2 * math.pi * j / v)) * math.cos(a),
                                   (R + r * math.cos(2 * math.pi * j / v)) * math.sin(a),
                                   r * math.sin(2 * math.pi * j / v))) for j in range(v)])
    for i in range(u):
        for j in range(v):
            t.faces.new((rings[i][j], rings[(i + 1) % u][j], rings[(i + 1) % u][(j + 1) % v], rings[i][(j + 1) % v]))
    bmesh.ops.recalc_face_normals(t, faces=t.faces)
    b._commit(t, mat, mat4(loc, rot), 0.0, tint)


def spandrel_poly(c, pitch, w_open, h_open, top0, top1, pointed=True, n=8):
    """Wall over one arch, (u, v): the span [c - pitch/2, c + pitch/2] from v = 0 to its top line (top0 -> top1),
    with an arched opening w_open wide and h_open high cut up from v = 0 (a concave outline, one face)."""
    arch = arch_poly(w_open, h_open, n, pointed)
    r = w_open / 2
    out = [(c - pitch / 2, 0.0), (c - pitch / 2, top0), (c + pitch / 2, top1), (c + pitch / 2, 0.0), (c + r, 0.0)]
    out += [(c + u, v) for u, v in arch[2:]]
    out += [(c - r, 0.0)]
    return out


def corbels(b, p0, p1, z, out_dir, n, tint, size=(0.008, 0.01, 0.012), mat='stone'):
    """A row of n corbels (machicolation brackets) along p0 -> p1 at height z, sticking out along out_dir."""
    ang = math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0]))
    for i in range(n):
        t = (i + 0.5) / n
        x = p0[0] + (p1[0] - p0[0]) * t + out_dir[0] * size[1] / 2
        y = p0[1] + (p1[1] - p0[1]) * t + out_dir[1] * size[1] / 2
        b.box(size, (x, y, z), rot=(0, 0, ang), mat=mat, tint=tint)


def lm_mesh(key, fn, route, light=0.0, ao=0.05, dust=0.0, faction='neutral'):
    """landmark_mesh() for a builder function and a route table name (twlib.LANDMARK_ROUTES)."""
    k = 'lmd.%s.%s' % (key, light)
    if k in tw._MESHES:
        return tw._MESHES[k]
    tw.ROUTE.clear()
    if tw.TEXTURES['on']:
        for slot, tints in tw.LANDMARK_ROUTES.get(route, {}).items():
            for t in tints:
                tw.ROUTE[('stone', tuple(round(c, 3) for c in t))] = slot
    try:
        me = tw.build_mesh(k, fn, tw.S, ao, dust)
    finally:
        tw.ROUTE.clear()
    tw.assign(me, tw.model_materials(faction, light))
    return me


def to_world(x, y, heading_deg, local, scale=tw.S):
    """Builder-frame point (units) of a landmark placed at (x, y) turned heading_deg -> world (x, y, dz)."""
    v = Matrix.Rotation(-math.radians(heading_deg), 3, 'Z') @ (Vector(local) * scale)
    return Vector((x + v.x, y + v.y, v.z))


# =====================================================================================================
# حلب: the citadel, rebuilt
# =====================================================================================================
def tower_sq(b, x, y, w, z0, h, ang, tint, slits=True):
    """A square wall tower turned ang degrees: cornice band, corbelled parapet with merlons, two rows of slits."""
    b.box((w, w, h), (x, y, z0 + h / 2), rot=(0, 0, ang), mat='stone', tint=tint, bev=0.004)
    b.box((w + 0.012, w + 0.012, 0.012), (x, y, z0 + h - 0.006), rot=(0, 0, ang), mat='stone', tint=LIME_DK, bev=0.002)
    a = math.radians(ang)
    ca, sa = math.cos(a), math.sin(a)
    hw = (w + 0.012) / 2

    def rot2(px, py):
        return (x + px * ca - py * sa, y + px * sa + py * ca)

    cs = [rot2(-hw, -hw), rot2(hw, -hw), rot2(hw, hw), rot2(-hw, hw)]
    for i in range(4):
        merlons(b, cs[i], cs[(i + 1) % 4], z0 + h, 0.008, tint, w=0.014, h=0.016, pitch=0.026)
    if slits:
        for zz in (0.35, 0.65):
            for side in (-1, 1):
                for k in (-1, 1):
                    px, py = rot2(k * w * 0.22, side * (w / 2 + 0.0015))
                    b.box((0.006, 0.003, 0.022), (px, py, z0 + h * zz), rot=(0, 0, ang), mat='stone', tint=DARK)


CITADEL_FOOT = {'on': False}   # cover r06 geometry: no machined town disc; the glacis flares at its foot


def _glacis_r(f):
    """Radial fraction (0 at the foot, 1 at the top) at height fraction f: straight, or flared at the foot."""
    return 1 - (1 - f) ** 1.7 if CITADEL_FOOT['on'] else f


def build_citadel2(b):
    # the town round the moat, the dry moat, its counterscarp
    if CITADEL_FOOT['on']:
        # cover: the town disc sinks under the ground (its top 0.02 below it), so the relief meets the moat
        frustum(b, 1.0, 0.88, 0.98, 0.86, -0.16, -0.02, tint=TOWN, seg=56)
    else:
        frustum(b, 1.0, 0.88, 0.98, 0.86, -0.16, 0.02, tint=TOWN, seg=56, bev=0.006)
    if CITADEL_FOOT['on']:
        # cover r12 geometry: the moat ring sinks too, and the glacis carries on down into the ground (its foot
        # 0.03 below), so no ring or rim shows round the mound
        frustum(b, 0.92, 0.80, 0.90, 0.78, -0.08, -0.012, tint=SOIL_DK, seg=56)
        z0g, z1g = -0.03, 0.40
    else:
        frustum(b, 0.92, 0.80, 0.90, 0.78, -0.03, 0.022, tint=SOIL_DK, seg=56)
        z0g, z1g = 0.022, 0.40
    # the glacis: a steep paved slope (the stone set's courses), proud bands every few courses
    if CITADEL_FOOT['on']:
        # a concave profile in six stacked frusta: a shallow apron at the foot rising to the steep upper slope
        nseg = 6
        for k in range(nseg):
            f0, f1 = k / nseg, (k + 1) / nseg
            a0, a1 = _glacis_r(f0), _glacis_r(f1)
            frustum(b, 0.82 + (0.50 - 0.82) * a0, 0.68 + (0.39 - 0.68) * a0,
                    0.82 + (0.50 - 0.82) * a1, 0.68 + (0.39 - 0.68) * a1,
                    z0g + (z1g - z0g) * f0, z0g + (z1g - z0g) * f1, tint=LIME, seg=64)
    else:
        frustum(b, 0.82, 0.68, 0.50, 0.39, z0g, z1g, tint=LIME, seg=64)
    for k in range(8):
        z = z0g + (z1g - z0g) * (k + 0.6) / 8.6
        f = _glacis_r((z - z0g) / (z1g - z0g))
        rx, ry = 0.82 + (0.50 - 0.82) * f, 0.68 + (0.39 - 0.68) * f
        frustum(b, rx + 0.003, ry + 0.003, rx - 0.0015, ry - 0.0015, z - 0.0035, z + 0.0035, seg=64,
                tint=LIME_DK if k % 2 == 0 else LIME_LT)
    frustum(b, 0.495, 0.385, 0.49, 0.38, 0.39, 0.41, tint=(0.66, 0.58, 0.42), seg=56)          # the plateau
    # the ring wall: taller, crenellated, a wall walk, fourteen towers with their parapets
    zw, hw_, th = 0.41, 0.105, 0.032
    rx, ry, n = 0.478, 0.372, 44
    pts = [(rx * math.cos(2 * math.pi * i / n), ry * math.sin(2 * math.pi * i / n)) for i in range(n)]
    for i in range(n):
        (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % n]
        if y0 > 0.30 and y1 > 0.30 and abs(x0) < 0.2 and abs(x1) < 0.2:
            continue                                                       # the gate block stands here
        ln = math.hypot(x1 - x0, y1 - y0) + th * 0.6
        ang = math.degrees(math.atan2(y1 - y0, x1 - x0))
        b.box((ln, th, hw_), ((x0 + x1) / 2, (y0 + y1) / 2, zw + hw_ / 2), rot=(0, 0, ang), mat='stone', tint=LIME_LT,
              bev=0.002)
        b.box((ln, th + 0.006, 0.006), ((x0 + x1) / 2, (y0 + y1) / 2, zw + hw_ - 0.004), rot=(0, 0, ang),
              mat='stone', tint=LIME_DK)
        merlons(b, (x0, y0), (x1, y1), zw + hw_, th * 0.45, LIME_LT, w=0.016, h=0.02, pitch=0.03)
    for k in range(14):
        a = 2 * math.pi * (k + 0.5) / 14
        if math.sin(a) > 0.92:
            continue
        x, y = rx * math.cos(a) * 1.01, ry * math.sin(a) * 1.01
        ang = math.degrees(math.atan2(ry * math.cos(a), -rx * math.sin(a)))
        tower_sq(b, x, y, 0.082, zw - 0.03, 0.19, ang, LIME_LT)
        b.box((0.012, 0.012, 0.01), (x, y, zw + 0.17), mat='light')
    # the gate block: a deep block on the glacis, two tall flanking towers, the portal, the machicolation
    # balcony on its corbels, the throne hall's lit windows, cornice and merlons
    gy, gz0, gz1 = 0.47, 0.13, 0.62
    b.box((0.34, 0.22, gz1 - gz0), (0, gy, (gz0 + gz1) / 2), mat='stone', tint=LIME_LT, bev=0.006)
    for s in (-1, 1):
        tower_sq(b, s * 0.165, gy + 0.02, 0.11, gz0, 0.50, 0, LIME, slits=True)
        b.box((0.112, 0.24, 0.5), (s * 0.165, gy + 0.005, gz0 + 0.25), mat='stone', tint=LIME, bev=0.005)
        corbels(b, (s * 0.165 - 0.05, gy + 0.125), (s * 0.165 + 0.05, gy + 0.125), gz0 + 0.44, (0, 1), 5, LIME_DK)
    b.box((0.36, 0.235, 0.02), (0, gy, gz1 - 0.01), mat='stone', tint=LIME_DK, bev=0.003)
    merlons(b, (-0.11, gy + 0.11), (0.11, gy + 0.11), gz1, 0.012, LIME_LT, w=0.016, h=0.02, pitch=0.03)
    # the portal: a pointed arch in a tall recessed frame
    panel(b, 0.11, 0.21, (0, gy + 0.11, gz0 + 0.17), '+y', tint=SHADE, d=0.003)
    opening(b, 0.075, 0.15, (0, gy + 0.113, gz0 + 0.09), '+y', pointed=True, d=0.004)
    b.box((0.13, 0.03, 0.012), (0, gy + 0.125, gz0 + 0.29), mat='stone', tint=LIME, bev=0.002)   # balcony floor
    corbels(b, (-0.06, gy + 0.11), (0.06, gy + 0.11), gz0 + 0.278, (0, 1), 6, LIME_DK, size=(0.007, 0.022, 0.012))
    b.box((0.13, 0.008, 0.03), (0, gy + 0.138, gz0 + 0.31), mat='stone', tint=LIME_LT)
    for k in range(5):
        b.box((0.004, 0.003, 0.012), (-0.048 + k * 0.024, gy + 0.143, gz0 + 0.31), mat='stone', tint=DARK)
    for x in (-0.07, 0.0, 0.07):
        opening(b, 0.026, 0.06, (x, gy + 0.112, gz0 + 0.36), '+y', mat='light', tint=None, pointed=True)
    # the bridge on seven pointed arches, rising from the advanced tower to the portal
    ya, yb = 1.02, 0.60
    za, zb = 0.12, gz0 + 0.09
    span = ya - yb
    nar = 7
    pitch = span / nar
    bw = 0.078

    def deck_z(y):
        return za + (zb - za) * (ya - y) / span

    for i in range(nar):
        c = yb + (i + 0.5) * pitch
        t0, t1 = deck_z(c - pitch / 2) - 0.01, deck_z(c + pitch / 2) - 0.01
        poly = spandrel_poly(c, pitch, pitch - 0.022, min(t0, t1) - 0.035, t0, t1, pointed=True, n=8)
        b.extrude(poly, bw, axis='x', mat='stone', tint=LIME)
    b.slab((ya, za), (yb, zb), bw + 0.006, 0.018, mat='stone', tint=LIME_LT, bev=0.002)          # the deck
    for s in (-1, 1):                                                                            # parapets
        b.slab((ya, za + 0.017), (yb, zb + 0.017), 0.01, 0.022, x=s * (bw / 2 - 0.002), mat='stone', tint=LIME_LT)
        for i in range(12):
            y = ya - span * (i + 0.5) / 12
            b.box((0.011, 0.012, 0.012), (s * (bw / 2 - 0.002), y, deck_z(y) + 0.035), mat='stone', tint=LIME_LT)
    for i in range(14):                                                                          # steps
        y = ya - span * (i + 0.5) / 14
        b.box((bw - 0.02, 0.005, 0.003), (0, y, deck_z(y) + 0.01), mat='stone', tint=LIME_DK)
    # the advanced tower beyond the moat
    b.box((0.21, 0.17, 0.30), (0, ya + 0.075, 0.12), mat='stone', tint=LIME_LT, bev=0.006)
    b.box((0.225, 0.185, 0.016), (0, ya + 0.075, 0.265), mat='stone', tint=LIME_DK, bev=0.003)
    corbels(b, (-0.09, ya + 0.16), (0.09, ya + 0.16), 0.25, (0, 1), 8, LIME_DK)
    for yy in (ya - 0.009, ya + 0.159):
        merlons(b, (-0.1, yy), (0.1, yy), 0.27, 0.012, LIME_LT, w=0.016, h=0.02, pitch=0.03)
    for s in (-1, 1):
        merlons(b, (s * 0.1, ya - 0.009), (s * 0.1, ya + 0.159), 0.27, 0.012, LIME_LT, w=0.016, h=0.02, pitch=0.03)
    opening(b, 0.06, 0.11, (0, ya + 0.16, -0.02), '+y', pointed=True)
    b.box((0.02, 0.006, 0.03), (0, ya + 0.163, 0.18), mat='light')
    for s in (-1, 1):
        opening(b, 0.012, 0.03, (s * 0.105, ya + 0.075, 0.16), '+x' if s > 0 else '-x')
    # inside on the plateau: the Great Mosque's square minaret, Abraham's mosque, barracks, trees
    dz = 0.14
    mx, my = -0.12, -0.06
    b.box((0.056, 0.056, 0.27), (mx, my, 0.40 + dz), mat='stone', tint=LIME_LT, bev=0.003)
    for z in (0.47, 0.50):
        b.box((0.064, 0.064, 0.008), (mx, my, z + dz), mat='stone', tint=LIME_DK)
    b.box((0.042, 0.042, 0.05), (mx, my, 0.532 + dz), mat='stone', tint=LIME_LT)
    b.box((0.052, 0.052, 0.01), (mx, my, 0.56 + dz), mat='stone', tint=LIME_DK)
    b.tbox((0.034, 0.034, 0.03), (mx, my, 0.58 + dz), top=(0.2, 0.2), mat='stone', tint=LIME)
    for face, c, along, hw in faces4(mx, my, 0.028, 0.028):
        opening(b, 0.012, 0.03, on_face(c, along, 0, 0.47 + dz), face, mat='light', tint=None)
        opening(b, 0.012, 0.022, on_face(c, along, 0, 0.515 + dz), face)
    b.box((0.12, 0.09, 0.055), (0.13, -0.13, 0.297 + dz), mat='stone', tint=LIME_LT, bev=0.003)
    b.cyl(0.042, 0.02, (0.13, -0.13, 0.334 + dz), seg=14, mat='stone', tint=LIME)
    b.dome(0.04, 0.04, 0.045, (0.13, -0.13, 0.344 + dz), seg=18, mat='stone', tint=LIME_LT)
    b.box((0.18, 0.07, 0.04), (-0.12, 0.16, 0.29 + dz), mat='stone', tint=LIME_LT, bev=0.003)
    gable(b, 0.18, 0.07, 0.02, (-0.12, 0.16, 0.31 + dz), tint=(0.62, 0.40, 0.28))
    for x, y in ((-0.25, -0.12), (0.2, 0.14), (-0.3, 0.05), (0.28, -0.1)):
        tree(b, x, y, 0.41, r=0.025, h=0.05)


# =====================================================================================================
# حماة: the norias: the base (river, quays, aqueduct, towers) and the wheels as separate objects
# =====================================================================================================
NORIA_W = 1.30
NORIA_WHEELS = ((-0.40, 0.30), (0.07, 0.20), (0.43, 0.25))     # (x, radius) in units
NORIA_WY = 0.11                                                 # the wheels' plane (builder y)
NORIA_WATER = 0.03


def build_norias_base(b):
    W = NORIA_W
    yN, yS = -0.24, 0.40
    blm.plinth(b, W + 0.04, yS - yN + 0.04, top=0.0, tint=SOIL_DK)
    b.push(mat4((0, (yN + yS) / 2 - 0.08, 0)))
    D = yS - yN
    ry0, ry1 = 0.0, 0.26                        # the river between the quays (pushed frame)
    b.box((W, ry1 - ry0 + 0.02, NORIA_WATER + 0.02), (0, (ry0 + ry1) / 2, NORIA_WATER / 2 - 0.01), mat='stone',
          tint=WATER)
    for x0 in (-0.16, 0.26):                    # weirs and their white water
        b.box((0.008, ry1 - ry0, 0.012), (x0, (ry0 + ry1) / 2, NORIA_WATER + 0.002), rot=(0, 0, 18), mat='stone',
              tint=(0.70, 0.66, 0.58))
        b.box((0.03, ry1 - ry0 - 0.02, 0.002), (x0 + 0.028, (ry0 + ry1) / 2, NORIA_WATER + 0.001), rot=(0, 0, 18),
              mat='stone', tint=WATER_LT)
    # quays: dressed stone walls, courses, the banks behind them
    for s, y0, y1 in ((-1, -D / 2, ry0), (1, ry1, D / 2 + 0.08)):
        b.box((W, y1 - y0, 0.045), (0, (y0 + y1) / 2, 0.0225), mat='stone', tint=SOIL, bev=0.003)
        qy = y1 if s < 0 else y0
        b.box((W, 0.016, 0.048), (0, qy, 0.024), mat='stone', tint=LIME, bev=0.002)
        for k in range(1, 3):
            b.box((W, 0.018, 0.003), (0, qy, 0.014 * k + 0.008), mat='stone', tint=LIME_DK)
    b.box((W, 0.03, 0.002), (0, D / 2 - 0.0, 0.046), mat='stone', tint=PAVING)
    # the aqueduct along the north bank on open pointed arches, the channel on top
    ay = -0.06
    span, h = 1.24, 2 * max(r for _, r in NORIA_WHEELS) - 0.02
    arches = 8
    pitch = span / arches
    for i in range(arches):
        c = -span / 2 + (i + 0.5) * pitch
        poly = spandrel_poly(c, pitch, pitch - 0.045, h - 0.15, h - 0.04, h - 0.04, pointed=True, n=8)
        b.extrude(poly, 0.06, axis='y', offset=ay, loc=(0, 0, 0.04), mat='stone', tint=LIME)
        b.box((0.05, 0.068, 0.016), (c - pitch / 2, ay, 0.05), mat='stone', tint=LIME_DK)       # pier bases
    b.box((span + 0.02, 0.07, 0.012), (0, ay, h + 0.006), mat='stone', tint=LIME_LT, bev=0.002)
    for s in (-1, 1):
        b.box((span, 0.008, 0.016), (0, ay + s * 0.03, h + 0.02), mat='stone', tint=LIME_LT)
    b.box((span, 0.05, 0.004), (0, ay, h + 0.014), mat='stone', tint=WATER)
    for i in range(arches + 1):                                    # string course
        b.box((0.004, 0.064, 0.006), (-span / 2 + i * pitch, ay, h - 0.03), mat='stone', tint=LIME_DK)
    for i in range(5):
        b.box((0.012, 0.012, 0.012), (-0.5 + i * 0.25, ay, h + 0.034), mat='light')
    # the band above the arch crowns (crown at h - 0.11): coursed ashlar on both faces, each course a hair proud
    # of the wall with alternating light/mid limestone, staggered vertical joints, a profiled string course
    # over the crowns and a stepped cornice under the channel (owner: "stone courses on the blank parapet band")
    rng = random.Random(611)
    z0, z1 = h - 0.105, h - 0.012
    nc = 5
    ch = (z1 - z0) / nc
    for k in range(nc):
        zc = z0 + (k + 0.5) * ch
        tint = LIME_LT if k % 2 else (0.88, 0.72, 0.50)
        b.box((span, 0.0635, ch - 0.0016), (0, ay, zc), mat='stone', tint=tint)
        blk = rng.uniform(0.05, 0.075)
        x = -span / 2 + (blk * 0.5 if k % 2 else 0.0)
        while x < span / 2 - 0.01:
            x += blk * rng.uniform(0.85, 1.15)
            if x < span / 2 - 0.01:
                for sd in (-1, 1):
                    b.box((0.0018, 0.002, ch - 0.0016), (x, ay + sd * 0.0322, zc), mat='stone', tint=LIME_DK)
    # profiled string course just above the arch crowns: a fillet, a projecting band and a chamfered drip, run
    # the full length on both faces (r01's per-arch hood mouldings read as V-struts at this distance)
    zs = h - 0.108
    for dz, proud, hgt, tint in ((-0.004, 0.0015, 0.003, LIME_DK), (0.0, 0.0045, 0.005, LIME_LT),
                                 (0.004, 0.0025, 0.0025, LIME)):
        b.box((span + 0.006, 0.06 + 2 * proud, hgt), (0, ay, zs + dz), mat='stone', tint=tint)
    # stepped cornice under the channel: three tiers, each further out (a cavetto read as steps)
    for k, (proud, hgt, tint) in enumerate(((0.002, 0.004, LIME), (0.0045, 0.004, LIME_LT),
                                            (0.007, 0.005, LIME_LT))):
        b.box((span + 0.006 + 2 * proud, 0.06 + 2 * proud, hgt), (0, ay, h - 0.016 + k * 0.0045), mat='stone',
              tint=tint)
    # each wheel's stone tower from the aqueduct to the wheel, and a slim pier in the river in front
    for x, r in NORIA_WHEELS:
        zc = r - 0.012
        t0, t1 = ay + 0.03, NORIA_WY - 0.04
        top = min(zc + r * 0.65, h)
        b.box((0.08, t1 - t0, top), (x, (t0 + t1) / 2, top / 2), mat='stone', tint=LIME_LT, bev=0.003)
        b.box((0.09, t1 - t0 + 0.008, 0.01), (x, (t0 + t1) / 2, top), mat='stone', tint=LIME_DK)
        b.box((0.03, t1 - t0 + 0.02, 0.02), (x, (t0 + t1) / 2 + 0.01, top + 0.012), mat='stone', tint=WATER)
        opening(b, 0.024, 0.05, (x, t1, top * 0.3), '+y', tint=DARK)
        b.box((0.024, 0.03, zc), (x, NORIA_WY + 0.06, zc / 2), mat='stone', tint=LIME, bev=0.002)
    # the mill house and poplars on the south bank
    b.box((0.12, 0.07, 0.05), (0.56, D / 2 + 0.02, 0.07), mat='stone', tint=LIME_LT, bev=0.003)
    b.tbox((0.13, 0.08, 0.025), (0.56, D / 2 + 0.02, 0.1075), top=(0.6, 0.2), mat='stone', tint=(0.62, 0.40, 0.28))
    for x in (-0.6, -0.42, -0.24, -0.06, 0.12, 0.3):
        tree(b, x, D / 2 + 0.03, 0.045, r=0.02, h=0.08, poplar=True, tint=TREE if int(x * 20) % 2 else TREE_DK)
    b.pop()


def noria_wheel(r, depth=0.06):
    """One noria, its axle along Y through the origin: two rims of bent timbers and an inner ring, sixteen spokes
    a side, the cross-ties between the rims, thirty-two paddles with a water box on every other one, the hub."""
    def fn(b):
        n = 32
        rims = (-depth / 2, depth / 2)
        for yy in rims:
            for rr, th, hh in ((r, 0.012, 0.018), (r * 0.8, 0.008, 0.01)):
                for i in range(n):
                    a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
                    p0 = (rr * math.cos(a0), rr * math.sin(a0))
                    p1 = (rr * math.cos(a1), rr * math.sin(a1))
                    ln = math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + 0.004
                    ang = math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0]))
                    b.box((ln, th, hh), ((p0[0] + p1[0]) / 2, yy, (p0[1] + p1[1]) / 2), rot=(0, -ang, 0),
                          mat='stone', tint=WOOD)
            for i in range(16):                               # spokes: hub to rim, a pair of beams crossing
                a = 2 * math.pi * i / 16
                for da in (-0.05, 0.05):
                    aa = a + da
                    mid = (r * 0.56)
                    b.box((r * 0.86, 0.006, 0.007), (mid * math.cos(a), yy, mid * math.sin(a)),
                          rot=(0, -math.degrees(aa), 0), mat='stone', tint=WOOD_DK)
        for i in range(16):                                   # cross-ties between the rims at the spoke ends
            a = 2 * math.pi * i / 16
            b.box((0.006, depth, 0.006), (r * 0.8 * math.cos(a), 0, r * 0.8 * math.sin(a)), mat='stone',
                  tint=WOOD_DK)
        for i in range(n):                                    # paddles and water boxes
            a = 2 * math.pi * (i + 0.5) / n
            rr = r - 0.004
            b.box((0.026, depth + 0.004, 0.004), (rr * math.cos(a), 0, rr * math.sin(a)),
                  rot=(0, -math.degrees(a), 0), mat='stone', tint=(0.30, 0.19, 0.10))
            if i % 2 == 0:
                rb = r + 0.008
                b.box((0.016, depth - 0.006, 0.014), (rb * math.cos(a + 0.04), 0, rb * math.sin(a + 0.04)),
                      rot=(0, -math.degrees(a) + 90, 0), mat='stone', tint=(0.28, 0.18, 0.09))
        b.cyl(r * 0.14, depth + 0.012, (0, 0, 0), axis='y', seg=8, mat='stone', tint=WOOD_DK)
        for i in range(8):
            a = 2 * math.pi * i / 8
            b.box((r * 0.2, depth + 0.004, 0.006), (r * 0.17 * math.cos(a), 0, r * 0.17 * math.sin(a)),
                  rot=(0, -math.degrees(a), 0), mat='stone', tint=WOOD)
        b.cyl(0.014, depth + 0.13, (0, 0, 0), axis='y', seg=10, mat='stone', tint=(0.28, 0.18, 0.09))
    return fn


def place_norias(x, y, heading, coll):
    """Base and three wheels (objects 'NoriaWheel_k', origin on the axle, local Y = axle) at (x, y)."""
    base = tw.place(lm_mesh('norias_base', build_norias_base, 'norias'), 'Norias', x, y, heading, coll=coll)
    z0 = tw.ground_z(x, y)
    D = 0.64
    wheels = []
    for k, (wx, r) in enumerate(NORIA_WHEELS):
        me = lm_mesh('noria_wheel_%d' % k, noria_wheel(r), 'norias', ao=0.03)
        # the wheel's centre in the builder frame: base push (0, (yN + yS)/2 - 0.08) + NORIA_WY, at zc
        local = (wx, (-0.24 + 0.40) / 2 - 0.08 + NORIA_WY, r - 0.012)
        p = to_world(x, y, heading, local)
        ob = bpy.data.objects.new('NoriaWheel_%d' % k, me)
        ob.location = (p.x, p.y, z0 + p.z)
        ob.rotation_euler = (0, 0.21 * k, -math.radians(heading))   # each at its own turn
        tw.link(ob, coll)
        wheels.append(ob)
    return base, wheels


# =====================================================================================================
# دمشق: the Umayyad mosque, extended
# =====================================================================================================
def balusters(b, cx, cy, r, z, n, h=0.012, tint=LIME_LT, seg=8):
    for i in range(n):
        a = 2 * math.pi * i / n
        b.box((0.003, 0.003, h), (cx + r * math.cos(a), cy + r * math.sin(a), z + h / 2), mat='stone', tint=tint)
    b.cyl(r + 0.002, 0.003, (cx, cy, z + h + 0.0015), seg=seg, mat='stone', tint=tint)


def corbel_rings(b, cx, cy, r0, r1, z0, z1, n=3, tint=LIME, seg=8):
    """Stacked rings widening upward under a balcony (muqarnas read at miniature size)."""
    for k in range(n):
        f = (k + 0.5) / n
        b.cyl(r0 + (r1 - r0) * f, (z1 - z0) / n, (cx, cy, z0 + (z1 - z0) * f), seg=seg, mat='stone',
              tint=LIME_DK if k % 2 else tint)


def build_umayyad_plus(b):
    blm.build_umayyad(b)
    X, Y = 0.72, 0.46
    hall0, hall1 = -Y, -0.1
    ah = 0.12
    # columns in front of the courtyard arcades' piers (front: 14 bays, sides: 6)
    x0, x1, nb = -X + 0.08, X - 0.08, 14
    pitch = (x1 - x0) / nb
    for i in range(nb + 1):
        x = x0 + i * pitch
        b.cyl(0.006, ah * 0.6, (x, Y - 0.078, 0.022 + ah * 0.3), seg=8, mat='stone', tint=MARBLE)
        b.box((0.016, 0.01, 0.008), (x, Y - 0.078, 0.022 + ah * 0.62), mat='stone', tint=LIME_DK)
    for s in (-1, 1):
        y0, y1, nb2 = hall1 + 0.01, Y - 0.08, 6
        p2 = (y1 - y0) / nb2
        for i in range(nb2 + 1):
            y = y0 + i * p2
            b.cyl(0.006, ah * 0.6, (s * (X - 0.078), y, 0.022 + ah * 0.3), seg=8, mat='stone', tint=MARBLE)
    # the gold mosaic frieze over the arcades (inner faces), and the transept's upper arcade
    b.box((2 * X - 0.16, 0.003, 0.016), (0, Y - 0.0715, 0.022 + ah * 0.66), mat='stone', tint=GOLD)
    for s in (-1, 1):
        b.box((0.003, Y - hall1 - 0.09, 0.016), (s * (X - 0.0715), (Y + hall1) / 2 - 0.01, 0.022 + ah * 0.66),
              mat='stone', tint=GOLD)
    b.box((0.2, 0.004, 0.05), (0, hall1 + 0.0305, 0.12), mat='stone', tint=GOLD)
    for x in (-0.072, 0.072):
        b.cyl(0.006, 0.13, (x, hall1 + 0.04, 0.085), seg=8, mat='stone', tint=MARBLE)
    for x in (-0.036, 0.036):
        b.cyl(0.005, 0.12, (x, hall1 + 0.04, 0.08), seg=8, mat='stone', tint=MARBLE)
    # stepped merlons along the outer walls' tops (the courtyard's three sides and the hall's eaves)
    zt = 0.02 + ah + 0.012
    merlons(b, (-X, Y - 0.004), (X, Y - 0.004), zt, 0.008, LIME_LT, w=0.012, h=0.014, pitch=0.026)
    for s in (-1, 1):
        merlons(b, (s * (X - 0.004), hall1), (s * (X - 0.004), Y), zt, 0.008, LIME_LT, w=0.012, h=0.014, pitch=0.026)
        merlons(b, (s * (X - 0.004), hall0), (s * (X - 0.004), hall1), 0.17, 0.008, LIME_LT, w=0.012, h=0.014,
                pitch=0.026)
    merlons(b, (-X, hall0 + 0.004), (X, hall0 + 0.004), 0.17, 0.008, LIME_LT, w=0.012, h=0.014, pitch=0.026)
    # lead ridge rolls along the three gables
    d = (hall1 - hall0) / 3
    for k in range(3):
        b.box((2 * X - 0.02, 0.006, 0.006), (0, hall0 + d * (k + 0.5), 0.02 + 0.15 + 0.05), mat='stone', tint=LEAD)
    # dome of the eagle: ribs and a drum cornice
    cy = (hall0 + hall1) / 2 + 0.03
    for i in range(8):
        a = 2 * math.pi * i / 8
        b.box((0.008, 0.008, 0.085), (0.089 * math.cos(a), cy + 0.089 * math.sin(a), 0.30), mat='stone', tint=LIME_DK)
    # minarets: galleries with balusters, corbel rings, finials
    bx, by = 0.0, Y - 0.035                                                  # the Bride
    corbel_rings(b, bx, by, 0.034, 0.05, 0.30, 0.322, n=3)
    for face, c, along, hw in faces4(bx, by, 0.048, 0.048):
        for k in range(-3, 4):
            p = on_face(c, along, k * 0.013, 0)
            b.box((0.003, 0.003, 0.012), (p[0], p[1], 0.341), mat='stone', tint=LIME_LT)
    b.box((0.1, 0.1, 0.003), (bx, by, 0.348), mat='stone', tint=LIME_LT)
    b.cyl(0.002, 0.03, (bx, by, 0.54), seg=6, mat='stone', tint=GOLD)
    b.dome(0.006, 0.006, 0.008, (bx, by, 0.553), seg=8, mat='stone', tint=GOLD)
    jx, jy = X - 0.06, hall0 + 0.06                                          # Jesus
    corbel_rings(b, jx, jy, 0.04, 0.058, 0.37, 0.38, n=2)
    balusters(b, jx, jy, 0.052, 0.396, 16)
    balusters(b, jx, jy, 0.044, 0.506, 12)
    qx, qy = -(X - 0.06), hall0 + 0.06                                       # Qaitbay
    corbel_rings(b, qx, qy, 0.046, 0.06, 0.30, 0.32, n=4)
    corbel_rings(b, qx, qy, 0.036, 0.05, 0.43, 0.445, n=2)
    balusters(b, qx, qy, 0.058, 0.336, 16)
    balusters(b, qx, qy, 0.048, 0.459, 12)
    for z in (0.36, 0.40):
        for face in range(8):
            a = 2 * math.pi * (face + 0.5) / 8
            b.box((0.008, 0.003, 0.022), (qx + 0.037 * math.cos(a), qy + 0.037 * math.sin(a), z),
                  rot=(0, 0, math.degrees(a) + 90), mat='stone', tint=DARK)
    # courtyard: the marble pavement's darker border and a few lamps on posts
    for s in (-1, 1):
        b.box((0.006, Y - hall1 - 0.08, 0.002), (s * (X - 0.09), (Y + hall1) / 2, 0.033), mat='stone', tint=PALE)


# =====================================================================================================
# حمص: the clock tower and its square's buildings
# =====================================================================================================
def build_clock_plus(b):
    blm.build_clock(b)
    # clock-face hour marks and the gallery's corbels
    for face, c, along, hw in faces4(0, 0, 0.075, 0.075):
        axis = 'x' if along == 'y' else 'y'
        x, y = c
        s = 1 if face[0] == '+' else -1
        dx, dy = (s, 0) if axis == 'x' else (0, s)
        for k in range(12):
            a = 2 * math.pi * k / 12
            u, v = 0.046 * math.cos(a), 0.046 * math.sin(a)
            if axis == 'y':
                b.box((0.003, 0.003, 0.006), (x + u, y + dy * 0.0115, 0.92 + v), mat='stone', tint=DARK)
            else:
                b.box((0.003, 0.003, 0.006), (x + dx * 0.0115, y + u, 0.92 + v), mat='stone', tint=DARK)
    for face, c, along, hw in faces4(0, 0, 0.09, 0.09):
        for k in range(-3, 4):
            p = on_face(c, along, k * 0.024, 0)
            b.box((0.01, 0.01, 0.012), (p[0], p[1], 0.788), mat='stone', tint=LIME_DK)
    # lantern columns
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.cyl(0.005, 0.07, (sx * 0.046, sy * 0.046, 1.05), seg=8, mat='stone', tint=LIME_LT)


HOMS_RANGE = (-25, 205)    # the arc of blocks round the square (degrees, builder frame)


def build_homs_square(b):
    """Low city blocks round Clock Square, open toward the viewer (-Y): two to four storeys, basalt-banded
    stone fronts and plastered concrete, shop shutters, balconies, rooftop water tanks, lit windows."""
    rng = random.Random(1201)
    R0 = 1.42
    for k in range(17):
        a = math.radians(-20 + k * 13.0)          # from the east (right) round the back to the west
        if not (HOMS_RANGE[0] <= math.degrees(a) <= HOMS_RANGE[1]):
            continue
        r = R0 + rng.uniform(0, 0.25)
        cx, cy = r * math.cos(a), r * math.sin(a)
        w = rng.uniform(0.24, 0.36)
        dpt = rng.uniform(0.2, 0.3)
        floors = rng.randint(2, 4)
        fh = 0.11
        h = 0.03 + floors * fh
        ang = math.degrees(a) - 90                 # front (local -y) toward the square's centre
        stone = rng.random() < 0.5
        tint = PALE if stone else rng.choice([CONCRETE, WHITE, (0.78, 0.72, 0.62)])
        b.push(mat4((cx, cy, 0), (0, 0, ang)))
        b.box((w, dpt, h), (0, 0, h / 2), mat='stone', tint=tint, bev=0.004)
        b.box((w + 0.01, dpt + 0.01, 0.012), (0, 0, h + 0.006), mat='stone', tint=CONCRETE_DK)
        fy = -dpt / 2                              # the front face looks to -y (toward the square centre)
        # ground floor: shop shutters and a fascia
        nb = max(2, int(w / 0.07))
        for i in range(nb):
            x = -w / 2 + (i + 0.5) * w / nb
            lit = rng.random() < 0.35
            b.box((w / nb - 0.012, 0.004, 0.06), (x, fy - 0.002, 0.045), mat='light' if lit else 'stone',
                  tint=None if lit else (0.22, 0.22, 0.24))
        b.box((w, 0.012, 0.012), (0, fy - 0.006, 0.083), mat='stone', tint=BASALT_DK)
        for f in range(1, floors):
            z = 0.03 + f * fh + 0.04
            nw = max(2, int(w / 0.06))
            for i in range(nw):
                x = -w / 2 + (i + 0.5) * w / nw
                lit = rng.random() < 0.3
                b.box((0.02, 0.004, 0.04), (x, fy - 0.002, z), mat='light' if lit else 'stone',
                      tint=None if lit else DARK)
            if stone:
                b.box((w + 0.002, dpt + 0.002, 0.012), (0, 0, 0.03 + f * fh), mat='stone', tint=BASALT)
            if rng.random() < 0.5:                 # a balcony with its rail
                b.box((w * 0.6, 0.03, 0.006), (0, fy - 0.015, z - 0.025), mat='stone', tint=CONCRETE)
                b.box((w * 0.6, 0.003, 0.016), (0, fy - 0.029, z - 0.014), mat='stone', tint=STEEL)
        for i in range(rng.randint(1, 3)):         # rooftop water tanks
            b.cyl(0.016, 0.03, (rng.uniform(-w / 3, w / 3), rng.uniform(-dpt / 4, dpt / 4), h + 0.027), seg=10,
                  mat='stone', tint=(0.25, 0.27, 0.3))
        b.pop()
    for k in range(10):                            # street lamps on the square's edge
        a = math.radians(-20 + k * 23)
        r = 1.12
        blm.lamp_post(b, r * math.cos(a), r * math.sin(a), 0.0, h=0.12)


# =====================================================================================================
# صيدنايا: the walls and the gate
# =====================================================================================================
def build_saydnaya_plus(b):
    blm.build_saydnaya(b)
    X, Y = 0.68, 0.62
    wh, wt, gap = 0.065, 0.022, 0.12
    runs = [((-X, -Y), (X, -Y)), ((-X, -Y), (-X, Y)), ((X, -Y), (X, Y)),
            ((-X, Y), (-gap / 2 - 0.045, Y)), ((gap / 2 + 0.045, Y), (X, Y))]
    for (x0, y0), (x1, y1) in runs:
        ln = math.hypot(x1 - x0, y1 - y0)
        ang = math.degrees(math.atan2(y1 - y0, x1 - x0))
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        b.box((ln + wt + 0.006, wt + 0.008, 0.008), (mx, my, 0.02 + wh + 0.002), rot=(0, 0, ang), mat='stone',
              tint=CONCRETE_DK)                                                  # coping
        # razor wire: coils along the top on short posts
        nring = int(ln / 0.011)
        for i in range(nring):
            t = (i + 0.5) / nring
            px, py = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            torus(b, 0.009, 0.0012, (px, py, 0.02 + wh + 0.016), rot=(90, 12 * (i % 3), ang + 90), mat='metal',
                  tint=(0.5, 0.5, 0.5), u=10, v=4)
        for i in range(int(ln / 0.06) + 1):
            t = i / max(1, int(ln / 0.06))
            px, py = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            b.box((0.003, 0.003, 0.03), (px, py, 0.02 + wh + 0.012), mat='metal', tint=STEEL)
    # gate pillars' caps, floodlight poles each side of the gate, the guard booth
    for s in (-1, 1):
        b.box((0.055, 0.055, 0.012), (s * (gap / 2 + 0.022), Y, 0.136), mat='stone', tint=CONCRETE_DK, bev=0.002)
        px = s * (gap / 2 + 0.09)
        b.cyl(0.004, 0.2, (px, Y + 0.04, 0.12), seg=8, mat='metal', tint=STEEL)
        b.box((0.03, 0.012, 0.004), (px - s * 0.01, Y + 0.04, 0.22), mat='metal', tint=STEEL)
        b.box((0.012, 0.008, 0.008), (px - s * 0.02, Y + 0.036, 0.215), mat='light')
    # the road to the gate: asphalt with kerbs
    b.box((0.09, 0.3, 0.004), (0.0, Y + 0.15, 0.02), mat='tx_asphalt', tint=(0.55, 0.55, 0.55))
    for s in (-1, 1):
        b.box((0.008, 0.3, 0.008), (s * 0.049, Y + 0.15, 0.022), mat='stone', tint=CONCRETE)
    # stains of rust and seep under the wire are in the concrete set


def gate_leaf2(d):
    """One leaf of the prison gate (hinged at the origin, reaching along X toward d): a steel frame, vertical bars,
    a diagonal brace, a bottom plate, studs."""
    def build(b):
        W, H, z0 = 0.058, 0.085, 0.02
        for zz in (z0 + 0.003, z0 + H - 0.003, z0 + H * 0.5):
            b.box((W, 0.01, 0.006), (d * W / 2, 0, zz), mat='metal', tint=STEEL)
        for xx in (0.003, W - 0.003):
            b.box((0.006, 0.01, H), (d * xx, 0, z0 + H / 2), mat='metal', tint=STEEL)
        for k in range(6):
            b.box((0.003, 0.006, H), (d * (0.009 + k * 0.008), 0, z0 + H / 2), mat='metal', tint=(0.16, 0.16, 0.17))
        ang = math.degrees(math.atan2(H * 0.45, W))
        b.box((math.hypot(W, H * 0.45), 0.008, 0.005), (d * W / 2, 0.002, z0 + H * 0.25), rot=(0, d * -ang, 0),
              mat='metal', tint=STEEL)
        b.box((W, 0.012, 0.024), (d * W / 2, 0, z0 + 0.012), mat='metal', tint=(0.2, 0.19, 0.18))
        for k in range(5):
            b.cyl(0.0018, 0.003, (d * (0.006 + k * 0.011), 0.007, z0 + 0.012), axis='y', seg=6, mat='metal',
                  tint=(0.35, 0.35, 0.35))
    return build


# =====================================================================================================
# Vehicles: detail on top of the diorama's builders (metres, +Y forward)
# =====================================================================================================
def track_links(b, x, width, y0, r0, y1, r1, pitch=0.16):
    """Track shoes round the whole run (the diorama's track only ribs the bottom run): top run and the ends."""
    n = int((y1 - y0) / pitch)
    for i in range(n + 1):
        y = y0 + (y1 - y0) * i / n
        b.box((width + 0.03, 0.07, 0.04), (x, y, max(r0, r1) * 2 + 0.005), mat='metal')
        b.box((0.05, 0.05, 0.06), (x, y, max(r0, r1) * 2 + 0.03), mat='metal')            # guide horns
    for yc, rr, sgn in ((y1, r1, 1), (y0, r0, -1)):
        for k in range(1, 6):
            a = -math.pi / 2 + math.pi * k / 6
            b.box((width + 0.03, 0.07, 0.04), (x, yc + sgn * rr * math.cos(a) * 1.02, rr + rr * math.sin(a) * 1.02),
                  rot=(-sgn * math.degrees(a), 0, 0), mat='metal')


def tow_cable(b, x, y0, y1, z):
    b.cyl(0.035, abs(y1 - y0), (x, (y0 + y1) / 2, z), axis='y', seg=8, mat='metal')
    for y in (y0, y1):
        b.cyl(0.05, 0.08, (x, y, z), axis='x', seg=8, mat='metal')


def grab_rail(b, p0, p1, z, h=0.08):
    ln = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    ang = math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0]))
    b.box((ln, 0.03, 0.03), ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, z + h), rot=(0, 0, ang), mat='metal')
    for p in (p0, p1):
        b.box((0.03, 0.03, h), (p[0], p[1], z + h / 2), mat='metal')


def build_t72_plus(b):
    bmod.build_t72(b)
    for x in (-1.48, 1.48):
        track_links(b, x, 0.58, -3.25, 0.36, 3.1, 0.38)
        tow_cable(b, x * 0.82, -2.6, 1.2, 0.9)
    # unditching log across the rear, spare track links on the hull side
    b.cyl(0.13, 2.6, (0, -3.62, 1.62), axis='x', seg=10, tint=(0.45, 0.35, 0.25))
    for k in range(4):
        b.box((0.5, 0.18, 0.05), (1.2, 1.9 - k * 0.2, 0.98), mat='metal')
    # fender boxes
    for y in (-1.2, -0.2, 0.8):
        b.box((0.5, 0.7, 0.32), (-1.5, y, 1.0), bev=0.03)
    # turret: smoke dischargers (four a side), the open commander's hatch, periscopes, grab rails
    b.push(mat4((0, 0.3, 0), scale=(1.12, 1.12, 1.0)))
    for s in (-1, 1):
        for k in range(4):
            a = math.radians(s * (38 + k * 9))
            b.cyl(0.05, 0.28, (math.sin(a) * 1.18, 0.3 + math.cos(a) * 1.18, 1.98), axis='y', seg=8, mat='metal',
                  rot=(-90 + 25, 0, -math.degrees(a)))
    b.cyl(0.3, 0.05, (-0.5, -0.18, 2.42), seg=16, rot=(70, 0, 0), bev=0.01)                # hatch lid, open
    for a in range(5):
        aa = math.radians(-40 + a * 20)
        b.box((0.08, 0.05, 0.08), (-0.5 + math.sin(aa) * 0.28, 0.1 + math.cos(aa) * 0.28, 2.3), mat='glass')
    grab_rail(b, (-0.9, -0.6), (-0.9, 0.4), 1.78)
    grab_rail(b, (0.9, -0.6), (0.9, 0.4), 1.78)
    b.pop()
    if T72_PLUS2['on']:
        t72_plus2(b)


T72_PLUS2 = {'on': False}


def t72_plus2(b):
    """Second detail pass on the T-72 (owner: 'simple and blocky'): applique hull plates with raised edges,
    tyre and hub detail on the road wheels, idler and sprocket teeth, driver's and loader's hatches with hinges,
    tow hooks and shackles, headlamp guards, straps on the fuel drums, jerrycans and a tarp roll, a thicker
    antenna base and a second whip. Metres, +Y forward, the hull centre at the origin."""
    wheels = [2.45 - i * 1.01 for i in range(6)]
    for side in (-1, 1):
        xo = side * (1.48 + 0.29 + 0.02)
        for wy in wheels:
            # rubber tyre ring (dark) and six hub bolts round the cap
            b.cyl(0.37, 0.05, (xo + side * 0.03, wy, 0.39), axis='x', seg=20, tint=(0.16, 0.15, 0.14), bev=0.012)
            for k in range(6):
                a = k * math.pi / 3
                b.cyl(0.022, 0.04, (xo + side * 0.1, wy + math.cos(a) * 0.09, 0.39 + math.sin(a) * 0.09), axis='x',
                      seg=6, mat='metal')
        # sprocket teeth at the rear, idler spokes at the front
        for k in range(10):
            a = k * math.pi / 5
            b.box((0.1, 0.08, 0.1), (xo, -3.25 + math.cos(a) * 0.33, 0.36 + math.sin(a) * 0.33), rot=(math.degrees(a), 0, 0),
                  mat='metal')
        # skirt split into panels: dark joints and a bolt row along the top edge
        for k in range(7):
            y = 3.0 - k * 0.98
            b.box((0.05, 0.05, 0.32), (side * 1.83, y, 0.7), tint=(0.12, 0.11, 0.1))
            b.box((0.05, 0.6, 0.03), (side * 1.83, y - 0.49, 0.84), mat='metal')
        # applique plates on the hull side above the skirt, edges raised
        for y0, ln in ((1.6, 1.4), (0.0, 1.5), (-1.7, 1.4)):
            b.box((0.05, ln, 0.22), (side * 1.2, y0, 1.08), bev=0.02)
            b.box((0.06, ln + 0.04, 0.03), (side * 1.21, y0, 1.2), mat='metal')
        # tow hooks front and back, a shackle on each
        for yy, sg in ((3.42, 1), (-3.55, -1)):
            b.box((0.12, 0.22, 0.2), (side * 0.85, yy, 0.78), mat='metal', bev=0.02)
            b.cyl(0.07, 0.04, (side * 0.85, yy + sg * 0.14, 0.78), axis='x', seg=10, mat='metal')
        # headlamp guards (wire cages) over the lamps
        b.box((0.36, 0.04, 0.04), (side * 0.95, 3.05, 1.36), mat='metal')
        for dx in (-0.16, 0.16):
            b.box((0.03, 0.18, 0.03), (side * 0.95 + dx, 2.98, 1.3), mat='metal')
        # straps on the rear fuel drums
        for dx in (-0.3, 0.3):
            b.cyl(0.335, 0.05, (side * 0.6 + dx, -3.72, 1.2), axis='x', seg=16, mat='metal')
    # driver's hatch on the glacis, its periscope blocks
    b.cyl(0.26, 0.05, (0.0, 2.55, 1.56), seg=16, rot=(-18, 0, 0), bev=0.012)
    b.box((0.08, 0.06, 0.04), (0.0, 2.55, 1.6), mat='metal')
    for dx in (-0.18, 0.18):
        b.box((0.12, 0.06, 0.08), (dx, 2.82, 1.5), mat='glass')
    # jerrycans and a rolled tarp on the rear deck
    for k in range(3):
        b.box((0.18, 0.36, 0.48), (-0.9 + k * 0.22, -3.05, 1.74), bev=0.02, tint=(0.42, 0.40, 0.30))
    b.cyl(0.16, 1.4, (0.55, -2.95, 1.66), axis='x', seg=12, tint=(0.36, 0.34, 0.26), bev=0.03)
    # turret: loader's hatch (closed, hinge), antenna base and a second whip
    b.push(mat4((0, 0.3, 0), scale=(1.12, 1.12, 1.0)))
    b.cyl(0.28, 0.05, (0.48, -0.1, 2.15), seg=16, bev=0.012)
    b.box((0.3, 0.06, 0.06), (0.48, -0.36, 2.17), mat='metal')
    b.cyl(0.07, 0.14, (-0.2, -0.5, 1.98), seg=10, mat='metal')
    b.cyl(0.07, 0.14, (0.25, -0.62, 1.98), seg=10, mat='metal')
    b.cyl(0.03, 1.6, (0.25, -0.62, 2.8), seg=6, mat='metal')
    b.pop()


T55_PLUS2 = {'on': False}


def t55_plus2(b):
    """Second detail pass on the T-55 (owner: real detail, a real T-55 silhouette): starfish road wheels (five
    spokes, rubber tyre, hub cap) on the five wheels a side, sprocket teeth and idler, weld seams on the hull
    joints, the turret ring collar, the DShK on the loader's mount (receiver, finned barrel, flash hider, ammo
    box, cradle post), a snorkel stowed on the turret rear, the commander's vision blocks, the driver's hatch,
    straps on the fender tanks, the exhaust on the left fender, tow hooks and lamp guards. Metres, +Y forward."""
    wheels = [2.2, 1.0, 0.0, -1.0, -2.0]
    for side in (-1, 1):
        xo = side * (1.37 + 0.29 + 0.02)
        face = xo + side * 0.055
        for wy in wheels:
            b.cyl(0.41, 0.06, (xo + side * 0.02, wy, 0.44), axis='x', seg=22, tint=(0.15, 0.14, 0.13), bev=0.015)
            b.cyl(0.33, 0.03, (face, wy, 0.44), axis='x', seg=20, bev=0.01)
            for k in range(5):                                   # the starfish: five pressed spokes
                a = k * 2 * math.pi / 5 + math.pi / 2
                b.box((0.04, 0.09, 0.26), (face + side * 0.02, wy + math.cos(a) * 0.17, 0.44 + math.sin(a) * 0.17),
                      rot=(math.degrees(a) - 90, 0, 0), bev=0.012)
            b.cyl(0.11, 0.06, (face + side * 0.03, wy, 0.44), axis='x', seg=12, mat='metal', bev=0.015)
            b.cyl(0.05, 0.04, (face + side * 0.07, wy, 0.44), axis='x', seg=8, mat='metal')
        for k in range(13):                                      # rear drive sprocket teeth
            a = k * 2 * math.pi / 13
            b.box((0.1, 0.07, 0.09), (xo, -2.95 + math.cos(a) * 0.37, 0.42 + math.sin(a) * 0.37),
                  rot=(math.degrees(a), 0, 0), mat='metal')
        for k in range(6):                                       # front idler spokes
            a = k * math.pi / 3
            b.box((0.04, 0.06, 0.3), (xo + side * 0.06, 2.85 + math.cos(a) * 0.15, 0.45 + math.sin(a) * 0.15),
                  rot=(math.degrees(a) - 90, 0, 0), mat='metal')
        # weld seam along the hull's upper side edge, and the fender support brackets
        b.cyl(0.018, 5.0, (side * 1.08, -0.4, 1.465), axis='y', seg=6, mat='metal')
        for y in (2.0, 0.8, -0.6, -2.0):
            b.box((0.3, 0.04, 0.12), (side * 1.2, y, 0.92), mat='metal')
        # straps over the fender tanks and bins (right fender) / the exhaust (left fender, rear)
        if side > 0:
            for y in (0.6, -0.3, -1.2):
                for dy in (-0.22, 0.22):
                    b.box((0.54, 0.04, 0.38), (1.38, y + dy, 1.19), mat='metal')
        else:
            b.box((0.36, 0.5, 0.2), (-1.38, -2.3, 1.1), tint=(0.12, 0.1, 0.09), bev=0.03)
            b.box((0.42, 0.06, 0.24), (-1.38, -2.58, 1.1), tint=(0.08, 0.07, 0.06))
        # tow hooks front and back, with shackles
        for yy, sg in ((3.12, 1), (-3.15, -1)):
            b.box((0.12, 0.2, 0.18), (side * 0.75, yy, 0.72), mat='metal', bev=0.02)
            b.cyl(0.07, 0.04, (side * 0.75, yy + sg * 0.12, 0.72), axis='x', seg=10, mat='metal')
    # weld seams across the glacis top and nose joints
    b.cyl(0.02, 2.16, (0, 2.15, 1.45), axis='x', seg=6, mat='metal')
    b.cyl(0.02, 2.16, (0, 3.15, 0.92), axis='x', seg=6, mat='metal')
    # lamp guard on the left headlight, driver's hatch (front left of the hull roof)
    b.box((0.3, 0.04, 0.04), (-0.75, 2.75, 1.42), mat='metal')
    for dx in (-0.13, 0.13):
        b.box((0.03, 0.16, 0.03), (-0.75 + dx, 2.68, 1.36), mat='metal')
    b.cyl(0.25, 0.05, (-0.62, 1.95, 1.47), seg=16, bev=0.012)
    b.box((0.08, 0.3, 0.04), (-0.62, 1.7, 1.49), mat='metal')
    # turret ring collar; snorkel stowed across the turret rear on two brackets
    b.cyl(1.16, 0.07, (0, 0.55, 1.47), seg=32, bev=0.02)
    b.cyl(0.11, 1.5, (0, -0.72, 1.78), axis='x', seg=12, bev=0.02)
    for x in (-0.5, 0.5):
        b.box((0.06, 0.16, 0.16), (x, -0.62, 1.74), mat='metal')
    b.cyl(0.13, 0.06, (0.75, -0.72, 1.78), axis='x', seg=12, mat='metal')
    # commander's cupola vision blocks and its hatch hinge
    for k in range(5):
        a = math.radians(-60 + k * 30)
        b.box((0.1, 0.05, 0.07), (-0.45 + math.sin(a) * 0.29, 0.25 + math.cos(a) * 0.29, 2.27),
              rot=(0, 0, -math.degrees(a)), mat='glass')
    b.box((0.26, 0.06, 0.06), (-0.45, 0.0, 2.36), mat='metal')
    # the DShK on the loader's ring: cradle post, receiver, finned barrel, flash hider, ammunition box
    b.cyl(0.04, 0.18, (0.45, 0.2, 2.33), seg=8, mat='metal')
    b.box((0.13, 0.42, 0.15), (0.45, 0.32, 2.45), mat='metal', bev=0.015)
    b.cyl(0.03, 1.0, (0.45, 1.0, 2.45), axis='y', seg=8, mat='metal')
    for y in (0.62, 0.7, 0.78):
        b.cyl(0.05, 0.03, (0.45, y, 2.45), axis='y', seg=10, mat='metal')
    b.cyl(0.045, 0.12, (0.45, 1.52, 2.45), axis='y', seg=10, r2=0.06, mat='metal')
    b.box((0.18, 0.14, 0.17), (0.62, 0.3, 2.43), mat='metal', bev=0.012, tint=(0.22, 0.24, 0.16))
    b.box((0.05, 0.12, 0.05), (0.45, 0.15, 2.52), mat='metal')


def build_t55_plus(b):
    bmod.build_t55(b)
    if T55_PLUS2['on']:
        t55_plus2(b)
    for x in (-1.37, 1.37):
        track_links(b, x, 0.58, -2.95, 0.42, 2.85, 0.45)
        tow_cable(b, x * 0.8, -2.4, 1.6, 1.04)
    b.cyl(0.13, 2.5, (0, -3.0, 1.62), axis='x', seg=10, tint=(0.45, 0.35, 0.25))
    for k in range(5):                                                       # spare track on the glacis
        b.box((0.5, 0.16, 0.05), (-0.5 + (k % 2) * 0.55, 2.55 - (k // 2) * 0.18, 1.1), rot=(-25, 0, 0), mat='metal')
    for s in (-1, 1):                                                        # turret grab rails
        grab_rail(b, (s * 0.95, 0.0), (s * 0.95, 1.0), 1.82, h=0.06)
    b.cyl(0.28, 0.05, (0.45, 0.0, 2.45), seg=14, rot=(75, 0, 0), bev=0.01)  # loader's hatch, open


def build_bmp1_plus(b):
    bmod.build_bmp1(b)
    for x in (-1.29, 1.29):
        track_links(b, x, 0.36, -2.85, 0.33, 2.5, 0.36, pitch=0.14)
        tow_cable(b, x * 0.78, -2.4, 0.8, 0.86)
    for k in range(4):                                                       # periscopes along the troop roof
        for s in (-1, 1):
            b.box((0.1, 0.06, 0.08), (s * 0.95, -0.9 - k * 0.45, 1.62), mat='glass')
    for s in (-1, 1):
        grab_rail(b, (s * 0.85, -2.9), (s * 0.85, -1.2), 1.56, h=0.05)
    b.box((0.6, 0.4, 0.3), (0.7, -3.0, 1.55), bev=0.03)                     # stowage bin


def build_artillery_plus(b):
    bmod.build_artillery(b)
    rng = random.Random(7)
    for i in range(14):                                                       # sandbags on the berm's lip
        a = math.radians(-110 + 220 * i / 13)
        r = 3.25 + rng.uniform(-0.1, 0.1)
        b.tbox((0.55, 0.32, 0.18), (math.sin(a) * r, math.cos(a) * r, 0.58), top=(0.85, 0.8),
               rot=(0, 0, -math.degrees(a) + rng.uniform(-8, 8)), mat='ground', tint=(0.55, 0.48, 0.36), bev=0.06)
    for k in range(5):                                                        # shells by the crates
        b.cyl(0.065, 0.55, (0.3 + k * 0.15, -1.7, 0.07), axis='y', seg=8, mat='metal')


def build_technical_plus(b):
    bmod.build_technical(b)
    # canvas cover rolled on the bed's front, a tied tarp over the stowage, a spare tyre, jerry cans
    b.cyl(0.14, 1.7, (0, -0.85, 1.28), axis='x', seg=10, mat='tx_canvas')
    b.tbox((0.62, 0.7, 0.28), (0.45, -2.15, 1.05), top=(0.8, 0.85), mat='tx_canvas', bev=0.06)
    b.cyl(0.36, 0.24, (-0.45, -2.2, 1.0), axis='x', seg=16, mat='metal', rot=(0, 90, 0))
    for k in range(2):
        b.box((0.16, 0.34, 0.46), (-0.72, -1.2 - k * 0.2, 1.05), tint=(0.25, 0.3, 0.2), bev=0.02)
    b.cyl(0.02, 1.6, (0.6, -2.5, 1.8), seg=6, mat='metal')                   # whip antenna


def build_rocket_pickup_plus(b):
    bmod.build_rocket_pickup(b)
    b.tbox((1.7, 0.5, 0.25), (0, -0.95, 1.0), top=(0.9, 0.7), mat='tx_canvas', bev=0.07)   # folded tarp
    for k in range(3):
        b.box((0.16, 0.34, 0.46), (0.75, -2.0 - k * 0.2, 1.05), tint=(0.25, 0.3, 0.2), bev=0.02)


# =====================================================================================================
# The drones: FPV quadcopters with a slung warhead
# =====================================================================================================
def build_fpv(b):
    """An FPV strike quadcopter (metres, +Y forward): carbon X-frame, four motors with prop discs and two-blade
    props, the stack and battery strapped on top, the tilted camera in its cage, antennas, an RPG-type warhead
    slung under the frame, a rear LED."""
    carbon = (0.08, 0.08, 0.085)
    b.box((0.12, 0.26, 0.012), (0, 0, 0.0), mat='paint', tint=carbon, bev=0.003)
    b.box((0.11, 0.22, 0.01), (0, 0, 0.055), mat='paint', tint=carbon, bev=0.003)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.cyl(0.005, 0.05, (sx * 0.045, sy * 0.09, 0.028), seg=6, mat='metal')      # standoffs
    b.box((0.07, 0.07, 0.03), (0, 0, 0.028), mat='paint', tint=(0.1, 0.1, 0.12))       # flight stack
    b.box((0.075, 0.17, 0.05), (0, -0.01, 0.09), mat='paint', tint=(0.12, 0.13, 0.16), bev=0.006)   # battery
    b.box((0.08, 0.02, 0.055), (0, 0.02, 0.09), mat='paint', tint=(0.6, 0.1, 0.08))     # strap
    b.box((0.08, 0.02, 0.055), (0, -0.05, 0.09), mat='paint', tint=(0.6, 0.1, 0.08))
    b.box((0.05, 0.045, 0.045), (0, 0.135, 0.03), rot=(-25, 0, 0), mat='paint', tint=(0.15, 0.15, 0.15), bev=0.004)
    b.cyl(0.014, 0.02, (0, 0.16, 0.038), axis='y', seg=10, mat='glass', rot=(-90 - 25, 0, 0))
    for s in (-1, 1):
        b.cyl(0.003, 0.09, (s * 0.03, -0.12, 0.07), seg=6, mat='metal', rot=(-35, s * 20, 0))   # antennas
    for sx in (-1, 1):
        for sy in (-1, 1):
            ex, ey = sx * 0.2, sy * 0.2
            ang = math.degrees(math.atan2(ey, ex))
            ln = math.hypot(ex, ey)
            b.box((ln, 0.03, 0.01), (ex / 2, ey / 2, 0.0), rot=(0, 0, ang), mat='paint', tint=carbon, bev=0.002)
            b.cyl(0.028, 0.035, (ex, ey, 0.022), seg=14, mat='metal', bev=0.004)        # motor bell
            b.cyl(0.008, 0.02, (ex, ey, 0.05), seg=8, mat='metal')
            b.cyl(0.13, 0.003, (ex, ey, 0.058), seg=28, mat='prop')                     # the spinning disc
            a0 = (sx * 37 + sy * 71) % 180
            b.box((0.24, 0.022, 0.004), (ex, ey, 0.058), rot=(0, 0, a0), mat='paint', tint=(0.12, 0.12, 0.13))
    # the warhead: an RPG-7 round slung under the frame, nose forward, its fins behind
    b.cyl(0.042, 0.16, (0, 0.13, -0.05), axis='y', seg=14, mat='paint', tint=(0.3, 0.33, 0.24))
    b.cyl(0.042, 0.12, (0, 0.27, -0.05), axis='y', seg=14, r2=0.012, mat='paint', tint=(0.3, 0.33, 0.24),
          rot=(-90, 0, 0))
    b.cyl(0.016, 0.24, (0, -0.07, -0.05), axis='y', seg=10, mat='metal')
    for k in range(4):
        b.box((0.004, 0.06, 0.05), (0, -0.17, -0.05), rot=(0, k * 45, 0), mat='metal')
    b.box((0.02, 0.012, 0.012), (0, 0.06, -0.022), mat='metal')
    b.box((0.02, 0.012, 0.012), (0, -0.06, -0.022), mat='metal')
    b.box((0.025, 0.012, 0.012), (0, -0.135, 0.01), mat='light')                       # rear LED


# =====================================================================================================
# Figures: more poses
# =====================================================================================================
tw.POSES.update({
    'point': dict(tw._legs(0.06), elbowR=(0.28, 0.24, 1.42), handR=(0.3, 0.52, 1.5),
                  elbowL=(-0.26, 0.0, 1.1), handL=(-0.25, 0.04, 0.84)),
    'vsign': dict(tw._legs(0.0), elbowR=(0.36, 0.08, 1.6), handR=(0.42, 0.14, 1.9),
                  elbowL=(-0.26, 0.02, 1.1), handL=(-0.24, 0.06, 0.85)),
    'film': dict(tw._legs(0.04), elbowR=(0.24, 0.2, 1.36), handR=(0.08, 0.32, 1.62),
                 elbowL=(-0.24, 0.2, 1.36), handL=(-0.08, 0.32, 1.62), head=(0, 0.03, 1.64)),
})
_build_person0 = tw.build_person


def build_person2(pose, clothes_i, beard):
    fn0 = _build_person0(pose, clothes_i, beard)

    def fn(b):
        fn0(b)
        if pose == 'film':                     # the phone held up between the hands
            b.box((0.075, 0.012, 0.14), (0, 0.33, 1.66), mat='glass')
            b.box((0.06, 0.004, 0.12), (0, 0.338, 1.66), mat='light')
        if clothes_i % 3 == 1 and not HEADS2['on']:   # a keffiyeh's tail down the back (HEADS2 draws real ones)
            b.box((0.16, 0.03, 0.2), (0, -0.07, 1.5), mat='cloth', tint=(0.85, 0.83, 0.78))
    return fn


tw.build_person = build_person2

# ---- crowd variety (2026-12-04, owner: 4-6 figure variants, muted Syrian palette, no two neighbours alike) ----
CROWD2 = {'on': False}
# extra wardrobe, appended to tw.CLOTHES when CROWD2 is on: muted olive, khaki, stone, navy, maroon, charcoal;
# entries tagged 'robe' get a long thobe/abaya to the ankles, 'hijab' a head cover draped to the shoulders
CLOTHES2 = [
    (((0.30, 0.30, 0.22), (0.20, 0.18, 0.14), (0.10, 0.08, 0.07), (0.24, 0.24, 0.18)), ()),
    (((0.52, 0.46, 0.34), (0.16, 0.15, 0.14), (0.09, 0.07, 0.06), None), ()),
    (((0.40, 0.40, 0.38), (0.08, 0.09, 0.12), (0.80, 0.78, 0.72), (0.12, 0.14, 0.2)), ()),
    (((0.28, 0.08, 0.07), (0.12, 0.12, 0.12), (0.10, 0.08, 0.07), (0.2, 0.17, 0.14)), ()),
    (((0.05, 0.05, 0.055), (0.05, 0.05, 0.055), (0.05, 0.05, 0.055), None), ('robe', 'hijab')),
    (((0.10, 0.12, 0.2), (0.10, 0.12, 0.2), (0.62, 0.58, 0.52), None), ('robe', 'hijab')),
    (((0.24, 0.18, 0.13), (0.24, 0.18, 0.13), (0.30, 0.26, 0.22), None), ('robe', 'hijab')),
    (((0.70, 0.68, 0.62), (0.70, 0.68, 0.62), (0.75, 0.74, 0.7), None), ('robe',)),
    (((0.34, 0.33, 0.30), (0.34, 0.33, 0.30), (0.10, 0.09, 0.08), (0.18, 0.17, 0.15)), ('robe',)),
]
_TAGS = {}


def enable_crowd2():
    if CROWD2.get('_done'):
        return
    base = len(tw.CLOTHES)
    for i, (c, tags) in enumerate(CLOTHES2):
        tw.CLOTHES.append(c)
        _TAGS[base + i] = tags
    CROWD2['_done'] = True
    _build1 = tw.build_person

    def build_person3(pose, clothes_i, beard):
        tags = _TAGS.get(clothes_i % len(tw.CLOTHES), ())
        fn0 = _build1(pose, clothes_i, beard and 'hijab' not in tags)

        def fn(b):
            fn0(b)
            sh = tw.CLOTHES[clothes_i % len(tw.CLOTHES)][0]
            J = tw.POSES[pose]
            if 'robe' in tags:          # the long garment from the chest to the ankles, flared at the hem
                b.tbox((0.4, 0.28, 0.95), (0, 0.01, 0.55), top=(0.9, 0.86), mat='cloth', tint=sh, bev=0.03)
            if 'hijab' in tags and not HEADS2['on']:   # head cover over the crown and down to the shoulders
                hd = Vector(J.get('head', (0, 0.05, 1.64)))
                hc = tw.CLOTHES[clothes_i % len(tw.CLOTHES)][2]
                b.dome(0.16, 0.165, 0.17, hd + Vector((0, -0.02, 0.0)), seg=14, mat='cloth', tint=hc)
                b.tbox((0.36, 0.26, 0.2), (hd.x, hd.y - 0.02, hd.z - 0.2), top=(0.62, 0.7), mat='cloth', tint=hc,
                       bev=0.03)
        return fn
    tw.build_person = build_person3
    _crowd1 = tw.crowd

    def crowd2(ctx, name, cx, cy, r0, r1, n, seed, **kw):
        out = _crowd1(ctx, name, cx, cy, r0, r1, n, seed, **kw)
        rng = random.Random(seed * 7 + 3)
        poses = [p for p in kw.get('poses', CROWD_POSES) if p != 'flag'] or ['stand']
        keys = []
        for i, ob in enumerate(out):
            x, y = ob.location.x, ob.location.y
            is_flag = any(c.name.startswith(name + '_flag') for c in ob.children)
            near = [keys[j] for j, o in enumerate(out[:i])
                    if (o.location.x - x) ** 2 + (o.location.y - y) ** 2 < 0.0036 ** 2]
            k = ob.data.name
            tries = 0
            while (k in near or any(k.split('.')[1] == q.split('.')[1] and k.split('.')[2] == q.split('.')[2]
                                     for q in near[-2:])) and tries < 12:
                tries += 1
                pose = 'flag' if is_flag else rng.choice(poses)
                me = tw.person_mesh(pose, rng.randrange(len(tw.CLOTHES)), rng.random() < 0.35)
                ob.data = me
                k = me.name
            keys.append(k)
            sc = ob.scale.x
            ob.scale = (sc * rng.uniform(0.94, 1.07), sc * rng.uniform(0.94, 1.07), sc * rng.uniform(0.95, 1.05))
            ob.rotation_euler.z += math.radians(rng.uniform(-15, 15))
        return out
    tw.crowd = crowd2


# ---- heads (2026-12-04, coordinator: every head wore the same dome cap, so the crowd read as helmeted soldiers) ----
# Most men bareheaded with dark hair, some keffiyehs draped to the shoulders, a few white skullcaps; women's
# hijabs wrap the whole head, open at the face, and fall past the chin over the shoulders. Head joint: the skull
# is a ball of r 0.135 (z 0.149) at hd, the face toward +Y.
HEADS2 = {'on': False}
HAIR = [(0.035, 0.026, 0.02), (0.05, 0.036, 0.026), (0.022, 0.018, 0.016), (0.09, 0.07, 0.05), (0.16, 0.15, 0.14)]
KEFF = [(0.82, 0.8, 0.74), (0.62, 0.3, 0.27), (0.78, 0.76, 0.7)]
AGAL = (0.03, 0.028, 0.026)
_HIJAB_EXTRA = [  # more women: beige, dusty rose, grey, each in a long coat
    (((0.48, 0.40, 0.30), (0.48, 0.40, 0.30), (0.70, 0.64, 0.56), None), ('robe', 'hijab')),
    (((0.30, 0.22, 0.22), (0.30, 0.22, 0.22), (0.46, 0.30, 0.30), None), ('robe', 'hijab')),
    (((0.22, 0.22, 0.23), (0.22, 0.22, 0.23), (0.40, 0.40, 0.42), None), ('robe', 'hijab')),
]
_MEN_EXTRA = [
    (((0.36, 0.32, 0.26), (0.12, 0.12, 0.13), (0.1, 0.08, 0.07), (0.20, 0.18, 0.15)), ()),
    (((0.62, 0.60, 0.55), (0.18, 0.16, 0.14), (0.1, 0.08, 0.07), None), ()),
]


def head_hair(col, skullcap=None):
    def fn(b, hd, J):
        # a hair cap tilted back 30 degrees: the hairline high on the forehead, low at the nape, ears and face bare
        b.dome(0.147, 0.152, 0.158, hd + Vector((0, -0.012, 0.032)), seg=14, rot=(-30, 0, 0), mat='cloth', tint=col)
        if skullcap:
            b.dome(0.112, 0.118, 0.07, hd + Vector((0, -0.02, 0.112)), seg=14, rot=(-12, 0, 0), mat='cloth',
                   tint=skullcap)
    return fn


def head_keffiyeh(col):
    def fn(b, hd, J):
        # the cloth over the crown and forehead, the agal ring on top, the folds draped to the shoulders behind the
        # face, wider at the hem
        b.dome(0.158, 0.166, 0.172, hd + Vector((0, -0.012, 0.0)), seg=14, mat='cloth', tint=col)
        torus(b, 0.128, 0.017, hd + Vector((0, -0.016, 0.075)), rot=(-10, 0, 0), mat='cloth', tint=AGAL, u=14, v=5)
        b.tbox((0.46, 0.27, 0.32), (hd.x, hd.y - 0.055, hd.z - 0.16), top=(0.72, 0.85), mat='cloth', tint=col,
               bev=0.03)
    return fn


def head_hijab(col):
    def fn(b, hd, J):
        # the scarf wraps the whole head (a ball set back so only the face oval shows), then falls past the chin
        # in one piece over the shoulders and the top of the chest: no neck, no brim, so it cannot read as a helmet
        b.dome(0.158, 0.16, 0.172, hd + Vector((0, -0.028, 0.0)), seg=14, mat='cloth', tint=col)
        b.dome(0.158, 0.16, 0.14, hd + Vector((0, -0.028, 0.0)), seg=14, rot=(180, 0, 0), mat='cloth', tint=col)
        b.dome(0.07, 0.095, 0.035, hd + Vector((0, 0.118, -0.012)), seg=10, rot=(-90, 0, 0), mat='cloth',
               tint=tw.SKIN)
        b.tbox((0.5, 0.33, 0.3), (hd.x, hd.y - 0.012, hd.z - 0.27), top=(0.6, 0.72), mat='cloth', tint=col,
               bev=0.03)
    return fn


def enable_heads2(flag_amp=1.9, flag_drop=0.28, flag_spread=0.0):
    """Varied heads and livelier flags for crowd2 (call after enable_crowd2). flag_amp scales the flags' wave;
    flag_drop lowers each flag on its pole (figure units) so the pole's tip stands clear above it."""
    if HEADS2['on']:
        return
    HEADS2.update(on=True, flag_amp=flag_amp, flag_drop=flag_drop, flag_spread=flag_spread)
    base = len(tw.CLOTHES)
    for i, (c, tags) in enumerate(_MEN_EXTRA + _HIJAB_EXTRA):
        tw.CLOTHES.append(c)
        _TAGS[base + i] = tags
    men = [i for i in range(len(tw.CLOTHES)) if 'hijab' not in _TAGS.get(i, ())]
    k = 0
    for j, i in enumerate(men):     # of every 16 men: 11 bareheaded, 3 keffiyehs, 2 skullcaps
        slot = j % 16
        if slot in (2, 7, 12):
            tw.HEAD_FN[i] = head_keffiyeh(KEFF[k % len(KEFF)])
            k += 1
        elif slot in (5, 14):
            tw.HEAD_FN[i] = head_hair(HAIR[j % 3], skullcap=(0.85, 0.84, 0.8))
        else:
            tw.HEAD_FN[i] = head_hair(HAIR[j % len(HAIR)])
    for i in range(len(tw.CLOTHES)):
        if 'hijab' in _TAGS.get(i, ()):
            tw.HEAD_FN[i] = head_hijab(tw.CLOTHES[i][2])
    _crowd2 = tw.crowd

    def crowd3(ctx, name, *a, **kw):
        out = _crowd2(ctx, name, *a, **kw)
        top, d = tw.pole_top('flag')
        for ob in out:
            for c in ob.children:
                if c.name.startswith(name + '_flag'):
                    rr = random.Random(zlib.crc32(c.name.encode()))
                    # each flag at its own height on the pole (no level rows), turned its own way
                    c.location = (Vector(top) - d * (flag_drop + rr.uniform(0.0, HEADS2.get('flag_spread', 0.0)))) \
                        * (tw.FIG * tw.S)
                    c.rotation_euler.z += math.radians(rr.uniform(-25, 25))
        return out
    tw.crowd = crowd3


def strip_near_flags(prefix, cam_xy, quantile, coll_objs):
    """Take the flags off the crowd figures nearest the lens (they blur into rigid slabs in front of the focus):
    those closer than `quantile` of the crowd's distances get the cheering pose instead."""
    figs = [o for o in coll_objs if o.name.startswith(prefix + '_') and '_flag' not in o.name
            and '_fc' not in o.name and o.type == 'MESH']
    if not figs:
        return 0
    dist = sorted(math.hypot(o.location.x - cam_xy[0], o.location.y - cam_xy[1]) for o in figs)
    lim = dist[int(quantile * (len(dist) - 1))]
    n = 0
    for o in figs:
        if math.hypot(o.location.x - cam_xy[0], o.location.y - cam_xy[1]) > lim:
            continue
        flags = [c for c in o.children if '_flag' in c.name]
        if not flags:
            continue
        for c in flags:
            bpy.data.objects.remove(c, do_unlink=True)
        _, pose, ci, beard = o.data.name.split('.')[:4]
        o.data = tw.person_mesh('cheer', int(ci), bool(int(beard)))
        n += 1
    return n


CROWD_POSES = ('cheer', 'wave', 'stand', 'flag', 'walk', 'point', 'vsign', 'film', 'cheer')


def flag_mesh2(ctx, length, phase=0.0, amp=0.12, waves=1.6, name='FlagCloth', nx=24, ny=12):
    """The flag with two wave trains and a sag, so it reads as cloth (twlib.flag_mesh had one sine)."""
    amp *= HEADS2.get('flag_amp', 1.0)
    h = length * 2 / 3
    nx, ny = max(nx, 22), max(ny, 10)
    me = bpy.data.meshes.new(name)
    bm_ = bmesh.new()
    uvl = bm_.loops.layers.uv.new('UVMap')
    grid = []
    for j in range(ny + 1):
        row_ = []
        for i in range(nx + 1):
            u, v = i / nx, j / ny
            x = u * length * (1 - 0.06 * u)
            y = amp * length * u ** 1.1 * math.sin(2 * math.pi * (waves * u - phase) + 0.7 * v)
            y += 0.35 * amp * length * u * math.sin(2 * math.pi * (3.3 * u - 1.7 * phase) + 2.4 * v)
            z = -h + v * h - 0.08 * length * u ** 1.6 * (1.2 - v)
            row_.append(bm_.verts.new((x, y, z)))
        grid.append(row_)
    for j in range(ny):
        for i in range(nx):
            f = bm_.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            for lp, (a, c) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                lp[uvl].uv = (a / nx, c / ny)
            f.smooth = True
    bm_.to_mesh(me)
    bm_.free()
    me.materials.append(tw.flag_material(ctx))
    return me


# =====================================================================================================
# registration
# =====================================================================================================
tw.DETAIL_PLUS.update({
    't72': build_t72_plus, 't55': build_t55_plus, 'bmp1': build_bmp1_plus, 'artillery': build_artillery_plus,
    'technical': build_technical_plus, 'rocket-pickup': build_rocket_pickup_plus,
})
tw.DETAIL_LANDMARKS.update({
    'citadel': build_citadel2, 'umayyad': build_umayyad_plus, 'clock': build_clock_plus,
    'saydnaya': build_saydnaya_plus,
})
tw.NEW_MODELS['fpv'] = (build_fpv, 0.45, 0.4, 0.0)
tw.FOOT['citadel'] = (1.0, 1.04, 0.15)
tw.FOOT['norias'] = (0.70, 0.40, 0.03)


def enable(detail=True, textures=False, terrain=False):
    tw.DETAIL['on'] = detail
    tw.TEXTURES['on'] = textures
    tw.TERRAIN_DETAIL['on'] = terrain
    if detail:
        tw.flag_mesh = flag_mesh2


# =====================================================================================================
# Fireworks, second pass (2026-12-04, owner: real bursts): every star flies a ballistic arc (drag, then gravity),
# drawn as a tapering trail whose head is white-hot and whose tail cools through the burst colour to a dim ember
# and fades; glitter sparks crackle along the tails; and an emitter the camera never sees sits at the burst centre
# to throw the burst's coloured light on the dome, minarets and crowd (keyed: brightest at the burst's frame).
# =====================================================================================================
def _trail_material(name, colour, strength):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    for nd in list(nt.nodes):
        if nd.type == 'BSDF_PRINCIPLED':
            nt.nodes.remove(nd)
    out = next(nd for nd in nt.nodes if nd.type == 'OUTPUT_MATERIAL')
    attr = nt.nodes.new('ShaderNodeAttribute')
    attr.attribute_name = 'heatc'                # 1 at the star's head, 0 at the end of its tail
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    el = ramp.color_ramp.elements
    el[0].position, el[0].color = 0.0, (0.5, 0.12, 0.02, 1)
    el[1].position, el[1].color = 0.92, (1.0, 0.97, 0.9, 1)
    mid = el.new(0.55)
    mid.color = (*colour, 1)
    nt.links.new(attr.outputs['Fac'], ramp.inputs['Fac'])
    pw = nt.nodes.new('ShaderNodeMath')
    pw.operation = 'POWER'
    pw.inputs[1].default_value = 1.8   # tails fade toward the ember end
    nt.links.new(attr.outputs['Fac'], pw.inputs[0])
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = strength
    nt.links.new(pw.outputs['Value'], mul.inputs[0])
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(ramp.outputs['Color'], em.inputs['Color'])
    nt.links.new(mul.outputs['Value'], em.inputs['Strength'])
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    return m


def light_proxy(name, loc, radius, colour, strength, coll=None, keys=None):
    """An emissive sphere the camera, glossy and shadow rays never see: a coloured light source as geometry
    (the spec's lights carry no colour). keys = [(frame, strength), ...] keys the emission."""
    bm_ = bmesh.new()
    bmesh.ops.create_icosphere(bm_, subdivisions=2, radius=radius)
    me = bpy.data.meshes.new(name)
    bm_.to_mesh(me)
    bm_.free()
    m = bpy.data.materials.new('Proxy_' + name)
    nt = m.node_tree
    for nd in list(nt.nodes):
        if nd.type == 'BSDF_PRINCIPLED':
            nt.nodes.remove(nd)
    out = next(nd for nd in nt.nodes if nd.type == 'OUTPUT_MATERIAL')
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (*colour, 1)
    em.inputs['Strength'].default_value = strength
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    if keys:
        for f, v in keys:
            em.inputs['Strength'].default_value = v
            em.inputs['Strength'].keyframe_insert('default_value', frame=f)
        em.inputs['Strength'].default_value = strength
    me.materials.append(m)
    ob = tw.link(bpy.data.objects.new(name, me), coll)
    ob.location = loc
    ob.visible_camera = ob.visible_glossy = ob.visible_shadow = ob.visible_transmission = False
    return ob


def firework2(name, center, radius, n, colour, strength=24.0, seed=0, coll=None, glitter=160,
              light=1700.0, frame=1, thick=1.0):
    rng = random.Random(seed)
    c = Vector(center)
    g = Vector((0, 0, -1.0))
    bm_ = bmesh.new()
    heat = bm_.verts.layers.float.new('heat')
    heads = []
    K = 14
    for i in range(n):
        z = rng.uniform(-1, 1)
        a = rng.uniform(0, 2 * math.pi)
        d = Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z))
        reach = radius * rng.uniform(0.82, 1.0)
        # star position after normalised time t: out along d, slowing (drag), then sagging under gravity
        def pos(t):
            return c + d * reach * (1 - math.exp(-3.2 * t)) / (1 - math.exp(-3.2)) + g * radius * 0.42 * t ** 2.2
        t_head = rng.uniform(0.9, 1.0)
        t_tail = max(0.0, t_head - rng.uniform(0.45, 0.75))
        pts = [pos(t_tail + (t_head - t_tail) * k / (K - 1)) for k in range(K)]
        r_head = radius * 0.0065 * thick
        prev = None
        for k, p in enumerate(pts):
            f = k / (K - 1)
            ring = []
            nxt = pts[min(k + 1, K - 1)] - pts[max(k - 1, 0)]
            q = nxt.normalized().to_track_quat('Z', 'Y').to_matrix()
            r = r_head * (0.25 + 0.75 * f)
            for j in range(4):
                aa = j * math.pi / 2
                v = bm_.verts.new(p + q @ Vector((math.cos(aa) * r, math.sin(aa) * r, 0)))
                v[heat] = f
                ring.append(v)
            if prev:
                for j in range(4):
                    bm_.faces.new((prev[j], prev[(j + 1) % 4], ring[(j + 1) % 4], ring[j]))
            prev = ring
        heads.append(pts)
    # glitter: tiny sparks scattered along and just off the tails, each its own brightness
    for i in range(glitter):
        pts = heads[rng.randrange(len(heads))]
        k = rng.randrange(2, K - 2)
        p = pts[k] + Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))) * radius * 0.05
        r = radius * rng.uniform(0.004, 0.009)
        res = bmesh.ops.create_icosphere(bm_, subdivisions=1, radius=r, matrix=Matrix.Translation(p))
        h = rng.uniform(0.6, 1.0)
        for v in res['verts']:
            v[heat] = h
    me = bpy.data.meshes.new(name)
    bm_.to_mesh(me)
    bm_.free()
    # Cycles (Blender 5.2) reads the bmesh float layer as zero; a colour attribute carries the heat to the shader
    hv = [d.value for d in me.attributes['heat'].data]
    ca = me.color_attributes.new('heatc', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(hv):
        ca.data[i].color = (v, v, v, 1.0)
    me.materials.append(_trail_material('Trail_%s' % name, colour, strength))
    ob = tw.link(bpy.data.objects.new(name, me), coll)
    ob.visible_shadow = False
    ob.visible_diffuse = ob.visible_glossy = ob.visible_transmission = ob.visible_volume_scatter = False
    light_proxy(name + '_light', c, radius * 0.12, colour, light, coll=coll,
                keys=[(frame - 2, light * 0.3), (frame, light), (frame + 10, light * 0.25), (frame + 24, 0.0)])
    return ob
