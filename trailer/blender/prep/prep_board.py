"""Board textures and relief for the trailer's Blender plates (system Python 3 + numpy + Pillow).

    python3 trailer/blender/prep/prep_board.py [--width 8192] [--steps d1s1,d3s7,...]

Ports the live board's paint (diorama/src/scene/basePaint.ts, terrainMaterial.ts, wash.ts) so the plates
cut against the board's own footage:

- build/relief/height.npy      float32 heights in Blender metres (board scale 1 unit = 1/80 m, relief x7),
                               sea clamped to 0; row 0 = north. Plus relief.json (bbox, scale, size).
- build/textures/board_base/board_base_basecolor.png   the painted relief (Syria's ground coats, plaster
                               neighbours, resin sea and lakes, borders, M4/M5, the Euphrates).
- build/textures/board_gloss/board_gloss_roughness.png  roughness (resin glossy, paint matte).
- build/textures/wash_<step>/wash_<step>_basecolor.png   RGBA control coats of one control.json snapshot
                               (straight alpha, already limited to Syria's land).
- build/textures/flag/flag_basecolor.png      the green-white-black three-star flag (3:2).

Reads only diorama/public (read-only source). Deterministic.
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.abspath(__file__))
TRAILER = os.path.dirname(os.path.dirname(HERE))
REPO = os.path.dirname(TRAILER)
PUB = os.path.join(REPO, 'diorama', 'public')
BUILD = os.path.join(TRAILER, 'blender', 'build')

WORLD_WIDTH = 100.0
VERT_EX = 7.0
REF_LAT = 34.5
M_PER_DEG = 111_320.0
UNIT_M = 1.0 / 80.0          # the room is drawn at scale 80: 1 board unit = 1.25 cm of real table

PALETTE = dict(sand='#a08a62', sandLight='#c2ad84', rock='#7b7166', scrub='#606a3a', oliveDrab='#4f5a2c',
               khaki='#b3a275', plaster='#8d8a84', resin='#14262b', water='#2d4a4c', ink='#3a2f22')
FACTIONS = dict(liberated='#2d955a', regime='#a23313', sdf='#c5960f', sfa='#4a8fe6', idf='#454545')
COAT_ALPHA = dict(liberated=0.55, regime=0.55, sdf=0.55, sfa=0.82, idf=0.55)
ORDER = ['regime', 'sfa', 'sdf', 'liberated', 'idf']
HATCHED = {'sdf', 'idf'}
FRONT_COLOUR = '#f3ead2'


def hexrgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float32) / 255.0


def srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ geometry
meta = json.load(open(os.path.join(PUB, 'terrain', 'terrain.json')))
WEST, SOUTH, EAST, NORTH = meta['bbox']
COS = math.cos(math.radians(REF_LAT))
UPD = WORLD_WIDTH / ((EAST - WEST) * COS)          # units per degree
MPU = M_PER_DEG / UPD                               # metres of true elevation per unit


def unpack_control():
    packed = json.load(open(os.path.join(PUB, 'data', 'control.json')))
    pts = packed['points']
    rings = []
    for runs in packed['rings']:
        ring = []
        for k in range(0, len(runs), 2):
            a, b = runs[k], runs[k + 1]
            step = 1 if b >= a else -1
            for i in range(a, b + step, step):
                ring.append((pts[2 * i], pts[2 * i + 1]))
        rings.append(ring)
    out = {}
    for key, fields in packed['steps'].items():
        snap = {}
        for field, value in fields.items():
            if field == 'front':
                snap[field] = [rings[r] for r in value]
            else:
                snap[field] = [[rings[r] for r in poly] for poly in value]
        out[key] = snap
    return out


class Canvas:
    """Float RGBA canvas (premultiplied) with source-over compositing of masks drawn by PIL at SS x."""

    def __init__(self, w, h):
        self.w, self.h = w, h
        self.rgb = np.zeros((h, w, 3), np.float32)
        self.a = np.zeros((h, w), np.float32)

    def px(self, lon, lat):
        return ((lon - WEST) / (EAST - WEST) * self.w, (NORTH - lat) / (NORTH - SOUTH) * self.h)

    def over(self, colour, mask, alpha):
        k = mask * alpha
        self.rgb = self.rgb * (1 - k[..., None]) + colour[None, None, :] * k[..., None]
        self.a = self.a * (1 - k) + k


def mask_draw(w, h, fn, ss=1):
    im = Image.new('L', (w * ss, h * ss), 0)
    d = ImageDraw.Draw(im)
    fn(d, ss)
    if ss > 1:
        im = im.resize((w, h), Image.BOX)
    return np.asarray(im, np.float32) / 255.0


def evenodd_mask(cv, polys, ss=1):
    """Even-odd fill of every ring of a MultiPolygon (canvas 'evenodd')."""
    acc = np.zeros((cv.h * ss, cv.w * ss), np.uint8)
    for poly in polys:
        for ring in poly:
            if len(ring) < 3:
                continue
            im = Image.new('1', (cv.w * ss, cv.h * ss), 0)
            pts = [tuple(v * ss for v in cv.px(*p)) for p in ring]
            ImageDraw.Draw(im).polygon(pts, fill=1)
            acc ^= np.asarray(im, np.uint8)
    im = Image.fromarray(acc * 255)
    if ss > 1:
        im = im.resize((cv.w, cv.h), Image.BOX)
    return np.asarray(im, np.float32) / 255.0


def stroke_mask(cv, lines, width, closed=False, ss=1):
    def fn(d, s):
        for line in lines:
            if len(line) < 2:
                continue
            pts = [tuple(v * s for v in cv.px(*p)) for p in line]
            if closed:
                pts = pts + [pts[0]]
            d.line(pts, fill=255, width=max(1, int(round(width * s))), joint='curve')
            r = width * s / 2
            if r > 1.5:   # round caps/joins
                for x, y in (pts[0], pts[-1]):
                    d.ellipse((x - r, y - r, x + r, y + r), fill=255)
    return mask_draw(cv.w, cv.h, fn, ss)


def dash_lines(cv, rings, dash, gap):
    """Split rings into dash segments (pixel lengths)."""
    out = []
    for ring in rings:
        pts = [cv.px(*p) for p in ring] + [cv.px(*ring[0])]
        cur, on, left = [pts[0]], True, dash
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            seg = math.hypot(x1 - x0, y1 - y0)
            t = 0.0
            while seg - t > left:
                t += left
                p = (x0 + (x1 - x0) * t / seg, y0 + (y1 - y0) * t / seg)
                if on:
                    cur.append(p)
                    out.append(cur)
                cur = [p]
                on = not on
                left = dash if on else gap
            left -= seg - t
            if on:
                cur.append((x1, y1))
        if on and len(cur) > 1:
            out.append(cur)
    # back to lon/lat for stroke_mask
    return [[((x / cv.w) * (EAST - WEST) + WEST, NORTH - (y / cv.h) * (NORTH - SOUTH)) for x, y in l] for l in out]


# ------------------------------------------------------------------ relief
def load_field():
    a = np.asarray(Image.open(os.path.join(PUB, 'terrain', 'height-2k.png')), np.float64)
    metres = meta['minM'] + a / 65535.0 * (meta['maxM'] - meta['minM'])
    return metres


def flood(mask, seed_xy):
    im = Image.fromarray((mask * 255).astype(np.uint8)).copy()
    ImageDraw.floodfill(im, seed_xy, 128, thresh=0)
    return np.asarray(im) == 128


def water_masks(m):
    h, w = m.shape

    def idx(lon, lat):
        return (int(round((lon - WEST) / (EAST - WEST) * (w - 1))), int(round((NORTH - lat) / (NORTH - SOUTH) * (h - 1))))
    sea = flood(m <= 0, idx(34.5, 34.5))
    lake = np.zeros_like(sea)
    for lon, lat in [(38.35, 35.9), (38.06, 36.13), (36.6, 34.66)]:
        x, y = idx(lon, lat)
        level = m[y, x]
        grown = flood(np.abs(m - level) <= 2.5, (x, y))
        if grown.sum() <= w * h * 0.01:
            lake |= grown
    return sea, lake


def fbm(w, h, scale, seed, octaves=4):
    """Value-noise fbm in [0,1] at pixel res, deterministic; scale = cells across the width."""
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        cells = int(scale * (2 ** o)) + 2
        g = rng.random((int(cells * h / w) + 2, cells)).astype(np.float32)
        im = Image.fromarray(g, mode='F').resize((w, h), Image.BICUBIC)
        out += amp * np.asarray(im)
        tot += amp
        amp *= 0.5
    return np.clip(out / tot, 0, 1)


def ground_paint(m, sea, lake, outline_mask):
    """terrainMaterial.ts's coats at heightmap resolution (linear RGB)."""
    h, w = m.shape
    dx = (WORLD_WIDTH / (w - 1))
    depth = (NORTH - SOUTH) * UPD
    dz = depth / (h - 1)
    y = np.where(sea, 0.0, m) / MPU * VERT_EX
    gy, gx = np.gradient(y, dz, dx)
    ny = 1.0 / np.sqrt(1 + gx * gx + gy * gy)
    slope = 1.0 - ny
    lon = WEST + (EAST - WEST) * np.linspace(0, 1, w)[None, :]
    lat = NORTH - (NORTH - SOUTH) * np.linspace(0, 1, h)[:, None]
    n1 = fbm(w, h, 8, 1)
    n2 = fbm(w, h, 36, 2)
    hm = np.where(sea, 0.0, m)
    west = smoothstep(37.4, 35.9, lon + (n1 - 0.5) * 0.6)
    jazira = smoothstep(36.15, 36.9, lat + (n1 - 0.5) * 0.4) * smoothstep(38.6, 40.0, lon)
    wet = np.clip(np.maximum(west, jazira * 0.75), 0, 1)
    flat = 1 - smoothstep(0.02, 0.12, slope)
    lowland = 1 - smoothstep(250, 700, hm)
    desert = (1 - wet) * flat * smoothstep(300, 600, hm + (n2 - 0.5) * 120) * (1 - smoothstep(900, 1300, hm))
    L = {k: srgb_to_lin(hexrgb(v)) for k, v in PALETTE.items()}

    def mix(a, b, t):
        t = t[..., None] if np.ndim(t) == 2 else t
        return a * (1 - t) + b * t
    ground = mix(L['sand'][None, None], L['sandLight'][None, None], desert * 0.4)
    scrub = wet * (1 - smoothstep(0.25, 0.45, slope + (n2 - 0.5) * 0.1)) * (1 - smoothstep(900, 1600, hm)) \
        * smoothstep(0.35, 0.6, wet + (n2 - 0.5) * 0.25)
    sc = mix(L['scrub'][None, None], L['oliveDrab'][None, None], smoothstep(0, 600, hm))
    ground = mix(ground, sc, scrub * 0.8)
    rock = np.maximum(smoothstep(0.2, 0.45, slope + (n2 - 0.5) * 0.06), smoothstep(1400, 2300, hm))
    ground = mix(ground, L['rock'][None, None], rock * 0.75)
    ground = mix(ground, L['sandLight'][None, None], smoothstep(600, 1500, hm) * (1 - rock) * 0.3)
    ground = ground * (0.94 + 0.06 * (1 - lowland))[..., None]
    ground = mix(ground, L['khaki'][None, None], lowland * wet * 0.15)
    return ground.astype(np.float32)


def upsample(arr, W, H):
    if arr.ndim == 2:
        return np.asarray(Image.fromarray(arr.astype(np.float32), mode='F').resize((W, H), Image.BICUBIC))
    return np.stack([upsample(arr[..., c], W, H) for c in range(arr.shape[2])], -1)


def paint_base(basemap, m, sea, lake, W):
    H = round(W * (NORTH - SOUTH) / (EAST - WEST))
    cv = Canvas(W, H)
    k = W / 1024.0
    outline = evenodd_mask(cv, basemap['outline'], ss=1)
    syria = np.asarray(Image.fromarray((outline * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2 * k)), np.float32) / 255
    ground = upsample(ground_paint(m, sea, lake, None), W, H)
    grain = upsample(fbm(W // 8, H // 8, 300, 7, 2), W, H)
    ground *= (1.0 + (grain - 0.5) * 0.06)[..., None]
    plaster = srgb_to_lin(hexrgb(PALETTE['plaster']))[None, None] * (0.97 + 0.04 * upsample(fbm(512, round(512 * H / W), 30, 3), W, H))[..., None]
    sea_u = np.clip((upsample(sea.astype(np.float32), W, H) - 0.5) * 4 + 0.5, 0, 1)
    lake_u = np.clip((upsample(lake.astype(np.float32), W, H) - 0.5) * 4 + 0.5, 0, 1)
    col = plaster * (1 - (syria * (1 - sea_u))[..., None]) + ground * (syria * (1 - sea_u))[..., None]
    gloss = np.zeros((H, W), np.float32)

    ink = srgb_to_lin(hexrgb(PALETTE['ink']))

    def paint(mask, colour, alpha):
        nonlocal col
        t = (mask * alpha)[..., None]
        col = col * (1 - t) + colour[None, None] * t
    # governorate borders: fine dashed ink
    for g in basemap['governorates']:
        rings = [r for poly in g for r in poly]
        paint(stroke_mask(cv, dash_lines(cv, rings, 3 * k, 2 * k), 0.9 * k, ss=2), ink, 0.42)
    # M4 / M5
    roads = [r['line'] for r in basemap['highways']]
    paint(stroke_mask(cv, roads, 2.6 * k, ss=2), ink, 0.55)
    paint(stroke_mask(cv, roads, 1.3 * k, ss=2), srgb_to_lin(hexrgb(PALETTE['khaki'])), 0.95)
    # international border
    paint(stroke_mask(cv, [r for poly in basemap['outline'] for r in poly], 1.4 * k, closed=True, ss=2), ink, 0.7)
    # Euphrates
    e = basemap['euphrates']
    segs = [e] if isinstance(e[0][0], (int, float)) else e
    river = stroke_mask(cv, segs, 2.2 * k, ss=2)
    paint(river, srgb_to_lin(hexrgb(PALETTE['water'])), 1.0)
    gloss = np.maximum(gloss, river)
    paint(lake_u, srgb_to_lin(hexrgb(PALETTE['water'])), 1.0)
    paint(sea_u, srgb_to_lin(hexrgb(PALETTE['resin'])), 1.0)
    gloss = np.maximum(gloss, np.maximum(sea_u, lake_u))
    rough = 0.82 * (1 - gloss) + 0.07 * gloss
    return col, rough, syria * (1 - sea_u) * (1 - 0.4 * gloss)


def shade(hexc, by=0.4):
    return hexrgb(hexc) * (1 - by)


def paint_wash(snap, W, land):
    H = round(W * (NORTH - SOUTH) / (EAST - WEST))
    cv = Canvas(W, H)
    for actor in ORDER:
        mp = snap.get(actor)
        if not mp:
            continue
        colour = srgb_to_lin(hexrgb(FACTIONS[actor]))
        edge = srgb_to_lin(shade(FACTIONS[actor]))
        inside = evenodd_mask(cv, mp, ss=1)
        rings = [r for poly in mp for r in poly if len(r) >= 3]
        cv.over(colour, inside, COAT_ALPHA[actor])
        band = stroke_mask(cv, rings, W / 110, closed=True, ss=1) * inside
        cv.over(colour, band, 0.35)
        if actor in HATCHED:
            period = max(4, round(W / 170))
            yy, xx = np.mgrid[0:H, 0:W]
            ph = ((xx - yy) % period) / period
            stripe = (ph < 0.5 / math.sqrt(2) * 1.0).astype(np.float32)
            cv.over(edge, stripe * inside, 0.85)
        cv.over(edge, stroke_mask(cv, rings, max(1, W / 600), closed=True, ss=2), 0.9)
    fr = snap.get('front')
    if fr:
        width = max(1.5, W / 700)
        cv.over(srgb_to_lin(hexrgb('#1e1a14')), stroke_mask(cv, fr, width * 2.4, ss=2), 0.45)
        cv.over(srgb_to_lin(hexrgb(FRONT_COLOUR)), stroke_mask(cv, fr, width, ss=2), 1.0)
    a = cv.a * land
    rgb = np.where(cv.a[..., None] > 1e-4, cv.rgb / np.maximum(cv.a, 1e-4)[..., None], 0)
    return rgb, a


def save_rgb(path, lin, alpha=None):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    s = (lin_to_srgb(lin) * 255 + 0.5).astype(np.uint8)
    if alpha is not None:
        s = np.dstack([s, (np.clip(alpha, 0, 1) * 255 + 0.5).astype(np.uint8)])
    Image.fromarray(s).save(path, optimize=False, compress_level=6)
    print('wrote', path, s.shape)


def flag_texture(path, w=1200):
    """Green-white-black horizontal tricolour, three red five-pointed stars in the white band (3:2)."""
    h = w * 2 // 3
    im = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, w, h // 3), fill=(0, 122, 61))
    d.rectangle((0, h // 3, w, 2 * h // 3), fill=(255, 255, 255))
    d.rectangle((0, 2 * h // 3, w, h), fill=(0, 0, 0))
    r = h / 3 * 0.42
    for cx in (w * 0.25, w * 0.5, w * 0.75):
        cy = h / 2
        pts = []
        for i in range(10):
            ang = -math.pi / 2 + i * math.pi / 5
            rr = r if i % 2 == 0 else r * 0.382
            pts.append((cx + rr * math.cos(ang), cy + rr * math.sin(ang)))
        d.polygon(pts, fill=(206, 17, 38))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path)
    print('wrote', path)


def main():
    argv = sys.argv[1:]
    W = int(argv[argv.index('--width') + 1]) if '--width' in argv else 8192
    steps = argv[argv.index('--steps') + 1].split(',') if '--steps' in argv else []
    basemap = json.load(open(os.path.join(PUB, 'data', 'basemap.json')))
    m = load_field()
    sea, lake = water_masks(m)
    os.makedirs(os.path.join(BUILD, 'relief'), exist_ok=True)
    heights = (np.where(sea, 0.0, m) / MPU * VERT_EX * UNIT_M).astype(np.float32)
    np.save(os.path.join(BUILD, 'relief', 'height.npy'), heights)
    depth_u = (NORTH - SOUTH) * UPD
    json.dump({'bbox': meta['bbox'], 'unitM': UNIT_M, 'worldWidthU': WORLD_WIDTH, 'depthU': depth_u,
               'widthM': WORLD_WIDTH * UNIT_M, 'depthM': depth_u * UNIT_M, 'vertEx': VERT_EX, 'mpu': MPU,
               'cosRef': COS, 'unitsPerDegree': UPD, 'shape': list(heights.shape)},
              open(os.path.join(BUILD, 'relief', 'relief.json'), 'w'), indent=1)
    print('relief', heights.shape, float(heights.max()))
    tex = os.path.join(BUILD, 'textures')
    if '--no-base' not in argv:
        col, rough, land = paint_base(basemap, m, sea, lake, W)
        save_rgb(os.path.join(tex, 'board_base', 'board_base_basecolor.png'), col)
        Image.fromarray((np.clip(rough, 0, 1) * 255 + 0.5).astype(np.uint8)).save(
            os.path.join(tex, 'board_gloss', 'board_gloss_roughness.png')) if os.makedirs(os.path.join(tex, 'board_gloss'), exist_ok=True) is None else None
        np.save(os.path.join(BUILD, 'relief', 'land.npy'), (land * 255).astype(np.uint8))
    land = np.load(os.path.join(BUILD, 'relief', 'land.npy')).astype(np.float32) / 255
    if steps:
        control = unpack_control()
        for s in steps:
            rgb, a = paint_wash(control[s], W, land)
            save_rgb(os.path.join(tex, f'wash_{s}', f'wash_{s}_basecolor.png'), rgb, a)
    flag_texture(os.path.join(tex, 'flag', 'flag_basecolor.png'))


if __name__ == '__main__':
    main()
