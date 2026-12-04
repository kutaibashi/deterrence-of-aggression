"""B9 Saydnaya (f 1200-1380): the prison, quiet, before dawn on 8 Dec (d12s2); the gate's two leaves stand open
and light falls in through it. No figures. Geometry only; look, world, lights and camera are spec.json's."""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "lib"))
import twlib as tw  # noqa: E402


GATE_W = 0.12          # gate opening (board units), leaves hinged at x = +-GATE_W/2 on the front wall
FRONT = 0.62


def build(spec, ctx):
    tw.DUST.update(amount=0.0, cut=None)
    sx_, sy_ = tw.ll(36.33, 33.666)
    tw.flatten(sx_, sy_, 0.75 * tw.S, 0.7 * tw.S, 0.006)       # the compound stands on a levelled terrace
    frame = ctx.material('Walnut')
    tw.build_board(ctx, 'local:wash_d12s2', stride=1, frame_mat=frame, table_mat=frame)
    minis = tw.collection('Minis')
    sx_, sy_ = tw.ll(36.33, 33.666)
    heading = 180
    tw.place(tw.landmark_mesh('saydnaya'), 'Saydnaya', sx_, sy_, heading, coll=minis)
    gz = tw.ground_z(sx_, sy_)
    rot = -math.radians(heading)
    for side, s in (('GateL', -1), ('GateR', 1)):
        me = tw.build_mesh('gate.%s' % side, tw.blm.gate_leaf(-s), tw.S, 0.03, 0.0)
        tw.assign(me, tw.model_materials('neutral'))
        hx, hy = s * GATE_W / 2 * tw.S, FRONT * tw.S
        wx = sx_ + hx * math.cos(rot) - hy * math.sin(rot)
        wy = sy_ + hx * math.sin(rot) + hy * math.cos(rot)
        ob = tw.link(bpy.data.objects.new(side, me), minis)
        ob.location = (wx, wy, gz)
        ob.rotation_euler = (0, 0, rot + s * math.radians(-100))   # swung wide open, outwards
    tw.atmosphere('Haze', (0.06, 0.06, 0.03), (sx_, sy_ - 0.004, 0.02), density=1.2, colour=(0.85, 0.85, 0.9))
    tw.motes('Motes', (sx_, sy_ - 0.009, gz + 0.002), (0.01, 0.01, 0.004), 250, radius=0.00003, seed=9)
