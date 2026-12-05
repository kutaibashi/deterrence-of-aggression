"""B8 Homs (f 1020-1200): the clock tower in Homs's square at night (8 Dec, d12s1), the crowd gathering with
the three-star flag. Geometry only; look, world, lights and camera are spec.json's.

r01 geometry: the tower's hour marks, corbels and lantern columns; the buildings round Clock Square (open toward
the lens); the relief levelled under the square; the crowd in more poses with fuller flags. r02: TEXTURED."""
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
    td.enable_crowd2()   # r11 geometry: crowd variety
    td.enable_heads2(flag_spread=0.4)   # r14: flags at varied heights; r12 geometry: varied heads (hair, keffiyehs, skullcaps, draped hijabs), livelier flags
    # r10 materials (owner: no flat satin plastic): the painted-miniature finish (wash, edge wear, matte)
    tw.PAINT['on'] = True
    tw.DUST.update(amount=0.0, cut=None)
    cx, cy = tw.ll(36.709, 34.731)
    cam = (-0.2588, 0.0199)
    away = math.degrees(math.atan2(cx - cam[0], cy - cam[1]))      # the square's open side faces the lens
    tw.seat('homs_square', cx, cy, away, margin=0.006)
    frame = ctx.material('Walnut')
    tw.build_board(ctx, 'local:wash_d12s1', stride=1, frame_mat=frame, table_mat=frame)
    # r09 geometry (owner: a room behind the board, no black void): the operations room, dim, and a brass bead
    tw.room(ctx)
    tw.brass_trim()
    minis = tw.collection('Minis')
    tower = tw.place(tw.landmark_mesh('clock', light=0.45), 'ClockTower', cx, cy, 180, coll=minis)
    # r13 materials (critics: the faces were flat glowing white discs that clipped, no glass): a dimmer warm
    # cream dial under a glossy clear coat, so it reads as backlit glass that catches the room's lamp
    tower.data = tower.data.copy()
    for i, m in enumerate(tower.data.materials):
        if m and m.name.startswith('tw_light_on'):
            m2 = m.copy()
            tower.data.materials[i] = m2
            bs = next(nd for nd in m2.node_tree.nodes if nd.type == 'BSDF_PRINCIPLED')
            bs.inputs['Emission Color'].default_value = (1.0, 0.74, 0.44, 1.0)   # r15: amber (was 1, 0.84, 0.6)
            bs.inputs['Emission Strength'].default_value = 1.8                   # r15: 5 still read as flat white
            bs.inputs['Roughness'].default_value = 0.25
            bs.inputs['Coat Weight'].default_value = 1.0
            bs.inputs['Coat Roughness'].default_value = 0.03
    # r03 materials: the square's lit windows and shopfronts get their own emission, strong enough to read as
    # warm points through the depth of field
    sq = tw.glow_windows(td.lm_mesh('homs_square', td.build_homs_square, 'homs_square', light=0.6), 60.0)  # r07: 220 -> 60 (clipped flat white)
    # r06: kept out of glossy rays: block 12's lit shopfront was mirrored in the varnished board just in front
    # of the lens (the white blur bottom-left in r04/r05)
    tw.place(sq, 'HomsSquare', cx, cy, away, coll=minis).visible_glossy = False
    plaza = 0.43 * tw.S
    tw.crowd(ctx, 'Crowd', cx, cy, plaza * 0.55, plaza * 2.6, 170, seed=8, flag_share=0.6,   # r12: 0.4 -> 0.6
             exclude=lambda x, y: abs(x - cx) < plaza * 0.42 and abs(y - cy) < plaza * 0.42, coll=minis,
             poses=td.CROWD_POSES)
    # r12: no flags on the third of the crowd nearest the lens (critics: a thick rigid slab over the crowd)
    td.strip_near_flags('Crowd', cam, 0.33, list(minis.objects))
    tw.atmosphere('Haze', (0.08, 0.08, 0.04), (cx, cy, 0.02), density=0.6, colour=(0.85, 0.8, 0.75))


# r-camera (owner 2026-12-05: real camera moves): a constant-speed slide from the approved still, frames 0-179.
import camera_move  # noqa: E402

_build_still = build


def build(spec, ctx):
    _build_still(spec, ctx)
    camera_move.apply(spec, 179, forward=0.15, up=0.05)


# r-motion (owner 2026-12-05: "make the norias turn and the flags wave too"): frames 0-179; frame 0 is the
# still as built. Flag builders are wrapped at import so each flag can be rebuilt with its phase moved on.
import animate  # noqa: E402

animate.record_flags(tw, td)
_build_camera = build


def build(spec, ctx):
    _build_camera(spec, ctx)
    animate.wave_flags(179)


# r-motion2 (owner 2026-12-05, on the camera-move plates: "the peoples dont move, the firework dont move, the pickups
# dont move!"): a living diorama, frames 0-179, on top of the camera move, the flags. Every figure in the square cheers on its own phase (hops, arms pumping, waving,
# clapping, sway and turn); flag carriers rock their poles; walkers stride.
import animate2  # noqa: E402

_build_motion = build


def build(spec, ctx):
    _build_motion(spec, ctx)
    animate2.crowd(179)
