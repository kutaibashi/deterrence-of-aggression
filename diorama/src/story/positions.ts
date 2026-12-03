// The fixed positions on the table (spec 5.2): regime bases and airbases, from the places of kind 'base' / 'airport'
// across all days. Each stands from the start, held by whoever held it before the battle (regime unless a snapshot
// says otherwise), and changes hands at the step that captures it: lights out, and burnt when it was fought for
// (not when the fight was quiet). Israel never gets a position (spec 5.3.1). Pure; no three.js.

import type { Actor, ControlFile, GeoDay, How, MultiPolygon, Snapshot } from '../data/types';
import { leftEquipment } from './fields';

export type PositionKind = 'base' | 'airport';

export interface Position {
    /** Stable id: the first name the position was listed under. */
    id: string;
    nameAr: string;
    lon: number;
    lat: number;
    kind: PositionKind;
    actor: Actor;
    /** Lamps on: still held by its first holder. */
    lit: boolean;
    /** Taken by fighting (how 'fought', not quiet). */
    burnt: boolean;
}

export interface PositionEntry {
    id: string;
    nameAr: string;
    lon: number;
    lat: number;
    kind: PositionKind;
    /** Holder before the battle. */
    holder: Actor;
    /** The capture, if any: flat step index, new holder and how. */
    /** abandoned: the data says the regime left equipment there (collapse.leftEquipment). */
    taken: { index: number; actor: Actor; how: How; quiet: boolean; abandoned?: true } | null;
}

export type HolderAt = (lon: number, lat: number) => Actor | null;

export interface PositionOptions {
    /** Holder before the battle (default: regime). */
    holderAt?: HolderAt;
    /**
     * The control snapshots. A position no place ever captures (only marked, like Jabal Zayn al-Abidin) is taken at
     * the first step whose snapshot shows another holder at its location.
     */
    control?: ControlFile;
}

/**
 * Not military positions, though the data marks them with kind 'base': Saydnaya is the regime's prison, freed on
 * 8 Dec; a base model with a tank and a gun there would misrepresent it.
 */
const NOT_A_POSITION = ['صيدنايا'];

/** Two listings closer than this are one position (Aleppo International shares Nayrab's runway). */
const SAME_KM = 3;
const KM_PER_DEG = 111.32;

function km(lon1: number, lat1: number, lon2: number, lat2: number): number {
    const dx = (lon1 - lon2) * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180)) * KM_PER_DEG;
    return Math.hypot(dx, (lat1 - lat2) * KM_PER_DEG);
}

function inRing(lon: number, lat: number, ring: number[][]): boolean {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const pi = ring[i];
        const pj = ring[j];
        const yi = pi[1];
        const yj = pj[1];
        if (yi > lat !== yj > lat && lon < ((pj[0] - pi[0]) * (lat - yi)) / (yj - yi) + pi[0]) inside = !inside;
    }
    return inside;
}

/** Bounding box [west, south, east, north] of each outer ring, so a point far from a polygon skips its edges. */
const boxes = new WeakMap<number[][], [number, number, number, number]>();
function boxOf(ring: number[][]): [number, number, number, number] {
    let b = boxes.get(ring);
    if (!b) {
        b = [Infinity, Infinity, -Infinity, -Infinity];
        for (const [x, y] of ring) {
            if (x < b[0]) b[0] = x;
            if (y < b[1]) b[1] = y;
            if (x > b[2]) b[2] = x;
            if (y > b[3]) b[3] = y;
        }
        boxes.set(ring, b);
    }
    return b;
}

export function inMulti(lon: number, lat: number, mp: MultiPolygon | undefined): boolean {
    if (!mp) return false;
    for (const poly of mp) {
        if (poly.length === 0) continue;
        const b = boxOf(poly[0]);
        if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
        if (!inRing(lon, lat, poly[0])) continue;
        let hole = false;
        for (let h = 1; h < poly.length && !hole; h++) hole = inRing(lon, lat, poly[h]);
        if (!hole) return true;
    }
    return false;
}

/** Who holds a point in a control snapshot (null outside every area). Minor holders are tested before the regime. */
export function snapshotHolder(snapshot: Snapshot | undefined): HolderAt {
    const order: Actor[] = ['sdf', 'sfa', 'isis', 'idf', 'liberated', 'regime'];
    const layers = order.map((a) => [a, snapshot?.[a]] as const).filter(([, mp]) => mp && mp.length);
    return (lon, lat) => {
        for (const [a, mp] of layers) if (inMulti(lon, lat, mp)) return a;
        return null;
    };
}

const timelines = new WeakMap<GeoDay[], Map<HolderAt | undefined, Map<ControlFile | undefined, PositionEntry[]>>>();

/** Every position across all days with its first holder and its capture (memoised per days, holderAt and control). */
export function positionTimeline(days: GeoDay[], { holderAt, control }: PositionOptions = {}): PositionEntry[] {
    let byHolder = timelines.get(days);
    if (!byHolder) timelines.set(days, (byHolder = new Map()));
    let byControl = byHolder.get(holderAt);
    if (!byControl) byHolder.set(holderAt, (byControl = new Map()));
    const hit = byControl.get(control);
    if (hit) return hit;

    const entries: PositionEntry[] = [];
    let index = 0;
    for (const d of days) {
        for (const step of d.steps) {
            for (const p of step.places) {
                if (p.kind !== 'base' && p.kind !== 'airport') continue;
                if (NOT_A_POSITION.some((n) => p.nameAr.includes(n))) continue;
                let e = entries.find((x) => km(x.lon, x.lat, p.lon, p.lat) < SAME_KM);
                if (!e) {
                    e = { id: p.nameAr, nameAr: p.nameAr, lon: p.lon, lat: p.lat, kind: p.kind, holder: holderAt?.(p.lon, p.lat) ?? 'regime', taken: null };
                    entries.push(e);
                }
                if (!e.taken && p.capture !== false && p.actor !== e.holder) {
                    e.taken = { index, actor: p.actor, how: p.how ?? 'entered', quiet: !!p.quiet, ...(leftEquipment(p) ? { abandoned: true as const } : {}) };
                }
            }
            index++;
        }
    }
    if (control) {
        // Positions no place captures change hands with the ground around them.
        const steps = days.flatMap((d) => d.steps);
        const holders = new Map<string, HolderAt>();
        for (const e of entries) {
            if (e.taken) continue;
            for (let i = 0; i < steps.length && !e.taken; i++) {
                const key = steps[i].control;
                let h = holders.get(key);
                if (!h) holders.set(key, (h = snapshotHolder(control[key])));
                const now = h(e.lon, e.lat);
                if (now && now !== e.holder) e.taken = { index: i, actor: now, how: 'entered', quiet: true };
            }
        }
    }
    byControl.set(control, entries);
    return entries;
}

/** One timeline entry as it stands once the step at flat `index` has played; null when it is not drawn (idf). */
export function positionState(e: PositionEntry, index: number): Position | null {
    const taken = e.taken && index >= e.taken.index ? e.taken : null;
    const actor = taken ? taken.actor : e.holder;
    if (actor === 'idf') return null;
    return {
        id: e.id,
        nameAr: e.nameAr,
        lon: e.lon,
        lat: e.lat,
        kind: e.kind,
        actor,
        lit: !taken,
        burnt: !!taken && taken.how === 'fought' && !taken.quiet,
    };
}

/** The bases and airbases standing once the step at flat `index` has played. */
export function positionsAt(days: GeoDay[], index: number, options?: PositionOptions): Position[] {
    return positionTimeline(days, options)
        .map((e) => positionState(e, index))
        .filter((p): p is Position => p !== null);
}
