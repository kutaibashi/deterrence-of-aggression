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
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'lib'))
import twlib as tw  # noqa: E402
import twdetail as td  # noqa: E402
import build_models as bmod  # noqa: E402
import bmesh  # noqa: E402
import random  # noqa: E402
import numpy as np  # noqa: E402

TEXTURED = True
FLAME_GRAD = True   # cover r07 materials

ALEPPO = (37.13, 36.2)
ROAD_SW = (36.98, 36.05)


def soften_relief(passes=8):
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
    me.materials.append(flame_material() if FLAME_GRAD else tw.emissive_material('Flame', (1.0, 0.42, 0.12), strength))
    ob = tw.link(bpy.data.objects.new(name, me), coll)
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
    tw.seat('citadel', ax, ay, 200, margin=0.006)
    frame = ctx.material('Walnut')
    tw.build_board(ctx, 'local:wash_d3s7', stride=1, frame_mat=frame, table_mat=frame)
    # r05 geometry (owner: a room behind the board, no black void): the operations room, dim, and a brass bead
    # cover r03 materials: the room's glow comes from spec.materials.RoomGlow (dimmer than the trailer's 0.09)
    tw.room(ctx, glow=float(spec['materials'].get('RoomGlow', {}).get('emissionStrength', 0.09)))
    tw.brass_trim()
    room_quiet()
    minis = tw.collection('Minis')
    ax, ay = tw.ll(*ALEPPO)
    tw.place(tw.landmark_mesh('citadel', light=0.06), 'Citadel', ax, ay, 200, coll=minis)
    gz = tw.ground_z(ax, ay)
    tw.flagpole(ctx, 'CitadelFlag', ax + 0.0005, ay - 0.002, 0.0062, 0.0034, phase=0.2, heading=150,
                raise_frac=0.78, coll=minis, z=gz + 0.41 * tw.S)
    # the column on the M5, headlights on, coming up from the south-west towards the city
    m5 = next(h['line'] for h in tw.basemap()['highways'] if h['id'] == 'M5')
    road = tw.polyline_xy(m5)
    pts = tw.along(road, road[0], 0.0058, len(COLUMN) + 4, towards=road[-1])[4:]
    cam = Vector((-0.23, 0.248))
    tw.ribbon('M5', road, 0.0026, clip=lambda x, y: (Vector((x, y)) - cam).length < 0.16, coll=minis)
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
    flame_tongues('Fire', bx, by, 0.0018, 22, 0.0042, 14.0, 4, minis, z_lift=0.0004)
    tw.smoke_column('Smoke', bx, by, 0.05, 0.0065, density=900.0, colour=(0.2, 0.18, 0.16), fire=20.0, seed=2,
                    coll=minis).rotation_euler = (math.radians(10), math.radians(16), 0)   # cover: leans off the Citadel
    for k, (dx, dy) in enumerate([(-0.018, 0.006), (0.012, -0.02)]):
        sx, sy = ax + dx, ay + dy
        flame_tongues('FarFire_%d' % k, sx, sy, 0.0014, 12, 0.003, 12.0, 10 + k, minis)
        tw.smoke_column('FarSmoke_%d' % k, sx, sy, 0.04, 0.005, density=600.0, colour=(0.2, 0.18, 0.16),
                        fire=15.0, seed=7 + k, coll=minis)
    near = [Vector((x, y)) for x, y, _ in tw.along(road, road[0], 0.0012, 2000, towards=road[-1])
            if (Vector((x, y)) - cam).length < 0.12]
    tw.scatter('Scrub', (cam.x - 0.02, cam.x + 0.08, cam.y - 0.02, cam.y + 0.07), 1500, 2200, seed=44,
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
