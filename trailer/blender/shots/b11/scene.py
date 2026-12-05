"""B11 Damascus (f 1560-1710): dawn over the Umayyad Mosque on 8 Dec (d12s3), crowds with the three-star flag,
fireworks over the city (at most 3 flashes a second in the sequence). Geometry only; look, world, lights and
camera are spec.json's.

r01 geometry: the relief levelled under the mosque (r00's hill rose through its west end), the mosque's detail
(twdetail.build_umayyad_plus), crowds in more poses with fuller flags, scrub and rocks on the near slopes, the
fireworks moved inside the central 9:16 column. r02 materials: TEXTURED (Gemini sets on the stone, mosaic, lead
and the relief)."""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "lib"))
import twlib as tw  # noqa: E402
import twdetail as td  # noqa: E402

TEXTURED = True

# burst centres picked on the plate (x 0.39 / 0.61 / 0.50 of the width, all inside the central 1080 px column) and
# set at the mosque's focus distance (0.030-0.032 m from the lens), so the depth of field keeps the sparks streaks
BURSTS = [((-0.30756, -0.15621, 0.02302), 0.0031, (0.35, 1.0, 0.45)),
          ((-0.29886, -0.15829, 0.02458), 0.0032, (1.0, 0.95, 0.85)),
          ((-0.30408, -0.15944, 0.01929), 0.0026, (1.0, 0.25, 0.2))]


def build(spec, ctx):
    td.enable(detail=True, textures=TEXTURED, terrain=TEXTURED)
    td.enable_crowd2()   # r11 geometry: crowd variety
    td.enable_heads2(flag_spread=0.4)   # r16: flags at varied heights; r14 geometry: varied heads (hair, keffiyehs, skullcaps, draped hijabs), livelier flags
    # r10 materials (owner: no flat satin plastic): the painted-miniature finish (wash, edge wear, matte)
    tw.PAINT['on'] = True
    # r03 materials (owner: "warm stone for the Umayyad"): the honey-ochre grade of the limestone set
    tw.TX_SET_OVERRIDE['tx_ablaq'] = 'ablaq_warm'
    tw.DUST.update(amount=0.0, cut=None)
    ux, uy = tw.ll(36.292, 33.513)
    tw.seat('umayyad', ux, uy, 180, margin=0.006)
    frame = ctx.material('Walnut')
    tw.build_board(ctx, 'local:wash_d12s3', stride=1, frame_mat=frame, table_mat=frame)
    # r09 geometry (owner: a room behind the board, no black void): the operations room, dim, and a brass bead
    tw.room(ctx)
    tw.brass_trim()
    minis = tw.collection('Minis')
    tw.place(tw.glow_windows(tw.landmark_mesh('umayyad', light=0.4), 1.8), 'Umayyad', ux, uy, 180, coll=minis)
    # r11 geometry: warm light from the windows onto the masonry (emitters the camera never sees)
    gz = tw.ground_z(ux, uy)
    cyd = (-0.46 - 0.1) / 2 + 0.03
    wpts = [(0.105 * math.cos(2 * math.pi * (i + 0.5) / 8), cyd + 0.105 * math.sin(2 * math.pi * (i + 0.5) / 8), 0.30)
            for i in range(8)] + [(x, -0.05, 0.205) for x in (-0.045, 0.0, 0.045)]
    for k, (lx, ly, lz) in enumerate(wpts):
        td.light_proxy('WinLight_%d' % k, (ux - lx * tw.S, uy - ly * tw.S, gz + lz * tw.S), 0.012 * tw.S,
                       (1.0, 0.66, 0.36), 160.0 if k < 8 else 280.0, coll=minis)   # r15: 450 (dome ran hot)
    hw, hd = 0.80 * tw.S, 0.52 * tw.S

    def on_mosque(x, y, m=0.0006):
        return abs(x - ux) < hw + m and abs(y - uy) < hd + m

    tw.crowd(ctx, 'Crowd', ux + 0.004, uy - hd - 0.0045, 0.0, 0.0055, 130, seed=11, flag_share=0.45, face=(ux, uy),
             exclude=on_mosque, coll=minis, poses=td.CROWD_POSES)
    tw.crowd(ctx, 'CrowdW', ux - hw - 0.005, uy - 0.002, 0.0, 0.004, 50, seed=12, flag_share=0.4,
             face=(ux, uy), exclude=on_mosque, coll=minis, poses=td.CROWD_POSES)
    # r16 (critics on r14: the near crowd a wall of flag cards hiding the figures): no flags on the 40 % of each
    # crowd nearest the lens
    for nm in ('Crowd', 'CrowdW'):
        td.strip_near_flags(nm, (-0.315, -0.189), 0.4, list(minis.objects))
    crowd_c = [(ux + 0.004, uy - hd - 0.0045, 0.0062), (ux - hw - 0.005, uy - 0.002, 0.0047)]
    tw.scatter('Scrub', (ux - 0.04, ux + 0.04, uy - 0.03, uy + 0.04), 1400, 2600, seed=31,
               exclude=lambda x, y: on_mosque(x, y, 0.0015) or any((x - a) ** 2 + (y - b) ** 2 < r * r
                                                                    for a, b, r in crowd_c),
               coll=minis, dust=False)
    fw = tw.collection('Fireworks')
    for k, (c, r, col) in enumerate(BURSTS):
        td.firework2('Burst_%d' % k, c, r, 110, col, strength=30.0, seed=20 + k, coll=fw, light=70.0)  # r11, r12/r13 tuned; r15: burst light 220 -> 70 (the scene went green and bright)
    tw.atmosphere('Haze', (0.12, 0.12, 0.07), (ux, uy + 0.02, 0.03), density=0.25, colour=(0.95, 0.85, 0.8))


# r-camera (owner 2026-12-05: real camera moves): a constant-speed slide from the approved still, frames 0-149.
import camera_move  # noqa: E402

_build_still = build


def build(spec, ctx):
    _build_still(spec, ctx)
    camera_move.apply(spec, 149, forward=0.06, up=0.04)


# r-motion (owner 2026-12-05: "make the norias turn and the flags wave too"): frames 0-149; frame 0 is the
# still as built. Flag builders are wrapped at import so each flag can be rebuilt with its phase moved on.
import animate  # noqa: E402

animate.record_flags(tw, td)
_build_camera = build


def build(spec, ctx):
    _build_camera(spec, ctx)
    animate.wave_flags(149)


# (start frame, BURSTS index, seed, radius scale, colour or None for the burst's own, centre offset)
FIREWORKS = [(-22, 0, 120, 1.0, None, (0.0, 0.0, 0.0)),
             (4, 2, 121, 0.95, None, (0.0006, 0.0, 0.0008)),
             (24, 1, 122, 1.0, None, (0.0, 0.0, 0.0)),
             (44, 0, 123, 0.9, (1.0, 0.95, 0.85), (-0.0008, 0.0004, 0.0016)),
             (64, 2, 124, 1.05, (0.35, 1.0, 0.45), (0.0, 0.0, 0.0)),
             (84, 1, 125, 0.9, (1.0, 0.25, 0.2), (0.001, -0.0005, -0.001)),
             (104, 0, 126, 1.0, None, (0.0, 0.0, -0.0006)),
             (124, 2, 127, 1.0, (1.0, 0.95, 0.85), (0.0, 0.0, 0.001))]


# r-motion2 (owner 2026-12-05, on the camera-move plates: "the peoples dont move, the firework dont move, the pickups
# dont move!"): a living diorama, frames 0-149, on top of the camera move, the flags. Every figure cheers on its own phase (hops, arms, sway, turn; flag carriers rock
# their poles); the three frozen bursts give way to eight live ones, launched and blooming at staggered frames
# (never more than two shells breaking in a second, inside the central column).
import animate2  # noqa: E402

_build_motion = build


def build(spec, ctx):
    _build_motion(spec, ctx)
    animate2.remove_objects(['Burst_%d' % k for k in range(3)] + ['Burst_%d_light' % k for k in range(3)])
    animate2.fireworks(BURSTS, 149, FIREWORKS, coll=tw.collection('Fireworks'))
    animate2.crowd(149)
