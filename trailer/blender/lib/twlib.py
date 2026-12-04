"""twlib: the war table for the trailer's Blender hero plates (Blender 5.2.3, Cycles).

Shared by every shot's scene.py (trailer/blender/shots/<shot>/scene.py). Geometry and the materials that
geometry carries; the spec owns look, world, lights and cameras (blender-render rules).

Scale: the live board is 100 units wide; the operations room draws it at scale 80, so 1 board unit =
1/80 m (the table is 1.25 m across, the relief 7x exaggerated, ~3.8 cm at its highest). Blender axes:
X east, Y north, Z up; origin at the board's centre at sea level.

Miniatures come from copies of the diorama's own builders (build_models.py, build_landmarks.py: the same
painted-miniature family and baked wear), built at LOD0 with finer segments, plus new models here:
the Mi-8 helicopter, civilians and crowds, flags with the three-star flag, fires, smoke, fireworks.
"""
import json
import math
import os
import random
import sys
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

LIB = os.path.dirname(os.path.abspath(__file__))
BLENDER_DIR = os.path.dirname(LIB)
BUILD = os.path.join(BLENDER_DIR, 'build')
REPO = os.path.dirname(os.path.dirname(BLENDER_DIR))
PUB = os.path.join(REPO, 'diorama', 'public')
if LIB not in sys.path:
    sys.path.insert(0, LIB)

import build_models as bmod  # noqa: E402
import build_landmarks as blm  # noqa: E402
from build_models import Builder, mat4, limb, ball, rifle  # noqa: E402

# Texture slots (r01): faces a builder gives one of these material names get a Gemini texture, box-projected in object
# space. ROUTE (below) moves the diorama builders' plain 'stone' / 'paint' faces into them by tint while a mesh builds.
TX_SLOTS = ['tx_ablaq', 'tx_mosaic', 'tx_citadel', 'tx_armour', 'tx_wood', 'tx_concrete', 'tx_lead', 'tx_asphalt',
            'tx_canvas', 'tx_basalt', 'tx_water', 'prop']
for _n in ['stone'] + TX_SLOTS:
    if _n not in bmod.MATS:
        bmod.MATS.append(_n)
        bmod.MI[_n] = bmod.MATS.index(_n)
ROUTE = {}
_commit0 = Builder._commit


def _routed_commit(self, t, mat, m, bev, tint):
    if ROUTE and mat in ('stone', 'paint'):
        key = None if tint is None else tuple(round(c, 3) for c in tint)
        mat = ROUTE.get((mat, key)) or ROUTE.get((mat, '*')) or mat
    return _commit0(self, t, mat, m, bev, tint)


Builder._commit = _routed_commit
CTX = None

S = 1.0 / 80.0                     # metres per board unit
VEH = 0.075                        # board units per real metre (vehicles), as on the live board
FIG = 0.075 * 1.5                  # figures and motorcycles are drawn 1.5x

# finer cylinders and domes than the web's LOD0 (the plates see them at 2160 px)
_seg0 = Builder.seg
Builder.seg = lambda self, n: int(round(n * 1.6)) if self.lod == 0 else _seg0(self, n)

RELIEF = json.load(open(os.path.join(BUILD, 'relief', 'relief.json')))
WEST, SOUTH, EAST, NORTH = RELIEF['bbox']
CX, CY = (WEST + EAST) / 2, (SOUTH + NORTH) / 2
UPD = RELIEF['unitsPerDegree']
COS = RELIEF['cosRef']
BW = RELIEF['widthM']
BD = RELIEF['depthM']
_H = None


def heights():
    global _H
    if _H is None:
        _H = np.load(os.path.join(BUILD, 'relief', 'height.npy'))
    return _H


def flatten(x, y, hw, hh, margin, level=None, drop=0.0):
    """Terrace the relief under a landmark: inside the rect (half sizes hw, hh metres about x, y) the heights take
    one level (default: the mean inside), blending back over `margin`. Call before building the board."""
    h = heights()
    rows, cols = h.shape
    xs = np.linspace(-BW / 2, BW / 2, cols)
    ys = np.linspace(BD / 2, -BD / 2, rows)
    c0, c1 = np.searchsorted(xs, x - hw - margin), np.searchsorted(xs, x + hw + margin)
    r0, r1 = np.searchsorted(-ys, -(y + hh + margin)), np.searchsorted(-ys, -(y - hh - margin))
    X, Y = np.meshgrid(xs[c0:c1], ys[r0:r1])
    dx = np.maximum(np.abs(X - x) - hw, 0)
    dy = np.maximum(np.abs(Y - y) - hh, 0)
    d = np.sqrt(dx * dx + dy * dy)
    t = np.clip(1 - d / margin, 0, 1)
    t = t * t * (3 - 2 * t)
    inside = (dx == 0) & (dy == 0)
    sub = h[r0:r1, c0:c1]
    lv = float(sub[inside].mean()) if level is None else level
    lv -= drop
    h[r0:r1, c0:c1] = sub * (1 - t) + lv * t
    return lv


def ll(lon, lat):
    """lon/lat -> Blender (X, Y) metres."""
    return ((lon - CX) * COS * UPD * S, (lat - CY) * UPD * S)


def ground_z(x, y):
    h = heights()
    rows, cols = h.shape
    u = min(max((x + BW / 2) / BW, 0), 1) * (cols - 1)
    v = min(max((BD / 2 - y) / BD, 0), 1) * (rows - 1)
    x0, y0 = int(u), int(v)
    x1, y1 = min(x0 + 1, cols - 1), min(y0 + 1, rows - 1)
    fx, fy = u - x0, v - y0
    top = h[y0, x0] * (1 - fx) + h[y0, x1] * fx
    bot = h[y1, x0] * (1 - fx) + h[y1, x1] * fx
    return float(top * (1 - fy) + bot * fy)


def ledger_path(ctx, asset_id, mapname):
    e = ctx.ledger.get(asset_id) if isinstance(ctx.ledger, dict) else None
    if e is None:
        raise KeyError('asset %s is not in the ledger' % asset_id)
    files = e.get('files') or []
    if isinstance(files, dict):
        files = [dict(map=k, **(v if isinstance(v, dict) else {'path': v})) for k, v in files.items()]
    for f in files:
        if f.get('map', '').lower() == mapname.lower():
            return f['path']
    raise KeyError('asset %s has no %s map' % (asset_id, mapname))


def link(ob, coll=None):
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def collection(name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


def smoothstep_nodes(nt, x, e0, e1):
    m = nt.nodes.new('ShaderNodeMapRange')
    m.interpolation_type = 'SMOOTHSTEP'
    m.inputs['From Min'].default_value = e0
    m.inputs['From Max'].default_value = e1
    nt.links.new(x, m.inputs['Value'])
    return m.outputs['Result']


def principled(nt):
    return next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')


def load_image(path, non_color=False):
    img = bpy.data.images.load(path, check_existing=True)
    if non_color:
        img.colorspace_settings.name = 'Non-Color'
    return img


# =====================================================================================================
# Dust: one node group every board and miniature material runs its colour through.
#   amount   0..1 how thick the grey dust lies
#   cut      an Empty 'DustCut': dust only where the point's local X (in the empty's space) < 0, with a
#            soft, ragged edge (B2's line blown through the dust); without it, dust everywhere
# =====================================================================================================
DUST = {'amount': 0.0, 'cut': None, 'soft': 0.004}
DUST_GREY = (0.205, 0.198, 0.188)


def dust_mix(nt, colour_socket, rough_socket=None, top_only=True, amount=None):
    """Returns (colour, roughness, mask) sockets after the dust coat. amount: overrides DUST['amount'] (the board
    takes DUST['board'] when a shot sets it, so the ground can carry a heavier coat than the miniatures)."""
    amount = DUST['amount'] if amount is None else amount
    if amount <= 0:
        return colour_socket, rough_socket, None
    n = nt.nodes
    # patchy, granular dust (procedural noise used only as a mask)
    tc = n.new('ShaderNodeTexCoord')
    noise = n.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 900.0
    noise.inputs['Detail'].default_value = 6.0
    nt.links.new(tc.outputs['Object'] if False else n.new('ShaderNodeNewGeometry').outputs['Position'], noise.inputs['Vector'])
    patch = smoothstep_nodes(nt, noise.outputs['Fac'], 0.32, 0.62)
    amt = n.new('ShaderNodeMath')
    amt.operation = 'MULTIPLY'
    amt.inputs[1].default_value = amount
    mixp = n.new('ShaderNodeMapRange')
    mixp.inputs['To Min'].default_value = 0.78
    mixp.inputs['To Max'].default_value = 1.0
    nt.links.new(patch, mixp.inputs['Value'])
    nt.links.new(mixp.outputs['Result'], amt.inputs[0])
    mask = amt.outputs['Value']
    if top_only:
        geo = n.new('ShaderNodeNewGeometry')
        sep = n.new('ShaderNodeSeparateXYZ')
        nt.links.new(geo.outputs['Normal'], sep.inputs['Vector'])
        up = smoothstep_nodes(nt, sep.outputs['Z'], -0.1, 0.6)
        m2 = n.new('ShaderNodeMath')
        m2.operation = 'MULTIPLY'
        nt.links.new(mask, m2.inputs[0])
        mr = n.new('ShaderNodeMapRange')
        mr.inputs['To Min'].default_value = 0.35
        nt.links.new(up, mr.inputs['Value'])
        nt.links.new(mr.outputs['Result'], m2.inputs[1])
        mask = m2.outputs['Value']
    if DUST['cut'] is not None:
        tco = n.new('ShaderNodeTexCoord')
        tco.object = DUST['cut']
        sep = n.new('ShaderNodeSeparateXYZ')
        nt.links.new(tco.outputs['Object'], sep.inputs['Vector'])
        # ragged edge: offset the cut line by a mask noise
        rn = n.new('ShaderNodeTexNoise')
        rn.inputs['Scale'].default_value = 60.0
        rn.inputs['Detail'].default_value = 4.0
        nt.links.new(tco.outputs['Object'], rn.inputs['Vector'])
        off = n.new('ShaderNodeMapRange')
        off.inputs['To Min'].default_value = -DUST['soft'] * 2.5
        off.inputs['To Max'].default_value = DUST['soft'] * 2.5
        nt.links.new(rn.outputs['Fac'], off.inputs['Value'])
        add = n.new('ShaderNodeMath')
        add.operation = 'ADD'
        nt.links.new(sep.outputs['X'], add.inputs[0])
        nt.links.new(off.outputs['Result'], add.inputs[1])
        side = smoothstep_nodes(nt, add.outputs['Value'], DUST['soft'], -DUST['soft'])
        m3 = n.new('ShaderNodeMath')
        m3.operation = 'MULTIPLY'
        nt.links.new(mask, m3.inputs[0])
        nt.links.new(side, m3.inputs[1])
        mask = m3.outputs['Value']
    # frozen: the colour under the dust greys too
    hsv = n.new('ShaderNodeHueSaturation')
    hsv.inputs['Saturation'].default_value = 0.1
    hsv.inputs['Value'].default_value = 0.85
    nt.links.new(colour_socket, hsv.inputs['Color'])
    m_sat = n.new('ShaderNodeMix')
    m_sat.data_type = 'RGBA'
    nt.links.new(mask, m_sat.inputs['Factor'])
    nt.links.new(colour_socket, m_sat.inputs['A'])
    nt.links.new(hsv.outputs['Color'], m_sat.inputs['B'])
    m_d = n.new('ShaderNodeMix')
    m_d.data_type = 'RGBA'
    k = n.new('ShaderNodeMath')
    k.operation = 'MULTIPLY'
    k.inputs[1].default_value = 0.86
    nt.links.new(mask, k.inputs[0])
    nt.links.new(k.outputs['Value'], m_d.inputs['Factor'])
    nt.links.new(m_sat.outputs['Result'], m_d.inputs['A'])
    m_d.inputs['B'].default_value = (*DUST_GREY, 1.0)
    rough = None
    if rough_socket is not None:
        mr = n.new('ShaderNodeMix')
        mr.data_type = 'FLOAT'
        nt.links.new(mask, mr.inputs['Factor'])
        nt.links.new(rough_socket, mr.inputs['A'])
        mr.inputs['B'].default_value = 0.96
        rough = mr.outputs['Result']
    return m_d.outputs['Result'], rough, mask


# =====================================================================================================
# The board: the relief, its paint, the control coats, the block and the wooden frame
# =====================================================================================================
def grid_mesh(name, xs, ys, zgrid, uv=True):
    """Quad grid mesh from axis arrays (xs west->east, ys north->south rows) and heights zgrid[row, col]."""
    ny, nx = zgrid.shape
    X, Y = np.meshgrid(xs, ys)
    co = np.stack([X.ravel(), Y.ravel(), zgrid.ravel()], 1).astype(np.float32)
    idx = np.arange(nx * ny).reshape(ny, nx)
    a = idx[:-1, :-1].ravel()
    b = idx[:-1, 1:].ravel()
    c = idx[1:, 1:].ravel()
    d = idx[1:, :-1].ravel()
    quads = np.stack([a, d, c, b], 1)       # counter-clockwise seen from +Z (rows run south)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(co))
    me.vertices.foreach_set('co', co.ravel())
    nq = len(quads)
    me.loops.add(nq * 4)
    me.loops.foreach_set('vertex_index', quads.ravel().astype(np.int32))
    me.polygons.add(nq)
    me.polygons.foreach_set('loop_start', (np.arange(nq) * 4).astype(np.int32))
    if uv:
        uvl = me.uv_layers.new(name='UVMap')
        u = (co[:, 0] + BW / 2) / BW
        v = (co[:, 1] + BD / 2) / BD
        uvv = np.stack([u, v], 1)[quads.ravel()]
        uvl.data.foreach_set('uv', uvv.ravel().astype(np.float32))
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.ones(nq, bool))
    me.update()
    return me


BOARD_PAINT = {'crisp': 0.0, 'sat': 1.0, 'val': 1.0,   # crisp: alpha band width (0 = off)
               'ghue': 0.5, 'gsat': 1.0, 'gval': 1.0}   # g*: hue/sat/value on the green coat alone


def board_material(ctx, wash_id, base_id='local:board_base', gloss_id='local:board_gloss',
                   micro_id='polyhaven:white_rough_plaster'):
    m = bpy.data.materials.new('Board')
    nt = m.node_tree
    n = nt.nodes
    bsdf = principled(nt)
    uv = n.new('ShaderNodeUVMap')
    base = n.new('ShaderNodeTexImage')
    base.image = load_image(ledger_path(ctx, base_id, 'basecolor'))
    base.interpolation = 'Cubic'
    nt.links.new(uv.outputs['UV'], base.inputs['Vector'])
    col = base.outputs['Color']
    if wash_id:
        wash = n.new('ShaderNodeTexImage')
        wash.image = load_image(ledger_path(ctx, wash_id, 'basecolor'))
        wash.image.alpha_mode = 'STRAIGHT'
        wash.interpolation = 'Cubic'
        nt.links.new(uv.outputs['UV'], wash.inputs['Vector'])
        mix = n.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        alpha = wash.outputs['Alpha']
        if BOARD_PAINT['crisp']:
            # crisp coat edges: the wash's soft alpha ramp squeezed into a narrow band
            mr = n.new('ShaderNodeMapRange')
            mr.inputs['From Min'].default_value = 0.5 - BOARD_PAINT['crisp'] / 2
            mr.inputs['From Max'].default_value = 0.5 + BOARD_PAINT['crisp'] / 2
            nt.links.new(alpha, mr.inputs['Value'])
            alpha = mr.outputs['Result']
        nt.links.new(alpha, mix.inputs['Factor'])
        nt.links.new(col, mix.inputs['A'])
        nt.links.new(wash.outputs['Color'], mix.inputs['B'])
        col = mix.outputs['Result']
        if BOARD_PAINT['sat'] != 1.0 or BOARD_PAINT['val'] != 1.0:
            hs = n.new('ShaderNodeHueSaturation')
            hs.inputs['Saturation'].default_value = BOARD_PAINT['sat']
            hs.inputs['Value'].default_value = BOARD_PAINT['val']
            nt.links.new(col, hs.inputs['Color'])
            col = hs.outputs['Color']
        if (BOARD_PAINT['ghue'], BOARD_PAINT['gsat'], BOARD_PAINT['gval']) != (0.5, 1.0, 1.0):
            # the freed-green coat only: a mask on hue (green 0.2-0.45) drives a second hue/sat/value step
            sep = n.new('ShaderNodeSeparateColor')
            sep.mode = 'HSV'
            nt.links.new(col, sep.inputs['Color'])
            d = n.new('ShaderNodeMath')
            d.operation = 'ABSOLUTE'
            sub = n.new('ShaderNodeMath')
            sub.operation = 'SUBTRACT'
            nt.links.new(sep.outputs['Red'], sub.inputs[0])
            sub.inputs[1].default_value = 0.31
            nt.links.new(sub.outputs['Value'], d.inputs[0])
            mk = n.new('ShaderNodeMapRange')
            mk.inputs['From Min'].default_value = 0.16
            mk.inputs['From Max'].default_value = 0.07
            nt.links.new(d.outputs['Value'], mk.inputs['Value'])
            mk2 = n.new('ShaderNodeMath')      # and only where the coat is saturated (not grey dust or cream)
            mk2.operation = 'MULTIPLY'
            nt.links.new(mk.outputs['Result'], mk2.inputs[0])
            sm = n.new('ShaderNodeMapRange')
            sm.inputs['From Min'].default_value = 0.12
            sm.inputs['From Max'].default_value = 0.3
            nt.links.new(sep.outputs['Green'], sm.inputs['Value'])
            nt.links.new(sm.outputs['Result'], mk2.inputs[1])
            gh = n.new('ShaderNodeHueSaturation')
            gh.inputs['Hue'].default_value = BOARD_PAINT['ghue']
            gh.inputs['Saturation'].default_value = BOARD_PAINT['gsat']
            gh.inputs['Value'].default_value = BOARD_PAINT['gval']
            nt.links.new(mk2.outputs['Value'], gh.inputs['Fac'])
            nt.links.new(col, gh.inputs['Color'])
            col = gh.outputs['Color']
    gl = n.new('ShaderNodeTexImage')
    gl.image = load_image(ledger_path(ctx, gloss_id, 'roughness'), non_color=True)
    nt.links.new(uv.outputs['UV'], gl.inputs['Vector'])
    rough = gl.outputs['Color']
    terrain_bump = None
    if TERRAIN_DETAIL['on'] and ctx.ledger.get('local:gemini_ai_farmland'):
        col, terrain_bump = terrain_detail(nt, col)
    col, rough, _ = dust_mix(nt, col, rough, top_only=False, amount=DUST.get('board'))
    nt.links.new(col, bsdf.inputs['Base Color'])
    nt.links.new(rough, bsdf.inputs['Roughness'])
    # plaster grain of the carved and painted relief: a scanned normal at miniature scale
    if micro_id:
        tc = n.new('ShaderNodeTexCoord')
        mp = n.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (14.0, 14.0, 14.0)
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        nm = n.new('ShaderNodeTexImage')
        nm.image = load_image(ledger_path(ctx, micro_id, 'nor_gl'), non_color=True)
        nm.projection = 'BOX'
        nm.projection_blend = 0.3
        nt.links.new(mp.outputs['Vector'], nm.inputs['Vector'])
        nmap = n.new('ShaderNodeNormalMap')
        nmap.inputs['Strength'].default_value = 0.35
        nt.links.new(nm.outputs['Color'], nmap.inputs['Color'])
        if terrain_bump is not None:
            bump = n.new('ShaderNodeBump')
            bump.inputs['Strength'].default_value = TERRAIN_DETAIL['bump']
            bump.inputs['Distance'].default_value = 0.0004
            nt.links.new(terrain_bump, bump.inputs['Height'])
            nt.links.new(nmap.outputs['Normal'], bump.inputs['Normal'])
            nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
        else:
            nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Specular IOR Level'].default_value = 0.4
    return m


def build_board(ctx, wash_id, stride=1, window=None, frame_mat=None, table_mat=None):
    """The relief block. window = (x0, x1, y0, y1) metres to build only part at full resolution (the rest at
    stride 4). Returns the relief object."""
    global CTX
    CTX = ctx
    h = heights()
    rows, cols = h.shape
    xs_all = np.linspace(-BW / 2, BW / 2, cols)
    ys_all = np.linspace(BD / 2, -BD / 2, rows)
    sl = slice(None, None, stride)
    zg = h[sl, sl]
    me = grid_mesh('Relief', xs_all[sl], ys_all[sl], zg)
    mat = board_material(ctx, wash_id)
    me.materials.append(mat)
    relief = link(bpy.data.objects.new('Relief', me))
    # block sides down to the base, painted dark like the cut faces of the live board
    side = bpy.data.materials.new('BlockSide')
    b = principled(side.node_tree)
    b.inputs['Base Color'].default_value = (0.06, 0.055, 0.05, 1)
    b.inputs['Roughness'].default_value = 0.7
    base_z = -0.012
    bm_ = bmesh.new()
    edges = [(xs_all[sl], np.full(len(xs_all[sl]), BD / 2), zg[0, :]),
             (np.full(len(ys_all[sl]), BW / 2), ys_all[sl], zg[:, -1]),
             (xs_all[sl][::-1], np.full(len(xs_all[sl]), -BD / 2), zg[-1, ::-1]),
             (np.full(len(ys_all[sl]), -BW / 2), ys_all[sl][::-1], zg[::-1, 0])]
    for ex, ey, ez in edges:
        top = [bm_.verts.new((float(a), float(b_), float(c))) for a, b_, c in zip(ex, ey, ez)]
        bot = [bm_.verts.new((float(a), float(b_), base_z)) for a, b_ in zip(ex, ey)]
        for i in range(len(top) - 1):
            bm_.faces.new((top[i], bot[i], bot[i + 1], top[i + 1]))
    sme = bpy.data.meshes.new('BlockSides')
    bm_.to_mesh(sme)
    bm_.free()
    sme.materials.append(side)
    link(bpy.data.objects.new('BlockSides', sme))
    # wooden frame round the block and the table top it sits in
    if frame_mat is not None:
        fw, fh = 0.045, 0.006
        parts = [((BW + 2 * fw, fw), (0, BD / 2 + fw / 2)), ((BW + 2 * fw, fw), (0, -BD / 2 - fw / 2)),
                 ((fw, BD), (BW / 2 + fw / 2, 0)), ((fw, BD), (-BW / 2 - fw / 2, 0))]
        bm_ = bmesh.new()
        for (sx, sy), (px, py) in parts:
            r = bmesh.ops.create_cube(bm_, size=1.0)
            bmesh.ops.scale(bm_, vec=(sx, sy, fh - base_z + 0.002), verts=r['verts'])
            bmesh.ops.translate(bm_, vec=(px, py, (fh + base_z) / 2), verts=r['verts'])
        fme = bpy.data.meshes.new('Frame')
        bm_.to_mesh(fme)
        bm_.free()
        fme.materials.append(frame_mat)
        fo = link(bpy.data.objects.new('Frame', fme))
        mod = fo.modifiers.new('bevel', 'BEVEL')
        mod.width = 0.0015
        mod.segments = 2
    if table_mat is not None:
        tme = bpy.data.meshes.new('Table')
        bm_ = bmesh.new()
        r = bmesh.ops.create_cube(bm_, size=1.0)
        bmesh.ops.scale(bm_, vec=(BW + 0.9, BD + 0.9, 0.04), verts=r['verts'])
        bmesh.ops.translate(bm_, vec=(0, 0, base_z - 0.02), verts=r['verts'])
        bm_.to_mesh(tme)
        bm_.free()
        tme.materials.append(table_mat)
        link(bpy.data.objects.new('Table', tme))
    return relief


# =====================================================================================================
# Miniature materials
# =====================================================================================================
FACTION_TINT = {
    'liberated': '#2d955a', 'regime': '#a23313', 'sdf': '#c5960f', 'sfa': '#4a8fe6', 'neutral': '#cfcac0',
}


def hex_lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


# Painted-miniature finish (2026-12-04, owner: "no flat satin plastic"): a dark wash pooling in recesses (local
# AO at miniature distance), dry-brushed light on convex edges (the Bevel normal against the true normal), a
# slight matte variation in value and roughness, and the clear coat cut back to a matte varnish.
PAINT = {'on': False, 'wash': 0.6, 'ao': 0.00035, 'edge': 0.45, 'bevel': 0.00006, 'var': 0.07, 'coat': 0.15}
WASH_TINT = (0.035, 0.028, 0.022)


def paint_mix(nt, col, rough, metal=0.0):
    n = nt.nodes
    ao = n.new('ShaderNodeAmbientOcclusion')
    ao.only_local = True
    ao.samples = 8
    ao.inputs['Distance'].default_value = PAINT['ao']
    inv = n.new('ShaderNodeMath')
    inv.operation = 'SUBTRACT'
    inv.inputs[0].default_value = 1.0
    nt.links.new(ao.outputs['AO'], inv.inputs[1])
    wf = n.new('ShaderNodeMath')
    wf.operation = 'MULTIPLY'
    wf.use_clamp = True
    wf.inputs[1].default_value = PAINT['wash'] * 1.6
    nt.links.new(inv.outputs['Value'], wf.inputs[0])
    wash = n.new('ShaderNodeMix')
    wash.data_type = 'RGBA'
    wash.blend_type = 'MULTIPLY'
    nt.links.new(wf.outputs['Value'], wash.inputs['Factor'])
    nt.links.new(col, wash.inputs['A'])
    wash.inputs['B'].default_value = (0.18, 0.15, 0.12, 1.0)
    col = wash.outputs['Result']
    # edges: 1 - dot(bevelled normal, true normal), sharpened
    bev = n.new('ShaderNodeBevel')
    bev.samples = 6
    bev.inputs['Radius'].default_value = PAINT['bevel']
    geo = n.new('ShaderNodeNewGeometry')
    dot = n.new('ShaderNodeVectorMath')
    dot.operation = 'DOT_PRODUCT'
    nt.links.new(bev.outputs['Normal'], dot.inputs[0])
    nt.links.new(geo.outputs['Normal'], dot.inputs[1])
    ef = n.new('ShaderNodeMapRange')
    ef.inputs['From Min'].default_value = 0.995
    ef.inputs['From Max'].default_value = 0.85
    ef.inputs['To Min'].default_value = 0.0
    ef.inputs['To Max'].default_value = PAINT['edge']
    nt.links.new(dot.outputs['Value'], ef.inputs['Value'])
    hi = n.new('ShaderNodeMix')
    hi.data_type = 'RGBA'
    hi.blend_type = 'SCREEN'
    nt.links.new(ef.outputs['Result'], hi.inputs['Factor'])
    nt.links.new(col, hi.inputs['A'])
    hi.inputs['B'].default_value = (0.62, 0.58, 0.5, 1.0) if metal < 0.5 else (0.75, 0.74, 0.72, 1.0)
    col = hi.outputs['Result']
    # matte variation: a fine noise over value and roughness
    tc = n.new('ShaderNodeTexCoord')
    nz = n.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 2600.0
    nz.inputs['Detail'].default_value = 4.0
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    vr = n.new('ShaderNodeMapRange')
    vr.inputs['To Min'].default_value = 1.0 - PAINT['var']
    vr.inputs['To Max'].default_value = 1.0 + PAINT['var']
    nt.links.new(nz.outputs['Fac'], vr.inputs['Value'])
    mv = n.new('ShaderNodeMix')
    mv.data_type = 'RGBA'
    mv.blend_type = 'MULTIPLY'
    mv.inputs['Factor'].default_value = 1.0
    nt.links.new(col, mv.inputs['A'])
    nt.links.new(vr.outputs['Result'], mv.inputs['B'])
    col = mv.outputs['Result']
    rr = n.new('ShaderNodeMath')
    rr.operation = 'MULTIPLY_ADD'
    rr.use_clamp = True
    nt.links.new(nz.outputs['Fac'], rr.inputs[0])
    rr.inputs[1].default_value = 0.16
    nt.links.new(rough, rr.inputs[2])
    # edges wear smoother (handled paint), recesses stay dead matte
    re = n.new('ShaderNodeMath')
    re.operation = 'MULTIPLY_ADD'
    re.use_clamp = True
    nt.links.new(ef.outputs['Result'], re.inputs[0])
    re.inputs[1].default_value = -0.35
    nt.links.new(rr.outputs['Value'], re.inputs[2])
    return col, re.outputs['Value']


def vcol_material(name, tint=(1, 1, 1), rough=0.7, metal=0.0, coat=0.0, emit=None, emit_strength=0.0,
                  dust=True, sheen=0.0):
    """Principled with the model's baked COLOR_0 (wear, wash, dust) multiplied by a tint, then the dust coat."""
    name = 'tw_' + name          # never the Builder's placeholder materials (plain, same bare names)
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    n = nt.nodes
    bsdf = principled(nt)
    vc = n.new('ShaderNodeVertexColor')
    vc.layer_name = 'Color'
    mul = n.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1.0
    nt.links.new(vc.outputs['Color'], mul.inputs['A'])
    mul.inputs['B'].default_value = (*tint, 1.0)
    col = mul.outputs['Result']
    rv = n.new('ShaderNodeValue')
    rv.outputs[0].default_value = rough
    r_out = rv.outputs[0]
    painted = PAINT['on'] and emit is None and name not in ('tw_glass',)
    if painted:
        col, r_out = paint_mix(nt, col, r_out, metal)
        coat = coat * PAINT['coat']
    if dust:
        col, r_out, _ = dust_mix(nt, col, r_out, top_only=True)
    nt.links.new(col, bsdf.inputs['Base Color'])
    nt.links.new(r_out, bsdf.inputs['Roughness'])
    if painted:
        bsdf.inputs['Specular IOR Level'].default_value = 0.35
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Coat Weight'].default_value = coat
    bsdf.inputs['Coat Roughness'].default_value = 0.35
    bsdf.inputs['Sheen Weight'].default_value = sheen
    if emit is not None:
        bsdf.inputs['Emission Color'].default_value = (*emit, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emit_strength
    return m


def model_materials(faction='neutral', lights_on=0.0):
    """Material list in build_models.MATS order for one faction."""
    t = hex_lin(FACTION_TINT[faction])
    t = tuple(min(1.0, c * 1.35) for c in t)
    lit = 'light_on' if lights_on > 0 else 'light_off'
    return [
        vcol_material('paint_' + faction, t, rough=0.6, coat=0.12),
        vcol_material('metal', (0.11, 0.105, 0.1), rough=0.45, metal=0.6),
        vcol_material('glass', (0.03, 0.045, 0.055), rough=0.08, coat=0.5, dust=False),
        vcol_material(lit, (1.0, 0.8, 0.55), rough=0.4, emit=(1.0, 0.7, 0.42), emit_strength=lights_on * 60.0,
                      dust=False),
        vcol_material('ground', (0.9, 0.9, 0.9), rough=0.92),
        vcol_material('cloth', (1, 1, 1), rough=0.82, sheen=0.15),
        vcol_material('stone', (1, 1, 1), rough=0.86),
    ] + tx_materials(faction)


def ensure_named_materials():
    """build_models.Builder.finish appends materials by name: make placeholders it can find."""
    for nm in bmod.MATS:
        if nm not in bpy.data.materials:
            bpy.data.materials.new(nm)


# =====================================================================================================
# Building miniatures into meshes
# =====================================================================================================
_MESHES = {}


def build_mesh(key, fn, scale, ao=0.8, dust=0.55):
    """Run a Builder function at LOD0 into a mesh (front +Y, Z up, origin on the ground centre)."""
    if key in _MESHES:
        return _MESHES[key]
    ensure_named_materials()
    rng = random.Random(zlib.crc32(key.encode()))
    b = Builder(0, rng)
    fn(b)
    me = b.finish(key, ao, dust, Matrix.Scale(scale, 4))
    _MESHES[key] = me
    return me


def assign(me, mats):
    for i, m in enumerate(mats):
        if i < len(me.materials):
            me.materials[i] = m
        else:
            me.materials.append(m)


MODELS = {
    # name: (builder, board units per metre, ao, dust)
    'technical': (bmod.build_technical, VEH, 0.8, 0.55),
    'rocket-pickup': (bmod.build_rocket_pickup, VEH, 0.8, 0.55),
    'motorcycle': (bmod.build_motorcycle, FIG, 0.45, 0.55),
    'bmp1': (bmod.build_bmp1, VEH, 0.9, 0.6),
    't55': (bmod.build_t55, VEH, 0.9, 0.6),
    't72': (bmod.build_t72, VEH, 0.9, 0.6),
    'artillery': (bmod.build_artillery, VEH, 0.8, 0.5),
    'shaheen': (bmod.build_shaheen, 0.15, 0.25, 0.0),
    'walker': (bmod.build_walker, FIG, 0.35, 0.35),
    'guard': (bmod.build_guard, FIG, 0.35, 0.35),
    'jet': (bmod.build_jet, 0.04, 2.0, 0.0),
    'base': (bmod.build_base, 1.0, 0.06, 0.0),
    'airbase': (bmod.build_airbase, 1.0, 0.06, 0.0),
}


ARMOURED = {'t72', 't55', 'bmp1', 'artillery', 'mi8'}


def model_mesh(name, faction='neutral', lights_on=0.0):
    key = '%s.%s.%s' % (name, faction, 'on' if lights_on else 'off')
    if key in _MESHES:
        return _MESHES[key]
    if name in MODELS:
        fn, upm, ao, dust = MODELS[name]
    elif name in NEW_MODELS:
        fn, upm, ao, dust = NEW_MODELS[name]
    else:
        raise KeyError(name)
    fn = DETAIL_PLUS.get(name, fn) if DETAIL['on'] else fn
    ROUTE.clear()
    if TEXTURES['on'] and name in ARMOURED:
        ROUTE[('paint', '*')] = 'tx_armour'
    try:
        me = build_mesh(key, fn, upm * S, ao, dust)
    finally:
        ROUTE.clear()
    assign(me, model_materials(faction, lights_on))
    return me


def landmark_mesh(name, light=0.0):
    key = 'lm.%s.%s' % (name, light)
    if key in _MESHES:
        return _MESHES[key]
    fn, ao, dust = blm.LANDMARKS[name]
    if DETAIL['on'] and name in DETAIL_LANDMARKS:
        fn = DETAIL_LANDMARKS[name]
    ROUTE.clear()
    if TEXTURES['on']:
        for slot, tints in LANDMARK_ROUTES.get(name, {}).items():
            for t in tints:
                ROUTE[('stone', tuple(round(c, 3) for c in t))] = slot
    try:
        me = build_mesh(key, fn, S, ao, dust)
    finally:
        ROUTE.clear()
    mats = model_materials('neutral', light)
    assign(me, mats)
    return me


def place(me, name, x, y, heading_deg=0.0, z=None, coll=None, sink=0.0):
    """Instance a mesh at board (x, y) metres, its front turned heading_deg from north (+Y) towards east."""
    ob = bpy.data.objects.new(name, me)
    ob.location = (x, y, (ground_z(x, y) if z is None else z) - sink)
    ob.rotation_euler = (0, 0, -math.radians(heading_deg))
    link(ob, coll)
    return ob


# =====================================================================================================
# New models
# =====================================================================================================
def build_mi8(b):
    """Mi-8 'Hip' transport helicopter (metres, +Y forward): the long pod with its glazed nose, the twin engine
    housing on the roof, round cabin windows, clamshell rear, the slim tail boom with the swept fin and the
    tail rotor on the left, external tanks, fixed tricycle gear, five-blade main rotor."""
    b.loft([(9.2, 0.15, 0.2, 2.05), (8.8, 0.7, 0.75, 2.0), (8.0, 1.05, 1.08, 2.15), (6.8, 1.22, 1.3, 2.3),
            (5.0, 1.25, 1.36, 2.38), (-1.5, 1.25, 1.36, 2.4), (-3.6, 1.15, 1.25, 2.5), (-4.8, 0.8, 0.9, 2.75),
            (-5.6, 0.5, 0.55, 3.0)], seg=24, power=2.4)
    b.loft([(-5.5, 0.5, 0.55, 3.0), (-8.0, 0.36, 0.42, 3.1), (-11.4, 0.24, 0.3, 3.25), (-12.1, 0.2, 0.25, 3.35)],
           seg=16, power=2.2)
    # nose glazing and the cockpit side windows
    b.dome(0.82, 0.9, 0.85, (0, 8.25, 2.25), seg=20, rot=(-80, 0, 0), mat='glass')
    for s in (-1, 1):
        b.box((0.05, 1.1, 0.55), (s * 1.18, 7.0, 2.85), rot=(0, s * 8, 0), mat='glass')
    # roof engine housing and gearbox fairing
    b.tbox((1.9, 6.4, 0.9), (0, 1.6, 4.15), top=(0.86, 0.92), bev=0.12)
    b.tbox((1.5, 2.6, 0.7), (0, -1.6, 4.0), top=(0.7, 0.6), bev=0.12)
    for s in (-1, 1):
        b.cyl(0.42, 0.3, (s * 0.55, 4.85, 4.15), axis='y', seg=16, mat='metal')        # intakes
        b.cyl(0.32, 0.9, (s * 1.0, -1.3, 4.05), axis='y', seg=12, r2=0.26, mat='metal',
              rot=None)                                                                  # exhausts
    # cabin windows: round, dark
    for s in (-1, 1):
        for i in range(5):
            b.cyl(0.24, 0.05, (s * 1.26, 3.8 - i * 1.35, 2.75), axis='x', seg=14, mat='glass')
        b.box((0.06, 1.4, 1.5), (s * 1.24, 5.0, 2.15), mat='paint', tint=(0.8, 0.8, 0.8), bev=0.03)   # door
    # external fuel tanks and weapon pylons
    for s in (-1, 1):
        b.cyl(0.42, 3.2, (s * 1.6, 0.6, 1.55), axis='y', seg=18, bev=0.1)
        b.box((1.1, 0.5, 0.12), (s * 1.75, -1.6, 2.15), mat='metal', bev=0.03)
        b.cyl(0.24, 1.6, (s * 2.25, -1.6, 1.85), axis='y', seg=12, mat='metal')         # rocket pod
    # tail fin, stabiliser and rotor
    b.extrude([(-11.2, 3.1), (-12.6, 3.2), (-13.1, 5.2), (-12.5, 5.3)], 0.22, axis='x', mat='paint', bev=0.04)
    b.box((2.6, 0.7, 0.1), (0, -10.6, 3.2), mat='paint', bev=0.03)
    b.cyl(0.16, 0.5, (-0.3, -12.8, 4.9), axis='x', seg=10, mat='metal')
    for a in range(3):
        b.box((0.06, 0.22, 1.95), (-0.55, -12.8, 4.9), rot=(a * 120, 0, 0), mat='metal')
    # gear
    for s in (-1, 1):
        b.wheel(0.36, 0.26, (s * 1.55, -1.0, 0.36), hub=0.5)
        b.slab((-1.0, 0.5), (-0.7, 1.6), 0.12, 0.12, x=s * 1.35, mat='metal')
        b.box((1.0, 0.12, 0.12), (s * 1.0, -1.0, 0.95), rot=(0, s * 30, 0), mat='metal')
        b.wheel(0.27, 0.2, (s * 0.32, 7.1, 0.27), hub=0.5)
    b.box((0.12, 0.12, 0.9), (0, 7.1, 0.75), mat='metal')
    # mast, hub and five blades (21.3 m disc)
    b.cyl(0.22, 0.8, (0, 0.6, 4.95), seg=12, mat='metal')
    b.cyl(0.5, 0.32, (0, 0.6, 5.42), seg=16, mat='metal', bev=0.06)
    for a in range(5):
        b.push(mat4((0, 0.6, 5.48), (0, 0, a * 72 + 12)))
        b.box((0.55, 10.4, 0.07), (0, 5.4, 0), rot=(0, 1.5, 0), mat='metal', lod=(0,))
        b.pop()


SKIN = bmod.SKIN
BOOT = bmod.BOOT


def person(b, J, shirt, trousers, head=(0.13, 0.12, 0.11), beard=False, wrap=False, jacket=None,
           head_fn=None):
    """A civilian miniature from joint positions (metres, 1.8 m tall): heroic proportions, no face detail."""
    v = {k: Vector(p) for k, p in J.items() if not k.startswith('_')}
    seg = 10
    for s in ('L', 'R'):
        limb(b, v['hip' + s], v['knee' + s], 0.09, 0.074, seg=seg, tint=trousers)
        ball(b, 0.074, v['knee' + s], seg=seg, tint=trousers, lod=(0,))
        limb(b, v['knee' + s], v['ankle' + s], 0.072, 0.06, seg=seg, tint=trousers)
        fwd = Vector(J.get('foot' + s, (0, 1, 0))).normalized()
        b.push(bmod.along_z(v['ankle' + s] - fwd * 0.06, v['ankle' + s] + fwd * 0.22, hint=(0, 0, 1)))
        b.tbox((0.12, 0.13, 0.28), (0, -0.01, 0.14), top=(0.9, 0.7), mat='cloth', tint=BOOT, bev=0.02)
        b.pop()
    pel, chest = v['pelvis'], v['chest']
    spine = (chest - pel).length
    b.push(bmod.along_z(pel, chest))
    b.tbox((0.34, 0.23, 0.22), (0, 0, 0.0), top=(1.05, 1.0), bev=0.03, tint=trousers)
    b.tbox((0.37, 0.24, spine), (0, 0, spine / 2), top=(1.2, 1.1), bev=0.04, tint=shirt)
    if jacket:
        b.tbox((0.41, 0.27, spine * 0.95), (0, -0.005, spine * 0.5), top=(1.18, 1.08), bev=0.035, tint=jacket)
    b.pop()
    hd = v['head']
    limb(b, chest, hd, 0.06, 0.055, mat='cloth', tint=SKIN, seg=8)
    ball(b, 0.135, hd, mat='cloth', tint=SKIN, seg=14, squash=1.1)
    if head_fn:     # hair or headwear drawn by the caller (twdetail.HEADS2); None keeps the plain cap
        head_fn(b, hd, J)
    else:
        b.dome(0.142, 0.148, 0.11 if not wrap else 0.14, hd + Vector((0, -0.015, 0.035)), seg=14, mat='cloth', tint=head)
    if beard:
        look = Vector(J.get('look', (0, 1, 0))).normalized()
        chin = hd + look * 0.07 + Vector((0, 0, -0.075))
        b.push(bmod.along_z(chin - look * 0.04, chin + look * 0.05, hint=(0, 0, 1)))
        b.box((0.15, 0.09, 0.08), (0, 0, 0.04), mat='cloth', tint=bmod.BEARD, bev=0.02, lod=(0,))
        b.pop()
    sleeve = jacket or shirt
    for s in ('L', 'R'):
        sh, el, ha = v['shoulder' + s], v['elbow' + s], v['hand' + s]
        ball(b, 0.082, sh, seg=seg, tint=sleeve)
        limb(b, sh, el, 0.07, 0.06, seg=seg, tint=sleeve)
        ball(b, 0.06, el, seg=seg, tint=sleeve, lod=(0,))
        limb(b, el, ha, 0.058, 0.05, seg=seg, tint=sleeve)
        ball(b, 0.056, ha, mat='cloth', tint=SKIN, seg=8)


def _legs(stride=0.0):
    return {
        'ankleL': (-0.14, 0.05 + stride, 0.09), 'kneeL': (-0.13, 0.05 + stride * 0.5, 0.5),
        'ankleR': (0.14, -0.02 - stride, 0.09), 'kneeR': (0.13, 0.0 - stride * 0.5, 0.5),
        'hipL': (-0.11, 0.0, 0.92), 'hipR': (0.11, 0.0, 0.92), 'pelvis': (0, 0.0, 0.94),
        'chest': (0, 0.03, 1.42), 'head': (0, 0.05, 1.64),
        'shoulderL': (-0.21, 0.03, 1.39), 'shoulderR': (0.21, 0.03, 1.39),
    }


POSES = {
    # flag: right hand high on the pole, left hand lower: the pole runs up from handL through handR
    'flag': dict(_legs(0.05), elbowR=(0.3, 0.12, 1.62), handR=(0.2, 0.2, 1.86),
                 elbowL=(-0.12, 0.25, 1.15), handL=(0.12, 0.24, 1.3), _pole=((0.12, 0.24, 1.3), (0.2, 0.2, 1.86))),
    'cheer': dict(_legs(0.0), elbowR=(0.34, 0.06, 1.68), handR=(0.3, 0.1, 1.98),
                  elbowL=(-0.34, 0.06, 1.68), handL=(-0.3, 0.1, 1.98), head=(0, 0.02, 1.66)),
    'wave': dict(_legs(0.08), elbowR=(0.36, 0.05, 1.62), handR=(0.34, 0.12, 1.92),
                 elbowL=(-0.25, 0.04, 1.12), handL=(-0.24, 0.08, 0.86)),
    'stand': dict(_legs(0.0), elbowR=(0.26, 0.0, 1.1), handR=(0.25, 0.04, 0.84),
                  elbowL=(-0.26, 0.0, 1.1), handL=(-0.25, 0.04, 0.84)),
    'walk': dict(_legs(0.18), elbowR=(0.25, -0.12, 1.1), handR=(0.24, -0.16, 0.86),
                 elbowL=(-0.25, 0.12, 1.1), handL=(-0.23, 0.2, 0.88), chest=(0, 0.07, 1.42), head=(0, 0.1, 1.63)),
}

CLOTHES = [  # shirt, trousers, head, jacket (linear-ish tints)
    ((0.75, 0.73, 0.68), (0.12, 0.13, 0.16), (0.10, 0.08, 0.07), None),
    ((0.18, 0.24, 0.32), (0.25, 0.22, 0.18), (0.08, 0.07, 0.06), (0.16, 0.16, 0.17)),
    ((0.55, 0.5, 0.42), (0.1, 0.1, 0.1), (0.85, 0.85, 0.82), (0.32, 0.27, 0.2)),
    ((0.42, 0.12, 0.1), (0.18, 0.17, 0.16), (0.09, 0.07, 0.06), None),
    ((0.22, 0.35, 0.22), (0.14, 0.13, 0.12), (0.12, 0.1, 0.08), (0.12, 0.13, 0.12)),
    ((0.82, 0.8, 0.75), (0.3, 0.27, 0.22), (0.75, 0.74, 0.7), None),
    ((0.1, 0.1, 0.11), (0.1, 0.1, 0.11), (0.1, 0.09, 0.08), (0.24, 0.2, 0.17)),
    ((0.6, 0.45, 0.25), (0.2, 0.2, 0.22), (0.11, 0.09, 0.08), None),
]


HEAD_FN = {}   # clothes index -> head_fn(b, hd, J): set by twdetail.enable_heads2(); empty = plain caps


def build_person(pose, clothes_i, beard):
    def fn(b):
        sh, tr, hd, jk = CLOTHES[clothes_i % len(CLOTHES)]
        J = POSES[pose]
        person(b, J, sh, tr, hd, beard=beard, jacket=jk, wrap=hd[0] > 0.5,
               head_fn=HEAD_FN.get(clothes_i % len(CLOTHES)))
        if '_pole' in J:
            lo, hi = Vector(J['_pole'][0]), Vector(J['_pole'][1])
            d = (hi - lo).normalized()
            limb(b, lo - d * 0.4, lo + d * 1.85, 0.022, 0.02, mat='metal', seg=8)
    return fn


def person_mesh(pose, ci, beard=False):
    key = 'person.%s.%d.%d' % (pose, ci, int(beard))
    if key in _MESHES:
        return _MESHES[key]
    me = build_mesh(key, build_person(pose, ci, beard), FIG * S, 0.35, 0.0)
    assign(me, model_materials('neutral'))
    return me


def pole_top(pose):
    J = POSES[pose]
    lo, hi = Vector(J['_pole'][0]), Vector(J['_pole'][1])
    d = (hi - lo).normalized()
    return lo + d * 1.85, d


NEW_MODELS = {
    'mi8': (build_mi8, VEH, 1.0, 0.55),
}


# =====================================================================================================
# Flags: the green-white-black three-star flag on a cloth mesh with a wave baked in
# =====================================================================================================
def flag_material(ctx):
    m = bpy.data.materials.get('Flag')
    if m:
        return m
    m = bpy.data.materials.new('Flag')
    nt = m.node_tree
    bsdf = principled(nt)
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = load_image(ledger_path(ctx, 'local:flag', 'basecolor'))
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.78
    bsdf.inputs['Sheen Weight'].default_value = 0.4
    bsdf.inputs['Subsurface Weight'].default_value = 0.0
    tr = bsdf.inputs.get('Transmission Weight')
    m.use_backface_culling = False
    return m


def flag_mesh(ctx, length, phase=0.0, amp=0.12, waves=1.6, name='FlagCloth', nx=24, ny=12):
    """A flag of `length` metres (3:2), hoisted along its left edge at the origin, flying along +X, waving in Y."""
    h = length * 2 / 3
    me = bpy.data.meshes.new(name)
    bm_ = bmesh.new()
    uvl = bm_.loops.layers.uv.new('UVMap')
    grid = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            u, v = i / nx, j / ny
            x = u * length * (1 - 0.04 * u)
            y = amp * length * u ** 1.2 * math.sin(2 * math.pi * (waves * u - phase) + 0.6 * v)
            z = -h + v * h - 0.05 * length * u ** 2
            row.append(bm_.verts.new((x, y, z)))
        grid.append(row)
    for j in range(ny):
        for i in range(nx):
            f = bm_.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            for lp, (a, c) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                lp[uvl].uv = (a / nx, c / ny)
            f.smooth = True
    bm_.to_mesh(me)
    bm_.free()
    me.materials.append(flag_material(ctx))
    return me


def pole_material():
    return vcol_material('pole', (0.08, 0.075, 0.07), rough=0.4, metal=0.7, dust=False)


def flagpole(ctx, name, x, y, height, flag_len, phase=0.0, heading=90.0, raise_frac=1.0, coll=None, z=None):
    """A standing pole with the flag at raise_frac of its height. Returns (pole, flag)."""
    z0 = ground_z(x, y) if z is None else z
    me = bpy.data.meshes.new(name + 'Pole')
    bm_ = bmesh.new()
    bmesh.ops.create_cone(bm_, cap_ends=True, segments=12, radius1=height * 0.012, radius2=height * 0.008,
                          depth=height, matrix=Matrix.Translation((0, 0, height / 2)))
    bmesh.ops.create_uvsphere(bm_, u_segments=12, v_segments=8, radius=height * 0.018,
                              matrix=Matrix.Translation((0, 0, height)))
    bm_.to_mesh(me)
    bm_.free()
    me.materials.append(pole_material())
    for p in me.polygons:
        p.use_smooth = True
    pole = link(bpy.data.objects.new(name + 'Pole', me), coll)
    pole.location = (x, y, z0)
    fl = link(bpy.data.objects.new(name, flag_mesh(ctx, flag_len, phase, name=name + 'Cloth')), coll)
    fl.parent = pole
    fl.location = (height * 0.01, 0, height * raise_frac)
    fl.rotation_euler = (0, 0, math.radians(heading))
    return pole, fl


# =====================================================================================================
# Crowds
# =====================================================================================================
def crowd(ctx, name, cx, cy, r0, r1, n, seed, face=None, flag_share=0.35, exclude=None, coll=None,
          poses=('cheer', 'wave', 'stand', 'flag', 'walk'), spread_deg=360.0, start_deg=0.0):
    """Scatter n figures in an annulus r0..r1 metres about (cx, cy) (or a sector of it), facing `face`
    (x, y) or the centre; a share carries flags. exclude(x, y) -> True rejects a spot."""
    rng = random.Random(seed)
    coll = coll or collection(name)
    placed = []
    tries = 0
    min_d = 0.0012
    flag_len = 0.0016
    while len(placed) < n and tries < n * 40:
        tries += 1
        a = math.radians(start_deg + rng.random() * spread_deg)
        r = math.sqrt(rng.uniform(r0 * r0, r1 * r1))
        x, y = cx + r * math.cos(a), cy + r * math.sin(a)
        if exclude and exclude(x, y):
            continue
        if any((x - px) ** 2 + (y - py) ** 2 < min_d ** 2 for px, py in placed):
            continue
        placed.append((x, y))
    out = []
    for i, (x, y) in enumerate(placed):
        if rng.random() < flag_share:
            pose = 'flag'
        else:
            pose = rng.choice([p for p in poses if p != 'flag'] or ['stand'])
        fx, fy = face if face else (cx, cy)
        hd = math.degrees(math.atan2(fx - x, fy - y)) + rng.uniform(-35, 35)
        ob = place(person_mesh(pose, rng.randrange(len(CLOTHES)), rng.random() < 0.4), '%s_%03d' % (name, i),
                   x, y, hd, coll=coll)
        sc = rng.uniform(0.92, 1.06)
        ob.scale = (sc, sc, sc)
        if pose == 'flag':
            top, d = pole_top('flag')
            fl = link(bpy.data.objects.new('%s_flag%03d' % (name, i),
                                           flag_mesh(ctx, flag_len / (FIG * S), rng.random(), amp=0.14,
                                                     name='%s_fc%03d' % (name, i), nx=12, ny=6)), coll)
            fl.parent = ob
            fl.location = top * 1.0
            fl.scale = (FIG * S,) * 3
            fl.rotation_euler = (0, 0, math.radians(rng.uniform(150, 210)))
            fl.location = Vector(top) * (FIG * S)
        out.append(ob)
    return out


# =====================================================================================================
# Effects: volumes, smoke, fire, motes, fireworks, light beams
# =====================================================================================================
def box_mesh(name, size, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    bm_ = bmesh.new()
    r = bmesh.ops.create_cube(bm_, size=1.0)
    bmesh.ops.scale(bm_, vec=size, verts=r['verts'])
    bmesh.ops.translate(bm_, vec=loc, verts=r['verts'])
    bm_.to_mesh(me)
    bm_.free()
    return me


def atmosphere(name, size, loc, density, colour=(0.85, 0.82, 0.78), anisotropy=0.55):
    """A box of thin haze (room dust) so the lamp and the beams draw shafts."""
    m = bpy.data.materials.new(name + 'Vol')
    nt = m.node_tree
    for nd in list(nt.nodes):
        if nd.type == 'BSDF_PRINCIPLED':
            nt.nodes.remove(nd)
    out = next(nd for nd in nt.nodes if nd.type == 'OUTPUT_MATERIAL')
    vol = nt.nodes.new('ShaderNodeVolumePrincipled')
    vol.inputs['Density'].default_value = density
    vol.inputs['Color'].default_value = (*colour, 1)
    vol.inputs['Anisotropy'].default_value = anisotropy
    nt.links.new(vol.outputs['Volume'], out.inputs['Volume'])
    me = box_mesh(name, size, loc)
    me.materials.append(m)
    ob = link(bpy.data.objects.new(name, me))
    ob.display_type = 'BOUNDS'
    return ob


def smoke_column(name, x, y, height, radius, density=60.0, colour=(0.32, 0.3, 0.28), lean=(0.0, 0.0),
                 fire=0.0, seed=0, coll=None):
    """A billowing column of smoke (and fire at its foot when fire > 0) as a volume in a tapered box."""
    z0 = ground_z(x, y)
    m = bpy.data.materials.new(name + 'Smoke')
    nt = m.node_tree
    n = nt.nodes
    for nd in list(n):
        if nd.type == 'BSDF_PRINCIPLED':
            n.remove(nd)
    out = next(nd for nd in n if nd.type == 'OUTPUT_MATERIAL')
    tc = n.new('ShaderNodeTexCoord')
    sep = n.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])  # object space: z 0..1 up the column, xy -1..1
    # radial falloff that widens with height
    lenx = n.new('ShaderNodeVectorMath')
    lenx.operation = 'LENGTH'
    cmb = n.new('ShaderNodeCombineXYZ')
    nt.links.new(sep.outputs['X'], cmb.inputs['X'])
    nt.links.new(sep.outputs['Y'], cmb.inputs['Y'])
    nt.links.new(cmb.outputs['Vector'], lenx.inputs[0])
    widen = n.new('ShaderNodeMapRange')
    widen.inputs['To Min'].default_value = 0.35
    widen.inputs['To Max'].default_value = 1.0
    nt.links.new(sep.outputs['Z'], widen.inputs['Value'])
    div = n.new('ShaderNodeMath')
    div.operation = 'DIVIDE'
    nt.links.new(lenx.outputs['Value'], div.inputs[0])
    nt.links.new(widen.outputs['Result'], div.inputs[1])
    radial = smoothstep_nodes(nt, div.outputs['Value'], 1.0, 0.25)
    noise = n.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 3.0
    noise.inputs['Detail'].default_value = 8.0
    noise.inputs['Roughness'].default_value = 0.6
    noise.noise_dimensions = '4D'
    noise.inputs['W'].default_value = seed * 1.7
    nt.links.new(tc.outputs['Object'], noise.inputs['Vector'])
    billow = smoothstep_nodes(nt, noise.outputs['Fac'], 0.42, 0.72)
    fade = smoothstep_nodes(nt, sep.outputs['Z'], 1.0, 0.55)
    m1 = n.new('ShaderNodeMath')
    m1.operation = 'MULTIPLY'
    nt.links.new(radial, m1.inputs[0])
    nt.links.new(billow, m1.inputs[1])
    m2 = n.new('ShaderNodeMath')
    m2.operation = 'MULTIPLY'
    nt.links.new(m1.outputs['Value'], m2.inputs[0])
    nt.links.new(fade, m2.inputs[1])
    dens = n.new('ShaderNodeMath')
    dens.operation = 'MULTIPLY'
    dens.inputs[1].default_value = density
    nt.links.new(m2.outputs['Value'], dens.inputs[0])
    vol = n.new('ShaderNodeVolumePrincipled')
    vol.inputs['Color'].default_value = (*colour, 1)
    vol.inputs['Anisotropy'].default_value = 0.3
    nt.links.new(dens.outputs['Value'], vol.inputs['Density'])
    if fire > 0:
        low = smoothstep_nodes(nt, sep.outputs['Z'], 0.16, 0.0)
        f1 = n.new('ShaderNodeMath')
        f1.operation = 'MULTIPLY'
        nt.links.new(low, f1.inputs[0])
        nt.links.new(m1.outputs['Value'], f1.inputs[1])
        f2 = n.new('ShaderNodeMath')
        f2.operation = 'MULTIPLY'
        f2.inputs[1].default_value = fire
        nt.links.new(f1.outputs['Value'], f2.inputs[0])
        nt.links.new(f2.outputs['Value'], vol.inputs['Blackbody Intensity'])
        vol.inputs['Temperature'].default_value = 1500.0
    nt.links.new(vol.outputs['Volume'], out.inputs['Volume'])
    me = box_mesh(name, (2, 2, 1), (0, 0, 0.5))
    me.materials.append(m)
    ob = link(bpy.data.objects.new(name, me), coll)
    ob.location = (x, y, z0)
    ob.scale = (radius, radius, height)
    ob.rotation_euler = (lean[0], lean[1], 0)
    ob.display_type = 'BOUNDS'
    return ob


def emissive_material(name, colour, strength):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    for nd in list(nt.nodes):
        if nd.type == 'BSDF_PRINCIPLED':
            nt.nodes.remove(nd)
    out = next(nd for nd in nt.nodes if nd.type == 'OUTPUT_MATERIAL')
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (*colour, 1)
    em.inputs['Strength'].default_value = strength
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    return m


def fire_blobs(name, x, y, r, n, strength=40.0, seed=0, coll=None, height=0.002):
    """Small flickering flame tongues (emissive) at a burning wreck; they light the scene in Cycles."""
    rng = random.Random(seed)
    z0 = ground_z(x, y)
    bm_ = bmesh.new()
    for i in range(n):
        a = rng.random() * 6.283
        rr = rng.random() * r
        h = height * rng.uniform(0.5, 1.3)
        m = Matrix.Translation((x + rr * math.cos(a), y + rr * math.sin(a), z0 + h * 0.5)) @ \
            Matrix.Diagonal((h * 0.22, h * 0.22, h * 0.5, 1))
        bmesh.ops.create_icosphere(bm_, subdivisions=2, radius=1.0, matrix=m)
    me = bpy.data.meshes.new(name)
    bm_.to_mesh(me)
    bm_.free()
    me.materials.append(emissive_material('Flame', (1.0, 0.42, 0.12), strength))
    ob = link(bpy.data.objects.new(name, me), coll)
    ob.visible_shadow = False
    return ob


def motes(name, center, size, n, radius=0.00012, seed=0, coll=None):
    """Dust motes hanging in the lamp light (tiny pale specks; depth of field turns the near ones to bokeh)."""
    rng = np.random.default_rng(seed)
    pts = (rng.random((n, 3)) - 0.5) * np.array(size) + np.array(center)
    bm_ = bmesh.new()
    for p in pts:
        rr = radius * rng.uniform(0.5, 1.6)
        bmesh.ops.create_icosphere(bm_, subdivisions=1, radius=rr, matrix=Matrix.Translation(tuple(p)))
    me = bpy.data.meshes.new(name)
    bm_.to_mesh(me)
    bm_.free()
    m = bpy.data.materials.get('Mote') or bpy.data.materials.new('Mote')
    b = principled(m.node_tree)
    b.inputs['Base Color'].default_value = (0.9, 0.85, 0.78, 1)
    b.inputs['Roughness'].default_value = 0.9
    b.inputs['Transmission Weight'].default_value = 0.3
    me.materials.append(m)
    ob = link(bpy.data.objects.new(name, me), coll)
    ob.visible_shadow = False
    return ob


def firework(name, center, radius, n, colour, strength=80.0, seed=0, trail=0.35, coll=None, thick=1.0, lights=True):
    """A burst: n sparks on a sphere, each a short streak pointing out from the centre (drooping). lights=False:
    seen by the camera only (hundreds of tiny emitters near the models are a noise source the denoiser smears)."""
    rng = random.Random(seed)
    bm_ = bmesh.new()
    c = Vector(center)
    for i in range(n):
        z = rng.uniform(-1, 1)
        a = rng.uniform(0, 6.283)
        d = Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z))
        rr = radius * rng.uniform(0.75, 1.0)
        p = c + d * rr + Vector((0, 0, -0.18 * radius * (rr / radius) ** 2))
        ln = radius * trail * rng.uniform(0.6, 1.0)
        q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        m = Matrix.Translation(p - d * ln * 0.5) @ q
        bmesh.ops.create_cone(bm_, cap_ends=True, segments=5, radius1=radius * 0.0015 * thick,
                              radius2=radius * 0.006 * thick,
                              depth=ln, matrix=m)
    me = bpy.data.meshes.new(name)
    bm_.to_mesh(me)
    bm_.free()
    me.materials.append(emissive_material('Spark_%s' % name, colour, strength))
    ob = link(bpy.data.objects.new(name, me), coll)
    ob.visible_shadow = False
    if not lights:
        ob.visible_diffuse = ob.visible_glossy = ob.visible_transmission = ob.visible_volume_scatter = False
    return ob


def beam(name, origin, direction, length, angle_deg, strength=0.4, colour=(1.0, 0.85, 0.6), coll=None):
    """A visible headlight beam: an emissive volume cone (cheap, controllable glow in the haze)."""
    m = bpy.data.materials.get('Beam_%s' % name) or bpy.data.materials.new('Beam_%s' % name)
    nt = m.node_tree
    for nd in list(nt.nodes):
        if nd.type == 'BSDF_PRINCIPLED':
            nt.nodes.remove(nd)
    out = next(nd for nd in nt.nodes if nd.type == 'OUTPUT_MATERIAL')
    vol = nt.nodes.new('ShaderNodeVolumePrincipled')
    vol.inputs['Density'].default_value = 0.0
    vol.inputs['Emission Color'].default_value = (*colour, 1)
    # fade along the beam
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs['Vector'])
    f = smoothstep_nodes(nt, sep.outputs['Z'], 0.0, 1.0)
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = strength
    nt.links.new(f, mul.inputs[0])
    nt.links.new(mul.outputs['Value'], vol.inputs['Emission Strength'])
    nt.links.new(vol.outputs['Volume'], out.inputs['Volume'])
    r = math.tan(math.radians(angle_deg)) * length
    bm_ = bmesh.new()
    bmesh.ops.create_cone(bm_, cap_ends=True, segments=16, radius1=r, radius2=r * 0.05, depth=length,
                          matrix=Matrix.Translation((0, 0, length / 2)))
    me = bpy.data.meshes.new(name)
    bm_.to_mesh(me)
    bm_.free()
    me.materials.append(m)
    ob = link(bpy.data.objects.new(name, me), coll)
    d = Vector(direction).normalized()
    ob.rotation_euler = (-d).to_track_quat('Z', 'Y').to_euler()
    ob.location = Vector(origin) + d * length
    ob.visible_shadow = False
    return ob


# =====================================================================================================
# Roads and paths
# =====================================================================================================
def basemap():
    return json.load(open(os.path.join(PUB, 'data', 'basemap.json')))


def polyline_xy(lonlats):
    return [ll(lo, la) for lo, la in lonlats]


def along(poly, start_xy, spacing, count, towards=None):
    """Points every `spacing` metres along a polyline (x, y list), starting at the vertex nearest start_xy and
    walking towards the end nearer `towards` (x, y). Returns [(x, y, heading_deg)]."""
    P = [Vector((x, y)) for x, y in poly]
    i0 = min(range(len(P)), key=lambda i: (P[i] - Vector(start_xy)).length)
    fwd = P[i0:]
    back = P[:i0 + 1][::-1]
    path = fwd
    if towards is not None:
        tv = Vector(towards)
        path = fwd if (fwd[-1] - tv).length < (back[-1] - tv).length else back
    out = []
    dist_left = 0.0
    for a, b_ in zip(path, path[1:]):
        seg = (b_ - a).length
        t = dist_left
        while t <= seg and len(out) < count:
            p = a + (b_ - a) * (t / seg)
            d = (b_ - a).normalized()
            out.append((p.x, p.y, math.degrees(math.atan2(d.x, d.y))))
            t += spacing
        dist_left = t - seg
        if len(out) >= count:
            break
    return out


# =====================================================================================================
# r01: Gemini textures, terrain seats, scatter, ribbons
# =====================================================================================================
TEXTURES = {'on': False}          # texture slots get their Gemini sets (else they render as their plain tint)
DETAIL = {'on': False}            # twdetail's detailed builders replace the diorama's
TERRAIN_DETAIL = {'on': False, 'k': 0.55, 'bump': 0.35}
DETAIL_PLUS = {}                  # model name -> detailed builder (twdetail fills these)
DETAIL_LANDMARKS = {}
LANDMARK_ROUTES = {
    # landmark: {slot: [builder tints whose 'stone' faces take that slot]}
    'citadel': {'tx_citadel': [blm.LIME, blm.LIME_LT, blm.LIME_DK, (0.66, 0.58, 0.42)]},
    'umayyad': {'tx_ablaq': [blm.LIME, blm.LIME_LT, blm.LIME_DK], 'tx_mosaic': [blm.GOLD],
                'tx_lead': [blm.LEAD]},
    'norias': {'tx_wood': [blm.WOOD, blm.WOOD_DK, (0.30, 0.19, 0.10), (0.28, 0.18, 0.09)],
               'tx_citadel': [blm.LIME, blm.LIME_LT, blm.LIME_DK, (0.88, 0.72, 0.50)], 'tx_water': [blm.WATER]},
    'clock': {'tx_basalt': [blm.PALE], 'tx_lead': [blm.LEAD], 'tx_citadel': [blm.LIME, blm.LIME_LT]},
    'saydnaya': {'tx_concrete': [blm.CONCRETE, blm.CONCRETE_DK, blm.WHITE, blm.RED, blm.RED_DK, blm.RED_ROOF]},
    'idlib': {'tx_citadel': [blm.ROSE, blm.ROSE_LT, blm.ROSE_DK]},
    'homs_square': {'tx_basalt': [blm.PALE], 'tx_citadel': [blm.LIME, blm.LIME_LT, blm.LIME_DK],
                    'tx_concrete': [blm.CONCRETE, blm.CONCRETE_DK, blm.WHITE]},
}
# slot: (gemini set, reference tint the builder's colour is divided by, mode, roughness x, bump strength)
TX_DEF = {
    'tx_ablaq': ('ablaq', blm.LIME_LT, 'albedo', 1.0, 0.5),
    'tx_mosaic': ('mosaic', blm.GOLD, 'albedo', 1.0, 0.35),
    'tx_citadel': ('citadel', blm.LIME, 'albedo', 1.0, 0.6),
    'tx_armour': ('armour', None, 'detail', 1.0, 0.45),
    'tx_wood': ('wood', blm.WOOD, 'albedo', 1.0, 0.6),
    'tx_concrete': ('concrete', blm.CONCRETE, 'albedo', 1.0, 0.45),
    'tx_lead': ('lead', blm.LEAD, 'albedo', 1.0, 0.5),
    'tx_asphalt': ('asphalt', (0.55, 0.55, 0.55), 'albedo', 1.0, 0.5),
    'tx_canvas': ('canvas', (0.55, 0.55, 0.55), 'albedo', 1.0, 0.5),
    'tx_basalt': ('basalt', blm.PALE, 'albedo', 1.0, 0.5),
}
_IMG_MEAN = {}
TX_SET_OVERRIDE = {}       # slot -> another Gemini set for this scene (b11: tx_ablaq -> ablaq_warm)


def glow_windows(me, strength, colour=(1.0, 0.72, 0.42)):
    """Give a mesh's 'light' slot (windows, lamps) its own emission strength: night windows that read through
    the depth of field. Materials axis only: no geometry changes."""
    i = 3                                   # model_materials order: paint, metal, glass, light, ...
    me.materials[i] = vcol_material('light_glow_%g' % strength, (1.0, 0.8, 0.55), rough=0.4, emit=colour,
                                    emit_strength=strength, dust=False)
    return me


def gemini_id(name):
    return 'local:gemini_ai_' + name


def gemini_tile(name):
    e = CTX.ledger.get(gemini_id(name))
    if e is None:
        raise KeyError('gemini set %s is not in the ledger (run setup_shots.sh)' % name)
    return float((e.get('realSizeM') or [0.002])[0])


def image_mean(path):
    if path not in _IMG_MEAN:
        img = load_image(path)
        a = np.empty(img.size[0] * img.size[1] * img.channels, np.float32)
        img.pixels.foreach_get(a)
        a = a.reshape(-1, img.channels)[::7, :3]
        _IMG_MEAN[path] = tuple(float(v) for v in a.mean(0))
    return _IMG_MEAN[path]


def _mix(nt, a, b, fac, data='RGBA', blend='MIX'):
    m = nt.nodes.new('ShaderNodeMix')
    m.data_type = data
    if data == 'RGBA':
        m.blend_type = blend
    if isinstance(fac, (int, float)):
        m.inputs['Factor'].default_value = fac
    else:
        nt.links.new(fac, m.inputs['Factor'])
    ia, ib = ('A', 'B')
    sa = [i for i in m.inputs if i.name == ia and i.enabled][0]
    sb = [i for i in m.inputs if i.name == ib and i.enabled][0]
    for sock, v in ((sa, a), (sb, b)):
        if isinstance(v, tuple):
            sock.default_value = v if data != 'FLOAT' else v[0]
        elif isinstance(v, (int, float)):
            sock.default_value = v
        else:
            nt.links.new(v, sock)
    return [o for o in m.outputs if o.name == 'Result' and o.enabled][0]


def _math(nt, op, a, b=None):
    m = nt.nodes.new('ShaderNodeMath')
    m.operation = op
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            m.inputs[i].default_value = v
        else:
            nt.links.new(v, m.inputs[i])
    return m.outputs[0]


def tex_sockets(nt, name, vec=None, tile=None, rand=True, blend=0.25, maps=('basecolor', 'roughness', 'height')):
    """One Gemini set sampled twice (two scales, rotated, offset) and blended by a mask noise, so the tile never
    repeats visibly; box-projected on object coordinates (metres). Returns {map: socket}."""
    n = nt.nodes
    tile = tile or gemini_tile(name)
    if vec is None:
        vec = n.new('ShaderNodeTexCoord').outputs['Object']
    if rand:
        oi = n.new('ShaderNodeObjectInfo')
        off = n.new('ShaderNodeVectorMath')
        off.operation = 'MULTIPLY'
        nt.links.new(oi.outputs['Random'], off.inputs[0])
        off.inputs[1].default_value = (tile * 17.3, tile * 11.1, tile * 7.7)
        add = n.new('ShaderNodeVectorMath')
        add.operation = 'ADD'
        nt.links.new(vec, add.inputs[0])
        nt.links.new(off.outputs[0], add.inputs[1])
        vec = add.outputs[0]
    mA = n.new('ShaderNodeMapping')
    mA.inputs['Scale'].default_value = (1 / tile,) * 3
    mB = n.new('ShaderNodeMapping')
    mB.inputs['Scale'].default_value = (1 / (tile * 1.17),) * 3
    mB.inputs['Rotation'].default_value = (0.0, 0.0, 0.61)
    mB.inputs['Location'].default_value = (0.31, 0.57, 0.17)
    nt.links.new(vec, mA.inputs['Vector'])
    nt.links.new(vec, mB.inputs['Vector'])
    nz = n.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 1.0 / (tile * 2.6)
    nz.inputs['Detail'].default_value = 1.5
    nt.links.new(vec, nz.inputs['Vector'])
    mask = smoothstep_nodes(nt, nz.outputs['Fac'], 0.44, 0.56)
    out = {}
    for mp in maps:
        path = ledger_path(CTX, gemini_id(name), mp)
        pair = []
        for mapping in (mA, mB):
            t = n.new('ShaderNodeTexImage')
            t.image = load_image(path, non_color=(mp != 'basecolor'))
            t.projection = 'BOX'
            t.projection_blend = blend
            t.interpolation = 'Linear'
            nt.links.new(mapping.outputs['Vector'], t.inputs['Vector'])
            pair.append(t.outputs['Color'])
        out[mp] = _mix(nt, pair[0], pair[1], mask, data='RGBA' if mp == 'basecolor' else 'FLOAT')
    out['tile'] = tile
    out['mean'] = image_mean(ledger_path(CTX, gemini_id(name), 'basecolor'))
    return out


def tx_material(slot, faction='neutral'):
    """A miniature material whose colour is the Gemini set x the builder's baked COLOR_0 (wear, AO, dust) divided by
    the slot's reference tint ('albedo'), or the faction enamel modulated by the set's luminance with a little of its
    colour ('detail': armour keeps the board's faction colours). Roughness and bump from the set."""
    name = 'tw_%s_%s' % (slot, faction) if slot == 'tx_armour' else 'tw_' + slot
    if slot in TX_SET_OVERRIDE:
        name += '_' + TX_SET_OVERRIDE[slot]
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    if slot == 'tx_water':
        return water_material()
    if slot == 'prop':
        return prop_material()
    if not TEXTURES['on'] or CTX is None:
        # untextured round: the slot renders like the builders' plain enamel / stone
        if slot == 'tx_armour':
            t = hex_lin(FACTION_TINT[faction])
            return vcol_material('paint_' + faction + '_tx', tuple(min(1.0, c * 1.35) for c in t), rough=0.6, coat=0.12)
        if slot in ('tx_canvas', 'tx_asphalt'):
            return vcol_material(slot + '_plain', (0.62, 0.58, 0.45) if slot == 'tx_canvas' else (0.3, 0.3, 0.3),
                                 rough=0.85)
        return vcol_material('stone', (1, 1, 1), rough=0.86)
    setname, ref, mode, rmul, bump_s = TX_DEF[slot]
    setname = TX_SET_OVERRIDE.get(slot, setname)
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    n = nt.nodes
    bsdf = principled(nt)
    vc = n.new('ShaderNodeVertexColor')
    vc.layer_name = 'Color'
    tx = tex_sockets(nt, setname)
    if mode == 'albedo':
        # an override set (TX_SET_OVERRIDE) is divided by its own mean: the builder's colour keeps its value and hue
        # and the set adds only its detail (b11's warm limestone matches r01's warm read)
        # (image_mean reads the 8-bit pixels as stored, sRGB-encoded: linearise to match the texture node's output)
        div = (tuple(((c + 0.055) / 1.055) ** 2.4 for c in tx['mean']) if slot in TX_SET_OVERRIDE else ref)
        shade = _mix(nt, vc.outputs['Color'], tuple(1.0 / max(c, 1e-3) for c in div) + (1.0,), 1.0, blend='MULTIPLY')
        col = _mix(nt, tx['basecolor'], shade, 1.0, blend='MULTIPLY')
    else:
        t = hex_lin(FACTION_TINT[faction])
        t = tuple(min(1.0, c * 1.35) for c in t)
        enamel = _mix(nt, vc.outputs['Color'], t + (1.0,), 1.0, blend='MULTIPLY')
        bw = n.new('ShaderNodeRGBToBW')
        nt.links.new(tx['basecolor'], bw.inputs['Color'])
        mean_l = sum(c * w for c, w in zip(tx['mean'], (0.2126, 0.7152, 0.0722)))
        ratio = _math(nt, 'MULTIPLY', _math(nt, 'DIVIDE', bw.outputs['Val'], mean_l), 0.6)
        ratio = _math(nt, 'ADD', ratio, 0.4)
        col = _mix(nt, enamel, ratio, 1.0, blend='MULTIPLY')
        vgrey = n.new('ShaderNodeRGBToBW')
        nt.links.new(vc.outputs['Color'], vgrey.inputs['Color'])
        own = _mix(nt, tx['basecolor'], _math(nt, 'MULTIPLY', vgrey.outputs['Val'], 1.6), 1.0, blend='MULTIPLY')
        col = _mix(nt, col, own, 0.18)
        bsdf.inputs['Coat Weight'].default_value = 0.1
        bsdf.inputs['Metallic'].default_value = 0.0
    rough = _math(nt, 'MULTIPLY', tx['roughness'], rmul)
    if PAINT['on'] and slot != 'tx_water':
        col, rough = paint_mix(nt, col, rough)
        bsdf.inputs['Coat Weight'].default_value *= PAINT['coat']
    col, rough, _ = dust_mix(nt, col, rough, top_only=True)
    nt.links.new(col, bsdf.inputs['Base Color'])
    nt.links.new(rough, bsdf.inputs['Roughness'])
    bp = n.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = bump_s
    bp.inputs['Distance'].default_value = tx['tile'] * 0.02
    nt.links.new(tx['height'], bp.inputs['Height'])
    nt.links.new(bp.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def tx_materials(faction='neutral'):
    return [tx_material(s, faction) for s in TX_SLOTS]


def water_material():
    m = bpy.data.materials.get('tw_tx_water')
    if m:
        return m
    m = bpy.data.materials.new('tw_tx_water')
    nt = m.node_tree
    bsdf = principled(nt)
    bsdf.inputs['Base Color'].default_value = (0.025, 0.055, 0.06, 1)
    bsdf.inputs['Roughness'].default_value = 0.07
    bsdf.inputs['Coat Weight'].default_value = 0.6
    bsdf.inputs['Coat Roughness'].default_value = 0.03
    # ripples: a noise as bump only (never colour)
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 900.0
    nz.inputs['Detail'].default_value = 3.0
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1.0, 2.5, 1.0)
    nt.links.new(geo.outputs['Position'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
    bp = nt.nodes.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.25
    bp.inputs['Distance'].default_value = 0.00003
    nt.links.new(nz.outputs['Fac'], bp.inputs['Height'])
    nt.links.new(bp.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def prop_material():
    """A spinning propeller seen as a faint dark disc."""
    m = bpy.data.materials.get('tw_prop')
    if m:
        return m
    m = bpy.data.materials.new('tw_prop')
    b = principled(m.node_tree)
    b.inputs['Base Color'].default_value = (0.02, 0.02, 0.02, 1)
    b.inputs['Roughness'].default_value = 0.5
    b.inputs['Alpha'].default_value = 0.22
    m.use_backface_culling = False
    return m


def terrain_detail(nt, col):
    """Micro-detail on the painted relief: the farmland set on the plains, the mountain set on slopes and heights,
    as a luminance-led modulation of the board's paint (control coats keep their colour). Returns (colour, height)."""
    n = nt.nodes
    tc = n.new('ShaderNodeTexCoord').outputs['Object']
    farm = tex_sockets(nt, 'farmland', vec=tc, rand=False)
    mount = tex_sockets(nt, 'mountain', vec=tc, rand=False)
    geo = n.new('ShaderNodeNewGeometry')
    sep = n.new('ShaderNodeSeparateXYZ')
    nt.links.new(geo.outputs['Normal'], sep.inputs['Vector'])
    steep = smoothstep_nodes(nt, sep.outputs['Z'], 0.995, 0.93)
    sp = n.new('ShaderNodeSeparateXYZ')
    nt.links.new(geo.outputs['Position'], sp.inputs['Vector'])
    high = smoothstep_nodes(nt, sp.outputs['Z'], 0.006, 0.016)
    w = _math(nt, 'MAXIMUM', steep, high)

    def ratio(tx):
        mean = tx['mean']
        cr = _mix(nt, tx['basecolor'], tuple(1.0 / max(c, 1e-3) for c in mean) + (1.0,), 1.0, blend='MULTIPLY')
        bw = n.new('ShaderNodeRGBToBW')
        nt.links.new(tx['basecolor'], bw.inputs['Color'])
        lr = _math(nt, 'DIVIDE', bw.outputs['Val'], sum(c * k for c, k in zip(mean, (0.2126, 0.7152, 0.0722))))
        return _mix(nt, lr, cr, 0.3)

    det = _mix(nt, ratio(farm), ratio(mount), w)
    det = _mix(nt, (1.0, 1.0, 1.0, 1.0), det, TERRAIN_DETAIL['k'])
    col = _mix(nt, col, det, 1.0, blend='MULTIPLY')
    hgt = _mix(nt, farm['height'], mount['height'], w, data='FLOAT')
    return col, hgt


# ---------- terrain seats: the relief levelled under each landmark (plus a blended margin) ----------
FOOT = {
    # landmark: (half width, half depth, centre offset y) in board units, in the builder's frame (+Y = front)
    'umayyad': (0.80, 0.52, 0.0), 'citadel': (0.88, 0.88, 0.12), 'norias': (0.72, 0.38, 0.06),
    'clock': (0.46, 0.46, 0.0), 'saydnaya': (0.76, 0.70, 0.0), 'idlib': (0.42, 0.42, 0.0),
    'homs_square': (2.0, 2.0, 0.0),
}


def flatten_rot(x, y, hw, hh, margin, heading_deg=0.0, level=None):
    """flatten() for a rectangle turned heading_deg (the place() convention); level None = median inside."""
    h = heights()
    rows, cols = h.shape
    xs = np.linspace(-BW / 2, BW / 2, cols)
    ys = np.linspace(BD / 2, -BD / 2, rows)
    R = math.hypot(hw, hh) + margin
    c0, c1 = np.searchsorted(xs, x - R), np.searchsorted(xs, x + R)
    r0, r1 = np.searchsorted(-ys, -(y + R)), np.searchsorted(-ys, -(y - R))
    X, Y = np.meshgrid(xs[c0:c1], ys[r0:r1])
    a = math.radians(heading_deg)
    # local frame: front (+Y) turned towards heading (clockwise from north)
    lx = (X - x) * math.cos(a) - (Y - y) * math.sin(a)
    ly = (X - x) * math.sin(a) + (Y - y) * math.cos(a)
    dx = np.maximum(np.abs(lx) - hw, 0)
    dy = np.maximum(np.abs(ly) - hh, 0)
    d = np.sqrt(dx * dx + dy * dy)
    t = np.clip(1 - d / margin, 0, 1)
    t = t * t * (3 - 2 * t)
    inside = (dx == 0) & (dy == 0)
    sub = h[r0:r1, c0:c1]
    lv = float(np.median(sub[inside])) if level is None else level
    h[r0:r1, c0:c1] = sub * (1 - t) + lv * t
    return lv


def seat(name, x, y, heading_deg, margin=0.005, scale=1.0, level=None):
    """Level the relief under landmark `name` placed at (x, y) turned heading_deg. Call before build_board."""
    hw, hh, oy = FOOT[name]
    a = math.radians(heading_deg)
    cx = x + oy * S * scale * math.sin(a)
    cy = y + oy * S * scale * math.cos(a)
    return flatten_rot(cx, cy, hw * S * scale + 0.0004, hh * S * scale + 0.0004, margin, heading_deg, level)


# ---------- scatter: scrub and rocks at miniature scale ----------
def _colour_attr(me, rgb_per_vert):
    attr = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    attr.data.foreach_set('color', np.asarray(rgb_per_vert, np.float32).ravel())
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = me.color_attributes.find('Color')


def scatter(name, region, n_rocks, n_scrub, seed, exclude=None, coll=None, rock_r=(0.00004, 0.00012),
            scrub_r=(0.00008, 0.0002), scrub_rgb=((0.10, 0.13, 0.05), (0.20, 0.21, 0.09)),
            rock_rgb=((0.42, 0.38, 0.33), (0.62, 0.57, 0.50)), dust=True):
    """Rocks (squashed, jittered icospheres) and scrub (clumps of small balls) on the relief in region
    (x0, x1, y0, y1) metres. One mesh each, coloured per instance in COLOR_0, so the vcol materials and the dust
    coat apply. exclude(x, y) -> True skips a spot."""
    rng = random.Random(seed)
    x0, x1, y0, y1 = region
    out = []
    for kind, count in (('rock', n_rocks), ('scrub', n_scrub)):
        if count <= 0:
            continue
        bm_ = bmesh.new()
        cols = []
        made = 0
        tries = 0
        while made < count and tries < count * 6:
            tries += 1
            x, y = rng.uniform(x0, x1), rng.uniform(y0, y1)
            if exclude and exclude(x, y):
                continue
            z = ground_z(x, y)
            if z <= 0.00001:          # the sea and lakes
                continue
            made += 1
            if kind == 'rock':
                r = rng.uniform(*rock_r) * (1 if rng.random() > 0.1 else 1.8)
                mtx = (Matrix.Translation((x, y, z + r * 0.15)) @ Matrix.Rotation(rng.uniform(0, 6.28), 4, 'Z') @
                       Matrix.Diagonal((r * rng.uniform(0.8, 1.4), r * rng.uniform(0.7, 1.1), r * rng.uniform(0.4, 0.8),
                                        1)))
                res = bmesh.ops.create_icosphere(bm_, subdivisions=1, radius=1.0, matrix=mtx)
                for v in res['verts']:
                    v.co += Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * r * 0.18
                c0, c1 = rock_rgb
                f = rng.random()
                c = tuple(a + (b - a) * f for a, b in zip(c0, c1))
                cols += [c + (1.0,)] * len(res['verts'])
            else:
                r = rng.uniform(*scrub_r)
                c0, c1 = scrub_rgb
                f = rng.random()
                c = tuple(a + (b - a) * f for a, b in zip(c0, c1))
                for k in range(rng.randint(3, 6)):
                    rr = r * rng.uniform(0.45, 0.75)
                    px = x + rng.uniform(-r, r) * 0.7
                    py = y + rng.uniform(-r, r) * 0.7
                    pz = z + rr * rng.uniform(0.4, 1.4)
                    res = bmesh.ops.create_icosphere(bm_, subdivisions=1, radius=rr,
                                                     matrix=Matrix.Translation((px, py, pz)))
                    shade = rng.uniform(0.8, 1.15)
                    cols += [tuple(min(1, ch * shade) for ch in c) + (1.0,)] * len(res['verts'])
        me = bpy.data.meshes.new(name + '_' + kind)
        bm_.to_mesh(me)
        bm_.free()
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
        _colour_attr(me, cols)
        if kind == 'rock':
            me.materials.append(vcol_material('rock', (1, 1, 1), rough=0.9, dust=dust))
        else:
            me.materials.append(vcol_material('scrub', (1, 1, 1), rough=0.8, sheen=0.3, dust=dust))
        ob = link(bpy.data.objects.new(name + '_' + kind, me), coll)
        out.append(ob)
    return out


def static_grass(name, region, n, seed, exclude=None, coll=None, h=(0.00012, 0.00034),
                 rgb=((0.07, 0.11, 0.03), (0.20, 0.22, 0.08), (0.24, 0.20, 0.10)), dust=False):
    """Model-railway static grass: tufts of thin tapering blades (one triangle each), leaning out from a root,
    coloured per tuft in COLOR_0 (greens with some straw), so a painted coat reads as flocked ground, not felt."""
    rng = random.Random(seed)
    x0, x1, y0, y1 = region
    bm_ = bmesh.new()
    cols = []
    made = tries = 0
    while made < n and tries < n * 6:
        tries += 1
        x, y = rng.uniform(x0, x1), rng.uniform(y0, y1)
        if exclude and exclude(x, y):
            continue
        z = ground_z(x, y)
        if z <= 0.00001:
            continue
        made += 1
        k = rng.random()
        c = rgb[0] if k < 0.45 else rgb[1] if k < 0.85 else rgb[2]
        c = tuple(min(1.0, ch * rng.uniform(0.75, 1.25)) for ch in c)
        th = rng.uniform(*h)
        for _ in range(rng.randint(5, 9)):
            a = rng.uniform(0, 6.283)
            lean = rng.uniform(0.15, 0.6)
            hh = th * rng.uniform(0.6, 1.1)
            w = hh * 0.09
            bx, by = x + rng.uniform(-1, 1) * th * 0.25, y + rng.uniform(-1, 1) * th * 0.25
            px, py = -math.sin(a) * w, math.cos(a) * w
            v0 = bm_.verts.new((bx - px, by - py, z - 0.00001))
            v1 = bm_.verts.new((bx + px, by + py, z - 0.00001))
            v2 = bm_.verts.new((bx + math.cos(a) * hh * lean, by + math.sin(a) * hh * lean, z + hh))
            bm_.faces.new((v0, v1, v2))
            cols += [c + (1.0,)] * 3
    me = bpy.data.meshes.new(name)
    bm_.to_mesh(me)
    bm_.free()
    _colour_attr(me, cols)
    me.materials.append(vcol_material('grass', (1, 1, 1), rough=0.85, sheen=0.4, dust=dust))
    ob = link(bpy.data.objects.new(name, me), coll)
    ob.visible_shadow = True
    return ob


# ---------- ribbons: a road draped on the relief ----------
def ribbon(name, poly, width, slot='tx_asphalt', lift=0.00003, step=0.0004, clip=None, coll=None, grey=0.55):
    """A strip `width` metres wide along a polyline (x, y) draped on the relief, resampled every `step` metres;
    clip(x, y) -> False drops points (keep it near the camera). Material: the texture slot (COLOR_0 = grey)."""
    P = [Vector(p) for p in poly]
    pts = []
    for a, b_ in zip(P, P[1:]):
        seg = (b_ - a).length
        k = max(1, int(seg / step))
        for i in range(k):
            pts.append(a + (b_ - a) * (i / k))
    pts.append(P[-1])
    runs, cur = [], []
    for p in pts:
        if clip is None or clip(p.x, p.y):
            cur.append(p)
        elif cur:
            runs.append(cur)
            cur = []
    if cur:
        runs.append(cur)
    bm_ = bmesh.new()
    for run in runs:
        if len(run) < 2:
            continue
        prev = None
        for i, p in enumerate(run):
            d = (run[min(i + 1, len(run) - 1)] - run[max(i - 1, 0)]).normalized()
            nrm = Vector((-d.y, d.x))
            l, r = p + nrm * width / 2, p - nrm * width / 2
            vl = bm_.verts.new((l.x, l.y, ground_z(l.x, l.y) + lift))
            vr = bm_.verts.new((r.x, r.y, ground_z(r.x, r.y) + lift))
            if prev:
                bm_.faces.new((prev[0], prev[1], vr, vl))
            prev = (vl, vr)
    me = bpy.data.meshes.new(name)
    bm_.to_mesh(me)
    bm_.free()
    _colour_attr(me, [(grey, grey, grey, 1.0)] * len(me.vertices))
    me.materials.append(tx_material(slot))
    return link(bpy.data.objects.new(name, me), coll)


# --- clay view: volume-only objects (haze boxes, smoke, fire) would turn into opaque grey boxes under the
# skill's clay override (view_layer.material_override) and black the frame out. Hide them for the clay
# render only; the beauty render never has an override, so it is untouched.
_CLAY_HIDDEN = []


def _volume_only(ob):
    mats = [s.material for s in getattr(ob, 'material_slots', []) if s.material]
    if not mats:
        return False
    for m in mats:
        if not m.use_nodes:
            return False
        out = next((nd for nd in m.node_tree.nodes if nd.type == 'OUTPUT_MATERIAL'), None)
        if out is None or out.inputs['Surface'].is_linked or not out.inputs['Volume'].is_linked:
            return False
    return True


def _clay_pre(scene, *_):
    if any(vl.material_override for vl in scene.view_layers):
        for ob in scene.objects:
            if not ob.hide_render and _volume_only(ob):
                ob.hide_render = True
                _CLAY_HIDDEN.append(ob.name)


def _clay_post(scene, *_):
    while _CLAY_HIDDEN:
        ob = bpy.data.objects.get(_CLAY_HIDDEN.pop())
        if ob:
            ob.hide_render = False


for _h, _f in ((bpy.app.handlers.render_pre, _clay_pre), (bpy.app.handlers.render_post, _clay_post),
               (bpy.app.handlers.render_cancel, _clay_post)):
    if all(getattr(x, '__name__', '') != _f.__name__ for x in _h):
        _h.append(_f)


# =====================================================================================================
# The operations room behind the table (2026-12-04, owner: "a room behind the board, no black void").
# room.glb and its baked COMBINED-diffuse atlases come from the diorama's build_room.py (see
# build/room/PROVENANCE.md): floor, walls, map board, cabinets, radio rack, desk lamp, sandbagged slit.
# The atlases are final radiance, so the room is drawn as emission only (no lamp of ours needs to reach
# it), tinted warm and kept dim; it casts no shadow and lights nothing, so the board's light is unchanged.
# =====================================================================================================
ROOM_TABLE_TOP = 75.0 / 80.0                # the room was authored with its table top this high (m)
BRASS = (0.693, 0.456, 0.102)               # #D9B45A in linear


def _room_material(name, image, glow, tint):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.interpolation = 'Linear'
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1.0
    nt.links.new(tex.outputs['Color'], mul.inputs['A'])
    mul.inputs['B'].default_value = (*tint, 1.0)
    nt.links.new(mul.outputs['Result'], em.inputs['Color'])
    em.inputs['Strength'].default_value = glow
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    return m


def room(ctx, glow=0.09, tint=(1.0, 0.82, 0.62), turn_deg=0.0):
    """Import the operations room around the table: floor at the right height under our table top
    (z = -0.012), the room turned turn_deg about Z so a camera's background shows its best wall."""
    path = os.path.join(BUILD, 'room', 'room.glb')
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    imgs = {k: load_image(ledger_path(ctx, 'local:room_%s' % k, 'basecolor')) for k in ('shell', 'props')}
    mats = {k: _room_material('RoomGlow_' + k, imgs[k], glow, tint) for k in imgs}
    dark = bpy.data.materials.new('RoomHands')
    principled(dark.node_tree).inputs['Base Color'].default_value = (0.01, 0.01, 0.01, 1)
    coll = collection('Room')
    floor_z = -0.012 - ROOM_TABLE_TOP
    root = bpy.data.objects.new('RoomRoot', None)
    link(root, coll)
    root.location = (0, 0, floor_z)
    root.rotation_euler = (0, 0, math.radians(turn_deg))
    for o in new:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        coll.objects.link(o)
        if o.parent is None:
            o.parent = root
        if o.type == 'MESH':
            key = 'shell' if o.name.startswith('shell') else 'props' if o.name.startswith('props') else None
            o.data.materials.clear()
            o.data.materials.append(mats[key] if key else dark)
            o.visible_shadow = False
            o.visible_diffuse = False
            o.visible_volume_scatter = False
    return root


def brass_trim(height=0.0016, width=0.0028):
    """A brass bead along the top outer edge of the table frame (the one accent: the record)."""
    fw, fh = 0.045, 0.006
    m = bpy.data.materials.new('Brass')
    b = principled(m.node_tree)
    b.inputs['Base Color'].default_value = (*BRASS, 1)
    b.inputs['Metallic'].default_value = 1.0
    b.inputs['Roughness'].default_value = 0.32
    ox, oy = BW / 2 + fw - width / 2, BD / 2 + fw - width / 2
    parts = [((2 * ox + width, width), (0, oy)), ((2 * ox + width, width), (0, -oy)),
             ((width, 2 * oy - width), (ox, 0)), ((width, 2 * oy - width), (-ox, 0)),
             # an inner bead where the frame meets the relief
             ((BW + 0.004, 0.0016), (0, BD / 2 + 0.002)), ((BW + 0.004, 0.0016), (0, -BD / 2 - 0.002)),
             ((0.0016, BD), (BW / 2 + 0.002, 0)), ((0.0016, BD), (-BW / 2 - 0.002, 0))]
    bm_ = bmesh.new()
    for (sx, sy), (px, py) in parts:
        r = bmesh.ops.create_cube(bm_, size=1.0)
        bmesh.ops.scale(bm_, vec=(sx, sy, height), verts=r['verts'])
        bmesh.ops.translate(bm_, vec=(px, py, fh + 0.001 + height / 2), verts=r["verts"])
    me = bpy.data.meshes.new('BrassTrim')
    bm_.to_mesh(me)
    bm_.free()
    me.materials.append(m)
    ob = link(bpy.data.objects.new('BrassTrim', me))
    mod = ob.modifiers.new('bevel', 'BEVEL')
    mod.width = 0.0005
    mod.segments = 2
    return ob
