// What the optional sound plays in a step, worked out from the step's own plan (no audio here, tested in node): distant
// thuds for the sourced strikes (as only sourced strikes are drawn), one short chime when the step frees a city, and
// how loud the shared engine rumble is for the columns on the move. Also the gain staging: everything quiet.

import type { EventKind, GeoStep } from '../data/types';
import type { Action } from '../story/choreograph';
import { impactCues } from '../scene/plans';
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
    chime: 0.2,
} as const;

export type SoundCue = { kind: 'thud'; at: number; weight: number } | { kind: 'chime'; at: number };

/** Thuds per strike, as the impact effect draws its hits: a drone one, an air strike two bombs, shelling a salvo. */
const THUDS: Record<EventKind, { n: number; gap: number; weight: number }> = {
    drone: { n: 1, gap: 0, weight: 0.55 },
    airstrike: { n: 2, gap: 180, weight: 0.9 },
    shelling: { n: 3, gap: 260, weight: 0.7 },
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

/** A step's sound cues, in time order. */
export function stepCues({ actions, step }: { actions: Action[]; step: GeoStep | null }): SoundCue[] {
    const out: SoundCue[] = [];
    for (const c of impactCues(actions)) for (const t of thudsOf(c.kind, c.at)) out.push({ kind: 'thud', ...t });
    const city = step?.places.find((p) => p.kind === 'city' && p.actor === 'liberated' && p.capture !== false);
    if (city) {
        const cue = actions.find(
            (a): a is Extract<Action, { at_: [number, number] }> => (a.type === 'lightsOut' || a.type === 'burnout') && km(a.at_, [city.lon, city.lat]) < CITY_CUE_KM,
        );
        out.push({ kind: 'chime', at: cue?.at ?? DEFAULT_SWITCH_AT });
    }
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
        out.push(c.kind === 'thud' ? { type: 'thud', weight: c.weight } : { type: 'chime' });
    });
    return out;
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
