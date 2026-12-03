// Paints and caches the wash textures of control keys (see wash.ts). Kept free of React and the DOM so node tests can
// run it with @napi-rs/canvas: the canvas factory, the texture maker and the idle scheduler are passed in.

import type { Texture } from 'three';
import type { ControlFile, TerrainMeta } from '../data/types';
import type { CreateCanvas } from './basePaint';
import { paintGlow, paintWash, type HatchSpot } from './wash';

/** Most jump targets (e.g. the timeline's day starts) kept warm at once; the page caps its warm list at this. */
export const WARM_MAX = 4;
/** Painted keys kept besides the two on show (the fade's from and to): the warm targets, the next and the previous step. */
const CACHE = WARM_MAX + 2;

export interface WashTextures {
    wash: Texture;
    glow: Texture | null;
}

export interface WashPainter {
    /** Textures of a control key, painted now unless already cached (or prewarmed). Null for a key with no snapshot. */
    get(key: string): WashTextures | null;
    /**
     * Paints a key ahead of time, when the browser is idle, so a later get() only swaps textures. Resolves when the
     * key is painted (at once when it is cached, unknown or empty).
     */
    prewarm(key: string | null | undefined): Promise<void>;
    /** Milliseconds the last paint took (wash + glow, canvas commands only). */
    lastPaintMs: number;
    /** Number of paints so far (for tests and the shot log). */
    paints: number;
    dispose(): void;
}

export type Schedule = (fn: () => void) => void;

/** requestIdleCallback where there is one, else a short timeout. */
export const idle: Schedule = (fn) => {
    const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(fn, { timeout: 500 });
    else setTimeout(fn, 50);
};

export interface WashPainterOptions {
    control: ControlFile;
    meta: TerrainMeta;
    /** Wash width in px; the glow is half. */
    size: number;
    createCanvas: CreateCanvas;
    /** Wraps a canvas in a texture (`mipmaps` for the wash, not the glow). */
    makeTexture: (canvas: HTMLCanvasElement, mipmaps: boolean) => Texture;
    /** Called with each new texture after a prewarm, e.g. renderer.initTexture, to upload it before it is needed. */
    upload?: (t: Texture) => void;
    /** Israeli-held spots from `hatch` actions, by control key. */
    hatches?: Record<string, HatchSpot[]>;
    schedule?: Schedule;
}

export function createWashPainter({ control, meta, size, createCanvas, makeTexture, upload, hatches = {}, schedule = idle }: WashPainterOptions): WashPainter {
    const cache = new Map<string, WashTextures>();
    const pending = new Map<string, Promise<void>>();
    let disposed = false;
    const free = (e: WashTextures) => {
        e.wash.dispose();
        e.glow?.dispose();
    };
    const paint = (key: string): WashTextures | null => {
        const snapshot = control[key];
        if (!snapshot) return null;
        const t0 = performance.now();
        const washCanvas = paintWash(snapshot, meta, size, createCanvas, hatches[key]);
        const glowCanvas = paintGlow(snapshot, meta, size / 2, createCanvas);
        p.lastPaintMs = performance.now() - t0;
        p.paints++;
        const entry = { wash: makeTexture(washCanvas, true), glow: glowCanvas ? makeTexture(glowCanvas, false) : null };
        cache.set(key, entry);
        while (cache.size > CACHE + 2) {
            const [oldKey, old] = cache.entries().next().value!;
            cache.delete(oldKey);
            free(old);
        }
        return entry;
    };
    const p: WashPainter = {
        lastPaintMs: 0,
        paints: 0,
        get(key) {
            const hit = cache.get(key);
            if (hit) {
                cache.delete(key);
                cache.set(key, hit); // most recent last
                return hit;
            }
            return paint(key);
        },
        prewarm(key) {
            if (!key || cache.has(key) || !control[key]) return Promise.resolve();
            const waiting = pending.get(key);
            if (waiting) return waiting;
            const done = new Promise<void>((resolve) => {
                schedule(() => {
                    pending.delete(key);
                    if (!disposed && !cache.has(key)) {
                        const e = paint(key);
                        if (e && upload) {
                            upload(e.wash);
                            if (e.glow) upload(e.glow);
                        }
                    }
                    resolve();
                });
            });
            pending.set(key, done);
            return done;
        },
        dispose() {
            disposed = true;
            for (const e of cache.values()) free(e);
            cache.clear();
        },
    };
    return p;
}
