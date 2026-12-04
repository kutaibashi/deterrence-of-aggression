"""Model proof sheets (not plates): the T-55 before/after its second detail pass, and the crowd wardrobe variants,
built with the shots' own builders and painted-miniature finish, lit by one warm key. Run headless:
    blender -b --factory-startup --python prep/proof_models.py -- t55|crowd|heads OUT.png"""
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(HERE, 'lib'))
import twlib as tw  # noqa: E402
import twdetail as td  # noqa: E402

what, out = sys.argv[sys.argv.index('--') + 1:][:2]
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
td.enable()
tw.PAINT['on'] = True
sc = bpy.context.scene
objs = []


def put(me, x, y=0.0, rz=0.0):
    ob = bpy.data.objects.new(me.name, me)
    sc.collection.objects.link(ob)
    ob.location = (x, y, 0)
    ob.rotation_euler = (0, 0, rz)
    objs.append(ob)
    return ob


if what == 't55':
    td.T55_PLUS2['on'] = False
    a = tw.model_mesh('t55', 'regime')
    a.name = 'T55_before'
    tw._MESHES.clear()
    td.T55_PLUS2['on'] = True
    b = tw.model_mesh('t55', 'regime')
    put(a, -0.0046, rz=math.radians(-125))
    put(b, 0.0046, rz=math.radians(-125))
    cam_loc, tgt, lens = (0.0, -0.024, 0.0095), (0.0, 0.0, 0.001), 50
else:
    td.enable_crowd2()
    if what == 'heads':      # the varied heads round (td.enable_heads2)
        td.enable_heads2()
    n = len(tw.CLOTHES)
    poses = list(tw.POSES)
    k = 0
    for i in range(n):
        me = tw.person_mesh(poses[i % len(poses)], i, beard=(i % 3 == 0))
        put(me, (i % 9 - 4) * 0.0019 + (i // 9) * 0.00095, (i // 9) * 0.0026, rz=math.radians(180 + 12 * ((i * 7) % 5 - 2)))
    rows = (n + 8) // 9
    cam_loc, tgt, lens = (0.0, -0.019, 0.0068), (0.0, (rows - 1) * 0.0013, 0.0011), 50

# ground card, warm key, cool fill
bpy.ops.mesh.primitive_plane_add(size=0.06)
g = bpy.context.object
gm = bpy.data.materials.new('ground')
gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.06, 0.05, 0.04, 1)
gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
g.data.materials.append(gm)
for name, loc, power, size, temp in (('Key', (-0.02, -0.02, 0.03), 0.03, 0.012, (1.0, 0.85, 0.7)),
                                     ('Fill', (0.03, -0.01, 0.015), 0.015, 0.03, (0.75, 0.82, 1.0))):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.energy, ld.size, ld.color = power, size, temp
    lo = bpy.data.objects.new(name, ld)
    sc.collection.objects.link(lo)
    lo.location = loc
    lo.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
cd = bpy.data.cameras.new('C')
cd.lens, cd.clip_start, cd.clip_end = lens, 0.0002, 1.0
cam = bpy.data.objects.new('C', cd)
sc.collection.objects.link(cam)
cam.location = cam_loc
cam.rotation_euler = (Vector(tgt) - Vector(cam_loc)).to_track_quat('-Z', 'Y').to_euler()
sc.camera = cam
w = bpy.data.worlds.new('W')
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.012, 0.011, 0.009, 1)
sc.world = w
sc.render.engine = 'CYCLES'
pr = bpy.context.preferences.addons['cycles'].preferences
pr.compute_device_type = 'OPTIX'
pr.get_devices()
for d in pr.devices:
    d.use = d.type == 'OPTIX'
sc.cycles.device = 'GPU'
sc.cycles.samples = 256
sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'AgX'
sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print('PROOF OK', out, len(objs))
