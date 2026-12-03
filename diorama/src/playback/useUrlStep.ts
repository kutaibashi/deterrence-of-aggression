import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { GeoDay } from '../data/types';
import { clampPosition, delayAfter, indexOf, positionOf, reducer, totalSteps, type PlaybackAction, type PlaybackState } from './playback';

/**
 * Reads ?day=&step= once, keeps them in the URL as the position changes, and runs auto-play.
 * `autoplay` starts playing at once (presentation mode). While the tab is hidden the timer stops and keeps what was
 * left of the step's hold; on return it runs only that remainder, so no step is skipped and none is cut short.
 * `hold` keeps the timer from starting at all (presentation mode waits for the table's first frame).
 */
export function useUrlStep(days: GeoDay[], { autoplay = false, hold = false }: { autoplay?: boolean; hold?: boolean } = {}) {
    const total = totalSteps(days);
    const [state, rawDispatch] = useReducer(
        (s: PlaybackState, a: PlaybackAction) => reducer(s, a, total),
        undefined,
        () => {
            const q = new URLSearchParams(window.location.search);
            const index = clampPosition(q.get('day'), q.get('step'), days);
            return { index, playing: autoplay && index < total };
        },
    );
    const [hidden, setHidden] = useState(() => document.hidden);

    useEffect(() => {
        const p = positionOf(state.index, days);
        const q = new URLSearchParams(window.location.search);
        q.set('day', String(p.memorial ? days.length + 1 : p.day));
        q.set('step', String(p.step));
        window.history.replaceState(null, '', `?${q.toString()}`);
    }, [state.index, days]);

    useEffect(() => {
        const onVisibility = () => setHidden(document.hidden);
        document.addEventListener('visibilitychange', onVisibility);
        return () => document.removeEventListener('visibilitychange', onVisibility);
    }, []);

    /**
     * What is left of the hold of `index` when its timer was last stopped (hidden tab or pause). Only a play straight
     * after that stop resumes it: any move (goto, next, prev) drops it, so coming back to the step later gives it its
     * full hold.
     */
    const held = useRef<{ index: number; left: number } | null>(null);
    const dispatch = useCallback((a: PlaybackAction) => {
        if (a.type === 'goto' || a.type === 'next' || a.type === 'prev') held.current = null;
        rawDispatch(a);
    }, []);
    useEffect(() => {
        if (!state.playing || hidden || hold) return;
        const left = held.current?.index === state.index ? held.current.left : delayAfter(state.index, days);
        const start = Date.now();
        const id = window.setTimeout(() => {
            held.current = null;
            dispatch({ type: 'tick' });
        }, left);
        return () => {
            window.clearTimeout(id);
            held.current = { index: state.index, left: Math.max(0, left - (Date.now() - start)) };
        };
    }, [state.playing, state.index, hidden, hold, days]);

    return { state, dispatch, total, hidden, indexOf };
}
