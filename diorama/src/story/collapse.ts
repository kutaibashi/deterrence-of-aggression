// The regime's collapse (spec 6.1 item 2, accepted by the owner): where it gave up a place (by withdrawal, or wherever
// the data gives a sourced point it pulled back to) a regime column pulls back before the attackers arrive, toward
// that point or else the nearest ground the regime still holds away from them; and where the data says equipment
// was abandoned (a base, or a city such as Aleppo) a few pieces stay behind.
//
// The two data fields are new and optional (another builder adds them with their sources). They are read only
// through the two helpers in fields.ts, so a rename is a one-line change; absent means the feature is off.

import type { Actor, GeoDay, GeoPlace, GeoStep, LonLat } from '../data/types';
import { leftEquipment, retreatTarget } from './fields';
import type { PositionEntry } from './positions';
export { leftEquipment, retreatTarget } from './fields';
import { km, retreatRoute, type GroundAt } from './routes';

// ---------- retreat columns ----------

/** At most this many retreat columns in one step; places closer than SAME_KM to one already chosen share it. */
const MAX_RETREATS = 3;
const SAME_KM = 15;
/**
 * The longest retreat drawn, km. A sourced point farther than that (Deir ez-Zor to Damascus is 400 km) is still the
 * heading, but the column is shown for the first RETREAT_SHOW_KM of the way and leaves the view: across the whole
 * country in under three seconds it would read as a streak, not a column.
 */
export const RETREAT_SHOW_KM = 120;
/** How far inside the board's edge a sourced point beyond it is put, degrees. */
const EDGE_IN = 0.01;

/** Board extent [west, south, east, north] in degrees (TerrainMeta.bbox). */
export type Bbox = [number, number, number, number];

export interface RetreatPlan {
    place: GeoPlace;
    path: LonLat[];
}

/**
 * The regime's retreats in a step: from each place it gave up (held when the step began, and taken by withdrawal or
 * with a sourced retreat point) a route on its own ground to the sourced point (clamped to the board; it may lie
 * abroad), or else to its nearest ground left at the step's end away from the attackers. Sourced places go first.
 * No retreat where it has no ground left within reach.
 */
export function retreatPlans(step: GeoStep, start: GroundAt, end: GroundAt, bbox?: Bbox): RetreatPlan[] {
    const out: RetreatPlan[] = [];
    const given = step.places.filter(
        (p) => (p.how === 'withdrawal' || retreatTarget(p) !== null) && p.capture !== false && p.actor !== 'regime' && p.actor !== 'idf',
    );
    given.sort((a, b) => Number(retreatTarget(b) !== null) - Number(retreatTarget(a) !== null));
    for (const p of given) {
        if (out.length >= MAX_RETREATS) break;
        const at: LonLat = [p.lon, p.lat];
        if (start(...at) !== 'regime') continue;
        if (out.some((r) => km([r.place.lon, r.place.lat], at) < SAME_KM)) continue;
        let to = retreatTarget(p);
        if (to && bbox) to = [Math.min(bbox[2] - EDGE_IN, Math.max(bbox[0] + EDGE_IN, to[0])), Math.min(bbox[3] - EDGE_IN, Math.max(bbox[1] + EDGE_IN, to[1]))];
        const path = retreatRoute(at, p.actor as Actor, start, end, to);
        if (path) out.push({ place: p, path: cut(path, RETREAT_SHOW_KM) });
    }
    return out;
}

/** The first `maxKm` of a path. */
function cut(path: LonLat[], maxKm: number): LonLat[] {
    const out: LonLat[] = [path[0]];
    let left = maxKm;
    for (let k = 1; k < path.length; k++) {
        const d = km(path[k - 1], path[k]);
        if (d >= left) {
            const f = left / d;
            out.push([path[k - 1][0] + (path[k][0] - path[k - 1][0]) * f, path[k - 1][1] + (path[k][1] - path[k - 1][1]) * f]);
            return out;
        }
        out.push(path[k]);
        left -= d;
    }
    return out;
}

// ---------- equipment left behind ----------

export interface AbandonedPiece {
    kind: 'tank' | 'gun';
    /** Where it stands in its pad's frame (x across, z along the pad's +Z), just outside the pad. */
    x: number;
    z: number;
    /** Heading of its +Z in the pad's frame (radians; 0 = the pad's +Z), skew included. */
    heading: number;
    /** How far it is turned off square (radians). */
    skew: number;
    /** True on the capture step: it is left when the place changes hands (the lights-out cue), not before. */
    fromSwitch: boolean;
}

/** Spots beside each kind of pad, in its frame: two by the front corners, a gun behind (pad extents in layout.ts). */
const SPOTS: Record<'base' | 'airport', { kind: AbandonedPiece['kind']; x: number; z: number; heading: number }[]> = {
    base: [
        { kind: 'tank', x: -1.0, z: 0.3, heading: 0.2 },
        { kind: 'gun', x: 0.1, z: -1.05, heading: Math.PI },
        { kind: 'tank', x: 1.0, z: 0.2, heading: -0.25 },
    ],
    airport: [
        { kind: 'tank', x: -1.0, z: 0.9, heading: -Math.PI / 2 },
        { kind: 'gun', x: -1.05, z: -0.3, heading: -Math.PI / 2 },
        { kind: 'tank', x: -1.0, z: -1.25, heading: -Math.PI / 2 + 0.3 },
    ],
};

/** Deterministic hash of a string to 0..1 (per salt). */
function hash01(s: string, salt: number): number {
    let h = 2166136261 ^ salt;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return ((h >>> 0) % 100000) / 100000;
}

/**
 * The regime's vehicles and guns left at a position once the step at flat `index` has played: only where the data
 * says equipment was abandoned at its capture, from that step on; one to three pieces, each turned 8 to 30 degrees
 * off square (left where they stood, not parked), the same ones every time.
 */
export function abandonedAt(e: PositionEntry, index: number): AbandonedPiece[] {
    const t = e.taken;
    if (!t || !t.abandoned || index < t.index) return [];
    return pieces(e.id, SPOTS[e.kind], index === t.index);
}

function pieces(id: string, spots: (typeof SPOTS)['base'], fromSwitch: boolean): AbandonedPiece[] {
    const n = 1 + Math.floor(hash01(id, 1) * 3);
    return spots.slice(0, n).map((s, i) => {
        const mag = (8 + hash01(id, 10 + i) * 22) * (Math.PI / 180);
        const skew = hash01(id, 20 + i) < 0.5 ? -mag : mag;
        return { kind: s.kind, x: s.x, z: s.z, heading: s.heading + skew, skew, fromSwitch };
    });
}

/** A city or town (not a drawn position) where the data says the regime abandoned equipment when it fell. */
export interface LeftInTown {
    id: string;
    nameAr: string;
    lon: number;
    lat: number;
    /** Flat index of the step it fell in. */
    index: number;
}

/** Spots around a city's pin, in world units with +Z north-ish (no pad to sit beside): off the pin and its label. */
const TOWN_SPOTS: (typeof SPOTS)['base'] = [
    { kind: 'tank', x: -0.5, z: -0.35, heading: 0.5 },
    { kind: 'gun', x: 0.45, z: -0.45, heading: 2.7 },
    { kind: 'tank', x: 0.15, z: -0.7, heading: -0.6 },
];

/** Every city or town marked abandoned in the data (first capture only), in step order. */
export function townsLeft(days: GeoDay[]): LeftInTown[] {
    const out: LeftInTown[] = [];
    days.flatMap((d) => d.steps).forEach((step, index) => {
        for (const p of step.places) {
            if (p.kind === 'base' || p.kind === 'airport' || !leftEquipment(p) || p.capture === false || p.actor === 'regime') continue;
            if (out.some((t) => t.nameAr === p.nameAr)) continue;
            out.push({ id: `left:${p.nameAr}`, nameAr: p.nameAr, lon: p.lon, lat: p.lat, index });
        }
    });
    return out;
}

/** The pieces left at a town once the step at flat `index` has played (frame: x east, z south, world units). */
export function townPiecesAt(t: LeftInTown, index: number): AbandonedPiece[] {
    return index < t.index ? [] : pieces(t.id, TOWN_SPOTS, index === t.index);
}
