import { describe, expect, it } from 'vitest';
import { FINALE, finaleFlagAt, finalePlays, finaleSchedule, finaleShot, finaleWash, nextFinaleChange, shotKey } from './finale';

describe('finaleSchedule: the climax timeline', () => {
    it('the landmark stops share the tour window in order, then Damascus, then home, the card and the end', () => {
        const s = finaleSchedule(5);
        expect(s.stops).toHaveLength(5);
        expect(s.stops[0].flyAt).toBe(FINALE.tour.at);
        for (let i = 1; i < 5; i++) {
            expect(s.stops[i].flyAt).toBeGreaterThan(s.stops[i - 1].arriveAt);
            expect(s.stops[i].arriveAt - s.stops[i].flyAt).toBeLessThanOrEqual(FINALE.stopFlyMax);
        }
        expect(s.capital.flyAt).toBe(FINALE.tour.at + FINALE.tour.dur);
        expect(s.capital.arriveAt).toBe(s.capital.flyAt + FINALE.capital.fly);
        expect(s.homeAt).toBe(s.capital.arriveAt + FINALE.capital.hold);
        expect(s.cardAt).toBeGreaterThan(s.homeAt);
        expect(s.doneAt).toBeGreaterThan(s.cardAt);
    });
    it('a new landmark (another stop) does not make it longer: under half a minute either way', () => {
        expect(finaleSchedule(6).doneAt).toBe(finaleSchedule(5).doneAt);
        expect(finaleSchedule(5).doneAt).toBeLessThan(30000);
        // With no stop at all it goes straight to Damascus after the wash.
        expect(finaleSchedule(0).capital.flyAt).toBe(FINALE.tour.at);
    });
    it('the wash and the flags are over before the camera leaves the whole country', () => {
        expect(FINALE.washUp.at + FINALE.washUp.dur).toBeLessThanOrEqual(FINALE.tour.at);
        expect(FINALE.flags.to).toBeLessThanOrEqual(FINALE.tour.at);
    });
});

describe('finaleShot: what the camera shows', () => {
    it('wide, then each stop, Damascus, home', () => {
        const s = finaleSchedule(3);
        expect(finaleShot(0, 3)).toEqual({ kind: 'wide' });
        expect(finaleShot(s.stops[0].flyAt - 1, 3)).toEqual({ kind: 'wide' });
        expect(finaleShot(s.stops[0].flyAt, 3)).toEqual({ kind: 'stop', i: 0 });
        expect(finaleShot(s.stops[2].arriveAt, 3)).toEqual({ kind: 'stop', i: 2 });
        expect(finaleShot(s.capital.flyAt + 10, 3)).toEqual({ kind: 'capital' });
        expect(finaleShot(s.homeAt, 3)).toEqual({ kind: 'home' });
        expect(finaleShot(Infinity, 3)).toEqual({ kind: 'home' });
    });
    it('keys differ per shot, so the camera flies on each change', () => {
        const keys = [{ kind: 'wide' }, { kind: 'stop', i: 0 }, { kind: 'stop', i: 1 }, { kind: 'capital' }, { kind: 'home' }].map((s) => shotKey(s as never));
        expect(new Set(keys).size).toBe(5);
    });
    it('nextFinaleChange walks every mark and then stops', () => {
        const s = finaleSchedule(2);
        expect(nextFinaleChange(0, 2)).toBe(s.stops[0].flyAt);
        expect(nextFinaleChange(s.stops[0].flyAt, 2)).toBe(s.stops[1].flyAt);
        expect(nextFinaleChange(s.homeAt, 2)).toBe(s.cardAt);
        expect(nextFinaleChange(s.cardAt, 2)).toBe(s.doneAt);
        expect(nextFinaleChange(s.doneAt, 2)).toBe(Infinity);
    });
});

describe('finaleWash: back to 27 November, then up to 8 December', () => {
    it('eases back, holds, spreads, and stays on 8 December', () => {
        expect(finaleWash(-1)).toEqual({ from: null, to: 'last', progress: 1 });
        expect(finaleWash(0)).toEqual({ from: 'last', to: 'first', progress: 0 });
        expect(finaleWash(FINALE.washBack.dur / 2).progress).toBeCloseTo(0.5);
        expect(finaleWash(FINALE.washBack.dur + 50)).toEqual({ from: null, to: 'first', progress: 1 });
        const mid = finaleWash(FINALE.washUp.at + FINALE.washUp.dur / 2);
        expect(mid.from).toBe('first');
        expect(mid.to).toBe('last');
        expect(mid.progress).toBeCloseTo(0.5);
        expect(finaleWash(FINALE.washUp.at + FINALE.washUp.dur)).toEqual({ from: null, to: 'last', progress: 1 });
        expect(finaleWash(Infinity)).toEqual({ from: null, to: 'last', progress: 1 });
        expect(finaleWash(NaN)).toEqual({ from: null, to: 'last', progress: 1 });
    });
});

describe('finaleFlagAt and finalePlays', () => {
    it('the flags rise in order across their window', () => {
        expect(finaleFlagAt(0, 9)).toBe(FINALE.flags.from);
        expect(finaleFlagAt(8, 9)).toBe(FINALE.flags.to);
        expect(finaleFlagAt(4, 9)).toBeGreaterThan(finaleFlagAt(3, 9));
        expect(finaleFlagAt(0, 1)).toBe(FINALE.flags.from);
    });
    it('plays on a live table with motion allowed, once a visit', () => {
        expect(finalePlays({ live: true, reduced: false, seen: false })).toBe(true);
        expect(finalePlays({ live: true, reduced: true, seen: false })).toBe(false);
        expect(finalePlays({ live: false, reduced: false, seen: false })).toBe(false);
        expect(finalePlays({ live: true, reduced: false, seen: true })).toBe(false);
    });
});
