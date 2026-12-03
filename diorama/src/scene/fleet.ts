// Pure parts of the moving miniatures: which models a column carries, how it drives along its path, and when its dust
// puffs were raised. Everything is a function of the step clock, so a frozen clock (?t=) draws the same frame.

import type { Actor } from '../data/types';

export type ModelName =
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
    | 'airbase';

export const modelUrl = (name: ModelName) => `./models/${name}.glb`;

/** Centre-to-centre distance between the units of a column (scene units). */
export const UNIT_SPACING = 0.8;
/** Captured tanks join the liberating columns from Hama (day 8) on. */
const TANKS_FROM_DAY = 8;

/** The models of a column, leader first (spec 5.2, 5.3.1). Israel never gets miniatures. */
export function columnModels(actor: Actor, units: number, day: number): ModelName[] {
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
    return Array.from({ length: units }, (_, i) => order[i % order.length]);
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

/** Point and unit direction at distance `s`; before the start and past the end it runs on along the end segments. */
export function along(path: Path2, s: number): { x: number; z: number; dx: number; dz: number } {
    const { pts, cum } = path;
    let i = 0;
    while (i < pts.length - 2 && s > cum[i + 1]) i++;
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[i + 1];
    const len = cum[i + 1] - cum[i] || 1;
    const dx = (x1 - x0) / len;
    const dz = (z1 - z0) / len;
    const d = s - cum[i];
    return { x: x0 + dx * d, z: z0 + dz * d, dx, dz };
}

/** Distance along the path of unit `i` when the leader has covered `progress` (0..1) of it. */
export function unitDistance(path: Path2, i: number, progress: number): number {
    return progress * path.length - i * UNIT_SPACING;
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
