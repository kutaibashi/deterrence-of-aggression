// The regime's collapse (spec 6.1 item 2, accepted by the owner): on a withdrawal a regime column pulls back from
// the place before the attackers arrive, toward a sourced retreat point or else the nearest ground the regime still
// holds away from them; and at a base that fell without a fight the data can say equipment was left behind.
//
// The two data fields are new and optional (another builder adds them with their sources). They are read only
// through the two helpers in fields.ts, so a rename is a one-line change; absent means the feature is off.

import type { Actor, GeoPlace, GeoStep, LonLat } from '../data/types';
import { retreatTarget } from './fields';
import type { PositionEntry } from './positions';
export { leftEquipment, retreatTarget } from './fields';
import { km, retreatRoute, type GroundAt } from './routes';

// ---------- retreat columns ----------

/** At most this many retreat columns in one step; places closer than SAME_KM to one already chosen share it. */
const MAX_RETREATS = 3;
const SAME_KM = 15;

export interface RetreatPlan {
    place: GeoPlace;
    path: LonLat[];
}

/**
 * The regime's retreats in a step: from each place it gave up by withdrawal (and held when the step began), a route
 * on its own ground to the retreat point, or to its nearest ground left at the step's end away from the attackers.
 * No retreat where it has no ground left within reach.
 */
export function retreatPlans(step: GeoStep, start: GroundAt, end: GroundAt): RetreatPlan[] {
    const out: RetreatPlan[] = [];
    for (const p of step.places) {
        if (out.length >= MAX_RETREATS) break;
        if (p.how !== 'withdrawal' || p.capture === false || p.actor === 'regime' || p.actor === 'idf') continue;
        const at: LonLat = [p.lon, p.lat];
        if (start(...at) !== 'regime') continue;
        if (out.some((r) => km([r.place.lon, r.place.lat], at) < SAME_KM)) continue;
        const path = retreatRoute(at, p.actor as Actor, start, end, retreatTarget(p));
        if (path) out.push({ place: p, path });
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
    const n = 1 + Math.floor(hash01(e.id, 1) * 3);
    return SPOTS[e.kind].slice(0, n).map((s, i) => {
        const mag = (8 + hash01(e.id, 10 + i) * 22) * (Math.PI / 180);
        const skew = hash01(e.id, 20 + i) < 0.5 ? -mag : mag;
        return { kind: s.kind, x: s.x, z: s.z, heading: s.heading + skew, skew, fromSwitch: index === t.index };
    });
}
