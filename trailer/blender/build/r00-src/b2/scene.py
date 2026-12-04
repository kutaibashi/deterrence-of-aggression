"""B2 the break (signature, f 240-360): a swarm of Shaheen drones passes low through the lens; its wash blows a
clean line through the dust: grey frozen board on the left, the board's colour (d1s1) on the right. Geometry,
the drones' flight (keyframes) and motion blur for the pass; look, world, lights and camera are spec.json's."""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'lib'))
import twlib as tw  # noqa: E402

KEY = 60                     # local frame of the key still (the plate runs 0-119)
CAM = Vector((-0.2042, 0.2250))
D = Vector((-0.745, 0.667)).normalized()      # the line runs from the lens towards Idlib
R = Vector((D.y, -D.x))                       # right of the line


def build(spec, ctx):
    scene = bpy.context.scene
    cut = bpy.data.objects.new('DustCut', None)
    tw.link(cut)
    o = CAM + D * 0.004 + R * -0.0016
    cut.location = (o.x, o.y, 0.0)
    cut.rotation_euler = (0, 0, math.atan2(-D.x, D.y))
    tw.DUST.update(amount=0.85, cut=cut, soft=0.0012)
    frame = ctx.material('Walnut')
    tw.build_board(ctx, 'local:wash_d1s1', stride=1, frame_mat=frame, table_mat=frame)
    minis = tw.collection('Minis')
    # the frozen front: regime armour on both sides of the line (greyed on the left, painted on the right)
    for i, (m, a, s, hd) in enumerate([('t72', 0.020, -0.006, 300), ('bmp1', 0.034, 0.007, 285),
                                         ('t72', 0.050, -0.010, 292), ('t55', 0.066, 0.012, 280),
                                         ('artillery', 0.085, -0.004, 300)]):
        p = CAM + D * a + R * s
        tw.place(tw.model_mesh(m, 'regime'), 'Front_%02d' % i, p.x, p.y, hd, coll=minis, sink=0.0004)
    # the swarm: five drones flying up the line, low; the first one passes just over the lens
    swarm = tw.collection('Swarm')
    drone = tw.model_mesh('shaheen', 'liberated')
    flights = [  # (lateral offset, height over ground, lead distance at KEY, speed m/frame)
        (0.0026, 0.0118, 0.0065, 0.0007),
        (-0.0012, 0.0062, 0.026, 0.0007),
        (0.0030, 0.0074, 0.036, 0.0007),
        (-0.0034, 0.0085, 0.047, 0.0007),
        (0.0008, 0.0095, 0.060, 0.0007),
    ]
    head = math.degrees(math.atan2(D.x, D.y))
    for i, (lat, hgt, lead, v) in enumerate(flights):
        ob = bpy.data.objects.new('Shaheen_%d' % i, drone)
        tw.link(ob, swarm)
        for f in (0, 119):
            p = CAM + D * (lead + (f - KEY) * v) + R * lat
            ob.location = (p.x, p.y, tw.ground_z(p.x, p.y) + hgt)
            ob.rotation_euler = (math.radians(-4), math.radians(8 if i % 2 else -6), -math.radians(head))
            ob.keyframe_insert('location', frame=f)
            ob.keyframe_insert('rotation_euler', frame=f)
        if i == 1:
            ob.name = 'LeadDrone'
    # the wash: dust thrown up along the cut
    for k in range(4):
        p = CAM + D * (0.012 + k * 0.016) + R * -0.0012
        sm = tw.smoke_column('Wash_%d' % k, p.x, p.y, 0.0035, 0.005, density=2500.0,
                             colour=(0.55, 0.52, 0.48), seed=k)
        sm.scale = (0.0018, 0.009, 0.0035)
        sm.rotation_euler = (0, 0, math.atan2(-D.x, D.y))
    tw.atmosphere('Haze', (0.2, 0.14, 0.06), (-0.23, 0.245, 0.03), density=0.12)
    tw.motes('Motes', (-0.214, 0.236, 0.012), (0.03, 0.03, 0.016), 300, radius=0.00005, seed=5)
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = 0.5
    scene.frame_start, scene.frame_end = 0, 119
    scene.frame_set(KEY)
