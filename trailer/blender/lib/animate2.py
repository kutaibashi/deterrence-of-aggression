"""A living diorama (owner 2026-12-05, on the camera-move plates: "the peoples dont move, the firework dont move,
the pickups dont move!" and "it should be animated not only still images with camera moving!!!!").

Everything here runs after a shot's build() (and after camera_move / animate), so the still is built exactly as
approved; only frames after 0 move away from it. Every curve is baked per frame from closed-form motion with a
seeded random phase per object, so a plate re-renders identically and resumes cleanly.

  crowd(last)      every figure ('person.<pose>.<clothes>.<beard>' meshes): its own phase and speed; cheering
                   hops and arm pumping, waving, clapping, body sway and turn; flag carriers rock the pole (the
                   flag, parented, follows); walkers stride along their heading on the ground. Arms and legs are
                   shape keys built by the figure's own builder from moved joints, so the topology is identical.
  fireworks(...)   launches and bursts: stars travel out with drag, sag under gravity, hang and fade; each burst
                   is shape keys over its normalised time (firework2's star sequence, re-run per time), its fade
                   and flash keyed in the material and in a light proxy; a rising star before each burst.
  drive_road(...)  vehicles follow a road polyline (heading along the smoothed tangent, height on the relief,
                   pitch from the slope), their headlight beams parented so they move with them.
  roll(...)        vehicles roll straight along their own heading over the relief.
  fly_helicopter   the Mi-8 lifts and flies forward along its heading; its main rotor is split off (it is merged
                   in the model mesh) and spins about the mast.
  flicker(...)     fire emitters flicker (per-fire material copy, keyed strength noise).
  drift_smoke(...) smoke volumes billow and rise (the noise's 4D W evolves and its lookup slides down the column).
  swing(...)       a hinged object (gate leaf) turns about its own origin between two angles, eased.
  drift(...)       a whole object (dust motes) drifts by a vector over the clip."""
import math
import random
import zlib

import bmesh
import bpy
from mathutils import Matrix, Vector

import twlib as tw
import twdetail as td

LOG = []


def log(msg):
    LOG.append(msg)
    print('ANIM2 ' + msg, flush=True)


# =====================================================================================================
# baking: one keyframe per frame, linear (Blender 5 layered actions: curves live in channelbags)
# =====================================================================================================
def _curves(idblock):
    ad = getattr(idblock, 'animation_data', None)
    if not ad or not ad.action:
        return []
    out = []
    for layer in getattr(ad.action, 'layers', []):
        for strip in layer.strips:
            for bag in getattr(strip, 'channelbags', []):
                out.extend(bag.fcurves)
    return out


def bake(struct, prop, frames, values, index=-1):
    """Key struct.prop (array element `index`, or the scalar when -1) at every frame in `frames` with `values`."""
    struct.keyframe_insert(prop, index=index, frame=frames[0])
    path = struct.path_from_id(prop)
    idb = struct.id_data
    fc = next((c for c in _curves(idb) if c.data_path == path and c.array_index == max(index, 0)), None)
    if fc is None:
        raise RuntimeError('no fcurve for %s %s[%d]' % (idb.name, path, index))
    while len(fc.keyframe_points):
        fc.keyframe_points.remove(fc.keyframe_points[0], fast=True)
    fc.keyframe_points.add(len(frames))
    co = []
    for f, v in zip(frames, values):
        co += [float(f), float(v)]
    fc.keyframe_points.foreach_set('co', co)
    for k in fc.keyframe_points:
        k.interpolation = 'LINEAR'
    fc.update()
    return fc


def _smooth(u):
    u = min(1.0, max(0.0, u))
    return u * u * (3 - 2 * u)


def _rng(name, seed=0):
    return random.Random(zlib.crc32(name.encode()) ^ (seed * 7919))


# =====================================================================================================
# crowds
# =====================================================================================================
def _mirror(J):
    return {k: (-v[0], v[1], v[2]) for k, v in J.items()}


# shape keys per pose: joint overrides (figure metres, 1.8 m tall, +Y forward); the basis is the built pose
ARM_KEYS = {
    'cheer': {'pump': dict(elbowR=(0.36, 0.1, 1.42), handR=(0.3, 0.2, 1.6),
                           elbowL=(-0.36, 0.1, 1.42), handL=(-0.3, 0.2, 1.6))},
    'wave': {'swing': dict(elbowR=(0.34, 0.06, 1.62), handR=(0.12, 0.16, 1.92))},
    'vsign': {'pump': dict(elbowR=(0.36, 0.12, 1.42), handR=(0.42, 0.24, 1.58))},
    'point': {'pump': dict(elbowR=(0.3, 0.28, 1.52), handR=(0.32, 0.5, 1.78))},
    'stand': {'clap': dict(elbowR=(0.25, 0.14, 1.12), handR=(0.05, 0.3, 1.3),
                           elbowL=(-0.25, 0.14, 1.12), handL=(-0.05, 0.3, 1.3))},
    'walk': {'stride': dict(ankleL=(-0.14, 0.05 - 0.18, 0.09), kneeL=(-0.13, 0.05 - 0.09, 0.5),
                            ankleR=(0.14, -0.02 + 0.18, 0.09), kneeR=(0.13, 0.0 + 0.09, 0.5),
                            elbowR=(0.25, 0.12, 1.1), handR=(0.23, 0.2, 0.88),
                            elbowL=(-0.25, -0.12, 1.1), handL=(-0.24, -0.16, 0.86))},
}
SIGNED = {'swing'}          # keys driven -1..1 (the hand swings both ways about the built pose)


def _pose_coords(key, pose, ci, beard, over):
    """Vertex coordinates (flat list, mesh units) of the figure rebuilt with joints `over` moved; None on error."""
    J0 = tw.POSES[pose]
    J = dict(J0)
    J.update(over)
    tw.POSES[pose] = J
    try:
        fn = tw.build_person(pose, ci, beard)
        b = tw.Builder(0, random.Random(zlib.crc32(key.encode())))
        fn(b)
        sc = tw.FIG * tw.S
        co = []
        for v in b.bm.verts:
            co += [v.co.x * sc, v.co.y * sc, v.co.z * sc]
        b.bm.free()
        tmp = getattr(b, 'tmp', None)
        if tmp is not None and tmp.name in bpy.data.meshes:
            bpy.data.meshes.remove(tmp)
        return co
    finally:
        tw.POSES[pose] = J0


def _figure_keys(holder, name, pose, ci, beard):
    """Give holder's (template) mesh the pose's shape keys; returns the key names that took."""
    keys = ARM_KEYS.get(pose)
    if not keys:
        return []
    me = holder.data
    base = [0.0] * (len(me.vertices) * 3)
    me.vertices.foreach_get('co', base)
    rebuilt = _pose_coords(name, pose, ci, beard, {})
    if rebuilt is None or len(rebuilt) != len(base) or max(abs(a - b) for a, b in zip(rebuilt, base)) > 1e-7:
        log('figure %s: rebuild does not match the mesh, no shape keys' % name)
        return []
    holder.shape_key_add(name='Basis', from_mix=False)
    took = []
    for kname, over in keys.items():
        co = _pose_coords(name, pose, ci, beard, over)
        if co is None or len(co) != len(base):
            log('figure %s: key %s topology differs, skipped' % (name, kname))
            continue
        sk = holder.shape_key_add(name=kname, from_mix=False)
        sk.data.foreach_set('co', co)
        if kname in SIGNED:
            sk.slider_min = -1.0
        took.append(kname)
    return took


def crowd(last, fps=30, prefixes=None, energy=1.0, walk_speed=0.5, seed=0):
    """Animate every figure in the scene (or those whose object name starts with one of `prefixes`)."""
    figs = [o for o in bpy.data.objects if o.type == 'MESH' and o.data and o.data.name.startswith('person.')
            and (prefixes is None or o.name.startswith(tuple(prefixes)))]
    if not figs:
        return 0
    groups = {}
    for o in figs:
        groups.setdefault(o.data.name, []).append(o)
    keys_of = {}
    for name, obs in groups.items():
        parts = name.split('.')
        pose, ci, beard = parts[1], int(parts[2]), bool(int(parts[3]))
        tmpl = obs[0].data.copy()
        tmpl.name = name + '.anim'
        obs[0].data = tmpl
        took = _figure_keys(obs[0], name, pose, ci, beard)
        for j, o in enumerate(obs):
            if j:
                o.data = tmpl.copy()
            keys_of[o.name] = (pose, took)
    frames = list(range(0, last + 1))
    others = [(o, o.location.copy()) for o in figs]
    n_keys = 0
    for o in figs:
        pose, took = keys_of[o.name]
        r = _rng(o.name, seed)
        H = 1.8 * tw.FIG * tw.S * o.scale.z
        loc0, rot0 = o.location.copy(), o.rotation_euler.copy()
        g0 = tw.ground_z(loc0.x, loc0.y)
        fwd = Vector((-math.sin(rot0.z), math.cos(rot0.z)))
        # activity envelope: everyone pauses and picks up again at their own times
        T1, T2 = r.uniform(2.2, 4.5), r.uniform(1.1, 1.9)
        p1, p2 = r.uniform(0, 6.283), r.uniform(0, 6.283)

        def env(t):
            return min(1.0, max(0.2, 0.62 + 0.38 * math.sin(6.283 * t / T1 + p1) + 0.2 * math.sin(6.283 * t / T2 + p2)))
        yaw_a, yaw_T, yaw_p = math.radians(r.uniform(5, 12)), r.uniform(2.4, 5.0), r.uniform(0, 6.283)
        sw_a, sw_f, sw_p = math.radians(r.uniform(1.5, 3.5)), r.uniform(0.6, 1.2), r.uniform(0, 6.283)
        pi_a, pi_p = math.radians(r.uniform(0.8, 2.0)), r.uniform(0, 6.283)
        f = r.uniform(1.5, 2.3)
        ph = r.uniform(0, 6.283)
        hop = 0.0
        if pose == 'cheer':
            hop = H * (r.uniform(0.04, 0.07) if r.random() < 0.65 else 0.012) * energy
        elif pose == 'flag':
            hop = H * (r.uniform(0.025, 0.045) if r.random() < 0.35 else 0.008) * energy
            f = r.uniform(0.9, 1.6)
        elif pose in ('wave', 'vsign', 'point', 'stand', 'film'):
            hop = H * 0.01 * energy
            f = r.uniform(1.1, 2.0) if pose == 'wave' else r.uniform(0.8, 1.4)
        walk_d = 0.0
        if pose == 'walk':
            f = r.uniform(0.8, 1.0)                 # stride cycles per second (two steps each)
            want = 0.72 * H * f * walk_speed * last / fps
            walk_d = want
            for k in range(1, 41):                  # stop short of anyone in the way
                p = loc0.xy + fwd * (want * k / 40)
                if any((q.xy - p).length < 0.0008 for oo, q in others if oo is not o):
                    walk_d = want * (k - 1) / 40
                    break
        tilt_a = math.radians(r.uniform(4, 8)) if pose == 'flag' else 0.0
        X, Y, Z, RX, RY, RZ = [], [], [], [], [], []
        K = {k: [] for k in took}
        for fr in frames:
            t = fr / fps
            e = env(t)
            s = abs(math.sin(math.pi * f * t + ph))
            x, y = loc0.x, loc0.y
            z = loc0.z
            if pose == 'walk':
                d = walk_d * t / (last / fps)
                x, y = loc0.x + fwd.x * d, loc0.y + fwd.y * d
                z = tw.ground_z(x, y) + (loc0.z - g0) + 0.012 * H * abs(math.cos(6.283 * f * t + ph))
            else:
                z += hop * e * s
            rx = rot0.x + pi_a * math.sin(6.283 * sw_f * 0.7 * t + pi_p) + tilt_a * math.sin(6.283 * f * t + ph)
            ry = rot0.y + sw_a * math.sin(6.283 * sw_f * t + sw_p) + 0.7 * tilt_a * math.sin(6.283 * f * 0.8 * t + ph + 1.3)
            rz = rot0.z + (yaw_a * (0.35 if pose == 'walk' else 1.0)) * math.sin(6.283 * t / yaw_T + yaw_p)
            X.append(x)
            Y.append(y)
            Z.append(z)
            RX.append(rx)
            RY.append(ry)
            RZ.append(rz)
            for k in took:
                if k == 'pump' and pose == 'cheer':
                    v = e * (1.0 - s)                # arms come down as the feet land
                elif k == 'swing':
                    v = (0.6 + 0.4 * e) * math.sin(6.283 * f * t + ph)
                elif k == 'stride':
                    v = 0.5 + 0.5 * math.sin(6.283 * f * t + ph)
                else:
                    v = e * (0.5 - 0.5 * math.cos(6.283 * f * t + ph))
                K[k].append(v)
        if pose == 'walk':
            bake(o, 'location', frames, X, 0)
            bake(o, 'location', frames, Y, 1)
        bake(o, 'location', frames, Z, 2)
        bake(o, 'rotation_euler', frames, RX, 0)
        bake(o, 'rotation_euler', frames, RY, 1)
        bake(o, 'rotation_euler', frames, RZ, 2)
        if took:
            kb = o.data.shape_keys.key_blocks
            for k in took:
                bake(kb[k], 'value', frames, K[k])
                n_keys += 1
    log('crowd: %d figures, %d meshes, %d shape-key curves, walkers %d' % (
        len(figs), len(groups), n_keys, sum(1 for o in figs if keys_of[o.name][0] == 'walk')))
    return len(figs)


# =====================================================================================================
# fireworks
# =====================================================================================================
def _burst_bm(center, radius, n, seed, glitter, tau, thick=1.0):
    """firework2's burst at normalised time tau (tau 1 = the still's frozen burst), as a bmesh with 'heat'."""
    rng = random.Random(seed)
    c = Vector(center)
    g = Vector((0, 0, -1.0))
    bm_ = bmesh.new()
    heat = bm_.verts.layers.float.new('heat')
    heads = []
    K = 14
    for i in range(n):
        z = rng.uniform(-1, 1)
        a = rng.uniform(0, 2 * math.pi)
        d = Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z))
        reach = radius * rng.uniform(0.82, 1.0)

        def pos(t, d=d, reach=reach):
            return c + d * reach * (1 - math.exp(-3.2 * t)) / (1 - math.exp(-3.2)) + g * radius * 0.42 * t ** 2.2
        t_head = rng.uniform(0.9, 1.0) * tau
        t_tail = max(0.0, t_head - rng.uniform(0.45, 0.75))
        pts = [pos(t_tail + (t_head - t_tail) * k / (K - 1)) for k in range(K)]
        r_head = radius * 0.0065 * thick
        prev = None
        for k, p in enumerate(pts):
            fk = k / (K - 1)
            ring = []
            nxt = pts[min(k + 1, K - 1)] - pts[max(k - 1, 0)]
            if nxt.length < 1e-12:
                nxt = d.copy()
            q = nxt.normalized().to_track_quat('Z', 'Y').to_matrix()
            rr = r_head * (0.25 + 0.75 * fk)
            for j in range(4):
                aa = j * math.pi / 2
                v = bm_.verts.new(p + q @ Vector((math.cos(aa) * rr, math.sin(aa) * rr, 0)))
                v[heat] = fk
                ring.append(v)
            if prev:
                for j in range(4):
                    bm_.faces.new((prev[j], prev[(j + 1) % 4], ring[(j + 1) % 4], ring[j]))
            prev = ring
        heads.append(pts)
    for i in range(glitter):
        pts = heads[rng.randrange(len(heads))]
        k = rng.randrange(2, K - 2)
        p = pts[k] + Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))) * radius * 0.05 * min(1.0, tau)
        rr = radius * rng.uniform(0.004, 0.009)
        res = bmesh.ops.create_icosphere(bm_, subdivisions=1, radius=rr, matrix=Matrix.Translation(p))
        h = rng.uniform(0.6, 1.0)
        for v in res['verts']:
            v[heat] = h
    return bm_


def _fade_material(name, colour, strength, trail=True):
    """An emitter whose brightness and opacity follow one keyed 'Fade' value (0 = gone, 1 = full, >1 = flash):
    the burst's heat-ramp trail material (trail=True) or a plain emitter."""
    if trail:
        m = td._trail_material(name, colour, strength)
    else:
        m = tw.emissive_material(name, colour, strength)
    nt = m.node_tree
    nodes = nt.nodes
    em = next(nd for nd in nodes if nd.type == 'EMISSION')
    out = next(nd for nd in nodes if nd.type == 'OUTPUT_MATERIAL')
    fade = nodes.new('ShaderNodeValue')
    fade.name = 'Fade'
    fade.outputs[0].default_value = 0.0
    mul = nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    src = em.inputs['Strength'].links[0].from_socket if em.inputs['Strength'].links else None
    if src is None:
        mul.inputs[0].default_value = strength
    else:
        nt.links.new(src, mul.inputs[0])
    nt.links.new(fade.outputs[0], mul.inputs[1])
    nt.links.new(mul.outputs[0], em.inputs['Strength'])
    cl = nodes.new('ShaderNodeMath')
    cl.operation = 'MINIMUM'
    cl.inputs[1].default_value = 1.0
    nt.links.new(fade.outputs[0], cl.inputs[0])
    tr = nodes.new('ShaderNodeBsdfTransparent')
    mix = nodes.new('ShaderNodeMixShader')
    nt.links.new(cl.outputs[0], mix.inputs['Fac'])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    return m, fade


def _camera_only(ob):
    ob.visible_shadow = False
    ob.visible_diffuse = ob.visible_glossy = ob.visible_transmission = ob.visible_volume_scatter = False


TAUS = [0.03, 0.08, 0.15, 0.24, 0.35, 0.48, 0.63, 0.8, 1.0, 1.18, 1.36, 1.55]


def burst(name, center, radius, colour, start, last, life=48, n=110, strength=30.0, seed=0, glitter=160,
          light=70.0, launch=20, coll=None):
    """One animated burst at frame `start` (may be < 0: already blooming at frame 0); a rising star for
    `launch` frames before it (0: none)."""
    bm_ = _burst_bm(center, radius, n, seed, glitter, TAUS[0])
    me = bpy.data.meshes.new(name)
    bm_.to_mesh(me)
    bm_.free()
    hv = [d.value for d in me.attributes['heat'].data]
    ca = me.color_attributes.new('heatc', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(hv):
        ca.data[i].color = (v, v, v, 1.0)
    m, fade = _fade_material('TrailA_%s' % name, colour, strength)
    me.materials.append(m)
    ob = tw.link(bpy.data.objects.new(name, me), coll)
    _camera_only(ob)
    # star travel: shape keys over tau, tau running 0 -> TAUS[-1] over `life` frames (drag makes the opening fast)
    ob.shape_key_add(name='Basis', from_mix=False)
    kf = [start + life * tk / TAUS[-1] for tk in TAUS]
    keys = []
    for k, tk in enumerate(TAUS[1:], start=1):
        b2 = _burst_bm(center, radius, n, seed, glitter, tk)
        co = []
        for v in b2.verts:
            co += [v.co.x, v.co.y, v.co.z]
        b2.free()
        sk = ob.shape_key_add(name='t%02d' % k, from_mix=False)
        sk.data.foreach_set('co', co)
        keys.append(sk)
    frames = list(range(0, last + 1))
    for k, sk in enumerate(keys, start=1):
        vals = []
        for fr in frames:
            if fr <= kf[k - 1]:
                v = 0.0
            elif fr <= kf[k]:
                v = (fr - kf[k - 1]) / (kf[k] - kf[k - 1])
            elif k + 1 < len(kf) and fr <= kf[k + 1]:
                v = 1.0 - (fr - kf[k]) / (kf[k + 1] - kf[k])
            else:
                v = 1.0 if k + 1 >= len(kf) else 0.0
            vals.append(v)
        bake(sk, 'value', frames, vals)

    def fade_at(fr):
        a = fr - start
        if a < 0:
            return 0.0
        if a < 3:
            return 1.0 + 0.6 * a / 3          # the flash as the shell breaks
        if a < 8:
            return 1.6 - 0.6 * (a - 3) / 5
        if a < life * 0.5:
            return 1.0
        return max(0.0, 1.0 - (a - life * 0.5) / (life * 0.5)) ** 1.5
    bake(fade.outputs[0], 'default_value', frames, [fade_at(fr) for fr in frames])
    # its coloured light on the dome and crowd, following the flash
    lp = td.light_proxy(name + '_light', center, radius * 0.12, colour, light, coll=coll)
    em = next(nd for nd in lp.data.materials[0].node_tree.nodes if nd.type == 'EMISSION')
    bake(em.inputs['Strength'], 'default_value', frames, [light * min(1.0, fade_at(fr)) ** 1.3 for fr in frames])
    # the rising star: a short warm streak climbing from the relief, slowing, gone as the shell breaks
    if launch > 0 and start - launch > -launch:
        c = Vector(center)
        z0 = tw.ground_z(c.x, c.y)
        h = max(0.004, c.z - z0)
        L = radius * 0.3
        sbm = bmesh.new()
        bmesh.ops.create_cone(sbm, cap_ends=True, segments=6, radius1=radius * 0.012, radius2=radius * 0.002,
                              depth=L, matrix=Matrix.Translation((0, 0, -L / 2)))
        sme = bpy.data.meshes.new(name + '_rise')
        sbm.to_mesh(sme)
        sbm.free()
        sm, sfade = _fade_material('Rise_%s' % name, (1.0, 0.72, 0.4), strength * 0.8, trail=False)
        sme.materials.append(sm)
        so = tw.link(bpy.data.objects.new(name + '_rise', sme), coll)
        _camera_only(so)
        rr = _rng(name)
        wob = rr.uniform(0, 6.283)
        Zs, Xs, F = [], [], []
        for fr in frames:
            u = (fr - (start - launch)) / launch
            uu = min(1.0, max(0.0, u))
            Zs.append(c.z - h + h * (1 - (1 - uu) ** 2))
            Xs.append(c.x + radius * 0.04 * math.sin(9 * uu + wob))
            F.append(0.0 if u < 0 or u >= 1.0 else min(1.0, u * 5) * (1.0 - 0.5 * uu))
        so.location = (c.x, c.y, c.z - h)
        bake(so, 'location', frames, Xs, 0)
        bake(so, 'location', frames, Zs, 2)
        bake(sfade.outputs[0], 'default_value', frames, F)
    return ob


def fireworks(bursts, last, schedule, coll=None, **kw):
    """bursts: [(centre, radius, colour)] (b11's BURSTS); schedule: [(start, burst index, seed, radius scale,
    colour or None, (dx, dy, dz) offset)]. Returns the burst objects."""
    out = []
    for k, (start, bi, seed, rs, col, off) in enumerate(schedule):
        c, r, c0 = bursts[bi]
        cc = tuple(a + b for a, b in zip(c, off))
        out.append(burst('FwA_%02d' % k, cc, r * rs, col or c0, start, last, seed=seed, coll=coll, **kw))
    log('fireworks: %d bursts at frames %s' % (len(out), [s[0] for s in schedule]))
    return out


def remove_objects(names):
    for nm in names:
        ob = bpy.data.objects.get(nm)
        if ob:
            bpy.data.objects.remove(ob, do_unlink=True)


# =====================================================================================================
# vehicles
# =====================================================================================================
class _Path:
    def __init__(self, pts):
        self.P = [Vector((x, y)) for x, y in pts]
        self.L = [0.0]
        for a, b in zip(self.P, self.P[1:]):
            self.L.append(self.L[-1] + (b - a).length)

    def at(self, s):
        s = min(max(s, 0.0), self.L[-1])
        for i in range(len(self.P) - 1):
            if self.L[i + 1] >= s:
                seg = self.L[i + 1] - self.L[i]
                u = (s - self.L[i]) / seg if seg > 0 else 0.0
                return self.P[i].lerp(self.P[i + 1], u)
        return self.P[-1].copy()

    def tangent(self, s, w):
        d = self.at(s + w) - self.at(s - w)
        return d.normalized() if d.length > 0 else Vector((0, 1))

    def project(self, p):
        best = (1e9, 0.0)
        for i in range(len(self.P) - 1):
            a, b = self.P[i], self.P[i + 1]
            ab = b - a
            u = 0.0 if ab.length_squared == 0 else max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
            q = a + ab * u
            dd = (p - q).length
            if dd < best[0]:
                best = (dd, self.L[i] + ab.length * u)
        return best[1]


def _attach(child, parent):
    mw = child.matrix_world.copy()
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()
    child.matrix_world = mw


def _slope_pitch(x, y, fwd, half):
    zf = tw.ground_z(x + fwd.x * half, y + fwd.y * half)
    zb = tw.ground_z(x - fwd.x * half, y - fwd.y * half)
    return math.atan2(zf - zb, 2 * half)


def drive_road(vehicles, road, last, distance, fps=30, smooth=0.0025, half=0.002, bob=True, seed=0):
    """vehicles: [(object, [attached objects])]; each drives `distance` metres along the road polyline in the
    direction it faces, keeping its lateral offset from the centre line."""
    bpy.context.view_layer.update()
    path = _Path(road)
    frames = list(range(0, last + 1))
    for ob, attached in vehicles:
        for a in attached:
            _attach(a, ob)
        loc0, rot0 = ob.location.copy(), ob.rotation_euler.copy()
        p0 = loc0.xy
        fwd0 = Vector((-math.sin(rot0.z), math.cos(rot0.z)))
        s0 = path.project(p0)
        t0 = path.tangent(s0, smooth)
        sign = 1.0 if fwd0.dot(t0) >= 0 else -1.0
        n0 = Vector((t0.y, -t0.x))
        off = (p0 - path.at(s0)).dot(n0)
        resid = p0 - (path.at(s0) + n0 * off)
        a0 = math.atan2(t0.y * sign, t0.x * sign)
        dz0 = loc0.z - tw.ground_z(p0.x, p0.y)
        pitch0 = _slope_pitch(p0.x, p0.y, fwd0, half)
        r = _rng(ob.name, seed)
        bf, bp = r.uniform(5.0, 8.0), r.uniform(0, 6.283)
        X, Y, Z, RX, RY, RZ = [], [], [], [], [], []
        for fr in frames:
            s = s0 + sign * distance * fr / last
            t = path.tangent(s, smooth)
            n = Vector((t.y, -t.x))
            p = path.at(s) + n * off + resid
            a = math.atan2(t.y * sign, t.x * sign)
            da = (a - a0 + math.pi) % (2 * math.pi) - math.pi
            fwd = Vector((-math.sin(rot0.z + da), math.cos(rot0.z + da)))
            tt = fr / fps
            jig = (0.00002 * math.sin(6.283 * bf * tt + bp) if bob else 0.0) * min(1.0, fr / 6.0)
            X.append(p.x)
            Y.append(p.y)
            Z.append(tw.ground_z(p.x, p.y) + dz0 + jig)
            RX.append(rot0.x + _slope_pitch(p.x, p.y, fwd, half) - pitch0 +
                      (math.radians(0.5) * math.sin(6.283 * bf * 0.6 * tt + bp + 1) if bob else 0.0) * min(1.0, fr / 6.0))
            RY.append(rot0.y + (math.radians(0.4) * math.sin(6.283 * bf * 0.45 * tt + bp + 2) if bob else 0.0) * min(1.0, fr / 6.0))
            RZ.append(rot0.z + da)
        for i, v in enumerate((X, Y, Z)):
            bake(ob, 'location', frames, v, i)
        for i, v in enumerate((RX, RY, RZ)):
            bake(ob, 'rotation_euler', frames, v, i)
    log('drive_road: %d vehicles, %.4f m each' % (len(vehicles), distance))


def roll(objects, last, distance, fps=30, half=0.003, seed=0):
    """Each object rolls `distance` metres straight along its own heading, on the relief (pitch from the slope)."""
    frames = list(range(0, last + 1))
    for ob in objects:
        loc0, rot0 = ob.location.copy(), ob.rotation_euler.copy()
        fwd = Vector((-math.sin(rot0.z), math.cos(rot0.z)))
        dz0 = loc0.z - tw.ground_z(loc0.x, loc0.y)
        pitch0 = _slope_pitch(loc0.x, loc0.y, fwd, half)
        r = _rng(ob.name, seed)
        bf, bp = r.uniform(3.0, 5.0), r.uniform(0, 6.283)
        dist = distance * r.uniform(0.85, 1.15)
        X, Y, Z, RX = [], [], [], []
        for fr in frames:
            d = dist * fr / last
            x, y = loc0.x + fwd.x * d, loc0.y + fwd.y * d
            tt = fr / fps
            X.append(x)
            Y.append(y)
            Z.append(tw.ground_z(x, y) + dz0)
            RX.append(rot0.x + _slope_pitch(x, y, fwd, half) - pitch0 +
                      math.radians(0.35) * math.sin(6.283 * bf * tt + bp) * min(1.0, fr / 6.0))
        for i, v in enumerate((X, Y, Z)):
            bake(ob, 'location', frames, v, i)
        bake(ob, 'rotation_euler', frames, RX, 0)
    log('roll: %s, %.4f m' % ([o.name for o in objects], distance))


def _split_rotor(ob, hub, band, r_min, y_min):
    """Split the main rotor off ob's mesh (faces whose verts all sit in the z band, away from the mast, ahead of
    the tail): returns the rotor object, parented at the hub, origin on the mast axis. Mesh units."""
    me = ob.data.copy()
    ob.data = me
    bm_ = bmesh.new()
    bm_.from_mesh(me)
    bm_.faces.index_update()
    hubv = Vector(hub)

    def is_rotor(f):
        if not all(band[0] <= v.co.z <= band[1] and v.co.y > y_min for v in f.verts):
            return False
        c = f.calc_center_median()
        return math.hypot(c.x - hubv.x, c.y - hubv.y) > r_min
    rot_faces = [f for f in bm_.faces if is_rotor(f)]
    rbm = bm_.copy()
    keep = {f.index for f in rot_faces}
    rbm.faces.index_update()
    bmesh.ops.delete(rbm, geom=[f for f in rbm.faces if f.index not in keep], context='FACES')
    bmesh.ops.translate(rbm, vec=-hubv, verts=rbm.verts)
    bmesh.ops.delete(bm_, geom=rot_faces, context='FACES')
    bm_.to_mesh(me)
    bm_.free()
    rme = bpy.data.meshes.new(ob.name + '_rotor')
    rbm.to_mesh(rme)
    rbm.free()
    for m in me.materials:
        rme.materials.append(m)
    rot = bpy.data.objects.new(ob.name + '_Rotor', rme)
    for c in ob.users_collection:
        c.objects.link(rot)
    rot.parent = ob
    rot.location = hubv
    log('rotor: %d faces split off %s' % (len(rot_faces), ob.name))
    return rot


def fly_helicopter(name, last, distance, climb, fps=30, deg_per_frame=26.0, upm=None):
    """The Mi-8 (twlib.build_mi8, metres x upm) lifts `climb` metres and flies `distance` metres forward,
    accelerating, nose down; its five-blade rotor spins at deg_per_frame."""
    ob = bpy.data.objects.get(name)
    if ob is None:
        return None
    u = (upm or tw.VEH) * tw.S
    rot = _split_rotor(ob, (0.0, 0.6 * u, 5.48 * u), (5.36 * u, 5.62 * u), 0.3 * u, -11.5 * u)
    frames = list(range(0, last + 1))
    bake(rot, 'rotation_euler', frames, [-math.radians(deg_per_frame) * fr for fr in frames], 2)
    loc0, rot0 = ob.location.copy(), ob.rotation_euler.copy()
    fwd = Vector((-math.sin(rot0.z), math.cos(rot0.z)))
    X, Y, Z, RX, RY = [], [], [], [], []
    for fr in frames:
        v = fr / last
        d = distance * (0.25 * v + 0.75 * v * v)
        X.append(loc0.x + fwd.x * d)
        Y.append(loc0.y + fwd.y * d)
        Z.append(loc0.z + climb * _smooth(min(1.0, v * 1.4)))
        RX.append(rot0.x - math.radians(7.0) * _smooth(min(1.0, v * 2.0)) + math.radians(0.6) * math.sin(fr * 0.21))
        RY.append(rot0.y + math.radians(1.2) * math.sin(fr * 0.09 + 0.7))
    for i, vv in enumerate((X, Y, Z)):
        bake(ob, 'location', frames, vv, i)
    bake(ob, 'rotation_euler', frames, RX, 0)
    bake(ob, 'rotation_euler', frames, RY, 1)
    log('helicopter %s: %.4f m forward, %.4f m up' % (name, distance, climb))
    return rot


# =====================================================================================================
# fire, smoke, gates, motes
# =====================================================================================================
def flicker(objects, last, amount=0.4, fps=30, seed=0):
    """Each fire gets its own copy of its emission material and a keyed, irregular strength flicker."""
    frames = list(range(0, last + 1))
    for ob in objects:
        m = ob.data.materials[0].copy()
        ob.data.materials[0] = m
        em = next(nd for nd in m.node_tree.nodes if nd.type == 'EMISSION')
        s0 = em.inputs['Strength'].default_value
        r = _rng(ob.name, seed)
        comps = [(r.uniform(2.0, 9.0), r.uniform(0, 6.283), r.uniform(0.5, 1.0)) for _ in range(5)]
        norm = sum(a for _, _, a in comps)
        vals = []
        for fr in frames:
            t = fr / fps
            n = sum(a * math.sin(6.283 * fq * t + p) for fq, p, a in comps) / norm
            vals.append(s0 * max(0.3, 1.0 + amount * n))
        bake(em.inputs['Strength'], 'default_value', frames, vals)
    log('flicker: %s' % [o.name for o in objects])


def drift_smoke(objects, last, rise=0.22, evolve=0.25, fps=30):
    """Smoke volumes (twlib.smoke_column): the noise lookup slides down the column (the billows rise, `rise`
    column heights per second) and its 4D W moves on (`evolve` per second), so the smoke churns as it climbs."""
    frames = [0, last]
    T = last / fps
    for ob in objects:
        m = ob.data.materials[0]
        nt = m.node_tree
        noise = next((nd for nd in nt.nodes if nd.type == 'TEX_NOISE'), None)
        if noise is None or not noise.inputs['Vector'].links:
            continue
        src = noise.inputs['Vector'].links[0].from_socket
        mp = nt.nodes.new('ShaderNodeMapping')
        nt.links.new(src, mp.inputs['Vector'])
        nt.links.new(mp.outputs['Vector'], noise.inputs['Vector'])
        bake(mp.inputs['Location'], 'default_value', frames, [0.0, -rise * T], 2)
        w0 = noise.inputs['W'].default_value
        bake(noise.inputs['W'], 'default_value', frames, [w0, w0 + evolve * T])
    log('drift_smoke: %s' % [o.name for o in objects])


def swing(ob, z_from, z_to, f0, f1, last):
    """Turn ob about its origin (a hinge) from rotation z_from to z_to between frames f0 and f1, eased."""
    frames = list(range(0, last + 1))
    bake(ob, 'rotation_euler', frames,
         [z_from + (z_to - z_from) * _smooth((fr - f0) / float(f1 - f0)) for fr in frames], 2)


def drift(ob, last, vec):
    frames = [0, last]
    l0 = ob.location.copy()
    for i in range(3):
        bake(ob, 'location', frames, [l0[i], l0[i] + vec[i]], i)
