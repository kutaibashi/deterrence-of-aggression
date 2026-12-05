// Pure parts of the moving miniatures: which models a column carries, how it drives along its path, and when its dust
// puffs were raised. Everything is a function of the step clock, so a frozen clock (?t=) draws the same frame.

import type { Actor } from '../data/types';

export type ModelName =
    | 'motorcycle'
    | 'technical'
    | 'bmp1'
    | 'rocket-pickup'
    | 't55'
    | 't72'
    | 'armoured-car'
    | 'artillery'
    | 'shaheen'
    | 'jet'
    | 'base'
    | 'airbase'
    | 'walker'
    | 'guard';

/**
 * The file a model's LOD is drawn from. The high tier (LOD0) draws the T-55 from t55-detail.glb, the trailer's detailed
 * tank (blender/build_detailed_t55.py, same size and the board's own LOD1); the low tier keeps the lighter t55.glb.
 */
export const modelUrl = (name: ModelName, lod: 0 | 1 = 1) => `./models/${name === 't55' && lod === 0 ? 't55-detail' : name}.glb`;

/** Centre-to-centre distance between the units of a column (scene units). */
export const UNIT_SPACING = 0.8;
/** Captured tanks join the liberating columns from Hama (day 8) on. */
const TANKS_FROM_DAY = 8;

/** Dual-sport motorcycles riding at the head of each liberating column, ahead of its vehicles. */
const BIKES_AHEAD = 2;
/**
 * Steps whose liberated-coloured column is the SNA's ("Dawn of Freedom", Tal Rifaat and Menagh on 1 Dec), not the
 * operation's. The data has no SNA actor, so they are listed here; the SNA gets the vehicles but no motorcycles.
 */
export const SNA_STEPS: ReadonlySet<string> = new Set(['d5s5']);

/**
 * The models of a column, leader first (spec 5.2, 5.3.1, 6.1 item 5): `units` vehicles, and for the liberating forces
 * (not the SNA) BIKES_AHEAD motorcycles in front of them (each with its rider, part of the model) and one group of
 * fighters on foot (a 'walker' slot, footFormation) between the motorcycles and the vehicles. Israel never gets
 * miniatures.
 */
export function columnModels(actor: Actor, units: number, day: number, { sna = false, retreat = false }: { sna?: boolean; retreat?: boolean } = {}): ModelName[] {
    // The regime pulling back (spec 6.1 item 2): tanks with pickups between them.
    if (retreat) return Array.from({ length: units }, (_, i) => (i % 2 ? 'technical' : 't72'));
    let order: ModelName[];
    switch (actor) {
        case 'liberated':
            order = day >= TANKS_FROM_DAY ? ['t55', 'technical', 'bmp1', 'rocket-pickup', 'technical'] : ['technical', 'bmp1', 'rocket-pickup', 'technical', 'bmp1'];
            break;
        case 'sdf':
        case 'sfa':
            order = ['armoured-car'];
            break;
        case 'regime':
            order = ['t72'];
            break;
        case 'isis':
            order = ['technical'];
            break;
        case 'idf':
            return [];
    }
    const vehicles = Array.from({ length: units }, (_, i) => order[i % order.length]);
    return actor === 'liberated' && !sna ? [...Array<ModelName>(BIKES_AHEAD).fill('motorcycle'), 'walker', ...vehicles] : vehicles;
}

/** At most this many fighters walk with one column (the owner: "a few per column"). */
export const FOOT_MAX = 6;
const FOOT_ROW = 0.13;
const FOOT_SIDE = 0.075;
/**
 * Where the fighters of a column's group on foot walk, around their slot: [along the path, to the side] in scene
 * units. Two abreast, a little staggered; four in a column, six in one that takes a city.
 */
export function footFormation(units: number): [number, number][] {
    const n = units >= 5 ? FOOT_MAX : 4;
    const rows = Math.ceil(n / 2);
    return Array.from({ length: n }, (_, i) => {
        const row = Math.floor(i / 2);
        const side = i % 2 ? 1 : -1;
        return [((rows - 1) / 2 - row) * FOOT_ROW + (i % 2 ? -0.02 : 0.02), side * FOOT_SIDE + (row % 2 ? 0.012 : -0.012)] as [number, number];
    });
}

export interface Path2 {
    pts: [number, number][];
    /** Distance from the start to each point. */
    cum: number[];
    length: number;
}

export function makePath(pts: [number, number][]): Path2 {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, cum, length: cum[cum.length - 1] };
}

export interface Pose2 {
    x: number;
    z: number;
    dx: number;
    dz: number;
}

/** Point and unit direction at distance `s`; before the start and past the end it runs on along the end segments. */
export function along(path: Path2, s: number): Pose2 {
    return alongInto(path, s, { x: 0, z: 0, dx: 0, dz: 0 });
}

/** along() written into `out` (no allocation, for per-frame loops); returns `out`. */
export function alongInto(path: Path2, s: number, out: Pose2): Pose2 {
    const { pts, cum } = path;
    let i = 0;
    while (i < pts.length - 2 && s > cum[i + 1]) i++;
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[i + 1];
    const len = cum[i + 1] - cum[i] || 1;
    const dx = (x1 - x0) / len;
    const dz = (z1 - z0) / len;
    const d = s - cum[i];
    out.x = x0 + dx * d;
    out.z = z0 + dz * d;
    out.dx = dx;
    out.dz = dz;
    return out;
}

/**
 * Distance along the path of unit `i` when the leader has covered `progress` (0..1) of its drive. The leader sets
 * off at `start` (the path before it is the tail where the units behind it wait); with a tail the units never run
 * back past the path's first point.
 */
export function unitDistance(path: Path2, i: number, progress: number, start = 0, spacing = UNIT_SPACING): number {
    const d = start + progress * (path.length - start) - i * spacing;
    return start > 0 ? Math.max(d, 0) : d;
}

/** Leader progress 0..1: waits at the start until `at`, eases in and out over `dur`, then parks. dur 0 = arrived. */
export function leaderProgress(t: number, at: number, dur: number): number {
    if (dur <= 0) return 1;
    const k = Math.min(Math.max((t - at) / dur, 0), 1);
    return 0.5 - 0.5 * Math.cos(Math.PI * k);
}

/** Speed of the leader as a share of its peak (0..1), for how thick the dust is. */
export function leaderSpeed(t: number, at: number, dur: number): number {
    if (dur <= 0 || t <= at || t >= at + dur) return 0;
    return Math.sin((Math.PI * (t - at)) / dur);
}

/** One dust puff is raised every PUFF_MS while moving and lives DUST_LIFE_MS. */
export const PUFF_MS = 90;
export const DUST_LIFE_MS = 1400;

/** The puffs alive at `t`: emission times on a fixed PUFF_MS grid inside the move [at, at + dur], with their age. */
export function dustPuffs(t: number, at: number, dur: number, every = PUFF_MS, life = DUST_LIFE_MS): { te: number; age: number }[] {
    if (dur <= 0) return [];
    const out: { te: number; age: number }[] = [];
    const last = Math.min(t, at + dur);
    for (let n = Math.floor(last / every); n * every > t - life; n--) {
        const te = n * every;
        if (te < at) break;
        out.push({ te, age: t - te });
    }
    return out;
}

/**
 * The same puffs as dustPuffs, as a range of grid slots written into `out`: puff n was raised at te = n * every, for
 * n from out.hi down to out.lo (empty when lo > hi). No allocation, for the per-frame dust loop.
 */
export function puffRange(t: number, at: number, dur: number, every = PUFF_MS, life = DUST_LIFE_MS, out = { lo: 0, hi: -1 }): { lo: number; hi: number } {
    out.lo = 0;
    out.hi = -1;
    if (dur <= 0) return out;
    out.hi = Math.floor(Math.min(t, at + dur) / every);
    // te >= at, and te > t - life (alive).
    out.lo = Math.max(Math.ceil(at / every), Math.floor((t - life) / every) + 1);
    return out;
}
