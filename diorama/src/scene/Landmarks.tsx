// The landmarks on the table (landmarks.ts says which, where and when): one small painted model per place, standing
// where its brass pin stood. Before its place is liberated it stands muted (its stone greyed and darker, its windows
// dark; Saydnaya's gate shut); at the step it is liberated it warms up over a second from the step's switch cue
// (Saydnaya's gate swings open, calmly) and stays lit through the memorial. No realtime lights: the stone's colour and
// a faint emissive change, and the `light` parts are unlit lamps whose colour is their brightness (the high tier's
// bloom makes them glow). Static, so they cast into the baked shadow map (re-baked when they mount and while the
// gate moves). They publish their boxes to the name tabs' declutter (landmarkFootprints), and Saydnaya its own name.

import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { BufferGeometry, Color, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Vector3, type BufferAttribute, type Mesh, type Object3D } from 'three';
import type { GLTF } from 'three-stdlib';
import type { Action } from '../story/choreograph';
import { footprintCorners } from './labels';
import { gateOpen, landmarkLight, type LandmarkModel, type LandmarkSite } from './landmarks';
import { groundHeight, type Ground } from './ground';
import { toFloat } from './models';
import { switchAt } from './plans';
import { invalidateShadows } from './Room';
import { landmarkFootprints, useTabs, type TabSpec } from './TabLayer';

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

/** One landmark's scene: its LOD meshes with their own materials (muting is per landmark), its gate leaves. */
function build(gltf: GLTF, lod: 0 | 1, s: LandmarkStand, ground: Ground): Built {
    const root = gltf.scene.clone(true);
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
            lamp ??= new MeshBasicMaterial({ color: LAMP_DARK.clone(), name: 'landmark-light' });
            mesh.material = lamp;
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            return;
        }
        if (!stone) {
            stone = src.clone();
            stone.vertexColors = true;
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
    return { root, stone: stone!, lamp: lamp ?? new MeshBasicMaterial(), uniforms, gates, owned };
}

function paint(b: Built, lit: number, glow: number) {
    b.uniforms.uLit.value = lit;
    b.stone.color.setScalar(LIFT_DIM + (LIFT_LIT - LIFT_DIM) * lit);
    b.stone.emissive.copy(STONE_GLOW).multiplyScalar(lit);
    b.lamp.color.copy(LAMP_DARK).lerp(LAMP_LIT, lit * glow);
}

function Landmark({ stand, ground, lod, index, actions, reduced, clock }: { stand: LandmarkStand; ground: Ground; lod: 0 | 1; index: number; actions: Action[]; reduced: boolean; clock: RefObject<number> }) {
    const gltf = useGLTF(landmarkUrl(stand.site.def.model), false, true) as unknown as GLTF;
    const built = useMemo(() => build(gltf, lod, stand, ground), [gltf, lod, stand, ground]);
    useEffect(
        () => () => {
            built.stone.dispose();
            built.lamp.dispose();
            for (const g of built.owned) g.dispose();
        },
        [built],
    );
    const cue = useMemo(() => switchAt(actions, [stand.site.lon, stand.site.lat]), [actions, stand]);
    const last = useRef({ lit: -1, gate: -1 });
    useEffect(() => {
        last.current = { lit: -1, gate: -1 };
        invalidateShadows();
    }, [built]);
    useFrame(() => {
        const t = clock.current ?? 0;
        const { litAt, def } = stand.site;
        const lit = landmarkLight(litAt, index, t, cue, reduced);
        if (lit !== last.current.lit) {
            last.current.lit = lit;
            paint(built, lit, def.glow);
        }
        if (!built.gates.length) return;
        const open = gateOpen(litAt, index, t, cue, reduced);
        if (open === last.current.gate) return;
        last.current.gate = open;
        for (const g of built.gates) g.leaf.rotation.y = g.sign * GATE_SWING * open;
        invalidateShadows();
    });
    return <primitive object={built.root} />;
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

export function Landmarks({ stands, cities, ground, lod, index, actions, reduced, clock }: { stands: LandmarkStand[]; cities: Set<string>; ground: Ground; lod: 0 | 1; index: number; actions: Action[]; reduced: boolean; clock: RefObject<number> }) {
    useOwnTabs(stands, cities);
    useEffect(() => {
        landmarkFootprints.current = stands.map((s) => ({ owner: `landmark:${s.site.def.model}`, host: true, corners: footprintCorners(s.site.x, s.site.z, 0, s.site.def.rect, s.y, s.site.def.height) }));
        return () => {
            landmarkFootprints.current = [];
        };
    }, [stands]);
    return (
        <group name="landmarks">
            {stands.map((s) => (
                <Landmark key={s.site.def.model} stand={s} ground={ground} lod={lod} index={index} actions={actions} reduced={reduced} clock={clock} />
            ))}
        </group>
    );
}
