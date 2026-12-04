"""B6 Hama (f 780-900): Hama's norias on the Orontes turning through smoke at dusk on 5 Dec (d9s2), fighters
with the flag on the near bank. Geometry only; look, world, lights and camera are spec.json's."""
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
    tw.build_board(ctx, 'local:wash_d9s2', stride=1, frame_mat=frame, table_mat=frame)
    minis = tw.collection('Minis')
    hx, hy = tw.ll(36.758, 35.132)
    hy += 0.25 * tw.S                     # the board's own nudge for the norias
    tw.place(tw.landmark_mesh('norias'), 'Norias', hx, hy, 180, coll=minis)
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
    tw.atmosphere('Haze', (0.1, 0.1, 0.04), (hx, hy, 0.02), density=0.5, colour=(0.9, 0.82, 0.7))
