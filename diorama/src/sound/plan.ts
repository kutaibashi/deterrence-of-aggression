// The pure side of the optional sound's living voices (no audio here, tested in node): how many drones are in the air
// and where the nearest is heard, when a drone tips into its dive, how many tracer lanes fire and the bursts of small
// arms they make (thinned so that a front full of tracers never stacks into noise), a limiter for voices that would
// pile up in one instant, and the timed plans of the celebrations: a freed city, the capital, and the final page.

import { DIVE } from '../scene/flight';
import { GAIN } from './cues';

/** A small seeded generator (mulberry32): the same seed plays the same scene. */
export function seeded(seed: number): () => number {
    let a = seed >>> 0 || 0x9e3779b9;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** At most `n` voices let through in any `windowMs` (ms or any unit, as long as it is the same as `now`'s). */
export function limiter(n: number, windowMs: number): (now: number) => boolean {
    const times: number[] = [];
    return (now) => {
        while (times.length && times[0] <= now - windowMs) times.shift();
        if (times.length >= n) return false;
        times.push(now);
        return true;
    };
}

// ---------- drones ----------

interface Flight {
    at: number;
    dur: number;
}

/** Drones between take-off and impact at clock t (ms). */
export function airborne(drones: Flight[], t: number): number {
    let n = 0;
    for (const d of drones) if (t > d.at && t < d.at + d.dur) n++;
    return n;
}

/** How long after its time a dive may still be heard: a jump past it plays nothing (as cues.ts LATE_MS). */
const LATE_MS = 250;

/** The dives that begin between `from` and `to` (ms): each drone tips over at the start of its last DIVE share. */
export function divesBetween(drones: Flight[], from: number, to: number): number {
    let n = 0;
    for (const d of drones) {
        const s = d.at + d.dur * (1 - DIVE);
        if (s > from && s <= to && to - s <= LATE_MS) n++;
    }
    return n;
}

/** A dive's length at the drones' usual flight (choreograph: 3000 ms), for the whine to rise into the impact. */
export const DIVE_S = (3000 * DIVE) / 1000;

/** The shared buzz's gain for n drones in the air: nothing for none, by the square root, to its ceiling at 3. */
export function droneGain(n: number): number {
    if (n <= 0) return 0;
    return GAIN.drone * Math.min(1, Math.sqrt(n / 3));
}

/** Camera distances (world units) heard as near and as far: the orbit's own limits (CameraRig ORBIT_LIMITS). */
const EAR_NEAR = 25;
const EAR_FAR = 120;

type V3 = [number, number, number];

/** Where the nearest drone is heard from the camera: near 1 at EAR_NEAR or closer, 0 at EAR_FAR; pan by its side. */
export function droneEar(drones: V3[], cam: V3, right: V3): { near: number; pan: number } {
    let best = Infinity;
    let pan = 0;
    for (const p of drones) {
        const v = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]];
        const d = Math.hypot(v[0], v[1], v[2]);
        if (d >= best) continue;
        best = d;
        const side = (v[0] * right[0] + v[1] * right[1] + v[2] * right[2]) / Math.max(d, 1e-6);
        pan = Math.min(1, Math.max(-1, side * 1.4));
    }
    if (best === Infinity) return { near: 0, pan: 0 };
    return { near: Math.min(1, Math.max(0, (EAR_FAR - best) / (EAR_FAR - EAR_NEAR))), pan };
}

// ---------- small arms ----------

/** Tracer lanes firing at clock t (ms). */
export function firingLanes(windows: { at: number; dur: number; lanes: number }[], t: number): number {
    let n = 0;
    for (const w of windows) if (t >= w.at && t < w.at + w.dur) n += w.lanes;
    return n;
}

/** The most bursts started in a second, and the least time between two starts (s). */
export const BURST_CAP_PER_S = 4;
export const MIN_BURST_GAP_S = 0.12;

export interface Burst {
    /** Start (s, the caller's time base). */
    at: number;
    rounds: number;
    /** Rounds per second. */
    rate: number;
    pan: number;
    /** 0 the nearest layer, 1 the farthest. */
    far: number;
}

/**
 * The bursts starting in [from, to) (s) for this many lanes firing, continuing from `state.next` (the next start,
 * kept between calls so successive windows join). The rate grows with the square root of the lanes, held under
 * BURST_CAP_PER_S; more lanes also widen the front across the stereo field and bring a nearer layer in.
 */
export function burstsBetween(lanes: number, from: number, to: number, rand: () => number, state: { next: number }): Burst[] {
    if (lanes <= 0) {
        state.next = 0;
        return [];
    }
    const rate = Math.min(BURST_CAP_PER_S * 0.75, 0.7 * Math.sqrt(lanes));
    if (state.next < from) state.next = from + rand() * 0.4;
    const out: Burst[] = [];
    const width = Math.min(1, 0.35 + lanes / 40);
    const reach = Math.min(0.75, 0.25 + lanes / 60);
    while (state.next < to) {
        const kind = rand();
        // A rifle's short burst, a machine gun's longer one, or a single shot or two.
        const [rounds, rps] = kind < 0.55 ? [2 + Math.floor(rand() * 5), 9 + rand() * 3] : kind < 0.8 ? [5 + Math.floor(rand() * 5), 11 + rand() * 2] : [1 + Math.floor(rand() * 2), 3 + rand() * 2];
        out.push({ at: state.next, rounds, rate: rps, pan: (rand() * 2 - 1) * width, far: 1 - rand() * reach });
        state.next += Math.max(MIN_BURST_GAP_S, -Math.log(1 - rand()) / rate);
    }
    return out;
}

// ---------- celebrations ----------

export interface PlanItem {
    /** Start, s from the scene's start. */
    at: number;
    voice: 'crowd' | 'ulul' | 'horn' | 'shots' | 'distant' | 'bell' | 'toll' | 'fireworks' | 'clock';
    /** 0..1 of the voice's own GAIN. */
    level: number;
    pan: number;
    /** Length (s) where the voice has one: a crowd swell, an ululation, a bell's tolling, a spell of fireworks. */
    dur?: number;
    /** A crowd that stays on (a quiet bed) until the page changes. */
    hold?: boolean;
    /** Celebratory gunfire: rounds in the burst (1 a single shot), rounds a second, and distance (0 near .. 1 far). */
    rounds?: number;
    rate?: number;
    far?: number;
    /** A variant (horn pattern, toll, fireworks spell), picked from the seed. */
    v?: number;
}

/** Times spread over [a, b], denser in the middle when `peak` (the mean of two draws). */
const when = (r: () => number, a: number, b: number, peak = false) => a + (b - a) * (peak ? (r() + r()) / 2 : r());

function scatter(r: () => number, voice: PlanItem['voice'], count: number, a: number, b: number, lo: number, hi: number, dur?: [number, number], peak = false): PlanItem[] {
    return Array.from({ length: count }, () => ({
        at: when(r, a, b, peak),
        voice,
        level: lo + (hi - lo) * r(),
        pan: (r() * 2 - 1) * 0.85,
        ...(dur ? { dur: dur[0] + (dur[1] - dur[0]) * r() } : {}),
        v: Math.floor(r() * 1000),
    }));
}

const sorted = (p: PlanItem[]) => p.sort((x, y) => x.at - y.at);

/** Celebratory gunfire's ceiling: at most this many bursts start in a second, never closer than the gap (s). */
export const SHOTS_PER_S = 3;
export const SHOTS_GAP_S = 0.25;

/**
 * Gunfire fired in the air for joy, between `a` and `b` s: `count` bursts of 3 to 12 rounds and some single shots,
 * across the stereo field, mostly far and some at mid distance; denser at the swell (`swell`, s) and thinning out
 * towards the end; held under SHOTS_PER_S and SHOTS_GAP_S so it never turns into noise.
 */
export function gunfire(r: () => number, count: number, a: number, b: number, swell: number): PlanItem[] {
    // A triangular spread peaking at the swell.
    const m = Math.min(Math.max((swell - a) / (b - a), 0), 1);
    // Stratified draws (one in each 1/count of the spread, jittered), so even a few bursts keep its shape.
    const draw = (i: number) => {
        const u = (i + 0.2 + 0.6 * r()) / count;
        const k = u < m ? Math.sqrt(u * m) : 1 - Math.sqrt((1 - u) * (1 - m));
        return a + (b - a) * k;
    };
    const times = Array.from({ length: count }, (_, i) => draw(i)).sort((x, y) => x - y);
    const kept: number[] = [];
    for (let t of times) {
        if (kept.length) t = Math.max(t, kept[kept.length - 1] + SHOTS_GAP_S);
        while (kept.filter((k) => k > t - 1).length >= SHOTS_PER_S) t = kept[kept.length - SHOTS_PER_S] + 1;
        if (t > b) break;
        kept.push(t);
    }
    return kept.map((at) => {
        const single = r() < 0.25;
        const mid = r() < 0.25;
        return {
            at,
            voice: 'shots' as const,
            level: 0.55 + 0.45 * r(),
            pan: (r() * 2 - 1) * 0.95,
            rounds: single ? 1 : 3 + Math.floor(r() * 10),
            rate: 8 + r() * 4,
            far: mid ? 0.45 + r() * 0.25 : 0.7 + r() * 0.25,
            v: Math.floor(r() * 1000),
        };
    });
}

/** The distant layer's least gap between two guns (s): each far recording rolls on for seconds in its echo. */
export const DISTANT_GAP_S = 1;

/**
 * The distant layer of a celebration's gunfire, between `a` and `b` s: `count` guns far across the city (far 0.9 to
 * 1), each a burst or a single shot rolling off the hills, spread evenly over the whole span (one in each 1/count of
 * it, jittered: never a metronome) and across the stereo field, at least DISTANT_GAP_S apart.
 */
export function distantGunfire(r: () => number, count: number, a: number, b: number): PlanItem[] {
    const out: PlanItem[] = [];
    for (let i = 0; i < count; i++) {
        let at = a + ((b - a) * (i + 0.1 + 0.8 * r())) / count;
        if (out.length) at = Math.max(at, out[out.length - 1].at + DISTANT_GAP_S);
        if (at > b) break;
        out.push({
            at,
            voice: 'distant',
            level: 0.6 + 0.4 * r(),
            pan: (r() * 2 - 1) * 0.9,
            rounds: r() < 0.4 ? 1 : 3 + Math.floor(r() * 8),
            far: 0.9 + 0.1 * r(),
            v: Math.floor(r() * 1000),
        });
    }
    return out;
}

/**
 * When a toll's strikes fall (s from its start) over `dur` s: one bell, struck every 2.5 to 4 s, the way a single
 * church bell tolls far off (never a peal of several bells, which the synthesised bells made into clashing pianos).
 */
export function tollTimes(dur: number, v: number): number[] {
    const r = seeded(v * 2654435761);
    const out: number[] = [];
    for (let t = 0; t < dur; t += 2.5 + 1.5 * r()) out.push(t);
    return out;
}

/**
 * A freed city's people come out: a distant crowd swelling, ululation (زغاريد) from here and there, car horns, a few
 * bursts fired in the air for joy, far off and nearer. The capital: larger, longer, with a church bell tolling slowly far off.
 */
export function celebrationPlan(size: 'city' | 'capital', seed: number): PlanItem[] {
    const r = seeded(seed * 7919 + (size === 'capital' ? 17 : 3));
    if (size === 'city') {
        return sorted([
            { at: 0, voice: 'crowd', level: 0.9, pan: 0, dur: 14, v: 1 },
            ...scatter(r, 'ulul', 3, 1.5, 10, 0.6, 1, [1.8, 3]),
            ...scatter(r, 'horn', 4, 2, 11.5, 0.5, 0.9),
            ...gunfire(r, 10, 1.5, 12, 5),
            ...distantGunfire(r, 4, 1, 12.5),
            // Fireworks while the city's shells fly (celebrate.ts PARTY.shells: from 0.5 s to 5.6 s of the party).
            { at: 0.1, voice: 'fireworks', level: 0.8, pan: (r() * 2 - 1) * 0.3, dur: 5.5, v: Math.floor(r() * 1000) },
        ]);
    }
    return sorted([
        { at: 0, voice: 'crowd', level: 0.85, pan: 0, dur: 22, v: 2 },
        { at: 1.5, voice: 'crowd', level: 0.5, pan: 0.4, dur: 18, v: 3 },
        { at: 3, voice: 'toll', level: 0.6, pan: -0.35, dur: 13, v: 1 },
        ...scatter(r, 'ulul', 7, 1, 18, 0.6, 1, [1.8, 3.2]),
        ...scatter(r, 'horn', 8, 1.5, 19, 0.5, 1),
        ...gunfire(r, 18, 1.5, 20, 8),
        ...distantGunfire(r, 7, 1, 20.5),
        { at: 0.1, voice: 'fireworks', level: 1, pan: -0.15, dur: 5.5, v: Math.floor(r() * 1000) },
        { at: 2.2, voice: 'fireworks', level: 0.7, pan: 0.35, dur: 6, v: Math.floor(r() * 1000) },
    ]);
}

/**
 * The final page: the morning in Damascus. One bell far off, struck twice (Idlib's clock tower answers as the camera
 * reaches it: core.ts), then the city rising: the bell tolling slowly from across the city, the crowd swelling to its
 * height in the middle, ululation and horns everywhere, gunfire in the air for joy; then it settles into
 * a quiet crowd that stays while the page is open.
 */
export function finalePlan(seed: number): PlanItem[] {
    const r = seeded(seed * 104729 + 11);
    const S = 45;
    return sorted([
        { at: 0, voice: 'bell', level: 0.55, pan: -0.3, v: 0 },
        { at: 0.5, voice: 'crowd', level: 0.9, pan: 0, dur: S, v: 4 },
        { at: 3.5, voice: 'bell', level: 0.6, pan: -0.3, v: 0 },
        { at: 9, voice: 'toll', level: 0.65, pan: -0.35, dur: 26, v: 1 },
        { at: 9, voice: 'crowd', level: 0.55, pan: -0.45, dur: 30, v: 5 },
        { at: 11, voice: 'crowd', level: 0.55, pan: 0.45, dur: 28, v: 6 },
        ...scatter(r, 'ulul', 14, 5, S - 6, 0.55, 1, [1.8, 3.4], true),
        ...scatter(r, 'horn', 14, 5, S - 5, 0.45, 1, undefined, true),
        ...gunfire(r, 30, 6, S - 6, S / 2),
        ...distantGunfire(r, 12, 5, S - 4),
        { at: S - 6, voice: 'crowd', level: 0.4, pan: 0, dur: 12, hold: true, v: 7 },
        // Fireworks over the cities the camera passes, then over Damascus (story/finale.ts: the tour and the capital).
        { at: 7, voice: 'fireworks', level: 0.6, pan: 0.3, dur: 7, v: Math.floor(r() * 1000) },
        { at: 15.5, voice: 'fireworks', level: 1, pan: -0.1, dur: 9, v: Math.floor(r() * 1000) },
    ]);
}

/** When the finale's camera reaches Idlib's clock tower, for its bell (story/finale.ts, light enough for the page shell). */
export { idlibBellAt } from '../story/finale';
