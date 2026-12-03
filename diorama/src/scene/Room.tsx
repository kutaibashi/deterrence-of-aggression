// The war room (spec 5.1): a dark wood table with a brass rail, a dark room falling out of focus around it, one warm
// key lamp from above-left with hard shadows, a cool rim from behind, and dust drifting in the lamp beam.

import { useTexture } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
    AdditiveBlending,
    BufferAttribute,
    BufferGeometry,
    Color,
    Object3D,
    PMREMGenerator,
    RepeatWrapping,
    ShaderMaterial,
    SpotLight,
    SRGBColorSpace,
    type Texture,
    type WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PALETTE } from './palette';

export type { Tier } from './tier';
import type { Tier } from './tier';

/** Size of the relief block the table holds, in world units. */
export interface BoardSize {
    width: number;
    depth: number;
    /** y of the block's underside (the plinth top). */
    base: number;
}

const PLINTH = 0.5;
const MARGIN_X = 14;
const MARGIN_Z = 9;
const TABLE_THICK = 3.2;
const RAIL_R = 0.42;

/** Poly Haven black_walnut_veneer_02 (CC0), 1k. */
/** The outer corners of the table's brass rail (top of the rail), for camera framing. */
export function tableRailCorners(board: BoardSize): [number, number, number][] {
    const hx = board.width / 2 + MARGIN_X;
    const hz = board.depth / 2 + MARGIN_Z;
    const y = board.base - PLINTH + RAIL_R * 1.6;
    return [
        [-hx, y, -hz],
        [hx, y, -hz],
        [hx, y, hz],
        [-hx, y, hz],
    ];
}

// Shadows are baked: the scene is static, so the shadow map renders only when something asks for it.
let shadowRenderer: WebGLRenderer | null = null;
let shadowFrames = 0;

/** Ask for the shadow map to be re-rendered (call when a shadow caster moves, appears or disappears). */
export function invalidateShadows(frames = 2) {
    shadowFrames = Math.max(shadowFrames, frames);
    if (shadowRenderer) shadowRenderer.shadowMap.needsUpdate = true;
}

/** Turns off per-frame shadow rendering and re-renders the shadow map on mount, resize and tier change. */
function ShadowBaker({ tier }: { tier: Tier }) {
    const gl = useThree((s) => s.gl);
    const size = useThree((s) => s.size);
    useEffect(() => {
        gl.shadowMap.autoUpdate = false;
        shadowRenderer = gl;
        return () => {
            if (shadowRenderer === gl) shadowRenderer = null;
        };
    }, [gl]);
    useEffect(() => invalidateShadows(3), [size.width, size.height, tier]);
    useFrame(() => {
        if (shadowFrames > 0) {
            gl.shadowMap.needsUpdate = true;
            shadowFrames--;
        }
    });
    return null;
}

/** The 1k JPGs re-encoded as WebP (colour and roughness q82, normal q90): 1.6 MB down to 0.23 MB. */
const woodUrl = (k: string) => `./textures/black_walnut_veneer_02_${k}_1k.webp`;

/**
 * The walnut maps with their own repeat. useTexture caches by URL, so each use gets clones: setting repeat on the
 * shared textures would let the last caller's repeat win everywhere.
 */
function useWood(repeatX: number, repeatY: number) {
    const shared = useTexture([woodUrl('diff'), woodUrl('rough'), woodUrl('nor_gl')]) as Texture[];
    const maps = useMemo(() => {
        const [map, roughnessMap, normalMap] = shared.map((t) => {
            const c = t.clone();
            c.wrapS = c.wrapT = RepeatWrapping;
            c.repeat.set(repeatX, repeatY);
            c.anisotropy = 8;
            c.needsUpdate = true;
            return c;
        });
        map.colorSpace = SRGBColorSpace;
        return { map, roughnessMap, normalMap };
    }, [shared, repeatX, repeatY]);
    useEffect(() => () => Object.values(maps).forEach((t) => t.dispose()), [maps]);
    return maps;
}

function Table({ board }: { board: BoardSize }) {
    const w = board.width + MARGIN_X * 2;
    const d = board.depth + MARGIN_Z * 2;
    const top = board.base - PLINTH;
    const wood = useWood(w / 26, d / 26);
    const edgeWood = useWood(w / 26, 0.25);
    const rails = useMemo(() => {
        const y = top + RAIL_R * 0.55;
        const hx = w / 2 - RAIL_R * 1.4;
        const hz = d / 2 - RAIL_R * 1.4;
        return {
            y,
            hx,
            hz,
            corners: [
                [-hx, -hz],
                [hx, -hz],
                [hx, hz],
                [-hx, hz],
            ] as [number, number][],
        };
    }, [top, w, d]);
    const brass = (
        <meshStandardMaterial color={PALETTE.brass} metalness={1} roughness={0.32} envMapIntensity={1.4} />
    );
    return (
        <group>
            {/* Table top, the wood darkened and oiled. */}
            <mesh position={[0, top - TABLE_THICK / 2, 0]} receiveShadow castShadow>
                <boxGeometry args={[w, TABLE_THICK, d]} />
                <meshStandardMaterial attach="material-0" {...edgeWood} color="#9c8f84" roughness={0.75} />
                <meshStandardMaterial attach="material-1" {...edgeWood} color="#9c8f84" roughness={0.75} />
                <meshStandardMaterial attach="material-2" {...wood} color="#a89a8c" roughness={0.7} />
                <meshStandardMaterial attach="material-3" {...wood} color="#a89a8c" />
                <meshStandardMaterial attach="material-4" {...edgeWood} color="#9c8f84" roughness={0.75} />
                <meshStandardMaterial attach="material-5" {...edgeWood} color="#9c8f84" roughness={0.75} />
            </mesh>
            {/* Brass rail along the table edge. */}
            <mesh position={[0, rails.y, rails.hz]} rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[RAIL_R, RAIL_R, rails.hx * 2, 24]} />
                {brass}
            </mesh>
            <mesh position={[0, rails.y, -rails.hz]} rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[RAIL_R, RAIL_R, rails.hx * 2, 24]} />
                {brass}
            </mesh>
            <mesh position={[rails.hx, rails.y, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[RAIL_R, RAIL_R, rails.hz * 2, 24]} />
                {brass}
            </mesh>
            <mesh position={[-rails.hx, rails.y, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[RAIL_R, RAIL_R, rails.hz * 2, 24]} />
                {brass}
            </mesh>
            {rails.corners.map(([x, z]) => (
                <mesh key={`${x},${z}`} position={[x, rails.y, z]} castShadow>
                    <sphereGeometry args={[RAIL_R * 1.25, 24, 16]} />
                    {brass}
                </mesh>
            ))}
            {/* The plinth the relief block stands on: dark stained wood. */}
            <mesh position={[0, board.base - PLINTH / 2, 0]} castShadow receiveShadow>
                <boxGeometry args={[board.width + 1.6, PLINTH, board.depth + 1.6]} />
                <meshStandardMaterial {...edgeWood} color="#5a4a40" roughness={0.6} />
            </mesh>
            {/* Brass plate on the plinth's front edge (UI may write on it later). */}
            <mesh position={[0, board.base - PLINTH / 2, board.depth / 2 + 0.81]}>
                <boxGeometry args={[9, PLINTH * 0.6, 0.06]} />
                {brass}
            </mesh>
        </group>
    );
}

/** The room: a dark floor and walls far from the lamp, fog taking them into the dark. */
function Walls({ board }: { board: BoardSize }) {
    const floorY = board.base - PLINTH - 75;
    return (
        <group>
            <mesh position={[0, floorY, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
                <planeGeometry args={[900, 900]} />
                <meshStandardMaterial color="#1a1512" roughness={0.9} />
            </mesh>
            <mesh position={[0, floorY + 150, -260]}>
                <planeGeometry args={[900, 300]} />
                <meshStandardMaterial color="#2a2621" roughness={1} />
            </mesh>
        </group>
    );
}

/** A dim studio environment so brass and resin have something to reflect. */
function DimEnvironment() {
    const { gl, scene } = useThree();
    useEffect(() => {
        const pmrem = new PMREMGenerator(gl);
        const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        scene.environment = env;
        scene.environmentIntensity = 0.12;
        return () => {
            scene.environment = null;
            env.dispose();
            pmrem.dispose();
        };
    }, [gl, scene]);
    return null;
}

const DUST_VERT = /* glsl */ `
uniform float uTime;
uniform float uSize;
uniform vec3 uLamp;
uniform vec3 uAim;
attribute float aSeed;
varying float vAlpha;
void main() {
    vec3 p = position;
    float t = uTime * (0.04 + aSeed * 0.05);
    p += vec3(sin(t + aSeed * 40.0) * 1.6, sin(t * 0.7 + aSeed * 13.0) * 1.2, cos(t * 0.9 + aSeed * 27.0) * 1.6);
    // Brighter on the beam's axis, gone outside the cone.
    vec3 axis = normalize(uAim - uLamp);
    vec3 rel = p - uLamp;
    float along = dot(rel, axis);
    float off = length(rel - axis * along) / max(along, 1.0);
    vAlpha = smoothstep(0.42, 0.12, off) * (0.35 + 0.65 * fract(aSeed * 91.7));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = uSize * (0.6 + aSeed) / -mv.z;
    gl_Position = projectionMatrix * mv;
}`;

const DUST_FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
void main() {
    float r = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, r) * vAlpha;
    gl_FragColor = vec4(uColor * a, a);
}`;

function Dust({ count, lamp, aim, dpr }: { count: number; lamp: [number, number, number]; aim: [number, number, number]; dpr: number }) {
    const material = useMemo(
        () =>
            new ShaderMaterial({
                vertexShader: DUST_VERT,
                fragmentShader: DUST_FRAG,
                uniforms: {
                    uTime: { value: 0 },
                    uSize: { value: 26 * dpr },
                    uLamp: { value: lamp },
                    uAim: { value: aim },
                    uColor: { value: new Color('#ffd9a0').multiplyScalar(0.55) },
                },
                transparent: true,
                depthWrite: false,
                blending: AdditiveBlending,
            }),
        [lamp, aim, dpr],
    );
    const geometry = useMemo(() => {
        const g = new BufferGeometry();
        const pos = new Float32Array(count * 3);
        const seed = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            // Spread along the beam, from just under the lamp to just above the table.
            const t = 0.15 + Math.random() * 0.8;
            const r = Math.sqrt(Math.random()) * t * 34;
            const a = Math.random() * Math.PI * 2;
            pos[i * 3] = lamp[0] + (aim[0] - lamp[0]) * t + Math.cos(a) * r;
            pos[i * 3 + 1] = lamp[1] + (aim[1] - lamp[1]) * t + (Math.random() - 0.5) * 6;
            pos[i * 3 + 2] = lamp[2] + (aim[2] - lamp[2]) * t + Math.sin(a) * r;
            seed[i] = Math.random();
        }
        g.setAttribute('position', new BufferAttribute(pos, 3));
        g.setAttribute('aSeed', new BufferAttribute(seed, 1));
        return g;
    }, [count, lamp, aim]);
    useFrame((_, dt) => {
        material.uniforms.uTime.value += dt;
    });
    return <points geometry={geometry} material={material} frustumCulled={false} />;
}

export interface RoomProps {
    board: BoardSize;
    tier: Tier;
    /** Where the lamp points (the centre of Syria on the table). */
    focus: [number, number, number];
    reducedMotion?: boolean;
}

export function Room({ board, tier, focus, reducedMotion = false }: RoomProps) {
    const spot = useRef<SpotLight>(null);
    const target = useMemo(() => new Object3D(), []);
    const lamp = useMemo<[number, number, number]>(() => [focus[0] - 84, 62, focus[2] + 30], [focus]);
    const dpr = useThree((s) => s.viewport.dpr);
    useEffect(() => {
        // Aim a little north-east of the focus so the pool sits on Syria and the plaster foreground falls off.
        target.position.set(focus[0] + 1, focus[1], focus[2] + 1);
        target.updateMatrixWorld();
        if (spot.current) spot.current.target = target;
    }, [focus, target]);
    const shadowSize = tier === 'high' ? 4096 : 2048;
    return (
        <>
            <color attach="background" args={['#070605']} />
            <fog attach="fog" args={['#070605', 150, 420]} />
            <DimEnvironment />
            <hemisphereLight args={['#4a5260', '#140d08', 0.12]} />
            {/* The key: one warm lamp, above-left, hard shadows. */}
            <spotLight
                ref={spot}
                position={lamp}
                color="#ffd6a3"
                intensity={5.5}
                decay={0}
                distance={0}
                angle={0.36}
                penumbra={0.8}
                castShadow
                shadow-mapSize-width={shadowSize}
                shadow-mapSize-height={shadowSize}
                shadow-bias={-0.00025}
                shadow-normalBias={0.04}
                shadow-camera-near={60}
                shadow-camera-far={260}
                shadow-radius={tier === 'high' ? 2 : 1}
            />
            <primitive object={target} />
            {/* Cool rim from behind the table. */}
            <directionalLight position={[focus[0] + 30, 40, focus[2] - 120]} color="#8fb0d8" intensity={0.55} />
            <Table board={board} />
            <ShadowBaker tier={tier} />
            <Walls board={board} />
            {!reducedMotion && <Dust count={tier === 'high' ? 700 : 230} lamp={lamp} aim={focus} dpr={dpr} />}
        </>
    );
}
