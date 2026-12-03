import { describe, expect, it } from 'vitest';
import { DRONE_ALT, droneLift } from './flight';

describe('droneLift: a drone takes off from the ground and dives into its target', () => {
    it('starts on the ground and ends on the ground', () => {
        expect(droneLift(0)).toBe(0);
        expect(droneLift(1)).toBe(0);
    });

    it('cruises at full altitude in the middle of its flight', () => {
        for (const k of [0.3, 0.5, 0.7]) expect(droneLift(k)).toBeCloseTo(DRONE_ALT, 6);
    });

    it('climbs without dipping, then dives without rising', () => {
        let prev = droneLift(0);
        for (let k = 0.01; k <= 0.3; k += 0.01) {
            const h = droneLift(k);
            expect(h).toBeGreaterThanOrEqual(prev - 1e-9);
            prev = h;
        }
        prev = droneLift(0.7);
        for (let k = 0.71; k <= 1; k += 0.01) {
            const h = droneLift(k);
            expect(h).toBeLessThanOrEqual(prev + 1e-9);
            prev = h;
        }
    });

    it('dives steeply at the end: still above half altitude at 90% of the flight', () => {
        expect(droneLift(0.9)).toBeGreaterThan(DRONE_ALT / 2);
    });

    it('clamps outside the flight', () => {
        expect(droneLift(-0.5)).toBe(0);
        expect(droneLift(1.5)).toBe(0);
    });
});
