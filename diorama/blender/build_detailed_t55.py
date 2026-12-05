"""The trailer's detailed T-55 for the board (Blender 5.2.3, headless). The trailer's plates build the tank with
twdetail.build_t55_plus and its second pass (T55_PLUS2: starfish road wheels, sprocket teeth, weld seams, the DShK, the
snorkel, vision blocks, tow hooks), on top of build_models.build_t55. This exports it as t55-detail.glb: LOD0 the
detailed tank, LOD1 the board's own (so the file has the same shape as t55.glb), for the high tier's columns
(fleet.ts modelUrl); the low tier keeps loading t55.glb.

    ~/.local/bin/blender -b --factory-startup --python-exit-code 2 \
        -P diorama/blender/build_detailed_t55.py -- --out diorama/blender/build/raw-detail
    node scripts/optimize-models.mjs --src blender/build/raw-detail
"""
import math
import os
import random
import sys
import zlib

import bpy
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(REPO, 'trailer', 'blender', 'lib'))

import twlib as tw  # noqa: E402
import twdetail as td  # noqa: E402
import build_models as bm  # noqa: E402
from build_models import Builder  # noqa: E402

# The board's segment counts (the plates' 1.6x is for 2160 px frames).
Builder.seg = lambda self, n: n if self.lod == 0 else max(5, int(round(n / 2.2)))
td.T55_PLUS2['on'] = True


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = argv[argv.index('--out') + 1] if '--out' in argv else os.path.join(HERE, 'build', 'raw-detail')
    os.makedirs(out, exist_ok=True)
    _, scale, ao, dust = bm.MODELS['t55']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bm.make_materials()
    tw.ensure_named_materials()
    root = bpy.data.objects.new('t55', None)
    bpy.context.scene.collection.objects.link(root)
    final = Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Scale(scale, 4)
    stats = {}
    for lod, fn in ((0, td.build_t55_plus), (1, bm.build_t55)):
        b = Builder(lod, random.Random(zlib.crc32(f't55:{lod}'.encode())))
        fn(b)
        me = b.finish(f'LOD{lod}', ao, dust, final)
        ob = bpy.data.objects.new(f'LOD{lod}', me)
        bpy.context.scene.collection.objects.link(ob)
        ob.parent = root
        stats[lod] = sum(len(p.vertices) - 2 for p in me.polygons)
    path = os.path.join(out, 't55-detail.glb')
    res = bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_vertex_color='ACTIVE',
                                    export_all_vertex_colors=False, export_normals=True,
                                    export_materials='EXPORT', export_cameras=False,
                                    export_lights=False, export_animations=False,
                                    export_extras=False, export_yup=True, export_apply=True)
    assert res == {'FINISHED'}, res
    vs = bpy.data.objects['LOD0'].data.vertices
    dims = [max(v.co[i] for v in vs) - min(v.co[i] for v in vs) for i in range(3)]
    print(f'DETAILED t55: LOD0 {stats[0]} tris, LOD1 {stats[1]} tris, size x{dims[0]:.3f} y{dims[1]:.3f} '
          f'z{dims[2]:.3f} -> {path}')


main()
