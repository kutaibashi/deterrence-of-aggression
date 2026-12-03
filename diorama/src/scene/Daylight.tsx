// The table's lights, following the plate's clock (daylight.ts): two pendant lamps over the table (the west one is
// the key and casts the hard shadows, the east one adds a second pool), daylight through the west window slit, the
// sky fill and the cool rim from behind. Each step eases from the light on show to its hour's light over LIGHT_MS
// (reduced motion and paused stepping jump); ?t= (freezeAt) drives the ease like the camera's flight.

import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Color, DirectionalLight, HemisphereLight, Object3D, SpotLight } from 'three';
import { LIGHT_MS, lightAt, stepLight, type Light } from './daylight';
import { sky } from './sky';
import type { Tier } from './tier';

/** Where the pendants hang (scene units; blender/build_room.py PENDANTS at scale 80, shade bottoms at y 165). */
export const PENDANT_WEST: [number, number, number] = [-54, 163, -5.4];
export const PENDANT_EAST: [number, number, number] = [56, 163, -5.4];

const KEY = 3.0;
const POOL = 1.3;
const SUN = 4.6;
const RIM = 0.55;
const ENV = 0.12;

export interface DaylightProps {
    /** The centre of Syria on the table (the key lamp's aim). */
    focus: [number, number, number];
    tier: Tier;
    /** This step's hour (daylight.ts hourOf, MEMORIAL_HOUR on the memorial). */
    hour: number;
    stepKey: number;
    reduced: boolean;
    paused: boolean;
    freezeAt: number | null;
    /** Scene environment intensity is scaled with the fill (the brass and resin reflections). */
    onEnv?: (intensity: number) => void;
}

const _c = new Color();

export function Daylight({ focus, tier, hour, stepKey, reduced, paused, freezeAt, onEnv }: DaylightProps) {
    const key = useRef<SpotLight>(null);
    const pool = useRef<SpotLight>(null);
    const sun = useRef<DirectionalLight>(null);
    const rim = useRef<DirectionalLight>(null);
    const hemi = useRef<HemisphereLight>(null);
    const keyTarget = useMemo(() => new Object3D(), []);
    const poolTarget = useMemo(() => new Object3D(), []);
    const sunTarget = useMemo(() => new Object3D(), []);

    useEffect(() => {
        keyTarget.position.set(focus[0] - 6, focus[1], focus[2] + 2);
        poolTarget.position.set(focus[0] + 26, focus[1], focus[2] - 6);
        sunTarget.position.set(focus[0], focus[1], focus[2]);
        for (const t of [keyTarget, poolTarget, sunTarget]) t.updateMatrixWorld();
        if (key.current) key.current.target = keyTarget;
        if (pool.current) pool.current.target = poolTarget;
        if (sun.current) sun.current.target = sunTarget;
    }, [focus, keyTarget, poolTarget, sunTarget]);

    // The ease: from the light on show when the step changed to this step's hour.
    const target = useMemo(() => lightAt(hour), [hour]);
    const shown = useRef<Light>(target);
    const ease = useRef({ from: target, to: target, start: performance.now() });
    useLayoutEffect(() => {
        ease.current = { from: shown.current, to: target, start: performance.now() };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stepKey, target]);

    const shadowSize = tier === 'high' ? 4096 : 2048;
    useFrame(() => {
        const e = ease.current;
        const elapsed = paused ? LIGHT_MS : freezeAt != null ? freezeAt : performance.now() - e.start;
        const l = stepLight(e.from, e.to, elapsed, reduced);
        shown.current = l;
        if (key.current) key.current.intensity = KEY * l.lamps;
        if (pool.current) pool.current.intensity = POOL * l.lamps;
        if (sun.current) {
            sun.current.color.setRGB(...l.sun.color);
            sun.current.intensity = SUN * l.sun.intensity;
            sun.current.visible = l.sun.intensity > 0.001;
        }
        if (rim.current) rim.current.intensity = RIM * l.rim;
        if (hemi.current) {
            hemi.current.intensity = l.ambient;
            hemi.current.color.copy(_c.setRGB(...l.sky));
        }
        onEnv?.(ENV * (0.5 + l.ambient * 2.5));
        sky.night = l.night;
        sky.room = l.room;
        sky.hour = hour;
    });

    return (
        <>
            <hemisphereLight ref={hemi} args={['#4a5260', '#140d08', 0.12]} />
            {/* The key: the west pendant, warm, hard shadows. */}
            <spotLight
                ref={key}
                position={PENDANT_WEST}
                color="#ffd6a3"
                intensity={KEY}
                decay={0}
                distance={0}
                angle={0.27}
                penumbra={0.75}
                castShadow
                shadow-mapSize-width={shadowSize}
                shadow-mapSize-height={shadowSize}
                shadow-bias={-0.0002}
                shadow-normalBias={0.04}
                shadow-camera-near={100}
                shadow-camera-far={260}
                shadow-radius={tier === 'high' ? 2 : 1}
            />
            <primitive object={keyTarget} />
            {/* The east pendant's pool, no shadow. */}
            <spotLight ref={pool} position={PENDANT_EAST} color="#ffd2a0" intensity={POOL} decay={0} distance={0} angle={0.24} penumbra={0.85} />
            <primitive object={poolTarget} />
            {/* Daylight through the window slit in the west wall. */}
            <directionalLight ref={sun} position={[focus[0] - 260, 150, focus[2] + 40]} intensity={SUN} />
            <primitive object={sunTarget} />
            {/* Cool rim from behind the table. */}
            <directionalLight ref={rim} position={[focus[0] + 30, 40, focus[2] - 120]} color="#8fb0d8" intensity={RIM} />
        </>
    );
}
