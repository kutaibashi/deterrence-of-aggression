// The whole first scene: room, table, relief model, pins, camera framed per aspect, effects by tier.

import { Bloom, DepthOfField, EffectComposer, N8AO, Noise, ToneMapping, Vignette } from '@react-three/postprocessing';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ToneMappingMode } from 'postprocessing';
import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import { AgXToneMapping, PerspectiveCamera, Vector3 } from 'three';
import type { Loaded } from '../data/load';
import { heightAt, toWorld, WORLD_WIDTH } from '../geo/world';
import { Room, type Tier } from './Room';
import { BLOCK_BASE, boardDepth, CityPins, Terrain, useTerrainAssets } from './Terrain';

/** Centre of Syria on the table, where the lamp points and the camera looks. */
const FOCUS_LONLAT: [number, number] = [38.6, 34.9];

function CameraRig({ focus }: { focus: Vector3 }) {
    const camera = useThree((s) => s.camera) as PerspectiveCamera;
    const size = useThree((s) => s.size);
    useLayoutEffect(() => {
        const aspect = size.width / size.height;
        if (aspect >= 1) {
            // Desktop: from the south, a little east, looking down at about 52 degrees; the whole block and the
            // table's front rail in frame, Syria the largest thing in it.
            camera.fov = 30;
            const d = 300 / Math.min(aspect, 1.9);
            camera.position.set(focus.x + 10, focus.y + d * 0.79, focus.z + d * 0.62);
        } else {
            // Phone: from the south-west so the country's long SW-NE axis runs up the screen, steeper and wider.
            camera.fov = 40;
            const d = 225;
            const aim = focus.clone().add(new Vector3(-7, 0, 2));
            camera.position.set(aim.x - d * 0.34, aim.y + d * 0.84, aim.z + d * 0.42);
            camera.lookAt(aim);
            camera.near = 1;
            camera.far = 900;
            camera.updateProjectionMatrix();
            return;
        }
        camera.near = 1;
        camera.far = 900;
        camera.lookAt(focus);
        camera.updateProjectionMatrix();
    }, [camera, size, focus]);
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

function Scene({ data, tier }: { data: Loaded; tier: Tier }) {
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
    return (
        <>
            <CameraRig focus={focus} />
            <Room board={board} tier={tier} focus={focusArr} reducedMotion={reducedMotion} />
            <Terrain field={assets.field} meta={meta} baseTexture={assets.baseTexture} regionTexture={assets.regionTexture} normalTexture={assets.normalTexture} tier={tier} />
            <CityPins basemap={basemap} field={assets.field} meta={meta} tier={tier} />
            {tier === 'high' && <Effects focus={focus} />}
            <ReadyFlag />
        </>
    );
}

export function TableScene({ data, tier = 'high' }: { data: Loaded; tier?: Tier }) {
    return (
        <Canvas
            shadows="percentage"
            dpr={[1, tier === 'high' ? 2 : 1.5]}
            gl={{ antialias: tier === 'low', toneMapping: AgXToneMapping, toneMappingExposure: 1 }}
            camera={{ position: [0, 80, 80], fov: 30 }}
            style={{ position: 'fixed', inset: 0 }}
        >
            <Suspense fallback={null}>
                <Scene data={data} tier={tier} />
            </Suspense>
        </Canvas>
    );
}
