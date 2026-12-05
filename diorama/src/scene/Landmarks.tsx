// The landmarks on the table (landmarks.ts says which, where and when): one small painted model per place, standing
// where its brass pin stood. Before its place is liberated it stands muted (its stone greyed and darker, its windows
// dark; Saydnaya's gate shut); at the step it is liberated it warms up over a second from the step's switch cue
// (Saydnaya's gate swings open, calmly) and stays lit through the memorial. No realtime lights: the stone's colour and
// a faint emissive change, and the `light` parts are unlit lamps whose colour is their brightness (the high tier's
// bloom makes them glow). Static, so they cast into the baked shadow map (re-baked when they mount and while the
// gate moves). They publish their boxes to the name tabs' declutter (landmarkFootprints), and Saydnaya its own name.
// The trailer's detailed models (landmarkDetail.ts) replace five of them when the camera comes near: fetched, built and
// compiled off the frame, then crossfaded in (screen-door dither) over the simple model, which stays the first view and
// the fallback. Both are painted, lit and gated alike, on the same footprint.

import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { BufferGeometry, Color, Frustum, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Sphere, Vector3, type BufferAttribute, type Mesh, type Object3D } from 'three';
import type { GLTF } from 'three-stdlib';
import type { TerrainMeta } from '../data/types';
import { toWorld } from '../geo/world';
import type { Action } from '../story/choreograph';
import { footprintCorners } from './labels';
import {
    detailMode,
    hasDetail,
    nearLandmark,
    swapFailed,
    swapLoaded,
    swapMix,
    swapReady,
    swapRequest,
    swapStart,
    swapTick,
    touredByFocus,
    touredByStep,
    wantsDetail,
    type DetailMode,
    type View,
} from './landmarkDetail';
import { gateOpen, landmarkLight, type LandmarkModel, type LandmarkSite } from './landmarks';
import { groundHeight, type Ground } from './ground';
import { toFloat } from './models';
import { switchAt } from './plans';
import { invalidateShadows } from './Room';
import { landmarkFootprints, useTabs, type TabSpec } from './TabLayer';
import type { Tier } from './tier';

/** A landmark as it stands: its site and the height its name and box are reckoned from (landmarkBaseY). */
export interface LandmarkStand {
    site: LandmarkSite;
    y: number;
}

export const landmarkUrl = (m: LandmarkModel) => `./models/${m}.glb`;
export function preloadLandmarks(models: LandmarkModel[]) {
    for (const m of models) useGLTF.preload(landmarkUrl(m), false, true);
}

/** The stone's colour lift (COLOR_0 bakes flat paint at about 0.55) muted and lit, and the muted stone's grey. */
const LIFT_DIM = 1.15;
const LIFT_LIT = 1.35;
const DIM_TINT = new Color(0.86, 0.88, 0.92);
/** A faint warm glow on the lit stone, and the lamps: a cold grey glass when dark, warm when lit. */
const STONE_GLOW = new Color(1.0, 0.62, 0.3).multiplyScalar(0.035);
const LAMP_DARK = new Color(0.07, 0.07, 0.075);
const LAMP_LIT = new Color(1.0, 0.62, 0.28).multiplyScalar(2.2);
/** How far each gate leaf swings (radians), outward toward the viewer. */
const GATE_SWING = 1.25;

interface Built {
    root: Object3D;
    stone: MeshStandardMaterial;
    lamp: MeshBasicMaterial;
    uniforms: { uLit: { value: number } };
    gates: { leaf: Object3D; sign: number }[];
    /** Geometries draped for this landmark (its own copies). */
    owned: BufferGeometry[];
    /** How lit it was last painted and how far its gate was last swung (-1: not yet). */
    lit: number;
    gate: number;
}

const _v = new Vector3();
const _toRoot = new Matrix4();
const _inv = new Matrix4();
const _hinge = new Vector3();
const isGate = (o: Object3D | null): boolean => !!o && (o.name === 'gate_l' || o.name === 'gate_r' || isGate(o.parent));
/**
 * Drapes the landmark on the ground, as Positions drapes the pads: every vertex is lifted by the drawn terrain's height
 * under it (its plinth, 0.16 deep, sinks into the relief), so a landmark on a slope follows it and never floats. The
 * gate leaves, which turn, are lifted whole by the ground at their hinge. Copies the geometries (returned, to dispose).
 * `root` stands at its site with y = 0.
 */
function drape(root: Object3D, ground: Ground): BufferGeometry[] {
    root.updateMatrixWorld(true);
    const owned: BufferGeometry[] = [];
    const rootInv = new Matrix4().copy(root.matrixWorld).invert();
    const meshes: Mesh[] = [];
    root.traverse((o) => {
        if ((o as Mesh).isMesh && !isGate(o)) meshes.push(o as Mesh);
        if (o.name === 'gate_l' || o.name === 'gate_r') {
            o.getWorldPosition(_hinge);
            o.position.y += groundHeight(ground, _hinge.x, _hinge.z);
        }
    });
    for (const mesh of meshes) {
        _toRoot.multiplyMatrices(rootInv, mesh.matrixWorld);
        _inv.copy(mesh.matrixWorld).invert();
        const g = mesh.geometry.clone();
        g.setAttribute('position', toFloat(g.attributes.position, 3));
        const pos = g.attributes.position as BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
            _v.fromBufferAttribute(pos, i).applyMatrix4(_toRoot);
            const lift = _v.y;
            _v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
            _v.y = groundHeight(ground, _v.x, _v.z) + lift;
            _v.applyMatrix4(_inv);
            pos.setXYZ(i, _v.x, _v.y, _v.z);
        }
        g.computeBoundingSphere();
        mesh.geometry = g;
        owned.push(g);
    }
    root.updateMatrixWorld(true);
    return owned;
}

/**
 * One landmark's scene: its LOD meshes with their own materials (muting is per landmark), its gate leaves. `dither`
 * (the detailed model) builds its materials screen-door dithered (alphaHash: opacity under one drops fragments, nothing
 * turns transparent or sorts wrong), the variant the crossfade draws both models with, so it is compiled beforehand.
 */
function build(scene: Object3D, lod: 0 | 1, s: LandmarkStand, ground: Ground, dither = false): Built {
    const root = scene.clone(true);
    const uniforms = { uLit: { value: 0 } };
    let stone: MeshStandardMaterial | null = null;
    let lamp: MeshBasicMaterial | null = null;
    const gates: Built['gates'] = [];
    root.traverse((o) => {
        if (o.name === 'LOD0' || o.name === 'LOD1') o.visible = o.name === `LOD${lod}`;
        if (o.name === 'gate_l' || o.name === 'gate_r') gates.push({ leaf: o, sign: o.name === 'gate_l' ? 1 : -1 });
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        const src = mesh.material as MeshStandardMaterial;
        if (src.name === 'light') {
            lamp ??= new MeshBasicMaterial({ color: LAMP_DARK.clone(), name: 'landmark-light', alphaHash: dither });
            mesh.material = lamp;
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            return;
        }
        if (!stone) {
            stone = src.clone();
            stone.vertexColors = true;
            stone.alphaHash = dither;
            stone.onBeforeCompile = (shader) => {
                shader.uniforms.uLit = uniforms.uLit;
                shader.uniforms.uDimTint = { value: DIM_TINT };
                shader.fragmentShader = shader.fragmentShader
                    .replace('#include <common>', '#include <common>\nuniform float uLit;\nuniform vec3 uDimTint;')
                    .replace(
                        '#include <color_fragment>',
                        // Muted: the painted colours greyed most of the way and a little cold; lit: as painted.
                        '#include <color_fragment>\nfloat lmLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));\ndiffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(lmLum), 0.7) * uDimTint, diffuseColor.rgb, uLit);',
                    );
            };
            stone.customProgramCacheKey = () => 'landmark-stone';
        }
        mesh.material = stone;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
    });
    root.position.set(s.site.x, 0, s.site.z);
    const owned = drape(root, ground);
    return { root, stone: stone!, lamp: lamp ?? new MeshBasicMaterial({ alphaHash: dither }), uniforms, gates, owned, lit: -1, gate: -1 };
}

function dispose(b: Built) {
    b.stone.dispose();
    b.lamp.dispose();
    for (const g of b.owned) g.dispose();
}

/** How much of a model shows in the crossfade: hidden at 0, dithered between, whole (and undithered) at 1. */
function show(b: Built, k: number) {
    b.root.visible = k > 0;
    const dither = k > 0 && k < 1;
    for (const m of [b.stone, b.lamp]) {
        m.opacity = k;
        if (m.alphaHash !== dither) {
            m.alphaHash = dither;
            m.needsUpdate = true;
        }
    }
}

function paint(b: Built, lit: number, glow: number) {
    b.uniforms.uLit.value = lit;
    b.stone.color.setScalar(LIFT_DIM + (LIFT_LIT - LIFT_DIM) * lit);
    b.stone.emissive.copy(STONE_GLOW).multiplyScalar(lit);
    b.lamp.color.copy(LAMP_DARK).lerp(LAMP_LIT, lit * glow);
}

interface LandmarkProps {
    stand: LandmarkStand;
    ground: Ground;
    lod: 0 | 1;
    index: number;
    actions: Action[];
    reduced: boolean;
    clock: RefObject<number>;
    /** Which detailed models this device loads, and when (landmarkDetail.ts). */
    mode: DetailMode;
    /** The point the camera looks at (CameraRig writes it every frame). */
    focus?: Vector3;
    /** To place the step's camera target (a lon/lat) on the table. */
    meta?: TerrainMeta;
}

const _view: View = { camera: [0, 0, 0], focus: [0, 0, 0] };
const _frustum = new Frustum();
const _sphere = new Sphere();
const _pv = new Matrix4();

function Landmark({ stand, ground, lod, index, actions, reduced, clock, mode, focus, meta }: LandmarkProps) {
    const model = stand.site.def.model;
    const gltf = useGLTF(landmarkUrl(model), false, true) as unknown as GLTF;
    const built = useMemo(() => build(gltf.scene, lod, stand, ground), [gltf, lod, stand, ground]);
    useEffect(() => () => dispose(built), [built]);
    // The detailed model: its scene once fetched, built like the simple one, compiled, then drawn (`compiled`).
    const [detailScene, setDetailScene] = useState<Object3D | null>(null);
    const detail = useMemo(() => (detailScene ? build(detailScene, 0, stand, ground, true) : null), [detailScene, stand, ground]);
    useEffect(() => (detail ? () => dispose(detail) : undefined), [detail]);
    const [compiled, setCompiled] = useState<Built | null>(null);
    const swap = useRef(swapStart());
    const faded = useRef(-1);
    const touredSince = useRef<number | null>(null);
    const nearSince = useRef<number | null>(null);
    const gl =useThree((st) => st.gl);
    const scene = useThree((st) => st.scene);
    const camera = useThree((st) => st.camera);
    useEffect(() => {
        if (!detail) return;
        let live = true;
        // Compiled whole off the scene (compileAsync draws nothing and, where the browser can, compiles in parallel), so
        // the first frame it shows in costs no shader compile.
        detail.root.visible = true;
        gl.compileAsync(detail.root, camera, scene)
            .catch(() => undefined)
            .then(() => {
                if (!live) return;
                swap.current = swapReady(swap.current, performance.now(), reduced);
                faded.current = -1;
                setCompiled(detail);
            });
        return () => {
            live = false;
        };
        // Only a new detailed model starts this; the renderer, camera and motion setting are read as they are then.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [detail]);
    const toured = useMemo(() => (meta ? touredByStep(actions, stand.site, (lon, lat) => toWorld(lon, lat, meta)) : false), [actions, stand, meta]);
    const cue = useMemo(() => switchAt(actions, [stand.site.lon, stand.site.lat]), [actions, stand]);
    useEffect(() => {
        faded.current = -1;
        invalidateShadows();
    }, [built]);
    useFrame((st) => {
        // Fetch the detailed model once this device wants it here (once; a failure keeps the simple one).
        if (swap.current.phase === 'simple' && mode !== 'off' && hasDetail(model)) {
            st.camera.position.toArray(_view.camera);
            if (focus) focus.toArray(_view.focus);
            const near = nearLandmark(_view, stand.site, stand.y);
            const tour = !!focus && touredByFocus(_view, stand.site, stand.y);
            let seen = false;
            if (near) {
                const { rect, height } = stand.site.def;
                _sphere.center.set(stand.site.x + (rect.minX + rect.maxX) / 2, stand.y + height / 2, stand.site.z + (rect.minZ + rect.maxZ) / 2);
                _sphere.radius = Math.hypot(rect.maxX - rect.minX, height, rect.maxZ - rect.minZ) / 2;
                _frustum.setFromProjectionMatrix(_pv.multiplyMatrices(st.camera.projectionMatrix, st.camera.matrixWorldInverse));
                seen = _frustum.intersectsSphere(_sphere);
            }
            // How long the close stop and the near view have held (a camera flying past a landmark fetches nothing).
            const at = performance.now();
            const held = (since: { current: number | null }, on: boolean) => {
                if (!on) since.current = null;
                else since.current ??= at;
                return since.current === null ? 0 : at - since.current;
            };
            const touredMs = held(touredSince, tour);
            const nearMs = held(nearSince, near && seen);
            if (wantsDetail(mode, { near, seen, toured: tour, framed: toured, nearMs, touredMs })) {
                swap.current = swapRequest(swap.current);
                import('./detailGltf')
                    .then((m) => m.loadLandmarkDetail(model))
                    .then((sc) => {
                        if (!sc) throw new Error(`no detailed ${model}`);
                        swap.current = swapLoaded(swap.current);
                        setDetailScene(sc);
                    })
                    .catch(() => {
                        swap.current = swapFailed(swap.current);
                    });
            }
        }
        const shown = compiled && compiled === detail ? compiled : null;
        const now = performance.now();
        swap.current = swapTick(swap.current, now);
        const k = shown ? swapMix(swap.current, now).detail : 0;
        if (k !== faded.current) {
            // The baked shadows follow: once as the detailed model starts to come in, once it stands alone.
            const turn = (faded.current <= 0 && k > 0) || (faded.current < 1 && k === 1);
            faded.current = k;
            show(built, 1 - k);
            if (shown) show(shown, k);
            if (turn) invalidateShadows();
        }
        // Each model keeps what it was last painted and turned to: the detailed one, new, takes the current state at once.
        const both = shown ? [built, shown] : [built];
        const t = clock.current ?? 0;
        const { litAt, def } = stand.site;
        const lit = landmarkLight(litAt, index, t, cue, reduced);
        for (const b of both) {
            if (b.lit === lit) continue;
            b.lit = lit;
            paint(b, lit, def.glow);
        }
        if (!built.gates.length) return;
        const open = gateOpen(litAt, index, t, cue, reduced);
        let moved = false;
        for (const b of both) {
            if (b.gate === open) continue;
            b.gate = open;
            for (const g of b.gates) g.leaf.rotation.y = g.sign * GATE_SWING * open;
            moved = true;
        }
        if (moved) invalidateShadows();
    });
    return (
        <>
            <primitive object={built.root} />
            {compiled && compiled === detail && <primitive object={compiled.root} />}
        </>
    );
}

/** Names drawn by the landmark itself: those not on the basemap's city list (Saydnaya prison). */
function useOwnTabs(stands: LandmarkStand[], cities: Set<string>) {
    const tabs = useMemo<TabSpec[]>(
        () =>
            stands
                .filter((s) => !cities.has(s.site.def.place))
                .map((s) => ({
                    id: `landmark:${s.site.def.model}`,
                    text: s.site.def.place,
                    className: 'city-tab city-tab--r3',
                    rank: 3,
                    push: -1,
                    owner: `landmark:${s.site.def.model}`,
                    anchor: new Vector3(s.site.x, s.y + s.site.def.height, s.site.z),
                })),
        [stands, cities],
    );
    useTabs(tabs);
}

export interface LandmarksProps {
    stands: LandmarkStand[];
    cities: Set<string>;
    ground: Ground;
    lod: 0 | 1;
    index: number;
    actions: Action[];
    reduced: boolean;
    clock: RefObject<number>;
    /** The live tier: the high one loads detailed models on approach, the low one only on a tour (landmarkDetail.ts). */
    tier?: Tier;
    focus?: Vector3;
    meta?: TerrainMeta;
}

export function Landmarks({ stands, cities, ground, lod, index, actions, reduced, clock, tier = lod === 0 ? 'high' : 'low', focus, meta }: LandmarksProps) {
    useOwnTabs(stands, cities);
    const mode = useMemo(() => {
        const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
        return detailMode({ tier, saveData: nav.connection?.saveData === true, search: window.location.search });
    }, [tier]);
    useEffect(() => {
        landmarkFootprints.current = stands.map((s) => ({ owner: `landmark:${s.site.def.model}`, host: true, corners: footprintCorners(s.site.x, s.site.z, 0, s.site.def.rect, s.y, s.site.def.height) }));
        return () => {
            landmarkFootprints.current = [];
        };
    }, [stands]);
    return (
        <group name="landmarks">
            {stands.map((s) => (
                <Landmark key={s.site.def.model} stand={s} ground={ground} lod={lod} index={index} actions={actions} reduced={reduced} clock={clock} mode={mode} focus={focus} meta={meta} />
            ))}
        </group>
    );
}
