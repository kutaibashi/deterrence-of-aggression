"""The trailer's detailed landmarks for the board (Blender 5.2.3, headless). The trailer's hero plates build the
landmarks with twdetail's finer builders (trailer/blender/lib/twdetail.py); the board shows build_landmarks.py's
simpler ones first. This script builds the detailed ones with the trailer's own builders and exports one light GLB per
landmark, which the page loads when its camera comes near (src/scene/landmarkDetail.ts):

    ~/.local/bin/blender -b --factory-startup --python-exit-code 2 \
        -P diorama/blender/build_detailed_landmarks.py -- --out diorama/blender/build/landmarks [--only citadel]
    node scripts/optimize-landmarks.mjs        # meshopt -> public/landmarks/<name>.glb
    node scripts/check-landmarks.mjs           # names, materials, footprint, budget

- citadel   twdetail.build_citadel2: the steep glacis in courses, the bridge on open pointed arches, the gate block
            with its flanking towers and machicolations, the taller crenellated ring wall with fourteen towers.
- norias    twdetail.build_norias_base and three noria_wheel()s (rims, spokes, paddles, water boxes), the wheels
            joined to the base where the trailer places them (static here: one mesh).
- clock     twdetail.build_clock_plus: Homs' tower with hour marks, the gallery's corbels, the lantern's columns.
- umayyad   twdetail.build_umayyad_plus: arcade columns, the gold frieze, stepped merlons, the minarets' galleries.
- saydnaya  twdetail.build_saydnaya_plus with the barred gate (gate_leaf2), the leaves `gate_l` / `gate_r` hinged at
            their origins as in the simple model.

Idlib's tower and Daraa's Omari mosque have no detailed builder in the trailer (its plates use the board's own), so
they are not built here.

Every GLB: root <name> with one mesh node `LOD0` (and Saydnaya's two gate leaves). The page treats it exactly as the
simple model's LOD0: the same two materials (`stone`, every colour in COLOR_0 with the baked wear; `light`, the windows
and lamps), the same frame (scene units, origin at the ground centre, exported facing +Z). Each model is fitted (a
per-axis scale and a shift, printed) to the simple model's LOD0 bounds, so the footprint `rect` and `height` in
src/scene/landmarks.ts, the pads, labels and layout hold for both. The trailer's Gemini texture sets are not used:
the board's landmarks are painted stone in vertex colour (the trailer's contract for landmarks too).
"""
import math
import os
import random
import sys
import zlib

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
TRAILER_LIB = os.path.join(REPO, 'trailer', 'blender', 'lib')
# The trailer's copies first: its build_landmarks is importable (the board's runs main() on import).
sys.path.insert(0, TRAILER_LIB)

import twlib as tw  # noqa: E402  (patches Builder: routed materials, finer LOD0 segments)
import twdetail as td  # noqa: E402  (registers the detailed builders)
import build_models as bm  # noqa: E402
import build_landmarks as blm  # noqa: E402
from build_models import Builder, mat4  # noqa: E402

# The plates' 1.6x LOD0 segments are for 2160 px frames; at board scale the board's own segment counts are enough.
SEG_SCALE = 1.0
Builder.seg = lambda self, n: max(5, int(round(n * SEG_SCALE)))

# The board's landmarks carry two materials: stone (colour in COLOR_0) and light. The trailer's builders also use
# metal (razor wire, posts, gate steel) and texture slots (asphalt): they become stone with their tint baked in.
_commit_routed = Builder._commit
STEEL_GREY = (0.30, 0.30, 0.31)


SKIP = {'n': 0}


def _board_commit(self, t, mat, m, bev, tint):
    if SKIP['n'] > 0:
        SKIP['n'] -= 1
        t.free()
        return None
    if mat == 'tx_asphalt':
        # Saydnaya's road to the gate and its two kerbs (the next two parts) run 0.3 out past the compound's front:
        # off the simple model's footprint, onto the board's ground. Left out.
        SKIP['n'] = 2
        t.free()
        return None
    if mat not in ('stone', 'light'):
        tint = tint or (STEEL_GREY if mat in ('metal', 'glass') else (0.55, 0.55, 0.55))
        mat = 'stone'
    return _commit_routed(self, t, mat, m, bev, tint)


Builder._commit = _board_commit

# Saydnaya's razor wire: the plates coil a 10 x 4 torus every 11 mm along the walls (38k triangles). At board scale a
# coil is under a pixel: every other coil, 5 x 3, reads the same as a bristling line along the wall top.
_torus0 = td.torus
_coil = {'i': 0}


def _board_torus(b, R, r, loc, rot=(0, 0, 0), mat='stone', tint=None, u=12, v=5):
    _coil['i'] += 1
    if _coil['i'] % 2:
        return
    _torus0(b, R, r, loc, rot, mat, tint, u=5, v=3)


td.torus = _board_torus

# Hama's norias: the plates' wheels (radius 0.30, 0.20, 0.25 units) raise the aqueduct, which is as high as the largest
# wheel, to 0.62 units; the board's model stands 0.47 high. Scaled three quarters the wheels stay round and the
# aqueduct, the towers and the whole stay inside the simple model's height (fit z = 1).
NORIA_R = 0.755
td.NORIA_WHEELS = tuple((x, r * NORIA_R) for x, r in td.NORIA_WHEELS)


def build_norias_detailed(b):
    """The trailer's norias base with its three wheels where place_norias() puts them, each at its own turn."""
    td.build_norias_base(b)
    for k, (wx, r) in enumerate(td.NORIA_WHEELS):
        local = (wx, (-0.24 + 0.40) / 2 - 0.08 + td.NORIA_WY, r - 0.012)
        b.push(mat4(local, (0, math.degrees(0.21 * k), 0)))
        td.noria_wheel(r)(b)
        b.pop()


DETAILED = {
    # name: (detailed builder, ao, dust) -- ao / dust as the board's simple model
    'citadel': (td.build_citadel2, 0.06, 0.15),
    'norias': (build_norias_detailed, 0.06, 0.0),
    'clock': (td.build_clock_plus, 0.06, 0.0),
    'umayyad': (td.build_umayyad_plus, 0.05, 0.0),
    'saydnaya': (td.build_saydnaya_plus, 0.05, 0.1),
}
GATE = {'saydnaya': (0.12, 0.62)}   # gate opening width and the front wall's y, as build_landmarks.py


def make_materials():
    bm.make_materials()
    m = bpy.data.materials.new('stone')
    bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.88
    m.diffuse_color = (1.0, 1.0, 1.0, 1.0)
    m.use_backface_culling = True
    tw.ensure_named_materials()


def builder(fn, key, lod=0):
    b = Builder(lod, random.Random(zlib.crc32(f'{key}:{lod}'.encode())))
    fn(b)
    return b


def bounds(b):
    """Builder-frame bounds (x, y, z) of everything built, from the ground up (the plinth below z = 0 is left out)."""
    vs = b.bm.verts
    lo = [min(v.co[i] for v in vs) for i in range(3)]
    hi = [max(v.co[i] for v in vs) for i in range(3)]
    return lo, hi


def fit(simple, detailed):
    """Per-axis scale (z about the ground) and shift taking the detailed bounds onto the simple ones."""
    (slo, shi), (dlo, dhi) = simple, detailed
    sx = (shi[0] - slo[0]) / (dhi[0] - dlo[0])
    sy = (shi[1] - slo[1]) / (dhi[1] - dlo[1])
    sz = shi[2] / dhi[2]
    tx = (slo[0] + shi[0]) / 2 - sx * (dlo[0] + dhi[0]) / 2
    ty = (slo[1] + shi[1]) / 2 - sy * (dlo[1] + dhi[1]) / 2
    return Matrix.Translation((tx, ty, 0.0)) @ Matrix.Diagonal((sx, sy, sz, 1.0)), (sx, sy, sz)


def build_landmark(name, out_dir):
    fn, ao, dust = DETAILED[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_materials()
    simple_fn = blm.LANDMARKS[name][0]
    target = bounds(builder(simple_fn, name))
    b = builder(fn, name)
    m_fit, scale = fit(target, bounds(b))
    final = Matrix.Rotation(math.pi, 4, 'Z') @ m_fit
    tris = 0
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    me = b.finish('LOD0', ao, dust, final)
    ob = bpy.data.objects.new('LOD0', me)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = root
    tris += sum(len(p.vertices) - 2 for p in me.polygons)
    if name in GATE:
        w, front = GATE[name]
        turn = Matrix.Rotation(math.pi, 4, 'Z')
        for side, sx in (('gate_l', -1), ('gate_r', 1)):
            g = builder(td.gate_leaf2(-sx), f'{name}:{side}')
            # The leaf scales with the model but turns about its own hinge: the fit's scale only, then the half turn.
            gm = g.finish(side, 0.03, 0.0, turn @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0)))
            gob = bpy.data.objects.new(side, gm)
            bpy.context.scene.collection.objects.link(gob)
            gob.parent = root
            gob.location = final @ Vector((sx * w / 2, front, 0.0))
            tris += sum(len(p.vertices) - 2 for p in gm.polygons)
    path = os.path.join(out_dir, f'{name}.glb')
    res = bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_vertex_color='ACTIVE',
                                    export_all_vertex_colors=False, export_normals=True,
                                    export_materials='EXPORT', export_cameras=False,
                                    export_lights=False, export_animations=False,
                                    export_extras=False, export_yup=True, export_apply=True)
    assert res == {'FINISHED'}, res
    vs = me.vertices
    lo = [min(v.co[i] for v in vs) for i in range(3)]
    hi = [max(v.co[i] for v in vs) for i in range(3)]
    print(f'DETAILED {name}: {tris} tris, fit x{scale[0]:.3f} y{scale[1]:.3f} z{scale[2]:.3f}; '
          f'scene x {-hi[0]:.3f}..{-lo[0]:.3f}, scene z {-hi[1]:.3f}..{-lo[1]:.3f}, top {hi[2]:.3f} -> {path}')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = os.path.join(HERE, 'build', 'landmarks')
    only = None
    for i, a in enumerate(argv):
        if a == '--out':
            out = argv[i + 1]
        if a == '--only':
            only = argv[i + 1].split(',')
        if a == '--seg':
            global SEG_SCALE
            SEG_SCALE = float(argv[i + 1])
    os.makedirs(out, exist_ok=True)
    for name in DETAILED:
        if only is None or name in only:
            build_landmark(name, out)


main()
