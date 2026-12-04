import { describe, expect, it } from 'vitest';
import daysJson from '../../public/data/days.json';
import type { GeoDay } from '../data/types';
import { cameraStops, closePolarDeg, STOP, stopPlays } from './stops';
import { PARTY, partyStart } from '../scene/celebrate';

const DAYS = daysJson as unknown as GeoDay[];
const FLAT = DAYS.flatMap((d) => d.steps);

describe('cameraStops: the steps where the big cities fall', () => {
    const stops = cameraStops(DAYS);
    it('stops at the fall of Aleppo, Hama, Daraa, Homs and Damascus, in story order', () => {
        expect([...stops.values()].map((s) => [s.stepId, s.nameAr])).toEqual([
            ['d4s1', 'حلب'],
            ['d9s2', 'حماة'],
            ['d10s2', 'درعا'],
            ['d12s1', 'حمص'],
            ['d12s2', 'دمشق'],
        ]);
    });
    it('is keyed by the flat step index, with the city on the table and the step label as its caption', () => {
        for (const [index, s] of stops) {
            const step = FLAT[index];
            expect(step.id).toBe(s.stepId);
            expect(s.label).toBe(step.labelAr);
            const city = step.places.find((p) => p.nameAr === s.nameAr)!;
            expect(city.kind).toBe('city');
            expect([s.lon, s.lat]).toEqual([city.lon, city.lat]);
        }
    });
    it('does not stop where a city is only mentioned again (Aleppo on 30 November)', () => {
        expect([...stops.values()].some((s) => s.stepId === 'd6s2')).toBe(false);
    });
});

describe('stopPlays: only during playback that advanced on its own', () => {
    const base = { advancedByPlayback: true, reduced: false, frozen: false, table: true };
    it('plays when playback reached the step', () => {
        expect(stopPlays(base)).toBe(true);
    });
    it('not when the visitor stepped there, nor with reduced motion, a frozen test clock or no table', () => {
        expect(stopPlays({ ...base, advancedByPlayback: false })).toBe(false);
        expect(stopPlays({ ...base, reduced: true })).toBe(false);
        expect(stopPlays({ ...base, frozen: true })).toBe(false);
        expect(stopPlays({ ...base, table: false })).toBe(false);
    });
});

describe('the close framing', () => {
    it("holds through the city's celebration: its flag up and its people cheering before the camera leaves", () => {
        const party = partyStart(3600);
        expect(STOP.flyMs + STOP.holdMs).toBeGreaterThanOrEqual(party + PARTY.hoist.at + PARTY.hoist.dur + 500);
        expect(STOP.flyMs + STOP.holdMs).toBeLessThan(party + PARTY.cheer.to);
    });
    it('leans lower than the view but stays inside the orbit limits (never up at the ceiling)', () => {
        expect(closePolarDeg(44, 65)).toBeGreaterThan(44);
        expect(closePolarDeg(44, 65)).toBeLessThanOrEqual(60);
        expect(closePolarDeg(62, 65)).toBeLessThanOrEqual(65);
        expect(closePolarDeg(33, 65)).toBeGreaterThan(33);
    });
});
