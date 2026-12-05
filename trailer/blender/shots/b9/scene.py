"""B9 Saydnaya (f 1200-1380): the prison, quiet, before dawn on 8 Dec (d12s2); the gate's two leaves stand open
and light falls in through it. No figures. Geometry only; look, world, lights and camera are spec.json's.

r01 geometry: the walls' coping, razor wire and floodlights, the asphalt road to the gate, barred gate leaves
(twdetail.gate_leaf2), the terrace through the shared seat(), scrub on the slopes. r02 materials: TEXTURED."""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "lib"))
import twlib as tw  # noqa: E402
import twdetail as td  # noqa: E402

TEXTURED = True


GATE_W = 0.12          # gate opening (board units), leaves hinged at x = +-GATE_W/2 on the front wall
FRONT = 0.62


def build(spec, ctx):
    td.enable(detail=True, textures=TEXTURED, terrain=TEXTURED)
    # r13 materials (owner: no flat satin plastic): the painted-miniature finish (wash, edge wear, matte)
    tw.PAINT['on'] = True
    tw.DUST.update(amount=0.0, cut=None)
    sx_, sy_ = tw.ll(36.33, 33.666)
    tw.seat('saydnaya', sx_, sy_, 180, margin=0.006)           # the compound stands on a levelled terrace
    frame = ctx.material('Walnut')
    tw.build_board(ctx, 'local:wash_d12s2', stride=1, frame_mat=frame, table_mat=frame)
    # r12 geometry (owner: a room behind the board, no black void): the operations room, dim, and a brass bead
    tw.room(ctx, glow=0.03)   # r14: darker room
    tw.brass_trim()
    minis = tw.collection('Minis')
    sx_, sy_ = tw.ll(36.33, 33.666)
    heading = 180
    # r04 materials: the wings' lit windows, the gatehouse window and the watchtower lamps glow
    tw.place(tw.glow_windows(tw.landmark_mesh('saydnaya'), 1.5, colour=(1.0, 0.7, 0.4)), 'Saydnaya', sx_, sy_,
             heading, coll=minis)
    gz = tw.ground_z(sx_, sy_)
    rot = -math.radians(heading)
    for side, s in (('GateL', -1), ('GateR', 1)):
        me = tw.build_mesh('gate.%s' % side, td.gate_leaf2(-s), tw.S, 0.03, 0.0)
        tw.assign(me, tw.model_materials('neutral'))
        hx, hy = s * GATE_W / 2 * tw.S, FRONT * tw.S
        wx = sx_ + hx * math.cos(rot) - hy * math.sin(rot)
        wy = sy_ + hx * math.sin(rot) + hy * math.cos(rot)
        ob = tw.link(bpy.data.objects.new(side, me), minis)
        ob.location = (wx, wy, gz)
        ob.rotation_euler = (0, 0, rot + s * math.radians(-100))   # swung wide open, outwards
    tw.scatter('Scrub', (sx_ - 0.03, sx_ + 0.03, sy_ - 0.035, sy_ + 0.03), 1600, 2200, seed=49,
               exclude=lambda x, y: abs(x - sx_) < 0.0098 and abs(y - sy_) < 0.0093, coll=minis, dust=False)
    # r11: the lawn before the gate flocked with static grass (owner: a flat green plastic carpet)
    # r15 (critics: a speckled noise smear hiding the board's coat): sparse short tufts, so the painted coat reads
    tw.static_grass('Lawn', (sx_ - 0.013, sx_ + 0.013, sy_ - 0.017, sy_ - 0.0081), 2200, seed=51, coll=minis,
                    h=(0.00007, 0.00018))
    # r06: haze 1.2 -> 0.35 (at 1.2 it turned the prison into a glowing mass)
    tw.atmosphere('Haze', (0.06, 0.06, 0.03), (sx_, sy_ - 0.004, 0.02), density=0.35, colour=(0.85, 0.85, 0.9))
    # a focus marker between the gate and the prison's hub (for a camera round: focus there, gate and prison
    # both inside the depth of field)
    fm = tw.link(bpy.data.objects.new('FocusMid', None), minis)
    fm.location = (sx_ + 0.0005, sy_ - 0.0035, gz + 0.0015)
    # r08: motes 250 -> 70 (once the prison came into focus their discs cluttered it)
    # r10: motes 70 -> 15 (critics: dozens of round bokeh discs across the frame, sky to grass)
    tw.motes('Motes', (sx_, sy_ - 0.009, gz + 0.002), (0.01, 0.01, 0.004), 15, radius=0.00003, seed=9)


# r-camera (owner 2026-12-05: real camera moves): a constant-speed slide from the approved still, frames 0-179.
import camera_move  # noqa: E402

_build_still = build


def build(spec, ctx):
    _build_still(spec, ctx)
    camera_move.apply(spec, 179, forward=0.10)


# r-motion2 (owner 2026-12-05, on the camera-move plates: "the peoples dont move, the firework dont move, the pickups
# dont move!"): a living diorama, frames 0-179, on top of the camera move. The gate's two leaves swing open on their hinges (closed at frame 0, standing open
# as in the still from frame 135); the motes drift.
import animate2  # noqa: E402

_build_motion = build


def build(spec, ctx):
    _build_motion(spec, ctx)
    for side, s in (('GateL', -1), ('GateR', 1)):
        ob = bpy.data.objects[side]
        z_open = ob.rotation_euler.z
        animate2.swing(ob, z_open + s * math.radians(100), z_open, 15, 135, 179)
    if 'Motes' in bpy.data.objects:
        animate2.drift(bpy.data.objects['Motes'], 179, (0.0015, 0.001, 0.0004))
