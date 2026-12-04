"""B1 cold open: the whole board frozen under grey dust in the dark. A low crawl over the dusty relief east of
Idlib, past the regime's dug-in tanks on the frozen front (d1s1, before the battle) towards Idlib's clock tower,
stopped, under the one lamp. Geometry only; look, world, lights and camera are spec.json's."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'lib'))
import twlib as tw  # noqa: E402

# regime armour dug in along the frozen front east of Idlib (d1s1), in a staggered line running north
LINE = ['t72', 'bmp1', 't55', 'artillery', 't72', 't72', 'bmp1', 't72', 't55', 'artillery']


def front_line():
    out = []
    for i, m in enumerate(LINE):
        lat = 35.69 + i * 0.05
        lon = 36.935 + (0.03 if i % 2 else 0.0) + 0.012 * ((i * 7) % 3)
        out.append((m, lon, lat, 278 + (i * 37) % 24))
    return out


def build(spec, ctx):
    tw.DUST.update(amount=0.85, cut=None)
    frame = ctx.material('Walnut')
    tw.build_board(ctx, 'local:wash_d1s1', stride=1, frame_mat=frame, table_mat=frame)
    minis = tw.collection('Minis')
    hx, hy = tw.ll(36.958, 35.812)
    tw.place(tw.model_mesh('t72', 'regime'), 'HeroTank', hx, hy, 287, coll=minis, sink=0.0004)
    for i, (m, lo, la, hd) in enumerate(front_line()):
        x, y = tw.ll(lo, la)
        tw.place(tw.model_mesh(m, 'regime'), 'Front_%02d_%s' % (i, m), x, y, hd, coll=minis, sink=0.0004)
    mx, my = tw.ll(36.99, 35.93)
    tw.place(tw.model_mesh('mi8', 'regime'), 'Mi8', mx, my, 250, coll=minis)
    ix, iy = tw.ll(36.633, 35.931)
    tw.place(tw.landmark_mesh('idlib'), 'IdlibTower', ix, iy, 120, coll=minis)
    # room dust: haze for the lamp's shaft and motes hanging in it
    tw.atmosphere('Haze', (0.22, 0.14, 0.1), (-0.25, 0.225, 0.052), density=0.12)
    tw.motes('Motes', (-0.222, 0.224, 0.016), (0.04, 0.03, 0.02), 400, radius=0.00005, seed=3)
