import { describe, expect, it, vi } from 'vitest';
import type { Action } from '../story/choreograph';
import {
    DETAILED_MODELS,
    detailLoader,
    detailMode,
    detailUrl,
    FADE_MS,
    hasDetail,
    nearLandmark,
    NEAR_DISTANCE,
    NEAR_DWELL_MS,
    swapFailed,
    swapLoaded,
    swapMix,
    swapReady,
    swapRequest,
    swapStart,
    swapTick,
    touredByFocus,
    touredByStep,
    TOUR_DISTANCE,
    TOUR_DWELL_MS,
    wantsDetail,
    type View,
} from './landmarkDetail';
import { LANDMARKS, type LandmarkSite } from './landmarks';

const site = (model: LandmarkSite['def']['model'], x = 10, z = -4): LandmarkSite => ({
    def: LANDMARKS.find((l) => l.model === model)!,
    lon: 37.16,
    lat: 36.2,
    x,
    z,
    litAt: 3,
});
const view = (camera: [number, number, number], focus: [number, number, number]): View => ({ camera, focus });

describe('which landmarks have a detailed model, and where it is', () => {
    it("the five the trailer rebuilt; Idlib's tower and the Omari mosque have none", () => {
        expect([...DETAILED_MODELS].sort()).toEqual(['citadel', 'clock', 'norias', 'saydnaya', 'umayyad']);
        expect(hasDetail('citadel')).toBe(true);
        expect(hasDetail('idlib')).toBe(false);
        expect(hasDetail('omari')).toBe(false);
    });
    it('public/landmarks/<model>.glb, beside the simple ones in public/models', () => {
        expect(detailUrl('citadel')).toBe('./landmarks/citadel.glb');
    });
});

describe('detailMode: the fallback by device', () => {
    it('high tier loads on approach; low tier (phones, weak GPUs) only the landmark being toured', () => {
        expect(detailMode({ tier: 'high' })).toBe('approach');
        expect(detailMode({ tier: 'low' })).toBe('toured');
    });
    it('Save-Data keeps the simple models on any device', () => {
        expect(detailMode({ tier: 'high', saveData: true })).toBe('off');
        expect(detailMode({ tier: 'low', saveData: true })).toBe('off');
    });
    it('?detail= wins (tests, shots): off, toured, approach; anything else is ignored', () => {
        expect(detailMode({ tier: 'high', search: '?day=3&detail=off' })).toBe('off');
        expect(detailMode({ tier: 'low', search: '?detail=approach' })).toBe('approach');
        expect(detailMode({ tier: 'high', saveData: true, search: '?detail=toured' })).toBe('toured');
        expect(detailMode({ tier: 'high', search: '?detail=yes' })).toBe('approach');
    });
});

describe('the distance trigger', () => {
    const s = site('citadel');
    const baseY = 0.4;
    it('near when the camera is within NEAR_DISTANCE of the landmark (its centre, half its height up)', () => {
        const cy = baseY + s.def.height / 2;
        expect(nearLandmark(view([s.x, cy + 30, s.z + 30], [s.x, 0, s.z]), s, baseY)).toBe(true);
        expect(nearLandmark(view([s.x, cy + NEAR_DISTANCE * 0.71, s.z + NEAR_DISTANCE * 0.71], [s.x, 0, s.z]), s, baseY)).toBe(false);
        // The whole country's view (distance 120) never asks for it.
        expect(nearLandmark(view([0, 85, 85], [0, 0, 0]), s, baseY)).toBe(false);
    });
    it('a custom reach', () => {
        expect(nearLandmark(view([s.x, 20, s.z], [s.x, 0, s.z]), s, baseY, 10)).toBe(false);
        expect(nearLandmark(view([s.x, 20, s.z], [s.x, 0, s.z]), s, baseY, 25)).toBe(true);
    });
    it('toured by the view: a close stop that looks at the landmark itself (camera stops, the finale, a search)', () => {
        expect(touredByFocus(view([s.x, 14, s.z + 14], [s.x + 0.5, baseY, s.z - 0.5]), s, baseY)).toBe(true);
        // Close, but looking at a place a few units off: the landmark is at the frame's edge.
        expect(touredByFocus(view([s.x + 6, 14, s.z + 14], [s.x + 6, baseY, s.z]), s, baseY)).toBe(false);
        // Looking at it from the step distance: not a tour.
        expect(touredByFocus(view([s.x, TOUR_DISTANCE, s.z + TOUR_DISTANCE], [s.x, baseY, s.z]), s, baseY)).toBe(false);
    });
    it("toured by the step: its camera framing is close and the landmark is in the middle of it (fetch before the flight lands)", () => {
        const at = (lon: number, lat: number): [number, number] => [lon * 10, -lat * 10];
        const cam = (target: [number, number], distance: number): Action => ({ type: 'camera', at: 0, dur: 2000, target, distance });
        const here = { ...s, lon: 1, lat: 0.4, x: 10, z: -4 };
        expect(touredByStep([cam([1.05, 0.42], 30)], here, at)).toBe(true);
        expect(touredByStep([cam([1, 0.4], 120)], here, at)).toBe(false);
        expect(touredByStep([cam([2, 0.4], 30)], here, at)).toBe(false);
        expect(touredByStep([], here, at)).toBe(false);
    });
    it('wantsDetail by mode', () => {
        expect(wantsDetail('approach', { near: true, seen: true, toured: false })).toBe(true);
        expect(wantsDetail('approach', { near: false, seen: true, toured: true })).toBe(true);
        expect(wantsDetail('approach', { near: false, seen: true, toured: false })).toBe(false);
        expect(wantsDetail('toured', { near: true, seen: true, toured: false })).toBe(false);
        expect(wantsDetail('toured', { near: false, seen: true, toured: true })).toBe(true);
        expect(wantsDetail('off', { near: true, seen: true, toured: true })).toBe(false);
    });
    it('near counts only while the landmark is in view: the whole country spans about 40 units, so a camera over Aleppo is within reach of Hama, under the frame', () => {
        expect(wantsDetail('approach', { near: true, seen: false, toured: false })).toBe(false);
        expect(wantsDetail('approach', { near: false, seen: false, toured: true })).toBe(true);
    });
    it("on the low tier a tour must hold TOUR_DWELL_MS first: a camera stop (6 s) loads its landmark, the finale's flyby (about 1.6 s a stop) does not", () => {
        expect(wantsDetail('toured', { near: true, seen: true, toured: true, touredMs: TOUR_DWELL_MS - 100 })).toBe(false);
        expect(wantsDetail('toured', { near: true, seen: true, toured: true, touredMs: TOUR_DWELL_MS })).toBe(true);
        expect(wantsDetail('approach', { near: false, seen: false, toured: true, touredMs: NEAR_DWELL_MS })).toBe(true);
    });
    it('on the high tier a near view must hold NEAR_DWELL_MS: the camera flying past a landmark on its way to another fetches nothing', () => {
        expect(wantsDetail('approach', { near: true, seen: true, toured: false, nearMs: NEAR_DWELL_MS - 100 })).toBe(false);
        expect(wantsDetail('approach', { near: true, seen: true, toured: false, nearMs: NEAR_DWELL_MS })).toBe(true);
        expect(wantsDetail('approach', { near: false, seen: false, toured: true, touredMs: 0, nearMs: 0 })).toBe(false);
        expect(wantsDetail('approach', { near: false, seen: false, toured: true, touredMs: NEAR_DWELL_MS, nearMs: 0 })).toBe(true);
        // The step's framing is known before the flight: it fetches at once.
        expect(wantsDetail('approach', { near: false, seen: false, toured: false, framed: true, nearMs: 0 })).toBe(true);
    });
    it("the step's framing loads ahead on the high tier only: on a portrait phone that framing still shows the whole country", () => {
        expect(wantsDetail('approach', { near: false, seen: false, toured: false, framed: true })).toBe(true);
        expect(wantsDetail('toured', { near: false, seen: true, toured: false, framed: true, touredMs: 99999 })).toBe(false);
        expect(wantsDetail('toured', { near: true, seen: true, toured: true, framed: true, touredMs: 99999 })).toBe(true);
    });
});

describe('the swap: simple first, the detailed one crossfaded in once loaded and compiled', () => {
    it('shows only the simple model until the detailed one is ready', () => {
        let s = swapStart();
        expect(swapMix(s, 0)).toEqual({ simple: 1, detail: 0 });
        s = swapRequest(s);
        expect(s.phase).toBe('loading');
        expect(swapMix(s, 100)).toEqual({ simple: 1, detail: 0 });
        s = swapLoaded(s);
        expect(s.phase).toBe('compiling');
        expect(swapMix(s, 200)).toEqual({ simple: 1, detail: 0 });
    });
    it('a request is made once: a second one, or one after a failure, changes nothing', () => {
        const s = swapRequest(swapStart());
        expect(swapRequest(s)).toBe(s);
        const f = swapFailed(s);
        expect(f.phase).toBe('failed');
        expect(swapRequest(f)).toBe(f);
        expect(swapMix(f, 5000)).toEqual({ simple: 1, detail: 0 });
    });
    it('crossfades over FADE_MS, the two always adding up to one, then keeps the detailed model alone', () => {
        let s = swapReady(swapLoaded(swapRequest(swapStart())), 1000, false);
        expect(s.phase).toBe('fading');
        const a = swapMix(s, 1000);
        expect(a.detail).toBeCloseTo(0, 5);
        const mid = swapMix(s, 1000 + FADE_MS / 2);
        expect(mid.detail).toBeGreaterThan(0.3);
        expect(mid.detail).toBeLessThan(0.7);
        expect(mid.simple + mid.detail).toBeCloseTo(1, 5);
        expect(swapTick(s, 1000 + FADE_MS / 2).phase).toBe('fading');
        s = swapTick(s, 1000 + FADE_MS);
        expect(s.phase).toBe('detailed');
        expect(swapMix(s, 99999)).toEqual({ simple: 0, detail: 1 });
    });
    it('with reduced motion it swaps at once', () => {
        const s = swapReady(swapLoaded(swapRequest(swapStart())), 1000, true);
        expect(s.phase).toBe('detailed');
        expect(swapMix(s, 1000)).toEqual({ simple: 0, detail: 1 });
    });
    it('ready only from compiling (a stale callback changes nothing)', () => {
        const s = swapStart();
        expect(swapReady(s, 0, false)).toBe(s);
        expect(swapLoaded(s)).toBe(s);
    });
});

describe('detailLoader: one fetch per model, failures fall back to the simple model', () => {
    it('loads each model once and shares the promise', async () => {
        const load = vi.fn(async (url: string) => ({ url }));
        const get = detailLoader(load);
        const [a, b] = await Promise.all([get('citadel'), get('citadel')]);
        expect(a).toEqual({ url: './landmarks/citadel.glb' });
        expect(b).toBe(a);
        await get('clock');
        expect(load).toHaveBeenCalledTimes(2);
    });
    it('a failed fetch resolves to null, once (no retry storm), and never throws', async () => {
        const load = vi.fn(async () => {
            throw new Error('offline');
        });
        const get = detailLoader(load);
        await expect(get('umayyad')).resolves.toBeNull();
        await expect(get('umayyad')).resolves.toBeNull();
        expect(load).toHaveBeenCalledTimes(1);
    });
    it('refuses a landmark without a detailed model, without fetching', async () => {
        const load = vi.fn(async () => ({}));
        await expect(detailLoader(load)('idlib')).resolves.toBeNull();
        expect(load).not.toHaveBeenCalled();
    });
});
