import { describe, expect, it } from 'vitest';
import basemapJson from '../../public/data/basemap.json';
import daysJson from '../../public/data/days.json';
import type { Basemap, GeoDay, TerrainMeta } from '../data/types';
import { finaleSchedule } from '../story/finale';
import {
    celebrations,
    cheerLevel,
    cityParties,
    crowdCount,
    crowdSpots,
    DONE,
    fireworkShells,
    flagSpot,
    hoistLevel,
    LONG_AGO,
    PARTY,
    partyGlow,
    partyStart,
    SHELL_FORWARD,
    soundSize,
    finaleTour,
    WAITING,
} from './celebrate';
import { clearOfLandmarks, landmarkSites } from './landmarks';

const meta: TerrainMeta = { bbox: [34, 31, 43, 38], minM: -2190, maxM: 3573 };
const days = daysJson as unknown as GeoDay[];
const basemap = basemapJson as unknown as Basemap;
const FLAT = days.flatMap((d) => d.steps);
const sites = landmarkSites(days, basemap.cities, meta);
const list = celebrations(days, basemap.cities);
const at = (id: string) => FLAT.findIndex((s) => s.id === id);

describe('celebrations: the steps where a whole city is freed', () => {
    it('the five big cities at the step each falls wholly, Damascus the capital', () => {
        const big = list.filter((c) => c.size !== 'minor').map((c) => [c.city, c.stepId, c.size]);
        expect(big).toEqual([
            ['حلب', 'd3s7', 'major'],
            ['حماة', 'd9s2', 'major'],
            ['درعا', 'd10s2', 'major'],
            ['حمص', 'd12s1', 'major'],
            ['دمشق', 'd12s2', 'capital'],
        ]);
        for (const c of list) expect(c.index).toBe(at(c.stepId));
    });
    // Owner, 2026-12-05: Aleppo partied on the Nayrab airbase card (d4s1), where the map gives its ground; the party
    // belongs to the announcement, d3s7 «إعلان تحرير مدينة حلب», which says so with `celebrate`.
    it('a step that celebrates a city parties there, whatever step its ground flips on; d4s1 (Nayrab) celebrates nothing', () => {
        expect(FLAT[at('d3s7')].celebrate).toBe('حلب');
        expect(list.filter((c) => c.stepId === 'd4s1')).toEqual([]);
        const cities = [{ nameAr: 'مدينة', rank: 1, lon: 37, lat: 36 }];
        const step = (id: string, places: GeoDay['steps'][number]['places'], celebrate?: string) => ({ id, time: null, labelAr: 'خطوة', places, arrows: [], control: id, share: 0, sources: [], ...(celebrate ? { celebrate } : {}) });
        const city = { nameAr: 'مدينة', lon: 37, lat: 36, actor: 'liberated' as const, kind: 'city' as const };
        const toy = [{ day: 1, date: '2024-11-27', weekdayAr: 'الأربعاء', headlineAr: 'ي', narrativeAr: 'ي', steps: [step('d1s1', [], 'مدينة'), step('d1s2', [city])] }] as unknown as GeoDay[];
        expect(celebrations(toy, cities).map((c) => [c.city, c.stepId])).toEqual([['مدينة', 'd1s1']]);
    });
    it('the other governorate centres the liberating forces freed: Suwayda, Quneitra, Latakia and Tartus', () => {
        expect(list.filter((c) => c.size === 'minor').map((c) => [c.city, c.stepId])).toEqual([
            ['السويداء', 'd10s3'],
            ['القنيطرة', 'd11s1'],
            ['اللاذقية', 'd12s3'],
            ['طرطوس', 'd12s3'],
        ]);
    });
    it('no celebration for Deir ez-Zor (handed to the SDF), towns, or a city only named again (Aleppo on day 6)', () => {
        const names = list.map((c) => c.city);
        expect(names).not.toContain('دير الزور');
        expect(names).not.toContain('سراقب');
        expect(names).not.toContain('تدمر');
        expect(names.filter((n) => n === 'حلب')).toHaveLength(1);
    });
    it('the sound says capital for Damascus, city for the rest', () => {
        expect(soundSize('capital')).toBe('capital');
        expect(soundSize('major')).toBe('city');
        expect(soundSize('minor')).toBe('city');
    });
});

describe('the party on its step: timing', () => {
    it('starts after the city changes hands and its landmark has lit (switch + delay)', () => {
        expect(partyStart(3600)).toBe(3600 + PARTY.delay);
        expect(PARTY.delay).toBeGreaterThanOrEqual(600);
    });
    it('the flag rises, the crowd cheers, then settles to a calm lasting sign', () => {
        expect(hoistLevel(-1, false)).toBe(0);
        expect(hoistLevel(PARTY.hoist.at + PARTY.hoist.dur, false)).toBe(1);
        expect(hoistLevel(LONG_AGO * -1, false)).toBe(1);
        expect(cheerLevel(-1, false)).toBe(0);
        expect(cheerLevel(PARTY.cheer.from + 500, false)).toBe(1);
        expect(cheerLevel(PARTY.cheer.to + PARTY.cheer.settle, false)).toBe(0);
        expect(partyGlow(PARTY.glow.peak, false)).toBeCloseTo(1);
        expect(partyGlow(1e9, false)).toBeCloseTo(PARTY.glow.rest);
        expect(partyGlow(-1, false)).toBe(0);
    });
    it('still (reduced motion, paused): no cheering, the flag up and the glow at rest once it has begun', () => {
        expect(hoistLevel(0, true)).toBe(1);
        expect(hoistLevel(-1, true)).toBe(0);
        expect(cheerLevel(2000, true)).toBe(0);
        expect(partyGlow(10, true)).toBe(PARTY.glow.rest);
    });
    it('the crowd: Damascus the largest; the low tier draws a third', () => {
        expect(crowdCount('capital', false)).toBeGreaterThan(crowdCount('major', false));
        expect(crowdCount('major', false)).toBeGreaterThan(crowdCount('minor', false));
        expect(crowdCount('capital', true)).toBe(Math.round(crowdCount('capital', false) / 3));
    });
});

describe('cityParties: which cities celebrate on a step and in the finale', () => {
    const sw = () => 3600;
    it('on its step a city parties at the switch; before, nothing; after, only its flag stays', () => {
        const aleppo = list.findIndex((c) => c.city === 'حلب');
        const on = cityParties({ list, index: at('d3s7'), memorial: false, switchAt: sw });
        expect(on[aleppo]).toMatchObject({ flagAt: partyStart(3600), partyAt: partyStart(3600) });
        expect(on[aleppo].shells).toBeGreaterThan(0);
        const before = cityParties({ list, index: at('d3s6'), memorial: false, switchAt: sw });
        expect(before[aleppo]).toMatchObject({ flagAt: null, partyAt: null, shells: 0 });
        const after = cityParties({ list, index: at('d4s1'), memorial: false, switchAt: sw });
        expect(after[aleppo]).toMatchObject({ flagAt: LONG_AGO, partyAt: null, shells: 0 });
    });
    it('Damascus fires the most fireworks', () => {
        const parties = cityParties({ list, index: at('d12s2'), memorial: false, switchAt: sw });
        const dam = parties[list.findIndex((c) => c.city === 'دمشق')];
        const aleppo = cityParties({ list, index: at('d3s7'), memorial: false, switchAt: sw })[list.findIndex((c) => c.city === 'حلب')];
        expect(dam.shells).toBeGreaterThan(aleppo.shells);
    });
    it('in the finale every city flies its flag in the order it was freed, and the landmark cities party as the camera arrives', () => {
        const tour = finaleTour(sites, days);
        const sched = finaleSchedule(tour.stops.length);
        const parties = cityParties({ list, index: FLAT.length, memorial: true, switchAt: sw, tour });
        const flags = parties.map((p) => p.flagAt!);
        for (let i = 1; i < flags.length; i++) expect(flags[i]).toBeGreaterThanOrEqual(flags[i - 1]);
        for (const p of parties) expect(p.partyAt).not.toBeNull();
        const hama = list.findIndex((c) => c.city === 'حماة');
        const stop = tour.stops.findIndex((s) => s.place === 'حماة');
        expect(parties[hama].partyAt!).toBeLessThan(sched.stops[stop].arriveAt);
        expect(parties[hama].partyAt! + PARTY.cheer.to).toBeGreaterThan(sched.stops[stop].arriveAt + 600);
        const dam = parties[list.findIndex((c) => c.city === 'دمشق')];
        expect(dam.partyAt!).toBeLessThan(sched.capital.arriveAt);
        expect(Math.max(...parties.map((p) => p.shells))).toBe(dam.shells);
    });
    it('the scene clock constants: waiting before the finale, done after', () => {
        expect(WAITING).toBeLessThan(LONG_AGO);
        expect(DONE - LONG_AGO).toBeGreaterThan(1e9);
    });
});

describe('finaleTour: the landmarks in the order of liberation, Damascus last', () => {
    it('Idlib (free before the battle), then Aleppo, Hama, Daraa, Homs, Saydnaya, then the capital', () => {
        const tour = finaleTour(sites, days);
        expect(tour.stops.map((s) => s.place)).toEqual(['إدلب', 'حلب', 'حماة', 'درعا', 'حمص', 'سجن صيدنايا']);
        expect(tour.capital?.place).toBe('دمشق');
        // Each stop says when its place was freed (the step's date).
        expect(tour.stops[0].date).toBeNull();
        expect(tour.stops[1].date).toBe('2024-11-29');
        expect(tour.capital?.date).toBe('2024-12-08');
    });
    it('a landmark the data never shows taken (already free before the battle) comes first', () => {
        const extra = { ...sites[0], def: { ...sites[0].def, place: 'إدلب' }, litAt: null };
        const tour = finaleTour([...sites, extra], days);
        expect(tour.stops[0].place).toBe('إدلب');
        expect(tour.stops[0].date).toBeNull();
    });
});

describe('crowdSpots: where the people stand', () => {
    const cases = list.map((c) => {
        const site = sites.find((s) => s.def.place === c.city);
        return { c, x: site?.x ?? 0, z: site?.z ?? 0, site };
    });
    it('never on a landmark, never on a pad or other kept-off ground, and as many as asked', () => {
        for (const { c, site } of cases) {
            const { x, z } = site ?? { x: 0, z: 0 };
            const avoid = [{ x: x + 1.6, z: z + 0.4, r: 0.9 }];
            const n = crowdCount(c.size, false);
            const spots = crowdSpots({ x, z, n, sites, avoid, seed: c.index });
            expect(spots).toHaveLength(n);
            for (const s of spots) {
                const [cx, cz] = clearOfLandmarks(s.x, s.z, sites, 0.05);
                expect([cx, cz]).toEqual([s.x, s.z]);
                for (const a of avoid) expect(Math.hypot(s.x - a.x, s.z - a.z)).toBeGreaterThanOrEqual(a.r);
            }
        }
    });
    it('mostly in front of the landmark (the viewer side, +z), close round it, not on top of each other', () => {
        const dam = sites.find((s) => s.def.place === 'دمشق')!;
        const spots = crowdSpots({ x: dam.x, z: dam.z, n: crowdCount('capital', false), sites, avoid: [], seed: 7 });
        const front = spots.filter((s) => s.z > dam.z + dam.def.rect.minZ).length;
        expect(front / spots.length).toBeGreaterThan(0.75);
        for (const s of spots) expect(Math.hypot(s.x - dam.x, s.z - dam.z)).toBeLessThan(3.2);
        for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) expect(Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z)).toBeGreaterThan(0.08);
    });
    it('each walks out from the city towards its spot, and the walk keeps off the landmark at its start', () => {
        const homs = sites.find((s) => s.def.place === 'حمص')!;
        for (const s of crowdSpots({ x: homs.x, z: homs.z, n: 30, sites, avoid: [], seed: 3 })) {
            expect(Math.hypot(s.fromX - homs.x, s.fromZ - homs.z)).toBeLessThan(Math.hypot(s.x - homs.x, s.z - homs.z) + 1e-9);
            const [cx, cz] = clearOfLandmarks(s.fromX, s.fromZ, sites);
            expect([cx, cz]).toEqual([s.fromX, s.fromZ]);
        }
    });
    it('the same every time for the same city (a frozen frame draws the same crowd)', () => {
        const a = crowdSpots({ x: 1, z: 2, n: 20, sites, avoid: [], seed: 5 });
        const b = crowdSpots({ x: 1, z: 2, n: 20, sites, avoid: [], seed: 5 });
        expect(a).toEqual(b);
    });
});

describe('flagSpot and fireworkShells', () => {
    it('the city flag stands just behind its landmark, clear of it', () => {
        for (const s of sites) {
            const [x, z] = flagSpot(s.x, s.z, sites, []);
            expect(clearOfLandmarks(x, z, sites, 0.05)).toEqual([x, z]);
            expect(z).toBeLessThan(s.z);
            expect(Math.hypot(x - s.x, z - s.z)).toBeLessThan(1.8);
        }
    });
    it('a city without a landmark: beside its pin, off the pin itself', () => {
        const [x, z] = flagSpot(10, 10, sites, []);
        expect(Math.hypot(x - 10, z - 10)).toBeGreaterThan(0.15);
        expect(Math.hypot(x - 10, z - 10)).toBeLessThan(0.8);
    });
    it('shells: inside their window, above the city, most of them warm gold or white', () => {
        const shells = fireworkShells({ x: 5, z: 6, count: 16, from: 600, to: 6000, seed: 2, spread: 1.2 });
        expect(shells).toHaveLength(16);
        for (const s of shells) {
            expect(s.at).toBeGreaterThanOrEqual(600);
            expect(s.at).toBeLessThanOrEqual(6000);
            expect(Math.hypot(s.x - 5, s.z - 6 - SHELL_FORWARD)).toBeLessThanOrEqual(1.2);
            expect(s.h).toBeGreaterThan(1.5);
            expect(s.h).toBeLessThan(2.4);
        }
        const warm = shells.filter((s) => s.hue <= 1).length;
        expect(warm / shells.length).toBeGreaterThanOrEqual(0.6);
        expect(fireworkShells({ x: 0, z: 0, count: 0, from: 0, to: 1, seed: 1, spread: 1 })).toEqual([]);
    });
});
