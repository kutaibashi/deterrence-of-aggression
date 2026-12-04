"""B8 Homs (f 1020-1200): the clock tower in Homs's square at night (8 Dec, d12s1), the crowd gathering with
the three-star flag. Geometry only; look, world, lights and camera are spec.json's."""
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
    tw.build_board(ctx, 'local:wash_d12s1', stride=1, frame_mat=frame, table_mat=frame)
    minis = tw.collection('Minis')
    cx, cy = tw.ll(36.709, 34.731)
    tw.place(tw.landmark_mesh('clock', light=1.0), 'ClockTower', cx, cy, 180, coll=minis)
    plaza = 0.43 * tw.S
    tw.crowd(ctx, 'Crowd', cx, cy, plaza * 0.55, plaza * 2.6, 170, seed=8, flag_share=0.4,
             exclude=lambda x, y: abs(x - cx) < plaza * 0.42 and abs(y - cy) < plaza * 0.42, coll=minis)
    tw.atmosphere('Haze', (0.08, 0.08, 0.04), (cx, cy, 0.02), density=0.6, colour=(0.85, 0.8, 0.75))
