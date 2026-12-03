// The control wash on the terrain (spec 5.1, 5.6): paints each step's snapshot once into a texture, cross-fades
// between two of them inside the terrain material and lights the edge of the ground taken.
//
// Two ways to drive it:
// - controlled: <Wash painter from to progress glow /> (keys into control.json; progress 0 = from, 1 = to;
//   glow 0..1 lights the gain of `to`). A director can run its own clock from a `wash` action and render this.
// - by step: <StepWash painter control reducedMotion /> cross-fades over WASH_FADE_MS whenever `control` changes and
//   plays the gain glow over GLOW_MS; reduced motion swaps at once with no glow. useWashTransition is the same clock
//   as a hook.

import { useFrame } from '@react-three/fiber';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, type MeshStandardMaterial, type Texture } from 'three';
import type { ControlFile, TerrainMeta } from '../data/types';
import type { CreateCanvas } from './basePaint';
import { setWash } from './terrainMaterial';
import { paintGlow, paintWash, type HatchSpot } from './wash';

export const WASH_FADE_MS = 1400;
export const GLOW_MS = 2600;
/** Painted snapshots kept besides the two on show. */
const CACHE = 4;
/** Stable default, so the painter (and its cache) is not rebuilt on every render. */
const NO_HATCHES: Record<string, HatchSpot[]> = {};

/** The terrain's material, provided by <Terrain> to the wash inside it. */
export const TerrainMaterialContext = createContext<MeshStandardMaterial | null>(null);

const domCanvas: CreateCanvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
};

function texture(canvas: HTMLCanvasElement, mipmaps: boolean): Texture {
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    // Premultiplied on upload, so filtering never pulls dark fringes from the transparent pixels round a coat.
    t.premultiplyAlpha = true;
    t.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
    t.generateMipmaps = mipmaps;
    t.anisotropy = 8;
    return t;
}

export interface WashTextures {
    wash: Texture;
    glow: Texture | null;
}

export interface WashPainter {
    /** Textures of a control key, painted on first use and cached. Null for a key with no snapshot. */
    get(key: string): WashTextures | null;
    /** Milliseconds the last paint took (wash + glow, canvas only). */
    lastPaintMs: number;
}

/**
 * Paints and caches wash textures: `size` px wide for the wash, half that for the glow. `hatches` adds Israeli-held
 * spots (from `hatch` actions) to a key's wash; pass a stable object, as a new one repaints everything. Textures are
 * disposed when evicted and on unmount.
 */
export function useWashPainter(control: ControlFile, meta: TerrainMeta, size: number, hatches: Record<string, HatchSpot[]> = NO_HATCHES): WashPainter {
    const painter = useMemo(() => {
        const cache = new Map<string, WashTextures>();
        const p: WashPainter & { dispose(): void } = {
            lastPaintMs: 0,
            get(key) {
                const hit = cache.get(key);
                if (hit) {
                    cache.delete(key);
                    cache.set(key, hit); // most recent last
                    return hit;
                }
                const snapshot = control[key];
                if (!snapshot) return null;
                const t0 = performance.now();
                const washCanvas = paintWash(snapshot, meta, size, domCanvas, hatches[key]);
                const glowCanvas = paintGlow(snapshot, meta, size / 2, domCanvas);
                p.lastPaintMs = performance.now() - t0;
                const entry = { wash: texture(washCanvas, true), glow: glowCanvas ? texture(glowCanvas, false) : null };
                cache.set(key, entry);
                while (cache.size > CACHE + 2) {
                    const [oldKey, old] = cache.entries().next().value!;
                    cache.delete(oldKey);
                    old.wash.dispose();
                    old.glow?.dispose();
                }
                return entry;
            },
            dispose() {
                for (const e of cache.values()) {
                    e.wash.dispose();
                    e.glow?.dispose();
                }
                cache.clear();
            },
        };
        return p;
    }, [control, meta, size, hatches]);
    useEffect(() => () => painter.dispose(), [painter]);
    return painter;
}

export interface WashProps {
    painter: WashPainter;
    from: string | null;
    to: string | null;
    progress: number;
    glow?: number;
}

/** Controlled wash: shows `from` cross-faded into `to` at `progress`, the gain of `to` lit at `glow`. */
export function Wash({ painter, from, to, progress, glow = 0 }: WashProps) {
    const material = useContext(TerrainMaterialContext);
    const a = useMemo(() => (from ? painter.get(from) : null), [painter, from]);
    const b = useMemo(() => (to ? painter.get(to) : null), [painter, to]);
    useLayoutEffect(() => {
        if (!material) return;
        setWash(material, { from: a?.wash ?? null, to: b?.wash ?? null, progress, glow: b?.glow ?? null, glowAmount: glow });
    }, [material, a, b, progress, glow]);
    useEffect(() => {
        if (to) document.body.dataset.washMs = painter.lastPaintMs.toFixed(1);
    }, [painter, to]);
    return null;
}

/** Glow envelope over 0..1 of GLOW_MS: a quick rise, then a long ease out. */
export function glowEnvelope(t: number): number {
    if (t <= 0 || t >= 1) return 0;
    const rise = 0.12;
    if (t < rise) return Math.sin(((t / rise) * Math.PI) / 2);
    return (1 - (t - rise) / (1 - rise)) ** 2;
}

export interface WashTransition {
    from: string | null;
    to: string | null;
    progress: number;
    glow: number;
}

/**
 * The step clock of the wash: when `control` changes, fades from the previous key over WASH_FADE_MS and plays the
 * glow over GLOW_MS (also on first show). Reduced motion: an instant swap, no glow.
 */
export function useWashTransition(control: string | null, reducedMotion: boolean): WashTransition {
    const [state, setState] = useState<WashTransition>({ from: null, to: control, progress: 1, glow: 0 });
    const elapsed = useRef<number | null>(reducedMotion ? null : 0);
    if (control !== state.to) {
        // Adjust state during render on a new key (React's "storing information from previous renders").
        const from = state.progress >= 0.5 ? state.to : state.from;
        setState(reducedMotion ? { from: null, to: control, progress: 1, glow: 0 } : { from, to: control, progress: 0, glow: 0 });
        elapsed.current = reducedMotion ? null : 0;
    }
    useFrame((_, delta) => {
        if (elapsed.current === null) return;
        // Capped per frame, so a stall (shader compile, a hidden tab) does not skip the fade or the glow.
        elapsed.current += Math.min(delta, 0.05) * 1000;
        const ms = elapsed.current;
        const t = Math.min(ms / WASH_FADE_MS, 1);
        const progress = state.from ? t * t * (3 - 2 * t) : 1;
        const glow = glowEnvelope(ms / GLOW_MS);
        if (ms >= Math.max(WASH_FADE_MS, GLOW_MS)) {
            elapsed.current = null;
            setState((s) => ({ from: null, to: s.to, progress: 1, glow: 0 }));
            return;
        }
        setState((s) => ({ ...s, progress, glow }));
    });
    return state;
}

/** The wash following the current step's control key. */
export function StepWash({ painter, control, reducedMotion }: { painter: WashPainter; control: string | null; reducedMotion: boolean }) {
    const t = useWashTransition(control, reducedMotion);
    return <Wash painter={painter} from={t.from} to={t.to} progress={t.progress} glow={t.glow} />;
}
