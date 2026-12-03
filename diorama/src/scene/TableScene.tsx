// The whole first scene: room, table, relief model, pins, camera framed per aspect, effects by tier.

import { Bloom, DepthOfField, EffectComposer, N8AO, Noise, ToneMapping, Vignette } from '@react-three/postprocessing';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ToneMappingMode } from 'postprocessing';
import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import { AgXToneMapping, PerspectiveCamera, Vector3 } from 'three';
import type { Loaded } from '../data/load';
import { heightAt, toWorld, WORLD_WIDTH } from '../geo/world';
import type { Basemap, TerrainMeta } from '../data/types';
import { fitView, type Vec3 } from './framing';
import { Room, tableRailCorners, type BoardSize, type Tier } from './Room';
import { BLOCK_BASE, boardDepth, CityPins, Terrain, useTerrainAssets } from './Terrain';
import { StepWash, useWashPainter } from './Wash';

/** Centre of Syria on the table, where the lamp points and the camera looks. */
const FOCUS_LONLAT: [number, number] = [38.6, 34.9];

function CameraRig({ board, meta, basemap }: { board: BoardSize; meta: TerrainMeta; basemap: Basemap }) {
    // Syria's own outline (every 4th vertex) frames the phone view, so the coast is never cropped.
    const syria = useMemo(
        () =>
            basemap.outline
                .flat(2)
                .filter((_, i) => i % 4 === 0)
                .map(([lon, lat]) => {
                    const [x, z] = toWorld(lon, lat, meta);
                    return [x, 0.5, z] as Vec3;
                }),
        [basemap, meta],
    );
    const camera = useThree((s) => s.camera) as PerspectiveCamera;
    const size = useThree((s) => s.size);
    useLayoutEffect(() => {
        const aspect = size.width / size.height;
        let points: Vec3[];
        let dir: Vec3;
        if (aspect >= 1) {
            // Desktop: from the south, a little east, looking down at about 46 degrees; the whole table, brass rail
            // included, in frame.
            camera.fov = 30;
            points = tableRailCorners(board);
            dir = [0.1, 0.72, 0.69];
        } else {
            // Phone: from the south-west so the country's long SW-NE axis runs up the screen; Syria and its coast
            // in frame, the table edges may fall outside.
            camera.fov = 40;
            points = syria;
            dir = [-0.36, 0.84, 0.4];
        }
        const lo = points.reduce((a, p) => a.map((v, i) => Math.min(v, p[i])) as Vec3);
        const hi = points.reduce((a, p) => a.map((v, i) => Math.max(v, p[i])) as Vec3);
        const target: Vec3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
        const { target: aim, distance: d } = fitView(points, target, dir, camera.fov, aspect, aspect >= 1 ? 0.96 : 0.9);
        target[0] = aim[0];
        target[2] = aim[2];
        const len = Math.hypot(...dir);
        camera.position.set(target[0] + (dir[0] / len) * d, target[1] + (dir[1] / len) * d, target[2] + (dir[2] / len) * d);
        camera.near = 1;
        camera.far = 900;
        camera.lookAt(...target);
        camera.updateProjectionMatrix();
    }, [camera, size, board, meta, syria]);
    return null;
}

/** Marks body[data-scene-ready] after a few drawn frames (for scripts/shot.mjs) and records the GL renderer. */
function ReadyFlag() {
    const frames = useRef(0);
    const gl = useThree((s) => s.gl);
    useFrame(() => {
        if (++frames.current !== 8) return;
        const ctx = gl.getContext();
        const ext = ctx.getExtension('WEBGL_debug_renderer_info');
        document.body.dataset.renderer = String(ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER));
        document.body.dataset.sceneReady = '1';
    });
    return null;
}

function Effects({ focus }: { focus: Vector3 }) {
    return (
        <EffectComposer multisampling={4}>
            <N8AO aoRadius={2.2} distanceFalloff={1.2} intensity={2.2} quality="medium" halfRes />
            <DepthOfField target={focus} worldFocusRange={70} bokehScale={3.5} />
            <Bloom intensity={0.35} luminanceThreshold={0.85} luminanceSmoothing={0.2} mipmapBlur />
            <ToneMapping mode={ToneMappingMode.AGX} />
            <Vignette offset={0.28} darkness={0.75} />
            <Noise opacity={0.05} premultiply />
        </EffectComposer>
    );
}

function Scene({ data, tier, control, next }: { data: Loaded; tier: Tier; control: string | null; next: string | null }) {
    const { basemap } = data;
    const { meta } = data.terrain;
    const assets = useTerrainAssets(basemap, data.terrain.field, meta, tier);
    const focus = useMemo(() => {
        const [x, z] = toWorld(...FOCUS_LONLAT, meta);
        return new Vector3(x, heightAt(x, z, assets.field, meta) * 0.5, z);
    }, [meta, assets.field]);
    const focusArr = useMemo<[number, number, number]>(() => [focus.x, 0, focus.z], [focus]);
    const board = useMemo(() => ({ width: WORLD_WIDTH, depth: boardDepth(meta), base: BLOCK_BASE }), [meta]);
    const reducedMotion = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
    const painter = useWashPainter(data.control, meta, tier === 'high' ? 2048 : 1024);
    return (
        <>
            <CameraRig board={board} meta={meta} basemap={basemap} />
            <Room board={board} tier={tier} focus={focusArr} reducedMotion={reducedMotion} />
            <Terrain field={assets.field} meta={meta} baseTexture={assets.baseTexture} regionTexture={assets.regionTexture} normalTexture={assets.normalTexture} tier={tier}>
                <StepWash painter={painter} control={control} next={next} reducedMotion={reducedMotion} />
            </Terrain>
            <CityPins basemap={basemap} field={assets.field} meta={meta} tier={tier} />
            {tier === 'high' && <Effects focus={focus} />}
            <ReadyFlag />
        </>
    );
}

/** `control` is the current step's key into control.json; the terrain wash follows it. `next` (the upcoming step's
 * key) is painted ahead when idle. */
export function TableScene({ data, tier = 'high', control = null, next = null }: { data: Loaded; tier?: Tier; control?: string | null; next?: string | null }) {
    return (
        <Canvas
            shadows="percentage"
            dpr={[1, tier === 'high' ? 2 : 1.5]}
            gl={{ antialias: tier === 'low', toneMapping: AgXToneMapping, toneMappingExposure: 1 }}
            camera={{ position: [0, 80, 80], fov: 30 }}
            style={{ position: 'fixed', inset: 0 }}
        >
            <Suspense fallback={null}>
                <Scene data={data} tier={tier} control={control} next={next} />
            </Suspense>
        </Canvas>
    );
}
