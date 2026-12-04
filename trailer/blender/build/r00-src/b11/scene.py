"""B11 Damascus (f 1560-1710): dawn over the Umayyad Mosque on 8 Dec (d12s3), crowds with the three-star flag,
fireworks over the city (at most 3 flashes a second in the sequence). Geometry only; look, world, lights and
camera are spec.json's."""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "lib"))
import twlib as tw  # noqa: E402


def build(spec, ctx):
    tw.DUST.update(amount=0.0, cut=None)
    frame = ctx.material('Walnut')
    tw.build_board(ctx, 'local:wash_d12s3', stride=1, frame_mat=frame, table_mat=frame)
    minis = tw.collection('Minis')
    ux, uy = tw.ll(36.292, 33.513)
    tw.place(tw.landmark_mesh('umayyad', light=0.4), 'Umayyad', ux, uy, 180, coll=minis)
    hw, hd = 0.778 * tw.S, 0.498 * tw.S
    tw.crowd(ctx, 'Crowd', ux + 0.004, uy - hd - 0.0045, 0.0, 0.0055, 130, seed=11, flag_share=0.4, face=(ux, uy),
             exclude=lambda x, y: abs(x - ux) < hw + 0.0006 and abs(y - uy) < hd + 0.0006, coll=minis)
    tw.crowd(ctx, 'CrowdW', ux - hw - 0.005, uy - 0.002, 0.0, 0.004, 50, seed=12, flag_share=0.3,
             face=(ux, uy), exclude=lambda x, y: abs(x - ux) < hw + 0.0006 and abs(y - uy) < hd + 0.0006, coll=minis)
    gz = tw.ground_z(ux, uy)
    fw = tw.collection('Fireworks')
    for k, (dx, dy, h, r, col) in enumerate([(-0.009, 0.014, 0.020, 0.0045, (0.35, 1.0, 0.45)),
                                              (0.011, 0.02, 0.025, 0.0055, (1.0, 0.95, 0.85)),
                                              (0.001, 0.03, 0.016, 0.0035, (1.0, 0.25, 0.2))]):
        tw.firework('Burst_%d' % k, (ux + dx, uy + dy, gz + h), r, 120, col, strength=14.0, seed=20 + k, coll=fw)
    tw.atmosphere('Haze', (0.12, 0.12, 0.07), (ux, uy + 0.02, 0.03), density=0.25, colour=(0.95, 0.85, 0.8))
