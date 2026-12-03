// Plays one step's timed actions (story/choreograph.ts) on a step clock: the control wash, the positions changing
// hands, columns with dust, drones and jets. The clock restarts at 0 whenever the step changes, runs in a ref (no
// React state per frame), stops while paused, and is frozen at `freezeAt` for test shots (?t=<ms>).
// Render it inside <Terrain>: the wash paints into the terrain's material through its context.
// Camera actions belong to the camera rig (Task 10); tracers, burn-outs, smoke and impacts are Task 10's effects
// (impactCues lists where and when they go).

import { useFrame } from '@react-three/fiber';
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ControlFile, GeoDay, GeoEvent, GeoStep, HeightField, TerrainMeta } from '../data/types';
import { toWorld } from '../geo/world';
import { choreograph, type Action } from '../story/choreograph';
import { positionState, positionTimeline, snapshotHolder } from '../story/positions';
import { APPROACH_MS, Aircraft, type DronePlan, type JetPlan } from './Aircraft';
import { Columns, type ColumnPlan } from './Columns';
import { Dust } from './Dust';
import { columnModels, makePath, type ModelName } from './fleet';
import { preloadModels, type Ground } from './models';
import { Positions, type PositionSlot } from './Positions';
import type { Tier } from './Room';
import { terrainSegments } from './Terrain';
import { GLOW_MS, glowEnvelope, Wash, type WashPainter } from './Wash';

preloadModels(['base', 'airbase', 't72', 'artillery', 'technical', 'bmp1', 'rocket-pickup', 't55', 'armoured-car', 'shaheen', 'jet'] as ModelName[]);

/** Where Russian jets flew from (Hmeimim air base, Latakia): air-strike passes come in from that side. */
const HMEIMIM: [number, number] = [35.948, 35.401];
const SAME_KM = 3;
const DEFAULT_SWITCH = { at: 3600, dur: 1200 };
/** A column ending at a position halts at its berm, this far from its centre, instead of driving into it. */
const HALT_AT_POSITION = 1.15;

/** Footprint radii for keeping neighbouring positions apart (an airbase is long; this keeps its pad clear). */
const KEEP_APART: Record<PositionSlot['kind'], number> = { base: 0.95, airport: 1.3 };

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

/** Shortens a world path whose end falls inside a position, so the leader parks outside it. */
function haltOutside(pts: [number, number][], slots: PositionSlot[]): [number, number][] {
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

export interface DirectorProps {
    days: GeoDay[];
    /** Flat step index (positionOf); days' step count = the memorial. */
    index: number;
    /** The step to play, null on the memorial; prev is the one before it (the last step on the memorial). */
    step: GeoStep | null;
    prev: GeoStep | null;
    /** Day number of `step` (columns carry captured tanks from day 8). */
    day: number;
    control: ControlFile;
    meta: TerrainMeta;
    /** The terrain's (sea-clamped) height field, as drawn. */
    field: HeightField;
    tier: Tier;
    painter: WashPainter;
    reduced: boolean;
    paused: boolean;
    /** Test-only: hold the clock at this time (ms from step start). */
    freezeAt?: number | null;
    /** Control keys to paint ahead (e.g. a jump target); the next and previous steps are always prewarmed. */
    warm?: (string | null)[];
}

const km = (a: [number, number], b: [number, number]) => {
    const dx = (a[0] - b[0]) * Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180)) * 111.32;
    return Math.hypot(dx, (a[1] - b[1]) * 111.32);
};

/** Where and when Task 10's impact effects go: drone hits (end of flight), jet strikes (over target), shelling. */
export function impactCues(actions: Action[]): { at: number; kind: GeoEvent['kind']; lon: number; lat: number }[] {
    const out: { at: number; kind: GeoEvent['kind']; lon: number; lat: number }[] = [];
    for (const a of actions) {
        if (a.type === 'drone') out.push({ at: a.at + a.dur, kind: 'drone', lon: a.path[a.path.length - 1][0], lat: a.path[a.path.length - 1][1] });
        if (a.type === 'event' && a.event.kind !== 'drone') out.push({ at: a.at, kind: a.event.kind, lon: a.event.lon, lat: a.event.lat });
    }
    return out;
}

export function Director({ days, index, step, prev, day, control, meta, field, tier, painter, reduced, paused, freezeAt = null, warm }: DirectorProps) {
    const actions = useMemo(
        () => (step ? choreograph(step, prev, { reduced, meta, snapshot: control[step.control] }) : []),
        [step, prev, reduced, meta, control],
    );

    // ---------- the clock ----------
    const clock = useRef(freezeAt ?? 0);
    useLayoutEffect(() => {
        clock.current = freezeAt ?? 0;
    }, [index, freezeAt]);
    useFrame((_, delta) => {
        if (freezeAt != null || paused) return;
        // Capped per frame, so a stall (shader compile, a hidden tab) does not skip the action.
        clock.current += Math.min(delta, 0.05) * 1000;
    });

    // ---------- wash ----------
    const washAction = actions.find((a): a is Extract<Action, { type: 'wash' }> => a.type === 'wash');
    const to = step?.control ?? prev?.control ?? null;
    const from = washAction ? (prev?.control ?? null) : null;
    const progress = useRef(1);
    const glow = useRef(0);
    // Set the new step's starting wash during render, so <Wash> never shows the new key at full for a frame.
    const shown = useRef<number | null>(null);
    if (shown.current !== index) {
        shown.current = index;
        progress.current = from ? 0 : 1;
        glow.current = 0;
    }
    useFrame(() => {
        if (!washAction) {
            progress.current = 1;
            glow.current = 0;
            return;
        }
        const t = clock.current - washAction.at;
        const k = Math.min(Math.max(t / Math.max(washAction.dur, 1), 0), 1);
        if (reduced) {
            progress.current = from ? (t >= 0 ? 1 : 0) : 1;
            glow.current = 0;
        } else {
            progress.current = from ? k * k * (3 - 2 * k) : 1;
            glow.current = glowEnvelope(t / GLOW_MS);
        }
    });
    const flat = useMemo(() => days.flatMap((d) => d.steps), [days]);
    const nextControl = flat[index + 1]?.control ?? null;
    const prevControl = index > 0 ? (flat[index - 1]?.control ?? null) : null;
    useEffect(() => {
        painter.prewarm(nextControl);
        painter.prewarm(prevControl);
        for (const k of warm ?? []) painter.prewarm(k);
    }, [painter, nextControl, prevControl, warm]);

    // ---------- what stands on the table ----------
    const ground = useMemo<Ground>(() => ({ field, meta, segments: terrainSegments(tier) }), [field, meta, tier]);
    const lod: 0 | 1 = tier === 'high' ? 0 : 1;
    const holderAt = useMemo(() => snapshotHolder(control[days[0]?.steps[0]?.control ?? '']), [control, days]);

    const slots = useMemo<PositionSlot[]>(() => {
        const cues = actions.filter((a) => a.type === 'lightsOut' || a.type === 'burnout') as Extract<Action, { at_: [number, number] }>[];
        return spread(positionTimeline(days, holderAt).map((e) => {
            const [x, z] = toWorld(e.lon, e.lat, meta);
            const before = positionState(e, index - 1);
            const after = positionState(e, index);
            const changing = e.taken?.index === index && step !== null;
            const cue = changing ? cues.find((c) => km(c.at_, [e.lon, e.lat]) < SAME_KM) : undefined;
            const sw = cue ?? DEFAULT_SWITCH;
            return { id: e.id, x, z, kind: e.kind, before: changing ? before : after, after, switchAt: sw.at, switchDur: reduced ? 0 : sw.dur };
        }));
    }, [days, holderAt, index, actions, meta, step, reduced]);

    const columns = useMemo<ColumnPlan[]>(
        () =>
            actions.flatMap((a) => {
                if (a.type !== 'column') return [];
                const models = columnModels(a.actor, a.units, day);
                if (!models.length) return [];
                const pts = haltOutside(a.path.map(([lon, lat]) => toWorld(lon, lat, meta)), slots);
                return [{ actor: a.actor, models, at: a.at, dur: a.dur, path: makePath(pts) }];
            }),
        [actions, day, meta, slots],
    );
    const drones = useMemo<DronePlan[]>(
        () => actions.flatMap((a) => (a.type === 'drone' ? [{ at: a.at, dur: a.dur, path: makePath(a.path.map(([lon, lat]) => toWorld(lon, lat, meta))) }] : [])),
        [actions, meta],
    );
    const jets = useMemo<JetPlan[]>(() => {
        const [hx, hz] = toWorld(...HMEIMIM, meta);
        return actions.flatMap((a) => {
            if (a.type !== 'event' || a.event.kind !== 'airstrike') return [];
            const [x, z] = toWorld(a.event.lon, a.event.lat, meta);
            const len = Math.hypot(hx - x, hz - z);
            // A target at Hmeimim itself (never in the data) would have no direction: come from the north.
            const [ux, uz] = len > 1 ? [(hx - x) / len, (hz - z) / len] : [0, -1];
            // The pass must start at or after the step's start.
            return [{ x, z, ux, uz, at: Math.max(a.at, APPROACH_MS) }];
        });
    }, [actions, meta]);

    useEffect(() => {
        document.body.dataset.director = JSON.stringify({ step: step?.id ?? 'memorial', columns: columns.length, units: columns.reduce((n, c) => n + c.models.length, 0), drones: drones.length, jets: jets.length, positions: slots.length });
    }, [step, columns, drones, jets, slots]);

    return (
        <>
            <Wash painter={painter} from={from} to={to} progress={progress} glow={glow} />
            <Suspense fallback={null}>
                <Positions slots={slots} ground={ground} lod={lod} clock={clock} />
                <Columns columns={columns} ground={ground} lod={lod} clock={clock} />
                {!reduced && <Dust columns={columns} ground={ground} tier={tier} clock={clock} />}
                {!reduced && <Aircraft drones={drones} jets={jets} ground={ground} lod={lod} clock={clock} />}
            </Suspense>
        </>
    );
}
