// The base paint of the relief model (spec 5.1): Syria painted, neighbours raw plaster, the sea dark resin, and the
// map furniture (governorate borders, the international border, M4/M5, the Euphrates and its lakes).
// Canvas pixels are linear in lon/lat over the terrain bbox, the same mapping as toWorld and the heightmap,
// row 0 = north. Alpha carries the gloss mask: 255 matte, GLOSS_ALPHA for resin (sea, river, lakes).
// The canvas comes from a factory so node tests can pass @napi-rs/canvas and the browser a DOM canvas.

import type { Basemap, HeightField, LonLat, MultiPolygon, TerrainMeta } from '../data/types';
import { metresPerUnit } from '../geo/world';
import { PALETTE } from './palette';

export type CreateCanvas = (width: number, height: number) => HTMLCanvasElement;

/** Alpha of glossy (resin) pixels; matte pixels are 255. The shader reads gloss = (1 - a) / (1 - GLOSS_ALPHA / 255). */
export const GLOSS_ALPHA = 128;

/** Masks at heightmap resolution, row 0 = north, 1 = inside. */
export interface WaterMasks {
    width: number;
    height: number;
    /** Open sea: below sea level and connected to the Mediterranean. */
    sea: Uint8Array;
    /** Reservoir and lake surfaces grown from LAKE_SEEDS. */
    lake: Uint8Array;
}

/** A point well out in the Mediterranean, where the sea flood starts. */
const SEA_SEED: LonLat = [34.5, 34.5];

/**
 * Lakes are grown on the heightmap from a seed on each water surface: the Terrarium tiles flatten water to one level, so
 * pixels within LAKE_TOLERANCE_M of the seed and connected to it are the lake's real shape.
 */
const LAKE_SEEDS: { name: string; at: LonLat }[] = [
    { name: 'Lake Assad', at: [38.35, 35.9] },
    { name: 'Lake Assad (west arm)', at: [38.06, 36.13] },
    { name: 'Lake Qattinah', at: [36.6, 34.66] },
];
const LAKE_TOLERANCE_M = 2.5;
/** A lake that grows past this many pixels has leaked into a plain; it is dropped. */
const LAKE_MAX_SHARE = 0.01;

const indexAt = (lon: number, lat: number, w: number, h: number, meta: TerrainMeta) => {
    const [west, south, east, north] = meta.bbox;
    const x = Math.round(((lon - west) / (east - west)) * (w - 1));
    const y = Math.round(((north - lat) / (north - south)) * (h - 1));
    return y * w + x;
};

function flood(width: number, height: number, seed: number, accept: (i: number) => boolean, limit = Infinity): Uint8Array | null {
    const out = new Uint8Array(width * height);
    if (!accept(seed)) return out;
    const stack = [seed];
    out[seed] = 1;
    let count = 1;
    while (stack.length) {
        const i = stack.pop()!;
        const x = i % width;
        const neighbours = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width];
        for (const j of neighbours) {
            if (j < 0 || j >= out.length || out[j] || !accept(j)) continue;
            out[j] = 1;
            if (++count > limit) return null;
            stack.push(j);
        }
    }
    return out;
}

/**
 * The sea is flooded from offshore through pixels at or below sea level, so land below sea level that is not
 * connected to the Mediterranean (the Dead Sea, Lake Tiberias, the Jordan valley) stays land. The land polygons
 * alone are too coarse for this: they leave slivers between neighbours' borders and miss the real coast.
 */
export function waterMasks(field: HeightField, meta: TerrainMeta): WaterMasks {
    const { width, height, data } = field;
    const seaSeed = indexAt(...SEA_SEED, width, height, meta);
    if (data[seaSeed] > 0) throw new Error('sea seed is not below sea level');
    const sea = flood(width, height, seaSeed, (i) => data[i] <= 0)!;
    const lake = new Uint8Array(width * height);
    const tol = LAKE_TOLERANCE_M / metresPerUnit(meta);
    for (const { at } of LAKE_SEEDS) {
        const seed = indexAt(...at, width, height, meta);
        const level = data[seed];
        const grown = flood(width, height, seed, (i) => Math.abs(data[i] - level) <= tol, width * height * LAKE_MAX_SHARE);
        if (grown) for (let i = 0; i < grown.length; i++) lake[i] |= grown[i];
    }
    return { width, height, sea, lake };
}

/** Copy of the field with the open sea set to sea level, so the resin lies flat. */
export function clampSea(field: HeightField, masks: WaterMasks): HeightField {
    if (masks.width !== field.width || masks.height !== field.height) throw new Error('mask and field sizes differ');
    const data = new Float32Array(field.data);
    for (let i = 0; i < data.length; i++) if (masks.sea[i]) data[i] = 0;
    return { data, width: field.width, height: field.height };
}

type Ctx = CanvasRenderingContext2D;

function projector(meta: TerrainMeta, w: number, h: number) {
    const [west, south, east, north] = meta.bbox;
    return ([lon, lat]: LonLat): [number, number] => [((lon - west) / (east - west)) * w, ((north - lat) / (north - south)) * h];
}

function tracePolygons(ctx: Ctx, mp: MultiPolygon, px: (p: LonLat) => [number, number]) {
    for (const poly of mp)
        for (const ring of poly) {
            ring.forEach((p, i) => (i ? ctx.lineTo(...px(p)) : ctx.moveTo(...px(p))));
            ctx.closePath();
        }
}

function traceLine(ctx: Ctx, line: LonLat[], px: (p: LonLat) => [number, number]) {
    line.forEach((p, i) => (i ? ctx.lineTo(...px(p)) : ctx.moveTo(...px(p))));
}

/** Canvas height for a given width: the bbox aspect in degrees, like the heightmap (pixels are not square in world units). */
export function paintHeight(meta: TerrainMeta, width: number): number {
    const [west, south, east, north] = meta.bbox;
    return Math.round((width * (north - south)) / (east - west));
}

/** basemap.euphrates is typed as one line but the pipeline writes a multi-line; accept both. */
function riverSegments(basemap: Basemap): LonLat[][] {
    const e = basemap.euphrates as unknown as LonLat[] | LonLat[][];
    return typeof e[0]?.[0] === 'number' ? [e as LonLat[]] : (e as LonLat[][]);
}

const hexRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Bilinear sample of a 0/1 mask at canvas pixel (x, y) of a w x h canvas, 0..1. */
function sampleMask(mask: Uint8Array, mw: number, mh: number, x: number, y: number, w: number, h: number) {
    const u = (x / (w - 1)) * (mw - 1);
    const v = (y / (h - 1)) * (mh - 1);
    const x0 = Math.floor(u);
    const y0 = Math.floor(v);
    const x1 = Math.min(x0 + 1, mw - 1);
    const y1 = Math.min(y0 + 1, mh - 1);
    const fx = u - x0;
    const fy = v - y0;
    const top = mask[y0 * mw + x0] * (1 - fx) + mask[y0 * mw + x1] * fx;
    const bottom = mask[y1 * mw + x0] * (1 - fx) + mask[y1 * mw + x1] * fx;
    return top * (1 - fy) + bottom * fy;
}

/**
 * Paints the base texture, `size` pixels wide. With `masks` the sea and lakes come from the terrain (matching the
 * clamped relief); without, the sea is whatever the land polygons leave.
 */
export function paintBase(basemap: Basemap, meta: TerrainMeta, size: number, createCanvas: CreateCanvas, masks?: WaterMasks): HTMLCanvasElement {
    const w = size;
    const h = paintHeight(meta, size);
    const px = projector(meta, w, h);
    const k = size / 1024; // line widths are tuned at 1024 px

    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;
    // Gloss is drawn white-on-black on its own canvas, then folded into alpha.
    const glossCanvas = createCanvas(w, h);
    const gloss = glossCanvas.getContext('2d')!;
    gloss.fillStyle = '#000';
    gloss.fillRect(0, 0, w, h);

    if (masks) {
        ctx.fillStyle = PALETTE.plaster;
        ctx.fillRect(0, 0, w, h);
    } else {
        ctx.fillStyle = PALETTE.resin;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = PALETTE.plaster;
        for (const n of basemap.neighbours) {
            ctx.beginPath();
            tracePolygons(ctx, n, px);
            ctx.fill('nonzero');
        }
        gloss.fillStyle = '#fff';
        gloss.fillRect(0, 0, w, h);
        gloss.fillStyle = '#000';
        for (const mp of [basemap.outline, ...basemap.neighbours]) {
            gloss.beginPath();
            tracePolygons(gloss, mp, px);
            gloss.fill('nonzero');
        }
    }

    // Syria: the sand ground coat. Height and slope tints are added by the terrain shader.
    ctx.fillStyle = PALETTE.sand;
    ctx.beginPath();
    tracePolygons(ctx, basemap.outline, px);
    ctx.fill('nonzero');

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Clip the furniture to Syria so nothing is painted on the plaster.
    ctx.save();
    ctx.beginPath();
    tracePolygons(ctx, basemap.outline, px);
    ctx.clip('nonzero');

    // Governorate borders: fine painted lines.
    ctx.strokeStyle = PALETTE.ink;
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = 0.9 * k;
    ctx.setLineDash([3 * k, 2 * k]);
    for (const g of basemap.governorates) {
        ctx.beginPath();
        tracePolygons(ctx, g, px);
        ctx.stroke();
    }
    ctx.setLineDash([]);

    // M4 / M5: a thin road with a dark edge.
    for (const [style, width, alpha] of [
        [PALETTE.ink, 2.6, 0.55],
        [PALETTE.khaki, 1.3, 0.95],
    ] as const) {
        ctx.strokeStyle = style;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = width * k;
        for (const road of basemap.highways) {
            ctx.beginPath();
            traceLine(ctx, road.line, px);
            ctx.stroke();
        }
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // The international border, a slightly heavier painted edge.
    ctx.strokeStyle = PALETTE.ink;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1.4 * k;
    ctx.beginPath();
    tracePolygons(ctx, basemap.outline, px);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Euphrates: glossy resin channel.
    for (const target of [ctx, gloss]) {
        target.strokeStyle = target === ctx ? PALETTE.water : '#fff';
        target.lineWidth = 2.2 * k;
        target.lineJoin = 'round';
        target.lineCap = 'round';
        for (const segment of riverSegments(basemap)) {
            target.beginPath();
            traceLine(target, segment, px);
            target.stroke();
        }
    }

    // Fold the masks and the gloss into the final pixels.
    const img = ctx.getImageData(0, 0, w, h);
    const g = gloss.getImageData(0, 0, w, h).data;
    const resin = hexRgb(PALETTE.resin);
    const water = hexRgb(PALETTE.water);
    const d = img.data;
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const o = (y * w + x) * 4;
            let shine = g[o] / 255;
            if (masks) {
                const sea = sampleMask(masks.sea, masks.width, masks.height, x, y, w, h);
                const lake = sampleMask(masks.lake, masks.width, masks.height, x, y, w, h);
                const s = Math.min(Math.max((sea - 0.5) * 4 + 0.5, 0), 1);
                const l = Math.min(Math.max((lake - 0.5) * 4 + 0.5, 0), 1);
                for (let c = 0; c < 3; c++) {
                    d[o + c] = d[o + c] * (1 - l) + water[c] * l;
                    d[o + c] = d[o + c] * (1 - s) + resin[c] * s;
                }
                shine = Math.max(shine, s, l);
            }
            d[o + 3] = Math.round(255 - shine * (255 - GLOSS_ALPHA));
        }
    ctx.putImageData(img, 0, 0);
    return canvas;
}

/**
 * Region texture for the terrain shader, same mapping: R = Syria (where the height and slope paint goes),
 * G = sea. Small; the shader only needs soft edges.
 */
export function paintRegions(basemap: Basemap, meta: TerrainMeta, size: number, createCanvas: CreateCanvas, masks: WaterMasks): HTMLCanvasElement {
    const w = size;
    const h = paintHeight(meta, size);
    const px = projector(meta, w, h);
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f00';
    ctx.beginPath();
    tracePolygons(ctx, basemap.outline, px);
    ctx.fill('nonzero');
    const img = ctx.getImageData(0, 0, w, h);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const o = (y * w + x) * 4;
            const sea = sampleMask(masks.sea, masks.width, masks.height, x, y, w, h);
            img.data[o + 1] = Math.round(sea * 255);
            if (sea > 0.5) img.data[o] = 0;
            img.data[o + 3] = 255;
        }
    ctx.putImageData(img, 0, 0);
    return canvas;
}
