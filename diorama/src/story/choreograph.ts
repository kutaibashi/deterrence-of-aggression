import type { Actor, GeoEvent, GeoPlace, GeoStep, LonLat, Snapshot, TerrainMeta } from '../data/types';
import { metresPerUnit, toWorld } from '../geo/world';
import { UNIT_SPACING } from '../scene/fleet';
import { retreatPlans } from './collapse';
import { groundOf, routeColumn, type GroundAt } from './routes';

type Timing = { at: number; dur: number };
export type Action = Timing &
    (
        | { type: 'camera'; target: [number, number]; distance: number }
        | {
              type: 'column';
              actor: Actor;
              /** Where the leader drives (lon/lat), from its start on its own ground to the target. */
              path: [number, number][];
              units: number;
              /** Behind the start on own ground, leading back from it: where the units behind the leader wait. */
              tail?: [number, number][];
              /** A local rising: the column does not drive; it appears at the place at this time (ms). */
              local?: true;
              appearAt?: number;
              /** The regime pulling back from a place it gave up (collapse.ts), gone before the attackers arrive. */
              retreat?: true;
          }
        | { type: 'drone'; path: [number, number][] }
        | { type: 'tracers'; actor: 'liberated'; along: number[][] }
        | { type: 'burnout'; at_: [number, number] }
        | { type: 'smoke'; at_: [number, number]; fadeSteps: 3 }
        | { type: 'lightsOut'; at_: [number, number] }
        | { type: 'event'; event: GeoEvent }
        | { type: 'wash'; control: string }
        | { type: 'hatch'; actor: 'idf'; at_: [number, number]; radiusKm: number }
    );

export interface ChoreographOptions {
    reduced: boolean;
    meta: TerrainMeta;
    snapshot?: Snapshot;
    /** The ground as it stood when the step began (routes.startGround): columns set off from their own side of it. */
    ground?: GroundAt;
}

const KM_PER_DEG = 111.32;
const TRACER_REACH_KM = 15;
const LEAD_IN_KM = 6;
const HATCH_RADIUS_KM = 8;
const ARROW_REACH_KM = 10;
const MAX_SYNTHESISED = 4;

/** Slots a column fills behind its leader at most: vehicles, motorcycles and a group on foot. */
const TAIL_SLOTS = 9;
/** A local rising shows up when its place changes hands. */
export const APPEAR_AT = 3600;

/** A retreat sets off early and is gone before the attackers' columns arrive and the lights go out. */
const RETREAT_AT = 300;
const RETREAT_DUR = 2700;
const RETREAT_UNITS = 3;

const COLUMN_START = 1200;
const COLUMN_END = 4200;
const COLUMN_STAGGER = 200;
const MAX_STAGGER = 3;

/** Distance in km between two lon/lat points (flat approximation, fine at this scale). */
function km(a: LonLat, b: LonLat): number {
    const dx = (a[0] - b[0]) * Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180)) * KM_PER_DEG;
    const dy = (a[1] - b[1]) * KM_PER_DEG;
    return Math.hypot(dx, dy);
}

/** Runs of consecutive front vertices within reach of the place; runs of one vertex are dropped. */
function frontRuns(snapshot: Snapshot | undefined, at: LonLat): number[][][] {
    const runs: number[][][] = [];
    for (const line of snapshot?.front ?? []) {
        let run: number[][] = [];
        for (const p of line) {
            if (km(p, at) <= TRACER_REACH_KM) run.push([p[0], p[1]]);
            else {
                if (run.length > 1) runs.push(run);
                run = [];
            }
        }
        if (run.length > 1) runs.push(run);
    }
    return runs;
}

/** 6 km lead-in ending at the place, coming from the nearest arrow's start, else from due north. */
function leadIn(step: GeoStep, at: LonLat): number[][] {
    let from: LonLat | null = null;
    let best = Infinity;
    for (const a of step.arrows) {
        const d = km(a.from, at);
        if (d < best) {
            best = d;
            from = a.from;
        }
    }
    if (!from || best < 1e-6) return [[at[0], at[1] + LEAD_IN_KM / KM_PER_DEG], [at[0], at[1]]];
    if (best <= LEAD_IN_KM) return [[from[0], from[1]], [at[0], at[1]]];
    const t = LEAD_IN_KM / best;
    return [[at[0] + (from[0] - at[0]) * t, at[1] + (from[1] - at[1]) * t], [at[0], at[1]]];
}

function camera(step: GeoStep, opts: ChoreographOptions): Action {
    const pts: LonLat[] = [
        ...step.places.map((p): LonLat => [p.lon, p.lat]),
        ...step.arrows.flatMap((a) => [a.from, a.to]),
    ];
    if (pts.length === 0) return { type: 'camera', at: 0, dur: opts.reduced ? 0 : 2000, target: [37.5, 35], distance: 120 };
    const lons = pts.map((p) => p[0]);
    const lats = pts.map((p) => p[1]);
    const target: [number, number] = [(Math.min(...lons) + Math.max(...lons)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2];
    const world = pts.map((p) => toWorld(p[0], p[1], opts.meta));
    const xs = world.map((w) => w[0]);
    const zs = world.map((w) => w[1]);
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
    const distance = Math.min(120, Math.max(25, 1.6 * span));
    return { type: 'camera', at: 0, dur: opts.reduced ? 0 : 2000, target, distance };
}

function placeActions(step: GeoStep, p: GeoPlace, opts: ChoreographOptions): Action[] {
    const at_: [number, number] = [p.lon, p.lat];
    if (p.actor === 'idf') return [{ type: 'hatch', actor: 'idf', at_, at: 3000, dur: 1500, radiusKm: HATCH_RADIUS_KM }];
    if (p.capture === false || p.actor === 'regime' || p.actor === 'isis') return [];
    if (p.actor === 'liberated' && p.how === 'fought' && !p.quiet && !opts.reduced) {
        const out: Action[] = [];
        const runs = frontRuns(opts.snapshot, at_);
        for (const along of runs.length ? runs : [leadIn(step, at_)]) {
            out.push({ type: 'tracers', actor: 'liberated', along, at: 2600, dur: 2000 });
        }
        out.push({ type: 'burnout', at_, at: 3600, dur: 1200 });
        out.push({ type: 'smoke', at_, fadeSteps: 3, at: 3600, dur: 1600 });
        return out;
    }
    return [{ type: 'lightsOut', at_, at: 3600, dur: 1200 }];
}

/** Turns one battle step into timed scene actions (ms from step start, all finished inside the 6000 ms hold). */
export function choreograph(step: GeoStep, prev: GeoStep | null, opts: ChoreographOptions): Action[] {
    const actions: Action[] = [camera(step, opts)];
    const hasCity = step.places.some((p) => p.kind === 'city');

    step.arrows.forEach((arrow, i) => {
        const path: [number, number][] = [arrow.from, arrow.to];
        if (arrow.kind === 'strike') {
            if (!opts.reduced) actions.push({ type: 'drone', path, at: COLUMN_START, dur: COLUMN_END - COLUMN_START });
            return;
        }
        const stagger = Math.min(i, MAX_STAGGER) * COLUMN_STAGGER;
        actions.push(column(arrowActor(step, arrow.to), path, hasCity ? 5 : 3, stagger, opts, true));
    });

    // Capturing places no arrow reaches still need a column driving in.
    let synthesised = 0;
    for (const p of step.places) {
        if (synthesised >= MAX_SYNTHESISED) break;
        if (p.capture === false || p.actor === 'idf') continue;
        const at: LonLat = [p.lon, p.lat];
        if (step.arrows.some((a) => a.kind !== 'strike' && km(a.to, at) <= ARROW_REACH_KM)) continue;
        // A place its side already holds on the map when the step starts needs no column driving in (Jubb Kas, d3s2).
        if (opts.ground && opts.ground(...at) === p.actor) continue;
        synthesised++;
        const i = actions.filter((a) => a.type === 'column').length;
        const stagger = Math.min(i, MAX_STAGGER) * COLUMN_STAGGER;
        actions.push(column(p.actor, leadIn(step, at) as [number, number][], 3, stagger, opts, false));
    }

    // The regime pulls back from the places it gives up by withdrawal (spec 6.1 item 2).
    if (opts.ground && opts.snapshot) {
        for (const r of retreatPlans(step, opts.ground, groundOf(opts.snapshot), opts.meta.bbox)) {
            actions.push({ type: 'column', actor: 'regime', path: r.path, units: RETREAT_UNITS, retreat: true, at: RETREAT_AT, dur: opts.reduced ? 0 : RETREAT_DUR });
        }
    }

    for (const p of step.places) actions.push(...placeActions(step, p, opts));

    (opts.reduced ? [] : step.events ?? []).forEach((event, i) => {
        actions.push({ type: 'event', event, at: 2400 + Math.min(i, 5) * 300, dur: 1200 });
    });

    if (step.control !== prev?.control) actions.push({ type: 'wash', control: step.control, at: 3800, dur: 1400 });
    return actions;
}

/**
 * A column action, routed so it sets off from its own ground when the step's starting ground is known (routes.ts).
 * A local rising (no own ground near the target) does not drive: it appears, parked, when the place changes hands.
 */
function column(actor: Actor, path: [number, number][], units: number, stagger: number, opts: ChoreographOptions, fromData: boolean): Extract<Action, { type: 'column' }> {
    const at = COLUMN_START + stagger;
    const dur = opts.reduced ? 0 : COLUMN_END - COLUMN_START - stagger;
    if (!opts.ground) return { type: 'column', actor, path, units, at, dur };
    const tailKm = ((TAIL_SLOTS * UNIT_SPACING * metresPerUnit(opts.meta)) / 1000) * 1.1;
    const r = routeColumn(path, actor, opts.ground, { tailKm, fromData });
    if (r.local) return { type: 'column', actor, path: r.path, units: Math.min(units, 3), local: true, appearAt: APPEAR_AT, at, dur: 0 };
    return { type: 'column', actor, path: r.path, units, ...(r.tail.length > 1 ? { tail: r.tail } : {}), at, dur };
}

/**
 * A column carries the actor of the capturing place nearest its end; never idf (no Israeli miniatures). Marked-only
 * places (capture false, e.g. the regime town an advance heads for) do not give the column their side.
 */
function arrowActor(step: GeoStep, to: LonLat): Actor {
    let best: GeoPlace | null = null;
    let bestD = Infinity;
    for (const p of step.places) {
        if (p.capture === false) continue;
        const d = km([p.lon, p.lat], to);
        if (d < bestD) {
            bestD = d;
            best = p;
        }
    }
    return best && best.actor !== 'idf' ? best.actor : 'liberated';
}
