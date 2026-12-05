"""B4 Aleppo (f 480-660): night; a column of technicals and motorcycles on the M5 with headlights, a regime tank
burning at the roadside, smoke; Aleppo's citadel on the horizon against the first light, the flag going up on
it (d3s7, the day Aleppo was freed). Geometry only; look, world, lights and camera are spec.json's.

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

TEXTURED = True

ALEPPO = (37.13, 36.2)
ROAD_SW = (36.98, 36.05)
COLUMN = ['motorcycle', 'technical', 'motorcycle', 'technical', 'rocket-pickup', 'motorcycle', 'technical',
          'motorcycle', 'technical', 'technical', 'motorcycle', 'technical']


def build(spec, ctx):
    td.enable(detail=True, textures=TEXTURED, terrain=TEXTURED)
    # r06 materials (owner: no flat satin plastic): the painted-miniature finish (wash, edge wear, matte)
    tw.PAINT['on'] = True
    tw.DUST.update(amount=0.0, cut=None)
    ax, ay = tw.ll(*ALEPPO)
    tw.seat('citadel', ax, ay, 200, margin=0.006)
    frame = ctx.material('Walnut')
    tw.build_board(ctx, 'local:wash_d3s7', stride=1, frame_mat=frame, table_mat=frame)
    # r05 geometry (owner: a room behind the board, no black void): the operations room, dim, and a brass bead
    tw.room(ctx)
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
    bx, by = pts[5][0] + 0.0045, pts[5][1] - 0.0035
    tw.place(tw.model_mesh('t72', 'regime'), 'Wreck', bx, by, 80, coll=minis, sink=0.0003)
    tw.fire_blobs('Fire', bx, by, 0.0022, 60, strength=14.0, seed=4, coll=minis, height=0.0011)
    tw.smoke_column('Smoke', bx, by, 0.05, 0.0065, density=900.0, colour=(0.2, 0.18, 0.16), fire=20.0, seed=2,
                    coll=minis).rotation_euler = (math.radians(14), math.radians(-10), 0)
    for k, (dx, dy) in enumerate([(-0.018, 0.006), (0.012, -0.02)]):
        sx, sy = ax + dx, ay + dy
        tw.fire_blobs('FarFire_%d' % k, sx, sy, 0.0016, 30, strength=12.0, seed=10 + k, coll=minis, height=0.0009)
        tw.smoke_column('FarSmoke_%d' % k, sx, sy, 0.04, 0.005, density=600.0, colour=(0.2, 0.18, 0.16),
                        fire=15.0, seed=7 + k, coll=minis)
    near = [Vector((x, y)) for x, y, _ in tw.along(road, road[0], 0.0012, 2000, towards=road[-1])
            if (Vector((x, y)) - cam).length < 0.12]
    tw.scatter('Scrub', (cam.x - 0.02, cam.x + 0.08, cam.y - 0.02, cam.y + 0.07), 1500, 2200, seed=44,
               exclude=lambda x, y: any((Vector((x, y)) - p).length < 0.0024 for p in near) or
               (Vector((x, y)) - Vector((ax, ay))).length < 0.016 or
               (Vector((x, y)) - cam).length < 0.02, coll=minis)
    tw.atmosphere('Haze', (0.12, 0.12, 0.05), (ax - 0.01, ay - 0.012, 0.025), density=0.35,
                  colour=(0.75, 0.78, 0.85))


# r-camera (owner 2026-12-05: real camera moves): a constant-speed slide from the approved still, frames 0-179.
import camera_move  # noqa: E402

_build_still = build


def build(spec, ctx):
    _build_still(spec, ctx)
    camera_move.apply(spec, 179, forward=0.12, right=0.03)


# r-motion (owner 2026-12-05: "make the norias turn and the flags wave too"): frames 0-179; frame 0 is the
# still as built. Flag builders are wrapped at import so each flag can be rebuilt with its phase moved on.
import animate  # noqa: E402

animate.record_flags(tw, td)
_build_camera = build


def build(spec, ctx):
    _build_camera(spec, ctx)
    animate.wave_flags(179)


# r-motion2 (owner 2026-12-05, on the camera-move plates: "the peoples dont move, the firework dont move, the pickups
# dont move!"): a living diorama, frames 0-179, on top of the camera move and the flag. The column drives on up the M5 towards the citadel (headlight beams with each
# vehicle); the wreck's fire and the far fires flicker; the smoke billows and rises.
import animate2  # noqa: E402

_build_motion = build


def build(spec, ctx):
    _build_motion(spec, ctx)
    obs = bpy.data.objects
    m5 = next(h['line'] for h in tw.basemap()['highways'] if h['id'] == 'M5')
    vehicles = []
    for i, m in enumerate(COLUMN):
        ob = obs.get('Lead' if i == 1 else 'Col_%02d_%s' % (i, m))
        if ob:
            vehicles.append((ob, [b for b in [obs.get('Beam_%02d' % i)] if b]))
    animate2.drive_road(vehicles, tw.polyline_xy(m5), 179, 0.010)
    animate2.flicker([obs[n] for n in ('Fire', 'FarFire_0', 'FarFire_1') if n in obs], 179)
    animate2.drift_smoke([obs[n] for n in ('Smoke', 'FarSmoke_0', 'FarSmoke_1') if n in obs], 179)
