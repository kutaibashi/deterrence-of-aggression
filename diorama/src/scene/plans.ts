// Pure planning for the Director: the step clock's starting time, which wash is on show, where positions stand and
// when they change hands, where columns halt, and which events bring a jet. No three.js or React here, so it is tested
// in node.

import type { Actor, ControlFile, GeoDay, GeoEvent, GeoStep, Snapshot, TerrainMeta } from '../data/types';
import { HILLS, hillAt, hillLift, summitLift } from '../geo/hills';
import { fromWorld, toWorld } from '../geo/world';
import { APPEAR_AT, type Action } from '../story/choreograph';
import { abandonedAt, townPiecesAt, townsLeft, type AbandonedPiece } from '../story/collapse';
import { positionState, positionTimeline, snapshotHolder, type HolderAt, type Position } from '../story/positions';
import { groundOf, startGround } from '../story/routes';
import type { JetPlan } from './Aircraft';
import { fitPad, footprint, gridded, guarded, nearestOn, PAD_SCALES, padInside, penetration, placeGuard, separate, yawFacing, yawOf, type Guard, type Lines, type PadKind, type Placed } from './layout';
import type { PositionSlot } from './Positions';
import type { ColumnPlan } from './Columns';
import { along, footFormation, makePath, unitDistance, UNIT_SPACING } from './fleet';
import { clearOfLandmarks, routeAroundLandmarks, type LandmarkSite } from './landmarks';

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
/** A column ending at a position halts at its berm, this far from its centre, instead of driving into it. */
const HALT_AT_POSITION = 1.15;

const km = (a: [number, number], b: [number, number]) => {
    const dx = (a[0] - b[0]) * Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180)) * 111.32;
    return Math.hypot(dx, (a[1] - b[1]) * 111.32);
};

/** Clock time (ms) a place changes hands this step: its lights-out or burn-out cue, else the default switch. */
export function switchAt(actions: Action[], lonlat: [number, number]): number {
    const cue = actions.find((a) => (a.type === 'lightsOut' || a.type === 'burnout') && km(a.at_, lonlat) < SAME_KM) as Extract<Action, { at_: [number, number] }> | undefined;
    return (cue ?? DEFAULT_SWITCH).at;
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
    /** Footprints no pad may stand on (the landmarks, landmarks.landmarkPlaced). */
    keepOff?: Placed[];
}

/**
 * What becomes of a captured position (owner, 2026-12-03, design 6.1 item 10): it stands in full until and on the step
 * it falls (lights out, flags swapped, equipment left), fades away at the start of the next step, and is only its new
 * flag after that. On the memorial and with reduced motion nothing fades: a captured position is simply its flag.
 */
export type Retire = 'standing' | 'fading' | 'gone';
/** When a fading position starts to go and how long it takes (clock ms from the step's start). */
export const FADE_AT = 150;
export const FADE_DUR = 900;

/** How much of a fading position is left at clock t: 1, easing to 0 over the fade. */
export function fadeLeft(t: number): number {
    const k = Math.min(Math.max((t - FADE_AT) / FADE_DUR, 0), 1);
    return 1 - k * k * (3 - 2 * k);
}

export function retirement(takenAt: number | null, index: number, { live, reduced }: { live: boolean; reduced: boolean }): Retire {
    if (takenAt === null) return 'standing';
    if (!live) return 'gone';
    if (index <= takenAt) return 'standing';
    return index === takenAt + 1 && !reduced ? 'fading' : 'gone';
}

/** Rounds of placing the guards and separating the footprints (a guard moved by the separation can change its spot). */
const LAYOUT_ROUNDS = 10;

/**
 * The positions standing at a step, each with its state before and after the step and when it changes (the
 * lightsOut / burnout cue at its place). Follows positionsAt's rules (first holder from the first snapshot, implicit
 * captures from the snapshots, never idf, never Saydnaya prison).
 *
 * Layout (spec 5.2, the owner's 3 Dec review): each pad turns its front side toward the hostile front nearest its
 * holder, in whole 15-degree steps; a guarded position puts its gun behind the pad aiming at that front and its tank
 * in front of it, both on the holder's own ground. The miniatures are larger than the map scale (a base pad is 12 km
 * across), so neighbours would overlap: their real footprints (pad and guard) are pushed apart until none do. All of
 * it depends only on the step's data, so it is the same on every frame of a step and changes when the front moves.
 */
export function positionSlots({ days, index, actions, meta, control, reduced, live, keepOff = [] }: SlotInput): PositionSlot[] {
    const holderAt = firstHolder(days, control);
    const steps = days.flatMap((d) => d.steps);
    const here = control[(steps[index] ?? steps[steps.length - 1])?.control ?? ''];
    const before = control[(steps[index - 1] ?? steps[index] ?? steps[steps.length - 1])?.control ?? ''];
    const cues = actions.filter((a) => a.type === 'lightsOut' || a.type === 'burnout') as Extract<Action, { at_: [number, number] }>[];
    const slots = positionTimeline(days, { holderAt, control }).flatMap((e) => {
        const prior = positionState(e, index - 1);
        const after = positionState(e, index);
        // A position taken by Israel is never drawn (spec 5.3.1).
        if (after === null) return [];
        // A camp on a named hill (geo/hills.ts) stands on its summit, at the size that fits there, and stays put.
        const hill = hillAt(e.lon, e.lat);
        const [x, z] = hill ? toWorld(hill.lon, hill.lat, meta) : toWorld(e.lon, e.lat, meta);
        const retire = retirement(e.taken?.index ?? null, index, { live, reduced });
        const changing = live && e.taken?.index === index;
        const cue = changing ? cues.find((c) => km(c.at_, [e.lon, e.lat]) < SAME_KM) : undefined;
        const sw = cue ?? DEFAULT_SWITCH;
        const from = changing ? prior : after;
        // The guard stands for the state before a capture, until the switch: on the ground held before this step.
        const guardedBefore = changing && guarded(from);
        const state = (guardedBefore ? from : after) as Position;
        const snapshot = guardedBefore ? before : here;
        // The holder's ground at the step's end, where the pad must stand wholly; remembered on a grid for quick looks.
        // A named hill belongs to the camp on its summit: any other pad keeps to the plain, off its flanks.
        const held = insideOf(here, after.actor, meta);
        const flank = hill ? Infinity : HILL_FLANK * Math.max(...HILLS.map((h) => summitLift(h, meta)));
        const home = hill ? held : (hx: number, hz: number) => held(hx, hz) && hillLift(hx, hz, meta) <= flank;
        const ctx = {
            actor: state.actor,
            front: hostileFront(snapshot, state.actor, meta),
            inside: insideOf(snapshot, state.actor, meta),
            home,
            quickHome: gridded(home, x, z, MAX_PAD_SHIFT + 2, 0.1),
            plain: (hx: number, hz: number) => hillLift(hx, hz, meta) <= flank,
            origin: [x, z] as [number, number],
            guarded: retire === 'standing' && (guarded(from) || guarded(after)),
            pinned: hill !== null,
        };
        const toward = nearestOn(ctx.front, x, z);
        const yaw = toward && Math.hypot(toward[0] - x, toward[1] - z) > 1e-6 ? yawFacing(e.kind, toward[0] - x, toward[1] - z) : yawOf(e.id);
        const abandoned = retire === 'gone' ? [] : abandonedAt(e, index).map((p) => (live ? p : { ...p, fromSwitch: false }));
        const slot: PositionSlot = { id: e.id, lon: e.lon, lat: e.lat, x, z, kind: e.kind, before: from, after, switchAt: sw.at, switchDur: reduced ? 0 : sw.dur, yaw, scale: hill?.padScale ?? 1, guard: null, abandoned, retire };
        return [{ slot, ctx }];
    });
    // A position that is only its flag stands at its true place and pushes no pad.
    layOut(slots.filter((s) => s.slot.retire !== 'gone'), keepOff);
    return slots.map((s) => s.slot);
}

/** Equipment the regime left in a city (not a drawn position), as the Director draws it: in world units around the city. */
export interface TownLeftover {
    id: string;
    x: number;
    z: number;
    /** Clock time the pieces appear on the step the city falls: with its lights-out cue, else the default switch. */
    switchAt: number;
    pieces: AbandonedPiece[];
    /** Fading on the step after the city fell (with the bases, design 6.1 item 10); gone after that. */
    retire: Retire;
}

/** The cities where the data says equipment was abandoned, once the step at flat `index` has played. */
export function townLeftovers({ days, index, actions, meta, live, reduced }: Omit<SlotInput, 'control'>): TownLeftover[] {
    const cues = actions.filter((a) => a.type === 'lightsOut' || a.type === 'burnout') as Extract<Action, { at_: [number, number] }>[];
    return townsLeft(days).flatMap((t) => {
        const retire = retirement(t.index, index, { live, reduced });
        if (retire === 'gone') return [];
        const pieces = townPiecesAt(t, index).map((p) => (live ? p : { ...p, fromSwitch: false }));
        if (!pieces.length) return [];
        const [x, z] = toWorld(t.lon, t.lat, meta);
        const cue = cues.find((c) => km(c.at_, [t.lon, t.lat]) < SAME_KM);
        return [{ id: t.id, x, z, switchAt: (cue ?? DEFAULT_SWITCH).at, pieces, retire }];
    });
}

/**
 * Where a city's left equipment stands (its pieces reach `reach` round the spot): at the city, or the nearest spot
 * clear of every landmark and every position's pad. Pushed the short way off Aleppo's citadel it landed on Nayrab
 * airbase, on the step that frees the base (d4s1), and hid it.
 */
export function leftoverSpot(x: number, z: number, sites: LandmarkSite[], slots: Pick<PositionSlot, 'kind' | 'x' | 'z' | 'yaw' | 'guard' | 'scale' | 'retire'>[], reach: number): [number, number] {
    const pads = slots.filter((s) => s.retire !== 'gone').map((s) => footprint(s.kind, s.x, s.z, s.yaw, s.guard, s.scale));
    const free = (px: number, pz: number) => {
        const [cx, cz] = clearOfLandmarks(px, pz, sites, reach);
        if (cx !== px || cz !== pz) return false;
        const spot = { x: px, z: pz, yaw: 0, rect: { minX: -reach, maxX: reach, minZ: -reach, maxZ: reach } };
        return pads.every((p) => !penetration(p, spot));
    };
    if (free(x, z)) return [x, z];
    for (let r = 0.1; r <= LEFT_SEARCH + 1e-9; r += 0.1)
        for (let k = 0; k < 24; k++) {
            const a = (k * Math.PI) / 12;
            const px = x + r * Math.cos(a);
            const pz = z + r * Math.sin(a);
            if (free(px, pz)) return [px, pz];
        }
    return clearOfLandmarks(x, z, sites, reach);
}
/** Farthest a city's left equipment is set from the city (scene units). */
const LEFT_SEARCH = 4;

type Laid = {
    slot: PositionSlot;
    ctx: {
        front: Lines;
        inside: (x: number, z: number) => boolean;
        home: (x: number, z: number) => boolean;
        quickHome: (x: number, z: number) => boolean;
        /** Off the named hills' flanks (anywhere, for a hill's own camp): where a pad astride the front may stand. */
        plain: (x: number, z: number) => boolean;
        origin: [number, number];
        guarded: boolean;
        /** On a hill's summit: never pushed aside; it only turns or shrinks there (others make way). */
        pinned: boolean;
    };
};

/** How far up a named hill (a share of its summit's rise) a pad other than its summit camp may stand. */
const HILL_FLANK = 0.05;

/** The turns a summit camp may take on its summit (every 15 degrees). */
const SUMMIT_YAWS = Array.from({ length: 24 }, (_, k) => (k * Math.PI) / 12);

/** The largest size and a turn at which a camp stands wholly on its own ground on its summit, if any. */
function summitFit(kind: PadKind, [x, z]: [number, number], scales: number[], home: (x: number, z: number) => boolean) {
    for (const scale of scales) for (const yaw of SUMMIT_YAWS) if (padInside(kind, x, z, yaw, home, scale)) return { x, z, yaw, scale };
    return null;
}

/** Farthest a pad is drawn from its true place (scene units; 1 unit is about 8 km). */
const MAX_PAD_SHIFT = 1.75;
/** How far a pad that stands astride the front (no room on its own ground) may move off its true place: about 8 km. */
const ASTRIDE_SHIFT = 1.0;

/**
 * Places the guards, pushes the footprints apart and moves any pad that straddles the front wholly onto its holder's
 * ground at the step's end (spec 6.1.1), a few rounds, until the guards stay put, nothing overlaps and every pad is
 * home.
 */
/** Whether the straight way from a pad's true place to `to` runs over a landmark's footprint (one its true place is on aside). */
function acrossLandmark(from: [number, number], to: [number, number], keepOff: Placed[]): boolean {
    const dot = { minX: -0.01, maxX: 0.01, minZ: -0.01, maxZ: 0.01 };
    const on = (o: Placed, x: number, z: number) => !!penetration(o, { x, z, yaw: 0, rect: dot });
    const crossed = keepOff.filter((o) => !on(o, from[0], from[1]));
    if (!crossed.length) return false;
    const n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.08);
    for (let k = 1; k < n; k++) {
        const x = from[0] + ((to[0] - from[0]) * k) / n;
        const z = from[1] + ((to[1] - from[1]) * k) / n;
        if (crossed.some((o) => on(o, x, z))) return true;
    }
    return false;
}

function layOut(items: Laid[], keepOff: Placed[]) {
    const guardAt = ({ slot, ctx }: Laid): Guard | null =>
        ctx.guarded ? placeGuard({ kind: slot.kind, x: slot.x, z: slot.z, yaw: slot.yaw, front: ctx.front, inside: ctx.inside, scale: slot.scale, keepOff }) : null;
    const boxes = () => items.map(({ slot }) => footprint(slot.kind, slot.x, slot.z, slot.yaw, slot.guard, slot.scale));
    const astride = new Set<string>();
    const home = ({ slot, ctx }: Laid) => astride.has(slot.id) || padInside(slot.kind, slot.x, slot.z, slot.yaw, ctx.home, slot.scale);
    for (let round = 0; round < LAYOUT_ROUNDS; round++) {
        for (const it of items) it.slot.guard = guardAt(it);
        let b = boxes();
        const overlap = b.some((p, i) => b.some((q, j) => j > i && penetration(p, q)) || keepOff.some((k) => penetration(k, p)));
        if (!overlap && items.every(home)) return;
        // A push that would carry a pad off its own ground, or too far from its true place, goes to its neighbour instead,
        // where the neighbour can take it.
        if (overlap)
            separate(
                b,
                items.map(
                    ({ slot, ctx }) =>
                        (x: number, z: number) =>
                            ctx.inside(x, z) && Math.hypot(x - ctx.origin[0], z - ctx.origin[1]) <= MAX_PAD_SHIFT && padInside(slot.kind, x, z, slot.yaw, ctx.quickHome, slot.scale),
                ),
                keepOff,
                items.map(({ ctx }) => ctx.pinned),
            ).forEach(([x, z], i) => {
                items[i].slot.x = x;
                items[i].slot.z = z;
            });
        b = boxes();
        // Early rounds may set a pad home on a neighbour (the next separation pushes the neighbour); the last ones may
        // not, and also move a pad that separation could not free (both it and its neighbour hemmed in).
        const crowd = round < LAYOUT_ROUNDS - 3;
        items.forEach((it, i) => {
            const { slot, ctx } = it;
            const maxShift = ctx.pinned ? 0 : MAX_PAD_SHIFT;
            const settled = home(it) && Math.hypot(slot.x - ctx.origin[0], slot.z - ctx.origin[1]) <= maxShift + 1e-9;
            const offLandmarks = keepOff.every((k) => !penetration(k, b[i]));
            if (settled && offLandmarks && (crowd || b.every((q, j) => j === i || !penetration(q, b[i])))) return;
            const clear = (pad: { x: number; z: number; yaw: number }, scale: number) => {
                const bare = footprint(slot.kind, pad.x, pad.z, pad.yaw, null, scale);
                if (!keepOff.every((k) => !penetration(k, bare))) return false;
                if (!b.every((q, j) => j === i || !penetration(q, bare))) return false;
                // Placing the guard is the dearest test: only in the last rounds, and only on the holder's ground.
                if (!ctx.guarded || crowd) return true;
                if (!padInside(slot.kind, pad.x, pad.z, pad.yaw, ctx.home, scale)) return false;
                const g = placeGuard({ kind: slot.kind, ...pad, front: ctx.front, inside: ctx.inside, scale, keepOff });
                const full = footprint(slot.kind, pad.x, pad.z, pad.yaw, g, scale);
                return keepOff.every((k) => !penetration(k, full)) && b.every((q, j) => j === i || !penetration(q, full));
            };
            const bareClear = (pad: { x: number; z: number; yaw: number }, scale: number) => {
                const bare = footprint(slot.kind, pad.x, pad.z, pad.yaw, null, scale);
                return keepOff.every((k) => !penetration(k, bare)) && b.every((q, j) => j === i || !penetration(q, bare));
            };
            const at = { kind: slot.kind, x: slot.x, z: slot.z, yaw: slot.yaw, inside: ctx.home, quick: ctx.quickHome, maxShift, origin: ctx.origin };
            // Full size first, clear of the neighbours, then (early) on them; smaller only when its ground has no room.
            // Never past a landmark: a pad is not carried across a city to wider ground on the far side.
            const small = PAD_SCALES.filter((s) => s < slot.scale);
            const near = (pad: { x: number; z: number }) => !acrossLandmark(ctx.origin, [pad.x, pad.z], keepOff);
            const nearClear = (pad: { x: number; z: number; yaw: number }, scale: number) => near(pad) && clear(pad, scale);
            const fit =
                fitPad({ ...at, scales: [slot.scale], clear: nearClear }) ??
                (crowd ? fitPad({ ...at, scales: [slot.scale], clear: near }) : null) ??
                fitPad({ ...at, scales: small, clear: nearClear }) ??
                (crowd ? fitPad({ ...at, scales: small, clear: near }) : null) ??
                // A summit camp turns as far as it must to stay on its summit (a narrow pocket of its ground, d9s1).
                (ctx.pinned ? summitFit(slot.kind, ctx.origin, [slot.scale, ...small], ctx.home) : null) ??
                // A hill's camp leaves its summit only when the front cuts across the summit itself (never astride it).
                (ctx.pinned && !padInside(slot.kind, ctx.origin[0], ctx.origin[1], slot.yaw, ctx.home, PAD_SCALES[PAD_SCALES.length - 1])
                    ? (fitPad({ ...at, maxShift: MAX_PAD_SHIFT, scales: [slot.scale, ...small], clear }) ?? fitPad({ ...at, maxShift: MAX_PAD_SHIFT, scales: [slot.scale, ...small] }))
                    : null);
            // Its own ground has room only across a landmark (Nayrab airbase at its capture, east of Aleppo): it stands by
            // its true place, astride the front, as large as its neighbours and the landmarks leave room for (they give
            // way to it: separation never moves it off its place), so the step that names it shows it.
            const astrideAt = !fit && !ctx.pinned && fitPad({ ...at, scales: [slot.scale, ...small] })
                ? (fitPad({ ...at, x: ctx.origin[0], z: ctx.origin[1], maxShift: ASTRIDE_SHIFT, inside: ctx.plain, quick: ctx.plain, scales: PAD_SCALES, clear: (pad, scale) => near(pad) && bareClear(pad, scale) }) ??
                  { x: ctx.origin[0], z: ctx.origin[1], yaw: slot.yaw, scale: PAD_SCALES[PAD_SCALES.length - 1] })
                : null;
            if (astrideAt) {
                slot.x = astrideAt.x;
                slot.z = astrideAt.z;
                slot.yaw = astrideAt.yaw;
                slot.scale = astrideAt.scale;
                slot.astride = true;
                astride.add(slot.id);
                slot.guard = guardAt(it);
                b[i] = footprint(slot.kind, slot.x, slot.z, slot.yaw, slot.guard, slot.scale);
                return;
            }
            if (!fit) return;
            slot.x = fit.x;
            slot.z = fit.z;
            slot.yaw = fit.yaw;
            slot.scale = fit.scale;
            slot.guard = guardAt(it);
            b[i] = footprint(slot.kind, slot.x, slot.z, slot.yaw, slot.guard, slot.scale);
        });
    }
    for (const it of items) it.slot.guard = guardAt(it);
}

/** Who the holder fights: the liberating forces and the regime face each other; anyone else faces both. */
const HOSTILE: Partial<Record<Actor, Actor[]>> = { regime: ['liberated'], liberated: ['regime'] };

const fronts = new WeakMap<TerrainMeta, WeakMap<Snapshot, Map<Actor, Lines>>>();
/**
 * The holder's front against its enemies, as world polylines: the snapshot's front line (liberated against regime)
 * for those two, else the edges of its enemies' ground. Empty when it has no enemy on the board.
 */
export function hostileFront(snapshot: Snapshot | undefined, actor: Actor, meta: TerrainMeta): Lines {
    if (!snapshot) return [];
    let byMeta = fronts.get(meta);
    if (!byMeta) fronts.set(meta, (byMeta = new WeakMap()));
    let byActor = byMeta.get(snapshot);
    if (!byActor) byMeta.set(snapshot, (byActor = new Map()));
    const hit = byActor.get(actor);
    if (hit) return hit;
    const w = (line: [number, number][]) => line.map(([lon, lat]) => toWorld(lon, lat, meta));
    const enemies = HOSTILE[actor] ?? (['liberated', 'regime'] as Actor[]).filter((a) => a !== actor);
    let lines: Lines;
    if (HOSTILE[actor] && snapshot.front?.length) lines = snapshot.front.map(w);
    else lines = enemies.flatMap((a) => (snapshot[a] ?? []).flatMap((poly) => poly.map(w)));
    byActor.set(actor, lines);
    return lines;
}

const holdersOf = new WeakMap<Snapshot, HolderAt>();
/** Whether world (x, z) is the actor's own ground in the snapshot. */
function insideOf(snapshot: Snapshot | undefined, actor: Actor, meta: TerrainMeta): (x: number, z: number) => boolean {
    if (!snapshot) return () => true;
    let h = holdersOf.get(snapshot);
    if (!h) holdersOf.set(snapshot, (h = snapshotHolder(snapshot)));
    const holder = h;
    return (x, z) => holder(...fromWorld(x, z, meta)) === actor;
}

/** Holder before the battle, from the first step's snapshot; one function per control file, as positionTimeline
 * memoises by its identity. */
const holders = new WeakMap<ControlFile, ReturnType<typeof snapshotHolder>>();
function firstHolder(days: GeoDay[], control: ControlFile) {
    let h = holders.get(control);
    if (!h) holders.set(control, (h = snapshotHolder(control[days[0]?.steps[0]?.control ?? ''])));
    return h;
}

/** Shortens a world path whose end falls inside a position (or a landmark), so the leader parks outside it. */
export function haltOutside(pts: [number, number][], slots: { x: number; z: number }[]): [number, number][] {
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

/**
 * Whether a position's guard (its tank, gun and defenders at the gate) stands at clock `t`: while the regime holds
 * it with its lamps on, until the capture's switch. They simply go when it falls; nothing is left lying there.
 */
export function defended(slot: Pick<PositionSlot, 'before' | 'after' | 'switchAt'>, t: number): boolean {
    const standing = slot.before !== slot.after && t < slot.switchAt ? slot.before : slot.after;
    return guarded(standing);
}

/** A local rising stands parked closer together than a column on the move. */
const LOCAL_SPACING = 0.55;

/** A unit this close (scene units, about 2.4 km) to its own side's ground counts as on it: the front is drawn soft. */
export const SIDE_REACH = 0.3;
const ENEMIES: Partial<Record<Actor, Actor[]>> = { liberated: ['regime', 'isis'], regime: ['liberated'] };

/**
 * Whether a unit of `actor` may stand at world (x, z) on the ground `holder` gives: anywhere but deep in its enemies'
 * ground (on it and more than SIDE_REACH from its own).
 */
export function standsFor(holder: (lon: number, lat: number) => Actor | string | null, actor: Actor, meta: TerrainMeta): (x: number, z: number) => boolean {
    const enemies = ENEMIES[actor];
    if (!enemies) return () => true;
    const at = (x: number, z: number) => holder(...fromWorld(x, z, meta));
    return (x, z) => {
        const h = at(x, z);
        if (!h || !enemies.includes(h as Actor)) return true;
        for (let k = 0; k < 8; k++) if (at(x + SIDE_REACH * Math.cos((k * Math.PI) / 4), z + SIDE_REACH * Math.sin((k * Math.PI) / 4)) === actor) return true;
        return false;
    };
}

/** Where a column may wait (the step's starting ground) and park (its ground at the end). */
export interface ColumnSides {
    before: (x: number, z: number) => boolean;
    after: (x: number, z: number) => boolean;
}

/** Where a column of `actor` may wait and park at the step at flat `index`: its starting ground, and its ground at the end. */
export function columnSides(steps: GeoStep[], index: number, control: ControlFile, actor: Actor, meta: TerrainMeta): ColumnSides | undefined {
    const step = steps[index];
    if (!step) return undefined;
    return { before: standsFor(startGround(steps, index, control), actor, meta), after: standsFor(groundOf(control[step.control]), actor, meta) };
}

/** A column action as the scene draws it: its tail (where the rest wait) joined before its drive, in world units. */
export function columnPlan(
    a: Extract<Action, { type: 'column' }>,
    models: ColumnPlan['models'],
    meta: TerrainMeta,
    slots: { x: number; z: number }[],
    sites: LandmarkSite[],
    sides?: ColumnSides,
): ColumnPlan {
    const w = (p: [number, number]) => toWorld(p[0], p[1], meta);
    // Every leg keeps off the landmarks: round one it would drive through, short of one it would end on.
    const tail = routeAroundLandmarks((a.tail ?? []).slice(1).reverse().map(w), sites);
    const drive = routeAroundLandmarks(haltOutside(a.path.map(w), slots), sites, { queue: !tail.length });
    // A retreat sets off from inside the place it gives up: its last unit there, the rest already on the way.
    const foot = models.includes('walker') ? footFormation(a.units) : undefined;
    const end = drive[drive.length - 1];
    // A local rising stands parked in a ring round the place it takes, not strung out down its lead-in (a line of six
    // reached some 20 km back, into the regime's ground, d10s2).
    if (a.local) return onOwnSide({ actor: a.actor, models, at: a.at, dur: a.dur, ...localRing(end, models.length, sites), start: 0, foot, appearAt: a.appearAt, spacing: LOCAL_SPACING }, sides);
    const path = makePath(a.retreat ? routeAroundLandmarks(a.path.map(w), sites) : [...tail, ...drive]);
    const start = a.retreat ? Math.min((models.length - 1) * UNIT_SPACING, path.length * 0.4) : tail.length ? makePath([...tail, drive[0]]).length : 0;
    const plan: ColumnPlan = { actor: a.actor, models, at: a.at, dur: a.dur, path, start, foot };
    if (!sides || a.retreat) return plan;
    const kept = onOwnSide(plan, sides);
    // Most of it would stand in the other side's ground (a place its side reaches only across ground the regime still
    // holds, al-Qusayr at d12s1): it is a local rising, shown parked round the place once it changes hands.
    if (kept.models.length * 2 >= models.length) return kept;
    return onOwnSide({ actor: a.actor, models, at: a.at, dur: 0, ...localRing(end, models.length, sites), start: 0, foot, appearAt: APPEAR_AT, spacing: LOCAL_SPACING }, sides);
}

/** A ring path round a place (kept off the landmarks) that `n` units parked LOCAL_SPACING apart fill. */
function localRing(at: [number, number], n: number, sites: LandmarkSite[]): { path: ColumnPlan['path'] } {
    const r = Math.max(RING_MIN, ((n - 1) * LOCAL_SPACING) / (2 * Math.PI * RING_ARC));
    const [cx, cz] = clearOfLandmarks(at[0], at[1], sites, r);
    const pts: [number, number][] = [];
    for (let k = 0; k <= RING_SEGMENTS; k++) {
        const a = Math.PI / 2 + (k / RING_SEGMENTS) * 2 * Math.PI * RING_ARC;
        pts.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
    }
    return { path: makePath(pts) };
}
/** Smallest ring a local rising parks in, the share of the circle it fills, and its segments. */
const RING_MIN = 0.3;
const RING_ARC = 0.85;
const RING_SEGMENTS = 24;

/**
 * The plan without the units whose place in the queue would have them wait or park deep in the other side's ground
 * (owner, 2026-12-05: units stay on their own side of the front); the rest keep their places.
 */
function onOwnSide(plan: ColumnPlan, sides: ColumnSides | undefined): ColumnPlan {
    if (!sides) return plan;
    const { path, start = 0 } = plan;
    const kept = plan.models
        .map((_, i) => i)
        .filter((i) => {
            const on = (progress: number, ok: (x: number, z: number) => boolean) => {
                const p = along(path, unitDistance(path, i, progress, start, plan.spacing));
                return ok(p.x, p.z);
            };
            return (plan.appearAt !== undefined || on(0, sides.before)) && on(1, sides.after);
        });
    if (kept.length === plan.models.length) return plan;
    return { ...plan, models: kept.map((i) => plan.models[i]), order: kept };
}
