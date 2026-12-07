"""COVER (owner 2026-12-07: "a professional and epic cover image for social media, like a war game cover"):
the march on Aleppo from miniature height. The B4 set (the column of technicals and motorcycles on the M5 under
headlights, the Citadel with the flag going up, d3s7), seen low beside the column behind the lead pickup, which
carries the flag; the burning regime tank moved into frame on the near side ahead, its smoke leaning away from the
Citadel. A still (no camera move, no animation). Geometry only; look, world, lights and camera are spec.json's.

Inherited from B4:

r01 geometry: the citadel rebuilt (twdetail.build_citadel2: steep glacis, bridge on open arches, gate block
and towers, crenellated ring wall), the relief levelled under it, the M5 as an asphalt ribbon near the lens, the
pickups' covers and stowage, scrub along the road. r02 materials: TEXTURED."""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'lib'))
import twlib as tw  # noqa: E402
import twdetail as td  # noqa: E402
import build_models as bmod  # noqa: E402
import bmesh  # noqa: E402
import random  # noqa: E402
import numpy as np  # noqa: E402

TEXTURED = True

ALEPPO = (37.13, 36.2)
ROAD_SW = (36.98, 36.05)


def soften_relief(passes=8):
    """cover r06 geometry: the far ranges read as faceted spikes at this lens; a few 3x3 box passes round the
    peaks off (the heightmap is shared and cached, so this runs once, before the board and any seat)."""
    h = tw.heights()
    for _ in range(passes):
        p = np.pad(h, 1, mode='edge')
        h[:] = sum(p[1 + dy:p.shape[0] - 1 + dy, 1 + dx:p.shape[1] - 1 + dx]
                   for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9.0


def flame_tongues(name, x, y, r, n, height, strength, seed, coll, z_lift=0.0):
    """cover r06 geometry: flames as thin bent tongues of different heights in a clump (not a row of eggs),
    each a 6-sided cone whose rings sway sideways as they rise."""
    rng = random.Random(seed)
    z0 = tw.ground_z(x, y) + z_lift
    bm_ = bmesh.new()
    for i in range(n):
        a = rng.random() * 6.283
        rr = r * rng.random() ** 0.6
        cx, cy = x + rr * math.cos(a), y + rr * math.sin(a)
        h = height * rng.uniform(0.35, 1.0) * (1.25 - rr / r * 0.6)
        w = h * rng.uniform(0.16, 0.26)
        sway = (rng.uniform(-1, 1), rng.uniform(-1, 1))
        rings, seg = 7, 6
        vs = []
        for k in range(rings):
            t = k / (rings - 1)
            rad = w * (1 - t) ** 0.9 * (0.75 + 0.5 * math.sin(math.pi * min(t * 1.6, 1.0)))
            off = (sway[0] * h * 0.35 * t * t, sway[1] * h * 0.35 * t * t)
            ring = [bm_.verts.new((cx + off[0] + rad * math.cos(2 * math.pi * j / seg + i),
                                   cy + off[1] + rad * math.sin(2 * math.pi * j / seg + i), z0 + h * t))
                    for j in range(seg)]
            vs.append(ring)
        for k in range(rings - 1):
            for j in range(seg):
                bm_.faces.new((vs[k][j], vs[k][(j + 1) % seg], vs[k + 1][(j + 1) % seg], vs[k + 1][j]))
        bm_.faces.new(list(reversed(vs[0])))
    me = bpy.data.meshes.new(name)
    bm_.to_mesh(me)
    bm_.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(tw.emissive_material('Flame', (1.0, 0.42, 0.12), strength))
    ob = tw.link(bpy.data.objects.new(name, me), coll)
    ob.visible_shadow = False
    return ob


COLUMN = ['motorcycle', 'technical', 'motorcycle', 'technical', 'rocket-pickup', 'motorcycle', 'technical',
          'motorcycle', 'technical', 'technical', 'motorcycle', 'technical']


def build(spec, ctx):
    td.enable(detail=True, textures=TEXTURED, terrain=TEXTURED)
    # cover r06 geometry: a flared glacis with no town disc, shemagh head wraps on the riders, softer far ranges
    td.CITADEL_FOOT['on'] = True
    bmod.HEADWRAP['on'] = True
    soften_relief()
    # r06 materials (owner: no flat satin plastic): the painted-miniature finish (wash, edge wear, matte)
    tw.PAINT['on'] = True
    tw.DUST.update(amount=0.0, cut=None)
    ax, ay = tw.ll(*ALEPPO)
    tw.seat('citadel', ax, ay, 200, margin=0.006)
    frame = ctx.material('Walnut')
    tw.build_board(ctx, 'local:wash_d3s7', stride=1, frame_mat=frame, table_mat=frame)
    # r05 geometry (owner: a room behind the board, no black void): the operations room, dim, and a brass bead
    # cover r03 materials: the room's glow comes from spec.materials.RoomGlow (dimmer than the trailer's 0.09)
    tw.room(ctx, glow=float(spec['materials'].get('RoomGlow', {}).get('emissionStrength', 0.09)))
    tw.brass_trim()
    minis = tw.collection('Minis')
    ax, ay = tw.ll(*ALEPPO)
    tw.place(tw.landmark_mesh('citadel', light=0.15), 'Citadel', ax, ay, 200, coll=minis)
    gz = tw.ground_z(ax, ay)
    tw.flagpole(ctx, 'CitadelFlag', ax + 0.0005, ay - 0.002, 0.0062, 0.0034, phase=0.2, heading=150,
                raise_frac=0.78, coll=minis, z=gz + 0.41 * tw.S)
    # the column on the M5, headlights on, coming up from the south-west towards the city
    m5 = next(h['line'] for h in tw.basemap()['highways'] if h['id'] == 'M5')
    road = tw.polyline_xy(m5)
    pts = tw.along(road, road[0], 0.0058, len(COLUMN) + 4, towards=road[-1])[4:]
    cam = Vector((-0.23, 0.248))
    tw.ribbon('M5', road, 0.0026, clip=lambda x, y: (Vector((x, y)) - cam).length < 0.16, coll=minis)
    for i, ((x, y, hd), m) in enumerate(zip(pts, COLUMN)):
        side = 0.0006 if i % 2 else -0.0006
        d = Vector((math.sin(math.radians(hd)), math.cos(math.radians(hd))))
        n = Vector((d.y, -d.x))
        p = Vector((x, y)) + n * side
        heading = hd + 180                       # driving towards Aleppo
        name = 'Lead' if i == 1 else 'Col_%02d_%s' % (i, m)
        tw.place(tw.model_mesh(m, 'liberated', lights_on=1.0), name, p.x, p.y, heading, coll=minis)
        fwd = -d
        hl = 0.0017 if m != 'motorcycle' else 0.0015
        tw.beam('Beam_%02d' % i, (p.x + fwd.x * hl, p.y + fwd.y * hl, tw.ground_z(p.x, p.y) + 0.0009),
                (fwd.x, fwd.y, -0.08), 0.009, 14, strength=50.0, coll=minis)
    # a regime tank burning beside the road, its smoke drifting over the column
    # cover: the wreck ahead on the near side of the road, between the lead and the Citadel (B4: beside vehicle 5)
    p0 = Vector(pts[0][:2])
    dv = (Vector((ax, ay)) - p0).normalized()
    nv = Vector((dv.y, -dv.x))
    bx, by = (p0 + nv * 0.0045 + dv * 0.006)[:]
    tw.place(tw.model_mesh('t72', 'regime'), 'Wreck', bx, by, 80, coll=minis, sink=0.0003)
    # cover r06 geometry: flame tongues on the wreck's engine deck and beside it (were 60 egg blobs on the ground)
    flame_tongues('Fire', bx, by, 0.0018, 22, 0.0042, 14.0, 4, minis, z_lift=0.0004)
    tw.smoke_column('Smoke', bx, by, 0.05, 0.0065, density=900.0, colour=(0.2, 0.18, 0.16), fire=20.0, seed=2,
                    coll=minis).rotation_euler = (math.radians(10), math.radians(16), 0)   # cover: leans off the Citadel
    for k, (dx, dy) in enumerate([(-0.018, 0.006), (0.012, -0.02)]):
        sx, sy = ax + dx, ay + dy
        flame_tongues('FarFire_%d' % k, sx, sy, 0.0014, 12, 0.003, 12.0, 10 + k, minis)
        tw.smoke_column('FarSmoke_%d' % k, sx, sy, 0.04, 0.005, density=600.0, colour=(0.2, 0.18, 0.16),
                        fire=15.0, seed=7 + k, coll=minis)
    near = [Vector((x, y)) for x, y, _ in tw.along(road, road[0], 0.0012, 2000, towards=road[-1])
            if (Vector((x, y)) - cam).length < 0.12]
    tw.scatter('Scrub', (cam.x - 0.02, cam.x + 0.08, cam.y - 0.02, cam.y + 0.07), 1500, 2200, seed=44,
               exclude=lambda x, y: any((Vector((x, y)) - p).length < 0.0024 for p in near) or
               (Vector((x, y)) - Vector((ax, ay))).length < 0.016 or
               (Vector((x, y)) - cam).length < 0.02, coll=minis)
    tw.atmosphere('Haze', (0.12, 0.12, 0.05), (ax - 0.01, ay - 0.012, 0.025), density=0.12,  # cover r03 materials: thinner haze (was 0.35) so the backlit Citadel stands clear
                  colour=(0.75, 0.78, 0.85))
    # cover: the flag on the lead pickup's bed
    lead = bpy.data.objects['Lead']
    lz = tw.ground_z(lead.location.x, lead.location.y)
    tw.flagpole(ctx, 'LeadFlag', lead.location.x, lead.location.y, 0.0042, 0.0024, phase=0.35, heading=230,
                coll=minis, z=lz + 0.0009)
