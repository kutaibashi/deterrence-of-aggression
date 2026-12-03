"""The operations room around the table, built from code with its light baked (Blender 5.2.3, headless).

    ~/.local/bin/blender -b --factory-startup --python-exit-code 2 \
        -P diorama/blender/build_room.py -- --out diorama/blender/build/room [--preview] [--samples 768]

--preview renders the room from the page's cameras (desktop home, phone home, a low orbit) into
<out>/preview-*.png instead of baking, for look development.

Without --preview it bakes Cycles' combined diffuse light (direct + indirect + emission, no gloss, so
nothing depends on the view) into two atlases, <out>/shell.png (floor and walls) and <out>/props.png
(furniture and equipment), and writes <out>/room.glb: meshes `shell` and `props` (positions + the
atlas UVs only) and the two clock hands `clock_hour` and `clock_minute` (plain dark, turned at runtime).
diorama/scripts/build-room.mjs then encodes the atlases as WebP and compresses the GLB into
public/room/. See README.md beside this file.

Authoring: metres, Z up, the floor at z = 0, the table centred on the origin. The page draws the GLB
at scale 80 (scene units per metre) with the floor at y = -76.7, so the table here matches the table
the page draws (128 x 112.4 units, top 75 units above the floor). Blender +Y is the page's -Z (north,
the far side from the default camera).

The page's camera never looks up (polar 25-65 degrees): the ceiling and the pendant lamps are above
every camera position, so they light the bake but are not exported. Nothing taller than the table top
stands near the table, so the room never hides the map.

Textures: Poly Haven (CC0) scans, downloaded into <out>/cache on first run: granite_tile (floor),
grey_plaster (walls), concrete_wall_001 (ceiling), metal_plate (steel), rough_linen (sandbags).
"""
import bpy
import bmesh
import math
import os
import random
import sys
import urllib.request
from mathutils import Matrix, Vector

U = 80.0                      # scene units per metre (the page's scale)
TABLE_W = 128.0 / U           # the page's table: board 100 + 2 x 14 margin
TABLE_D = (700.0 / (9.0 * math.cos(math.radians(34.5))) + 18.0) / U
TABLE_TOP = 75.0 / U          # 75 units above the floor (floor y = -76.7, top y = -1.7)
SLAB = 3.2 / U
RX, RY, RH = 3.75, 3.375, 4.7  # half width (x), half depth (y), height
PENDANT_Z = 3.02              # bottom of the shades (page y = 165, above every camera position)
PENDANTS = [(-0.675, 0.0675), (0.014, 0.0675), (0.70, 0.0675)]

SHELL, PROPS, BAKE_ONLY, HANDS = [], [], [], []
rng = random.Random(1127)
scene = bpy.context.scene
CACHE = None


# ---------------------------------------------------------------- textures

def poly(asset, kind='diff'):
    """Path of a Poly Haven 1k JPG map, downloaded into the cache on first use."""
    path = os.path.join(CACHE, f'{asset}_{kind}_1k.jpg')
    if not os.path.exists(path):
        url = f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{asset}/{asset}_{kind}_1k.jpg'
        print('download', url)
        urllib.request.urlretrieve(url, path)
    return path


def _bsdf(m):
    nt = m.node_tree
    return nt, nt.nodes.get('Principled BSDF')


def new_mat(name):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    return m


def mat_flat(name, colour, rough=0.7, emit=None, strength=0.0):
    m = new_mat(name)
    nt, b = _bsdf(m)
    b.inputs['Base Color'].default_value = (*colour, 1)
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m


def mat_noise(name, c1, c2, scale=8.0, rough=0.7, detail=6.0):
    """Two colours mixed by world-space noise (paint, steel, wood seen from across the room)."""
    m = new_mat(name)
    nt, b = _bsdf(m)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = scale
    nz.inputs['Detail'].default_value = detail
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[0].color = (*c1, 1)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = (*c2, 1)
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    return m


def mat_scan(name, asset, tint, size_m, normal=0.6, contrast=1.0, extra=None):
    """A scanned colour map, box-projected in world space (every part is authored in world coordinates)."""
    m = new_mat(name)
    nt, b = _bsdf(m)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / size_m, 1 / size_m, 1 / size_m)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    img = nt.nodes.new('ShaderNodeTexImage')
    img.image = bpy.data.images.load(poly(asset, 'diff'), check_existing=True)
    img.projection = 'BOX'
    img.projection_blend = 0.25
    nt.links.new(mp.outputs['Vector'], img.inputs['Vector'])
    bc = nt.nodes.new('ShaderNodeBrightContrast')
    bc.inputs['Contrast'].default_value = contrast - 1.0
    nt.links.new(img.outputs['Color'], bc.inputs['Color'])
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    nt.links.new(bc.outputs['Color'], mix.inputs['A'])
    mix.inputs['B'].default_value = (*tint, 1)
    out = mix.outputs['Result']
    if extra:
        out = extra(nt, tc, out)
    nt.links.new(out, b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.8
    if normal:
        nimg = nt.nodes.new('ShaderNodeTexImage')
        nimg.image = bpy.data.images.load(poly(asset, 'nor_gl'), check_existing=True)
        nimg.image.colorspace_settings.name = 'Non-Color'
        nimg.projection = 'BOX'
        nimg.projection_blend = 0.25
        nt.links.new(mp.outputs['Vector'], nimg.inputs['Vector'])
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = normal
        nt.links.new(nimg.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m


def grime_low(nt, tc, colour):
    """Darker, dirtier near the floor (scuffs and dust along the bottom of walls and furniture)."""
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeMapRange')
    ramp.inputs['From Min'].default_value = 0.0
    ramp.inputs['From Max'].default_value = 0.5
    ramp.inputs['To Min'].default_value = 0.55
    ramp.inputs['To Max'].default_value = 1.0
    nt.links.new(sep.outputs['Z'], ramp.inputs['Value'])
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    nt.links.new(colour, mix.inputs['A'])
    comb = nt.nodes.new('ShaderNodeCombineColor')
    for ch in ('Red', 'Green', 'Blue'):
        nt.links.new(ramp.outputs['Result'], comb.inputs[ch])
    nt.links.new(comb.outputs['Color'], mix.inputs['B'])
    return mix.outputs['Result']


def mat_map(name):
    """A generic topographic sheet: land tints by noise, a grid, no lettering."""
    m = new_mat(name)
    nt, b = _bsdf(m)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 2.2
    nz.inputs['Detail'].default_value = 8
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0.38, (0.30, 0.36, 0.38, 1)
    els[1].position, els[1].color = 0.75, (0.42, 0.36, 0.24, 1)
    e = els.new(0.44)
    e.color = (0.46, 0.45, 0.32, 1)
    e = els.new(0.58)
    e.color = (0.52, 0.47, 0.33, 1)
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    col = ramp.outputs['Color']
    for axis in ('X', 'Z'):
        w = nt.nodes.new('ShaderNodeTexWave')
        w.bands_direction = axis
        w.wave_profile = 'SAW'
        w.inputs['Scale'].default_value = 7.0
        w.inputs['Distortion'].default_value = 0
        nt.links.new(tc.outputs['Object'], w.inputs['Vector'])
        th = nt.nodes.new('ShaderNodeMath')
        th.operation = 'GREATER_THAN'
        th.inputs[1].default_value = 0.96
        nt.links.new(w.outputs['Fac'], th.inputs[0])
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        nt.links.new(th.outputs['Value'], mix.inputs['Factor'])
        nt.links.new(col, mix.inputs['A'])
        mix.inputs['B'].default_value = (0.08, 0.08, 0.08, 1)
        col = mix.outputs['Result']
    nt.links.new(col, b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.85
    return m


def mat_board(name):
    """A used status board: off-white, rows of grey marker strokes broken into illegible words."""
    m = new_mat(name)
    nt, b = _bsdf(m)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    w = nt.nodes.new('ShaderNodeTexWave')
    w.bands_direction = 'Z'
    w.wave_profile = 'SIN'
    w.inputs['Scale'].default_value = 9.0
    w.inputs['Distortion'].default_value = 1.5
    w.inputs['Detail'].default_value = 2
    nt.links.new(tc.outputs['Object'], w.inputs['Vector'])
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 14
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    a = nt.nodes.new('ShaderNodeMath')
    a.operation = 'GREATER_THAN'
    a.inputs[1].default_value = 0.82
    nt.links.new(w.outputs['Fac'], a.inputs[0])
    bmask = nt.nodes.new('ShaderNodeMath')
    bmask.operation = 'GREATER_THAN'
    bmask.inputs[1].default_value = 0.47
    nt.links.new(nz.outputs['Fac'], bmask.inputs[0])
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    nt.links.new(a.outputs['Value'], mul.inputs[0])
    nt.links.new(bmask.outputs['Value'], mul.inputs[1])
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    nt.links.new(mul.outputs['Value'], mix.inputs['Factor'])
    mix.inputs['A'].default_value = (0.52, 0.52, 0.49, 1)
    mix.inputs['B'].default_value = (0.10, 0.12, 0.17, 1)
    nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.4
    return m


# ---------------------------------------------------------------- geometry

DIRS = {'+x': Vector((1, 0, 0)), '-x': Vector((-1, 0, 0)), '+y': Vector((0, 1, 0)),
        '-y': Vector((0, -1, 0)), '+z': Vector((0, 0, 1)), '-z': Vector((0, 0, -1))}


def link(name, bm, mat, group, weight=1.0, bevel=0.0):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    me.materials.append(mat)
    attr = me.attributes.new('texel', 'FLOAT', 'FACE')
    for i in range(len(me.polygons)):
        attr.data[i].value = weight
    if bevel:
        mod = ob.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 1
        mod.limit_method = 'ANGLE'
    group.append(ob)
    return ob


def box(name, size, loc, mat, group, rz=0.0, skip=(), weight=1.0, bevel=0.0):
    """Box of size (x, y, z) standing on loc (x, y, z of its bottom centre), turned rz degrees about Z."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector((0, 0, size[2] / 2)), verts=bm.verts)
    if skip:
        gone = [f for f in bm.faces if any(f.normal.dot(DIRS[d]) > 0.99 for d in skip)]
        bmesh.ops.delete(bm, geom=gone, context='FACES')
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.radians(rz), 3, 'Z'))
    bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
    return link(name, bm, mat, group, weight, bevel)


def cyl(name, r, h, loc, mat, group, seg=16, axis='Z', r2=None, caps=True, weight=1.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, vec=Vector((0, 0, h / 2)), verts=bm.verts)
    if axis == 'X':
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.radians(90), 3, 'Y'))
    elif axis == 'Y':
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.radians(-90), 3, 'X'))
    bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
    return link(name, bm, mat, group, weight)


def quad(name, corners, mat, group, weight=1.0, cuts=0):
    bm = bmesh.new()
    vs = [bm.verts.new(c) for c in corners]
    bm.faces.new(vs)
    if cuts:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    return link(name, bm, mat, group, weight)


def tube(name, pts, r, mat, group, seg=6, weight=0.6):
    """A cable: a round tube along a polyline."""
    bm = bmesh.new()
    rings = []
    for i, p in enumerate(pts):
        p = Vector(p)
        d = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        up = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
        a = d.cross(up).normalized()
        b = d.cross(a).normalized()
        rings.append([bm.verts.new(p + (a * math.cos(t) + b * math.sin(t)) * r)
                      for t in (2 * math.pi * k / seg for k in range(seg))])
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new((r0[k], r0[(k + 1) % seg], r1[(k + 1) % seg], r1[k]))
    return link(name, bm, mat, group, weight)


def sandbag(name, loc, rz, mat, group, size=(0.55, 0.32, 0.14)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
    for v in bm.verts:
        x, y, z = v.co
        # pillow: full in the middle, pinched at the ends and seams
        j = rng.uniform(0.96, 1.04)
        v.co = Vector((x * size[0] * j * (1 - 0.06 * (2 * abs(z)) ** 2),
                       y * size[1] * (1 - 0.22 * (2 * abs(x)) ** 4),
                       z * size[2] * (1 - 0.30 * (2 * abs(x)) ** 4) * (1 - 0.12 * (2 * abs(y)) ** 2)))
    bmesh.ops.translate(bm, vec=Vector((0, 0, size[2] / 2)), verts=bm.verts)
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.radians(rz), 3, 'Z'))
    bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
    ob = link(name, bm, mat, group, 0.7)
    ob.modifiers.new('sub', 'SUBSURF').levels = 1
    return ob


# ---------------------------------------------------------------- the room

def build():
    M = {
        'floor': mat_scan('floor', 'granite_tile', (0.62, 0.60, 0.56), 1.6, normal=0.5),
        'plaster': mat_scan('plaster', 'grey_plaster', (0.78, 0.74, 0.64), 2.5, normal=0.8),
        'dado': mat_scan('dado', 'grey_plaster', (0.20, 0.27, 0.22), 2.5, normal=0.5, extra=grime_low),
        'stripe': mat_flat('stripe', (0.10, 0.035, 0.025)),
        'skirting': mat_flat('skirting', (0.035, 0.03, 0.025)),
        'ceiling': mat_scan('ceiling', 'concrete_wall_001', (0.55, 0.53, 0.50), 3.0, normal=0.3),
        'wood': mat_noise('wood', (0.035, 0.020, 0.012), (0.07, 0.042, 0.025), 30, 0.5),
        'olive': mat_scan('olive', 'metal_plate', (0.26, 0.29, 0.19), 1.2, normal=0.4, extra=grime_low),
        'grey': mat_scan('grey', 'metal_plate', (0.22, 0.23, 0.22), 1.2, normal=0.4, extra=grime_low),
        'black': mat_flat('black', (0.018, 0.018, 0.018), 0.5),
        'radio': mat_noise('radio', (0.05, 0.06, 0.035), (0.075, 0.085, 0.05), 20, 0.6),
        'canvas': mat_scan('canvas', 'rough_linen', (0.62, 0.45, 0.24), 0.35, normal=1.4, contrast=1.3),
        'map': mat_map('map'),
        'board': mat_board('board'),
        'cork': mat_noise('cork', (0.20, 0.13, 0.07), (0.28, 0.19, 0.10), 60, 0.9),
        'face': mat_flat('face', (0.62, 0.60, 0.55), 0.4),
        'paper': mat_noise('paper', (0.50, 0.48, 0.42), (0.62, 0.60, 0.54), 40, 0.8),
        'seat': mat_scan('seat', 'metal_plate', (0.11, 0.12, 0.08), 0.8, normal=0.3),
        'red': mat_flat('red', (0.30, 0.03, 0.02), 0.4),
        'pinr': mat_flat('pinr', (0.45, 0.04, 0.03), 0.4),
        'pinb': mat_flat('pinb', (0.03, 0.10, 0.35), 0.4),
        'shade': mat_flat('shade', (0.04, 0.07, 0.05), 0.4),
        'shade_in': mat_flat('shade_in', (0.8, 0.8, 0.78), 0.5, (1.0, 0.82, 0.6), 2.0),
        'tableprox': mat_flat('tableprox', (0.42, 0.36, 0.26), 0.7),
        'led_g': mat_flat('led_g', (0.1, 0.4, 0.1), 0.3, (0.3, 1.0, 0.3), 12.0),
        'led_a': mat_flat('led_a', (0.4, 0.25, 0.05), 0.3, (1.0, 0.6, 0.15), 10.0),
        'screen': mat_flat('screen', (0.02, 0.025, 0.03), 0.2, (0.45, 0.55, 0.65), 0.6),
        'slit': mat_flat('slit', (0.0, 0.0, 0.0), 1.0, (0.35, 0.45, 0.6), 1.2),
        'bulb': mat_flat('bulb', (1, 1, 1), 0.5, (1.0, 0.8, 0.55), 30.0),
    }

    # --- shell: floor, walls with dado, skirting and the dado stripe
    quad('floor', [(-RX, -RY, 0), (RX, -RY, 0), (RX, RY, 0), (-RX, RY, 0)], M['floor'], SHELL, 1.6, cuts=7)
    walls = [  # (start, end) along the wall, inward-facing
        ((-RX, RY), (RX, RY)),      # far (north)
        ((RX, RY), (RX, -RY)),      # east
        ((RX, -RY), (-RX, -RY)),    # near (south, behind the default camera)
        ((-RX, -RY), (-RX, RY)),    # west
    ]
    DADO = 1.0
    for i, ((x0, y0), (x1, y1)) in enumerate(walls):
        near = i == 2
        quad(f'dado{i}', [(x0, y0, 0), (x1, y1, 0), (x1, y1, DADO), (x0, y0, DADO)], M['dado'], SHELL,
             0.7 if near else 1.0, cuts=3)
        quad(f'wall{i}', [(x0, y0, DADO), (x1, y1, DADO), (x1, y1, 2.4), (x0, y0, 2.4)], M['plaster'], SHELL,
             0.35 if near else 0.6, cuts=3)
        quad(f'wallhi{i}', [(x0, y0, 2.4), (x1, y1, 2.4), (x1, y1, RH), (x0, y0, RH)], M['plaster'], SHELL,
             0.15, cuts=2)
        d = Vector((x1 - x0, y1 - y0, 0))
        n = Vector((-d.y, d.x, 0)).normalized()  # inward
        L = d.length
        c = Vector(((x0 + x1) / 2, (y0 + y1) / 2, 0))
        rz = math.degrees(math.atan2(d.y, d.x))
        box(f'skirt{i}', (L, 0.025, 0.12), c + n * 0.0125, M['skirting'], SHELL, rz, skip=('-z',), weight=0.8)
        box(f'stripe{i}', (L, 0.012, 0.035), c + n * 0.006 + Vector((0, 0, DADO - 0.0175)), M['stripe'], SHELL,
            rz, skip=('-z',), weight=0.6)

    # --- bake only: ceiling, pendant lamps on rods, a conduit, the table top (it bounces the lamps' light)
    quad('ceiling', [(-RX, RY, RH), (RX, RY, RH), (RX, -RY, RH), (-RX, -RY, RH)], M['ceiling'], BAKE_ONLY)
    for k, (x, y) in enumerate(PENDANTS):
        cyl(f'rod{k}', 0.008, RH - PENDANT_Z - 0.2, (x, y, PENDANT_Z + 0.2), M['black'], BAKE_ONLY, seg=6)
        cyl(f'shade{k}', 0.22, 0.2, (x, y, PENDANT_Z), M['shade'], BAKE_ONLY, seg=24, r2=0.05, caps=False)
        cyl(f'shadein{k}', 0.215, 0.19, (x, y, PENDANT_Z + 0.004), M['shade_in'], BAKE_ONLY, seg=24, r2=0.045,
            caps=False)
        bpy.ops.object.light_add(type='POINT', location=(x, y, PENDANT_Z + 0.08))
        lamp = bpy.context.object
        lamp.data.energy = 95
        lamp.data.shadow_soft_size = 0.05
        lamp.data.color = (1.0, 0.78, 0.55)
    box('conduit', (2 * RX, 0.03, 0.03), (0, 0.0675, RH - 0.03), M['grey'], BAKE_ONLY)
    box('tabletop', (TABLE_W, TABLE_D, SLAB), (0, 0, TABLE_TOP - SLAB), M['tableprox'], BAKE_ONLY)

    # --- the table's underframe (exported): legs, aprons, a stretcher
    leg = 0.075
    lx, ly = TABLE_W / 2 - 0.12, TABLE_D / 2 - 0.12
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(f'leg{sx}{sy}', (leg, leg, TABLE_TOP - SLAB), (sx * lx, sy * ly, 0), M['wood'], PROPS,
                skip=('-z', '+z'), weight=0.8, bevel=0.006)
    box('apronN', (2 * lx, 0.03, 0.11), (0, ly, TABLE_TOP - SLAB - 0.11), M['wood'], PROPS, skip=('+z',), weight=0.6)
    box('apronS', (2 * lx, 0.03, 0.11), (0, -ly, TABLE_TOP - SLAB - 0.11), M['wood'], PROPS, skip=('+z',), weight=0.6)
    box('apronE', (0.03, 2 * ly, 0.11), (lx, 0, TABLE_TOP - SLAB - 0.11), M['wood'], PROPS, skip=('+z',), weight=0.6)
    box('apronW', (0.03, 2 * ly, 0.11), (-lx, 0, TABLE_TOP - SLAB - 0.11), M['wood'], PROPS, skip=('+z',), weight=0.6)
    box('stretcher', (2 * lx, 0.05, 0.05), (0, 0, 0.16), M['wood'], PROPS, weight=0.6)
    for sx in (-1, 1):
        box(f'foot{sx}', (0.05, 2 * ly, 0.05), (sx * lx, 0, 0.12), M['wood'], PROPS, weight=0.6)

    # --- far wall (north): a big map board, a status board, the clock, filing cabinets
    wy = RY - 0.02
    box('mapframe', (2.6, 0.04, 1.5), (-0.9, wy, 0.62), M['wood'], PROPS, skip=('+y',), weight=0.8)
    quad('mapsheet', [(-2.15, wy - 0.042, 0.67), (0.35, wy - 0.042, 0.67), (0.35, wy - 0.042, 2.07),
                      (-2.15, wy - 0.042, 2.07)], M['map'], PROPS, 1.6, cuts=2)
    for k in range(14):
        x = rng.uniform(-2.0, 0.2)
        z = rng.uniform(0.8, 1.95)
        cyl(f'pin{k}', 0.012, 0.025, (x, wy - 0.045, z), M['pinr' if k % 3 else 'pinb'], PROPS, seg=6, axis='Y')
    box('boardN', (1.2, 0.03, 1.0), (1.45, wy, 0.75), M['grey'], PROPS, skip=('+y',), weight=0.8)
    quad('boardNface', [(0.9, wy - 0.032, 0.8), (2.0, wy - 0.032, 0.8), (2.0, wy - 0.032, 1.7),
                        (0.9, wy - 0.032, 1.7)], M['board'], PROPS, 1.4)
    # clock
    cz = 2.05
    cyl('clockrim', 0.2, 0.05, (1.45, wy, cz), M['black'], PROPS, seg=32, axis='Y')
    for o in PROPS[-1:]:
        bmesh_flip_y(o)
    cyl('clockface', 0.18, 0.052, (1.45, wy, cz), M['face'], PROPS, seg=32, axis='Y', weight=1.5)
    bmesh_flip_y(PROPS[-1])
    for k in range(12):
        a = math.radians(k * 30)
        long = k % 3 == 0
        r = 0.15
        box(f'tick{k}', (0.008 if not long else 0.014, 0.004, 0.03 if not long else 0.04),
            (1.45 + math.sin(a) * r, wy - 0.054, cz + math.cos(a) * r - 0.02), M['black'], PROPS,
            rz=0, weight=0.6)
        tick = PROPS[-1]
        rotate_about(tick, Vector((1.45 + math.sin(a) * r, wy - 0.054, cz + math.cos(a) * r)), -a, 'Y')
    hand('clock_hour', 0.016, 0.10, (1.45, wy - 0.060, cz), M['black'])
    hand('clock_minute', 0.010, 0.145, (1.45, wy - 0.064, cz), M['black'])
    # filing cabinets, four drawers, in the north-east corner
    for k in range(3):
        x = RX - 0.3 - k * 0.5
        box(f'cab{k}', (0.46, 0.62, 1.32), (x, RY - 0.33, 0), M['olive'], PROPS, skip=('-z', '+y'), weight=1.0,
            bevel=0.008)
        for d in range(4):
            box(f'cab{k}h{d}', (0.12, 0.02, 0.025), (x, RY - 0.65, 0.25 + d * 0.31), M['grey'], PROPS, weight=0.3)
    box('cabpapers', (0.3, 0.24, 0.08), (RX - 0.8, RY - 0.4, 1.32), M['paper'], PROPS, rz=6, skip=('-z',))

    # --- west wall: the window slit filled with sandbags, sandbags stacked under it, the radio rack
    wx = -RX + 0.02
    quad('slit', [(wx + 0.01, 0.4, 1.95), (wx + 0.01, -0.9, 1.95), (wx + 0.01, -0.9, 2.3), (wx + 0.01, 0.4, 2.3)],
         M['slit'], PROPS, 0.4)
    k = 0
    for row in range(7):
        z = row * 0.13
        n = 4 if row < 5 else 3
        for j in range(n):
            y = -1.05 + (j + (row % 2) * 0.5) * 0.48
            if y > 0.55:
                continue
            sandbag(f'bag{k}', (-RX + 0.22 + (row % 2) * 0.02, y, z), 90 + rng.uniform(-6, 6), M['canvas'], PROPS)
            k += 1
    for j in range(3):  # bags across the slit, a hand's gap of grey light above them
        sandbag(f'slitbag{j}', (-RX + 0.17, -0.65 + j * 0.42, 1.95), 90 + rng.uniform(-5, 5), M['canvas'], PROPS,
                size=(0.42, 0.28, 0.13))
        sandbag(f'slitbagb{j}', (-RX + 0.17, -0.45 + j * 0.42, 2.07), 90 + rng.uniform(-5, 5), M['canvas'], PROPS,
                size=(0.42, 0.28, 0.12))
    box('sill', (0.3, 1.4, 0.05), (-RX + 0.15, -0.25, 1.9), M['plaster'], PROPS, skip=('-x',), weight=0.4)
    # radio rack: a steel frame, three sets, a handset, an amber and two green lamps
    ry0 = 1.75
    box('rack', (0.5, 0.7, 1.55), (-RX + 0.27, ry0, 0), M['grey'], PROPS, skip=('-z', '-x'), weight=0.9, bevel=0.006)
    for s, z in enumerate((0.55, 0.85, 1.15)):
        box(f'set{s}', (0.06, 0.62, 0.24), (-RX + 0.55, ry0, z), M['radio'], PROPS, skip=('-x',), weight=1.0)
        for kn in range(4):
            cyl(f'knob{s}{kn}', 0.018, 0.03, (-RX + 0.58, ry0 - 0.2 + kn * 0.11, z + 0.08), M['black'], PROPS,
                seg=8, axis='X', weight=0.3)
        cyl(f'led{s}', 0.008, 0.01, (-RX + 0.585, ry0 + 0.25, z + 0.17), M['led_a' if s == 1 else 'led_g'], PROPS,
            seg=6, axis='X', weight=0.3)
    box('handset', (0.06, 0.2, 0.05), (-RX + 0.42, ry0 - 0.1, 1.55), M['black'], PROPS, rz=10)
    box('fieldphone', (0.22, 0.28, 0.12), (-RX + 0.45, ry0 + 0.15, 1.55), M['radio'], PROPS, rz=-8, skip=('-z',))
    # cables from the rack to the table, taped down across the floor
    tube('cableA', [(-RX + 0.55, ry0 - 0.1, 0.5), (-RX + 0.65, ry0 - 0.2, 0.012), (-2.2, 1.1, 0.012),
                    (-1.2, 0.55, 0.012), (-lx + 0.02, 0.4, 0.012), (-lx + 0.02, 0.4, TABLE_TOP - SLAB - 0.05)],
         0.009, M['black'], PROPS)
    tube('cableB', [(-RX + 0.55, ry0 + 0.1, 0.8), (-RX + 0.7, ry0, 0.012), (-2.4, 1.3, 0.012), (-1.6, 0.25, 0.012),
                    (-1.0, -0.2, 0.012), (-lx + 0.02, -0.3, 0.012), (-lx + 0.02, -0.3, TABLE_TOP - SLAB - 0.05)],
         0.007, M['black'], PROPS)
    for k, (x, y) in enumerate([(-2.6, 1.25), (-1.65, 0.48), (-1.9, 0.6)]):
        box(f'tape{k}', (0.06, 0.18, 0.004), (x, y, 0), M['canvas'], PROPS, rz=60, skip=('-z',), weight=0.4)

    # --- east wall: a steel desk with a lamp, a laptop and papers, a chair, a second status board above it
    dx, dy = RX - 0.42, 1.0
    top = 0.75
    box('desktop', (0.8, 1.5, 0.035), (dx, dy, top - 0.035), M['grey'], PROPS, weight=1.2, bevel=0.004)
    box('deskped', (0.75, 0.42, top - 0.035), (dx, dy - 0.5, 0), M['grey'], PROPS, skip=('-z', '+z'), weight=0.8)
    for d in range(3):
        box(f'deskdr{d}', (0.02, 0.36, 0.18), (dx - 0.385, dy - 0.5, 0.08 + d * 0.21), M['olive'], PROPS,
            weight=0.4)
    for sy in (-1, 1):
        box(f'deskleg{sy}', (0.04, 0.04, top - 0.035), (dx - 0.35, dy + 0.7 * sy if sy > 0 else dy + 0.7, 0),
            M['grey'], PROPS, skip=('-z', '+z'), weight=0.4)
    box('deskleg2', (0.04, 0.04, top - 0.035), (dx + 0.35, dy + 0.7, 0), M['grey'], PROPS, skip=('-z', '+z'),
        weight=0.4)
    box('laptop', (0.26, 0.34, 0.02), (dx - 0.05, dy + 0.15, top), M['black'], PROPS, rz=-12)
    box('laptoplid', (0.02, 0.34, 0.24), (dx + 0.08, dy + 0.18, top + 0.02), M['black'], PROPS, rz=-12)
    quad('laptopscreen', [(dx + 0.062, dy + 0.02, top + 0.04), (dx + 0.062, dy + 0.34, top + 0.04 + 0.0),
                          (dx + 0.062, dy + 0.34, top + 0.24), (dx + 0.062, dy + 0.02, top + 0.24)],
         M['screen'], PROPS, 0.6)
    for k in range(5):
        box(f'paper{k}', (0.21, 0.297, 0.002), (dx - 0.15 + rng.uniform(-0.08, 0.08), dy - 0.35 + rng.uniform(-0.1, 0.1),
                                                 top + 0.002 * k), M['paper'], PROPS, rz=rng.uniform(-25, 25),
            skip=('-z',), weight=0.8)
    # desk lamp: base, arm, shade, and its warm light on the desk
    box('lampbase', (0.14, 0.14, 0.02), (dx + 0.2, dy + 0.55, top), M['black'], PROPS)
    cyl('lamparm', 0.008, 0.4, (dx + 0.2, dy + 0.55, top + 0.02), M['black'], PROPS, seg=6)
    cyl('lampshade', 0.075, 0.12, (dx + 0.12, dy + 0.5, top + 0.33), M['shade'], PROPS, seg=16, r2=0.03, caps=False)
    bpy.ops.object.light_add(type='SPOT', location=(dx + 0.12, dy + 0.5, top + 0.36))
    sp = bpy.context.object
    sp.data.energy = 9
    sp.data.color = (1.0, 0.72, 0.45)
    sp.data.spot_size = math.radians(80)
    sp.data.shadow_soft_size = 0.02
    box('mug', (0.07, 0.07, 0.09), (dx - 0.2, dy + 0.45, top), M['olive'], PROPS, skip=('-z',), weight=0.3)
    # chair at the desk
    chair('deskchair', (dx - 0.75, dy - 0.05), 95, M)
    box('boardE', (0.03, 1.1, 0.8), (RX - 0.02, dy, 1.0), M['grey'], PROPS, skip=('+x',), weight=0.6)
    quad('boardEface', [(RX - 0.036, dy + 0.5, 1.05), (RX - 0.036, dy - 0.5, 1.05), (RX - 0.036, dy - 0.5, 1.75),
                        (RX - 0.036, dy + 0.5, 1.75)], M['board'], PROPS, 1.0)
    # a cork board with pinned sheets, south of the desk
    box('corkE', (0.03, 0.9, 0.7), (RX - 0.02, -1.2, 0.85), M['cork'], PROPS, skip=('+x',), weight=0.6)
    for k in range(4):
        y = -1.5 + k * 0.2 + rng.uniform(-0.03, 0.03)
        z = 0.95 + rng.uniform(0, 0.25)
        quad(f'sheet{k}', [(RX - 0.04, y + 0.1, z), (RX - 0.04, y - 0.1, z), (RX - 0.04, y - 0.1, z + 0.28),
                           (RX - 0.04, y + 0.1, z + 0.28)], M['paper'], PROPS, 0.5)

    # --- around the table: folding chairs pushed back (their tops below the table top), a bin, a crate
    for k, (x, y, rz) in enumerate([(-0.5, -1.25, -5), (0.45, -1.3, 8), (1.35, 1.25, 172), (-1.4, 1.2, 185)]):
        chair(f'chair{k}', (x, y), rz, M)
    box('bin', (0.28, 0.28, 0.4), (1.6, -1.15, 0), M['grey'], PROPS, skip=('-z',), weight=0.5)
    # south wall: a steel door, a crate stack, a jerrycan, a fire extinguisher
    sy0 = -RY + 0.02
    box('door', (0.95, 0.05, 2.1), (-0.6, sy0, 0), M['grey'], PROPS, skip=('-y',), weight=0.4)
    box('doorframe', (1.1, 0.03, 2.2), (-0.6, sy0 - 0.005, 0), M['skirting'], PROPS, skip=('-y',), weight=0.2)
    cyl('doorknob', 0.025, 0.06, (-0.2, sy0 + 0.03, 1.0), M['black'], PROPS, seg=8, axis='Y', weight=0.2)
    for k, (x, y, z, rz) in enumerate([(-2.6, -2.9, 0, 3), (-2.0, -2.95, 0, -4), (-2.35, -2.9, 0.4, 8)]):
        box(f'crate{k}', (0.6, 0.4, 0.4), (x, y, z), M['olive'], PROPS, rz=rz, skip=('-z',), bevel=0.01)
    box('jerry', (0.17, 0.35, 0.47), (-1.55, -3.0, 0), M['olive'], PROPS, rz=12, skip=('-z',), bevel=0.02)
    box('cabS', (0.9, 0.45, 1.0), (1.2, -RY + 0.25, 0), M['olive'], PROPS, skip=('-z', '-y'), bevel=0.008)
    box('cabSpapers', (0.35, 0.3, 0.15), (1.0, -RY + 0.3, 1.0), M['paper'], PROPS, rz=-5, skip=('-z',), weight=0.4)


def chair(name, xy, rz, M):
    """A folding steel chair, its back 0.86 m high (below the table top)."""
    x, y = xy
    parts = []
    parts.append(box(name + 'seat', (0.42, 0.40, 0.03), (0, 0, 0.44), M['seat'], PROPS, weight=0.6))
    parts.append(box(name + 'back', (0.40, 0.025, 0.22), (0, -0.2, 0.62), M['seat'], PROPS, weight=0.5))
    for sx in (-1, 1):
        parts.append(box(name + f'legf{sx}', (0.022, 0.022, 0.46), (sx * 0.19, 0.17, 0), M['grey'], PROPS,
                         skip=('-z',), weight=0.2))
        parts.append(box(name + f'legb{sx}', (0.022, 0.022, 0.86), (sx * 0.19, -0.21, 0), M['grey'], PROPS,
                         skip=('-z',), weight=0.2))
    m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(rz), 4, 'Z')
    for p in parts:
        p.data.transform(m)


def bmesh_flip_y(ob):
    """Nothing to do: cylinders along Y are closed, both faces kept (kept for readability of the clock)."""
    return ob


def rotate_about(ob, centre, angle, axis):
    m = Matrix.Translation(centre) @ Matrix.Rotation(angle, 4, axis) @ Matrix.Translation(-centre)
    ob.data.transform(m)


def hand(name, w, l, centre, mat):
    """A clock hand pointing at 12, its origin on the clock's centre (the page turns it)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((w, 0.004, l)), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector((0, 0, l / 2 - 0.02)), verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.location = centre
    scene.collection.objects.link(ob)
    me.materials.append(mat)
    HANDS.append(ob)


# ---------------------------------------------------------------- render setup

def setup_cycles(samples):
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = 'GPU'
                print('cycles device', kind)
                break
        except TypeError:
            continue
    scene.cycles.samples = samples
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 2
    world = bpy.data.worlds.new('dark')
    scene.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    bg = world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (0, 0, 0, 1)
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1


def apply_modifiers(objs):
    deps = bpy.context.evaluated_depsgraph_get()
    for ob in objs:
        if not ob.modifiers:
            continue
        ev = ob.evaluated_get(deps)
        me = bpy.data.meshes.new_from_object(ev)
        ob.modifiers.clear()
        old = ob.data
        ob.data = me
        bpy.data.meshes.remove(old)


def join(objs, name):
    apply_modifiers(objs)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def uv_atlas(ob, margin):
    """Smart-project, then scale each island by its faces' texel weight, then pack (relative sizes kept)."""
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    me = ob.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0,
                             correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv.active
    tex = bm.faces.layers.float.get('texel')
    bm.faces.ensure_lookup_table()
    # islands: faces joined by an edge whose two UV ends coincide on both faces
    parent = list(range(len(bm.faces)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for e in bm.edges:
        lf = e.link_faces
        if len(lf) != 2:
            continue
        f0, f1 = lf
        def uvs(f):
            return {l.vert.index: tuple(round(c, 6) for c in l[uv].uv) for l in f.loops if l.vert in e.verts}
        a, b = uvs(f0), uvs(f1)
        if a == b:
            parent[find(f0.index)] = find(f1.index)
    groups = {}
    for f in bm.faces:
        groups.setdefault(find(f.index), []).append(f)
    for faces in groups.values():
        w = max(f[tex] for f in faces) if tex else 1.0
        if abs(w - 1.0) < 1e-6:
            continue
        pts = [l[uv].uv.copy() for f in faces for l in f.loops]
        c = sum(pts, Vector((0, 0))) / len(pts)
        s = math.sqrt(w)  # weight is texel area
        for f in faces:
            for l in f.loops:
                l[uv].uv = c + (l[uv].uv - c) * s
    bm.to_mesh(me)
    bm.free()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin=margin, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')


def save_png(img, path):
    """The baked radiance as a 16-bit sRGB PNG (Standard view transform: a plain sRGB encode, no tone curve), two
    stops up so the dark room uses the 8-bit range of the WebP; the page scales it back down (OpsRoom ROOM_GAIN)."""
    scene.view_settings.exposure = 2.0
    s = scene.render.image_settings
    s.file_format = 'PNG'
    s.color_mode = 'RGB'
    s.color_depth = '16'
    img.save_render(path, scene=scene)
    print('PNG', path)


def bake(ob, size, path, samples):
    img = bpy.data.images.new(ob.name + '_bake', size, size, alpha=False, float_buffer=True)
    for m in ob.data.materials:
        nt = m.node_tree
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = img
        n.name = 'BAKE'
        nt.nodes.active = n
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    scene.cycles.samples = samples
    scene.render.bake.margin = 12
    scene.render.bake.margin_type = 'EXTEND'
    bpy.ops.object.bake(type='COMBINED', pass_filter={'EMIT', 'DIRECT', 'INDIRECT', 'DIFFUSE', 'TRANSMISSION'},
                        use_clear=True, margin=12)
    img.filepath_raw = path
    img.file_format = 'OPEN_EXR'
    img.save()
    save_png(img, path.replace('.exr', '.png'))
    for m in ob.data.materials:
        m.node_tree.nodes.remove(m.node_tree.nodes['BAKE'])
    print('BAKED', ob.name, size, '->', path)


def camera_at(name, eye, target, fov_deg, w, h):
    """A camera at the page's pose: page coordinates (x, y, z) -> here (x / U, -z / U, (y + 76.7) / U)."""
    def conv(p):
        return Vector((p[0] / U, -p[2] / U, (p[1] + 76.7) / U))
    cam = bpy.data.cameras.new(name)
    cam.sensor_fit = 'VERTICAL'
    cam.angle_y = math.radians(fov_deg)
    cam.clip_start = 0.01
    ob = bpy.data.objects.new(name, cam)
    scene.collection.objects.link(ob)
    e, t = conv(eye), conv(target)
    ob.location = e
    ob.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler()
    return ob, w, h


def main():
    global CACHE
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = 'diorama/blender/build/room'
    preview = '--preview' in argv
    samples = 768
    for i, a in enumerate(argv):
        if a == '--out':
            out = argv[i + 1]
        if a == '--samples':
            samples = int(argv[i + 1])
    os.makedirs(out, exist_ok=True)
    CACHE = os.path.join(out, 'cache')
    os.makedirs(CACHE, exist_ok=True)
    for ob in list(scene.objects):
        bpy.data.objects.remove(ob)
    build()
    setup_cycles(samples)

    if preview:
        # The table's map, stand-in: a mid tan top so the shots read like the page.
        scene.cycles.use_denoising = True
        cams = [
            camera_at('desktop', (15.1, 122.4, 134.3), (-2.0, -1.0, 16.0), 30, 1280, 720),
            camera_at('phone', (-135.4, 265.4, 152.1), (-22.0, 1.0, 19.0), 40, 390, 844),
            # polar 65 degrees, distance 120, from the south-west and from the north-east
            camera_at('low_sw', (-77.0, 49.7, 77.0), (0, -1.0, 0), 30, 1280, 720),
            camera_at('low_ne', (77.0, 49.7, -77.0), (0, -1.0, 0), 30, 1280, 720),
            camera_at('phone_low', (-180.0, 132.0, 200.0), (-22.0, 1.0, 19.0), 40, 390, 844),
        ]
        for ob, w, h in cams:
            scene.camera = ob
            scene.render.resolution_x, scene.render.resolution_y = w, h
            scene.render.filepath = os.path.join(out, f'preview-{ob.name}.png')
            bpy.ops.render.render(write_still=True)
        return

    shell = join(SHELL, 'shell')
    props = join(PROPS, 'props')
    uv_atlas(shell, 0.003)
    uv_atlas(props, 0.004)
    bake(shell, 4096, os.path.join(out, 'shell.exr'), samples)
    bake(props, 4096, os.path.join(out, 'props.exr'), samples)

    # export: positions and atlas UVs only; one plain material per mesh (the page swaps in the atlas)
    for ob, name in ((shell, 'shell'), (props, 'props')):
        ob.data.materials.clear()
        ob.data.materials.append(bpy.data.materials.new(name))
    for h in HANDS:
        h.data.materials.clear()
        h.data.materials.append(bpy.data.materials.new('hands'))
    for ob in BAKE_ONLY:
        if ob.name in bpy.data.objects:
            bpy.data.objects.remove(ob)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in [shell, props, *HANDS]:
        ob.select_set(True)
    path = os.path.join(out, 'room.glb')
    res = bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True,
                                    export_normals=False, export_texcoords=True,
                                    export_vertex_color='NONE', export_materials='EXPORT',
                                    export_cameras=False, export_lights=False, export_animations=False,
                                    export_extras=False, export_yup=True, export_apply=True)
    assert res == {'FINISHED'}, res
    for ob in (shell, props):
        print(f'ROOM {ob.name}: {sum(len(p.vertices) - 2 for p in ob.data.polygons)} tris')


main()
