import { describe, expect, it } from 'vitest';
import type { GeoDay, GeoEvent, TerrainMeta } from '../data/types';
import daysJson from '../../public/data/days.json';
import controlJson from '../../public/data/control.json';
import type { Action } from '../story/choreograph';
import { displayedKey, impactCues, jetPlans, paintKey, positionSlots, STEP_END_MS, stepStartClock } from './plans';

const meta: TerrainMeta = { bbox: [34, 31, 43, 38], minM: -2190, maxM: 3573 };
const days = daysJson as unknown as GeoDay[];
const control = controlJson as unknown as Parameters<typeof positionSlots>[0]['control'];

const ev = (over: Partial<GeoEvent>): GeoEvent => ({ kind: 'airstrike', by: 'russia', lat: 35.9, lon: 36.6, nameAr: 'x', sources: ['s1'], ...over });
const event = (e: GeoEvent, at = 2400): Action => ({ type: 'event', event: e, at, dur: 1200 });

describe('stepStartClock', () => {
    it('a new step plays from 0, or shows its end state when paused; a test freeze wins', () => {
        expect(stepStartClock({ paused: false, freezeAt: null })).toBe(0);
        expect(stepStartClock({ paused: true, freezeAt: null })).toBe(STEP_END_MS);
        expect(STEP_END_MS).toBeGreaterThanOrEqual(6000);
        expect(stepStartClock({ paused: true, freezeAt: 1500 })).toBe(1500);
    });
    it('at mount the clock is seeded as not paused: a page that loads in a background tab still plays step 1 from 0', () => {
        expect(stepStartClock({ paused: true, freezeAt: null, mount: true })).toBe(0);
        expect(stepStartClock({ paused: false, freezeAt: null, mount: true })).toBe(0);
        expect(stepStartClock({ paused: true, freezeAt: 1500, mount: true })).toBe(1500);
        // Only a step change made while paused starts at the end.
        expect(stepStartClock({ paused: true, freezeAt: null, mount: false })).toBe(STEP_END_MS);
    });
});

describe('displayedKey', () => {
    it('is the wash on show: the target once the fade is past half, else where it came from', () => {
        expect(displayedKey({ from: 'a', to: 'b', progress: 0.2 })).toBe('a');
        expect(displayedKey({ from: 'a', to: 'b', progress: 0.7 })).toBe('b');
        expect(displayedKey({ from: null, to: 'b', progress: 0 })).toBe('b');
    });
});

describe('jets and impacts', () => {
    it('only sourced air strikes bring a jet; unsourced events draw nothing', () => {
        const actions = [event(ev({})), event(ev({ sources: [] })), event(ev({ sources: undefined as unknown as string[] })), event(ev({ kind: 'shelling' }))];
        expect(jetPlans(actions, meta)).toHaveLength(1);
        expect(impactCues(actions).map((c) => c.kind)).toEqual(['airstrike', 'shelling']);
    });
    it('a jet is over its target no earlier than its approach allows', () => {
        const [j] = jetPlans([event(ev({}), 300)], meta);
        expect(j.at).toBeGreaterThanOrEqual(1800);
    });
});

describe('positionSlots', () => {
    const slotsAt = (index: number) => positionSlots({ days, index, actions: [], meta, control, reduced: false, live: true });
    it('never draws Saydnaya prison or idf, and only positions standing at that step', () => {
        for (let i = 0; i <= 53; i++) {
            const s = slotsAt(i);
            expect(s.every((x) => x.after !== null && x.after.actor !== 'idf')).toBe(true);
            expect(s.some((x) => x.id.includes('صيدنايا'))).toBe(false);
        }
    });
    it('overlapping positions are pushed apart', () => {
        const s = slotsAt(0);
        for (let i = 0; i < s.length; i++)
            for (let j = i + 1; j < s.length; j++) expect(Math.hypot(s[i].x - s[j].x, s[i].z - s[j].z)).toBeGreaterThan(1.8);
    });
});

describe('paintKey', () => {
    it('is a number that changes with the 8-bit colour or the lamp light to 0.001, and only then', () => {
        expect(typeof paintKey(0xa23313, 1)).toBe('number');
        expect(paintKey(0xa23313, 0.5)).toBe(paintKey(0xa23313, 0.5004));
        expect(paintKey(0xa23313, 0.5)).not.toBe(paintKey(0xa23313, 0.501));
        expect(paintKey(0xa23313, 1)).not.toBe(paintKey(0xa23314, 1));
        expect(paintKey(0xffffff, 1)).not.toBe(paintKey(0, 1));
        // No two (colour, light) pairs share a key: light 1 of one colour is not light 0 of the next.
        expect(paintKey(0x000001, 0)).not.toBe(paintKey(0x000000, 1));
    });
});
