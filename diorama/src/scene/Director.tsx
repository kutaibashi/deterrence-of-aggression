// Plays one step's timed actions (story/choreograph.ts) on a step clock: the control wash, the positions changing
// hands, columns with dust, drones and jets. The clock runs in a ref (no React state per frame).
// Render it inside <Terrain>: the wash paints into the terrain's material through its context.
// It also draws the fighting effects on the same clock: tracers, fire at burn-outs, smoke columns (with those of the
// three steps before, thinning) and impacts, all aimed at the positions' slots; after dark, the burning places' warm
// glow on the ground (FireGlow). Camera actions belong to the
// CameraRig (TableScene). With reduced motion none of the effects, dust or aircraft are drawn.

import { useFrame } from '@react-three/fiber';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Vector3 } from 'three';
import type { ControlFile, GeoDay, GeoStep, HeightField, TerrainMeta } from '../data/types';
import { toWorld } from '../geo/world';
import { choreograph, type Action } from '../story/choreograph';
import { startGround } from '../story/routes';
import type { DronePlan } from './Aircraft';
import type { ColumnPlan } from './Columns';
import { along, columnModels, footFormation, makePath, SNA_STEPS, UNIT_SPACING } from './fleet';
import { groundHeight, type Ground } from './ground';
import { displayedKey, haltOutside, impactCues, jetPlans, positionSlots, STEP_END_MS, stepStartClock, switchAt, townLeftovers } from './plans';
import { aimAt, glowSites, smokeColumns, tracerLanes } from '../fx/fxPlans';
import { Fire, type FirePlan } from '../fx/Fire';
import { FireGlow } from '../fx/FireGlow';
import { share } from '../fx/gpu';
import { Impact, type ImpactPlan } from '../fx/Impact';
import { Smoke, type SmokePlan } from '../fx/Smoke';
import { Tracers, type TracerPlan } from '../fx/Tracers';
import { clearOfLandmarks, landmarkPlaced, routeAroundLandmarks, tracerClear, type LandmarkSite } from './landmarks';
import type { LandmarkStand } from './Landmarks';
import type { Tier } from './Room';
import { terrainSegments } from './Terrain';
import { GLOW_MS, glowEnvelope, Wash, type WashPainter } from './Wash';
import { soundBus } from '../sound/bus';
import type { Celebration, FinaleTour } from './celebrate';
import { Celebrations, useFinaleWash, type PartyClock } from './Celebrations';
import { bikesMoving, cueSounds, movingCount, stepCues } from '../sound/cues';
import { airborne, divesBetween, droneEar, firingLanes } from '../sound/plan';
import { droneLift } from './flight';

/** The miniatures (models, flags, columns, aircraft): their own chunk, fetched once the first frame is drawn. */
const Miniatures = lazy(() => import('./Miniatures'));

/** Wash timing when the shown wash differs from the step's but the choreographer gave no wash action (a jump). */
const JUMP_WASH = { at: 3800, dur: 1400 };

export interface DirectorProps {
    days: GeoDay[];
    /** Flat step index (positionOf); days' step count = the memorial. */
    index: number;
    /** The step to play, null on the memorial; prev is the one before it in the story (the last step on the memorial). */
    step: GeoStep | null;
    prev: GeoStep | null;
    /** Day number of `step` (columns carry captured tanks from day 8). */
    day: number;
    control: ControlFile;
    meta: TerrainMeta;
    /** The terrain's (sea-clamped) height field, as drawn. */
    field: HeightField;
    tier: Tier;
    /** The probed tier the terrain mesh was built at (its segments); defaults to `tier`. */
    assetTier?: Tier;
    painter: WashPainter;
    reduced: boolean;
    /**
     * Playback (for Task 11's controls):
     * - not paused: each new step plays from t = 0;
     * - paused: the clock stops where it is (mid-step freeze); a step change while paused jumps the new step straight
     *   to its END state (columns at their destination, positions changed, wash on the new control), so stepping by
     *   hand while paused shows each step's result. Un-pausing continues from where the clock stands.
     */
    paused: boolean;
    /** Test-only: hold the clock at this time (ms from step start). */
    freezeAt?: number | null;
    /** Control keys to paint ahead: the next and previous steps and any jump targets (TableScene passes them). */
    warm?: (string | null)[];
    /**
     * Whether the miniatures may load and draw. TableScene holds them back until the table's first frame, so on a
     * slow line the GLBs never compete with the heightmap and the wood (the wash and effects need no download).
     */
    models?: boolean;
    /** Where the camera looks (the rig writes it every frame): flags and their name tabs size by its distance. */
    focus?: Vector3;
    /** The landmarks (TableScene places them): drawn here on the step clock; the pads and the fighting keep off them. */
    landmarks?: LandmarkStand[];
    /** The basemap's city names (their tabs are CityPins'; a landmark elsewhere draws its own). */
    cities?: Set<string>;
    /** The cities that celebrate when wholly freed (celebrate.ts), and on the memorial the finale's clock and tour. */
    celebrations?: Celebration[];
    finale?: { clock: PartyClock; tour: FinaleTour; playing: boolean } | null;
}

/** A column action as the scene draws it: its tail (where the rest wait) joined before its drive, in world units. */
function columnPlan(a: Extract<Action, { type: 'column' }>, models: ColumnPlan['models'], meta: TerrainMeta, slots: { x: number; z: number }[], sites: LandmarkSite[]): ColumnPlan {
    const w = (p: [number, number]) => toWorld(p[0], p[1], meta);
    // Every leg keeps off the landmarks: round one it would drive through, short of one it would end on.
    const drive = routeAroundLandmarks(haltOutside(a.path.map(w), slots), sites);
    const tail = routeAroundLandmarks((a.tail ?? []).slice(1).reverse().map(w), sites);
    // A retreat sets off from inside the place it gives up: its last unit there, the rest already on the way.
    const path = makePath(a.retreat ? routeAroundLandmarks(a.path.map(w), sites) : [...tail, ...drive]);
    const start = a.retreat ? Math.min((models.length - 1) * UNIT_SPACING, path.length * 0.4) : tail.length ? makePath([...tail, drive[0]]).length : 0;
    const foot = models.includes('walker') ? footFormation(a.units) : undefined;
    return { actor: a.actor, models, at: a.at, dur: a.dur, path, start, foot, ...(a.local ? { appearAt: a.appearAt, spacing: LOCAL_SPACING } : {}) };
}
/** How far round its spot a city's left equipment reaches (collapse.ts TOWN_SPOTS), kept clear of a landmark. */
const LEFT_REACH = 0.85;
const BURN_REACH = 0.7;
const BURN_FRONT = 1.8;
const IMPACT_REACH = 0.35;
/** Tracer lanes a front counts for the sound when its tracers are not drawn (reduced motion): a typical front. */
const SOUND_LANES = 24;
/** How often (step-clock ms) the nearest drone's place is told to the sound. */
const EAR_MS = 120;
/** A local rising stands parked closer together than a column on the move. */
const LOCAL_SPACING = 0.55;

const NO_LANDMARKS: LandmarkStand[] = [];
const NO_CITIES = new Set<string>();
const NO_PARTIES: Celebration[] = [];
const STEP_CLOCK: PartyClock = { now: () => 0 };

export function Director({ days, index, step, prev, day, control, meta, field, tier, assetTier = tier, painter, reduced, paused, freezeAt = null, warm, models = true, focus, landmarks = NO_LANDMARKS, cities = NO_CITIES, celebrations = NO_PARTIES, finale = null }: DirectorProps) {
    const actions = useMemo(
        () => (step ? choreograph(step, prev, { reduced, meta, snapshot: control[step.control], ground: startGround(days.flatMap((d) => d.steps), index, control) }) : []),
        [step, prev, reduced, meta, control, days, index],
    );

    // ---------- the clock ----------
    const clock = useRef(stepStartClock({ paused, freezeAt, mount: true }));
    const pausedRef = useRef(paused);
    pausedRef.current = paused;
    // The step the clock was last seeded for: the mount seeding is kept (also through a Strict Mode re-run).
    const seededFor = useRef(index);
    useLayoutEffect(() => {
        const mount = seededFor.current === index;
        seededFor.current = index;
        clock.current = stepStartClock({ paused: pausedRef.current, freezeAt, mount });
    }, [index, freezeAt]);
    useFrame((_, delta) => {
        if (freezeAt != null || paused) return;
        // Capped per frame, so a stall (shader compile, a hidden tab) does not skip the action.
        clock.current += Math.min(delta, 0.05) * 1000;
    });

    // ---------- wash ----------
    // It fades from the wash actually on show when the step changed (going back or jumping never snaps), to this
    // step's control, at the wash action's time (or JUMP_WASH's when the story itself has no change here).
    const washAction = actions.find((a): a is Extract<Action, { type: 'wash' }> => a.type === 'wash');
    const target = step?.control ?? prev?.control ?? null;
    const progress = useRef(1);
    const glow = useRef(0);
    const [wash, setWash] = useState<{ index: number; from: string | null; to: string | null }>({ index, from: null, to: target });
    if (wash.index !== index) {
        // Adjust state during render on a new step (React's "storing information from previous renders").
        const shown = displayedKey({ from: wash.from, to: wash.to, progress: progress.current });
        const from = shown && shown !== target ? shown : null;
        setWash({ index, from, to: target });
        progress.current = from ? 0 : 1;
        glow.current = 0;
    }
    const timing = washAction ?? (wash.from ? JUMP_WASH : null);
    useFrame(() => {
        if (!timing) {
            progress.current = 1;
            glow.current = 0;
            return;
        }
        const t = clock.current - timing.at;
        const k = Math.min(Math.max(t / Math.max(timing.dur, 1), 0), 1);
        if (reduced) {
            progress.current = wash.from ? (t >= 0 ? 1 : 0) : 1;
            glow.current = 0;
        } else {
            progress.current = wash.from ? k * k * (3 - 2 * k) : 1;
            glow.current = washAction ? glowEnvelope(t / GLOW_MS) : 0;
        }
    });
    useEffect(() => {
        for (const k of warm ?? []) painter.prewarm(k);
    }, [painter, warm]);

    // ---------- what stands on the table ----------
    const ground = useMemo<Ground>(() => ({ field, meta, segments: terrainSegments(assetTier) }), [field, meta, assetTier]);
    const lod: 0 | 1 = tier === 'high' ? 0 : 1;
    const sites = useMemo(() => landmarks.map((l) => l.site), [landmarks]);
    const keepOff = useMemo(() => sites.map(landmarkPlaced), [sites]);
    const slots = useMemo(() => positionSlots({ days, index, actions, meta, control, reduced, live: step !== null, keepOff }), [days, index, actions, meta, control, reduced, step, keepOff]);
    // Equipment left in a city with a landmark stands beside it, not on it (the pieces reach about LEFT_REACH round).
    const leftovers = useMemo(
        () =>
            townLeftovers({ days, index, actions, meta, reduced, live: step !== null }).map((t) => {
                const [x, z] = clearOfLandmarks(t.x, t.z, sites, LEFT_REACH);
                return x === t.x && z === t.z ? t : { ...t, x, z };
            }),
        [days, index, actions, meta, reduced, step, sites],
    );
    // Columns halt short of a position or a landmark rather than drive into it.
    const halts = useMemo(() => [...slots, ...sites], [slots, sites]);
    // Where an effect lands: the position there (aimAt), never on a landmark: a burning place and its smoke column
    // (which spreads as it rises) are kept BURN_REACH clear of it, and BURN_FRONT off its viewer side, where a column
    // would stand in front of it; an impact's flash is kept IMPACT_REACH clear.
    const aim = useMemo(
        () =>
            (lonlat: [number, number], reach = BURN_REACH) =>
                clearOfLandmarks(...aimAt(lonlat, slots, meta), sites, reach, reach === BURN_REACH ? BURN_FRONT : 0),
        [slots, meta, sites],
    );

    const columns = useMemo<ColumnPlan[]>(
        () =>
            actions.flatMap((a) => {
                if (a.type !== 'column') return [];
                const models = columnModels(a.actor, a.units, day, { sna: !!step && SNA_STEPS.has(step.id), retreat: !!a.retreat });
                if (!models.length) return [];
                return [columnPlan(a, models, meta, halts, sites)];
            }),
        [actions, day, meta, halts, sites, step],
    );
    const drones = useMemo<DronePlan[]>(
        () => actions.flatMap((a) => (a.type === 'drone' ? [{ at: a.at, dur: a.dur, path: makePath(a.path.map(([lon, lat]) => toWorld(lon, lat, meta))) }] : [])),
        [actions, meta],
    );
    const jets = useMemo(() => jetPlans(actions, meta), [actions, meta]);

    // ---------- fighting effects ----------
    const low = tier === 'low';
    const fx = useMemo(() => {
        const lift = (x: number, z: number): [number, number, number] => [x, groundHeight(ground, x, z) + 0.1, z];
        const tracers: TracerPlan[] = [];
        const fires: FirePlan[] = [];
        actions.forEach((a, i) => {
            if (a.type === 'tracers') {
                const line = a.along.map(([lon, lat]) => toWorld(lon, lat, meta));
                let len = 0;
                for (let k = 1; k < line.length; k++) len += Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]);
                const count = share(Math.min(Math.max(Math.round(len * 14), 12), 56), low);
                const lanes = tracerLanes(line, count, index * 37 + i)
                    .filter((l) => tracerClear(l, sites))
                    .map((l) => ({ from: lift(...l.from), to: lift(...l.to), phase: l.phase, period: l.period }));
                tracers.push({ lanes, at: a.at, dur: a.dur });
            }
            if (a.type === 'burnout') {
                const [x, z] = aim(a.at_);
                fires.push({ x, z, at: a.at, end: STEP_END_MS });
            }
        });
        const impacts: ImpactPlan[] = impactCues(actions).map((c) => {
            const [x, z] = aim([c.lon, c.lat], IMPACT_REACH);
            return { x, z, at: c.at, kind: c.kind };
        });
        return { tracers, fires, impacts };
    }, [actions, aim, meta, ground, low, index, sites]);
    const smokes = useMemo<SmokePlan[]>(
        () =>
            smokeColumns(days, index, { meta, control, reduced }).map((c) => {
                const [x, z] = aim([c.lon, c.lat]);
                return { x, z, age: c.age, at: c.at };
            }),
        [days, index, meta, control, reduced, aim],
    );
    // The places glowing after dark: this step's fires and the burnt places of the steps before (their smoke columns;
    // with reduced motion there are no columns, but the places still glow, steadily).
    const glows = useMemo(() => {
        const cols = reduced
            ? smokeColumns(days, index, { meta, control, reduced: false }).map((c) => {
                  const [x, z] = aim([c.lon, c.lat]);
                  return { x, z, age: c.age };
              })
            : smokes;
        return glowSites(fx.fires, cols);
    }, [reduced, days, index, meta, control, aim, smokes, fx]);

    // ---------- the optional sound ----------
    // Strikes, a freed city, the columns on the move, the drones in the air (their dives, and where the nearest is from
    // the camera) and the tracer lanes firing, said to the sound bus on the step clock. Sound is separate from motion:
    // with reduced motion the strikes, drones and small arms are still heard (from the step's full plan), not drawn.
    const sound = useMemo(() => {
        const full = reduced && step ? choreograph(step, prev, { reduced: false, meta, snapshot: control[step.control], ground: startGround(days.flatMap((d) => d.steps), index, control) }) : actions;
        const flights = full.flatMap((a) => (a.type === 'drone' ? [{ at: a.at, dur: a.dur, path: makePath(a.path.map(([lon, lat]) => toWorld(lon, lat, meta))) }] : []));
        // Drawn tracers count their lanes; undrawn (reduced motion) a front counts as a typical one.
        const fights = reduced ? full.flatMap((a) => (a.type === 'tracers' ? [{ at: a.at, dur: a.dur, lanes: SOUND_LANES }] : [])) : fx.tracers.map((t) => ({ at: t.at, dur: t.dur, lanes: t.lanes.length }));
        return { cues: stepCues({ actions: full, step }), flights, fights };
    }, [actions, reduced, step, prev, meta, control, days, index, fx]);
    const heard = useRef({ index, fired: new Set<number>(), last: clock.current, moving: -1, bikes: -1, drones: -1, lanes: -1, ear: { near: -1, pan: 0 }, earAt: 0 });
    useFrame(({ camera }) => {
        const h = heard.current;
        if (h.index !== index) {
            h.index = index;
            h.fired = new Set();
            h.last = clock.current;
            h.earAt = -Infinity;
        }
        const now = clock.current;
        if (soundBus.on) {
            for (const e of cueSounds(sound.cues, h.last, now, h.fired)) soundBus.emit(e);
            const moving = reduced ? 0 : movingCount(columns, now);
            if (moving !== h.moving) {
                h.moving = moving;
                soundBus.emit({ type: 'moving', count: moving });
            }
            const bikes = reduced ? 0 : bikesMoving(columns, now);
            if (bikes !== h.bikes) {
                h.bikes = bikes;
                soundBus.emit({ type: 'bikes', count: bikes });
            }
            const flying = airborne(sound.flights, now);
            if (flying !== h.drones) {
                h.drones = flying;
                soundBus.emit({ type: 'drones', count: flying });
            }
            for (let n = divesBetween(sound.flights, h.last, now); n > 0; n--) soundBus.emit({ type: 'dive' });
            const lanes = firingLanes(sound.fights, now);
            if (lanes !== h.lanes) {
                h.lanes = lanes;
                soundBus.emit({ type: 'firefight', count: lanes });
            }
            // Where the nearest drone is heard, a few times a second while any fly.
            if (flying > 0 && now - h.earAt > EAR_MS) {
                h.earAt = now;
                const pts: [number, number, number][] = [];
                for (const d of sound.flights) {
                    const k = (now - d.at) / Math.max(d.dur, 1);
                    if (k <= 0 || k >= 1) continue;
                    const a = along(d.path, k * d.path.length);
                    pts.push([a.x, groundHeight(ground, a.x, a.z) + droneLift(k), a.z]);
                }
                const e = camera.matrixWorld.elements;
                const ear = droneEar(pts, [camera.position.x, camera.position.y, camera.position.z], [e[0], e[1], e[2]]);
                if (Math.abs(ear.near - h.ear.near) > 0.02 || Math.abs(ear.pan - h.ear.pan) > 0.05) {
                    h.ear = ear;
                    soundBus.emit({ type: 'droneEar', ...ear });
                }
            }
        } else {
            h.moving = -1;
            h.bikes = -1;
            h.drones = -1;
            h.lanes = -1;
            h.ear = { near: -1, pan: 0 };
        }
        h.last = now;
    });

    useEffect(() => {
        document.body.dataset.director = JSON.stringify({
            step: step?.id ?? 'memorial',
            columns: columns.length,
            units: columns.reduce((n, c) => n + c.models.length, 0),
            drones: drones.length,
            jets: jets.length,
            positions: slots.length,
            tracers: reduced ? 0 : fx.tracers.reduce((n, t) => n + t.lanes.length, 0),
            fires: reduced ? 0 : fx.fires.length,
            smokes: reduced ? 0 : smokes.length,
            impacts: reduced ? 0 : fx.impacts.length,
        });
    }, [step, columns, drones, jets, slots, fx, smokes, reduced]);

    // ---------- celebrations, and the finale on the memorial ----------
    const flatSteps = useMemo(() => days.flatMap((d) => d.steps), [days]);
    const finaleWash = useFinaleWash(!step && !!finale?.playing, finale?.clock ?? STEP_CLOCK, flatSteps[0]?.control ?? null, flatSteps[flatSteps.length - 1]?.control ?? null, painter);
    const partySwitch = useCallback((c: Celebration) => switchAt(actions, [c.lon, c.lat]), [actions]);
    const partyClock = useMemo<PartyClock>(() => (step || !finale ? { now: () => clock.current } : finale.clock), [step, finale]);

    return (
        <>
            {finaleWash ? <Wash painter={painter} from={finaleWash.from} to={finaleWash.to} progress={finaleWash.progress} /> : <Wash painter={painter} from={wash.from} to={wash.to} progress={progress} glow={glow} />}
            <Celebrations
                list={celebrations}
                index={index}
                memorial={!step}
                switchAt={partySwitch}
                tour={finale?.tour}
                sites={sites}
                slots={slots}
                leftovers={leftovers}
                ground={ground}
                clock={partyClock}
                still={reduced || (!!step && paused && freezeAt == null)}
                low={low}
                focus={focus}
            />
            <FireGlow sites={glows} ground={ground} low={low} reduced={reduced} clock={clock} />
            {!reduced && (
                <>
                    <Tracers plans={fx.tracers} clock={clock} />
                    <Fire plans={fx.fires} ground={ground} low={low} clock={clock} />
                    <Smoke plans={smokes} ground={ground} low={low} clock={clock} />
                    <Impact plans={fx.impacts} ground={ground} low={low} clock={clock} />
                </>
            )}
            {models && (
                <Suspense fallback={null}>
                    <Miniatures slots={slots} leftovers={leftovers} columns={columns} drones={drones} jets={jets} ground={ground} lod={lod} tier={tier} clock={clock} focus={focus} reduced={reduced} landmarks={landmarks} cities={cities} index={index} actions={actions} />
                </Suspense>
            )}
        </>
    );
}
