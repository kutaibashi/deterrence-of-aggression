import { describe, expect, it } from 'vitest';
import { clampPosition, delayAfter, indexOf, positionOf, reducer, totalSteps } from './playback';
import type { GeoDay } from '../data/types';

// Three days with 2, 1 and 3 steps: total 6 steps, memorial index 6.
const step = (id: string) => ({ id, time: null, labelAr: 'خطوة', places: [], arrows: [], control: id, share: 0, sources: ['s'] });
const day = (n: number, count: number): GeoDay => ({
    day: n,
    date: `2024-11-${26 + n}`,
    weekdayAr: 'يوم',
    headlineAr: 'عنوان',
    narrativeAr: 'نص',
    shareStart: 0,
    steps: Array.from({ length: count }, (_, i) => step(`d${n}s${i + 1}`)),
});
const days = [day(1, 2), day(2, 1), day(3, 3)];
const total = 6;

describe('reducer', () => {
    it('next at memorial stays', () => {
        expect(reducer({ index: total, playing: false }, { type: 'next' }, total).index).toBe(total);
    });
    it('prev at 0 stays', () => {
        expect(reducer({ index: 0, playing: false }, { type: 'prev' }, total).index).toBe(0);
    });
    it('tick at the last step moves to memorial; tick at memorial stops playing', () => {
        const atMemorial = reducer({ index: total - 1, playing: true }, { type: 'tick' }, total);
        expect(atMemorial).toEqual({ index: total, playing: true });
        expect(reducer(atMemorial, { type: 'tick' }, total)).toEqual({ index: total, playing: false });
    });
    it('play at memorial restarts at 0 and plays', () => {
        expect(reducer({ index: total, playing: false }, { type: 'play' }, total)).toEqual({ index: 0, playing: true });
    });
    it('goto clamps to 0..total', () => {
        expect(reducer({ index: 2, playing: true }, { type: 'goto', index: 99 }, total).index).toBe(total);
        expect(reducer({ index: 2, playing: true }, { type: 'goto', index: -4 }, total).index).toBe(0);
    });
    it('a manual move pauses playback', () => {
        expect(reducer({ index: 2, playing: true }, { type: 'next' }, total).playing).toBe(false);
    });
});

describe('positions', () => {
    it('positionOf maps a flat index to day and step (1-based) and the memorial', () => {
        expect(positionOf(0, days)).toEqual({ day: 1, step: 1, memorial: false });
        expect(positionOf(3, days)).toEqual({ day: 3, step: 1, memorial: false });
        expect(positionOf(total, days)).toEqual({ day: 3, step: 3, memorial: true });
    });
    it('indexOf is the inverse of positionOf', () => {
        for (let i = 0; i < total; i++) {
            const p = positionOf(i, days);
            expect(indexOf(p.day, p.step, days)).toBe(i);
        }
    });
    it('clampPosition reads URL params safely', () => {
        expect(clampPosition('99', '-3', days)).toBe(total);
        expect(clampPosition('abc', undefined, days)).toBe(0);
        expect(clampPosition('3', '2', days)).toBe(indexOf(3, 2, days));
        expect(clampPosition('2', '9', days)).toBe(indexOf(2, 1, days));
        expect(clampPosition('2.5', null, days)).toBe(0);
    });
    it('delayAfter is longer before a new day and before the memorial', () => {
        expect(delayAfter(0, days)).toBe(6000);
        expect(delayAfter(1, days)).toBe(9000);
        expect(delayAfter(total - 1, days)).toBe(9000);
    });
});

describe('boundary cases', () => {
    it('clampPosition with a day past the end and a negative step reaches the memorial', () => {
        expect(clampPosition('99', '-3', days)).toBe(totalSteps(days));
    });
    it('clampPosition with unreadable params is the start', () => {
        expect(clampPosition('abc', undefined, days)).toBe(0);
    });
    it('delayAfter is 9000 before a new day and 6000 inside a day', () => {
        expect(delayAfter(1, days)).toBe(9000);
        expect(delayAfter(0, days)).toBe(6000);
        expect(delayAfter(3, days)).toBe(6000);
    });
});
