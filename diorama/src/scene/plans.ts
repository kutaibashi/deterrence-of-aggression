// Pure planning for the Director: the step clock's starting time, which wash is on show, where positions stand and
// when they change hands, where columns halt, and which events bring a jet. No three.js or React here, so it is tested
// in node.

import type { ControlFile, GeoDay, GeoEvent, TerrainMeta } from '../data/types';
import { toWorld } from '../geo/world';
import type { Action } from '../story/choreograph';
import { positionState, positionTimeline, snapshotHolder } from '../story/positions';
import type { JetPlan } from './Aircraft';
import type { PositionSlot } from './Positions';

/** Every action of a step is finished by then (choreograph keeps them inside the 6000 ms hold). */
export const STEP_END_MS = 6000;
/** Jet pass: time from the start of its approach to being over the target. */
export const APPROACH_MS = 1800;

/**
 * Where the step clock starts when the step changes. Playing: from 0. Paused: at the step's end, so stepping by hand
 * while paused shows each step's result (columns at their destination, the wash on the new control). At mount the
 * clock is seeded as not paused: a page that opens in a background tab (paused because hidden) still plays its first
 * step from 0 once shown. A test freeze (?t=) wins over all of these.
 */
export function stepStartClock({ paused, freezeAt, mount = false }: { paused: boolean; freezeAt: number | null; mount?: boolean }): number {
    if (freezeAt != null) return freezeAt;
    return paused && !mount ? STEP_END_MS : 0;
}

/** The control key on show in a cross-fade: the target once the fade is past half, else the one it came from. */
export function displayedKey({ from, to, progress }: { from: string | null; to: string | null; progress: number }): string | null {
    return progress >= 0.5 || !from ? to : from;
}

/** Where Russian jets flew from (Hmeimim air base, Latakia): air-strike passes come in from that side. */
const HMEIMIM: [number, number] = [35.948, 35.401];
const hasSource = (e: GeoEvent) => (e.sources?.length ?? 0) > 0;

/** A jet pass for each sourced air strike (only sourced events are drawn, spec 5.3.1). */
export function jetPlans(actions: Action[], meta: TerrainMeta): JetPlan[] {
    const [hx, hz] = toWorld(...HMEIMIM, meta);
    return actions.flatMap((a) => {
        if (a.type !== 'event' || a.event.kind !== 'airstrike' || !hasSource(a.event)) return [];
        const [x, z] = toWorld(a.event.lon, a.event.lat, meta);
        const len = Math.hypot(hx - x, hz - z);
        // A target at Hmeimim itself (never in the data) would have no direction: come from the north.
        const [ux, uz] = len > 1 ? [(hx - x) / len, (hz - z) / len] : [0, -1];
        // The pass must start at or after the step's start.
        return [{ x, z, ux, uz, at: Math.max(a.at, APPROACH_MS) }];
    });
}

export interface ImpactCue {
    at: number;
    kind: GeoEvent['kind'];
    lon: number;
    lat: number;
}

/**
 * Where and when the impact effects go: drone hits (end of the drone's flight), sourced jet strikes and shelling, and
 * sourced drone strikes no strike arrow reaches (no drone is flown for those, so they land at the event's time).
 * Reduced motion has no drone or event actions, so no impacts.
 */
export function impactCues(actions: Action[]): ImpactCue[] {
    const out: ImpactCue[] = [];
    const droneEnds: [number, number][] = [];
    for (const a of actions) {
        if (a.type !== 'drone') continue;
        const end = a.path[a.path.length - 1];
        droneEnds.push(end);
        out.push({ at: a.at + a.dur, kind: 'drone', lon: end[0], lat: end[1] });
    }
    for (const a of actions) {
        if (a.type !== 'event' || !hasSource(a.event)) continue;
        const e = a.event;
        if (e.kind === 'drone' && droneEnds.some((d) => km(d, [e.lon, e.lat]) < SAME_KM)) continue;
        out.push({ at: a.at, kind: e.kind, lon: e.lon, lat: e.lat });
    }
    return out;
}

const SAME_KM = 3;
const DEFAULT_SWITCH = { at: 3600, dur: 1200 };
/** Footprint radii for keeping neighbouring positions apart (an airbase is long; this keeps its pad clear). */
const KEEP_APART: Record<PositionSlot['kind'], number> = { base: 0.95, airport: 1.3 };
/** A column ending at a position halts at its berm, this far from its centre, instead of driving into it. */
const HALT_AT_POSITION = 1.15;

const km = (a: [number, number], b: [number, number]) => {
    const dx = (a[0] - b[0]) * Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180)) * 111.32;
    return Math.hypot(dx, (a[1] - b[1]) * 111.32);
};

/**
 * The miniatures are larger than the map scale (a base pad is 12 km across), so positions a few km apart (the bases
 * south of Aleppo beside Nayrab) would overlap: push overlapping pairs apart along the line between them.
 */
function spread(slots: PositionSlot[]): PositionSlot[] {
    const out = slots.map((s) => ({ ...s }));
    for (let pass = 0; pass < 8; pass++) {
        let moved = false;
        for (let i = 0; i < out.length; i++)
            for (let j = i + 1; j < out.length; j++) {
                const a = out[i];
                const b = out[j];
                const dx = b.x - a.x;
                const dz = b.z - a.z;
                const d = Math.hypot(dx, dz) || 1e-6;
                const need = KEEP_APART[a.kind] + KEEP_APART[b.kind];
                if (d >= need) continue;
                const push = (need - d) / 2;
                a.x -= (dx / d) * push;
                a.z -= (dz / d) * push;
                b.x += (dx / d) * push;
                b.z += (dz / d) * push;
                moved = true;
            }
        if (!moved) break;
    }
    return out;
}

export interface SlotInput {
    days: GeoDay[];
    index: number;
    actions: Action[];
    meta: TerrainMeta;
    control: ControlFile;
    reduced: boolean;
    /** False on the memorial: nothing changes hands, everything shows its final state. */
    live: boolean;
}

/**
 * The positions standing at a step, each with its state before and after the step and when it changes (the
 * lightsOut / burnout cue at its place). Follows positionsAt's rules (first holder from the first snapshot, implicit
 * captures from the snapshots, never idf, never Saydnaya prison). Placement is the same at every step.
 */
export function positionSlots({ days, index, actions, meta, control, reduced, live }: SlotInput): PositionSlot[] {
    const holderAt = firstHolder(days, control);
    const cues = actions.filter((a) => a.type === 'lightsOut' || a.type === 'burnout') as Extract<Action, { at_: [number, number] }>[];
    const placed = spread(
        positionTimeline(days, { holderAt, control }).map((e) => {
            const [x, z] = toWorld(e.lon, e.lat, meta);
            const before = positionState(e, index - 1);
            const after = positionState(e, index);
            const changing = live && e.taken?.index === index;
            const cue = changing ? cues.find((c) => km(c.at_, [e.lon, e.lat]) < SAME_KM) : undefined;
            const sw = cue ?? DEFAULT_SWITCH;
            return { id: e.id, lon: e.lon, lat: e.lat, x, z, kind: e.kind, before: changing ? before : after, after, switchAt: sw.at, switchDur: reduced ? 0 : sw.dur };
        }),
    );
    // A position taken by Israel is never drawn (spec 5.3.1).
    return placed.filter((s) => s.after !== null);
}

/** Holder before the battle, from the first step's snapshot; one function per control file, as positionTimeline
 * memoises by its identity. */
const holders = new WeakMap<ControlFile, ReturnType<typeof snapshotHolder>>();
function firstHolder(days: GeoDay[], control: ControlFile) {
    let h = holders.get(control);
    if (!h) holders.set(control, (h = snapshotHolder(control[days[0]?.steps[0]?.control ?? ''])));
    return h;
}

/** Shortens a world path whose end falls inside a position, so the leader parks outside it. */
export function haltOutside(pts: [number, number][], slots: PositionSlot[]): [number, number][] {
    if (pts.length < 2) return pts;
    const end = pts[pts.length - 1];
    const start = pts[pts.length - 2];
    for (const s of slots) {
        if (Math.hypot(end[0] - s.x, end[1] - s.z) >= HALT_AT_POSITION) continue;
        const dx = start[0] - s.x;
        const dz = start[1] - s.z;
        const d = Math.hypot(dx, dz);
        if (d <= HALT_AT_POSITION) continue;
        return [...pts.slice(0, -1), [s.x + (dx / d) * HALT_AT_POSITION, s.z + (dz / d) * HALT_AT_POSITION]];
    }
    return pts;
}

/**
 * What a position's paint was last written with, as one number (no per-frame string): the colour's 24-bit hex and
 * the lamp light rounded to 0.001. Positions repaints a slot only when this changes.
 */
export function paintKey(hex: number, light: number): number {
    return hex * 1001 + Math.round(Math.min(Math.max(light, 0), 1) * 1000);
}
