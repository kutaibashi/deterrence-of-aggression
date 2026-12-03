// Performance tiers (spec 5.7). High: desktop GPUs, full particles and post. Low: phones, weak or software GPUs and
// small-memory devices, a third of the particles and no post. Picked once at start from the GL renderer string, and
// dropped to low at runtime when the frame rate stays under 40 fps for 3 s.

import { useRef, useState } from 'react';

export type Tier = 'high' | 'low';

/** Software rasterisers and old mobile GPUs (Mali-4xx, Adreno 3xx-5xx). */
const WEAK_GPU = /SwiftShader|llvmpipe|Mali-4|Adreno \(TM\) [3-5]/;

export interface TierProbe {
    gpuRenderer: string;
    /** navigator.deviceMemory (GB), when the browser gives it. */
    deviceMemory?: number;
    mobile: boolean;
}

export function pickTier({ gpuRenderer, deviceMemory, mobile }: TierProbe): Tier {
    if (mobile) return 'low';
    if (WEAK_GPU.test(gpuRenderer)) return 'low';
    if (deviceMemory !== undefined && deviceMemory <= 4) return 'low';
    return 'high';
}

export const DOWNGRADE_FPS = 40;
export const DOWNGRADE_HOLD_MS = 3000;

export interface DowngradeWatch {
    /** One frame-rate reading over a window of `windowMs`; true once low (and from then on). */
    sample(fps: number, windowMs: number): boolean;
    /** Frames were skipped (hidden tab, a stall): the slow spell so far no longer counts. */
    reset(): void;
}

/**
 * A latch fed with frame-rate windows: true once the windows under 40 fps add up to 3 s in a row, and true from then
 * on. Only the time inside those windows counts (never wall-clock time across a hidden tab); a window at or above
 * 40 fps, or a reset, starts the count again.
 */
export function downgradeWatch(minFps = DOWNGRADE_FPS, holdMs = DOWNGRADE_HOLD_MS): DowngradeWatch {
    let slowMs = 0;
    let low = false;
    return {
        sample(fps, windowMs) {
            if (low) return true;
            if (fps >= minFps) slowMs = 0;
            else slowMs += windowMs;
            if (slowMs >= holdMs) low = true;
            return low;
        },
        reset() {
            slowMs = 0;
        },
    };
}

/** A stable watch for a component, and whether it has dropped to low (state, set once). */
export function useTierDowngrade(): { low: boolean; watch: DowngradeWatch } {
    const [low, setLow] = useState(false);
    const watch = useRef<DowngradeWatch | null>(null);
    if (!watch.current) {
        const w = downgradeWatch();
        watch.current = {
            sample(fps, ms) {
                const l = w.sample(fps, ms);
                if (l) setLow(true);
                return l;
            },
            reset: () => w.reset(),
        };
    }
    return { low, watch: watch.current };
}

/** The browser's tier: `?tier=low|high` wins (tests, shots); otherwise probed from the GPU, memory and device. */
export function detectTier(search = window.location.search): Tier {
    const forced = new URLSearchParams(search).get('tier');
    if (forced === 'low' || forced === 'high') return forced;
    return pickTier(probe());
}

function probe(): TierProbe {
    let gpuRenderer = '';
    try {
        const canvas = document.createElement('canvas');
        const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
        if (gl) {
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            gpuRenderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
            gl.getExtension('WEBGL_lose_context')?.loseContext();
        }
    } catch {
        /* no WebGL: the page's fallback handles it (Task 11) */
    }
    const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean } };
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const small = Math.min(window.screen.width, window.screen.height) < 900;
    // A small touch screen counts as a phone too (iPadOS and some Android browsers send a desktop user agent).
    const touch = coarse || navigator.maxTouchPoints > 0;
    const mobile = nav.userAgentData?.mobile === true || /Mobi|Android|iPhone|iPad/.test(navigator.userAgent) || (touch && small);
    return { gpuRenderer, deviceMemory: nav.deviceMemory, mobile };
}
