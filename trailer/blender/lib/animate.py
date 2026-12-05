"""Motion inside the hero plates (geometry axis, owner 2026-12-05: "make the norias turn and the flags wave too").

Frame 0 always equals the approved still: the norias start at their built angle and every flag starts with the
folds it was built with.

Norias: each wheel turns about its own axle (local Y; the wheels are built with X rotation 0, so Euler Y is the
axle) at one rim speed, so the small wheels turn faster than the big one, as wheels driven by the same current.

Flags: every flag mesh is rebuilt by the same function with its phase moved on, as shape keys a tenth of a wave
apart; neighbouring keys cross-fade linearly, so the folds travel from the hoist to the fly at a steady speed."""
import math

import bpy

FLAGS = []                    # (mesh name, builder, args, kwargs) for every flag built while recording


def record_flags(tw, td=None):
    """Wrap the flag builders before build() runs so every flag remembers how it was made."""
    def wrap(fn):
        if getattr(fn, '_recorded', False):
            return fn

        def rec(ctx, length, phase=0.0, *a, **kw):
            me = fn(ctx, length, phase, *a, **kw)
            FLAGS.append((me.name, fn, (ctx, length, phase) + a, kw))
            return me
        rec._recorded = True
        return rec
    tw.flag_mesh = wrap(tw.flag_mesh)
    if td is not None:
        td.flag_mesh2 = wrap(td.flag_mesh2)


def wave_flags(last_frame, fps=30, cycles_per_s=0.9, step=0.1):
    """Shape keys for every recorded flag that is still in the scene (strip_near_flags deletes some)."""
    users = {}
    for ob in bpy.data.objects:
        if ob.type == 'MESH':
            users.setdefault(ob.data.name, []).append(ob)
    advance = cycles_per_s * last_frame / fps
    n = int(math.ceil(advance / step))
    frames_per_key = last_frame / n
    done = 0
    for name, fn, args, kw in FLAGS:
        obs = users.get(name)
        if not obs:
            continue
        ob = obs[0]
        ctx, length, phase = args[:3]
        ob.shape_key_add(name='Basis', from_mix=False)
        keys = []
        for k in range(1, n + 1):
            tmp = fn(ctx, length, phase + k * step, *args[3:], **kw)
            sk = ob.shape_key_add(name='w%03d' % k, from_mix=False)
            for i, v in enumerate(tmp.vertices):
                sk.data[i].co = v.co
            bpy.data.meshes.remove(tmp)
            keys.append(sk)
        for k, sk in enumerate(keys, start=1):
            f = k * frames_per_key
            for fr, val in ((f - frames_per_key, 0.0), (f, 1.0), (f + frames_per_key, 0.0)):
                if 0 <= fr <= last_frame + 1e-6:
                    sk.value = val
                    sk.keyframe_insert('value', frame=fr)
            sk.value = 0.0
        _linear(ob.data.shape_keys)
        done += 1
    return done


def turn_norias(last_frame, fps=30, deg_per_s_big=9.0, sign=1.0):
    """Turn every 'NoriaWheel_*' about its axle; the biggest wheel at deg_per_s_big, the others at the same rim
    speed (angular speed inversely proportional to radius, read from each mesh's extent)."""
    wheels = [o for o in bpy.data.objects if o.name.startswith('NoriaWheel_')]
    if not wheels:
        return 0
    radius = {o.name: max(o.dimensions.x, o.dimensions.z) / 2 for o in wheels}
    rbig = max(radius.values())
    for o in wheels:
        w = math.radians(deg_per_s_big) * rbig / radius[o.name] * sign
        a0 = o.rotation_euler[1]
        o.keyframe_insert('rotation_euler', index=1, frame=0)
        o.rotation_euler[1] = a0 + w * last_frame / fps
        o.keyframe_insert('rotation_euler', index=1, frame=last_frame)
        o.rotation_euler[1] = a0
        _linear(o)
    return len(wheels)


def _linear(idblock):
    ad = idblock.animation_data
    if not ad or not ad.action:
        return
    act = ad.action
    curves = list(getattr(act, 'fcurves', []) or [])
    for layer in getattr(act, 'layers', []):
        for strip in layer.strips:
            for bag in getattr(strip, 'channelbags', []):
                curves.extend(bag.fcurves)
    for fc in curves:
        for k in fc.keyframe_points:
            k.interpolation = 'LINEAR'
