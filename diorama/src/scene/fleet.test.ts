import { describe, expect, it } from 'vitest';
import daysJson from '../../public/data/days.json';
import type { GeoDay } from '../data/types';
import { along, alongInto, columnModels, dustPuffs, footFormation, FOOT_MAX, SNA_STEPS, leaderProgress, makePath, modelUrl, puffRange, UNIT_SPACING, unitDistance } from './fleet';

describe('modelUrl: the trailer detailed T-55 on the high tier', () => {
    it('LOD0 (high tier) draws the T-55 from t55-detail.glb, the low tier from t55.glb; the rest are one file', () => {
        expect(modelUrl('t55', 0)).toBe('./models/t55-detail.glb');
        expect(modelUrl('t55', 1)).toBe('./models/t55.glb');
        expect(modelUrl('t55')).toBe('./models/t55.glb');
        expect(modelUrl('t72', 0)).toBe('./models/t72.glb');
    });
});

describe('columnModels', () => {
    it('liberated columns: technical, BMP-1, rocket pickup; T-55 joins from day 8 (Hama)', () => {
        expect(columnModels('liberated', 3, 1).filter((m) => m !== 'motorcycle' && m !== 'walker')).toEqual(['technical', 'bmp1', 'rocket-pickup']);
        expect(columnModels('liberated', 5, 7)).not.toContain('t55');
        expect(columnModels('liberated', 3, 8)).toContain('t55');
        expect(columnModels('liberated', 5, 12).filter((m) => m !== 'motorcycle' && m !== 'walker')).toHaveLength(5);
    });
    it('liberated columns are led by two dual-sport motorcycles, ahead of the technicals, on every day', () => {
        for (const day of [1, 7, 8, 12])
            for (const units of [2, 3, 5]) {
                const c = columnModels('liberated', units, day);
                expect(c.slice(0, 2)).toEqual(['motorcycle', 'motorcycle']);
                expect(c.slice(2)).not.toContain('motorcycle');
                expect(c).toHaveLength(units + 3);
            }
        expect(columnModels('liberated', 3, 1).indexOf('motorcycle')).toBeLessThan(columnModels('liberated', 3, 1).indexOf('technical'));
    });
    it('only the liberating forces ride motorcycles: not the SDF, SNA, SFA, regime or anyone else', () => {
        for (const actor of ['sdf', 'sfa', 'regime', 'isis', 'idf'] as const)
            for (const day of [1, 8, 12]) expect(columnModels(actor, 5, day)).not.toContain('motorcycle');
        // The SNA's column is drawn in the liberated colour; it gets the vehicles but no motorcycles.
        const sna = columnModels('liberated', 3, 5, { sna: true });
        expect(sna).not.toContain('motorcycle');
        expect(sna).toEqual(['technical', 'bmp1', 'rocket-pickup']);
    });
    it('every step whose card names the SNA (الجيش الوطني) is marked as an SNA step', () => {
        const named = (daysJson as unknown as GeoDay[]).flatMap((d) => d.steps).filter((s) => s.labelAr.includes('الجيش الوطني'));
        expect(named.length).toBeGreaterThan(0);
        for (const s of named) expect(SNA_STEPS.has(s.id), s.id).toBe(true);
    });
    it('sdf and sfa drive armoured cars; idf gets nothing (spec 5.3.1)', () => {
        expect(columnModels('sdf', 3, 4)).toEqual(['armoured-car', 'armoured-car', 'armoured-car']);
        expect(columnModels('sfa', 5, 11).every((m) => m === 'armoured-car')).toBe(true);
        expect(columnModels('idf', 5, 12)).toEqual([]);
    });
});

describe('fighters on foot (spec 6.1 item 5)', () => {
    it('a liberating column carries one group on foot, right behind its motorcycles, ahead of its vehicles', () => {
        for (const day of [1, 8, 12]) {
            const c = columnModels('liberated', 3, day);
            expect(c.filter((m) => m === 'walker')).toHaveLength(1);
            expect(c[2]).toBe('walker');
        }
    });
    it('nobody else walks: not the SNA, SDF, SFA, regime or anyone else', () => {
        for (const actor of ['sdf', 'sfa', 'regime', 'isis', 'idf'] as const) expect(columnModels(actor, 5, 8)).not.toContain('walker');
        expect(columnModels('liberated', 3, 5, { sna: true })).not.toContain('walker');
    });
    it(`a group is a few fighters, never more than ${FOOT_MAX}, in a small block around its slot`, () => {
        expect(FOOT_MAX).toBeLessThanOrEqual(6);
        for (const units of [2, 3, 5]) {
            const f = footFormation(units);
            expect(f.length).toBeGreaterThanOrEqual(3);
            expect(f.length).toBeLessThanOrEqual(FOOT_MAX);
            for (const [along, side] of f) {
                expect(Math.abs(along)).toBeLessThan(UNIT_SPACING / 2);
                expect(Math.abs(side)).toBeLessThan(0.15);
            }
            // nobody stands on anybody
            for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length; j++) expect(Math.hypot(f[i][0] - f[j][0], f[i][1] - f[j][1])).toBeGreaterThan(0.07);
        }
    });
});

describe('retreat columns', () => {
    it('the regime pulls back in tanks and pickups, no motorcycles, nobody on foot', () => {
        const c = columnModels('regime', 3, 9, { retreat: true });
        expect(c).toHaveLength(3);
        expect(c).toContain('t72');
        expect(c).toContain('technical');
        expect(c).not.toContain('motorcycle');
        expect(c).not.toContain('walker');
    });
});

describe('column motion', () => {
    const path = makePath([
        [0, 0],
        [3, 0],
        [3, 4],
    ]);
    it('measures and walks the path, extrapolating before the start and past the end', () => {
        expect(path.length).toBeCloseTo(7);
        expect(along(path, 1.5)).toMatchObject({ x: 1.5, z: 0, dx: 1, dz: 0 });
        expect(along(path, 5)).toMatchObject({ x: 3, z: 2, dx: 0, dz: 1 });
        expect(along(path, -1.6)).toMatchObject({ x: -1.6, z: 0, dx: 1, dz: 0 });
        expect(along(path, 8).z).toBeCloseTo(5);
    });
    it('units follow the leader 0.8 apart along the path', () => {
        expect(UNIT_SPACING).toBe(0.8);
        expect(unitDistance(path, 0, 1)).toBeCloseTo(7);
        expect(unitDistance(path, 2, 1)).toBeCloseTo(7 - 1.6);
        expect(unitDistance(path, 1, 0)).toBeCloseTo(-0.8);
    });
    it('the leader waits at the start, eases along, and parks at the end; reduced (dur 0) is there at once', () => {
        expect(leaderProgress(0, 1200, 3000)).toBe(0);
        expect(leaderProgress(1200, 1200, 3000)).toBe(0);
        expect(leaderProgress(2700, 1200, 3000)).toBeCloseTo(0.5);
        expect(leaderProgress(4200, 1200, 3000)).toBe(1);
        expect(leaderProgress(9000, 1200, 3000)).toBe(1);
        expect(leaderProgress(0, 1200, 0)).toBe(1);
    });
});

describe('dustPuffs', () => {
    it('puffs come only from moments the unit was moving, each fixed at its emission time', () => {
        expect(dustPuffs(1000, 1200, 3000)).toEqual([]);
        const mid = dustPuffs(2000, 1200, 3000);
        expect(mid.length).toBeGreaterThan(4);
        expect(mid.every((p) => p.te >= 1200 && p.te <= 2000 && p.age === 2000 - p.te)).toBe(true);
        // A puff emitted at a time keeps that time a frame later.
        const later = dustPuffs(2016, 1200, 3000);
        expect(later.some((p) => p.te === mid[1].te)).toBe(true);
        // After arriving, the last puffs fade out and then none remain.
        expect(dustPuffs(4400, 1200, 3000).length).toBeGreaterThan(0);
        expect(dustPuffs(7000, 1200, 3000)).toEqual([]);
        expect(dustPuffs(2000, 1200, 0)).toEqual([]);
    });
});

describe('allocation-free forms (used every frame)', () => {
    const path = makePath([
        [0, 0],
        [3, 0],
        [3, 4],
    ]);
    it('alongInto writes the same pose as along into the object it is given, and returns it', () => {
        const out = { x: 0, z: 0, dx: 0, dz: 0 };
        for (const s of [-1.6, 0, 1.5, 3, 5, 8]) {
            const r = alongInto(path, s, out);
            expect(r).toBe(out);
            expect({ ...out }).toEqual(along(path, s));
        }
    });
    it('puffRange spans exactly the emission slots dustPuffs lists (te = n * every, newest first)', () => {
        const range = { lo: 0, hi: -1 };
        for (const [t, at, dur, every] of [
            [1000, 1200, 3000, 90],
            [2000, 1200, 3000, 90],
            [2016, 1200, 3000, 270],
            [4400, 1200, 3000, 90],
            [7000, 1200, 3000, 90],
            [2000, 1200, 0, 90],
            [1300, 1250, 500, 90],
        ]) {
            expect(puffRange(t, at, dur, every, undefined, range)).toBe(range);
            const want = dustPuffs(t, at, dur, every).map((p) => p.te);
            const got: number[] = [];
            for (let n = range.hi; n >= range.lo; n--) got.push(n * every);
            expect(got).toEqual(want);
        }
    });
});
