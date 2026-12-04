// The celebrations when a whole city is freed (owner, 4 Dec: "when a whole city is liberated, Aleppo, Homs..."):
// which steps celebrate (found in the data), when the party starts on the step's clock, how the flag rises, the crowd
// cheers and the glow settles, where the people stand (never on a landmark, a pad or the equipment left in the
// city), where the city's flag stands and where the fireworks go up. Also the finale's tour of the lit landmarks.
// Pure: no three.js or React, so it is tested in node (Celebrations.tsx draws it).

import type { GeoDay } from '../data/types';
import { finaleFlagAt, finaleSchedule } from '../story/finale';
import { clearOfLandmarks, type LandmarkSite } from './landmarks';

export type CelebrationSize = 'capital' | 'major' | 'minor';

export interface Celebration {
    /** Flat index of the step the city is wholly freed. */
    index: number;
    stepId: string;
    city: string;
    lon: number;
    lat: number;
    size: CelebrationSize;
}

/** The capital: the biggest party, and the finale's last stop. */
export const CAPITAL = 'دمشق';
/** The basemap ranks a city's party takes (1: the four largest cities; 2: the other governorate centres). */
const MAX_RANK = 2;

/**
 * The cities that celebrate, in the order they were freed: each governorate centre of the basemap (rank 1 and 2) at
 * the first step that has it as a city captured by the liberating forces. So Aleppo (d3s7, not its day-6 mention),
 * Hama, Daraa, Homs and Damascus, and also Suwayda, Quneitra, Latakia and Tartus; not Deir ez-Zor (the SDF took it
 * from the regime), not Idlib (free before the battle), not towns. Damascus is the capital; the four largest cities
 * (rank 1) and any with a landmark are major; the rest minor (a smaller crowd). Placed at the basemap's pin.
 */
export function celebrations(days: GeoDay[], cities: { nameAr: string; rank?: number; lon?: number; lat?: number }[], landmarkPlaces: string[] = ['حلب', 'حماة', 'حمص', 'دمشق', 'درعا']): Celebration[] {
    const rank = new Map(cities.map((c) => [c.nameAr.trim(), c.rank ?? 9]));
    const pin = new Map(cities.map((c) => [c.nameAr.trim(), c]));
    // A step's `celebrate` (the announcement) decides its city's party, wherever the city's ground flips.
    const announced = new Set(days.flatMap((d) => d.steps.flatMap((s) => (s.celebrate ? [s.celebrate.trim()] : []))));
    const seen = new Set<string>();
    const out: Celebration[] = [];
    const party = (index: number, stepId: string, name: string, lon: number, lat: number) => {
        const r = rank.get(name);
        if (r === undefined || r > MAX_RANK || seen.has(name)) return;
        seen.add(name);
        const size: CelebrationSize = name === CAPITAL ? 'capital' : r === 1 || landmarkPlaces.includes(name) ? 'major' : 'minor';
        // Where the basemap pins the city (its landmark stands there), else where the step puts it.
        const at = pin.get(name);
        out.push({ index, stepId, city: name, lon: at?.lon ?? lon, lat: at?.lat ?? lat, size });
    };
    let index = 0;
    for (const d of days)
        for (const step of d.steps) {
            if (step.celebrate) {
                const name = step.celebrate.trim();
                const p = step.places.find((q) => q.nameAr.trim() === name);
                party(index, step.id, name, p?.lon ?? NaN, p?.lat ?? NaN);
            }
            for (const p of step.places) {
                const name = p.nameAr.trim();
                if (p.kind !== 'city' || p.capture === false || p.actor !== 'liberated' || announced.has(name)) continue;
                party(index, step.id, name, p.lon, p.lat);
            }
            index++;
        }
    return out;
}

/** The sound bus's size of a party. */
export const soundSize = (s: CelebrationSize): 'city' | 'capital' => (s === 'capital' ? 'capital' : 'city');

// ---------- timing (ms, from the party's start) ----------

export const PARTY = {
    /** After the step's switch cue (the city changes hands, its landmark lights over a second). */
    delay: 800,
    /** The people come out over this (staggered), then walk to their places. */
    appear: 700,
    walk: { min: 900, max: 1400 },
    /** The city's flag goes up. */
    hoist: { at: 150, dur: 2400 },
    /** The crowd cheers (jumps, flags waved), then settles into standing over `settle`. */
    cheer: { from: 1000, to: 5400, settle: 1200 },
    /** The warm glow on the ground: up by `peak`, held, then down to `rest`, the calm lasting sign. */
    glow: { peak: 700, hold: 3600, fall: 2600, rest: 0.28 },
    /** Fireworks go up across this window. */
    shells: { from: 500, live: 5600 },
} as const;

/** Scene clock values: before the finale starts (nothing yet), after it (everything settled), long ago (a flag up). */
export const WAITING = -1e12;
export const DONE = 1e12;
export const LONG_AGO = -1e9;

/** Where the party starts on its step's clock. */
export const partyStart = (switchAt: number) => switchAt + PARTY.delay;

const clamp01 = (k: number) => Math.min(Math.max(k, 0), 1);
const ease = (k: number) => {
    const c = clamp01(k);
    return c * c * (3 - 2 * c);
};

/** How far up its mast the city's flag is, `local` ms after it starts (still: up at once). */
export function hoistLevel(local: number, still: boolean): number {
    if (local < 0) return 0;
    if (still) return 1;
    return ease((local - PARTY.hoist.at) / PARTY.hoist.dur);
}

/** How hard the crowd cheers (0 standing, 1 jumping), `local` ms after the party starts. */
export function cheerLevel(local: number, still: boolean): number {
    const c = PARTY.cheer;
    if (still || local < 0) return 0;
    // Warming up over the last 400 ms before `from`, as the first people reach their places.
    if (local < c.from) return ease((local - c.from + 400) / 400);
    if (local < c.to) return 1;
    return 1 - ease((local - c.to) / c.settle);
}

/** The warm glow round the city, `local` ms after the party starts. */
export function partyGlow(local: number, still: boolean): number {
    const g = PARTY.glow;
    if (local < 0) return 0;
    if (still) return g.rest;
    if (local < g.peak) return ease(local / g.peak);
    if (local < g.peak + g.hold) return 1;
    return 1 - (1 - g.rest) * ease((local - g.peak - g.hold) / g.fall);
}

/** People in a city's crowd; the low tier draws a third. */
export function crowdCount(size: CelebrationSize, low: boolean): number {
    const n = { capital: 66, major: 40, minor: 22 }[size];
    return low ? Math.round(n / 3) : n;
}

/** Fireworks over a city on its step, and in the finale. */
const SHELLS: Record<CelebrationSize, { live: number; finale: number }> = {
    capital: { live: 16, finale: 18 },
    major: { live: 6, finale: 3 },
    minor: { live: 3, finale: 1 },
};
/** Shells' spread round the city's centre (world units). */
export const SHELL_SPREAD: Record<CelebrationSize, number> = { capital: 1.4, major: 0.9, minor: 0.6 };

export interface CityParty {
    /** Clock time the city's flag starts up (LONG_AGO: already up), or null: no flag. */
    flagAt: number | null;
    /** Clock time the people come out, or null: no crowd. */
    partyAt: number | null;
    /** Fireworks going up from the party's start. */
    shells: number;
}

export interface FinaleTourStop {
    place: string;
    lon: number;
    lat: number;
    /** The date (YYYY-MM-DD) of the step its place was freed, or null when the data never shows it taken. */
    date: string | null;
}

export interface FinaleTour {
    stops: FinaleTourStop[];
    capital: FinaleTourStop | null;
}

/**
 * The finale's camera tour: every landmark (landmarks.ts LANDMARKS, so a new one joins), in the order its place was
 * freed (one never taken in the data, free before the battle, first), the capital last. Each stop carries the date
 * of the step its place was freed.
 */
export function finaleTour(sites: LandmarkSite[], days: GeoDay[]): FinaleTour {
    const dates = days.flatMap((d) => d.steps.map(() => d.date));
    const toStop = (s: LandmarkSite): FinaleTourStop => ({ place: s.def.place, lon: s.lon, lat: s.lat, date: s.litAt === null ? null : (dates[s.litAt] ?? null) });
    const order = [...sites].sort((a, b) => (a.litAt ?? -1) - (b.litAt ?? -1));
    const capital = order.find((s) => s.def.place === CAPITAL);
    return { stops: order.filter((s) => s !== capital).map(toStop), capital: capital ? toStop(capital) : null };
}

/**
 * What each celebrating city does at flat step `index` (the list's order):
 * - on a step: the city freed on it parties from its switch cue (flag, crowd, fireworks); a city freed before flies
 *   its flag only (the calm lasting sign); a city not yet freed, nothing;
 * - on the memorial (the finale): every flag rises in the order the cities were freed (finaleFlagAt); a landmark
 *   city's people come out as the camera flies to it, Damascus's as the camera reaches the capital, the other
 *   cities' with their flag.
 */
export function cityParties({ list, index, memorial, switchAt, tour }: { list: Celebration[]; index: number; memorial: boolean; switchAt: (c: Celebration) => number; tour?: FinaleTour }): CityParty[] {
    if (!memorial)
        return list.map((c) => {
            if (c.index > index) return { flagAt: null, partyAt: null, shells: 0 };
            if (c.index < index) return { flagAt: LONG_AGO, partyAt: null, shells: 0 };
            const at = partyStart(switchAt(c));
            return { flagAt: at, partyAt: at, shells: SHELLS[c.size].live };
        });
    const sched = finaleSchedule(tour?.stops.length ?? 0);
    return list.map((c, k) => {
        const flagAt = finaleFlagAt(k, list.length);
        const stop = tour?.stops.findIndex((s) => s.place === c.city) ?? -1;
        let partyAt = flagAt;
        if (c.city === CAPITAL) partyAt = sched.capital.arriveAt - 1200;
        else if (stop >= 0) partyAt = sched.stops[stop].arriveAt - 1500;
        return { flagAt, partyAt, shells: SHELLS[c.size].finale };
    });
}

// ---------- where things stand ----------

/** A round patch the crowd keeps off (a pad, the equipment left in a city, a pin), world units. */
export interface Avoid {
    x: number;
    z: number;
    r: number;
}

export interface CrowdSpot {
    x: number;
    z: number;
    /** Where the person comes out (nearer the city's heart, off the landmark). */
    fromX: number;
    fromZ: number;
    /** Facing (radians about y; 0 faces +z, the viewer's side). */
    yaw: number;
    /** 0..1, for the person's colours, timing and step. */
    seed: number;
}

/** 0..1 noise from integers (as fxPlans' hash01). */
export function hash3(a: number, b: number, c: number): number {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return s - Math.floor(s);
}

/** Closest two people may stand, and how far past a landmark's footprint they keep. */
const PERSON_GAP = 0.11;
const LANDMARK_MARGIN = 0.06;
/** People behind a landmark (smaller z) are hidden by it: they stand there only when the front is full. */
const BEHIND_COST = 1.2;

/**
 * `n` places round a city's centre for its crowd: on a sunflower spiral, jittered, never on a landmark (LANDMARK_MARGIN
 * clear), never inside an `avoid` patch, at least PERSON_GAP apart; the nearest first, the viewer's side (+z) before
 * the far side, so they gather close round the landmark where the camera sees them. Each comes out from nearer the
 * centre, just off the landmark, and faces the viewer's side, turned a little toward the city (a crowd turned to
 * the camera, as people face one in a square). The same for the same seed.
 */
export function crowdSpots({ x, z, n, sites, avoid, seed }: { x: number; z: number; n: number; sites: LandmarkSite[]; avoid: Avoid[]; seed: number }): CrowdSpot[] {
    if (n <= 0) return [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    const cand: { x: number; z: number; cost: number; k: number }[] = [];
    const step = PERSON_GAP * 1.05;
    for (let k = 0; k < 2400; k++) {
        const r = step * Math.sqrt(k + 0.5) * 0.62;
        if (r > 3.1) break;
        const a = k * golden + seed;
        const j = (hash3(seed, k, 1) - 0.5) * step * 0.35;
        const px = x + Math.cos(a) * r + j;
        const pz = z + Math.sin(a) * r + (hash3(seed, k, 2) - 0.5) * step * 0.35;
        const [cx, cz] = clearOfLandmarks(px, pz, sites, LANDMARK_MARGIN);
        if (cx !== px || cz !== pz) continue;
        if (avoid.some((v) => Math.hypot(px - v.x, pz - v.z) < v.r)) continue;
        const behind = pz < z - 0.15 ? BEHIND_COST : 0;
        cand.push({ x: px, z: pz, cost: Math.hypot(px - x, pz - z) + behind, k });
    }
    cand.sort((a, b) => a.cost - b.cost);
    const out: CrowdSpot[] = [];
    for (const c of cand) {
        if (out.length >= n) break;
        if (out.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < PERSON_GAP)) continue;
        // Comes out from 40% nearer the centre, kept off the landmark.
        const [fx, fz] = clearOfLandmarks(c.x + (x - c.x) * 0.4, c.z + (z - c.z) * 0.4, sites, 0);
        const s = hash3(seed, c.k, 3);
        const from = Math.hypot(fx - x, fz - z) <= Math.hypot(c.x - x, c.z - z) ? [fx, fz] : [c.x, c.z];
        out.push({ x: c.x, z: c.z, fromX: from[0], fromZ: from[1], yaw: (s - 0.5) * 1.3 + (c.x < x ? 0.25 : -0.25), seed: s });
    }
    return out;
}

/**
 * Where the city's own flag stands: just behind its landmark, toward the right (the flag flies over the landmark's
 * back, seen from the viewer's side), clear of it; a city without a landmark has it beside its pin. Pushed out of any
 * `avoid` patch.
 */
export function flagSpot(x: number, z: number, sites: LandmarkSite[], avoid: Avoid[]): [number, number] {
    const site = sites.find((s) => Math.hypot(s.x - x, s.z - z) < 0.05);
    let px = site ? x + site.def.rect.maxX * 0.45 : x + 0.28;
    let pz = site ? z + site.def.rect.minZ - 0.22 : z - 0.3;
    [px, pz] = clearOfLandmarks(px, pz, sites, LANDMARK_MARGIN);
    for (const v of avoid) {
        const d = Math.hypot(px - v.x, pz - v.z);
        if (d >= v.r || d < 1e-6) continue;
        px = v.x + ((px - v.x) / d) * v.r;
        pz = v.z + ((pz - v.z) / d) * v.r;
    }
    return [px, pz];
}

/** How far toward the viewer (+z) the shells burst from the city's centre. */
export const SHELL_FORWARD = 1.0;

export interface Shell {
    /** Launch time (ms from the party's start). */
    at: number;
    /** Where it bursts: over (x, z), h above the ground there, its stars flying out to radius r. */
    x: number;
    z: number;
    h: number;
    r: number;
    /** 0 warm gold, 1 white, 2 green, 3 red (the flag's colours as accents only). */
    hue: 0 | 1 | 2 | 3;
}

/**
 * `count` shells going up between `from` and `to` (ms from the party's start), each bursting over a point within
 * `spread` of the city's centre: mostly warm gold and white, a few in the flag's green and red. The same for a seed.
 */
export function fireworkShells({ x, z, count, from, to, seed, spread }: { x: number; z: number; count: number; from: number; to: number; seed: number; spread: number }): Shell[] {
    return Array.from({ length: count }, (_, i) => {
        const k = count === 1 ? 0 : i / (count - 1);
        const at = from + (to - from) * Math.min(Math.max(k + (hash3(seed, i, 11) - 0.5) * (0.6 / Math.max(count, 1)), 0), 1);
        const a = hash3(seed, i, 12) * Math.PI * 2;
        const r = Math.sqrt(hash3(seed, i, 13)) * spread;
        const u = hash3(seed, i, 14);
        const hue = (u < 0.45 ? 0 : u < 0.72 ? 1 : u < 0.86 ? 2 : 3) as Shell['hue'];
        // Bursting a little toward the viewer (+z), so they open over the city on screen rather than over what lies behind.
        return { at, x: x + Math.cos(a) * r, z: z + Math.sin(a) * r * 0.6 + SHELL_FORWARD, h: 1.6 + hash3(seed, i, 15) * 0.7, r: 0.7 + hash3(seed, i, 16) * 0.5, hue };
    });
}
