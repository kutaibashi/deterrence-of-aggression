// Pure planning for the fighting effects: where tracer streaks fly, where an effect aims when it lands on a regime
// position (the position's moved slot, not its raw coordinates), and which smoke columns stand at a step and how
// thick. No three.js or React here, so it is tested in node.

import type { ControlFile, GeoDay, TerrainMeta } from '../data/types';
import { toWorld } from '../geo/world';
import { choreograph } from '../story/choreograph';
import { STEP_END_MS } from '../scene/plans';

export interface TracerLane {
    /** World x, z where the streak leaves and where it ends, on opposite sides of the front line. */
    from: [number, number];
    to: [number, number];
    /** The polyline vertices (indices) of the segment it crosses. */
    seg: [number, number];
    /** 0..1 offset of its firing cycle, and the cycle length in ms. */
    phase: number;
    period: number;
}

/** Deterministic 0..1 noise from integers (a frozen ?t= frame draws the same tracers). */
export function hash01(a: number, b: number, c = 0): number {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return s - Math.floor(s);
}

/**
 * Streaks crossing a front polyline (world x, z) both ways: lanes spread evenly along its length, each leaving from
 * 0.35-0.9 units off one side and ending 0.25-0.7 units off the other. Three in five fly from the left of the line's
 * direction, two in five back.
 */
export function tracerLanes(line: [number, number][], count: number, seed: number): TracerLane[] {
    if (line.length < 2 || count <= 0) return [];
    const cum = [0];
    for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const total = cum[cum.length - 1];
    if (total <= 1e-9) return [];
    const lanes: TracerLane[] = [];
    for (let i = 0; i < count; i++) {
        const s = ((i + hash01(seed, i, 1)) / count) * total;
        let k = 1;
        while (k < line.length - 1 && cum[k] < s) k++;
        const a = line[k - 1];
        const b = line[k];
        const len = cum[k] - cum[k - 1] || 1e-9;
        const u = Math.min(Math.max((s - cum[k - 1]) / len, 0.02), 0.98);
        const tx = (b[0] - a[0]) / len;
        const tz = (b[1] - a[1]) / len;
        const px = a[0] + (b[0] - a[0]) * u;
        const pz = a[1] + (b[1] - a[1]) * u;
        // Left normal of the segment's direction; `way` picks which side the streak leaves from.
        const nx = -tz;
        const nz = tx;
        const way = i % 5 < 3 ? 1 : -1;
        const out = 0.35 + 0.55 * hash01(seed, i, 2);
        const inn = 0.25 + 0.45 * hash01(seed, i, 3);
        const slant = (hash01(seed, i, 4) - 0.5) * 0.5;
        lanes.push({
            from: [px + nx * out * way, pz + nz * out * way],
            to: [px - nx * inn * way + tx * slant, pz - nz * inn * way + tz * slant],
            seg: [k - 1, k],
            phase: hash01(seed, i, 5),
            period: 280 + 320 * hash01(seed, i, 6),
        });
    }
    return lanes;
}

/** Within this distance an effect's place is the position there. */
const SAME_KM = 3;
const km = (a: [number, number], b: [number, number]) => {
    const dx = (a[0] - b[0]) * Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180)) * 111.32;
    return Math.hypot(dx, (a[1] - b[1]) * 111.32);
};

/**
 * World x, z an effect at lon/lat lands on: the slot of the position there (slots are pushed apart from their raw
 * coordinates so neighbouring models do not overlap), else the point itself.
 */
export function aimAt(lonlat: [number, number], slots: { lon: number; lat: number; x: number; z: number }[], meta: TerrainMeta): [number, number] {
    let best: { x: number; z: number } | null = null;
    let bestKm = SAME_KM;
    for (const s of slots) {
        const d = km(lonlat, [s.lon, s.lat]);
        if (d < bestKm) {
            bestKm = d;
            best = s;
        }
    }
    return best ? [best.x, best.z] : toWorld(lonlat[0], lonlat[1], meta);
}

export interface SmokeColumn {
    lon: number;
    lat: number;
    /** Steps since the burn-out that raised it (0 = this step). */
    age: number;
    /** Clock time it started rising in its own step. */
    at: number;
}

/** Steps a column takes to thin away after its own step (the choreographer's fadeSteps). */
export const SMOKE_FADE_STEPS = 3;

/** Smoke columns standing at a step: this step's burn-outs and those of the three steps before. None when reduced. */
export function smokeColumns(days: GeoDay[], index: number, { meta, control, reduced }: { meta: TerrainMeta; control: ControlFile; reduced: boolean }): SmokeColumn[] {
    if (reduced) return [];
    const flat = days.flatMap((d) => d.steps);
    const out: SmokeColumn[] = [];
    for (let j = Math.max(0, index - SMOKE_FADE_STEPS); j <= Math.min(index, flat.length - 1); j++) {
        const step = flat[j];
        for (const a of choreograph(step, j > 0 ? flat[j - 1] : null, { reduced, meta, snapshot: control[step.control] })) {
            if (a.type === 'smoke') out.push({ lon: a.at_[0], lat: a.at_[1], age: index - j, at: a.at });
        }
    }
    return out;
}

/** How thick a column is: full through its own step, then thinning evenly to nothing over the next three. */
export function smokeWeight(age: number, t: number): number {
    if (age <= 0) return 1;
    const k = Math.min(Math.max(t / STEP_END_MS, 0), 1);
    return Math.min(Math.max(1 - (age - 1 + k) / SMOKE_FADE_STEPS, 0), 1);
}

// ---------- the night glow of burning places ----------

/** A place that glows after dark: a fire of this step (age 0) or a place burnt in an earlier step, still smoking. */
export interface GlowSite {
    x: number;
    z: number;
    /** Clock window (ms) of its fire (age 0); the whole step for embers. */
    at: number;
    end: number;
    /** Steps since it burnt. */
    age: number;
}

/** What is left of a fire's glow once its flames are down (and an ember's glow at its first full step). */
const EMBER = 0.45;
const smooth = (a: number, b: number, x: number) => {
    const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return k * k * (3 - 2 * k);
};

/** The places that glow at a step: its fires, and the earlier steps' burnt places whose smoke still stands. */
export function glowSites(fires: { x: number; z: number; at: number; end: number }[], smokes: { x: number; z: number; age: number }[]): GlowSite[] {
    return [...fires.map((f) => ({ x: f.x, z: f.z, at: f.at, end: f.end, age: 0 })), ...smokes.filter((s) => s.age >= 1).map((s) => ({ x: s.x, z: s.z, at: 0, end: STEP_END_MS, age: s.age }))];
}

/** A fire's unsteady light, 0.64..1, at wall time `time` (s); each place (`seed`) out of step. Steady (1) with reduced motion. */
export function burnFlicker(time: number, seed: number, reduced: boolean): number {
    if (reduced) return 1;
    const f = 0.6 * Math.sin(time * 7.3 + seed * 2.1) + 0.4 * Math.sin(time * 12.7 + seed * 5.3);
    return 0.82 + 0.18 * f;
}

/**
 * How bright a site's glow on the ground is (0..1): nothing by day (`night` from sky.night), and after dark a fire's
 * glow rises with its flames from the burn-out cue and sinks to embers as they die at the step's end; a burnt place
 * keeps that ember glow through the next steps, thinning with its smoke (smokeWeight). Times its flicker.
 */
export function glowLevel(site: GlowSite, t: number, night: number, time: number, reduced: boolean, seed = 0): number {
    if (night <= 0) return 0;
    let env: number;
    if (site.age === 0) {
        const local = t - site.at;
        if (local < 0) return 0;
        const span = site.end - site.at;
        env = smooth(0, 450, local) * (1 - (1 - EMBER) * smooth(span - 900, span, local));
    } else env = EMBER * smokeWeight(site.age, t);
    return env <= 0 ? 0 : night * env * burnFlicker(time, seed, reduced);
}
