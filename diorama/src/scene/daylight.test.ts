import { describe, expect, it } from 'vitest';
import { hourOf, LIGHT_MS, lightAt, MEMORIAL_HOUR, mixLight, phaseAt, readability, stepLight, UNTIMED_HOUR, READABLE_MIN } from './daylight';

describe('hourOf', () => {
    it('reads the plate hour as a fraction of the day', () => {
        expect(hourOf('06:35')).toBeCloseTo(6 + 35 / 60, 6);
        expect(hourOf('18:24')).toBeCloseTo(18.4, 6);
        expect(hourOf('23:59')).toBeCloseTo(23 + 59 / 60, 6);
    });
    it('gives untimed steps («خلال اليوم») the middle of the day', () => {
        expect(hourOf(null)).toBe(UNTIMED_HOUR);
        expect(hourOf('')).toBe(UNTIMED_HOUR);
        expect(phaseAt(UNTIMED_HOUR)).toBe('day');
    });
});

describe('phaseAt / lightAt', () => {
    it('names the phase of the story hours', () => {
        expect(phaseAt(hourOf('06:35'))).toBe('dawn');
        expect(phaseAt(hourOf('18:24'))).toBe('dusk');
        expect(phaseAt(hourOf('22:33'))).toBe('night');
        expect(phaseAt(hourOf('02:00'))).toBe('night');
        expect(phaseAt(hourOf('12:51'))).toBe('day');
        expect(lightAt(hourOf('06:35')).phase).toBe('dawn');
    });
    it('dawn is cool and low, dusk warm and low, day the brightest, night lamps only', () => {
        const dawn = lightAt(6.25);
        const day = lightAt(12);
        const dusk = lightAt(18.25);
        const night = lightAt(23);
        expect(dawn.sun.color[2]).toBeGreaterThan(dawn.sun.color[0]);
        expect(dusk.sun.color[0]).toBeGreaterThan(dusk.sun.color[2]);
        expect(dawn.sun.intensity).toBeLessThan(day.sun.intensity);
        expect(dusk.sun.intensity).toBeLessThan(day.sun.intensity);
        expect(night.sun.intensity).toBe(0);
        expect(night.lamps).toBeGreaterThan(0);
        expect(night.night).toBe(1);
        expect(day.night).toBe(0);
    });
    it('keeps the map readable at every hour: never black, night darker than day', () => {
        for (let h = 0; h <= 24; h += 0.25) {
            const r = readability(lightAt(h));
            expect(r, `hour ${h}`).toBeGreaterThanOrEqual(READABLE_MIN);
            expect(r, `hour ${h}`).toBeLessThanOrEqual(readability(lightAt(12)) + 1e-9);
        }
        expect(readability(lightAt(23))).toBeLessThan(readability(lightAt(12)));
    });
    it('changes smoothly through the day and wraps at midnight', () => {
        for (let h = 0; h < 24; h += 0.05) {
            expect(Math.abs(readability(lightAt(h + 0.05)) - readability(lightAt(h)))).toBeLessThan(0.05);
        }
        expect(lightAt(24)).toEqual(lightAt(0));
    });
    it('sets the memorial in the early morning light', () => {
        expect(['dawn', 'day']).toContain(phaseAt(MEMORIAL_HOUR));
    });
});

describe('stepLight', () => {
    const a = lightAt(18.4);
    const b = lightAt(22.55);
    it('eases from the last step light to this one, then holds it', () => {
        expect(stepLight(a, b, 0, false)).toEqual(a);
        const mid = stepLight(a, b, LIGHT_MS / 2, false);
        expect(mid.sun.intensity).toBeLessThan(a.sun.intensity);
        expect(mid.sun.intensity).toBeGreaterThan(b.sun.intensity - 1e-9);
        expect(stepLight(a, b, LIGHT_MS, false)).toEqual(b);
        expect(stepLight(a, b, 5600, false)).toEqual(b);
    });
    it('jumps at once with reduced motion', () => {
        expect(stepLight(a, b, 0, true)).toEqual(b);
    });
    it('mixLight at 0 and 1 gives the ends', () => {
        expect(mixLight(a, b, 0)).toEqual(a);
        expect(mixLight(a, b, 1)).toEqual(b);
    });
});
