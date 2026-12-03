// The miniatures as instanced meshes: one InstancedMesh per material of a model's LOD, so a model costs the same few
// draw calls however many copies stand on the table. The faction tint rides on instanceColor of the `paint` part;
// the `light` part becomes an unlit lamp whose instanceColor is its brightness (0 = lights out). Plus the soft contact
// blobs that ground moving units (they do not cast into the baked shadow map), and helpers to stand things on the
// drawn terrain mesh.

import { useGLTF } from '@react-three/drei';
import { useEffect, useMemo, type ReactElement } from 'react';
import {
    BufferAttribute,
    CanvasTexture,
    Color,
    DynamicDrawUsage,
    InstancedBufferAttribute,
    InstancedMesh,
    Matrix4,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    Quaternion,
    SRGBColorSpace,
    Vector3,
    type BufferGeometry,
    type Material,
    type Mesh,
    type Object3D,
} from 'three';
import type { GLTF } from 'three-stdlib';
import type { HeightField, TerrainMeta } from '../data/types';
import { surfaceAt } from '../geo/world';
import { modelUrl, type ModelName } from './fleet';
import { FACTIONS, type Faction } from './palette';

// ---------- tint ----------

/** Vertex colours bake flat paint at about 0.55, so the tint is lifted to land near the faction hex on the table. */
const PAINT_LIFT = 1.5;
const tints = new Map<string, Color>();
/** Linear instance colour for a faction's paint (cached; do not mutate). */
export function factionTint(faction: Faction): Color {
    let c = tints.get(faction);
    if (!c) tints.set(faction, (c = new Color(FACTIONS[faction]).multiplyScalar(PAINT_LIFT)));
    return c;
}
/** Charred paint of a position taken by fighting. */
export const BURNT = new Color(0.07, 0.06, 0.055);

// ---------- parts ----------

export type Role = 'paint' | 'light' | 'fixed';
export interface Part {
    geometry: BufferGeometry;
    material: Material;
    role: Role;
}

/** Copies an attribute (possibly quantised, normalised or interleaved) into a plain Float32 one. */
export function toFloat(attr: BufferGeometry['attributes'][string], size: number): BufferAttribute {
    const out = new Float32Array(attr.count * size);
    for (let i = 0; i < attr.count; i++) {
        out[i * size] = attr.getX(i);
        if (size > 1) out[i * size + 1] = attr.getY(i);
        if (size > 2) out[i * size + 2] = attr.getZ(i);
    }
    return new BufferAttribute(out, size);
}

const partCache = new WeakMap<GLTF, Map<number, Part[]>>();

/** The meshes of one LOD with their node transforms baked in (meshopt quantisation lives in those transforms). */
function buildParts(gltf: GLTF, lod: 0 | 1): Part[] {
    let byLod = partCache.get(gltf);
    if (!byLod) partCache.set(gltf, (byLod = new Map()));
    const hit = byLod.get(lod);
    if (hit) return hit;
    const node = gltf.scene.getObjectByName(lod === 0 ? 'LOD0' : 'LOD1');
    if (!node) throw new Error(`model without LOD${lod}`);
    gltf.scene.updateMatrixWorld(true);
    const parts: Part[] = [];
    node.traverse((o: Object3D) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        const g = mesh.geometry.clone();
        g.setAttribute('position', toFloat(g.attributes.position, 3));
        if (g.attributes.normal) g.setAttribute('normal', toFloat(g.attributes.normal, 3));
        g.applyMatrix4(mesh.matrixWorld);
        if (g.attributes.normal) {
            // applyMatrix4 transforms normals with the normal matrix; renormalise after the quantisation scale.
            const n = g.attributes.normal as BufferAttribute;
            const v = new Vector3();
            for (let i = 0; i < n.count; i++) {
                v.fromBufferAttribute(n, i).normalize();
                n.setXYZ(i, v.x, v.y, v.z);
            }
        }
        g.computeBoundingSphere();
        const src = mesh.material as MeshStandardMaterial;
        const name = src.name;
        let material: Material = src;
        let role: Role = 'fixed';
        if (name === 'paint') {
            const m = src.clone();
            m.color.setRGB(1, 1, 1);
            material = m;
            role = 'paint';
        } else if (name === 'light') {
            // An unlit lamp: brightness comes from instanceColor, so a taken position's lamps go dark per copy.
            const c = src.emissive.clone().multiplyScalar(Math.max(src.emissiveIntensity, 1) * 2.2);
            material = new MeshBasicMaterial({ color: c, vertexColors: false, name: 'light' });
            role = 'light';
        }
        parts.push({ geometry: g, material, role });
    });
    byLod.set(lod, parts);
    return parts;
}

/** The parts (geometry with node transforms baked, material, role) of a model's LOD. Suspends while it loads. */
export function useModelParts(name: ModelName, lod: 0 | 1): Part[] {
    const gltf = useGLTF(modelUrl(name), false, true) as unknown as GLTF;
    return useMemo(() => buildParts(gltf, lod), [gltf, lod]);
}

// ---------- fleets ----------

export interface FleetWriter {
    /** Writes copy `i`. tint: paint colour (linear); light: lamp brightness 0..1. */
    set(i: number, matrix: Matrix4, tint?: Color | null, light?: number): void;
    /** Shows the first `n` copies. */
    commit(n: number): void;
    capacity: number;
}

export interface FleetOptions {
    castShadow?: boolean;
    receiveShadow?: boolean;
}

const WHITE = new Color(1, 1, 1);
const lampColor = new Color();

/** An instanced model: returns the writer and the element to render. Suspends while the GLB loads. */
export function useFleet(name: ModelName, lod: 0 | 1, capacity: number, { castShadow = false, receiveShadow = true }: FleetOptions = {}): { fleet: FleetWriter; element: ReactElement } {
    const parts = useModelParts(name, lod);
    const meshes = useMemo(
        () =>
            parts.map((p) => {
                const im = new InstancedMesh(p.geometry, p.material, capacity);
                im.instanceMatrix.setUsage(DynamicDrawUsage);
                if (p.role !== 'fixed') {
                    im.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
                    im.instanceColor.setUsage(DynamicDrawUsage);
                }
                im.count = 0;
                im.visible = false;
                im.frustumCulled = false;
                im.castShadow = castShadow;
                // Lamps neither cast nor receive.
                im.receiveShadow = receiveShadow && p.role !== 'light';
                if (p.role === 'light') im.castShadow = false;
                im.name = `${name}:${p.material.name}`;
                return { im, role: p.role };
            }),
        [parts, capacity, castShadow, receiveShadow, name],
    );
    useEffect(() => () => meshes.forEach(({ im }) => im.dispose()), [meshes]);
    const fleet = useMemo<FleetWriter>(
        () => ({
            capacity,
            set(i, matrix, tint, light = 1) {
                if (i >= capacity) return;
                for (const { im, role } of meshes) {
                    im.setMatrixAt(i, matrix);
                    if (role === 'paint') im.setColorAt(i, tint ?? WHITE);
                    else if (role === 'light') im.setColorAt(i, lampColor.setScalar(light));
                }
            },
            commit(n) {
                const count = Math.min(n, capacity);
                for (const { im } of meshes) {
                    im.count = count;
                    im.visible = count > 0;
                    im.instanceMatrix.needsUpdate = true;
                    if (im.instanceColor) im.instanceColor.needsUpdate = true;
                }
            },
        }),
        [meshes, capacity],
    );
    const element = useMemo(
        () => (
            <group>
                {meshes.map(({ im }) => (
                    <primitive key={im.uuid} object={im} />
                ))}
            </group>
        ),
        [meshes],
    );
    return { fleet, element };
}

export function preloadModels(names: ModelName[]) {
    for (const n of names) useGLTF.preload(modelUrl(n), false, true);
}

// ---------- contact blobs ----------

function blobTexture(): CanvasTexture {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(0,0,0,0.85)');
    grad.addColorStop(0.45, 'rgba(0,0,0,0.5)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return t;
}

/** Soft dark ovals under moving units; write a matrix whose x/z scale is the oval's size. */
export function useBlobs(capacity: number): { fleet: FleetWriter; element: ReactElement } {
    const im = useMemo(() => {
        const g = new PlaneGeometry(1, 1);
        g.rotateX(-Math.PI / 2);
        const m = new MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        const mesh = new InstancedMesh(g, m, capacity);
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.count = 0;
        mesh.visible = false;
        mesh.frustumCulled = false;
        mesh.renderOrder = 1;
        mesh.name = 'contact-blobs';
        return mesh;
    }, [capacity]);
    useEffect(
        () => () => {
            im.geometry.dispose();
            const m = im.material as MeshBasicMaterial;
            m.map?.dispose();
            m.dispose();
            im.dispose();
        },
        [im],
    );
    const fleet = useMemo<FleetWriter>(
        () => ({
            capacity,
            set(i, matrix) {
                if (i < capacity) im.setMatrixAt(i, matrix);
            },
            commit(n) {
                im.count = Math.min(n, capacity);
                im.visible = im.count > 0;
                im.instanceMatrix.needsUpdate = true;
            },
        }),
        [im, capacity],
    );
    const element = useMemo(() => <primitive object={im} />, [im]);
    return { fleet, element };
}

// ---------- standing on the terrain ----------

export interface Ground {
    field: HeightField;
    meta: TerrainMeta;
    segments: number;
}

export const groundHeight = (g: Ground, x: number, z: number) => surfaceAt(x, z, g.field, g.meta, g.segments);

const _n = new Vector3();
const _f = new Vector3();
const _r = new Vector3();
const _basis = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();

/** Terrain normal at (x, z) from the drawn mesh, over `reach` units either side. */
export function groundNormal(g: Ground, x: number, z: number, reach: number, out: Vector3): Vector3 {
    const hx = groundHeight(g, x + reach, z) - groundHeight(g, x - reach, z);
    const hz = groundHeight(g, x, z + reach) - groundHeight(g, x, z - reach);
    return out.set(-hx, 2 * reach, -hz).normalize();
}

/**
 * A model standing at (x, z) facing (dx, dz) (+Z is its front), tilted to the ground under it, its origin on the
 * mesh surface plus `lift`. `reach` is half its length: the normal is taken over that span so it sits on its wheels.
 */
export function standMatrix(g: Ground, x: number, z: number, dx: number, dz: number, out: Matrix4, { scale = 1, lift = 0, reach = 0.25, scaleXZ }: { scale?: number; lift?: number; reach?: number; scaleXZ?: [number, number] } = {}): Matrix4 {
    groundNormal(g, x, z, reach, _n);
    _f.set(dx, 0, dz);
    _f.addScaledVector(_n, -_f.dot(_n)).normalize();
    _r.crossVectors(_n, _f).normalize();
    _basis.makeBasis(_r, _n, _f);
    _q.setFromRotationMatrix(_basis);
    _p.set(x, groundHeight(g, x, z) + lift, z);
    if (scaleXZ) _s.set(scaleXZ[0], 1, scaleXZ[1]);
    else _s.setScalar(scale);
    return out.compose(_p, _q, _s);
}


