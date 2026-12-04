// Where a column drives (spec 6.1 item 9, the owner: "dont make the columns start from the regime areas or move
// across it like its normal"). A column sets off inside its own side's ground as it stood when the step began,
// drives inside that ground to the front facing its target, and only then crosses into enemy ground on one straight
// attack leg to the target. The same ground tells a retreating regime column where its own lines are. Pure (lon/lat,
// no three.js); the ground is sampled on a coarse grid that is cached per snapshot.

import type { Actor, ControlFile, GeoStep, LonLat, MultiPolygon, Snapshot } from '../data/types';
import { inMulti, snapshotHolder } from './positions';

/** Who holds a point (null: nobody on the board, e.g. outside Syria). */
export type GroundAt = (lon: number, lat: number) => Actor | null;

const KM_PER_DEG = 111.32;
const COS_REF = Math.cos((34.5 * Math.PI) / 180);

/** Distance in km (flat approximation, fine at this scale). */
export function km(a: LonLat, b: LonLat): number {
    const dx = (a[0] - b[0]) * Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180)) * KM_PER_DEG;
    return Math.hypot(dx, (a[1] - b[1]) * KM_PER_DEG);
}

const groundCache = new WeakMap<Snapshot, WeakMap<object, GroundAt>>();
const FIRST = {};
/**
 * The ground as it stood when the step at flat `index` began: the previous step's snapshot; for the very first step
 * its own snapshot without the ground it gains (`gain` is the liberating forces' gain in that step).
 */
export function startGround(steps: GeoStep[], index: number, control: ControlFile): GroundAt {
    const prev = index > 0 ? control[steps[index - 1]?.control ?? ''] : undefined;
    const snap = prev ?? control[steps[index]?.control ?? ''];
    if (!snap) return () => null;
    const key = prev ? snap : FIRST;
    let byKey = groundCache.get(snap);
    if (!byKey) groundCache.set(snap, (byKey = new WeakMap()));
    const hit = byKey.get(key);
    if (hit) return hit;
    const holder = snapshotHolder(snap);
    const gain: MultiPolygon | undefined = prev ? undefined : snap.gain;
    const g: GroundAt = gain ? (lon, lat) => {
        const h = holder(lon, lat);
        return h === 'liberated' && inMulti(lon, lat, gain) ? 'regime' : h;
    } : holder;
    byKey.set(key, g);
    return g;
}

// ---------- the grid ----------

/** Grid cell size, km. */
const CELL_KM = 1.5;
const D_LAT = CELL_KM / KM_PER_DEG;
const D_LON = CELL_KM / (KM_PER_DEG * COS_REF);
const OFF = 2048;
const key = (i: number, j: number) => (i + OFF) * 4096 + (j + OFF);
const cellOf = (p: LonLat): [number, number] => [Math.floor((p[0] - 34) / D_LON), Math.floor((p[1] - 31) / D_LAT)];
const centre = (i: number, j: number): LonLat => [34 + (i + 0.5) * D_LON, 31 + (j + 0.5) * D_LAT];

const grids = new WeakMap<GroundAt, Map<Actor, Map<number, boolean>>>();
/**
 * Whether cell (i, j) is the actor's ground through and through: its centre and its four corners (memoised per
 * ground and actor; corners are shared between cells). Stepping between two such cells cannot clip a small pocket
 * of other ground the way stepping between bare centres can.
 */
function ownCell(ground: GroundAt, actor: Actor): (i: number, j: number) => boolean {
    let byActor = grids.get(ground);
    if (!byActor) grids.set(ground, (byActor = new Map()));
    let memo = byActor.get(actor);
    if (!memo) byActor.set(actor, (memo = new Map()));
    const m = memo;
    // Keys: centres as is, corners offset so they never collide with a centre key.
    const corner = (i: number, j: number) => {
        const k = -1 - key(i, j);
        let v = m.get(k);
        if (v === undefined) m.set(k, (v = ground(34 + i * D_LON, 31 + j * D_LAT) === actor));
        return v;
    };
    return (i, j) => {
        const k = key(i, j);
        let v = m.get(k);
        if (v === undefined) m.set(k, (v = ground(...centre(i, j)) === actor && corner(i, j) && corner(i + 1, j) && corner(i, j + 1) && corner(i + 1, j + 1)));
        return v;
    };
}

const NEIGHBOURS: [number, number][] = [
    [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/** Breadth-first search over the actor's cells from `from`, inside `limit` km of `around`. Returns parents by key. */
function flood(own: (i: number, j: number) => boolean, from: [number, number], around: LonLat, limitKm: number, stopAt = -1) {
    const parent = new Map<number, number>();
    const cells = new Map<number, [number, number]>();
    const k0 = key(...from);
    parent.set(k0, -1);
    cells.set(k0, from);
    const queue: [number, number][] = [from];
    for (let q = 0; q < queue.length; q++) {
        const [i, j] = queue[q];
        const kc = key(i, j);
        for (const [di, dj] of NEIGHBOURS) {
            const ni = i + di;
            const nj = j + dj;
            const k = key(ni, nj);
            if (parent.has(k) || !own(ni, nj) || km(centre(ni, nj), around) > limitKm) continue;
            // No cutting corners on a diagonal step.
            if (di && dj && !(own(i + di, j) && own(i, j + dj))) continue;
            parent.set(k, kc);
            cells.set(k, [ni, nj]);
            if (k === stopAt) return { parent, cells };
            queue.push([ni, nj]);
        }
    }
    return { parent, cells };
}

function trace(parent: Map<number, number>, cells: Map<number, [number, number]>, end: number): LonLat[] {
    const out: LonLat[] = [];
    for (let k = end; k !== -1; k = parent.get(k) ?? -1) out.push(centre(...cells.get(k)!));
    return out;
}

/** Sample spacing for checking that a straight stretch stays on one side's ground, km. */
const SAMPLE_KM = 0.1;
function allOwn(a: LonLat, b: LonLat, isOwn: (p: LonLat) => boolean): boolean {
    const n = Math.max(1, Math.ceil(km(a, b) / SAMPLE_KM));
    for (let s = 0; s <= n; s++) if (!isOwn([a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n])) return false;
    return true;
}

/** Drops the waypoints a straight stretch on own ground can skip (keeps the first and last). */
function pull(pts: LonLat[], isOwn: (p: LonLat) => boolean): LonLat[] {
    if (pts.length <= 2) return pts;
    const out: LonLat[] = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
        let j = pts.length - 1;
        while (j > i + 1 && !allOwn(pts[i], pts[j], isOwn)) j--;
        out.push(pts[j]);
        i = j;
    }
    return out;
}

/** The actor's cell nearest `to`, searched in rings out to `maxKm`; null when there is none. */
function nearestOwnCell(own: (i: number, j: number) => boolean, to: LonLat, maxKm: number): [number, number] | null {
    const [ci, cj] = cellOf(to);
    const rings = Math.ceil(maxKm / CELL_KM) + 1;
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let r = 0; r <= rings; r++) {
        // Once a ring is wholly farther than the best found, nothing beyond it can be nearer.
        if (best && (r - 1) * CELL_KM > bestD) break;
        for (let di = -r; di <= r; di++)
            for (let dj = -r; dj <= r; dj++) {
                if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
                const i = ci + di;
                const j = cj + dj;
                if (!own(i, j)) continue;
                const d = km(centre(i, j), to);
                if (d < bestD && d <= maxKm) {
                    bestD = d;
                    best = [i, j];
                }
            }
    }
    return best;
}

// ---------- the attack route ----------

/**
 * An attack leg longer than this from the nearest own ground is not drawn as a drive: the fighters there rose where
 * they stood (Daraa, Suwayda, Quneitra, the Damascus countryside, the coast), or the side's own ground is a far-off
 * pocket. Their column appears at the place when it changes hands instead. A data arrow that sets off from its own
 * ground keeps a drive whatever the length (the SFA from al-Tanf, through the desert the regime had left), still
 * entering enemy ground only on the shortest leg from its front.
 */
export const LOCAL_KM = 40;
/** Leeway on the attack leg's length over the shortest way from the front to the target, km and share. */
export const ATTACK_SLACK_KM = 3;
export const ATTACK_SLACK = 0.1;
/** Sample spacing used to judge a path's ground, km. */
const JUDGE_KM = 0.2;

export interface Route {
    /** Where the leader drives, start to target. */
    path: LonLat[];
    /** Behind the start, on own ground, leading back from it: where the units behind the leader wait (start first). */
    tail: LonLat[];
    /** The side has no own ground near the target: the column appears at the place, it does not drive. */
    local: boolean;
}

/** How a path crosses the ground: whether it starts on own ground, re-enters it after leaving, and km on enemy ground. */
export function judge(path: LonLat[], actor: Actor, ground: GroundAt): { startOwn: boolean; reenters: boolean; enemyKm: number } {
    let left = false;
    let reenters = false;
    let enemyKm = 0;
    const startOwn = ground(...path[0]) === actor;
    for (let s = 1; s < path.length; s++) {
        const a = path[s - 1];
        const b = path[s];
        const n = Math.max(1, Math.ceil(km(a, b) / JUDGE_KM));
        const step = km(a, b) / n;
        for (let k = 1; k <= n; k++) {
            const h = ground(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n);
            if (h === actor) {
                if (left) reenters = true;
            } else {
                left = true;
                if (h !== null) enemyKm += step;
            }
        }
    }
    return { startOwn, reenters, enemyKm };
}

/** Distance from the target to the actor's nearest ground (Infinity beyond `maxKm`). */
export function frontKm(target: LonLat, actor: Actor, ground: GroundAt, maxKm = 400): number {
    const cell = nearestOwnCell(ownCell(ground, actor), target, maxKm);
    return cell ? frontPoint(target, centre(...cell), (p) => ground(...p) === actor)[1] : Infinity;
}

/** Walking from the target toward an own cell, the first point on own ground, and its distance from the target. */
function frontPoint(target: LonLat, cell: LonLat, isOwn: (p: LonLat) => boolean): [LonLat, number] {
    const d = km(target, cell);
    const n = Math.max(1, Math.ceil(d / 0.2));
    for (let s = 0; s <= n; s++) {
        const p: LonLat = [target[0] + ((cell[0] - target[0]) * s) / n, target[1] + ((cell[1] - target[1]) * s) / n];
        if (isOwn(p)) return [p, (d * s) / n];
    }
    return [cell, d];
}

/** Drops points that repeat the one before them (a front point on the target, a cut on a corner). */
const clean = (pts: LonLat[]) => pts.filter((p, i) => i === 0 || km(pts[i - 1], p) > 0.05);
const pathKm = (pts: LonLat[]) => pts.reduce((n, p, i) => (i ? n + km(pts[i - 1], p) : 0), 0);

/**
 * A route that keeps to the rule: start on own ground, drive on it to the front facing the target, then straight in.
 * A path that already keeps to it is kept as it is. `tailKm` is how much room the units behind the leader need.
 */
export function routeColumn(path: LonLat[], actor: Actor, ground: GroundAt, { tailKm = 0, fromData = false }: { tailKm?: number; fromData?: boolean } = {}): Route {
    const isOwn = (p: LonLat) => ground(...p) === actor;
    const own = ownCell(ground, actor);
    const start = path[0];
    const target = path[path.length - 1];
    const fCell = nearestOwnCell(own, target, Math.max(LOCAL_KM, fromData ? km(start, target) + 10 : 0));
    const [front, fKm] = fCell ? frontPoint(target, centre(...fCell), isOwn) : [target, Infinity];
    const j = judge(path, actor, ground);
    const keeps = j.startOwn && !j.reenters && j.enemyKm <= fKm * (1 + ATTACK_SLACK) + ATTACK_SLACK_KM;
    if (keeps && (fKm <= LOCAL_KM || fromData)) return { path, tail: tailOf(start, target, own, isOwn, tailKm), local: false };
    if (!fCell || (fKm > LOCAL_KM && !(fromData && j.startOwn))) {
        // A local rising: a short stretch into the place, shown parked once the place changes hands.
        const from = path.length > 1 ? path[path.length - 2] : [target[0], target[1] + 0.05];
        const d = km(from as LonLat, target) || 1;
        const t = Math.min(1, 3 / d);
        return { path: [[target[0] + (from[0] - target[0]) * t, target[1] + (from[1] - target[1]) * t], target], tail: [], local: true };
    }
    // The start on own ground, unless the way there on own ground is a long detour: then, like a start on enemy
    // ground, it moves to own ground near the front facing the target, APPROACH_KM back from it.
    if (isOwn(start)) {
        const sCell = cellOf(start);
        const sKey = key(...sCell);
        const { parent, cells } = flood(own, fCell, target, km(start, target) + LOCAL_KM, sKey);
        if (parent.has(sKey) && allOwn(start, centre(...sCell), isOwn)) {
            let approach = pull([start, ...trace(parent, cells, sKey)], isOwn);
            const last = approach[approach.length - 1];
            if (km(last, front) > 1e-3 && allOwn(last, front, isOwn)) approach = [...approach, front];
            const direct = km(start, front);
            if (pathKm(approach) <= direct * DETOUR + DETOUR_KM) return { path: clean([...approach, target]), tail: tailOf(start, target, own, isOwn, tailKm, sCell), local: false };
        }
    }
    const back = tailOf(front, target, own, isOwn, APPROACH_KM + tailKm, fCell);
    if (back.length < 2) return { path: clean([front, target]), tail: [], local: false };
    const [approachBack, tail] = cut(back, APPROACH_KM);
    return { path: clean([...approachBack.reverse(), target]), tail: tail.length > 1 ? clean(tail) : [], local: false };
}

/** How far behind the front a moved start sets off, km. */
export const APPROACH_KM = 12;
/** A way to the front on own ground longer than this (times the straight line, plus km) is a detour. */
const DETOUR = 1.6;
const DETOUR_KM = 10;

/** Splits a polyline at `atKm` from its start: the part before (ending at the cut) and after (starting at it). */
function cut(pts: LonLat[], atKm: number): [LonLat[], LonLat[]] {
    let run = 0;
    for (let i = 1; i < pts.length; i++) {
        const d = km(pts[i - 1], pts[i]);
        if (run + d >= atKm) {
            const t = (atKm - run) / (d || 1);
            const p: LonLat = [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
            return [[...pts.slice(0, i), p], [p, ...pts.slice(i)]];
        }
        run += d;
    }
    return [pts, []];
}

/**
 * Room behind the start for the rest of the column: a way back from the start on own ground, ending as far from the
 * target as `tailKm` allows. Returned start first (leading back). Empty when the start is not on own ground.
 */
function tailOf(start: LonLat, target: LonLat, own: (i: number, j: number) => boolean, isOwn: (p: LonLat) => boolean, tailKm: number, cell?: [number, number]): LonLat[] {
    const flooded = floodTail(start, target, own, isOwn, tailKm, cell);
    return flooded.length || tailKm <= 0 || !isOwn(start) ? flooded : straightTail(start, target, isOwn, tailKm);
}

/**
 * A straight way back from the start on own ground, for a start on a strip too thin for the grid's cells (west of Jubb
 * Kas at d3s2): the direction with the longest run on own ground, away from the target where runs tie. Without it the
 * column has no tail and its units wait on the line of its first leg, run on backwards into the other side's ground.
 */
function straightTail(start: LonLat, target: LonLat, isOwn: (p: LonLat) => boolean, tailKm: number): LonLat[] {
    const away = Math.atan2(start[1] - target[1], (start[0] - target[0]) * COS_REF);
    let best: { run: number; end: LonLat; score: number } | null = null;
    for (let k = 0; k < STRAIGHT_TURNS; k++) {
        const a = away + (k * 2 * Math.PI) / STRAIGHT_TURNS;
        const dir: LonLat = [Math.cos(a) / (KM_PER_DEG * COS_REF), Math.sin(a) / KM_PER_DEG];
        let run = 0;
        while (run + STRAIGHT_STEP_KM <= tailKm && isOwn([start[0] + dir[0] * (run + STRAIGHT_STEP_KM), start[1] + dir[1] * (run + STRAIGHT_STEP_KM)])) run += STRAIGHT_STEP_KM;
        const score = run + Math.cos(a - away) * 0.25;
        if (!best || score > best.score) best = { run, end: [start[0] + dir[0] * run, start[1] + dir[1] * run], score };
    }
    return best && best.run >= STRAIGHT_MIN_KM ? [start, best.end] : [];
}
const STRAIGHT_TURNS = 32;
const STRAIGHT_MIN_KM = 1;
const STRAIGHT_STEP_KM = 0.25;

function floodTail(start: LonLat, target: LonLat, own: (i: number, j: number) => boolean, isOwn: (p: LonLat) => boolean, tailKm: number, cell?: [number, number]): LonLat[] {
    if (tailKm <= 0 || !isOwn(start)) return [];
    const c0 = cell ?? cellOf(start);
    if (!own(...c0)) return [];
    const { parent, cells } = flood(own, c0, start, tailKm);
    let bestKey = key(...c0);
    let best = -Infinity;
    for (const [k, c] of cells) {
        const p = centre(...c);
        const score = km(p, target);
        if (score > best) {
            best = score;
            bestKey = k;
        }
    }
    let back = trace(parent, cells, bestKey).reverse();
    if (km(start, back[0]) > 1e-3) {
        if (!allOwn(start, back[0], isOwn)) return [];
        back = [start, ...back];
    }
    const pulled = clean(pull(back, isOwn));
    return pulled.length > 1 && pathKm(pulled) > 0.5 ? pulled : [];
}

// ---------- ground of a snapshot, and the regime's retreats ----------

const snapGrounds = new WeakMap<Snapshot, GroundAt>();
/** Who holds a point in a snapshot (memoised per snapshot, so its grid cache is shared). */
export function groundOf(snapshot: Snapshot | undefined): GroundAt {
    if (!snapshot) return () => null;
    let g = snapGrounds.get(snapshot);
    if (!g) snapGrounds.set(snapshot, (g = snapshotHolder(snapshot)));
    return g;
}

const abroad = new WeakMap<GroundAt, GroundAt>();
/** The regime's ground with the ground no one holds on the map (abroad) counted as its own (memoised per ground). */
function orAbroad(ground: GroundAt): GroundAt {
    let g = abroad.get(ground);
    if (!g) abroad.set(ground, (g = (lon, lat) => ground(lon, lat) ?? 'regime'));
    return g;
}

/** How far a retreat looks for ground the regime still holds, and how deep into it the column ends, km. */
export const RETREAT_REACH_KM = 90;
const RETREAT_DEPTH_KM = 8;

/**
 * A retreat from `at`: on the regime's ground as the step began, to `to` (a sourced retreat point) or else to the
 * ground it still holds when the step ends, the nearest such ground weighed against heading toward the attackers
 * (`attacker`'s nearest ground), and a little way into it. Null when it has no ground left within reach.
 */
export function retreatRoute(at: LonLat, attacker: Actor, start: GroundAt, end: GroundAt, to: LonLat | null): LonLat[] | null {
    let goal = to;
    if (!goal) {
        const endOwn = ownCell(end, 'regime');
        const aCell = nearestOwnCell(ownCell(start, attacker), at, RETREAT_REACH_KM);
        let away: [number, number] | null = null;
        if (aCell) {
            const c = centre(...aCell);
            const ax = (at[0] - c[0]) * COS_REF;
            const ay = at[1] - c[1];
            const l = Math.hypot(ax, ay);
            if (l > 1e-9) away = [ax / l, ay / l];
        }
        const [ci, cj] = cellOf(at);
        const rings = Math.ceil(RETREAT_REACH_KM / CELL_KM);
        let best: [number, number] | null = null;
        let bestScore = Infinity;
        for (let r = 1; r <= rings; r++) {
            // The best score at ring r is at least its distance: stop once that beats nothing.
            if ((r - 1) * CELL_KM > bestScore) break;
            for (let di = -r; di <= r; di++)
                for (let dj = -r; dj <= r; dj++) {
                    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
                    const i = ci + di;
                    const j = cj + dj;
                    const p = centre(i, j);
                    const d = km(at, p);
                    if (d > RETREAT_REACH_KM || d > bestScore || !endOwn(i, j)) continue;
                    let cos = 0;
                    if (away) {
                        const dx = (p[0] - at[0]) * COS_REF;
                        const dy = p[1] - at[1];
                        const l = Math.hypot(dx, dy) || 1;
                        cos = (dx * away[0] + dy * away[1]) / l;
                    }
                    const score = d * (1.6 - 0.6 * cos);
                    if (score < bestScore) {
                        bestScore = score;
                        best = [i, j];
                    }
                }
        }
        if (!best) return null;
        // A little way into that ground, the farthest from the place it left.
        const { cells } = flood(endOwn, best, centre(...best), RETREAT_DEPTH_KM);
        let deep = best;
        let far = -1;
        for (const c of cells.values()) {
            const d = km(centre(...c), at);
            if (d > far) {
                far = d;
                deep = c;
            }
        }
        goal = centre(...deep);
    }
    // On the regime's own ground from where it was: a breadth-first way to the goal, straightened. A sourced point
    // abroad (Qusayr to Lebanon) is reached across ground no one holds on the map, never across another side's.
    const way = start(...goal) === null ? orAbroad(start) : start;
    const own = ownCell(way, 'regime');
    const isOwn = (p: LonLat) => way(...p) === 'regime';
    const from = own(...cellOf(at)) ? cellOf(at) : nearestOwnCell(own, at, 6);
    const gCell = cellOf(goal);
    if (from && own(...gCell)) {
        const sKey = key(...from);
        const { parent, cells } = flood(own, gCell, goal, km(at, goal) + 40, sKey);
        if (parent.has(sKey)) return clean(pull([at, ...trace(parent, cells, sKey), goal], isOwn));
    }
    return clean([at, goal]);
}
