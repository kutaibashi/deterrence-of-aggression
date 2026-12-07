"""COVER (owner 2026-12-07: "a professional and epic cover image for social media, like a war game cover"):
the march on Aleppo from miniature height. The B4 set (the column of technicals and motorcycles on the M5 under
headlights, the Citadel with the flag going up, d3s7), seen low beside the column behind the lead pickup, which
carries the flag; the burning regime tank moved into frame on the near side ahead, its smoke leaning away from the
Citadel. A still (no camera move, no animation). Geometry only; look, world, lights and camera are spec.json's.

Inherited from B4:

r01 geometry: the citadel rebuilt (twdetail.build_citadel2: steep glacis, bridge on open arches, gate block
and towers, crenellated ring wall), the relief levelled under it, the M5 as an asphalt ribbon near the lens, the
pickups' covers and stowage, scrub along the road. r02 materials: TEXTURED."""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'lib'))
import twlib as tw  # noqa: E402
import twdetail as td  # noqa: E402
import build_models as bmod  # noqa: E402
import bmesh  # noqa: E402
import random  # noqa: E402
import numpy as np  # noqa: E402

TEXTURED = True
FLAME_GRAD = True   # cover r07 materials
FLAME_VOLUME = True  # cover r13 materials: the tongues are filled with glowing gas, no surface

ALEPPO = (37.13, 36.2)
ROAD_SW = (36.98, 36.05)


def soften_relief(passes=16):
    """cover r06 geometry: the far ranges read as faceted spikes at this lens; a few 3x3 box passes round the
    peaks off (the heightmap is shared and cached, so this runs once, before the board and any seat)."""
    h = tw.heights()
    for _ in range(passes):
        p = np.pad(h, 1, mode='edge')
        h[:] = sum(p[1 + dy:p.shape[0] - 1 + dy, 1 + dx:p.shape[1] - 1 + dx]
                   for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9.0


def flame_tongues(name, x, y, r, n, height, strength, seed, coll, z_lift=0.0):
    """cover r06 geometry: flames as thin bent tongues of different heights in a clump (not a row of eggs),
    each a 6-sided cone whose rings sway sideways as they rise."""
    rng = random.Random(seed)
    z0 = tw.ground_z(x, y) + z_lift
    ox, oy, oz = x, y, z0                    # cover r13: the object's origin sits at the clump's base
    x, y, z0 = 0.0, 0.0, 0.0
    bm_ = bmesh.new()
    for i in range(n):
        a = rng.random() * 6.283
        rr = r * rng.random() ** 0.6
        cx, cy = x + rr * math.cos(a), y + rr * math.sin(a)
        h = height * rng.uniform(0.35, 1.0) * (1.25 - rr / r * 0.6)
        w = h * rng.uniform(0.16, 0.26)
        sway = (rng.uniform(-1, 1), rng.uniform(-1, 1))
        rings, seg = 7, 6
        vs = []
        for k in range(rings):
            t = k / (rings - 1)
            rad = w * (1 - t) ** 0.9 * (0.75 + 0.5 * math.sin(math.pi * min(t * 1.6, 1.0)))
            off = (sway[0] * h * 0.35 * t * t, sway[1] * h * 0.35 * t * t)
            ring = [bm_.verts.new((cx + off[0] + rad * math.cos(2 * math.pi * j / seg + i),
                                   cy + off[1] + rad * math.sin(2 * math.pi * j / seg + i), z0 + h * t))
                    for j in range(seg)]
            vs.append(ring)
        for k in range(rings - 1):
            for j in range(seg):
                bm_.faces.new((vs[k][j], vs[k][(j + 1) % seg], vs[k + 1][(j + 1) % seg], vs[k + 1][j]))
        bm_.faces.new(list(reversed(vs[0])))
    me = bpy.data.meshes.new(name)
    bm_.to_mesh(me)
    bm_.free()
    for p in me.polygons:
        p.use_smooth = True
    # cover r07 materials: each vertex's height fraction up its tongue, for the flame's colour ramp
    zs = [v.co.z for v in me.vertices]
    tongue_h = {}
    per = 7 * 6
    for i in range(0, len(zs), per):
        lo, hi = zs[i], zs[i + per - 1]
        for j in range(i, i + per):
            tongue_h[j] = (zs[j] - lo) / max(hi - lo, 1e-9)
    at = me.attributes.new('t', 'FLOAT', 'POINT')
    at.data.foreach_set('value', [tongue_h[j] for j in range(len(zs))])
    if FLAME_VOLUME:
        me.materials.append(flame_volume(name + 'Vol', height, seed))
    else:
        me.materials.append(flame_material() if FLAME_GRAD else tw.emissive_material('Flame', (1.0, 0.42, 0.12),
                                                                                      strength))
    ob = tw.link(bpy.data.objects.new(name, me), coll)
    ob.location = (ox, oy, oz)
    ob.visible_shadow = False
    return ob


def room_quiet(cap=0.05, jitter=0.006, glow_mul=3.0):
    """cover r07 materials: the room's baked texture carries bright streaks (read as light shafts with no
    source), a pale board of dash rows (reads as text) and a round emblem. Each channel is capped at `cap` and
    the lookup jittered by noise (a soft blur), so every pale area settles to one dim warm plaster and the dash
    rows and the emblem lose their contrast; the dark gaps (furniture, doorways) keep the room's shape."""
    for m in bpy.data.materials:
        if not m.name.startswith('RoomGlow_'):
            continue
        nt = m.node_tree
        tex = next(nd for nd in nt.nodes if nd.type == 'TEX_IMAGE')
        em = next(nd for nd in nt.nodes if nd.type == 'EMISSION')
        uv = nt.nodes.new('ShaderNodeTexCoord')
        noise = nt.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 400.0
        nt.links.new(uv.outputs['UV'], noise.inputs['Vector'])
        sub = nt.nodes.new('ShaderNodeVectorMath')
        sub.operation = 'SUBTRACT'
        nt.links.new(noise.outputs['Color'], sub.inputs[0])
        sub.inputs[1].default_value = (0.5, 0.5, 0.5)
        sc = nt.nodes.new('ShaderNodeVectorMath')
        sc.operation = 'SCALE'
        nt.links.new(sub.outputs['Vector'], sc.inputs[0])
        sc.inputs['Scale'].default_value = jitter
        add = nt.nodes.new('ShaderNodeVectorMath')
        nt.links.new(uv.outputs['UV'], add.inputs[0])
        nt.links.new(sc.outputs['Vector'], add.inputs[1])
        nt.links.new(add.outputs['Vector'], tex.inputs['Vector'])
        mn = nt.nodes.new('ShaderNodeVectorMath')
        mn.operation = 'MINIMUM'
        mn.inputs[1].default_value = (cap, cap * 0.92, cap * 0.8)
        mul = next(nd for nd in nt.nodes if nd.type == 'MIX')
        nt.links.new(tex.outputs['Color'], mn.inputs[0])
        nt.links.new(mn.outputs['Vector'], mul.inputs['A'])
        em.inputs['Strength'].default_value *= glow_mul


def flame_material(name='FlameGrad', base=9.0, tip=1.5):
    """cover r07 materials: a flame that is hot white-yellow at its root, orange through the body and a dull red
    at the tip, its edges and tips going transparent (the tongues carry their height fraction as 't')."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    for nd in list(nt.nodes):
        nt.nodes.remove(nd)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    attr = nt.nodes.new('ShaderNodeAttribute')
    attr.attribute_name = 't'
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    el = ramp.color_ramp.elements
    el[0].position, el[0].color = 0.0, (1.0, 0.82, 0.45, 1)
    el[1].position, el[1].color = 1.0, (0.45, 0.05, 0.01, 1)
    mid = el.new(0.35)
    mid.color = (1.0, 0.38, 0.06, 1)
    nt.links.new(attr.outputs['Fac'], ramp.inputs['Fac'])
    strength = nt.nodes.new('ShaderNodeMapRange')
    strength.inputs['To Min'].default_value = base
    strength.inputs['To Max'].default_value = tip
    nt.links.new(attr.outputs['Fac'], strength.inputs['Value'])
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(ramp.outputs['Color'], em.inputs['Color'])
    nt.links.new(strength.outputs['Result'], em.inputs['Strength'])
    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.45
    tipfade = nt.nodes.new('ShaderNodeMapRange')
    tipfade.inputs['From Min'].default_value = 0.55
    tipfade.inputs['From Max'].default_value = 1.0
    nt.links.new(attr.outputs['Fac'], tipfade.inputs['Value'])
    edge = nt.nodes.new('ShaderNodeMath')
    edge.operation = 'MAXIMUM'
    nt.links.new(lw.outputs['Facing'], edge.inputs[0])
    nt.links.new(tipfade.outputs['Result'], edge.inputs[1])
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(edge.outputs['Value'], mix.inputs['Fac'])
    nt.links.new(em.outputs['Emission'], mix.inputs[1])
    nt.links.new(tr.outputs['BSDF'], mix.inputs[2])
    nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])
    return m


def matte_paint(rough=0.85):
    """cover r07 materials: the faction enamel was satin (coat 0.12, roughness 0.6): flat matte, no coat."""
    for m in bpy.data.materials:
        if not m.name.startswith('paint_') or not m.node_tree:
            continue
        for nd in m.node_tree.nodes:
            if nd.type == 'BSDF_PRINCIPLED':
                if not nd.inputs['Roughness'].is_linked:
                    nd.inputs['Roughness'].default_value = rough
                nd.inputs['Coat Weight'].default_value = 0.0


def smoke_material(name, density, fire, seed, colour=(0.13, 0.125, 0.12), aspect=7.7):
    """cover r08 materials: the smoke columns read as amber light shafts: even, straight-edged cylinders of a
    fairly bright smoke, lit from inside by the flames. This smoke is dark (absorbing, low albedo), its outline
    broken by domain-warped billows, its edges soft, narrow at the root and spreading as it rises, and it glows
    only low down, over the fire."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    for nd in list(nt.nodes):
        nt.nodes.remove(nd)
    L = nt.links.new
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    # cover r13 materials: the box is r wide and H tall, so its object space squeezes height ~8x: the noise
    # turned to vertical streaks. Stretch z by H / r for noise lookups so the billows come out round.
    iso = nt.nodes.new('ShaderNodeVectorMath')
    iso.operation = 'MULTIPLY'
    iso.inputs[1].default_value = (1.0, 1.0, aspect)
    L(tc.outputs['Object'], iso.inputs[0])
    warp = nt.nodes.new('ShaderNodeTexNoise')
    warp.noise_dimensions = '4D'
    warp.inputs['W'].default_value = seed * 3.1 + 0.5
    warp.inputs['Scale'].default_value = 0.9
    warp.inputs['Detail'].default_value = 3.0
    L(iso.outputs['Vector'], warp.inputs['Vector'])
    wsub = nt.nodes.new('ShaderNodeVectorMath')
    wsub.operation = 'SUBTRACT'
    L(warp.outputs['Color'], wsub.inputs[0])
    wsub.inputs[1].default_value = (0.5, 0.5, 0.5)
    wsc = nt.nodes.new('ShaderNodeVectorMath')
    wsc.operation = 'SCALE'
    wsc.inputs['Scale'].default_value = 0.7
    L(wsub.outputs['Vector'], wsc.inputs[0])
    p = nt.nodes.new('ShaderNodeVectorMath')
    L(tc.outputs['Object'], p.inputs[0])
    L(wsc.outputs['Vector'], p.inputs[1])
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    L(p.outputs['Vector'], sep.inputs['Vector'])
    sep0 = nt.nodes.new('ShaderNodeSeparateXYZ')
    L(tc.outputs['Object'], sep0.inputs['Vector'])
    cmb = nt.nodes.new('ShaderNodeCombineXYZ')
    L(sep.outputs['X'], cmb.inputs['X'])
    L(sep.outputs['Y'], cmb.inputs['Y'])
    ln = nt.nodes.new('ShaderNodeVectorMath')
    ln.operation = 'LENGTH'
    L(cmb.outputs['Vector'], ln.inputs[0])
    widen = nt.nodes.new('ShaderNodeMapRange')
    widen.inputs['To Min'].default_value = 0.18
    widen.inputs['To Max'].default_value = 0.95
    L(sep0.outputs['Z'], widen.inputs['Value'])
    div = nt.nodes.new('ShaderNodeMath')
    div.operation = 'DIVIDE'
    L(ln.outputs['Value'], div.inputs[0])
    L(widen.outputs['Result'], div.inputs[1])
    radial = tw.smoothstep_nodes(nt, div.outputs['Value'], 1.0, 0.1)
    bil = nt.nodes.new('ShaderNodeTexNoise')
    bil.noise_dimensions = '4D'
    bil.inputs['W'].default_value = seed * 1.7
    bil.inputs['Scale'].default_value = 1.6
    bil.inputs['Detail'].default_value = 6.0
    bil.inputs['Roughness'].default_value = 0.55
    pi = nt.nodes.new('ShaderNodeVectorMath')
    pi.operation = 'MULTIPLY'
    pi.inputs[1].default_value = (1.0, 1.0, aspect)
    L(p.outputs['Vector'], pi.inputs[0])
    L(pi.outputs['Vector'], bil.inputs['Vector'])
    billow = tw.smoothstep_nodes(nt, bil.outputs['Fac'], 0.45, 0.68)
    fade = tw.smoothstep_nodes(nt, sep0.outputs['Z'], 1.0, 0.45)
    m1 = nt.nodes.new('ShaderNodeMath')
    m1.operation = 'MULTIPLY'
    L(radial, m1.inputs[0])
    L(billow, m1.inputs[1])
    m2 = nt.nodes.new('ShaderNodeMath')
    m2.operation = 'MULTIPLY'
    L(m1.outputs['Value'], m2.inputs[0])
    L(fade, m2.inputs[1])
    dens = nt.nodes.new('ShaderNodeMath')
    dens.operation = 'MULTIPLY'
    dens.inputs[1].default_value = density
    L(m2.outputs['Value'], dens.inputs[0])
    vol = nt.nodes.new('ShaderNodeVolumePrincipled')
    vol.inputs['Color'].default_value = (*colour, 1)
    vol.inputs['Absorption Color'].default_value = (0.02, 0.018, 0.016, 1)
    vol.inputs['Anisotropy'].default_value = 0.55   # cover r10 materials: forward scatter catches the dawn backlight
    L(dens.outputs['Value'], vol.inputs['Density'])
    low = tw.smoothstep_nodes(nt, sep0.outputs['Z'], 0.1, 0.0)
    f1 = nt.nodes.new('ShaderNodeMath')
    f1.operation = 'MULTIPLY'
    L(low, f1.inputs[0])
    L(m1.outputs['Value'], f1.inputs[1])
    f2 = nt.nodes.new('ShaderNodeMath')
    f2.operation = 'MULTIPLY'
    f2.inputs[1].default_value = fire
    L(f1.outputs['Value'], f2.inputs[0])
    L(f2.outputs['Value'], vol.inputs['Blackbody Intensity'])
    vol.inputs['Temperature'].default_value = 1400.0
    L(vol.outputs['Volume'], out.inputs['Volume'])
    return m


def dark_smoke():
    """cover r08 materials: give every smoke column the dark billowing smoke above (same density and seed)."""
    for ob, density, fire, seed, aspect in [('Smoke', 900.0, 20.0, 2, 0.05 / 0.0065),
                                            ('FarSmoke_0', 600.0, 15.0, 7, 0.04 / 0.005),
                                            ('FarSmoke_1', 600.0, 15.0, 8, 0.04 / 0.005)]:
        me = bpy.data.objects[ob].data
        me.materials[0] = smoke_material(ob + 'Dark', density, fire, seed, aspect=aspect)


def soften_minis(width=0.00003):
    """cover r12 geometry: knife-sharp box edges on the vehicles and figures get a small two-segment bevel,
    like cast and filed resin."""
    for ob in bpy.data.objects:
        if ob.type == 'MESH' and (ob.name == 'Lead' or ob.name.startswith('Col_') or ob.name == 'Wreck'):
            mod = ob.modifiers.new('soft', 'BEVEL')
            mod.width = width
            mod.segments = 2
            mod.limit_method = 'ANGLE'
            mod.harden_normals = False


def hanging_lamp(loc=(-0.095, 0.6, 0.128), r=0.024):
    """cover r12 geometry: the room's one lamp, seen: a dark enamel shade on a cord over the far end of the table,
    its bulb glowing under it (out of focus at the top of the frame)."""
    x, y, z = loc
    bm_ = bmesh.new()
    bmesh.ops.create_cone(bm_, cap_ends=False, segments=32, radius1=r, radius2=r * 0.28, depth=r * 0.75,
                          matrix=Matrix.Translation((x, y, z + r * 0.375)))
    bmesh.ops.create_cone(bm_, cap_ends=True, segments=12, radius1=r * 0.02, radius2=r * 0.02, depth=0.5,
                          matrix=Matrix.Translation((x, y, z + r * 0.75 + 0.25)))
    me = bpy.data.meshes.new('LampShade')
    bm_.to_mesh(me)
    bm_.free()
    for p in me.polygons:
        p.use_smooth = True
    m = bpy.data.materials.new('LampEnamel')
    b = tw.principled(m.node_tree)
    b.inputs['Base Color'].default_value = (0.03, 0.035, 0.03, 1)
    b.inputs['Roughness'].default_value = 0.35
    me.materials.append(m)
    shade = tw.link(bpy.data.objects.new('LampShade', me))
    sh = shade.modifiers.new('thick', 'SOLIDIFY')
    sh.thickness = r * 0.03
    bm2 = bmesh.new()
    bmesh.ops.create_uvsphere(bm2, u_segments=16, v_segments=10, radius=r * 0.22,
                              matrix=Matrix.Translation((x, y, z + r * 0.3)))
    me2 = bpy.data.meshes.new('LampBulb')
    bm2.to_mesh(me2)
    bm2.free()
    me2.materials.append(tw.emissive_material('LampBulbGlow', (1.0, 0.78, 0.5), 6.0))
    bulb = tw.link(bpy.data.objects.new('LampBulb', me2))
    bulb.visible_shadow = False
    return shade, bulb


def flame_volume(name, height, seed, base=14000.0, tip=1500.0):
    """cover r13 materials: the r12 tongues read as solid glowing cones with hard outlines. Here they carry no
    surface at all: their insides emit as a gas (strength per metre of path, so the thin edges fade by
    themselves), hot white-yellow low down, orange, then dull red at the top, broken up by moving noise."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    for nd in list(nt.nodes):
        nt.nodes.remove(nd)
    L = nt.links.new
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    L(tc.outputs['Object'], sep.inputs['Vector'])
    hf = nt.nodes.new('ShaderNodeMath')
    hf.operation = 'DIVIDE'
    hf.use_clamp = True
    L(sep.outputs['Z'], hf.inputs[0])
    hf.inputs[1].default_value = height * 1.1
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    el = ramp.color_ramp.elements
    el[0].position, el[0].color = 0.0, (1.0, 0.8, 0.45, 1)
    el[1].position, el[1].color = 1.0, (0.4, 0.04, 0.01, 1)
    mid = el.new(0.3)
    mid.color = (1.0, 0.36, 0.05, 1)
    L(hf.outputs['Value'], ramp.inputs['Fac'])
    st = nt.nodes.new('ShaderNodeMapRange')
    st.inputs['To Min'].default_value = base
    st.inputs['To Max'].default_value = tip
    L(hf.outputs['Value'], st.inputs['Value'])
    sc = nt.nodes.new('ShaderNodeVectorMath')
    sc.operation = 'SCALE'
    sc.inputs['Scale'].default_value = 1.0 / height
    L(tc.outputs['Object'], sc.inputs[0])
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.noise_dimensions = '4D'
    nz.inputs['W'].default_value = seed * 2.3
    nz.inputs['Scale'].default_value = 3.0
    nz.inputs['Detail'].default_value = 4.0
    L(sc.outputs['Vector'], nz.inputs['Vector'])
    flick = tw.smoothstep_nodes(nt, nz.outputs['Fac'], 0.3, 0.7)
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    L(st.outputs['Result'], mul.inputs[0])
    L(flick, mul.inputs[1])
    vol = nt.nodes.new('ShaderNodeVolumePrincipled')
    vol.inputs['Density'].default_value = 0.0
    L(ramp.outputs['Color'], vol.inputs['Emission Color'])
    L(mul.outputs['Value'], vol.inputs['Emission Strength'])
    L(vol.outputs['Volume'], out.inputs['Volume'])
    return m


def grass_patches(scale=55.0, lo=0.82, hi=1.12):
    """cover r13 materials: the green coat was one even olive: a large, soft patchwork of lighter, drier and
    darker, lusher ground (value and a little hue), multiplied into the board's colour."""
    m = bpy.data.materials['Board']
    nt = m.node_tree
    bsdf = next(nd for nd in nt.nodes if nd.type == 'BSDF_PRINCIPLED')
    src = bsdf.inputs['Base Color'].links[0].from_socket
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = scale
    nz.inputs['Detail'].default_value = 5.0
    nz.inputs['Roughness'].default_value = 0.6
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    el = ramp.color_ramp.elements
    el[0].position, el[0].color = 0.3, (lo, lo * 0.97, lo * 0.9, 1)
    el[1].position, el[1].color = 0.7, (hi, hi * 1.02, hi * 0.92, 1)
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    nt.links.new(src, mix.inputs['A'])
    nt.links.new(ramp.outputs['Color'], mix.inputs['B'])
    nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])


COLUMN = ['motorcycle', 'technical', 'motorcycle', 'technical', 'rocket-pickup', 'motorcycle', 'technical',
          'motorcycle', 'technical', 'technical', 'motorcycle', 'technical']


def build(spec, ctx):
    td.enable(detail=True, textures=TEXTURED, terrain=TEXTURED)
    # cover r06 geometry: a flared glacis with no town disc, shemagh head wraps on the riders, softer far ranges
    td.CITADEL_FOOT['on'] = True
    bmod.HEADWRAP['on'] = True
    soften_relief()
    # r06 materials (owner: no flat satin plastic): the painted-miniature finish (wash, edge wear, matte)
    tw.PAINT['on'] = True
    # cover r07 materials (r05 critics: satin plastic, no wear or wash; a dimpled ground): heavier wash and edge
    # wear, more value variation, no clear coat; the terrain set's modulation and bump cut back
    tw.PAINT.update(wash=0.85, edge=0.75, var=0.12, coat=0.0)
    tw.TERRAIN_DETAIL.update(k=0.35, bump=0.1)
    tw.DUST.update(amount=0.0, cut=None)
    ax, ay = tw.ll(*ALEPPO)
    tw.seat('citadel', ax, ay, 200, margin=0.012)   # cover r12 geometry: a wider blend (was 0.006)
    frame = ctx.material('Walnut')
    tw.build_board(ctx, 'local:wash_d3s7', stride=1, frame_mat=frame, table_mat=frame)
    # r05 geometry (owner: a room behind the board, no black void): the operations room, dim, and a brass bead
    # cover r03 materials: the room's glow comes from spec.materials.RoomGlow (dimmer than the trailer's 0.09)
    tw.room(ctx, glow=float(spec['materials'].get('RoomGlow', {}).get('emissionStrength', 0.09)))
    tw.brass_trim()
    room_quiet()
    hanging_lamp()
    minis = tw.collection('Minis')
    ax, ay = tw.ll(*ALEPPO)
    tw.place(tw.landmark_mesh('citadel', light=0.03), 'Citadel', ax, ay, 200, coll=minis)
    gz = tw.ground_z(ax, ay)
    # cover r12 geometry (owner: the flag on the Citadel higher): pole 6.2 -> 9.5 mm, the flag near its top
    tw.flagpole(ctx, 'CitadelFlag', ax + 0.0005, ay - 0.002, 0.0095, 0.0036, phase=0.2, heading=150,
                raise_frac=0.93, coll=minis, z=gz + 0.41 * tw.S)
    # the column on the M5, headlights on, coming up from the south-west towards the city
    m5 = next(h['line'] for h in tw.basemap()['highways'] if h['id'] == 'M5')
    road = tw.polyline_xy(m5)
    pts = tw.along(road, road[0], 0.0058, len(COLUMN) + 4, towards=road[-1])[4:]
    cam = Vector((-0.23, 0.248))
    tw.ribbon('M5', road, 0.0026, clip=lambda x, y: (Vector((x, y)) - cam).length < 0.16, coll=minis,
              grey=0.24)   # cover r13 materials: a dark dusty road (0.55 read as wood planking)
    for i, ((x, y, hd), m) in enumerate(zip(pts, COLUMN)):
        side = 0.0006 if i % 2 else -0.0006
        d = Vector((math.sin(math.radians(hd)), math.cos(math.radians(hd))))
        n = Vector((d.y, -d.x))
        p = Vector((x, y)) + n * side
        heading = hd + 180                       # driving towards Aleppo
        name = 'Lead' if i == 1 else 'Col_%02d_%s' % (i, m)
        tw.place(tw.model_mesh(m, 'liberated', lights_on=1.0), name, p.x, p.y, heading, coll=minis)
        fwd = -d
        hl = 0.0017 if m != 'motorcycle' else 0.0015
        tw.beam('Beam_%02d' % i, (p.x + fwd.x * hl, p.y + fwd.y * hl, tw.ground_z(p.x, p.y) + 0.0009),
                (fwd.x, fwd.y, -0.08), 0.009, 14, strength=50.0, coll=minis)
    # a regime tank burning beside the road, its smoke drifting over the column
    # cover: the wreck ahead on the near side of the road, between the lead and the Citadel (B4: beside vehicle 5)
    p0 = Vector(pts[0][:2])
    dv = (Vector((ax, ay)) - p0).normalized()
    nv = Vector((dv.y, -dv.x))
    bx, by = (p0 + nv * 0.0045 + dv * 0.006)[:]
    tw.place(tw.model_mesh('t72', 'regime'), 'Wreck', bx, by, 80, coll=minis, sink=0.0003)
    # cover r06 geometry: flame tongues on the wreck's engine deck and beside it (were 60 egg blobs on the ground)
    # cover r12 geometry: the tongues root on the hull's top (they came up through it), within its footprint,
    # and a smaller clump burns on the ground beside the tracks
    wreck = bpy.data.objects['Wreck']
    bpy.context.view_layer.update()
    wz = [(wreck.matrix_world @ Vector(c)).z for c in wreck.bound_box]
    top = max(wz) - tw.ground_z(bx, by)
    foot = min(wreck.dimensions.x, wreck.dimensions.y) * 0.32
    flame_tongues('Fire', bx, by, foot, 18, 0.0036, 14.0, 4, minis, z_lift=top * 0.92)
    gx, gy = bx + nv.x * 0.0026, by + nv.y * 0.0026
    flame_tongues('FireGround', gx, gy, 0.0009, 8, 0.0016, 14.0, 5, minis)
    tw.smoke_column('Smoke', bx, by, 0.05, 0.0065, density=900.0, colour=(0.2, 0.18, 0.16), fire=20.0, seed=2,
                    coll=minis).rotation_euler = (math.radians(10), math.radians(16), 0)   # cover: leans off the Citadel
    for k, (dx, dy) in enumerate([(-0.018, 0.006), (0.012, -0.02)]):
        sx, sy = ax + dx, ay + dy
        flame_tongues('FarFire_%d' % k, sx, sy, 0.0014, 12, 0.003, 12.0, 10 + k, minis)
        tw.smoke_column('FarSmoke_%d' % k, sx, sy, 0.04, 0.005, density=600.0, colour=(0.2, 0.18, 0.16),
                        fire=15.0, seed=7 + k, coll=minis)
    near = [Vector((x, y)) for x, y, _ in tw.along(road, road[0], 0.0012, 2000, towards=road[-1])
            if (Vector((x, y)) - cam).length < 0.12]
    # cover r12 geometry: fewer rocks with a much wider spread of sizes (were one size, evenly spread)
    tw.scatter('Scrub', (cam.x - 0.02, cam.x + 0.08, cam.y - 0.02, cam.y + 0.07), 800, 2600, seed=44,
               rock_r=(0.00002, 0.00016),
               exclude=lambda x, y: any((Vector((x, y)) - p).length < 0.0024 for p in near) or
               (Vector((x, y)) - Vector((ax, ay))).length < 0.016 or
               (Vector((x, y)) - cam).length < 0.02, coll=minis)
    tw.atmosphere('Haze', (0.12, 0.12, 0.05), (ax - 0.01, ay - 0.012, 0.025), density=0.12,  # cover r03 materials: thinner haze (was 0.35) so the backlit Citadel stands clear
                  colour=(0.75, 0.78, 0.85))
    # cover: the flag on the lead pickup's bed
    lead = bpy.data.objects['Lead']
    lz = tw.ground_z(lead.location.x, lead.location.y)
    tw.flagpole(ctx, 'LeadFlag', lead.location.x, lead.location.y, 0.0042, 0.0024, phase=0.35, heading=230,
                coll=minis, z=lz + 0.0009)
    matte_paint()
    dark_smoke()
    soften_minis()
    grass_patches()
