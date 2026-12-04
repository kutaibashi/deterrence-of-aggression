"""Turntable look-check stills of the raw miniature GLBs (Cycles, OptiX, headless).

    ~/.local/bin/blender -b --factory-startup --python-exit-code 2 \
        -P diorama/blender/render_models.py -- --in diorama/blender/build/raw \
        --out diorama/shots/models [--only t55] [--angle 32] [--azimuth -40]

One 3/4 front still per model with the paint tinted in the faction colour it carries at runtime
(<name>.png, LOD0, 768 px) and a smaller LOD1 still (<name>-lod1.png). Neutral studio light.
"""
import bpy
import math
import os
import sys
from mathutils import Vector

TINT = {  # sRGB hex of the faction the model mostly appears in
    'motorcycle': '568749', 'technical': '568749', 'rocket-pickup': '568749', 'bmp1': '568749', 't55': '568749',
    'shaheen': '568749', 't72': 'a23313', 'artillery': 'a23313', 'jet': 'a23313',
    'base': 'a23313', 'airbase': 'a23313', 'armoured-car': 'c5960f', 'walker': '568749', 'guard': 'a23313',
}


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h):
    return tuple(srgb_to_lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))


def setup_render(res):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.refresh_devices()
    for d in prefs.devices:
        d.use = d.type == 'OPTIX'
    if not any(d.use for d in prefs.devices):
        raise SystemExit('no OptiX device')
    sc.cycles.device = 'GPU'
    sc.cycles.samples = 96
    sc.cycles.use_denoising = True
    sc.render.resolution_x = res
    sc.render.resolution_y = int(res * 0.75)
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Base Contrast'
    w = bpy.data.worlds.new('w')
    sc.world = w
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.42, 0.42, 0.43, 1)
    bg.inputs['Strength'].default_value = 0.3


def light(name, loc, energy, size, target):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.energy = energy
    ld.size = size
    ob = bpy.data.objects.new(name, ld)
    ob.location = loc
    d = Vector(target) - Vector(loc)
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(ob)


def render(path_glb, out_png, lod, tint, res, angle, azimuth=-40.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render(res)
    bpy.ops.import_scene.gltf(filepath=path_glb)
    keep = f'LOD{lod}'
    for ob in list(bpy.context.scene.objects):
        if ob.type == 'MESH' and ob.name.split('.')[0] != keep:
            bpy.data.objects.remove(ob)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    centre = (lo + hi) / 2
    size = (hi - lo).length
    ground_z = lo.z if lo.z > -0.01 and lo.z < 0.01 else lo.z - size * 0.15
    # paint tint, matching the runtime (base colour replaced by the faction colour)
    m = bpy.data.materials.get('paint')
    if m:
        bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        mix = bsdf.inputs['Base Color'].links[0].from_node if bsdf.inputs['Base Color'].links else None
        rgb = (*hex_lin(tint), 1.0)
        if mix is not None:
            for inp in mix.inputs:
                if inp.type == 'RGBA' and not inp.is_linked:
                    inp.default_value = rgb
        else:
            bsdf.inputs['Base Color'].default_value = rgb
    # table surface
    bpy.ops.mesh.primitive_plane_add(size=size * 12, location=(centre.x, centre.y, ground_z))
    g = bpy.context.active_object
    gm = bpy.data.materials.new('table')
    gb = next(n for n in gm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    gb.inputs['Base Color'].default_value = (0.32, 0.28, 0.22, 1)
    gb.inputs['Roughness'].default_value = 0.9
    g.data.materials.append(gm)
    # camera: 3/4 front-left (models face -Y), elevated
    cam = bpy.data.cameras.new('cam')
    cam.lens = 70
    co = bpy.data.objects.new('cam', cam)
    bpy.context.scene.collection.objects.link(co)
    bpy.context.scene.camera = co
    az = math.radians(azimuth)
    el = math.radians(angle)
    d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    fov = 2 * math.atan(36 / 2 / cam.lens) * 0.75
    dist = size * 0.4 / math.tan(fov / 2)
    co.location = centre + d * dist
    co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    cam.clip_start = dist * 0.01
    cam.clip_end = dist * 10
    s = size
    light('key', centre + Vector((-1.2 * s, -0.8 * s, 1.8 * s)), 70 * s * s, 1.0 * s, centre)
    light('fill', centre + Vector((1.5 * s, -1.0 * s, 0.6 * s)), 14 * s * s, 1.5 * s, centre)
    light('rim', centre + Vector((0.4 * s, 1.6 * s, 1.0 * s)), 40 * s * s, 1.0 * s, centre)
    bpy.context.scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    src, out, only, angle, az = 'diorama/blender/build/raw', 'diorama/shots/models', None, 32.0, -40.0
    for i, a in enumerate(argv):
        if a == '--in':
            src = argv[i + 1]
        elif a == '--out':
            out = argv[i + 1]
        elif a == '--only':
            only = argv[i + 1].split(',')
        elif a == '--angle':
            angle = float(argv[i + 1])
        elif a == '--azimuth':
            az = float(argv[i + 1])
    os.makedirs(out, exist_ok=True)
    for name, tint in TINT.items():
        if only and name not in only:
            continue
        glb = os.path.abspath(os.path.join(src, f'{name}.glb'))
        render(glb, os.path.abspath(os.path.join(out, f'{name}.png')), 0, tint, 768, angle, az)
        render(glb, os.path.abspath(os.path.join(out, f'{name}-lod1.png')), 1, tint, 384, angle, az)


if __name__ == '__main__':  # render_landmarks.py imports render() without rendering the fleet
    main()
