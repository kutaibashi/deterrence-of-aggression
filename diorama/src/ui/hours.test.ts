import { describe, expect, it } from 'vitest';
import daysJson from '../../public/data/days.json';
import type { GeoDay } from '../data/types';
import { dayTicks, minutesOf, spread, tickTimes } from './hours';

const DAYS = daysJson as unknown as GeoDay[];
const s = (id: string, time: string | null) => ({ id, time });

describe('minutesOf', () => {
    it('reads HH:MM as minutes after midnight', () => {
        expect(minutesOf('00:00')).toBe(0);
        expect(minutesOf('06:35')).toBe(395);
        expect(minutesOf('23:59')).toBe(1439);
    });
});

describe('tickTimes: where each step falls in the day (0 = 00:00, 1 = 24:00)', () => {
    it('places a timed step at its real hour', () => {
        const t = tickTimes([s('a', '06:00'), s('b', '18:00')]);
        expect(t).toEqual([
            { at: 0.25, timed: true },
            { at: 0.75, timed: true },
        ]);
    });
    it('spreads untimed steps evenly in the gap between their known neighbours', () => {
        const t = tickTimes([s('a', '06:00'), s('b', null), s('c', null), s('d', '15:00')]);
        expect(t.map((x) => x.timed)).toEqual([true, false, false, true]);
        expect(t[1].at).toBeCloseTo(0.25 + (0.625 - 0.25) / 3);
        expect(t[2].at).toBeCloseTo(0.25 + (2 * (0.625 - 0.25)) / 3);
    });
    it('uses midnight at either end when an untimed step opens or closes the day', () => {
        const first = tickTimes([s('a', null), s('b', '12:00')]);
        expect(first[0].at).toBeCloseTo(0.25);
        const last = tickTimes([s('a', '12:00'), s('b', null)]);
        expect(last[1].at).toBeCloseTo(0.75);
    });
    it('spreads a day with no hour at all evenly', () => {
        expect(tickTimes([s('a', null), s('b', null), s('c', null)]).map((x) => x.at)).toEqual([0.25, 0.5, 0.75]);
    });
});

describe('spread: display positions at least `gap` apart, in order, inside 0..1', () => {
    it('leaves ticks that are already apart where they are', () => {
        expect(spread([0.1, 0.5, 0.9], 0.05)).toEqual([0.1, 0.5, 0.9]);
    });
    it('opens a tight cluster round its middle', () => {
        const y = spread([0.5, 0.505], 0.1);
        expect(y[0]).toBeCloseTo(0.4525);
        expect(y[1]).toBeCloseTo(0.5525);
    });
    it('keeps the order and the gap after clusters merge, and stays inside the strip', () => {
        const y = spread([0.0, 0.01, 0.02, 0.98, 0.99], 0.1);
        for (let i = 1; i < y.length; i++) expect(y[i] - y[i - 1]).toBeGreaterThanOrEqual(0.1 - 1e-9);
        expect(y[0]).toBeGreaterThanOrEqual(0);
        expect(y[y.length - 1]).toBeLessThanOrEqual(1);
    });
    it('shrinks the gap when the strip cannot hold them all', () => {
        const y = spread([0.5, 0.5, 0.5, 0.5, 0.5], 0.5);
        expect(y).toEqual([0, 0.25, 0.5, 0.75, 1]);
    });
});

describe('dayTicks on the real data', () => {
    it('gives every step of every day one tick, in the data order, timed only when it has an hour', () => {
        for (const d of DAYS) {
            const ticks = dayTicks(d.steps, 0.05);
            expect(ticks.map((t) => t.id)).toEqual(d.steps.map((st) => st.id));
            ticks.forEach((t, i) => {
                expect(t.timed).toBe(d.steps[i].time !== null);
                expect(t.x).toBeGreaterThanOrEqual(0);
                expect(t.x).toBeLessThanOrEqual(1);
                if (i) expect(t.x - ticks[i - 1].x).toBeGreaterThanOrEqual(0.05 - 1e-9);
            });
        }
    });
    it('puts day 11\'s last step (no hour) after 13:51, between its neighbour and midnight', () => {
        const ticks = dayTicks(DAYS[10].steps, 0.05);
        const last = ticks[ticks.length - 1];
        expect(last.timed).toBe(false);
        expect(last.at).toBeGreaterThan(minutesOf('13:51') / 1440);
        expect(last.at).toBeLessThan(1);
    });
});
