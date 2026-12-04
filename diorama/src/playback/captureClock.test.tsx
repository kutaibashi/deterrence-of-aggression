// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CAPTURE_EVENT, useCaptureClock } from './captureClock';

afterEach(cleanup);

const send = (t: unknown) => act(() => void window.dispatchEvent(new CustomEvent(CAPTURE_EVENT, { detail: t })));

describe('the capture clock (trailer frames)', () => {
    it('starts at the frozen time and follows the capture event', () => {
        const { result } = renderHook(() => useCaptureClock(1200));
        expect(result.current).toBe(1200);
        send(3400);
        expect(result.current).toBe(3400);
    });

    it('ignores the event when the clock is not frozen', () => {
        const { result } = renderHook(() => useCaptureClock(null));
        send(3400);
        expect(result.current).toBeNull();
    });

    it('ignores anything but a finite, non-negative number', () => {
        const { result } = renderHook(() => useCaptureClock(0));
        send('500');
        send(-1);
        send(Number.NaN);
        expect(result.current).toBe(0);
    });
});
