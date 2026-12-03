// The control wash on the terrain (spec 5.1, 5.6): paints each step's snapshot once into a texture, cross-fades
// between two of them inside the terrain material and lights the edge of the ground taken.
//
// Two ways to drive it:
// - controlled: <Wash painter from to progress glow /> (keys into control.json; progress 0 = from, 1 = to;
//   glow 0..1 lights the gain of `to`). progress and glow may be numbers or refs ({ current }); refs are read every
//   frame without re-rendering. A director can run its own clock from a `wash` action and render this, calling
//   painter.prewarm(key) for the upcoming step so the change only swaps textures.
// - by step: <StepWash painter control next reducedMotion /> cross-fades over WASH_FADE_MS whenever `control` changes
//   and plays the gain glow over GLOW_MS; reduced motion swaps at once with no glow. It prewarms `next`.
//   useWashTransition is the same clock as a hook.
// React state changes only when the from/to keys change; the fade and glow run in refs and the uniforms are written
// in useFrame.

import { useFrame, useThree } from '@react-three/fiber';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, type MeshStandardMaterial, type Texture } from 'three';
import type { ControlFile, TerrainMeta } from '../data/types';
import type { CreateCanvas } from './basePaint';
import { setWash } from './terrainMaterial';
import type { HatchSpot } from './wash';
import { createWashPainter, type WashPainter } from './washPainter';

export type { WashPainter } from './washPainter';

export const WASH_FADE_MS = 1400;
export const GLOW_MS = 2600;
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

/**
 * The wash painter for this scene: `size` px wide for the wash, half that for the glow. Prewarmed textures are
 * uploaded to the GPU when idle (renderer.initTexture), so a step change neither paints nor uploads. `hatches` adds
 * Israeli-held spots (from `hatch` actions) to a key's wash; pass a stable object, as a new one repaints everything.
 */
export function useWashPainter(control: ControlFile, meta: TerrainMeta, size: number, hatches: Record<string, HatchSpot[]> = NO_HATCHES): WashPainter {
    const gl = useThree((s) => s.gl);
    const painter = useMemo(
        () => {
            const p = createWashPainter({
                control,
                meta,
                size,
                hatches,
                createCanvas: domCanvas,
                makeTexture: texture,
                upload: (t) => {
                    gl.initTexture(t);
                    document.body.dataset.washPaints = String(p.paints); // read by scripts/shot.mjs
                },
            });
            return p;
        },
        [control, meta, size, hatches, gl],
    );
    useEffect(() => () => painter.dispose(), [painter]);
    return painter;
}

type Value = number | RefObject<number>;
const read = (v: Value) => (typeof v === 'number' ? v : v.current);

export interface WashProps {
    painter: WashPainter;
    from: string | null;
    to: string | null;
    progress: Value;
    glow?: Value;
}

/** Controlled wash: shows `from` cross-faded into `to` at `progress`, the gain of `to` lit at `glow`. */
export function Wash({ painter, from, to, progress, glow = 0 }: WashProps) {
    const material = useContext(TerrainMaterialContext);
    const a = useMemo(() => (from ? painter.get(from) : null), [painter, from]);
    const b = useMemo(() => (to ? painter.get(to) : null), [painter, to]);
    const last = useRef({ p: NaN, g: NaN });
    const apply = () => {
        if (!material) return;
        const p = read(progress);
        const g = read(glow);
        setWash(material, { from: a?.wash ?? null, to: b?.wash ?? null, progress: p, glow: b?.glow ?? null, glowAmount: g });
        last.current = { p, g };
    };
    // New textures (or plain-number props) apply at once; ref values are picked up each frame below.
    useLayoutEffect(apply);
    useFrame(() => {
        if (read(progress) !== last.current.p || read(glow) !== last.current.g) apply();
    });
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
    /** 0..1, updated every frame without re-rendering. */
    progress: RefObject<number>;
    /** 0..1, updated every frame without re-rendering. */
    glow: RefObject<number>;
}

/**
 * The step clock of the wash: when `control` changes, fades from the previous key over WASH_FADE_MS and plays the
 * glow over GLOW_MS (also on first show). Reduced motion: an instant swap, no glow. Re-renders only on a key change
 * and once when the fade ends.
 */
export function useWashTransition(control: string | null, reducedMotion: boolean): WashTransition {
    const [keys, setKeys] = useState<{ from: string | null; to: string | null }>({ from: null, to: control });
    const progress = useRef(1);
    const glow = useRef(0);
    const elapsed = useRef<number | null>(reducedMotion ? null : 0);
    if (control !== keys.to) {
        // Adjust state during render on a new key (React's "storing information from previous renders"): fade from
        // whichever wash dominates now.
        const from = progress.current >= 0.5 ? keys.to : keys.from;
        if (reducedMotion) {
            setKeys({ from: null, to: control });
            progress.current = 1;
            glow.current = 0;
            elapsed.current = null;
        } else {
            setKeys({ from, to: control });
            progress.current = from ? 0 : 1;
            glow.current = 0;
            elapsed.current = 0;
        }
    }
    useFrame((_, delta) => {
        if (elapsed.current === null) return;
        // Capped per frame, so a stall (shader compile, a hidden tab) does not skip the fade or the glow.
        elapsed.current += Math.min(delta, 0.05) * 1000;
        const ms = elapsed.current;
        const t = Math.min(ms / WASH_FADE_MS, 1);
        progress.current = keys.from ? t * t * (3 - 2 * t) : 1;
        glow.current = glowEnvelope(ms / GLOW_MS);
        if (ms >= Math.max(WASH_FADE_MS, GLOW_MS)) {
            elapsed.current = null;
            progress.current = 1;
            glow.current = 0;
            if (keys.from) setKeys((k) => ({ from: null, to: k.to })); // let the old texture go
        }
    });
    return { from: keys.from, to: keys.to, progress, glow };
}

/** The wash following the current step's control key; paints `next` (the upcoming step's key) when idle. */
export function StepWash({ painter, control, next = null, reducedMotion }: { painter: WashPainter; control: string | null; next?: string | null; reducedMotion: boolean }) {
    const t = useWashTransition(control, reducedMotion);
    useEffect(() => {
        painter.prewarm(next);
    }, [painter, next]);
    return <Wash painter={painter} from={t.from} to={t.to} progress={t.progress} glow={t.glow} />;
}
