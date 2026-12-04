// The landmarks that stand in place of the brass pins (owner, 4 Dec): the Citadel of Aleppo, the norias of Hama, the
// new clock tower of Homs, the Umayyad Mosque, the Omari Mosque of Daraa, Saydnaya prison, and the clock tower of Idlib
// (held before the battle, so lit from the first step). Pure: which place gets which model, where it stands, the step
// its place is liberated (found in the data, never hard-coded), how lit it is at a clock time, and how the fighting
// (fire, smoke, impacts, tracers, left equipment) and the pads keep off it.

import type { GeoDay, TerrainMeta } from '../data/types';
import { toWorld } from '../geo/world';
import { FOOTPRINT_GAP, type Placed, type Rect } from './layout';

export type LandmarkModel = 'citadel' | 'norias' | 'clock' | 'umayyad' | 'omari' | 'saydnaya' | 'idlib';

export interface LandmarkDef {
    /** The place's name as the data writes it (a city of the basemap, or a place in days.json). */
    place: string;
    model: LandmarkModel;
    /**
     * Its ground rectangle in its own frame (+Z toward the viewer; it is never turned) and its height: the LOD0 bounds
     * of public/models/<model>.glb (scripts/bounds.mjs, 2026-12-04). Rebuild the GLBs and these must be measured again.
     */
    rect: Rect;
    height: number;
    /** How bright its windows come on (1 full): Saydnaya's soft, as befits the place. */
    glow: number;
    /**
     * World offset (x east, z south; scene units, 1 is about 8 km) from its place's pin to where it stands, when the
     * oversized model would otherwise stand on something the board raises there. Only the norias: Hama's pin is under a
     * unit south of Jabal Zayn al-Abidin's summit (geo/hills.ts), so they stand 2 km south, on the plain at its foot.
     */
    nudge?: [number, number];
}

export const LANDMARKS: LandmarkDef[] = [
    { place: 'حلب', model: 'citadel', rect: { minX: -0.839, maxX: 0.839, minZ: -0.719, maxZ: 0.974 }, height: 0.595, glow: 1 },
    { place: 'حماة', model: 'norias', rect: { minX: -0.71, maxX: 0.698, minZ: -0.348, maxZ: 0.39 }, height: 0.47, glow: 1, nudge: [0, 0.25] },
    { place: 'حمص', model: 'clock', rect: { minX: -0.429, maxX: 0.429, minZ: -0.429, maxZ: 0.429 }, height: 1.235, glow: 1 },
    { place: 'دمشق', model: 'umayyad', rect: { minX: -0.778, maxX: 0.778, minZ: -0.498, maxZ: 0.498 }, height: 0.695, glow: 1 },
    { place: 'درعا', model: 'omari', rect: { minX: -0.458, maxX: 0.458, minZ: -0.408, maxZ: 0.408 }, height: 0.51, glow: 1 },
    { place: 'سجن صيدنايا', model: 'saydnaya', rect: { minX: -0.728, maxX: 0.728, minZ: -0.668, maxZ: 0.668 }, height: 0.238, glow: 0.55 },
    { place: 'إدلب', model: 'idlib', rect: { minX: -0.399, maxX: 0.399, minZ: -0.399, maxZ: 0.399 }, height: 0.795, glow: 1 },
];

/** litAt of a landmark whose place was held by the liberating forces before the battle: lit on every step. */
export const HELD_BEFORE = -1;

/** The landmark that stands for a place, if any (by its name). */
export const landmarkFor = (nameAr: string): LandmarkDef | undefined => LANDMARKS.find((l) => l.place === nameAr.trim());
/** Whether a place is drawn as a landmark (and so never as a pin or a pad). */
export const isLandmarkPlace = (nameAr: string) => landmarkFor(nameAr) !== undefined;

/**
 * Flat index of the step a place is liberated: the first with it captured by the liberating forces (a place only
 * named again, `capture: false`, does not count). Null when the data never has it so.
 */
export function litIndex(days: GeoDay[], place: string): number | null {
    let index = 0;
    for (const d of days)
        for (const step of d.steps) {
            if (step.celebrate?.trim() === place || step.places.some((p) => p.nameAr.trim() === place && p.capture !== false && p.actor === 'liberated')) return index;
            index++;
        }
    return null;
}

export interface LandmarkSite {
    def: LandmarkDef;
    lon: number;
    lat: number;
    /** World x, z of its centre. */
    x: number;
    z: number;
    /** Flat index of the step it lights (litIndex), HELD_BEFORE when lit from the start, null never. */
    litAt: number | null;
}

/**
 * Every landmark the data has a place for: at its city's pin (basemap), else where days.json puts the place, moved by
 * its nudge. `heldAtStart` (who holds a place in the first step's snapshot is the liberating forces) lights from the
 * first step a place the data never has captured, because it was held before the battle (Idlib).
 */
export function landmarkSites(
    days: GeoDay[],
    cities: { nameAr: string; lon: number; lat: number }[],
    meta: TerrainMeta,
    heldAtStart?: (lon: number, lat: number) => boolean,
): LandmarkSite[] {
    return LANDMARKS.flatMap((def) => {
        const where = cities.find((c) => c.nameAr.trim() === def.place) ?? days.flatMap((d) => d.steps.flatMap((s) => s.places)).find((p) => p.nameAr.trim() === def.place);
        if (!where) return [];
        const [px, pz] = toWorld(where.lon, where.lat, meta);
        const [dx, dz] = def.nudge ?? [0, 0];
        const lit = litIndex(days, def.place);
        const litAt = lit === null && heldAtStart?.(where.lon, where.lat) ? HELD_BEFORE : lit;
        return [{ def, lon: where.lon, lat: where.lat, x: px + dx, z: pz + dz, litAt }];
    });
}

/** A landmark's footprint as the pads' layout keeps off it: its rectangle grown by half the gap between footprints. */
export function landmarkPlaced(s: LandmarkSite): Placed {
    const g = FOOTPRINT_GAP / 2;
    const r = s.def.rect;
    return { x: s.x, z: s.z, yaw: 0, rect: { minX: r.minX - g, maxX: r.maxX + g, minZ: r.minZ - g, maxZ: r.maxZ + g } };
}

// ---------- lighting up ----------

/** How long a landmark takes to light up, and its gate to swing open (ms). */
export const LIGHT_MS = 1000;
export const GATE_MS = 2400;

const ease = (k: number) => {
    const c = Math.min(Math.max(k, 0), 1);
    return c * c * (3 - 2 * c);
};

function rise(litAt: number | null, index: number, t: number, switchAt: number, reduced: boolean, dur: number): number {
    if (litAt === null || index < litAt) return 0;
    if (index > litAt) return 1;
    if (reduced) return t >= switchAt ? 1 : 0;
    return ease((t - switchAt) / dur);
}

/**
 * How lit a landmark is (0 muted and dark, 1 lit) at step `index`, clock `t`: dark before the step its place is
 * liberated; on that step it warms up over LIGHT_MS from the step's switch cue (at once with reduced motion); lit on
 * every step after, and on the memorial.
 */
export const landmarkLight = (litAt: number | null, index: number, t: number, switchAt: number, reduced: boolean) => rise(litAt, index, t, switchAt, reduced, LIGHT_MS);

/** How far Saydnaya's gate has swung open (0 shut, 1 open), on the same cue, calmly over GATE_MS. */
export const gateOpen = (litAt: number | null, index: number, t: number, switchAt: number, reduced: boolean) => rise(litAt, index, t, switchAt, reduced, GATE_MS);

// ---------- keeping the fighting off ----------

/** How far past a landmark's footprint an effect is kept (scene units). */
const CLEAR = 0.12;

/**
 * World (x, z) moved, if it falls on a landmark, just clear of the footprint (by CLEAR, plus `reach` for something
 * that wide around the point, such as a group of left vehicles or a smoke column), along the shortest way out.
 * `front` (for a smoke column) also keeps it that far off the landmark's viewer side (+Z: the camera leans over the
 * table from the south, so a column there would stand in front of it) and never lets it out that way. `facing` (for
 * an impact) leaves instead on the side the point lies from the landmark's own spot, so a hit stays on its target's
 * side of the city. Unmoved when clear.
 */
export function clearOfLandmarks(x: number, z: number, sites: LandmarkSite[], reach = 0, front = 0, facing = false): [number, number] {
    let px = x;
    let pz = z;
    for (const s of sites) {
        const r = s.def.rect;
        const m = CLEAR + reach;
        const lx = px - s.x;
        const lz = pz - s.z;
        if (lx <= r.minX - m || lx >= r.maxX + m || lz <= r.minZ - m || lz >= r.maxZ + m + front) continue;
        const ways: [number, number, number][] = [
            [r.maxX + m - lx, 1, 0],
            [lx - (r.minX - m), -1, 0],
            [lz - (r.minZ - m), 0, -1],
        ];
        if (front <= 0) ways.push([r.maxZ + m - lz, 0, 1]);
        ways.sort((a, b) => a[0] - b[0]);
        const out: [number, number] = Math.abs(lx) >= Math.abs(lz) ? [lx < 0 ? -1 : 1, 0] : [0, lz < 0 ? -1 : 1];
        const facingWay = facing ? ways.find((w) => w[1] === out[0] && w[2] === out[1]) : undefined;
        const [d, ux, uz] = facingWay ?? ways[0];
        px += ux * (d + 1e-6);
        pz += uz * (d + 1e-6);
    }
    return [px, pz];
}

/** Whether a tracer lane keeps off every landmark (neither end on one). */
export function tracerClear(lane: { from: [number, number]; to: [number, number] }, sites: LandmarkSite[]): boolean {
    const on = ([x, z]: [number, number]) => {
        const [cx, cz] = clearOfLandmarks(x, z, sites);
        return cx !== x || cz !== z;
    };
    return !on(lane.from) && !on(lane.to);
}

/** How far a column's path keeps off a landmark's footprint (its vehicles and walkers are about this wide). */
export const COLUMN_REACH = 0.3;
/** Step of the path sampling that finds where it enters and leaves a landmark. */
const SAMPLE = 0.04;
/** Corners of the way round sit this much further out, so the legs between them never graze the zone. */
const ROUND_OUT = 0.02;
/** A column whose whole drive lay on a landmark drives in this far from outside instead (scene units). */
const PARK_QUEUE = 0.6;
/** How far back along its first leg a column's waiting units may stand (UNIT_SPACING times the longest column). */
const QUEUE_BACK = 4;

type Pt = [number, number];
interface Zone {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
}
const inZone = (b: Zone, [x, z]: Pt) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ;

/** Whether segment a-b crosses the zone (Liang-Barsky clip). */
function segmentHits(b: Zone, a: Pt, c: Pt): boolean {
    let t0 = 0;
    let t1 = 1;
    const dx = c[0] - a[0];
    const dz = c[1] - a[1];
    const clips: [number, number][] = [
        [-dx, a[0] - b.minX],
        [dx, b.maxX - a[0]],
        [-dz, a[1] - b.minZ],
        [dz, b.maxZ - a[1]],
    ];
    for (const [p, q] of clips) {
        if (p === 0) {
            if (q <= 0) return false;
            continue;
        }
        const t = q / p;
        if (p < 0) t0 = Math.max(t0, t);
        else t1 = Math.min(t1, t);
        if (t0 >= t1) return false;
    }
    return true;
}

/** The way round the zone's rim from near point a to near point c, the shorter way: the corners passed. */
function rimBetween(b: Zone, a: Pt, c: Pt): Pt[] {
    const w = b.maxX - b.minX;
    const h = b.maxZ - b.minZ;
    const per = 2 * (w + h);
    // Rim parameter, counter-clockwise from (minX, minZ): bottom, right, top, left.
    const at = ([x, z]: Pt) => {
        const cx = Math.min(Math.max(x, b.minX), b.maxX);
        const cz = Math.min(Math.max(z, b.minZ), b.maxZ);
        const d = [cz - b.minZ, b.maxX - cx, b.maxZ - cz, cx - b.minX];
        const side = d.indexOf(Math.min(...d));
        return [cx - b.minX, w + (cz - b.minZ), w + h + (b.maxX - cx), 2 * w + h + (b.maxZ - cz)][side];
    };
    const o = ROUND_OUT;
    const corners: [number, Pt][] = [
        [0, [b.minX - o, b.minZ - o]],
        [w, [b.maxX + o, b.minZ - o]],
        [w + h, [b.maxX + o, b.maxZ + o]],
        [2 * w + h, [b.minX - o, b.maxZ + o]],
    ];
    const ta = at(a);
    const tc = at(c);
    const fwd = (((tc - ta) % per) + per) % per;
    const dir = fwd <= per / 2 ? 1 : -1;
    const span = dir > 0 ? fwd : per - fwd;
    const passed: [number, Pt][] = [];
    for (const [t, p] of corners) {
        const d = dir > 0 ? (((t - ta) % per) + per) % per : (((ta - t) % per) + per) % per;
        if (d > 0 && d < span) passed.push([d, p]);
    }
    return passed.sort((x, y) => x[0] - y[0]).map(([, p]) => p);
}

function aroundOne(pts: Pt[], s: LandmarkSite): Pt[] {
    const b = zoneOf(s);
    let hits = pts.length === 1 && inZone(b, pts[0]);
    for (let i = 1; i < pts.length && !hits; i++) hits = segmentHits(b, pts[i - 1], pts[i]);
    if (!hits) return pts;
    // Sample finely, keeping the original corners, and mark each sample in or out.
    const dense: Pt[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1];
        const [cx, cz] = pts[i];
        const n = Math.max(1, Math.ceil(Math.hypot(cx - ax, cz - az) / SAMPLE));
        for (let k = 1; k < n; k++) dense.push([ax + ((cx - ax) * k) / n, az + ((cz - az) * k) / n]);
        dense.push(pts[i]);
    }
    const inside = dense.map((p) => inZone(b, p));
    if (inside.every(Boolean)) {
        // A short drive wholly on it (into the town at its foot): it parks just outside, on the side nearest where it
        // set off, the rest of the column queued outward behind.
        const [x, z] = pts[0];
        const o = ROUND_OUT;
        const ways: [number, Pt, Pt][] = [
            [x - b.minX, [b.minX - o, z], [-1, 0]],
            [b.maxX - x, [b.maxX + o, z], [1, 0]],
            [z - b.minZ, [x, b.minZ - o], [0, -1]],
            [b.maxZ - z, [x, b.maxZ + o], [0, 1]],
        ];
        ways.sort((p, q) => p[0] - q[0]);
        const [, p, [ux, uz]] = ways[0];
        return [[p[0] + ux * PARK_QUEUE, p[1] + uz * PARK_QUEUE], p];
    }
    const out: Pt[] = [];
    let i = 0;
    while (i < dense.length) {
        if (!inside[i]) {
            out.push(dense[i++]);
            continue;
        }
        let j = i;
        while (j < dense.length && inside[j]) j++;
        // Setting off from it: start outside. Ending on it: stop short. Through it: go round by the rim.
        if (out.length && j < dense.length) out.push(...rimBetween(b, out[out.length - 1], dense[j]));
        i = j;
    }
    return out.length === 1 ? [out[0], out[0]] : out;
}

const zoneOf = (s: LandmarkSite): Zone => {
    const r = s.def.rect;
    const m = COLUMN_REACH;
    return { minX: s.x + r.minX - m, maxX: s.x + r.maxX + m, minZ: s.z + r.minZ - m, maxZ: s.z + r.maxZ + m };
};

/**
 * Before it sets off, a column's units wait behind its leader back along its first leg, extended (fleet.ts
 * unitDistance). If that line would cross a landmark, a first leg is put in front, square to it and away from the
 * landmark, so they wait to the side instead.
 */
function queueClear(pts: Pt[], sites: LandmarkSite[]): Pt[] {
    if (pts.length < 2) return pts;
    const zones = sites.map(zoneOf);
    const [x0, z0] = pts[0];
    const [x1, z1] = pts[1];
    const l = Math.hypot(x1 - x0, z1 - z0);
    if (l < 1e-9) return pts;
    const clear = (a: Pt, c: Pt) => zones.every((b) => !segmentHits(b, a, c));
    const back = (ux: number, uz: number, x: number, z: number): Pt => [x - ux * QUEUE_BACK, z - uz * QUEUE_BACK];
    const [ux, uz] = [(x1 - x0) / l, (z1 - z0) / l];
    if (clear(back(ux, uz, x0, z0), [x0 - ux * 1e-6, z0 - uz * 1e-6])) return pts;
    // The waiting place P, PARK_QUEUE off the start: first square to the first leg, away from the nearest landmark,
    // then round from there by 30-degree steps, the first whose leg to the start and line back are clear.
    const near = sites.reduce((m, s) => (Math.hypot(s.x - x0, s.z - z0) < Math.hypot(m.x - x0, m.z - z0) ? s : m));
    const base = Math.atan2(ux, -uz) + (-uz * (x0 - near.x) + ux * (z0 - near.z) < 0 ? Math.PI : 0);
    for (let k = 0; k < 12; k++) {
        const ang = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6);
        const [dx, dz] = [Math.cos(ang), Math.sin(ang)];
        const p: Pt = [x0 + dx * PARK_QUEUE, z0 + dz * PARK_QUEUE];
        // The units stand back from P along the new first leg, i.e. further out the same way.
        if (clear(p, pts[0]) && clear([p[0] + dx * QUEUE_BACK, p[1] + dz * QUEUE_BACK], p)) return [p, ...pts];
    }
    return pts;
}

/**
 * A column's world path kept off every landmark: through one, it goes round by the shorter way just outside the
 * footprint (COLUMN_REACH clear); ending on one, it stops short; setting off from one, it starts outside. The same
 * array when it already keeps clear.
 */
export function routeAroundLandmarks(pts: Pt[], sites: LandmarkSite[], { queue = true }: { queue?: boolean } = {}): Pt[] {
    let out = pts;
    for (const s of sites) out = aroundOne(out, s);
    // A column with a tail waits along it, not on its first leg: no waiting place is put in front.
    if (queue) out = queueClear(out, sites);
    return out;
}

// ---------- standing on the relief ----------

/** How far the highest ground under a landmark may rise above the height its name and box are reckoned from. */
const RISE_THROUGH = 0.06;

/**
 * The height a landmark's name tab and declutter box are reckoned from (the model itself is draped on the ground,
 * Landmarks.tsx), from the ground under its footprint (3 x 3 samples): its mean, but never more than RISE_THROUGH under
 * the highest.
 */
export function landmarkBaseY(s: LandmarkSite, height: (x: number, z: number) => number): number {
    const r = s.def.rect;
    let max = -Infinity;
    let sum = 0;
    for (const u of [0, 0.5, 1])
        for (const v of [0, 0.5, 1]) {
            const h = height(s.x + r.minX + (r.maxX - r.minX) * u, s.z + r.minZ + (r.maxZ - r.minZ) * v);
            max = Math.max(max, h);
            sum += h;
        }
    return Math.max(sum / 9, max - RISE_THROUGH);
}
