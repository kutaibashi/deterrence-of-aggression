import { describe, expect, it } from 'vitest';
import { along, columnModels, dustPuffs, leaderProgress, makePath, UNIT_SPACING, unitDistance } from './fleet';

describe('columnModels', () => {
    it('liberated columns: technical, BMP-1, rocket pickup; T-55 joins from day 8 (Hama)', () => {
        expect(columnModels('liberated', 3, 1)).toEqual(['technical', 'bmp1', 'rocket-pickup']);
        expect(columnModels('liberated', 5, 7)).not.toContain('t55');
        expect(columnModels('liberated', 3, 8)).toContain('t55');
        expect(columnModels('liberated', 5, 12)).toHaveLength(5);
    });
    it('sdf and sfa drive armoured cars; idf gets nothing (spec 5.3.1)', () => {
        expect(columnModels('sdf', 3, 4)).toEqual(['armoured-car', 'armoured-car', 'armoured-car']);
        expect(columnModels('sfa', 5, 11).every((m) => m === 'armoured-car')).toBe(true);
        expect(columnModels('idf', 5, 12)).toEqual([]);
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
