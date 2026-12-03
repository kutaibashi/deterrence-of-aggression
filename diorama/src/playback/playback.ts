// Playback over a flat index of every step, plus one closing position: the memorial frame.
import type { GeoDay } from '../data/types';

export type PlaybackState = { index: number; playing: boolean };
export type PlaybackAction = { type: 'next' | 'prev' | 'play' | 'pause' | 'tick' } | { type: 'goto'; index: number };

const STEP_DELAY = 6000; // time to read the step in the log and watch the map settle
const LONG_DELAY = 9000; // a new day: time for its headline and narrative

export const totalSteps = (days: GeoDay[]) => days.reduce((n, d) => n + d.steps.length, 0);

const clamp = (n: number, total: number) => Math.min(Math.max(n, 0), total);

/** `total` is the number of steps; index `total` is the memorial. Manual moves pause playback. */
export function reducer(state: PlaybackState, action: PlaybackAction, total: number): PlaybackState {
    switch (action.type) {
        case 'next':
            return { index: clamp(state.index + 1, total), playing: false };
        case 'prev':
            return { index: clamp(state.index - 1, total), playing: false };
        case 'goto':
            return { index: clamp(Math.trunc(action.index) || 0, total), playing: false };
        case 'play':
            return { index: state.index >= total ? 0 : state.index, playing: true };
        case 'pause':
            return { ...state, playing: false };
        case 'tick':
            return state.index >= total ? { index: total, playing: false } : { index: state.index + 1, playing: state.playing };
    }
}

/** Day and step numbers (1-based) of a flat index; the memorial reports the last step. */
export function positionOf(index: number, days: GeoDay[]): { day: number; step: number; memorial: boolean } {
    let i = index;
    for (const d of days) {
        if (i < d.steps.length) return { day: d.day, step: i + 1, memorial: false };
        i -= d.steps.length;
    }
    const last = days[days.length - 1];
    return { day: last.day, step: last.steps.length, memorial: true };
}

/** Flat index of a day and step (1-based). */
export function indexOf(day: number, step: number, days: GeoDay[]): number {
    let index = 0;
    for (const d of days) {
        if (d.day === day) return index + step - 1;
        index += d.steps.length;
    }
    return index;
}

const asInt = (v: unknown): number | null => (typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : null);

/** Reads ?day=&step= safely: unreadable → the start, a day past the end → the memorial, a step out of range → clamped. */
export function clampPosition(dayParam: unknown, stepParam: unknown, days: GeoDay[]): number {
    const day = asInt(dayParam);
    if (day === null || day < 1) return 0;
    if (day > days.length) return totalSteps(days);
    const count = days[day - 1].steps.length;
    const step = Math.min(Math.max(asInt(stepParam) ?? 1, 1), count);
    return indexOf(day, step, days);
}

/** How long to hold an index while playing: longer when the next index opens a new day or the memorial. */
export function delayAfter(index: number, days: GeoDay[]): number {
    const total = totalSteps(days);
    if (index + 1 >= total) return LONG_DELAY;
    const here = positionOf(index, days);
    const next = positionOf(index + 1, days);
    return next.day !== here.day ? LONG_DELAY : STEP_DELAY;
}
