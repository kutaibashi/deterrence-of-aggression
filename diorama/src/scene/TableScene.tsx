// The whole first scene: room, table, relief model, pins, the camera rig, effects and post by tier.

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ACESFilmicToneMapping, Vector3 } from 'three';
import type { Loaded } from '../data/loadScene';
import { heightAt, toWorld, WORLD_WIDTH } from '../geo/world';
import { positionOf } from '../playback/playback';
import { choreograph } from '../story/choreograph';
import { snapshotHolder } from '../story/positions';
import { hourOf, MEMORIAL_HOUR } from './daylight';
import { openingPlays, ROOM_WAIT_MS, STILL_FADE_MS } from './rigPlan';
import { CameraRig, ORBIT_LIMITS, type CameraAction, type CloseUp } from './CameraRig';
import { Director } from './Director';
import type { ModelName } from './fleet';
import { groundHeight } from './ground';
import { landmarkBaseY, landmarkSites, LANDMARKS } from './landmarks';
import type { LandmarkStand } from './Landmarks';
import { Room, type Tier } from './Room';
import { TabLayer, TabPlacer } from './TabLayer';
import { PlacePicker } from './PlacePicker';
import { placeIndex } from '../ui/places';
import { BLOCK_BASE, boardDepth, CityPins, Terrain, terrainSegments, useTerrainAssets } from './Terrain';
import { FrontHistory } from './FrontHistory';
import { useTierDowngrade } from './tier';
import { useWashPainter } from './Wash';
import { celebrations as findCelebrations, finaleTour } from './celebrate';
import { finaleClock, useFinaleCamera, type FinaleState } from './Celebrations';
import { scenePort } from '../ui/scenePort';

/** The high tier's post effects (postprocessing and N8AO, about a quarter of the scene code) are their own chunk:
 * the low tier never downloads them, and the high tier draws its first frames while they arrive. */
const PostFx = lazy(() => import('./PostFx').then((m) => ({ default: m.PostFx })));

/** Every miniature, fetched once the table has drawn (the step on show asks for its own first). */
const ALL_MODELS: ModelName[] = ['base', 'airbase', 't72', 'artillery', 'motorcycle', 'technical', 'bmp1', 'rocket-pickup', 't55', 'armoured-car', 'shaheen', 'jet', 'walker', 'guard'];

/** Centre of Syria on the table, where the lamp points. */
const FOCUS_LONLAT: [number, number] = [38.6, 34.9];

/** Marks body[data-scene-ready] after a few drawn frames (for scripts/shot.mjs) and records the GL renderer. */
function ReadyFlag({ tier, onReady }: { tier: Tier; onReady?: () => void }) {
    const frames = useRef(0);
    const gl = useThree((s) => s.gl);
    useEffect(() => {
        document.body.dataset.tier = tier;
    }, [tier]);
    useFrame(() => {
        if (++frames.current !== 8) return;
        const ctx = gl.getContext();
        const ext = ctx.getExtension('WEBGL_debug_renderer_info');
        document.body.dataset.renderer = String(ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER));
        document.body.dataset.sceneReady = '1';
        onReady?.();
    });
    return null;
}

/**
 * Measures the frame rate in half-second windows (after the first 4 s, which hold shader compiles) and reports once
 * when it has stayed under 40 fps for 3 s (spec 5.7: drop to the low tier on a frame-rate drop).
 */
function FpsWatch({ onLow }: { onLow: () => void }) {
    const { low, watch } = useTierDowngrade();
    const win = useRef({ frames: 0, ms: 0, alive: 0 });
    useFrame((_, delta) => {
        const w = win.current;
        const ms = delta * 1000;
        w.alive += ms;
        if (w.alive < 4000) return;
        // A stall (hidden tab, a compile) is not a frame rate: drop the window and the slow spell so far.
        if (ms > 250 || document.hidden) {
            w.frames = 0;
            w.ms = 0;
            watch.reset();
            return;
        }
        w.frames++;
        w.ms += ms;
        if (w.ms >= 500) {
            watch.sample((w.frames * 1000) / w.ms, w.ms);
            w.frames = 0;
            w.ms = 0;
        }
    });
    useEffect(() => {
        if (low) onLow();
    }, [low, onLow]);
    return null;
}

/** What the table plays: the flat step index, whether the clock runs, and the test-only frozen time and motion. */
export interface Playback {
    index: number;
    paused?: boolean;
    /** Test-only (?t=<ms>): hold the step clock at this time. */
    freezeAt?: number | null;
    /** Override prefers-reduced-motion (test-only ?motion=reduce). */
    reduced?: boolean;
    /** Control keys of jump targets (e.g. the timeline's day starts) to paint ahead. */
    warm?: (string | null)[];
    /** The page's handle on the wash painter: the scene fills `prewarm`, the page awaits it before a jump. */
    warmer?: Warmer;
    /** Test-only (?opening=hold): the opening shot stays on its first pose (the loading pictures are shot so). */
    openingHold?: boolean;
    /** A close framing over the step's: a camera stop on a big moment, or a place found by the search. */
    closeUp?: CloseUp | null;
    /** On the memorial: the finale's phase (story/finale.ts) and when it started. */
    finale?: FinaleState | null;
}

/** Filled by the scene once its wash painter exists; prewarm resolves when the key's wash is painted. */
export interface Warmer {
    prewarm: ((key: string) => Promise<void>) | null;
}

function Scene({ data, tier, assetTier, playback, onReady, onShown, onOpened }: SceneProps) {
    const { basemap } = data;
    const { meta } = data.terrain;
    // Texture sizes and the terrain mesh follow the probed tier only, so a frame-rate drop does not rebuild them.
    const assets = useTerrainAssets(basemap, data.terrain.field, meta, assetTier);
    const lamp = useMemo<[number, number, number]>(() => {
        const [x, z] = toWorld(...FOCUS_LONLAT, meta);
        return [x, 0, z];
    }, [meta]);
    // Where the camera looks, written by the rig every frame (depth of field, pin size).
    const focus = useMemo(() => {
        const [x, z] = toWorld(...FOCUS_LONLAT, meta);
        return new Vector3(x, heightAt(x, z, assets.field, meta) * 0.5, z);
    }, [meta, assets.field]);
    const places = useMemo(() => placeIndex(data.days), [data.days]);
    const ground = useMemo(() => ({ field: assets.field, meta, segments: terrainSegments(assetTier) }), [assets.field, meta, assetTier]);
    // The landmarks standing in place of pins (landmarks.ts), each on the highest ground under it; one whose place the
    // liberating forces held in the first step's snapshot, and the data never has captured, is lit from the start.
    const landmarks = useMemo<LandmarkStand[]>(() => {
        const first = snapshotHolder(data.control[data.days[0]?.steps[0]?.control ?? '']);
        const held = (lon: number, lat: number) => first(lon, lat) === 'liberated';
        return landmarkSites(data.days, basemap.cities, meta, held).map((site) => ({ site, y: landmarkBaseY(site, (x, z) => groundHeight(ground, x, z)) }));
    }, [data.days, data.control, basemap, meta, ground]);
    const cityNames = useMemo(() => new Set(basemap.cities.map((c) => c.nameAr.trim())), [basemap]);
    // The cities that celebrate when freed, and the finale's tour of the lit landmarks (its captions are the page's).
    const parties = useMemo(() => findCelebrations(data.days, basemap.cities, LANDMARKS.map((l) => l.place)), [data.days, basemap]);
    const tour = useMemo(() => finaleTour(landmarks.map((l) => l.site), data.days), [landmarks, data.days]);
    useEffect(() => {
        scenePort.tour = tour;
        return () => {
            scenePort.tour = null;
        };
    }, [tour]);
    const freeze = playback.freezeAt ?? null;
    const finaleState = playback.finale ?? null;
    const finale = useMemo(() => ({ clock: finaleClock(finaleState, freeze), tour, playing: finaleState?.phase === 'playing' }), [finaleState, freeze, tour]);
    const finaleCloseUp = useFinaleCamera(finaleState, tour, freeze);
    const board = useMemo(() => ({ width: WORLD_WIDTH, depth: boardDepth(meta), base: BLOCK_BASE }), [meta]);
    const prefersReduced = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
    const reducedMotion = playback.reduced ?? prefersReduced;
    const { index } = playback;
    const where = useMemo(() => {
        const p = positionOf(index, data.days);
        const d = data.days.find((x) => x.day === p.day);
        const here = d?.steps[p.step - 1] ?? null;
        const flat = data.days.flatMap((x) => x.steps);
        const next = flat[index + 1]?.control ?? null;
        const before = index > 0 ? (flat[index - 1]?.control ?? null) : null;
        return { ...(p.memorial ? { step: null, prev: here } : { step: here, prev: index > 0 ? flat[index - 1] : null }), day: p.day, next, before };
    }, [index, data.days]);
    // Prewarm the next and previous steps' washes and any jump targets, so a change only swaps textures.
    const warm = useMemo(() => [where.next, where.before, ...(playback.warm ?? [])], [where, playback.warm]);
    const cameraAction = useMemo<CameraAction | null>(() => {
        if (!where.step) return null;
        const cam = choreograph(where.step, where.prev, { reduced: reducedMotion, meta }).find((a) => a.type === 'camera');
        return cam && cam.type === 'camera' ? { target: cam.target, distance: cam.distance, dur: cam.dur } : null;
    }, [where, reducedMotion, meta]);
    // The light follows the plate's hour (spec 6.1 item 3); the memorial is the morning of 8 December.
    const hour = where.step ? hourOf(where.step.time) : MEMORIAL_HOUR;
    const painter = useWashPainter(data.control, meta, assetTier === 'high' ? 2048 : 1024);
    const { warmer } = playback;
    // The miniatures wait for the first frame (see Director's `models`).
    const [drawn, setDrawn] = useState(false);
    const ready = useCallback(() => {
        setDrawn(true);
        onReady?.();
    }, [onReady]);
    useEffect(() => {
        if (!drawn) return;
        import('./models').then((m) => m.preloadModels(ALL_MODELS, tier === 'high' ? 0 : 1), () => undefined);
        import('./Landmarks').then((m) => m.preloadLandmarks(LANDMARKS.map((l) => l.model)), () => undefined);
    }, [drawn]);
    // The opening shot (CameraRig), decided once: it stands at its pose until the table is drawn and the room is in
    // (or ROOM_WAIT_MS after the first frame at most), when the page fades its loading picture out; once that fade is
    // done it glides down. The step's clock waits for it (the Director is held), and so does the page's playback.
    const [opens] = useState(() => openingPlays({ reduced: reducedMotion, freezeAt: playback.freezeAt ?? null }));
    const [roomIn, setRoomIn] = useState(false);
    const onRoomReady = useCallback(() => setRoomIn(true), []);
    const [waited, setWaited] = useState(false);
    useEffect(() => {
        if (!drawn || !opens) return;
        const id = window.setTimeout(() => setWaited(true), ROOM_WAIT_MS);
        return () => window.clearTimeout(id);
    }, [drawn, opens]);
    const shown = drawn && (!opens || roomIn || waited);
    const [go, setGo] = useState(false);
    const shownRef = useRef(onShown);
    shownRef.current = onShown;
    useEffect(() => {
        if (!shown) return;
        shownRef.current?.();
        if (!opens || playback.openingHold) return;
        const id = window.setTimeout(() => setGo(true), STILL_FADE_MS);
        return () => window.clearTimeout(id);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shown]);
    const [opened, setOpened] = useState(!opens);
    const openedRef = useRef(onOpened);
    openedRef.current = onOpened;
    const landed = useCallback(() => {
        setOpened(true);
        openedRef.current?.();
    }, []);
    useEffect(() => {
        if (!warmer) return;
        warmer.prewarm = (key) => painter.prewarm(key);
        return () => {
            warmer.prewarm = null;
        };
    }, [warmer, painter]);
    return (
        <>
            <CameraRig
                action={cameraAction}
                stepKey={index}
                orbitLimits={ORBIT_LIMITS}
                meta={meta}
                basemap={basemap}
                field={assets.field}
                reduced={reducedMotion}
                focus={focus}
                freezeAt={playback.freezeAt ?? null}
                opening={!opens ? 'off' : go ? 'go' : 'hold'}
                onOpened={landed}
                closeUp={finaleCloseUp ?? playback.closeUp ?? null}
            />
            <Room
                board={board}
                tier={tier}
                assetTier={assetTier}
                focus={lamp}
                reducedMotion={reducedMotion}
                hour={hour}
                stepKey={index}
                paused={!!playback.paused}
                freezeAt={playback.freezeAt ?? null}
                showRoom={drawn}
                onRoomReady={onRoomReady}
            />
            <Terrain field={assets.field} meta={meta} baseTexture={assets.baseTexture} regionTexture={assets.regionTexture} normalTexture={assets.normalTexture} tier={assetTier}>
                <Director
                    days={data.days}
                    index={index}
                    step={where.step}
                    prev={where.prev}
                    day={where.day}
                    control={data.control}
                    meta={meta}
                    field={assets.field}
                    tier={tier}
                    assetTier={assetTier}
                    painter={painter}
                    reduced={reducedMotion}
                    paused={!!playback.paused || !opened}
                    freezeAt={playback.freezeAt ?? null}
                    warm={warm}
                    models={drawn}
                    focus={focus}
                    landmarks={landmarks}
                    cities={cityNames}
                    celebrations={parties}
                    finale={where.step ? null : finale}
                />
            </Terrain>
            <FrontHistory days={data.days} index={index} control={data.control} ground={ground} />
            <CityPins basemap={basemap} field={assets.field} meta={meta} tier={tier} focus={focus} landmarks={landmarks} />
            {tier === 'high' && (
                <Suspense fallback={null}>
                    <PostFx focus={focus} />
                </Suspense>
            )}
            <TabPlacer reduced={reducedMotion} />
            <PlacePicker entries={places} meta={meta} field={assets.field} />
            <ReadyFlag tier={tier} onReady={ready} />
        </>
    );
}

interface SceneProps {
    data: Loaded;
    tier: Tier;
    assetTier: Tier;
    playback: Playback;
    onReady?: () => void;
    onShown?: () => void;
    onOpened?: () => void;
}

/**
 * `playback.index` is the flat step index (positionOf); the Director plays that step's actions from t = 0.
 * `tier` is the live tier (post, particles, model detail); `assetTier` the probed one, which fixes the terrain mesh and
 * texture sizes and the wash size (defaults to `tier`).
 * `onLowFps` (when given) is called once if the frame rate stays under 40 fps for 3 s; the caller drops to `low`.
 * `onReady` is called once the scene has drawn its first frames.
 * `onShown` is called once the table is ready to be seen (drawn, and on a first load with the opening shot the room
 * in too): the page fades its loading picture out then.
 * `onOpened` is called once the opening shot has landed on the step's framing (with the first frames when there is
 * none): playback starts its clock then.
 */
export function TableScene({
    data,
    tier = 'high',
    assetTier = tier,
    playback,
    onLowFps,
    onReady,
    onShown,
    onOpened,
}: {
    data: Loaded;
    tier?: Tier;
    assetTier?: Tier;
    playback: Playback;
    onLowFps?: () => void;
    onReady?: () => void;
    onShown?: () => void;
    onOpened?: () => void;
}) {
    return (
        <>
        <Canvas
            shadows="percentage"
            dpr={[1, tier === 'high' ? 2 : 1.5]}
            gl={{ antialias: tier === 'low', toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1 }}
            camera={{ position: [0, 80, 80], fov: 30 }}
            style={{ position: 'fixed', inset: 0 }}
        >
            <Suspense fallback={null}>
                <Scene data={data} tier={tier} assetTier={assetTier} playback={playback} onReady={onReady} onShown={onShown} onOpened={onOpened} />
            </Suspense>
            {tier === 'high' && onLowFps && <FpsWatch onLow={onLowFps} />}
        </Canvas>
        {/* The name tabs' overlay, over the canvas (same box) and under the interface. */}
        <TabLayer />
        </>
    );
}
