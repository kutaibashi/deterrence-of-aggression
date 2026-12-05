"""B1 cold open: the whole board frozen under grey dust in the dark. A low crawl over the dusty relief east of
Idlib, past the regime's dug-in tanks on the frozen front (d1s1, before the battle) towards Idlib's clock tower,
stopped, under the one lamp. Geometry only; look, world, lights and camera are spec.json's.

r01 geometry: the vehicles' detail (twdetail), the relief levelled under Idlib's tower, scrub and stones.
r02 materials: TEXTURED (Gemini armour on the armour, the relief's micro-detail)."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'lib'))
import twlib as tw  # noqa: E402
import twdetail as td  # noqa: E402

TEXTURED = True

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
    td.enable(detail=True, textures=TEXTURED, terrain=TEXTURED)
    td.T55_PLUS2['on'] = True   # r17 geometry: the T-55's second detail pass
    # r16 materials (owner: no flat satin plastic): the painted-miniature finish (wash, edge wear, matte)
    tw.PAINT['on'] = True
    td.T72_PLUS2['on'] = True   # r12 geometry: the T-72's second detail pass (owner: simple and blocky)
    # r06 materials: dust 0.85 -> 0.35 (the coat greyed every surface to one beige)
    tw.DUST.update(amount=0.35, cut=None)
    # r11 materials: the board alone takes a heavier neutral grey coat (the frozen years; the pink coat read
    # muddy), so the regime paint on the armour stands off the ground
    tw.DUST['board'] = 0.06   # r18/r19: less dust veil (0.3 lifted the red-brown to salmon)
    tw.BOARD_PAINT.update(crisp=0.3, sat=1.85, val=0.9)   # r18/r19: richer, cleaner red-brown (B2's hue)
    # r20 materials (coordinator: the freed green louder than B2's): the green coat alone warmer, calmer, darker
    tw.BOARD_PAINT.update(ghue=0.465, gsat=1.0, gval=0.7)   # r21: r20 (0.47, 0.72, 0.8) went grey-mint
    ix, iy = tw.ll(36.633, 35.931)
    tw.seat('idlib', ix, iy, 120, margin=0.004)
    frame = ctx.material('Walnut')
    tw.build_board(ctx, 'local:wash_d1s1', stride=1, frame_mat=frame, table_mat=frame)
    # r15 geometry (owner: a room behind the board, no black void): the operations room, dim, and a brass bead
    tw.room(ctx)
    tw.brass_trim()
    minis = tw.collection('Minis')
    hx, hy = tw.ll(36.958, 35.812)
    tw.place(tw.model_mesh('t72', 'regime'), 'HeroTank', hx, hy, 287, coll=minis, sink=0.0004)
    for i, (m, lo, la, hd) in enumerate(front_line()):
        x, y = tw.ll(lo, la)
        tw.place(tw.model_mesh(m, 'regime'), 'Front_%02d_%s' % (i, m), x, y, hd, coll=minis, sink=0.0004)
    mx, my = tw.ll(36.99, 35.93)
    tw.place(tw.model_mesh('mi8', 'regime'), 'Mi8', mx, my, 250, coll=minis)
    tw.place(tw.landmark_mesh('idlib'), 'IdlibTower', ix, iy, 120, coll=minis)
    # dusty scrub and stones on the frozen plain round the dug-in armour (greyed by the same dust coat)
    units = [(hx, hy)] + [tw.ll(lo, la) for _, lo, la, _ in front_line()]
    tw.scatter('Scrub', (-0.27, -0.185, 0.19, 0.26), 2200, 1600, seed=41,
               exclude=lambda x, y: any((x - a) ** 2 + (y - b) ** 2 < 0.0045 ** 2 for a, b in units) or
               (x - ix) ** 2 + (y - iy) ** 2 < 0.007 ** 2, coll=minis)
    # room dust: haze for the lamp's shaft and motes hanging in it
    # r07: haze 0.12 -> 0.03 (owner: no haze veil); the lamp shaft keeps a trace
    tw.atmosphere('Haze', (0.22, 0.14, 0.1), (-0.25, 0.225, 0.052), density=0.03)
    # r10: motes 400 -> 60 and kept low over the board (against the black room they read as a starfield)
    tw.motes('Motes', (-0.222, 0.224, 0.011), (0.04, 0.03, 0.008), 60, radius=0.00005, seed=3)


# r-camera (owner 2026-12-05: real camera moves): a constant-speed slide from the approved still, frames 0-239.
import camera_move  # noqa: E402

_build_still = build


def build(spec, ctx):
    _build_still(spec, ctx)
    camera_move.apply(spec, 239, forward=0.12, right=0.03)


# r-motion2 (owner 2026-12-05, on the camera-move plates: "the peoples dont move, the firework dont move, the pickups
# dont move!"): a living diorama, frames 0-239, on top of the camera move. The dug-in armour rolls forward along its headings (the towed guns stay); the Mi-8
# lifts and flies on along its heading, its main rotor spinning; the motes drift.
import animate2  # noqa: E402
import bpy  # noqa: E402

_build_motion = build


def build(spec, ctx):
    _build_motion(spec, ctx)
    obs = bpy.data.objects
    armour = [o for o in obs if o.name == 'HeroTank' or (o.name.startswith('Front_') and 'artillery' not in o.name)]
    animate2.roll(armour, 239, 0.004)
    animate2.fly_helicopter('Mi8', 239, 0.035, 0.006)
    if 'Motes' in obs:
        animate2.drift(obs['Motes'], 239, (0.002, 0.001, 0.0006))
