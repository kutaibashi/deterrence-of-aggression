// What the optional sound plays in a step, worked out from the step's own plan (no audio here, tested in node): distant
// thuds for the sourced strikes (as only sourced strikes are drawn), one short chime when the step frees a city, a cell
// door when it frees Saydnaya prison, and how loud the shared engine rumble (and the motorcycles at the head of the
// liberating columns) are for the columns on the move. Also the gain staging: everything quiet.

import type { EventKind, GeoStep } from '../data/types';
import type { Action } from '../story/choreograph';
import { APPROACH_MS, impactCues, switchAt } from '../scene/plans';
import type { SoundEvent } from './bus';

/**
 * Peak gains (0..1, before the master). The master is low; the room tone sits under everything; a thud is the loudest
 * voice, and at its weight it is still a distant one.
 */
export const GAIN = {
    master: 0.32,
    room: 0.05,
    click: 0.16,
    thud: 0.6,
    rumble: 0.14,
    /** The motorcycles riding at the head of the liberating columns, under the rumble. */
    moto: 0.06,
    chime: 0.2,
    /** A distant burst of small arms (each round's peak). */
    shot: 0.32,
    /** The recorded far firefight looped low under the fighting's bursts (at its fullest, with many lanes firing). */
    gunbed: 0.1,
    /** A far gun or rocket launch. */
    launch: 0.3,
    /** A jet's roar at its closest. */
    jet: 0.16,
    /** The drones' buzz at its ceiling, and a dive's whine at impact. */
    drone: 0.06,
    dive: 0.16,
    /** The celebrations: the crowd at its swell, ululation, horns, shots in the air, bells. */
    crowd: 0.9,
    ulul: 0.2,
    horn: 0.05,
    // Gunfire in the air for joy (each round of a burst): clearly heard, still some 7 LU under the crowd at mid distance.
    festive: 0.3,
    bell: 0.36,
    /** Fireworks over a freed city, far off. */
    fireworks: 0.3,
    /** Saydnaya's cell door, and the bell of Idlib's clock tower: single real sounds, heard from across the valley. */
    door: 0.3,
    clock: 0.3,
} as const;

export type SoundCue =
    | { kind: 'thud'; at: number; weight: number; strike?: EventKind }
    | { kind: 'chime'; at: number }
    | { kind: 'launch'; at: number; rocket: boolean }
    | { kind: 'jet'; at: number }
    | { kind: 'door'; at: number };

/** A shell's flight from its far-off gun to the target, and the jet's approach (as drawn: plans.ts). */
export const SHELL_FLIGHT_MS = 1500;

/** Thuds per strike, as the impact effect draws its hits: a drone one, an air strike two bombs, shelling a salvo. */
const THUDS: Record<EventKind, { n: number; gap: number; weight: number }> = {
    drone: { n: 1, gap: 0, weight: 0.55 },
    airstrike: { n: 2, gap: 180, weight: 0.9 },
    shelling: { n: 3, gap: 260, weight: 0.7 },
    raid: { n: 1, gap: 0, weight: 0.4 },
};

export function thudsOf(kind: EventKind, at: number): { at: number; weight: number }[] {
    const t = THUDS[kind];
    // Each later one a little softer, as a salvo walks away.
    return Array.from({ length: t.n }, (_, i) => ({ at: at + i * t.gap, weight: t.weight * (1 - i * 0.12) }));
}

/** When a step's freeing of a city is heard: at its lights-out or burn-out cue, else the default switch time. */
const CITY_CUE_KM = 3;
const DEFAULT_SWITCH_AT = 3600;
const km = (a: [number, number], b: [number, number]) => {
    const dx = (a[0] - b[0]) * Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180)) * 111.32;
    return Math.hypot(dx, (a[1] - b[1]) * 111.32);
};

/** Saydnaya prison, by the name the data gives it. */
const PRISON = 'صيدنايا';

/** A step's sound cues, in time order. */
/** `announced`: cities a step celebrates (`celebrate`); their freeing chimes there, not where their ground flips. */
export function stepCues({ actions, step, announced }: { actions: Action[]; step: GeoStep | null; announced?: ReadonlySet<string> }): SoundCue[] {
    const out: SoundCue[] = [];
    for (const c of impactCues(actions)) {
        for (const t of thudsOf(c.kind, c.at)) out.push({ kind: 'thud', ...t, strike: c.kind });
        if (c.kind === 'shelling' && c.at - SHELL_FLIGHT_MS >= 0) out.push({ kind: 'launch', at: c.at - SHELL_FLIGHT_MS, rocket: Math.floor(c.at / 20) % 3 === 1 });
        // The jet is over its target at the strike, or at the end of its approach if the strike comes sooner.
        if (c.kind === 'airstrike') out.push({ kind: 'jet', at: Math.max(c.at, APPROACH_MS) - APPROACH_MS });
    }
    const named = step?.celebrate?.trim();
    const city =
        (named ? (step?.places.find((p) => p.nameAr.trim() === named) ?? { nameAr: named, lon: NaN, lat: NaN }) : undefined) ??
        step?.places.find((p) => p.kind === 'city' && p.actor === 'liberated' && p.capture !== false && !announced?.has(p.nameAr.trim()));
    if (city) {
        const cue = actions.find(
            (a): a is Extract<Action, { at_: [number, number] }> => (a.type === 'lightsOut' || a.type === 'burnout') && km(a.at_, [city.lon, city.lat]) < CITY_CUE_KM,
        );
        out.push({ kind: 'chime', at: cue?.at ?? DEFAULT_SWITCH_AT });
    }
    // Saydnaya prison freed: a cell door unlocks as its gate starts to swing open (Landmarks: the same switch cue).
    const prison = step?.places.find((p) => p.actor === 'liberated' && p.nameAr.includes(PRISON));
    if (prison) out.push({ kind: 'door', at: switchAt(actions, [prison.lon, prison.lat]) });
    return out.sort((a, b) => a.at - b.at);
}

/** How long after its time a cue may still be played: a jump past it (stepping while paused) plays nothing. */
const LATE_MS = 250;

/**
 * The cues the clock passed between `from` and `to` (ms), each once (`fired` holds the indices played this step),
 * as bus events. Cues more than LATE_MS behind `to` are let go unplayed.
 */
export function cueSounds(cues: SoundCue[], from: number, to: number, fired: Set<number>): SoundEvent[] {
    const out: SoundEvent[] = [];
    cues.forEach((c, i) => {
        if (fired.has(i) || c.at > to) return;
        if (c.at < from - 1e-9 && from > 0) {
            fired.add(i);
            return;
        }
        fired.add(i);
        if (to - c.at > LATE_MS) return;
        out.push(cueEvent(c));
    });
    return out;
}

function cueEvent(c: SoundCue): SoundEvent {
    switch (c.kind) {
        case 'thud':
            return c.strike ? { type: 'impact', kind: c.strike === 'raid' ? 'drone' : c.strike, weight: c.weight } : { type: 'thud', weight: c.weight };
        case 'chime':
            return { type: 'chime' };
        case 'launch':
            return { type: 'launch', rocket: c.rocket };
        case 'jet':
            return { type: 'jet' };
        case 'door':
            return { type: 'door' };
    }
}

/** Columns on the move at clock t: between their start and arrival; a local rising (appearAt) never drives. */
export function movingCount(columns: { at: number; dur: number; appearAt?: number }[], t: number): number {
    let n = 0;
    for (const c of columns) if (c.appearAt === undefined && t >= c.at && t < c.at + c.dur) n++;
    return n;
}

/** The shared rumble's gain for n moving columns: nothing for none, growing by the square root, to its ceiling at 4. */
export function rumbleGain(n: number): number {
    if (n <= 0) return 0;
    return GAIN.rumble * Math.min(1, Math.sqrt(n / 4));
}

/** Columns riding with motorcycles (the liberating forces' own) on the move at clock t. */
export function bikesMoving(columns: { at: number; dur: number; appearAt?: number; models: readonly string[] }[], t: number): number {
    return movingCount(
        columns.filter((c) => c.models.includes('motorcycle')),
        t,
    );
}

/** The motorcycles' gain for n columns riding with them: as the rumble, to its own (lower) ceiling at 4. */
export function bikeGain(n: number): number {
    if (n <= 0) return 0;
    return GAIN.moto * Math.min(1, Math.sqrt(n / 4));
}
