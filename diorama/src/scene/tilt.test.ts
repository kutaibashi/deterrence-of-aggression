import { describe, expect, it } from 'vitest';
import { easeToward, TILT_MAX_DEG, tiltedPolar, zoomTilt } from './tilt';

describe('zoomTilt: how far the pitch leans toward the horizon as the visitor zooms in', () => {
    it('is nothing at the distance zooming started from (or farther)', () => {
        expect(zoomTilt(60, 60, 25)).toBe(0);
        expect(zoomTilt(80, 60, 25)).toBe(0);
    });
    it('is the most, a few degrees, at the nearest the controls allow', () => {
        expect(zoomTilt(25, 60, 25)).toBeCloseTo(TILT_MAX_DEG);
        expect(TILT_MAX_DEG).toBeGreaterThan(2);
        expect(TILT_MAX_DEG).toBeLessThanOrEqual(8);
    });
    it('grows smoothly and steadily in between', () => {
        const a = zoomTilt(50, 60, 25);
        const b = zoomTilt(42.5, 60, 25);
        const c = zoomTilt(35, 60, 25);
        expect(a).toBeGreaterThan(0);
        expect(b).toBeCloseTo(TILT_MAX_DEG / 2);
        expect(c).toBeGreaterThan(b);
        expect(c).toBeLessThan(TILT_MAX_DEG);
    });
    it('is nothing when there is no room to zoom in', () => {
        expect(zoomTilt(25, 25, 25)).toBe(0);
    });
});

describe('easeToward: the lean follows the zoom gently', () => {
    it('moves part of the way each frame and never overshoots', () => {
        const next = easeToward(0, 6, 1 / 60);
        expect(next).toBeGreaterThan(0);
        expect(next).toBeLessThan(6);
        let v = 0;
        for (let i = 0; i < 240; i++) v = easeToward(v, 6, 1 / 60);
        expect(v).toBeCloseTo(6, 2);
    });
});

describe('tiltedPolar: the lean stays inside the orbit limits', () => {
    const rad = (d: number) => (d * Math.PI) / 180;
    it('adds the lean to the polar angle', () => {
        expect(tiltedPolar(rad(44), rad(4), rad(25), rad(65))).toBeCloseTo(rad(48));
    });
    it('never past the limits, so the camera never looks up at the ceiling', () => {
        expect(tiltedPolar(rad(63), rad(6), rad(25), rad(65))).toBeCloseTo(rad(65));
        expect(tiltedPolar(rad(26), rad(-6), rad(25), rad(65))).toBeCloseTo(rad(25));
    });
});
