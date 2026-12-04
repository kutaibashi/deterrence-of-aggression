// Named hills raised on the relief (owner, 2026-12-04): a height the heightmap is too coarse to show, such as Jabal
// Zayn al-Abidin north of Hama (about 600 m, some 300 m over the plain), is added to the height field as a smooth
// mound. Everything that stands on the terrain samples that one field (heightAt / surfaceAt), so the mesh, its normal
// map, the pads, units, pins, fires and tabs all follow the hill. The control wash is painted in map space, so the
// hill takes the colour of whoever holds the ground, like any other ground. No three.js here: tested in node.

import type { HeightField, TerrainMeta } from '../data/types';
import { boardDepthOf, metresPerUnit, toWorld, WORLD_WIDTH } from './world';

export interface Hill {
    id: string;
    nameAr: string;
    /** The summit, where the position on it stands. */
    lon: number;
    lat: number;
    /** True rise over the plain around it (metres). */
    riseM: number;
    /**
     * Drawn this many times taller than the relief's own exaggeration: at x7 alone a 300 m rise is a quarter of a
     * scene unit, lost under a camp pad 12 km across, so a named hill is lifted until it reads as a mountain.
     */
    boost: number;
    /** Half-widths of its foot (scene units, about 8 km each), east-west and north-south. */
    footX: number;
    footZ: number;
    /**
     * The foot's half-width on the south side, when a landmark stands there and the foot is pulled in to leave it the
     * plain (the flank is then steeper on that side). footZ when omitted.
     */
    footS?: number;
    /** Part of the foot (0..1) that is the flat summit the camp stands on: top x footX by top x footZ, on every side. */
    top: number;
    /** The camp on its summit is drawn at this size (1 as built), so it fits the summit. */
    padScale: number;
}

/**
 * The table of named hills. Jabal Zayn al-Abidin (days.json d6s1, a regime base): narrower north-south, and its foot
 * pulled in on the south, where it rises steeply over Hama, so the norias of Hama (landmarks.ts) stand on the plain
 * apart from it; its camp is drawn small enough for the summit.
 */
export const HILLS: Hill[] = [
    { id: 'zayn-al-abidin', nameAr: 'جبل زين العابدين', lon: 36.767, lat: 35.203, riseM: 300, boost: 3.5, footX: 1.7, footZ: 1.0, footS: 0.72, top: 0.5, padScale: 0.5 },
];

/** How far the foot's outline wobbles in and out with direction (a fraction of the distance), so no hill is a cone. */
const WOBBLE = 0.08;

/** How far south of its summit a hill reaches at most (its foot there, the wobble included), in scene units. */
export const southReach = (hill: Hill) => (hill.footS ?? hill.footZ) / (1 - WOBBLE);

/**
 * Height share at normalised distance d from the summit (0 summit, 1 the foot): whole on the flat top (d <= top),
 * nothing from the foot out, and a smootherstep between, flat where it meets the summit and the plain.
 */
export function hillFalloff(d: number, top: number): number {
    if (d <= top) return 1;
    if (d >= 1) return 0;
    const t = (d - top) / (1 - top);
    return 1 - t * t * t * (t * (t * 6 - 15) + 10);
}

/** Field units (true-scale scene units, as the height field stores them) the summit is raised by. */
export const summitLift = (hill: Hill, meta: TerrainMeta) => (hill.riseM * hill.boost) / metresPerUnit(meta);

/** A fixed phase per hill from its id, so its outline is always the same. */
function phase(id: string): number {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    return ((h >>> 0) / 4294967296) * Math.PI * 2;
}

/** How strongly the flanks are cut into spurs and gullies running down from the summit (an exponent's swing). */
const SPURS = 0.6;

/**
 * Height share at (dx, dz) from the summit: whole on the flat summit's ellipse (top x the foot), nothing past the
 * foot's ellipse (footS its south half-width, its outline wobbled with direction), and between them, along each ray
 * from the summit, the falloff from the summit's edge to the foot. The flanks are cut into spurs and gullies (the share
 * raised to a power that swings with direction, so the summit and the foot stay where they are and every direction
 * still falls steadily).
 */
function share(hill: Hill, dx: number, dz: number, ph: number): number {
    const dT = Math.hypot(dx / (hill.top * hill.footX), dz / (hill.top * hill.footZ));
    if (dT <= 1) return 1;
    const a = Math.atan2(dz / hill.footZ, dx / hill.footX);
    const wob = 0.6 * Math.sin(3 * a + ph) + 0.4 * Math.sin(5 * a + ph * 1.7);
    const footZ = dz > 0 ? (hill.footS ?? hill.footZ) : hill.footZ;
    const dF = Math.hypot(dx / hill.footX, dz / footZ) * (1 + WOBBLE * wob);
    if (dF >= 1) return 0;
    // Both grow in proportion along the ray, so this is 0 at the summit's edge and 1 at the foot, linear between.
    const t = ((dT - 1) * dF) / (dT - dF);
    const f = hillFalloff(hill.top + t * (1 - hill.top), hill.top);
    if (f <= 0 || f >= 1) return f;
    const spur = 0.6 * Math.sin(7 * a + ph * 2.3) + 0.4 * Math.sin(12 * a + ph * 3.1);
    return Math.pow(f, 1 + SPURS * spur);
}

/** How much the hills raise world (x, z), in field units. */
export function hillLift(x: number, z: number, meta: TerrainMeta, hills: Hill[] = HILLS): number {
    let lift = 0;
    for (const hill of hills) {
        const [cx, cz] = toWorld(hill.lon, hill.lat, meta);
        const dx = x - cx;
        const dz = z - cz;
        if (Math.abs(dx) > hill.footX * 1.2 || dz < -hill.footZ * 1.2 || dz > southReach(hill)) continue;
        lift += summitLift(hill, meta) * share(hill, dx, dz, phase(hill.id));
    }
    return lift;
}

/** A copy of the field with the hills added (the same field when there are none). Row 0 is north, as decoded. */
export function raiseHills(field: HeightField, meta: TerrainMeta, hills: Hill[] = HILLS): HeightField {
    if (!hills.length) return field;
    const { width: w, height: h } = field;
    const data = new Float32Array(field.data);
    const depth = boardDepthOf(meta);
    const colX = (c: number) => -WORLD_WIDTH / 2 + (c / (w - 1)) * WORLD_WIDTH;
    const rowZ = (r: number) => -depth / 2 + (r / (h - 1)) * depth;
    for (const hill of hills) {
        const [cx, cz] = toWorld(hill.lon, hill.lat, meta);
        const c0 = Math.max(0, Math.floor(((cx - hill.footX * 1.2 + WORLD_WIDTH / 2) / WORLD_WIDTH) * (w - 1)));
        const c1 = Math.min(w - 1, Math.ceil(((cx + hill.footX * 1.2 + WORLD_WIDTH / 2) / WORLD_WIDTH) * (w - 1)));
        const r0 = Math.max(0, Math.floor(((cz - hill.footZ * 1.2 + depth / 2) / depth) * (h - 1)));
        const r1 = Math.min(h - 1, Math.ceil(((cz + hill.footZ * 1.2 + depth / 2) / depth) * (h - 1)));
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) data[r * w + c] += hillLift(colX(c), rowZ(r), meta, [hill]);
    }
    return { data, width: w, height: h };
}

/** The hill whose summit a position at (lon, lat) stands on: within 2 km of it. */
export function hillAt(lon: number, lat: number, hills: Hill[] = HILLS): Hill | null {
    for (const hill of hills) {
        const dx = (lon - hill.lon) * Math.cos((lat * Math.PI) / 180) * 111.32;
        const dy = (lat - hill.lat) * 111.32;
        if (Math.hypot(dx, dy) <= 2) return hill;
    }
    return null;
}
