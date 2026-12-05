"""B6 Hama (f 780-900): Hama's norias on the Orontes turning through smoke at dusk on 5 Dec (d9s2), fighters
with the flag on the near bank. Geometry only; look, world, lights and camera are spec.json's.

r01 geometry: three bigger norias as separate objects ('NoriaWheel_k', origin on the axle, local Y = axle, so
they can turn), spokes, paddles and water boxes; the aqueduct on open pointed arches; a deeper river with water
under the wheels; the relief levelled under the set; scrub on the banks. r02 materials: TEXTURED."""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "lib"))
import twlib as tw  # noqa: E402
import twdetail as td  # noqa: E402

TEXTURED = True


def build(spec, ctx):
    td.enable(detail=True, textures=TEXTURED, terrain=TEXTURED)
    # r08 materials (owner: no flat satin plastic): the painted-miniature finish (wash, edge wear, matte)
    tw.PAINT['on'] = True
    tw.DUST.update(amount=0.0, cut=None)
    hx, hy = tw.ll(36.758, 35.132)
    hy += 0.25 * tw.S                     # the board's own nudge for the norias
    tw.seat('norias', hx, hy, 180, margin=0.005)
    frame = ctx.material('Walnut')
    tw.build_board(ctx, 'local:wash_d9s2', stride=1, frame_mat=frame, table_mat=frame)
    # r07 geometry (owner: a room behind the board, no black void): the operations room, dim, and a brass bead
    tw.room(ctx, glow=0.03)   # r09: darker room
    tw.brass_trim()
    minis = tw.collection('Minis')
    td.place_norias(hx, hy, 180, minis)
    # smoke from the day's fighting drifting across the river (west wind)
    for k, (dx, dy, h, r) in enumerate([(-0.022, 0.016, 0.05, 0.007), (0.016, 0.022, 0.045, 0.006),
                                         (-0.006, 0.03, 0.06, 0.008), (0.03, -0.004, 0.04, 0.005)]):
        sm = tw.smoke_column('Smoke_%d' % k, hx + dx, hy + dy, h, r, density=420.0,
                             colour=(0.42, 0.4, 0.37), seed=3 + k, coll=minis)
        sm.rotation_euler = (math.radians(8), math.radians(32), 0)
    # a few fighters with the flag on the near (south) bank
    for i, (dx, dy, pose, hd) in enumerate([(-0.004, -0.0095, 'flag', 20), (-0.0015, -0.011, 'cheer', 10),
                                             (0.002, -0.0102, 'walk', 350), (0.0055, -0.0118, 'flag', 340),
                                             (0.008, -0.0095, 'wave', 5)]):
        ob = tw.place(tw.person_mesh(pose, (i * 3) % 8, i % 2 == 0), 'Bank_%d' % i, hx + dx, hy + dy, hd, coll=minis)
        if pose == 'flag':
            top, d = tw.pole_top('flag')
            fl = tw.link(bpy.data.objects.new('BankFlag_%d' % i, tw.flag_mesh(ctx, 0.0016 / (tw.FIG * tw.S), 0.3 * i,
                                              name='BankFlagCloth_%d' % i, nx=12, ny=6)), minis)
            fl.parent = ob
            fl.location = Vector(top) * (tw.FIG * tw.S)
            fl.scale = (tw.FIG * tw.S,) * 3
            fl.rotation_euler = (0, 0, math.radians(200))
    tw.scatter('Scrub', (hx - 0.03, hx + 0.03, hy - 0.03, hy + 0.025), 900, 2400, seed=46,
               exclude=lambda x, y: abs(x - hx) < 0.0092 and abs(y - hy) < 0.0058, coll=minis, dust=False)
    tw.atmosphere('Haze', (0.1, 0.1, 0.04), (hx, hy, 0.02), density=0.5, colour=(0.9, 0.82, 0.7))


# r-camera (owner 2026-12-05: real camera moves): a constant-speed slide from the approved still, frames 0-119.
import camera_move  # noqa: E402

_build_still = build


def build(spec, ctx):
    _build_still(spec, ctx)
    camera_move.apply(spec, 119, forward=0.04, right=0.12)


# r-motion (owner 2026-12-05: "make the norias turn and the flags wave too"): frames 0-119; frame 0 is the
# still as built. Flag builders are wrapped at import so each flag can be rebuilt with its phase moved on.
import animate  # noqa: E402

animate.record_flags(tw, td)
_build_camera = build


def build(spec, ctx):
    _build_camera(spec, ctx)
    animate.wave_flags(119)
    animate.turn_norias(119, sign=-1.0)   # bottoms move west, with the Orontes through Hama


# r-motion2 (owner 2026-12-05, on the camera-move plates: "the peoples dont move, the firework dont move, the pickups
# dont move!"): a living diorama, frames 0-119, on top of the camera move, the norias and the flags. The fighters on the bank move on their own phases (the flag carriers rock
# their poles, the walker strides); the smoke billows and rises.
import animate2  # noqa: E402

_build_motion = build


def build(spec, ctx):
    _build_motion(spec, ctx)
    animate2.crowd(119, energy=0.7)
    animate2.drift_smoke([o for o in bpy.data.objects if o.name.startswith('Smoke_')], 119)
