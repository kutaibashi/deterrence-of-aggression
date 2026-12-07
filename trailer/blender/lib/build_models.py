"""Original painted miniatures for the diorama, built from code (Blender 5.2.3, headless).

    ~/.local/bin/blender -b --factory-startup --python-exit-code 2 \
        -P diorama/blender/build_models.py -- --out diorama/blender/build/raw [--only t55,t72]

Writes one raw GLB per model. diorama/scripts/optimize-models.mjs compresses them into
public/models. See README.md beside this file.

Every GLB: root empty <model> with two mesh children LOD0 and LOD1. Materials: paint (light
neutral, tinted per faction at runtime), metal, glass, light (warm emissive); base and airbase
also carry ground (earth / concrete, never tinted). Wear is baked into the COLOR_0 vertex colour
(face-corner): chipped highlights on bevelled edges, a dark wash in recesses (ray-cast occlusion),
sun-faded tops and dust on the lower parts. No textures. People are painted figures (riders, gunners,
fighters on foot, defenders); no bodies or casualties.

Authoring convention: metres (set pieces: scene units), +Y forward, Z up, origin at the ground
centre. Each model is then scaled and turned so that it faces Blender -Y, which the glTF
exporter writes as +Z (three.js Object3D.lookAt points +Z at the target).
"""
import bpy
import bmesh
import math
import os
import random
import sys
import zlib
from mathutils import Matrix, Vector, Euler
from mathutils.bvhtree import BVHTree

MATS = ['paint', 'metal', 'glass', 'light', 'ground', 'cloth']
MI = {n: i for i, n in enumerate(MATS)}

EARTH = (0.56, 0.40, 0.25)
CONCRETE = (0.60, 0.59, 0.56)
ASPHALT = (0.34, 0.33, 0.32)
STRIPE = (0.92, 0.90, 0.84)
DUST = Vector((0.93, 0.83, 0.66))


def mat4(loc=(0, 0, 0), rot=(0, 0, 0), scale=None):
    m = Matrix.Translation(Vector(loc)) @ Euler([math.radians(a) for a in rot], 'XYZ').to_matrix().to_4x4()
    if scale is not None:
        m = m @ Matrix.Diagonal(Vector((*scale, 1.0)))
    return m


def smooth(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


class Builder:
    """Accumulates primitives for one level of detail into a single bmesh."""

    def __init__(self, lod, rng):
        self.lod = lod
        self.rng = rng
        self.bm = bmesh.new()
        self.tmp = bpy.data.meshes.new('_tmp')
        self.stack = [Matrix.Identity(4)]
        self.parts = []          # (vert_start, vert_end, face_start, face_end, tint, jitter)
        self.edge_faces = set()  # indices of faces made by bevels (worn edges)

    # --- transforms -------------------------------------------------------------
    def push(self, m):
        self.stack.append(self.stack[-1] @ m)

    def pop(self):
        self.stack.pop()

    def seg(self, n):
        return n if self.lod == 0 else max(5, int(round(n / 2.2)))

    # --- core -------------------------------------------------------------------
    def _commit(self, t, mat, m, bev, tint):
        bevel_faces = []
        if bev and self.lod == 0:
            edges = [e for e in t.edges if e.is_manifold and e.calc_face_angle(0.0) > 0.5]
            if edges:
                res = bmesh.ops.bevel(t, geom=edges, offset=bev, offset_type='OFFSET',
                                      segments=2 if bev >= 0.035 else 1, profile=0.5,
                                      affect='EDGES', clamp_overlap=True)
                bevel_faces = res['faces']
        for f in t.faces:
            f.material_index = MI[mat]
            f.smooth = True
        t.faces.index_update()
        bidx = [f.index for f in bevel_faces]
        bmesh.ops.transform(t, matrix=self.stack[-1] @ m, verts=t.verts)
        bmesh.ops.recalc_face_normals(t, faces=t.faces)
        t.to_mesh(self.tmp)
        t.free()
        v0, f0 = len(self.bm.verts), len(self.bm.faces)
        self.bm.from_mesh(self.tmp)
        self.bm.verts.ensure_lookup_table()
        self.bm.faces.ensure_lookup_table()
        self.edge_faces.update(f0 + i for i in bidx)
        self.parts.append((v0, len(self.bm.verts), f0, len(self.bm.faces),
                           tint or (1.0, 1.0, 1.0), self.rng.uniform(-0.04, 0.04)))

    def _ok(self, lod):
        return self.lod in lod

    # --- primitives ---------------------------------------------------------------
    def box(self, size, loc, rot=(0, 0, 0), mat='paint', bev=0.0, tint=None, lod=(0, 1)):
        if not self._ok(lod):
            return
        t = bmesh.new()
        bmesh.ops.create_cube(t, size=1.0)
        bmesh.ops.scale(t, vec=Vector(size), verts=t.verts)
        self._commit(t, mat, mat4(loc, rot), bev, tint)

    def tbox(self, size, loc, top=(0.8, 0.8), shift=(0, 0), rot=(0, 0, 0), mat='paint', bev=0.0,
             tint=None, lod=(0, 1)):
        """Box whose top face is scaled by top=(sx, sy) and shifted by shift=(dx, dy)."""
        if not self._ok(lod):
            return
        t = bmesh.new()
        bmesh.ops.create_cube(t, size=1.0)
        for v in t.verts:
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
            if v.co.z > 0:
                v.co.x = v.co.x * top[0] + shift[0]
                v.co.y = v.co.y * top[1] + shift[1]
        self._commit(t, mat, mat4(loc, rot), bev, tint)

    def extrude(self, poly, depth, axis='x', offset=0.0, rot=(0, 0, 0), loc=(0, 0, 0), mat='paint',
                bev=0.0, tint=None, lod=(0, 1)):
        """Polygon extruded symmetrically along an axis. poly is (y, z) for 'x', (x, z) for 'y',
        (x, y) for 'z'. offset moves it along that axis."""
        if not self._ok(lod):
            return
        t = bmesh.new()
        h = depth / 2.0

        def p3(a, b, c):
            if axis == 'x':
                return (c + offset, a, b)
            if axis == 'y':
                return (a, c + offset, b)
            return (a, b, c + offset)

        lo = [t.verts.new(p3(a, b, -h)) for a, b in poly]
        hi = [t.verts.new(p3(a, b, h)) for a, b in poly]
        t.faces.new(lo)
        t.faces.new(list(reversed(hi)))
        n = len(poly)
        for i in range(n):
            j = (i + 1) % n
            t.faces.new((lo[i], lo[j], hi[j], hi[i]))
        bmesh.ops.recalc_face_normals(t, faces=t.faces)
        self._commit(t, mat, mat4(loc, rot), bev, tint)

    def cyl(self, r, depth, loc, axis='z', seg=16, r2=None, rot=None, mat='paint', bev=0.0,
            tint=None, lod=(0, 1)):
        if not self._ok(lod):
            return
        t = bmesh.new()
        bmesh.ops.create_cone(t, cap_ends=True, cap_tris=False, segments=self.seg(seg),
                              radius1=r, radius2=r if r2 is None else r2, depth=depth)
        if rot is None:
            rot = {'z': (0, 0, 0), 'x': (0, 90, 0), 'y': (-90, 0, 0)}[axis]
        self._commit(t, mat, mat4(loc, rot), bev, tint)

    def dome(self, rx, ry, h, loc, seg=24, rot=(0, 0, 0), mat='paint', bev=0.0, tint=None,
             lod=(0, 1)):
        """Upper half of an ellipsoid, flat base at loc. Built vertex by vertex (deterministic)."""
        if not self._ok(lod):
            return
        t = bmesh.new()
        u = self.seg(seg)
        rings = max(2, u // 4)
        grid = []
        for j in range(rings):
            phi = (math.pi / 2) * j / rings
            grid.append([t.verts.new((rx * math.cos(phi) * math.cos(2 * math.pi * i / u),
                                      ry * math.cos(phi) * math.sin(2 * math.pi * i / u),
                                      h * math.sin(phi))) for i in range(u)])
        top = t.verts.new((0, 0, h))
        for ra, rb in zip(grid, grid[1:]):
            for i in range(u):
                k = (i + 1) % u
                t.faces.new((ra[i], ra[k], rb[k], rb[i]))
        for i in range(u):
            t.faces.new((grid[-1][i], grid[-1][(i + 1) % u], top))
        t.faces.new(list(reversed(grid[0])))
        bmesh.ops.recalc_face_normals(t, faces=t.faces)
        self._commit(t, mat, mat4(loc, rot), bev, tint)

    def vault(self, r, length, loc, seg=16, mat='paint', bev=0.0, tint=None, lod=(0, 1)):
        """Half cylinder lying along X with its flat side down at loc (shelter vaults)."""
        n = self.seg(seg)
        poly = [(r * math.cos(math.pi * i / n), r * math.sin(math.pi * i / n)) for i in range(n + 1)]
        self.extrude(poly, length, axis='x', loc=loc, mat=mat, bev=bev, tint=tint, lod=lod)

    def loft(self, sections, seg=16, power=2.6, mat='paint', tint=None, lod=(0, 1)):
        """Rings along Y: sections are (y, rx, rz, zc). Superellipse cross-section."""
        if not self._ok(lod):
            return
        t = bmesh.new()
        n = self.seg(seg)
        rings = []
        for y, rx, rz, zc in sections:
            ring = []
            for i in range(n):
                a = 2 * math.pi * i / n
                c, s = math.cos(a), math.sin(a)
                x = rx * math.copysign(abs(c) ** (2 / power), c)
                z = zc + rz * math.copysign(abs(s) ** (2 / power), s)
                ring.append(t.verts.new((x, y, z)))
            rings.append(ring)
        for ra, rb in zip(rings, rings[1:]):
            for i in range(n):
                j = (i + 1) % n
                t.faces.new((ra[i], ra[j], rb[j], rb[i]))
        t.faces.new(rings[0])
        t.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(t, faces=t.faces)
        self._commit(t, mat, Matrix.Identity(4), 0.0, tint)

    def slab(self, p1, p2, width, thick, x=0.0, out=0.0, mat='paint', bev=0.0, tint=None,
             lod=(0, 1)):
        """Thin plate lying on the line p1 -> p2 in the YZ plane, pushed out along its normal."""
        dy, dz = p2[0] - p1[0], p2[1] - p1[1]
        ln = math.hypot(dy, dz)
        ny, nz = dz / ln, -dy / ln
        cy = (p1[0] + p2[0]) / 2 + ny * out
        cz = (p1[1] + p2[1]) / 2 + nz * out
        ang = math.degrees(math.atan2(dz, dy))
        self.box((width, ln, thick), (x, cy, cz), rot=(ang, 0, 0), mat=mat, bev=bev, tint=tint,
                 lod=lod)

    # --- compound parts -----------------------------------------------------------
    def wheel(self, r, w, loc, hub=0.55, seg=20):
        self.cyl(r, w, loc, axis='x', seg=seg, mat='metal', bev=min(0.05, r * 0.15))
        side = 1 if loc[0] > 0 else -1
        self.cyl(r * hub, w * 0.3, (loc[0] + side * w * 0.42, loc[1], loc[2]), axis='x', seg=seg,
                 mat='paint', bev=0.015)

    def track(self, x, width, y0, r0, y1, r1, wheels, wr, sprockets=True):
        """Track run as a stadium band with painted road wheels on its outer face."""
        n = 8 if self.lod == 0 else 4
        pts = []
        for i in range(n + 1):  # front arc, bottom -> top through +Y
            a = -math.pi / 2 + math.pi * i / n
            pts.append((y1 + r1 * math.cos(a), r1 + r1 * math.sin(a)))
        for i in range(n + 1):  # rear arc, top -> bottom through -Y
            a = math.pi / 2 + math.pi * i / n
            pts.append((y0 + r0 * math.cos(a), r0 + r0 * math.sin(a)))
        self.extrude(pts, width, axis='x', offset=x, mat='metal', bev=0.03)
        side = 1 if x > 0 else -1
        xo = x + side * (width / 2 + 0.02)
        for wy in wheels:
            self.cyl(wr, 0.1, (xo, wy, wr + 0.03), axis='x', seg=18, mat='paint', bev=0.025)
            self.cyl(wr * 0.35, 0.06, (xo + side * 0.06, wy, wr + 0.03), axis='x', seg=10,
                     mat='metal', lod=(0,))
        if sprockets:
            for yy, rr in ((y0, r0), (y1, r1)):
                self.cyl(rr * 0.8, 0.12, (xo, yy, rr), axis='x', seg=12, mat='metal', bev=0.02)
        if self.lod == 0:  # track shoes: ribs across the bottom run
            steps = int((y1 - y0) / 0.3)
            for i in range(steps + 1):
                yy = y0 + (y1 - y0) * i / steps
                self.box((width + 0.03, 0.07, 0.05), (x, yy, 0.02), mat='metal')

    # --- finish -------------------------------------------------------------------
    def finish(self, name, ao_dist, dust, final):
        bm = self.bm
        bmesh.ops.transform(bm, matrix=final, verts=bm.verts)
        bm.normal_update()
        bm.verts.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        scale = final.to_scale()[0]
        dist = ao_dist * scale
        tree = BVHTree.FromBMesh(bm)
        dirs = hemisphere(14)
        zmin = min(v.co.z for v in bm.verts)
        zmax = max(v.co.z for v in bm.verts)
        zr = max(1e-6, zmax - zmin)
        col = bm.loops.layers.float_color.new('Color')
        face_part = [None] * len(bm.faces)
        for p in self.parts:
            for i in range(p[2], p[3]):
                face_part[i] = p
        eps = 1e-4 * max(scale, 0.05) * 10
        for f in bm.faces:
            p = face_part[f.index]
            tint, jit = (p[4], p[5]) if p else ((1, 1, 1), 0.0)
            if f.material_index == MI['light']:
                for lp in f.loops:
                    lp[col] = (1.0, 1.0, 1.0, 1.0)
                continue
            fn = f.normal
            q = fn.to_track_quat('Z', 'Y')
            c = f.calc_center_median()
            worn = f.index in self.edge_faces
            for lp in f.loops:
                o = lp.vert.co.lerp(c, 0.12) + fn * eps
                hits = 0
                for d in dirs:
                    if tree.ray_cast(o, q @ d, dist)[0] is not None:
                        hits += 1
                occ = hits / len(dirs)
                v = 0.55 + jit
                if worn:
                    v = 1.0
                if fn.z > 0.7:
                    v += 0.06
                v *= 1.0 - 0.8 * occ
                rgb = Vector(tint) * min(1.0, max(0.2, v))
                if dust > 0 and f.material_index != MI['ground']:
                    k = dust * smooth(0.0, 1.0, 1.0 - (lp.vert.co.z - zmin) / (0.45 * zr))
                    rgb = Vector([a * (1 - k) + k * 0.5 * b for a, b in zip(rgb, DUST)])
                lp[col] = (rgb.x, rgb.y, rgb.z, 1.0)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        for m in MATS:
            me.materials.append(bpy.data.materials[m])
        me.set_sharp_from_angle(angle=math.radians(38))
        ca = me.color_attributes.get('Color')
        me.color_attributes.active_color = ca
        me.color_attributes.render_color_index = me.color_attributes.find('Color')
        bpy.data.meshes.remove(self.tmp)
        return me


def hemisphere(n):
    """Deterministic, cosine-weighted directions about +Z."""
    out = []
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        r = math.sqrt((i + 0.5) / n)
        a = i * golden
        out.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - r * r)))))
    return out


# =============================================================================================
# People: painted-miniature figures (owner, 3 Dec: "add people and motorcycles"). Heroic proportions, as
# wargaming figures are sculpted: a big head, thick limbs and a chunky rifle, so a 6-pixel figure still reads as a
# head, a body and a gun. Clothes take the faction paint (a darker chest rig over it); skin, head wrap, boots and
# the rifle's wood are `cloth` (colour in COLOR_0, never tinted). Metres, +Y forward, feet on z = 0, 1.8 m tall.
# =============================================================================================

SKIN = (1.0, 0.70, 0.50)
WRAP = (0.13, 0.12, 0.11)     # dark head wrap / cap
HEADWRAP = {'on': False, 'tints': [(0.5, 0.17, 0.14), (0.62, 0.56, 0.42), (0.2, 0.19, 0.17), (0.55, 0.5, 0.4)]}
BOOT = (0.08, 0.07, 0.065)
WOOD = (0.62, 0.36, 0.18)
BEARD = (0.16, 0.13, 0.11)


def along_z(p1, p2, hint=(0, 1, 0)):
    """Matrix at p1 whose +Z runs to p2 and whose +Y is as near `hint` as it can be."""
    p1, p2 = Vector(p1), Vector(p2)
    z = (p2 - p1).normalized()
    y = Vector(hint)
    if abs(y.normalized().dot(z)) > 0.98:
        y = Vector((0, 0, 1)) if abs(z.z) < 0.9 else Vector((0, 1, 0))
    y = (y - z * y.dot(z)).normalized()
    x = y.cross(z)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = p1
    return m


def limb(b, p1, p2, r, r2=None, mat='paint', tint=None, seg=10, lod=(0, 1)):
    """Tapered cylinder from p1 (radius r) to p2 (radius r2)."""
    ln = (Vector(p2) - Vector(p1)).length
    b.push(along_z(p1, p2))
    b.cyl(r, ln, (0, 0, ln / 2), seg=seg, r2=r if r2 is None else r2, mat=mat, tint=tint, lod=lod)
    b.pop()


def ball(b, r, loc, mat='paint', tint=None, seg=12, squash=1.0, lod=(0, 1)):
    b.dome(r, r, r * squash, loc, seg=seg, mat=mat, tint=tint, lod=lod)
    b.dome(r, r, r * squash, loc, seg=seg, rot=(180, 0, 0), mat=mat, tint=tint, lod=lod)


def rifle(b, grip, direction, up=(0, 0, 1)):
    """AK-pattern rifle, thickened: the pistol grip at `grip`, the barrel along `direction`."""
    d = Vector(direction).normalized()
    u = Vector(up)
    u = (u - d * u.dot(d)).normalized()
    x = d.cross(u)
    m = Matrix((x, d, u)).transposed().to_4x4()
    m.translation = Vector(grip)
    b.push(m)
    b.box((0.075, 0.44, 0.11), (0, 0.1, 0.09), mat='metal', bev=0.012)                  # receiver
    b.tbox((0.065, 0.34, 0.1), (0, -0.27, 0.06), top=(1.0, 0.8), rot=(-8, 0, 0), mat='cloth', tint=WOOD,
           bev=0.01)                                                                     # stock
    b.box((0.07, 0.24, 0.085), (0, 0.42, 0.09), mat='cloth', tint=WOOD, bev=0.01)        # handguard
    b.cyl(0.024, 0.42, (0, 0.74, 0.1), axis='y', seg=8, mat='metal')                     # barrel
    b.box((0.055, 0.09, 0.22), (0, 0.2, -0.04), rot=(22, 0, 0), mat='metal')             # magazine
    b.box((0.05, 0.06, 0.12), (0, 0.0, -0.02), rot=(-15, 0, 0), mat='metal', lod=(0,))  # pistol grip
    b.pop()


def figure(b, J):
    """A fighter from joint positions J (see the poses below)."""
    v = {k: Vector(p) for k, p in J.items() if not k.startswith('_')}
    seg = 10
    for s in ('L', 'R'):
        limb(b, v['hip' + s], v['knee' + s], 0.088, 0.072, seg=seg)                     # thigh
        ball(b, 0.072, v['knee' + s], seg=seg, lod=(0,))
        limb(b, v['knee' + s], v['ankle' + s], 0.07, 0.058, seg=seg)                     # shin
        # boot, pointing where the foot points (forward unless given)
        fwd = Vector(J.get('foot' + s, (0, 1, 0))).normalized()
        b.push(along_z(v['ankle' + s] - fwd * 0.06, v['ankle' + s] + fwd * 0.22, hint=(0, 0, 1)))
        b.tbox((0.12, 0.13, 0.28), (0, -0.01, 0.14), top=(0.9, 0.7), mat='cloth', tint=BOOT, bev=0.02)
        b.pop()
    # pelvis and torso along the spine, a chest rig over it
    pel, chest = v['pelvis'], v['chest']
    spine = (chest - pel).length
    b.push(along_z(pel, chest))
    b.tbox((0.34, 0.23, 0.22), (0, 0, 0.0), top=(1.05, 1.0), bev=0.03)
    b.tbox((0.36, 0.23, spine), (0, 0, spine / 2), top=(1.18, 1.08), bev=0.04)
    b.tbox((0.4, 0.29, spine * 0.55), (0, 0.005, spine * 0.62), top=(1.08, 1.0), tint=(0.62, 0.62, 0.62),
           bev=0.03)                                                                     # chest rig
    for x in (-0.1, 0.0, 0.1):                                                           # magazine pouches
        b.box((0.08, 0.06, 0.12), (x, 0.17, spine * 0.5), tint=(0.55, 0.55, 0.55), bev=0.01, lod=(0,))
    b.box((0.38, 0.25, 0.05), (0, 0, 0.1), mat='cloth', tint=BOOT, lod=(0,))            # belt
    b.pop()
    # neck and head: skin face, beard, dark wrap
    head = v['head']
    limb(b, chest, head, 0.06, 0.055, mat='cloth', tint=SKIN, seg=8)
    ball(b, 0.135, head, mat='cloth', tint=SKIN, seg=14, squash=1.1)
    b.dome(0.145, 0.15, 0.13, head + Vector((0, -0.01, 0.02)), seg=14, mat='cloth', tint=WRAP)
    look = Vector(J.get('look', (0, 1, 0))).normalized()
    if HEADWRAP['on']:
        # cover r06 geometry: a shemagh, not a ball: a wound band round the brow, a knot and a tail down the
        # back, a scarf at the neck (a cloth tint of its own so the head reads against the green)
        cl = HEADWRAP['tints'][int(sum(head) * 1000) % len(HEADWRAP['tints'])]
        back = Vector((-look.x, -look.y, 0)).normalized() if look.xy.length > 1e-6 else Vector((0, -1, 0))
        b.cyl(0.158, 0.05, head + Vector((0, 0, 0.035)), seg=14, mat='cloth', tint=cl, bev=0.012)   # brow band
        b.cyl(0.15, 0.04, head + Vector((0, 0, 0.085)), seg=14, r2=0.12, mat='cloth', tint=cl, bev=0.01)
        b.dome(0.125, 0.13, 0.07, head + Vector((0, 0, 0.1)), seg=14, mat='cloth', tint=cl)          # crown
        knot = head + back * 0.14 + Vector((0, 0, 0.0))
        ball(b, 0.045, knot, mat='cloth', tint=cl, seg=8)
        tail_top, tail_end = knot + Vector((0, 0, -0.02)), knot + back * 0.06 + Vector((0, 0, -0.26))
        limb(b, tail_top, tail_end, 0.065, 0.045, mat='cloth', tint=cl, seg=6)                        # tail
        neck = chest + (head - chest) * 0.35
        b.cyl(0.1, 0.07, neck, seg=12, r2=0.085, mat='cloth', tint=cl, bev=0.015)                   # scarf
    chin = head + look * 0.07 + Vector((0, 0, -0.075))
    b.push(along_z(chin - look * 0.04, chin + look * 0.05, hint=(0, 0, 1)))
    b.box((0.15, 0.09, 0.08), (0, 0, 0.04), mat='cloth', tint=BEARD, bev=0.02, lod=(0,))  # beard
    b.pop()
    # arms
    for s in ('L', 'R'):
        sh, el, ha = v['shoulder' + s], v['elbow' + s], v['hand' + s]
        ball(b, 0.08, sh, seg=seg)
        limb(b, sh, el, 0.068, 0.058, seg=seg)
        ball(b, 0.058, el, seg=seg, lod=(0,))
        limb(b, el, ha, 0.057, 0.048, seg=seg)
        ball(b, 0.055, ha, mat='cloth', tint=SKIN, seg=8)


def walker_joints():
    """Mid-stride, leaning into the walk, rifle held across the chest muzzle forward and up."""
    hand_r = Vector((0.1, 0.26, 1.06))
    d = Vector((-0.28, 1.0, 0.36)).normalized()
    return {
        'ankleL': (-0.12, 0.3, 0.09), 'kneeL': (-0.12, 0.2, 0.5), 'footL': (0, 1, -0.05),
        'ankleR': (0.12, -0.26, 0.13), 'kneeR': (0.12, -0.07, 0.5), 'footR': (0, 1, -0.35),
        'hipL': (-0.11, 0.0, 0.92), 'hipR': (0.11, 0.0, 0.92), 'pelvis': (0, 0.0, 0.94),
        'chest': (0, 0.09, 1.4), 'head': (0, 0.14, 1.62),
        'shoulderL': (-0.21, 0.08, 1.37), 'shoulderR': (0.21, 0.08, 1.37),
        'elbowR': (0.25, 0.06, 1.1), 'elbowL': (-0.24, 0.28, 1.12),
        'handR': tuple(hand_r), 'handL': tuple(hand_r + d * 0.36),
        '_rifle': (tuple(hand_r), tuple(d)),
    }


def guard_joints():
    """Standing on guard, feet apart, rifle at the low ready: muzzle forward and a little down."""
    hand_r = Vector((0.12, 0.2, 1.04))
    d = Vector((-0.22, 1.0, -0.3)).normalized()
    return {
        'ankleL': (-0.16, 0.02, 0.09), 'kneeL': (-0.14, 0.03, 0.5), 'footL': (-0.25, 1, 0),
        'ankleR': (0.16, -0.04, 0.09), 'kneeR': (0.14, -0.01, 0.5), 'footR': (0.3, 1, 0),
        'hipL': (-0.11, 0.0, 0.92), 'hipR': (0.11, 0.0, 0.92), 'pelvis': (0, 0.0, 0.94),
        'chest': (0, 0.03, 1.42), 'head': (0, 0.05, 1.64),
        'shoulderL': (-0.21, 0.03, 1.39), 'shoulderR': (0.21, 0.03, 1.39),
        'elbowR': (0.26, 0.02, 1.1), 'elbowL': (-0.22, 0.26, 1.12),
        'handR': tuple(hand_r), 'handL': tuple(hand_r + d * 0.36),
        '_rifle': (tuple(hand_r), tuple(d)),
    }


def gunner_joints():
    """Standing in a pickup's bed, both hands forward on the machine gun's spade grips (0.36 ahead, 0.96 up; the
    gunner is drawn 1.25 times the pickup's scale, like the riders, so he is not a speck behind the gun)."""
    return {
        'ankleL': (-0.15, 0.0, 0.09), 'kneeL': (-0.13, 0.06, 0.5),
        'ankleR': (0.15, -0.05, 0.09), 'kneeR': (0.13, 0.02, 0.5),
        'hipL': (-0.11, -0.02, 0.92), 'hipR': (0.11, -0.02, 0.92), 'pelvis': (0, -0.02, 0.94),
        'chest': (0, 0.07, 1.4), 'head': (0, 0.1, 1.62),
        'shoulderL': (-0.21, 0.06, 1.37), 'shoulderR': (0.21, 0.06, 1.37),
        'elbowL': (-0.25, 0.2, 1.08), 'elbowR': (0.25, 0.2, 1.08),
        'handL': (-0.09, 0.36, 0.96), 'handR': (0.09, 0.36, 0.96),
    }


def rider_joints():
    """Seated on the dual-sport motorcycle (its metres): hands on the grips, feet on the pegs, rifle on the back."""
    return {
        'hipL': (-0.12, -0.24, 1.08), 'hipR': (0.12, -0.24, 1.08), 'pelvis': (0, -0.26, 1.1),
        'kneeL': (-0.2, 0.12, 0.98), 'kneeR': (0.2, 0.12, 0.98),
        'ankleL': (-0.18, -0.08, 0.5), 'ankleR': (0.18, -0.08, 0.5),
        'chest': (0, -0.06, 1.58), 'head': (0, 0.0, 1.8), 'look': (0, 1, -0.15),
        'shoulderL': (-0.21, -0.06, 1.55), 'shoulderR': (0.21, -0.06, 1.55),
        'elbowL': (-0.33, 0.12, 1.36), 'elbowR': (0.33, 0.12, 1.36),
        'handL': (-0.33, 0.33, 1.21), 'handR': (0.33, 0.33, 1.21),
        '_rifle': ((-0.2, -0.3, 1.12), (0.62, 0.0, 0.78), (0, -1, 0)),
    }


def add_figure(b, joints):
    figure(b, joints)
    if '_rifle' in joints:
        rifle(b, *joints['_rifle'])


def build_walker(b):
    """A fighter on foot walking with a liberating column."""
    add_figure(b, walker_joints())


def build_guard(b):
    """A fighter standing on guard (the regime's defenders at a base's gate)."""
    add_figure(b, guard_joints())


# =============================================================================================
# Models. Each takes a Builder and adds parts, in metres (set pieces: scene units), +Y forward.
# Guns, barrels and small fittings are deliberately thickened: they must read at miniature size.
# =============================================================================================

def pickup_base(b):
    """Light pickup (Hilux class), shared by the technical and the rocket pickup."""
    for y in (1.62, -1.45):
        for x in (-0.8, 0.8):
            b.wheel(0.38, 0.28, (x, y, 0.38))
    b.box((1.0, 4.6, 0.2), (0, 0.1, 0.42), mat='metal')
    # bonnet and front wings
    b.extrude([(0.95, 0.55), (2.55, 0.55), (2.68, 0.72), (2.62, 0.95), (2.3, 1.05), (0.95, 1.12)],
              1.82, bev=0.045)
    # cab
    b.extrude([(-0.65, 0.55), (0.95, 0.55), (0.95, 1.12), (0.52, 1.74), (-0.52, 1.78), (-0.65, 1.7)],
              1.76, bev=0.045)
    b.slab((0.97, 1.15), (0.55, 1.71), 1.56, 0.03, out=0.012, mat='glass')
    for x in (-0.885, 0.885):
        b.box((0.03, 0.95, 0.4), (x, 0.08, 1.4), mat='glass')
        b.box((0.08, 0.95, 0.1), (x * 1.05, 1.62, 0.84), mat='paint', bev=0.02)   # wheel-arch lips
        b.box((0.08, 0.95, 0.1), (x * 1.05, -1.45, 0.84), mat='paint', bev=0.02)
        b.box((0.05, 0.16, 0.12), (x * 1.06, 0.82, 1.3), mat='paint', lod=(0,))  # mirrors
    b.box((1.3, 0.03, 0.3), (0, -0.665, 1.48), mat='glass')
    # bed
    b.box((1.8, 2.0, 0.24), (0, -1.65, 0.66), bev=0.02)
    for x in (-0.87, 0.87):
        b.box((0.06, 2.0, 0.42), (x, -1.65, 0.98), bev=0.02)
    b.box((1.8, 0.06, 0.42), (0, -0.68, 0.98), bev=0.02)
    b.box((1.8, 0.06, 0.42), (0, -2.62, 0.98), bev=0.02)
    # bumpers, grille, lights
    b.box((1.88, 0.14, 0.18), (0, 2.68, 0.62), mat='metal', bev=0.03)
    b.box((1.1, 0.04, 0.18), (0, 2.665, 0.84), mat='metal')
    b.box((1.8, 0.12, 0.12), (0, -2.7, 0.6), mat='metal', bev=0.02)
    for x in (-0.66, 0.66):
        b.box((0.3, 0.05, 0.13), (x, 2.655, 0.86), mat='light')
    for x in (-0.84, 0.84):
        b.box((0.09, 0.05, 0.2), (x, -2.66, 0.98), mat='light')


def build_technical(b):
    pickup_base(b)
    # heavy machine gun (DShK class) on a pedestal in the bed, firing over the cab
    b.cyl(0.07, 1.05, (0, -1.5, 1.28), seg=10, mat='metal')
    b.box((0.22, 0.32, 0.16), (0, -1.45, 1.84), mat='metal', bev=0.02)
    b.box((0.18, 0.85, 0.2), (0, -1.38, 1.98), mat='metal', bev=0.02)
    b.cyl(0.05, 1.35, (0, -0.32, 2.0), axis='y', seg=10, mat='metal')
    b.cyl(0.08, 0.16, (0, 0.38, 2.0), axis='y', seg=10, mat='metal', bev=0.015)
    b.box((0.8, 0.035, 0.5), (0, -1.0, 2.02), bev=0.012)                 # gun shield
    b.box((0.18, 0.24, 0.18), (0.2, -1.4, 1.92), mat='paint', bev=0.015)  # ammunition box
    b.cyl(0.03, 0.22, (0, -1.85, 1.98), axis='x', seg=8, mat='metal', lod=(0,))  # spade grips
    b.box((0.32, 0.3, 0.2), (0.45, -2.15, 0.9), bev=0.02, lod=(0,))    # stowage in the bed
    # the gunner, standing in the bed behind the gun with his hands on its spade grips
    b.push(mat4((0, -2.3, 0.78), scale=(1.25, 1.25, 1.25)))
    figure(b, gunner_joints())
    b.pop()


def build_rocket_pickup(b):
    pickup_base(b)
    # multiple rocket launcher pod (107 mm class, 3 x 4 tubes) on a turntable, elevated forward
    b.cyl(0.42, 0.12, (0, -1.6, 0.84), seg=16, mat='metal', bev=0.02)
    b.box((0.5, 0.5, 0.35), (0, -1.6, 1.05), bev=0.03)
    b.push(mat4((0, -1.55, 1.42), (14, 0, 0)))
    for r in range(3):
        for c in range(4):
            b.cyl(0.075, 1.5, ((c - 1.5) * 0.18, 0, (r - 1) * 0.17), axis='y', seg=10, mat='metal')
    b.box((0.82, 1.3, 0.04), (0, 0, 0.27), bev=0.01)
    b.box((0.82, 1.3, 0.04), (0, 0, -0.27), bev=0.01)
    for x in (-0.41, 0.41):
        b.box((0.04, 1.3, 0.58), (x, 0, 0), bev=0.01)
    b.box((0.86, 0.06, 0.6), (0, -0.4, 0), bev=0.01)
    b.box((0.86, 0.06, 0.6), (0, 0.4, 0), bev=0.01)
    b.pop()


def build_armoured_car(b):
    """Generic 4x4 armoured car / MRAP (SDF, SFA)."""
    for y in (1.85, -1.75):
        for x in (-0.98, 0.98):
            b.wheel(0.52, 0.38, (x, y, 0.52))
    b.tbox((1.5, 4.6, 0.32), (0, 0, 0.56), top=(1.35, 1.0), mat='metal', bev=0.03)  # V-hull
    b.extrude([(-2.9, 0.72), (2.5, 0.72), (2.95, 1.1), (2.9, 1.48), (1.62, 1.72), (1.16, 2.32),
               (-2.82, 2.38), (-2.95, 2.18)], 2.2, bev=0.06)
    for x in (-0.48, 0.48):
        b.slab((1.64, 1.77), (1.2, 2.28), 0.86, 0.03, x=x, out=0.015, mat='glass')
    for x in (-1.105, 1.105):
        for y in (0.75, -0.25):
            b.box((0.03, 0.52, 0.3), (x, y, 1.95), mat='glass')
        for y in (1.85, -1.75):
            b.tbox((0.18, 1.3, 0.16), (x * 1.02, y, 1.12), top=(1, 0.8), bev=0.03)  # arches
    b.box((1.0, 0.06, 1.15), (0, -2.98, 1.55), bev=0.03)                         # rear door
    b.box((2.0, 0.16, 0.2), (0, 2.98, 0.82), mat='metal', bev=0.03)
    b.box((1.2, 0.04, 0.26), (0, 2.93, 1.26), mat='metal')
    for x in (-0.78, 0.78):
        b.box((0.24, 0.05, 0.14), (x, 2.93, 1.3), mat='light')
        b.box((0.08, 0.05, 0.16), (x * 1.3, -2.97, 1.0), mat='light')
    b.cyl(0.42, 0.25, (0, -3.1, 1.25), axis='y', seg=18, mat='metal', bev=0.03, lod=(0,))
    # roof gun ring with shield and machine gun
    b.cyl(0.55, 0.14, (0, -0.4, 2.45), seg=18, bev=0.02)
    b.box((0.9, 0.05, 0.42), (0, 0.05, 2.72), bev=0.012)
    for x in (-0.47, 0.47):
        b.box((0.05, 0.45, 0.38), (x, -0.18, 2.7), rot=(0, 0, 25 if x < 0 else -25), bev=0.012)
    b.box((0.16, 0.6, 0.18), (0, -0.3, 2.68), mat='metal', bev=0.015)
    b.cyl(0.045, 1.1, (0, 0.5, 2.7), axis='y', seg=10, mat='metal')
    b.box((0.25, 0.25, 0.08), (0.75, -2.4, 2.42), mat='metal', lod=(0,))       # antenna base
    b.cyl(0.02, 1.4, (0.75, -2.4, 3.1), seg=6, mat='metal', lod=(0,))


def build_bmp1(b):
    b.track(1.29, 0.36, -2.85, 0.33, 2.5, 0.36, [1.95 - i * 0.86 for i in range(6)], 0.31)
    b.track(-1.29, 0.36, -2.85, 0.33, 2.5, 0.36, [1.95 - i * 0.86 for i in range(6)], 0.31)
    # boat-shaped hull: long, very shallow upper glacis to a sharp nose
    b.extrude([(-3.3, 0.42), (2.3, 0.42), (3.37, 0.92), (1.0, 1.44), (-2.4, 1.58), (-3.35, 1.3)],
              2.22, bev=0.05)
    for x in (-1.29, 1.29):
        b.box((0.4, 5.9, 0.04), (x, -0.2, 0.8), bev=0.01)            # track guards
    for k in (0.25, 0.45, 0.65):                                       # ribbed glacis
        y = 3.37 + (1.0 - 3.37) * k
        z = 0.92 + (1.44 - 0.92) * k
        b.box((2.0, 0.08, 0.05), (0, y, z + 0.03), rot=(-math.degrees(math.atan2(0.52, 2.37)), 0, 0),
              bev=0.01)
    b.box((0.25, 0.05, 0.12), (-0.8, 3.0, 1.06), mat='light')
    b.box((0.25, 0.05, 0.12), (0.8, 3.0, 1.06), mat='light')
    b.box((0.28, 0.08, 0.1), (-0.55, 1.6, 1.38), mat='glass')          # driver's periscopes
    # small conical turret set forward of the troop hatches
    b.cyl(1.0, 0.5, (0, 0.3, 1.72), seg=20, r2=0.72, bev=0.04)
    b.cyl(0.24, 0.16, (-0.35, 0.0, 2.04), seg=12, bev=0.02)             # hatch
    b.box((0.2, 0.1, 0.12), (0.3, 0.8, 1.95), mat='glass')              # sight
    b.box((0.26, 0.4, 0.26), (0, 1.1, 1.78), bev=0.03)                  # mantlet
    b.cyl(0.09, 2.1, (0, 2.3, 1.78), axis='y', seg=12)                  # 73 mm gun
    b.cyl(0.12, 0.25, (0, 3.3, 1.78), axis='y', seg=12, bev=0.02)
    b.box((0.08, 0.9, 0.06), (0, 1.55, 2.0), mat='metal')               # missile rail
    b.cyl(0.09, 0.8, (0, 1.6, 2.1), axis='y', seg=10)                   # Malyutka missile
    b.cyl(0.09, 0.2, (0, 2.1, 2.1), axis='y', seg=10, r2=0.0, rot=(-90, 0, 0))
    b.cyl(0.08, 0.12, (0.62, 0.55, 1.98), axis='y', seg=10, mat='light')  # searchlight
    # troop compartment roof hatches and rear doors
    for x in (-0.45, 0.45):
        for y in (-1.15, -2.15):
            b.box((0.62, 0.8, 0.05), (x, y, 1.58 + (y + 1.15) * -0.04), bev=0.012)
        b.box((0.66, 0.07, 0.75), (x, -3.36, 0.86), bev=0.02)
    b.cyl(0.03, 1.2, (0.9, -0.6, 2.15), seg=6, mat='metal', lod=(0,))  # antenna


def build_t55(b):
    wheels = [2.2, 1.0, 0.0, -1.0, -2.0]   # the T-54/55 gap between the first and second wheels
    b.track(1.37, 0.58, -2.95, 0.42, 2.85, 0.45, wheels, 0.41)
    b.track(-1.37, 0.58, -2.95, 0.42, 2.85, 0.45, wheels, 0.41)
    b.extrude([(-3.1, 0.42), (2.55, 0.42), (3.15, 0.92), (2.15, 1.45), (-2.95, 1.48), (-3.12, 1.15)],
              2.16, bev=0.05)
    for x in (-1.38, 1.38):
        b.box((0.64, 6.0, 0.04), (x, -0.05, 0.98), bev=0.01)           # fenders
        b.slab((2.9, 0.98), (3.25, 0.82), 0.64, 0.04, x=x, bev=0.01)   # front mudguards
    for y in (0.6, -0.3, -1.2):                                          # fender tanks and bins
        b.box((0.5, 0.78, 0.36), (1.38, y, 1.18), bev=0.04)
    b.box((0.5, 1.2, 0.3), (-1.38, -0.8, 1.15), bev=0.04)
    for x in (-0.5, 0.5):                                                # engine deck grilles
        b.box((0.7, 1.1, 0.04), (x, -2.1, 1.48), mat='metal', bev=0.01)
    for x in (-0.55, 0.55):                                              # rear fuel drums
        b.cyl(0.3, 0.95, (x, -3.42, 1.18), axis='x', seg=16, bev=0.03)
        b.box((0.06, 0.2, 0.62), (x * 1.9, -3.25, 1.12), mat='metal', lod=(0,))
    for x in (-0.75, 0.75):
        b.cyl(0.09, 0.08, (x, 2.62, 1.3), axis='y', seg=10, mat='light')  # headlights
    b.box((0.3, 0.1, 0.1), (-0.6, 2.25, 1.5), mat='glass')               # driver's periscope
    # the round "frying pan" turret, well forward
    b.dome(1.12, 1.2, 0.82, (0, 0.55, 1.46), seg=28, bev=0.0)
    b.tbox((0.8, 0.38, 0.55), (0, 1.72, 1.88), top=(0.8, 0.8), bev=0.08)   # mantlet
    b.cyl(0.1, 4.1, (0, 3.9, 1.92), axis='y', seg=14)                       # 100 mm gun
    b.cyl(0.15, 0.55, (0, 5.25, 1.92), axis='y', seg=14, bev=0.03)          # bore evacuator
    b.cyl(0.12, 0.12, (0, 5.92, 1.92), axis='y', seg=14, bev=0.02)
    b.cyl(0.3, 0.2, (-0.45, 0.25, 2.25), seg=16, bev=0.03)                 # commander's cupola
    b.box((0.12, 0.12, 0.08), (-0.45, 0.52, 2.33), mat='glass')
    b.cyl(0.28, 0.08, (0.45, 0.25, 2.2), seg=14, bev=0.02)                 # loader's hatch
    b.box((0.12, 0.7, 0.12), (0.45, 0.3, 2.42), mat='metal')                # AA machine gun
    b.cyl(0.04, 0.8, (0.45, 0.95, 2.42), axis='y', seg=8, mat='metal')
    b.cyl(0.15, 0.32, (0.62, 1.55, 2.05), axis='y', seg=14, bev=0.02)       # IR searchlight
    b.cyl(0.12, 0.04, (0.62, 1.72, 2.05), axis='y', seg=14, mat='light')
    b.cyl(0.08, 0.3, (-0.7, -0.45, 1.95), axis='x', seg=8, lod=(0,))      # vent dome
    b.cyl(0.025, 1.3, (0.5, -0.4, 2.65), seg=6, mat='metal', lod=(0,))    # antenna


def build_t72(b):
    wheels = [2.45 - i * 1.01 for i in range(6)]
    b.track(1.48, 0.58, -3.25, 0.36, 3.1, 0.38, wheels, 0.36)
    b.track(-1.48, 0.58, -3.25, 0.36, 3.1, 0.38, wheels, 0.36)
    b.extrude([(-3.4, 0.42), (2.75, 0.42), (3.48, 0.9), (2.2, 1.48), (-3.3, 1.5), (-3.45, 1.2)],
              2.36, bev=0.05)
    b.box((2.5, 0.16, 0.26), (0, 3.45, 0.62), mat='metal', bev=0.03)       # dozer blade
    for x in (-1.5, 1.5):
        b.box((0.66, 6.6, 0.04), (x, -0.08, 0.84), bev=0.01)               # fenders
        b.box((0.04, 6.4, 0.3), (x * 1.21, -0.1, 0.7), mat='metal', bev=0.01)  # rubber skirt
    for r in range(2):                                                      # glacis ERA rows
        y = 3.2 - r * 0.42
        z = 0.92 + (3.48 - y) * 0.45 + 0.08
        for c in range(6):
            b.box((0.36, 0.34, 0.1), ((c - 2.5) * 0.38, y, z), rot=(-24, 0, 0), bev=0.015)
    for x in (-0.55, 0.55):                                                 # engine deck grilles
        b.box((0.8, 1.3, 0.04), (x, -2.35, 1.5), mat='metal', bev=0.01)
    for x in (-0.6, 0.6):
        b.cyl(0.32, 0.95, (x, -3.72, 1.2), axis='x', seg=16, bev=0.03)     # rear fuel drums
    b.box((0.26, 0.1, 0.12), (-0.95, 2.95, 1.25), mat='light')
    b.box((0.26, 0.1, 0.12), (0.95, 2.95, 1.25), mat='light')
    # low, wide cast turret (drawn about the hull centre, then moved forward and widened)
    b.push(mat4((0, 0.3, 0), scale=(1.12, 1.12, 1.0)))
    b.dome(1.22, 1.15, 0.68, (0, 0.3, 1.48), seg=24)
    for k in range(9):                                                     # Kontakt ERA bricks
        a = math.radians(-64 + k * 16)
        r = 1.08
        b.box((0.36, 0.2, 0.2), (math.sin(a) * r, 0.3 + math.cos(a) * r, 1.72),
              rot=(0, 0, -math.degrees(a)), bev=0.015)
    for k in range(4):
        b.box((0.32, 0.3, 0.08), ((k - 1.5) * 0.36, 0.95, 2.05), rot=(-12, 0, 0), bev=0.012)
    b.box((1.5, 0.45, 0.42), (0, -0.95, 1.72), bev=0.04)                     # turret bin
    b.cyl(0.09, 1.5, (0, -0.72, 2.0), axis='x', seg=10, bev=0.015)           # snorkel
    b.cyl(0.32, 0.16, (-0.5, 0.1, 2.18), seg=16, bev=0.03)                   # cupola
    b.box((0.13, 0.75, 0.13), (-0.5, 0.25, 2.38), mat='metal')               # NSVT
    b.cyl(0.04, 0.9, (-0.5, 0.95, 2.38), axis='y', seg=8, mat='metal')
    b.box((0.12, 0.12, 0.1), (0.45, 0.6, 2.18), mat='glass')                  # gunner's sight
    b.cyl(0.14, 0.3, (0.62, 1.3, 2.0), axis='y', seg=14, bev=0.02)           # IR searchlight
    b.cyl(0.11, 0.04, (0.62, 1.46, 2.0), axis='y', seg=14, mat='light')
    b.cyl(0.025, 1.3, (-0.2, -0.5, 2.6), seg=6, mat='metal', lod=(0,))       # antenna
    b.pop()
    b.tbox((0.8, 0.34, 0.44), (0, 2.0, 1.82), top=(0.85, 0.85), bev=0.06)    # mantlet
    b.cyl(0.1, 4.5, (0, 4.15, 1.86), axis='y', seg=14)                       # 125 mm gun
    for y in (2.6, 4.9, 5.8):                                                # thermal sleeve
        b.cyl(0.125, 0.12, (0, y, 1.86), axis='y', seg=14, lod=(0,))
    b.cyl(0.165, 0.6, (0, 3.6, 1.86), axis='y', seg=14, bev=0.03)            # fume extractor


def build_artillery(b):
    """122 mm towed howitzer (D-30 class) in its firing position, inside a low earth berm."""
    b.cyl(0.45, 0.3, (0, 0, 0.15), seg=16, mat='metal', bev=0.03)
    for deg in (60, 180, 300):                                    # three-leg split trail
        a = math.radians(deg)
        d = Vector((-math.sin(a), math.cos(a), 0))
        b.tbox((0.24, 2.6, 0.2), tuple(d * 1.35 + Vector((0, 0, 0.14))), top=(0.9, 1.0),
               rot=(0, 0, deg), bev=0.03)
        b.box((0.45, 0.06, 0.3), tuple(d * 2.62 + Vector((0, 0, 0.12))), rot=(0, 0, deg),
              mat='metal', bev=0.01)
    for x in (-0.85, 0.85):                                       # wheels, raised off the ground
        b.wheel(0.45, 0.26, (x, 0.25, 0.62))
    b.box((0.95, 0.85, 0.4), (0, 0, 0.55), bev=0.04)
    b.box((0.7, 0.5, 0.4), (0, 0.1, 0.92), bev=0.04)
    # elevated cradle: barrel, recuperator above it, breech, multi-baffle muzzle brake
    b.push(mat4((0, 0.1, 1.15), (9, 0, 0)))
    b.box((0.36, 2.0, 0.32), (0, 0.4, 0), bev=0.04)
    b.cyl(0.1, 2.1, (0, 0.5, 0.27), axis='y', seg=12, bev=0.02)
    b.cyl(0.1, 3.9, (0, 3.1, 0), axis='y', seg=14)
    b.box((0.4, 0.55, 0.4), (0, -0.8, 0), bev=0.04)
    b.box((0.3, 0.5, 0.26), (0, 5.15, 0), bev=0.03)
    b.cyl(0.17, 0.22, (0, 5.05, 0), axis='y', seg=14, bev=0.02)
    b.pop()
    for x in (-0.5, 0.5):                                         # shield
        b.box((0.78, 0.04, 0.85), (x, 0.82, 1.2), rot=(-8, 0, 0), bev=0.012)
    b.box((1.9, 0.04, 0.22), (0, 0.84, 0.72), bev=0.01)
    b.box((0.14, 0.18, 0.14), (-0.42, 0.6, 1.5), mat='glass')     # sight
    b.box((0.06, 0.06, 0.06), (-0.42, 0.68, 1.62), mat='light')   # sight lamp
    # ammunition crates by the rear trail
    for i, (x, y, rz) in enumerate(((0.7, -1.9, 10), (1.05, -1.6, -5), (0.85, -2.25, 30))):
        b.box((0.7, 0.32, 0.22), (x, y, 0.11), rot=(0, 0, rz), bev=0.02)
    b.box((0.7, 0.32, 0.22), (0.88, -1.78, 0.33), rot=(0, 0, 4), bev=0.02, lod=(0,))
    # low horseshoe berm, open at the back
    n = 9 if b.lod == 0 else 5
    for i in range(n):
        a = math.radians(-120 + 240 * i / (n - 1))
        r = 3.3
        b.tbox((2.1 if b.lod == 0 else 3.9, 0.9, 0.5), (math.sin(a) * r, math.cos(a) * r, 0.25),
               top=(0.85, 0.35), rot=(0, 0, -math.degrees(a)), mat='ground', tint=EARTH, bev=0.08)


def build_motorcycle(b):
    """Dual-sport (enduro) motorcycle: 21/18-inch knobby tyres, long-travel forks, high front fender, slim tank,
    long narrow seat, high exhaust, upswept tail, and its rider. Tyres and tubes are thickened a little,
    and the whole bike is drawn at 1.5 times the vehicle scale (MODELS), so it survives at miniature size."""
    def tube(p1, p2, r, x=0.0, mat='metal', seg=10, lod=(0, 1)):
        dy, dz = p2[0] - p1[0], p2[1] - p1[1]
        ln = math.hypot(dy, dz)
        ang = math.degrees(math.atan2(-dy, dz))
        b.cyl(r, ln, (x, (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2), seg=seg, rot=(ang, 0, 0), mat=mat, lod=lod)

    # wheels: knobby tyre, painted rim, hub; front 21-inch, rear 18-inch with a wider tyre
    for y, r, w in ((0.76, 0.36, 0.13), (-0.72, 0.34, 0.16)):
        b.cyl(r, w, (0, y, r), axis='x', seg=24, mat='metal', bev=0.02)
        b.cyl(r * 0.72, w + 0.006, (0, y, r), axis='x', seg=20, mat='paint', bev=0.008)
        b.cyl(0.06, w + 0.05, (0, y, r), axis='x', seg=10, mat='metal')
        n = 30
        for i in range(n):                                        # knobs round the tread, staggered
            a = 2 * math.pi * i / n
            for x in ((-w * 0.25, w * 0.25) if i % 2 else (0.0,)):
                b.box((w * 0.45, 0.032, 0.02), (x, y + math.sin(a) * (r + 0.004), r + math.cos(a) * (r + 0.004)),
                      rot=(-math.degrees(a), 0, 0), mat='metal', lod=(0,))
    b.cyl(0.13, 0.012, (-0.085, 0.76, 0.36), axis='x', seg=16, mat='metal', lod=(0,))  # front brake disc
    # long-travel forks (raked 27 degrees), triple clamps, handlebar with hand guards
    for x in (-0.1, 0.1):
        tube((0.76, 0.36), (0.38, 1.12), 0.036, x=x, seg=12)
        tube((0.72, 0.44), (0.62, 0.64), 0.046, x=x, mat='paint', seg=12)   # fork guards
    for y, z in ((0.43, 1.0), (0.39, 1.09)):
        b.box((0.27, 0.08, 0.04), (0, y, z), rot=(27, 0, 0), mat='metal', bev=0.01)
    b.cyl(0.02, 0.84, (0, 0.33, 1.18), axis='x', seg=10, mat='metal')
    for x in (-0.36, 0.36):
        b.box((0.1, 0.14, 0.07), (x, 0.36, 1.19), rot=(0, 0, -12 if x < 0 else 12), mat='paint', bev=0.015)
    b.box((0.1, 0.05, 0.06), (0, 0.36, 1.14), mat='glass')                   # instruments
    for x in (-0.26, 0.26):                                                   # mirrors
        b.cyl(0.008, 0.16, (x, 0.32, 1.27), seg=6, mat='metal', lod=(0,))
        b.box((0.08, 0.015, 0.05), (x, 0.32, 1.36), mat='glass', lod=(0,))
    # number-plate headlight on the forks
    b.box((0.21, 0.05, 0.25), (0, 0.55, 1.0), rot=(27, 0, 0), mat='paint', bev=0.015)
    b.box((0.1, 0.02, 0.07), (0, 0.585, 0.99), rot=(27, 0, 0), mat='light')
    # high front fender, well clear of the tyre
    b.extrude([(1.1, 0.87), (0.96, 0.925), (0.76, 0.945), (0.56, 0.93), (0.42, 0.88),
               (0.42, 0.85), (0.56, 0.9), (0.76, 0.915), (0.96, 0.895), (1.08, 0.845)],
              0.17, axis='x', bev=0.008)
    # frame, engine, skid plate, swingarm, rear shock
    for x in (-0.07, 0.07):
        tube((0.38, 1.0), (-0.12, 0.86), 0.026, x=x)
        tube((-0.12, 0.86), (-0.14, 0.42), 0.026, x=x)
    tube((0.38, 0.98), (0.22, 0.42), 0.03)                                    # down tube
    b.box((0.2, 0.38, 0.3), (0, 0.04, 0.48), mat='metal', bev=0.03)           # crankcase
    b.box((0.17, 0.16, 0.2), (0, 0.13, 0.7), rot=(20, 0, 0), mat='metal', bev=0.025)  # cylinder
    b.box((0.2, 0.4, 0.025), (0, 0.04, 0.31), rot=(4, 0, 0), mat='metal', bev=0.008)  # skid plate
    for x in (-0.09, 0.09):
        b.slab((-0.14, 0.44), (-0.72, 0.34), 0.03, 0.07, x=x, mat='metal', bev=0.01)
    tube((-0.2, 0.86), (-0.3, 0.5), 0.034, mat='paint', seg=10)               # shock spring
    for x in (-0.16, 0.16):                                                   # footpegs
        b.box((0.08, 0.05, 0.025), (x, -0.06, 0.4), mat='metal', lod=(0,))
    # slim tank and radiator shrouds
    b.extrude([(0.4, 1.0), (0.3, 1.09), (0.06, 1.06), (-0.08, 0.98), (-0.02, 0.86), (0.34, 0.86)],
              0.25, axis='x', bev=0.02)
    for x in (-0.15, 0.15):
        b.extrude([(0.44, 0.99), (0.22, 1.02), (0.05, 0.74), (0.32, 0.66)], 0.03, axis='x', offset=x,
                  bev=0.01)
    # long narrow seat, side number boards, upswept tail with its lamp and plate
    b.extrude([(0.1, 1.0), (-0.12, 0.985), (-0.72, 0.995), (-0.78, 0.95), (-0.58, 0.92), (0.0, 0.93)],
              0.2, axis='x', mat='metal', bev=0.02)
    for x in (-0.11, 0.11):
        b.extrude([(-0.12, 0.92), (-0.56, 0.93), (-0.5, 0.72), (-0.18, 0.68)], 0.025, axis='x', offset=x,
                  bev=0.008)
    b.extrude([(-0.56, 0.94), (-1.1, 1.01), (-1.12, 0.975), (-0.6, 0.875)], 0.17, axis='x', bev=0.01)
    b.box((0.07, 0.02, 0.035), (0, -1.08, 0.97), mat='light')
    b.box((0.15, 0.012, 0.1), (0, -1.04, 0.87), rot=(-20, 0, 0), mat='paint', bev=0.004, lod=(0,))
    # high exhaust on the right: header from the cylinder, muffler under the tail
    tube((0.2, 0.66), (0.0, 0.55), 0.024, x=0.12, lod=(0,))
    tube((0.0, 0.55), (-0.3, 0.8), 0.026, x=0.13)
    b.cyl(0.05, 0.42, (0.14, -0.52, 0.86), axis='y', seg=12, rot=(-90 + 12, 0, 0), mat='metal', bev=0.01)
    # the rider (people allowed since 3 Dec): part of the bike, so every bike has one at no extra draw call
    add_figure(b, rider_joints())


def build_shaheen(b):
    """Small fixed-wing loitering drone: slim fuselage, high straight wing, V-tail, pusher prop."""
    b.loft([(0.82, 0.02, 0.02, 0.0), (0.7, 0.08, 0.09, 0.0), (0.45, 0.11, 0.12, 0.01),
            (0.0, 0.11, 0.12, 0.01), (-0.5, 0.08, 0.08, 0.02), (-0.78, 0.045, 0.045, 0.02)],
           seg=14, power=2.2)
    b.extrude([(-1.2, 0.02), (1.2, 0.02), (1.2, 0.24), (-1.2, 0.24)], 0.04, axis='z',
              offset=0.13, mat='paint', bev=0.012)
    for s in (-1, 1):                                                   # V-tail
        b.push(mat4((0, 0, 0.06), (0, s * 42, 0)))
        b.extrude([(-0.56, 0.0), (-0.78, 0.0), (-0.84, 0.3), (-0.68, 0.3)], 0.025, axis='x',
                  mat='paint', bev=0.008)
        b.pop()
        b.box((0.05, 0.05, 0.03), (s * 1.2, 0.13, 0.13), mat='light')   # wingtip lights
    b.cyl(0.03, 0.06, (0, -0.81, 0.02), axis='y', seg=8, mat='metal')
    for rz in (0, 90):                                                  # pusher propeller
        b.box((0.46, 0.012, 0.045), (0, -0.85, 0.02), rot=(0, rz, 0), mat='metal')
    b.dome(0.06, 0.06, 0.06, (0, 0.55, -0.09), seg=12, rot=(180, 0, 0), mat='glass')  # camera
    b.box((0.03, 0.4, 0.08), (0, 0.15, -0.14), mat='paint', lod=(0,))  # warhead fairing


def jet_parts(b, detail=True, sweep=64.0):
    """Su-24 'Fencer' strike jet, original build, metres (length 22.5 m without the probe). What makes it read as a
    Su-24 from the board: a wide, blunt, slightly drooped nose (the crew sit side by side) under a broad two-pane
    canopy; a flat-topped body made of two big slab-sided intake trunks with rectangular mouths and splitter plates;
    small fixed gloves with long, narrow swing wings swept back (``sweep``, leading edge, degrees from the span line);
    one tall swept fin with a long dorsal fillet; low all-moving tailplanes; two nozzles side by side. Plain paint, a
    light dielectric radome, no roundels or markings."""
    RADOME = (0.66, 0.66, 0.63)
    # nose and cockpit: wide and shallow, the tip a little below the body line
    b.loft([(11.3, 0.2, 0.15, 0.13), (11.1, 0.52, 0.4, 0.17), (10.5, 0.88, 0.64, 0.25),
            (9.6, 1.08, 0.76, 0.32), (8.9, 1.2, 0.84, 0.38)], seg=20, power=2.3, mat='cloth', tint=RADOME)
    b.loft([(8.9, 1.2, 0.84, 0.38), (7.6, 1.34, 0.92, 0.44), (6.0, 1.36, 0.95, 0.48),
            (4.6, 1.2, 0.9, 0.48), (2.0, 1.05, 0.85, 0.46), (-4.0, 1.0, 0.82, 0.44),
            (-9.0, 0.95, 0.75, 0.44), (-10.6, 0.85, 0.66, 0.44)], seg=20, power=3.4)
    b.box((0.04, 0.06, 0.06), (0, 8.95, 0.38), mat='metal', lod=(0,))                  # radome seam
    # side-by-side canopy: a broad low glass hood with a centre frame, faired into the spine behind it
    b.dome(0.98, 1.75, 0.5, (0, 6.2, 1.2), seg=20, mat='glass')
    b.box((0.09, 3.3, 0.1), (0, 6.15, 1.66), mat='paint', lod=(0,))                      # centre frame
    b.loft([(5.4, 0.8, 0.38, 1.2), (3.6, 0.7, 0.3, 1.2), (-2.0, 0.55, 0.22, 1.16),
            (-6.0, 0.45, 0.16, 1.12)], seg=12, power=2.6)                               # spine
    # the intake trunks: rectangular mouths just behind the cockpit, running back as the engine bays
    for s in (-1, 1):
        trunk = [(1.06, 4.62), (2.16, 4.62), (2.16, -3.2), (1.82, -10.5), (1.06, -10.5)]
        b.extrude([(s * x, y) for x, y in trunk], 1.45, axis='z', offset=0.36, bev=0.06)
        b.box((0.82, 0.12, 1.18), (s * 1.66, 4.62, 0.36), mat='metal')                    # mouth (dark)
        b.box((0.08, 0.9, 1.5), (s * 1.04, 4.9, 0.36), mat='paint', bev=0.02)            # splitter plate
        b.cyl(0.6, 0.8, (s * 0.82, -10.85, 0.36), axis='y', seg=16, r2=0.52, mat='metal', bev=0.03)
        b.cyl(0.44, 0.04, (s * 0.82, -11.27, 0.36), axis='y', seg=16, mat='light')         # glow
    b.box((2.2, 14.6, 0.1), (0, -3.2, 1.03), bev=0.03)                                   # flat top deck
    b.cyl(0.32, 1.4, (0, -11.1, 0.95), axis='y', seg=12, r2=0.16, mat='paint')            # tail cone
    # fixed gloves and the swing wings (pivot inside the glove), high on the shoulder
    glove = [(2.0, 0.6), (3.25, -2.2), (3.25, -3.4), (2.0, -4.0)]
    b.extrude(glove, 0.26, axis='z', offset=0.96, bev=0.05)
    b.extrude([(-x, y) for x, y in reversed(glove)], 0.26, axis='z', offset=0.96, bev=0.05)
    span, root, tip = 7.0, 1.9, 0.9
    for s in (-1, 1):
        b.push(mat4((s * 2.8, -2.45, 0.86), (0, 0, -s * sweep)))
        # in the wing's own frame the leading edge runs along local +/-X (outward), chord towards -Y
        b.extrude([(0, 0.35), (s * span, 0.35), (s * span, 0.35 - tip), (0, 0.35 - root)], 0.17,
                  axis='z', bev=0.035)
        b.box((0.28, 0.28, 0.1), (s * (span - 0.15), 0.2, 0.0), mat='light')                # nav light
        b.pop()
    # tailplanes, low on the body sides, and the tall swept fin with its dorsal fillet
    tail = [(1.9, -7.3), (4.45, -10.2), (4.45, -11.3), (1.9, -11.0)]
    b.extrude(tail, 0.16, axis='z', offset=0.3, bev=0.03)
    b.extrude([(-x, y) for x, y in reversed(tail)], 0.16, axis='z', offset=0.3, bev=0.03)
    b.extrude([(-2.0, 1.1), (-6.0, 1.55), (-9.0, 4.85), (-10.55, 4.85), (-11.0, 1.1)], 0.3,
              axis='x', bev=0.05)
    b.box((0.36, 1.5, 0.12), (0, -9.8, 4.9), mat='paint', bev=0.03)                      # fin cap
    if detail:
        b.cyl(0.05, 1.3, (0, 11.9, 0.12), axis='y', seg=6, mat='metal')                  # pitot
        for s in (-1, 1):
            b.box((0.1, 1.6, 0.5), (s * 2.6, -1.4, 0.55), bev=0.02)                       # glove pylon
            b.push(mat4((s * 2.6, -2.6, 0)))                                              # drop tank
            b.loft([(3.4, 0.03, 0.03, -0.15), (2.6, 0.36, 0.36, -0.15), (-0.4, 0.4, 0.4, -0.15),
                    (-1.1, 0.06, 0.06, -0.15)], seg=14, power=2.0, mat='paint')
            b.pop()
            b.extrude([(-7.0, -0.25), (-9.6, -1.25), (-10.6, -1.25), (-10.4, -0.25)], 0.12,
                      axis='x', offset=s * 1.15, bev=0.02, lod=(0,))                     # ventral fins
        for x, y in ((-0.55, 1.6), (0.55, 1.6), (-0.55, -1.6), (0.55, -1.6)):           # bombs
            b.cyl(0.22, 2.2, (x, y, -0.6), axis='y', seg=12, bev=0.04, mat='metal')
    else:
        for x, y in ((0, 7.8), (-1.7, -1.4), (1.7, -1.4)):                              # gear stubs
            b.cyl(0.18, 1.1, (x, y, -0.55), seg=8, mat='metal')


def build_jet(b):
    jet_parts(b, detail=True)


def build_base(b):
    """Fortified regime position (46th Regiment class): berms, bunkers, towers. Scene units."""
    E, C = EARTH, CONCRETE
    b.tbox((1.5, 1.3, 0.02), (0, 0, 0.01), top=(0.985, 0.98), mat='ground', tint=E, bev=0.006)
    # perimeter berm with a gate gap at the front
    hw, hd, w, h = 0.69, 0.59, 0.07, 0.05
    for x0, x1 in ((-hw, -0.1), (0.1, hw)):
        b.tbox((x1 - x0 + w, w, h), ((x0 + x1) / 2, hd, 0.02 + h / 2), top=(1.0, 0.35),
               mat='ground', tint=E, bev=0.008)
    b.tbox((2 * hw + w, w, h), (0, -hd, 0.02 + h / 2), top=(1.0, 0.35), mat='ground', tint=E,
           bev=0.008)
    for x in (-hw, hw):
        b.tbox((w, 2 * hd + w, h), (x, 0, 0.02 + h / 2), top=(0.35, 1.0), mat='ground', tint=E,
               bev=0.008)
    # gate: posts, barrier, lamps
    for x in (-0.1, 0.1):
        b.box((0.016, 0.016, 0.06), (x, hd, 0.05), bev=0.003)
        b.box((0.012, 0.012, 0.012), (x, hd, 0.087), mat='light')
    b.box((0.2, 0.008, 0.008), (0, hd, 0.06), mat='paint')
    # concrete bunkers with dark firing slits
    for x, y, rz in ((-0.36, 0.46, 0), (0.36, 0.46, 0), (0.0, -0.46, 180)):
        b.tbox((0.17, 0.12, 0.05), (x, y, 0.045), top=(0.75, 0.7), rot=(0, 0, rz), mat='ground',
               tint=C, bev=0.006)
        b.box((0.09, 0.01, 0.01), (x, y + (0.05 if rz == 0 else -0.05), 0.05), mat='metal')
    # watch towers on two corners
    for x, y in ((-0.6, -0.5), (0.6, 0.5)):
        for dx in (-0.03, 0.03):
            for dy in (-0.03, 0.03):
                b.cyl(0.006, 0.22, (x + dx, y + dy, 0.13), seg=6, mat='metal')
        b.box((0.095, 0.095, 0.06), (x, y, 0.27), bev=0.006)
        for rz in (0, 90, 180, 270):
            a = math.radians(rz)
            b.box((0.07, 0.006, 0.025), (x + math.sin(a) * 0.048, y + math.cos(a) * 0.048, 0.28),
                  rot=(0, 0, rz), mat='glass')
        b.tbox((0.12, 0.12, 0.025), (x, y, 0.312), top=(0.4, 0.4), bev=0.004)
        b.box((0.016, 0.02, 0.014), (x, y + 0.055, 0.31), mat='light')
    # barracks blocks with gable roofs and window strips
    for y in (0.12, -0.12):
        b.box((0.38, 0.11, 0.06), (-0.22, y, 0.05), bev=0.006)
        b.extrude([(-0.062, 0.08), (0.062, 0.08), (0, 0.115)], 0.4, axis='y', offset=0.0,
                  loc=(-0.22, y, 0), rot=(0, 0, 90), mat='paint', bev=0.004)
        for s in (-1, 1):
            b.box((0.32, 0.005, 0.016), (-0.22, y + s * 0.056, 0.058), mat='glass')
    # HQ block
    b.box((0.18, 0.14, 0.08), (0.18, -0.22, 0.06), bev=0.007)
    b.box((0.19, 0.15, 0.012), (0.18, -0.22, 0.106), bev=0.004)
    b.box((0.15, 0.005, 0.02), (0.18, -0.148, 0.07), mat='glass')
    b.box((0.02, 0.005, 0.03), (0.13, -0.147, 0.035), mat='light')
    # three vehicle revetments (U-shaped berms) on the right
    for y in (0.22, 0.0, -0.22):
        b.tbox((0.035, 0.16, 0.04), (0.55, y, 0.04), top=(0.4, 1.0), mat='ground', tint=E, bev=0.006)
        for dy in (-0.08, 0.08):
            b.tbox((0.17, 0.03, 0.035), (0.47, y + dy, 0.037), top=(1.0, 0.4), mat='ground', tint=E,
                   bev=0.006)
    # fuel tanks, mast
    for y in (0.3, 0.36):
        b.cyl(0.022, 0.12, (0.15, y, 0.042), axis='x', seg=12, bev=0.004)
    b.cyl(0.005, 0.4, (0.05, -0.42, 0.22), seg=6, mat='metal')
    b.box((0.03, 0.03, 0.01), (0.05, -0.42, 0.025), mat='metal')


def build_airbase(b):
    """Regime airbase set: runway, taxiway, hardened shelters, tower, parked jets. Scene units."""
    E, C = EARTH, CONCRETE
    b.tbox((1.3, 3.3, 0.012), (0.02, 0, 0.006), top=(0.99, 0.996), mat='ground', tint=E, bev=0.004)
    rx = -0.38
    b.box((0.22, 3.0, 0.006), (rx, 0, 0.015), mat='ground', tint=ASPHALT, bev=0.002)
    for i in range(14):                                       # centre line dashes
        b.box((0.008, 0.1, 0.002), (rx, -1.3 + i * 0.2, 0.0185), mat='ground', tint=STRIPE)
    for yy in (-1.43, 1.43):                                  # threshold bars
        for k in range(6):
            b.box((0.016, 0.07, 0.002), (rx - 0.08 + k * 0.032, yy, 0.0185), mat='ground',
                  tint=STRIPE)
    for i in range(13):                                       # runway edge lights
        y = -1.44 + i * 0.24
        for x in (rx - 0.118, rx + 0.118):
            b.box((0.01, 0.01, 0.01), (x, y, 0.02), mat='light')
    tx = -0.1
    b.box((0.07, 2.5, 0.005), (tx, 0, 0.0145), mat='ground', tint=C)
    for y in (-1.2, 0.0, 1.2):
        b.box((0.22, 0.06, 0.005), ((rx + tx) / 2, y, 0.0145), mat='ground', tint=C)
    b.box((0.36, 0.9, 0.005), (0.11, 0, 0.0145), mat='ground', tint=C)        # apron
    for y in (-1.3, -0.95, 0.95, 1.3):                        # hardened aircraft shelters
        b.box((0.06, 0.18, 0.005), (-0.035, y, 0.0145), mat='ground', tint=C)
        b.vault(0.085, 0.24, (0.13, y, 0.012), seg=10, mat='ground', tint=C, bev=0.003)
        b.box((0.008, 0.14, 0.07), (0.008, y, 0.045), mat='metal', bev=0.002)
    # parked jets on the apron, facing the taxiway
    for y in (-0.28, 0.0, 0.28):
        b.push(mat4((0.13, y, 0.035), (0, 0, 90), scale=(0.0095, 0.0095, 0.0095)))
        jet_parts(b, detail=False)
        b.pop()
    # control tower
    b.box((0.08, 0.08, 0.14), (0.45, 0.62, 0.082), bev=0.005)
    b.tbox((0.13, 0.13, 0.05), (0.45, 0.62, 0.177), top=(1.15, 1.15), mat='glass')
    b.box((0.15, 0.15, 0.012), (0.45, 0.62, 0.208), bev=0.003)
    b.box((0.014, 0.014, 0.02), (0.45, 0.62, 0.224), mat='light')
    b.box((0.18, 0.12, 0.05), (0.45, 0.48, 0.037), bev=0.004)
    # maintenance hangar with a barrel roof
    b.box((0.2, 0.34, 0.07), (0.45, -0.3, 0.047), bev=0.005)
    b.cyl(0.1, 0.34, (0.45, -0.3, 0.082), axis='y', seg=16, bev=0.003)
    b.box((0.005, 0.26, 0.05), (0.348, -0.3, 0.04), mat='metal')
    b.box((0.03, 0.005, 0.02), (0.38, -0.12, 0.03), mat='light')
    # fuel farm
    for y in (-1.0, -0.9):
        for x in (0.42, 0.52):
            b.cyl(0.035, 0.04, (x, y, 0.032), seg=14, bev=0.004)
    b.cyl(0.004, 0.25, (0.53, 0.75, 0.137), seg=6, mat='metal')              # radio mast


# name: (builder, scale, ao distance in authoring units, dust amount)
# The motorcycle is drawn 1.5 times the vehicle scale: at 1 m = 0.075 it is a 10-pixel sliver from the board's camera.
MODELS = {
    'motorcycle': (build_motorcycle, 0.075 * 1.5, 0.45, 0.55),
    'technical': (build_technical, 0.075, 0.8, 0.55),
    'rocket-pickup': (build_rocket_pickup, 0.075, 0.8, 0.55),
    'armoured-car': (build_armoured_car, 0.075, 0.8, 0.5),
    'bmp1': (build_bmp1, 0.075, 0.9, 0.6),
    't55': (build_t55, 0.075, 0.9, 0.6),
    't72': (build_t72, 0.075, 0.9, 0.6),
    'artillery': (build_artillery, 0.075, 0.8, 0.5),
    'shaheen': (build_shaheen, 0.15, 0.25, 0.0),
    'walker': (build_walker, 0.075 * 1.5, 0.35, 0.35),
    'guard': (build_guard, 0.075 * 1.5, 0.35, 0.35),
    'jet': (build_jet, 0.04, 2.0, 0.0),
    'base': (build_base, 1.0, 0.06, 0.0),
    'airbase': (build_airbase, 1.0, 0.06, 0.0),
}


def make_materials():
    def principled(name, color, rough, metal=0.0, emit=None):
        m = bpy.data.materials.new(name)
        bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        bsdf.inputs['Base Color'].default_value = (*color, 1.0)
        bsdf.inputs['Roughness'].default_value = rough
        bsdf.inputs['Metallic'].default_value = metal
        if emit:
            bsdf.inputs['Emission Color'].default_value = (*emit, 1.0)
            bsdf.inputs['Emission Strength'].default_value = 1.0
        m.diffuse_color = (*color, 1.0)
        m.use_backface_culling = True       # closed meshes: export single-sided
        return m

    principled('paint', (0.8, 0.8, 0.8), 0.74)            # light neutral: the faction tint multiplies it
    principled('metal', (0.10, 0.095, 0.09), 0.55, 0.55)
    principled('glass', (0.03, 0.045, 0.055), 0.12)
    principled('light', (1.0, 0.72, 0.4), 0.4, emit=(1.0, 0.62, 0.28))
    principled('ground', (0.9, 0.9, 0.9), 0.92)
    principled('cloth', (1.0, 1.0, 1.0), 0.86)            # figures' skin, boots, head wraps: colour in COLOR_0


def build_model(name, out_dir):
    fn, scale, ao, dust = MODELS[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_materials()
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    final = Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Scale(scale, 4)
    stats = {}
    for lod in (0, 1):
        rng = random.Random(zlib.crc32(f'{name}:{lod}'.encode()))
        b = Builder(lod, rng)
        fn(b)
        me = b.finish(f'LOD{lod}', ao, dust, final)
        ob = bpy.data.objects.new(f'LOD{lod}', me)
        bpy.context.scene.collection.objects.link(ob)
        ob.parent = root
        stats[lod] = sum(len(p.vertices) - 2 for p in me.polygons)
    path = os.path.join(out_dir, f'{name}.glb')
    res = bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_vertex_color='ACTIVE',
                                    export_all_vertex_colors=False, export_normals=True,
                                    export_materials='EXPORT', export_cameras=False,
                                    export_lights=False, export_animations=False,
                                    export_extras=False, export_yup=True, export_apply=True)
    assert res == {'FINISHED'}, res
    dims = [max(v.co[i] for v in bpy.data.objects['LOD0'].data.vertices) -
            min(v.co[i] for v in bpy.data.objects['LOD0'].data.vertices) for i in range(3)]
    print(f'MODEL {name}: LOD0 {stats[0]} tris, LOD1 {stats[1]} tris, size x{dims[0]:.3f} '
          f'y{dims[1]:.3f} z{dims[2]:.3f} -> {path}')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = 'diorama/blender/build/raw'
    only = None
    for i, a in enumerate(argv):
        if a == '--out':
            out = argv[i + 1]
        if a == '--only':
            only = argv[i + 1].split(',')
    os.makedirs(out, exist_ok=True)
    for name in MODELS:
        if only is None or name in only:
            build_model(name, out)


if __name__ == '__main__':  # build_landmarks.py imports the Builder without building the fleet
    main()
