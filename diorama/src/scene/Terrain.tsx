// The relief model (spec 5.1): Syria and its neighbours as one plaster-and-paint block, displaced from the real
// heightmap at x7, its cut edges showing the plaster section, with brass pins and printed name tabs on the cities.

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import {
    BufferAttribute,
    BufferGeometry,
    CanvasTexture,
    DataTexture,
    DoubleSide,
    LinearFilter,
    LinearMipmapLinearFilter,
    PlaneGeometry,
    RGBAFormat,
    SRGBColorSpace,
    type Group,
    type Texture,
    Vector3,
} from 'three';
import type { Basemap, HeightField, TerrainMeta } from '../data/types';
import { raiseHills } from '../geo/hills';
import { heightAt, toWorld, VERTICAL_EXAGGERATION, WORLD_WIDTH } from '../geo/world';
import { clampSea, paintBase, paintRegions, waterMasks } from './basePaint';
import { PALETTE } from './palette';
import type { Tier } from './Room';
import type { LandmarkStand } from './Landmarks';
import { PIN_FULL_AT, pinScale } from './pinScale';
import { useTabs, type TabSpec } from './TabLayer';
import { createTerrainMaterial } from './terrainMaterial';
import { TerrainMaterialContext } from './Wash';

/** World depth (north-south) of the bbox. */
export function boardDepth(meta: TerrainMeta): number {
    const [west, south, east, north] = meta.bbox;
    return Math.abs(toWorld(west, north, meta)[1] - toWorld(east, south, meta)[1]);
}

const domCanvas = (w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
};

/**
 * Object-space normals from the full-resolution field (x7), so the lamp rakes across relief finer than the mesh.
 * RGB = normal * 0.5 + 0.5; the mesh has an identity transform, so object space is world space.
 */
function buildNormalTexture(field: HeightField, meta: TerrainMeta): Texture {
    const { width: w, height: h, data } = field;
    const dx = (WORLD_WIDTH / (w - 1)) * 2;
    const dz = (boardDepth(meta) / (h - 1)) * 2;
    const out = new Uint8Array(w * h * 4);
    const at = (x: number, y: number) => data[Math.min(Math.max(y, 0), h - 1) * w + Math.min(Math.max(x, 0), w - 1)] * VERTICAL_EXAGGERATION;
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            // world x grows east (+col), world z grows south (+row)
            const sx = (at(x + 1, y) - at(x - 1, y)) / dx;
            const sz = (at(x, y + 1) - at(x, y - 1)) / dz;
            const len = Math.hypot(sx, 1, sz);
            // Texture row 0 is drawn at v = 0 (south) without flipY, so write rows south-first.
            const o = ((h - 1 - y) * w + x) * 4;
            out[o] = Math.round(((-sx / len) * 0.5 + 0.5) * 255);
            out[o + 1] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
            out[o + 2] = Math.round(((-sz / len) * 0.5 + 0.5) * 255);
            out[o + 3] = 255;
        }
    const t = new DataTexture(out, w, h, RGBAFormat);
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
}

/**
 * Everything the terrain needs that is derived from the data once: the sea-clamped field with the named hills raised on
 * it (geo/hills.ts; everything standing on the terrain samples this field) and the paint textures.
 */
export function useTerrainAssets(basemap: Basemap, field: HeightField, meta: TerrainMeta, tier: Tier) {
    const assets = useMemo(() => {
        const masks = waterMasks(field, meta);
        const clamped = raiseHills(clampSea(field, masks), meta);
        const size = tier === 'high' ? 2048 : 1024;
        const base = new CanvasTexture(paintBase(basemap, meta, size, domCanvas, masks));
        base.colorSpace = SRGBColorSpace;
        base.anisotropy = 8;
        base.minFilter = LinearMipmapLinearFilter;
        const region = new CanvasTexture(paintRegions(basemap, meta, 1024, domCanvas, masks));
        region.minFilter = LinearFilter;
        region.generateMipmaps = false;
        const normalTexture = buildNormalTexture(clamped, meta);
        return { field: clamped, baseTexture: base as Texture, regionTexture: region as Texture, normalTexture };
    }, [basemap, field, meta, tier]);
    useEffect(
        () => () => {
            assets.baseTexture.dispose();
            assets.regionTexture.dispose();
            assets.normalTexture.dispose();
        },
        [assets],
    );
    return assets;
}

/** y of the relief block's underside. */
export const BLOCK_BASE = -1.2;

function buildSurface(field: HeightField, meta: TerrainMeta, segments: number) {
    const depth = boardDepth(meta);
    const g = new PlaneGeometry(WORLD_WIDTH, depth, segments, segments);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i), field, meta));
    g.computeVertexNormals();
    return g;
}

/** The cut faces round the block: from the terrain edge down to the block base. */
function buildSkirt(field: HeightField, meta: TerrainMeta, segments: number) {
    const hw = WORLD_WIDTH / 2;
    const hd = boardDepth(meta) / 2;
    const edges: [number, number, number, number][] = [
        [-hw, hd, hw, hd], // south, facing +z
        [hw, -hd, -hw, -hd], // north
        [hw, hd, hw, -hd], // east
        [-hw, -hd, -hw, hd], // west
    ];
    const positions: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    for (const [x0, z0, x1, z1] of edges) {
        const start = positions.length / 3;
        for (let i = 0; i <= segments; i++) {
            const t = i / segments;
            const x = x0 + (x1 - x0) * t;
            const z = z0 + (z1 - z0) * t;
            const y = heightAt(x, z, field, meta);
            positions.push(x, y, z, x, BLOCK_BASE, z);
            uvs.push(t, y, t, BLOCK_BASE);
        }
        for (let i = 0; i < segments; i++) {
            const a = start + i * 2;
            index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
}

export interface TerrainProps {
    field: HeightField;
    meta: TerrainMeta;
    baseTexture: Texture;
    regionTexture: Texture;
    normalTexture: Texture;
    tier: Tier;
    /** The control wash (<Wash> or <StepWash>), which paints into this terrain's material. */
    children?: ReactNode;
}

/** Quads per side of the terrain mesh; things standing on it sample the same mesh (surfaceAt). */
export const terrainSegments = (tier: Tier) => (tier === 'high' ? 512 : 256);

export function Terrain({ field, meta, baseTexture, regionTexture, normalTexture, tier, children }: TerrainProps) {
    const segments = terrainSegments(tier);
    const surface = useMemo(() => buildSurface(field, meta, segments), [field, meta, segments]);
    const skirt = useMemo(() => buildSkirt(field, meta, segments), [field, meta, segments]);
    const material = useMemo(
        () => createTerrainMaterial({ meta, baseTexture, regionTexture, normalTexture }),
        [meta, baseTexture, regionTexture, normalTexture],
    );
    useEffect(
        () => () => {
            surface.dispose();
            skirt.dispose();
            material.dispose();
        },
        [surface, skirt, material],
    );
    return (
        <group>
            <mesh geometry={surface} material={material} castShadow receiveShadow />
            <mesh geometry={skirt} castShadow receiveShadow>
                <meshStandardMaterial color={PALETTE.plaster} roughness={0.95} side={DoubleSide} />
            </mesh>
            <TerrainMaterialContext value={material}>{children}</TerrainMaterialContext>
        </group>
    );
}

const PIN_HEIGHT = 2.6;
/** Below this width (CSS px) only rank 1-2 cities get a pin, as on the low tier. */
const NARROW = 600;

/**
 * The brass pins and the cities' name tabs. A city with a landmark (Landmarks.tsx) has no pin: its tab stands on the
 * top of its landmark (which does not grow with distance), and the landmark's own box does not push it.
 */
export function CityPins({ basemap, field, meta, tier, focus, landmarks = [] }: { basemap: Basemap; field: HeightField; meta: TerrainMeta; tier: Tier; focus?: Vector3; landmarks?: LandmarkStand[] }) {
    const narrow = useThree((s) => s.size.width < NARROW);
    const camera = useThree((s) => s.camera);
    const scaled = useRef<(Group | null)[]>([]);
    const scale = useRef(1);
    const maxRank = tier === 'high' && !narrow ? 3 : 2;
    const pins = useMemo(
        () =>
            basemap.cities
                .filter((c) => c.rank <= maxRank)
                .map((c) => {
                    const [x, z] = toWorld(c.lon, c.lat, meta);
                    const stand = landmarks.find((l) => l.site.def.place === c.nameAr.trim());
                    if (stand) return { ...c, x: stand.site.x, z: stand.site.z, y: stand.y, h: stand.site.def.height, head: 0, landmark: stand.site.def.model };
                    const h = PIN_HEIGHT * (c.rank === 1 ? 1.25 : c.rank === 2 ? 1 : 0.8);
                    const head = c.rank === 1 ? 0.42 : 0.32;
                    return { ...c, x, z, y: heightAt(x, z, field, meta), h, head, landmark: null };
                }),
        [basemap, field, meta, maxRank, landmarks],
    );
    // The name tabs (TabLayer): each stands on the top of its pin head (its bottom centre on the anchor, see .city-tab),
    // which rises and falls as the pins grow with the camera's distance. Placed by rank: capitals first.
    const tabs = useMemo<TabSpec[]>(
        () =>
            pins.map((p) => ({
                id: `city:${p.nameAr}`,
                text: p.nameAr,
                className: `city-tab city-tab--r${p.rank}`,
                rank: p.rank,
                push: -1,
                ...(p.landmark ? { owner: `landmark:${p.landmark}` } : {}),
                anchor: new Vector3(p.x, p.y + (p.h + p.head) * (p.landmark ? 1 : scale.current), p.z),
            })),
        [pins],
    );
    useTabs(tabs);
    useFrame(() => {
        const s = pinScale(focus ? camera.position.distanceTo(focus) : PIN_FULL_AT);
        if (s === scale.current) return;
        scale.current = s;
        for (const g of scaled.current) g?.scale.setScalar(s);
        pins.forEach((p, i) => {
            if (!p.landmark) tabs[i].anchor.setY(p.y + (p.h + p.head) * s);
        });
    });
    return (
        <group>
            {pins.map((p, i) => p.landmark ? null : (
                <group
                    key={p.nameAr}
                    position={[p.x, p.y, p.z]}
                    scale={scale.current}
                    ref={(g) => {
                        scaled.current[i] = g;
                    }}
                >
                    <mesh position={[0, p.h / 2, 0]}>
                        <cylinderGeometry args={[0.08, 0.05, p.h, 8]} />
                        <meshStandardMaterial color={PALETTE.brass} metalness={1} roughness={0.35} />
                    </mesh>
                    <mesh position={[0, p.h, 0]}>
                        <sphereGeometry args={[p.head, 20, 14]} />
                        <meshStandardMaterial color={PALETTE.brass} metalness={1} roughness={0.28} />
                    </mesh>
                </group>
            ))}
        </group>
    );
}
