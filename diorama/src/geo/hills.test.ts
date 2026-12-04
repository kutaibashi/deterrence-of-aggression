import { describe, expect, it } from 'vitest';
import type { HeightField, TerrainMeta } from '../data/types';
import { HILLS, hillAt, hillFalloff, hillLift, raiseHills, summitLift, type Hill } from './hills';
import { heightAt, metresPerUnit, toWorld, VERTICAL_EXAGGERATION, WORLD_WIDTH } from './world';

const meta: TerrainMeta = { bbox: [34, 31, 43, 38], minM: -2190, maxM: 3573 };
const hill: Hill = { id: 'test', nameAr: 'تل', lon: 38.5, lat: 34.5, riseM: 300, boost: 3, footX: 2, footZ: 1, top: 0.4, padScale: 0.7 };

describe('hillFalloff', () => {
    it('is whole on the summit, nothing at and beyond the foot', () => {
        expect(hillFalloff(0, 0.4)).toBe(1);
        expect(hillFalloff(0.4, 0.4)).toBe(1);
        expect(hillFalloff(1, 0.4)).toBe(0);
        expect(hillFalloff(3, 0.4)).toBe(0);
    });
    it('falls steadily from the summit to the foot', () => {
        let last = 1;
        for (let d = 0.4; d <= 1; d += 0.01) {
            const f = hillFalloff(d, 0.4);
            expect(f).toBeLessThanOrEqual(last + 1e-12);
            last = f;
        }
        expect(hillFalloff(0.7, 0.4)).toBeCloseTo(0.5, 6);
    });
    it('meets the summit and the plain without a crease (flat at both ends)', () => {
        const e = 1e-4;
        expect((hillFalloff(0.4, 0.4) - hillFalloff(0.4 + e, 0.4)) / e).toBeLessThan(1e-3);
        expect((hillFalloff(1 - e, 0.4) - hillFalloff(1, 0.4)) / e).toBeLessThan(1e-3);
    });
});

describe('hillLift', () => {
    const [cx, cz] = toWorld(hill.lon, hill.lat, meta);
    it('raises the summit by the true rise times the boost (field units, before the relief exaggeration)', () => {
        const want = (300 * 3) / metresPerUnit(meta);
        expect(summitLift(hill, meta)).toBeCloseTo(want, 9);
        expect(hillLift(cx, cz, meta, [hill])).toBeCloseTo(want, 9);
        // Drawn: about 0.76 scene units at x7, a hill well clear of the pads' height.
        expect(want * VERTICAL_EXAGGERATION).toBeGreaterThan(0.5);
    });
    it('is flat across the summit, where the camp stands', () => {
        const top = summitLift(hill, meta);
        for (const [dx, dz] of [
            [0.5, 0],
            [-0.5, 0],
            [0, 0.3],
            [0, -0.3],
        ])
            expect(hillLift(cx + dx, cz + dz, meta, [hill])).toBeCloseTo(top, 9);
    });
    it('is nothing beyond the foot, whatever the direction (its outline wobbles a little, never past 1.15 x)', () => {
        for (let a = 0; a < Math.PI * 2; a += 0.1) {
            expect(hillLift(cx + Math.cos(a) * 2 * 1.16, cz + Math.sin(a) * 1.16, meta, [hill])).toBe(0);
        }
    });
    it('is not a perfect cone: the same distance out gives different heights in different directions', () => {
        const at = (a: number) => hillLift(cx + Math.cos(a) * 1.3, cz + Math.sin(a) * 0.65, meta, [hill]);
        const hs = Array.from({ length: 12 }, (_, i) => at((i / 12) * Math.PI * 2));
        expect(Math.max(...hs) - Math.min(...hs)).toBeGreaterThan(0.01 * summitLift(hill, meta));
    });
    it('Jabal Zayn al-Abidin is in the table and leaves Hama city on the plain (its foot raises it a tenth at most)', () => {
        const z = HILLS.find((h) => h.id === 'zayn-al-abidin');
        expect(z).toBeDefined();
        const [hx, hz] = toWorld(36.758, 35.132, meta); // Hama
        expect(hillLift(hx, hz, meta, HILLS)).toBeLessThan(0.1 * summitLift(z!, meta));
        const [sx, sz] = toWorld(z!.lon, z!.lat, meta);
        expect(hillLift(sx, sz, meta, HILLS)).toBeCloseTo(summitLift(z!, meta), 9);
    });
});

describe('a foot pulled in on one side (footS)', () => {
    const lop: Hill = { ...hill, footS: 0.6 };
    const [cx, cz] = toWorld(lop.lon, lop.lat, meta);
    it('is nothing south of the shorter foot (its wobble included), and still reaches the long foot to the north', () => {
        for (let a = 0.15; a < Math.PI - 0.15; a += 0.1) {
            const dx = Math.cos(a) * 2 * 1.1;
            const dz = Math.sin(a) * 0.6 * 1.1;
            expect(hillLift(cx + dx, cz + dz, meta, [lop])).toBe(0);
        }
        expect(hillLift(cx, cz - 0.8, meta, [lop])).toBeGreaterThan(0);
        expect(hillLift(cx, cz + 0.8, meta, [lop])).toBe(0);
    });
    it('keeps its flat summit whole on that side too (top x footZ), where the camp stands', () => {
        const top = summitLift(lop, meta);
        for (const [dx, dz] of [
            [0, 0.38],
            [0.3, 0.3],
            [-0.6, 0.2],
        ])
            expect(hillLift(cx + dx, cz + dz, meta, [lop])).toBeCloseTo(top, 9);
    });
    it('falls steadily from the summit to the short foot', () => {
        let last = Infinity;
        for (let dz = 0.4; dz <= 0.66; dz += 0.01) {
            const h = hillLift(cx, cz + dz, meta, [lop]);
            expect(h).toBeLessThanOrEqual(last + 1e-12);
            last = h;
        }
        expect(last).toBe(0);
    });
});

describe('raiseHills', () => {
    const w = 201;
    const h = 141;
    const field: HeightField = { data: new Float32Array(w * h).fill(0.05), width: w, height: h };
    it('adds the hill to a copy of the field, leaving the original as it was', () => {
        const out = raiseHills(field, meta, [hill]);
        expect(out).not.toBe(field);
        expect(field.data.every((v) => v === Math.fround(0.05))).toBe(true);
        const [cx, cz] = toWorld(hill.lon, hill.lat, meta);
        expect(heightAt(cx, cz, out, meta) / VERTICAL_EXAGGERATION).toBeCloseTo(0.05 + summitLift(hill, meta), 4);
        // Far away the plain is untouched.
        expect(heightAt(-WORLD_WIDTH / 2 + 1, 0, out, meta) / VERTICAL_EXAGGERATION).toBeCloseTo(0.05, 6);
    });
    it('with no hills is the same field', () => {
        expect(raiseHills(field, meta, [])).toBe(field);
    });
});

describe('hillAt', () => {
    it('finds the hill a position stands on (within 2 km of its summit), else none', () => {
        expect(hillAt(38.5, 34.5, [hill])).toBe(hill);
        expect(hillAt(38.51, 34.505, [hill])).toBe(hill);
        expect(hillAt(38.6, 34.5, [hill])).toBeNull();
    });
});
