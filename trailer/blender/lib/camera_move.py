"""Camera moves for the trailer's hero plates (camera axis, owner-approved 2026-12-05: real moves, not 2D push).

A move is a straight slide of the plate camera at constant speed from frame 0 (the approved still) to the shot's
last frame. Its rotation stays as the spec aimed it, so near models pass far ones (parallax). Distances are
fractions of the camera-to-target distance, in the camera's own directions: forward (towards the target),
right, and up (world up)."""
import bpy
from mathutils import Vector


def offsets(spec, forward=0.0, right=0.0, up=0.0):
    cam = spec['cameras']['plate']
    loc, tgt = Vector(cam['location']), Vector(cam['target'])
    d = (tgt - loc).length
    f = (tgt - loc).normalized()
    r = f.cross(Vector((0.0, 0.0, 1.0))).normalized()
    return (f * forward + r * right + Vector((0.0, 0.0, 1.0)) * up) * d


def apply(spec, last_frame, **move):
    cam = bpy.data.objects['Cam_plate']
    start = cam.location.copy()
    cam.keyframe_insert('location', frame=0)
    cam.location = start + offsets(spec, **move)
    cam.keyframe_insert('location', frame=last_frame)
    for fc in cam.animation_data.action.fcurves if hasattr(cam.animation_data.action, 'fcurves') else []:
        for k in fc.keyframe_points:
            k.interpolation = 'LINEAR'
    _linear_layered(cam)
    cam.location = start


def _linear_layered(obj):
    """Blender 5 keeps fcurves in layered actions (channelbags); make every key linear there too."""
    act = obj.animation_data.action
    for layer in getattr(act, 'layers', []):
        for strip in layer.strips:
            for bag in getattr(strip, 'channelbags', []):
                for fc in bag.fcurves:
                    for k in fc.keyframe_points:
                        k.interpolation = 'LINEAR'
