// The final page's climax (owner, 4 Dec: "the final page must make Syrians proud and happy"): the timeline of the
// finale that plays once on arriving at the memorial. Pure and light (no scene code), so the page shell can read it
// for the card and the captions, and the scene for the camera, the wash and the celebrations.
//
//   0 s     the whole country; the wash eases back to the morning of 27 November,
//   1.1 s   and spreads to 8 December while a flag rises over each freed city in the order it was freed;
//   5.2 s   the camera passes each lit landmark in the order of liberation (their people out in the streets),
//   15.2 s  then Damascus, the Umayyad Mosque, fireworks over the city,
//   21 s    and pulls back to the whole country, where the closing card comes up.
// The visitor may skip it at any moment (a key, a click, the button): everything jumps to its final state.

/** Times in ms from the finale's start. */
export const FINALE = {
    /** The wash eases from 8 December back to 27 November... */
    washBack: { at: 0, dur: 900 },
    /** ...and spreads to 8 December again. */
    washUp: { at: 1100, dur: 3700 },
    /** The flags rise over the freed cities in order, across this window. */
    flags: { from: 1300, to: 4600 },
    /** The landmark stops (all but Damascus) share this window. */
    tour: { at: 5200, dur: 10000 },
    /** Longest flight to one stop. */
    stopFlyMax: 1400,
    /** Damascus: the flight in and the hold under the fireworks. */
    capital: { fly: 1800, hold: 4000 },
    /** The flight back to the whole country (CameraRig's CLOSE_BACK_MS). */
    homeMs: 1600,
    /** The card comes up this long after the camera sets off home. */
    cardDelay: 500,
    /** The finale is over (calm final view) this long after the camera sets off home. */
    doneDelay: 2200,
    /** How close the camera comes to a landmark stop and to Damascus (world units; the step views stand 25-120). */
    stopDistance: 19,
    capitalDistance: 15,
} as const;

export interface FinaleSchedule {
    /** Each landmark stop (in order): when the camera sets off to it and when it arrives. */
    stops: { flyAt: number; arriveAt: number }[];
    capital: { flyAt: number; arriveAt: number };
    homeAt: number;
    cardAt: number;
    doneAt: number;
}

/** The finale's timeline for `n` landmark stops before Damascus (they share the tour window, so it never grows). */
export function finaleSchedule(n: number): FinaleSchedule {
    const slot = n > 0 ? FINALE.tour.dur / n : 0;
    const fly = Math.min(FINALE.stopFlyMax, slot * 0.6);
    const stops = Array.from({ length: n }, (_, i) => {
        const flyAt = FINALE.tour.at + i * slot;
        return { flyAt, arriveAt: flyAt + fly };
    });
    const capitalFly = n > 0 ? FINALE.tour.at + FINALE.tour.dur : FINALE.tour.at;
    const capital = { flyAt: capitalFly, arriveAt: capitalFly + FINALE.capital.fly };
    const homeAt = capital.arriveAt + FINALE.capital.hold;
    return { stops, capital, homeAt, cardAt: homeAt + FINALE.cardDelay, doneAt: homeAt + FINALE.doneDelay };
}

/** What the camera shows at finale time t. */
export type FinaleShot = { kind: 'wide' } | { kind: 'stop'; i: number } | { kind: 'capital' } | { kind: 'home' };

export function finaleShot(t: number, n: number): FinaleShot {
    const s = finaleSchedule(n);
    if (t >= s.homeAt) return { kind: 'home' };
    if (t >= s.capital.flyAt) return { kind: 'capital' };
    for (let i = n - 1; i >= 0; i--) if (t >= s.stops[i].flyAt) return { kind: 'stop', i };
    return { kind: 'wide' };
}

/** A stable key per shot (CameraRig flies on a key change). */
export const shotKey = (s: FinaleShot) => (s.kind === 'stop' ? `finale:stop:${s.i}` : `finale:${s.kind}`);

/** The next time after t at which the shot, the card or the end changes (Infinity when nothing will). */
export function nextFinaleChange(t: number, n: number): number {
    const s = finaleSchedule(n);
    const marks = [...s.stops.map((x) => x.flyAt), s.capital.flyAt, s.homeAt, s.cardAt, s.doneAt];
    return marks.filter((m) => m > t).reduce((a, b) => Math.min(a, b), Infinity);
}

const ease = (k: number) => {
    const c = Math.min(Math.max(k, 0), 1);
    return c * c * (3 - 2 * c);
};

/**
 * The wash at finale time t, as a cross-fade between the morning of 27 November ('first') and 8 December ('last'):
 * from 'last' back to 'first', then from 'first' up to 'last'. Before the start and after it, simply 'last'.
 */
export function finaleWash(t: number): { from: 'first' | 'last' | null; to: 'first' | 'last'; progress: number } {
    const { washBack: b, washUp: u } = FINALE;
    if (!(t >= 0) || t >= u.at + u.dur) return { from: null, to: 'last', progress: 1 };
    if (t < b.at + b.dur) return { from: 'last', to: 'first', progress: ease((t - b.at) / b.dur) };
    if (t < u.at) return { from: null, to: 'first', progress: 1 };
    return { from: 'first', to: 'last', progress: ease((t - u.at) / u.dur) };
}

/** When the flag over the k-th freed city (of `count`, in the order they were freed) rises in the finale. */
export function finaleFlagAt(k: number, count: number): number {
    const { from, to } = FINALE.flags;
    return count <= 1 ? from : from + ((to - from) * k) / (count - 1);
}

/**
 * The finale's state for the page: 'waiting' (on the memorial but the table has not landed yet), 'playing' (time t
 * since its start) or 'done' (skipped, already seen, reduced motion, or over).
 */
export type FinalePhase = 'waiting' | 'playing' | 'done';

/**
 * Whether the finale plays on this arrival at the memorial: only on a live table, with motion allowed, and once per
 * visit (a second arrival shows the calm final view; the card offers to see it again). A frozen test clock (?t=)
 * shows the frame at that time.
 */
export function finalePlays({ live, reduced, seen }: { live: boolean; reduced: boolean; seen: boolean }): boolean {
    return live && !reduced && !seen;
}

/** Idlib's name in the data: its clock tower is the finale tour's first stop (free before the battle). */
const IDLIB = 'إدلب';

/**
 * When the finale's camera reaches Idlib's clock tower (s from the finale's start), for its bell to strike once; null
 * when Idlib is not on the tour.
 */
export function idlibBellAt(stops: string[]): number | null {
    const i = stops.indexOf(IDLIB);
    if (i < 0) return null;
    return finaleSchedule(stops.length).stops[i].arriveAt / 1000;
}
