import { useEffect, useReducer } from 'react';
import type { GeoDay } from '../data/types';
import { clampPosition, delayAfter, indexOf, positionOf, reducer, totalSteps, type PlaybackAction, type PlaybackState } from './playback';

/** Reads ?day=&step= once, keeps them in the URL as the position changes, and runs auto-play. */
export function useUrlStep(days: GeoDay[]) {
    const total = totalSteps(days);
    const [state, dispatch] = useReducer(
        (s: PlaybackState, a: PlaybackAction) => reducer(s, a, total),
        undefined,
        () => {
            const q = new URLSearchParams(window.location.search);
            return { index: clampPosition(q.get('day'), q.get('step'), days), playing: false };
        },
    );

    useEffect(() => {
        const p = positionOf(state.index, days);
        const q = new URLSearchParams(window.location.search);
        q.set('day', String(p.memorial ? days.length + 1 : p.day));
        q.set('step', String(p.step));
        window.history.replaceState(null, '', `?${q.toString()}`);
    }, [state.index, days]);

    useEffect(() => {
        if (!state.playing) return;
        const id = window.setTimeout(() => dispatch({ type: 'tick' }), delayAfter(state.index, days));
        return () => window.clearTimeout(id);
    }, [state.playing, state.index, days]);

    return { state, dispatch, total, indexOf };
}
