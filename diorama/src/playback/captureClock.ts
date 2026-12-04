// The frozen test clock (?t=ms) that a capture script can step without reloading the page: a trailer is filmed frame
// by frame by sending `window.dispatchEvent(new CustomEvent('diorama:t', { detail: ms }))`, waiting two frames, and
// taking the screenshot. Only a page opened frozen (?t=) listens; a normal visit never does.
import { useEffect, useState } from 'react';

export const CAPTURE_EVENT = 'diorama:t';

/** The frozen clock: `initial` (null when the page is not frozen), then each capture event's time. */
export function useCaptureClock(initial: number | null): number | null {
    const [t, setT] = useState(initial);
    useEffect(() => {
        if (initial == null) return;
        const on = (e: Event) => {
            const v = (e as CustomEvent).detail;
            if (typeof v === 'number' && Number.isFinite(v) && v >= 0) setT(v);
        };
        window.addEventListener(CAPTURE_EVENT, on);
        return () => window.removeEventListener(CAPTURE_EVENT, on);
    }, [initial]);
    return t;
}
