// The trailer's detailed landmarks on the board (owner, 5 Dec: the trailer must not show a better board than the one at
// the link). Pure: which landmarks have a detailed model (public/landmarks, blender/build_detailed_landmarks.py), which
// devices load them and when (the camera comes near, or the step's framing or a close stop tours the landmark), the
// swap from the simple model (loaded, compiled, then a short crossfade), and a loader that fetches each model once.
// Landmarks.tsx draws it. The simple models stay the first view and the fallback.

import type { Action } from '../story/choreograph';
import type { LandmarkModel, LandmarkSite } from './landmarks';
import type { Tier } from './tier';

/** The landmarks the trailer's plates rebuilt (twdetail.py). Idlib's tower and the Omari mosque have no finer model. */
export const DETAILED_MODELS: readonly LandmarkModel[] = ['citadel', 'norias', 'clock', 'umayyad', 'saydnaya'];
export const hasDetail = (m: LandmarkModel) => DETAILED_MODELS.includes(m);
export const detailUrl = (m: LandmarkModel) => `./landmarks/${m}.glb`;

// ---------- who loads them ----------

/**
 * 'approach': any landmark the camera comes near (desktop GPUs, the high tier). 'toured': only a landmark a close stop is
 * at, once it holds (phones and weak GPUs, the low tier: one model at a time, when it fills the screen). 'off': the
 * simple models only (Save-Data).
 */
export type DetailMode = 'approach' | 'toured' | 'off';

/** The device's mode: `?detail=off|toured|approach` wins (tests, shots), then Save-Data, then the tier. */
export function detailMode({ tier, saveData = false, search = '' }: { tier: Tier; saveData?: boolean; search?: string }): DetailMode {
    const forced = new URLSearchParams(search).get('detail');
    if (forced === 'off' || forced === 'toured' || forced === 'approach') return forced;
    if (saveData) return 'off';
    return tier === 'high' ? 'approach' : 'toured';
}

// ---------- when ----------

/**
 * Camera nearer than this to a landmark's centre (and the landmark in view) wants the detailed model (world units). The
 * step views stand 25-120 from their target: a landmark (about 1.7 wide) at 45 is some 70 px tall on a 1080 px screen,
 * where the detail starts to tell; at 120 it is a 25 px mark.
 */
export const NEAR_DISTANCE = 45;
/** A close stop (a camera stop, the finale's tour, a searched place) comes this near... */
export const TOUR_DISTANCE = 30;
/** ...and looks at a point this near the landmark's centre (world units on the table). */
export const TOUR_RADIUS = 3;
/** A step's framing tours a landmark when its target falls within this share of its distance (or TOUR_RADIUS). */
const STEP_TARGET_SHARE = 0.25;

/** The camera's position and the point it looks at (CameraRig writes `focus` every frame), world units. */
export interface View {
    camera: [number, number, number];
    focus: [number, number, number];
}

/** Distance from the camera to the landmark's centre: over its site, half its height above its base. */
function cameraDistance(v: View, s: LandmarkSite, baseY: number): number {
    const [x, y, z] = v.camera;
    return Math.hypot(x - s.x, y - (baseY + s.def.height / 2), z - s.z);
}

/** Whether the camera is near enough to the landmark for its detail to show. */
export const nearLandmark = (v: View, s: LandmarkSite, baseY: number, reach = NEAR_DISTANCE) => cameraDistance(v, s, baseY) < reach;

/** Whether the view is a close stop on the landmark itself: close, and looking at it (not at a place beside it). */
export function touredByFocus(v: View, s: LandmarkSite, baseY: number): boolean {
    const [fx, , fz] = v.focus;
    return Math.hypot(fx - s.x, fz - s.z) < TOUR_RADIUS && cameraDistance(v, s, baseY) < TOUR_DISTANCE;
}

/**
 * Whether the step's camera framing is about the landmark: close (within NEAR_DISTANCE) with the landmark in the middle
 * of the frame. Known when the step starts, so the model is fetched while the camera is still flying there.
 */
export function touredByStep(actions: Action[], s: LandmarkSite, toWorld: (lon: number, lat: number) => [number, number]): boolean {
    const cam = actions.find((a) => a.type === 'camera');
    if (!cam || cam.type !== 'camera' || cam.distance > NEAR_DISTANCE) return false;
    const [tx, tz] = toWorld(cam.target[0], cam.target[1]);
    return Math.hypot(tx - s.x, tz - s.z) < Math.max(TOUR_RADIUS, STEP_TARGET_SHARE * cam.distance);
}

/**
 * Whether to fetch and show the detailed model now. `near` counts only while the landmark is `seen` (in the camera's
 * frustum): the whole country is about 40 units across, so a camera framing Aleppo at 25 is within reach of Hama too,
 * out of the frame below it. `toured` is a close stop the camera is at (touredByFocus), `framed` the step's framing
 * (touredByStep, known before the camera lands). The low tier counts only the close stop, once it has held
 * TOUR_DWELL_MS: a step framed on a landmark still shows the whole country on a portrait phone. The high tier loads on
 * the framing at once, and on a near view or a close stop once it has held NEAR_DWELL_MS (`nearMs`, `touredMs`: how
 * long each has held), so the camera flying past one landmark on its way to another fetches nothing.
 */
export function wantsDetail(
    mode: DetailMode,
    {
        near,
        seen,
        toured,
        framed = false,
        nearMs = Infinity,
        touredMs = Infinity,
    }: { near: boolean; seen: boolean; toured: boolean; framed?: boolean; nearMs?: number; touredMs?: number },
): boolean {
    if (mode === 'off') return false;
    if (mode === 'toured') return toured && touredMs >= TOUR_DWELL_MS;
    return framed || (near && seen && nearMs >= NEAR_DWELL_MS) || (toured && touredMs >= NEAR_DWELL_MS);
}

/** How long a near view must hold on the high tier (ms): longer than the camera takes to fly past a landmark. */
export const NEAR_DWELL_MS = 1000;

/**
 * The low tier fetches a toured landmark only once the tour has held this long (ms): a step's framing or a camera stop
 * (6 s) does; the finale's flyby (about 1.6 s a stop) would have the model arrive on a slow line as the camera leaves.
 */
export const TOUR_DWELL_MS = 1500;

// ---------- the swap ----------

/**
 * simple: only the simple model. loading: its file on the way. compiling: built, its shaders compiling off the frame
 * (renderer.compileAsync). fading: the two crossfaded (screen-door dither, so neither goes transparent and nothing sorts
 * wrong). detailed: the detailed model alone. failed: the simple model stays.
 */
export type SwapPhase = 'simple' | 'loading' | 'compiling' | 'fading' | 'detailed' | 'failed';
export interface SwapState {
    phase: SwapPhase;
    /** Clock (ms) the crossfade started. */
    fadeFrom: number;
}
/** How long the crossfade takes (ms). */
export const FADE_MS = 600;

export const swapStart = (): SwapState => ({ phase: 'simple', fadeFrom: 0 });
export const swapRequest = (s: SwapState): SwapState => (s.phase === 'simple' ? { ...s, phase: 'loading' } : s);
export const swapLoaded = (s: SwapState): SwapState => (s.phase === 'loading' ? { ...s, phase: 'compiling' } : s);
export const swapFailed = (s: SwapState): SwapState => (s.phase === 'loading' || s.phase === 'compiling' ? { ...s, phase: 'failed' } : s);
/** Compiled: the crossfade starts at `now` (with reduced motion the detailed model simply takes over). */
export const swapReady = (s: SwapState, now: number, reduced: boolean): SwapState =>
    s.phase === 'compiling' ? { phase: reduced ? 'detailed' : 'fading', fadeFrom: now } : s;
/** Ends the crossfade once FADE_MS have passed. */
export const swapTick = (s: SwapState, now: number): SwapState => (s.phase === 'fading' && now - s.fadeFrom >= FADE_MS ? { ...s, phase: 'detailed' } : s);

const ease = (k: number) => {
    const c = Math.min(Math.max(k, 0), 1);
    return c * c * (3 - 2 * c);
};

/** How much of each model shows at `now` (0 hidden, 1 whole); the two add up to one. */
export function swapMix(s: SwapState, now: number): { simple: number; detail: number } {
    if (s.phase === 'detailed') return { simple: 0, detail: 1 };
    if (s.phase !== 'fading') return { simple: 1, detail: 0 };
    const detail = ease((now - s.fadeFrom) / FADE_MS);
    return { simple: 1 - detail, detail };
}

// ---------- the loader ----------

/**
 * Fetches each landmark's detailed model once (`load` gets its URL; Landmarks.tsx passes three's GLTFLoader with the
 * meshopt decoder) and shares the promise. A failure resolves to null, once: the simple model stays, with no retries.
 */
export function detailLoader<T>(load: (url: string) => Promise<T>): (m: LandmarkModel) => Promise<T | null> {
    const cache = new Map<LandmarkModel, Promise<T | null>>();
    return (m) => {
        if (!hasDetail(m)) return Promise.resolve(null);
        let p = cache.get(m);
        if (!p) {
            p = load(detailUrl(m)).catch(() => null);
            cache.set(m, p);
        }
        return p;
    };
}
